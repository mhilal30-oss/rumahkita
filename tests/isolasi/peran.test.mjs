// Tes peran Admin/Anggota dan link undangan (migrasi 002) terhadap Supabase LOKAL (Docker).
// Semua akun dan isi data di sini contoh.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, anon, akun } from './lokal.mjs';

const K = {};
let A, B;
const peranDi = async (fam, id) => (await admin.from('anggota').select('peran').eq('keluarga_id', fam).eq('user_id', id).maybeSingle()).data?.peran;
const kodeDi = async (fam) => (await admin.from('keluarga').select('kode_undangan').eq('id', fam).single()).data.kode_undangan;

before(async () => {
  for (const n of ['A1', 'A2', 'A3', 'B1', 'C']) K[n] = await akun('pr-' + n.toLowerCase());
  A = (await K.A1.c.rpc('buat_keluarga', { p_nama: 'Keluarga Peran A' })).data;
  B = (await K.B1.c.rpc('buat_keluarga', { p_nama: 'Keluarga Peran B' })).data;
  await admin.from('keluarga').update({ maks_anggota: 5, lunas: true }).in('id', [A.id, B.id]);
  assert.ifError((await K.A2.c.rpc('gabung_keluarga', { p_kode: A.kode_undangan })).error);
  assert.ifError((await K.A3.c.rpc('gabung_keluarga', { p_kode: A.kode_undangan })).error);
  assert.ifError((await K.A3.c.from('push_langganan').insert({ endpoint: 'https://push.contoh.test/pr-a3-' + Date.now(), keluarga_id: A.id, user_id: K.A3.id, p256dh: 'x', auth: 'y' })).error);
});

after(async () => {
  for (const k of Object.values(K)) await admin.auth.admin.deleteUser(k.id).catch(() => {});
  await admin.from('keluarga').delete().in('id', [A?.id, B?.id].filter(Boolean));
});

test('pengunjung tanpa login tidak bisa memakai fungsi peran dan undangan', async () => {
  for (const [f, args] of [['anggota_keluarga', {}], ['lihat_undangan', { p_kode: A.kode_undangan }], ['ubah_peran', { p_user: K.A2.id, p_peran: 'pemilik' }],
    ['keluarkan_anggota', { p_user: K.A2.id }], ['buat_kode_baru', {}]]) {
    assert.ok((await anon.rpc(f, args)).error, f + ' terbuka untuk pengunjung tanpa login');
  }
});

test('daftar anggota hanya berisi keluarga sendiri, lengkap dengan email', async () => {
  const a = (await K.A2.c.rpc('anggota_keluarga')).data;
  assert.deepEqual(a.map((x) => x.email).sort(), [K.A1.email, K.A2.email, K.A3.email].sort());
  const b = (await K.B1.c.rpc('anggota_keluarga')).data;
  assert.deepEqual(b.map((x) => x.email), [K.B1.email]);
  assert.deepEqual((await K.C.c.rpc('anggota_keluarga')).data, [], 'akun tanpa keluarga melihat anggota');
});

test('lihat_undangan memberi nama keluarga untuk kode yang benar saja', async () => {
  const r = await K.C.c.rpc('lihat_undangan', { p_kode: B.kode_undangan.toLowerCase() });
  assert.ifError(r.error);
  assert.equal(r.data.nama, 'Keluarga Peran B');
  assert.equal(r.data.penuh, false);
  const salah = await K.C.c.rpc('lihat_undangan', { p_kode: 'ZZZZZZ' });
  assert.ifError(salah.error);
  assert.equal(salah.data.error, 'Link undangan ini sudah tidak berlaku.');
  assert.equal(salah.data.nama, undefined, 'kode salah membocorkan nama keluarga');
});

test('anggota biasa tidak bisa memakai aksi Admin', async () => {
  assert.ok((await K.A2.c.rpc('ubah_peran', { p_user: K.A2.id, p_peran: 'pemilik' })).error);
  assert.ok((await K.A2.c.rpc('keluarkan_anggota', { p_user: K.A3.id })).error);
  assert.ok((await K.A2.c.rpc('buat_kode_baru')).error);
  assert.equal(await peranDi(A.id, K.A2.id), 'anggota');
  assert.equal(await peranDi(A.id, K.A3.id), 'anggota');
  // Tabel anggota juga tidak bisa diubah langsung dari aplikasi.
  await K.A2.c.from('anggota').update({ peran: 'pemilik' }).eq('user_id', K.A2.id);
  assert.equal(await peranDi(A.id, K.A2.id), 'anggota');
});

test('Admin keluarga A tidak bisa menyentuh keluarga B', async () => {
  const kodeB = await kodeDi(B.id);
  assert.ok((await K.A1.c.rpc('ubah_peran', { p_user: K.B1.id, p_peran: 'anggota' })).error);
  assert.ok((await K.A1.c.rpc('keluarkan_anggota', { p_user: K.B1.id })).error);
  assert.ifError((await K.A1.c.rpc('buat_kode_baru')).error);
  assert.equal(await peranDi(B.id, K.B1.id), 'pemilik');
  assert.equal(await kodeDi(B.id), kodeB, 'kode keluarga B ikut berubah');
});

test('Admin mengubah peran; keluarga selalu punya minimal satu Admin', async () => {
  assert.ifError((await K.A1.c.rpc('ubah_peran', { p_user: K.A2.id, p_peran: 'pemilik' })).error);
  assert.equal(await peranDi(A.id, K.A2.id), 'pemilik');
  assert.ok((await K.A1.c.rpc('ubah_peran', { p_user: K.A2.id, p_peran: 'raja' })).error);
  assert.ifError((await K.A1.c.rpc('ubah_peran', { p_user: K.A1.id, p_peran: 'anggota' })).error);
  const r = await K.A2.c.rpc('ubah_peran', { p_user: K.A2.id, p_peran: 'anggota' });
  assert.match(r.error?.message || '', /minimal satu Admin/);
  assert.equal(await peranDi(A.id, K.A2.id), 'pemilik');
  // Kembalikan A1 jadi Admin untuk tes berikutnya.
  assert.ifError((await K.A2.c.rpc('ubah_peran', { p_user: K.A1.id, p_peran: 'pemilik' })).error);
});

test('Admin mengeluarkan anggota: akses dan langganan notifikasinya hilang', async () => {
  assert.ok((await K.A1.c.rpc('keluarkan_anggota', { p_user: K.A1.id })).error, 'Admin bisa mengeluarkan diri sendiri');
  assert.ifError((await K.A1.c.rpc('keluarkan_anggota', { p_user: K.A3.id })).error);
  assert.equal(await peranDi(A.id, K.A3.id), undefined);
  assert.equal((await K.A3.c.rpc('keluarga_saya')).data, null);
  assert.deepEqual((await K.A3.c.from('data').select('id').eq('keluarga_id', A.id)).data, []);
  assert.equal((await admin.from('push_langganan').select('endpoint').eq('user_id', K.A3.id)).data.length, 0);
});

test('link baru membuat kode lama tidak berlaku', async () => {
  const lama = await kodeDi(A.id);
  const baru = (await K.A1.c.rpc('buat_kode_baru')).data;
  assert.match(baru, /^[A-HJKMNP-Z2-9]{12}$/);
  assert.notEqual(baru, lama);
  assert.ok((await K.C.c.rpc('lihat_undangan', { p_kode: lama })).data.error);
  assert.equal((await K.C.c.rpc('gabung_keluarga', { p_kode: lama })).data?.id ?? null, null, 'kode lama masih bisa dipakai');
  assert.ifError((await K.C.c.rpc('gabung_keluarga', { p_kode: baru })).error);
  assert.equal(await peranDi(A.id, K.C.id), 'anggota');
});
