import { test, expect } from '@playwright/test';
import { siapkan, buka, periksaLayar, teksData, LEBAR, BAHASA, TEMA } from './bantu.mjs';

// Pengeluaran per dompet di Uang > Anggaran. Semua angka di bawah karangan.
const DOMPET = [{ id: 'w1', name: 'BCA', bal: 0 }, { id: 'w2', name: 'GoPay', bal: 0 }, { id: 'w3', name: 'Tunai', bal: 0 }];
const HP = LEBAR.find((l) => l.nama === 'hp');

const CATATAN = (tgl, lalu) => [
  { id: 't1', type: 'in', amt: 9000000, cat: 'Gaji', wal: 'w1', date: tgl, who: 'Ayah', note: 'gaji contoh' },
  { id: 't2', type: 'out', amt: 1500000, cat: 'Dapur & makan', wal: 'w1', date: tgl, who: 'Ibu', note: 'pasar' },
  { id: 't3', type: 'out', amt: 500000, cat: 'Hiburan', wal: 'w1', date: tgl, who: 'Ayah', note: 'bioskop' },
  { id: 't4', type: 'out', amt: 1000000, cat: 'Transport & bensin', wal: 'w2', date: tgl, who: 'Ayah', note: 'bensin' },
  { id: 't5', type: 'tr', amt: 700000, cat: 'Pindah dana', wal: 'w1', wal2: 'w3', date: tgl, who: 'Ayah', note: 'tarik tunai' },
  { id: 't6', type: 'out', amt: 600000, cat: 'Dapur & makan', date: tgl, who: 'Ibu', note: 'tanpa dompet' },
  { id: 't7', type: 'out', amt: 400000, cat: 'Hiburan', wal: 'dihapus', date: tgl, who: 'Ibu', note: 'dompet lama' },
  { id: 't8', type: 'out', amt: 250000, cat: 'Hiburan', wal: 'w3', date: lalu, who: 'Ibu', note: 'bulan lalu' },
];

async function mulai(page, { l = HP, tema = 'light', bahasa = 'id', dompet = DOMPET, catatan = CATATAN } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  const log = await siapkan(page, { tema, bahasa });
  await page.addInitScript(({ dompet, isi }) => {
    const d = new Date(), p = (n) => String(n).padStart(2, '0'), f = (x) => x.getFullYear() + '-' + p(x.getMonth() + 1) + '-01';
    const kini = f(d), lalu = f(new Date(d.getFullYear(), d.getMonth() - 1, 1));
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: dompet },
      isi: isi.map(({ id, ...t }) => ({ id, koleksi: 'tx', isi: { ...t, date: t.date === 'KINI' ? kini : lalu } })),
    });
  }, { dompet, isi: catatan('KINI', 'LALU') });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'uang/anggaran');
  return log;
}
const angka = (t) => Number(t.replace(/\D/g, ''));

test('jumlah semua dompet sama dengan Keluar, pindah dana tidak dihitung, urut dari terbesar', async ({ page }) => {
  await mulai(page);
  const baris = page.locator('#walOut .walb');
  await expect(baris).toHaveCount(2); // Tunai hanya menerima pindah dana bulan ini
  await expect(baris.nth(0)).toContainText('BCA');
  await expect(baris.nth(0)).toContainText('Rp3.000.000');
  await expect(baris.nth(0)).toContainText('75%');
  await expect(baris.nth(1)).toContainText('GoPay');
  await expect(baris.nth(1)).toContainText('Rp1.000.000');
  await expect(baris.nth(1)).toContainText('25%');
  const total = (await page.locator('#walOut .walh>span:nth-child(2)').allTextContents()).reduce((a, t) => a + angka(t), 0);
  const keluar = angka(await page.locator('#mStats>div:nth-child(2) b').textContent());
  expect(total).toBe(keluar);
  await expect(page.locator('#walOut')).toContainText('2 catatan belum diberi dompet, jadi dihitung di BCA.');
});

test('rincian kategori terbuka lewat keyboard dan fokus tetap di dompetnya', async ({ page }) => {
  await mulai(page);
  const bca = page.locator('#walOut .walb').first();
  await expect(bca).toHaveAttribute('aria-expanded', 'false');
  await bca.focus();
  await page.keyboard.press('Enter');
  await expect(bca).toHaveAttribute('aria-expanded', 'true');
  await expect(bca).toBeFocused();
  await expect(page.locator('#wald0 .l')).toHaveText(['Dapur & makanRp2.100.000', 'HiburanRp900.000']);
  await page.keyboard.press('Enter');
  await expect(page.locator('#wald0')).toBeHidden();
});

test('lihat catatannya menyaring daftar, bisa dicari dan dihapus', async ({ page }) => {
  await mulai(page);
  await page.locator('#walOut .walb').first().click();
  await page.locator('#wald0 [data-waltx]').click();
  await expect(page).toHaveURL(/#uang\/catat$/);
  await expect(page.locator('#txWalF')).toBeInViewport();
  await expect(page.locator('#txWalF')).toContainText('Pengeluaran dari BCA');
  await expect(page.locator('#txList>li')).toHaveCount(4);
  const jumlah = (await page.locator('#txList .amt').allTextContents()).reduce((a, t) => a + angka(t), 0);
  expect(jumlah).toBe(3000000);
  await page.locator('#txQ').fill('bioskop');
  await expect(page.locator('#txList>li')).toHaveCount(1);
  await page.locator('#txQ').fill('bensin');
  await expect(page.locator('#txList')).toContainText('Tidak ada catatan yang cocok.');
  await page.locator('#txQ').fill('');
  await page.locator('#txWalFX').click();
  await expect(page.locator('#txWalF')).toBeHidden();
  await expect(page.locator('#txList>li')).toHaveCount(7);
});

test('catatan baru melepas saringan supaya langsung terlihat', async ({ page }) => {
  await mulai(page);
  await page.locator('#walOut .walb').nth(1).click();
  await page.locator('#wald1 [data-waltx]').click();
  await expect(page.locator('#txList>li')).toHaveCount(1);
  await page.locator('#txAmt').fill('12000');
  await page.locator('#txForm button.btn').click();
  await expect(page.locator('#txWalF')).toBeHidden();
  await expect(page.locator('#txList>li')).toHaveCount(8);
});

test('mengikuti bulan yang dibuka, dan bulan kosong diberi keterangan', async ({ page }) => {
  await mulai(page);
  await page.evaluate(() => document.querySelector('#mPrev').click());
  await expect(page.locator('#walOut .walb')).toHaveCount(1);
  await expect(page.locator('#walOut .walb')).toContainText('Tunai');
  await page.evaluate(() => document.querySelector('#mPrev').click());
  await expect(page.locator('#walOut')).toContainText('Belum ada pengeluaran pada bulan ini.');
});

test('tidak tampil kalau dompet kurang dari dua', async ({ page }) => {
  await mulai(page, { dompet: DOMPET.slice(0, 1) });
  await expect(page.locator('#walSec')).toBeHidden();
});

test('nama dompet ditampilkan sebagai teks, bukan HTML', async ({ page }) => {
  await mulai(page, { dompet: [{ id: 'w1', name: '<img src=x id=jahat>', bal: 0 }, ...DOMPET.slice(1)] });
  await expect(page.locator('#walOut .walb').first()).toContainText('<img src=x id=jahat>');
  await expect(page.locator('#jahat')).toHaveCount(0);
});

for (const l of LEBAR) for (const tema of TEMA) for (const bahasa of BAHASA) {
  test(`tampilan ${l.nama} ${tema} ${bahasa}`, async ({ page }) => {
    const log = await mulai(page, { l, tema, bahasa });
    await page.locator('#walOut .walb').first().click();
    const data = await teksData(page);
    const sisa = [await periksaLayar(page, { bahasa, label: 'anggaran', data, akar: '#walSec' })];
    for (const b of await page.locator('#walOut button:visible').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
    if (process.env.FOTO) { await page.locator('#walSec').scrollIntoViewIfNeeded(); await page.locator('#walSec').screenshot({ path: `${process.env.FOTO}/dompet-${l.nama}-${tema}-${bahasa}.png` }); await page.evaluate(() => document.querySelector('#walSec').scrollIntoView({ block: 'center' })); await page.screenshot({ path: `${process.env.FOTO}/layar-${l.nama}-${tema}-${bahasa}.png` }); }
    await page.locator('#wald0 [data-waltx]').click();
    await expect(page.locator('#txWalFX')).toBeFocused();
    expect((await page.locator('#txWalFX').boundingBox()).height).toBeGreaterThanOrEqual(44);
    sisa.push(await periksaLayar(page, { bahasa, label: 'saringan', data, akar: '#txWalF' }));
    if (process.env.FOTO) await page.screenshot({ path: `${process.env.FOTO}/saring-${l.nama}-${tema}-${bahasa}.png` });
    for (const h of sisa) { expect(h.overflow, h.label).toBeNull(); expect(h.sisa, h.label).toEqual([]); }
    expect(log.konsol).toEqual([]);
    expect(log.supabase).toEqual([]);
  });
}
