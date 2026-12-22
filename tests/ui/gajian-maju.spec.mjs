// Tes pilihan "Majukan gajian kalau jatuh di hari libur": tanggal gajian, periode bulan keuangan, dan simpan di Pengaturan.
import { test, expect } from '@playwright/test';
import { LEBAR, BAHASA, siapkan, periksaLayar, buka } from './bantu.mjs';

const tersimpan = (page) => page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan || {});

// Tanggal dikunci. 25 Des 2026 Jumat (Natal), 24 Des cuti bersama, jadi gajian maju ke Rabu 23 Des.
const KASUS = [
  { judul: 'pilihan mati, 20 Des', jam: '2026-12-20T10:00:00+07:00', geser: false, hari: '5 hari lagi', periode: 'Periode gajian 25 Nov – 24 Des 2026' },
  { judul: 'pilihan nyala, 20 Des', jam: '2026-12-20T10:00:00+07:00', geser: true, hari: '3 hari lagi', periode: 'Periode gajian 25 Nov – 22 Des 2026' },
  { judul: 'pilihan nyala, 23 Des', jam: '2026-12-23T10:00:00+07:00', geser: true, hari: 'Hari ini', periode: 'Periode gajian 23 Des 2026 – 24 Jan 2027' },
  { judul: 'pilihan mati, 23 Des', jam: '2026-12-23T10:00:00+07:00', geser: false, hari: '2 hari lagi', periode: 'Periode gajian 25 Nov – 24 Des 2026' },
];
for (const k of KASUS) {
  test(`hitung mundur dan periode gajian: ${k.judul}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(k.jam));
    await siapkan(page, { tema: 'light', bahasa: 'id' });
    await page.addInitScript((geser) => {
      Object.assign(window.__RK_MOCK, { pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', payday: 25, perMode: 'gaji', payShift: geser } });
    }, k.geser);
    await page.goto('./');
    await expect(page.locator('#gate')).toBeHidden();
    await expect(page.locator('#hPay')).toHaveText(k.hari);
    await buka(page, 'uang');
    await expect(page.locator('#mRange')).toHaveText(k.periode);
  });
}

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: pilihan majukan gajian di Pengaturan`, async ({ page }) => {
      await page.setViewportSize({ width: l.w, height: l.h });
      const log = await siapkan(page, { tema: 'light', bahasa });
      await page.goto('./');
      await expect(page.locator('#gate')).toBeHidden();
      await page.locator('#openSet').click();
      await expect(page.locator('#setDlg')).toBeVisible();
      const kel = page.locator('#setForm details.sx', { has: page.locator('#stShift') });
      if ((await kel.getAttribute('open')) === null) await kel.locator('summary').click();
      const label = kel.locator('label', { has: page.locator('#stShift') });
      await expect(label).toContainText(bahasa === 'en' ? 'Move payday earlier when it falls on a day off' : 'Majukan gajian kalau jatuh di hari libur');
      const kotak = await label.boundingBox();
      expect(kotak.height).toBeGreaterThanOrEqual(24);
      await page.locator('#stPay').fill('25');
      await expect(page.locator('#stShift')).toBeEnabled();
      await page.locator('#stShift').check();
      const h = await periksaLayar(page, { bahasa, label: 'majukan gajian', data: [], akar: '#setDlg' });
      expect(h.overflow).toBeNull();
      expect(h.sisa).toEqual([]);
      await kel.locator('[data-simpan]').click();
      await expect.poll(async () => (await tersimpan(page)).payShift).toBe(true);
      await page.locator('#stPay').fill('');
      await expect(page.locator('#stShift')).toBeDisabled();
      expect(log.konsol).toEqual([]);
    });
  }
}
