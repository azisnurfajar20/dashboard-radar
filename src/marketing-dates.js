const dayMilliseconds = 86_400_000;
const sheetEpoch = Date.UTC(1899, 11, 30);
const jakartaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', dateStyle: 'short' });
const monthNames = [
  ['jan', 'januari'], ['feb', 'februari'], ['mar', 'maret'], ['apr', 'april'],
  ['mei'], ['jun', 'juni'], ['jul', 'juli'], ['agu', 'agt', 'agustus'],
  ['sep', 'september'], ['okt', 'oktober'], ['nov', 'november'], ['des', 'desember'],
];

function dateKey(year, month, day) {
  const key = [year.padStart(4, '0'), month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  const date = new Date(key + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : '';
}

export function isDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return Boolean(match && dateKey(match[1], match[2], match[3]));
}

export function calendarDate(value) {
  const raw = String(value ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return isDateKey(raw) ? raw : '';
  if (/^\d{5}(?:\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    return serial > 20_000 && serial < 100_000
      ? new Date(sheetEpoch + Math.floor(serial) * dayMilliseconds).toISOString().slice(0, 10) : '';
  }
  const numeric = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?: [0-2]\d:[0-5]\d(?::[0-5]\d)?)?$/.exec(raw);
  if (numeric) return dateKey(numeric[3], numeric[2], numeric[1]);
  const named = /^(?:(?:senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|ahad),?\s+)?(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})$/i.exec(raw);
  if (named) {
    const month = monthNames.findIndex(names => names.includes(named[2].toLowerCase())) + 1;
    return month ? dateKey(named[3], String(month), named[1]) : '';
  }
  const iso = /^(\d{4}-\d{2}-\d{2})[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(raw);
  if (!iso || !isDateKey(iso[1])) return '';
  if (!iso[2]) return iso[1];
  const date = new Date(raw);
  return Number.isFinite(date.getTime()) ? jakartaDate.format(date) : '';
}

export function todayInJakarta() {
  return jakartaDate.format(new Date());
}

export function shiftMonth(month, offset) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function monthCells(month) {
  const date = new Date(month + '-01T00:00:00Z');
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  const days = date.getUTCDate();
  const length = Math.ceil((offset + days) / 7) * 7;
  return Array.from({ length }, (_, index) => {
    const day = index + 1 - offset;
    return day < 1 || day > days ? null : month + '-' + String(day).padStart(2, '0');
  });
}
