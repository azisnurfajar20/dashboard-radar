import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardCharts } from '../server/dashboard-charts.mjs';
import { createDomain } from '../server/domain.mjs';
import { createSheetFixture, period } from './helpers.mjs';

const id = 'prd_2026';
const row = fields => ({ id_periode: id, ...fields });
const selected = { id, startDate: '2026-01-01', endDate: '2026-03-31' };

test('dashboard charts aggregate dates, statuses and payments once within the selected period', async () => {
  const fixture = createSheetFixture({
    periods: [period({ tanggal_mulai: selected.startDate, tanggal_selesai: selected.endDate })],
    visits: [row({ id_sowan: 'v1', tanggal: '2026-01-12' }), row({ id_sowan: 'v2', tanggal: '' }),
      row({ id_sowan: 'other', id_periode: 'other', tanggal: '2026-03-01' })],
    presentations: [row({ id_presentasi: 'p1', pengajuan_jadwal: '2026-01-10', fix_jadwal: '2026-02-10' }),
      row({ id_presentasi: 'p2', pengajuan_jadwal: '2026-03-10', fix_jadwal: '' })],
    candidates: [row({ id_casis: 'c1', tanggal_masuk: '2026-01-01', status: 'Accepted' }),
      row({ id_casis: 'c2', tanggal_masuk: '', status: '' }), row({ id_casis: 'c3', tanggal_masuk: 46055, status: 'Status Lama' })],
    students: [row({ id_siswa: 's1', tanggal_registrasi: '2026-02-01', sisa_tagihan: 800000 }),
      row({ id_siswa: 's2', tanggal_registrasi: '2026-03-01', sisa_tagihan: 0 })],
    payments: [row({ id_pembayaran: 'p1', id_siswa: 's1', nominal: 200000 }),
      row({ id_pembayaran: 'p2', id_siswa: 's2', nominal: 500000 }),
      row({ id_pembayaran: 'other', id_periode: 'other', id_siswa: 's1', nominal: 999999 })],
  });
  const charts = (await createDomain({ sheets: fixture.sheets }).bootstrap(id)).summary.charts;
  assert.deepEqual(charts.series.map(({ month, visits, presentations, students }) => [month, visits, presentations, students]), [
    ['2026-01', 1, 0, 0], ['2026-02', 0, 1, 1], ['2026-03', 0, 1, 1],
  ]);
  assert.equal(charts.series.reduce((sum, value) => sum + value.candidates, 0), 2);
  assert.equal(charts.undated.visits, 1);
  assert.equal(charts.undated.candidates, 1);
  assert.deepEqual(charts.status.values.map(item => item.status).sort(), ['Accepted', 'Belum diisi', 'Status Lama'].sort());
  assert.deepEqual(charts.payment, { hasData: true, paid: 700000, balance: 800000, issue: false });
  assert.equal(fixture.writes.length, 0);
});

test('empty, zero, missing and duplicate payment data remain distinguishable', () => {
  const { tables } = createSheetFixture();
  let charts = dashboardCharts(tables, selected);
  assert.deepEqual(charts.series, []);
  assert.deepEqual(charts.payment, { hasData: false, paid: null, balance: null, issue: false });
  tables.students.records = [row({ id_siswa: 's1', sisa_tagihan: 0 })];
  charts = dashboardCharts(tables, selected);
  assert.deepEqual(charts.payment, { hasData: true, paid: 0, balance: 0, issue: false });
  tables.students.records[0].sisa_tagihan = '';
  tables.payments.records = [row({ id_pembayaran: 'p1', id_siswa: 'missing', nominal: 100 })];
  charts = dashboardCharts(tables, selected);
  assert.deepEqual(charts.payment, { hasData: true, paid: null, balance: null, issue: true });
  tables.students.records[0].sisa_tagihan = -50;
  tables.payments.records = [row({ id_pembayaran: 'p1', id_siswa: 's1', nominal: 100 }),
    row({ id_pembayaran: 'p1', id_siswa: 's1', nominal: 100 })];
  charts = dashboardCharts(tables, selected);
  assert.deepEqual(charts.payment, { hasData: true, paid: null, balance: -50, issue: true });
});

test('missing and duplicate IDs do not double count chart entries', () => {
  const { tables } = createSheetFixture({ candidates: [row({ id_casis: 'c1', status: 'Accepted' }),
    row({ id_casis: 'c1', status: 'New Lead' }), row({ id_casis: 'c2', status: 'New Lead' })] });
  const charts = dashboardCharts(tables, selected);
  assert.equal(charts.status.total, 1);
  assert.equal(charts.status.duplicates, true);
  assert.equal(charts.undated.candidates, 1);
});

test('repeated marketing IDs count once using the first worksheet row', () => {
  const { tables } = createSheetFixture({
    visits: [row({ id_sowan: 'v1', tanggal: '2026-01-01' }), row({ id_sowan: 'v1', tanggal: '2026-02-01' })],
    presentations: [row({ id_presentasi: 'p1', pengajuan_jadwal: '2026-03-01' }),
      row({ id_presentasi: 'p1', pengajuan_jadwal: '2026-02-01' })],
  });
  const charts = dashboardCharts(tables, selected);
  assert.equal(charts.marketing.total, 2);
  assert.equal(charts.marketing.duplicates, true);
  assert.deepEqual(charts.series.map(({ visits, presentations }) => [visits, presentations]), [[1, 0], [0, 0], [0, 1]]);
});

test('large periods aggregate independently and preserve zero months', () => {
  const { tables } = createSheetFixture({
    visits: Array.from({ length: 500 }, (_, index) => row({ id_sowan: `v${index}`, tanggal: '2026-01-10' })),
    candidates: Array.from({ length: 300 }, (_, index) => row({ id_casis: `c${index}`, status: 'New Lead', tanggal_masuk: '2026-03-10' })),
  });
  const charts = dashboardCharts(tables, selected);
  assert.equal(charts.series[0].visits, 500);
  assert.equal(charts.series[1].visits + charts.series[1].candidates, 0);
  assert.equal(charts.series[2].candidates, 300);
  assert.deepEqual(charts.status.values, [{ status: 'New Lead', count: 300 }]);
  assert.deepEqual(dashboardCharts(tables, { ...selected, id: 'other' }).series, []);
});
