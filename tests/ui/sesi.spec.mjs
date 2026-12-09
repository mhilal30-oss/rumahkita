// Tes sesi login: sinyal putus saat aplikasi dibuka tidak boleh membuat pengguna diminta login ulang.
// Supabase diganti tiruan (tests/mock/supabase.js), opsi sesi 'jaringan' dan 'kedaluwarsa'.
import { test, expect } from '@playwright/test';
import { LEBAR, BAHASA, siapkan, periksaLayar } from './bantu.mjs';

const jumlahCekSesi = (page) => page.evaluate(() => window.__RK_MOCK.panggilan.filter((p) => p.auth === 'getSession').length);

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: sinyal putus saat dibuka, aplikasi menunggu lalu masuk sendiri`, async ({ page }) => {
      await page.setViewportSize({ width: l.w, height: l.h });
      const log = await siapkan(page, { tema: 'light', bahasa, sesi: 'jaringan' });
      await page.goto('./');

      // Layar menunggu, bukan halaman login.
      await expect(page.locator('#gCoba')).toBeVisible();
      await expect(page.locator('#fPw')).toBeHidden();
      await expect(page.locator('#gMuat')).toHaveText(bahasa === 'en' ? /still signed in/ : /tetap tersimpan/);
      const box = await page.locator('#gCoba').boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      const hasil = [await periksaLayar(page, { bahasa, label: 'menunggu sinyal', data: [], akar: '#gate' })];

      // Coba lagi saat sinyal masih putus: tetap menunggu.
      const n = await jumlahCekSesi(page);
      await page.locator('#gCoba').click();
      await expect(page.locator('#gCoba')).toBeVisible();
      expect(await jumlahCekSesi(page)).toBe(n + 1);
      await expect(page.locator('#fPw')).toBeHidden();

      // Sinyal kembali: aplikasi masuk sendiri tanpa login ulang.
      await page.evaluate(() => { window.__RK_MOCK.sinyal = true; window.dispatchEvent(new Event('online')); });
      await expect(page.locator('#gate')).toBeHidden();

      expect(log.supabase).toEqual([]);
      expect(log.luar).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });
  }
}

test('sinyal putus: tombol Coba lagi memasukkan pengguna begitu sinyal ada', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'id', sesi: 'jaringan' });
  await page.goto('./');
  await expect(page.locator('#gCoba')).toBeVisible();
  await page.evaluate(() => { window.__RK_MOCK.sinyal = true; });
  await page.locator('#gCoba').click();
  await expect(page.locator('#gate')).toBeHidden();
});

for (const bahasa of BAHASA) {
  test(`login yang sudah tidak berlaku tetap meminta masuk (${bahasa.toUpperCase()})`, async ({ page }) => {
    const log = await siapkan(page, { tema: 'light', bahasa, sesi: 'kedaluwarsa' });
    await page.goto('./');
    await expect(page.locator('#fPw')).toBeVisible();
    await expect(page.locator('#gCoba')).toBeHidden();
    expect(log.konsol).toEqual([]);
  });
}
