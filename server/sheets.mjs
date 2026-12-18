import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { JWT } from 'google-auth-library';
import { config as defaultConfig } from './config.mjs';

export const TABLES = Object.freeze({
  periods: {
    title: 'Periode', id: 'id_periode', required: ['id_periode', 'nama_periode', 'status', 'dikunci'],
    optional: ['tanggal_mulai', 'tanggal_selesai', 'keterangan', 'created_at', 'updated_at'],
  },
  schools: { title: 'Sekolah', id: 'ID SEKOLAH', required: ['ID SEKOLAH', 'NAMA SEKOLAH', 'DAERAH', 'GURU BK/BKK', 'JABATAN', 'WHATSAPP', 'KETERANGAN', 'created_at', 'updated_at'] },
  segments: { title: 'Segmentasi Sekolah', id: 'id_segmentasi', required: ['id_segmentasi', 'id_sekolah', 'id_periode', 'tier', 'target_siswa', 'evaluasi', 'keterangan', 'created_at', 'updated_at'] },
  presentations: {
    title: 'Pengajuan Presentasi', id: 'id_presentasi',
    required: ['id_presentasi', 'id_sekolah', 'id_periode', 'nama_sekolah_sumber', 'pengajuan_jadwal', 'status_pengajuan', 'fix_jadwal', 'status_presentasi'],
    optional: ['jadwal_asli', 'sistem_presentasi', 'tanggal_realisasi', 'jumlah_peserta', 'jumlah_kontak', 'keterangan', 'created_at', 'updated_at'],
    aliases: { 'NAMA SEKOLAH': 'nama_sekolah_sumber', 'PENGAJUAN AWAL': 'pengajuan_jadwal' },
  },
  visits: {
    title: 'Rute Sowan', id: 'id_sowan',
    required: ['id_sowan', 'id_sekolah', 'id_periode', 'nama_sekolah_sumber', 'tanggal', 'status_kunjungan', 'tindak_lanjut'],
    optional: ['tier_sumber', 'tanggal_asli', 'tanggal_followup', 'keterangan', 'created_at', 'updated_at'],
    aliases: { 'ASAL SEKOLAH': 'nama_sekolah_sumber', TIER: 'tier_sumber' },
  },
  candidates: {
    title: 'Casis', id: 'id_casis', required: ['id_casis', 'id_sekolah', 'id_presentasi', 'id_periode', 'nama', 'no_handphone', 'gelombang', 'status', 'keterangan', 'tanggal_masuk', 'tanggal_followup'],
    optional: ['created_at', 'updated_at'],
  },
  followups: {
    title: 'Followup', id: 'id_followup', required: ['id_followup', 'tipe_referensi', 'id_sekolah', 'id_casis', 'tanggal', 'kanal', 'hasil', 'tindak_lanjut', 'tanggal_followup', 'status', 'pic', 'id_periode'], optional: ['updated_at'],
  },
  students: {
    title: 'Siswa', id: 'id_siswa', required: ['id_siswa', 'id_casis', 'id_sekolah', 'id_periode', 'nama', 'gelombang', 'status_registrasi', 'tanggal_registrasi', 'biaya_pelatihan', 'biaya_kost', 'total_tagihan', 'total_dibayar', 'sisa_tagihan', 'status_pembayaran'], optional: ['created_at', 'updated_at'],
  },
  payments: {
    title: 'Pembayaran', id: 'id_pembayaran', required: ['id_pembayaran', 'id_siswa', 'tanggal', 'jenis_pembayaran', 'tahap', 'nominal', 'bukti_pembayaran', 'keterangan', 'id_periode'], optional: ['created_at', 'updated_at'],
  },
  audit: { title: 'Log Aktivitas', id: 'id_log', required: ['id_log', 'timestamp', 'id_pengguna', 'id_periode', 'aksi', 'entitas', 'id_referensi', 'ringkasan_perubahan', 'request_id'] },
});

const scope = 'https://www.googleapis.com/auth/spreadsheets';
const apiBase = 'https://sheets.googleapis.com/v4/spreadsheets/';
const trim = value => String(value ?? '').trim();
const appError = (status, code) => Object.assign(new Error(code), { status, code });

const headerKey = value => trim(value).normalize('NFKC').toLowerCase().replace(/[\s_]+/g, ' ');

function rowsToTable(raw, definition) {
  const fields = [...definition.required, ...(definition.optional || [])];
  const byLabel = new Map(fields.map(field => [headerKey(field), field]));
  for (const [label, field] of Object.entries(definition.aliases || {})) byLabel.set(headerKey(label), field);
  // Keep physical column positions, including gaps and workbook-only columns.
  const headers = (raw[0] || []).map(label => byLabel.get(headerKey(label)) ?? null);
  const named = headers.filter(Boolean);
  const missing = definition.required.filter(field => !named.includes(field));
  const duplicates = [...new Set(named.filter((field, index) => named.indexOf(field) !== index))];
  if (missing.length || duplicates.length) {
    const details = [
      missing.length && `Kolom wajib belum ditemukan: ${missing.join(', ')}.`,
      duplicates.length && `Beberapa kolom merujuk ke field yang sama: ${duplicates.join(', ')}.`,
    ].filter(Boolean).join(' ');
    throw Object.assign(appError(503, 'SHEET_SCHEMA_INVALID'), { publicMessage: `Periksa header worksheet ${definition.title}. ${details}` });
  }
  const records = raw.slice(1).flatMap((values, index) => {
    if (!values.some(value => trim(value) !== '')) return [];
    const record = Object.fromEntries(headers.flatMap((field, col) => field ? [[field, values[col] ?? '']] : []));
    return [{ rowNumber: index + 2, ...record }];
  });
  return { definition, headers, records };
}

function spreadsheetSerial(value, timezone, dateOnly) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    return serial > 20_000 && serial < 100_000 ? serial : value;
  }
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(raw);
  let parts;
  let milliseconds = 0;
  if (local) parts = { year: Number(local[3]), month: Number(local[2]), day: Number(local[1]), hour: Number(local[4] || 0), minute: Number(local[5] || 0), second: Number(local[6] || 0) };
  else if (dateOnly && /^(\d{4})-(\d{2})-(\d{2})$/.test(raw)) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    parts = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]), hour: 0, minute: 0, second: 0 };
  } else {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return value;
    milliseconds = date.getUTCMilliseconds();
    const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map(part => [part.type, part.value]));
    parts = { year: Number(values.year), month: Number(values.month), day: Number(values.day), hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second) };
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second, milliseconds) / 86_400_000 + 25_569;
}

export function createSheetsService({ settings = defaultConfig, auth, now = () => new Date() } = {}) {
  let authPromise;
  let cache;
  let lastSuccessAt = '';
  let lastError = '';

  async function credentials() {
    if (settings.serviceAccountEmail && settings.privateKey) {
      return { client_email: settings.serviceAccountEmail, private_key: settings.privateKey };
    }
    let filename = settings.credentialFile;
    if (!filename) {
      const files = await readdir(settings.projectRoot, { withFileTypes: true }).catch(() => []);
      for (const file of files.filter(item => item.isFile() && item.name.toLowerCase().endsWith('.json'))) {
        const candidate = path.join(settings.projectRoot, file.name);
        try {
          const parsed = JSON.parse(await readFile(candidate, 'utf8'));
          if (parsed.type === 'service_account' && parsed.client_email && parsed.private_key) {
            filename = candidate;
            break;
          }
        } catch { /* Ignore unrelated JSON files. */ }
      }
    }
    if (!filename) throw appError(503, 'SHEETS_NOT_CONFIGURED');
    try {
      const parsed = JSON.parse(await readFile(filename, 'utf8'));
      if (parsed.type !== 'service_account' || !parsed.client_email || !parsed.private_key) throw new Error('invalid');
      return { client_email: parsed.client_email, private_key: parsed.private_key };
    } catch {
      throw appError(503, 'SERVICE_ACCOUNT_INVALID');
    }
  }

  async function client() {
    authPromise ||= (async () => {
      if (auth) return auth;
      const serviceCredentials = await credentials();
      return new JWT({ email: serviceCredentials.client_email, key: serviceCredentials.private_key, scopes: [scope] });
    })();
    return authPromise;
  }

  async function request(url, method = 'GET', data, retryRead = method === 'GET') {
    if (!/^[A-Za-z0-9_-]{10,200}$/.test(settings.spreadsheetId || '')) throw appError(503, 'SPREADSHEET_ID_INVALID');
    const api = await client();
    const attempts = retryRead ? 3 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const result = await api.request({ url, method, data, retry: false, timeout: 18000 });
        lastError = '';
        return result.data;
      } catch (error) {
        const status = Number(error?.response?.status || error?.status || 0);
        if (status === 403) throw appError(503, 'SHEETS_ACCESS_DENIED');
        if (status === 404) throw appError(503, 'SPREADSHEET_NOT_FOUND');
        if (status === 429) {
          if (attempt + 1 < attempts) await new Promise(resolve => setTimeout(resolve, 250 * (2 ** attempt)));
          else throw appError(503, 'SHEETS_RATE_LIMIT');
        } else if (retryRead && status >= 500 && attempt + 1 < attempts) {
          await new Promise(resolve => setTimeout(resolve, 250 * (2 ** attempt)));
        } else {
          throw appError(503, 'SHEETS_REQUEST_FAILED');
        }
      }
    }
    throw appError(503, 'SHEETS_REQUEST_FAILED');
  }

  function rangeFor(title) {
    return `'${title.replaceAll("'", "''")}'!A:ZZ`;
  }

  async function readTables({ force = false } = {}) {
    if (!force && cache && now().getTime() - cache.at < 15000) return cache.tables;
    const definitions = Object.entries(TABLES);
    const url = new URL(`${apiBase}${settings.spreadsheetId}/values:batchGet`);
    for (const [, definition] of definitions) url.searchParams.append('ranges', rangeFor(definition.title));
    url.searchParams.set('valueRenderOption', 'UNFORMATTED_VALUE');
    try {
      const result = await request(url.href, 'GET');
      if (!Array.isArray(result.valueRanges) || result.valueRanges.length !== definitions.length) throw appError(503, 'SHEETS_RESPONSE_INVALID');
      const tables = Object.fromEntries(definitions.map(([key, definition], index) => [key, rowsToTable(result.valueRanges[index]?.values || [], definition)]));
      cache = { tables, at: now().getTime() };
      lastSuccessAt = now().toISOString();
      return tables;
    } catch (error) {
      lastError = error.code || 'SHEETS_REQUEST_FAILED';
      throw error;
    }
  }

  async function getRequest(requestId, { force = true } = {}) {
    const tables = await readTables({ force });
    return tables.audit.records.find(row => trim(row.request_id) === trim(requestId));
  }

  function columnName(oneBased) {
    let n = oneBased, out = '';
    while (n) {
      const remainder = (n - 1) % 26;
      out = String.fromCharCode(65 + remainder) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }

  // Locate a real formula in each calculated column. Blank rows may already have formulas.
  async function studentFormulaCopies(rowNumber) {
    const table = (await readTables({ force: true })).students;
    const fields = ['total_tagihan', 'total_dibayar', 'sisa_tagihan', 'status_pembayaran'];
    const columns = fields.map(field => table.headers.indexOf(field));
    if (columns.some(column => column < 0)) throw appError(503, 'STUDENT_FORMULA_UNAVAILABLE');
    const url = new URL(`${apiBase}${settings.spreadsheetId}/values:batchGet`);
    for (const column of columns) {
      const letter = columnName(column + 1);
      url.searchParams.append('ranges', `'${table.definition.title}'!${letter}2:${letter}`);
    }
    url.searchParams.set('valueRenderOption', 'FORMULA');
    const result = await request(url.href);
    return columns.flatMap((column, index) => {
      const values = (result.valueRanges?.[index]?.values || []).map(row => row[0] ?? '');
      const target = values[rowNumber - 2] ?? '';
      if (typeof target === 'string' && target.startsWith('=')) return [];
      if (target !== '') throw appError(409, 'STUDENT_FORMULA_CONFLICT');
      const source = values.findIndex(value => typeof value === 'string' && value.startsWith('='));
      if (source < 0) throw appError(503, 'STUDENT_FORMULA_UNAVAILABLE');
      return [{ table: 'students', column, sourceRow: source + 2, targetRow: rowNumber }];
    });
  }

  async function writeBatch(operations, guards = [], { formulaCopies = [] } = {}) {
    if (!Array.isArray(operations) || !operations.length) throw appError(400, 'EMPTY_WRITE');
    const tables = await readTables({ force: true });
    function assertRow(table, rowNumber, expected) {
      const current = table.records.find(row => row.rowNumber === rowNumber);
      if (expected === null ? current : !current || Object.keys(expected).some(field => current[field] !== expected[field])) {
        throw appError(409, 'DATA_CONFLICT');
      }
    }
    for (const { table, row } of guards) assertRow(tables[table], row.rowNumber, row);
    const data = operations.map(({ table: key, rowNumber, record, expected }) => {
      const table = tables[key];
      if (!table || !Number.isSafeInteger(rowNumber) || rowNumber < 2) throw appError(400, 'INVALID_WRITE');
      if (expected !== undefined) assertRow(table, rowNumber, expected);
      return {
        range: `'${table.definition.title.replaceAll("'", "''")}'!A${rowNumber}:${columnName(table.headers.length)}${rowNumber}`,
        majorDimension: 'ROWS',
        values: [table.headers.map(header => {
          // Sheets skips null cells. Preserve extra columns (including formulas) in place.
          if (!header || !Object.hasOwn(record, header)) return null;
          const value = record[header] ?? '';
          const title = table.definition.title;
          const dateOnly = (key === 'periods' && ['tanggal_mulai', 'tanggal_selesai'].includes(header))
            || (key === 'visits' && ['tanggal', 'tanggal_followup'].includes(header))
            || (key === 'presentations' && ['fix_jadwal', 'tanggal_realisasi'].includes(header))
            || (key === 'candidates' && ['tanggal_masuk', 'tanggal_followup'].includes(header))
            || (key === 'followups' && ['tanggal', 'tanggal_followup'].includes(header))
            || (key === 'students' && header === 'tanggal_registrasi')
            || (key === 'payments' && header === 'tanggal');
          const dateTime = (['periods', 'schools', 'visits', 'presentations', 'candidates', 'followups', 'students', 'payments'].includes(key) && ['created_at', 'updated_at'].includes(header))
            || (title === 'Log Aktivitas' && header === 'timestamp');
          return dateOnly || dateTime ? spreadsheetSerial(value, settings.timezone, dateOnly) : value;
        })],
      };
    });
    const url = `${apiBase}${settings.spreadsheetId}/values:batchUpdate`;
    try {
      let result;
      if (formulaCopies.length) {
        // Copy formulas and write the student and audit row in the same Sheets batch.
        const metadataUrl = new URL(`${apiBase}${settings.spreadsheetId}`);
        metadataUrl.searchParams.set('fields', 'sheets(properties(sheetId,title))');
        const metadata = await request(metadataUrl.href);
        const ids = new Map((metadata.sheets || []).map(sheet => [sheet.properties.title, sheet.properties.sheetId]));
        const requests = [];
        for (let index = 0; index < operations.length; index++) {
          const operation = operations[index];
          const sheetId = ids.get(tables[operation.table].definition.title);
          if (sheetId === undefined) throw appError(503, 'SHEET_SCHEMA_INVALID');
          data[index].values[0].forEach((value, column) => {
            if (value === null) return;
            const userEnteredValue = typeof value === 'number' ? { numberValue: value }
              : typeof value === 'boolean' ? { boolValue: value } : { stringValue: String(value) };
            requests.push({ updateCells: { start: { sheetId, rowIndex: operation.rowNumber - 1, columnIndex: column },
              rows: [{ values: [{ userEnteredValue }] }], fields: 'userEnteredValue' } });
          });
        }
        for (const copy of formulaCopies) {
          const sheetId = ids.get(tables[copy.table].definition.title);
          if (sheetId === undefined) throw appError(503, 'SHEET_SCHEMA_INVALID');
          const range = row => ({ sheetId, startRowIndex: row - 1, endRowIndex: row, startColumnIndex: copy.column, endColumnIndex: copy.column + 1 });
          requests.push({ copyPaste: { source: range(copy.sourceRow), destination: range(copy.targetRow), pasteType: 'PASTE_FORMULA' } });
        }
        result = await request(`${apiBase}${settings.spreadsheetId}:batchUpdate`, 'POST', { requests }, false);
      } else result = await request(url, 'POST', { valueInputOption: 'RAW', data }, false);
      cache = undefined;
      return result;
    } catch (error) {
      cache = undefined;
      throw error;
    }
  }

  function status() {
    return { configured: Boolean(auth || settings.credentialFile || (settings.serviceAccountEmail && settings.privateKey)), lastSuccessAt, lastError };
  }

  async function isConfigured() {
    try { await credentials(); return true; }
    catch { return false; }
  }

  return { readTables, writeBatch, studentFormulaCopies, getRequest, status, isConfigured, invalidate: () => { cache = undefined; } };
}
