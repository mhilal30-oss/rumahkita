import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Catatan rutin bulanan: disimpan di pengaturan keluarga, dicatat sekali per periode dengan satu ketukan
// dari Catat atau Perlu tindakan, atas nama pemilik HP. Semua data karangan.
const PENGATURAN = {
  name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu',
  wallets: [{ id: 'w1', name: 'Tunai' }, { id: 'w2', name: 'Bank contoh' }],
  rutin: [{ id: 'r1', name: 'Kirim ke orang tua', type: 'out', amt: 500000, day: 10, cat: 'Lainnya' }],
};

async function mulai(page, { bahasa = 'id', lebar = 390 } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan }) => {
    try { localStorage.setItem('rumahkita.saya', 'Ibu'); } catch (e) {}
    Object.assign(window.__RK_MOCK, { pengaturan, isi: [] });
  }, { pengaturan: PENGATURAN });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const catatan = (page) => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx').map((r) => r.isi));
const pengaturan = (page) => page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan);

test('rutin yang tanggalnya lewat muncul di Perlu tindakan, Catat sekali ketuk, lalu hilang', async ({ page }) => {
  const log = await mulai(page);
  const tombol = page.locator('#act [data-rutin="r1"]');
  await expect(tombol).toHaveText('Catat');
  expect((await tombol.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(page.locator('#act')).toContainText('Catat Kirim ke orang tua');
  await tombol.click();
  await expect(page.locator('#toast')).toContainText('Kirim ke orang tua Rp500.000 tercatat');
  await expect(page.locator('#act [data-rutin="r1"]')).toHaveCount(0);
  const tx = await catatan(page);
  expect(tx).toHaveLength(1);
  expect(tx[0]).toMatchObject({ type: 'out', amt: 500000, cat: 'Lainnya', who: 'Ibu', note: 'Kirim ke orang tua', rutin: 'r1', rutinKey: '2026-12' });
  await buka(page, 'uang/catat');
  await expect(page.locator('#rtList li', { hasText: 'Kirim ke orang tua' })).toContainText('Sudah dicatat');
  await expect(page.locator('#rtList [data-rutin="r1"]')).toHaveCount(0);
  expect(log.konsol).toEqual([]);
});

test('tambah gaji rutin: tersimpan di pengaturan, belum jatuh tempo tidak masuk Perlu tindakan', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang/catat');
  await page.locator('#rtAdd summary').click();
  await page.locator('#rtName').fill('Gaji contoh');
  await page.locator('#rtType').selectOption('in');
  await page.locator('#rtAmt').fill('8000000');
  await page.locator('#rtDay').fill('25');
  await page.locator('#rtWal').selectOption('w2');
  await page.locator('#rtForm button').click();
  await expect(page.locator('#rtList')).toContainText('Gaji contoh');
  await expect(page.locator('#rtList li', { hasText: 'Gaji contoh' })).toContainText('Tgl 25');
  await expect.poll(async () => ((await pengaturan(page)).rutin || []).length).toBe(2);
  const g = (await pengaturan(page)).rutin.find((r) => r.name === 'Gaji contoh');
  expect(g).toMatchObject({ type: 'in', amt: 8000000, day: 25, wal: 'w2' });
  await page.locator('#rtList li', { hasText: 'Gaji contoh' }).locator('[data-rutin]').click();
  await expect.poll(async () => (await catatan(page)).length).toBe(1);
  expect((await catatan(page))[0]).toMatchObject({ type: 'in', amt: 8000000, wal: 'w2' });
  await buka(page, 'beranda');
  await expect(page.locator('#act')).not.toContainText('Gaji contoh');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('hapus catatan rutin minta konfirmasi', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang/catat');
  await page.locator('[data-rtdel="r1"]').click();
  await page.locator('#askDlg button[value="ok"]').click();
  await expect.poll(async () => ((await pengaturan(page)).rutin || []).length).toBe(0);
  await expect(page.locator('#rtList li')).toHaveCount(0);
});

test('desktop dan versi Inggris', async ({ page }) => {
  await mulai(page, { bahasa: 'en', lebar: 1366 });
  await expect(page.locator('#act')).toContainText('Record Kirim ke orang tua');
  await buka(page, 'uang/catat');
  await expect(page.locator('#rtCard')).toContainText('Monthly recurring entries');
  await expect(page.locator('#rtList')).toContainText('Out Rp500.000 · every month on the 10');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
