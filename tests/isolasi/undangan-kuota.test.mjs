// Tes migrasi 003 terhadap Supabase LOKAL (Docker): kode undangan panjang, batas kode salah, kuota asisten atomik.
// Semua akun dan isi data di sini contoh.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, akun } from './lokal.mjs';

const K = {};
let A;
const bulan = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7);

before(async () => {
  for (const n of ['A1', 'T1', 'T2']) K[n] = await akun('uk-' + n.toLowerCase());
  A = (await K.A1.c.rpc('buat_keluarga', { p_nama: 'Keluarga Undangan Kuota' })).data;
  await admin.from('keluarga').update({ maks_anggota: 3, lunas: true }).eq('id', A.id);
});

after(async () => {
  for (const k of Object.values(K)) await admin.auth.admin.deleteUser(k.id).catch(() => {});
  if (A) await admin.from('keluarga').delete().eq('id', A.id);
});

test('kode undangan baru 12 karakter tanpa huruf atau angka yang mirip', async () => {
  assert.match(A.kode_undangan, /^[A-HJKMNP-Z2-9]{12}$/);
  const baru = (await K.A1.c.rpc('buat_kode_baru')).data;
  assert.match(baru, /^[A-HJKMNP-Z2-9]{12}$/);
  assert.notEqual(baru, A.kode_undangan);
  A.kode_undangan = baru;
});

test('setelah 10 kode salah dalam satu jam, kode yang benar pun ditolak sementara', async () => {
  for (let i = 0; i < 5; i++) {
    const r = await K.T1.c.rpc('lihat_undangan', { p_kode: 'SALAH' + i });
    assert.ifError(r.error); assert.ok(r.data.error);
  }
  for (let i = 0; i < 5; i++) {
    const r = await K.T1.c.rpc('gabung_keluarga', { p_kode: 'SALAHJUGA' + i });
    assert.ifError(r.error); assert.equal(r.data?.id ?? null, null, 'kode salah tidak boleh menghasilkan keluarga');
  }
  const kunci = await K.T1.c.rpc('lihat_undangan', { p_kode: A.kode_undangan });
  assert.match(kunci.error?.message ?? '', /Terlalu banyak kode salah/);
  const gabung = await K.T1.c.rpc('gabung_keluarga', { p_kode: A.kode_undangan });
  assert.match(gabung.error?.message ?? '', /Terlalu banyak kode salah/);
  // Akun lain tidak ikut terkunci, dan kode benar tidak dihitung sebagai percobaan.
  for (let i = 0; i < 12; i++) assert.ifError((await K.T2.c.rpc('lihat_undangan', { p_kode: A.kode_undangan })).error);
  const ok = await K.T2.c.rpc('gabung_keluarga', { p_kode: A.kode_undangan.toLowerCase() });
  assert.ifError(ok.error); assert.equal(ok.data.id, A.id);
});

test('klien tidak bisa memakai fungsi bantu undangan dan kuota', async () => {
  for (const [f, args] of [['kode_acak', {}], ['cek_batas_undangan', {}], ['catat_kode_salah', {}],
    ['pakai_kuota_ai', { k: A.id, b: bulan }], ['kembalikan_kuota_ai', { k: A.id, b: bulan, tambahan: true }]]) {
    assert.ok((await K.A1.c.rpc(f, args)).error, f + ' terbuka untuk klien');
  }
  assert.ok((await K.A1.c.from('percobaan_undangan').insert({ user_id: K.A1.id })).error, 'klien bisa menulis percobaan_undangan');
});

test('kuota asisten: 20 pertanyaan bersamaan hanya lolos sebanyak kuota', async () => {
  await admin.from('keluarga').update({ kuota_ai_bulanan: 3, kuota_ai_tambahan: 2 }).eq('id', A.id);
  await admin.from('pemakaian_ai').delete().eq('keluarga_id', A.id);
  const hasil = await Promise.all(Array.from({ length: 20 }, () => admin.rpc('pakai_kuota_ai', { k: A.id, b: bulan })));
  hasil.forEach((r) => assert.ifError(r.error));
  const rows = hasil.map((r) => r.data[0]);
  assert.equal(rows.filter((r) => r.boleh).length, 5, 'jumlah yang lolos harus 3 bulanan + 2 tambahan');
  assert.equal(rows.filter((r) => r.boleh && r.tambahan).length, 2);
  const k = (await admin.from('keluarga').select('kuota_ai_tambahan').eq('id', A.id).single()).data;
  assert.equal(k.kuota_ai_tambahan, 0);
  const p = (await admin.from('pemakaian_ai').select('jumlah').eq('keluarga_id', A.id).eq('bulan', bulan).single()).data;
  assert.equal(p.jumlah, 5);
  // AI gagal: kuota dikembalikan.
  assert.ifError((await admin.rpc('kembalikan_kuota_ai', { k: A.id, b: bulan, tambahan: true })).error);
  const lagi = (await admin.rpc('pakai_kuota_ai', { k: A.id, b: bulan })).data[0];
  assert.deepEqual([lagi.boleh, lagi.tambahan, lagi.sisa], [true, true, 0]);
});
