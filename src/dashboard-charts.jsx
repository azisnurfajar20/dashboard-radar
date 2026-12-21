import { useEffect, useRef, useState } from 'react';

const colors = { visits: '#06509b', presentations: '#7856b3', candidates: '#06509b', students: '#25815b', paid: '#25815b', balance: '#b7791f' };
const statusColors = ['#06509b', '#7856b3', '#25815b', '#b7791f', '#087f8c', '#c05b32', '#a53e73', '#526b84', '#527b32', '#8c5b31', '#b33d45', '#667085'];
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const monthFormat = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'UTC' });
const monthLongFormat = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthName = month => monthLongFormat.format(new Date(month + '-01T00:00:00Z'));
const shortMonth = (month, withYear) => monthFormat.format(new Date(month + '-01T00:00:00Z')).replace('.', '') + (withYear ? ` ${month.slice(2, 4)}` : '');
const marketing = [{ key: 'visits', label: 'Sowan' }, { key: 'presentations', label: 'Presentasi' }];
const admissions = [{ key: 'candidates', label: 'Calon siswa' }, { key: 'students', label: 'Siswa terdaftar' }];

function useChartWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(520);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const update = () => setWidth(Math.max(240, Math.round(element.getBoundingClientRect().width)));
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function Card({ title, description, children }) {
  return <section className="surface-card dashboard-chart-card" aria-label={title}>
    <div className="section-heading"><div><h2>{title}</h2><p>{description}</p></div></div>{children}
  </section>;
}

function Legend({ items }) {
  return <ul className="dashboard-chart-legend">{items.map(item => <li key={item.key}>
    <span className="chart-swatch" style={{ backgroundColor: item.color || colors[item.key] }} aria-hidden="true" />{item.label}
  </li>)}</ul>;
}

function DataTable({ headings, rows }) {
  return <details className="chart-data"><summary>Lihat data grafik</summary><div className="chart-data-scroll">
    <table><thead><tr>{headings.map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, cell) => cell === 0
        ? <th scope="row" key={cell}>{value}</th> : <td key={cell}>{value}</td>)}</tr>)}</tbody></table>
  </div></details>;
}

function ChartEmpty({ children }) {
  return <div className="chart-empty" role="status">{children}</div>;
}

function tickScale(maximum) {
  const raw = Math.max(1, maximum / 4);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(n => n * power).find(n => n >= raw) || 10 * power;
  const max = Math.ceil(Math.max(1, maximum) / step) * step;
  return { max, ticks: Array.from({ length: Math.round(max / step) + 1 }, (_, index) => index * step) };
}

function MonthlyChart({ data, items, type }) {
  const [ref, width] = useChartWidth();
  const [active, setActive] = useState(null);
  const height = 250, left = 36, right = 12, top = 23, bottom = 50;
  const plotWidth = Math.max(1, width - left - right), plotHeight = height - top - bottom;
  const maxValue = data.reduce((maximum, row) => items.reduce((value, item) => Math.max(value, row[item.key]), maximum), 0);
  const { max, ticks } = tickScale(maxValue);
  const y = value => top + plotHeight * (1 - value / max);
  const x = index => left + plotWidth * (index + .5) / data.length;
  const withYear = new Set(data.map(row => row.month.slice(0, 4))).size > 1;
  const labelEvery = Math.max(1, Math.ceil(data.length * (withYear ? 46 : 33) / plotWidth));
  const activeRow = active === null ? null : data[active];
  const activate = index => setActive(index);
  return <>
    <Legend items={items} />
    <div className="monthly-chart" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Grafik jumlah per bulan">
        <text className="chart-axis-label" x={left} y="12">Jumlah</text>
        <text className="chart-axis-label" x={left + plotWidth / 2} y={height - 5} textAnchor="middle">Bulan</text>
        {ticks.map(tick => <g key={tick} aria-hidden="true"><line className="chart-grid-line" x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} />
          <text className="chart-axis-label" x={left - 7} y={y(tick) + 4} textAnchor="end">{tick}</text></g>)}
        {type === 'line' && items.map(item => <polyline key={item.key} fill="none" stroke={colors[item.key]} strokeWidth="2.5"
          strokeLinejoin="round" strokeLinecap="round" points={data.map((row, index) => `${x(index)},${y(row[item.key])}`).join(' ')} aria-hidden="true" />)}
        {data.map((row, index) => {
          const groupWidth = plotWidth / data.length;
          const barWidth = Math.max(.6, Math.min(22, groupWidth * .34));
          const description = `${monthName(row.month)}, ${items.map(item => `${item.label} ${row[item.key]}`).join(', ')}`;
          return <g key={row.month} tabIndex={0} role="button" aria-label={description} className="chart-interaction"
            onPointerEnter={() => activate(index)} onPointerLeave={event => { if (event.pointerType === 'mouse') setActive(null); }}
            onFocus={() => activate(index)} onBlur={() => setActive(null)} onClick={() => activate(index)}
            onKeyDown={event => { if (event.key === 'Escape') setActive(null); if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(index); } }}>
            <rect x={left + index * groupWidth} y={top} width={groupWidth} height={plotHeight + 2} fill={active === index ? '#eaf3fc' : 'transparent'} />
            {type === 'bar' ? items.map((item, itemIndex) => <rect key={item.key} x={x(index) + (itemIndex - items.length / 2) * barWidth}
              y={y(row[item.key])} width={Math.max(.5, barWidth - 1)} height={plotHeight * row[item.key] / max} rx="2" fill={colors[item.key]} />)
              : items.map(item => <circle key={item.key} cx={x(index)} cy={y(row[item.key])} r={active === index ? 4.5 : 3} fill={colors[item.key]} stroke="white" strokeWidth="1" />)}
            {(index % labelEvery === 0) && <text className="chart-axis-label" x={x(index)} y={height - 24} textAnchor="middle">{shortMonth(row.month, withYear)}</text>}
          </g>;
        })}
      </svg>
      {activeRow && <div className="chart-tooltip" role="status" style={{ left: Math.max(90, Math.min(width - 90, x(active))) }}>
        <strong>{monthName(activeRow.month)}</strong>{items.map(item => <span key={item.key}>{item.label} · {activeRow[item.key]}</span>)}
      </div>}
    </div>
    <DataTable headings={['Bulan', ...items.map(item => item.label)]}
      rows={data.map(row => [monthName(row.month), ...items.map(item => row[item.key])])} />
  </>;
}

function StatusChart({ status }) {
  const [active, setActive] = useState(null);
  if (!status.total) return <ChartEmpty>Belum ada calon siswa untuk periode ini.</ChartEmpty>;
  const values = status.values.map((value, index) => ({ ...value, color: statusColors[index % statusColors.length] }));
  const circumference = 2 * Math.PI * 62;
  let offset = 0;
  const segments = values.map(value => {
    const length = circumference * value.count / status.total;
    const segment = { ...value, length, offset };
    offset += length;
    return segment;
  });
  const percentage = count => (count * 100 / status.total).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';
  return <>
    <div className="status-chart-layout">
      <div className="status-donut">
        <svg viewBox="0 0 180 180" role="group" aria-label="Distribusi status calon siswa">
          {segments.map((segment, index) => <circle key={segment.status} cx="90" cy="90" r="62" fill="none" stroke={segment.color}
            strokeWidth={active === index ? 34 : 30} strokeDasharray={`${segment.length} ${circumference - segment.length}`}
            strokeDashoffset={-segment.offset} transform="rotate(-90 90 90)" tabIndex={0} role="button" className="chart-interaction"
            aria-label={`${segment.status}, ${segment.count}, ${percentage(segment.count)}`}
            onPointerEnter={() => setActive(index)} onPointerLeave={event => { if (event.pointerType === 'mouse') setActive(null); }}
            onFocus={() => setActive(index)} onBlur={() => setActive(null)} onClick={() => setActive(index)}
            onKeyDown={event => { if (event.key === 'Escape') setActive(null); if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setActive(index); } }} />)}
          <text x="90" y="87" textAnchor="middle" className="donut-total">{status.total}</text>
          <text x="90" y="105" textAnchor="middle" className="chart-axis-label">Calon siswa</text>
        </svg>
        {active !== null && <div className="chart-tooltip donut-tooltip" role="status">{values[active]?.status} · {values[active]?.count} · {percentage(values[active]?.count || 0)}</div>}
      </div>
      <ul className="status-legend">{values.map(value => <li key={value.status}>
        <span className="chart-swatch" style={{ backgroundColor: value.color }} aria-hidden="true" />
        <span>{value.status}</span><strong>{value.count} · {percentage(value.count)}</strong>
      </li>)}</ul>
    </div>
    <DataTable headings={['Status', 'Jumlah', 'Persentase']} rows={values.map(value => [value.status, value.count, percentage(value.count)])} />
  </>;
}

function PaymentChart({ payment }) {
  if (!payment.hasData) return <ChartEmpty>Belum ada data siswa atau pembayaran untuk periode ini.</ChartEmpty>;
  const values = [{ key: 'paid', label: 'Total dibayar', value: payment.paid }, { key: 'balance', label: 'Sisa tagihan', value: payment.balance }];
  const known = values.map(item => item.value).filter(value => value !== null);
  const min = Math.min(0, ...known), max = Math.max(0, ...known), range = max - min || 1;
  const zero = -min / range * 100;
  const money = value => value === null ? 'Belum tersedia' : rupiah.format(value);
  return <>
    <Legend items={values} />
    <div className="payment-chart">{values.map(item => <div className="payment-chart-row" key={item.key}>
      <div><span>{item.label}</span><strong>{money(item.value)}</strong></div>
      <div className="payment-track" aria-label={`${item.label}, ${money(item.value)}`}>
        <i className="payment-zero" style={{ left: `${zero}%` }} />
        {item.value !== null && <span className="payment-bar" style={{ backgroundColor: colors[item.key],
          left: `${Math.min(zero, (item.value - min) / range * 100)}%`, width: `${Math.abs(item.value) / range * 100}%` }} />}
      </div>
    </div>)}</div>
    {payment.issue && <p className="chart-note">Sebagian nominal atau referensi pembayaran perlu diperiksa di worksheet.</p>}
    <DataTable headings={['Komponen', 'Nominal']} rows={values.map(item => [item.label, money(item.value)])} />
  </>;
}

export function DashboardCharts({ data, loading, error, onRetry }) {
  if (loading) return <div className="dashboard-charts" aria-label="Grafik dashboard" aria-busy="true">
    {['Aktivitas marketing', 'Perkembangan calon siswa', 'Status penerimaan', 'Pembayaran'].map(title =>
      <Card key={title} title={title} description="Memuat data periode…"><ChartEmpty>Memuat grafik…</ChartEmpty></Card>)}
  </div>;
  if (error) return <section className="surface-card dashboard-chart-card" role="alert"><p>Grafik gagal dimuat. {error}</p>
    <button className="button button-secondary" onClick={onRetry}>Coba lagi</button></section>;
  if (!data) return <ChartEmpty>Data grafik belum tersedia.</ChartEmpty>;
  const { series, undated } = data;
  const hasDated = keys => series.some(row => keys.some(key => row[key] > 0));
  const note = (keys, duplicateNote) => {
    const count = keys.reduce((total, key) => total + undated[key], 0);
    return [count ? `${count} data tanpa tanggal valid tidak masuk grafik bulanan.` : '',
      duplicateNote, data.sparse ? 'Hanya bulan yang memiliki data ditampilkan.' : ''].filter(Boolean).join(' ');
  };
  const marketingNote = note(['visits', 'presentations'], data.marketing.duplicates && 'ID kegiatan ganda dihitung sekali dari baris pertama.');
  const admissionsNote = note(['candidates', 'students'], data.admissions.duplicates && 'ID penerimaan ganda dikecualikan dari grafik.');
  return <div className="dashboard-charts" aria-label="Grafik dashboard">
    <Card title="Aktivitas marketing" description="Sowan dan presentasi per bulan. Presentasi tentatif memakai tanggal pengajuan awal.">
      {hasDated(['visits', 'presentations']) ? <MonthlyChart key={'marketing-' + series[0]?.month} data={series} items={marketing} type="bar" />
        : <ChartEmpty>{data.marketing.total ? 'Belum ada tanggal kegiatan yang valid.' : 'Belum ada kegiatan marketing untuk periode ini.'}</ChartEmpty>}
      {marketingNote && <p className="chart-note">{marketingNote}</p>}
    </Card>
    <Card title="Perkembangan calon siswa" description="Calon siswa masuk dan pendaftaran siswa per bulan.">
      {hasDated(['candidates', 'students']) ? <MonthlyChart key={'admissions-' + series[0]?.month} data={series} items={admissions} type="line" />
        : <ChartEmpty>{data.admissions.total ? 'Belum ada tanggal penerimaan yang valid.' : 'Belum ada data penerimaan untuk periode ini.'}</ChartEmpty>}
      {admissionsNote && <p className="chart-note">{admissionsNote}</p>}
    </Card>
    <Card title="Status penerimaan" description="Distribusi status calon siswa pada periode terpilih.">
      <StatusChart status={data.status} />{data.status.duplicates && <p className="chart-note">ID calon siswa ganda dikecualikan.</p>}
    </Card>
    <Card title="Pembayaran" description="Total transaksi dan sisa tagihan siswa pada periode terpilih."><PaymentChart payment={data.payment} /></Card>
  </div>;
}
