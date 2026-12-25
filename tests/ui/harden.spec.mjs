import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Data demo dan tagihan bergantung tanggal (periode gajian tgl 25). Jam dikunci supaya tes
// memberi hasil yang sama setiap hari, tidak gagal saat periode baru dimulai.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00')); });

// Critique 28/40: F10, F12, F13.
async function mulai(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const log = await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  await expect(page.locator('#hBar')).toBeVisible();
  return log;
}

test('nama anggota hanya diatur di bagian Anggota dan undangan', async ({ page }) => {
  await mulai(page);
  await expect(page.locator('#stMemChips')).toHaveCount(1);
  expect(await page.locator('#stMemChips').evaluate((e) => e.closest('details').id)).toBe('agSec');
});

test('kolom Jumlah yang salah tampak bergaris merah', async ({ page }) => {
  await mulai(page);
  await page.locator('#catatBtn').click();
  await page.locator('#formDlg #txForm button.btn').click();
  const amt = page.locator('#txAmt');
  await expect(amt).toHaveAttribute('aria-invalid', '');
  const warna = await amt.evaluate((e) => getComputedStyle(e).borderTopColor);
  const merah = await page.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--chilit)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
  expect(warna).toBe(merah);
});

test('dialog Ubah punya tombol tutup di kepalanya', async ({ page }) => {
  await mulai(page);
  await page.goto('./?demo=1#uang/catat');
  await page.locator('section[data-v="uang"] button.x[data-edit^="tx:"]').first().click();
  await expect(page.locator('#editDlg')).toBeVisible();
  const x = page.locator('#editX');
  await expect(x).toBeVisible();
  expect((await x.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await x.click();
  await expect(page.locator('#editDlg')).toBeHidden();
});
