import { test, expect } from '@playwright/test';
import { siapkan, buka, LEBAR } from './bantu.mjs';

// Pencocokan nama dompet dari kalimat suara. Nama dompet dan angka di bawah karangan.
const DOMPET = [
  { id: 'w1', name: 'Bank Jago', bal: 0 },
  { id: 'w2', name: 'BCA', bal: 0 },
  { id: 'w3', name: 'BCA Syariah', bal: 0 },
  { id: 'w4', name: 'Uang Tunai', bal: 0 },
  { id: 'w5', name: 'GoPay', bal: 0 },
];
const HP = LEBAR.find((l) => l.nama === 'hp');

async function mulai(page) {
  await page.setViewportSize({ width: HP.w, height: HP.h });
  const log = await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.addInitScript((dompet) => {
    Object.assign(window.__RK_MOCK, { pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: dompet }, isi: [] });
  }, DOMPET);
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'uang/catat');
  return log;
}
const urai = (page, kalimat) => page.evaluate((k) => { const r = parseSay(k); return { type: r.type, amt: r.amt, wal: r.wal, wal2: r.wal2 }; }, kalimat);

const KASUS = [
  ['bensin 50 ribu pakai jago', { type: 'out', wal: 'w1' }],
  ['makan siang 30 ribu dari rekening jago', { type: 'out', wal: 'w1' }],
  ['parkir 5 ribu pakai bank jago', { type: 'out', wal: 'w1' }],
  ['belanja 100 ribu via qris bca', { type: 'out', wal: 'w2' }],
  ['jajan 15 ribu pakai bca', { type: 'out', wal: 'w2' }],
  ['pulsa 20 ribu pakai bca syariah', { type: 'out', wal: 'w3' }],
  ['infak 10 ribu dari syariah', { type: 'out', wal: 'w3' }],
  ['gaji 5 juta masuk bca', { type: 'in', wal: 'w2' }],
  ['top up gopay 50 ribu dari jago', { type: 'tr', wal: 'w1', wal2: 'w5' }],
  ['tarik tunai 200 ribu dari rekening jago', { type: 'tr', wal: 'w1', wal2: 'w4' }],
];

test('nama dompet dikenali dari sebagian namanya', async ({ page }) => {
  const log = await mulai(page);
  for (const [kalimat, harap] of KASUS) {
    const r = await urai(page, kalimat);
    expect.soft(r, kalimat).toMatchObject(harap);
  }
  expect(log.konsol).toEqual([]);
});

test('kata umum seperti bank atau dana tidak menebak dompet', async ({ page }) => {
  await mulai(page);
  expect((await urai(page, 'biaya admin bank 6500')).wal).toBeUndefined();
  expect((await urai(page, 'sumbangan dana sosial 20 ribu')).wal).toBeUndefined();
});

test('isian Catat ikut dompet yang disebut', async ({ page }) => {
  const log = await mulai(page);
  await page.evaluate(() => applySay('pulsa 20 ribu pakai syariah', false));
  await expect(page.locator('#txWal')).toHaveValue('w3');
  await expect(page.locator('#txSayInfo')).toContainText('BCA Syariah');
  expect(log.luar).toEqual([]);
});
