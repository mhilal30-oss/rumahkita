import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Data demo dan tagihan bergantung tanggal (periode gajian tgl 25). Jam dikunci supaya tes
// memberi hasil yang sama setiap hari, tidak gagal saat periode baru dimulai.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00')); });

// Critique ulang F1, F8, F14, F17: satu nama per konsep uang, amplop menampilkan sisa dan bisa diketuk untuk ubah batas.
async function mulai(page, bahasa = 'id', lebar = 390) {
  await page.setViewportSize({ width: lebar, height: 844 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.goto('./?demo=1');
  await expect(page.locator('#hBar')).toBeVisible();
  return log;
}

test('istilah uang: total Beranda menyebut dompet pribadi tidak ikut, tidak ada total kedua di Uang', async ({ page }) => {
  const log = await mulai(page);
  // Data demo punya dompet pribadi (uang pegangan)
  await expect(page.locator('#heroLbl')).toHaveText('Uang bersama, tanpa dompet pribadi');
  await expect(page.locator('#act .row2 .mute').first()).toHaveText(/^\d+ tagihan\s*$/);
  await page.goto('./?demo=1#uang/catat');
  const isi = await page.locator('main').innerText();
  expect(isi).not.toMatch(/Perkiraan saldo|Sisa sekarang|Masuk dikurangi keluar|menjadi Rp/);
  await expect(page.locator('#mCarry')).toHaveText(/^Periode lalu tersisa Rp[\d.]+\. Sisa itu sudah termasuk di Uang bersama di Beranda\.$/);
  // Tombol pensil menyebut itemnya
  const lab = await page.locator('section[data-v="uang"] button.x[data-edit^="tx:"]').first().getAttribute('aria-label');
  expect(lab).toMatch(/^Ubah atau hapus: \S/);
  expect(log.konsol).toEqual([]);
});

test('Anggaran: amplop berbatas menampilkan Sisa/Lebih dan pemakaian, ketuk membuka batas di Pengaturan', async ({ page }) => {
  await mulai(page);
  await page.goto('./?demo=1#uang/anggaran');
  const r = page.locator('#uEnv .envrow').first();
  await expect(r).toBeVisible();
  await expect(r.locator('.l>span:last-child')).toHaveText(/^(Sisa|Lebih) Rp[\d.]+$/);
  await expect(r.locator('.envsub')).toHaveText(/^Rp[\d.]+ dari Rp[\d.]+$/);
  expect((await r.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const kat = await r.getAttribute('data-bud');
  await r.click();
  await expect(page.locator('#setDlg')).toBeVisible();
  await expect(page.locator(`#stBud [data-b="${kat}"]`)).toBeFocused();
});

test('versi Inggris: istilah baru diterjemahkan', async ({ page }) => {
  await mulai(page, 'en');
  await expect(page.locator('#heroLbl')).toHaveText('Shared money, excluding private wallets');
  await page.goto('./?demo=1#uang/anggaran');
  const r = page.locator('#uEnv .envrow').first();
  await expect(r.locator('.l>span:last-child')).toHaveText(/^Rp[\d.]+ (left|over)$/);
  await expect(r.locator('.envsub')).toHaveText(/^Rp[\d.]+ of Rp[\d.]+$/);
  expect(await page.locator('main').innerText()).not.toMatch(/\b(Sisa|Lebih|dari) Rp/);
});

for (const lebar of [390, 1366]) {
  test(`Anggaran tanpa scroll horizontal di ${lebar}px`, async ({ page }) => {
    await mulai(page, 'id', lebar);
    await page.goto('./?demo=1#uang/anggaran');
    await expect(page.locator('#uEnv .envrow').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const tema of ['light', 'dark']) {
  test(`ringkasan periode berbentuk struk (${tema}), angka tetap terbaca`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await siapkan(page, { tema, bahasa: 'id' });
    await page.goto('./?demo=1#uang/catat');
    const m = page.locator('#mStats');
    await expect(m).toBeVisible();
    const g = await m.evaluate((e) => { const c = getComputedStyle(e); return [c.maskImage || c.webkitMaskImage, c.borderTopStyle] });
    expect(g[0]).toContain('radial-gradient');
    expect(g[1]).toBe('dashed');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
