import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Harga perintis Rp39.000 sampai 31 Januari 2027 pukul 23.59 WIB, lalu Rp49.000. Teks harga di aplikasi
// dan halaman jualan diambil dari config.js, jadi berganti sendiri tanpa rilis ulang.
const SEBELUM = '2027-01-31T23:30:00+07:00';
const SESUDAH = '2027-02-01T00:30:00+07:00';

async function bayar(page, waktu, bahasa = 'id') {
  await page.clock.setFixedTime(new Date(waktu));
  await page.setViewportSize({ width: 390, height: 844 });
  const log = await siapkan(page, { tema: 'light', bahasa, skenario: 'bayar' });
  await page.goto('./');
  await expect(page.locator('#payPrice')).toBeVisible();
  return log;
}

test('layar aktivasi: Rp39.000 dengan keterangan perintis sebelum 1 Februari', async ({ page }) => {
  const log = await bayar(page, SEBELUM);
  await expect(page.locator('#payPrice')).toHaveText('Rp39.000');
  await expect(page.locator('#payPerintis')).toBeVisible();
  await expect(page.locator('#payPerintis')).toHaveText('Harga perintis sampai 31 Januari 2027. Setelah itu Rp49.000.');
  expect(log.konsol).toEqual([]);
});

test('layar aktivasi: Rp49.000 tanpa keterangan perintis mulai 1 Februari', async ({ page }) => {
  await bayar(page, SESUDAH);
  await expect(page.locator('#payPrice')).toHaveText('Rp49.000');
  await expect(page.locator('#payPerintis')).toBeHidden();
});

test('versi Inggris layar aktivasi', async ({ page }) => {
  await bayar(page, SEBELUM, 'en');
  await expect(page.locator('#payPerintis')).toHaveText('Founding price until 31 January 2027. After that Rp49.000.');
});

test('layar masuk menyebut harga dan batas perintis', async ({ page }) => {
  await page.clock.setFixedTime(new Date(SEBELUM));
  await siapkan(page, { tema: 'light', bahasa: 'id', skenario: 'masuk' });
  await page.goto('./?daftar=1');
  const p = page.locator('#pwPrice');
  await expect(p).toBeVisible();
  await expect(p).toContainText('Rp39.000 sekali bayar untuk satu keluarga, termasuk pasangan.');
  await expect(p.locator('.hrgPerintis')).toBeVisible();
});

test('mode demo: tombol daftar menyebut harga yang berlaku', async ({ page }) => {
  await page.clock.setFixedTime(new Date(SEBELUM));
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  await expect(page.locator('#demoGo')).toHaveText('Daftar dan aktifkan Rp39.000');
});

test('halaman jualan: semua harga Rp39.000 dan keterangan perintis, lalu Rp49.000', async ({ page }) => {
  await page.clock.setFixedTime(new Date(SEBELUM));
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./info/');
  const h = page.locator('.hrg');
  expect(await h.count()).toBeGreaterThanOrEqual(6);
  for (const t of await h.allTextContents()) expect(t).toBe('Rp39.000');
  await expect(page.locator('.perintis')).toBeVisible();
  expect(await page.locator('body').textContent()).not.toContain('Rp29.000');
});

test('halaman jualan sesudah 1 Februari', async ({ page }) => {
  await page.clock.setFixedTime(new Date(SESUDAH));
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./info/');
  for (const t of await page.locator('.hrg').allTextContents()) expect(t).toBe('Rp49.000');
  await expect(page.locator('.perintis')).toBeHidden();
});
