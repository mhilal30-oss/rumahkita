// Jatuh tempo tagihan mengikuti periode gajian. Semua data di sini contoh.
import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// 25 Des 2026 Natal, 24 Des cuti bersama: gajian tanggal 25 maju ke Rabu 23 Des. Periode berjalan 23 Des 2026 - 24 Jan 2027.
async function mulai(page, set) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00+07:00'));
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.addInitScript((set) => {
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', payday: 25, payMove: 'maju', ...set },
      isi: [
        { id: 'b9', koleksi: 'bills', isi: { name: 'Langganan Video', amt: 50000, day: 9, cat: 'Listrik (PLN)', paid: [] } },
        { id: 'b21', koleksi: 'bills', isi: { name: 'Cicilan Motor', amt: 900000, day: 21, cat: 'Listrik (PLN)', paid: ['2026-12'] } },
        { id: 'b25', koleksi: 'bills', isi: { name: 'Kartu Kredit', amt: 700000, day: 25, cat: 'Listrik (PLN)', paid: [] } },
      ],
    });
  }, set);
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
}
const baris = (page, nama) => page.locator('#bList li', { hasText: nama });

test('periode gajian: tagihan sebelum tanggal gajian jatuh di bulan berikutnya, tidak telat', async ({ page }) => {
  await mulai(page, { perMode: 'gaji' });
  await buka(page, 'tagihan');
  await expect(page.locator('#bList')).not.toContainText('Telat');
  await expect(baris(page, 'Langganan Video')).toContainText('Tgl 9');
  // Lunas 21 Des milik periode lalu; di periode ini tagihan tanggal 21 jatuh 21 Jan dan belum lunas.
  await expect(baris(page, 'Cicilan Motor').locator('.chk')).not.toBeChecked();
  await expect(baris(page, 'Kartu Kredit')).toContainText('2 hari lagi');
  // Urutan mengikuti jatuh tempo: 25 Des, 9 Jan, 21 Jan.
  await expect(page.locator('#bList li .grow')).toContainText([/Kartu Kredit/, /Langganan Video/, /Cicilan Motor/]);
  // Centang lunas menyimpan bulan jatuh tempo (Januari), bukan bulan hari ini.
  await baris(page, 'Langganan Video').locator('.chk').check();
  await expect.poll(() => page.evaluate(() => window.__RK_MOCK.db.data.find((r) => r.id === 'b9').isi.paid)).toEqual(['2027-01']);
  const tx = await page.evaluate(() => window.__RK_MOCK.db.data.find((r) => r.koleksi === 'tx' && r.isi.bill === 'b9').isi);
  expect(tx.billKey).toBe('2027-01');
  // Batal lunas menghapus catatan pengeluarannya lagi.
  await baris(page, 'Langganan Video').locator('.chk').uncheck();
  await expect.poll(() => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx').length)).toBe(0);
});

test('bulan dihitung tanggal 1: tagihan tanggal 9 tetap telat di bulan kalender', async ({ page }) => {
  await mulai(page, { perMode: '1' });
  await buka(page, 'tagihan');
  await expect(baris(page, 'Langganan Video')).toContainText('Telat 14 hari');
});

test('ubah nominal tagihan yang sudah lunas ikut mengubah catatan pengeluarannya', async ({ page }) => {
  await mulai(page, { perMode: 'gaji' });
  await buka(page, 'tagihan');
  await baris(page, 'Kartu Kredit').locator('.chk').check();
  await expect.poll(() => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx').length)).toBe(1);
  await baris(page, 'Kartu Kredit').locator('button.x[data-edit]').click();
  await page.locator('#ef_amt').fill('650000');
  await page.locator('#editForm button[value="save"]').click();
  await expect.poll(() => page.evaluate(() => window.__RK_MOCK.db.data.find((r) => r.koleksi === 'tx').isi.amt)).toBe(650000);
  await expect(page.locator('.toast')).toContainText('Catatan pengeluarannya ikut diubah');
  // Tagihan yang belum lunas: tidak ada catatan yang diubah.
  await baris(page, 'Langganan Video').locator('button.x[data-edit]').click();
  await page.locator('#ef_amt').fill('60000');
  await page.locator('#editForm button[value="save"]').click();
  await expect.poll(() => page.evaluate(() => window.__RK_MOCK.db.data.find((r) => r.id === 'b9').isi.amt)).toBe(60000);
  expect(await page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx').length)).toBe(1);
});

// Cicilan mengikuti periode gajian yang sama dengan tagihan.
test('periode gajian: cicilan tanggal 5 dibayar 23 Des tercatat untuk Januari', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00+07:00'));
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.addInitScript(() => {
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', payday: 25, payMove: 'maju', perMode: 'gaji' },
      isi: [{ id: 'c1', koleksi: 'cicil', isi: { name: 'HP Contoh', amt: 450000, tenor: 12, done: 7, day: 5, paidM: ['2026-12'] } }],
    });
  });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'uang/utang');
  // Pembayaran Desember milik periode lalu; cicilan Januari belum dibayar.
  const tombol = page.locator('#ciList [data-cicil="c1"]');
  await expect(tombol).toBeEnabled();
  await expect(page.locator('#ciList')).toContainText('lunas Mei 2027');
  await tombol.click();
  await expect.poll(() => page.evaluate(() => window.__RK_MOCK.db.data.find((r) => r.id === 'c1').isi.paidM)).toEqual(['2026-12', '2027-01']);
  await expect(tombol).toBeDisabled();
  await expect(page.locator('#ciList')).toContainText('lunas Mei 2027');
});
