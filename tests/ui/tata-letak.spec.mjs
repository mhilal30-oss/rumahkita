// Langkah tata letak (critique 28/40: F8, F14, F15, F17). Semua data contoh.
import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

async function mulai(page, w = 390) {
  await page.setViewportSize({ width: w, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  await expect(page.locator('#hBar')).toBeVisible();
}

test('Berikutnya tidak mengulang gajian dan tagihan lunas tidak tampil di Beranda', async ({ page }) => {
  await mulai(page);
  await expect(page.locator('#next')).not.toContainText('Gajian');
  await expect(page.locator('#hBills')).not.toContainText('Lunas');
});

test('Batas amplop hanya menampilkan pos berbatas, sisanya lewat tombol', async ({ page }) => {
  await mulai(page);
  await page.locator('#openSet').click();
  const d = page.locator('#setForm details.sx', { has: page.locator('#stBud') });
  await d.locator('summary').click();
  const more = page.locator('#stBudMore');
  await expect(more).toHaveText(/^\+ Atur batas untuk \d+ pos lain$/);
  const awal = await page.locator('#stBud label:visible').count();
  await more.click();
  expect(await page.locator('#stBud label:visible').count()).toBeGreaterThan(awal);
  await expect(more).toHaveText('Sembunyikan pos tanpa batas');
});

test('HP: status tagihan di bawah nama; desktop: form Catat dua kolom', async ({ page }) => {
  await mulai(page);
  await buka(page, 'tagihan');
  const li = page.locator('#bList li:not(.gh)').first();
  const nama = await li.locator('.grow').boundingBox(), tag = await li.locator('.tag').boundingBox();
  expect(tag.y).toBeGreaterThan(nama.y + nama.height - 2);
  await page.setViewportSize({ width: 1366, height: 800 });
  await buka(page, 'uang');
  const cat = await page.locator('#txCatL').boundingBox(), tgl = await page.locator('#txDate').boundingBox();
  expect(Math.abs(cat.x - tgl.x)).toBeLessThan(2);
});
