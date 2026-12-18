import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Copy, Edit3, ExternalLink, Plus, X } from 'lucide-react';
import { apiRequest, formatCurrency, formatDate, requestId } from './api';
import { useAuth } from './auth';
import { useWorkspace } from './layout';
import { EmptyPanel, ErrorPanel, PageHeading } from './pages';
import { calendarDate, todayInJakarta } from './marketing-dates';
import { candidateStatuses, followupStatuses, followupChannels, referenceTypes, studentStatuses, waves, paymentTypes } from './admission-fields';

const f = (key, label, type = 'text', options) => ({ key, label, type, options });
const configs = {
  candidates: {
    title: 'Calon Siswa', singular: 'calon siswa', description: 'Kelola calon siswa dan jadwal tindak lanjut.',
    fields: [f('name', 'Nama', 'name'), f('phone', 'WhatsApp', 'phone'), f('schoolId', 'Sekolah', 'school'),
      f('presentationId', 'Presentasi', 'presentation'), f('wave', 'Gelombang', 'wave'),
      f('status', 'Status', 'option', candidateStatuses), f('entryDate', 'Tanggal masuk', 'date'),
      f('followupDate', 'Tanggal follow-up', 'date'), f('notes', 'Keterangan', 'notes')],
    columns: ['name', 'schoolName', 'phone', 'wave', 'status', 'followupDate'],
    filters: ['schoolId', 'wave', 'status'],
  },
  followups: {
    title: 'Follow-up', singular: 'follow-up', description: 'Pantau riwayat dan jadwal tindak lanjut sekolah dan calon siswa.',
    fields: [f('referenceType', 'Jenis referensi', 'option', referenceTypes), f('candidateId', 'Calon siswa', 'candidate'),
      f('schoolId', 'Sekolah', 'school'), f('date', 'Tanggal kegiatan', 'date'), f('channel', 'Kanal', 'option', followupChannels),
      f('status', 'Status', 'option', followupStatuses), f('result', 'Hasil', 'notes'), f('nextAction', 'Tindak lanjut', 'notes'),
      f('followupDate', 'Tanggal follow-up berikutnya', 'date'), f('pic', 'PIC')],
    columns: ['referenceType', 'referenceName', 'date', 'channel', 'status', 'followupDate'],
    filters: ['referenceType', 'channel', 'status', 'from', 'to'],
  },
  students: {
    title: 'Siswa Terdaftar', singular: 'siswa', description: 'Kelola pendaftaran siswa dan ringkasan tagihannya.',
    fields: [f('candidateId', 'Dari calon siswa', 'candidate'), f('schoolId', 'Sekolah', 'school'),
      f('name', 'Nama siswa', 'name'), f('wave', 'Gelombang', 'option', waves), f('status', 'Status registrasi', 'option', studentStatuses),
      f('registrationDate', 'Tanggal registrasi', 'date'), f('trainingCost', 'Biaya pelatihan (Rp)', 'money'),
      f('lodgingCost', 'Biaya kost (Rp)', 'money')],
    columns: ['name', 'schoolName', 'wave', 'status', 'total', 'paid', 'balance', 'paymentStatus'],
    filters: ['schoolId', 'wave', 'status', 'paymentStatus'],
  },
  payments: {
    title: 'Pembayaran', singular: 'pembayaran', description: 'Catat pembayaran dan lihat riwayat transaksi siswa.',
    fields: [f('studentId', 'Siswa', 'student'), f('date', 'Tanggal pembayaran', 'date'),
      f('type', 'Jenis pembayaran', 'option', paymentTypes), f('stage', 'Tahap'), f('amount', 'Nominal (Rp)', 'money'),
      f('proof', 'Bukti pembayaran', 'notes'), f('notes', 'Keterangan', 'notes')],
    columns: ['studentName', 'date', 'type', 'stage', 'amount'],
    filters: ['type', 'from', 'to'],
  },
};
const labels = { schoolName: 'Sekolah', candidateName: 'Calon siswa', studentName: 'Siswa', referenceName: 'Referensi',
  total: 'Total tagihan', paid: 'Total dibayar', balance: 'Sisa tagihan', paymentStatus: 'Status pembayaran',
  schoolId: 'Sekolah', wave: 'Gelombang', status: 'Status', referenceType: 'Jenis referensi', channel: 'Kanal',
  type: 'Jenis pembayaran', from: 'Dari tanggal', to: 'Sampai tanggal' };
const moneyKeys = new Set(['total', 'paid', 'balance', 'amount', 'trainingCost', 'lodgingCost']);
const dateKeys = new Set(['date', 'entryDate', 'followupDate', 'registrationDate']);
const phoneLink = value => {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.startsWith('0') ? '62' + digits.slice(1) : digits;
};

function useResource(path) {
  const { session } = useAuth();
  const token = session?.access_token;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path || !token) return undefined;
    const controller = new AbortController();
    apiRequest(path, { token, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ path, revision, data }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ path, revision, error: error.message }); });
    return () => controller.abort();
  }, [path, token, revision]);
  const current = result?.path === path && result.revision === revision ? result : null;
  return { data: current?.data, error: current?.error, loading: Boolean(path && !current), refresh: () => setRevision(n => n + 1) };
}

function Dialog({ title, subtitle, onClose, busy = false, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="modal-card marketing-dialog admission-dialog" aria-label={title}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="modal-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>
      <button type="button" className="icon-button" aria-label="Tutup" disabled={busy} onClick={onClose}><X size={19} /></button></div>
    {children}
  </dialog>;
}

function display(key, row) {
  const value = key === 'referenceName' ? (row.referenceType === 'Casis' ? row.candidateName : row.schoolName) : row[key];
  if (value === null || value === undefined || value === '') return '—';
  if (moneyKeys.has(key)) return formatCurrency(value);
  if (dateKeys.has(key)) return formatDate(value);
  return String(value);
}

function labelFor(config, key) {
  return labels[key] || config.fields.find(field => field.key === key)?.label || key;
}

function fieldOptions(key, config) {
  if (key === 'wave') return waves;
  if (key === 'paymentStatus') return ['Belum Bayar', 'Cicilan', 'Lunas'];
  return config.fields.find(field => field.key === key)?.options || [];
}

function SelectOptions({ values }) {
  return values.map(value => <option key={value} value={value}>{value}</option>);
}

function initialForm(type, record, candidateId = '') {
  const defaults = { status: type === 'candidates' ? 'New Lead' : type === 'students' ? 'Confirmed' : 'Planned',
    referenceType: 'Casis', channel: 'WhatsApp', type: 'Pelatihan', date: todayInJakarta(),
    entryDate: todayInJakarta(), registrationDate: todayInJakarta(), trainingCost: 0, lodgingCost: 0 };
  return Object.fromEntries(configs[type].fields.map(({ key }) => [key, record?.[key] ?? (key === 'candidateId' && candidateId ? candidateId : defaults[key] ?? '')]));
}

function Editor({ type, record, period, candidateId, onClose, onSaved }) {
  const { session } = useAuth();
  const [form, setForm] = useState(() => initialForm(type, record, candidateId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const submission = useRef(null);
  const prefilled = useRef(false);
  const query = new URLSearchParams({ periodId: period.id, all: 'true' });
  const schools = useResource(['candidates', 'followups', 'students'].includes(type) ? '/api/schools?' + query : null);
  const candidates = useResource(['followups', 'students'].includes(type) ? '/api/candidates?' + query : null);
  const presentations = useResource(type === 'candidates' ? '/api/presentations?' + query : null);
  const students = useResource(type === 'payments' ? '/api/students?' + query : null);
  const resources = [schools, candidates, presentations, students];
  useEffect(() => {
    if (!record && type === 'students' && candidateId && candidates.data && !prefilled.current) {
      const candidate = candidates.data.records.find(item => item.id === candidateId);
      if (candidate) {
        setForm(current => ({ ...current, candidateId, schoolId: candidate.schoolId || '', name: candidate.name,
          wave: waves.includes(candidate.wave) ? candidate.wave : '' }));
      } else setError('Calon siswa tidak ditemukan pada periode ini.');
      prefilled.current = true;
    }
  }, [candidates.data, candidateId, record, type]);

  function change(key, value) {
    setForm(current => {
      const next = { ...current, [key]: value };
      if (key === 'referenceType') { next.schoolId = ''; next.candidateId = ''; }
      if (key === 'schoolId' && type === 'candidates') next.presentationId = '';
      if (key === 'candidateId' && type === 'students' && value) {
        const candidate = candidates.data?.records.find(item => item.id === value);
        if (candidate) Object.assign(next, { name: candidate.name, schoolId: candidate.schoolId || '',
          wave: waves.includes(candidate.wave) ? candidate.wave : '' });
      }
      return next;
    });
  }
  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const initial = initialForm(type, record, candidateId);
    const values = Object.fromEntries(Object.entries(form).filter(([key, value]) => !record || value !== initial[key]));
    if (record && !Object.keys(values).length) { setError('Ubah setidaknya satu kolom.'); return; }
    const body = { ...values, periodId: period.id, ...(record ? { expectedVersion: record.version } : {}) };
    const signature = JSON.stringify(body);
    if (submission.current?.signature !== signature) submission.current = { signature, key: requestId() };
    pending.current = true; setBusy(true); setError('');
    try {
      const result = await apiRequest('/api/' + type + (record ? '/' + encodeURIComponent(record.id) : ''), {
        token: session.access_token, method: record ? 'PATCH' : 'POST', body,
        headers: { 'Idempotency-Key': submission.current.key },
      });
      onSaved(result);
    } catch (cause) { setError(cause.message); }
    finally { pending.current = false; setBusy(false); }
  }
  const visible = configs[type].fields.filter(field =>
    type !== 'followups' || (field.key !== 'schoolId' || form.referenceType === 'Sekolah') && (field.key !== 'candidateId' || form.referenceType === 'Casis'));
  function referenceOptions(kind) {
    if (kind === 'school') return (schools.data?.records || []).map(item => ({ id: item.id, label: item.name }));
    if (kind === 'candidate') return (candidates.data?.records || []).map(item => ({ id: item.id, label: item.name }));
    if (kind === 'student') return (students.data?.records || []).map(item => ({ id: item.id, label: item.name }));
    if (kind === 'presentation') return (presentations.data?.records || []).filter(item => !form.schoolId || item.schoolId === form.schoolId)
      .map(item => ({ id: item.id, label: (item.schoolName || 'Presentasi') + ' · ' + item.id }));
    return [];
  }
  return <Dialog title={(record ? 'Edit ' : 'Tambah ') + configs[type].singular} subtitle={period.name} onClose={onClose} busy={busy}>
    {resources.filter(item => item.error).map((item, i) => <ErrorPanel key={i} message={item.error} onRetry={item.refresh} />)}
    <form onSubmit={submit}>
      <fieldset className="form-grid marketing-fieldset" disabled={busy || period.locked}>
        {visible.map(field => {
          const { key, label, type: kind, options } = field;
          const value = form[key] ?? '';
          const set = event => change(key, event.target.value);
          const reference = ['school', 'candidate', 'presentation', 'student'].includes(kind);
          const choices = reference ? referenceOptions(kind) : [];
          const required = kind === 'name' || kind === 'money' || (kind === 'date' && key !== 'followupDate' && key !== 'entryDate')
            || (type === 'followups' && reference) || (type === 'payments' && key === 'studentId') || (type === 'students' && key === 'wave');
          return <label key={key} className={'field' + (kind === 'notes' ? ' field-wide' : '')}>
            <span>{label}{required && <b> *</b>}</span>
            {reference ? <select value={value} onChange={set} required={required}>
              <option value="">{required ? 'Pilih data' : 'Tanpa referensi'}</option>
              {value && !choices.some(item => item.id === value) && <option value={value}>Referensi lama · {value}</option>}
              {choices.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select> : kind === 'option' ? <select value={value} onChange={set} required={key !== 'wave' || type === 'students'}>
              <option value="">Pilih</option>{value && !options.includes(value) && <option value={value}>{value}</option>}
              <SelectOptions values={options} /></select>
              : kind === 'notes' ? <textarea rows={2} value={value} onChange={set} maxLength={2000} />
              : kind === 'wave' ? <><input list="admission-waves" value={value} onChange={set} /><datalist id="admission-waves">{waves.map(wave => <option key={wave} value={wave} />)}</datalist></>
              : <input type={kind === 'date' ? 'date' : kind === 'money' ? 'number' : kind === 'phone' ? 'tel' : 'text'}
                min={kind === 'money' ? (key === 'amount' ? 1 : 0) : undefined} step={kind === 'money' ? 1 : undefined}
                value={value} onChange={set} required={required} maxLength={kind === 'name' ? 200 : 2000} />}
          </label>;
        })}
      </fieldset>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="modal-footer"><div><button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>Batal</button>
        <button className="button button-primary" disabled={busy || resources.some(item => item.error || item.loading)}>{busy ? 'Menyimpan…' : 'Simpan'}</button></div></div>
    </form>
  </Dialog>;
}

function Details({ type, record, period, onClose }) {
  const config = configs[type];
  const [notice, setNotice] = useState('');
  async function copy() {
    try { await navigator.clipboard.writeText(record.phone); setNotice('Nomor disalin.'); }
    catch { setNotice('Browser tidak mengizinkan clipboard.'); }
  }
  const keys = [...config.fields.map(field => field.key), ...(type === 'students' ? ['total', 'paid', 'balance', 'paymentStatus'] : [])];
  return <Dialog title={'Detail ' + config.singular} subtitle={period.name} onClose={onClose}>
    {record.unlinked && <div className="inline-warning">Referensi data lama belum terhubung.</div>}
    <dl className="marketing-detail">{keys.map(key => <div key={key}><dt>{labelFor(config, key)}</dt>
      <dd>{['schoolId', 'candidateId', 'studentId', 'presentationId'].includes(key)
        ? (key === 'schoolId' ? record.schoolName : key === 'candidateId' ? record.candidateName : key === 'studentId' ? record.studentName : '') || display(key, record)
        : display(key, record)}</dd></div>)}</dl>
    {type === 'candidates' && record.phone && <div className="marketing-controls">
      <button className="button button-secondary" onClick={copy}><Copy size={15} />Salin nomor</button>
      <a className="button button-secondary" href={'https://wa.me/' + phoneLink(record.phone)} target="_blank" rel="noreferrer"><ExternalLink size={15} />WhatsApp</a>
      <span role="status">{notice}</span></div>}
    {type === 'students' && <Link className="button button-secondary" to={'/payments?studentId=' + encodeURIComponent(record.id)} onClick={onClose}>Riwayat pembayaran</Link>}
    <div className="modal-footer"><button className="button button-secondary" onClick={onClose}>Tutup</button></div>
  </Dialog>;
}

function AdmissionList({ type, period }) {
  const config = configs[type];
  const { reload } = useWorkspace();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(() => params.get('studentId') ? 'studentId=' + encodeURIComponent(params.get('studentId')) : '');
  const [editor, setEditor] = useState(() => type === 'students' && params.get('candidateId') ? null : undefined);
  const [detail, setDetail] = useState(null);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const preset = type === 'students' ? params.get('candidateId') || '' : '';
  const query = new URLSearchParams(filters);
  query.set('periodId', period.id); query.set('page', String(page)); query.set('pageSize', '20');
  const list = useResource('/api/' + type + '?' + query);
  const schools = useResource(config.filters.includes('schoolId') ? '/api/schools?' + new URLSearchParams({ periodId: period.id, all: 'true' }) : null);
  const locked = period.locked || list.data?.locked;
  function closeEditor() {
    setEditor(undefined);
    if (preset) { const next = new URLSearchParams(params); next.delete('candidateId'); setParams(next, { replace: true }); }
  }
  function apply(event) {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) if (String(value).trim()) next.set(key, String(value).trim());
    setFilters(next.toString()); setPage(1);
    if (params.has('studentId')) setParams({}, { replace: true });
  }
  function reset() { setFilters(''); setPage(1); if (params.has('studentId')) setParams({}, { replace: true }); }
  const pages = Math.max(1, Math.ceil((list.data?.total || 0) / (list.data?.pageSize || 20)));
  return <>
    <PageHeading eyebrow="PENERIMAAN" title={config.title} description={config.description}
      action={<button className="button button-primary" disabled={locked || !list.data} onClick={() => setEditor(null)}><Plus size={16} />Tambah {config.singular}</button>} />
    {locked && <div className="inline-warning">Periode terkunci. Data dapat dibaca dalam mode baca saja.</div>}
    {notice && <div className="inline-warning" role="status">{notice}</div>}
    {type === 'payments' && list.data?.paymentSummary && <div className="school-kpi-grid">
      <div className="school-kpi"><span>Total pembayaran sesuai filter</span><strong>{list.data.paymentSummary.total === null ? '—' : formatCurrency(list.data.paymentSummary.total)}</strong></div>
      {params.get('studentId') && <div className="school-kpi"><span>Sisa tagihan siswa</span><strong>{list.data.paymentSummary.balance === null ? '—' : formatCurrency(list.data.paymentSummary.balance)}</strong></div>}
    </div>}
    <section className="surface-card table-card">
      <form className="marketing-filters" onSubmit={apply} onReset={reset}>
        <label className="field"><span>Pencarian</span><input type="search" name="search" placeholder={type === 'candidates' ? 'Nama atau nomor HP' : 'Cari data'} /></label>
        {config.filters.map(key => <label className="field" key={key}><span>{labels[key] || key}</span>
          {key === 'from' || key === 'to' ? <input type="date" name={key} /> :
            <select name={key} defaultValue=""><option value="">Semua</option>
              {key === 'schoolId' ? (schools.data?.records || []).map(school => <option key={school.id} value={school.id}>{school.name}</option>)
                : <SelectOptions values={fieldOptions(key, config)} />}</select>}</label>)}
        <label className="field"><span>Urutkan</span><select name="sort" defaultValue="recent">
          <option value="recent">Terbaru</option>{['candidates', 'students'].includes(type) && <option value="name">Nama</option>}<option value="date">Tanggal</option></select></label>
        <div className="marketing-controls"><button className="button button-primary" type="submit">Terapkan</button>
          <button className="button button-secondary" type="reset">Reset</button></div>
      </form>
      {params.get('studentId') && <div className="inline-warning">Menampilkan riwayat siswa terpilih. <button className="button button-secondary" onClick={reset}>Semua pembayaran</button></div>}
      {schools.error && <ErrorPanel message={schools.error} onRetry={schools.refresh} />}
      {list.loading ? <div className="loading-panel" role="status"><span className="spinner" />Memuat data…</div>
        : list.error ? <ErrorPanel message={list.error} onRetry={list.refresh} />
        : !list.data?.records.length ? <EmptyPanel title="Belum ada hasil" detail="Tambahkan data atau ubah filter pencarian." />
        : <div className="table-scroll"><table className="data-table admission-table">
          <thead><tr>{config.columns.map(key => <th key={key}>{labelFor(config, key)}</th>)}<th>Aksi</th></tr></thead>
          <tbody>{list.data.records.map(row => <tr key={row.id}>
            {config.columns.map((key, index) => <td key={key}>{index === 0
              ? <><button className="school-name-button" onClick={() => setDetail(row)}>{display(key, row)}</button>
                {row.unlinked && <small className="marketing-unlinked">Referensi belum terhubung</small>}</> : display(key, row)}</td>)}
            <td><div className="marketing-controls">
              <button className="icon-button" aria-label="Detail" onClick={() => setDetail(row)}>•••</button>
              <button className="icon-button" aria-label="Edit" disabled={locked} onClick={() => setEditor(row)}><Edit3 size={16} /></button>
              {type === 'candidates' && !locked && <button className="small-action" onClick={() => navigate('/students?candidateId=' + encodeURIComponent(row.id))}>Daftarkan</button>}
              {type === 'students' && <Link className="small-action" to={'/payments?studentId=' + encodeURIComponent(row.id)}>Pembayaran</Link>}
            </div></td>
          </tr>)}</tbody></table></div>}
      {list.data && <div className="table-pagination"><span>Halaman {page} dari {pages} · {list.data.total} data</span><div>
        <button disabled={page <= 1} onClick={() => setPage(n => n - 1)}>Sebelumnya</button>
        <button disabled={page >= pages} onClick={() => setPage(n => n + 1)}>Selanjutnya</button></div></div>}
    </section>
    {editor !== undefined && !locked && <Editor type={type} record={editor} period={period} candidateId={preset}
      onClose={closeEditor} onSaved={() => { closeEditor(); setNotice('Perubahan tersimpan.'); list.refresh(); void reload(); }} />}
    {detail && <Details type={type} record={detail} period={period} onClose={() => setDetail(null)} />}
  </>;
}

export function AdmissionPage({ type }) {
  const { bootstrap, error, reload } = useWorkspace();
  const period = bootstrap?.currentPeriod;
  if (!period) return <><PageHeading eyebrow="PENERIMAAN" title={configs[type].title} />
    {error ? <ErrorPanel message={error} onRetry={reload} /> : <div className="loading-panel"><span className="spinner" />Memuat periode…</div>}</>;
  return <AdmissionList key={type + '-' + period.id} type={type} period={period} />;
}
