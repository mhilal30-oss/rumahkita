// Tes pilihan "Kalau gajian jatuh di hari libur" (tetap, maju, mundur): tanggal gajian, periode bulan keuangan, dan simpan di Pengaturan.
import { test, expect } from '@playwright/test';
import { LEBAR, BAHASA, siapkan, periksaLayar, buka } from './bantu.mjs';

const tersimpan = (page) => page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan || {});

// Tanggal dikunci. 25 Des 2026 Jumat (Natal), 24 Des cuti bersama, jadi gajian maju ke Rabu 23 Des.
const KASUS = [
  { judul: 'tetap, 20 Des', jam: '2026-12-20T10:00:00+07:00', set: { payMove: '' }, hari: '5 hari lagi', periode: 'Periode gajian 25 Nov – 24 Des 2026' },
  { judul: 'maju, 20 Des', jam: '2026-12-20T10:00:00+07:00', set: { payMove: 'maju' }, hari: '3 hari lagi', periode: 'Periode gajian 25 Nov – 22 Des 2026' },
  { judul: 'maju, 23 Des', jam: '2026-12-23T10:00:00+07:00', set: { payMove: 'maju' }, hari: 'Hari ini', periode: 'Periode gajian 23 Des 2026 – 24 Jan 2027' },
  { judul: 'tetap, 23 Des', jam: '2026-12-23T10:00:00+07:00', set: { payMove: '' }, hari: '2 hari lagi', periode: 'Periode gajian 25 Nov – 24 Des 2026' },
  // 25 Des Jumat libur, 26-27 akhir pekan: mundur ke Senin 28 Des.
  { judul: 'mundur, 20 Des', jam: '2026-12-20T10:00:00+07:00', set: { payMove: 'mundur' }, hari: '8 hari lagi', periode: 'Periode gajian 25 Nov – 27 Des 2026' },
  { judul: 'mundur, 28 Des', jam: '2026-12-28T10:00:00+07:00', set: { payMove: 'mundur' }, hari: 'Hari ini', periode: 'Periode gajian 28 Des 2026 – 24 Jan 2027' },
  // Gajian tanggal 1: 1 Jan 2027 Jumat libur, 2-3 akhir pekan, jadi mundur ke Senin 4 Jan. Bulan dihitung 1 sampai akhir bulan.
  { judul: 'tanggal 1 mundur, 28 Des', jam: '2026-12-28T10:00:00+07:00', set: { payday: 1, payMove: 'mundur' }, hari: '7 hari lagi', periode: '' },
  // Setelan lama dari v61 (payShift: true) tetap dibaca sebagai maju.
  { judul: 'setelan lama payShift', jam: '2026-12-20T10:00:00+07:00', set: { payShift: true }, hari: '3 hari lagi', periode: 'Periode gajian 25 Nov – 22 Des 2026' },
];
for (const k of KASUS) {
  test(`hitung mundur dan periode gajian: ${k.judul}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(k.jam));
    await siapkan(page, { tema: 'light', bahasa: 'id' });
    await page.addInitScript((set) => {
      Object.assign(window.__RK_MOCK, { pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', payday: 25, perMode: 'gaji', ...set } });
    }, k.set);
    await page.goto('./');
    await expect(page.locator('#gate')).toBeHidden();
    await expect(page.locator('#hPay')).toHaveText(k.hari);
    await buka(page, 'uang');
    await expect(page.locator('#mRange')).toHaveText(k.periode);
  });
}

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: pilihan gajian di hari libur di Pengaturan`, async ({ page }) => {
      await page.setViewportSize({ width: l.w, height: l.h });
      const log = await siapkan(page, { tema: 'light', bahasa });
      await page.goto('./');
      await expect(page.locator('#gate')).toBeHidden();
      await page.locator('#openSet').click();
      await expect(page.locator('#setDlg')).toBeVisible();
      const kel = page.locator('#setForm details.sx', { has: page.locator('#stShift') });
      if ((await kel.getAttribute('open')) === null) await kel.locator('summary').click();
      const label = kel.locator('label', { has: page.locator('#stShift') });
      await expect(label).toContainText(bahasa === 'en' ? 'If payday falls on a day off' : 'Kalau gajian jatuh di hari libur');
      const kotak = await page.locator('#stShift').boundingBox();
      expect(kotak.height).toBeGreaterThanOrEqual(44);
      await expect(page.locator('#stShift')).toHaveValue('');
      await page.locator('#stPay').fill('25');
      await expect(page.locator('#stShift')).toBeEnabled();
      await page.locator('#stShift').selectOption('mundur');
      const h = await periksaLayar(page, { bahasa, label: 'gajian di hari libur', data: [], akar: '#setDlg' });
      expect(h.overflow).toBeNull();
      expect(h.sisa).toEqual([]);
      await kel.locator('[data-simpan]').click();
      await expect.poll(async () => (await tersimpan(page)).payMove).toBe('mundur');
      expect((await tersimpan(page)).payShift).toBeUndefined();
      await page.locator('#stPay').fill('');
      await expect(page.locator('#stShift')).toBeDisabled();
      expect(log.konsol).toEqual([]);
    });
  }
}
