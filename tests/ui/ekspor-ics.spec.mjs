import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { siapkan, buka } from './bantu.mjs';

// Ekspor agenda ke file kalender .ics. Data karangan.
const PENGATURAN = { name: 'Keluarga Contoh', started: true, members: 'Ayah, Ibu', wallets: [{ id: 'w1', name: 'Tunai' }] };
const ISI = [
  { id: 'e1', koleksi: 'events', isi: { title: 'Arisan RT, rumah Bu Contoh', date: '2026-12-20', time: '16:00', rep: 'm', who: 'Ibu' } },
  { id: 'e2', koleksi: 'events', isi: { title: 'Ulang tahun Nenek', date: '2027-02-02', time: '', rep: 'y', who: 'Semua' } },
  { id: 'b1', koleksi: 'bills', isi: { name: 'Listrik', amt: 500000, day: 20, cat: 'Listrik (PLN)', paid: [] } },
  { id: 'b2', koleksi: 'bills', isi: { name: 'Kontrakan', amt: 1500000, day: 31, cat: 'Sewa', paid: [] } },
  { id: 'd1', koleksi: 'debts', isi: { dir: 'owe', who: 'Paman', amt: 300000, due: '2026-12-30', settled: false } },
];

async function mulai(page, { bahasa = 'id', lebar = 390 } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00'));
  await page.setViewportSize({ width: lebar, height: 900 });
  const log = await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript(({ pengaturan, isi }) => { Object.assign(window.__RK_MOCK, { pengaturan, isi }); }, { pengaturan: PENGATURAN, isi: ISI });
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
  await buka(page, 'agenda');
  return log;
}
async function unduh(page) {
  await page.locator('#icsSec summary').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#icsBtn').click()]);
  return { nama: dl.suggestedFilename(), teks: fs.readFileSync(await dl.path(), 'utf8') };
}

test('file .ics berisi acara berulang, tagihan, dan utang dengan format RFC 5545', async ({ page }) => {
  const log = await mulai(page);
  const { nama, teks } = await unduh(page);
  expect(nama).toBe('rumahkita-agenda-2026-12-14.ics');
  expect(teks.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
  expect(teks.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
  const isi = teks.replace(/\r\n /g, '');
  expect(isi).toContain('SUMMARY:Arisan RT\\, rumah Bu Contoh');
  expect(isi).toContain('DTSTART:20261220T160000');
  expect(isi).toContain('DTEND:20261220T170000');
  expect(isi).toContain('RRULE:FREQ=MONTHLY\r\n');
  expect(isi).toContain('DTSTART;VALUE=DATE:20270202');
  expect(isi).toContain('RRULE:FREQ=YEARLY');
  expect(isi).toContain('SUMMARY:Bayar Listrik');
  expect(isi).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=20');
  expect(isi).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
  expect(isi).toContain('SUMMARY:Bayar utang ke Paman');
  expect(isi).not.toContain('Hari Raya Natal');
  // Setiap baris paling panjang 75 oktet.
  for (const b of teks.split('\r\n')) expect(Buffer.byteLength(b)).toBeLessThanOrEqual(75);
  expect((teks.match(/BEGIN:VEVENT/g) || []).length).toBe((teks.match(/END:VEVENT/g) || []).length);
  await expect(page.locator('#toast')).toContainText('acara disimpan');
  expect(log.konsol).toEqual([]);
});

test('pilihan: tanpa tagihan, dengan libur nasional', async ({ page }) => {
  await mulai(page);
  await page.locator('#icsSec summary').click();
  await page.locator('#icsBill').uncheck();
  await page.locator('#icsLibur').check();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#icsBtn').click()]);
  const isi = fs.readFileSync(await dl.path(), 'utf8').replace(/\r\n /g, '');
  expect(isi).not.toContain('Bayar Listrik');
  expect(isi).toContain('SUMMARY:Hari Raya Natal');
  expect(isi).toContain('DTSTART;VALUE=DATE:20261225');
});

test('390px dan 1366px tanpa scroll samping, versi Inggris', async ({ page }) => {
  await mulai(page, { bahasa: 'en', lebar: 1366 });
  await page.locator('#icsSec summary').click();
  await expect(page.locator('#icsSec summary')).toHaveText('Save to phone calendar');
  await expect(page.locator('#icsBtn')).toHaveText('Download calendar file');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
