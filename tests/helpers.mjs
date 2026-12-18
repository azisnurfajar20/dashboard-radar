import { TABLES } from '../server/sheets.mjs';

export function createSheetFixture({ periods, schools, segments, visits, presentations, candidates, followups, students, payments } = {}) {
  const tables = Object.fromEntries(Object.entries(TABLES).map(([key, definition]) => [key, {
    definition,
    headers: key === 'schools' ? [...definition.required.slice(0, 3), 'TIER', ...definition.required.slice(3)]
      : [...definition.required, ...(definition.optional || [])],
    records: [],
  }]));
  const insert = (key, rows = []) => {
    tables[key].records = rows.map((row, index) => ({ rowNumber: index + 2, ...row }));
  };
  insert('periods', periods);
  insert('schools', schools);
  insert('segments', segments);
  insert('visits', visits);
  insert('presentations', presentations);
  insert('candidates', candidates);
  insert('followups', followups);
  insert('students', students);
  insert('payments', payments);
  const writes = [];
  const sheets = {
    async readTables() { return tables; },
    async getRequest(requestId) { return tables.audit.records.find(row => row.request_id === requestId); },
    async studentFormulaCopies() { return []; },
    async writeBatch(operations) {
      writes.push(operations);
      for (const operation of operations) {
        const table = tables[operation.table];
        const index = table.records.findIndex(row => row.rowNumber === operation.rowNumber);
        const record = { rowNumber: operation.rowNumber, ...operation.record };
        if (index < 0) table.records.push(record);
        else table.records[index] = { ...table.records[index], ...record };
      }
    },
  };
  return { tables, sheets, writes };
}

export const user = Object.freeze({ id: 'a06dce0e-ba43-4c95-97e9-a22c89391f92', name: 'Pemilik RADAR', email: 'owner@example.test' });
export const period = (overrides = {}) => ({
  id_periode: 'prd_2026', nama_periode: '2026/2027', tanggal_mulai: '', tanggal_selesai: '',
  status: 'Aktif', dikunci: 'Tidak', keterangan: '', created_at: '', updated_at: '', ...overrides,
});
export const school = (overrides = {}) => ({
  'ID SEKOLAH': 'sch_1', 'NAMA SEKOLAH': 'SMK Contoh', TIER: 'Tier 1', DAERAH: 'Cilacap',
  'GURU BK/BKK': '', JABATAN: '', WHATSAPP: '', KETERANGAN: '', created_at: '', updated_at: '', ...overrides,
});
export const segmentation = (overrides = {}) => ({
  id_segmentasi: 'seg_1', id_sekolah: 'sch_1', id_periode: 'prd_2026', tier: 'Tier 1',
  target_siswa: '24', evaluasi: 'catatan lama', keterangan: 'catatan lama', created_at: '', updated_at: '', ...overrides,
});
