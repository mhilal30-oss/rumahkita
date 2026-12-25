import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Ritual hari gajian: setelah gaji dicatat, tawarkan pembagian gaji ke amplop. Data karangan.
const DASAR = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };

async function mulai(page, { pengaturan = DASAR, isi = [], bahasa = 'id', lebar = 390, hash = 'uang/catat' } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => {
    try { localStorage.setItem('rumahkita.caraCatat', 'ketik'); } catch (e) {}
    Object.assign(window.__RK_MOCK, { pengaturan, isi });
  }, { pengaturan, isi });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, hash);
  return log;
}
const anggaran = (page) => page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan.budgets || {});
const nilai = (page, c) => page.locator(`#gajiList [data-gc="${c}"]`);

test('catat gaji membuka pembagian 40/30/20/10, tanpa cicilan bagiannya masuk tabungan', async ({ page }) => {
  const log = await mulai(page);
  await page.locator('#txSay').fill('gaji 10 juta');
  await page.locator('#txSay').press('Enter');
  await page.locator('#txForm button.btn').click();
  const dlg = page.locator('#gajiDlg');
  await expect(dlg).toBeVisible();
  await expect(page.locator('#gajiInfo')).toContainText('Gaji periode ini Rp10.000.000');
  await expect(page.locator('#gajiPola [data-pola="40"]')).toHaveClass(/on/);
  await expect(page.locator('#gajiPola [data-pola="ikut"]')).toBeHidden();
  await expect(nilai(page, 'Tabungan')).toHaveValue('5.000.000');
  await expect(nilai(page, 'Sedekah & zakat')).toHaveValue('1.000.000');
  await expect(nilai(page, 'Dapur & makan')).toHaveValue('800.000');
  await expect(page.locator('#gajiSisa')).toHaveText('Semua gaji sudah terbagi.');
  await nilai(page, 'Dapur & makan').fill('1.000.000');
  await expect(page.locator('#gajiSisa')).toHaveText('Lebih Rp200.000 dari gaji');
  await nilai(page, 'Tabungan').fill('4.800.000');
  await expect(page.locator('#gajiSisa')).toHaveText('Semua gaji sudah terbagi.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator('#gajiOk').click();
  await expect.poll(async () => (await anggaran(page))['Tabungan']).toBe(4800000);
  const b = await anggaran(page);
  expect(b['Dapur & makan']).toBe(1000000);
  expect(Object.values(b).reduce((a, x) => a + x, 0)).toBe(10000000);
  expect(log.konsol).toEqual([]);
});

test('ada cicilan: 30% ke pos cicilan; pola 50/30/20 dan Nanti saja tidak mengubah amplop', async ({ page }) => {
  const isi = [
    { id: 'c1', koleksi: 'cicil', isi: { name: 'Motor', amt: 900000, tenor: 12, done: 3, day: 5, paidM: [] } },
    { id: 't1', koleksi: 'tx', isi: { type: 'in', amt: 8000000, cat: 'Gaji', date: '2026-12-01', who: 'Ayah' } },
  ];
  await mulai(page, { pengaturan: { ...DASAR, budgets: { 'Dapur & makan': 2000000, 'Cicilan & KPR': 900000 } }, isi, hash: 'uang/anggaran' });
  await page.locator('#gajiBuka').click();
  await expect(page.locator('#gajiPola [data-pola="ikut"]')).toHaveClass(/on/);
  await expect(nilai(page, 'Dapur & makan')).toHaveValue('2.000.000');
  await expect(page.locator('#gajiSisa')).toHaveText('Belum terbagi Rp5.100.000');
  await page.locator('#gajiPola [data-pola="40"]').click();
  await expect(nilai(page, 'Cicilan & KPR')).toHaveValue('2.400.000');
  await expect(nilai(page, 'Tabungan')).toHaveValue('1.600.000');
  await page.locator('#gajiPola [data-pola="50"]').click();
  await expect(nilai(page, 'Sedekah & zakat')).toHaveValue('200.000');
  await expect(page.locator('#gajiSisa')).toHaveText('Semua gaji sudah terbagi.');
  await page.locator('#gajiDlg button[value="no"]').click();
  await expect(page.locator('#gajiDlg')).toBeHidden();
  expect(await anggaran(page)).toEqual({ 'Dapur & makan': 2000000, 'Cicilan & KPR': 900000 });
});

test('belum ada gaji: tombol memberi petunjuk', async ({ page }) => {
  await mulai(page, { hash: 'uang/anggaran' });
  await page.locator('#gajiBuka').click();
  await expect(page.locator('#gajiDlg')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('Catat gaji periode ini dulu');
});

test('keluarga dengan pos sendiri mendapat pos Tabungan saat pembagian dipakai', async ({ page }) => {
  const pengaturan = { ...DASAR, catsOut: ['Dapur & makan', 'Lainnya'], catGroups: [['Rumah', ['Dapur & makan', 'Lainnya']]] };
  const isi = [{ id: 'tg', koleksi: 'tx', isi: { type: 'in', amt: 5000000, cat: 'Gaji', date: '2026-12-02', who: 'Ayah' } }];
  await mulai(page, { pengaturan, isi, hash: 'uang/anggaran' });
  await page.locator('#gajiBuka').click();
  await expect(nilai(page, 'Dapur & makan')).toHaveValue('2.000.000');
  await expect(nilai(page, 'Tabungan')).toHaveValue('3.000.000');
  await page.locator('#gajiOk').click();
  await expect.poll(async () => (await page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan.catsOut))).toContain('Tabungan');
  const g = await page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan.catGroups);
  expect(g).toContainEqual(['Tabungan', ['Tabungan']]);
});

test('desktop 1366px dan versi Inggris', async ({ page }) => {
  const isi = [{ id: 't1', koleksi: 'tx', isi: { type: 'in', amt: 6000000, cat: 'Gaji', date: '2026-12-01', who: 'Ayah' } }];
  await mulai(page, { bahasa: 'en', lebar: 1366, isi, hash: 'uang/anggaran' });
  await page.locator('#gajiBuka').click();
  await expect(page.locator('#gajiT')).toHaveText('Split salary into envelopes');
  await expect(page.locator('#gajiInfo')).toHaveText('Salary this period Rp6.000.000. Pick a pattern, then adjust the amounts.');
  await expect(page.locator('#gajiSisa')).toHaveText('All of the salary is assigned.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
