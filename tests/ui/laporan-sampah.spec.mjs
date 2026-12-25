import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { siapkan, buka } from './bantu.mjs';

// Laporan bulanan Excel dan PDF, serta tempat sampah 30 hari. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }], budgets: { 'Dapur & makan': 2000000 } };
const HARI = 864e5;
const ISI = [
  { id: 't1', koleksi: 'tx', isi: { type: 'in', amt: 8000000, cat: 'Gaji', date: '2026-12-01', who: 'Ayah', wal: 'w1' } },
  { id: 't2', koleksi: 'tx', isi: { type: 'out', amt: 750000, cat: 'Dapur & makan', date: '2026-12-05', who: 'Ibu', wal: 'w1', note: 'belanja pasar' } },
  { id: 'b1', koleksi: 'bills', isi: { name: 'Listrik', amt: 500000, day: 20, cat: 'Listrik (PLN)', paid: [] } },
];

async function mulai(page, { bahasa = 'id', lebar = 390, isi = ISI } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, isi }); }, { pengaturan: PENGATURAN, isi });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const baris = (page, k, id) => page.evaluate(([k, id]) => (window.__RK_MOCK.db.data.find((r) => r.koleksi === k && r.id === id) || {}).isi, [k, id]);

test('laporan Excel: file xlsx dengan ringkasan, amplop, anggota, dan catatan', async ({ page }) => {
  const log = await mulai(page);
  await buka(page, 'uang');
  await page.locator('#bagiBtn').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#lapXlsx').click()]);
  expect(dl.suggestedFilename()).toBe('rumahkita-laporan-2026-12.xlsx');
  const buf = fs.readFileSync(await dl.path());
  expect(buf.subarray(0, 2).toString()).toBe('PK');
  const teks = buf.toString('utf8');
  for (const s of ['Ringkasan', 'Per amplop', 'Per anggota', 'Laporan Keluarga Contoh', 'Pemasukan', '<v>8000000</v>', '<v>7250000</v>', 'Dapur &amp; makan', '<v>1250000</v>', 'belanja pasar', 'Ibu']) expect(teks).toContain(s);
  expect(log.konsol).toEqual([]);
});

test('laporan PDF: halaman cetak berisi laporan lalu memanggil print', async ({ page }) => {
  await mulai(page);
  await page.evaluate(() => { window.__dicetak = 0; window.print = () => { window.__dicetak++; }; });
  await buka(page, 'uang');
  await page.locator('#bagiBtn').click();
  await page.locator('#lapPdf').click();
  await expect.poll(() => page.evaluate(() => window.__dicetak)).toBe(1);
  const c = page.locator('#cetak');
  await expect(c.locator('h1')).toHaveText('Laporan Keluarga Contoh · Desember 2026');
  await expect(c).toContainText('Rp7.250.000');
  await expect(c).toContainText('belanja pasar');
});

test('hapus masuk tempat sampah, bisa dikembalikan, dan hapus permanen', async ({ page }) => {
  await mulai(page);
  await buka(page, 'tagihan');
  await page.locator('#bList [data-edit="bills:b1"]').click();
  await page.locator('#editDlg button[value="del"]').click();
  await expect(page.locator('[data-edit="bills:b1"]')).toHaveCount(0);
  await expect.poll(async () => (await baris(page, 'bills', 'b1'))?._hapus, { timeout: 10000 }).toBeGreaterThan(0);
  await expect(page.locator('[data-edit="bills:b1"]')).toHaveCount(0);
  await page.locator('#openSet').click();
  await page.locator('#sampahSec summary').click();
  const li = page.locator('#sampahList li', { hasText: 'Listrik' });
  await expect(li).toContainText('Terhapus permanen 30 hari lagi');
  await li.locator('[data-sbk]').click();
  await expect.poll(async () => (await baris(page, 'bills', 'b1'))?._hapus).toBeUndefined();
  await expect(page.locator('#sampahList')).toContainText('Tempat sampah kosong.');
  await page.locator('#setDlg').evaluate((d) => d.close());
  await expect(page.locator('[data-edit="bills:b1"]')).toHaveCount(1);
  // hapus lagi lalu hapus permanen
  await page.locator('#bList [data-edit="bills:b1"]').click();
  await page.locator('#editDlg button[value="del"]').click();
  await expect.poll(async () => (await baris(page, 'bills', 'b1'))?._hapus, { timeout: 10000 }).toBeGreaterThan(0);
  await page.locator('#openSet').click();
  await page.locator('#sampahSec summary').click();
  await page.locator('#sampahList li', { hasText: 'Listrik' }).locator('[data-sbh]').click();
  await page.locator('#askOk').click();
  await expect.poll(() => baris(page, 'bills', 'b1')).toBeUndefined();
});

test('catatan di tempat sampah lebih dari 30 hari dihapus permanen saat dibuka', async ({ page }) => {
  const lama = new Date('2026-12-14T10:00:00+07:00').getTime() - 31 * HARI, baru = new Date('2026-12-14T10:00:00+07:00').getTime() - 2 * HARI;
  const isi = [...ISI, { id: 'x1', koleksi: 'debts', isi: { dir: 'owe', who: 'Lama', amt: 1, settled: false, _hapus: lama } }, { id: 'x2', koleksi: 'debts', isi: { dir: 'owe', who: 'Baru', amt: 1, settled: false, _hapus: baru } }];
  await mulai(page, { isi });
  await expect.poll(() => baris(page, 'debts', 'x1')).toBeUndefined();
  expect(await baris(page, 'debts', 'x2')).toBeTruthy();
  await buka(page, 'uang/utang');
  await expect(page.locator('#dList')).not.toContainText('Baru');
  await page.locator('#openSet').click();
  await page.locator('#sampahSec summary').click();
  await expect(page.locator('#sampahList li', { hasText: 'Baru' })).toContainText('28 hari lagi');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('desktop 1366px dan versi Inggris', async ({ page }) => {
  const isi = [...ISI, { id: 'x2', koleksi: 'debts', isi: { dir: 'owe', who: 'Baru', amt: 1, settled: false, _hapus: new Date('2026-12-14T10:00:00+07:00').getTime() - 2 * HARI } }];
  await mulai(page, { bahasa: 'en', lebar: 1366, isi });
  await page.locator('#openSet').click();
  await page.locator('#sampahSec summary').click();
  await expect(page.locator('#sampahSec summary')).toContainText('Trash');
  await expect(page.locator('#sampahList li').first()).toContainText('Deleted permanently in 28 days');
  await page.locator('#setDlg').evaluate((d) => d.close());
  await buka(page, 'uang');
  await page.locator('#bagiBtn').click();
  await expect(page.locator('#lapXlsx')).toHaveText("This month's report (Excel)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
