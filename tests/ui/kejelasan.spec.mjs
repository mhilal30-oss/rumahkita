import { test, expect } from '@playwright/test';
import { siapkan, LEBAR } from './bantu.mjs';

// Kejelasan teks: placeholder terbaca sebagai contoh, rupiah satu format, istilah sehari-hari.
async function mulai(page, bahasa = 'id', url = './') {
  await page.setViewportSize({ width: LEBAR[0].w, height: LEBAR[0].h });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.goto(url);
  return log;
}

// Rasio kontras dua warna rgb()
const rasio = (a, b) => {
  const lum = (c) => { const [r, g, bl] = c.match(/[\d.]+/g).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05);
};

test('placeholder jumlah memakai "mis.", berat normal, dan kontrasnya cukup', async ({ page }) => {
  await mulai(page);
  await expect(page.locator('#gate')).toBeHidden();
  await page.locator('#seed').click();
  await page.goto('./#uang/catat');
  const amt = page.locator('#txAmt');
  await expect(amt).toHaveAttribute('placeholder', 'mis. 50.000');
  const { warna, latar, tebal } = await amt.evaluate((e) => { const p = getComputedStyle(e, '::placeholder'); return { warna: p.color, latar: getComputedStyle(e).backgroundColor, tebal: p.fontWeight } });
  expect(tebal).toBe('400');
  expect(rasio(warna, latar)).toBeGreaterThanOrEqual(4.5);
});

test('Tagihan: petunjuk centang lunas ada di atas daftar', async ({ page }) => {
  await mulai(page);
  await page.locator('#seed').click();
  await page.goto('./#tagihan');
  const h = await page.locator('.bhint').boundingBox(), l = await page.locator('#bList').boundingBox();
  expect(h.y + h.height).toBeLessThanOrEqual(l.y + 1);
  await expect(page.locator('.bhint')).toContainText('Centang kotak di kiri');
});

test('EN: banner demo memakai format rupiah yang sama dengan angka lain', async ({ page }) => {
  await mulai(page, 'en', './?demo=1');
  await expect(page.locator('#demoGo')).toHaveText(/^Sign up and activate for Rp(39|49)\.000$/);
});

test('EN: tanpa saldo awal, label ringkasan berbunyi Money left', async ({ page }) => {
  await mulai(page, 'en');
  await expect(page.locator('#gate')).toBeHidden();
  await expect(page.locator('#heroLbl')).toHaveText(/^Money left this (month|period)$/);
});

test('ringkasan memakai kata sehari-hari, bukan istilah analis', async ({ page }) => {
  await mulai(page);
  await expect(page.locator('#gate')).toBeHidden();
  await expect(page.locator('#heroLbl')).toHaveText(/^Sisa uang (bulan|periode) ini$/);
  await page.goto('./?demo=1');
  await expect(page.locator('#hBar')).toBeVisible();
  await expect(page.locator('#heroNote')).toHaveText(/Sisa (periode|bulan) \S+: Rp/);
  const teks = await page.locator('main').innerText();
  for (const kata of ['Selisih', 'Laju belanja', 'Sisa terbawa']) expect(teks).not.toContain(kata);
});
