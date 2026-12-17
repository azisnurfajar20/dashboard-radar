import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDomain } from '../server/domain.mjs';
import { createSheetFixture, period, school, segmentation, user } from './helpers.mjs';

function requestKey() { return randomUUID(); }

test('schools and periods are ordered by update time, creation time, then ID', async () => {
  const dates = [
    ['z', '', ''],
    ['c', '16/12/2026 16:00', '2026-12-01'],
    ['b', '2026-12-16T09:00:00Z', '2026-12-03'],
    ['a', '2026-12-16T09:00:00Z', '2026-12-03'],
    ['d', '2026-12-16T10:00:00Z', ''],
  ];
  const fixture = createSheetFixture({
    periods: dates.map(([id_periode, updated_at, created_at]) => period({ id_periode, updated_at, created_at })),
    schools: dates.map(([id, updated_at, created_at]) => school({ 'ID SEKOLAH': id, updated_at, created_at })),
  });
  const domain = createDomain({ sheets: fixture.sheets });
  const schools = await domain.listSchools(user, { periodId: 'z' });
  const summary = await domain.bootstrap('z');
  const expected = ['d', 'b', 'a', 'c', 'z'];
  assert.deepEqual(schools.records.map(row => row.id), expected);
  assert.deepEqual(summary.periods.map(row => row.id), expected);
});

test('recent activity and paginated audit rows follow the selected period', async () => {
  const fixture = createSheetFixture({ periods: [period(), period({ id_periode: 'prd_2027' })] });
  fixture.tables.audit.records = [
    { id_log: 'other-period', id_periode: 'prd_2027', timestamp: '2027-01-01' },
    { id_log: 'first', id_periode: 'prd_2026', timestamp: '2026-12-02' },
    { id_log: 'second', id_periode: 'prd_2026', timestamp: '2026-12-03' },
  ];
  const domain = createDomain({ sheets: fixture.sheets });
  const summary = await domain.bootstrap('prd_2026');
  assert.deepEqual(summary.recentActivity.map(row => row.id), ['second', 'first']);
  const page = await domain.auditLog({ periodId: 'prd_2026', page: 2, pageSize: 1 });
  assert.deepEqual(page.records.map(row => row.id), ['first']);
  assert.equal(page.total, 2);
  assert.equal((await domain.auditLog()).total, 3);
});

test('dashboard uses the selected-period segmentation instead of the legacy school tier', async () => {
  const fixture = createSheetFixture({ periods: [period()], schools: [school()], segments: [segmentation({ tier: 'Tier 2' })] });
  const result = await createDomain({ sheets: fixture.sheets }).bootstrap('prd_2026');
  assert.equal(result.currentPeriod.name, '2026/2027');
  assert.deepEqual(result.summary.schools.tiers, { 'Tier 1': 0, 'Tier 2': 1, 'Tier 3': 0, 'Belum Ditentukan': 0 });
});

test('adding a school creates one master and one selected-period segmentation with a log', async () => {
  const fixture = createSheetFixture({ periods: [period()] });
  const result = await createDomain({ sheets: fixture.sheets }).saveSchool(user, {
    name: 'SMK Baru', region: 'Cilacap', contactName: 'Guru BK', position: 'Koordinator',
    whatsapp: '0812345678', note: '', tier: 'Tier 2', periodId: 'prd_2026',
  }, requestKey());
  assert.equal(fixture.tables.schools.records.length, 1);
  assert.equal(fixture.tables.segments.records.length, 1);
  assert.equal(fixture.tables.schools.records[0]['ID SEKOLAH'], result.id);
  assert.equal(fixture.tables.segments.records[0].id_sekolah, result.id);
  assert.equal(fixture.tables.segments.records[0].tier, 'Tier 2');
  assert.equal(fixture.tables.audit.records[0].aksi, 'CREATE');
  assert.equal(fixture.writes.length, 1);
});

test('duplicate name and region are rejected before a write', async () => {
  const fixture = createSheetFixture({ periods: [period()], schools: [school()] });
  const domain = createDomain({ sheets: fixture.sheets });
  await assert.rejects(domain.saveSchool(user, {
    name: ' smk   contoh ', region: 'CILACAP', tier: 'Tier 1', periodId: 'prd_2026',
  }, requestKey()), error => error.code === 'DUPLICATE_SCHOOL');
  assert.equal(fixture.writes.length, 0);
});

test('changing a tier updates only its school-period pair and leaves the legacy tier alone', async () => {
  const fixture = createSheetFixture({
    periods: [period(), period({ id_periode: 'prd_2027', nama_periode: '2027/2028', status: 'Belum Aktif' })],
    schools: [school()],
    segments: [segmentation(), segmentation({ id_segmentasi: 'seg_2', id_periode: 'prd_2027', tier: 'Tier 3' })],
  });
  await createDomain({ sheets: fixture.sheets }).saveSchool(user, {
    name: 'SMK Contoh', region: 'Cilacap', tier: 'Tier 2', periodId: 'prd_2026', expectedUpdatedAt: '',
  }, requestKey(), 'sch_1');
  const [current, historical] = fixture.tables.segments.records;
  assert.equal(current.tier, 'Tier 2');
  assert.equal(historical.tier, 'Tier 3');
  assert.equal(fixture.tables.schools.records[0].TIER, 'Tier 1');
});

test('a locked period rejects school changes', async () => {
  const fixture = createSheetFixture({ periods: [period({ dikunci: 'Ya' })] });
  await assert.rejects(createDomain({ sheets: fixture.sheets }).saveSchool(user, {
    name: 'SMK Baru', region: 'Cilacap', tier: 'Tier 1', periodId: 'prd_2026',
  }, requestKey()), error => error.code === 'PERIOD_LOCKED');
  assert.equal(fixture.writes.length, 0);
});

test('creating a period copies only Tier values and makes new segmentation IDs', async () => {
  const fixture = createSheetFixture({ periods: [period()], schools: [school()], segments: [segmentation()] });
  const result = await createDomain({ sheets: fixture.sheets }).createPeriod(user, {
    name: '2027/2028', copySegments: true, sourcePeriodId: 'prd_2026', startDate: '2027-04-01', endDate: '2028-03-31',
  }, requestKey());
  const targetPeriod = fixture.tables.periods.records.find(row => row.id_periode === result.id);
  const copied = fixture.tables.segments.records.find(row => row.id_periode === result.id);
  assert.equal(targetPeriod.status, 'Belum Aktif');
  assert.equal(targetPeriod.dikunci, 'Tidak');
  assert.equal(copied.id_sekolah, 'sch_1');
  assert.notEqual(copied.id_segmentasi, 'seg_1');
  assert.equal(copied.tier, 'Tier 1');
  assert.equal(copied.target_siswa, '');
  assert.equal(copied.evaluasi, '');
  assert.equal(copied.keterangan, '');
  assert.equal(fixture.tables.schools.records.length, 1);
  assert.equal(fixture.tables.audit.records.at(-1).aksi, 'CREATE');
});

test('an idempotency key replay does not duplicate a school', async () => {
  const fixture = createSheetFixture({ periods: [period()] });
  const domain = createDomain({ sheets: fixture.sheets });
  const key = requestKey();
  const payload = { name: 'SMK Baru', region: 'Cilacap', tier: 'Tier 1', periodId: 'prd_2026' };
  const first = await domain.saveSchool(user, payload, key);
  const second = await domain.saveSchool(user, payload, key);
  assert.equal(first.id, second.id);
  assert.equal(second.replayed, true);
  assert.equal(fixture.tables.schools.records.length, 1);
  assert.equal(fixture.writes.length, 1);
});

test('period activation closes the previously active period and writes an allowed audit action', async () => {
  const fixture = createSheetFixture({ periods: [period(), period({ id_periode: 'prd_2027', nama_periode: '2027/2028', status: 'Belum Aktif' })] });
  await createDomain({ sheets: fixture.sheets }).periodAction(user, 'prd_2027', 'activate', requestKey());
  assert.equal(fixture.tables.periods.records.find(row => row.id_periode === 'prd_2026').status, 'Ditutup');
  assert.equal(fixture.tables.periods.records.find(row => row.id_periode === 'prd_2027').status, 'Aktif');
  assert.equal(fixture.tables.audit.records[0].aksi, 'UPDATE');
});
