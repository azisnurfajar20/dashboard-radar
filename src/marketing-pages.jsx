import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock3, Edit3, MapPin, Plus, Presentation, X } from 'lucide-react';
import { apiRequest, formatDate, requestId } from './api';
import { useAuth } from './auth';
import { useWorkspace } from './layout';
import { EmptyPanel, ErrorPanel, PageHeading, TierBadge } from './pages';
import { calendarDate, isDateKey, monthCells, shiftMonth, todayInJakarta } from './marketing-dates';
import { presentationBadgeTone, presentationStatuses, presentationSystems, requestStatuses, visitStatuses } from './marketing-fields';
import { calendarDayMarkers, calendarMarkerTypes } from './marketing-calendar';

const pages = {
  visits: {
    title: 'Rute Sowan', singular: 'kunjungan', description: 'Atur kunjungan sekolah dan tindak lanjutnya.',
    statusLabel: 'Status kunjungan', statusOptions: visitStatuses,
    columns: [
      ['visitDate', 'Tanggal kunjungan', 'date'], ['visitStatus', 'Status kunjungan', visitStatuses],
      ['followUp', 'Tindak lanjut', 'text'], ['followUpDate', 'Tanggal follow-up', 'date'], ['notes', 'Catatan', 'text'],
    ],
  },
  presentations: {
    title: 'Pengajuan Presentasi', singular: 'pengajuan', description: 'Kelola pengajuan, jadwal, dan realisasi presentasi sekolah.',
    statusLabel: 'Status pengajuan', statusOptions: requestStatuses,
    columns: [
      ['requestDate', 'Pengajuan awal', 'date'], ['requestStatus', 'Status pengajuan', requestStatuses],
      ['finalDate', 'Jadwal final', 'date'], ['system', 'Sistem presentasi', presentationSystems],
      ['presentationStatus', 'Status pelaksanaan', presentationStatuses], ['realizedDate', 'Tanggal realisasi', 'date'],
      ['notes', 'Catatan', 'text'],
    ],
  },
};

function useMarketingResource(path) {
  const { session } = useAuth();
  const token = session?.access_token;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(path, { token, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ path, revision, data }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ path, revision, error: error.message }); });
    return () => controller.abort();
  }, [path, token, revision]);
  const current = result?.path === path && result.revision === revision ? result : null;
  return { data: current?.data, error: current?.error, loading: !current, refresh: () => setRevision(value => value + 1) };
}

function ActivityDialog({ title, description, children, onClose, busy = false }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="modal-card marketing-dialog" aria-labelledby="activity-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="modal-heading">
      <div><h2 id="activity-dialog-title">{title}</h2><p>{description}</p></div>
      <button className="icon-button" type="button" aria-label="Tutup" onClick={onClose} disabled={busy}><X size={19} /></button>
    </div>
    {children}
  </dialog>;
}

function Options({ values }) {
  return values.map(value => <option key={value} value={value}>{value}</option>);
}

function printField(value, type) {
  const date = type === 'date' && calendarDate(value);
  return date ? formatDate(date) : value || '—';
}

function PresentationBadge({ field, value }) {
  const label = String(value ?? '').trim();
  if (!label) return <span>—</span>;
  const tone = presentationBadgeTone(field, label);
  return <span className={`presentation-badge presentation-badge--${tone}`} data-field={field}>{label}</span>;
}

function ActivityDetails({ type, record, onClose }) {
  const config = pages[type];
  return <ActivityDialog title={record.schoolName || 'Sekolah belum tercatat'} description={config.title} onClose={onClose}>
    {!record.schoolLinked && <div className="inline-warning">Nama diambil dari catatan worksheet. Referensi sekolah belum terhubung.</div>}
    <dl className="marketing-detail">
      {type === 'visits' && <div><dt>Tier</dt><dd><TierBadge tier={record.tier} /></dd></div>}
      {config.columns.map(([key, label, field]) => <div key={key}><dt>{label}</dt><dd>{printField(record[key], field)}</dd></div>)}
    </dl>
    <div className="modal-footer"><button className="button button-secondary" onClick={onClose}>Tutup</button></div>
  </ActivityDialog>;
}

function EditorField({ column, record, value, setValue }) {
  const [key, label, type] = column;
  const historicalValue = record?.[key] || '';
  return <label className={type === 'text' ? 'field field-wide' : 'field'}>
    <span>{label}</span>
    {Array.isArray(type) ? <select value={value} onChange={setValue}>
      <option value="">Belum diisi</option>
      {historicalValue && !type.includes(historicalValue) && <option value={historicalValue}>{historicalValue}</option>}
      <Options values={type} />
    </select> : type === 'date' ? <>
      <input type="date" value={value} onChange={setValue} required={!record && key === 'visitDate'} />
      {!value && historicalValue && !calendarDate(historicalValue) && <small>Catatan tanggal lama: {historicalValue}</small>}
    </> : <textarea rows={2} maxLength={2000} value={value} onChange={setValue} />}
  </label>;
}

function ActivityEditor({ type, columns, record, period, onClose, onSaved }) {
  const config = pages[type];
  const { session } = useAuth();
  const schools = useMarketingResource('/api/schools?' + new URLSearchParams({ periodId: period.id, all: 'true' }));
  const [initial] = useState(() => Object.fromEntries([
    ['schoolId', record?.schoolId || ''],
    ...columns.map(([key, , field]) => [key, field === 'date'
      ? calendarDate(record?.[key]) : record?.[key] ?? (key === 'visitStatus' ? 'Planned' :
        ['requestStatus', 'presentationStatus'].includes(key) ? 'Not Started' : '')]),
  ]));
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const lastSubmission = useRef(null);
  const schoolRecords = schools.data?.records || [];
  const selectedSchool = schoolRecords.find(item => item.id === form.schoolId);
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const values = Object.fromEntries(Object.entries(form).filter(([key, value]) => !record || value !== initial[key]));
    if (record && !Object.keys(values).length) {
      setError('Ubah setidaknya satu kolom sebelum menyimpan.');
      return;
    }
    const body = { ...values, periodId: period.id };
    if (record) body.expectedUpdatedAt = record.updatedAt;
    const signature = JSON.stringify(body);
    if (lastSubmission.current?.signature !== signature) lastSubmission.current = { signature, key: requestId() };
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const path = `/api/${type}` + (record ? `/${encodeURIComponent(record.id)}` : '');
      const result = await apiRequest(path, {
        token: session?.access_token, method: record ? 'PATCH' : 'POST', body,
        headers: { 'Idempotency-Key': lastSubmission.current.key },
      });
      onSaved(result);
    } catch (cause) {
      setError(cause.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <ActivityDialog title={`${record ? 'Edit' : 'Tambah'} ${config.singular}`} description={period.name} onClose={onClose} busy={busy}>
    {schools.error && <ErrorPanel message={schools.error} onRetry={schools.refresh} />}
    <form onSubmit={submit}>
      <fieldset className="form-grid marketing-fieldset" disabled={busy || period.locked}>
        <label className="field field-wide">
          <span>Sekolah</span>
          <select value={form.schoolId} onChange={set('schoolId')} required={!record || Boolean(form.schoolId)}
            disabled={schools.loading || Boolean(schools.error)}>
            <option value="" disabled>{schools.loading ? 'Memuat sekolah…' : record && !record.schoolId ? record.schoolName || 'Belum terhubung' : 'Pilih sekolah'}</option>
            {record?.schoolId && !schoolRecords.some(item => item.id === record.schoolId) &&
              <option value={record.schoolId}>{record.schoolName || record.schoolId}</option>}
            {schoolRecords.map(school => <option key={school.id} value={school.id}>{school.name}{school.region ? ` · ${school.region}` : ''}</option>)}
          </select>
          {type === 'visits' && <small>Tier: {form.schoolId === record?.schoolId ? record.tier || 'Belum ditentukan' : selectedSchool?.tier || 'Belum ditentukan'}</small>}
        </label>
        {columns.map(column => <EditorField key={column[0]} column={column} record={record}
          value={form[column[0]]} setValue={set(column[0])} />)}
      </fieldset>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="modal-footer">
        <div>
          <button className="button button-secondary" type="button" onClick={onClose} disabled={busy}>Batal</button>
          <button className="button button-primary" type="submit" disabled={busy || period.locked || (!record && !selectedSchool)}>
            {busy ? 'Menyimpan…' : 'Simpan'}
          </button>
        </div>
      </div>
    </form>
  </ActivityDialog>;
}

function Filters({ type, regions, regionsError, onChange }) {
  const config = pages[type];
  function apply(event) {
    event.preventDefault();
    const filter = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) if (value.trim()) filter.set(key, value.trim());
    onChange(filter.toString());
  }
  return <form className={'marketing-filters' + (type === 'presentations' ? ' presentation-filters' : '')} onSubmit={apply} onReset={() => onChange('')}>
    <label className="field"><span>Sekolah</span><input type="search" name="search" placeholder="Cari nama sekolah" /></label>
    {type === 'presentations' && <label className="field"><span>Daerah</span>
      <select name="region" aria-label="Daerah" disabled={!regions}><option value="">{regions ? 'Semua daerah' : regionsError ? 'Daerah gagal dimuat' : 'Memuat daerah…'}</option>
        {(regions || []).map(region => <option key={region} value={region}>{region}</option>)}
      </select></label>}
    <label className="field"><span>{config.statusLabel}</span><select name="status"><option value="">Semua</option><Options values={config.statusOptions} /></select></label>
    {type === 'presentations' && <label className="field"><span>Status pelaksanaan</span>
      <select name="presentationStatus"><option value="">Semua</option><Options values={presentationStatuses} /></select>
    </label>}
    {type === 'visits' && <>
      <label className="field"><span>Dari tanggal</span><input type="date" name="from" /></label>
      <label className="field"><span>Sampai tanggal</span><input type="date" name="to" /></label>
    </>}
    <div className="marketing-controls">
      <button className="button button-primary" type="submit">Terapkan</button>
      <button className="button button-secondary" type="reset">Reset</button>
    </div>
  </form>;
}

function ActivityList({ type, period }) {
  const config = pages[type];
  const { reload, loading: switchingPeriod } = useWorkspace();
  const [filters, setFilters] = useState('');
  const [page, setPage] = useState(1);
  const [regions, setRegions] = useState(null);
  const [editor, setEditor] = useState(undefined);
  const [details, setDetails] = useState(null);
  const [message, setMessage] = useState('');
  const query = new URLSearchParams(filters);
  query.set('periodId', period.id);
  if (type === 'presentations') {
    query.delete('from');
    query.delete('to');
    query.set('page', String(page));
  }
  const list = useMarketingResource(`/api/${type}?${query}`);
  useEffect(() => {
    if (list.data?.regions) setRegions(list.data.regions);
  }, [list.data]);
  const columns = config.columns.filter(([key]) => list.data?.fields.includes(key));
  const locked = period.locked || list.data?.locked;
  const canEdit = !locked && Boolean(list.data) && !switchingPeriod;
  function saved(result) {
    setEditor(undefined);
    setMessage(result.unchanged ? 'Data sudah sesuai.' : 'Perubahan tersimpan.');
    list.refresh();
    if (!switchingPeriod) void reload();
  }

  return <>
    <PageHeading eyebrow="MARKETING SEKOLAH" title={config.title} description={config.description}
      action={<button className="button button-primary" disabled={!canEdit} onClick={() => setEditor(null)}><Plus size={16} />Tambah {config.singular}</button>} />
    {locked && <div className="inline-warning">Periode terkunci. Data tersedia dalam mode baca saja.</div>}
    {message && <div className="inline-warning" role="status">{message}</div>}
    <section className="surface-card table-card">
      <Filters type={type} regions={regions} regionsError={Boolean(list.error)} onChange={value => { setFilters(value); setPage(1); }} />
      {list.loading ? <div className="loading-panel" role="status"><span className="spinner" />Memuat data…</div>
        : list.error ? <ErrorPanel message={list.error} onRetry={list.refresh} />
        : !list.data.records.length ? <EmptyPanel title="Belum ada hasil" detail="Pilih periode lain atau ubah filter untuk melihat kegiatan." />
        : <div className="table-scroll">
          <table className="data-table marketing-table">
            <thead><tr><th>Sekolah</th>{type === 'visits' && <th>Tier</th>}
              {columns.map(([key, label]) => <th key={key}>{label}</th>)}<th scope="col">Aksi</th></tr></thead>
            <tbody>{list.data.records.map(record => <tr key={record.id}>
              <td><button className="school-name-button" onClick={() => setDetails(record)}><strong>{record.schoolName || '—'}</strong></button>
                {!record.schoolLinked && <small className="marketing-unlinked">Referensi belum terhubung</small>}
                {type === 'presentations' && <small className={record.region ? 'marketing-region' : 'marketing-unlinked'}>
                  {record.region || 'Daerah belum terhubung'}</small>}</td>
              {type === 'visits' && <td><TierBadge tier={record.tier} /></td>}
              {columns.map(([key, , field]) => <td key={key} className={field === 'text' ? 'marketing-text-cell' : undefined}>
                {type === 'presentations' && ['requestStatus', 'system', 'presentationStatus'].includes(key)
                  ? <PresentationBadge field={key} value={record[key]} /> : printField(record[key], field)}
              </td>)}
              <td><button className="icon-button" type="button" aria-label={`Edit ${record.schoolName}`} disabled={!canEdit} onClick={() => setEditor(record)}><Edit3 size={16} /></button></td>
            </tr>)}</tbody>
          </table>
        </div>}
      {type === 'presentations' && list.data && list.data.total > 0 && <div className="table-pagination">
        <span>Halaman {list.data.page} dari {Math.ceil(list.data.total / list.data.pageSize)} · {list.data.total} data</span>
        <div><button type="button" aria-label="Halaman sebelumnya" disabled={list.data.page <= 1}
          onClick={() => setPage(list.data.page - 1)}><ChevronLeft size={15} /></button>
          <button type="button" aria-label="Halaman berikutnya" disabled={list.data.page * list.data.pageSize >= list.data.total}
            onClick={() => setPage(list.data.page + 1)}><ChevronRight size={15} /></button></div>
      </div>}
    </section>
    {editor !== undefined && !locked && <ActivityEditor type={type} columns={columns} record={editor} period={period}
      onClose={() => setEditor(undefined)} onSaved={saved} />}
    {details && <ActivityDetails type={type} record={details} onClose={() => setDetails(null)} />}
  </>;
}

function WaitingForPeriod({ title }) {
  const { error, reload } = useWorkspace();
  return <>
    <PageHeading eyebrow="MARKETING SEKOLAH" title={title} />
    {error ? <ErrorPanel message={error} onRetry={reload} /> : <div className="loading-panel" role="status"><span className="spinner" />Memuat periode…</div>}
  </>;
}

export function MarketingListPage({ type }) {
  const { bootstrap } = useWorkspace();
  const period = bootstrap?.currentPeriod;
  return period ? <ActivityList type={type} period={period} key={`${type}-${period.id}`} /> : <WaitingForPeriod title={pages[type].title} />;
}

const dayLabels = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const markerIcons = { visits: MapPin, presentations: Presentation, tentative: Clock3 };

function CalendarMarker({ marker, legend = false }) {
  const Icon = markerIcons[marker.key];
  return <span className={`marketing-marker marketing-marker--${marker.key}`} aria-hidden={legend ? undefined : true}>
    <Icon size={13} strokeWidth={2.3} aria-hidden="true" />
    {legend ? <span>{marker.label}</span> : <>
      <span className="marketing-marker-full">{marker.count > 99 ? '99+' : marker.count} {marker.label}</span>
      <span className="marketing-marker-compact">{marker.count > 99 ? '99+' : marker.count}</span>
    </>}
  </span>;
}

function Calendar({ period }) {
  const today = todayInJakarta();
  const [month, setMonth] = useState(() => {
    if (period.startDate && today < period.startDate) return period.startDate.slice(0, 7);
    if (period.endDate && today > period.endDate) return period.endDate.slice(0, 7);
    return today.slice(0, 7);
  });
  const [selected, setSelected] = useState('');
  const [detail, setDetail] = useState(null);
  const agenda = useMarketingResource('/api/calendar?' + new URLSearchParams({ periodId: period.id, month }));
  const events = agenda.data?.events || [];
  const markers = calendarDayMarkers(events);
  const visible = selected ? events.filter(event => event.date === selected) : events;
  const monthLabel = formatDate(month + '-01', { month: 'long', year: 'numeric' });

  function move(next) {
    if (!isDateKey(next + '-01')) return;
    setMonth(next);
    setSelected('');
  }

  return <>
    <PageHeading eyebrow="MARKETING SEKOLAH" title="Kalender Marketing" description={`Jadwal kegiatan periode ${period.name} · WIB`} />
    <div className="marketing-calendar-layout">
      <section className="surface-card agenda-panel" aria-label="Kalender bulanan">
        <div className="marketing-month">
          <h2>{monthLabel}</h2>
          <div className="marketing-controls">
            <button className="icon-button" aria-label="Bulan sebelumnya" onClick={() => move(shiftMonth(month, -1))}><ChevronLeft size={18} /></button>
            <label className="field"><span className="marketing-visually-hidden">Pilih bulan</span><input type="month" value={month} onChange={event => move(event.target.value)} /></label>
            <button className="icon-button" aria-label="Bulan berikutnya" onClick={() => move(shiftMonth(month, 1))}><ChevronRight size={18} /></button>
          </div>
        </div>
        <div className="marketing-calendar-days">
        <div className="marketing-month-grid">
          {dayLabels.map(label => <span className="marketing-day-label" key={label}>{label}</span>)}
          {monthCells(month).map((day, index) => day ? <button type="button" key={day}
            className={'marketing-day' + (markers.has(day) ? ' marketing-day-has-events' : '')} data-date={day}
            aria-label={`${formatDate(day)}, ${(markers.get(day) || []).map(marker => `${marker.count} ${marker.label}`).join(', ') || '0 kegiatan'}`}
            aria-pressed={selected === day} aria-current={today === day ? 'date' : undefined} onClick={() => setSelected(day)}>
            <span className="marketing-day-number">{Number(day.slice(-2))}</span>
            {markers.has(day) && <span className="marketing-day-markers">
              {markers.get(day).map(marker => <CalendarMarker key={marker.key} marker={marker} />)}
            </span>}
          </button> : <span aria-hidden="true" className="marketing-day-empty" key={`empty-${index}`} />)}
        </div>
        </div>
        <div className="marketing-calendar-legend" aria-label="Legenda kegiatan">
          <span>Legenda</span>{calendarMarkerTypes.map(marker => <span key={marker.key} className="marketing-legend-item">
            <CalendarMarker marker={marker} legend />
          </span>)}
        </div>
      </section>
      <section className="surface-card agenda-panel" aria-label="Daftar agenda">
        <div className="section-heading">
          <div><h2>{selected ? formatDate(selected) : 'Agenda bulan ini'}</h2><p>{monthLabel}</p></div>
          {selected && <button className="button button-secondary" onClick={() => setSelected('')}>Semua tanggal</button>}
        </div>
        {agenda.loading ? <div className="loading-panel" role="status"><span className="spinner" />Memuat agenda…</div>
          : agenda.error ? <ErrorPanel message={agenda.error} onRetry={agenda.refresh} />
          : visible.length === 0 ? <EmptyPanel title="Belum ada jadwal" detail="Tidak ada kegiatan pada rentang ini." />
          : <div className="agenda-list">{visible.map(event => <button className="agenda-item marketing-agenda-item" key={`${event.type}-${event.id}`}
            onClick={() => setDetail(event)}>
            <div className={`agenda-date ${event.type === 'visits' ? 'agenda-blue' : 'agenda-purple'}`}>
              <span>{Number(event.date.slice(-2))}</span><small>{formatDate(event.date, { month: 'short' })}</small>
            </div>
            <div className="agenda-copy">
              <strong>{event.title || event.kind}</strong>
              <span>{[event.kind, event.status].filter(Boolean).join(' · ')}</span>
            </div>
            {event.tentative && <span className="marketing-agenda-tentative">Tentatif</span>}
          </button>)}</div>}
      </section>
    </div>
    {detail && <ActivityDetails type={detail.type} record={detail.record} onClose={() => setDetail(null)} />}
  </>;
}

export function MarketingCalendarPage() {
  const { bootstrap } = useWorkspace();
  const period = bootstrap?.currentPeriod;
  return period ? <Calendar period={period} key={period.id} /> : <WaitingForPeriod title="Kalender Marketing" />;
}
