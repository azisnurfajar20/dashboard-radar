import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createDomain } from '../server/domain.mjs';
import { createApp } from '../server/app.mjs';
import { createSheetsService, TABLES } from '../server/sheets.mjs';
import { createSheetFixture, period, school, user } from './helpers.mjs';

const periodId = 'prd_2026';
const locked = 'prd_locked';
const candidate = (overrides = {}) => ({ id_casis: 'cas_1', id_periode: periodId, id_sekolah: 'sch_1',
  id_presentasi: '', nama: 'Calon Contoh', no_handphone: '081234567890', gelombang: 'Gelombang 1',
  status: 'New Lead', tanggal_masuk: '2026-12-01', tanggal_followup: '2026-12-10', ...overrides });
const student = (overrides = {}) => ({ id_siswa: 'sws_1', id_casis: '', id_sekolah: '', id_periode: periodId,
  nama: 'Siswa Lama', gelombang: 'Gelombang 1', status_registrasi: 'Confirmed', tanggal_registrasi: '2026-12-01',
  biaya_pelatihan: 1000000, biaya_kost: 500000, total_tagihan: 1500000, total_dibayar: '', sisa_tagihan: 1500000,
  status_pembayaran: 'Belum Bayar', ...overrides });

function fixture() {
  const result = createSheetFixture({
    periods: [period(), period({ id_periode: locked, nama_periode: 'Arsip', dikunci: 'Ya' })],
    schools: [school()], candidates: [candidate(), candidate({ id_casis: 'cas_old', id_periode: locked })],
    students: [student(), student({ id_siswa: 'sws_old', id_periode: locked })],
    followups: [{ id_followup: 'fol_legacy', id_periode: periodId, tipe_referensi: 'Casis', tanggal: '2026-12-01', status: 'Pending' }],
  });
  const originalWrite = result.sheets.writeBatch;
  // Emulate the verified sheet formulas for integration tests.
  result.sheets.writeBatch = async (...args) => {
    await originalWrite(...args);
    for (const row of result.tables.students.records) {
      if (!row.id_siswa) continue;
      const total = Number(row.biaya_pelatihan) + Number(row.biaya_kost);
      const payments = result.tables.payments.records.filter(p => p.id_siswa === row.id_siswa);
      const paid = payments.reduce((sum, p) => sum + Number(p.nominal), 0);
      Object.assign(row, { total_tagihan: total, total_dibayar: payments.length ? paid : '',
        sisa_tagihan: total - paid, status_pembayaran: !payments.length ? 'Belum Bayar' : total <= paid ? 'Lunas' : 'Cicilan' });
    }
  };
  return { ...result, domain: createDomain({ sheets: result.sheets }) };
}

test('admissions create, edit, replay and update dashboard using the selected period', async () => {
  const { domain, tables, writes } = fixture();
  const key = randomUUID();
  const input = { periodId, name: 'Calon Baru', phone: '081299999999', schoolId: 'sch_1', status: 'Interested', wave: 'Gelombang 2', entryDate: '2026-12-17' };
  const [created, replay] = await Promise.all([
    domain.saveAdmission('candidates', user, input, key), domain.saveAdmission('candidates', user, input, key),
  ]);
  assert.equal(created.id, replay.id);
  assert.equal(writes.length, 1);
  let list = await domain.listAdmissions('candidates', { periodId, search: '6281299999999', schoolId: 'sch_1' });
  assert.equal(list.total, 1);
  const before = list.records[0];
  await domain.saveAdmission('candidates', user, { periodId, expectedVersion: before.version, notes: 'Dihubungi' }, randomUUID(), before.id);
  await assert.rejects(domain.saveAdmission('candidates', user, { periodId, expectedVersion: before.version, notes: 'Tertimpa' }, randomUUID(), before.id), { code: 'DATA_CONFLICT' });
  await assert.rejects(domain.saveAdmission('candidates', user, input, randomUUID()), { code: 'DUPLICATE_CANDIDATE' });
  assert.equal((await domain.listAdmissions('candidates', { periodId: locked })).total, 1);
  const registered = await domain.saveAdmission('students', user, { periodId, candidateId: created.id, name: 'Calon Baru',
    schoolId: 'sch_1', wave: 'Gelombang 2', status: 'Confirmed', registrationDate: '2026-12-17', trainingCost: 1000000, lodgingCost: 500000 }, randomUUID());
  await assert.rejects(domain.saveAdmission('students', user, { periodId, candidateId: created.id, name: 'Calon Baru',
    wave: 'Gelombang 2', registrationDate: '2026-12-17', trainingCost: 0, lodgingCost: 0 }, randomUUID()), { code: 'DUPLICATE_REGISTRATION' });
  const payment = await domain.saveAdmission('payments', user, { periodId, studentId: registered.id, date: '2026-12-17',
    type: 'Pelatihan', amount: 400000, stage: '1' }, randomUUID());
  const paymentRow = (await domain.listAdmissions('payments', { periodId, studentId: registered.id })).records[0];
  assert.equal(paymentRow.id, payment.id);
  await domain.saveAdmission('payments', user, { periodId, expectedVersion: paymentRow.version, amount: 500000 }, randomUUID(), payment.id);
  const studentRow = (await domain.listAdmissions('students', { periodId, search: 'Calon Baru' })).records[0];
  assert.equal(studentRow.paid, 500000);
  assert.equal(studentRow.balance, 1000000);
  assert.equal(studentRow.paymentStatus, 'Cicilan');
  const dashboard = await domain.bootstrap(periodId);
  assert.equal(dashboard.summary.admissions.candidates, 2);
  assert.equal(dashboard.summary.admissions.students, 2);
  assert.equal(dashboard.summary.admissions.payments, 500000);
  assert.equal(dashboard.summary.admissions.balance, 2500000);
  assert.ok(tables.audit.records.some(row => row.entitas === 'Pembayaran' && row.aksi === 'UPDATE'));
  for (const operations of writes) for (const op of operations.filter(op => op.table === 'students')) {
    for (const key of ['total_tagihan', 'total_dibayar', 'sisa_tagihan', 'status_pembayaran']) assert.ok(!Object.hasOwn(op.record, key));
  }
});

test('followups validate references and retain incomplete historical records', async () => {
  const { domain } = fixture();
  const legacy = (await domain.listAdmissions('followups', { periodId })).records[0];
  assert.equal(legacy.unlinked, true);
  await domain.saveAdmission('followups', user, { periodId, expectedVersion: legacy.version, result: 'Catatan lama' }, randomUUID(), legacy.id);
  for (const input of [
    { referenceType: 'Casis', candidateId: 'cas_1', schoolId: '' },
    { referenceType: 'Sekolah', schoolId: 'sch_1', candidateId: '' },
  ]) await domain.saveAdmission('followups', user, { periodId, date: '2026-12-18', channel: 'WhatsApp',
    status: 'Planned', followupDate: '2099-01-01', ...input }, randomUUID());
  assert.equal((await domain.listAdmissions('followups', { periodId, referenceType: 'Sekolah', status: 'Planned' })).total, 1);
  for (const input of [
    { referenceType: 'Casis', candidateId: 'cas_old' },
    { referenceType: 'Casis', candidateId: 'cas_1', schoolId: 'sch_1' },
    { referenceType: 'Sekolah', schoolId: 'missing' },
  ]) await assert.rejects(domain.saveAdmission('followups', user, { periodId, date: '2026-12-18', ...input }, randomUUID()), { code: 'INVALID_ADMISSION_REFERENCE' });
});

test('locked periods, invalid fields, cross-period links and malformed amounts are rejected', async () => {
  const { domain, writes } = fixture();
  const cases = [
    ['candidates', { periodId: locked, name: 'Test' }, 'PERIOD_LOCKED'],
    ['students', { periodId, candidateId: 'cas_old', name: 'Test' }, 'INVALID_ADMISSION_REFERENCE'],
    ['payments', { periodId, studentId: 'sws_old', date: '2026-12-18', amount: 1000 }, 'INVALID_ADMISSION_REFERENCE'],
    ['payments', { periodId, studentId: 'sws_1', date: '2026-02-30', amount: 1000 }, 'INVALID_DATE'],
    ['payments', { periodId, studentId: 'sws_1', date: '2026-12-18', amount: -1 }, 'INVALID_AMOUNT'],
    ['payments', { periodId, studentId: 'sws_1', date: '2026-12-18', amount: '12.5' }, 'INVALID_AMOUNT'],
    ['candidates', { periodId, name: 'Test', status: 'Unknown' }, 'INVALID_STATUS'],
    ['candidates', { periodId, name: 'Test', extra: 'x' }, 'UNKNOWN_FIELD'],
  ];
  for (const [type, body, code] of cases) await assert.rejects(domain.saveAdmission(type, user, body, randomUUID()), { code });
  assert.equal(writes.length, 0);
  assert.equal((await domain.listAdmissions('students', { periodId: locked })).total, 1);
});

test('all new endpoints require owner access and idempotency keys', async t => {
  const { sheets } = fixture();
  const access = { async principalFromToken(token) {
    if (token === 'owner') return user;
    throw Object.assign(new Error('Forbidden'), { status: 403, code: 'OWNER_ONLY' });
  } };
  const server = createApp({ sheets, access }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  for (const type of ['candidates', 'followups', 'students', 'payments']) {
    assert.equal((await fetch(base + type + '?periodId=' + periodId)).status, 401);
    assert.equal((await fetch(base + type, { headers: { Authorization: 'Bearer other' } })).status, 403);
    assert.equal((await fetch(base + type + '?periodId=' + periodId, { headers: { Authorization: 'Bearer owner' } })).status, 200);
  }
  const response = await fetch(base + 'candidates', { method: 'POST', headers: {
    Authorization: 'Bearer owner', Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json',
  }, body: JSON.stringify({ periodId, name: 'Test' }) });
  assert.equal(response.status, 400);
});

test('new student formulas are copied in the same batch as data and audit without overwriting calculated cells', async () => {
  const values = Object.fromEntries(Object.entries(TABLES).map(([key, def]) => [def.title, [[...def.required, ...(def.optional || [])]]]));
  values.Siswa.push(TABLES.students.required.map(column => student()[column] ?? ''));
  const posts = [];
  const auth = { async request({ url, method, data }) {
    const parsed = new URL(url);
    if (method === 'POST') { posts.push({ url, data }); return { data: {} }; }
    if (parsed.searchParams.get('valueRenderOption') === 'FORMULA') {
      return { data: { valueRanges: Array.from({ length: 4 }, () => ({ values: [['=A2']] })) } };
    }
    const ranges = parsed.searchParams.getAll('ranges');
    if (ranges.length) return { data: { valueRanges: ranges.map(range => ({ values: values[range.match(/^'(.+)'!A:ZZ$/)[1]] })) } };
    return { data: { sheets: Object.keys(values).map((title, sheetId) => ({ properties: { title, sheetId } })) } };
  } };
  const sheets = createSheetsService({ settings: { spreadsheetId: 'fixture-workbook', timezone: 'Asia/Jakarta' }, auth });
  const copies = await sheets.studentFormulaCopies(3);
  assert.equal(copies.length, 4);
  await sheets.writeBatch([
    { table: 'students', rowNumber: 3, record: { id_siswa: 'sws_new', nama: '=literal', biaya_pelatihan: 1000 }, expected: null },
    { table: 'audit', rowNumber: 2, record: { id_log: 'log_new' }, expected: null },
  ], [], { formulaCopies: copies });
  assert.equal(posts.length, 1);
  const requests = posts[0].data.requests;
  assert.equal(requests.filter(item => item.copyPaste?.pasteType === 'PASTE_FORMULA').length, 4);
  assert.ok(requests.some(item => item.updateCells?.rows[0].values[0].userEnteredValue.stringValue === '=literal'));
  const studentId = Object.keys(values).indexOf('Siswa');
  const calculatedColumns = ['total_tagihan', 'total_dibayar', 'sisa_tagihan', 'status_pembayaran'].map(key => TABLES.students.required.indexOf(key));
  assert.ok(requests.filter(item => item.updateCells?.start.sheetId === studentId)
    .every(item => !calculatedColumns.includes(item.updateCells.start.columnIndex)));
});
