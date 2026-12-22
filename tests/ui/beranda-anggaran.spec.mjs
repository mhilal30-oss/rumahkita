import { test, expect } from '@playwright/test';
import { siapkan, buka, periksaLayar, LEBAR, BAHASA } from './bantu.mjs';

// Beranda tidak mengulang isi Perlu tindakan; Anggaran mendahulukan amplop.
// Tanggal dikunci 14 Des 2026, tanpa tanggal gajian (periode 1–31 Des). Semua data karangan.
const TAGIHAN = [
  { id: 'b1', name: 'Listrik contoh', amt: 140000, day: 10, cat: 'Listrik', paid: [] }, // telat 4 hari
  { id: 'b2', name: 'Internet contoh', amt: 350000, day: 28, cat: 'Internet & pulsa', paid: [] }, // masih jauh
];
const CATAT = [
  { id: 't1', type: 'out', amt: 400000, cat: 'Dapur & makan', date: '2026-12-05', who: 'Ibu' },
  { id: 't2', type: 'out', amt: 900000, cat: 'Transport & bensin', date: '2026-12-06', who: 'Ayah' },
  { id: 't3', type: 'in', amt: 9000000, cat: 'Gaji', date: '2026-12-01', who: 'Ayah' },
];
const AMPLOP = { 'Dapur & makan': 1000000, 'Transport & bensin': 1000000 };

async function mulai(page, { bahasa = 'id', l = LEBAR[0] } = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ tagihan, catat, amplop }) => {
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', budgets: amplop },
      isi: [...tagihan.map(({ id, ...b }) => ({ id, koleksi: 'bills', isi: b })), ...catat.map(({ id, ...t }) => ({ id, koleksi: 'tx', isi: t }))],
    });
  }, { tagihan: TAGIHAN, catat: CATAT, amplop: AMPLOP });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}

test('tagihan telat hanya tampil di Perlu tindakan, dengan tautan yang menyebut tujuannya', async ({ page }) => {
  const log = await mulai(page);
  await expect(page.locator('#act')).toContainText('Bayar Listrik contoh');
  await expect(page.locator('#act a.go').first()).toHaveText('Ke tagihan');
  await expect(page.locator('#act')).not.toContainText('Tagihan telat:');
  await expect(page.locator('#hBills')).not.toContainText('Listrik contoh');
  await expect(page.locator('#hBills')).toContainText('Internet contoh');
  await expect(page.locator('#hAgenda')).not.toContainText('Listrik contoh');
  expect(log.konsol).toEqual([]);
});

test('kartu saldo menunjukkan jumlah yang perlu tindakan dan membawa ke daftarnya', async ({ page }) => {
  await mulai(page);
  const h = page.locator('#hAct');
  await expect(h).toBeVisible();
  await expect(h).toHaveText(/^\d+ perlu tindakan · Rp[\d.]+$/);
  expect((await h.boundingBox()).height).toBeGreaterThanOrEqual(44);
  // Di layar HP, ringkasan ini masih di layar pertama
  const k = await h.boundingBox();
  expect(k.y + k.height).toBeLessThanOrEqual(844);
  await h.click();
  await expect.poll(() => page.locator('#act').evaluate((e) => Math.round(e.getBoundingClientRect().top))).toBeLessThan(200);
});

test('Anggaran: amplop di atas dengan label status, analisis dilipat, jatah harian dari sisa amplop', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang/anggaran');
  const amp = page.locator('#uEnv');
  await expect(amp).toBeVisible();
  // Transport 900rb dari 1jt = 90%: diberi label teks, bukan hanya warna bar
  await expect(amp.locator('.tag', { hasText: 'Hampir habis' })).toHaveCount(1);
  for (const id of ['#uChart', '#anl', '#rekap']) {
    const d = page.locator(id).locator('xpath=ancestor::details[1]');
    await expect(d).not.toHaveAttribute('open', '');
  }
  const kebiasaan = page.locator('#anl').locator('xpath=ancestor::details[1]');
  await kebiasaan.locator('summary').click();
  // Sisa amplop: (1.000.000-400.000) + (1.000.000-900.000) = 700.000 untuk 18 hari (14–31 Des)
  await expect(page.locator('#anl')).toContainText('Jatah aman per hari');
  await expect(page.locator('#anl')).toContainText('Rp38.889');
  await expect(page.locator('#anl')).toContainText('Sisa amplop Rp700.000 untuk 18 hari sampai akhir bulan.');
});

for (const l of LEBAR) for (const bahasa of BAHASA) {
  test(`${l.nama} ${l.w}px, ${bahasa.toUpperCase()}: Beranda dan Anggaran tanpa scroll horizontal dan terjemahan lengkap`, async ({ page }) => {
    const log = await mulai(page, { bahasa, l });
    const h1 = await periksaLayar(page, { bahasa, label: 'beranda', data: ['Listrik contoh', 'Internet contoh', 'Keluarga Contoh', 'Ayah', 'Ibu'], akar: 'main' });
    await buka(page, 'uang/anggaran');
    for (const d of await page.locator('details.fold').all()) await d.locator('summary').click();
    const h2 = await periksaLayar(page, { bahasa, label: 'anggaran', data: ['Listrik contoh', 'Internet contoh', 'Keluarga Contoh', 'Ayah', 'Ibu'], akar: 'main' });
    expect([h1, h2].filter((h) => h.overflow || h.sisa.length)).toEqual([]);
    expect(log.konsol).toEqual([]);
  });
}
