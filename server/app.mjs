import express from 'express';
import { isIP } from 'node:net';
import path from 'node:path';
import helmet from 'helmet';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { config } from './config.mjs';
import { createSheetsService } from './sheets.mjs';
import { createAccessService } from './access.mjs';
import { createDomain } from './domain.mjs';

const publicMessages = {
  SUPABASE_NOT_CONFIGURED: 'Supabase Auth belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.',
  SUPABASE_UNAVAILABLE: 'Supabase Auth sedang tidak dapat dihubungi. Coba lagi beberapa saat.',
  SESSION_EXPIRED: 'Sesi Anda berakhir. Silakan masuk kembali.',
  OWNER_NOT_CONFIGURED: 'Isi RADAR_OWNER_USER_ID di konfigurasi server dengan User UID akun pemilik.',
  OWNER_ONLY: 'Akses RADAR khusus untuk akun pemilik.',
  SHEETS_NOT_CONFIGURED: 'Credential Google Sheets belum dikonfigurasi di server.',
  SERVICE_ACCOUNT_INVALID: 'Credential Google Service Account tidak valid.',
  SHEETS_ACCESS_DENIED: 'Service Account belum memiliki akses ke spreadsheet RADAR. Berikan akses Editor pada spreadsheet.',
  SPREADSHEET_NOT_FOUND: 'Spreadsheet RADAR tidak ditemukan. Periksa Spreadsheet ID dan akses Service Account.',
  SPREADSHEET_ID_INVALID: 'Spreadsheet ID tidak valid.',
  SHEETS_RATE_LIMIT: 'Google Sheets sedang membatasi permintaan. Coba lagi beberapa saat.',
  SHEETS_REQUEST_FAILED: 'Google Sheets tidak dapat dihubungi. Periksa koneksi dan konfigurasi.',
  SHEETS_RESPONSE_INVALID: 'Google Sheets mengembalikan respons yang tidak sesuai.',
  SHEET_SCHEMA_INVALID: 'Header worksheet RADAR tidak sesuai dengan pemetaan aplikasi. Periksa worksheet tanpa mengubah data.',
  PERIODS_EMPTY: 'Belum ada periode pada worksheet Periode. Tambahkan periode terlebih dahulu.',
  PERIOD_NOT_FOUND: 'Periode tidak ditemukan.',
  PERIOD_REQUIRED: 'Pilih periode sebelum menyimpan perubahan.',
  PERIOD_LOCKED: 'Periode terkunci. Perubahan data ditolak.',
  ACTIVE_PERIOD_LOCKED: 'Periode aktif lain masih terkunci. Buka kuncinya sebelum mengaktifkan periode ini.',
  DUPLICATE_PERIOD: 'Nama periode tersebut sudah digunakan.',
  INVALID_PERIOD_NAME: 'Nama periode wajib diisi dan maksimal 200 karakter.',
  INVALID_DATE: 'Format tanggal tidak valid.',
  INVALID_DATE_RANGE: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
  SOURCE_PERIOD_REQUIRED: 'Pilih periode sumber untuk menyalin segmentasi.',
  SEGMENT_COPY_CONFLICT: 'Penyalinan segmentasi dibatalkan karena ditemukan referensi sekolah yang tidak valid atau duplikat.',
  DUPLICATE_SEGMENTATION: 'Segmentasi sekolah untuk periode ini terduplikasi. Perbaiki data terlebih dahulu.',
  INVALID_BODY: 'Data yang dikirim tidak valid.',
  UNKNOWN_FIELD: 'Form memuat kolom yang tidak dikenali.',
  INVALID_NAME: 'Nama sekolah wajib diisi dan maksimal 200 karakter.',
  INVALID_REGION: 'Daerah wajib diisi.',
  INVALID_WHATSAPP: 'Nomor WhatsApp hanya boleh berisi angka dan tanda +, spasi, tanda kurung, atau tanda hubung.',
  INVALID_TIER: 'Pilih Tier yang tersedia.',
  INVALID_FIELD: 'Nilai kolom tidak sesuai atau lebih dari 2.000 karakter.',
  INVALID_MONTH: 'Bulan kalender tidak valid.',
  INVALID_STATUS: 'Pilih status atau sistem presentasi yang tersedia di worksheet.',
  INVALID_SCHOOL_REFERENCE: 'Pilih sekolah yang terdaftar di Database Sekolah.',
  VISIT_DATE_REQUIRED: 'Tanggal kunjungan wajib diisi.',
  INVALID_REQUEST_ID: 'Permintaan tidak dapat diproses. Muat ulang halaman dan coba kembali.',
  DUPLICATE_REQUEST: 'Permintaan ini sudah pernah diproses.',
  DUPLICATE_SCHOOL: 'Sekolah dengan nama dan daerah tersebut sudah ada.',
  DUPLICATE_ID: 'ID data terduplikasi. Periksa spreadsheet sebelum melanjutkan.',
  DATA_CONFLICT: 'Data berubah sejak halaman dibuka. Muat ulang sebelum menyimpan perubahan.',
  DATA_NOT_FOUND: 'Data tidak ditemukan.',
  INVALID_PERIOD_ACTION: 'Tindakan periode tidak dikenal.',
  EMPTY_WRITE: 'Tidak ada perubahan untuk disimpan.',
  INVALID_WRITE: 'Perubahan tidak dapat disimpan.',
  INVALID_ADMISSION_REFERENCE: 'Referensi tidak ditemukan atau tidak sesuai dengan periode dan jenis data.',
  ADMISSION_NAME_REQUIRED: 'Nama wajib diisi.',
  ADMISSION_DATE_REQUIRED: 'Tanggal dan data wajib kegiatan perlu diisi.',
  INVALID_AMOUNT: 'Nominal Rupiah tidak valid.',
  DUPLICATE_CANDIDATE: 'Calon siswa dengan nama dan nomor yang sama sudah tercatat pada periode ini.',
  DUPLICATE_REGISTRATION: 'Calon siswa ini sudah terdaftar pada periode tersebut.',
  STUDENT_FORMULA_UNAVAILABLE: 'Rumus Siswa belum tersedia sebagai acuan. Periksa worksheet sebelum menambah siswa.',
  STUDENT_FORMULA_CONFLICT: 'Kolom rumus pada baris baru sudah berisi data. Periksa worksheet terlebih dahulu.',
};

const accessError = (status, code) => Object.assign(new Error(code), { status, code });

export function createApp({ settings = config, sheets = createSheetsService({ settings }), access, domain } = {}) {
  const api = express();
  const dataAccess = access || createAccessService({ settings });
  const operations = domain || createDomain({ sheets });
  const rateLimitOptions = { windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false };
  if (settings.serverless) {
    // Vercel overwrites this header with the client IP before invoking the function.
    rateLimitOptions.keyGenerator = req => {
      const forwardedIp = req.get('x-forwarded-for')?.trim() || '';
      return ipKeyGenerator(isIP(forwardedIp) ? forwardedIp : req.ip);
    };
  }
  const authLimiter = rateLimit(rateLimitOptions);
  const writeLimiter = rateLimit(rateLimitOptions);

  api.disable('x-powered-by');
  api.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  api.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use('/api', express.json({ limit: '48kb', strict: true }));
  api.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('Origin');
    let source;
    try { source = new URL(origin); } catch { return res.status(403).json({ error: 'Permintaan harus berasal dari dashboard yang sama.' }); }
    const localOrigins = new Set([
      `http://127.0.0.1:5173`, `http://localhost:5173`, `http://127.0.0.1:${settings.port}`,
      `http://localhost:${settings.port}`, settings.appOrigin,
    ].filter(Boolean));
    const sameDeployedHost = source.host === req.get('host') && source.protocol === (req.get('x-forwarded-proto') || req.protocol) + ':';
    if (!localOrigins.has(source.origin) && !(settings.serverless && sameDeployedHost)) {
      return res.status(403).json({ error: 'Permintaan harus berasal dari dashboard yang sama.' });
    }
    if (req.get('Sec-Fetch-Site') === 'cross-site') return res.status(403).json({ error: 'Permintaan lintas situs ditolak.' });
    if (!req.is('application/json')) return res.status(415).json({ error: 'Gunakan format JSON.' });
    next();
  });

  api.get('/api/health', async (_req, res) => res.json({
    ok: true,
    app: settings.appName,
    timezone: settings.timezone,
    authConfigured: Boolean(settings.supabaseUrl && settings.supabaseAnonKey && settings.ownerUserId),
    sheetsConfigured: sheets.isConfigured ? await sheets.isConfigured() : false,
  }));

  async function requireOwner(req, res, next) {
    try {
      const match = /^Bearer\s+(.+)$/i.exec(req.get('Authorization') || '');
      if (!match) throw accessError(401, 'SESSION_EXPIRED');
      req.user = await dataAccess.principalFromToken(match[1]);
      next();
    } catch (error) { next(error); }
  }

  api.use('/api/auth/me', authLimiter);
  api.use('/api', requireOwner);
  api.get('/api/auth/me', (req, res) => res.json({ user: req.user }));
  api.get('/api/bootstrap', async (req, res, next) => {
    try { res.json(await operations.bootstrap(String(req.query.periodId || ''))); } catch (error) { next(error); }
  });
  api.get('/api/periods', async (req, res, next) => {
    try { res.json({ records: (await operations.bootstrap(String(req.query.periodId || ''))).periods }); } catch (error) { next(error); }
  });
  api.post('/api/periods', writeLimiter, async (req, res, next) => {
    try { res.status(201).json(await operations.createPeriod(req.user, req.body, req.get('Idempotency-Key') || req.body.requestId)); } catch (error) { next(error); }
  });
  api.patch('/api/periods/:id', writeLimiter, async (req, res, next) => {
    try { res.json(await operations.updatePeriod(req.user, req.params.id, req.body, req.get('Idempotency-Key') || req.body.requestId)); } catch (error) { next(error); }
  });
  api.post('/api/periods/:id/actions', writeLimiter, async (req, res, next) => {
    try { res.json(await operations.periodAction(req.user, req.params.id, req.body?.action, req.get('Idempotency-Key') || req.body?.requestId)); } catch (error) { next(error); }
  });
  api.get('/api/schools', async (req, res, next) => {
    try { res.json(await operations.listSchools(req.user, req.query)); } catch (error) { next(error); }
  });
  api.post('/api/schools', writeLimiter, async (req, res, next) => {
    try { res.status(201).json(await operations.saveSchool(req.user, req.body, req.get('Idempotency-Key') || req.body.requestId)); } catch (error) { next(error); }
  });
  api.patch('/api/schools/:id', writeLimiter, async (req, res, next) => {
    try { res.json(await operations.saveSchool(req.user, req.body, req.get('Idempotency-Key') || req.body.requestId, req.params.id)); } catch (error) { next(error); }
  });
  for (const type of ['visits', 'presentations']) {
    const route = `/api/${type}`;
    api.get(route, async (req, res) => res.json(await operations.listMarketing(type, req.query)));
    api.post(route, writeLimiter, async (req, res) => {
      res.status(201).json(await operations.saveMarketing(type, req.user, req.body, req.get('Idempotency-Key')));
    });
    api.patch(route + '/:id', writeLimiter, async (req, res) => {
      res.json(await operations.saveMarketing(type, req.user, req.body, req.get('Idempotency-Key'), req.params.id));
    });
  }
  for (const type of ['candidates', 'followups', 'students', 'payments']) {
    const route = '/api/' + type;
    api.get(route, async (req, res) => res.json(await operations.listAdmissions(type, req.query)));
    api.post(route, writeLimiter, async (req, res) => {
      res.status(201).json(await operations.saveAdmission(type, req.user, req.body, req.get('Idempotency-Key')));
    });
    api.patch(route + '/:id', writeLimiter, async (req, res) => {
      res.json(await operations.saveAdmission(type, req.user, req.body, req.get('Idempotency-Key'), req.params.id));
    });
  }
  api.get('/api/calendar', async (req, res) => res.json(await operations.calendar(req.query)));
  api.get('/api/logs', async (req, res, next) => {
    try { res.json(await operations.auditLog(req.query)); } catch (error) { next(error); }
  });
  api.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));

  if (!settings.serverless) {
    const dist = path.join(settings.projectRoot, 'dist');
    api.use(express.static(dist, { index: false, dotfiles: 'deny' }));
    api.get('/{*path}', (_req, res, next) => res.sendFile(path.join(dist, 'index.html'), error => error && next(error)));
  }

  api.use((error, _req, res, _next) => {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 503;
    const code = String(error.code || (error.type === 'entity.parse.failed' ? 'INVALID_BODY' : 'SHEETS_REQUEST_FAILED'));
    if (!error.code) console.error(JSON.stringify({ event: 'request_failed', code, status }));
    const schemaMessage = code === 'SHEET_SCHEMA_INVALID' && error.publicMessage;
    res.status(status).json({ error: schemaMessage || publicMessages[code] || 'Permintaan tidak dapat diproses. Periksa data dan coba kembali.' });
  });
  return api;
}

export const app = createApp();
