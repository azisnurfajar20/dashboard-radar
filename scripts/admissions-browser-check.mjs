import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const candidates = [
  process.env.BROWSER_EXECUTABLE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
].filter(Boolean);
const executablePath = candidates.find(existsSync);
if (!executablePath) throw new Error('Set BROWSER_EXECUTABLE_PATH to a Chromium browser executable.');
const server = spawn(process.execPath, ['scripts/browser-fixture.mjs'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
server.stdout.on('data', chunk => { output += chunk; });
server.stderr.on('data', chunk => { output += chunk; });
let browser, page;
const errors = [];
try {
  for (let i = 0; i < 200 && !output.includes('Browser fixture ready'); i++) {
    if (server.exitCode !== null) throw new Error(output || 'Fixture server exited.');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!output.includes('Browser fixture ready')) throw new Error('Fixture server did not start: ' + output);
  browser = await chromium.launch({ executablePath, headless: true, args: ['--disable-gpu'] });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.message));
  const base = 'http://127.0.0.1:4175';
  const dialog = () => page.getByRole('dialog');
  const save = async () => {
    await dialog().getByRole('button', { name: 'Simpan', exact: true }).click();
    await dialog().waitFor({ state: 'hidden' });
  };
  await page.goto(base + '/presentations', { waitUntil: 'domcontentloaded' });
  const badgeColors = {
    requestStatus: { 'Not Started': 'gray', 'On Progress': 'yellow', Allowed: 'green', Rejected: 'red', Cancelled: 'dark-red' },
    system: { Kelas: 'blue', Aula: 'purple', Online: 'teal', Edufair: 'orange', Lainnya: 'gray' },
    presentationStatus: { 'Not Started': 'gray', Scheduled: 'blue', Done: 'green', Cancelled: 'red' },
  };
  for (const [field, colors] of Object.entries(badgeColors)) {
    for (const [label, color] of Object.entries(colors)) {
      const matching = page.locator(`.presentation-badge[data-field="${field}"]`).filter({ hasText: new RegExp(`^${label}$`) }).first();
      await matching.waitFor();
      assert.ok((await matching.getAttribute('class')).includes(`presentation-badge--${color}`));
    }
  }
  const legacyRow = page.getByRole('row').filter({ hasText: 'A Sekolah Lama' });
  assert.match(await legacyRow.locator('[data-field="requestStatus"]').getAttribute('class'), /presentation-badge--gray/);
  assert.match(await legacyRow.locator('[data-field="system"]').getAttribute('class'), /presentation-badge--gray/);
  assert.equal(await legacyRow.locator('td').nth(5).innerText(), '—');
  assert.equal(await page.locator('.presentation-filters input[type="date"]').count(), 0);
  const region = page.getByLabel('Daerah', { exact: true });
  await region.selectOption({ label: 'Pangandaran' });
  await page.getByRole('button', { name: 'Terapkan' }).click();
  await page.getByText('Halaman 1 dari 2 · 23 data').waitFor();
  await page.getByRole('button', { name: 'Halaman berikutnya' }).click();
  await page.getByText('Halaman 2 dari 2 · 23 data').waitFor();
  await region.selectOption({ label: 'Cilacap' });
  await page.getByRole('button', { name: 'Terapkan' }).click();
  await page.getByText('Halaman 1 dari 1 · 1 data').waitFor();
  await page.getByRole('button', { name: 'Reset' }).click();
  await page.getByRole('button', { name: 'A Sekolah Lama', exact: true }).waitFor();
  assert.equal(await region.inputValue(), '');
  await page.getByLabel('Status pengajuan').selectOption('Allowed');
  await page.getByLabel('Status pelaksanaan').selectOption('Scheduled');
  await page.getByPlaceholder('Cari nama sekolah').fill('SMK Contoh');
  await region.selectOption({ label: 'Cilacap' });
  const filteredResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/presentations');
  await page.getByRole('button', { name: 'Terapkan' }).click();
  const filterQuery = new URL((await filteredResponse).url()).searchParams;
  assert.equal(filterQuery.get('search'), 'SMK Contoh');
  assert.equal(filterQuery.get('region'), 'Cilacap');
  assert.equal(filterQuery.get('status'), 'Allowed');
  assert.equal(filterQuery.get('presentationStatus'), 'Scheduled');
  assert.equal(filterQuery.has('from') || filterQuery.has('to'), false);
  await page.getByText('Halaman 1 dari 1 · 1 data').waitFor();
  await page.getByLabel('Pilih periode').selectOption('prd_locked');
  await page.getByText('Belum ada hasil').waitFor();
  await page.getByLabel('Pilih periode').selectOption('prd_2026');
  await page.getByRole('button', { name: 'A Sekolah Lama', exact: true }).waitFor();
  const schoolRow = page.getByRole('row').filter({ hasText: 'SMK Contoh' });
  await schoolRow.getByRole('button', { name: 'Edit SMK Contoh' }).click();
  for (const label of ['Pengajuan awal', 'Jadwal final', 'Tanggal realisasi']) {
    assert.equal(await dialog().getByLabel(label).getAttribute('type'), 'date');
  }
  await dialog().getByLabel('Status pengajuan').selectOption('Rejected');
  await dialog().getByLabel('Sistem presentasi').selectOption('Aula');
  await dialog().getByLabel('Status pelaksanaan').selectOption('Done');
  await save();
  await schoolRow.locator('[data-field="requestStatus"]').filter({ hasText: 'Rejected' }).waitFor();
  assert.match(await schoolRow.locator('[data-field="system"]').getAttribute('class'), /presentation-badge--purple/);
  assert.match(await schoolRow.locator('[data-field="presentationStatus"]').getAttribute('class'), /presentation-badge--green/);
  await page.goto(base + '/visits', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Dari tanggal').fill('2026-12-01');
  await page.getByLabel('Sampai tanggal').fill('2026-12-31');
  const visitResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/visits');
  await page.getByRole('button', { name: 'Terapkan' }).click();
  const visitQuery = new URL((await visitResponse).url()).searchParams;
  assert.equal(visitQuery.get('from'), '2026-12-01');
  assert.equal(visitQuery.get('to'), '2026-12-31');
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Jadwal mendatang' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Aktivitas terakhir' }).count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Semua aktivitas' }).count(), 0);
  await page.getByLabel('Pilih periode').selectOption('prd_charts');
  const marketingChart = page.getByRole('region', { name: 'Aktivitas marketing' });
  const admissionsChart = page.getByRole('region', { name: 'Perkembangan calon siswa' });
  const statusChart = page.getByRole('region', { name: 'Status penerimaan' });
  const paymentChart = page.getByRole('region', { name: 'Pembayaran' });
  await marketingChart.getByText('Lihat data grafik').waitFor();
  await marketingChart.getByText('Lihat data grafik').click();
  assert.equal(await marketingChart.getByRole('row').count(), 4);
  await admissionsChart.locator('g[role="button"]').first().focus();
  await admissionsChart.getByRole('status').getByText(/Januari 2026/).waitFor();
  await page.keyboard.press('Escape');
  await statusChart.locator('.status-legend').getByText('Belum diisi').waitFor();
  await paymentChart.locator('.payment-chart').getByText(/700\.000/).waitFor();
  await paymentChart.locator('.payment-chart').getByText(/800\.000/).waitFor();
  await page.route('**/api/bootstrap*', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Koneksi uji gagal' }) }));
  await page.getByLabel('Pilih periode').selectOption('prd_locked');
  await page.getByRole('alert').getByText(/Grafik gagal dimuat/).waitFor();
  await page.unroute('**/api/bootstrap*');
  await page.getByRole('alert').getByRole('button', { name: 'Coba lagi' }).click();
  await marketingChart.getByText('Lihat data grafik').waitFor();
  await page.getByLabel('Pilih periode').selectOption('prd_locked');
  await page.getByText('Belum ada jadwal').waitFor();
  await page.getByText('Belum ada kegiatan marketing untuk periode ini.').waitFor();
  await page.getByText('Belum ada calon siswa untuk periode ini.').waitFor();
  await page.getByText('Belum ada data siswa atau pembayaran untuk periode ini.').waitFor();
  for (const count of [1, 5, 20]) {
    await page.getByLabel('Pilih periode').selectOption(`prd_agenda_${count}`);
    await page.waitForFunction(n => document.querySelectorAll('.dashboard-agenda-list .agenda-item').length === n, count);
    const list = page.getByRole('region', { name: 'Jadwal mendatang' });
    const dimensions = await list.evaluate(el => ({ height: el.clientHeight, content: el.scrollHeight, max: getComputedStyle(el).maxHeight }));
    assert.equal(dimensions.max, '360px');
    assert.ok(dimensions.height <= 360);
    if (count < 20) assert.ok(dimensions.content <= dimensions.height + 1);
    else {
      assert.ok(dimensions.content > dimensions.height);
      await list.focus();
      const heading = page.getByRole('heading', { name: 'Jadwal mendatang' });
      const before = await heading.boundingBox();
      await page.keyboard.press('End');
      await page.waitForFunction(() => { const el = document.querySelector('.dashboard-agenda-list'); return el.scrollTop + el.clientHeight >= el.scrollHeight - 2; });
      assert.deepEqual(await heading.boundingBox(), before);
      assert.equal(await list.getByText('Sekolah Agenda 20').count(), 1);
    }
  }
  await page.getByLabel('Pilih periode').selectOption('prd_2026');
  await page.getByText('Belum ada jadwal').waitFor();
  await page.getByRole('complementary').getByRole('link', { name: 'Log Aktivitas' }).click();
  await page.getByRole('heading', { name: 'Log Aktivitas' }).waitFor();
  await page.getByText('Log uji tetap tersedia').waitFor();
  await page.goto(base + '/calendar', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Pilih periode').selectOption('prd_calendar');
  await page.getByLabel('Pilih bulan').fill('2026-12');
  const day = date => page.locator(`button[data-date="2026-12-${date}"]`);
  await day('18').locator('.marketing-marker--tentative').waitFor();
  assert.equal(await day('16').locator('.marketing-marker').count(), 0);
  assert.equal(await day('17').locator('.marketing-marker--visits').count(), 1);
  assert.match(await day('18').getAttribute('aria-label'), /2 Sowan, 1 Presentasi, 1 Tentatif/);
  assert.match(await day('19').getAttribute('aria-label'), /1 Tentatif/);
  assert.match(await day('21').getAttribute('aria-label'), /12 Sowan/);
  await day('18').click();
  assert.equal(await day('18').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.marketing-agenda-item').count(), 4);
  await page.locator('.marketing-agenda-item').first().click();
  await dialog().waitFor();
  await dialog().getByRole('button', { name: 'Tutup' }).first().click();
  await day('16').click();
  await page.getByText('Belum ada jadwal').waitFor();
  await page.getByRole('button', { name: 'Semua tanggal' }).click();
  await page.locator('.marketing-calendar-legend').getByText('Tentatif').waitFor();
  await page.goto(base + '/candidates', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Calon Uji', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Tambah calon siswa' }).click();
  await dialog().getByLabel(/^Nama/).fill('Calon Uji Baru');
  await dialog().getByLabel(/^WhatsApp/).fill('081299999999');
  await save();
  const candidateRow = page.getByRole('row').filter({ hasText: 'Calon Uji Baru' });
  await candidateRow.waitFor();
  await candidateRow.getByRole('button', { name: 'Edit' }).click();
  await dialog().getByLabel('Keterangan').fill('Catatan uji');
  await save();
  await candidateRow.getByRole('button', { name: 'Daftarkan' }).click();
  await dialog().getByLabel(/^Nama siswa/).waitFor();
  await page.waitForFunction(() => document.querySelector('dialog input') || document.querySelector('dialog select'));
  await dialog().getByLabel(/^Nama siswa/).waitFor();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('dialog input')).some(input => input.value === 'Calon Uji Baru'));
  await dialog().getByLabel(/^Gelombang/).selectOption('Gelombang 1');
  await dialog().getByLabel(/^Biaya pelatihan/).fill('1000000');
  await save();
  await page.getByRole('row').filter({ hasText: 'Calon Uji Baru' }).waitFor();
  await page.getByRole('link', { name: 'Follow-up', exact: true }).click();
  await page.getByRole('button', { name: 'Tambah follow-up' }).click();
  await dialog().getByLabel(/^Calon siswa/).selectOption({ label: 'Calon Uji Baru' });
  await dialog().getByLabel('Tanggal follow-up berikutnya').fill('2099-01-01');
  await save();
  await page.getByRole('row').filter({ hasText: 'Calon Uji Baru' }).waitFor();
  await page.getByRole('complementary').getByRole('link', { name: 'Pembayaran', exact: true }).click();
  await page.getByRole('button', { name: 'Tambah pembayaran' }).click();
  await dialog().getByLabel(/^Siswa/).selectOption({ label: 'Calon Uji Baru' });
  await dialog().getByLabel(/^Nominal/).fill('400000');
  await save();
  await page.getByRole('row').filter({ hasText: 'Calon Uji Baru' }).waitFor();
  await page.getByRole('link', { name: 'Ringkasan', exact: true }).click();
  await page.getByRole('heading', { name: 'Ringkasan penerimaan' }).waitFor();
  await page.getByLabel('Pilih periode').selectOption('prd_locked');
  await page.getByLabel('Pilih periode').waitFor();
  await page.getByRole('link', { name: 'Calon Siswa', exact: true }).last().click();
  await page.getByText('Periode terkunci. Data dapat dibaca dalam mode baca saja.').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Tambah calon siswa' }).isDisabled(), true);
  assert.deepEqual(errors, []);
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.goto(base + '/candidates', { waitUntil: 'domcontentloaded' });
  for (const [name, path] of [['Calon Siswa', '/candidates'], ['Follow-up', '/followups'], ['Siswa Terdaftar', '/students'], ['Pembayaran', '/payments']]) {
    await mobile.getByRole('button', { name: 'Buka menu' }).click();
    await mobile.getByRole('complementary').getByRole('link', { name, exact: true }).click();
    await mobile.waitForURL('**' + path);
    await mobile.getByRole('heading', { name, exact: true }).waitFor();
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  }
  await mobile.goto(base + '/presentations', { waitUntil: 'domcontentloaded' });
  await mobile.getByLabel('Daerah', { exact: true }).selectOption({ label: 'Pangandaran' });
  assert.equal(await mobile.locator('.presentation-filters input[type="date"]').count(), 0);
  await mobile.getByRole('button', { name: 'Terapkan' }).click();
  await mobile.getByText('Halaman 1 dari 2 · 23 data').waitFor();
  await mobile.locator('.presentation-badge').first().waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  await mobile.goto(base + '/calendar', { waitUntil: 'domcontentloaded' });
  await mobile.getByLabel('Pilih periode').selectOption('prd_calendar');
  await mobile.getByLabel('Pilih bulan').fill('2026-12');
  const mobileDay = mobile.locator('button[data-date="2026-12-18"]');
  await mobileDay.locator('.marketing-marker--tentative').waitFor();
  assert.equal(await mobileDay.locator('.marketing-marker').count(), 3);
  assert.equal(await mobileDay.locator('.marketing-marker-compact').first().isVisible(), true);
  await mobileDay.click();
  assert.equal(await mobile.locator('.marketing-agenda-item').count(), 4);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  await mobile.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await mobile.getByLabel('Pilih periode').selectOption('prd_agenda_20');
  const mobileList = mobile.getByRole('region', { name: 'Jadwal mendatang' });
  await mobileList.getByText('Sekolah Agenda 20').waitFor();
  assert.equal(await mobileList.evaluate(el => getComputedStyle(el).maxHeight), '280px');
  assert.ok(await mobileList.evaluate(el => el.scrollHeight > el.clientHeight));
  await mobileList.evaluate(el => { el.scrollTop = el.scrollHeight; });
  assert.ok(await mobileList.evaluate(el => el.scrollTop > 0));
  assert.equal(await mobile.getByRole('heading', { name: 'Aktivitas terakhir' }).count(), 0);
  await mobile.getByRole('button', { name: 'Buka menu' }).click();
  await mobile.getByRole('complementary').getByRole('link', { name: 'Log Aktivitas' }).click();
  await mobile.getByRole('heading', { name: 'Log Aktivitas' }).waitFor();
  await mobile.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await mobile.getByLabel('Pilih periode').selectOption('prd_charts');
  const mobileCharts = mobile.locator('.dashboard-chart-card');
  await mobile.getByRole('region', { name: 'Aktivitas marketing' }).getByText('Lihat data grafik').waitFor();
  assert.equal(await mobileCharts.count(), 4);
  const boxes = await Promise.all((await mobileCharts.all()).map(card => card.boundingBox()));
  assert.ok(boxes.every(box => Math.abs(box.x - boxes[0].x) < 2));
  assert.ok(boxes.slice(1).every((box, index) => box.y > boxes[index].y));
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  const mobileLine = mobile.getByRole('region', { name: 'Perkembangan calon siswa' });
  await mobileLine.locator('g[role="button"]').first().tap();
  await mobileLine.getByRole('status').getByText(/Januari 2026/).waitFor();
  await mobileLine.getByText('Lihat data grafik').click();
  assert.equal(await mobileLine.getByRole('row').count(), 4);
  console.log('Browser fixture passed: dashboard charts, agenda, audit, calendar and admissions on desktop and mobile.');
} catch (error) {
  console.error('Browser fixture diagnostic:', JSON.stringify({ url: page?.url(), errors,
    text: (await page?.locator('body').innerText().catch(() => '') || '').slice(0, 1800), server: output.slice(-1000) }));
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
