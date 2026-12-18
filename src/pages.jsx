import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, ArrowDownToLine, ArrowUpRight, CalendarClock, Check, ChevronLeft, ChevronRight,
  ClipboardList, Copy, Edit3, ExternalLink, FileText, Filter, MapPin, Plus, RefreshCw,
  School, Search, ShieldAlert, Users, X,
} from 'lucide-react';
import { apiRequest, downloadCsv, formatCurrency, formatDate, requestId } from './api';
import { useAuth } from './auth';
import { useWorkspace } from './layout';

export function PageHeading({ eyebrow, title, description, action }) {
  return <div className="page-heading">
    <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>
    {action && <div className="heading-action">{action}</div>}
  </div>;
}

export function ErrorPanel({ message, onRetry }) {
  return <div className="error-panel"><ShieldAlert size={22} /><div><strong>Data belum dapat dimuat</strong><p>{message}</p></div><button className="button button-secondary" onClick={onRetry}><RefreshCw size={16} />Coba lagi</button></div>;
}

export function EmptyPanel({ title = 'Belum ada data', detail = 'Data akan tampil setelah tersedia di spreadsheet RADAR.', icon: Icon = FileText }) {
  return <div className="empty-panel"><span className="empty-icon"><Icon size={22} /></span><strong>{title}</strong><p>{detail}</p></div>;
}

function MetricCard({ icon: Icon, label, value, note, tone = 'blue' }) {
  return <article className={`metric-card metric-${tone}`}><span className="metric-icon"><Icon size={18} /></span><div className="metric-label">{label}</div><strong>{value}</strong>{note && <small>{note}</small>}</article>;
}

export function DashboardPage() {
  const { bootstrap, loading, error, reload } = useWorkspace();
  if (loading && !bootstrap) return <div className="loading-panel"><span className="spinner" />Memuat ringkasan…</div>;
  if (error && !bootstrap) return <ErrorPanel message={error} onRetry={reload} />;
  const summary = bootstrap?.summary;
  if (!summary) return <EmptyPanel title="Ringkasan belum tersedia" />;
  const progress = Object.entries(summary.presentations.statuses || {}).filter(([status]) => ['on progress', 'not started', 'dalam proses'].includes(status.toLowerCase())).reduce((total, [, count]) => total + count, 0);
  const accepted = Object.entries(summary.presentations.statuses || {}).filter(([status]) => ['allowed', 'disetujui', 'approved'].includes(status.toLowerCase())).reduce((total, [, count]) => total + count, 0);
  const cards = [
    { icon: School, label: 'Total sekolah', value: summary.schools.total, note: 'Master sekolah lintas periode', tone: 'blue' },
    { icon: ArrowUpRight, label: 'Pengajuan presentasi', value: summary.presentations.total, note: `${progress} masih dalam proses`, tone: 'violet' },
    { icon: Check, label: 'Disetujui', value: accepted, note: 'Sesuai status pada worksheet', tone: 'green' },
    { icon: MapPin, label: 'Rencana sowan', value: summary.visits.total, note: 'Untuk periode terpilih', tone: 'amber' },
  ];
  const tierCards = [
    ['Tier 1', summary.schools.tiers['Tier 1'] || 0, 'tier-one'],
    ['Tier 2', summary.schools.tiers['Tier 2'] || 0, 'tier-two'],
    ['Tier 3', summary.schools.tiers['Tier 3'] || 0, 'tier-three'],
    ['Belum ditentukan', summary.schools.tiers['Belum Ditentukan'] || 0, 'tier-empty'],
  ];
  return <>
    <PageHeading eyebrow="DASHBOARD" title="Ringkasan" description={`Pantau aktivitas marketing untuk periode ${bootstrap.currentPeriod.name}.`} />
    {error && <div className="inline-warning">{error}</div>}
    <section className="metric-grid">{cards.map(card => <MetricCard key={card.label} {...card} />)}</section>
    {summary.admissions && <section className="surface-card activity-panel admissions-summary">
      <div className="section-heading"><div><h2>Ringkasan penerimaan</h2><p>Data penerimaan periode terpilih.</p></div>
        <Link className="text-link" to="/candidates">Calon siswa <ArrowUpRight size={15} /></Link></div>
      <div className="metric-grid">
        {[
          ['Calon siswa', summary.admissions.candidates, School],
          ['Perlu follow-up', summary.admissions.followupsDue, Activity],
          ['Siswa terdaftar', summary.admissions.students, Users],
          ['Total pembayaran', summary.admissions.payments === null ? '—' : formatCurrency(summary.admissions.payments), Check],
          ['Sisa tagihan', summary.admissions.balance === null ? '—' : formatCurrency(summary.admissions.balance), FileText],
        ].map(([label, value, icon]) => <MetricCard key={label} label={label} value={value} icon={icon} />)}
      </div>
      {summary.admissions.agenda?.length > 0 && <div className="admissions-agenda">
        <h3>Agenda follow-up mendatang</h3>
        {summary.admissions.agenda.map(item => <Link className="agenda-item" key={item.kind + item.id} to={item.kind === 'Casis' ? '/candidates' : '/followups'}>
          <span className="agenda-copy"><strong>{item.title}</strong><small>{item.kind}</small></span><time>{formatDate(item.date)}</time>
        </Link>)}
      </div>}
    </section>}
    <div className="dashboard-lower-grid">
      <section className="surface-card tier-summary">
        <div className="section-heading"><div><h2>Segmentasi sekolah</h2><p>Tier berasal dari worksheet Segmentasi Sekolah.</p></div><span className="period-pill">{bootstrap.currentPeriod.name}</span></div>
        <div className="tier-grid">{tierCards.map(([label, value, tone]) => <div className={`tier-tile ${tone}`} key={label}><span>{label}</span><strong>{value}</strong><small>sekolah</small></div>)}</div>
        <Link className="text-link" to="/schools">Lihat database sekolah <ArrowUpRight size={15} /></Link>
      </section>
      <section className="surface-card agenda-panel">
        <div className="section-heading"><div><h2>Jadwal mendatang</h2><p>Jadwal presentasi dan kunjungan sekolah.</p></div><CalendarClock size={19} className="muted-icon" /></div>
        {bootstrap.agenda?.length ? <div className="agenda-list">{bootstrap.agenda.map(item => <article className="agenda-item" key={`${item.kind}-${item.id}`}><div className={`agenda-date ${item.kind === 'Presentasi' ? 'agenda-purple' : 'agenda-blue'}`}><span>{formatDate(item.date, { day: 'numeric' })}</span><small>{formatDate(item.date, { month: 'short' })}</small></div><div className="agenda-copy"><strong>{item.title || item.kind}</strong><span>{item.kind}{item.status ? ` · ${item.status}` : ''}</span></div><time>{formatDate(item.date, { day: 'numeric', month: 'short' })}</time></article>)}</div> : <EmptyPanel title="Belum ada jadwal" detail="Jadwal kegiatan untuk periode ini akan muncul di sini." icon={CalendarClock} />}
      </section>
    </div>
    <section className="surface-card activity-panel">
      <div className="section-heading"><div><h2>Aktivitas terakhir</h2><p>Perubahan penting yang tercatat di RADAR.</p></div><Link className="text-link" to="/logs">Semua aktivitas <ArrowUpRight size={15} /></Link></div>
      {bootstrap.recentActivity?.length ? <div className="activity-list">{bootstrap.recentActivity.map(entry => <div className="activity-row" key={entry.id}><span className="activity-marker"><Activity size={16} /></span><div><strong>{entry.summary}</strong><small>{entry.action} · {entry.entity}</small></div><time>{formatDate(entry.date, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></div>)}</div> : <div className="activity-empty"><ClipboardList size={18} /><span>Belum ada perubahan yang tercatat pada Log Aktivitas.</span></div>}
    </section>
  </>;
}

const schoolColumns = [
  { key: 'name', label: 'Nama sekolah' }, { key: 'region', label: 'Daerah' }, { key: 'tier', label: 'Tier' },
  { key: 'contactName', label: 'Guru BK/BKK' }, { key: 'position', label: 'Jabatan' }, { key: 'whatsapp', label: 'WhatsApp' },
];

export function TierBadge({ tier }) {
  const tone = tier === 'Tier 1' ? 'badge-tier-1' : tier === 'Tier 2' ? 'badge-tier-2' : tier === 'Tier 3' ? 'badge-tier-3' : 'badge-tier-none';
  return <span className={`tier-badge ${tone}`}><i />{tier || 'Belum Ditentukan'}</span>;
}

function SchoolDialog({ school, periodId, onClose, onSaved, readOnly = false }) {
  const { session } = useAuth();
  const [form, setForm] = useState({ name: school?.name || '', region: school?.region || '', contactName: school?.contactName || '', position: school?.position || '', whatsapp: school?.whatsapp || '', note: school?.note || '', tier: school?.tier || 'Belum Ditentukan' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    if (readOnly) return;
    setError('');
    setBusy(true);
    try {
      const method = school ? 'PATCH' : 'POST';
      const url = school ? `/api/schools/${encodeURIComponent(school.id)}` : '/api/schools';
      await apiRequest(url, { token: session?.access_token, method, headers: { 'Idempotency-Key': requestId() }, body: { ...form, periodId, ...(school ? { expectedUpdatedAt: school.updatedAt || '' } : {}) } });
      await onSaved();
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && !busy && onClose()}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="school-dialog-title">
      <div className="modal-heading"><div><span className="eyebrow">DATABASE SEKOLAH</span><h2 id="school-dialog-title">{readOnly ? 'Detail sekolah' : school ? 'Edit sekolah' : 'Tambah sekolah'}</h2><p>Tier tersimpan sebagai segmentasi pada periode terpilih.</p></div><button className="icon-button" aria-label="Tutup" onClick={onClose}><X size={19} /></button></div>
      <form onSubmit={submit}>
        <div className="form-grid"><label className="field field-wide"><span>Nama sekolah <b>*</b></span><input required disabled={readOnly} maxLength={200} name="name" value={form.name} onChange={set} placeholder="Contoh: SMKN 1 Cilacap" autoFocus /></label>
          <label className="field"><span>Daerah <b>*</b></span><input required disabled={readOnly} maxLength={200} name="region" value={form.region} onChange={set} placeholder="Kabupaten / kota" /></label>
          <label className="field"><span>Tier untuk periode ini</span><select disabled={readOnly} name="tier" value={form.tier} onChange={set}><option>Belum Ditentukan</option><option>Tier 1</option><option>Tier 2</option><option>Tier 3</option></select></label>
          <label className="field"><span>Guru BK/BKK</span><input disabled={readOnly} maxLength={150} name="contactName" value={form.contactName} onChange={set} /></label>
          <label className="field"><span>Jabatan</span><input disabled={readOnly} maxLength={120} name="position" value={form.position} onChange={set} /></label>
          <label className="field field-wide"><span>WhatsApp</span><input disabled={readOnly} maxLength={40} name="whatsapp" value={form.whatsapp} onChange={set} inputMode="tel" placeholder="08xx atau +62…" /></label>
          <label className="field field-wide"><span>Keterangan</span><textarea disabled={readOnly} rows="3" maxLength={2000} name="note" value={form.note} onChange={set} /></label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-footer"><span className="form-period"><CalendarClock size={15} />{readOnly ? 'Mode baca saja' : school ? 'Data master dan Tier periode terpilih' : 'Sekolah baru ditambahkan satu kali'}</span><div>{readOnly ? <button type="button" className="button button-secondary" onClick={onClose}>Tutup</button> : <><button type="button" className="button button-ghost" onClick={onClose} disabled={busy}>Batal</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? <><span className="button-spinner" />Menyimpan…</> : <><Check size={16} />Simpan sekolah</>}</button></>}</div></div>
      </form>
    </section>
  </div>;
}

export function SchoolsPage() {
  const { session } = useAuth();
  const { periodId, bootstrap, reload } = useWorkspace();
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('');
  const [tier, setTier] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogSchool, setDialogSchool] = useState(undefined);
  const [notice, setNotice] = useState('');
  const locked = bootstrap?.currentPeriod?.locked;
  const tierCounts = bootstrap?.summary?.schools?.tiers || {};

  useEffect(() => { const timer = setTimeout(() => { setSearch(term.trim()); setPage(1); }, 250); return () => clearTimeout(timer); }, [term]);
  const query = useMemo(() => new URLSearchParams({ periodId, page: String(page), pageSize: '20', ...(search ? { search } : {}), ...(region ? { region } : {}), ...(tier ? { tier } : {}) }), [periodId, page, search, region, tier]);
  const refresh = async () => {
    setLoading(true); setError('');
    try { setData(await apiRequest(`/api/schools?${query.toString()}`, { token: session?.access_token })); }
    catch (cause) { setError(cause.message); setData(null); }
    finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, [session?.access_token, query.toString()]);

  async function exportData() {
    try {
      const exportQuery = new URLSearchParams({ periodId, all: 'true', ...(search ? { search } : {}), ...(region ? { region } : {}), ...(tier ? { tier } : {}) });
      const result = await apiRequest(`/api/schools?${exportQuery}`, { token: session?.access_token });
      downloadCsv(`radar-sekolah-${bootstrap?.currentPeriod?.name || 'periode'}.csv`, schoolColumns, result.records);
    } catch (cause) { setError(cause.message); }
  }

  function contactNumber(value) {
    let digits = String(value || '').replace(/\D/g, '');
    if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
    return digits;
  }
  async function copyNumber(value) {
    try { await navigator.clipboard.writeText(value); setNotice('Nomor WhatsApp disalin.'); setTimeout(() => setNotice(''), 2200); }
    catch { setNotice('Browser tidak mengizinkan akses clipboard.'); setTimeout(() => setNotice(''), 3000); }
  }

  const pageCount = Math.max(1, Math.ceil((data?.total || 0) / (data?.pageSize || 20)));
  return <>
    <PageHeading eyebrow="MARKETING SEKOLAH" title="Database Sekolah" description="Satu master sekolah untuk seluruh periode. Tier tersimpan sesuai periode yang dipilih." action={<><button className="button button-secondary" onClick={exportData} disabled={!data?.total}><ArrowDownToLine size={16} />Export CSV</button><button className="button button-primary" onClick={() => setDialogSchool(null)} disabled={locked}><Plus size={17} />Tambah sekolah</button></>} />
    {locked && <div className="inline-warning">Periode ini terkunci. Perubahan sekolah dan Tier dinonaktifkan.</div>}
    {notice && <div className="toast-message"><Check size={16} />{notice}</div>}
    <section className="school-kpi-grid">
      {[['Total sekolah', bootstrap?.summary?.schools?.total ?? '—'], ['Tier 1', tierCounts['Tier 1'] ?? '—'], ['Tier 2', tierCounts['Tier 2'] ?? '—'], ['Tier 3', tierCounts['Tier 3'] ?? '—'], ['Belum ditentukan', tierCounts['Belum Ditentukan'] ?? '—']].map(([label, value], i) => <div className={`school-kpi school-kpi-${i}`} key={label}><span>{label}</span><strong>{value}</strong></div>)}
    </section>
    <section className="surface-card table-card">
      <div className="table-toolbar"><div className="table-title"><div><h2>Daftar sekolah</h2><p>{data ? `${data.total} sekolah ditemukan` : 'Data sekolah mengikuti periode terpilih'}</p></div></div>
        <div className="table-filters"><label className="search-field"><Search size={16} /><input aria-label="Cari sekolah" value={term} onChange={event => setTerm(event.target.value)} placeholder="Cari sekolah…" /></label><label className="filter-select"><Filter size={15} /><select aria-label="Filter daerah" value={region} onChange={event => { setRegion(event.target.value); setPage(1); }}><option value="">Semua daerah</option>{(data?.regions || []).map(value => <option key={value}>{value}</option>)}</select></label><label className="filter-select tier-filter"><select aria-label="Filter Tier" value={tier} onChange={event => { setTier(event.target.value); setPage(1); }}><option value="">Semua Tier</option><option>Tier 1</option><option>Tier 2</option><option>Tier 3</option><option>Belum Ditentukan</option></select></label></div>
      </div>
      {error ? <ErrorPanel message={error} onRetry={refresh} /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Sekolah</th><th>Daerah</th><th>Tier</th><th>Guru BK/BKK</th><th>Jabatan</th><th>WhatsApp</th><th>Keterangan</th><th aria-label="Aksi" /></tr></thead>
        <tbody>{loading ? <tr><td colSpan="8"><div className="table-loading"><span className="spinner" />Memuat data sekolah…</div></td></tr> : !data?.records?.length ? <tr><td colSpan="8"><EmptyPanel title="Sekolah belum ditemukan" detail={search || region || tier ? 'Coba ubah kata pencarian atau filter.' : 'Tambahkan sekolah pertama untuk memulai database.'} icon={School} /></td></tr> : data.records.map(school => <tr key={school.id}>
          <td><button className="school-name-button" onClick={() => setDialogSchool(school)}><span className="school-avatar">{school.name.slice(0, 1).toUpperCase()}</span><strong>{school.name}</strong></button></td>
          <td><span className="region-cell"><MapPin size={14} />{school.region || '—'}</span></td><td><TierBadge tier={school.tier} /></td>
          <td>{school.contactName || <span className="muted-text">Belum diisi</span>}</td><td>{school.position || <span className="muted-text">—</span>}</td>
          <td>{school.whatsapp ? <div className="whatsapp-cell"><button className="plain-link" onClick={() => copyNumber(school.whatsapp)} title="Salin nomor"><Copy size={14} />{school.whatsapp}</button>{contactNumber(school.whatsapp) && <a href={`https://wa.me/${contactNumber(school.whatsapp)}`} target="_blank" rel="noreferrer" aria-label="Buka WhatsApp" title="Buka WhatsApp"><ExternalLink size={13} /></a>}</div> : <span className="muted-text">—</span>}</td>
          <td className="note-cell" title={school.note}>{school.note || <span className="muted-text">—</span>}</td><td><button className="row-action" aria-label={`Edit ${school.name}`} title="Edit sekolah" disabled={locked} onClick={() => setDialogSchool(school)}><Edit3 size={16} /></button></td>
        </tr>)}</tbody></table></div>}
      <div className="table-pagination"><span>Menampilkan {data?.total ? Math.min((page - 1) * 20 + 1, data.total) : 0}–{Math.min(page * 20, data?.total || 0)} dari {data?.total ?? '—'} sekolah</span><div><button aria-label="Halaman sebelumnya" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}><ChevronLeft size={16} /></button><span className="page-index">{page} / {pageCount}</span><button aria-label="Halaman selanjutnya" disabled={page >= pageCount || loading} onClick={() => setPage(value => value + 1)}><ChevronRight size={16} /></button></div></div>
    </section>
    {dialogSchool !== undefined && <SchoolDialog school={dialogSchool} periodId={periodId} readOnly={locked} onClose={() => setDialogSchool(undefined)} onSaved={async () => { setDialogSchool(undefined); await refresh(); await reload(); setNotice('Perubahan sekolah tersimpan.'); setTimeout(() => setNotice(''), 2400); }} />}
  </>;
}

function PeriodDialog({ period, periods, selectedId, onClose, onSaved }) {
  const { session } = useAuth();
  const [form, setForm] = useState({ name: period?.name || '', startDate: period?.startDate || '', endDate: period?.endDate || '', note: period?.note || '', copySegments: false, sourcePeriodId: selectedId || periods[0]?.id || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = event => setForm(current => ({ ...current, [event.target.name]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = period
        ? await apiRequest(`/api/periods/${encodeURIComponent(period.id)}`, { token: session?.access_token, method: 'PATCH', headers: { 'Idempotency-Key': requestId() }, body: { name: form.name, startDate: form.startDate, endDate: form.endDate, note: form.note, expectedUpdatedAt: period.updatedAt || '' } })
        : await apiRequest('/api/periods', { token: session?.access_token, method: 'POST', headers: { 'Idempotency-Key': requestId() }, body: form });
      await onSaved(result.id);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && !busy && onClose()}><section className="modal-card modal-narrow" role="dialog" aria-modal="true" aria-labelledby="period-dialog-title">
    <div className="modal-heading"><div><span className="eyebrow">ADMINISTRASI</span><h2 id="period-dialog-title">{period ? 'Edit periode' : 'Buat periode baru'}</h2><p>Master sekolah tetap digunakan lintas periode.</p></div><button className="icon-button" aria-label="Tutup" onClick={onClose}><X size={19} /></button></div>
    <form onSubmit={submit}><div className="form-grid"><label className="field field-wide"><span>Nama periode <b>*</b></span><input required maxLength={200} name="name" value={form.name} onChange={set} placeholder="2027/2028" autoFocus /></label>
      <label className="field"><span>Tanggal mulai</span><input type="date" name="startDate" value={form.startDate} onChange={set} /></label><label className="field"><span>Tanggal selesai</span><input type="date" name="endDate" value={form.endDate} onChange={set} /></label>
      <label className="field field-wide"><span>Keterangan</span><textarea rows="3" maxLength={1000} name="note" value={form.note} onChange={set} /></label>
      {!period && <><label className="check-field field-wide"><input type="checkbox" name="copySegments" checked={form.copySegments} onChange={set} /><span><strong>Salin segmentasi Tier</strong><small>Menyalin Tier ke periode baru. Target dan evaluasi lama tidak ikut disalin.</small></span></label>{form.copySegments && <label className="field field-wide"><span>Salin dari periode</span><select name="sourcePeriodId" value={form.sourcePeriodId} onChange={set}>{periods.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}</>}
    </div>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-footer"><span className="form-period"><CalendarClock size={15} />{period ? 'Perubahan tercatat pada Log Aktivitas' : 'Status awal periode: Belum Aktif'}</span><div><button type="button" className="button button-ghost" onClick={onClose} disabled={busy}>Batal</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? <><span className="button-spinner" />Menyimpan…</> : <><Check size={16} />{period ? 'Simpan perubahan' : 'Buat periode'}</>}</button></div></div></form>
  </section></div>;
}

function StatusBadge({ children, tone = 'neutral' }) {
  return <span className={`status-badge status-${tone}`}><i />{children}</span>;
}

export function PeriodsPage() {
  const { session } = useAuth();
  const { bootstrap, periodId, refreshFor } = useWorkspace();
  const [dialogPeriod, setDialogPeriod] = useState(undefined);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const periods = bootstrap?.periods || [];
  async function action(period, nextAction) {
    setBusyId(`${period.id}-${nextAction}`); setError('');
    try {
      await apiRequest(`/api/periods/${encodeURIComponent(period.id)}/actions`, { token: session?.access_token, method: 'POST', headers: { 'Idempotency-Key': requestId() }, body: { action: nextAction } });
      await refreshFor(nextAction === 'activate' ? period.id : periodId);
    } catch (cause) { setError(cause.message); }
    finally { setBusyId(''); }
  }
  return <>
    <PageHeading eyebrow="ADMINISTRASI" title="Periode penerimaan" description="Kelola siklus penerimaan dalam satu database sekolah yang sama." action={<button className="button button-primary" onClick={() => setDialogPeriod(null)}><Plus size={17} />Buat periode</button>} />
    {error && <div className="form-error page-form-error" role="alert">{error}</div>}
    <div className="period-overview"><div className="period-overview-icon"><CalendarClock size={21} /></div><div><small>PERIODE OPERASIONAL</small><strong>{bootstrap?.currentPeriod?.name || '—'}</strong><span>{bootstrap?.currentPeriod?.locked ? 'Data periode ini dikunci' : 'Data periode ini dapat diperbarui'}</span></div><span className="period-pill">{bootstrap?.currentPeriod?.status || '—'}</span></div>
    <section className="surface-card table-card"><div className="table-toolbar"><div><h2>Daftar periode</h2><p>{periods.length} periode tercatat</p></div></div>
      <div className="table-scroll"><table className="data-table periods-table"><thead><tr><th>Periode</th><th>Rentang waktu</th><th>Status</th><th>Penguncian</th><th>Dibuat / diperbarui</th><th>Aksi</th></tr></thead><tbody>
        {!periods.length ? <tr><td colSpan="6"><EmptyPanel title="Belum ada periode" detail="Buat periode pertama untuk mulai menggunakan RADAR." icon={CalendarClock} /></td></tr> : periods.map(period => <tr key={period.id}>
          <td><strong className="period-name-cell">{period.name}</strong><small className="period-note-cell">{period.note || 'Tanpa keterangan'}</small></td>
          <td>{period.startDate || period.endDate ? `${formatDate(period.startDate)} – ${formatDate(period.endDate)}` : <span className="muted-text">Belum diatur</span>}</td>
          <td><StatusBadge tone={period.status === 'Aktif' ? 'active' : period.status === 'Ditutup' ? 'closed' : 'neutral'}>{period.status || '—'}</StatusBadge></td>
          <td><StatusBadge tone={period.locked ? 'locked' : 'open'}>{period.locked ? 'Terkunci' : 'Terbuka'}</StatusBadge></td>
          <td>{formatDate(period.updatedAt || period.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
          <td><div className="period-actions"><button className="row-action" disabled={Boolean(busyId) || period.locked} title="Edit periode" aria-label={`Edit ${period.name}`} onClick={() => setDialogPeriod(period)}><Edit3 size={15} /></button>{period.status !== 'Aktif' && <button className="small-action" disabled={Boolean(busyId) || period.locked} onClick={() => action(period, 'activate')}>{busyId === `${period.id}-activate` ? 'Memproses…' : 'Aktifkan'}</button>}{period.status === 'Belum Aktif' && <button className="small-action small-action-muted" disabled={Boolean(busyId) || period.locked} onClick={() => action(period, 'close')}>Tutup</button>}<button className="small-action small-action-muted" disabled={Boolean(busyId)} onClick={() => action(period, period.locked ? 'unlock' : 'lock')}>{busyId.startsWith(`${period.id}-`) ? 'Memproses…' : period.locked ? 'Buka kunci' : 'Kunci'}</button></div></td>
        </tr>)}</tbody></table></div>
      <div className="table-footnote"><ShieldAlert size={16} /><span>Buka kunci periode untuk mengubah data operasional. Tindakan ini tercatat di Log Aktivitas.</span></div>
    </section>
    {dialogPeriod !== undefined && <PeriodDialog period={dialogPeriod} periods={periods} selectedId={periodId} onClose={() => setDialogPeriod(undefined)} onSaved={async id => { setDialogPeriod(undefined); await refreshFor(id || periodId); }} />}
  </>;
}

export function LogsPage() {
  const { periodId } = useWorkspace();
  return periodId ? <PeriodLog key={periodId} periodId={periodId} /> : null;
}

function PeriodLog({ periodId }) {
  const { session } = useAuth();
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ periodId, page: String(page), pageSize: '30' });
    setLoading(true); setError('');
    apiRequest(`/api/logs?${query}`, { token: session?.access_token, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [session?.access_token, periodId, page, attempt]);
  const pages = Math.max(1, Math.ceil((data?.total || 0) / 30));
  return <>
    <PageHeading eyebrow="ADMINISTRASI" title="Log Aktivitas" description="Riwayat perubahan sekolah dan periode untuk periode terpilih." />
    <section className="surface-card table-card"><div className="table-toolbar"><div><h2>Riwayat perubahan</h2><p>{data ? `${data.total} catatan` : 'ID pengguna tidak menampilkan email atau credential.'}</p></div></div>
      {error ? <ErrorPanel message={error} onRetry={() => setAttempt(value => value + 1)} /> : <div className="table-scroll"><table className="data-table logs-table"><thead><tr><th>Waktu</th><th>Aksi</th><th>Entitas</th><th>Ringkasan</th><th>ID Pengguna</th></tr></thead><tbody>
        {loading ? <tr><td colSpan="5"><div className="table-loading"><span className="spinner" />Memuat log aktivitas…</div></td></tr> : !data?.records?.length ? <tr><td colSpan="5"><EmptyPanel title="Belum ada aktivitas" detail="Perubahan sekolah dan periode akan tercatat di sini." icon={ClipboardList} /></td></tr> : data.records.map(row => <tr key={row.id}><td>{formatDate(row.timestamp, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td><span className="log-action">{row.action}</span></td><td>{row.entity}</td><td>{row.summary}</td><td><code className="id-code">{row.userId || '—'}</code></td></tr>)}
      </tbody></table></div>}
      <div className="table-pagination"><span>Halaman {page} dari {pages}</span><div><button aria-label="Halaman sebelumnya" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}><ChevronLeft size={16} /></button><span className="page-index">{page} / {pages}</span><button aria-label="Halaman selanjutnya" disabled={page >= pages || loading} onClick={() => setPage(value => value + 1)}><ChevronRight size={16} /></button></div></div>
    </section>
  </>;
}

export function NotFoundPage() {
  return <div className="not-found"><span>404</span><h1>Halaman belum tersedia</h1><p>Gunakan menu untuk kembali ke modul RADAR yang sudah aktif.</p><Link className="button button-primary" to="/">Kembali ke ringkasan</Link></div>;
}
