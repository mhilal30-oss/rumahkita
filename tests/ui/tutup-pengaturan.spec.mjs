// Bagian Pengaturan di HP: buka masuk dari kanan, Kembali membawa daftar masuk dari kiri. Data contoh demo.
import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

const animasi = (page) => page.evaluate(() => document.getAnimations().map((a) => a.animationName).filter(Boolean));

async function bukaPengaturan(page) {
  await page.locator('#openSet').click();
  await expect(page.locator('#setDlg')).toBeVisible();
  if (await page.locator('#stBack').isVisible()) await page.locator('#stBack').click();
}

test.describe('dengan animasi', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('HP: buka bagian bergeser dari kanan, Kembali dari kiri lalu penanda lepas', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await siapkan(page, { tema: 'light', bahasa: 'id' });
    await page.goto('./?demo=1');
    await bukaPengaturan(page);
    await page.waitForTimeout(500);
    await page.locator('#setForm details.sx').first().locator('summary').click();
    await expect(page.locator('#setForm')).toHaveClass(/paged/);
    expect(await animasi(page)).toContain('sxmaju');
    await page.waitForTimeout(400);
    await page.locator('#stBack').click();
    await expect(page.locator('#setForm')).toHaveClass(/balik/);
    expect(await animasi(page)).toContain('sxbalik');
    await expect(page.locator('#setForm')).not.toHaveClass(/balik/, { timeout: 1000 });
    await expect(page.locator('#setForm details.sx').first().locator('summary')).toBeVisible();
  });

  test('desktop: pindah bagian tidak memakai geser HP', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await siapkan(page, { tema: 'light', bahasa: 'id' });
    await page.goto('./?demo=1');
    await page.locator('#openSet').click();
    await expect(page.locator('#setDlg')).toBeVisible();
    await page.locator('#setForm details.sx').nth(1).locator('summary').click();
    const a = await animasi(page);
    expect(a).not.toContain('sxmaju');
    expect(a).not.toContain('sxbalik');
  });
});

test('kurangi gerakan: Kembali tetap jalan dan hanya memudar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'en' });
  await page.goto('./?demo=1');
  await bukaPengaturan(page);
  await page.locator('#setForm details.sx').first().locator('summary').click();
  await page.locator('#stBack').click();
  expect(await animasi(page)).not.toContain('sxbalik');
  await expect(page.locator('#setForm details.sx').first().locator('summary')).toBeVisible();
});
