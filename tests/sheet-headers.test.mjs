import test from 'node:test';
import assert from 'node:assert/strict';
import { createSheetsService, TABLES } from '../server/sheets.mjs';
import { createDomain } from '../server/domain.mjs';
import { user } from './helpers.mjs';

function workbook(overrides) {
  const tables = Object.fromEntries(Object.entries(TABLES).map(([key, def]) =>
    [def.title, overrides[key] || [def.required]]));
  const writes = [];
  const auth = {
    async request({ method, url, data }) {
      if (method === 'POST') {
        writes.push(...data.data);
        return { data: {} };
      }
      const ranges = new URL(url).searchParams.getAll('ranges');
      return { data: { valueRanges: ranges.map(range => {
        const title = range.match(/^'(.+)'!A:ZZ$/)[1];
        assert.ok(tables[title], title);
        return { range, values: tables[title] };
      }) } };
    },
  };
  const sheets = createSheetsService({ settings: { spreadsheetId: 'fixture-workbook', timezone: 'Asia/Jakarta' }, auth });
  return { domain: createDomain({ sheets }), sheets, writes };
}

test('marketing writes sparse values into renamed date and note columns', async () => {
  const { domain, writes } = workbook({
    periods,
    visits: [
      ['ID SOWAN', 'ID PERIODE', 'ASAL SEKOLAH', 'TANGGAL', 'STATUS KUNJUNGAN', 'TINDAK LANJUT', 'ID SEKOLAH', 'TANGGAL ASLI', 'KETERANGAN', 'HASIL RUMUS', 'TANGGAL FOLLOWUP', 'UPDATED AT'],
      ['legacy', 'p1', 'Sekolah Lama', 46372.75, 'Done', '', '', 46370, 'lama', 42],
    ],
  });
  await domain.saveMarketing('visits', user, { periodId: 'p1', expectedUpdatedAt: '', notes: 'baru', followUpDate: '2026-12-19' }, 'marketing-edit-1', 'legacy');
  const [change, log] = writes;
  assert.equal(change.range, "'Rute Sowan'!A2:L2");
  assert.deepEqual(change.values[0].slice(0, 11), [null, null, null, null, null, null, null, null, 'baru', null, 46375]);
  assert.equal(typeof change.values[0][11], 'number');
  assert.equal(log.range, "'Log Aktivitas'!A2:I2");
});

const periods = [
  ['Status', ' ID  Periode ', 'Nama Periode', 'Dikunci', 'Tanggal Mulai', 'Created At'],
  ['Aktif', 'p1', '2026/2027', 'Tidak', '2026-01-01', '2026-01-02'],
];

test('dashboard reads mixed header styles and table-specific school and schedule names', async () => {
  const { domain, sheets } = workbook({
    periods,
    presentations: [
      ['ID PRESENTASI', 'ID SEKOLAH', 'ID PERIODE', 'NAMA SEKOLAH', 'PENGAJUAN AWAL', 'STATUS PENGAJUAN', 'FIX JADWAL', 'STATUS PRESENTASI'],
      ['pr1', 's1', 'p1', 'Sekolah A', '2099-01-01', 'Allowed', '', 'Scheduled'],
    ],
    visits: [
      ['ID SOWAN', 'id_sekolah', 'ID Periode', 'ASAL SEKOLAH', 'TIER', 'TANGGAL', 'STATUS KUNJUNGAN', 'TINDAK LANJUT'],
      ['v1', 's2', 'p1', 'Sekolah B', 'Tier 2', '2099-01-02', 'Planned', ''],
    ],
  });
  const dashboard = await domain.bootstrap();
  assert.equal(dashboard.currentPeriod.startDate, '2026-01-01');
  assert.equal(dashboard.currentPeriod.createdAt, '2026-01-02');
  assert.equal(dashboard.summary.presentations.statuses.Allowed, 1);
  assert.equal(dashboard.summary.visits.total, 1);
  assert.deepEqual(dashboard.agenda.map(item => item.title), ['Sekolah A', 'Sekolah B']);
  assert.equal((await sheets.readTables()).visits.records[0].tier_sumber, 'Tier 2');
});

test('existing snake_case presentation and visit headers still resolve', async () => {
  const { sheets } = workbook({
    periods,
    presentations: [TABLES.presentations.required, ['pr1', 's1', 'p1', 'Sekolah A', '2099-01-01', 'Allowed', '', 'Scheduled']],
    visits: [TABLES.visits.required, ['v1', 's2', 'p1', 'Sekolah B', '2099-01-02', 'Planned', '']],
  });
  const tables = await sheets.readTables();
  assert.equal(tables.presentations.records[0].nama_sekolah_sumber, 'Sekolah A');
  assert.equal(tables.presentations.records[0].pengajuan_jadwal, '2099-01-01');
  assert.equal(tables.visits.records[0].nama_sekolah_sumber, 'Sekolah B');
});

test('an edit follows physical column order and skips workbook-only fields', async () => {
  const { domain, writes } = workbook({
    periods,
    schools: [
      ['TIER', 'Daerah', 'Nama Sekolah', 'id_sekolah', '', 'Skor Formula', 'Created At', 'Updated At', 'Guru BK/BKK', 'Jabatan', 'WhatsApp', 'Keterangan'],
      ['Tier 1', 'Cilacap', 'Sekolah A', 's1', '', 42, 46000, 46001],
    ],
    segments: [['Tier', 'ID PERIODE', 'ID SEKOLAH', 'ID SEGMENTASI', 'TARGET SISWA', 'Evaluasi', 'Keterangan', 'Created At', 'Updated At']],
    audit: [['Request ID', 'Ringkasan Perubahan', 'Aksi', 'Entitas', 'ID Referensi', 'ID Periode', 'ID Pengguna', 'Timestamp', 'ID Log']],
  });
  await domain.saveSchool(user, { name: 'Sekolah Baru', region: 'Cilacap', periodId: 'p1', tier: 'Tier 2', expectedUpdatedAt: '46001' }, 'header-edit-001', 's1');
  const [school, segment, log] = writes;
  assert.equal(school.range, "'Sekolah'!A2:L2");
  assert.deepEqual(school.values[0].slice(0, 7), [null, 'Cilacap', 'Sekolah Baru', 's1', null, null, 46000]);
  assert.equal(typeof school.values[0][7], 'number');
  assert.deepEqual(segment.values[0].slice(0, 3), ['Tier 2', 'p1', 's1']);
  assert.equal(log.values[0][0], 'header-edit-001');
  assert.deepEqual(log.values[0].slice(2, 7), ['UPDATE', 'Sekolah', 's1', 'p1', user.id]);
});

test('missing or ambiguous required fields identify the worksheet and prevent writes', async () => {
  for (const headers of [
    ['Nama Periode', 'Status', 'Dikunci'],
    ['ID Periode', 'id_periode', 'Nama Periode', 'Status', 'Dikunci'],
  ]) {
    const { sheets, writes } = workbook({ periods: [headers] });
    await assert.rejects(sheets.writeBatch([{ table: 'periods', rowNumber: 2, record: {} }]), error =>
      error.code === 'SHEET_SCHEMA_INVALID' && /worksheet Periode/.test(error.publicMessage) && /id_periode/.test(error.publicMessage));
    assert.equal(writes.length, 0);
  }
});
