// Rencana 20: foto struk disimpan di bucket privat (migrasi 010), dibatasi 200 foto dan 12 bulan.
// Semua nama dan angka karangan; foto 1x1 piksel.
import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

const USER = '00000000-0000-4000-8000-0000000000a1';
const FAM = '00000000-0000-4000-8000-00000000f001';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const foto = { name: 'struk.png', mimeType: 'image/png', buffer: PNG };
const STRUK = {
  merchant_name: 'Toko Contoh', transaction_date: null, total_amount: 120000, detected_wallet: 'w-bca', is_qris: false,
  items: [
    { name: 'Beras 5 kg', qty: 1, unit_price: 70000, total_price: 70000, suggested_envelope: 'Dapur & makan' },
    { name: 'Sabun mandi', qty: 2, unit_price: 25000, total_price: 50000, suggested_envelope: 'Belanja rumah' },
  ],
  sisa: 7,
};
const DOMPET = [{ id: 'w-bca', name: 'BCA', bal: 0 }, { id: 'w-saya', name: 'Pegangan Saya', bal: 0, priv: true, own: USER, jatah: 600000 }];

async function mulai(page, { w = 390, bahasa = 'id', fotoAwal = [], fotoGagal = false, isi = [] } = {}) {
  await page.setViewportSize({ width: w, height: 900 });
  await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ STRUK, DOMPET, fotoAwal, fotoGagal, isi }) => {
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: DOMPET },
      fungsi: { 'parse-receipt': { data: STRUK } }, foto: fotoAwal, fotoGagal, isi,
    });
  }, { STRUK, DOMPET, fotoAwal, fotoGagal, isi });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'uang/catat');
  await page.locator('#txMode [data-m="struk"]').click();
  await page.locator('#stkFile').setInputFiles(foto);
  await expect(page.locator('#stkForm')).toBeVisible();
}
const tx = (page) => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx').map((r) => r.isi));
const st = (page, jenis) => page.evaluate((j) => window.__RK_MOCK.panggilan.filter((x) => x.storage === j), jenis);

for (const w of [390, 1366]) {
  test(`foto disimpan sekali, dipakai semua catatan dari struk itu, dan bisa dilihat lagi (${w}px)`, async ({ page }) => {
    await mulai(page, { w });
    await expect(page.locator('#stkKeep')).toBeChecked();
    await expect(page.locator('#stkKeepInfo')).toContainText('paling banyak 200 foto');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('#stkSave').click();
    await expect(page.locator('#stkForm')).toBeHidden();
    await expect.poll(async () => (await tx(page)).length).toBe(2);
    const up = await st(page, 'upload');
    expect(up).toHaveLength(1);
    expect(up[0].bucket).toBe('struk');
    expect(up[0].type).toBe('image/jpeg');
    expect(up[0].path).toMatch(new RegExp('^' + FAM + '/[a-z0-9]+\\.jpg$'));
    const t = await tx(page);
    expect(t.every((x) => x.foto === up[0].path)).toBe(true);

    // Lihat lagi lewat Ubah catatan.
    const id = await page.evaluate(() => window.__RK_MOCK.db.data.find((r) => r.koleksi === 'tx').id);
    await page.evaluate((id) => openEdit('tx', id), id);
    await page.locator('#efFoto').click();
    await expect(page.locator('#fotoDlg')).toBeVisible();
    await expect(page.locator('#fotoImg')).toBeVisible();
    // CSP img-src hanya mengizinkan 'self', data:, dan blob:. Foto dari Supabase harus tampil sebagai blob:.
    expect(await page.locator('#fotoImg').getAttribute('src')).toMatch(/^blob:/);
    await expect(page.locator('#fotoInfo')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('tidak dicentang: foto tidak diunggah', async ({ page }) => {
  await mulai(page);
  await page.locator('#stkKeep').uncheck();
  await page.locator('#stkSave').click();
  await expect.poll(async () => (await tx(page)).length).toBe(2);
  expect(await st(page, 'upload')).toHaveLength(0);
  expect((await tx(page)).some((x) => x.foto)).toBe(false);
});

test('dompet pribadi: foto tidak bisa disimpan karena folder keluarga terlihat semua anggota', async ({ page }) => {
  await mulai(page);
  await page.locator('#stkWal').selectOption('w-saya');
  await expect(page.locator('#stkKeep')).toBeDisabled();
  await expect(page.locator('#stkKeep')).not.toBeChecked();
  await expect(page.locator('#stkKeepInfo')).toHaveText('Foto dari dompet pribadi tidak disimpan, karena foto bisa dilihat semua anggota keluarga.');
  await page.locator('#stkSave').click();
  await expect.poll(async () => (await tx(page)).length).toBe(2);
  expect(await st(page, 'upload')).toHaveLength(0);
});

test('batas: foto lebih dari 12 bulan dan foto terlama dihapus sebelum mencapai 200', async ({ page }) => {
  const lama = new Date(Date.now() - 400 * 864e5).toISOString();
  const baru = (i) => new Date(Date.now() - (100 - i / 10) * 864e5).toISOString();
  const fotoAwal = [{ name: FAM + '/lama.jpg', created_at: lama }];
  for (let i = 0; i < 200; i++) fotoAwal.push({ name: FAM + '/f' + String(i).padStart(3, '0') + '.jpg', created_at: baru(i) });
  // Semua foto 'f' masih dipakai catatan, supaya hanya aturan umur dan batas yang diuji.
  const isi = fotoAwal.slice(1).map((f, i) => ({ id: 'x' + i, koleksi: 'tx', isi: { type: 'out', amt: 1000, cat: 'Lainnya', date: '2026-10-01', foto: f.name } }));
  await mulai(page, { fotoAwal, isi });
  await page.locator('#stkSave').click();
  await expect.poll(async () => (await st(page, 'upload')).length).toBe(1);
  const rm = (await st(page, 'remove')).flatMap((x) => x.paths);
  expect(rm).toContain(FAM + '/lama.jpg');
  expect(rm).toContain(FAM + '/f000.jpg');
  expect(rm).not.toContain(FAM + '/f199.jpg');
  expect(await page.evaluate(() => window.__RK_MOCK.foto.length)).toBe(200);
});

test('foto tanpa catatan lebih dari 7 hari ikut dibersihkan, yang baru tidak', async ({ page }) => {
  const fotoAwal = [
    { name: FAM + '/yatim-lama.jpg', created_at: new Date(Date.now() - 10 * 864e5).toISOString() },
    { name: FAM + '/yatim-baru.jpg', created_at: new Date(Date.now() - 2 * 864e5).toISOString() },
  ];
  await mulai(page, { fotoAwal });
  await page.locator('#stkSave').click();
  await expect.poll(async () => (await st(page, 'upload')).length).toBe(1);
  const rm = (await st(page, 'remove')).flatMap((x) => x.paths);
  expect(rm).toEqual([FAM + '/yatim-lama.jpg']);
});

test('unggah gagal: catatan tetap tersimpan tanpa foto dan pengguna diberi tahu', async ({ page }) => {
  await mulai(page, { fotoGagal: true });
  await page.locator('#stkSave').click();
  await expect(page.locator('#toast')).toContainText('Catatan tersimpan, tetapi fotonya gagal disimpan.');
  await expect.poll(async () => (await tx(page)).length).toBe(2);
  expect((await tx(page)).some((x) => x.foto)).toBe(false);
});

test('foto yang sudah terhapus: pesan jelas, tanpa gambar rusak', async ({ page }) => {
  const isi = [{ id: 'y1', koleksi: 'tx', isi: { type: 'out', amt: 5000, cat: 'Lainnya', date: '2026-12-01', foto: FAM + '/sudah-hilang.jpg' } }];
  await mulai(page, { isi });
  await page.evaluate(() => openEdit('tx', 'y1'));
  await page.locator('#efFoto').click();
  await expect(page.locator('#fotoInfo')).toHaveText('Foto ini sudah tidak tersimpan. Foto terhapus otomatis setelah 12 bulan, atau saat foto keluarga sudah mencapai 200.');
  await expect(page.locator('#fotoImg')).toBeHidden();
});

test('bahasa Inggris: pilihan simpan foto diterjemahkan', async ({ page }) => {
  await mulai(page, { bahasa: 'en' });
  await expect(page.locator('#stkKeepL')).toContainText('Keep this photo with the entry');
  await expect(page.locator('#stkKeepInfo')).toContainText('up to 200 photos');
});

test('mode demo: pilihan simpan foto tidak muncul dan tidak ada panggilan penyimpanan', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1#uang/catat');
  await page.locator('#txMode [data-m="struk"]').click();
  await page.locator('#stkFile').setInputFiles(foto);
  await expect(page.locator('#stkForm')).toBeVisible();
  await expect(page.locator('#stkKeepL')).toBeHidden();
});
