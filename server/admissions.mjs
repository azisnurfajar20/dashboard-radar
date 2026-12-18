import { createHash, randomUUID } from 'node:crypto';
import { calendarDate, isDateKey, todayInJakarta } from '../src/marketing-dates.js';
import { candidateStatuses, followupStatuses, followupChannels, referenceTypes, studentStatuses, waves, paymentTypes } from '../src/admission-fields.js';

const clean = value => String(value ?? '').trim();
const normalized = value => clean(value).normalize('NFKC').toLocaleLowerCase('id-ID').replace(/\s+/g, ' ');
const phoneKey = value => clean(value).replace(/\D/g, '').replace(/^0/, '62');
const fail = (status, code) => Object.assign(new Error(code), { status, code });
const field = (column, type = 'text', extra = {}) => ({ column, type, ...extra });
const specs = {
  candidates: {
    title: 'Casis', id: 'id_casis', prefix: 'cas', date: 'entryDate',
    fields: {
      schoolId: field('id_sekolah', 'reference'), presentationId: field('id_presentasi', 'reference'),
      name: field('nama', 'name'), phone: field('no_handphone', 'phone'), wave: field('gelombang'),
      status: field('status', 'option', { options: candidateStatuses, initial: 'New Lead' }),
      notes: field('keterangan'), entryDate: field('tanggal_masuk', 'date'), followupDate: field('tanggal_followup', 'date'),
    },
  },
  followups: {
    title: 'Followup', id: 'id_followup', prefix: 'fol', date: 'date',
    fields: {
      referenceType: field('tipe_referensi', 'option', { options: referenceTypes, initial: 'Casis' }),
      schoolId: field('id_sekolah', 'reference'), candidateId: field('id_casis', 'reference'),
      date: field('tanggal', 'date'), channel: field('kanal', 'option', { options: followupChannels, initial: 'WhatsApp' }),
      result: field('hasil'), nextAction: field('tindak_lanjut'), followupDate: field('tanggal_followup', 'date'),
      status: field('status', 'option', { options: followupStatuses, initial: 'Planned' }), pic: field('pic'),
    },
  },
  students: {
    title: 'Siswa', id: 'id_siswa', prefix: 'sws', date: 'registrationDate',
    fields: {
      candidateId: field('id_casis', 'reference'), schoolId: field('id_sekolah', 'reference'),
      name: field('nama', 'name'), wave: field('gelombang', 'option', { options: waves }),
      status: field('status_registrasi', 'option', { options: studentStatuses, initial: 'Confirmed' }),
      registrationDate: field('tanggal_registrasi', 'date'),
      trainingCost: field('biaya_pelatihan', 'money'), lodgingCost: field('biaya_kost', 'money'),
    },
    calculated: { total: 'total_tagihan', paid: 'total_dibayar', balance: 'sisa_tagihan', paymentStatus: 'status_pembayaran' },
  },
  payments: {
    title: 'Pembayaran', id: 'id_pembayaran', prefix: 'pay', date: 'date',
    fields: {
      studentId: field('id_siswa', 'reference'), date: field('tanggal', 'date'),
      type: field('jenis_pembayaran', 'option', { options: paymentTypes, initial: 'Pelatihan' }),
      stage: field('tahap'), amount: field('nominal', 'money'), proof: field('bukti_pembayaran'), notes: field('keterangan'),
    },
  },
};

function numberValue(value) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function versionOf(type, row) {
  const columns = [row.id_periode, row.updated_at ?? '', ...Object.values(specs[type].fields).map(f => row[f.column] ?? '')];
  columns.unshift(row[specs[type].id] ?? '');
  return createHash('sha256').update(JSON.stringify(columns)).digest('base64url');
}

function safeField(definition, value) {
  if (definition.type === 'money') {
    const n = numberValue(value);
    if (n === null || !Number.isSafeInteger(n) || n < 0) throw fail(400, 'INVALID_AMOUNT');
    return n;
  }
  if (typeof value !== 'string' || value.length > (definition.type === 'name' ? 200 : 2000)) throw fail(400, 'INVALID_FIELD');
  const text = value.trim();
  if (definition.type === 'name' && !text) throw fail(400, 'ADMISSION_NAME_REQUIRED');
  if (definition.type === 'date' && text && !isDateKey(text)) throw fail(400, 'INVALID_DATE');
  if (definition.type === 'option' && text && !definition.options.includes(text)) throw fail(400, 'INVALID_STATUS');
  if (definition.type === 'phone' && text && !/^[+\d\s().-]{6,40}$/.test(text)) throw fail(400, 'INVALID_WHATSAPP');
  return text;
}

export function createAdmissions({ sheets, choosePeriod, ensureOpenPeriod, byId, nextRow, auditOperation, requestReplay, commit, newRequestId, sheetTime }) {
  function uniqueReference(tables, table, id, periodId = '') {
    const rows = id ? byId(tables, table, id) : [];
    if (rows.length !== 1 || (periodId && clean(rows[0].id_periode) !== periodId)) throw fail(400, 'INVALID_ADMISSION_REFERENCE');
    return rows[0];
  }

  function view(tables, type, row) {
    const spec = specs[type];
    const schoolId = clean(row.id_sekolah);
    const candidateId = clean(row.id_casis);
    const studentId = clean(row.id_siswa);
    const lookup = (table, column, id, scoped = false) => {
      if (!id) return undefined;
      const matches = tables[table].records.filter(item => clean(item[column]) === id && (!scoped || clean(item.id_periode) === clean(row.id_periode)));
      return matches.length === 1 ? matches[0] : undefined;
    };
    const school = lookup('schools', 'ID SEKOLAH', schoolId);
    const candidate = lookup('candidates', 'id_casis', candidateId, true);
    const student = lookup('students', 'id_siswa', studentId, true);
    const result = {
      id: clean(row[tables[type].definition.id]), periodId: clean(row.id_periode), version: versionOf(type, row),
      updatedAt: clean(row.updated_at), createdAt: clean(row.created_at),
      schoolName: clean(school?.['NAMA SEKOLAH']), candidateName: clean(candidate?.nama), studentName: clean(student?.nama),
    };
    for (const [key, definition] of Object.entries(spec.fields)) {
      const raw = row[definition.column];
      result[key] = definition.type === 'date' ? calendarDate(raw) : definition.type === 'money' ? numberValue(raw) : clean(raw);
    }
    for (const [key, column] of Object.entries(spec.calculated || {})) {
      result[key] = key === 'paymentStatus' ? clean(row[column]) : numberValue(row[column]);
    }
    result.unlinked = (type === 'followups' && (result.referenceType === 'Casis' ? !result.candidateName : !result.schoolName))
      || (type === 'payments' && !result.studentName);
    return result;
  }

  async function list(type, query = {}) {
    if (!specs[type]) throw fail(404, 'DATA_NOT_FOUND');
    const tables = await sheets.readTables();
    const { selected } = choosePeriod(tables, clean(query.periodId));
    const from = clean(query.from), to = clean(query.to);
    if ((from && !isDateKey(from)) || (to && !isDateKey(to))) throw fail(400, 'INVALID_DATE');
    if (from && to && from > to) throw fail(400, 'INVALID_DATE_RANGE');
    const search = normalized(query.search);
    let rows = tables[type].records.filter(row => clean(row.id_periode) === selected.id && clean(row[tables[type].definition.id]))
      .map(row => view(tables, type, row));
    if (search) rows = rows.filter(row => [row.name, row.phone, row.schoolName, row.candidateName, row.studentName, row.id]
      .some(value => normalized(value).includes(search)) || (phoneKey(search).length >= 3 && phoneKey(row.phone).includes(phoneKey(search))));
    for (const key of ['schoolId', 'candidateId', 'studentId', 'wave', 'status', 'paymentStatus', 'type', 'channel', 'referenceType']) {
      if (clean(query[key])) rows = rows.filter(row => row[key] === clean(query[key]));
    }
    if (from || to) rows = rows.filter(row => {
      const date = row[specs[type].date];
      return date && (!from || date >= from) && (!to || date <= to);
    });
    rows.sort((a, b) => {
      const key = clean(query.sort) === 'name' ? 'name' : '';
      const dateOrder = clean(query.sort) === 'date' ? (a[specs[type].date] || '9999').localeCompare(b[specs[type].date] || '9999') : 0;
      return dateOrder || (key ? clean(a[key]).localeCompare(clean(b[key]), 'id') : 0)
        || sheetTime(b.updatedAt) - sheetTime(a.updatedAt) || sheetTime(b.createdAt) - sheetTime(a.createdAt)
        || b.id.localeCompare(a.id);
    });
    const total = rows.length;
    const pageSize = query.all === 'true' ? Math.max(1, total) : Math.max(1, Math.min(100, Math.floor(Number(query.pageSize) || 20)));
    const page = Math.max(1, Math.floor(Number(query.page) || 1));
    const student = type === 'payments' && clean(query.studentId)
      ? tables.students.records.find(row => clean(row.id_siswa) === clean(query.studentId) && clean(row.id_periode) === selected.id) : null;
    const paymentSummary = type === 'payments' ? {
      total: rows.some(row => row.amount === null) ? null : rows.reduce((sum, row) => sum + row.amount, 0),
      balance: student ? numberValue(student.sisa_tagihan) : null,
    } : undefined;
    return { records: rows.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize, locked: selected.locked, periodId: selected.id, paymentSummary };
  }

  async function save(type, user, input, requestIdValue, existingId = '') {
    const spec = specs[type];
    if (!spec || !input || typeof input !== 'object' || Array.isArray(input)) throw fail(400, 'INVALID_BODY');
    if (!clean(requestIdValue)) throw fail(400, 'INVALID_REQUEST_ID');
    const requestId = newRequestId(requestIdValue);
    const periodId = clean(input.periodId);
    if (!periodId) throw fail(400, 'PERIOD_REQUIRED');
    const scope = { entitas: spec.title, aksi: existingId ? 'UPDATE' : 'CREATE', id_periode: periodId };
    if (existingId) scope.id_referensi = existingId;
    const replay = await requestReplay(sheets, requestId, scope);
    if (replay) return { ...replay, requestId };
    const tables = await sheets.readTables({ force: true });
    const period = ensureOpenPeriod(tables, periodId);
    const matches = existingId ? byId(tables, type, existingId) : [];
    if (existingId && matches.length !== 1) throw fail(matches.length ? 409 : 404, matches.length ? 'DUPLICATE_ID' : 'DATA_NOT_FOUND');
    const old = matches[0];
    if (old && clean(old.id_periode) !== periodId) throw fail(404, 'DATA_NOT_FOUND');
    if (old && (typeof input.expectedVersion !== 'string' || versionOf(type, old) !== input.expectedVersion)) throw fail(409, 'DATA_CONFLICT');
    const patch = {};
    for (const [key, value] of Object.entries(input)) {
      if (['periodId', 'expectedVersion'].includes(key)) continue;
      const definition = spec.fields[key];
      if (!definition || !tables[type].headers.includes(definition.column)) throw fail(400, 'UNKNOWN_FIELD');
      const parsed = safeField(definition, value);
      if (!old || clean(old[definition.column]) !== clean(parsed)) patch[definition.column] = parsed;
    }
    if (!old) for (const definition of Object.values(spec.fields)) {
      if (definition.initial && !Object.hasOwn(patch, definition.column)) patch[definition.column] = definition.initial;
    }
    if (type === 'students' && !old && patch.id_casis) {
      const candidate = uniqueReference(tables, 'candidates', patch.id_casis, periodId);
      if (!patch.nama) patch.nama = clean(candidate.nama);
      if (!patch.gelombang && waves.includes(clean(candidate.gelombang))) patch.gelombang = clean(candidate.gelombang);
      if (!patch.id_sekolah && clean(candidate.id_sekolah)) patch.id_sekolah = clean(candidate.id_sekolah);
    }
    const merged = { ...old, ...patch };
    for (const definition of Object.values(spec.fields)) {
      if (definition.type === 'option' && (!old || Object.hasOwn(patch, definition.column))
        && !definition.options.includes(clean(merged[definition.column]))) throw fail(400, 'INVALID_STATUS');
    }
    const guards = [{ table: 'periods', row: period }];
    function guard(table, id, scoped = false) {
      const row = uniqueReference(tables, table, id, scoped ? periodId : '');
      guards.push({ table, row });
      return row;
    }
    if (['candidates', 'students'].includes(type) && !clean(merged.nama)) throw fail(400, 'ADMISSION_NAME_REQUIRED');
    const changed = column => !old || Object.hasOwn(patch, column);
    if (['candidates', 'students', 'followups'].includes(type) && clean(merged.id_sekolah) && changed('id_sekolah')) guard('schools', clean(merged.id_sekolah));
    if (type === 'candidates' && clean(merged.id_presentasi) && (changed('id_presentasi') || changed('id_sekolah'))) {
      const presentation = guard('presentations', clean(merged.id_presentasi), true);
      if (clean(merged.id_sekolah) && clean(presentation.id_sekolah) !== clean(merged.id_sekolah)) throw fail(400, 'INVALID_ADMISSION_REFERENCE');
    }
    if (type === 'candidates' && clean(merged.no_handphone)) {
      const duplicate = tables.candidates.records.some(row => clean(row.id_casis) !== existingId && clean(row.id_periode) === periodId
        && normalized(row.nama) === normalized(merged.nama) && phoneKey(row.no_handphone) === phoneKey(merged.no_handphone));
      if (duplicate && (!old || changed('nama') || changed('no_handphone'))) throw fail(409, 'DUPLICATE_CANDIDATE');
    }
    if (type === 'followups') {
      if (!clean(merged.tanggal)) throw fail(400, 'ADMISSION_DATE_REQUIRED');
      if (!old || ['tipe_referensi', 'id_sekolah', 'id_casis'].some(changed)) {
        if (merged.tipe_referensi === 'Casis' && clean(merged.id_casis) && !clean(merged.id_sekolah)) guard('candidates', clean(merged.id_casis), true);
        else if (merged.tipe_referensi === 'Sekolah' && clean(merged.id_sekolah) && !clean(merged.id_casis)) {
          // School master spans periods.
        } else throw fail(400, 'INVALID_ADMISSION_REFERENCE');
      }
    }
    if (type === 'students') {
      if (!clean(merged.gelombang) || !clean(merged.tanggal_registrasi)) throw fail(400, 'ADMISSION_DATE_REQUIRED');
      if (merged.biaya_pelatihan === '' || merged.biaya_pelatihan == null || merged.biaya_kost === '' || merged.biaya_kost == null) throw fail(400, 'INVALID_AMOUNT');
      if (clean(merged.id_casis) && (changed('id_casis') || changed('id_sekolah'))) {
        const candidate = guard('candidates', clean(merged.id_casis), true);
        if (clean(merged.id_sekolah) && clean(candidate.id_sekolah) && clean(candidate.id_sekolah) !== clean(merged.id_sekolah)) throw fail(400, 'INVALID_ADMISSION_REFERENCE');
        if (tables.students.records.some(row => clean(row.id_siswa) !== existingId && clean(row.id_periode) === periodId && clean(row.id_casis) === clean(merged.id_casis))) throw fail(409, 'DUPLICATE_REGISTRATION');
      }
    }
    if (type === 'payments') {
      if (!clean(merged.id_siswa)) throw fail(400, 'INVALID_ADMISSION_REFERENCE');
      guard('students', clean(merged.id_siswa), true);
      if (!clean(merged.tanggal)) throw fail(400, 'ADMISSION_DATE_REQUIRED');
      if (!(numberValue(merged.nominal) > 0)) throw fail(400, 'INVALID_AMOUNT');
    }
    if (!Object.keys(patch).length && old) return { id: existingId, requestId, unchanged: true };
    const recordId = existingId || spec.prefix + '_' + randomUUID();
    const now = new Date().toISOString();
    if (!old) {
      patch[tables[type].definition.id] = recordId;
      patch.id_periode = periodId;
      if (tables[type].headers.includes('created_at')) patch.created_at = now;
    }
    if (tables[type].headers.includes('updated_at')) patch.updated_at = now;
    const operations = [
      { table: type, rowNumber: old?.rowNumber || nextRow(tables[type]), record: patch, expected: old || null },
      { ...auditOperation(tables, user, { action: old ? 'UPDATE' : 'CREATE', entity: spec.title, referenceId: recordId, periodId,
        summary: spec.title + (old ? ' diperbarui.' : ' ditambahkan.'), requestId }), expected: null },
    ];
    const formulaCopies = type === 'students' && !old ? await sheets.studentFormulaCopies(operations[0].rowNumber) : [];
    const result = await commit(sheets, operations, requestId, scope, guards, { formulaCopies });
    return { id: result.id || recordId, requestId, replayed: result.replayed };
  }

  function summary(tables, periodId) {
    const candidates = tables.candidates.records.filter(row => clean(row.id_periode) === periodId && clean(row.id_casis));
    const students = tables.students.records.filter(row => clean(row.id_periode) === periodId && clean(row.id_siswa));
    const payments = tables.payments.records.filter(row => clean(row.id_periode) === periodId && clean(row.id_pembayaran));
    const followups = tables.followups.records.filter(row => clean(row.id_periode) === periodId && clean(row.id_followup)
      && ['Planned', 'Pending'].includes(clean(row.status)));
    const today = todayInJakarta();
    const due = new Set();
    const agenda = [];
    const candidateMap = new Map(candidates.map(row => [clean(row.id_casis), clean(row.nama)]));
    const schoolMap = new Map(tables.schools.records.map(row => [clean(row['ID SEKOLAH']), clean(row['NAMA SEKOLAH'])]));
    for (const row of followups) {
      const date = calendarDate(row.tanggal_followup) || calendarDate(row.tanggal);
      const candidateId = clean(row.id_casis);
      if (candidateMap.has(candidateId) && date && date <= today) due.add(candidateId);
      if (date && date >= today) agenda.push({ id: clean(row.id_followup), date, title: candidateMap.get(candidateId) || schoolMap.get(clean(row.id_sekolah)) || 'Referensi belum terhubung', kind: 'Follow-up' });
    }
    for (const row of candidates) {
      const date = calendarDate(row.tanggal_followup), candidateId = clean(row.id_casis);
      if (!date || ['Cancelled', 'Batal', 'Enrolled', 'Confirmed'].includes(clean(row.status))) continue;
      if (date <= today) due.add(candidateId);
      if (date >= today && !followups.some(f => clean(f.id_casis) === candidateId && calendarDate(f.tanggal_followup) === date)) {
        agenda.push({ id: candidateId, date, title: clean(row.nama), kind: 'Casis' });
      }
    }
    const sum = values => values.some(value => value === null) ? null : values.reduce((total, value) => total + value, 0);
    return {
      candidates: candidates.length, followupsDue: due.size, students: students.length,
      payments: sum(payments.map(row => numberValue(row.nominal))),
      balance: sum(students.map(row => numberValue(row.sisa_tagihan))),
      agenda: agenda.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).slice(0, 8),
    };
  }
  return { list, save, summary };
}
