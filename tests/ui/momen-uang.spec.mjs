import { test, expect } from '@playwright/test';
import { siapkan, buka } from './bantu.mjs';

// Momen uang: pesan salah terlihat di dalam lembar, minus dan huruf diberi tahu,
// centang lunas memberi kabar dengan pembayar yang benar, dan hapus catatan bisa diurungkan.
// Semua data karangan.
const TAGIHAN = [
  { id: 'b1', name: 'Listrik contoh', amt: 140000, day: 10, cat: 'Listrik', paid: [] },
  { id: 'b2', name: 'Air contoh', amt: 90000, day: 20, cat: 'Listrik', paid: [] },
];
const CATAT = [{ id: 't1', type: 'out', amt: 45000, cat: 'Dapur & makan', date: '2026-12-12', who: 'Ayah', note: 'pasar contoh' }];

async function mulai(page, { bahasa = 'id', saya = null } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ tagihan, catat, saya }) => {
    if (saya) try { localStorage.setItem('rumahkita.saya', saya); } catch (e) {}
    Object.assign(window.__RK_MOCK, {
      pengaturan: { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu' },
      isi: [...tagihan.map(({ id, ...b }) => ({ id, koleksi: 'bills', isi: b })), ...catat.map(({ id, ...t }) => ({ id, koleksi: 'tx', isi: t }))],
    });
  }, { tagihan: TAGIHAN, catat: CATAT, saya });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  return log;
}
const baris = (page, k) => page.evaluate((k) => window.__RK_MOCK.db.data.filter((r) => r.koleksi === k).map((r) => ({ id: r.id, ...r.isi })), k);
// Toast harus berada di lapisan teratas: elemen paling atas di titik tengahnya adalah toast itu sendiri.
const toastDiAtas = (page) => page.evaluate(() => {
  const t = document.getElementById('toast'); const r = t.getBoundingClientRect();
  t.style.pointerEvents = 'auto'; // toast tidak menerima klik, jadi dibuat sementara supaya elementFromPoint melihatnya
  const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  t.style.pointerEvents = '';
  return t.matches(':popover-open') && !!el && t.contains(el);
});

test('simpan tanpa jumlah: pesan tampil di dalam lembar, tanpa gelembung browser', async ({ page }) => {
  const log = await mulai(page);
  await buka(page, 'uang/catat');
  const awal = (await baris(page, 'tx')).length;
  await page.locator('#txForm button.btn').click();
  await expect(page.locator('#txAmtErr')).toBeVisible();
  await expect(page.locator('#txAmtErr')).toHaveText('Isi jumlahnya dulu');
  await expect(page.locator('#txAmt')).toHaveAttribute('aria-invalid', '');
  await expect(page.locator('#txAmt')).toBeFocused();
  expect((await baris(page, 'tx')).length).toBe(awal);
  await page.locator('#txAmt').fill('25000');
  await page.locator('#txAmt').dispatchEvent('input');
  await expect(page.locator('#txAmtErr')).toBeHidden();
  expect(log.konsol).toEqual([]);
});

test('minus dan huruf di jumlah diberi tahu lewat toast yang tampil di atas lembar', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang/catat');
  await page.locator('#txAmt').pressSequentially('-5');
  await expect(page.locator('#txAmt')).toHaveValue('5');
  await expect(page.locator('#toast')).toContainText('tanda minus dan huruf dibuang');
  expect(await toastDiAtas(page)).toBe(true);
});

test('toast tetap terlihat saat dialog modal terbuka', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang');
  await page.locator('[data-edit="tx:t1"]').first().click();
  await expect(page.locator('#editDlg')).toBeVisible();
  await page.evaluate(() => document.querySelector('#ef_amt').dispatchEvent(new Event('input', { bubbles: true })));
  await page.evaluate(() => { const i = document.querySelector('#ef_amt'); i.value = 'abc12'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#toast')).toContainText('Hanya angka yang dicatat');
  // Saat dialog modal terbuka, isi di luar dialog tidak bisa di-hit-test (inert), jadi yang dicek urutan lapisan teratas:
  // toast dibuka sebagai popover sesudah dialog, sehingga tampil di atasnya.
  expect(await page.evaluate(() => document.getElementById('toast').matches(':popover-open') && document.getElementById('editDlg').matches(':modal'))).toBe(true);
  await expect(page.locator('#toast')).toBeVisible();
});

test('centang lunas memberi kabar, mencatat atas nama anggota di HP ini, dan bisa diubah', async ({ page }) => {
  await mulai(page, { saya: 'Ibu' });
  await buka(page, 'tagihan');
  await page.locator('section[data-v="tagihan"] [data-pay="b1"]').check();
  await expect(page.locator('#toast')).toContainText(/^Lunas: Listrik contoh · Rp140\.000( dari \S+)? oleh Ibu/);
  await expect.poll(async () => (await baris(page, 'tx')).find((t) => t.bill === 'b1')?.who).toBe('Ibu');
  await page.locator('#toast button').first().click();
  await expect(page.locator('#editDlg')).toBeVisible();
  await expect(page.locator('#ef_amt')).toHaveValue('140.000');
  await page.locator('#editDlg').evaluate((d) => d.close());
  await page.locator('section[data-v="tagihan"] [data-pay="b1"]').uncheck();
  await expect(page.locator('#toast')).toContainText('Tanda lunas dibatalkan: Listrik contoh');
  await expect.poll(async () => (await baris(page, 'tx')).some((t) => t.bill === 'b1')).toBe(false);
});

test('kabar lunas dalam bahasa Inggris', async ({ page }) => {
  await mulai(page, { bahasa: 'en', saya: 'Ayah' });
  await buka(page, 'tagihan');
  await page.locator('section[data-v="tagihan"] [data-pay="b1"]').check();
  await expect(page.locator('#toast')).toContainText(/Paid: Listrik contoh · Rp140\.000( from \S+)? by Ayah/);
  await expect(page.locator('#toast button').last()).toHaveText('Undo');
});

test('hapus catatan uang bisa diurungkan, dan masuk tempat sampah bila tidak diurungkan', async ({ page }) => {
  await mulai(page);
  await buka(page, 'uang');
  const hapus = async () => {
    await page.locator('[data-edit="tx:t1"]').first().click();
    await page.locator('#editDlg button[value="del"]').click();
  };
  await hapus();
  await expect(page.locator('#askDlg')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('Dihapus: Dapur & makan Rp45.000');
  await expect(page.locator('[data-edit="tx:t1"]')).toHaveCount(0);
  await page.locator('#toast button').click();
  await expect(page.locator('[data-edit="tx:t1"]').first()).toBeVisible();
  await page.waitForTimeout(6000);
  expect((await baris(page, 'tx')).some((t) => t.id === 't1')).toBe(true);
  await hapus();
  await page.waitForTimeout(6000);
  // Tidak langsung hilang dari database: ditandai _hapus dan disimpan 30 hari di tempat sampah.
  await expect.poll(async () => ((await baris(page, 'tx')).find((t) => t.id === 't1') || {})._hapus).toBeGreaterThan(0);
  await expect(page.locator('[data-edit="tx:t1"]')).toHaveCount(0);
});
