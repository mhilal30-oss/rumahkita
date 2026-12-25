import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Data demo dan tagihan bergantung tanggal (periode gajian tgl 25). Jam dikunci supaya tes
// memberi hasil yang sama setiap hari, tidak gagal saat periode baru dimulai.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00')); });

// Regresi dari critique ulang: kontras tag amplop, toast di atas menu bawah, kategori tidak dobel, sub-menu Uang.
const rasio = (a, b) => {
  const lum = (c) => { const [r, g, bl] = c.match(/[\d.]+/g).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05);
};
async function mulai(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const log = await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  await expect(page.locator('#hBar')).toBeVisible();
  return log;
}

test('tag Hampir habis di Anggaran memakai warna tag, kontras >= 4.5:1', async ({ page }) => {
  await mulai(page);
  await page.goto('./?demo=1#uang/anggaran');
  const tag = page.locator('#uEnv .tag.red').first();
  await expect(tag).toBeVisible();
  const [w, bg] = await tag.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  // Latar tag setengah transparan di atas kartu putih; format bisa rgba() atau color(srgb r g b / a)
  const n = bg.match(/[\d.]+/g).map(Number), srgb = bg.startsWith('color(');
  const [r, g, b] = n.slice(0, 3).map((v) => (srgb ? v * 255 : v)), a = n[3] ?? 1;
  const latar = `rgb(${r * a + 255 * (1 - a)},${g * a + 255 * (1 - a)},${b * a + 255 * (1 - a)})`;
  expect(rasio(w, latar)).toBeGreaterThanOrEqual(4.5);
});

test('toast di HP tampil di atas menu bawah', async ({ page }) => {
  await mulai(page);
  // Mode demo memunculkan kabar "Data contoh terisi" saat dibuka
  await expect(page.locator('#toast')).toHaveClass(/\bon\b/);
  const t = await page.locator('#toast').boundingBox(), n = await page.locator('#bnav').boundingBox();
  expect(t.y + t.height).toBeLessThanOrEqual(n.y);
});

test('ubah tagihan: kategori yang dipilih tidak muncul di setiap grup', async ({ page }) => {
  await mulai(page);
  await page.goto('./?demo=1#tagihan');
  await page.locator('#bList [data-edit^="bills:"]').first().click();
  await expect(page.locator('#editDlg')).toBeVisible();
  const ganda = await page.locator('#editDlg select').first().evaluate((s) => {
    const n = {}; [...s.options].forEach((o) => { n[o.value] = (n[o.value] || 0) + 1 }); return Object.entries(n).filter(([, c]) => c > 1).map(([v]) => v);
  });
  expect(ganda).toEqual([]);
});

test('sub-menu Uang: tepi memudar saat ada pilihan tersembunyi, hilang di ujung', async ({ page }) => {
  await mulai(page);
  await page.goto('./?demo=1#uang/catat');
  const u = page.locator('.usub');
  const muat = await u.evaluate((e) => e.scrollWidth <= e.clientWidth + 2);
  if (muat) await expect(u).toHaveClass(/\bpas\b/);
  else {
    await expect(u).not.toHaveClass(/\bpas\b/);
    await u.evaluate((e) => { e.scrollLeft = e.scrollWidth });
    await expect(u).toHaveClass(/\bpas\b/);
  }
});
