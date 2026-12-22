// Tes dompet pribadi (migrasi 004) terhadap Supabase LOKAL (Docker): catatan is_private hanya bisa dibaca,
// diubah, dan dihapus oleh pemiliknya, termasuk oleh pasangan di keluarga yang sama. Semua akun dan isi data contoh.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, akun } from './lokal.mjs';

const K = {};
let A, B;
const ID = { priv: 'tx-priv-' + Date.now(), umum: 'tx-umum-' + Date.now() };
const baris = (fam, id, isi, pemilik) => ({ keluarga_id: fam, id, koleksi: 'tx', isi, ...(pemilik ? { is_private: true, owner_user_id: pemilik } : {}) });
const lihatAdmin = async (id) => (await admin.from('data').select('*').eq('keluarga_id', A.id).eq('id', id).maybeSingle()).data;

before(async () => {
  for (const n of ['A1', 'A2', 'A3', 'B1']) K[n] = await akun('dp-' + n.toLowerCase());
  A = (await K.A1.c.rpc('buat_keluarga', { p_nama: 'Keluarga Dompet A' })).data;
  B = (await K.B1.c.rpc('buat_keluarga', { p_nama: 'Keluarga Dompet B' })).data;
  await admin.from('keluarga').update({ maks_anggota: 5, lunas: true }).in('id', [A.id, B.id]);
  assert.ifError((await K.A2.c.rpc('gabung_keluarga', { p_kode: A.kode_undangan })).error);
  assert.ifError((await K.A3.c.rpc('gabung_keluarga', { p_kode: A.kode_undangan })).error);
  assert.ifError((await K.A1.c.from('data').insert(baris(A.id, ID.priv, { type: 'out', amt: 150000, cat: 'Hiburan', wal: 'w-a1', priv: true }, K.A1.id))).error);
  assert.ifError((await K.A1.c.from('data').insert(baris(A.id, ID.umum, { type: 'out', amt: 50000, cat: 'Dapur & makan', wal: 'w-bersama' }))).error);
});

after(async () => {
  for (const k of Object.values(K)) await admin.auth.admin.deleteUser(k.id).catch(() => {});
  await admin.from('keluarga').delete().in('id', [A?.id, B?.id].filter(Boolean));
});

test('pemilik melihat catatan pribadinya, pasangan hanya melihat catatan bersama', async () => {
  const a1 = (await K.A1.c.from('data').select('id').eq('keluarga_id', A.id)).data.map((r) => r.id).sort();
  assert.deepEqual(a1, [ID.priv, ID.umum].sort());
  const a2 = (await K.A2.c.from('data').select('id,isi')).data;
  assert.deepEqual(a2.map((r) => r.id), [ID.umum], 'pasangan bisa membaca catatan pribadi');
  const langsung = await K.A2.c.from('data').select('*').eq('id', ID.priv);
  assert.ifError(langsung.error);
  assert.deepEqual(langsung.data, []);
  assert.deepEqual((await K.B1.c.from('data').select('id').eq('keluarga_id', A.id)).data, [], 'keluarga lain bisa membaca');
});

test('pasangan tidak bisa mengubah, menimpa, atau menghapus catatan pribadi', async () => {
  await K.A2.c.from('data').update({ isi: { type: 'out', amt: 1, cat: 'Hiburan' } }).eq('keluarga_id', A.id).eq('id', ID.priv);
  await K.A2.c.from('data').delete().eq('keluarga_id', A.id).eq('id', ID.priv);
  // Upsert dengan id yang sama (seperti aplikasi menyimpan) juga tidak boleh menimpa atau membuka catatan itu.
  const up = await K.A2.c.from('data').upsert(baris(A.id, ID.priv, { type: 'out', amt: 2, cat: 'Hiburan' }));
  assert.ok(up.error, 'upsert pasangan atas catatan pribadi diterima');
  const r = await lihatAdmin(ID.priv);
  assert.ok(r, 'catatan pribadi terhapus oleh pasangan');
  assert.equal(r.isi.amt, 150000);
  assert.equal(r.is_private, true);
  assert.equal(r.owner_user_id, K.A1.id);
});

test('tidak bisa membuat catatan pribadi atas nama orang lain atau tanpa pemilik', async () => {
  const atasNama = await K.A2.c.from('data').insert(baris(A.id, 'tx-palsu-' + Date.now(), { type: 'out', amt: 1 }, K.A1.id));
  assert.ok(atasNama.error, 'pasangan membuat catatan pribadi milik orang lain');
  const tanpa = await K.A2.c.from('data').insert({ keluarga_id: A.id, id: 'tx-tanpa-' + Date.now(), koleksi: 'tx', isi: {}, is_private: true });
  assert.ok(tanpa.error, 'catatan pribadi tanpa pemilik diterima');
  const pemilikTanpaPribadi = await K.A2.c.from('data').insert({ keluarga_id: A.id, id: 'tx-campur-' + Date.now(), koleksi: 'tx', isi: {}, owner_user_id: K.A2.id });
  assert.ok(pemilikTanpaPribadi.error, 'pemilik diisi untuk catatan bersama');
  // Catatan bersama milik keluarga tidak bisa "diambil" jadi pribadi orang lain.
  await K.A2.c.from('data').update({ is_private: true, owner_user_id: K.A1.id }).eq('keluarga_id', A.id).eq('id', ID.umum);
  assert.equal((await lihatAdmin(ID.umum)).is_private, false);
});

test('pemilik bisa mengubah dan membuka lagi catatan pribadinya', async () => {
  const ubah = await K.A1.c.from('data').update({ isi: { type: 'out', amt: 160000, cat: 'Hiburan', wal: 'w-a1', priv: true } }).eq('keluarga_id', A.id).eq('id', ID.priv).select('id');
  assert.ifError(ubah.error);
  assert.equal(ubah.data.length, 1);
  // Aplikasi selalu mengirim is_private dan owner_user_id saat keluarga memakai dompet pribadi.
  const buka = await K.A1.c.from('data').upsert({ ...baris(A.id, ID.priv, { type: 'out', amt: 160000, cat: 'Hiburan', wal: 'w-a1' }), is_private: false, owner_user_id: null }).select('is_private,owner_user_id');
  assert.ifError(buka.error);
  assert.deepEqual(buka.data[0], { is_private: false, owner_user_id: null });
  assert.ok((await K.A2.c.from('data').select('id').eq('id', ID.priv)).data.length === 1, 'catatan yang dibuka lagi tidak terlihat pasangan');
  // Kembalikan jadi pribadi untuk tes berikutnya.
  assert.ifError((await K.A1.c.from('data').upsert(baris(A.id, ID.priv, { type: 'out', amt: 160000, cat: 'Hiburan', wal: 'w-a1', priv: true }, K.A1.id))).error);
});

test('ekspor data milik pasangan tidak memuat catatan pribadi anggota lain', async () => {
  // Tombol unduh data di aplikasi mengambil semua baris keluarga lewat klien biasa, jadi tunduk pada aturan yang sama.
  const semua = (await K.A3.c.from('data').select('id,koleksi,isi').eq('keluarga_id', A.id)).data;
  assert.ok(semua.every((r) => r.id !== ID.priv));
  assert.ok(!JSON.stringify(semua).includes('160000'));
});

test('ingatan harga (koleksi harga) bisa disimpan dan dibaca seluruh keluarga', async () => {
  const id = 'h-beras-5-kg';
  assert.ifError((await K.A1.c.from('data').upsert({ keluarga_id: A.id, id, koleksi: 'harga', isi: { name: 'Beras 5 kg', r: [{ p: 74000, s: 'Pasar', d: '2026-12-01' }] } })).error);
  assert.equal((await K.A2.c.from('data').select('id').eq('id', id)).data.length, 1);
  assert.ok((await K.A1.c.from('data').insert({ keluarga_id: A.id, id: 'x-' + Date.now(), koleksi: 'bukan-koleksi', isi: {} })).error, 'koleksi tak dikenal diterima');
});

test('realtime: pasangan tidak menerima catatan pribadi baru', async () => {
  const c = K.A2.c;
  await c.realtime.setAuth(K.A2.token);
  const masuk = [];
  const ch = c.channel('dp-' + Date.now()).on('postgres_changes', { event: '*', schema: 'public', table: 'data', filter: 'keluarga_id=eq.' + A.id }, (p) => masuk.push(p.new && p.new.id));
  await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('realtime tidak tersambung')), 15000); ch.subscribe((s) => { if (s === 'SUBSCRIBED') { clearTimeout(t); res(); } }); });
  await new Promise((r) => setTimeout(r, 1000));
  const idP = 'tx-rt-priv-' + Date.now(), idU = 'tx-rt-umum-' + Date.now();
  assert.ifError((await K.A1.c.from('data').insert(baris(A.id, idP, { type: 'out', amt: 9, priv: true }, K.A1.id))).error);
  assert.ifError((await K.A1.c.from('data').insert(baris(A.id, idU, { type: 'out', amt: 8 }))).error);
  const batas = Date.now() + 10000;
  while (!masuk.includes(idU) && Date.now() < batas) await new Promise((r) => setTimeout(r, 200));
  await c.removeChannel(ch);
  assert.ok(masuk.includes(idU), 'catatan bersama tidak sampai lewat realtime');
  assert.ok(!masuk.includes(idP), 'catatan pribadi bocor lewat realtime');
});

test('akun pemilik dihapus: catatan pribadinya ikut terhapus, catatan bersama tetap', async () => {
  const idP = 'tx-a3-priv-' + Date.now(), idU = 'tx-a3-umum-' + Date.now();
  assert.ifError((await K.A3.c.from('data').insert(baris(A.id, idP, { type: 'out', amt: 7, priv: true }, K.A3.id))).error);
  assert.ifError((await K.A3.c.from('data').insert(baris(A.id, idU, { type: 'out', amt: 6 }))).error);
  assert.ifError((await admin.auth.admin.deleteUser(K.A3.id)).error);
  delete K.A3;
  assert.equal(await lihatAdmin(idP), null);
  assert.ok(await lihatAdmin(idU));
});
