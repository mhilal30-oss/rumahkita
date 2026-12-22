// Antrean offline dan pintasan layar utama. Supabase diganti tiruan; semua data contoh.
import { test, expect } from '@playwright/test';
import { siapkan, periksaLayar, LEBAR, BAHASA } from './bantu.mjs';

const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai', bal: 0 }] };

async function mulai(page, { l = LEBAR[0], bahasa = 'id', url = './' } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  const log = await siapkan(page, { tema: 'light', bahasa });
  // Skenario sesi bisa diganti di tengah tes lewat sessionStorage (bertahan saat muat ulang).
  await page.addInitScript((p) => {
    window.__RK_MOCK.pengaturan = p;
    const s = sessionStorage.getItem('uji.sesi'); if (s) window.__RK_MOCK.sesi = s;
  }, PENGATURAN);
  await page.goto(url);
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const barisData = (page, koleksi) => page.evaluate((k) => window.__RK_MOCK.db.data.filter((r) => r.koleksi === k).map((r) => r.isi), koleksi);

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: catatan tanpa sinyal tampil dengan tanda, lalu terkirim saat online`, async ({ page, context }) => {
      const log = await mulai(page, { l, bahasa });
      await page.goto('./#uang/catat');
      await expect(page.locator('#txAmt')).toBeVisible();
      await context.setOffline(true);
      await expect(page.locator('#banner')).toHaveText(bahasa === 'en' ? /Offline mode/ : /Mode offline/);

      await page.locator('#txAmt').fill('45000');
      await page.locator('#txNote').fill('sayur contoh');
      await page.locator('#txForm button.btn').click();
      const baru = page.locator('#txList li', { hasText: '45.000' });
      await expect(baru.locator('.qtag')).toHaveText(bahasa === 'en' ? 'Waiting for signal' : 'Menunggu sinyal');
      await expect(page.locator('#banner')).toHaveText(bahasa === 'en' ? /1 record is saved on this phone/ : /1 catatan disimpan di HP/);
      expect((await barisData(page, 'tx')).length).toBe(0);

      // Daftar belanja juga masuk antrean.
      await page.goto('./#belanja');
      await page.locator('#sName').fill('Beras contoh');
      await page.locator('#sForm button[type="submit"], #sForm button:not([type])').first().click();
      await expect(page.locator('#sList li', { hasText: 'Beras contoh' }).locator('.qtag')).toBeVisible();
      const hasil = [await periksaLayar(page, { bahasa, label: 'belanja offline', data: ['Beras contoh', 'Keluarga Contoh', 'Tunai'] })];

      await context.setOffline(false);
      await expect(page.locator('#banner')).toBeHidden();
      await expect(page.locator('.qtag')).toHaveCount(0);
      expect((await barisData(page, 'tx')).map((t) => t.amt)).toEqual([45000]);
      expect((await barisData(page, 'shop')).map((s) => s.name)).toEqual(['Beras contoh']);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rumahkita.antrean.v1') || '[]').length)).toBe(0);

      expect(log.supabase).toEqual([]);
      expect(log.luar).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });
  }
}

test('kiriman ulang dari antrean tidak menggandakan catatan', async ({ page, context }) => {
  await mulai(page);
  await page.goto('./#uang/catat');
  await context.setOffline(true);
  await page.locator('#txAmt').fill('12000');
  await page.locator('#txForm button.btn').click();
  await page.locator('#txAmt').fill('30000');
  await page.locator('#txForm button.btn').click();
  await expect(page.locator('#txList .qtag')).toHaveCount(2);
  // Antrean disimpan di HP: muat ulang tanpa sinyal, catatan tetap ada.
  const antre = await page.evaluate(() => JSON.parse(localStorage.getItem('rumahkita.antrean.v1')));
  expect(antre.map((o) => o.isi.amt)).toEqual([12000, 30000]);
  // Kirim satu dulu (seolah kiriman pertama sudah sampai), lalu kirim ulang semua: tetap dua baris.
  await context.setOffline(false);
  await expect(page.locator('#txList .qtag')).toHaveCount(0);
  await page.evaluate((o) => { localStorage.setItem('rumahkita.antrean.v1', JSON.stringify(o)); }, antre);
  await page.reload();
  await expect(page.locator('#gate')).toBeHidden();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('rumahkita.antrean.v1') || '[]').length)).toBe(0);
  expect((await barisData(page, 'tx')).map((t) => t.amt).sort()).toEqual([12000, 30000]);
});

test('aplikasi dibuka tanpa sinyal memakai salinan di HP, lalu menyambung sendiri', async ({ page }) => {
  await mulai(page);
  await page.goto('./#uang/catat');
  await page.locator('#txAmt').fill('77000');
  await page.locator('#txForm button.btn').click();
  await expect(page.locator('#txList li', { hasText: '77.000' })).toBeVisible();
  // Buka ulang saat server tidak terjangkau.
  await page.evaluate(() => sessionStorage.setItem('uji.sesi', 'jaringan'));
  await page.reload();
  await expect(page.locator('#gate')).toBeHidden();
  await expect(page.locator('#banner')).toHaveText(/Mode offline/);
  await page.goto('./#uang/catat');
  await page.locator('#txAmt').fill('8000');
  await page.locator('#txForm button.btn').click();
  await expect(page.locator('#txList li', { hasText: '8.000' }).locator('.qtag')).toBeVisible();
  // Sinyal kembali.
  await page.evaluate(() => { window.__RK_MOCK.sinyal = true; window.dispatchEvent(new Event('online')); });
  await expect(page.locator('#txList .qtag')).toHaveCount(0);
  await expect(page.locator('#banner')).toBeHidden();
  // Supabase tiruan mulai kosong setiap halaman dimuat, jadi yang ada di server hanya kiriman dari antrean.
  expect((await barisData(page, 'tx')).map((t) => t.amt)).toEqual([8000]);
});

test('pintasan Catat Pengeluaran membuka form dengan kolom jumlah siap diisi', async ({ page }) => {
  await mulai(page, { url: './?action=quick-add' });
  await expect(page).toHaveURL(/#uang\/catat$/);
  await expect(page.locator('#txAmt')).toBeFocused();
  await expect(page.locator('#txType [data-t="out"]')).toHaveClass(/on/);
  expect(page.url()).not.toContain('action=');
});

test('pintasan Catat via Suara membuka mode suara', async ({ page }) => {
  await mulai(page, { url: './?action=voice-add' });
  await expect(page).toHaveURL(/#uang\/catat$/);
  await expect(page.locator('#txSayRow')).toBeVisible();
  await expect(page.locator('#txMode [data-m="suara"]')).toHaveClass(/on/);
});

test('pintasan Daftar Belanja membuka halaman belanja', async ({ page }) => {
  await mulai(page, { url: './?tab=belanja' });
  await expect(page).toHaveURL(/#belanja$/);
  await expect(page.locator('#sName')).toBeVisible();
});

test('pintasan di mode demo berjalan tanpa memanggil backend', async ({ page }) => {
  const log = await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1&action=quick-add');
  await expect(page.locator('#demoBar')).toBeVisible();
  await expect(page).toHaveURL(/#uang\/catat$/);
  await page.locator('#txAmt').fill('15000');
  await page.locator('#txForm button.btn').click();
  await expect(page.locator('#txList li', { hasText: '15.000' })).toBeVisible();
  await expect(page.locator('.qtag')).toHaveCount(0);
  expect(await page.evaluate(() => window.__RK_MOCK.panggilan.filter((p) => p.table || p.rpc).length)).toBe(0);
  expect(log.supabase).toEqual([]);
  expect(log.konsol).toEqual([]);
});
