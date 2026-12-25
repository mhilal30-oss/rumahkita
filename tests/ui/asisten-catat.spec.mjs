import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Asisten menyiapkan formulir Catat lewat baris CATAT; pengguna yang menyimpan. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }, { id: 'w2', name: 'Bank Contoh' }] };
const ISI = [{ id: 't1', koleksi: 'tx', isi: { type: 'out', amt: 20000, cat: 'Transportasi', date: '2026-12-13', note: 'parkir contoh', wal: 'w1' } }];
const JAWAB = [
  'Siap, saya siapkan dua catatan.',
  'CATAT {"jenis":"out","jumlah":35000,"kategori":"Dapur & makan","tanggal":"2026-12-14","catatan":"sayur di pasar","dompet":"Bank Contoh"}',
  'CATAT {"jenis":"in","jumlah":150000,"kategori":"Tidak ada","tanggal":"2030-01-01","catatan":"jual barang bekas"}',
  'CATAT {"jenis":"out","jumlah":-5}',
  'CATAT bukan json',
].join('\n');

async function mulai(page, bahasa = 'id', lebar = 390) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi, jawab }) => {
    Object.assign(window.__RK_MOCK, { pengaturan, isi, asisten: (body) => { window.__RK_MOCK.promptAsisten = body.prompt; return { data: { text: jawab, sisa: 9 }, error: null }; } });
  }, { pengaturan: PENGATURAN, isi: ISI, jawab: JAWAB });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'asisten');
  await page.locator('#aiQ').fill('catat sayur 35 ribu pakai Bank Contoh dan jual barang bekas 150 ribu');
  await page.locator('#aiGo').click();
  return log;
}

test('usulan asisten tampil sebagai daftar, baris rusak dibuang, prompt berisi catatan terakhir', async ({ page }) => {
  const log = await mulai(page);
  await expect(page.locator('#aiOut')).toHaveText('Siap, saya siapkan dua catatan.');
  await expect(page.locator('#aiCatat li')).toHaveCount(2);
  await expect(page.locator('#aiCatat li').nth(0)).toContainText('Pengeluaran Rp35.000');
  await expect(page.locator('#aiCatat li').nth(1)).toContainText('Pemasukan Rp150.000');
  await expect(page.locator('#aiCatat li').nth(1)).toContainText('Lainnya');
  const p = await page.evaluate(() => window.__RK_MOCK.promptAsisten);
  expect(p).toContain('Catatan terakhir: 2026-12-13 keluar Rp20.000 Transportasi (parkir contoh)');
  expect(p).toContain('Kategori pengeluaran:');
  expect(p).toContain('Dompet: Tunai, Bank Contoh');
  expect(log.konsol).toEqual([]);
});

test('Isi formulir mengisi Catat tanpa menyimpan; tanggal masa depan jadi hari ini', async ({ page }) => {
  await mulai(page);
  const awal = await page.evaluate(() => window.__RK_MOCK.db.data.length);
  await page.locator('[data-ai-isi="0"]').click();
  await expect(page.locator('#txAmt')).toHaveValue('35.000');
  await expect(page.locator('#txCat')).toHaveValue('Dapur & makan');
  await expect(page.locator('#txNote')).toHaveValue('sayur di pasar');
  await expect(page.locator('#txWal')).toHaveValue('w2');
  await expect(page.locator('#txType .on')).toHaveAttribute('data-t', 'out');
  expect(await page.evaluate(() => window.__RK_MOCK.db.data.length)).toBe(awal);
  await buka(page, 'asisten');
  await page.locator('[data-ai-isi="1"]').click();
  await expect(page.locator('#txType .on')).toHaveAttribute('data-t', 'in');
  await expect(page.locator('#txAmt')).toHaveValue('150.000');
  await expect(page.locator('#txDate')).toHaveValue('2026-12-14');
  await page.locator('#txForm button.btn').click();
  await expect.poll(() => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx').length)).toBe(2);
});

test('versi Inggris dan lebar 1366px', async ({ page }) => {
  await mulai(page, 'en', 1366);
  await expect(page.locator('#aiCatat li').first()).toContainText('Fill in the form');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('prompt panjang: catatan dikurangi supaya tetap di bawah 8.000 karakter; pertanyaan terlalu panjang ditolak tanpa memanggil server', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: 390, height: 900 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  const isi = [];
  for (let i = 0; i < 60; i++) isi.push({ id: 'x' + i, koleksi: 'tx', isi: { type: 'out', amt: 1234567, cat: 'Dapur & makan', date: '2026-12-10', note: 'catatan contoh yang cukup panjang sekali untuk uji', wal: 'w1' } });
  await page.addInitScript(({ pengaturan, isi }) => {
    Object.assign(window.__RK_MOCK, { pengaturan, isi, asisten: (b) => { (window.__RK_MOCK.prompts ||= []).push(b.prompt); return { data: { text: 'ok', sisa: 9 }, error: null }; } });
  }, { pengaturan: PENGATURAN, isi });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'asisten');
  await page.locator('#aiQ').fill('tolong rangkum. ' + 'a'.repeat(3500));
  await page.locator('#aiGo').click();
  await expect(page.locator('#aiOut')).toHaveText('ok');
  const p = await page.evaluate(() => window.__RK_MOCK.prompts[0]);
  expect(p.length).toBeLessThanOrEqual(7800);
  expect((p.match(/Rp1\.234\.567 Dapur/g) || []).length).toBeLessThan(40);
  await page.waitForTimeout(3100);
  await page.locator('#aiQ').fill('b'.repeat(8000));
  await page.locator('#aiGo').click();
  await expect(page.locator('#aiOut')).toHaveText('Pertanyaannya terlalu panjang. Persingkat sedikit lalu coba lagi.');
  expect(await page.evaluate(() => window.__RK_MOCK.prompts.length)).toBe(1);
});
