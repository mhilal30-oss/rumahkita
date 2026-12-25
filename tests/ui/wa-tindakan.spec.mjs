// Rencana 18 (ditunda): pengganti pengingat WhatsApp otomatis. Daftar Perlu tindakan dikirim sendiri lewat wa.me, tanpa biaya.
import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00')); });

for (const w of [390, 1366]) {
  test(`Perlu tindakan punya tombol kirim lewat WhatsApp berisi daftarnya (${w}px)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 844 });
    await siapkan(page, { tema: 'light', bahasa: 'id' });
    await page.goto('./?demo=1');
    const a = page.locator('#actWa');
    await expect(a).toHaveText('Kirim daftar ini lewat WhatsApp');
    await expect(a).toHaveAttribute('target', '_blank');
    const href = await a.getAttribute('href');
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    const teks = decodeURIComponent(href.slice('https://wa.me/?text='.length));
    expect(teks).toMatch(/^Perlu diurus di rumah, /);
    expect(teks).toContain('\n- Bayar ');
    expect(teks).not.toContain('Isi tanggal gajian');
    // Status yang sudah tertulis di judul tidak diulang di akhir baris (mis. "Amplop X jebol (...), jebol").
    for (const l of teks.split('\n').filter((x) => x.startsWith('- '))) {
      const m = /, ([^,()]+)$/.exec(l);
      if (m) expect(l.slice(0, l.lastIndexOf(',')).toLowerCase()).not.toContain(m[1]);
    }
    expect(teks.trim().endsWith('Detailnya ada di Rumah Kita.')).toBe(true);
    const n = await page.locator('#act ul.list > li').count();
    expect(teks.split('\n').filter(l => l.startsWith('- ')).length).toBe(Math.min(n, 13));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('bahasa Inggris: label tombol diterjemahkan', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'en' });
  await page.goto('./?demo=1');
  await expect(page.locator('#actWa')).toHaveText('Send this list on WhatsApp');
});
