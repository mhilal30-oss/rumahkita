import { test, expect } from '@playwright/test';
import { siapkan, LEBAR, BAHASA } from './bantu.mjs';

// Tampilan gaya m-banking: kartu saldo, dompet bergulir, amplop prioritas, menu bawah dengan tombol Catat, lembar bawah.
// Semua nama dan angka di bawah karangan.
const HP = LEBAR.find((l) => l.nama === 'hp');

async function mulai(page, { l = HP, bahasa = 'id', tema = 'light', anggaran = true, tambahan = {} } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  const log = await siapkan(page, { tema, bahasa });
  await page.addInitScript(([anggaran, tambahan]) => {
    const d = new Date(), p = (n) => String(n).padStart(2, '0'), hari = (n) => d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(n);
    const tx = (id, type, amt, cat, wal, who, note) => ({ id, koleksi: 'tx', isi: { type, amt, cat, wal, who, note, date: hari(1) } });
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, perMode: '1', members: 'Ayah, Ibu', openDate: hari(1), openIncl: false,
        wallets: [{ id: 'w1', name: 'Bank Contoh', bal: 2000000 }, { id: 'w2', name: 'Tunai', bal: 300000 }],
        budgets: anggaran ? { 'Dapur & makan': 1000000, 'Hiburan': 200000, 'Listrik (PLN)': 400000, 'Transport & bensin': 500000, 'Pendidikan': 600000 } : {}, ...tambahan },
      isi: [tx('a', 'out', 950000, 'Dapur & makan', 'w1', 'Ibu', 'pasar'), tx('b', 'out', 160000, 'Hiburan', 'w2', 'Ayah', 'nonton'),
        tx('c', 'out', 100000, 'Listrik (PLN)', 'w1', 'Ayah', 'token'), tx('d', 'out', 50000, 'Transport & bensin', 'w2', 'Ibu', 'parkir')],
    });
  }, [anggaran, tambahan]);
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}

for (const l of LEBAR) for (const b of BAHASA) {
  test(`${l.nama} ${b}: dompet bergulir, amplop paling banyak 4, tanpa scroll samping`, async ({ page }) => {
    const log = await mulai(page, { l, bahasa: b });
    await expect(page.locator('#hWal')).toBeVisible();
    await expect(page.locator('#hWal .wc:not(.add)')).toHaveCount(2);
    await expect(page.locator('#hWal .wc.add')).toBeVisible();
    await expect(page.locator('#hWal .wc').first()).toContainText('Rp950.000');
    // Amplop: 4 teratas urut dari yang paling dekat batas, warna mengikuti ambang 75% dan 90%
    const env = page.locator('#hEnv .envp');
    await expect(env).toHaveCount(4);
    await expect(env.nth(0)).toContainText(b === 'en' ? 'Food and groceries' : 'Dapur & makan');
    await expect(env.nth(1).locator('.tag')).toHaveText(b === 'en' ? 'Almost used up' : 'Hampir habis');
    await expect(env.nth(2).locator('.tag')).toHaveText(b === 'en' ? 'On track' : 'Aman');
    await expect(env.nth(0).locator('.tag')).toHaveText(b === 'en' ? 'Almost used up' : 'Hampir habis');
    await expect(page.locator('#hEnv .envall')).toHaveAttribute('href', '#uang/anggaran');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(l.w);
    expect(log.konsol).toEqual([]);
  });
}

test('sembunyikan saldo menutupi angka dan diingat di HP ini', async ({ page }) => {
  await mulai(page);
  const eye = page.locator('#heroEye');
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  await eye.click();
  await expect(eye).toHaveAttribute('aria-pressed', 'true');
  for (const sel of ['#heroBal', '#hIn', '#hOut', '#hWal .wc b[data-priv]']) await expect(page.locator(sel).first(), sel).toHaveText('Rp •••••');
  await page.reload();
  await expect(page.locator('#gate')).toBeHidden();
  await expect(page.locator('#heroEye')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#heroEye').click();
  await expect(page.locator('#heroBal')).not.toHaveText('Rp •••••');
});

test('menu bawah: Catat di tengah membuka lembar, formulir di lembar menyimpan lalu kembali ke tempatnya', async ({ page }) => {
  const log = await mulai(page);
  const isi = await page.locator('#bnav > :visible').allTextContents();
  expect(isi.map((t) => t.trim())).toEqual(['Beranda', 'Uang', 'Catat', 'Tagihan', 'Lainnya']);
  for (const a of await page.locator('#bnav > :visible').all()) expect((await a.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.locator('#catatBtn').click();
  // Langsung ke formulir: tanpa langkah memilih cara
  await expect(page.locator('#formDlg #txForm')).toBeVisible();
  await expect(page.locator('#txAmt')).toBeFocused();
  await expect(page.locator('#txType [data-t="out"]')).toHaveClass(/on/);
  // Tombol cepat menambah nominal dengan pemisah ribuan
  await page.locator('#formDlg [data-plus="50000"]').click();
  await page.locator('#formDlg [data-plus="100000"]').click();
  await page.locator('#formDlg [data-plus="10000"]').click();
  await expect(page.locator('#txAmt')).toHaveValue('160.000');
  await page.locator('#txForm button.btn').click();
  await expect(page.locator('#formDlg')).toBeHidden();
  await expect(page.locator('section[data-v="uang"] #txForm')).toHaveCount(1);
  await expect(page.locator('#toast')).toContainText('Tersimpan');
  expect(log.konsol).toEqual([]);
});

test('Pindah dana dipilih di formulir Catat, dan Catat berikutnya kembali ke Pengeluaran', async ({ page }) => {
  await mulai(page);
  await page.locator('#catatBtn').click();
  await page.locator('#formDlg #txType [data-t="tr"]').click();
  await expect(page.locator('#txType [data-t="tr"]')).toHaveClass(/on/);
  await expect(page.locator('#txWal2L')).toBeVisible();
  await page.locator('#formClose').click();
  await expect(page.locator('section[data-v="uang"] #txForm')).toHaveCount(1);
  await page.locator('#catatBtn').click();
  await expect(page.locator('#txType [data-t="out"]')).toHaveClass(/on/);
});

test('Lainnya berisi Agenda, Belanja, Anak, Sehat, Rumah, Asisten', async ({ page }) => {
  await mulai(page);
  await page.locator('#moreBtn').click();
  expect((await page.locator('#moreList a').allTextContents()).map((t) => t.trim())).toEqual(['Agenda', 'Belanja', 'Anak', 'Sehat', 'Rumah', 'Asisten']);
  await page.locator('#moreList a[href="#agenda"]').click();
  await expect(page.locator('#moreBtn')).toHaveAttribute('aria-current', '');
});

for (const [hal, tombol, isian, judul] of [['agenda', '#eAddBtn', '#eTitle', 'Tambah acara'], ['anak', '#kAddBtn', '#kName', 'Tambah anak']]) {
  test(`${hal}: tambah lewat lembar bawah di HP, formulir disembunyikan dari halaman`, async ({ page }) => {
    const log = await mulai(page);
    await page.goto('./#' + hal);
    await expect(page.locator(tombol)).toBeVisible();
    await expect(page.locator(`section[data-v="${hal}"] .lembarcard`)).toBeHidden();
    await page.locator(tombol).click();
    await expect(page.locator('#formDlg')).toBeVisible();
    await expect(page.locator('#formT')).toHaveText(judul);
    await expect(page.locator(isian)).toBeFocused();
    await page.locator('#formClose').click();
    await expect(page.locator('#formDlg')).toBeHidden();
    await expect(page.locator(`section[data-v="${hal}"] .lembarcard`)).toBeAttached();
    expect(log.konsol).toEqual([]);
  });
}

test('menu bawah: Agenda menggantikan Tagihan bila menu Tagihan dimatikan', async ({ page }) => {
  await mulai(page, { tambahan: { menuOff: ['tagihan'] } });
  const isi = await page.locator('#bnav > :visible').allTextContents();
  expect(isi.map((t) => t.trim())).toEqual(['Beranda', 'Uang', 'Catat', 'Agenda', 'Lainnya']);
});

test('tagihan ditambah lewat lembar bawah di HP', async ({ page }) => {
  await mulai(page);
  await page.goto('./#tagihan');
  await page.locator('#bAddBtn').click();
  await expect(page.locator('#formDlg #bForm')).toBeVisible();
  await page.locator('#bName').fill('Air contoh');
  await page.locator('#formDlg [data-plus="100000"]').click();
  await expect(page.locator('#bAmt')).toHaveValue('100.000');
  await page.locator('#bForm button.btn').click();
  await expect(page.locator('#formDlg')).toBeHidden();
  await expect(page.locator('#bList')).toContainText('Air contoh');
});

test('badge pencatat di daftar catatan dan kartu pasangan di Beranda', async ({ page }) => {
  await mulai(page);
  await expect(page.locator('#hSync .avs i')).toHaveCount(2);
  await expect(page.locator('#hSync')).toContainText('Tersinkron: Ayah, Ibu');
  await page.goto('./#uang/catat');
  await expect(page.locator('#txList .whob').first()).toBeVisible();
  expect((await page.locator('#txList .whob').allTextContents()).sort()).toEqual(['Ayah', 'Ayah', 'Ibu', 'Ibu']);
  // Setelah mencatat sebagai Ayah di HP ini, pasangan disebut namanya
  await page.locator('#txWho').selectOption('Ayah');
  await page.locator('#txAmt').fill('12000');
  await page.locator('#txForm button.btn').click();
  await page.goto('./#beranda');
  await expect(page.locator('#hSync')).toContainText('Tersinkron dengan Ibu');
});

test('tanpa batas amplop, Beranda mengajak mengatur amplop', async ({ page }) => {
  await mulai(page, { anggaran: false });
  await expect(page.locator('#hEnv .envp')).toHaveCount(0);
  await expect(page.locator('#hEnv [data-open="set:Bud"]')).toBeVisible();
});
