import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Bayar utang sebagian, pelunasan menggerakkan saldo, setoran tabungan dari saldo, dan ringkasan utang. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };
const ISI = [
  { id: 'd1', koleksi: 'debts', isi: { dir: 'owe', who: 'Kakak', amt: 1000000, due: '2026-12-30', settled: false } },
  { id: 'd2', koleksi: 'debts', isi: { dir: 'lend', who: 'Teman', amt: 300000, due: '', settled: false } },
  { id: 'c1', koleksi: 'cicil', isi: { name: 'Motor', amt: 900000, tenor: 12, done: 10, day: 5, paidM: [] } },
  { id: 'c2', koleksi: 'cicil', isi: { name: 'HP (paylater)', amt: 300000, tenor: 6, done: 4, day: 10, paidM: [] } },
  { id: 't1', koleksi: 'tx', isi: { type: 'in', amt: 8000000, cat: 'Gaji', date: '2026-11-25', who: 'Ayah' } },
  { id: 'g1', koleksi: 'goals', isi: { name: 'Dana darurat', target: 10000000, saved: 0, date: '' } },
];

async function mulai(page, { bahasa = 'id', lebar = 390, hash = 'uang/utang' } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, isi }); }, { pengaturan: PENGATURAN, isi: ISI });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, hash);
  return log;
}
const koleksi = (page, k) => page.evaluate((k) => window.__RK_MOCK.db.data.filter((r) => r.koleksi === k).map((r) => ({ id: r.id, ...r.isi })), k);

test('ringkasan utang: total, rincian, beban cicilan dibanding pemasukan', async ({ page }) => {
  const log = await mulai(page);
  const c = page.locator('#utRingkas');
  await expect(c).toBeVisible();
  // Motor 2x900rb + paylater 2x300rb + utang pribadi 1jt
  await expect(c.locator('.utTotal')).toHaveText('Rp3.400.000');
  await expect(c).toContainText('Cicilan dan KPR');
  await expect(c).toContainText('Paylater dan pinjol');
  await expect(c).toContainText('Utang pribadi');
  await expect(c.locator('.utPct')).toContainText('15% dari pemasukan Rp8.000.000');
  await expect(c.locator('.utPct .tag')).toHaveText('Aman');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(log.konsol).toEqual([]);
});

test('bayar utang sebagian lalu lunasi lewat centang, saldo ikut tercatat', async ({ page }) => {
  await mulai(page);
  const li = page.locator('#dList li', { hasText: 'Kakak' });
  await li.locator('.bayarUtang input').fill('400000');
  await li.locator('.bayarUtang button').click();
  await expect(page.locator('#dList li', { hasText: 'Kakak' })).toContainText('Sisa Rp600.000 dari Rp1.000.000');
  await expect(page.locator('#utRingkas .utTotal')).toHaveText('Rp3.000.000');
  let tx = (await koleksi(page, 'tx')).filter((t) => t.debt === 'd1');
  expect(tx).toHaveLength(1);
  expect(tx[0]).toMatchObject({ type: 'out', amt: 400000, cat: 'Kartu kredit & pinjaman' });
  await page.locator('#dList li', { hasText: 'Kakak' }).locator('.chk').check();
  await expect(page.locator('#askMsg')).toHaveText('Catat Rp600.000 keluar dari saldo sebagai pengeluaran?');
  await page.locator('#askOk').click();
  await expect.poll(async () => (await koleksi(page, 'debts')).find((d) => d.id === 'd1').settled).toBe(true);
  tx = (await koleksi(page, 'tx')).filter((t) => t.debt === 'd1');
  expect(tx.map((t) => t.amt)).toEqual([400000, 600000]);
});

test('piutang: lunasi saja tanpa mencatat, tutup dialog membatalkan centang', async ({ page }) => {
  await mulai(page);
  const chk = () => page.locator('#dList li', { hasText: 'Teman' }).locator('.chk');
  await chk().check();
  await expect(page.locator('#askMsg')).toHaveText('Catat Rp300.000 masuk ke saldo sebagai pemasukan?');
  await page.keyboard.press('Escape');
  await expect(chk()).not.toBeChecked();
  await chk().check();
  await page.locator('#askDlg button[value="no"]').click();
  await expect.poll(async () => (await koleksi(page, 'debts')).find((d) => d.id === 'd2').settled).toBe(true);
  expect((await koleksi(page, 'tx')).filter((t) => t.debt === 'd2')).toHaveLength(0);
  await expect(page.locator('#askDlg button[value="no"]')).toHaveText('Batal');
});

test('setoran tabungan mengurangi saldo, bisa juga tanpa saldo', async ({ page }) => {
  await mulai(page, { hash: 'uang/tabungan' });
  const f = page.locator('#gList form.setor');
  await f.locator('input[inputmode]').fill('500000');
  await f.locator('button').click();
  await expect.poll(async () => (await koleksi(page, 'goals'))[0].saved).toBe(500000);
  expect((await koleksi(page, 'tx')).filter((t) => t.goal === 'g1')).toEqual([expect.objectContaining({ type: 'out', amt: 500000, cat: 'Tabungan' })]);
  const f2 = page.locator('#gList form.setor');
  await f2.locator('.dariSaldo input').uncheck();
  await f2.locator('input[inputmode]').fill('100000');
  await f2.locator('button').click();
  await expect.poll(async () => (await koleksi(page, 'goals'))[0].saved).toBe(600000);
  expect((await koleksi(page, 'tx')).filter((t) => t.goal === 'g1')).toHaveLength(1);
});

test('desktop 1366px dan versi Inggris', async ({ page }) => {
  await mulai(page, { bahasa: 'en', lebar: 1366 });
  await expect(page.locator('#utRingkas h3')).toHaveText('Total family debt');
  await expect(page.locator('#utRingkas .utPct')).toContainText('15% of income Rp8.000.000');
  await expect(page.locator('#dList li', { hasText: 'Kakak' }).locator('.bayarUtang button')).toHaveText('Pay');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
