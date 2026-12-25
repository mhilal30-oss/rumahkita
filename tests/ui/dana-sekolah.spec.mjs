import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Sekolah anak: jenjang perkiraan, pengingat SPMB, dan tabungan tahun ajaran baru. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };
const ISI = [
  { id: 'c1', koleksi: 'kids', isi: { name: 'Kakak', birth: '2020-03-10', done: [] } },
  { id: 'c2', koleksi: 'kids', isi: { name: 'Abang', birth: '2014-05-02', done: [] } },
  { id: 'c3', koleksi: 'kids', isi: { name: 'Adik', birth: '2025-01-20', done: [] } },
  { id: 't1', koleksi: 'tx', isi: { type: 'out', amt: 350000, cat: 'Pendidikan', date: '2026-08-05', who: 'Ibu', wal: 'w1' } },
  { id: 't2', koleksi: 'tx', isi: { type: 'out', amt: 900000, cat: 'Pendidikan', date: '2026-06-10', who: 'Ibu', wal: 'w1' } },
];

async function mulai(page, { bahasa = 'id', lebar = 390, isi = ISI } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, isi }); }, { pengaturan: PENGATURAN, isi });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'anak');
  return log;
}
const baris = (page, k) => page.evaluate((k) => window.__RK_MOCK.db.data.filter((r) => r.koleksi === k).map((r) => r.isi), k);

test('jenjang perkiraan dan anak yang masuk SD atau SMP tahun depan', async ({ page }) => {
  const log = await mulai(page);
  const L = page.locator('#skList li');
  await expect(L.filter({ hasText: 'Kakak' })).toContainText('Kakak: TK');
  await expect(L.filter({ hasText: 'Kakak' })).toContainText('Masuk SD Juli 2027');
  await expect(L.filter({ hasText: 'Abang' })).toContainText('Abang: SD kelas 6');
  await expect(L.filter({ hasText: 'Abang' })).toContainText('Masuk SMP Juli 2027');
  await expect(L.filter({ hasText: 'Adik' })).toHaveCount(0);
  await expect(page.locator('#skBiaya')).toHaveText('Biaya pendidikan tahun ajaran 2026/2027 sejauh ini: Rp350.000.');
  await expect(page.locator('#skSpp')).toBeVisible();
  expect(log.konsol).toEqual([]);
});

test('pengingat SPMB masuk agenda 1 April dan tombolnya hilang', async ({ page }) => {
  await mulai(page);
  const li = page.locator('#skList li').filter({ hasText: 'Kakak' });
  await li.locator('[data-skev]').click();
  await expect.poll(async () => (await baris(page, 'events')).length).toBe(1);
  expect((await baris(page, 'events'))[0]).toMatchObject({ title: 'Cek jadwal SPMB SD Kakak', date: '2027-04-01', kind: 'sekolah' });
  await expect(li.locator('[data-skev]')).toHaveCount(0);
});

test('tabungan tahun ajaran baru dengan angka contoh per jenjang', async ({ page }) => {
  await mulai(page);
  await expect(page.locator('#skLbl')).toHaveText('Perkiraan biaya awal tahun ajaran 2027/2028 (Rp)');
  await expect(page.locator('#skAmt')).toHaveValue('3.500.000');
  await page.locator('#skAmt').fill('3000000');
  await page.locator('#skBtn').click();
  await expect.poll(async () => (await baris(page, 'goals')).length).toBe(1);
  expect((await baris(page, 'goals'))[0]).toMatchObject({ name: 'Tahun ajaran baru 2027/2028', target: 3000000, date: '2027-07-01' });
  await expect(page.locator('#skForm')).toBeHidden();
});

test('tanpa anak usia sekolah kartu disembunyikan', async ({ page }) => {
  await mulai(page, { isi: [ISI[2]] });
  await expect(page.locator('#skSec')).toBeHidden();
});

test('versi Inggris dan lebar 390/1366px tanpa scroll samping', async ({ page }) => {
  await mulai(page, { bahasa: 'en', lebar: 1366 });
  await expect(page.locator('#skSec h3')).toHaveText('School and the new school year');
  await expect(page.locator('#skList li').filter({ hasText: 'Abang' })).toContainText('Abang: Primary grade 6');
  await expect(page.locator('#skList li').filter({ hasText: 'Kakak' })).toContainText('Starts primary school in July 2027');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
