import { test, expect } from '@playwright/test';
import { siapkan, LEBAR, BAHASA } from './bantu.mjs';

// Desain Navy ringkas, tahap 1: ringkasan uang, daftar tanpa kartu, menu bawah berpil.
const PALET = ['malam', 'terakota', 'nila', 'hijau', 'grafit'];

async function buka(page, l, tema = 'light', bahasa = 'id') {
  await page.setViewportSize({ width: l.w, height: l.h });
  await siapkan(page, { tema, bahasa });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await page.locator('#seed').click();
  await expect(page.locator('#hBar')).toBeVisible();
}

// Rasio kontras teks terhadap latar ringkasan (warna rgb/rgba dicampur ke latar).
async function kontras(page, sel) {
  return page.evaluate((sel) => {
    const rgb = (c) => c.match(/[\d.]+/g).map(Number);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) };
    const bg = rgb(getComputedStyle(document.querySelector('#hero')).backgroundColor);
    const t = rgb(getComputedStyle(document.querySelector(sel)).color); const a = t[3] ?? 1;
    const fg = [0, 1, 2].map((i) => t[i] * a + bg[i] * (1 - a));
    const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05);
  }, sel);
}

for (const l of LEBAR) for (const b of BAHASA) {
  test(`${l.nama} ${b}: ringkasan uang di atas, garis amplop, daftar tanpa kartu`, async ({ page }) => {
    await buka(page, l, 'light', b);
    const sec = page.locator('section[data-v="beranda"]');
    // Ringkasan adalah isi pertama Beranda yang terlihat (judul .vh hanya untuk pembaca layar)
    expect(await sec.evaluate((s) => s.querySelector(':scope > :not(.vh)').id)).toBe('hero');
    await expect(sec.locator(':scope > h2.vh')).toHaveText(b === 'en' ? 'Home' : 'Beranda');
    await expect(page.locator('#hBarP')).toHaveText(/^\d+%$/);
    await expect(page.locator('#hBar')).toContainText(b === 'en' ? 'Envelopes used' : 'Amplop terpakai');
    // Tagihan dan agenda tidak lagi di dalam kartu
    for (const id of ['#hBills', '#hAgenda', '#hEnv']) {
      const p = page.locator(id).locator('xpath=..');
      await expect(p).toHaveClass(/\bsec\b/);
      expect(await p.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe('0px');
    }
    const hero = await page.locator('#hero').boundingBox();
    if (l.nama === 'hp') {
      // Kartu saldo menempel tepat di bawah header navy, dengan jarak tepi kiri dan kanan
      const top = await page.locator('.top').boundingBox();
      expect(hero.y - (top.y + top.height)).toBeGreaterThanOrEqual(0);
      expect(hero.y - (top.y + top.height)).toBeLessThanOrEqual(16);
      expect(hero.x).toBeGreaterThanOrEqual(12); expect(hero.x + hero.width).toBeLessThanOrEqual(l.w - 12);
      const bgHero = await page.locator('#hero').evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(bgHero).toBe(await page.locator('.top').evaluate((e) => getComputedStyle(e).backgroundColor));
      // Menu aktif berpil navy, area sentuh tetap 44px
      const svg = page.locator('#bnav a[aria-current] svg');
      expect(await svg.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(bgHero);
      for (const a of await page.locator('#bnav a:visible, #bnav button:visible').all()) {
        const k = await a.boundingBox(); expect(k.height).toBeGreaterThanOrEqual(44);
      }
    } else {
      // Desktop: kartu saldo bergradasi dengan warna dasar navy yang sama
      expect(await page.locator('#hero').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(await page.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--pan)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c }));
    }
    // Kartu saldo: sudut membulat, bergradasi, dan ada tombol sembunyikan saldo
    expect(parseFloat(await page.locator('#hero').evaluate((e) => getComputedStyle(e).borderTopLeftRadius))).toBeGreaterThanOrEqual(16);
    expect(await page.locator('#hero').evaluate((e) => getComputedStyle(e).backgroundImage)).toContain('gradient');
    const mata = await page.locator('#heroEye').boundingBox(); expect(mata.width).toBeGreaterThanOrEqual(44); expect(mata.height).toBeGreaterThanOrEqual(44);
    const lebar = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(lebar).toBeLessThanOrEqual(l.w);
  });
}

for (const tema of ['light', 'dark']) {
  test(`hp ${tema}: teks ringkasan terbaca di semua palet, garis amplop kuning`, async ({ page }) => {
    await buka(page, LEBAR.find((x) => x.nama === 'hp'), tema);
    for (const pal of PALET) {
      await page.evaluate((p) => { if (p === 'malam') delete document.documentElement.dataset.pal; else document.documentElement.dataset.pal = p }, pal);
      for (const sel of ['#heroLbl', '#heroBal', '#hIn', '#hOut', '.hbarl span', '#heroNote']) {
        expect(await kontras(page, sel), `${pal} ${sel}`).toBeGreaterThanOrEqual(4.5);
      }
      const isi = await page.locator('#hBar .bar i').evaluate((e) => getComputedStyle(e).backgroundColor);
      const acc = await page.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--acc)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c });
      expect(isi, pal).toBe(acc);
    }
  });
}

test('Perlu tindakan cukup satu baris kalau semua beres', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await expect(page.locator('#act')).toHaveClass(/quiet/);
  await expect(page.locator('#act h3')).toHaveCount(0);
  await expect(page.locator('#act')).toContainText('Semua beres hari ini.');
});
