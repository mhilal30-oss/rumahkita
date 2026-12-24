import { test, expect } from '@playwright/test';
import { siapkan, buka, teksTerlihat } from './bantu.mjs';

// Uang saku anak dan jadwal kontrol dokter serta tebus obat di halaman Sehat. Semua data karangan.
const ISI = [
  { id: 'k1', koleksi: 'kids', isi: { name: 'Adik', birth: '2019-03-02', vax: [] } },
  { id: 'r1', koleksi: 'routine', isi: { name: 'Galon contoh', every: 7, last: '2026-12-10' } },
];
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };

async function mulai(page, { bahasa = 'id', lebar = 390 } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ isi, pengaturan }) => {
    try { localStorage.setItem('rumahkita.saya', 'Ibu'); } catch (e) {}
    Object.assign(window.__RK_MOCK, { pengaturan, isi });
  }, { isi: ISI, pengaturan: PENGATURAN });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const baris = (page, k) => page.evaluate((k) => window.__RK_MOCK.db.data.filter((r) => r.koleksi === k).map((r) => ({ id: r.id, ...r.isi })), k);
const tanpaGeser = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('uang saku: simpan jatah mingguan, beri sekali per minggu, tercatat sebagai pengeluaran', async ({ page }) => {
  const log = await mulai(page);
  await buka(page, 'anak');
  const f = page.locator('form.saku-f');
  await f.locator('[name=a]').fill('50000');
  await f.locator('button').click();
  const beri = page.locator('[data-saku="k1"]');
  await expect(beri).toHaveText('Beri uang saku Rp50.000');
  expect((await beri.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await beri.click();
  await expect(page.locator('#toast')).toContainText('Uang saku Adik Rp50.000 tercatat');
  await expect(page.locator('[data-saku="k1"]')).toBeDisabled();
  await expect(page.locator('[data-saku="k1"]')).toHaveText('Minggu ini sudah diberi ✓');
  await expect(page.locator('.saku')).toContainText('bulan ini Rp50.000');
  const tx = await baris(page, 'tx');
  expect(tx).toHaveLength(1);
  expect(tx[0]).toMatchObject({ type: 'out', amt: 50000, who: 'Ibu', wal: 'w1', note: 'Uang saku Adik' });
  // Ubah jatah membuka form berisi nilai lama
  await page.locator('[data-sakuubah="k1"]').click();
  await expect(page.locator('form.saku-f [name=a]')).toHaveValue('50.000');
  await tanpaGeser(page);
  expect(log.konsol).toEqual([]);
});

test('Sehat: jadwal kontrol masuk Agenda dan Perlu tindakan; obat diingatkan di Sehat, bukan di Rumah', async ({ page }) => {
  const log = await mulai(page);
  await buka(page, 'sehat');
  await page.locator('#ktWho').selectOption('Adik');
  await page.locator('#ktName').fill('Kontrol gigi contoh');
  await page.locator('#ktDate').fill('2026-12-15');
  await page.locator('#ktTime').fill('09:30');
  await page.locator('#ktForm button').click();
  await expect(page.locator('#ktList')).toContainText('Kontrol gigi contoh');
  await expect(page.locator('#ktList')).toContainText('Besok');
  const ev = await baris(page, 'events');
  expect(ev[0]).toMatchObject({ title: 'Kontrol gigi contoh', date: '2026-12-15', time: '09:30', who: 'Adik', kind: 'kontrol' });

  await page.locator('#obName').fill('Obat contoh');
  await page.locator('#obEvery').fill('30');
  await page.locator('#obLast').fill('2026-11-15');
  await page.locator('#obForm button').click();
  await expect(page.locator('#obList')).toContainText('Obat contoh');
  await tanpaGeser(page);

  await buka(page, 'rumah');
  await expect(page.locator('#rList')).toContainText('Galon contoh');
  await expect(page.locator('#rList')).not.toContainText('Obat contoh');

  await buka(page, 'beranda');
  await expect(page.locator('#act')).toContainText('Kontrol: Kontrol gigi contoh');
  await expect(page.locator('#act')).toContainText('Tebus obat: Obat contoh');
  await buka(page, 'agenda');
  await expect(page.locator('#aList')).toContainText('Kontrol gigi contoh');
  expect(log.konsol).toEqual([]);
});

test('desktop 1366px: bagian baru tanpa scroll horizontal', async ({ page }) => {
  await mulai(page, { lebar: 1366 });
  await buka(page, 'sehat');
  await expect(page.locator('#ktForm')).toBeVisible();
  await tanpaGeser(page);
  await buka(page, 'anak');
  await expect(page.locator('form.saku-f')).toBeVisible();
  await tanpaGeser(page);
});

test('versi Inggris: uang saku dan jadwal Sehat diterjemahkan', async ({ page }) => {
  await mulai(page, { bahasa: 'en' });
  await buka(page, 'anak');
  await page.locator('form.saku-f [name=a]').fill('50000');
  await page.locator('form.saku-f button').click();
  await expect(page.locator('.saku')).toContainText('Pocket money');
  await expect(page.locator('.saku')).toContainText('Rp50.000 per week');
  await expect(page.locator('[data-saku="k1"]')).toHaveText('Give pocket money Rp50.000');
  await buka(page, 'sehat');
  await expect(page.locator('section[data-v="sehat"]')).toContainText('Doctor check-up schedule');
  await expect(page.locator('section[data-v="sehat"]')).toContainText('Regular medicine refills');
  const t = (await teksTerlihat(page, 'section[data-v="sehat"]')).join(' ');
  expect(t).not.toMatch(/Jadwal kontrol|Tebus obat|Keperluan|Untuk siapa/);
});
