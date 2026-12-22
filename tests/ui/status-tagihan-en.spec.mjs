import { test, expect } from '@playwright/test';
import { siapkan } from './bantu.mjs';

// Status tagihan telat di tag Perlu tindakan ("Telat 4 hari") di versi Inggris.
// Tanggal dikunci supaya hasilnya sama setiap hari. Data karangan.
const TAGIHAN = [
  { id: 'b1', name: 'Listrik contoh', amt: 140000, day: 10, cat: 'Listrik', paid: [] },
  { id: 'b2', name: 'Air contoh', amt: 90000, day: 13, cat: 'Listrik', paid: [] },
  { id: 'b3', name: 'Internet contoh', amt: 350000, day: 16, cat: 'Listrik', paid: [] },
];

for (const [bahasa, teks] of [['en', ['Late by 4 days', 'Late by 1 day']], ['id', ['Telat 4 hari', 'Telat 1 hari']]]) {
  test(`Beranda menampilkan status tagihan telat dalam bahasa ${bahasa}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
    await siapkan(page, { tema: 'light', bahasa });
    await page.addInitScript((isi) => {
      Object.assign(window.__RK_MOCK, {
        pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu' },
        isi: isi.map(({ id, ...b }) => ({ id, koleksi: 'bills', isi: b })),
      });
    }, TAGIHAN);
    await page.goto('./');
    await expect(page.locator('#gate')).toBeHidden();
    const beranda = page.locator('main');
    for (const t of teks) await expect(beranda.locator('#act .tag', { hasText: t })).toHaveCount(1);
    if (bahasa === 'en') expect(await beranda.innerText()).not.toMatch(/\b(Telat|Tgl) \d/);
  });
}
