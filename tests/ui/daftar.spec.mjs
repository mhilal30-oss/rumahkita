// Alur daftar: langsung masuk, salah ketik email, dan kirim ulang konfirmasi. Semua email di sini karangan.
import { test, expect } from '@playwright/test';
import { LEBAR, BAHASA, TEMA, siapkan, periksaLayar } from './bantu.mjs';

const HP = LEBAR[0];

async function mulai(page, { mock = {}, l = HP, tema = 'light', bahasa = 'id', daftar = true } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  const log = await siapkan(page, { tema, bahasa, skenario: 'masuk' });
  await page.addInitScript((m) => {
    Object.assign(window.__RK_MOCK, m);
    // Pencatat event Pixel: skrip Meta tidak pernah dimuat di tes.
    window.__px = []; window.fbq = (...a) => window.__px.push(a[1]);
  }, mock);
  await page.goto(daftar ? './?daftar=1' : './');
  await expect(page.locator('#pwEmail')).toBeVisible();
  return log;
}
async function isi(page, email) {
  await page.locator('#pwEmail').fill(email);
  await page.locator('#pwPass').fill('contoh-sandi-1');
  if (await page.locator('#pwPass2').isVisible()) await page.locator('#pwPass2').fill('contoh-sandi-1');
  await page.locator('#pwGo').click();
}
const panggilan = (page, nama) => page.evaluate((n) => window.__RK_MOCK.panggilan.filter((p) => p.auth === n), nama);
const pixel = (page) => page.evaluate(() => window.__px);

test('tanpa konfirmasi email, pendaftar langsung ke Buat keluarga', async ({ page }) => {
  const log = await mulai(page, { mock: { daftar: 'langsung' } });
  await isi(page, 'contoh@gmail.com');
  await expect(page.locator('#fBuat')).toBeVisible();
  await expect(page.locator('#pwResend')).toBeHidden();
  expect((await pixel(page)).filter((e) => e === 'CompleteRegistration')).toHaveLength(1);
  expect(log.konsol).toEqual([]);
});

test('salah ketik domain ditanyakan, lalu dibetulkan dengan satu ketukan', async ({ page }) => {
  await mulai(page, { mock: { daftar: 'langsung' } });
  await isi(page, 'contoh@gmial.com');
  await expect(page.locator('#pwTypo')).toContainText('Maksud Anda contoh@gmail.com?');
  await expect(page.locator('#pwTypoYa')).toBeFocused();
  expect(await panggilan(page, 'signUp')).toHaveLength(0);
  await page.locator('#pwTypoYa').click();
  await expect(page.locator('#fBuat')).toBeVisible();
  expect((await panggilan(page, 'signUp')).map((p) => p.email)).toEqual(['contoh@gmail.com']);
});

test('email yang memang benar tetap bisa dipakai', async ({ page }) => {
  await mulai(page, { mock: { daftar: 'langsung' } });
  await isi(page, 'contoh@gmal.com');
  await page.locator('#pwTypoNo').click();
  await expect(page.locator('#fBuat')).toBeVisible();
  expect((await panggilan(page, 'signUp')).map((p) => p.email)).toEqual(['contoh@gmal.com']);
});

for (const [email, saran] of [
  ['a@gamil.com', 'a@gmail.com'], ['a@gmail.con', 'a@gmail.com'], ['a@gmai.com', 'a@gmail.com'], ['a@gmail.co.id', 'a@gmail.com'], ['a@yaho.com', 'a@yahoo.com'], ['a@Gmaill.com', 'a@gmail.com'],
  ['a@gmail.com', ''], ['a@ymail.com', ''], ['a@mail.com', ''], ['a@yahoo.co.id', ''], ['a@kantor-contoh.co.id', ''],
]) {
  test(`saran untuk ${email}: ${saran || 'tidak ada'}`, async ({ page }) => {
    await mulai(page);
    await isi(page, email);
    if (saran) await expect(page.locator('#pwTypoE')).toHaveText(saran);
    else { await expect.poll(async () => (await panggilan(page, 'signUp')).length).toBe(1); await expect(page.locator('#pwTypo')).toBeHidden(); }
  });
}

test('kalau konfirmasi masih diwajibkan, tombol kirim ulang muncul dengan hitung mundur', async ({ page }) => {
  await mulai(page);
  await isi(page, 'contoh@gmail.com');
  await expect(page.locator('#pwInfo')).toContainText('Akun dibuat. Buka email contoh@gmail.com');
  await expect(page.locator('#pwResend')).toBeDisabled();
  await expect(page.locator('#pwResend')).toContainText('Kirim ulang dalam');
});

test('masuk dengan email yang belum dikonfirmasi bisa minta kirim ulang', async ({ page }) => {
  await mulai(page, { daftar: false, mock: { galatMasuk: 'Email not confirmed' } });
  await isi(page, 'contoh@gmail.com');
  await expect(page.locator('#pwInfo')).toContainText('Email ini belum dikonfirmasi.');
  await expect(page.locator('#pwInfo')).not.toContainText('Supabase');
  await page.locator('#pwResend').click();
  await expect(page.locator('#pwInfo')).toContainText('Tautan konfirmasi sudah dikirim ulang ke contoh@gmail.com.');
  await expect(page.locator('#pwResend')).toBeDisabled();
  expect(await panggilan(page, 'resend')).toMatchObject([{ type: 'signup', email: 'contoh@gmail.com' }]);
  await page.locator('#pwEmail').fill('lain@gmail.com');
  await expect(page.locator('#pwResend')).toBeHidden();
});

test('kirim ulang yang dibatasi server memakai hitungan dari server', async ({ page }) => {
  await mulai(page, { daftar: false, mock: { galatMasuk: 'Email not confirmed', galatUlang: 'For security purposes, you can only request this after 42 seconds.' } });
  await isi(page, 'contoh@gmail.com');
  await page.locator('#pwResend').click();
  await expect(page.locator('#pwInfo')).toContainText('Terlalu sering mencoba.');
  await expect(page.locator('#pwResend')).toContainText(/Kirim ulang dalam (42|41|40) detik/);
});

test('email yang sudah terdaftar diarahkan ke Masuk dan tidak dihitung sebagai pendaftaran', async ({ page }) => {
  await mulai(page, { mock: { daftar: 'terdaftar' } });
  await isi(page, 'contoh@gmail.com');
  await expect(page.locator('#pwInfo')).toContainText('Email ini sudah terdaftar.');
  await expect(page.locator('#pwTitle')).toHaveText('Masuk ke Rumah Kita');
  await expect(page.locator('#pwEmail')).toHaveValue('contoh@gmail.com');
  expect(await pixel(page)).not.toContain('CompleteRegistration');
});

for (const l of LEBAR) for (const tema of TEMA) for (const bahasa of BAHASA) {
  test(`tampilan ${l.nama} ${tema} ${bahasa}`, async ({ page }) => {
    const log = await mulai(page, { l, tema, bahasa });
    const hasil = [], data = ['contoh@gmail.com', 'contoh@gmial.com'];
    const cek = async (nama, tombol) => {
      for (const t of tombol) expect((await page.locator(t).boundingBox()).height).toBeGreaterThanOrEqual(44);
      hasil.push(await periksaLayar(page, { bahasa, label: nama, data, akar: '#gate' }));
      if (process.env.FOTO) await page.screenshot({ path: `${process.env.FOTO}/${nama}-${l.nama}-${tema}-${bahasa}.png`, fullPage: true });
    };
    await isi(page, 'contoh@gmial.com');
    await expect(page.locator('#pwTypo')).toBeVisible();
    await cek('salahketik', ['#pwTypoYa', '#pwTypoNo']);
    await page.locator('#pwTypoYa').click();
    await expect(page.locator('#pwResend')).toBeVisible();
    await cek('kirimulang', ['#pwResend']);
    await page.evaluate(() => { window.__RK_MOCK.galatMasuk = 'Email not confirmed'; });
    await isi(page, 'contoh@gmail.com');
    await expect(page.locator('#pwInfo')).toContainText(bahasa === 'en' ? 'not confirmed yet' : 'belum dikonfirmasi');
    await cek('belumkonfirmasi', ['#pwResend']);
    for (const h of hasil) { expect(h.overflow, h.label).toBeNull(); expect(h.sisa, h.label).toEqual([]); }
    expect(log.konsol).toEqual([]);
    expect(log.supabase).toEqual([]);
  });
}
