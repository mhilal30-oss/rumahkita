// Tes tampilan bagian Pengaturan › Unduh atau hapus data: unduh JSON/CSV, konfirmasi hapus akun
// dan hapus keluarga. Supabase diganti tiruan; fungsi hapus-akun di tiruan selalu menjawab gagal,
// jadi aplikasi tidak pernah benar-benar menghapus apa pun di tes ini.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import { LEBAR, BAHASA, siapkan, periksaLayar, teksData, buka } from './bantu.mjs';

async function isiDataContoh(page) {
  await page.locator('#seed').click();
  await page.waitForFunction(() => (window.__RK_MOCK.db.data || []).some((r) => r.isi && r.isi.task === 'Buang sampah'), null, { timeout: 30_000 });
  await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {});
}

async function bukaBagian(page) {
  await page.locator('#openSet').click();
  await expect(page.locator('#setDlg')).toBeVisible();
  if (await page.locator('#stBack').isVisible()) await page.locator('#stBack').click();
  const d = page.locator('#hdSec');
  if ((await d.getAttribute('open')) === null) await d.locator('summary').click();
  await expect(d).toHaveAttribute('open', '');
}

async function unduh(page, tombol) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(tombol).click()]);
  return { nama: dl.suggestedFilename(), isi: await fs.readFile(await dl.path(), 'utf8') };
}

const panggilan = (page) => page.evaluate(() => window.__RK_MOCK.panggilan.filter((p) => p.fungsi));

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: unduh data dan konfirmasi hapus`, async ({ page }) => {
      await page.setViewportSize({ width: l.w, height: l.h });
      const log = await siapkan(page, { tema: 'light', bahasa });
      await page.goto('./');
      await expect(page.locator('#gate')).toBeHidden();
      await isiDataContoh(page);
      const data = await teksData(page);
      const jumlah = await page.evaluate(() => window.__RK_MOCK.db.data.length);
      const namaKel = await page.evaluate(() => window.__RK_MOCK.db.keluarga[0].nama);
      const hasil = [];

      await bukaBagian(page);
      await expect(page.locator('#hdKelRow')).toBeVisible(); // akun tiruan adalah pemilik
      hasil.push(await periksaLayar(page, { bahasa, label: 'Data dan akun', data, akar: '#setDlg' }));

      const j = await unduh(page, '#hdJson');
      expect(j.nama).toMatch(/^rumahkita-data-\d{4}-\d{2}-\d{2}\.json$/);
      const isi = JSON.parse(j.isi);
      expect(isi.app).toBe('rumahkita');
      expect(isi.keluarga.nama).toBe(namaKel);
      expect(isi.akun.email).toBe('contoh@example.com');
      expect(isi.catatan.length).toBe(jumlah);
      expect(isi.anggota).toEqual([expect.objectContaining({ peran: 'pemilik', saya: true })]);
      for (const k of ['pesanan', 'pemakaian_ai']) expect(Array.isArray(isi[k])).toBe(true);

      const c = await unduh(page, '#hdCsv');
      expect(c.nama).toMatch(/\.csv$/);
      expect(c.isi.startsWith('﻿koleksi,id,diubah_pada,')).toBe(true);
      expect(c.isi.split('\r\n').length).toBe(jumlah + 1);

      // Hapus akun: tombol baru aktif setelah kata konfirmasi diketik persis.
      const kata = bahasa === 'en' ? 'DELETE' : 'HAPUS';
      await page.locator('#hdAkun').click();
      await expect(page.locator('#hdDlg')).toBeVisible();
      await expect(page.locator('#hdOk')).toBeDisabled();
      await page.locator('#hdIn').fill(kata.toLowerCase());
      await expect(page.locator('#hdOk')).toBeDisabled();
      await page.locator('#hdIn').fill(kata);
      await expect(page.locator('#hdOk')).toBeEnabled();
      hasil.push(await periksaLayar(page, { bahasa, label: 'dialog hapus akun', data, akar: '#hdDlg' }));
      await page.locator('#hdOk').click();
      await expect(page.locator('#hdErr')).toBeVisible(); // tiruan menjawab gagal
      hasil.push(await periksaLayar(page, { bahasa, label: 'dialog hapus akun, gagal', data, akar: '#hdDlg' }));
      expect(await panggilan(page)).toEqual([{ fungsi: 'hapus-akun', body: { aksi: 'akun', konfirmasi: 'HAPUS' } }]);
      await page.keyboard.press('Escape');

      // Hapus keluarga: konfirmasi dengan nama keluarga.
      await bukaBagian(page);
      await page.locator('#hdKel').click();
      await expect(page.locator('#hdOk')).toBeDisabled();
      await page.locator('#hdIn').fill(namaKel);
      await expect(page.locator('#hdOk')).toBeEnabled();
      hasil.push(await periksaLayar(page, { bahasa, label: 'dialog hapus keluarga', data: [...data, namaKel], akar: '#hdDlg' }));
      await page.locator('#hdOk').click();
      await expect(page.locator('#hdErr')).toBeVisible();
      expect((await panggilan(page))[1]).toEqual({ fungsi: 'hapus-akun', body: { aksi: 'keluarga', konfirmasi: namaKel } });
      await page.keyboard.press('Escape');

      // Kosongkan catatan: keluarga dan status lunas tetap, konfirmasi dengan nama keluarga.
      await bukaBagian(page);
      await expect(page.locator('#hdKelRow')).toContainText(bahasa === 'en' ? /pay again/ : /bayar lagi/);
      await page.locator('#hdCat').click();
      await expect(page.locator('#hdT')).toHaveText(bahasa === 'en' ? 'Clear all records' : 'Kosongkan semua catatan');
      await expect(page.locator('#hdOk')).toBeDisabled();
      await page.locator('#hdIn').fill(namaKel);
      await expect(page.locator('#hdOk')).toBeEnabled();
      hasil.push(await periksaLayar(page, { bahasa, label: 'dialog kosongkan catatan', data: [...data, namaKel], akar: '#hdDlg' }));
      await page.locator('#hdOk').click();
      await expect(page.locator('#hdErr')).toBeVisible();
      expect((await panggilan(page))[2]).toEqual({ fungsi: 'hapus-akun', body: { aksi: 'catatan', konfirmasi: namaKel } });

      expect(log.supabase).toEqual([]);
      expect(log.luar).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });
  }
}

test('anggota biasa tidak melihat tombol hapus keluarga', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await page.evaluate(() => {
    const a = window.__RK_MOCK.db.anggota;
    a[0].peran = 'anggota';
    a.push({ keluarga_id: a[0].keluarga_id, user_id: '00000000-0000-4000-8000-0000000000b2', peran: 'pemilik' });
  });
  await bukaBagian(page);
  await expect(page.locator('#hdAkunInfo')).toHaveText(/Catatan keluarga tetap ada untuk anggota lain/);
  await expect(page.locator('#hdKelRow')).toBeHidden();
  await expect(page.locator('#hdCatRow')).toBeHidden();
});

test('demo: unduh jalan tanpa backend, hapus tidak tersedia', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const log = await siapkan(page, { tema: 'light', bahasa: 'id', skenario: 'masuk' });
  await page.goto('./?demo=1');
  await expect(page.locator('#demoBar')).toBeVisible();
  await buka(page, 'beranda');
  await bukaBagian(page);
  const j = await unduh(page, '#hdJson');
  expect(JSON.parse(j.isi).catatan.length).toBeGreaterThan(0);
  await page.locator('#hdAkun').click();
  await expect(page.locator('#hdDlg')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('tidak tersedia di mode demo');
  expect(await page.evaluate(() => (window.__RK_MOCK && window.__RK_MOCK.panggilan) || [])).toEqual([]);
  expect(log.supabase).toEqual([]);
  expect(log.konsol).toEqual([]);
});
