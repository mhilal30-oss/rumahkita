// Tes migrasi 005 terhadap Supabase LOKAL (Docker): pindah ke keluarga pasangan.
// Memastikan catatan pindah utuh, keluarga lain tetap terpisah, dan keluarga lama tidak bocor.
// Semua akun dan isi data di sini contoh.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, akun } from './lokal.mjs';

const K = {};
const F = {};

async function keluarga(k, nama, { lunas = true, dompet } = {}) {
  const r = await k.c.rpc('buat_keluarga', { p_nama: nama });
  assert.ifError(r.error);
  const upd = { lunas };
  if (dompet) upd.pengaturan = { wallets: dompet, openBal: dompet.reduce((a, w) => a + w.bal, 0), openDate: '2026-12-01' };
  assert.ifError((await admin.from('keluarga').update(upd).eq('id', r.data.id)).error);
  return (await admin.from('keluarga').select('*').eq('id', r.data.id).single()).data;
}
const isi = (fam, id, koleksi, x) => admin.from('data').insert({ keluarga_id: fam, id, koleksi, isi: x });
const baris = async (c, fam) => (await c.from('data').select('id, keluarga_id').eq('keluarga_id', fam)).data ?? [];

before(async () => {
  for (const n of ['A', 'B', 'C', 'D', 'E', 'G', 'H', 'X']) K[n] = await akun('pk-' + n.toLowerCase());
  F.A = await keluarga(K.A, 'Keluarga Pasangan A', { dompet: [{ id: 'wa1', name: 'BCA', bal: 1000000 }] });
  F.B = await keluarga(K.B, 'Keluarga Lama B', { lunas: false, dompet: [{ id: 'wb1', name: 'Jago', bal: 500000 }] });
  F.C = await keluarga(K.C, 'Keluarga Lama C', { lunas: false });
  F.D = await keluarga(K.D, 'Keluarga Pasangan D');
  F.E = await keluarga(K.E, 'Keluarga Lunas E');
  F.G = await keluarga(K.G, 'Keluarga Belum Aktif G', { lunas: false });
  F.H = await keluarga(K.H, 'Keluarga Berdua H');
  await admin.from('keluarga').update({ maks_anggota: 3 }).eq('id', F.H.id);
  assert.ifError((await K.X.c.rpc('gabung_keluarga', { p_kode: F.H.kode_undangan })).error);
  assert.ifError((await isi(F.A.id, 'sama', 'tx', { amt: 1, note: 'milik A' })).error);
  assert.ifError((await isi(F.A.id, 'a-1', 'tx', { amt: 2 })).error);
  for (const [id, amt] of [['sama', 10], ['b-1', 20], ['b-2', 30]]) assert.ifError((await isi(F.B.id, id, 'tx', { amt, wal: 'wb1' })).error);
  assert.ifError((await isi(F.C.id, 'c-1', 'shop', { name: 'contoh' })).error);
});

after(async () => {
  for (const k of Object.values(K)) await admin.auth.admin.deleteUser(k.id).catch(() => {});
  for (const f of Object.values(F)) await admin.from('keluarga').delete().eq('id', f.id);
});

test('pindah dan gabungkan: semua catatan ikut, id yang bentrok diberi akhiran, dompet digabung', async () => {
  const r = await K.B.c.rpc('pindah_keluarga', { p_kode: F.A.kode_undangan.toLowerCase(), p_bawa: true });
  assert.ifError(r.error);
  assert.equal(r.data.id, F.A.id);
  assert.equal(r.data.dipindah, 3);
  assert.equal(r.data.lama, 'dihapus');

  const semua = (await admin.from('data').select('id, isi').eq('keluarga_id', F.A.id)).data;
  assert.equal(semua.length, 5);
  assert.equal(semua.find((x) => x.id === 'sama').isi.note, 'milik A', 'catatan pasangan tertimpa');
  assert.ok(semua.some((x) => /^sama-[0-9a-f]{6}$/.test(x.id) && x.isi.amt === 10), 'catatan yang bentrok hilang');
  // Keduanya melihat catatan yang sama; keluarga lama sudah tidak ada.
  assert.equal((await baris(K.A.c, F.A.id)).length, 5);
  assert.equal((await baris(K.B.c, F.A.id)).length, 5);
  assert.equal((await admin.from('keluarga').select('id').eq('id', F.B.id)).data.length, 0);
  const p = (await admin.from('keluarga').select('pengaturan').eq('id', F.A.id).single()).data.pengaturan;
  assert.deepEqual(p.wallets.map((w) => w.id), ['wa1', 'wb1']);
  assert.equal(Number(p.openBal), 1500000);
  const a = (await admin.from('anggota').select('keluarga_id, peran').eq('user_id', K.B.id).single()).data;
  assert.deepEqual(a, { keluarga_id: F.A.id, peran: 'anggota' });
});

test('mulai baru: catatan lama tidak ikut, keluarga lama diarsipkan dan tidak bisa dibuka siapa pun', async () => {
  const kodeLama = F.C.kode_undangan;
  const r = await K.C.c.rpc('pindah_keluarga', { p_kode: F.D.kode_undangan, p_bawa: false });
  assert.ifError(r.error);
  assert.equal(r.data.dipindah, 0);
  assert.equal(r.data.lama, 'diarsipkan');
  assert.equal((await baris(K.C.c, F.C.id)).length, 0, 'akun yang pindah masih bisa membaca keluarga lama');
  assert.equal((await baris(K.D.c, F.C.id)).length, 0, 'pasangan bisa membaca keluarga lama');
  assert.equal((await baris(K.C.c, F.D.id)).length, 0);
  const lama = (await admin.from('keluarga').select('*').eq('id', F.C.id).single()).data;
  assert.ok(lama.diarsipkan_pada);
  assert.equal(lama.diarsipkan_oleh, K.C.id);
  assert.notEqual(lama.kode_undangan, kodeLama, 'kode keluarga arsip masih berlaku');
  assert.equal((await admin.from('data').select('id').eq('keluarga_id', F.C.id)).data.length, 1, 'catatan arsip hilang');
  // Kode lama tidak bisa dipakai untuk masuk ke keluarga arsip.
  const z = await K.G.c.rpc('lihat_undangan', { p_kode: kodeLama });
  assert.ok(z.data?.error);
});

test('keluarga arsip ikut terhapus saat akunnya dihapus', async () => {
  assert.ifError((await admin.auth.admin.deleteUser(K.C.id)).error);
  delete K.C;
  assert.equal((await admin.from('keluarga').select('id').eq('id', F.C.id)).data.length, 0);
  assert.equal((await admin.from('data').select('id').eq('keluarga_id', F.C.id)).data.length, 0);
});

test('penjagaan: anggota lebih dari satu, aktif ke belum aktif, penuh, kode salah, keluarga sendiri', async () => {
  const lebih = await K.X.c.rpc('pindah_keluarga', { p_kode: F.E.kode_undangan, p_bawa: true });
  assert.match(lebih.error?.message ?? '', /masih punya anggota lain/);
  const turun = await K.E.c.rpc('pindah_keluarga', { p_kode: F.G.kode_undangan, p_bawa: true });
  assert.match(turun.error?.message ?? '', /sudah aktif/);
  const penuh = await K.E.c.rpc('pindah_keluarga', { p_kode: F.A.kode_undangan, p_bawa: false });
  assert.match(penuh.error?.message ?? '', /sudah penuh/);
  const salah = await K.E.c.rpc('pindah_keluarga', { p_kode: 'BUKANKODE', p_bawa: true });
  assert.ifError(salah.error); assert.equal(salah.data.error, 'Kode keluarga tidak ditemukan.');
  const sendiri = await K.E.c.rpc('pindah_keluarga', { p_kode: F.E.kode_undangan, p_bawa: true });
  assert.match(sendiri.error?.message ?? '', /sudah tergabung di keluarga ini/);
  // Tidak ada yang berubah.
  assert.equal((await admin.from('anggota').select('keluarga_id').eq('user_id', K.E.id).single()).data.keluarga_id, F.E.id);
  assert.equal((await admin.from('anggota').select('keluarga_id').eq('user_id', K.X.id).single()).data.keluarga_id, F.H.id);
});

test('akun tanpa login dan akun tanpa keluarga tidak bisa memakai pindah_keluarga', async () => {
  const { anon } = await import('./lokal.mjs');
  assert.ok((await anon.rpc('pindah_keluarga', { p_kode: F.A.kode_undangan, p_bawa: true })).error);
  const baru = await akun('pk-kosong');
  K.kosong = baru;
  const r = await baru.c.rpc('pindah_keluarga', { p_kode: F.D.kode_undangan, p_bawa: true });
  assert.match(r.error?.message ?? '', /belum punya keluarga/);
});
