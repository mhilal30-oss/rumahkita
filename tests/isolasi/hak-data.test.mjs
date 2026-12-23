// Tes hak penghapusan data (UU PDP) lewat Edge Function hapus-akun. Dijalankan terhadap
// Supabase LOKAL (Docker), bukan produksi. Semua akun dan isi data di sini contoh.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, akhiran, akun, fungsi } from './lokal.mjs';

const K = {};
const F = {}; // X: pemilik P + anggota Q lalu U, Y: R sendirian, Z: pemilik S + anggota T, W: pemilik O

const ada = async (tabel, kolom, nilai) => (await admin.from(tabel).select('*').eq(kolom, nilai)).data;
const akunAda = async (id) => !(await admin.auth.admin.getUserById(id)).error;
const hapus = (siapa, body) => fungsi('hapus-akun', { token: K[siapa].token, body });

async function keluarga(kode, pemilik, anggota = []) {
  const r = await K[pemilik].c.rpc('buat_keluarga', { p_nama: 'Keluarga ' + kode });
  assert.ifError(r.error);
  for (const a of anggota) assert.ifError((await K[a].c.rpc('gabung_keluarga', { p_kode: r.data.kode_undangan })).error);
  await admin.from('keluarga').update({ lunas: true, maks_anggota: 5 }).eq('id', r.data.id);
  assert.ifError((await K[pemilik].c.from('data').insert([
    { keluarga_id: r.data.id, id: kode + '-tx', koleksi: 'tx', isi: { type: 'out', amt: 10000, cat: 'Dapur & makan' } },
    { keluarga_id: r.data.id, id: kode + '-bill', koleksi: 'bills', isi: { name: 'Listrik', amt: 200000, day: 5 } },
  ])).error);
  assert.ifError((await admin.from('pesanan').insert({ order_id: `RK-HD-${kode}-${akhiran}`, keluarga_id: r.data.id, jenis: 'lisensi', jumlah: 29000, status: 'lunas', email: K[pemilik].email })).error);
  assert.ifError((await admin.from('pemakaian_ai').insert({ keluarga_id: r.data.id, bulan: '2026-12', jumlah: 2 })).error);
  assert.ifError((await K[pemilik].c.from('push_langganan').insert({ endpoint: `https://push.contoh.test/${kode}-${akhiran}`, keluarga_id: r.data.id, user_id: K[pemilik].id, p256dh: 'x', auth: 'y' })).error);
  return r.data;
}

before(async () => {
  for (const n of ['P', 'Q', 'U', 'R', 'S', 'T', 'O', 'N', 'M']) K[n] = await akun('hd-' + n.toLowerCase());
  F.X = await keluarga('X', 'P', ['Q']);
  F.Y = await keluarga('Y', 'R');
  F.Z = await keluarga('Z', 'S', ['T']);
  F.W = await keluarga('W', 'O');
  F.V = await keluarga('V', 'N', ['M']);
});

after(async () => {
  for (const k of Object.values(K)) await admin.auth.admin.deleteUser(k.id).catch(() => {});
  await admin.from('keluarga').delete().in('id', Object.values(F).map((f) => f.id));
  await admin.from('pesanan').delete().like('order_id', `RK-HD-%-${akhiran}`);
});

test('hapus-akun menolak tanpa login, aksi tidak dikenal, dan konfirmasi salah', async () => {
  assert.equal((await fungsi('hapus-akun', { body: { aksi: 'akun', konfirmasi: 'HAPUS' } })).status, 401);
  assert.equal((await hapus('Q', { aksi: 'lain' })).status, 400);
  assert.equal((await hapus('Q', { aksi: 'akun', konfirmasi: 'hapus saja' })).status, 400);
  assert.ok(await akunAda(K.Q.id), 'akun terhapus walau konfirmasi salah');
});

test('anggota biasa tidak bisa menghapus keluarga', async () => {
  const r = await hapus('Q', { aksi: 'keluarga', konfirmasi: F.X.nama });
  assert.equal(r.status, 403);
  assert.equal((await ada('keluarga', 'id', F.X.id)).length, 1);
  assert.equal((await ada('data', 'keluarga_id', F.X.id)).length, 2);
});

test('kosongkan catatan: hanya pemilik, catatan hilang, keluarga dan status lunas tetap', async () => {
  // Anggota biasa ditolak, nama keluarga lain ditolak.
  assert.equal((await hapus('M', { aksi: 'catatan', konfirmasi: F.V.nama })).status, 403);
  assert.equal((await hapus('N', { aksi: 'catatan', konfirmasi: F.X.nama })).status, 400);
  assert.equal((await ada('data', 'keluarga_id', F.V.id)).length, 2);
  // Pemilik mengosongkan: hanya catatan keluarganya yang hilang.
  assert.equal((await hapus('N', { aksi: 'catatan', konfirmasi: F.V.nama })).status, 200);
  assert.equal((await ada('data', 'keluarga_id', F.V.id)).length, 0);
  const k = await ada('keluarga', 'id', F.V.id);
  assert.equal(k.length, 1);
  assert.equal(k[0].lunas, true, 'status lunas hilang');
  assert.equal((await ada('anggota', 'keluarga_id', F.V.id)).length, 2);
  assert.equal((await ada('pesanan', 'keluarga_id', F.V.id)).length, 1);
  for (const f of [F.X, F.Y, F.Z]) assert.equal((await ada('data', 'keluarga_id', f.id)).length, 2, 'catatan keluarga lain ikut hilang');
});

test('pemilik hanya bisa menghapus keluarganya sendiri', async () => {
  // O memakai nama keluarga X: ditolak karena tidak cocok dengan keluarganya sendiri.
  assert.equal((await hapus('O', { aksi: 'keluarga', konfirmasi: F.X.nama })).status, 400);
  assert.equal((await hapus('P', { aksi: 'keluarga', konfirmasi: 'Keluarga Lain' })).status, 400);
  assert.equal((await ada('keluarga', 'id', F.X.id)).length, 1);
  // O menghapus keluarga W miliknya: keluarga lain tidak tersentuh.
  assert.equal((await hapus('O', { aksi: 'keluarga', konfirmasi: F.W.nama })).status, 200);
  assert.equal((await ada('keluarga', 'id', F.W.id)).length, 0);
  for (const f of [F.X, F.Y, F.Z]) {
    assert.equal((await ada('keluarga', 'id', f.id)).length, 1, 'keluarga lain ikut terhapus');
    assert.equal((await ada('data', 'keluarga_id', f.id)).length, 2, 'data keluarga lain ikut terhapus');
  }
  assert.ok(await akunAda(K.O.id), 'hapus keluarga tidak menghapus akun pemiliknya');
});

test('anggota biasa menghapus akun: hanya akunnya yang hilang, catatan keluarga tetap', async () => {
  assert.equal((await hapus('Q', { aksi: 'akun', konfirmasi: 'HAPUS' })).status, 200);
  assert.ok(!(await akunAda(K.Q.id)), 'akun Q masih ada');
  assert.equal((await ada('anggota', 'user_id', K.Q.id)).length, 0);
  assert.equal((await ada('data', 'keluarga_id', F.X.id)).length, 2);
  const p = await ada('anggota', 'user_id', K.P.id);
  assert.equal(p[0].peran, 'pemilik');
});

test('pemilik menghapus akun: peran pemilik pindah ke anggota lain', async () => {
  assert.equal((await hapus('S', { aksi: 'akun', konfirmasi: 'HAPUS' })).status, 200);
  assert.ok(!(await akunAda(K.S.id)));
  const t = await ada('anggota', 'user_id', K.T.id);
  assert.equal(t[0].peran, 'pemilik');
  assert.equal((await ada('keluarga', 'id', F.Z.id)).length, 1);
  assert.equal((await ada('data', 'keluarga_id', F.Z.id)).length, 2);
  assert.equal((await ada('push_langganan', 'user_id', K.S.id)).length, 0, 'langganan push S masih ada');
});

test('anggota terakhir menghapus akun: keluarga ikut terhapus, riwayat pembayaran disimpan tanpa email', async () => {
  assert.equal((await hapus('R', { aksi: 'akun', konfirmasi: 'HAPUS' })).status, 200);
  assert.ok(!(await akunAda(K.R.id)));
  assert.equal((await ada('keluarga', 'id', F.Y.id)).length, 0);
  assert.equal((await ada('data', 'keluarga_id', F.Y.id)).length, 0);
  assert.equal((await ada('pemakaian_ai', 'keluarga_id', F.Y.id)).length, 0);
  const ps = await ada('pesanan', 'order_id', `RK-HD-Y-${akhiran}`);
  assert.equal(ps.length, 1, 'riwayat pembayaran ikut terhapus');
  assert.equal(ps[0].keluarga_id, null);
  assert.equal(ps[0].email, null, 'email di riwayat pembayaran masih ada');
  assert.equal(ps[0].jumlah, 29000);
});

test('pemilik menghapus keluarga: semua data hilang, akun anggota tetap tanpa keluarga', async () => {
  assert.ifError((await K.U.c.rpc('gabung_keluarga', { p_kode: F.X.kode_undangan })).error);
  assert.equal((await hapus('P', { aksi: 'keluarga', konfirmasi: F.X.nama })).status, 200);
  assert.equal((await ada('keluarga', 'id', F.X.id)).length, 0);
  assert.equal((await ada('data', 'keluarga_id', F.X.id)).length, 0);
  assert.equal((await ada('anggota', 'keluarga_id', F.X.id)).length, 0);
  assert.equal((await ada('push_langganan', 'keluarga_id', F.X.id)).length, 0);
  assert.ok(await akunAda(K.P.id));
  assert.ok(await akunAda(K.U.id));
  const ps = (await ada('pesanan', 'order_id', `RK-HD-X-${akhiran}`))[0];
  assert.ok(ps && ps.keluarga_id === null && ps.email === null);
  // Keluarga Z (milik T) tidak tersentuh.
  assert.equal((await ada('data', 'keluarga_id', F.Z.id)).length, 2);
});
