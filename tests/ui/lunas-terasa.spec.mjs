// Umpan balik tanda lunas: tombol jadi centang lalu baris menutup; centang di daftar Tagihan berkedip sekali. Data contoh demo.
import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Data demo dan tagihan bergantung tanggal (periode gajian tgl 25). Jam dikunci supaya tes
// memberi hasil yang sama setiap hari, tidak gagal saat periode baru dimulai.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00')); });

test.describe('dengan animasi', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('Tandai lunas di Perlu tindakan: tombol jadi Lunas, baris menutup, toast muncul', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await siapkan(page, { tema: 'light', bahasa: 'id' });
    await page.goto('./?demo=1');
    const btn = page.locator('#act [data-paynow]').first();
    await expect(btn).toBeVisible();
    const nama = (await btn.getAttribute('aria-label')).replace(/^Tandai | lunas$/g, '');
    const baris = page.locator('#act ul.list>li', { hasText: nama });
    await expect(baris).toHaveCount(1);
    await btn.click();
    await expect(btn).toHaveClass(/lunas/);
    await expect(btn).toHaveText('Lunas');
    await expect(btn).toBeDisabled();
    await expect(page.locator('#toast')).toContainText('Lunas: ' + nama, { timeout: 2000 });
    await expect(baris).toHaveCount(0);
  });

  test('centang lunas di halaman Tagihan berkedip sekali lalu penandanya lepas', async ({ page }) => {
    await siapkan(page, { tema: 'light', bahasa: 'id' });
    await page.goto('./?demo=1');
    await buka(page, 'tagihan');
    const id = await page.locator('section[data-v="tagihan"] input.chk[data-pay]:not(:checked)').first().getAttribute('data-pay');
    // daftar dirender ulang setelah dicentang, jadi pakai locator tetap berdasarkan id
    await page.locator(`section[data-v="tagihan"] input[data-pay="${id}"]`).click();
    const li = page.locator(`section[data-v="tagihan"] li:has(input[data-pay="${id}"])`);
    await expect(li).toHaveClass(/jlunas/);
    await expect(li).not.toHaveClass(/jlunas/, { timeout: 2000 });
    await expect(li.locator('input.chk')).toBeChecked();
  });
});

test('dengan kurangi gerakan, Tandai lunas langsung tersimpan', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'en' });
  await page.goto('./?demo=1');
  const btn = page.locator('#act [data-paynow]').first();
  await btn.click();
  await expect(page.locator('#toast')).toContainText('Paid', { timeout: 1000 });
});
