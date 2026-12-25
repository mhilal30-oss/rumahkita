import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Batas akun per keluarga 4 (migrasi 009). Data karangan.
async function bukaAnggota(page) {
  await page.locator('#openSet').click();
  await expect(page.locator('#setDlg')).toBeVisible();
  if (await page.locator('#stBack').isVisible()) await page.locator('#stBack').click();
  const d = page.locator('#agSec');
  if ((await d.getAttribute('open')) === null) await d.locator('summary').click();
  await expect(d).toHaveAttribute('open', '');
}

test('pengaturan menampilkan batas 4 akun dan peringatan akses penuh', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await bukaAnggota(page);
  await expect(page.locator('#agInfo')).toContainText('1 dari 4 anggota.');
  await expect(page.locator('#agSec')).toContainText('sampai 4 akun');
  await expect(page.locator('#agSec')).toContainText('kecuali dompet pribadi milik anggota lain');
  expect(log.konsol).toEqual([]);
});

test('keluarga lama yang batasnya masih 2 tetap terbaca dari database', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await siapkan(page, { tema: 'light', bahasa: 'en' });
  await page.addInitScript(() => { window.__RK_MOCK.maksAnggota = 2; });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await bukaAnggota(page);
  await expect(page.locator('#agInfo')).toContainText('1 of 2 members');
  await expect(page.locator('#agSec')).toContainText('up to 4 accounts');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
