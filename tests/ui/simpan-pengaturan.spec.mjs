// Tes Simpan per bagian di Pengaturan dan pertanyaan sebelum menutup dengan perubahan yang belum disimpan.
import { test, expect } from '@playwright/test';
import { LEBAR, BAHASA, siapkan, periksaLayar } from './bantu.mjs';

async function bukaSet(page) {
  await page.locator('#openSet').click();
  await expect(page.locator('#setDlg')).toBeVisible();
}
async function bukaBagian(page, sel) {
  const d = page.locator('#setForm details.sx', { has: page.locator(sel) });
  if ((await d.getAttribute('open')) === null) await d.locator('summary').click();
  await expect(d).toHaveAttribute('open', '');
  return d;
}
const tersimpan = (page) => page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan || {});

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: Simpan per bagian dan pertanyaan sebelum menutup`, async ({ page }) => {
      await page.setViewportSize({ width: l.w, height: l.h });
      const log = await siapkan(page, { tema: 'light', bahasa });
      await page.goto('./');
      await expect(page.locator('#gate')).toBeHidden();
      const hasil = [];

      // Ubah lalu simpan dari bagian itu: Pengaturan tetap terbuka.
      await bukaSet(page);
      const kel = await bukaBagian(page, '#stName');
      const tanda = kel.locator('summary .sxbelum');
      await expect(tanda).toBeHidden();
      await page.locator('#stName').fill('Keluarga Baru');
      await expect(tanda).not.toHaveAttribute('hidden');
      if (l.nama === 'hp') {
        // Di HP penanda terlihat di daftar menu.
        await page.locator('#stBack').click();
        await expect(tanda).toBeVisible();
        await kel.locator('summary').click();
      } else await expect(tanda).toBeVisible();
      await expect(tanda).toHaveText(bahasa === 'en' ? 'Not saved' : 'Belum disimpan');
      hasil.push(await periksaLayar(page, { bahasa, label: 'belum disimpan', data: ['Keluarga Baru'], akar: '#setDlg' }));
      const simpan = kel.locator('[data-simpan]');
      const kotak = await simpan.boundingBox();
      expect(kotak.height).toBeGreaterThanOrEqual(44);
      await simpan.click();
      await expect(page.locator('#setDlg')).toBeVisible();
      await expect(tanda).toHaveAttribute('hidden', '');
      expect((await tersimpan(page)).name).toBe('Keluarga Baru');

      // Ubah lalu tutup: ditanya. Buang perubahan mengembalikan isi lama.
      await page.locator('#stPay').fill('10');
      await page.locator('#setForm .sxhead .x').click();
      await expect(page.locator('#askDlg')).toBeVisible();
      await expect(page.locator('#askMsg')).toHaveText(bahasa === 'en' ? 'You have unsaved changes. Save before closing?' : 'Ada perubahan yang belum disimpan. Simpan sebelum menutup?');
      hasil.push(await periksaLayar(page, { bahasa, label: 'tanya simpan', data: [], akar: '#askDlg' }));
      await page.locator('#askDlg button[value="no"]').click();
      await expect(page.locator('#setDlg')).toBeHidden();
      expect((await tersimpan(page)).payday).not.toBe(10);
      await bukaSet(page);
      await bukaBagian(page, '#stName');
      await expect(page.locator('#stPay')).not.toHaveValue('10');

      // Ubah lalu tutup: pilih Simpan.
      await page.locator('#stPay').fill('10');
      await page.locator('#setForm .sxhead .x').click();
      await page.locator('#askOk').click();
      await expect(page.locator('#setDlg')).toBeHidden();
      expect((await tersimpan(page)).payday).toBe(10);

      // Tombol Batal di dialog tanya kembali seperti semula untuk dialog lain.
      expect(await page.locator('#askDlg button[value="no"]').textContent()).toBe(bahasa === 'en' ? 'Cancel' : 'Batal');

      expect(log.supabase).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });
  }
}

test('menutup tanpa perubahan tidak bertanya', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await bukaSet(page);
  await bukaBagian(page, '#stMenu');
  await page.locator('#setForm .sxhead .x').click();
  await expect(page.locator('#setDlg')).toBeHidden();
  await expect(page.locator('#askDlg')).toBeHidden();
});

test('Esc dengan perubahan bertanya, Esc lagi kembali mengedit', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await bukaSet(page);
  const d = await bukaBagian(page, '#stMenu');
  await d.locator('[data-mod]').first().click();
  await expect(d.locator('summary .sxbelum')).not.toHaveAttribute('hidden');
  await page.keyboard.press('Escape');
  await expect(page.locator('#askDlg')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#askDlg')).toBeHidden();
  await expect(page.locator('#setDlg')).toBeVisible();
  await expect(d.locator('summary .sxbelum')).not.toHaveAttribute('hidden');
});

test('Enter di kolom bagian menyimpan tanpa menutup', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await bukaSet(page);
  await bukaBagian(page, '#stName');
  await page.locator('#stMem').fill('Papa, Mama');
  await page.locator('#stMem').press('Enter');
  await expect(page.locator('#setDlg')).toBeVisible();
  expect((await tersimpan(page)).members).toBe('Papa, Mama');
});
