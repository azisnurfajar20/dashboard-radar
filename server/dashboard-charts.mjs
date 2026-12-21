import { calendarDate } from '../src/marketing-dates.js';
import { candidateStatuses } from '../src/admission-fields.js';

const clean = value => String(value ?? '').trim();

function uniqueRows(rows, idField, periodId, keepFirst = false) {
  const grouped = new Map();
  for (const row of rows) {
    if (clean(row.id_periode) !== periodId || !clean(row[idField])) continue;
    const id = clean(row[idField]);
    const group = grouped.get(id) || [];
    group.push(row);
    grouped.set(id, group);
  }
  const groups = [...grouped.values()];
  return { rows: groups.filter(group => keepFirst || group.length === 1).map(group => group[0]),
    duplicates: groups.some(group => group.length > 1) };
}

function monthIndex(month) {
  const [year, number] = month.split('-').map(Number);
  return year * 12 + number - 1;
}

function monthKey(index) {
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}`;
}

function makeMonths(observed, period) {
  if (!observed.size) return { months: [], sparse: false };
  const bounds = [...observed, calendarDate(period.startDate).slice(0, 7), calendarDate(period.endDate).slice(0, 7)]
    .filter(Boolean).sort();
  const first = monthIndex(bounds[0]), last = monthIndex(bounds.at(-1));
  // Avoid generating thousands of empty months for a malformed or unusually long period.
  if (last - first > 119) return { months: [...observed].sort(), sparse: true };
  return { months: Array.from({ length: last - first + 1 }, (_, index) => monthKey(first + index)), sparse: false };
}

function amount(value, allowNegative = false) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^-?\d+$/.test(value.trim()))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && (allowNegative || number >= 0) ? number : null;
}

function sum(values) {
  if (values.some(value => value === null)) return null;
  const total = values.reduce((a, b) => a + b, 0);
  return Number.isSafeInteger(total) ? total : null;
}

export function dashboardCharts(tables, period) {
  const visits = uniqueRows(tables.visits.records, 'id_sowan', period.id, true);
  const presentations = uniqueRows(tables.presentations.records, 'id_presentasi', period.id, true);
  const candidates = uniqueRows(tables.candidates.records, 'id_casis', period.id);
  const students = uniqueRows(tables.students.records, 'id_siswa', period.id);
  const payments = uniqueRows(tables.payments.records, 'id_pembayaran', period.id);
  const observed = new Set();
  const counts = { visits: new Map(), presentations: new Map(), candidates: new Map(), students: new Map() };
  const undated = { visits: 0, presentations: 0, candidates: 0, students: 0 };
  function add(key, date) {
    const month = calendarDate(date).slice(0, 7);
    if (!month) { undated[key]++; return; }
    observed.add(month);
    counts[key].set(month, (counts[key].get(month) || 0) + 1);
  }
  visits.rows.forEach(row => add('visits', row.tanggal));
  presentations.rows.forEach(row => add('presentations', calendarDate(row.fix_jadwal) || row.pengajuan_jadwal));
  candidates.rows.forEach(row => add('candidates', row.tanggal_masuk));
  students.rows.forEach(row => add('students', row.tanggal_registrasi));
  const { months, sparse } = makeMonths(observed, period);
  const series = months.map(month => ({ month, ...Object.fromEntries(Object.entries(counts).map(([key, values]) => [key, values.get(month) || 0])) }));
  const statusCounts = new Map();
  for (const row of candidates.rows) {
    const status = clean(row.status) || 'Belum diisi';
    statusCounts.set(status, (statusCounts.get(status) || 0) + 1);
  }
  const rank = status => { const index = candidateStatuses.indexOf(status); return index < 0 ? candidateStatuses.length : index; };
  const statuses = [...statusCounts].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'id'))
    .map(([status, count]) => ({ status, count }));
  const studentIds = new Set(students.rows.map(row => clean(row.id_siswa)));
  const paymentIssue = payments.duplicates || students.duplicates
    || payments.rows.some(row => !studentIds.has(clean(row.id_siswa)) || amount(row.nominal) === null);
  const paid = paymentIssue || !students.rows.length ? null : sum(payments.rows.map(row => amount(row.nominal)));
  const balance = students.duplicates || !students.rows.length ? null : sum(students.rows.map(row => amount(row.sisa_tagihan, true)));
  return {
    series, sparse, undated,
    marketing: { total: visits.rows.length + presentations.rows.length, duplicates: visits.duplicates || presentations.duplicates },
    admissions: { total: candidates.rows.length + students.rows.length, duplicates: candidates.duplicates || students.duplicates },
    status: { total: candidates.rows.length, values: statuses, duplicates: candidates.duplicates },
    payment: { hasData: students.rows.length > 0 || payments.rows.length > 0 || students.duplicates || payments.duplicates,
      paid, balance, issue: Boolean(paymentIssue || (students.rows.length && balance === null)) },
  };
}
