// Tes tampilan peran Admin/Anggota dan link undangan. Supabase diganti tiruan (tests/mock/supabase.js).
import { test, expect } from '@playwright/test';
import { LEBAR, BAHASA, siapkan, periksaLayar, teksData } from './bantu.mjs';

const ANGGOTA2 = '00000000-0000-4000-8000-0000000000b2';

async function tambahAnggota(page, peran = 'anggota', sayaPeran = 'pemilik') {
  await page.evaluate(({ id, peran, sayaPeran }) => {
    const M = window.__RK_MOCK;
    M.db.anggota[0].peran = sayaPeran;
    M.db.anggota.push({ keluarga_id: M.db.anggota[0].keluarga_id, user_id: id, peran, bergabung_pada: '2026-12-05T03:00:00Z' });
    M.email[id] = 'pasangan@example.com';
  }, { id: ANGGOTA2, peran, sayaPeran });
}

async function bukaAnggota(page) {
  await page.locator('#openSet').click();
  await expect(page.locator('#setDlg')).toBeVisible();
  if (await page.locator('#stBack').isVisible()) await page.locator('#stBack').click();
  const d = page.locator('#agSec');
  if ((await d.getAttribute('open')) === null) await d.locator('summary').click();
  await expect(d).toHaveAttribute('open', '');
}

const rpc = (page, nama) => page.evaluate((n) => window.__RK_MOCK.panggilan.filter((p) => p.rpc === n), nama);

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: Admin mengatur anggota dan link undangan`, async ({ page }) => {
      await page.setViewportSize({ width: l.w, height: l.h });
      const log = await siapkan(page, { tema: 'light', bahasa });
      await page.goto('./');
      await expect(page.locator('#gate')).toBeHidden();
      await tambahAnggota(page);
      const data = [...(await teksData(page)), 'contoh@example.com', 'pasangan@example.com'];
      const hasil = [];

      await bukaAnggota(page);
      await expect(page.locator('#agList li')).toHaveCount(2);
      // Email tidak boleh terjepit tombol sampai terpotong per huruf.
      const lebarEmail = await page.locator('#agList li').nth(1).locator('b').evaluate((e) => e.getBoundingClientRect().width);
      expect(lebarEmail).toBeGreaterThan(150);
      await expect(page.locator('#agLink')).toHaveText(/\?gabung=CNTH01$/);
      expect(decodeURIComponent(await page.locator('#stShare').getAttribute('href'))).toContain('?gabung=CNTH01');
      await expect(page.locator('#agBaru')).toBeVisible();
      hasil.push(await periksaLayar(page, { bahasa, label: 'Anggota dan undangan', data: [...data, await page.locator('#agLink').textContent()], akar: '#setDlg' }));

      // Jadikan pasangan Admin, lalu kembalikan jadi Anggota.
      await page.locator(`[data-ag-peran="${ANGGOTA2}"]`).click();
      await expect(page.locator(`[data-ag-peran="${ANGGOTA2}"]`)).toHaveText(bahasa === 'en' ? 'Make Member' : 'Jadikan Anggota');
      expect((await rpc(page, 'ubah_peran'))[0].args).toEqual({ p_user: ANGGOTA2, p_peran: 'pemilik' });

      // Buat link baru: perlu konfirmasi, link berganti.
      await page.locator('#agBaru').click();
      await expect(page.locator('#askDlg')).toBeVisible();
      hasil.push(await periksaLayar(page, { bahasa, label: 'konfirmasi link baru', data, akar: '#askDlg' }));
      await page.locator('#askOk').click();
      await expect(page.locator('#agLink')).toHaveText(/\?gabung=BARU02$/);

      // Keluarkan anggota: perlu konfirmasi.
      await page.locator(`[data-ag-keluar="${ANGGOTA2}"]`).click();
      await expect(page.locator('#askDlg')).toBeVisible();
      hasil.push(await periksaLayar(page, { bahasa, label: 'konfirmasi keluarkan', data, akar: '#askDlg' }));
      await page.locator('#askOk').click();
      await expect(page.locator('#agList li')).toHaveCount(1);
      expect((await rpc(page, 'keluarkan_anggota'))[0].args).toEqual({ p_user: ANGGOTA2 });

      expect(log.supabase).toEqual([]);
      expect(log.luar).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });
  }
}

test('anggota biasa tidak melihat tombol Admin', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await tambahAnggota(page, 'pemilik', 'anggota');
  await bukaAnggota(page);
  await expect(page.locator('#agList li')).toHaveCount(2);
  await expect(page.locator('[data-ag-peran], [data-ag-keluar]')).toHaveCount(0);
  await expect(page.locator('#agBaru')).toBeHidden();
  await expect(page.locator('#stShare')).toBeVisible(); // semua anggota tetap bisa mengundang
});

for (const bahasa of BAHASA) {
  test(`link undangan: belum masuk, lalu gabung dengan satu tombol (${bahasa.toUpperCase()})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // 1. Belum masuk: kode disimpan, alamat dibersihkan, ada keterangan undangan.
    const p1 = await page.context().newPage();
    const log1 = await siapkan(p1, { tema: 'light', bahasa, skenario: 'masuk' });
    await p1.goto('./?gabung=undg01');
    await expect(p1.locator('#gate [data-g="masuk"]')).toBeVisible();
    await expect(p1.locator('#undInfo')).toBeVisible();
    expect(p1.url()).not.toContain('gabung');
    expect(await p1.evaluate(() => localStorage.getItem('rumahkita.undangan'))).toBe('UNDG01');
    const r1 = await periksaLayar(p1, { bahasa, label: 'masuk dengan undangan', data: [], akar: '#gate' });
    expect(log1.konsol).toEqual([]);
    await p1.close();

    // 2. Sudah masuk tanpa keluarga: tampil nama keluarga yang mengundang dan satu tombol gabung.
    const log = await siapkan(page, { tema: 'light', bahasa, skenario: 'keluarga' });
    await page.goto('./?gabung=UNDG01');
    await expect(page.locator('#kUndang')).toBeVisible();
    await expect(page.locator('#kUndangT')).toContainText('Keluarga Undangan');
    const r2 = await periksaLayar(page, { bahasa, label: 'konfirmasi undangan', data: ['Keluarga Undangan', 'UNDG01'], akar: '#gate' });
    await page.locator('#kUndangOk').click();
    await expect(page.locator('#gate')).toBeHidden();
    expect((await rpc(page, 'gabung_keluarga'))[0].args).toEqual({ p_kode: 'UNDG01' });
    expect(await page.evaluate(() => localStorage.getItem('rumahkita.undangan'))).toBeNull();
    expect(log.supabase).toEqual([]);
    expect(log.konsol).toEqual([]);
    expect([r1, r2].filter((h) => h.overflow || h.sisa.length)).toEqual([]);
  });
}

test('link undangan yang sudah tidak berlaku memberi pesan jelas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id', skenario: 'keluarga' });
  await page.goto('./?gabung=LAMA99');
  await expect(page.locator('#kInfo')).toHaveText('Link undangan ini sudah tidak berlaku.');
  await expect(page.locator('#kUndang')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('rumahkita.undangan'))).toBeNull();
});

test('laptop layar pendek: semua bagian Pengaturan bisa diklik dan tombol Simpan tiap bagian terjangkau', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 700 });
  const log = await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await page.locator('#openSet').click();
  const ringkasan = page.locator('#setForm details.sx > summary');
  const n = await ringkasan.count();
  for (let i = 0; i < n; i++) {
    await ringkasan.nth(i).click({ timeout: 5000 }); // gagal bila tertutup elemen lain
    await expect(page.locator('#setForm details.sx').nth(i)).toHaveAttribute('open', '');
  }
  // Tombol Simpan tiap bagian bisa dijangkau.
  for (const sel of ['#stName', '#stMenu', '#stBud', '#cgBox', '#stWal']) {
    const d = page.locator('#setForm details.sx', { has: page.locator(sel) });
    await d.locator('summary').click();
    const b = d.locator('[data-simpan]');
    await b.scrollIntoViewIfNeeded();
    await expect(b).toBeInViewport();
  }
  expect(log.konsol).toEqual([]);
});

test('link undangan dengan kode 12 karakter dikenali', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id', skenario: 'keluarga' });
  await page.goto('./?gabung=k7m2q9x4tb8n');
  await expect(page.locator('#kUndang')).toBeVisible();
  await expect(page.locator('#kUndangT')).toContainText('Keluarga Kode Panjang');
  await expect(page.locator('#kKode')).toHaveValue('K7M2Q9X4TB8N');
});

test('kode keluarga yang salah diketik memberi pesan, bukan halaman kosong', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id', skenario: 'keluarga' });
  await page.goto('./');
  await page.locator('#kKode').fill('SALAHSALAH12');
  await page.locator('#fGabung button').click();
  await expect(page.locator('#kInfo')).toHaveText('Kode keluarga tidak ditemukan.');
});
