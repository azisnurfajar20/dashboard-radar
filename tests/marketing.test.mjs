import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/app.mjs';
import { createDomain } from '../server/domain.mjs';
import { createSheetFixture, period, school, segmentation, user } from './helpers.mjs';
import { calendarDate, monthCells, shiftMonth } from '../src/marketing-dates.js';

const periodId = 'prd_2026';
const lockedPeriod = 'prd_locked';

function marketingFixture() {
  return createSheetFixture({
    periods: [period(), period({ id_periode: lockedPeriod, nama_periode: 'Terkunci', dikunci: 'Ya' })],
    schools: [school()],
    segments: [segmentation({ tier: 'Tier 2' })],
    visits: [
      { id_sowan: 'legacy', id_periode: periodId, nama_sekolah_sumber: 'Sekolah Lama', tanggal: 46372.75, tier_sumber: 'Tier 3', status_kunjungan: 'Done', keterangan: 'Catatan lama', tanggal_asli: 46370, formula_sheet: 42 },
      { id_sowan: 'locked', id_periode: lockedPeriod, nama_sekolah_sumber: 'Sekolah Arsip', tanggal: '2026-12-17' },
    ],
    presentations: [
      { id_presentasi: 'tentative', id_periode: periodId, id_sekolah: 'sch_1', pengajuan_jadwal: 'Jumat, 18 Desember 2026', status_pengajuan: 'On Progress', status_presentasi: 'Not Started' },
      { id_presentasi: 'draft', id_periode: periodId, id_sekolah: 'sch_1', pengajuan_jadwal: 'Minggu ketiga', status_pengajuan: 'Allowed', status_presentasi: 'Not Started' },
    ],
  });
}

test('marketing dates handle Jakarta rollover, Sheets serials and unambiguous legacy dates', () => {
  assert.equal(calendarDate(46372.75), '2026-12-16');
  assert.equal(calendarDate('2026-12-16T19:20:00Z'), '2026-12-17');
  assert.equal(calendarDate('Jumat, 18 Desember 2026'), '2026-12-18');
  assert.equal(calendarDate('18/12/2026 09:45'), '2026-12-18');
  assert.equal(calendarDate('2026-02-30'), '');
  assert.equal(calendarDate('Minggu ketiga'), '');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(monthCells('2028-02').filter(Boolean).length, 29);
  assert.equal(monthCells('2027-02')[0], '2027-02-01');
});

test('owner creates and edits both marketing activities and the calendar reflects each write', async t => {
  const { sheets, tables, writes } = marketingFixture();
  const access = { async principalFromToken(token) {
    if (token === 'owner') return user;
    throw Object.assign(new Error('Forbidden'), { code: 'OWNER_ONLY', status: 403 });
  } };
  const server = createApp({ sheets, access }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  function request(path, { token = 'owner', method = 'GET', body, key = randomUUID() } = {}) {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    if (body !== undefined) Object.assign(headers, {
      Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'Idempotency-Key': key,
    });
    return fetch(base + '/api/' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  for (const path of ['visits', 'presentations', 'calendar?month=2026-12']) {
    assert.equal((await request(path, { token: '' })).status, 401);
    assert.equal((await request(path, { token: 'other' })).status, 403);
  }
  const visit = { periodId, schoolId: 'sch_1', visitDate: '2026-12-20', followUp: 'Hubungi sekolah', visitStatus: 'Planned' };
  assert.equal((await request('visits', { method: 'POST', token: 'other', body: visit })).status, 403);
  const post = { method: 'POST', body: visit, key: randomUUID() };
  const [first, duplicate] = await Promise.all([request('visits', post), request('visits', post)]);
  assert.equal(first.status, 201);
  const created = await first.json();
  const replay = await duplicate.json();
  assert.equal(replay.id, created.id);
  assert.ok(created.replayed || replay.replayed);
  assert.equal(writes.length, 1);
  assert.equal(tables.visits.records.find(row => row.id_sowan === created.id).tier_sumber, 'Tier 2');

  const addPresentation = await request('presentations', {
    method: 'POST',
    body: { periodId, schoolId: 'sch_1', requestStatus: 'Allowed', presentationStatus: 'Scheduled', requestDate: '2026-12-21', system: 'Aula' },
  });
  assert.equal(addPresentation.status, 201);
  const { id: presentationId } = await addPresentation.json();
  const agenda = async (id = periodId, month = '2026-12') =>
    (await (await request(`calendar?periodId=${id}&month=${month}`)).json()).events;
  const before = await agenda();
  assert.deepEqual(before.map(event => event.date), ['2026-12-16', '2026-12-18', '2026-12-20', '2026-12-21']);
  assert.equal(before.find(event => event.id === presentationId).tentative, true);
  assert.equal(before.find(event => event.id === 'legacy').title, 'Sekolah Lama');
  assert.deepEqual((await agenda(lockedPeriod)).map(event => event.id), ['locked']);
  assert.deepEqual(await agenda(periodId, '2026-11'), []);

  const presentations = await (await request('presentations?periodId=prd_2026&status=Allowed&presentationStatus=Scheduled')).json();
  assert.deepEqual(presentations.records.map(record => record.id), [presentationId]);
  assert.equal(presentations.records[0].system, 'Aula');
  const update = await request('presentations/' + presentationId, {
    method: 'PATCH', body: { periodId, expectedUpdatedAt: presentations.records[0].updatedAt, finalDate: '2026-12-22', presentationStatus: 'Done', realizedDate: '2026-12-22' },
  });
  assert.equal(update.status, 200);
  const final = (await agenda()).find(event => event.id === presentationId);
  assert.equal(final.date, '2026-12-22');
  assert.equal(final.tentative, false);
  assert.equal(final.record.requestStatus, 'Allowed');
  assert.equal(final.record.presentationStatus, 'Done');
  assert.equal(final.record.realizedDate, '2026-12-22');
  assert.equal((await request('presentations/' + presentationId, {
    method: 'PATCH', body: { periodId, expectedUpdatedAt: 'old', notes: 'Ini data lama' },
  })).status, 409);

  const legacy = await request('visits/legacy', { method: 'PATCH', body: { periodId, expectedUpdatedAt: '', notes: 'Catatan baru', followUpDate: '2026-12-19' } });
  assert.equal(legacy.status, 200);
  const found = await (await request('visits?periodId=prd_2026&from=2026-12-16&to=2026-12-16&status=Done&search=lama')).json();
  assert.equal(found.records.length, 1);
  assert.equal(found.records[0].schoolLinked, false);
  assert.equal(found.records[0].notes, 'Catatan baru');
  assert.equal(found.records[0].followUpDate, '2026-12-19');
  const legacyRow = tables.visits.records.find(row => row.id_sowan === 'legacy');
  assert.equal(legacyRow.tanggal_asli, 46370);
  assert.equal(legacyRow.formula_sheet, 42);
  assert.equal(tables.audit.records.length, 4);
  assert.deepEqual(tables.audit.records.map(row => row.aksi), ['CREATE', 'CREATE', 'UPDATE', 'UPDATE']);
});

test('marketing rejects locked periods, wrong references, invalid dates/statuses and cross-period edits', async () => {
  const { sheets, writes } = marketingFixture();
  const domain = createDomain({ sheets });
  const visit = { periodId, schoolId: 'sch_1', visitDate: '2026-12-20' };
  for (const [patch, expected] of [
    [{ periodId: lockedPeriod }, 'PERIOD_LOCKED'],
    [{ periodId: 'missing' }, 'PERIOD_NOT_FOUND'],
    [{ schoolId: 'missing' }, 'INVALID_SCHOOL_REFERENCE'],
    [{ visitDate: '2026-02-30' }, 'INVALID_DATE'],
    [{ visitDate: '' }, 'VISIT_DATE_REQUIRED'],
    [{ visitStatus: 'Updated' }, 'INVALID_STATUS'],
  ]) {
    await assert.rejects(domain.saveMarketing('visits', user, { ...visit, ...patch }, randomUUID()), { code: expected });
  }
  await assert.rejects(domain.saveMarketing('visits', user, { periodId, expectedUpdatedAt: '', notes: 'x' }, randomUUID(), 'locked'), { code: 'DATA_NOT_FOUND' });
  await assert.rejects(domain.saveMarketing('visits', user, { periodId: lockedPeriod, expectedUpdatedAt: '', notes: 'x' }, randomUUID(), 'locked'), { code: 'PERIOD_LOCKED' });
  await assert.rejects(domain.listMarketing('visits', { periodId, from: '2026-12-20', to: '2026-12-10' }), { code: 'INVALID_DATE_RANGE' });
  assert.equal((await domain.listMarketing('visits', { periodId: lockedPeriod })).records.length, 1);
  assert.equal(writes.length, 0);
});

test('presentation regions use school IDs, combine with filters and paginate after filtering', async () => {
  const base = { id_periode: periodId, pengajuan_jadwal: '2026-12-18', status_pengajuan: 'Allowed', status_presentasi: 'Scheduled' };
  const { sheets, writes } = createSheetFixture({
    periods: [period(), period({ id_periode: lockedPeriod, nama_periode: 'Arsip', dikunci: 'Ya' })],
    schools: [school(), school({ 'ID SEKOLAH': 'sch_2', 'NAMA SEKOLAH': 'SMK Pangandaran', DAERAH: 'Pangandaran' }),
      school({ 'ID SEKOLAH': 'sch_3', 'NAMA SEKOLAH': 'Tanpa daerah', DAERAH: '' }),
      school({ 'ID SEKOLAH': 'sch_4', DAERAH: '  cilacap  ' })],
    presentations: [
      { ...base, id_presentasi: 'p1', id_sekolah: 'sch_1' },
      { ...base, id_presentasi: 'p2', id_sekolah: 'sch_2' },
      { ...base, id_presentasi: 'p3', id_sekolah: 'sch_2', status_presentasi: 'Done' },
      { ...base, id_presentasi: 'p4', id_sekolah: '', nama_sekolah_sumber: 'SMK Pangandaran' },
      { ...base, id_presentasi: 'p5', id_sekolah: 'sch_3' },
      { ...base, id_presentasi: 'p6', id_sekolah: 'sch_2', id_periode: lockedPeriod },
    ],
  });
  const domain = createDomain({ sheets });
  const list = query => domain.listMarketing('presentations', { periodId, ...query });
  const all = await list({ page: '1', pageSize: '2' });
  assert.deepEqual(all.regions, ['Cilacap', 'Pangandaran']);
  assert.equal(all.total, 5);
  assert.equal(all.records.length, 2);
  const second = await list({ page: '2', pageSize: '2' });
  assert.equal(second.page, 2);
  const pangandaran = await list({ region: 'pangandaran', search: 'SMK', status: 'Allowed',
    presentationStatus: 'Scheduled', from: '2026-12-18', to: '2026-12-18', page: '1', pageSize: '2' });
  assert.deepEqual(pangandaran.records.map(row => row.id), ['p2']);
  assert.equal((await list({ region: 'Cilacap', schoolId: 'sch_1' })).total, 1);
  assert.equal((await list({ region: 'Pangandaran', schoolId: 'sch_1' })).total, 0);
  assert.deepEqual((await list({ region: 'Pangandaran', periodId: lockedPeriod })).records.map(row => row.id), ['p6']);
  const legacy = (await list({})).records.find(row => row.id === 'p4');
  assert.equal(legacy.schoolName, 'SMK Pangandaran');
  assert.equal(legacy.schoolLinked, false);
  assert.equal(legacy.region, '');
  assert.equal((await list({})).records.find(row => row.id === 'p5').region, '');
  assert.equal(writes.length, 0);
});
