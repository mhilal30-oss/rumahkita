// v48: banner di atas ringkasan, label tagihan, ikon pos buatan sendiri, panduan ringkas, form anak.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { LEBAR, BAHASA, siapkan } from './bantu.mjs';

// Data demo dan tagihan bergantung tanggal (periode gajian tgl 25). Jam dikunci supaya tes
// memberi hasil yang sama setiap hari, tidak gagal saat periode baru dimulai.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+07:00')); });

// Nama ikon dibaca dari index.html, karena IC tidak tersedia sebagai variabel global.
const IKON = Object.fromEntries([...fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8').match(/^const IC=\{.*$/m)[0].matchAll(/(\w+):'([^']*)'/g)].map((m) => [m[2], m[1]]));
const ke = (page, h) => page.evaluate((h) => { location.hash = '#' + h }, h);
const POS = { 'CC Contoh': 'wallet', 'Contohpaylater': 'wallet', 'Pulsa': 'phone', 'WiFi': 'wifi', 'Listrik': 'bolt', 'Mobil': 'car', 'Motor': 'car',
  'Gaji ART': 'broom', 'Kebutuhan Anak': 'kid', 'Kebutuhan Dapur': 'bowl', 'Jajan Keluarga': 'bowl', 'Perlengkapan Rumah': 'tool', 'Kesehatan': 'health',
  'Skincare': 'bag', 'Kas Warga': 'people', 'Spotify': 'ticket', 'Zzz': 'wallet' };
const pengaturan = { started: true, payday: 25, catsOut: [...Object.keys(POS), 'Qqq'], catGroups: [['Utang & cicilan', ['Zzz']], ['Serba-serbi', [...Object.keys(POS).filter((x) => x !== 'Zzz'), 'Qqq']]] };

async function mulai(page, l, bahasa, awal = {}) {
  await page.setViewportSize({ width: l.w, height: l.h });
  await siapkan(page, { tema: 'light', bahasa });
  await page.addInitScript((a) => Object.assign(window.__RK_MOCK, a), awal);
  await page.goto('./');
  await expect(page.locator('#gate')).toBeHidden();
}

for (const l of LEBAR) for (const b of BAHASA) {
  test(`${l.nama} ${b}: banner demo tidak tertimpa ringkasan`, async ({ page }) => {
    await page.setViewportSize({ width: l.w, height: l.h });
    await siapkan(page, { tema: 'light', bahasa: b });
    await page.goto('./?demo=1');
    await expect(page.locator('#hBar')).toBeVisible();
    const d = await page.locator('#demoBar').boundingBox(), h = await page.locator('#hero').boundingBox();
    expect(h.y).toBeGreaterThanOrEqual(d.y + d.height);
    // Banner demo ramping: paling tinggi 90px (EN lebih panjang), tombolnya tetap 44px
    expect(d.height).toBeLessThanOrEqual(90);
    expect((await page.locator('#demoGo').boundingBox()).height).toBeGreaterThanOrEqual(44);
  });

  test(`${l.nama} ${b}: satu tombol pengingat di atas daftar, label tagihan tidak bertumpuk`, async ({ page }) => {
    await mulai(page, l, b);
    await page.locator('#seed').click();
    await expect(page.locator('#hBar')).toBeVisible();
    await ke(page, 'tagihan');
    // Pengingat WA kini satu untuk semua tagihan yang dekat, bukan tombol di tiap baris.
    await expect(page.locator('#bWa')).toBeVisible();
    await expect(page.locator('#bWa')).toHaveText(b === 'en' ? /^Remind your partner about \d+ bills?$/ : /^Ingatkan pasangan soal \d+ tagihan$/);
    expect(await page.locator('#bWa').getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\?text=/);
    await expect(page.locator('#bList .wa')).toHaveCount(0);
    const timpa = await page.locator('#bList li').evaluateAll((ls) => ls.flatMap((li) => {
      const e = [...li.querySelectorAll('.wa,.tag,.x,.grow,.chk')].filter((x) => x.offsetParent);
      const r = e.map((x) => x.getBoundingClientRect());
      return e.flatMap((x, i) => e.slice(i + 1).filter((y, j) => { const p = r[i], q = r[i + 1 + j];
        return p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1 }).map((y) => x.className + ' x ' + y.className));
    }));
    expect(timpa).toEqual([]);
    expect((await page.locator('#bWa').boundingBox()).height).toBeGreaterThanOrEqual(44);
  });

  test(`${l.nama} ${b}: panduan menampilkan satu langkah, bisa dibuka semua`, async ({ page }) => {
    await mulai(page, l, b, { pengaturan: { started: true } });
    await expect(page.locator('#setupList>li')).toHaveCount(1);
    await expect(page.locator('#setupAll')).toHaveText(b === 'en' ? 'Show all steps' : 'Lihat semua langkah');
    await page.locator('#setupAll').click();
    await expect(page.locator('#setupList>li')).toHaveCount(5);
    await expect(page.locator('#setupAll')).toBeFocused();
    await expect(page.locator('#setupAll')).toHaveText(b === 'en' ? 'Show less' : 'Ringkas panduan');
    await page.locator('#setupAll').click();
    await expect(page.locator('#setupList>li')).toHaveCount(1);
  });

  test(`${l.nama} ${b}: data anak di atas form tambah anak`, async ({ page }) => {
    await mulai(page, l, b);
    await page.locator('#seed').click();
    await ke(page, 'anak');
    await expect(page.locator('#kids .kid')).toBeVisible();
    const k = await page.locator('#kids').boundingBox();
    if (l.nama === 'hp') {
      // HP: tombol tambah di atas daftar, formulir dibuka di lembar bawah
      await expect(page.locator('#kForm')).toBeHidden();
      expect((await page.locator('#kAddBtn').boundingBox()).y).toBeLessThan(k.y);
    } else {
      const f = await page.locator('#kForm').boundingBox();
      expect(f.y).toBeGreaterThan(k.y + k.height);
    }
  });
}

test('ikon pos buatan sendiri mengikuti nama, lalu kategorinya', async ({ page }) => {
  const isi = [...Object.keys(POS), 'Qqq'].map((cat, i) => ({ id: 't' + i, koleksi: 'tx', isi: { type: 'out', amt: 1000 + i, cat, date: '2026-12-14', who: 'Ayah', note: '' } }));
  await mulai(page, LEBAR[0], 'id', { pengaturan, isi });
  await ke(page, 'uang/catat');
  await expect(page.locator('#txList li')).toHaveCount(isi.length);
  const dapat = await page.evaluate((ikon) => Object.fromEntries([...document.querySelectorAll('#txList li')].map((li) => {
    const d = li.querySelector('.ico path').getAttribute('d');
    return [li.querySelector('.tn').textContent, ikon[d]];
  })), IKON);
  expect(dapat).toEqual({ ...POS, Qqq: 'dots' });
});
