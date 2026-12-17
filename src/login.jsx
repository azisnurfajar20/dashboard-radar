import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Activity, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, Radar, ShieldCheck, Sparkles } from 'lucide-react';
import { supabaseConfigured } from './auth';
import { useAuth } from './auth';

export function LoginPage() {
  const { user, loading, signIn, authError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (loading) return <div className="login-loader"><span className="spinner" />Memeriksa sesi RADAR…</div>;
  if (user) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try { await signIn(email, password); }
    catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  return <main className="login-layout">
    <section className="login-form-side">
      <a className="login-brand" href="/" aria-label="RADAR"><span className="brand-mark"><Radar size={21} /></span><span className="brand-copy"><strong>RADAR</strong><small>MARKETING WORKSPACE</small></span></a>
      <div className="login-form-wrap">
        <span className="login-kicker"><span /> RUANG KERJA MARKETING</span>
        <h1>Selamat datang<br />kembali.</h1>
        <p className="login-intro">Masuk untuk melanjutkan aktivitas dan melihat perkembangan periode penerimaan.</p>
        {(error || authError) && <div className="login-error" role="alert"><ShieldCheck size={17} /><span>{error || authError}</span></div>}
        <form onSubmit={submit} className="login-form">
          <label className="field"><span>Email</span><span className="input-icon-wrap"><Mail size={17} /><input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} placeholder="nama@perusahaan.id" /></span></label>
          <label className="field"><span>Kata sandi</span><span className="input-icon-wrap"><LockKeyhole size={17} /><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required minLength={6} value={password} onChange={event => setPassword(event.target.value)} placeholder="Masukkan kata sandi" /><button className="password-toggle" type="button" aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
          <button className="button button-primary login-submit" type="submit" disabled={busy || !supabaseConfigured}>{busy ? <><span className="button-spinner" />Memeriksa akses…</> : <>Masuk ke RADAR <ArrowRight size={17} /></>}</button>
        </form>
        {!supabaseConfigured && <div className="config-notice"><Sparkles size={17} /><div><strong>Supabase Auth belum dikonfigurasi</strong><span>Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di .env.local, lalu mulai ulang aplikasi.</span></div></div>}
        <div className="login-security"><ShieldCheck size={16} /><span>Hanya akun pemilik yang dapat mengakses RADAR.</span></div>
      </div>
      <div className="login-copyright">© {new Date().getFullYear()} RADAR · Reporting, Activity, Documentation, Analytics & Results</div>
    </section>
    <aside className="login-visual">
      <div className="visual-orb visual-orb-one" /><div className="visual-orb visual-orb-two" />
      <div className="visual-lines" aria-hidden="true"><span /><span /><span /><span /><span /></div>
      <div className="visual-topline"><span className="visual-brand-dot"><Activity size={15} /></span><span>One system. Multiple periods.</span><span className="visual-live"><i />MARKETING RADAR</span></div>
      <div className="visual-content"><span className="visual-eyebrow">SETIAP AKTIVITAS PUNYA ARTI</span><h2>Every Activity<br /><em>Matters.</em><br />Every Result Counts.</h2><p>RADAR membantu Anda mengelola aktivitas marketing, memantau setiap perkembangan, dan mengambil keputusan berdasarkan hasil yang terukur.</p><div className="visual-flow"><span className="flow-step"><i>01</i>Aktivitas</span><b /><span className="flow-step"><i>02</i>Perkembangan</span><b /><span className="flow-step"><i>03</i>Hasil</span></div></div>
      <div className="visual-footer"><span>Track Activities. Measure Performance. Achieve Goals.</span><span>Asia/Jakarta · WIB</span></div>
    </aside>
  </main>;
}
