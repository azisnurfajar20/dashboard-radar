export async function apiRequest(path, options = {}) {
  const { token, method = 'GET', body, signal, headers: extraHeaders = {} } = options;
  const headers = { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extraHeaders };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: 'no-store',
  });
  let result;
  try { result = await response.json(); } catch { result = {}; }
  if (!response.ok) {
    const error = new Error(result.error || 'Permintaan tidak dapat diproses.');
    error.status = response.status;
    throw error;
  }
  return result;
}

export function requestId() {
  return crypto.randomUUID();
}

export function downloadCsv(filename, columns, rows) {
  const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const content = [columns.map(column => quote(column.label)).join(','), ...rows.map(row => columns.map(column => quote(row[column.key])).join(','))].join('\r\n');
  const blob = new Blob(['\ufeff', content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function formatDate(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const date = parseSheetDate(value);
  if (!date) return '—';
  return new Intl.DateTimeFormat('id-ID', { ...options, timeZone: 'Asia/Jakarta' }).format(date);
}

export function parseSheetDate(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (serial > 20_000 && serial < 100_000) return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000 - 7 * 3_600_000);
    return null;
  }
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(raw);
  if (local) {
    const wallTime = Date.UTC(Number(local[3]), Number(local[2]) - 1, Number(local[1]), Number(local[4] || 0), Number(local[5] || 0), Number(local[6] || 0));
    return new Date(wallTime - (local[4] ? 7 * 60 * 60 * 1000 : 0));
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatCurrency(value) {
  const number = Number(String(value ?? '').replaceAll('.', '').replace(',', '.'));
  return Number.isFinite(number) ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(number) : '—';
}
