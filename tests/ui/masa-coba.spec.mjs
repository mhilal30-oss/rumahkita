import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Masa coba 7 hari untuk keluarga baru (migrasi 008). Data karangan.
async function keluargaBaru(page, bahasa = 'id', lebar = 390) {
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa, skenario: 'keluarga' });
  await page.goto('./');
  await expect(page.locator('#gate [data-g="keluarga"]')).toContainText(bahasa === 'en' ? 'free for 7 days' : 'gratis 7 hari');
  await page.locator('#kNama').fill('Keluarga Contoh');
  await page.locator('#fBuat button').click();
  await expect(page.locator('#onbDlg')).toBeVisible();
  await page.locator('#onbSkip').click();
  return log;
}

test('keluarga baru langsung masuk aplikasi dengan masa coba 7 hari', async ({ page }) => {
  const log = await keluargaBaru(page);
  await expect(page.locator('#gate')).toBeHidden();
  await expect(page.locator('#trialBar')).toBeVisible();
  await expect(page.locator('#trialTxt')).toHaveText('Masa coba gratis: 7 hari lagi.');
  await page.locator('#openSet').click();
  await expect(page.locator('#stInfo')).toHaveText('Masa coba: sisa 3 dari 3 pertanyaan asisten. Setelah aktif, 10 pertanyaan tiap bulan.');
  await expect(page.locator('#btnKuota')).toBeHidden();
  expect(log.konsol).toEqual([]);
});

test('tombol Aktifkan di masa coba membuka halaman bayar dan bisa kembali', async ({ page }) => {
  await keluargaBaru(page);
  await page.locator('#trialGo').click();
  await expect(page.locator('#gate [data-g="bayar"]')).toBeVisible();
  await expect(page.locator('#payTrial')).toHaveText('Data yang sudah Anda catat selama masa coba tetap tersimpan.');
  await page.locator('#payBack').click();
  await expect(page.locator('#gate')).toBeHidden();
});

test('versi Inggris masa coba', async ({ page }) => {
  await keluargaBaru(page, 'en', 1366);
  await expect(page.locator('#trialBar')).toBeVisible();
  await page.locator('#openSet').click();
  await expect(page.locator('#stInfo')).toHaveText('Free trial: 3 of 3 assistant questions left. After activation, 10 questions every month.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
