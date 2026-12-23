// Animasi masuk baris Perlu tindakan hanya diputar sekali, tidak terulang saat kembali ke Beranda. Data contoh demo.
import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

test.use({ reducedMotion: 'no-preference' });

test('baris Perlu tindakan tidak beranimasi ulang saat kembali ke Beranda', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  await expect(page.locator('#act ul.list>li').first()).toBeVisible();
  // setelah animasi pertama selesai, penanda di baris yang tampil dilepas (baris tersembunyi baru beranimasi saat dibuka)
  await expect(page.locator('#act li.baru:visible')).toHaveCount(0, { timeout: 3000 });
  await buka(page, 'uang');
  await buka(page, 'beranda');
  const jalan = await page.evaluate(() => document.getAnimations().filter((a) => a.animationName === 'fi').length);
  expect(jalan).toBe(0);
});
