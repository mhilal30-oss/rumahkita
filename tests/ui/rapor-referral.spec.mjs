import { test, expect } from '@playwright/test';
import { siapkan, buka, periksaLayar, teksData, LEBAR, BAHASA } from './bantu.mjs';

// Data demo dan tagihan bergantung tanggal (periode gajian tgl 25). Jam dikunci supaya tes
// memberi hasil yang sama setiap hari, tidak gagal saat periode baru dimulai.
test.beforeEach(async ({ page }, info) => { if (info.title.startsWith('Tanyakan terkunci')) return; // jeda 3 detik memakai jam sungguhan
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00')); });

// Kartu Rapor Hemat, link ajakan, dan jeda tombol Tanyakan. Semua angka di bawah karangan.
const HP = LEBAR.find((l) => l.nama === 'hp');

async function mulaiAktif(page, { l = HP, bahasa = 'id', tambahan = {} } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript((tambahan) => {
    const d = new Date(), p = (n) => String(n).padStart(2, '0'), kini = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-01';
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', ddSaved: 5000000, budgets: { 'Dapur & makan': 2000000, 'Hiburan': 500000 } },
      isi: [
        { id: 't1', koleksi: 'tx', isi: { type: 'in', amt: 10000000, cat: 'Gaji', date: kini, who: 'Ayah', note: 'gaji contoh' } },
        { id: 't2', koleksi: 'tx', isi: { type: 'out', amt: 1500000, cat: 'Dapur & makan', date: kini, who: 'Ibu', note: 'pasar' } },
        { id: 't3', koleksi: 'tx', isi: { type: 'out', amt: 100000, cat: 'Hiburan', date: kini, who: 'Ayah', note: 'bioskop' } },
      ],
    }, tambahan);
  }, tambahan);
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}

for (const l of LEBAR) for (const bahasa of BAHASA) {
  test(`rapor hemat: pratinjau 9:16 dan PNG, ${bahasa} ${l.w}px`, async ({ page }) => {
    const log = await mulaiAktif(page, { l, bahasa });
    await buka(page, 'uang/catat');
    await page.locator('#bagiBtn').click();
    await page.locator('#raporBtn').click();
    await expect(page.locator('#raporDlg')).toBeVisible();
    await expect(page.locator('#raporSembunyi')).toBeChecked();
    const ukuran = await page.locator('#raporCv').evaluate((c) => ({ w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight }));
    expect(ukuran.w).toBe(1080); expect(ukuran.h).toBe(1920);
    expect(Math.abs(ukuran.cw / ukuran.ch - 9 / 16)).toBeLessThan(0.02);
    const b = await page.locator('#raporSembunyi').boundingBox();
    const tombol = await page.locator('#raporSimpan').boundingBox();
    expect(tombol.height).toBeGreaterThanOrEqual(44);
    expect(b).not.toBeNull();
    const hasil = await periksaLayar(page, { bahasa, label: 'rapor', data: await teksData(page), akar: '#raporDlg' });
    expect(hasil.overflow).toBeNull();
    expect(hasil.sisa).toEqual([]);
    const unduh = page.waitForEvent('download');
    await page.locator('#raporSimpan').click();
    const f = await unduh;
    expect(f.suggestedFilename()).toMatch(/^rapor-hemat-\d{4}-\d{2}\.png$/);
    expect(log.konsol).toEqual([]);
  });
}

test('rapor hemat: angka rupiah hanya muncul saat toggle dimatikan', async ({ page }) => {
  await mulaiAktif(page);
  await buka(page, 'uang/catat');
  await page.locator('#bagiBtn').click();
    await page.locator('#raporBtn').click();
  // Data kartu: 84% hemat, Hiburan paling hemat (20% dari batas), dana darurat 5 jt dari 6x1,6 jt.
  const d = await page.evaluate(() => { const r = raporData(); return { pct: r.pct, hemat: r.hemat && r.hemat.c, dd: r.dd.pct }; });
  expect(d).toEqual({ pct: 84, hemat: 'Hiburan', dd: 52 });
  const piksel = () => page.locator('#raporCv').evaluate((c) => c.toDataURL().length);
  const tersembunyi = await piksel();
  await page.locator('#raporSembunyi').uncheck();
  await page.waitForTimeout(200);
  expect(await piksel()).not.toBe(tersembunyi);
});

test('demo: rapor hemat jalan tanpa backend', async ({ page }) => {
  await page.setViewportSize({ width: HP.w, height: HP.h });
  const log = await siapkan(page, { tema: 'light', bahasa: 'id', skenario: 'masuk' });
  await page.goto('./?demo=1');
  await expect(page.locator('#demoBar')).toBeVisible();
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await buka(page, 'uang/catat');
  await page.locator('#bagiBtn').click();
    await page.locator('#raporBtn').click();
  await expect(page.locator('#raporDlg')).toBeVisible();
  const d = await page.evaluate(() => { const r = raporData(); return { pct: r.pct, ada: !!r.hemat, dd: r.dd.pct }; });
  expect(d.pct).toBeGreaterThan(0); expect(d.ada).toBe(true); expect(d.dd).toBeGreaterThan(0);
  const unduh = page.waitForEvent('download');
  await page.locator('#raporSimpan').click();
  await unduh;
  await page.locator('#raporDlg .x').click();
  await page.locator('#openSet').click();
  await page.locator('#refSec > summary').click();
  await expect(page.locator('#refLink')).toContainText('?ref=CONTOH12');
  const tiruan = await page.evaluate(() => (window.__RK_MOCK && window.__RK_MOCK.panggilan) || []);
  expect(log.supabase).toEqual([]);
  expect(tiruan).toEqual([]);
  expect(log.konsol).toEqual([]);
});

test('link ajakan di Pengaturan memakai kode referral, bukan kode undangan', async ({ page }) => {
  await mulaiAktif(page, { tambahan: { referral: { tercatat: 3, aktif: 2, bonus: 100 } } });
  await page.locator('#openSet').click();
  await page.locator('#refSec > summary').click();
  await expect(page.locator('#refLink')).toContainText('?ref=REFTES12');
  await expect(page.locator('#refInfo')).toHaveText('2 keluarga sudah aktif lewat link Anda. Bonus yang sudah masuk: 100 pertanyaan asisten.');
  await expect(page.locator('#refShare')).toHaveAttribute('href', /ref%3DREFTES12/);
});

test('?ref= disimpan lalu dicatat sekali untuk keluarga yang belum aktif', async ({ page }) => {
  await page.setViewportSize({ width: HP.w, height: HP.h });
  await siapkan(page, { tema: 'light', bahasa: 'id', skenario: 'bayar' });
  await page.goto('./?ref=abcd1234');
  await page.waitForTimeout(800);
  const p = await page.evaluate(() => ({ url: location.search, simpan: localStorage.getItem('rumahkita.ref'), rpc: (window.__RK_MOCK.panggilan || []).filter((x) => x.rpc === 'pakai_kode_referral') }));
  expect(p.url).toBe('');
  expect(p.rpc).toHaveLength(1);
  expect(p.rpc[0].args).toEqual({ p_kode: 'ABCD1234' });
  expect(p.simpan).toBeNull();
});

test('Tanyakan terkunci selama permintaan dan jeda 3 detik, pesan jeda server tampil', async ({ page }) => {
  await mulaiAktif(page);
  await page.evaluate(() => {
    let n = 0;
    window.__RK_MOCK.asisten = async () => { n++; window.__RK_MOCK.nAsisten = n; await new Promise((r) => setTimeout(r, 400));
      if (n === 1) return { data: { text: 'Jawaban contoh.', sisa: 9 }, error: null };
      return { data: null, error: { context: { json: async () => ({ error: 'Pelan-pelan dulu ya. Tunggu 3 detik sebelum bertanya lagi.', jeda: 3 }) } } }; };
  });
  await buka(page, 'asisten');
  await page.locator('#aiQ').fill('Bagaimana pengeluaran bulan ini?');
  await page.evaluate(() => { const f = document.querySelector('#aiForm'); f.requestSubmit(); f.requestSubmit(); f.requestSubmit(); });
  await expect(page.locator('#aiGo')).toBeDisabled();
  await expect(page.locator('#aiOut')).toHaveText('Jawaban contoh.');
  expect(await page.evaluate(() => window.__RK_MOCK.nAsisten)).toBe(1);
  await expect(page.locator('#aiGo')).toBeDisabled();
  await expect(page.locator('#aiGo')).toBeEnabled({ timeout: 4000 });
  await page.evaluate(() => document.querySelector('#aiForm').requestSubmit());
  await expect(page.locator('#aiOut')).toHaveText('Pelan-pelan dulu ya. Tunggu 3 detik sebelum bertanya lagi.');
});
