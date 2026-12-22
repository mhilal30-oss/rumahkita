// Tes Edge Function parse-receipt terhadap Supabase LOKAL (Docker). Tidak ada tes yang sampai memanggil
// layanan AI: semua kasus berhenti di pemeriksaan login, keluarga, aktivasi, isi foto, atau kuota.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, akun, fungsi } from './lokal.mjs';

const K = {};
let A;
// PNG 1x1 piksel, base64.
const FOTO = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const kirim = (token, body) => fungsi('parse-receipt', { token, body });

before(async () => {
  for (const n of ['A1', 'C']) K[n] = await akun('st-' + n.toLowerCase());
  A = (await K.A1.c.rpc('buat_keluarga', { p_nama: 'Keluarga Struk' })).data;
  await admin.from('keluarga').update({ lunas: false, trial_sampai: null }).eq('id', A.id);
});

after(async () => {
  for (const k of Object.values(K)) await admin.auth.admin.deleteUser(k.id).catch(() => {});
  if (A) await admin.from('keluarga').delete().eq('id', A.id);
});

test('parse-receipt menolak tanpa login dan akun tanpa keluarga', async () => {
  const tanpa = await kirim(null, { image: FOTO, media_type: 'image/png' });
  assert.equal(tanpa.status, 401);
  const c = await kirim(K.C.token, { image: FOTO, media_type: 'image/png' });
  assert.equal(c.status, 403);
  assert.equal((await c.json()).error, 'Akun ini belum tergabung dalam keluarga.');
});

test('parse-receipt menolak keluarga yang belum aktif', async () => {
  const r = await kirim(K.A1.token, { image: FOTO, media_type: 'image/png' });
  assert.equal(r.status, 402);
  assert.equal((await r.json()).error, 'Aktifkan Rumah Kita dulu untuk membaca struk.');
});

test('parse-receipt menolak foto kosong, jenis file lain, dan isi yang bukan base64 tanpa memakai kuota', async () => {
  await admin.from('keluarga').update({ lunas: true }).eq('id', A.id);
  const awal = (await admin.from('pemakaian_ai').select('jumlah').eq('keluarga_id', A.id)).data;
  for (const body of [{}, { image: FOTO, media_type: 'image/gif' }, { image: '<script>alert(1)</script>', media_type: 'image/jpeg' }]) {
    const r = await kirim(K.A1.token, body);
    assert.equal(r.status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.deepEqual((await admin.from('pemakaian_ai').select('jumlah').eq('keluarga_id', A.id)).data, awal, 'foto yang ditolak memakai kuota');
});

test('parse-receipt berhenti dengan pesan jelas saat kuota habis', async () => {
  await admin.from('keluarga').update({ lunas: true, kuota_ai_bulanan: 0, kuota_ai_tambahan: 0 }).eq('id', A.id);
  const r = await kirim(K.A1.token, { image: FOTO, media_type: 'image/png', kategori: ['Dapur & makan'], dompet: [{ id: 'w1', name: 'BCA' }] });
  assert.equal(r.status, 429);
  const j = await r.json();
  assert.match(j.error, /^Kuota asisten bulan ini sudah habis/);
  assert.equal(j.sisa, 0);
});
