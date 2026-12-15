import { test, expect } from '@playwright/test';
import { siapkan, buka, periksaLayar, teksData, LEBAR, BAHASA, TEMA } from './bantu.mjs';

// Filter jenis dan dompet di Uang > Catat. Semua angka di bawah karangan.
const DOMPET = [{ id: 'w1', name: 'BCA', bal: 0 }, { id: 'w2', name: 'GoPay', bal: 0 }, { id: 'w3', name: 'Tunai', bal: 0 }];
const HP = LEBAR.find((l) => l.nama === 'hp');

const CATATAN = [
  { id: 't1', type: 'in', amt: 9000000, cat: 'Gaji', wal: 'w1', date: 'KINI', who: 'Ayah', note: 'gaji contoh' },
  { id: 't2', type: 'out', amt: 1500000, cat: 'Dapur & makan', wal: 'w1', date: 'KINI', who: 'Ibu', note: 'pasar' },
  { id: 't3', type: 'out', amt: 500000, cat: 'Hiburan', wal: 'w1', date: 'KINI', who: 'Ayah', note: 'bioskop' },
  { id: 't4', type: 'out', amt: 1000000, cat: 'Transport & bensin', wal: 'w2', date: 'KINI', who: 'Ayah', note: 'bensin' },
  { id: 't5', type: 'tr', amt: 700000, cat: 'Pindah dana', wal: 'w1', wal2: 'w3', date: 'KINI', who: 'Ayah', note: 'tarik tunai' },
  { id: 't6', type: 'out', amt: 600000, cat: 'Dapur & makan', date: 'KINI', who: 'Ibu', note: 'tanpa dompet' },
  { id: 't7', type: 'out', amt: 400000, cat: 'Hiburan', wal: 'dihapus', date: 'KINI', who: 'Ibu', note: 'dompet lama' },
  { id: 't8', type: 'out', amt: 250000, cat: 'Hiburan', wal: 'w3', date: 'LALU', who: 'Ibu', note: 'bulan lalu' },
  { id: 't9', type: 'in', amt: 300000, cat: 'Bonus', wal: 'w2', date: 'LALU', who: 'Ibu', note: 'bonus lalu' },
];

async function mulai(page, { l = HP, tema = 'light', bahasa = 'id', dompet = DOMPET } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  const log = await siapkan(page, { tema, bahasa });
  await page.addInitScript(({ dompet, isi }) => {
    const d = new Date(), p = (n) => String(n).padStart(2, '0'), f = (x) => x.getFullYear() + '-' + p(x.getMonth() + 1) + '-01';
    const kini = f(d), lalu = f(new Date(d.getFullYear(), d.getMonth() - 1, 1));
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: dompet },
      isi: isi.map(({ id, ...t }) => ({ id, koleksi: 'tx', isi: { ...t, date: t.date === 'KINI' ? kini : lalu } })),
    });
  }, { dompet, isi: CATATAN });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'uang/catat');
  return log;
}
const angka = (t) => Number(t.replace(/\D/g, ''));
const jenis = (page, j) => page.locator(`#txJen button[data-j="${j}"]`).click();
const dompet = (page, nama) => page.locator('#txWalSel').selectOption({ label: nama });
const baris = (page) => page.locator('#txList>li');
const totalDaftar = async (page) => (await page.locator('#txList .amt').allTextContents()).reduce((a, t) => a + angka(t), 0);

test('awalnya Semua aktif, tanpa ringkasan saringan, semua catatan bulan ini tampil', async ({ page }) => {
  await mulai(page);
  await expect(page.locator('#txJen button[data-j=""]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#txWalF')).toBeHidden();
  await expect(baris(page)).toHaveCount(7);
  await expect(page.locator('#txWalSel option')).toHaveText(['Semua dompet', 'BCA', 'GoPay', 'Tunai']);
});

test('Pemasukan hanya menampilkan uang masuk, dengan jumlah dan total', async ({ page }) => {
  await mulai(page);
  await jenis(page, 'in');
  await expect(page.locator('#txJen button[data-j="in"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#txJen button[data-j=""]')).toHaveAttribute('aria-pressed', 'false');
  await expect(baris(page)).toHaveCount(1);
  await expect(baris(page).first()).toContainText('Gaji');
  await expect(page.locator('#txWalF')).toContainText('Semua pemasukan');
  await expect(page.locator('#txWalFC')).toContainText('1 catatan · Rp9.000.000');
});

test('Pengeluaran tanpa pindah dana, totalnya sama dengan Keluar bulan ini', async ({ page }) => {
  await mulai(page);
  await jenis(page, 'out');
  await expect(baris(page)).toHaveCount(5);
  await expect(page.locator('#txList')).not.toContainText('Pindah dana');
  const keluar = angka(await page.locator('#mStats>div:nth-child(2) b').textContent());
  expect(await totalDaftar(page)).toBe(keluar);
  await expect(page.locator('#txWalFC')).toContainText('5 catatan · Rp4.000.000');
});

test('Pengeluaran dari satu dompet, termasuk catatan tanpa dompet yang dihitung di dompet pertama', async ({ page }) => {
  await mulai(page);
  await jenis(page, 'out');
  await dompet(page, 'BCA');
  await expect(page.locator('#txWalF')).toContainText('Pengeluaran dari BCA');
  await expect(baris(page)).toHaveCount(4);
  expect(await totalDaftar(page)).toBe(3000000);
  await dompet(page, 'GoPay');
  await expect(baris(page)).toHaveCount(1);
  await expect(page.locator('#txWalFC')).toContainText('1 catatan · Rp1.000.000');
});

test('Semua + dompet ikut menampilkan pindah dana dari dan ke dompet itu', async ({ page }) => {
  await mulai(page);
  await dompet(page, 'Tunai');
  await expect(page.locator('#txWalF')).toContainText('Semua catatan Tunai');
  await expect(baris(page)).toHaveCount(1);
  await expect(baris(page).first()).toContainText('Pindah dana');
  await dompet(page, 'BCA');
  await expect(baris(page)).toHaveCount(6);
  await expect(page.locator('#txWalFC')).toHaveText(/^6 catatan · /);
});

test('hasil kosong diberi keterangan, dan saringan tetap saat pindah bulan', async ({ page }) => {
  await mulai(page);
  await jenis(page, 'in');
  await dompet(page, 'GoPay');
  await expect(page.locator('#txWalF')).toContainText('Pemasukan ke GoPay');
  await expect(page.locator('#txList')).toContainText('Tidak ada catatan yang cocok.');
  await page.locator('#mPrev').click();
  await expect(baris(page)).toHaveCount(1);
  await expect(baris(page).first()).toContainText('Bonus');
  await expect(page.locator('#txWalSel')).toHaveValue('w2');
});

test('bisa digabung dengan pencarian', async ({ page }) => {
  await mulai(page);
  await jenis(page, 'out');
  await page.locator('#txQ').fill('gaji');
  await expect(page.locator('#txList')).toContainText('Tidak ada catatan yang cocok.');
  await page.locator('#txQ').fill('hiburan');
  await expect(baris(page)).toHaveCount(3); // dua bulan ini, satu bulan lalu
});

test('Hapus saringan mengembalikan Semua dan Semua dompet', async ({ page }) => {
  await mulai(page);
  await jenis(page, 'out');
  await dompet(page, 'BCA');
  await page.locator('#txWalFX').click();
  await expect(page.locator('#txWalF')).toBeHidden();
  await expect(page.locator('#txJen button[data-j=""]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#txWalSel')).toHaveValue('');
  await expect(baris(page)).toHaveCount(7);
});

test('Lihat catatannya dari Anggaran memilih Pengeluaran + dompet itu', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang/anggaran');
  await page.locator('#walOut .walb').first().click();
  await page.locator('#wald0 [data-waltx]').click();
  await expect(page.locator('#txJen button[data-j="out"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#txWalSel')).toHaveValue('w1');
  await expect(baris(page)).toHaveCount(4);
});

test('pilihan dompet tidak tampil kalau dompet kurang dari dua, jenis tetap bisa disaring', async ({ page }) => {
  await mulai(page, { dompet: DOMPET.slice(0, 1) });
  await expect(page.locator('#txWalSelL')).toBeHidden();
  await jenis(page, 'out');
  await expect(baris(page)).toHaveCount(5);
});

test('nama dompet di pilihan dan ringkasan tampil sebagai teks', async ({ page }) => {
  await mulai(page, { dompet: [{ id: 'w1', name: '<img src=x id=jahat>', bal: 0 }, ...DOMPET.slice(1)] });
  await dompet(page, '<img src=x id=jahat>');
  await expect(page.locator('#txWalFN')).toHaveText('<img src=x id=jahat>');
  await expect(page.locator('#jahat')).toHaveCount(0);
});

test('bahasa Inggris: label dan ringkasan diterjemahkan', async ({ page }) => {
  await mulai(page, { bahasa: 'en' });
  await expect(page.locator('#txJen button')).toHaveText(['All', 'Income', 'Spending']);
  await jenis(page, 'out');
  await dompet(page, 'BCA');
  await expect(page.locator('#txWalF')).toContainText('Spending from BCA');
  await expect(page.locator('#txWalFC')).toContainText('4 records');
  await expect(page.locator('#txWalFX')).toHaveText('Clear filter');
});

for (const l of LEBAR) for (const tema of TEMA) for (const bahasa of BAHASA) {
  test(`tampilan ${l.nama} ${tema} ${bahasa}`, async ({ page }) => {
    const log = await mulai(page, { l, tema, bahasa });
    await jenis(page, 'out');
    await dompet(page, 'BCA');
    const data = await teksData(page);
    const sisa = [await periksaLayar(page, { bahasa, label: 'filter', data, akar: '#txFil' }), await periksaLayar(page, { bahasa, label: 'ringkasan', data, akar: '#txWalF' })];
    for (const b of await page.locator('#txFil button:visible, #txFil select:visible, #txWalFX').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
    if (process.env.FOTO) { await page.locator('#txFil').scrollIntoViewIfNeeded(); await page.evaluate(() => document.querySelector('#txFil').scrollIntoView({ block: 'start' })); await page.screenshot({ path: `${process.env.FOTO}/filter-${l.nama}-${tema}-${bahasa}.png` }); }
    for (const h of sisa) { expect(h.overflow, h.label).toBeNull(); expect(h.sisa, h.label).toEqual([]); }
    expect(log.konsol).toEqual([]);
    expect(log.supabase).toEqual([]);
  });
}
