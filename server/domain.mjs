import { randomUUID } from 'node:crypto';
import { activityPatch, availableActivityFields, filterMarketingRecords, marketingActivities, marketingEvents, marketingRecords, marketingRegions } from './marketing.mjs';
import { calendarDate } from '../src/marketing-dates.js';
import { createAdmissions } from './admissions.mjs';
import { dashboardCharts } from './dashboard-charts.mjs';

const clean = value => String(value ?? '').trim();
const normalizeKey = value => clean(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const appError = (status, code) => Object.assign(new Error(code), { status, code });
const tierNames = new Set(['Tier 1', 'Tier 2', 'Tier 3', 'Belum Ditentukan']);
const statusActive = value => ['aktif', 'active'].includes(clean(value).toLowerCase());
const lockValue = value => ['ya', 'yes', 'true', '1', 'locked'].includes(clean(value).toLowerCase());
const timestamp = () => new Date().toISOString();
const id = prefix => `${prefix}_${randomUUID()}`;

function recentSort(a, b) {
  const updated = sheetTime(b.updatedAt) - sheetTime(a.updatedAt);
  return updated || sheetTime(b.createdAt) - sheetTime(a.createdAt) || b.id.localeCompare(a.id);
}

function sheetTime(value) {
  return spreadsheetDate(value)?.getTime() ?? 0;
}

function activityRows(tables, periodId) {
  return tables.audit.records
    .filter(row => !periodId || clean(row.id_periode) === periodId)
    .sort((a, b) => sheetTime(b.timestamp) - sheetTime(a.timestamp) || clean(b.id_log).localeCompare(clean(a.id_log)));
}

function dateForInput(value) {
  const raw = clean(value);
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(raw);
  if (local) return `${local[3]}-${String(local[2]).padStart(2, '0')}-${String(local[1]).padStart(2, '0')}`;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (serial > 20_000 && serial < 100_000) return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000).toISOString().slice(0, 10);
    return '';
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

function periodView(row) {
  return {
    id: clean(row.id_periode), name: clean(row.nama_periode), startDate: dateForInput(row.tanggal_mulai),
    endDate: dateForInput(row.tanggal_selesai), status: clean(row.status), locked: lockValue(row.dikunci),
    note: clean(row.keterangan), createdAt: clean(row.created_at), updatedAt: clean(row.updated_at),
  };
}

function schoolView(row, segmentation) {
  return {
    id: clean(row['ID SEKOLAH']), name: clean(row['NAMA SEKOLAH']), region: clean(row.DAERAH),
    contactName: clean(row['GURU BK/BKK']), position: clean(row.JABATAN), whatsapp: clean(row.WHATSAPP),
    note: clean(row.KETERANGAN), tier: clean(segmentation?.tier) || 'Belum Ditentukan',
    segmentId: clean(segmentation?.id_segmentasi), updatedAt: clean(row.updated_at), createdAt: clean(row.created_at),
  };
}

function choosePeriod(tables, requestedId) {
  const periods = tables.periods.records.map(periodView).sort((a, b) => recentSort(a, b));
  if (!periods.length) throw appError(503, 'PERIODS_EMPTY');
  const selected = requestedId
    ? periods.find(period => period.id === requestedId)
    : periods.find(period => statusActive(period.status)) || periods[0];
  if (!selected) throw appError(404, 'PERIOD_NOT_FOUND');
  return { periods, selected };
}

function segmentsForPeriod(tables, periodId) {
  const records = tables.segments.records.filter(row => clean(row.id_periode) === periodId);
  const bySchool = new Map();
  for (const record of records) {
    const key = clean(record.id_sekolah);
    const existing = bySchool.get(key) || [];
    existing.push(record);
    bySchool.set(key, existing);
  }
  if ([...bySchool.values()].some(recordsForSchool => recordsForSchool.length > 1)) throw appError(503, 'DUPLICATE_SEGMENTATION');
  return new Map([...bySchool].map(([key, values]) => [key, values[0]]));
}

function auditOperation(tables, user, { action, entity, referenceId, periodId, summary, requestId }) {
  const table = tables.audit;
  const rowNumber = Math.max(1, ...table.records.map(row => row.rowNumber)) + 1;
  const record = {
    id_log: id('log'), timestamp: timestamp(), id_pengguna: user.id, id_periode: periodId || '',
    aksi: action, entitas: entity, id_referensi: referenceId || '', ringkasan_perubahan: summary, request_id: requestId,
  };
  return { table: 'audit', rowNumber, record };
}

async function requestReplay(sheets, requestId, scope) {
  if (!requestId) return null;
  const match = await sheets.getRequest(requestId, { force: true });
  if (match && scope && Object.entries(scope).some(([field, expected]) => clean(match[field]) !== expected)) {
    throw appError(409, 'DUPLICATE_REQUEST');
  }
  return match ? { replayed: true, id: clean(match.id_referensi), action: clean(match.aksi) } : null;
}

async function commit(sheets, operations, requestId, scope, guards, writeOptions) {
  try {
    await sheets.writeBatch(operations, guards, writeOptions);
  } catch (error) {
    const replay = await requestReplay(sheets, requestId, scope).catch(cause => {
      if (cause.code === 'DUPLICATE_REQUEST') throw cause;
      return null;
    });
    if (replay) return replay;
    throw error;
  }
  return { replayed: false };
}

function newRequestId(value) {
  const candidate = clean(value);
  if (candidate && !/^[A-Za-z0-9_-]{12,120}$/.test(candidate)) throw appError(400, 'INVALID_REQUEST_ID');
  return candidate || randomUUID();
}

function getPeriodRow(tables, periodId) {
  return tables.periods.records.find(row => clean(row.id_periode) === periodId);
}

function ensureOpenPeriod(tables, periodId) {
  const row = getPeriodRow(tables, periodId);
  if (!row) throw appError(404, 'PERIOD_NOT_FOUND');
  if (lockValue(row.dikunci)) throw appError(409, 'PERIOD_LOCKED');
  return row;
}

function byId(tables, key, recordId) {
  return tables[key].records.filter(row => clean(row[tables[key].definition.id]) === recordId);
}

function nextRow(table) {
  return Math.max(1, ...table.records.map(row => row.rowNumber)) + 1;
}

function countStatuses(records, field) {
  const counts = {};
  for (const record of records) {
    const value = clean(record[field]);
    if (value) counts[value] = (counts[value] || 0) + 1;
  }
  return counts;
}

function isoDateValue(value) {
  const text = clean(value);
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`))) return text;
  if (!Number.isNaN(Date.parse(text))) return new Date(text).toISOString().slice(0, 10);
  throw appError(400, 'INVALID_DATE');
}

function spreadsheetDate(value) {
  const raw = clean(value);
  if (!raw) return null;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (serial > 20_000 && serial < 100_000) return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000 - 7 * 3_600_000);
    return null;
  }
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(raw);
  if (local) return new Date(Date.UTC(Number(local[3]), Number(local[2]) - 1, Number(local[1]), Number(local[4] || 0), Number(local[5] || 0), Number(local[6] || 0)) - 7 * 3_600_000);
  const date = calendarDate(raw);
  if (/^\d{4}-\d{2}-\d{2}[T ]/.test(raw) && date) {
    const offset = /(?:Z|[+-]\d{2}:?\d{2})$/.test(raw) ? '' : '+07:00';
    return new Date(raw.replace(' ', 'T') + offset);
  }
  return date ? new Date(date + 'T00:00:00+07:00') : null;
}

function validateName(value, code = 'INVALID_NAME') {
  const name = clean(value);
  if (!name || name.length > 200) throw appError(400, code);
  return name;
}

function validateOptional(value, max, code = 'INVALID_FIELD') {
  const text = clean(value);
  if (text.length > max) throw appError(400, code);
  return text;
}

function validateSchoolInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw appError(400, 'INVALID_BODY');
  const allowed = new Set(['name', 'region', 'contactName', 'position', 'whatsapp', 'note', 'tier', 'periodId', 'expectedUpdatedAt']);
  if (Object.keys(input).some(key => !allowed.has(key))) throw appError(400, 'UNKNOWN_FIELD');
  const name = validateName(input.name);
  const region = validateName(input.region, 'INVALID_REGION');
  const contactName = validateOptional(input.contactName, 150);
  const position = validateOptional(input.position, 120);
  const whatsapp = validateOptional(input.whatsapp, 40);
  if (whatsapp && !/^[+\d\s().-]+$/.test(whatsapp)) throw appError(400, 'INVALID_WHATSAPP');
  const note = validateOptional(input.note, 2000);
  const tier = clean(input.tier || 'Belum Ditentukan');
  if (!tierNames.has(tier)) throw appError(400, 'INVALID_TIER');
  return { name, region, contactName, position, whatsapp, note, tier, periodId: clean(input.periodId), expectedUpdatedAt: clean(input.expectedUpdatedAt) };
}

function schoolRecord(row, input, updatedAt, createdAt = clean(row.created_at)) {
  return {
    ...row,
    'NAMA SEKOLAH': input.name,
    DAERAH: input.region,
    'GURU BK/BKK': input.contactName,
    JABATAN: input.position,
    WHATSAPP: input.whatsapp,
    KETERANGAN: input.note,
    created_at: createdAt,
    updated_at: updatedAt,
  };
}

function segmentRecord(segment, schoolId, periodId, tier, updatedAt) {
  return {
    ...segment,
    id_segmentasi: clean(segment.id_segmentasi) || id('seg'),
    id_sekolah: schoolId,
    id_periode: periodId,
    tier: tier === 'Belum Ditentukan' ? '' : tier,
    target_siswa: segment.id_segmentasi ? segment.target_siswa : '',
    evaluasi: segment.id_segmentasi ? segment.evaluasi : '',
    keterangan: segment.id_segmentasi ? segment.keterangan : '',
    created_at: clean(segment.created_at) || updatedAt,
    updated_at: updatedAt,
  };
}

export function createDomain({ sheets }) {
  let writeQueue = Promise.resolve();
  const admissions = createAdmissions({ sheets, choosePeriod, ensureOpenPeriod, byId, nextRow, auditOperation, requestReplay, commit, newRequestId, sheetTime });

  function serializeWrite(write) {
    return (...args) => {
      const pending = writeQueue.then(() => write(...args));
      writeQueue = pending.catch(() => {});
      return pending;
    };
  }
  async function bootstrap(periodId) {
    const tables = await sheets.readTables();
    const { periods, selected } = choosePeriod(tables, periodId);
    const schools = tables.schools.records;
    const segmentMap = segmentsForPeriod(tables, selected.id);
    const tierCounts = { 'Tier 1': 0, 'Tier 2': 0, 'Tier 3': 0, 'Belum Ditentukan': 0 };
    for (const school of schools) {
      const tier = clean(segmentMap.get(clean(school['ID SEKOLAH']))?.tier) || 'Belum Ditentukan';
      tierCounts[tier] = (tierCounts[tier] || 0) + 1;
    }
    const presentations = tables.presentations.records.filter(row => clean(row.id_periode) === selected.id);
    const visits = tables.visits.records.filter(row => clean(row.id_periode) === selected.id);
    const agenda = [
      ...presentations.map(row => ({ kind: 'Presentasi', date: spreadsheetDate(row.fix_jadwal) || spreadsheetDate(row.pengajuan_jadwal), title: clean(row.nama_sekolah_sumber), status: clean(row.status_presentasi) || clean(row.status_pengajuan), id: clean(row.id_presentasi) })),
      ...visits.map(row => ({ kind: 'Sowan', date: spreadsheetDate(row.tanggal), title: clean(row.nama_sekolah_sumber), status: clean(row.status_kunjungan), id: clean(row.id_sowan) })),
    ].filter(item => item.date && item.date.getTime() >= Date.now() - 86_400_000).map(item => ({ ...item, date: item.date.toISOString() }))
      .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    return {
      periods,
      currentPeriod: selected,
      summary: {
        schools: { total: schools.length, tiers: tierCounts },
        presentations: { total: presentations.length, statuses: countStatuses(presentations, 'status_pengajuan') },
        visits: { total: visits.length, statuses: countStatuses(visits, 'status_kunjungan') },
        admissions: admissions.summary(tables, selected.id),
        charts: dashboardCharts(tables, selected),
      },
      agenda,
      recentActivity: activityRows(tables, selected.id).slice(0, 8).map(row => ({
        id: clean(row.id_log), date: clean(row.timestamp), action: clean(row.aksi), entity: clean(row.entitas),
        referenceId: clean(row.id_referensi), summary: clean(row.ringkasan_perubahan), actorId: clean(row.id_pengguna),
      })),
    };
  }

  async function listSchools(user, query = {}) {
    const tables = await sheets.readTables();
    const { selected } = choosePeriod(tables, clean(query.periodId));
    const segmentMap = segmentsForPeriod(tables, selected.id);
    let records = tables.schools.records.map(row => schoolView(row, segmentMap.get(clean(row['ID SEKOLAH']))));
    const search = clean(query.search).toLocaleLowerCase('id-ID');
    if (search) records = records.filter(row => [row.name, row.region, row.contactName, row.position, row.whatsapp].some(value => value.toLocaleLowerCase('id-ID').includes(search)));
    if (clean(query.region)) records = records.filter(row => row.region === clean(query.region));
    if (tierNames.has(clean(query.tier)) && clean(query.tier) !== 'Belum Ditentukan') records = records.filter(row => row.tier === clean(query.tier));
    if (clean(query.tier) === 'Belum Ditentukan') records = records.filter(row => row.tier === 'Belum Ditentukan');
    records.sort((a, b) => recentSort(a, b));
    const pageSize = query.all === 'true' ? 10000 : Math.max(1, Math.min(100, Number(query.pageSize) || 20));
    const page = Math.max(1, Number(query.page) || 1);
    return { records: records.slice((page - 1) * pageSize, page * pageSize), total: records.length, page, pageSize, regions: [...new Set(tables.schools.records.map(row => clean(row.DAERAH)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')) };
  }

  async function saveSchool(user, input, requestIdValue, existingId = '') {
    const payload = validateSchoolInput(input);
    const requestId = newRequestId(requestIdValue);
    const replay = await requestReplay(sheets, requestId);
    if (replay) return { ...replay, requestId };
    if (!payload.periodId) throw appError(400, 'PERIOD_REQUIRED');
    const tables = await sheets.readTables({ force: true });
    ensureOpenPeriod(tables, payload.periodId);
    const segmentMap = segmentsForPeriod(tables, payload.periodId);
    const currentRows = existingId ? byId(tables, 'schools', existingId) : [];
    if (existingId && currentRows.length !== 1) throw appError(currentRows.length ? 409 : 404, currentRows.length ? 'DUPLICATE_ID' : 'DATA_NOT_FOUND');
    const old = currentRows[0];
    if (old && clean(old.updated_at) !== payload.expectedUpdatedAt) throw appError(409, 'DATA_CONFLICT');
    const duplicate = tables.schools.records.find(row => clean(row['ID SEKOLAH']) !== existingId && normalizeKey(row['NAMA SEKOLAH']) === normalizeKey(payload.name) && normalizeKey(row.DAERAH) === normalizeKey(payload.region));
    if (duplicate) throw appError(409, 'DUPLICATE_SCHOOL');

    const now = timestamp();
    const schoolId = existingId || id('sch');
    const schoolData = old ? schoolRecord(old, payload, now) : schoolRecord({}, payload, now, now);
    schoolData['ID SEKOLAH'] = schoolId;
    const operations = [];
    if (old) operations.push({ table: 'schools', rowNumber: old.rowNumber, record: schoolData });
    else operations.push({ table: 'schools', rowNumber: nextRow(tables.schools), record: schoolData });

    const priorSegments = tables.segments.records.filter(row => clean(row.id_sekolah) === schoolId && clean(row.id_periode) === payload.periodId);
    if (priorSegments.length > 1) throw appError(409, 'DUPLICATE_SEGMENTATION');
    const currentSegment = priorSegments[0];
    if (payload.tier !== 'Belum Ditentukan' || currentSegment) {
      const segment = segmentRecord(currentSegment || {}, schoolId, payload.periodId, payload.tier, now);
      if (currentSegment) operations.push({ table: 'segments', rowNumber: currentSegment.rowNumber, record: segment });
      else operations.push({ table: 'segments', rowNumber: nextRow(tables.segments), record: segment });
    }
    const action = old ? 'sekolah.diperbarui' : 'sekolah.ditambahkan';
    operations.push(auditOperation(tables, user, {
    action: old ? 'UPDATE' : 'CREATE', entity: 'Sekolah', referenceId: schoolId, periodId: payload.periodId,
      summary: old ? `Perubahan data sekolah ${payload.name} dan segmentasi ${payload.tier}.` : `Sekolah ${payload.name} ditambahkan dengan segmentasi ${payload.tier}.`, requestId,
    }));
    const committed = await commit(sheets, operations, requestId);
    return { id: committed.id || schoolId, requestId, replayed: committed.replayed };
  }

  async function createPeriod(user, input, requestIdValue) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw appError(400, 'INVALID_BODY');
    const allowed = new Set(['name', 'startDate', 'endDate', 'note', 'copySegments', 'sourcePeriodId']);
    if (Object.keys(input).some(key => !allowed.has(key))) throw appError(400, 'UNKNOWN_FIELD');
    const name = validateName(input.name, 'INVALID_PERIOD_NAME');
    const startDate = isoDateValue(input.startDate);
    const endDate = isoDateValue(input.endDate);
    if (startDate && endDate && endDate < startDate) throw appError(400, 'INVALID_DATE_RANGE');
    const note = validateOptional(input.note, 1000);
    const requestId = newRequestId(requestIdValue);
    const replay = await requestReplay(sheets, requestId);
    if (replay) return { ...replay, requestId };
    const tables = await sheets.readTables({ force: true });
    if (tables.periods.records.some(row => normalizeKey(row.nama_periode) === normalizeKey(name))) throw appError(409, 'DUPLICATE_PERIOD');
    const sourceId = clean(input.sourcePeriodId);
    const source = sourceId ? getPeriodRow(tables, sourceId) : null;
    if (input.copySegments && !source) throw appError(400, 'SOURCE_PERIOD_REQUIRED');
    const periodId = id('prd');
    const now = timestamp();
    const period = {
      id_periode: periodId, nama_periode: name, tanggal_mulai: startDate, tanggal_selesai: endDate,
      status: 'Belum Aktif', dikunci: 'Tidak', keterangan: note, created_at: now, updated_at: now,
    };
    const operations = [{ table: 'periods', rowNumber: nextRow(tables.periods), record: period }];
    if (input.copySegments) {
      const sourceSegments = tables.segments.records.filter(row => clean(row.id_periode) === sourceId);
      const schoolIds = new Set(tables.schools.records.map(row => clean(row['ID SEKOLAH'])));
      const existingPairs = new Set(tables.segments.records.map(row => `${clean(row.id_sekolah)}::${clean(row.id_periode)}`));
      const seen = new Set();
      for (const segment of sourceSegments) {
        const schoolId = clean(segment.id_sekolah);
        const key = `${schoolId}::${periodId}`;
        if (!schoolIds.has(schoolId) || existingPairs.has(key) || seen.has(key)) throw appError(409, 'SEGMENT_COPY_CONFLICT');
        seen.add(key);
        operations.push({ table: 'segments', rowNumber: nextRow(tables.segments) + operations.filter(operation => operation.table === 'segments').length, record: {
          id_segmentasi: id('seg'), id_sekolah: schoolId, id_periode: periodId, tier: clean(segment.tier),
          target_siswa: '', evaluasi: '', keterangan: '', created_at: now, updated_at: now,
        } });
      }
    }
    operations.push(auditOperation(tables, user, {
      action: 'CREATE', entity: 'Periode', referenceId: periodId, periodId,
      summary: `Periode ${name} dibuat${input.copySegments ? ' beserta salinan segmentasi Tier' : ''}.`, requestId,
    }));
    const committed = await commit(sheets, operations, requestId);
    return { id: committed.id || periodId, requestId, replayed: committed.replayed };
  }

  async function periodAction(user, periodId, action, requestIdValue) {
    const requestId = newRequestId(requestIdValue);
    const replay = await requestReplay(sheets, requestId);
    if (replay) return { ...replay, requestId };
    const tables = await sheets.readTables({ force: true });
    const matches = byId(tables, 'periods', periodId);
    if (matches.length !== 1) throw appError(matches.length ? 409 : 404, matches.length ? 'DUPLICATE_ID' : 'PERIOD_NOT_FOUND');
    const target = matches[0];
    const now = timestamp();
    const operations = [];
    if (action === 'activate') {
      if (lockValue(target.dikunci)) throw appError(409, 'PERIOD_LOCKED');
      for (const row of tables.periods.records.filter(row => statusActive(row.status) && clean(row.id_periode) !== periodId)) {
        if (lockValue(row.dikunci)) throw appError(409, 'ACTIVE_PERIOD_LOCKED');
        operations.push({ table: 'periods', rowNumber: row.rowNumber, record: { ...row, status: 'Ditutup', updated_at: now } });
      }
      operations.push({ table: 'periods', rowNumber: target.rowNumber, record: { ...target, status: 'Aktif', dikunci: 'Tidak', updated_at: now } });
    } else if (action === 'close') {
      if (lockValue(target.dikunci)) throw appError(409, 'PERIOD_LOCKED');
      operations.push({ table: 'periods', rowNumber: target.rowNumber, record: { ...target, status: 'Ditutup', updated_at: now } });
    } else if (action === 'lock') {
      operations.push({ table: 'periods', rowNumber: target.rowNumber, record: { ...target, dikunci: 'Ya', updated_at: now } });
    } else if (action === 'unlock') {
      operations.push({ table: 'periods', rowNumber: target.rowNumber, record: { ...target, dikunci: 'Tidak', updated_at: now } });
    } else throw appError(400, 'INVALID_PERIOD_ACTION');
    const actionLabel = { activate: 'diaktifkan', close: 'ditutup', lock: 'dikunci', unlock: 'dibuka kuncinya' }[action];
    operations.push(auditOperation(tables, user, {
      action: action === 'lock' ? 'LOCK' : action === 'unlock' ? 'UNLOCK' : 'UPDATE',
      entity: 'Periode', referenceId: periodId, periodId, summary: `Periode ${clean(target.nama_periode)} ${actionLabel}.`, requestId,
    }));
    const committed = await commit(sheets, operations, requestId);
    return { id: committed.id || periodId, requestId, replayed: committed.replayed };
  }

  async function updatePeriod(user, periodId, input, requestIdValue) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw appError(400, 'INVALID_BODY');
    const allowed = new Set(['name', 'startDate', 'endDate', 'note', 'expectedUpdatedAt']);
    if (Object.keys(input).some(key => !allowed.has(key))) throw appError(400, 'UNKNOWN_FIELD');
    const requestId = newRequestId(requestIdValue);
    const replay = await requestReplay(sheets, requestId);
    if (replay) return { ...replay, requestId };
    const tables = await sheets.readTables({ force: true });
    const matches = byId(tables, 'periods', periodId);
    if (matches.length !== 1) throw appError(matches.length ? 409 : 404, matches.length ? 'DUPLICATE_ID' : 'PERIOD_NOT_FOUND');
    const row = matches[0];
    if (lockValue(row.dikunci)) throw appError(409, 'PERIOD_LOCKED');
    if (clean(row.updated_at) !== clean(input.expectedUpdatedAt)) throw appError(409, 'DATA_CONFLICT');
    const name = validateName(input.name, 'INVALID_PERIOD_NAME');
    const startDate = isoDateValue(input.startDate);
    const endDate = isoDateValue(input.endDate);
    if (startDate && endDate && endDate < startDate) throw appError(400, 'INVALID_DATE_RANGE');
    if (tables.periods.records.some(item => clean(item.id_periode) !== periodId && normalizeKey(item.nama_periode) === normalizeKey(name))) throw appError(409, 'DUPLICATE_PERIOD');
    const now = timestamp();
    const record = { ...row, nama_periode: name, tanggal_mulai: startDate, tanggal_selesai: endDate, keterangan: validateOptional(input.note, 1000), updated_at: now };
    const operations = [
      { table: 'periods', rowNumber: row.rowNumber, record },
      auditOperation(tables, user, { action: 'UPDATE', entity: 'Periode', referenceId: periodId, periodId, summary: `Data periode ${name} diperbarui.`, requestId }),
    ];
    const committed = await commit(sheets, operations, requestId);
    return { id: committed.id || periodId, requestId, replayed: committed.replayed };
  }

  async function auditLog(query = {}) {
    const tables = await sheets.readTables();
    const pageSize = Math.max(1, Math.min(100, Number(query.pageSize) || 30));
    const page = Math.max(1, Number(query.page) || 1);
    const records = activityRows(tables, clean(query.periodId));
    return {
      records: records.slice((page - 1) * pageSize, page * pageSize).map(row => ({
        id: clean(row.id_log), timestamp: clean(row.timestamp), userId: clean(row.id_pengguna), periodId: clean(row.id_periode),
        action: clean(row.aksi), entity: clean(row.entitas), referenceId: clean(row.id_referensi), summary: clean(row.ringkasan_perubahan),
      })), total: records.length, page, pageSize,
    };
  }

  async function listMarketing(type, query) {
    const tables = await sheets.readTables();
    const { selected } = choosePeriod(tables, clean(query.periodId));
    const segments = type === 'visits' ? segmentsForPeriod(tables, selected.id) : new Map();
    const records = marketingRecords(tables, type, selected.id, segments);
    const filtered = filterMarketingRecords(records, type, query);
    const paginated = type === 'presentations' && query.all !== 'true' && (query.page !== undefined || query.pageSize !== undefined);
    const positiveInteger = (value, fallback) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
    const pageSize = Math.min(100, positiveInteger(query.pageSize, 20));
    const page = Math.min(positiveInteger(query.page, 1), Math.max(1, Math.ceil(filtered.length / pageSize)));
    return {
      records: paginated ? filtered.slice((page - 1) * pageSize, page * pageSize) : filtered,
      ...(type === 'presentations' ? { regions: marketingRegions(tables), total: filtered.length,
        ...(paginated ? { page, pageSize } : {}) } : {}),
      fields: availableActivityFields(tables[type], type),
      periodId: selected.id,
      locked: selected.locked,
    };
  }

  async function calendar(query) {
    const tables = await sheets.readTables();
    const { selected } = choosePeriod(tables, clean(query.periodId));
    const segments = segmentsForPeriod(tables, selected.id);
    return { events: marketingEvents(tables, selected.id, segments, query.month), periodId: selected.id };
  }

  async function saveMarketing(type, user, input, requestIdValue, existingId = '') {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw appError(400, 'INVALID_BODY');
    const periodId = typeof input.periodId === 'string' ? clean(input.periodId) : '';
    if (!periodId) throw appError(400, 'PERIOD_REQUIRED');
    if (input.schoolId !== undefined && typeof input.schoolId !== 'string') throw appError(400, 'INVALID_SCHOOL_REFERENCE');
    if (existingId && typeof input.expectedUpdatedAt !== 'string') throw appError(400, 'INVALID_BODY');

    const requestId = newRequestId(requestIdValue);
    const tables = await sheets.readTables({ force: true });
    const table = tables[type];
    const entity = table.definition.title;
    const action = existingId ? 'UPDATE' : 'CREATE';
    const scope = { entitas: entity, aksi: action, id_periode: periodId };
    if (existingId) scope.id_referensi = existingId;
    const replay = await requestReplay(sheets, requestId, scope);
    if (replay) return { ...replay, requestId };

    const period = ensureOpenPeriod(tables, periodId);
    const matches = existingId ? byId(tables, type, existingId) : [];
    if (matches.length > 1) throw appError(409, 'DUPLICATE_ID');
    const old = matches[0];
    if (existingId && (!old || clean(old.id_periode) !== periodId)) throw appError(404, 'DATA_NOT_FOUND');
    if (old && clean(old.updated_at) !== input.expectedUpdatedAt) throw appError(409, 'DATA_CONFLICT');

    const patch = activityPatch(table, type, input, old);
    if (!old || (input.schoolId !== undefined && clean(input.schoolId) !== clean(old.id_sekolah))) {
      const schoolId = clean(input.schoolId);
      const schools = schoolId ? byId(tables, 'schools', schoolId) : [];
      if (schools.length !== 1) throw appError(400, 'INVALID_SCHOOL_REFERENCE');
      patch.id_sekolah = schoolId;
      patch.nama_sekolah_sumber = clean(schools[0]['NAMA SEKOLAH']);
      if (type === 'visits' && table.headers.includes('tier_sumber')) {
        patch.tier_sumber = clean(segmentsForPeriod(tables, periodId).get(schoolId)?.tier);
      }
    }
    if (!Object.keys(patch).length) return { id: existingId, requestId, unchanged: true };

    const now = timestamp();
    const recordId = existingId || id(marketingActivities[type].prefix);
    if (!old) Object.assign(patch, { [table.definition.id]: recordId, id_periode: periodId, created_at: now });
    patch.updated_at = now;
    const schoolName = patch.nama_sekolah_sumber || clean(old?.nama_sekolah_sumber);
    const log = auditOperation(tables, user, {
      action, entity, referenceId: recordId, periodId, requestId,
      summary: `${entity} ${action === 'CREATE' ? 'ditambahkan' : 'diperbarui'}${schoolName ? ` untuk ${schoolName}` : ''}.`,
    });
    const result = await commit(sheets, [
      { table: type, rowNumber: old?.rowNumber || nextRow(table), record: patch, expected: old || null },
      { ...log, expected: null },
    ], requestId, scope, [{ table: 'periods', row: period }]);
    return { id: result.id || recordId, requestId, replayed: result.replayed };
  }

  return {
    bootstrap, listSchools, auditLog, listMarketing, calendar,
    listAdmissions: admissions.list,
    saveAdmission: serializeWrite(admissions.save),
    saveSchool: serializeWrite(saveSchool),
    createPeriod: serializeWrite(createPeriod),
    periodAction: serializeWrite(periodAction),
    updatePeriod: serializeWrite(updatePeriod),
    saveMarketing: serializeWrite(saveMarketing),
  };
}
