import { test, expect } from '@playwright/test';
import { siapkan, LEBAR, BAHASA } from './bantu.mjs';

// Desain Navy ringkas, tahap 2: halaman isi tanpa kartu untuk daftar, formulir tetap berbingkai, sub-menu Uang berpil.
const HAL = ['uang/catat', 'uang/anggaran', 'uang/utang', 'uang/tabungan', 'tagihan', 'belanja', 'anak', 'sehat', 'rumah', 'agenda'];
const PALET = ['malam', 'terakota', 'nila', 'hijau', 'grafit'];

async function buka(page, l, tema = 'light', bahasa = 'id') {
  await page.setViewportSize({ width: l.w, height: l.h });
  await siapkan(page, { tema, bahasa });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await page.locator('#seed').click();
  await expect(page.locator('#hBar')).toBeVisible();
}
const ke = (page, h) => page.evaluate((h) => { location.hash = '#' + h }, h);

const kontrasJs = (el) => {
  const rgb = (c) => c.match(/[\d.]+/g).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) };
  const cs = getComputedStyle(el); const [x, y] = [lum(rgb(cs.color)), lum(rgb(cs.backgroundColor))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

for (const l of LEBAR) for (const b of BAHASA) {
  test(`${l.nama} ${b}: daftar tanpa kartu, formulir berbingkai, tidak ada gulir ke samping`, async ({ page }) => {
    await buka(page, l, 'light', b);
    for (const h of HAL) {
      await ke(page, h);
      const v = page.locator(`section[data-v="${h.split('/')[0]}"]`);
      await expect(v).toBeVisible();
      const hasil = await v.evaluate((s) => {
        const tampak = (e) => e.offsetParent !== null;
        const sec = [...s.querySelectorAll('.sec')].filter(tampak);
        return {
          sec: sec.length,
          bingkaiSec: sec.filter((e) => getComputedStyle(e).borderTopWidth !== '0px').length,
          formTanpaBingkai: sec.flatMap((e) => [...e.querySelectorAll(':scope>form.f')]).filter((f) => tampak(f) && getComputedStyle(f).borderTopWidth === '0px').length,
          lebar: document.documentElement.scrollWidth,
        };
      });
      expect(hasil.sec, h).toBeGreaterThan(0);
      expect(hasil.bingkaiSec, h).toBe(0);
      expect(hasil.formTanpaBingkai, h).toBe(0);
      expect(hasil.lebar, h).toBeLessThanOrEqual(l.w);
    }
  });
}

for (const tema of ['light', 'dark']) {
  test(`${tema}: sub-menu Uang berpil, terbaca di semua palet, 44px`, async ({ page }) => {
    await buka(page, LEBAR.find((x) => x.nama === 'hp'), tema);
    await ke(page, 'uang/utang');
    const aktif = page.locator('.usub a[aria-current]');
    await expect(aktif).toHaveAttribute('data-u', 'utang');
    for (const a of await page.locator('.usub a').all()) {
      expect((await a.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    for (const pal of PALET) {
      await page.evaluate((p) => { if (p === 'malam') delete document.documentElement.dataset.pal; else document.documentElement.dataset.pal = p }, pal);
      for (const a of await page.locator('.usub a').all()) {
        expect(await a.evaluate(kontrasJs), `${pal} ${await a.textContent()}`).toBeGreaterThanOrEqual(4.5);
      }
      const pan = await page.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--pan)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c });
      expect(await aktif.evaluate((e) => getComputedStyle(e).backgroundColor), pal).toBe(pan);
    }
  });
}
