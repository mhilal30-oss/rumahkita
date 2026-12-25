import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Catat cepat dengan satu kalimat juga tersedia di mode Ketik. Kalimat mengisi form untuk diperiksa,
// tidak langsung tersimpan (berbeda dengan mode Suara). Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }, { id: 'w2', name: 'BCA' }] };

async function mulai(page, { bahasa = 'id', lebar = 390 } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan }) => {
    try { localStorage.setItem('rumahkita.caraCatat', 'ketik'); } catch (e) {}
    Object.assign(window.__RK_MOCK, { pengaturan, isi: [] });
  }, { pengaturan: PENGATURAN });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'uang/catat');
  return log;
}
const catatan = (page) => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx').map((r) => r.isi));

test('mode Ketik: kalimat mengisi form, baru tersimpan setelah Simpan', async ({ page }) => {
  const log = await mulai(page);
  await expect(page.locator('#txSay')).toBeVisible();
  await expect(page.locator('#txMic')).toBeHidden();
  await expect(page.locator('#txSayInfo')).toContainText('Tulis singkat lalu tekan Enter');
  await page.locator('#txSay').fill('bensin 50 ribu pakai BCA');
  await page.locator('#txSay').press('Enter');
  await expect(page.locator('#txAmt')).toHaveValue('50.000');
  await expect(page.locator('#txWal')).toHaveValue('w2');
  await expect(page.locator('#txSay')).toHaveValue('');
  await expect(page.locator('#txSayInfo')).toContainText('Periksa isian, lalu tekan Simpan');
  expect(await catatan(page)).toHaveLength(0);
  await page.locator('#txForm button.btn').click();
  await expect.poll(async () => (await catatan(page)).length).toBe(1);
  expect((await catatan(page))[0]).toMatchObject({ type: 'out', amt: 50000, wal: 'w2' });
  expect(log.konsol).toEqual([]);
});

test('mode Suara tetap menampilkan mikrofon', async ({ page }) => {
  await mulai(page);
  await page.locator('#txMode [data-m="suara"]').click();
  await expect(page.locator('#txMic')).toBeVisible();
  await page.locator('#txMode [data-m="struk"]').click();
  await expect(page.locator('#txSayRow')).toBeHidden();
});

test('desktop 1366px dan versi Inggris', async ({ page }) => {
  await mulai(page, { bahasa: 'en', lebar: 1366 });
  await expect(page.locator('#txSayInfo')).toContainText('Type the item and amount, then press Enter');
  await expect(page.locator('#txSay')).toHaveAttribute('placeholder', 'Item and amount, e.g. fuel 50000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
