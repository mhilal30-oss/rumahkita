import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Jadwal imunisasi heksavalen dan BIAS, serta grafik berat badan menurut standar WHO. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };

async function mulai(page, isi, { bahasa = 'id', lebar = 390 } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, isi }); }, { pengaturan: PENGATURAN, isi });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'anak');
  return log;
}
const anak = (page, id) => page.evaluate((id) => window.__RK_MOCK.db.data.find((r) => r.id === id).isi, id);
const kartu = (page, nama) => page.locator('#kids .card.kid').filter({ has: page.locator('h3', { hasText: nama }) });

test('data lama (pentavalen) tetap terbaca, lengkap dengan IPV terpisah', async ({ page }) => {
  const log = await mulai(page, [{ id: 'c1', koleksi: 'kids', isi: { name: 'Kakak', birth: '2024-06-01', sex: 'L', done: [0, 1, 2, 3, 4, 5, 6] } }]);
  const k = kartu(page, 'Kakak');
  await expect(k.locator('summary').first()).toContainText('7 dari 20 tercatat');
  await expect(k.locator('select[data-skema]')).toHaveValue('penta');
  await expect(k).toContainText('Polio suntik (IPV 1)');
  await expect(k.locator('[data-vax="c1:dpt1"]')).toBeChecked();
  await k.locator('[data-vax="c1:dpt1"]').uncheck();
  await expect.poll(async () => (await anak(page, 'c1')).done).not.toContain(3);
  expect(log.konsol).toEqual([]);
});

test('bayi baru memakai jadwal heksavalen; centang tersimpan dengan kode vaksin; skema bisa diganti', async ({ page }) => {
  await mulai(page, [{ id: 'c2', koleksi: 'kids', isi: { name: 'Adik', birth: '2026-09-01', sex: 'P', done: [] } }]);
  const k = kartu(page, 'Adik');
  await expect(k.locator('select[data-skema]')).toHaveValue('heksa');
  await expect(k).toContainText('DPT-HB-Hib-IPV (heksavalen) 1');
  await expect(k).not.toContainText('Polio suntik (IPV');
  await expect(k.locator('summary').first()).toContainText('0 dari 18 tercatat');
  await k.locator('[data-vax="c2:hb0"]').check();
  await expect.poll(async () => (await anak(page, 'c2')).vx).toEqual(['hb0']);
  await k.locator('select[data-skema]').selectOption('penta');
  await expect.poll(async () => (await anak(page, 'c2')).skema).toBe('penta');
});

test('anak usia sekolah mendapat jadwal BIAS; HPV disembunyikan untuk anak laki-laki', async ({ page }) => {
  await mulai(page, [
    { id: 'c3', koleksi: 'kids', isi: { name: 'Kakak', birth: '2019-03-02', sex: 'P', done: [] } },
    { id: 'c4', koleksi: 'kids', isi: { name: 'Abang', birth: '2019-04-10', sex: 'L', done: [] } },
  ]);
  const p = kartu(page, 'Kakak');
  await expect(p).toContainText('Kelas 1 SD · Agustus 2026');
  await expect(p.locator('li', { hasText: 'Campak-Rubela (MR) BIAS' })).toContainText('Terlambat');
  await expect(p.locator('li', { hasText: 'DT BIAS' })).toContainText('Terlambat');
  await expect(p).toContainText('Kelas 2 SD · November 2027');
  await expect(p.locator('li', { hasText: 'HPV BIAS' })).toContainText('satu dosis di sekolah');
  await expect(kartu(page, 'Abang').locator('li', { hasText: 'HPV BIAS' })).toHaveCount(0);
});

test('grafik WHO: status normal, berat kurang, dan peringatan berat tidak naik', async ({ page }) => {
  await mulai(page, [
    { id: 'g1', koleksi: 'kids', isi: { name: 'Putri', birth: '2026-02-14', sex: 'P', done: [], growth: [{ d: '2026-08-14', w: 7.3, h: 65.7 }] } },
    { id: 'g2', koleksi: 'kids', isi: { name: 'Bima', birth: '2025-12-01', sex: 'L', done: [], growth: [{ d: '2026-10-01', w: 8.4, h: '' }, { d: '2026-11-01', w: 8.3, h: '' }, { d: '2026-12-01', w: 7.5, h: '' }] } },
    { id: 'g3', koleksi: 'kids', isi: { name: 'Tanpa', birth: '2026-01-01', done: [], growth: [{ d: '2026-12-01', w: 9, h: '' }] } },
  ]);
  const a = kartu(page, 'Putri');
  await expect(a).toContainText('berat badan normal');
  await expect(a).toContainText('tinggi badan normal');
  await expect(a.locator('svg.whochart')).toHaveCount(1);
  const b = kartu(page, 'Bima');
  await expect(b).toContainText('berat badan kurang');
  await expect(b).toContainText('Berat tidak naik pada dua penimbangan terakhir');
  await expect(kartu(page, 'Tanpa')).toContainText('Isi jenis kelamin anak');
});

test('versi Inggris dan lebar 390/1366px tanpa scroll samping', async ({ page }) => {
  await mulai(page, [{ id: 'g1', koleksi: 'kids', isi: { name: 'Putri', birth: '2026-02-14', sex: 'P', done: [], growth: [{ d: '2026-08-14', w: 7.3, h: 65.7 }] } }], { bahasa: 'en', lebar: 1366 });
  const a = kartu(page, 'Putri');
  await expect(a).toContainText('normal weight');
  await expect(a).toContainText('DPT-HB-Hib-IPV (hexavalent) 1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
