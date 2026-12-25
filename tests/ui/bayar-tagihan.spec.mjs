import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Data demo dan tagihan bergantung tanggal (periode gajian tgl 25). Jam dikunci supaya tes
// memberi hasil yang sama setiap hari, tidak gagal saat periode baru dimulai.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00')); });

// Critique ulang F7, F9, F10, F11, F15: dompet disebut saat lunas, lunas dari Beranda, hapus bisa diurungkan.
async function mulai(page, bahasa = 'id') {
  await page.setViewportSize({ width: 390, height: 844 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.goto('./?demo=1');
  await expect(page.locator('#hBar')).toBeVisible();
  // Tunggu kabar "data contoh" hilang supaya kabar berikutnya terbaca bersih
  await expect(page.locator('#toast')).not.toHaveClass(/\bon\b/, { timeout: 8000 });
  return log;
}

test('Beranda: tagihan di Perlu tindakan bisa ditandai lunas di tempat, kabar menyebut dompet, Urungkan membatalkan', async ({ page }) => {
  const log = await mulai(page);
  const tombol = page.locator('#act [data-paynow]').first();
  await expect(tombol).toHaveText('Tandai lunas');
  expect((await tombol.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const id = await tombol.getAttribute('data-paynow');
  const n = await page.locator('#act li').count();
  await tombol.click();
  const t = page.locator('#toast');
  await expect(t).toContainText(/^Lunas: .+ · Rp[\d.]+ dari \S+/);
  await expect(t.locator('button')).toHaveText(['Ganti dompet', 'Urungkan']);
  await expect(page.locator(`#act [data-paynow="${id}"]`)).toHaveCount(0);
  await expect(page.locator('#act li')).toHaveCount(n - 1);
  await t.locator('button', { hasText: 'Urungkan' }).click();
  await expect(page.locator(`#act [data-paynow="${id}"]`)).toHaveCount(1);
  expect(log.konsol).toEqual([]);
});

test('hapus tagihan langsung dengan Urungkan, tanpa dialog konfirmasi', async ({ page }) => {
  await mulai(page);
  await page.goto('./?demo=1#tagihan');
  const e = page.locator('#bList [data-edit^="bills:"]').first();
  const key = await e.getAttribute('data-edit');
  await e.click();
  const hapus = page.locator('#editDlg button[value="del"]');
  await expect(hapus).toHaveClass(/dangerlink/);
  await hapus.click();
  await expect(page.locator('#askDlg')).toBeHidden();
  await expect(page.locator(`[data-edit="${key}"]`)).toHaveCount(0);
  await page.locator('#toast button', { hasText: 'Urungkan' }).click();
  await expect(page.locator(`[data-edit="${key}"]`)).toHaveCount(1);
});

test('dialog konfirmasi: Batal di kiri, Hapus di kanan', async ({ page }) => {
  await mulai(page);
  await page.evaluate(() => { ask('Contoh?', 'Hapus') });
  const b = page.locator('#askDlg .row2 button');
  await expect(b).toHaveText(['Batal', 'Hapus']);
  await page.locator('#askDlg button[value="no"]').click();
});

test('versi Inggris: tombol dan kabar lunas', async ({ page }) => {
  await mulai(page, 'en');
  await page.locator('#act [data-paynow]').first().click();
  await expect(page.locator('#toast')).toContainText(/^Paid: .+ · Rp[\d.]+ from \S+/);
  await expect(page.locator('#toast button')).toHaveText(['Change wallet', 'Undo']);
});
