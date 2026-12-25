import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Catatan kondangan dan hajatan, serta THR asisten rumah tangga. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };
const ISI = [
  { id: 'k1', koleksi: 'tx', isi: { type: 'out', amt: 200000, cat: 'Kondangan & hajatan', date: '2026-10-04', who: 'Ayah', wal: 'w1', note: 'Pernikahan Pak Contoh', hajat: { nama: 'Pak Contoh', acara: 'Pernikahan' } } },
  { id: 'k2', koleksi: 'tx', isi: { type: 'in', amt: 150000, cat: 'Lainnya', date: '2025-06-01', who: 'Ibu', wal: 'w1', note: 'Khitanan Pak Contoh', hajat: { nama: 'Pak Contoh', acara: 'Khitanan' } } },
  { id: 'a1', koleksi: 'bills', isi: { name: 'Gaji Mbak Contoh', amt: 1800000, day: 1, cat: 'Bantuan rumah tangga', paid: [] } },
];

async function mulai(page, { bahasa = 'id', lebar = 390, pengaturan = PENGATURAN, isi = ISI } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, isi }); }, { pengaturan, isi });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const txBaru = (page) => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx' && !['k1', 'k2'].includes(r.id)).map((r) => r.isi));

test('ringkasan per keluarga: total beri dan terima', async ({ page }) => {
  const log = await mulai(page);
  await buka(page, 'uang/utang');
  const li = page.locator('#kdList li').first();
  await expect(li).toContainText('Pak Contoh');
  await expect(li).toContainText('Kita beri Rp200.000');
  await expect(li).toContainText('Kita terima Rp150.000');
  await expect(li).toContainText('Terakhir: Pernikahan');
  expect(log.konsol).toEqual([]);
});

test('catat memberi kondangan menjadi pengeluaran kategori Kondangan & hajatan', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang/utang');
  await page.locator('#kdJenis').selectOption('beri');
  await page.locator('#kdAcara').selectOption('Kelahiran');
  await page.locator('#kdNama').fill('Bu Contoh');
  await page.locator('#kdAmt').fill('100000');
  await page.locator('#kdKet').fill('ditambah kado');
  await page.locator('#kdForm button').click();
  await expect.poll(async () => (await txBaru(page)).length).toBe(1);
  expect((await txBaru(page))[0]).toMatchObject({ type: 'out', amt: 100000, cat: 'Kondangan & hajatan', date: '2026-12-14', note: 'Kelahiran Bu Contoh · ditambah kado', hajat: { nama: 'Bu Contoh', acara: 'Kelahiran', ket: 'ditambah kado' } });
  await expect(page.locator('#kdList li').first()).toContainText('Bu Contoh');
});

test('catat menerima menjadi pemasukan Lainnya; keluarga dengan kategori sendiri mendapat kategori baru', async ({ page }) => {
  await mulai(page, { pengaturan: { ...PENGATURAN, catsOut: ['Dapur & makan', 'Lainnya'] } });
  await buka(page, 'uang/utang');
  await page.locator('#kdJenis').selectOption('terima');
  await page.locator('#kdNama').fill('Pak Contoh');
  await page.locator('#kdAmt').fill('50000');
  await page.locator('#kdForm button').click();
  await expect.poll(async () => (await txBaru(page)).length).toBe(1);
  expect((await txBaru(page))[0]).toMatchObject({ type: 'in', cat: 'Lainnya', hajat: { nama: 'Pak Contoh' } });
  await expect(page.locator('#kdList li').first()).toContainText('Kita terima Rp200.000 (2 kali)');
  await page.locator('#kdJenis').selectOption('beri');
  await page.locator('#kdNama').fill('Bu Contoh');
  await page.locator('#kdAmt').fill('75000');
  await page.locator('#kdForm button').click();
  await expect.poll(() => page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan.catsOut)).toContain('Kondangan & hajatan');
});

test('THR ART dihitung dari tagihan Bantuan rumah tangga dan bisa dicatat', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang/tabungan');
  await expect(page.locator('#lbArt')).toContainText('Gaji Mbak Contoh');
  await expect(page.locator('#lbArt')).toContainText('Rp1.800.000');
  await page.locator('#lbThr').fill('8000000');
  await expect(page.locator('#lbOut')).toContainText('Total kebutuhan Lebaran');
  await page.locator('#lbArtBayar').click();
  await expect.poll(async () => (await txBaru(page)).length).toBe(1);
  expect((await txBaru(page))[0]).toMatchObject({ type: 'out', amt: 1800000, cat: 'Bantuan rumah tangga', thr: 'art', note: 'THR Gaji Mbak Contoh' });
  await expect(page.locator('#lbArtBayar')).toBeHidden();
});

test('tanpa ART tampil petunjuk; 1366px dan versi Inggris tanpa scroll samping', async ({ page }) => {
  await mulai(page, { bahasa: 'en', lebar: 1366, isi: ISI.slice(0, 2) });
  await buka(page, 'uang/tabungan');
  await expect(page.locator('#lbArt')).toContainText('Have a household helper?');
  await buka(page, 'uang/utang');
  await expect(page.locator('#kdSec h3')).toHaveText('Wedding gifts and celebrations');
  await expect(page.locator('#kdList li').first()).toContainText('We gave Rp200.000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
