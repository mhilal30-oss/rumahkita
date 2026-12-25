import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Contoh tujuan tabungan: dana darurat, qurban, haji, umrah, pendidikan anak, emas. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };
const ISI = [
  { id: 'k1', koleksi: 'kids', isi: { name: 'Adik', birth: '2022-05-01', sex: 'L' } },
  { id: 't1', koleksi: 'tx', isi: { type: 'out', amt: 4200000, cat: 'Dapur & makan', date: '2026-11-25', who: 'Ibu' } },
];

async function mulai(page, { bahasa = 'id', lebar = 390 } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, isi }); }, { pengaturan: PENGATURAN, isi: ISI });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'uang/tabungan');
  return log;
}
const goals = (page) => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'goals').map((r) => r.isi));
const tpl = (page, k) => page.locator(`#gTpl [data-gt="${k}"]`);

test('contoh mengisi form: dana darurat dari pengeluaran, qurban, pendidikan anak', async ({ page }) => {
  const log = await mulai(page);
  await tpl(page, 'darurat').click();
  await expect(page.locator('#gName')).toHaveValue('Dana darurat');
  await expect(page.locator('#gTarget')).toHaveValue('25.200.000');
  await expect(page.locator('#gHint')).toContainText('6 kali pengeluaran sebulan (Rp4.200.000)');
  await tpl(page, 'qurban').click();
  await expect(page.locator('#gTarget')).toHaveValue('3.000.000');
  await expect(page.locator('#gDate')).toHaveValue('2027-05-17');
  await tpl(page, 'didik').click();
  await expect(page.locator('#gName')).toHaveValue('Dana pendidikan Adik');
  await expect(page.locator('#gDate')).toHaveValue('2029-07-01');
  await page.locator('#gTarget').fill('15000000');
  await page.locator('#gForm button.btn').click();
  await expect.poll(async () => (await goals(page)).length).toBe(1);
  expect((await goals(page))[0]).toMatchObject({ name: 'Dana pendidikan Adik', target: 15000000, date: '2029-07-01' });
  await expect(page.locator('#gHint')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(log.konsol).toEqual([]);
});

test('haji menyimpan nomor porsi dan tahun berangkat', async ({ page }) => {
  await mulai(page);
  await tpl(page, 'haji').click();
  await expect(page.locator('#gTarget')).toHaveValue('25.000.000');
  await page.locator('#gPorsi').fill('1234567890');
  await page.locator('#gBerangkat').fill('2048');
  await page.locator('#gForm button.btn').click();
  await expect.poll(async () => (await goals(page)).length).toBe(1);
  expect((await goals(page))[0]).toMatchObject({ name: 'Setoran awal haji', porsi: '1234567890', berangkat: 2048 });
  await expect(page.locator('#gList .gInfo')).toHaveText('Nomor porsi 1234567890 · Perkiraan berangkat 2048');
  await expect(page.locator('#gPorsi')).toBeHidden();
});

test('emas: gram dan harga per gram menghitung target, daftar menampilkan setara gram', async ({ page }) => {
  await mulai(page);
  await tpl(page, 'emas').click();
  await page.locator('#gGram').fill('10');
  await page.locator('#gHarga').fill('1500000');
  await expect(page.locator('#gTarget')).toHaveValue('15.000.000');
  await expect(page.locator('#gName')).toHaveValue('Emas 10 gram');
  await page.locator('#gForm button.btn').click();
  await expect.poll(async () => (await goals(page)).length).toBe(1);
  expect((await goals(page))[0]).toMatchObject({ gram: 10, hargaGram: 1500000, target: 15000000 });
  const f = page.locator('#gList form.setor');
  await f.locator('input[inputmode]').fill('3000000');
  await f.locator('button').click();
  await expect(page.locator('#gList .gInfo')).toHaveText('Setara 2 dari 10 gram, harga Rp1.500.000/gram');
});

test('desktop 1366px dan versi Inggris', async ({ page }) => {
  await mulai(page, { bahasa: 'en', lebar: 1366 });
  await expect(tpl(page, 'haji')).toHaveText('Hajj');
  await tpl(page, 'darurat').click();
  await expect(page.locator('#gHint')).toContainText('Target is 6 times monthly spending (Rp4.200.000)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
