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
  await page.getByRole('button', { name: 'A Sekolah Lama' }).waitFor();
  assert.equal(await region.inputValue(), '');
  await page.getByLabel('Status pengajuan').selectOption('Allowed');
  await page.getByLabel('Status pelaksanaan').selectOption('Scheduled');
  await page.getByLabel('Dari tanggal').fill('2026-12-18');
  await region.selectOption({ label: 'Cilacap' });
  await page.getByRole('button', { name: 'Terapkan' }).click();
  await page.getByText('Halaman 1 dari 1 · 1 data').waitFor();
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
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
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
  await mobile.getByRole('button', { name: 'Terapkan' }).click();
  await mobile.getByText('Halaman 1 dari 2 · 23 data').waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  console.log('Browser fixture passed: presentation region filtering, reset, pagination, mobile layout and admission flows.');
} catch (error) {
  console.error('Browser fixture diagnostic:', JSON.stringify({ url: page?.url(), errors,
    text: (await page?.locator('body').innerText().catch(() => '') || '').slice(0, 1800), server: output.slice(-1000) }));
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
