// Tes tampilan: semua halaman, Pengaturan, dan layar masuk di 390px dan 1366px,
// bahasa Indonesia dan Inggris, tema terang dan gelap. Supabase diganti tiruan (tests/mock/supabase.js).
import { test, expect } from '@playwright/test';
import { LEBAR, BAHASA, TEMA, HALAMAN, siapkan, periksaLayar, teksData, buka } from './bantu.mjs';

const ringkas = (hasil) => hasil.filter((h) => h.overflow || h.sisa.length)
  .map((h) => `${h.label}: ${h.overflow ? 'scroll horizontal ' + h.overflow + '. ' : ''}${h.sisa.length ? 'sisa teks Indonesia: ' + h.sisa.slice(0, 6).map((s) => `"${s}"`).join(', ') : ''}`);

async function isiDataContoh(page) {
  await page.locator('#seed').click();
  // Data contoh selesai saat tugas rumah terakhir ("Buang sampah") tersimpan.
  await page.waitForFunction(() => (window.__RK_MOCK.db.data || []).some((r) => r.isi && r.isi.task === 'Buang sampah'), null, { timeout: 30_000 });
  await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {});
}

for (const l of LEBAR) for (const bahasa of BAHASA) for (const tema of TEMA) {
  const nama = `${l.nama} ${l.w}px, ${bahasa.toUpperCase()}, ${tema === 'light' ? 'terang' : 'gelap'}`;

  test.describe(nama, () => {
    test.use({ viewport: { width: l.w, height: l.h }, colorScheme: tema });

    test('semua halaman dan Pengaturan', async ({ page }) => {
      const log = await siapkan(page, { tema, bahasa });
      await page.goto('./');
      await expect(page.locator('#gate')).toBeHidden();
      const hasil = [];
      // Beranda kosong (sebelum ada data) juga diperiksa.
      hasil.push(await periksaLayar(page, { bahasa, label: 'beranda kosong', data: [] }));
      await isiDataContoh(page);
      const data = await teksData(page);

      for (const h of HALAMAN) {
        await buka(page, h);
        hasil.push(await periksaLayar(page, { bahasa, label: h, data, akar: 'body' }));
      }

      // Pengaturan: setiap bagian dibuka satu per satu.
      await buka(page, 'beranda');
      await page.locator('#openSet').click();
      await expect(page.locator('#setDlg')).toBeVisible();
      const n = await page.locator('#setForm details.sx').count();
      expect(n).toBeGreaterThan(5);
      for (let i = 0; i < n; i++) {
        const d = page.locator('#setForm details.sx').nth(i);
        if (await page.locator('#stBack').isVisible()) await page.locator('#stBack').click();
        const judul = (await d.locator('summary').textContent()).trim();
        await d.locator('summary').click();
        await expect(d).toHaveAttribute('open', '');
        hasil.push(await periksaLayar(page, { bahasa, label: 'Pengaturan › ' + judul, data, akar: '#setDlg' }));
      }
      await page.keyboard.press('Escape');

      // Menu Lainnya di HP.
      if (l.w < 700) {
        await page.locator('#moreBtn').click();
        hasil.push(await periksaLayar(page, { bahasa, label: 'menu Lainnya', data, akar: '#moreDlg' }));
        await page.locator('#moreClose').click();
      }

      expect(log.supabase, 'tidak boleh ada panggilan ke Supabase asli').toEqual([]);
      expect(log.luar, 'tidak boleh ada permintaan ke luar yang tidak dikenal').toEqual([]);
      expect(log.konsol, 'tidak boleh ada error di konsol').toEqual([]);
      expect(ringkas(hasil), 'tanpa scroll horizontal dan tanpa sisa teks Indonesia').toEqual([]);
    });

    test('layar masuk, pilih keluarga, dan pembayaran', async ({ page }) => {
      const hasil = [];
      for (const [skenario, layar] of [['masuk', 'masuk'], ['keluarga', 'keluarga'], ['bayar', 'bayar']]) {
        const p = await page.context().newPage();
        const log = await siapkan(p, { tema, bahasa, skenario });
        await p.goto('./');
        await expect(p.locator(`#gate [data-g="${layar}"]`)).toBeVisible();
        if (skenario === 'masuk') {
          hasil.push(await periksaLayar(p, { bahasa, label: 'masuk', data: [], akar: '#gate' }));
          await p.locator('#pwMode').click();
          hasil.push(await periksaLayar(p, { bahasa, label: 'daftar', data: [], akar: '#gate' }));
        } else {
          hasil.push(await periksaLayar(p, { bahasa, label: layar, data: ['Keluarga Contoh', 'CNTH01'], akar: '#gate' }));
        }
        expect(log.supabase, skenario + ': tanpa Supabase asli').toEqual([]);
        expect(log.luar, skenario + ': tanpa permintaan luar').toEqual([]);
        expect(log.konsol, skenario + ': tanpa error konsol').toEqual([]);
        await p.close();
      }
      expect(ringkas(hasil)).toEqual([]);
    });
  });
}

// Mode demo (?demo=1) tidak boleh memanggil backend sama sekali.
for (const l of LEBAR) {
  test(`demo tanpa backend, ${l.nama} ${l.w}px`, async ({ page }) => {
    await page.setViewportSize({ width: l.w, height: l.h });
    const log = await siapkan(page, { tema: 'light', bahasa: 'id', skenario: 'masuk' });
    await page.goto('./?demo=1');
    await expect(page.locator('#demoBar')).toBeVisible();
    for (const h of HALAMAN) await buka(page, h);
    await page.locator('#openSet').click();
    await expect(page.locator('#setDlg')).toBeVisible();
    await page.keyboard.press('Escape');
    // Coba simpan satu catatan: di demo tidak boleh terkirim ke server.
    await buka(page, 'uang/catat');
    await page.locator('#txMode [data-m="ketik"]').click();
    await page.locator('#txAmt').fill('25000');
    await page.locator('#txForm button.btn').click();
    await page.waitForTimeout(400);
    const tiruan = await page.evaluate(() => (window.__RK_MOCK && window.__RK_MOCK.panggilan) || []);
    expect(log.supabase, 'demo tidak boleh menghubungi Supabase').toEqual([]);
    expect(tiruan, 'demo tidak boleh memakai klien Supabase').toEqual([]);
    expect(log.luar).toEqual([]);
    expect(log.konsol).toEqual([]);
  });
}
