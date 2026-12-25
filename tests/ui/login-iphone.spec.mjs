import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Di iPhone, Safari dan ikon layar utama menyimpan login terpisah. Layar masuk memberi petunjuk
// bila Rumah Kita dibuka di iPhone tetapi bukan dari ikon layar utama.
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

async function masuk(page, { bahasa = 'id', lebar = 390, standalone = false } = {}) {
  await page.setViewportSize({ width: lebar, height: 844 });
  const log = await siapkan(page, { tema: 'light', bahasa, skenario: 'masuk' });
  if (standalone) await page.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { get: () => true }); });
  await page.goto('./');
  await expect(page.locator('#fPw')).toBeVisible();
  return log;
}

test.describe('iPhone di Safari', () => {
  test.use({ userAgent: IPHONE });

  test('petunjuk tampil di layar masuk, 390px tanpa scroll samping', async ({ page }) => {
    const log = await masuk(page);
    const p = page.locator('#iosLogin');
    await expect(p).toBeVisible();
    await expect(p).toContainText('buka Rumah Kita dari ikon di layar utama');
    await expect(p).toContainText('"Tambahkan ke Layar Utama"');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(log.konsol).toEqual([]);
  });

  test('versi Inggris', async ({ page }) => {
    await masuk(page, { bahasa: 'en' });
    await expect(page.locator('#iosLogin')).toContainText('open Rumah Kita from the Home Screen icon');
    await expect(page.locator('#iosLogin')).toContainText('choose "Add to Home Screen"');
  });

  test('dibuka dari ikon layar utama: petunjuk tidak tampil', async ({ page }) => {
    await masuk(page, { standalone: true });
    await expect(page.locator('#iosLogin')).toBeHidden();
  });
});

test('Android dan desktop: petunjuk tidak tampil', async ({ page }) => {
  await masuk(page, { lebar: 1366 });
  await expect(page.locator('#iosLogin')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
