import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Critique ulang F5, F18, F19: Catat langsung ke formulir, tautan lompat ke isi, pesan jumlah di bawah kolomnya.
async function mulai(page, lebar = 390, bahasa = 'id') {
  await page.setViewportSize({ width: lebar, height: lebar > 1000 ? 768 : 844 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.goto('./?demo=1');
  await expect(page.locator('#hBar')).toBeVisible();
  return log;
}

test('Tab pertama memunculkan "Langsung ke isi", Enter memindah fokus ke judul halaman', async ({ page }) => {
  const log = await mulai(page, 1366);
  await page.keyboard.press('Tab');
  const skip = page.locator('#skipIsi');
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => !!document.activeElement.closest('main'))).toBe(true);
  expect(log.konsol).toEqual([]);
});

test('desktop: Keluar dari akun ada sesudah menu dalam urutan Tab', async ({ page }) => {
  await mulai(page, 1366);
  const urut = await page.evaluate(() => {
    const k = document.getElementById('navKeluar'), n = document.querySelector('#nav a:last-of-type');
    return !!(n.compareDocumentPosition(k) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(urut).toBe(true);
  await expect(page.locator('#navKeluar')).toBeVisible();
  const b = await page.locator('#navKeluar').boundingBox();
  expect(b.x).toBeLessThan(248);
});

test('simpan tanpa jumlah: pesan tepat di bawah kolom Jumlah dan kolom ditandai', async ({ page }) => {
  await mulai(page);
  await page.locator('#catatBtn').click();
  await page.locator('#formDlg #txForm button.btn').click();
  const err = page.locator('#txAmtErr');
  await expect(err).toBeVisible();
  await expect(page.locator('#txAmt')).toHaveAttribute('aria-invalid', '');
  await expect(page.locator('#txAmt')).toHaveAttribute('aria-describedby', 'txAmtErr');
  const k = await page.locator('#txAmt').boundingBox(), e = await err.boundingBox();
  expect(e.y).toBeGreaterThan(k.y);
  expect(e.y - (k.y + k.height)).toBeLessThan(40);
  await page.locator('#txAmt').fill('25000');
  await page.locator('#formDlg #txForm button.btn').click();
  await expect(err).toBeHidden();
});
