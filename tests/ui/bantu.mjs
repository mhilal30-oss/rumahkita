// Alat bantu tes tampilan: menyiapkan halaman, mencegat jaringan, dan memeriksa satu layar.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MOCK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mock', 'supabase.js');

export const LEBAR = [{ nama: 'hp', w: 390, h: 844 }, { nama: 'desktop', w: 1366, h: 900 }];
export const BAHASA = ['id', 'en'];
export const TEMA = ['light', 'dark'];

export const HALAMAN = ['beranda', 'uang/catat', 'uang/anggaran', 'uang/utang', 'uang/tabungan', 'tagihan', 'belanja', 'anak', 'sehat', 'rumah', 'agenda', 'asisten'];

// Siapkan halaman: tampilan (tema, bahasa), skenario supabase tiruan, dan pencatat jaringan serta konsol.
export async function siapkan(page, { tema, bahasa, skenario = 'aktif', sesi = null }) {
  const log = { konsol: [], luar: [], supabase: [] };
  await page.addInitScript(({ tema, bahasa, skenario, sesi }) => {
    try { localStorage.setItem('rumahkita.tampilan', JSON.stringify({ theme: tema, pal: 'malam', lang: bahasa })); } catch (e) {}
    window.__RK_MOCK = { skenario, sesi };
  }, { tema, bahasa, skenario, sesi });
  page.on('console', (m) => { if (m.type() === 'error') log.konsol.push(m.text()); });
  page.on('pageerror', (e) => log.konsol.push('pageerror: ' + e.message));
  page.on('websocket', (ws) => log.supabase.push('websocket ' + ws.url()));
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    const lokal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
    // supabase-js disimpan di repo (vendor/); di tes diganti tiruan supaya tidak pernah menghubungi Supabase.
    if (lokal && /\/vendor\/supabase-js/.test(u.pathname)) return route.fulfill({ path: MOCK, contentType: 'text/javascript' });
    if (lokal) return route.continue();
    if (u.hostname.endsWith('supabase.co')) { log.supabase.push(u.href); return route.abort(); }
    if (u.hostname === 'fonts.googleapis.com') return route.fulfill({ body: '', contentType: 'text/css' });
    if (u.hostname === 'fonts.gstatic.com') return route.fulfill({ status: 204, body: '' });
    if (u.hostname === 'connect.facebook.net') return route.fulfill({ body: '', contentType: 'text/javascript' });
    log.luar.push(u.href);
    return route.abort();
  });
  return log;
}

// Kata Indonesia yang tidak lazim muncul di teks bahasa Inggris. Nama diri dan data pengguna disaring terpisah.
const KATA_ID = new Set(('dan yang untuk dengan belum tgl telat sudah tidak bulan hari minggu tahun tagihan catatan simpan tambah hapus ubah '
  + 'keluarga pengeluaran pemasukan dompet dari ini itu ada bisa akan atau juga saja lagi sisa lunas bayar jumlah tanggal '
  + 'kategori anak uang belanja rumah sehat pengaturan tutup batal masuk keluar daftar sandi nama nomor cicilan hutang utang '
  + 'piutang tabungan anggaran amplop imunisasi jadwal acara pengingat gajian gaji periode sekarang contoh misalnya lewat pakai '
  + 'tiap setiap semua perlu tindakan segera terlambat kami kita anda oleh pada dalam sampai mulai baru harga cari kembali pilih '
  + 'isi buka kirim salin pindah tujuan terkumpul perkiraan selisih berikutnya rutin bersama ganti berlaku habis telat nanti detik '
  + 'kontak penting darurat golongan darah obat catat tercatat ulangi jam acara siapa sering ringkasan memuat gagal coba').split(' '));

// Nama diri, singkatan resmi, dan istilah yang memang tetap ditulis dalam bahasa Indonesia.
const NAMA_DIRI = ['Rumah Kita', 'BPJS', 'PLN', 'PDAM', 'Posyandu', 'Puskesmas', 'Kemenkes', 'BAZNAS', 'Mayar', 'QRIS', 'WhatsApp', 'Rp'];

// Teks layar yang terlihat (plus placeholder dan aria-label elemen yang terlihat).
export async function teksTerlihat(page, akar = 'body') {
  return page.evaluate((akar) => {
    const out = [];
    const root = document.querySelector(akar) || document.body;
    const vis = (el) => el && el.checkVisibility ? el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true }) : true;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName) || !vis(p)) continue;
      const t = n.data.replace(/\s+/g, ' ').trim();
      if (t) out.push(t);
    }
    root.querySelectorAll('[placeholder],[aria-label]').forEach((el) => {
      if (!vis(el)) return;
      for (const a of ['placeholder', 'aria-label']) { const v = el.getAttribute(a); if (v) out.push(v); }
    });
    return out;
  }, akar);
}

// Semua teks yang berasal dari data (catatan, nama pos, nama orang) di supabase tiruan, supaya tidak dianggap sisa terjemahan.
export async function teksData(page) {
  return page.evaluate(() => {
    const s = new Set();
    const ambil = (v) => { if (typeof v === 'string') { if (v.trim()) s.add(v.trim()); } else if (v && typeof v === 'object') Object.values(v).forEach(ambil); };
    const db = (window.__RK_MOCK && window.__RK_MOCK.db) || {};
    (db.data || []).forEach((r) => ambil(r.isi));
    (db.keluarga || []).forEach((k) => { ambil(k.pengaturan); ambil(k.nama); });
    ambil(window.__RK_MOCK && window.__RK_MOCK.email); // email akun contoh di daftar anggota
    // Data contoh mode demo tidak lewat tiruan; nama pos bawaan ikut dianggap data karena bisa diubah pengguna.
    return [...s].sort((a, b) => b.length - a.length);
  });
}

export function sisaIndonesia(baris, data) {
  const temuan = new Set();
  for (let t of baris) {
    for (const d of data) if (d.length > 1 && t.includes(d)) t = t.split(d).join(' ');
    for (const n of NAMA_DIRI) t = t.split(n).join(' ');
    const kata = t.toLowerCase().match(/\p{L}+/gu) || [];
    if (kata.some((k) => KATA_ID.has(k))) temuan.add(t.replace(/\s+/g, ' ').trim());
  }
  return [...temuan];
}

// Periksa satu layar: tanpa scroll horizontal dan (di mode EN) tanpa sisa teks Indonesia.
export async function periksaLayar(page, { bahasa, label, data, akar }) {
  await page.waitForTimeout(150);
  const lebar = await page.evaluate(() => ({ dok: document.documentElement.scrollWidth, body: document.body.scrollWidth, layar: window.innerWidth }));
  const hasil = { label, overflow: null, sisa: [] };
  if (Math.max(lebar.dok, lebar.body) > lebar.layar + 1) hasil.overflow = `${Math.max(lebar.dok, lebar.body)}px > ${lebar.layar}px`;
  if (bahasa === 'en') hasil.sisa = sisaIndonesia(await teksTerlihat(page, akar), data);
  return hasil;
}

export async function buka(page, hash) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForFunction((v) => { const s = document.querySelector(`section[data-v="${v}"]`); return s && s.classList.contains('on'); }, hash.split('/')[0]);
}
