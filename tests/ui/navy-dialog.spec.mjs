import { test, expect } from '@playwright/test';
import { siapkan, LEBAR, BAHASA } from './bantu.mjs';

// Desain Navy ringkas, tahap 3: daftar Pengaturan bergaris, dialog seragam, halaman masuk berpita navy.
const warna = (page, v) => page.evaluate((v) => { const d = document.createElement('i'); d.style.color = `var(${v})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c }, v);

for (const l of LEBAR) for (const b of BAHASA) {
  test(`${l.nama} ${b}: daftar Pengaturan berupa baris, bagian terbuka tetap jelas`, async ({ page }) => {
    await page.setViewportSize({ width: l.w, height: l.h });
    await siapkan(page, { tema: 'light', bahasa: b });
    await page.goto('./');
    await expect(page.locator('#gate')).toBeHidden();
    await page.locator('#openSet').click();
    const sx = page.locator('#setForm details.sx');
    const tutup = l.nama === 'hp' ? sx.first() : sx.nth(1);
    const gaya = await tutup.evaluate((e) => { const c = getComputedStyle(e); return { kiri: c.borderLeftWidth, radius: c.borderTopLeftRadius } });
    expect(gaya.kiri).toBe('0px');
    if (l.nama === 'hp') {
      expect(gaya.radius).toBe('0px');
      expect(await tutup.evaluate((e) => getComputedStyle(e).borderBottomWidth)).toBe('1px');
    } else {
      // Bagian yang terbuka di desktop disorot warna navy muda
      const buka = page.locator('#setForm details.sx[open]');
      expect(await buka.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(await warna(page, '--pan2'));
    }
    for (const s of await page.locator('#setForm details.sx > summary:visible').all()) {
      expect((await s.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(l.w);
  });

  test(`${l.nama} ${b}: halaman masuk berpita navy, logo putih, judul di bawah pita`, async ({ page }) => {
    await page.setViewportSize({ width: l.w, height: l.h });
    await siapkan(page, { tema: b === 'en' ? 'dark' : 'light', bahasa: b, skenario: 'masuk' });
    await page.goto('./');
    await expect(page.locator('#pwTitle')).toBeVisible();
    const pita = await page.locator('#gate').evaluate((g) => { const c = getComputedStyle(g, '::before'); return { bg: c.backgroundColor, h: parseFloat(c.height) } });
    expect(pita.bg).toBe(await warna(page, '--pan'));
    expect(await page.locator('#gate .glogo').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(255, 255, 255)');
    const judul = await page.locator('#pwTitle').boundingBox();
    expect(judul.y).toBeGreaterThan(pita.h);
  });
}

test('dialog pertanyaan memakai latar gelap navy dan sudut seragam', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await page.locator('#openSet').click();
  await page.locator('#setForm details.sx', { has: page.locator('#stName') }).locator('summary').click();
  await page.locator('#stName').fill('Keluarga Santoso');
  await page.locator('#setForm .sxhead .x').click();
  const d = page.locator('#askDlg');
  await expect(d).toBeVisible();
  expect(await d.evaluate((e) => getComputedStyle(e).borderTopLeftRadius)).toBe('22px');
  expect(await d.evaluate((e) => getComputedStyle(e, '::backdrop').backgroundColor)).toBe('rgba(13, 19, 27, 0.55)');
});
