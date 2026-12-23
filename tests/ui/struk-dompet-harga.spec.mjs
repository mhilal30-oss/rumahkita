import { test, expect } from '@playwright/test';
import { siapkan, buka, periksaLayar, teksData, LEBAR, BAHASA } from './bantu.mjs';

// Foto struk, dompet pribadi pasangan, dan ingatan harga belanja. Semua nama dan angka di bawah karangan.
const USER = '00000000-0000-4000-8000-0000000000a1';
const HP = LEBAR.find((l) => l.nama === 'hp');
// PNG 1x1 piksel: cukup untuk diperkecil di kanvas dan dikirim sebagai JPEG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const foto = { name: 'struk.png', mimeType: 'image/png', buffer: PNG };

const STRUK = {
  merchant_name: 'Toko Makmur', transaction_date: null, total_amount: 120000, detected_wallet: 'w-bca', is_qris: false,
  items: [
    { name: 'Beras 5 kg', qty: 1, unit_price: 70000, total_price: 70000, suggested_envelope: 'Dapur & makan' },
    { name: 'Sabun mandi', qty: 2, unit_price: 25000, total_price: 50000, suggested_envelope: 'Belanja rumah' },
  ],
  sisa: 7,
};

async function mulai(page, { l = HP, bahasa = 'id', dompet, isi = [], fungsi = {}, set = {} } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ dompet, isi, fungsi, set }) => {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    const hari = (k) => { const x = new Date(d); x.setDate(x.getDate() - k); return x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate()); };
    const tgl = (v) => (typeof v === 'number' ? hari(v) : v);
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: dompet || [{ id: 'w-bca', name: 'BCA', bal: 0 }, { id: 'w-tunai', name: 'Tunai', bal: 0 }], ...Object.fromEntries(Object.entries(set).map(([k, v]) => [k, k === 'openDate' ? tgl(v) : v])) },
      isi: isi.map((r) => {
        const o = { ...r.isi };
        if ('date' in o) o.date = tgl(o.date);
        if (Array.isArray(o.r)) o.r = o.r.map((x) => ({ ...x, d: tgl(x.d) }));
        return { ...r, isi: o };
      }),
      fungsi,
    });
  }, { dompet, isi, fungsi, set });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const panggilan = (page) => page.evaluate(() => window.__RK_MOCK.panggilan.filter((x) => x.fungsi));
const barisData = (page) => page.evaluate(() => window.__RK_MOCK.db.data.map((r) => ({ ...r })));

/* ---------- foto struk ---------- */

test('struk dibaca server, dipecah per kategori, harga satuan masuk ingatan harga', async ({ page }) => {
  const log = await mulai(page, { fungsi: { 'parse-receipt': { data: STRUK } } });
  await buka(page, 'uang/catat');
  await page.locator('#txMode [data-m="struk"]').click();
  await expect(page.locator('#stkBox')).toBeVisible();
  await expect(page.locator('#txForm')).toBeHidden();
  await page.locator('#stkFile').setInputFiles(foto);
  await expect(page.locator('#stkForm')).toBeVisible();

  const [p] = await panggilan(page);
  expect(p.fungsi).toBe('parse-receipt');
  expect(p.body.media_type).toBe('image/jpeg');
  expect(p.body.image.length).toBeGreaterThan(100);
  expect(p.body.image.startsWith('data:')).toBe(false);
  expect(p.body.kategori).toContain('Dapur & makan');
  expect(p.body.dompet).toEqual([{ id: 'w-bca', name: 'BCA' }, { id: 'w-tunai', name: 'Tunai' }]);

  await expect(page.locator('#stkShop')).toHaveValue('Toko Makmur');
  await expect(page.locator('#stkWal')).toHaveValue('w-bca');
  await expect(page.locator('#stkRows .stkrow')).toHaveCount(2);
  await expect(page.locator('#stkRows .stkq')).toHaveText('2 × Rp25.000');
  await expect(page.locator('#stkSum')).toContainText('Dapur & makan');
  await expect(page.locator('#stkSum')).toContainText('Belanja rumah');
  await expect(page.locator('#stkSave')).toHaveText('Simpan 2 catatan');

  // Selisih dengan total struk diberi tahu, bukan disembunyikan.
  await page.locator('#stkRows .stkrow').nth(1).locator('.sA').fill('45.000');
  await expect(page.locator('#stkSum .stkwarn')).toContainText('Total struk Rp120.000, jumlah barang Rp115.000');
  await page.locator('#stkRows .stkrow').nth(1).locator('.sA').fill('50.000');
  await expect(page.locator('#stkSum .stkwarn')).toHaveCount(0);

  await page.locator('#stkSave').click();
  await expect(page.locator('#toast')).toContainText('2 catatan tersimpan, total Rp120.000');
  await expect(page.locator('#stkForm')).toBeHidden();
  await expect(page.locator('#stkPick')).toBeVisible();

  const data = await barisData(page);
  const tx = data.filter((r) => r.koleksi === 'tx').map((r) => r.isi).sort((a, b) => b.amt - a.amt);
  expect(tx).toHaveLength(2);
  expect(tx[0]).toMatchObject({ type: 'out', amt: 70000, cat: 'Dapur & makan', wal: 'w-bca' });
  expect(tx[0].note).toBe('Toko Makmur: Beras 5 kg');
  expect(tx[1]).toMatchObject({ amt: 50000, cat: 'Belanja rumah' });
  expect(data.every((r) => !('is_private' in r)), 'tanpa dompet pribadi kolom privasi tidak dikirim').toBe(true);
  const harga = data.filter((r) => r.koleksi === 'harga');
  expect(harga.map((r) => r.id).sort()).toEqual(['h-beras-5-kg', 'h-sabun-mandi']);
  expect(harga.find((r) => r.id === 'h-sabun-mandi').isi.r[0]).toMatchObject({ p: 25000, s: 'Toko Makmur' });
  expect(log.konsol).toEqual([]);
});

test('struk gagal dibaca: pesan server tampil dan bisa dicoba lagi', async ({ page }) => {
  await mulai(page, { bahasa: 'en', fungsi: { 'parse-receipt': { galat: 'Tulisan di foto belum terbaca. Pastikan struk terang, tidak terlipat, dan memenuhi foto, lalu coba lagi.' } } });
  await buka(page, 'uang/catat');
  await page.locator('#txMode [data-m="struk"]').click();
  await page.locator('#stkFile').setInputFiles(foto);
  await expect(page.locator('#stkInfo')).toHaveText(/couldn't be read\. Make sure the receipt is well lit/);
  await expect(page.locator('#stkInfo')).toHaveAttribute('role', 'alert');
  await expect(page.locator('#stkPick')).toBeVisible();
  await expect(page.locator('#stkForm')).toBeHidden();
});

for (const l of LEBAR) for (const bahasa of BAHASA) {
  test(`demo: struk contoh tanpa backend, ${l.nama} ${bahasa}`, async ({ page }) => {
    await page.setViewportSize({ width: l.w, height: l.h });
    const log = await siapkan(page, { tema: 'light', bahasa, skenario: 'masuk' });
    await page.goto('./?demo=1');
    await expect(page.locator('#demoBar')).toBeVisible();
    await page.keyboard.press('Escape');
    await buka(page, 'uang/catat');
    await page.locator('#txMode [data-m="struk"]').click();
    await page.locator('#stkFile').setInputFiles(foto);
    await expect(page.locator('#stkForm')).toBeVisible();
    await expect(page.locator('#stkRows .stkrow')).toHaveCount(4);
    const data = ['Minimarket Sejahtera', 'Beras 5 kg', 'Telur 1 kg', 'Sabun cuci piring', 'Popok bayi M', 'Uang pegangan Ibu', 'Uang pegangan Ayah'];
    const h = await periksaLayar(page, { bahasa, label: 'struk', data, akar: '#stkBox' });
    expect(h.overflow).toBeNull();
    expect(h.sisa).toEqual([]);
    await page.locator('#stkSave').click();
    await expect(page.locator('#toast')).toContainText(bahasa === 'en' ? '3 records saved' : '3 catatan tersimpan');
    expect(await page.evaluate(() => (window.__RK_MOCK && window.__RK_MOCK.panggilan) || [])).toEqual([]);
    expect(log.supabase).toEqual([]);
    expect(log.konsol).toEqual([]);
  });
}

/* ---------- dompet pribadi ---------- */

const DOMPET_PRIV = [
  { id: 'w-bca', name: 'BCA', bal: 0 },
  { id: 'w-saya', name: 'Pegangan Saya', bal: 0, priv: true, own: USER, jatah: 600000 },
  { id: 'w-pas', name: 'Pegangan Pasangan', bal: 0, priv: true, own: 'pasangan-lain', jatah: 500000 },
];
const ISI_PRIV = [
  { id: 't1', koleksi: 'tx', isi: { type: 'in', amt: 5000000, cat: 'Gaji', wal: 'w-bca', date: 0, who: 'Ayah', note: 'gaji' } },
  { id: 't2', koleksi: 'tx', isi: { type: 'out', amt: 200000, cat: 'Dapur & makan', wal: 'w-bca', date: 0, who: 'Ibu', note: 'pasar' } },
  { id: 't3', koleksi: 'tx', isi: { type: 'tr', amt: 500000, cat: 'Pindah dana', wal: 'w-bca', wal2: 'w-pas', date: 0, who: 'Ayah', note: 'jatah' } },
  { id: 't4', koleksi: 'tx', isi: { type: 'tr', amt: 600000, cat: 'Pindah dana', wal: 'w-bca', wal2: 'w-saya', date: 0, who: 'Ayah', note: 'jatah' } },
  { id: 't5', koleksi: 'tx', isi: { type: 'out', amt: 150000, cat: 'Hiburan', wal: 'w-saya', date: 0, who: 'Ibu', note: 'rahasia kecil', priv: true }, is_private: true, owner_user_id: USER },
];

test('dompet pribadi: total keluarga sama untuk berdua, pasangan hanya melihat jatah', async ({ page }) => {
  const log = await mulai(page, { dompet: DOMPET_PRIV, isi: ISI_PRIV, set: { openBal: 1000000, openDate: 40 } });
  // Beranda: dompet pribadi pasangan tidak menampilkan saldo.
  await expect(page.locator('#hWal')).toContainText('Pegangan Pasangan');
  await expect(page.locator('#hWal .wc', { hasText: 'Pegangan Pasangan' }).locator('b')).toHaveText('Pribadi');

  await buka(page, 'uang/anggaran');
  const peg = page.locator('#uEnv .peg');
  await expect(peg).toContainText('Uang pegangan');
  const pas = peg.locator('div', { hasText: 'Pegangan Pasangan' }).first();
  await expect(pas).toContainText('Transaksi pribadi');
  await expect(pas).toContainText('Jatah Rp500.000 per bulan. Sudah dipindah Rp500.000.');
  await expect(pas).not.toContainText('Rp150.000');
  const saya = peg.locator('div', { hasText: 'Pegangan Saya' }).first();
  await expect(saya).toContainText('Rp150.000 dari Rp600.000');
  await expect(saya).toContainText('Rinciannya hanya terlihat oleh Anda.');

  // Keluar keluarga = belanja biasa + uang yang dipindah ke dompet pribadi; belanja di dalam dompet pribadi tidak dihitung lagi.
  const keluar = Number((await page.locator('#mStats>div:nth-child(2) b').textContent()).replace(/\D/g, ''));
  expect(keluar).toBe(200000 + 500000 + 600000);

  // Dompet pribadi pasangan tidak bisa dipilih sebagai sumber uang, tapi bisa jadi tujuan pindah dana.
  await buka(page, 'uang/catat');
  await page.locator('#txMode [data-m="ketik"]').click();
  expect(await page.locator('#txWal option').allTextContents()).toEqual(['BCA', 'Pegangan Saya']);
  expect(await page.locator('#txWal2 option').allTextContents()).toContain('Pegangan Pasangan');
  await expect(page.locator('#txList')).toContainText('Pribadi');
  expect(log.konsol).toEqual([]);
});

test('catatan baru di dompet pribadi sendiri dikirim dengan penanda pemilik', async ({ page }) => {
  await mulai(page, { dompet: DOMPET_PRIV, isi: ISI_PRIV });
  await buka(page, 'uang/catat');
  await page.locator('#txMode [data-m="ketik"]').click();
  await page.locator('#txWal').selectOption('w-saya');
  await page.locator('#txAmt').fill('40000');
  await page.locator('#txForm button.btn').click();
  await expect.poll(async () => (await barisData(page)).filter((r) => r.koleksi === 'tx').length).toBe(6);
  const baru = (await barisData(page)).find((r) => r.koleksi === 'tx' && r.isi.amt === 40000);
  expect(baru).toMatchObject({ is_private: true, owner_user_id: USER });
  expect(baru.isi.priv).toBe(true);
  // Catatan di dompet bersama tetap terbuka untuk pasangan.
  await page.locator('#txWal').selectOption('w-bca');
  await page.locator('#txAmt').fill('30000');
  await page.locator('#txForm button.btn').click();
  await expect.poll(async () => (await barisData(page)).filter((r) => r.koleksi === 'tx').length).toBe(7);
  const biasa = (await barisData(page)).find((r) => r.koleksi === 'tx' && r.isi.amt === 30000);
  expect(biasa).toMatchObject({ is_private: false, owner_user_id: null });
  expect('priv' in biasa.isi).toBe(false);
});

test('pengaturan: jadikan dompet pribadi, catatan lamanya ikut ditandai, dompet pasangan terkunci', async ({ page }) => {
  const dompet = [{ id: 'w-bca', name: 'BCA', bal: 0 }, { id: 'w-dana', name: 'Dana Ibu', bal: 0 }, DOMPET_PRIV[2]];
  const isi = [{ id: 'a1', koleksi: 'tx', isi: { type: 'out', amt: 80000, cat: 'Hiburan', wal: 'w-dana', date: 0, who: 'Ibu', note: 'kopi' } }];
  await mulai(page, { dompet, isi });
  await page.locator('#openSet').click();
  await expect(page.locator('#setDlg')).toBeVisible();
  await page.locator('details.sx summary', { hasText: 'Dompet dan saldo awal' }).click();
  const lain = page.locator('#stWal .walrow[data-lain]');
  await expect(lain).toHaveCount(1);
  await expect(lain.locator('.wN')).toBeDisabled();
  await expect(lain).toContainText('Hanya pemiliknya yang bisa mengubahnya.');
  const dana = page.locator('#stWal .walrow[data-id="w-dana"]');
  await expect(dana.locator('.walj')).toBeHidden();
  await dana.locator('.wP').check();
  await expect(dana.locator('.walj')).toBeVisible();
  await dana.locator('.wJ').fill('400.000');
  await page.locator('#setForm details.sx', { has: page.locator('#stWal') }).locator('[data-simpan]').click();
  await expect.poll(async () => {
    const r = (await barisData(page)).find((x) => x.id === 'a1');
    return r && r.is_private;
  }).toBe(true);
  const set = await page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan.wallets);
  expect(set.find((w) => w.id === 'w-dana')).toMatchObject({ priv: true, own: USER, jatah: 400000 });
  expect(set.find((w) => w.id === 'w-pas'), 'dompet pribadi pasangan tidak berubah').toEqual(DOMPET_PRIV[2]);
});

for (const l of LEBAR) for (const bahasa of BAHASA) {
  test(`dompet pribadi tampil rapi, ${l.nama} ${bahasa}`, async ({ page }) => {
    await mulai(page, { l, bahasa, dompet: DOMPET_PRIV, isi: ISI_PRIV });
    const data = await teksData(page);
    for (const h of ['beranda', 'uang/anggaran', 'uang/catat']) {
      await buka(page, h);
      const r = await periksaLayar(page, { bahasa, label: h, data });
      expect(r.overflow, h).toBeNull();
      expect(r.sisa, h).toEqual([]);
    }
    await page.locator('#openSet').click();
    await page.locator('details.sx summary', { hasText: bahasa === 'en' ? 'Wallets and opening balance' : 'Dompet dan saldo awal' }).first().click();
    const r = await periksaLayar(page, { bahasa, label: 'pengaturan', data, akar: '#stWal' });
    expect(r.overflow).toBeNull();
    expect(r.sisa).toEqual([]);
  });
}

/* ---------- ingatan harga dan masak apa ---------- */

const HARGA = [
  { id: 'h-minyak-goreng-2-l', koleksi: 'harga', isi: { name: 'Minyak goreng 2 L', r: [{ p: 30000, s: 'Pasar', d: 40 }, { p: 31000, s: 'Pasar', d: 20 }, { p: 32000, s: 'Minimarket', d: 12 }] } },
  { id: 'h-telur-1-kg', koleksi: 'harga', isi: { name: 'Telur 1 kg', r: [{ p: 29000, s: 'Pasar', d: 3 }] } },
];

test('radar hemat: harga terakhir, tanda di atas rata-rata, dan saran nama barang', async ({ page }) => {
  await mulai(page, { isi: [...HARGA, { id: 's1', koleksi: 'shop', isi: { name: 'Minyak goreng 2 L', price: 40000, shop: 'Minimarket', done: false } }] });
  await buka(page, 'belanja');
  expect(await page.locator('#sNames option').evaluateAll((o) => o.map((x) => x.value).sort())).toEqual(['Minyak goreng 2 L', 'Telur 1 kg']);
  await expect(page.locator('#sList')).toContainText('Di atas rata-rata Rp31.000');
  await page.locator('#sName').fill('minyak goreng 2 l');
  await expect(page.locator('#sHint')).toHaveText('Terakhir: Rp32.000 di Minimarket (12 hari lalu). Rata-rata Rp31.000.');
  await expect(page.locator('#sPrice')).toHaveAttribute('placeholder', '32.000');
  await page.locator('#sPrice').fill('36.000');
  await expect(page.locator('#sHint')).toHaveClass(/up/);
  await expect(page.locator('#sHint')).toContainText('Di atas rata-rata Rp31.000.');
  await page.locator('#sName').fill('Sabun baru');
  await expect(page.locator('#sHint')).toBeHidden();
});

test('masak apa: bahan 7 hari terakhir dikirim ke asisten', async ({ page }) => {
  await mulai(page, {
    isi: [...HARGA, { id: 's1', koleksi: 'shop', isi: { name: 'Bayam', price: 5000, shop: 'Pasar', done: true } }],
    fungsi: { asisten: { data: { text: 'Tumis bayam telur.', sisa: 9 } } },
  });
  await buka(page, 'belanja');
  await page.locator('#sMasak').click();
  await expect(page.locator('section[data-v="asisten"]')).toHaveClass(/on/);
  await expect(page.locator('#aiOut')).toHaveText('Tumis bayam telur.');
  const [p] = await panggilan(page);
  expect(p.fungsi).toBe('asisten');
  expect(p.body.prompt).toContain('Bahan yang baru dibeli: Telur 1 kg, Bayam.');
  expect(p.body.prompt, 'barang lebih dari 7 hari lalu tidak ikut').not.toContain('Minyak goreng');
});

test('masak apa tanpa belanjaan: diberi tahu, asisten tidak dipanggil', async ({ page }) => {
  await mulai(page);
  await buka(page, 'belanja');
  await page.locator('#sMasak').click();
  await expect(page.locator('#toast')).toContainText('Belum ada belanjaan 7 hari terakhir');
  expect(await panggilan(page)).toEqual([]);
});
