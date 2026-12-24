import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Temuan pemilik: tagihan Listrik Rp500.000 jatuh tempo tgl 25, sudah dibayar dan dicatat manual tgl 24.
// Menandai lunas tidak boleh mencatat pengeluaran kedua. Semua data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };
const TAGIHAN = { id: 'b1', koleksi: 'bills', isi: { name: 'Listrik', amt: 500000, day: 25, cat: 'Listrik & air' } };
const MANUAL = { id: 't1', koleksi: 'tx', isi: { type: 'out', amt: 500000, cat: 'Listrik & air', date: '2026-12-24', who: 'Ayah', note: 'Token listrik', wal: 'w1' } };

async function mulai(page, isi, bahasa = 'id') {
  await page.clock.setFixedTime(new Date('2026-12-24T19:00:00+07:00'));
  await page.setViewportSize({ width: 390, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, isi }); }, { pengaturan: PENGATURAN, isi });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const tx = (page) => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx').map((r) => ({ id: r.id, ...r.isi })));
const bill = (page) => page.evaluate(() => window.__RK_MOCK.db.data.find((r) => r.id === 'b1').isi);

test('catatan manual dikenali, centang lunas memakai catatan itu dan tidak mencatat dua kali', async ({ page }) => {
  const log = await mulai(page, [TAGIHAN, MANUAL]);
  await buka(page, 'tagihan');
  const li = page.locator('section[data-v="tagihan"] li:has([data-pay="b1"])');
  await expect(li).toContainText('Sudah ada catatan Rp500.000 tgl 24 Des');
  await li.locator('[data-pay="b1"]').click();
  await expect(page.locator('#askMsg')).toContainText('Pakai catatan itu sebagai pembayaran Listrik');
  await page.locator('#askOk').click();
  await expect.poll(async () => (await bill(page)).paid || []).toContain('2026-12');
  const t = await tx(page);
  expect(t).toHaveLength(1);
  expect(t[0]).toMatchObject({ id: 't1', amt: 500000, bill: 'b1', billKey: '2026-12', billLink: true });
  await expect(li.locator('[data-pay="b1"]')).toBeChecked();
  await expect(li).not.toContainText('Sudah ada catatan');

  // Batalkan tanda lunas: catatan milik pengguna tetap ada, hanya tautannya dilepas.
  await li.locator('[data-pay="b1"]').click();
  await expect.poll(async () => (await bill(page)).paid || []).not.toContain('2026-12');
  const t2 = await tx(page);
  expect(t2).toHaveLength(1);
  expect(t2[0].bill).toBeUndefined();
  expect(t2[0].note).toBe('Token listrik');
  expect(log.konsol).toEqual([]);
});

test('batal di dialog: tagihan tetap belum lunas dan tidak ada catatan baru', async ({ page }) => {
  await mulai(page, [TAGIHAN, MANUAL]);
  await buka(page, 'tagihan');
  await page.locator('section[data-v="tagihan"] [data-pay="b1"]').click();
  await page.locator('#askDlg button[value="no"]').click();
  await expect(page.locator('section[data-v="tagihan"] [data-pay="b1"]')).not.toBeChecked();
  expect(await tx(page)).toHaveLength(1);
  expect((await bill(page)).paid || []).not.toContain('2026-12');
});

test('Perlu tindakan menyebut catatan yang sudah ada', async ({ page }) => {
  await mulai(page, [TAGIHAN, MANUAL]);
  await expect(page.locator('#act')).toContainText('sudah ada catatan tgl 24 Des');
});

test('tanpa catatan manual: tetap dicatat sekali seperti biasa', async ({ page }) => {
  await mulai(page, [TAGIHAN]);
  await buka(page, 'tagihan');
  await page.locator('section[data-v="tagihan"] [data-pay="b1"]').click();
  await expect.poll(async () => (await tx(page)).length).toBe(1);
  expect((await tx(page))[0]).toMatchObject({ amt: 500000, bill: 'b1', note: 'Bayar Listrik' });
  await expect(page.locator('#askDlg')).not.toBeVisible();
});

test('catatan bulan lalu atau nominal dan nama berbeda tidak dianggap cocok', async ({ page }) => {
  await mulai(page, [TAGIHAN,
    { id: 't2', koleksi: 'tx', isi: { type: 'out', amt: 500000, cat: 'Listrik & air', date: '2026-11-24', who: 'Ayah', note: '' } },
    { id: 't3', koleksi: 'tx', isi: { type: 'out', amt: 75000, cat: 'Dapur & makan', date: '2026-12-20', who: 'Ibu', note: 'Sayur' } }]);
  await buka(page, 'tagihan');
  await expect(page.locator('section[data-v="tagihan"] li:has([data-pay="b1"])')).not.toContainText('Sudah ada catatan');
});

test('versi Inggris', async ({ page }) => {
  await mulai(page, [TAGIHAN, MANUAL], 'en');
  await buka(page, 'tagihan');
  await expect(page.locator('section[data-v="tagihan"] li:has([data-pay="b1"])')).toContainText(/Already recorded Rp500.000 on 24 Dec( 2026)?. Tick to use it./);
  await page.locator('section[data-v="tagihan"] [data-pay="b1"]').click();
  await expect(page.locator('#askMsg')).toContainText('Use it as the payment for Listrik');
  await expect(page.locator('#askOk')).toHaveText('Use that entry');
});
