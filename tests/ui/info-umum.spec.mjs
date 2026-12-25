import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Nisab dan libur nasional dari tabel info_umum, serta catatan zakat yang sudah dibayar. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };
const INFO = [
  { kunci: 'nisab_bulanan', nilai: { nilai: 8000000, tahun: 2027, sumber: 'SK Ketua BAZNAS No. 1 Tahun 2027', acuan: '85 g emas 14 karat' } },
  { kunci: 'libur', nilai: [['2026-12-25', 'Hari Raya Natal', 'L'], ['2026-12-28', 'Libur contoh tambahan', 'C']] },
];

async function mulai(page, { bahasa = 'id', lebar = 390, info = INFO, isi = [] } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, info, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, infoUmum: info, isi }); }, { pengaturan: PENGATURAN, info, isi });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const zakatTx = (page) => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx' && r.isi.zakat).map((r) => r.isi));

test('nisab dari info_umum dipakai di kalkulator dan catatan sumber', async ({ page }) => {
  const log = await mulai(page);
  await buka(page, 'uang/tabungan');
  await expect(page.locator('#zOptB')).toHaveText('BAZNAS 2027: Rp8.000.000 per bulan (85 g emas 14 karat)');
  await expect(page.locator('#zSumber')).toHaveText('Nisab BAZNAS 2027 ditetapkan lewat SK Ketua BAZNAS No. 1 Tahun 2027 dengan acuan 85 g emas 14 karat.');
  await page.locator('#zInc').fill('7800000');
  await expect(page.locator('#zOut')).toContainText('Belum mencapai nisab bulanan Rp8.000.000');
  await expect(page.locator('#zBayar')).toBeHidden();
  expect(log.konsol).toEqual([]);
});

test('libur dari info_umum muncul di agenda', async ({ page }) => {
  await mulai(page);
  await buka(page, 'agenda');
  await expect(page.locator('section[data-v="agenda"]')).toContainText('Libur contoh tambahan');
});

test('tanpa info_umum tetap memakai angka bawaan', async ({ page }) => {
  await mulai(page, { info: [] });
  await buka(page, 'uang/tabungan');
  await expect(page.locator('#zOptB')).toHaveText('BAZNAS 2026: Rp7.640.144 per bulan (85 g emas 14 karat)');
  await page.locator('#zInc').fill('8000000');
  await expect(page.locator('#zOut')).toContainText('Wajib zakat: Rp200.000');
});

test('catat zakat penghasilan dan zakat fitrah sudah dibayar, riwayat tahun ini', async ({ page }) => {
  await mulai(page, { info: [] });
  await buka(page, 'uang/tabungan');
  await page.locator('#zInc').fill('10000000');
  await page.locator('#zBayar').click();
  await expect.poll(async () => (await zakatTx(page)).length).toBe(1);
  expect((await zakatTx(page))[0]).toMatchObject({ type: 'out', amt: 250000, cat: 'Sedekah & zakat', zakat: 'penghasilan', note: 'Zakat penghasilan Desember 2026' });
  await expect(page.locator('#zRiwayat')).toHaveText('Zakat dibayar tahun 2026: Rp250.000 zakat penghasilan (1 kali).');
  await page.locator('#zBayar').click();
  await expect(page.locator('#askMsg')).toHaveText('Zakat penghasilan periode ini sudah pernah dicatat. Catat lagi?');
  await page.locator('#askDlg button[value="no"]').click();
  expect(await zakatTx(page)).toHaveLength(1);
  await page.locator('#lbFitrah').click();
  await expect.poll(async () => (await zakatTx(page)).length).toBe(2);
  await expect(page.locator('#zRiwayat')).toHaveText('Zakat dibayar tahun 2026: Rp250.000 zakat penghasilan (1 kali), Rp100.000 zakat fitrah.');
  await expect(page.locator('#lbFitrah')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('desktop 1366px dan versi Inggris', async ({ page }) => {
  await mulai(page, { bahasa: 'en', lebar: 1366 });
  await buka(page, 'uang/tabungan');
  await expect(page.locator('#zOptB')).toHaveText('BAZNAS 2027: Rp8.000.000 per month (85 g of 14-karat gold)');
  await expect(page.locator('#zSumber')).toHaveText('The BAZNAS 2027 nisab is set by BAZNAS Decree No. 1 of 2027 based on 85 g of 14-karat gold.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
