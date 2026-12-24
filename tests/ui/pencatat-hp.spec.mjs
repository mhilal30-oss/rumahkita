import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Catatan otomatis dari cicilan, arisan, dan belanja memakai anggota yang dipilih di HP ini
// dan dompet terakhirnya, bukan anggota pertama. Kategori belanja bisa dipilih. Semua data karangan.
const ISI = [
  { id: 'c1', koleksi: 'cicil', isi: { name: 'Motor contoh', amt: 750000, tenor: 24, done: 3, day: 10, paidM: [] } },
  { id: 'a1', koleksi: 'arisan', isi: { name: 'Arisan contoh', amt: 200000, n: 10, turn: 8, freq: 'm', start: '2026-12-01', paid: [], got: false } },
];
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }, { id: 'w2', name: 'Bank contoh' }] };

async function mulai(page, bahasa = 'id') {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: 390, height: 844 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ isi, pengaturan }) => {
    try { localStorage.setItem('rumahkita.saya', 'Ibu'); localStorage.setItem('rumahkita.dompet.terakhir', 'w2'); } catch (e) {}
    Object.assign(window.__RK_MOCK, { pengaturan, isi });
  }, { isi: ISI, pengaturan: PENGATURAN });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const catatan = (page) => page.evaluate(() => window.__RK_MOCK.db.data.filter((r) => r.koleksi === 'tx').map((r) => r.isi));

test('bayar cicilan dan setor arisan tercatat atas nama pemilik HP, di dompet terakhir', async ({ page }) => {
  const log = await mulai(page);
  await buka(page, 'uang/utang');
  await page.locator('[data-cicil="c1"]').click();
  await expect(page.locator('#toast')).toContainText('Motor contoh');
  await page.locator('[data-arpay="a1"]').click();
  await expect(page.locator('#toast')).toContainText('Arisan contoh');
  await expect.poll(async () => (await catatan(page)).length).toBe(2);
  for (const t of await catatan(page)) {
    expect(t.who).toBe('Ibu');
    expect(t.wal).toBe('w2');
  }
  expect(log.konsol).toEqual([]);
});

test('belanja: kategori bisa dipilih, diingat, dan dicatat atas nama pemilik HP', async ({ page }) => {
  await mulai(page);
  await buka(page, 'belanja');
  const sel = page.locator('#sCat');
  await expect(sel).toBeVisible();
  await expect(sel).toHaveValue('Dapur & makan');
  expect((await sel.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const kat = await sel.locator('option').evaluateAll((o) => o.map((x) => x.value).find((v) => v && v !== 'Dapur & makan'));
  await sel.selectOption(kat);
  await page.locator('#sName').fill('Sabun cuci');
  await page.locator('#sPrice').fill('25000');
  await page.locator('#sForm button').click();
  await page.locator('#sList li', { hasText: 'Sabun cuci' }).locator('input[type=checkbox]').check();
  await page.locator('#sRecord').click();
  await expect(page.locator('#toast')).toContainText('Dicatat');
  await expect.poll(async () => (await catatan(page)).length).toBe(1);
  const [t] = await catatan(page);
  expect(t.cat).toBe(kat);
  expect(t.who).toBe('Ibu');
  expect(t.wal).toBe('w2');
  expect(await page.evaluate(() => localStorage.getItem('rumahkita.kat.belanja'))).toBe(kat);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('versi Inggris: label kategori belanja diterjemahkan', async ({ page }) => {
  await mulai(page, 'en');
  await buka(page, 'belanja');
  await expect(page.locator('label:has(#sCat)')).toContainText('Category when recorded');
});
