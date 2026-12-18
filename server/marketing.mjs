import { calendarDate, isDateKey } from '../src/marketing-dates.js';
import { presentationStatuses, presentationSystems, requestStatuses, visitStatuses } from '../src/marketing-fields.js';

export const marketingActivities = {
  visits: {
    prefix: 'sow', kind: 'Sowan', statusField: 'visitStatus',
    fields: {
      visitDate: { column: 'tanggal', date: true },
      visitStatus: { column: 'status_kunjungan', options: visitStatuses, defaultValue: 'Planned' },
      followUp: { column: 'tindak_lanjut' },
      followUpDate: { column: 'tanggal_followup', date: true },
      notes: { column: 'keterangan' },
    },
  },
  presentations: {
    prefix: 'prs', kind: 'Presentasi', statusField: 'requestStatus',
    fields: {
      requestDate: { column: 'pengajuan_jadwal', date: true },
      requestStatus: { column: 'status_pengajuan', options: requestStatuses, defaultValue: 'Not Started' },
      finalDate: { column: 'fix_jadwal', date: true },
      system: { column: 'sistem_presentasi', options: presentationSystems },
      presentationStatus: { column: 'status_presentasi', options: presentationStatuses, defaultValue: 'Not Started' },
      realizedDate: { column: 'tanggal_realisasi', date: true },
      notes: { column: 'keterangan' },
    },
  },
};

const clean = value => String(value ?? '').trim();
const regionKey = value => clean(value).normalize('NFKC').toLocaleLowerCase('id-ID').replace(/\s+/g, ' ');
const badRequest = code => Object.assign(new Error(code), { status: 400, code });

export function marketingRegions(tables) {
  const regions = new Map();
  for (const school of tables.schools.records) {
    const region = clean(school.DAERAH).replace(/\s+/g, ' ');
    if (region && !regions.has(regionKey(region))) regions.set(regionKey(region), region);
  }
  return [...regions.values()].sort((a, b) => a.localeCompare(b, 'id'));
}

export function availableActivityFields(table, type) {
  return Object.entries(marketingActivities[type].fields)
    .filter(([, field]) => table.headers.includes(field.column))
    .map(([field]) => field);
}

export function marketingRecords(tables, type, periodId, segments) {
  const table = tables[type];
  const schools = new Map();
  for (const school of tables.schools.records) {
    const schoolId = clean(school['ID SEKOLAH']);
    if (schoolId) schools.set(schoolId, schools.has(schoolId) ? null : school);
  }
  const fields = Object.entries(marketingActivities[type].fields);
  return table.records
    .filter(row => clean(row.id_periode) === periodId && clean(row[table.definition.id]))
    .map(row => {
      const schoolId = clean(row.id_sekolah);
      const recordedSchoolName = clean(row.nama_sekolah_sumber);
      const school = schools.get(schoolId);
      const schoolName = clean(school?.['NAMA SEKOLAH']) || recordedSchoolName;
      return {
        id: clean(row[table.definition.id]), periodId, schoolId, schoolName, recordedSchoolName,
        schoolLinked: Boolean(schoolId && school), region: clean(school?.DAERAH),
        ...(type === 'visits' ? { tier: clean(row.tier_sumber) || clean(segments.get(schoolId)?.tier) } : {}),
        updatedAt: clean(row.updated_at),
        ...Object.fromEntries(fields.map(([key, field]) => [key, clean(row[field.column])])),
      };
    });
}

function activityDate(type, record) {
  return type === 'visits'
    ? calendarDate(record.visitDate)
    : calendarDate(record.finalDate) || calendarDate(record.requestDate);
}

function dayBoundary(value) {
  if (value === undefined || value === '') return '';
  if (typeof value !== 'string' || !isDateKey(value)) throw badRequest('INVALID_DATE');
  return value;
}

export function filterMarketingRecords(records, type, query) {
  const from = dayBoundary(query.from);
  const to = dayBoundary(query.to);
  if (from && to && from > to) throw badRequest('INVALID_DATE_RANGE');
  const search = clean(query.search).toLocaleLowerCase('id-ID');
  const region = type === 'presentations' ? regionKey(query.region) : '';
  const schoolId = clean(query.schoolId);
  const { statusField } = marketingActivities[type];
  return records.map(record => ({ record, day: activityDate(type, record) }))
    .filter(({ record, day }) => {
      if (search && ![record.schoolName, record.recordedSchoolName].some(name => name.toLocaleLowerCase('id-ID').includes(search))) return false;
      if (region && (!record.schoolLinked || regionKey(record.region) !== region)) return false;
      if (schoolId && record.schoolId !== schoolId) return false;
      if (query.status && record[statusField] !== query.status) return false;
      if (type === 'presentations' && query.presentationStatus && record.presentationStatus !== query.presentationStatus) return false;
      if ((from || to) && (!day || (from && day < from) || (to && day > to))) return false;
      return true;
    })
    .sort((a, b) => (a.day || '9999').localeCompare(b.day || '9999') || a.record.schoolName.localeCompare(b.record.schoolName, 'id') || a.record.id.localeCompare(b.record.id))
    .map(({ record }) => record);
}

export function marketingEvents(tables, periodId, segments, month) {
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw badRequest('INVALID_MONTH');
  return Object.entries(marketingActivities).flatMap(([type, { kind, statusField }]) =>
    marketingRecords(tables, type, periodId, segments).flatMap(record => {
      const date = activityDate(type, record);
      if (date.slice(0, 7) !== month) return [];
      return [{
        id: record.id, kind, type, date, record,
        title: record.schoolName,
        status: record.presentationStatus || record[statusField],
        tentative: type === 'presentations' && !calendarDate(record.finalDate),
      }];
    }),
  ).sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title, 'id') || a.id.localeCompare(b.id));
}

export function activityPatch(table, type, input, existing) {
  const definition = marketingActivities[type];
  const available = new Set(availableActivityFields(table, type));
  const patch = {};
  for (const [key, value] of Object.entries(input)) {
    if (['periodId', 'schoolId', 'expectedUpdatedAt'].includes(key)) continue;
    if (!Object.hasOwn(definition.fields, key) || !available.has(key)) throw badRequest('UNKNOWN_FIELD');
    const field = definition.fields[key];
    if (typeof value !== 'string' || value.length > 2000) throw badRequest('INVALID_FIELD');
    const text = value.trim();
    if (field.date && text && !isDateKey(text)) throw badRequest('INVALID_DATE');
    if (field.options && text && !field.options.includes(text)) throw badRequest('INVALID_STATUS');
    if (text !== clean(existing?.[field.column]) || !existing) patch[field.column] = text;
  }
  if (!existing) {
    for (const key of available) {
      const field = definition.fields[key];
      if (field.defaultValue && !patch[field.column]) patch[field.column] = field.defaultValue;
    }
    if (type === 'visits' && !patch.tanggal) throw badRequest('VISIT_DATE_REQUIRED');
  }
  return patch;
}
