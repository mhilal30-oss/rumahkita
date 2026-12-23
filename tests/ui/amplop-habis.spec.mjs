import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Amplop yang terpakai tepat sama dengan batasnya disebut habis, bukan hampir habis.
// Tanggal dikunci 14 Des 2026, periode 1-31 Des. Semua data karangan.
const CATAT = [
  { id: 't1', type: 'out', amt: 500000, cat: 'Dapur & makan', date: '2026-12-05', who: 'Ibu' }, // tepat batas
  { id: 't2', type: 'out', amt: 950000, cat: 'Transport & bensin', date: '2026-12-06', who: 'Ayah' }, // hampir
  { id: 't3', type: 'out', amt: 300000, cat: 'Internet & pulsa', date: '2026-12-07', who: 'Ayah' }, // lewat
  { id: 't4', type: 'in', amt: 9000000, cat: 'Gaji', date: '2026-12-01', who: 'Ayah' },
];
const AMPLOP = { 'Dapur & makan': 500000, 'Transport & bensin': 1000000, 'Internet & pulsa': 200000 };

async function mulai(page, bahasa = 'id') {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ catat, amplop }) => {
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', budgets: amplop },
      isi: catat.map(({ id, ...t }) => ({ id, koleksi: 'tx', isi: t })),
    });
  }, { catat: CATAT, amplop: AMPLOP });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
}

test('Perlu tindakan: amplop tepat di batas disebut habis terpakai, tanpa sisa Rp0', async ({ page }) => {
  await mulai(page);
  const habis = page.locator('#act li', { hasText: 'Amplop Dapur & makan' });
  await expect(habis).toContainText('Amplop Dapur & makan habis terpakai');
  await expect(habis.locator('.tag')).toHaveText('Habis terpakai');
  await expect(habis.locator('.tag')).toHaveClass(/red/);
  await expect(habis).not.toContainText('sisa');
  const hampir = page.locator('#act li', { hasText: 'Amplop Transport & bensin' });
  await expect(hampir).toContainText('hampir habis');
  await expect(hampir).toContainText('sisa Rp50.000');
  const lewat = page.locator('#act li', { hasText: 'Amplop Internet' });
  await expect(lewat.locator('.tag')).toHaveText('Jebol');
});

test('halaman Anggaran: amplop tepat di batas bertanda Habis terpakai', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang/anggaran');
  const sec = page.locator('section[data-v="uang"]');
  await expect(sec.getByText('Habis terpakai').first()).toBeVisible();
});

test('versi Inggris: Used up', async ({ page }) => {
  await mulai(page, 'en');
  const habis = page.locator('#act li', { has: page.locator('.tag', { hasText: /^Used up$/ }) });
  await expect(habis.locator('.tag')).toHaveText('Used up');
  await expect(habis).toContainText("used up");
  await expect(page.locator("#act")).toContainText("over the limit");
  await expect(page.locator("#act")).not.toContainText("jebol");
});
