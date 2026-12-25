// Langkah 5 critique 28/40 (F16): Tandai semua lunas dan pintasan N. Data contoh demo.
import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Data demo dan tagihan bergantung tanggal (periode gajian tgl 25). Jam dikunci supaya tes
// memberi hasil yang sama setiap hari, tidak gagal saat periode baru dimulai.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00')); });

test('Tandai semua lunas meminta konfirmasi lalu menandai semua tagihan di Perlu tindakan', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  const b = page.locator('#paySemua');
  await expect(b).toHaveText(/^Tandai semua lunas \(\d+\)$/);
  await b.click();
  await expect(page.locator('#askDlg')).toBeVisible();
  await expect(page.locator('#askMsg')).toContainText('Masing-masing dicatat sebagai pengeluaran');
  await page.locator('#askOk').click();
  await expect(page.locator('#act [data-paynow]')).toHaveCount(0);
  await expect(page.locator('#paySemua')).toHaveCount(0);
});

test('desktop: N membuka Catat, tapi tidak saat sedang mengetik', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  await expect(page.locator('#act')).toBeVisible();
  await page.locator('body').click({ position: { x: 5, y: 400 } });
  await page.keyboard.press('n');
  await expect(page).toHaveURL(/#uang$/);
  await expect(page.locator('#txAmt')).toBeFocused();
  await page.locator('#txNote').fill('');
  await page.locator('#txNote').press('n');
  await expect(page.locator('#txNote')).toHaveValue('n');
});
