// Lupa PIN tanpa keluar dari akun, dan pindah ke keluarga pasangan. Supabase diganti tiruan; semua data contoh.
import { test, expect } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { siapkan, periksaLayar, LEBAR, BAHASA } from './bantu.mjs';

const UID = '00000000-0000-4000-8000-0000000000a1';
const SALT = 'a1b2c3d4e5f60718';
const PIN_LAMA = { salt: SALT, hash: crypto.createHash('sha256').update(SALT + ':1234').digest('hex') };
const DATA = ['contoh@example.com', 'co•••@example.com', 'Keluarga Contoh', 'Keluarga Undangan', 'CNTH01', 'Tunai'];

async function mulai(page, { l = LEBAR[0], bahasa = 'id', url = './', pin = true, mock = {}, simpan = {}, google = false } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  const log = await siapkan(page, { tema: 'light', bahasa });
  // Rute yang didaftarkan belakangan menang: config.js dengan login Google menyala.
  if (google) await page.route('**/config.js', (r) => r.fulfill({ body: CONFIG.replace(/google:\s*false/, 'google: true'), contentType: 'text/javascript' }));
  await page.addInitScript(({ pin, mock, simpan }) => {
    Object.assign(window.__RK_MOCK, mock);
    // Hanya sekali per tes, supaya PIN baru tidak tertimpa saat halaman dimuat ulang.
    if (!sessionStorage.getItem('uji.siap')) {
      sessionStorage.setItem('uji.siap', '1');
      if (pin) localStorage.setItem('rumahkita.pin', JSON.stringify(pin));
      for (const [k, v] of Object.entries(simpan)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
  }, { pin: pin ? PIN_LAMA : null, mock, simpan });
  await page.goto(url);
  return log;
}
const CONFIG = fs.readFileSync(new URL('../../config.js', import.meta.url), 'utf8');
const pinTersimpan = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('rumahkita.pin') || 'null'));
const keluar = (page) => page.evaluate(() => sessionStorage.getItem('rk_keluar')).catch(() => null); // halaman bisa sedang dimuat ulang

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: lupa PIN, cek kata sandi, buat PIN baru tanpa keluar`, async ({ page }) => {
      const log = await mulai(page, { l, bahasa, mock: { sandiBenar: 'sandi-contoh-1' } });
      await expect(page.locator('#lock')).toBeVisible();
      await page.locator('#lockForgot').click();
      await expect(page.locator('#pinDlg')).toBeVisible();
      await expect(page.locator('#pinEmail')).toHaveText('co•••@example.com');
      await expect(page.locator('#pinPw')).toBeFocused();
      const hasil = [await periksaLayar(page, { bahasa, label: 'lupa PIN', data: DATA, akar: '#pinDlg' })];

      await page.locator('#pinPw').fill('salah');
      await page.locator('#pinPwGo').click();
      await expect(page.locator('#pinCekInfo')).toHaveText(bahasa === 'en' ? /Wrong password/ : /Kata sandi salah/);
      await page.locator('#pinPw').fill('sandi-contoh-1');
      await page.locator('#pinPwGo').click();
      await expect(page.locator('#pinBaru')).toBeFocused();
      hasil.push(await periksaLayar(page, { bahasa, label: 'PIN baru', data: DATA, akar: '#pinDlg' }));

      await page.locator('#pinBaru').fill('98');
      await page.locator('#pinBaru2').fill('98');
      await page.locator('#pinBaruForm button').click();
      await expect(page.locator('#pinBaruInfo')).toHaveText(bahasa === 'en' ? 'The PIN must be 4 to 6 digits.' : 'PIN harus 4 sampai 6 angka.');
      await page.locator('#pinBaru').fill('9876');
      await page.locator('#pinBaru2').fill('9875');
      await page.locator('#pinBaruForm button').click();
      await expect(page.locator('#pinBaruInfo')).toHaveText(bahasa === 'en' ? /don't match/ : /tidak sama/);
      await page.locator('#pinBaru2').fill('9876');
      await page.locator('#pinBaruForm button').click();
      await expect(page.locator('#pinDlg')).toBeHidden();
      await expect(page.locator('#lock')).toBeHidden();
      for (const id of ['#lockForgot']) expect(await page.locator(id).count()).toBe(1);

      const p = await pinTersimpan(page);
      expect(p.hash).toBe(crypto.createHash('sha256').update(p.salt + ':9876').digest('hex'));
      expect(await keluar(page)).toBeNull();
      expect(log.supabase).toEqual([]);
      expect(log.luar).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });
  }
}

test('lupa PIN lewat tautan email: tautan dikirim ke akun yang sama tanpa membuat akun baru', async ({ page }) => {
  await mulai(page);
  await page.locator('#lockForgot').click();
  await page.locator('#pinLink').click();
  await expect(page.locator('#pinCekInfo')).toHaveText(/Tautan sudah dikirim ke co•••@example\.com/);
  await expect(page.locator('#pinLink')).toBeDisabled();
  const kirim = await page.evaluate(() => window.__RK_MOCK.panggilan.find((p) => p.auth === 'signInWithOtp'));
  expect(kirim.email).toBe('contoh@example.com');
  expect(kirim.options.shouldCreateUser).toBe(false);
  const tanda = await page.evaluate(() => JSON.parse(localStorage.getItem('rumahkita.pinPulih')));
  expect(tanda).toMatchObject({ uid: UID, cara: 'email' });
});

test('kembali dari tautan email membuka form PIN baru', async ({ page }) => {
  await mulai(page, { url: './#access_token=contoh&type=magiclink', simpan: { 'rumahkita.pinPulih': { uid: UID, at: Date.now() - 60000, cara: 'email' } } });
  await expect(page.locator('#pinBaruForm')).toBeVisible();
  await page.locator('#pinBaru').fill('2468');
  await page.locator('#pinBaru2').fill('2468');
  await page.locator('#pinBaruForm button').click();
  await expect(page.locator('#lock')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('rumahkita.pinPulih'))).toBeNull();
});

test('tanpa token login di alamat, atau tanda milik akun lain, PIN tidak bisa diganti', async ({ page }) => {
  await mulai(page, { simpan: { 'rumahkita.pinPulih': { uid: UID, at: Date.now(), cara: 'email' } } });
  await expect(page.locator('#gate')).toBeHidden({ timeout: 10000 }).catch(() => {});
  await expect(page.locator('#lock')).toBeVisible();
  await expect(page.locator('#pinDlg')).toBeHidden();
  await page.evaluate(() => { localStorage.setItem('rumahkita.pinPulih', JSON.stringify({ uid: 'akun-lain', at: Date.now(), cara: 'email' })); location.hash = 'access_token=contoh'; });
  await page.reload();
  await expect(page.locator('#lock')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator('#pinDlg')).toBeHidden();
  expect((await pinTersimpan(page)).hash).toBe(PIN_LAMA.hash);
});

test('akun Google saja: tombol Google tampil bila login Google dinyalakan, kolom kata sandi disembunyikan', async ({ page }) => {
  await mulai(page, { google: true, mock: { penyedia: ['google'] } });
  await page.locator('#lockForgot').click();
  await expect(page.locator('#pinGoogle')).toBeVisible();
  await expect(page.locator('#pinPwForm')).toBeHidden();
});

test('login Google masih dimatikan: tombol Google tidak tampil', async ({ page }) => {
  await mulai(page, { mock: { penyedia: ['google', 'email'] } });
  await page.locator('#lockForgot').click();
  await expect(page.locator('#pinDlg')).toBeVisible();
  await expect(page.locator('#pinGoogle')).toBeHidden();
  await expect(page.locator('#pinLink')).toBeVisible();
});

test('tidak bisa membuktikan akun: tetap bisa keluar seperti sebelumnya', async ({ page }) => {
  await mulai(page);
  await page.locator('#lockForgot').click();
  await page.locator('#pinKeluar').click();
  await page.locator('#askOk').click();
  await expect.poll(() => keluar(page)).not.toBeNull();
});

// ---------- pindah ke keluarga pasangan ----------
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai', bal: 100000 }] };
const ISI = [{ id: 't1', koleksi: 'tx', isi: { type: 'out', amt: 15000, cat: 'Dapur & makan', date: '2026-12-01', who: 'Ibu' } },
  { id: 's1', koleksi: 'shop', isi: { name: 'Beras contoh', shop: 'Pasar' } }];

async function bukaAnggota(page) {
  await page.locator('#openSet').click();
  const d = page.locator('#agSec');
  if ((await d.getAttribute('open')) === null) await d.locator('summary').click();
  await expect(page.locator('#agList li')).toHaveCount(1);
}

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: pindah ke keluarga pasangan dari Pengaturan, catatan ikut`, async ({ page }) => {
      const log = await mulai(page, { l, bahasa, pin: false, mock: { pengaturan: PENGATURAN, isi: ISI } });
      await expect(page.locator('#gate')).toBeHidden();
      await bukaAnggota(page);
      await expect(page.locator('#agPindah')).toBeVisible();
      await page.locator('#agKode').fill('undg01');
      await page.locator('#agKode').press('Enter');
      await expect(page.locator('#gabDlg')).toBeVisible();
      await expect(page.locator('#setDlg')).toBeVisible();
      await expect(page.locator('#gabNama')).toHaveText(bahasa === 'en' ? /“Keluarga Undangan”/ : /Kode ini milik “Keluarga Undangan”/);
      await expect(page.locator('#gabBawaT')).toHaveText(bahasa === 'en' ? /^2 records and 1 wallet come along/ : /^2 catatan dan 1 dompet ikut pindah/);
      const hasil = [await periksaLayar(page, { bahasa, label: 'gabung', data: DATA, akar: '#gabDlg' })];
      for (const id of ['#gabGo', '#gabBatal']) expect((await page.locator(id).boundingBox()).height).toBeGreaterThanOrEqual(44);

      await page.locator('#gabGo').click();
      await expect(page.locator('#gabDlg')).toBeHidden();
      await expect(page.locator('#setDlg')).toBeHidden();
      await expect(page.locator('#toast')).toHaveText(bahasa === 'en' ? 'You have joined “Keluarga Undangan”.' : 'Anda sudah bergabung ke “Keluarga Undangan”.');
      expect(await page.evaluate(() => window.__RK_MOCK.pindah)).toEqual({ bawa: true, dipindah: 2 });
      await page.goto('./#belanja');
      await expect(page.locator('#sList li', { hasText: 'Beras contoh' })).toBeVisible();

      expect(log.supabase).toEqual([]);
      expect(log.luar).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });
  }
}

test('mulai baru ikut data pasangan: catatan lama tidak dipindah', async ({ page }) => {
  await mulai(page, { pin: false, mock: { pengaturan: PENGATURAN, isi: ISI } });
  await bukaAnggota(page);
  await page.locator('#agKode').fill('UNDG01');
  await page.locator('#agKodeGo').click();
  await page.locator('input[name="gabCara"][value="baru"]').check();
  await page.locator('#gabGo').click();
  await expect(page.locator('#gabDlg')).toBeHidden();
  expect(await page.evaluate(() => window.__RK_MOCK.pindah)).toEqual({ bawa: false, dipindah: 0 });
  await page.goto('./#belanja');
  await expect(page.locator('#sList li', { hasText: 'Beras contoh' })).toHaveCount(0);
});

test('link undangan saat sudah punya keluarga kosong membuka wizard gabung', async ({ page }) => {
  await mulai(page, { url: './?gabung=UNDG01', pin: false });
  await expect(page.locator('#gabDlg')).toBeVisible();
  await expect(page.locator('#gabKosong')).toBeVisible();
  await expect(page.locator('#gabPilih')).toBeHidden();
  await page.locator('#gabGo').click();
  await expect(page.locator('#gabDlg')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('rumahkita.undangan'))).toBeNull();
});

test('link undangan menunggu PIN dibuka dulu, dan Batal tidak mengubah apa pun', async ({ page }) => {
  await mulai(page, { url: './?gabung=UNDG01' });
  await expect(page.locator('#lock')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.locator('#gabDlg')).toBeHidden();
  await page.locator('#lockPin').fill('1234');
  await page.locator('#lockGo').click();
  await expect(page.locator('#gabDlg')).toBeVisible();
  await page.locator('#gabBatal').click();
  await expect(page.locator('#gabDlg')).toBeHidden();
  expect(await page.evaluate(() => window.__RK_MOCK.pindah || null)).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('rumahkita.undangan'))).toBeNull();
});

test('kode salah dan pesan server ditampilkan di wizard', async ({ page }) => {
  await mulai(page, { pin: false, mock: { galatPindah: 'Keluarga Anda sudah aktif, sedangkan keluarga pasangan belum. Minta pasangan bergabung ke keluarga Anda dengan kode keluarga Anda.' } });
  await bukaAnggota(page);
  await page.locator('#agKodeGo').click();
  await expect(page.locator('#agKodeInfo')).toHaveText('Isi kode keluarga pasangan dulu.');
  await page.locator('#agKode').fill('SALAH1');
  await page.locator('#agKodeGo').click();
  await expect(page.locator('#gabNama')).toHaveText('Link undangan ini sudah tidak berlaku.');
  await expect(page.locator('#gabGo')).toBeHidden();
  await page.locator('#gabBatal').click();
  await page.locator('#agKode').fill('UNDG01');
  await page.locator('#agKodeGo').click();
  await page.locator('#gabGo').click();
  await expect(page.locator('#gabInfo')).toHaveText(/sudah aktif, sedangkan keluarga pasangan belum/);
  await expect(page.locator('#gabDlg')).toBeVisible();
});

test('mode demo tidak menampilkan pindah keluarga', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./?demo=1');
  await expect(page.locator('#demoBar')).toBeVisible();
  await page.locator('#openSet').click();
  const d = page.locator('#agSec');
  if ((await d.getAttribute('open')) === null) await d.locator('summary').click();
  await expect(page.locator('#agPindah')).toBeHidden();
});
