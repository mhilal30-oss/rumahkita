// Onboarding 60 detik setelah keluarga baru dibuat. Supabase diganti tiruan; semua data contoh.
import { test, expect } from '@playwright/test';
import { siapkan, periksaLayar, LEBAR, BAHASA } from './bantu.mjs';

async function buatKeluarga(page, { l = LEBAR[0], bahasa = 'id', lunas = true, coba = true } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  const log = await siapkan(page, { tema: 'light', bahasa, skenario: 'keluarga' });
  await page.addInitScript(([lunas, coba]) => { window.__RK_MOCK.buatLunas = lunas; window.__RK_MOCK.tanpaCoba = !coba; }, [lunas, coba]);
  await page.goto('./');
  await page.locator('#kNama').fill('Keluarga Contoh');
  await page.locator('#fBuat button').click();
  await expect(page.locator('#onbDlg')).toBeVisible();
  return log;
}
const pengaturan = (page) => page.evaluate(() => window.__RK_MOCK.db.keluarga[0].pengaturan);

for (const l of LEBAR) {
  for (const bahasa of BAHASA) {
    test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: tiga langkah onboarding menyimpan profil, dompet, dan gajian`, async ({ page }) => {
      const log = await buatKeluarga(page, { l, bahasa });
      const data = ['Keluarga Contoh', 'CNTH01', 'Jago contoh'];
      const hasil = [await periksaLayar(page, { bahasa, label: 'langkah 1', data, akar: '#onbDlg' })];
      await expect(page.locator('#onbStep')).toHaveText(bahasa === 'en' ? 'Step 1 of 3' : 'Langkah 1 dari 3');
      await page.locator('input[name="onbProf"][value="pasangan"]').check();
      await page.locator('#onbNext').click();

      await expect(page.locator('#onbWal')).toBeFocused();
      await page.locator('#onbWal').fill('Jago contoh');
      await page.locator('#onbBal').fill('2.500.000');
      await page.locator('#onbPay').fill('25');
      hasil.push(await periksaLayar(page, { bahasa, label: 'langkah 2', data, akar: '#onbDlg' }));
      await page.locator('#onbNext').click();

      await expect(page.locator('#onbCode')).toHaveText('CNTH01');
      await expect(page.locator('#onbWa')).toHaveAttribute('href', /wa\.me\/\?text=.*gabung%3DCNTH01/);
      hasil.push(await periksaLayar(page, { bahasa, label: 'langkah 3', data, akar: '#onbDlg' }));
      for (const id of ['#onbNext', '#onbWa']) expect((await page.locator(id).boundingBox()).height).toBeGreaterThanOrEqual(44);

      const p = await pengaturan(page);
      expect(p.menuOff).toEqual(['anak', 'sehat', 'rumah']);
      expect(p.wallets).toHaveLength(1);
      expect(p.wallets[0]).toMatchObject({ name: 'Jago contoh', bal: 2500000 });
      expect(p.payday).toBe(25);
      expect(p.started).toBe(true);

      await page.locator('#onbNext').click();
      await expect(page.locator('#onbDlg')).toBeHidden();
      await expect(page.locator('#gate')).toBeHidden();
      await expect(page.locator('#welcome')).toBeHidden();
      // Menu Anak disembunyikan untuk pasangan baru, tetap bisa dinyalakan di Pengaturan.
      await expect(page.locator('#bnav a[href="#anak"], #nav a[href="#anak"]').first()).toBeHidden();

      expect(log.supabase).toEqual([]);
      expect(log.luar).toEqual([]);
      expect(log.konsol).toEqual([]);
      expect(hasil.filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    });
  }
}

test('Lewati menutup onboarding tanpa mengubah pengaturan, kartu sambutan tetap ada', async ({ page }) => {
  await buatKeluarga(page);
  await page.locator('#onbSkip').click();
  await expect(page.locator('#onbDlg')).toBeHidden();
  expect(await pengaturan(page)).toEqual({});
  await expect(page.locator('#welcome')).toBeVisible();
});

test('Escape menutup onboarding', async ({ page }) => {
  await buatKeluarga(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#onbDlg')).toBeHidden();
});

test('profil keluarga lengkap menyalakan semua menu, tanggal gajian salah ditolak', async ({ page }) => {
  await buatKeluarga(page);
  await page.locator('input[name="onbProf"][value="lengkap"]').check();
  await page.locator('#onbNext').click();
  await page.locator('#onbPay').fill('40');
  await page.locator('#onbNext').click();
  await expect(page.locator('#onbInfo')).toHaveText('Tanggal gajian diisi 1 sampai 31.');
  await page.locator('#onbPay').fill('');
  await page.locator('#onbNext').click();
  await expect(page.locator('#onbCode')).toBeVisible();
  const p = await pengaturan(page);
  expect(p.menuOff).toEqual([]);
  expect(p.wallets[0].name).toBe('Rekening utama');
});

test('keluarga yang belum aktif tetap melihat onboarding, lalu halaman aktivasi', async ({ page }) => {
  await buatKeluarga(page, { lunas: false, coba: false });
  await page.locator('#onbNext').click();
  await page.locator('#onbNext').click();
  await page.locator('#onbNext').click();
  await expect(page.locator('#onbDlg')).toBeHidden();
  await expect(page.locator('#gate [data-g="bayar"]')).toBeVisible();
});

test('onboarding tidak muncul untuk keluarga yang sudah ada maupun mode demo', async ({ page }) => {
  await siapkan(page, { tema: 'light', bahasa: 'id' });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await expect(page.locator('#onbDlg')).toBeHidden();
  await page.goto('./?demo=1');
  await expect(page.locator('#demoBar')).toBeVisible();
  await expect(page.locator('#onbDlg')).toBeHidden();
});
