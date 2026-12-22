// Tes migrasi 006 terhadap Supabase LOKAL (Docker): kode referral, bonus sekali saja,
// dan tabel log webhook / referral / jeda yang tertutup bagi aplikasi. Semua akun dan data di sini contoh.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, anon, akun } from './lokal.mjs';

const K = {};
const F = {};

before(async () => {
  for (const n of ['P', 'B', 'M', 'C']) K[n] = await akun('rf-' + n.toLowerCase());
  F.P = (await K.P.c.rpc('buat_keluarga', { p_nama: 'Keluarga Pengundang' })).data;
  F.B = (await K.B.c.rpc('buat_keluarga', { p_nama: 'Keluarga Baru' })).data;
  F.C = (await K.C.c.rpc('buat_keluarga', { p_nama: 'Keluarga Sudah Aktif' })).data;
  await admin.from('keluarga').update({ lunas: true, maks_anggota: 3 }).eq('id', F.P.id);
  await admin.from('keluarga').update({ maks_anggota: 3 }).eq('id', F.B.id);
  await admin.from('keluarga').update({ lunas: true }).eq('id', F.C.id);
  // M bergabung ke keluarga baru sebagai anggota biasa (bukan Admin).
  const g = await K.M.c.rpc('gabung_keluarga', { p_kode: F.B.kode_undangan });
  assert.ifError(g.error);
});

after(async () => {
  for (const k of Object.values(K)) await admin.auth.admin.deleteUser(k.id).catch(() => {});
  for (const f of Object.values(F)) if (f) await admin.from('keluarga').delete().eq('id', f.id);
});

test('kode referral dibuat sekali, 8 karakter, dan tetap sama saat diminta lagi', async () => {
  const a = await K.P.c.rpc('kode_referral_saya');
  assert.ifError(a.error);
  assert.match(a.data, /^[A-HJKMNP-Z2-9]{8}$/);
  const b = await K.P.c.rpc('kode_referral_saya');
  assert.equal(b.data, a.data);
  F.P.ref = a.data;
  assert.notEqual(F.P.ref, F.P.kode_undangan.slice(0, 8), 'kode referral tidak boleh membocorkan kode undangan');
});

test('pakai kode referral: ditolak untuk anggota biasa, kode salah, diri sendiri, dan keluarga yang sudah aktif', async () => {
  assert.equal((await K.M.c.rpc('pakai_kode_referral', { p_kode: F.P.ref })).data.alasan, 'bukan_admin');
  assert.equal((await K.B.c.rpc('pakai_kode_referral', { p_kode: 'SALAH123' })).data.alasan, 'kode_salah');
  const sendiri = (await K.B.c.rpc('kode_referral_saya')).data;
  assert.equal((await K.B.c.rpc('pakai_kode_referral', { p_kode: sendiri })).data.alasan, 'diri_sendiri');
  assert.equal((await K.C.c.rpc('pakai_kode_referral', { p_kode: F.P.ref })).data.alasan, 'sudah_aktif');
});

test('keluarga baru tercatat sekali; bonus +50 hanya diberikan satu kali walau dipanggil berulang', async () => {
  const r = await K.B.c.rpc('pakai_kode_referral', { p_kode: F.P.ref.toLowerCase() });
  assert.ifError(r.error);
  assert.equal(r.data.alasan, 'tercatat');
  assert.equal((await K.B.c.rpc('pakai_kode_referral', { p_kode: F.P.ref })).data.alasan, 'sudah_tercatat');

  const awal = (await admin.from('keluarga').select('kuota_ai_tambahan').eq('id', F.P.id).single()).data.kuota_ai_tambahan;
  const hasil = await Promise.all(Array.from({ length: 5 }, () => admin.rpc('beri_bonus_referral', { k: F.B.id, o: 'pesanan-contoh-1', n: 50 })));
  for (const h of hasil) assert.ifError(h.error);
  assert.equal(hasil.filter((h) => h.data === true).length, 1, 'bonus hanya boleh berhasil sekali');
  const akhir = (await admin.from('keluarga').select('kuota_ai_tambahan').eq('id', F.P.id).single()).data.kuota_ai_tambahan;
  assert.equal(akhir - awal, 50);

  const ring = await K.P.c.rpc('ringkasan_referral_saya');
  assert.ifError(ring.error);
  assert.deepEqual({ ...ring.data }, { tercatat: 1, aktif: 1, bonus: 50 });
  // Keluarga baru tidak melihat ringkasan milik pengundang.
  assert.equal((await K.B.c.rpc('ringkasan_referral_saya')).data.tercatat, 0);
});

test('aplikasi tidak bisa memberi bonus sendiri atau memakai jeda asisten', async () => {
  for (const c of [K.P.c, anon]) {
    assert.ok((await c.rpc('beri_bonus_referral', { k: F.B.id, o: 'x', n: 999 })).error, 'beri_bonus_referral harus ditolak');
    assert.ok((await c.rpc('cek_jeda_ai', { k: F.P.id, detik: 3 })).error, 'cek_jeda_ai harus ditolak');
    assert.ok((await c.rpc('kode_referral_acak')).error, 'kode_referral_acak harus ditolak');
  }
  assert.ok((await anon.rpc('kode_referral_saya')).error);
  assert.ok((await anon.rpc('pakai_kode_referral', { p_kode: F.P.ref })).error);
});

test('log webhook, catatan referral, dan jeda asisten tidak bisa dibaca atau ditulis aplikasi', async () => {
  await admin.from('payment_webhook_logs').insert({ mayar_payment_id: 'contoh-' + Date.now(), event: 'payment.received', jumlah: 29000 });
  for (const c of [K.P.c, K.B.c, anon]) {
    for (const t of ['payment_webhook_logs', 'referral', 'jeda_ai']) {
      const r = await c.from(t).select('*');
      assert.ok(r.error || r.data.length === 0, `${t} terbaca dari aplikasi`);
    }
    const w = await c.from('payment_webhook_logs').insert({ mayar_payment_id: 'palsu', event: 'x' });
    assert.ok(w.error, 'log webhook tidak boleh ditulis aplikasi');
    const rf = await c.from('referral').insert({ keluarga_baru: F.C.id, pengundang: F.P.id });
    assert.ok(rf.error, 'catatan referral tidak boleh ditulis aplikasi');
  }
});

test('jeda asisten: pertanyaan kedua dalam 3 detik ditolak, keluarga lain tidak terpengaruh', async () => {
  const a = await admin.rpc('cek_jeda_ai', { k: F.P.id, detik: 3 });
  assert.ifError(a.error); assert.equal(a.data, true);
  assert.equal((await admin.rpc('cek_jeda_ai', { k: F.P.id, detik: 3 })).data, false);
  assert.equal((await admin.rpc('cek_jeda_ai', { k: F.C.id, detik: 3 })).data, true);
});
