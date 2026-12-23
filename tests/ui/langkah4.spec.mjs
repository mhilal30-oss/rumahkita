// Langkah 4 critique 28/40: F4, F5, F6, F7, F11. Data contoh demo.
import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

test('Bagikan satu tombol berisi dua pilihan; chip Asisten membungkus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  await expect(page.locator('#hBar')).toBeVisible();
  await buka(page, 'uang');
  await expect(page.locator('#raporBtn')).toBeHidden();
  await page.locator('#bagiBtn').click();
  await expect(page.locator('#bagiDlg')).toBeVisible();
  await expect(page.locator('#bagiDlg')).toContainText('Salin ringkasan untuk WhatsApp');
  await expect(page.locator('#bagiDlg')).toContainText('Rapor bulan ini sebagai gambar');
  await page.keyboard.press('Escape');
  expect(await page.locator('#aiChips').evaluate((e) => getComputedStyle(e).flexWrap)).toBe('wrap');
});

test('angka saldo tampil langsung nilai akhir saat pertama dibuka', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  const el = page.locator('[data-priv]').first();
  await expect(el).toBeVisible();
  const a = await el.textContent();
  await page.waitForTimeout(700);
  expect(await el.textContent()).toBe(a);
});
