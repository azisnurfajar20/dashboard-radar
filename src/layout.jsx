import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import {
  Activity, ArrowUpRight, CalendarDays, ChevronDown, CircleHelp, ClipboardList, Gauge,
  LayoutDashboard, LogOut, Menu, School, X, UserRound, MessagesSquare, GraduationCap, Wallet,
} from 'lucide-react';
import { apiRequest, formatDate } from './api';
import { useAuth } from './auth';

const WorkspaceContext = createContext(null);

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('WorkspaceProvider belum dipasang.');
  return context;
}

function WorkspaceProvider({ children }) {
  const { session } = useAuth();
  const token = session?.access_token;
  const [bootstrap, setBootstrap] = useState(null);
  const [periodId, setPeriodId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const pending = useRef(null);

  const load = useCallback(async selectedId => {
    if (!token) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError('');
    try {
      const suffix = selectedId ? `?periodId=${encodeURIComponent(selectedId)}` : '';
      const result = await apiRequest(`/api/bootstrap${suffix}`, { token, signal: controller.signal });
      if (controller.signal.aborted) return;
      setBootstrap(result);
      setPeriodId(result.currentPeriod.id);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(cause.message);
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, [token]);

  useEffect(() => { load(''); return () => pending.current?.abort(); }, [load]);
  const value = useMemo(() => ({
    bootstrap, periodId, loading, error,
    selectPeriod: load,
    reload() { return load(periodId); },
    refreshFor(period) { return load(period); },
  }), [bootstrap, periodId, loading, error, load]);
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

function ScreenLoader({ label = 'Memuat RADAR…' }) {
  return <div className="screen-loader"><span className="spinner" /><span>{label}</span></div>;
}

export function ProtectedLayout() {
  const { user, loading } = useAuth();
  if (loading) return <ScreenLoader label="Memeriksa akses…" />;
  if (!user) return <Navigate to="/login" replace />;
  return <WorkspaceProvider><WorkspaceShell /></WorkspaceProvider>;
}

function WorkspaceShell() {
  const { user, signOut } = useAuth();
  const { bootstrap, periodId, loading, error, selectPeriod } = useWorkspace();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  const sections = [
    { title: 'Dashboard', items: [{ label: 'Ringkasan', to: '/', icon: LayoutDashboard }] },
    { title: 'Marketing Sekolah', items: [
      { label: 'Database Sekolah', to: '/schools', icon: School },
      { label: 'Rute Sowan', to: '/visits', icon: Activity },
      { label: 'Pengajuan Presentasi', to: '/presentations', icon: ArrowUpRight },
      { label: 'Kalender Marketing', to: '/calendar', icon: CalendarDays },
    ] },
    { title: 'Penerimaan', items: [
      { label: 'Calon Siswa', to: '/candidates', icon: UserRound },
      { label: 'Follow-up', to: '/followups', icon: MessagesSquare },
      { label: 'Siswa Terdaftar', to: '/students', icon: GraduationCap },
      { label: 'Pembayaran', to: '/payments', icon: Wallet },
    ] },
    { title: 'Administrasi', items: [
      { label: 'Periode', to: '/periods', icon: CalendarDays },
      { label: 'Log Aktivitas', to: '/logs', icon: ClipboardList },
    ] },
  ];

  return <div className="radar-app">
    {menuOpen && <button className="mobile-scrim" aria-label="Tutup menu" onClick={() => setMenuOpen(false)} />}
    <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
      <Link to="/" className="brand-lockup" aria-label="RADAR beranda" onClick={() => setMenuOpen(false)}>
        <span className="brand-mark"><Gauge size={21} strokeWidth={2.5} /></span>
        <span className="brand-copy"><strong>RADAR</strong><small>MARKETING WORKSPACE</small></span>
        <button className="sidebar-close" type="button" aria-label="Tutup menu" onClick={event => { event.preventDefault(); setMenuOpen(false); }}><X size={18} /></button>
      </Link>
      <div className="sidebar-scroll">
        {sections.map(section => <section className="nav-section" key={section.title}>
          <p className="nav-section-title">{section.title}</p>
          {section.items.map(item => {
            const Icon = item.icon;
            return <NavLink end={item.to === '/'} to={item.to} className={({ isActive }) => `nav-item${isActive ? ' nav-active' : ''}`} key={item.label} onClick={() => setMenuOpen(false)}><Icon size={18} /><span>{item.label}</span></NavLink>;
          })}
        </section>)}
      </div>
      <div className="sidebar-bottom">
        <div className="sidebar-period-card">
          <span className="period-mini-label">PERIODE TERPILIH</span>
          <div className="sidebar-period-name"><CalendarDays size={16} />{bootstrap?.currentPeriod?.name || 'Belum dipilih'}</div>
          <span className={`status-dot ${bootstrap?.currentPeriod?.locked ? 'status-dot-warn' : ''}`}><i />{bootstrap?.currentPeriod?.locked ? 'Terkunci' : bootstrap?.currentPeriod?.status || '—'}</span>
        </div>
        <div className="sidebar-tagline">Track Activities. Measure Performance. Achieve Goals.</div>
      </div>
    </aside>

    <div className="workspace-main">
      <header className="topbar">
        <div className="topbar-start">
          <button className="icon-button menu-toggle" aria-label="Buka menu" onClick={() => setMenuOpen(true)}><Menu size={20} /></button>
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-slash">/</span><strong>{pageTitle(location.pathname)}</strong></div>
        </div>
        <div className="topbar-actions">
          <label className="period-select-wrap"><span>Periode</span>
            <select aria-label="Pilih periode" value={periodId} disabled={loading || !bootstrap?.periods?.length} onChange={event => selectPeriod(event.target.value)}>
              {(bootstrap?.periods || []).map(period => <option key={period.id} value={period.id}>{period.name}</option>)}
            </select><ChevronDown className="select-chevron" size={14} />
          </label>
          <span className="topbar-divider" />
          <div className="user-menu">
            <div className="user-avatar">{initials(user?.name)}</div>
            <div className="user-label"><strong>{user?.name}</strong><small>Pemilik</small></div>
            <button className="user-chevron" title="Keluar" onClick={signOut}><LogOut size={16} /><span>Keluar</span></button>
          </div>
        </div>
      </header>
      <main className="page-content">
        {error && <div className="global-error"><CircleHelp size={18} /><span>{error}</span><button onClick={() => window.location.reload()}>Muat ulang</button></div>}
        <Outlet />
        <footer className="page-footer"><span>RADAR · Reporting, Activity, Documentation, Analytics & Results</span><span>{formatDate(new Date().toISOString())} · Asia/Jakarta</span></footer>
      </main>
    </div>
  </div>;
}

function pageTitle(path) {
  if (path === '/') return 'Ringkasan';
  if (path.startsWith('/schools')) return 'Database Sekolah';
  if (path.startsWith('/visits')) return 'Rute Sowan';
  if (path.startsWith('/presentations')) return 'Pengajuan Presentasi';
  if (path.startsWith('/calendar')) return 'Kalender Marketing';
  if (path.startsWith('/candidates')) return 'Calon Siswa';
  if (path.startsWith('/followups')) return 'Follow-up';
  if (path.startsWith('/students')) return 'Siswa Terdaftar';
  if (path.startsWith('/payments')) return 'Pembayaran';
  if (path.startsWith('/periods')) return 'Periode';
  if (path.startsWith('/logs')) return 'Log Aktivitas';
  return 'Workspace';
}

function initials(value) {
  return String(value || 'U').trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || 'U';
}
