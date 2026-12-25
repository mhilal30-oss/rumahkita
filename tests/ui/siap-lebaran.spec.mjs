import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Siap Lebaran 2027: hitung mundur, rencana THR, zakat fitrah, dan tabungan tujuan dari rencana. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };
const ANAK = { id: 'k1', koleksi: 'kids', isi: { name: 'Adik', birth: '2022-05-01', sex: 'L' } };

async function mulai(page, { bahasa = 'id', lebar = 390 } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, isi }); }, { pengaturan: PENGATURAN, isi: [ANAK] });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'uang/tabungan');
  return log;
}
const pengaturan = (page) => page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan);
const goals = (page) => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'goals').map((r) => r.isi));

test('hitung mundur, zakat fitrah dari jumlah anggota dan anak, sisa THR, simpan, buat tabungan', async ({ page }) => {
  const log = await mulai(page);
  const c = page.locator('#lbCard');
  await expect(c.locator('#lbHari')).toHaveText('Idul Fitri 1448 H diperkirakan 10 Maret 2027, 75 hari lagi.');
  await expect(c.locator('#lbJiwa')).toHaveValue('3');
  await expect(c.locator('#lbTarif')).toHaveValue('50.000');
  await expect(c.locator('#lbOut')).toContainText('Zakat fitrah 3 jiwa');
  await expect(c.locator('#lbOut')).toContainText('Rp150.000');
  await c.locator('#lbThr').fill('5000000');
  await c.locator('#lbMudik').fill('2000000');
  await c.locator('#lbBaju').fill('1000000');
  await c.locator('#lbAngpau').fill('500000');
  await expect(c.locator('#lbOut')).toContainText('Total kebutuhan Lebaran');
  await expect(c.locator('#lbOut')).toContainText('Rp3.650.000');
  await expect(c.locator('#lbOut')).toContainText('Sisa THR untuk ditabung');
  await expect(c.locator('#lbOut')).toContainText('Rp1.350.000');
  await c.locator('#lbForm button').click();
  await expect.poll(async () => (await pengaturan(page)).lebaran).toMatchObject({ thr: 5000000, jiwa: 3, tarif: 50000, mudik: 2000000, baju: 1000000, angpau: 500000 });
  await c.locator('#lbGoal').click();
  await expect.poll(async () => (await goals(page)).length).toBe(1);
  expect((await goals(page))[0]).toMatchObject({ name: 'Lebaran 2027', target: 3650000, date: '2027-03-10' });
  await expect(c.locator('#lbGoal')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(log.konsol).toEqual([]);
});

test('THR kurang ditandai', async ({ page }) => {
  await mulai(page);
  await page.locator('#lbThr').fill('1000000');
  await page.locator('#lbMudik').fill('2000000');
  await expect(page.locator('#lbOut')).toContainText('THR kurang');
  await expect(page.locator('#lbOut')).toContainText('Rp1.150.000');
});

test('desktop 1366px dan versi Inggris', async ({ page }) => {
  await mulai(page, { bahasa: 'en', lebar: 1366 });
  await expect(page.locator('#lbCard h3')).toHaveText('Ready for Eid 2027');
  await expect(page.locator('#lbHari')).toHaveText('Eid al-Fitr 1448 H is expected on 10 March 2027, 75 days away.');
  await expect(page.locator('#lbOut')).toContainText('Zakat fitrah, 3 people');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
