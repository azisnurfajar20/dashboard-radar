import express from 'express';
import { createServer } from 'vite';
import { createApp } from '../server/app.mjs';
import { createSheetFixture, period, school, user } from '../tests/helpers.mjs';
import { requestStatuses, presentationSystems, presentationStatuses } from '../src/marketing-fields.js';

const agendaSizes = [1, 5, 20];
const fixture = createSheetFixture({
  periods: [period(), period({ id_periode: 'prd_locked', nama_periode: 'Arsip', status: 'Ditutup', dikunci: 'Ya' }),
    period({ id_periode: 'prd_calendar', nama_periode: 'Kalender Uji', status: 'Ditutup', dikunci: 'Ya' }),
    period({ id_periode: 'prd_charts', nama_periode: 'Grafik Uji', status: 'Ditutup', dikunci: 'Ya',
      tanggal_mulai: '2026-01-01', tanggal_selesai: '2026-03-31' }),
    ...agendaSizes.map(count => period({ id_periode: `prd_agenda_${count}`, nama_periode: `Agenda ${count}`, status: 'Ditutup', dikunci: 'Ya' }))],
  schools: [school(), school({ 'ID SEKOLAH': 'sch_2', 'NAMA SEKOLAH': 'SMK Pangandaran', DAERAH: 'Pangandaran' })],
  presentations: [
    ...Array.from({ length: 23 }, (_, index) => ({ id_presentasi: `prs_p_${index}`, id_periode: 'prd_2026', id_sekolah: 'sch_2',
      pengajuan_jadwal: '2026-12-18', status_pengajuan: requestStatuses[index % requestStatuses.length],
      sistem_presentasi: presentationSystems[index % presentationSystems.length],
      status_presentasi: presentationStatuses[index % presentationStatuses.length] })),
    { id_presentasi: 'prs_c', id_periode: 'prd_2026', id_sekolah: 'sch_1', pengajuan_jadwal: '2026-12-18', status_pengajuan: 'Allowed', status_presentasi: 'Scheduled' },
    { id_presentasi: 'prs_legacy', id_periode: 'prd_2026', nama_sekolah_sumber: 'A Sekolah Lama', pengajuan_jadwal: '2026-12-18',
      status_pengajuan: 'Arsip Lama', sistem_presentasi: 'Sistem Lama', status_presentasi: '' },
    { id_presentasi: 'prs_calendar_final', id_periode: 'prd_calendar', id_sekolah: 'sch_1',
      pengajuan_jadwal: '2026-12-16', fix_jadwal: '2026-12-18', status_presentasi: 'Scheduled' },
    { id_presentasi: 'prs_calendar_tentative', id_periode: 'prd_calendar', id_sekolah: 'sch_2', pengajuan_jadwal: '2026-12-18' },
    { id_presentasi: 'prs_calendar_other', id_periode: 'prd_calendar', id_sekolah: 'sch_2', pengajuan_jadwal: '2026-12-19' },
    { id_presentasi: 'prs_chart_1', id_periode: 'prd_charts', pengajuan_jadwal: '2026-01-10', fix_jadwal: '2026-02-12' },
    { id_presentasi: 'prs_chart_2', id_periode: 'prd_charts', pengajuan_jadwal: '2026-02-15' },
  ],
  visits: [
    { id_sowan: 'sow_chart_1', id_periode: 'prd_charts', tanggal: '2026-01-05' },
    { id_sowan: 'sow_chart_2', id_periode: 'prd_charts', tanggal: '2026-03-07' },
    ...['2026-12-17', '2026-12-18', '2026-12-18', ...Array(12).fill('2026-12-21')]
      .map((tanggal, index) => ({ id_sowan: `sow_calendar_${index}`, id_periode: 'prd_calendar',
        id_sekolah: 'sch_1', tanggal, status_kunjungan: 'Planned' })),
    ...agendaSizes.flatMap(count => Array.from({ length: count }, (_, index) => ({
      id_sowan: `sow_agenda_${count}_${index}`, id_periode: `prd_agenda_${count}`,
      nama_sekolah_sumber: `Sekolah Agenda ${String(index + 1).padStart(2, '0')}`,
      tanggal: new Date(Date.now() + (index + 2) * 86_400_000).toISOString(), status_kunjungan: 'Planned',
    }))),
  ],
  candidates: [{ id_casis: 'cas_fixture', id_periode: 'prd_2026', id_sekolah: 'sch_1', nama: 'Calon Uji',
    no_handphone: '08000000000', gelombang: 'Gelombang 1', status: 'New Lead', tanggal_masuk: '2026-12-17' },
    { id_casis: 'cas_chart_1', id_periode: 'prd_charts', status: 'New Lead', tanggal_masuk: '2026-01-12' },
    { id_casis: 'cas_chart_2', id_periode: 'prd_charts', status: 'Accepted', tanggal_masuk: '2026-02-12' },
    { id_casis: 'cas_chart_3', id_periode: 'prd_charts', status: '', tanggal_masuk: '' }],
  students: [{ id_siswa: 'sws_fixture', id_periode: 'prd_2026', id_casis: '', id_sekolah: 'sch_1', nama: 'Siswa Uji',
    gelombang: 'Gelombang 1', status_registrasi: 'Confirmed', tanggal_registrasi: '2026-12-17',
    biaya_pelatihan: 1000000, biaya_kost: 0, total_tagihan: 1000000, total_dibayar: '', sisa_tagihan: 1000000, status_pembayaran: 'Belum Bayar' },
    { id_siswa: 'sws_chart_1', id_periode: 'prd_charts', tanggal_registrasi: '2026-02-10', biaya_pelatihan: 1000000, sisa_tagihan: 800000 },
    { id_siswa: 'sws_chart_2', id_periode: 'prd_charts', tanggal_registrasi: '2026-03-10', biaya_pelatihan: 500000, sisa_tagihan: 0 }],
  payments: [{ id_pembayaran: 'pay_chart_1', id_periode: 'prd_charts', id_siswa: 'sws_chart_1', nominal: 200000 },
    { id_pembayaran: 'pay_chart_2', id_periode: 'prd_charts', id_siswa: 'sws_chart_2', nominal: 500000 }],
  followups: [{ id_followup: 'fol_fixture', id_periode: 'prd_2026', tipe_referensi: 'Casis', id_casis: 'cas_fixture',
    tanggal: '2026-12-17', kanal: 'WhatsApp', status: 'Planned', tanggal_followup: '2027-01-01' }],
});
fixture.tables.audit.records.push({ rowNumber: 2, id_log: 'log_fixture', id_periode: 'prd_2026',
  timestamp: '2026-12-18T08:00:00Z', aksi: 'UPDATE', entitas: 'Sekolah', ringkasan_perubahan: 'Log uji tetap tersedia' });
const write = fixture.sheets.writeBatch;
fixture.sheets.writeBatch = async (...args) => {
  await write(...args);
  for (const student of fixture.tables.students.records) {
    const total = Number(student.biaya_pelatihan || 0) + Number(student.biaya_kost || 0);
    const payments = fixture.tables.payments.records.filter(row => row.id_siswa === student.id_siswa);
    const paid = payments.reduce((sum, row) => sum + Number(row.nominal || 0), 0);
    Object.assign(student, { total_tagihan: total, total_dibayar: payments.length ? paid : '', sisa_tagihan: total - paid,
      status_pembayaran: !payments.length ? 'Belum Bayar' : paid >= total ? 'Lunas' : 'Cicilan' });
  }
};
const access = { async principalFromToken(token) {
  if (token === 'fixture-owner') return user;
  throw Object.assign(new Error('Forbidden'), { status: 403, code: 'OWNER_ONLY' });
} };
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const app = express();
app.use(createApp({ sheets: fixture.sheets, access, settings: { serverless: true, port: 4175 } }));
app.use(async (req, res, next) => {
  if (req.method !== 'GET' || !req.headers.accept?.includes('text/html')) return next();
  try {
    const html = await vite.transformIndexHtml(req.originalUrl, '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/browser-fixture.jsx"></script></body></html>');
    res.type('html').send(html);
  } catch (error) { next(error); }
});
app.use(vite.middlewares);
app.listen(4175, '127.0.0.1', () => console.log('Browser fixture ready at http://127.0.0.1:4175'));
