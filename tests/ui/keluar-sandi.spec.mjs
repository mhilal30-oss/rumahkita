// Tes tombol Keluar (dengan konfirmasi, hanya di perangkat ini) dan ikon mata di kolom kata sandi.
import { test, expect } from '@playwright/test';
import { LEBAR, BAHASA, siapkan, periksaLayar } from './bantu.mjs';

// Keluar memuat ulang halaman. Pembacaan yang terputus olehnya dianggap belum ada hasil, lalu poll mencoba lagi.
const keluarTercatat = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('rk_keluar') || 'null'))
  .catch((e) => { if (/context was destroyed/i.test(e.message)) return undefined; throw e; });

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: ikon mata menampilkan dan menyembunyikan kata sandi`, async ({ page }) => {
      await page.setViewportSize({ width: l.w, height: l.h });
      const log = await siapkan(page, { tema: 'light', bahasa, skenario: 'masuk' });
      await page.goto('./');
      const sandi = page.locator('#pwPass');
      const mata = page.locator('[aria-controls="pwPass"]');
      await expect(sandi).toHaveAttribute('type', 'password');
      await expect(mata).toHaveAttribute('aria-label', bahasa === 'en' ? 'Show password' : 'Tampilkan kata sandi');
      const kotak = await mata.boundingBox();
      expect(kotak.width).toBeGreaterThanOrEqual(44);
      expect(kotak.height).toBeGreaterThanOrEqual(44);

      await sandi.fill('rahasia123');
      await mata.click();
      await expect(sandi).toHaveAttribute('type', 'text');
      await expect(mata).toHaveAttribute('aria-pressed', 'true');
      await expect(mata).toHaveAttribute('aria-label', bahasa === 'en' ? 'Hide password' : 'Sembunyikan kata sandi');
      await expect(sandi).toBeFocused();
      const hasil = [await periksaLayar(page, { bahasa, label: 'kata sandi terlihat', data: ['rahasia123'], akar: '#gate' })];

      // Dikirim: kata sandi disembunyikan lagi.
      await page.locator('#pwEmail').fill('contoh@example.com');
      await page.locator('#fPw').evaluate((f) => f.requestSubmit());
      await expect(sandi).toHaveAttribute('type', 'password');
      await expect(mata).toHaveAttribute('aria-pressed', 'false');

      expect(log.supabase).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });

    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: Keluar perlu konfirmasi dan hanya di perangkat ini`, async ({ page }) => {
      await page.setViewportSize({ width: l.w, height: l.h });
      const log = await siapkan(page, { tema: 'light', bahasa });
      await page.goto('./');
      await expect(page.locator('#gate')).toBeHidden();

      const buka = async () => {
        if (l.nama === 'hp') {
          await expect(page.locator('#navKeluar')).toBeHidden();
          // Di HP, Keluar ada di Pengaturan > Akun (tidak lagi di lembar Lainnya, jauh dari Tutup)
          // Setelah Batal, Pengaturan masih terbuka: langsung pakai tombol Keluar di sana.
          if (!(await page.locator('#setDlg').evaluate((d) => d.open))) {
            await page.locator('#moreBtn').click();
            await expect(page.locator('#moreDlg')).not.toContainText(/Keluar dari akun|Sign out/);
            await page.keyboard.press('Escape');
            await page.locator('#openSet').click();
          }
          await page.locator('#btnLogout').evaluate((b) => b.closest('details').open = true);
          await page.locator('#btnLogout').click();
        } else {
          await expect(page.locator('#navKeluar')).toBeVisible();
          await page.locator('#navKeluar').click();
        }
        await expect(page.locator('#askDlg')).toBeVisible();
      };

      // Batal: tetap masuk.
      await buka();
      const hasil = [await periksaLayar(page, { bahasa, label: 'konfirmasi keluar', data: [], akar: '#askDlg' })];
      await page.locator('#askDlg button[value="no"]').click();
      await expect(page.locator('#askDlg')).toBeHidden();
      expect(await keluarTercatat(page)).toBeNull();

      // Keluar: hanya sesi di perangkat ini.
      await buka();
      await page.locator('#askOk').click();
      await expect.poll(() => keluarTercatat(page)).toEqual({ scope: 'local' });

      expect(log.supabase).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });
  }
}

test('kata sandi di Pengaturan juga punya ikon mata', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await page.locator('#openSet').click();
  const mata = page.locator('[aria-controls="stPw"]');
  await expect(mata).toHaveCount(1);
  await page.locator('#stPw').evaluate((i) => { i.value = 'rahasia123'; });
  await mata.evaluate((b) => b.click());
  await expect(page.locator('#stPw')).toHaveAttribute('type', 'text');
});
