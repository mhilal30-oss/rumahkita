// Tes pemisahan data antarkeluarga. Dijalankan terhadap Supabase LOKAL (Docker), bukan produksi:
//   npm run supabase:mulai   lalu   npm run tes:isolasi
// Membuktikan akun keluarga A tidak bisa membaca, mengubah, atau menghapus data keluarga B,
// termasuk lewat RPC, Realtime, Edge Function, dan push_langganan.
// Semua akun, email, dan isi data di sini contoh.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const WORKDIR = path.dirname(fileURLToPath(import.meta.url));

function envLokal() {
  const out = execSync('npx supabase status -o env --workdir .', { cwd: WORKDIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const env = Object.fromEntries(out.split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
  const url = env.API_URL;
  if (!url || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error('Supabase lokal belum jalan (npm run supabase:mulai). Tes ini tidak boleh memakai server produksi.');
  return { url, anon: env.ANON_KEY || env.PUBLISHABLE_KEY, service: env.SERVICE_ROLE_KEY || env.SECRET_KEY };
}

const E = envLokal();
const opsi = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(E.url, E.service, opsi);
const anon = createClient(E.url, E.anon, opsi);
const SANDI = 'sandi-tes-' + Math.random().toString(36).slice(2);
const akhiran = Date.now().toString(36);

async function akun(nama) {
  const email = `${nama}-${akhiran}@contoh.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: SANDI, email_confirm: true });
  assert.ifError(error);
  const c = createClient(E.url, E.anon, opsi);
  const { data: s, error: e2 } = await c.auth.signInWithPassword({ email, password: SANDI });
  assert.ifError(e2);
  return { id: data.user.id, email, c, token: s.session.access_token };
}

// Server Mayar palsu: setiap link dianggap "paid" dengan nominal yang diminta. Dipakai untuk
// membuktikan "Saya sudah bayar, cek lagi" hanya memeriksa pesanan keluarga pemanggil.
let mayar;
const nominal = new Map();

const K = {}; // A1 (admin A), A2 (anggota A), B1 (admin B), C (belum punya keluarga)
let famA, famB;

before(async () => {
  mayar = http.createServer((req, res) => {
    const ref = decodeURIComponent((req.url.match(/\/payment\/([^/?]+)/) || [])[1] || '');
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ data: { id: ref, status: 'paid', amount: nominal.get(ref) ?? 0, transactions: [] } }));
  }).listen(54399, '0.0.0.0');

  K.A1 = await akun('a1'); K.A2 = await akun('a2'); K.B1 = await akun('b1'); K.C = await akun('c');
  const a = await K.A1.c.rpc('buat_keluarga', { p_nama: 'Keluarga A' }); assert.ifError(a.error); famA = a.data;
  const b = await K.B1.c.rpc('buat_keluarga', { p_nama: 'Keluarga B' }); assert.ifError(b.error); famB = b.data;
  const g = await K.A2.c.rpc('gabung_keluarga', { p_kode: famA.kode_undangan }); assert.ifError(g.error);
  // Aktifkan kedua keluarga lewat service role (seperti server setelah verifikasi Mayar).
  assert.ifError((await admin.from('keluarga').update({ lunas: true }).in('id', [famA.id, famB.id])).error);
  // Isi data contoh keluarga B.
  assert.ifError((await K.B1.c.from('data').insert([
    { keluarga_id: famB.id, id: 'b-tx-1', koleksi: 'tx', isi: { type: 'out', amt: 50000, cat: 'Dapur & makan', note: 'rahasia B' } },
    { keluarga_id: famB.id, id: 'b-bill-1', koleksi: 'bills', isi: { name: 'Listrik B', amt: 300000, day: 20 } },
  ])).error);
  assert.ifError((await K.A1.c.from('data').insert({ keluarga_id: famA.id, id: 'a-tx-1', koleksi: 'tx', isi: { type: 'in', amt: 1, cat: 'Gaji' } })).error);
  assert.ifError((await admin.from('pesanan').insert([
    { order_id: 'RK-L-tes-B-' + akhiran, keluarga_id: famB.id, jenis: 'lisensi', jumlah: 29000, status: 'menunggu', ref_luar: 'ref-b-' + akhiran, email: K.B1.email },
  ])).error);
  nominal.set('ref-b-' + akhiran, 29000);
  assert.ifError((await admin.from('pemakaian_ai').insert({ keluarga_id: famB.id, bulan: '2026-12', jumlah: 3 })).error);
  assert.ifError((await K.B1.c.from('push_langganan').insert({ endpoint: 'https://push.contoh.test/b-' + akhiran, keluarga_id: famB.id, user_id: K.B1.id, p256dh: 'x', auth: 'y' })).error);
});

after(async () => {
  mayar?.close();
  for (const k of Object.values(K)) await admin.auth.admin.deleteUser(k.id).catch(() => {});
  await admin.from('keluarga').delete().in('id', [famA?.id, famB?.id].filter(Boolean));
});

const B_PADA = async (tabel, kolom, nilai) => (await admin.from(tabel).select('*').eq(kolom, nilai)).data;

test('keluarga_saya() mengembalikan keluarga masing-masing', async () => {
  assert.equal((await K.A1.c.rpc('keluarga_saya')).data, famA.id);
  assert.equal((await K.A2.c.rpc('keluarga_saya')).data, famA.id);
  assert.equal((await K.B1.c.rpc('keluarga_saya')).data, famB.id);
});

for (const nama of ['A1', 'A2']) {
  test(`${nama} tidak bisa membaca data keluarga B`, async () => {
    const c = K[nama].c;
    for (const [tabel, kolom, nilai] of [['data', 'keluarga_id', famB.id], ['keluarga', 'id', famB.id], ['anggota', 'keluarga_id', famB.id],
      ['pesanan', 'keluarga_id', famB.id], ['pemakaian_ai', 'keluarga_id', famB.id], ['push_langganan', 'keluarga_id', famB.id]]) {
      const { data, error } = await c.from(tabel).select('*').eq(kolom, nilai);
      assert.ifError(error);
      assert.deepEqual(data, [], `${tabel} milik B terbaca oleh ${nama}`);
    }
    const semua = (await c.from('data').select('keluarga_id,id')).data;
    // Kontrol positif: akun ini memang bisa membaca data keluarganya sendiri, jadi hasil kosong di atas berarti ditolak RLS.
    assert.ok(semua.some((r) => r.id === 'a-tx-1'), `${nama} tidak bisa membaca data keluarganya sendiri`);
    assert.ok(semua.every((r) => r.keluarga_id === famA.id), 'select tanpa filter memuat data keluarga lain');
    const milikB = (await K.B1.c.from('data').select('id').eq('keluarga_id', famB.id)).data;
    assert.equal(milikB.length, 2, 'B1 harus bisa membaca data keluarganya sendiri');
  });

  test(`${nama} tidak bisa menambah, mengubah, atau menghapus data keluarga B`, async () => {
    const c = K[nama].c;
    const ins = await c.from('data').insert({ keluarga_id: famB.id, id: 'sisipan-' + nama, koleksi: 'tx', isi: { amt: 1 } });
    assert.ok(ins.error, 'insert ke keluarga B harus ditolak');
    const up = await c.from('data').upsert({ keluarga_id: famB.id, id: 'b-tx-1', koleksi: 'tx', isi: { amt: 999 } });
    assert.ok(up.error, 'upsert ke baris B harus ditolak');
    await c.from('data').update({ isi: { amt: 1 } }).eq('keluarga_id', famB.id).eq('id', 'b-tx-1');
    await c.from('data').delete().eq('keluarga_id', famB.id);
    const b = await B_PADA('data', 'keluarga_id', famB.id);
    assert.equal(b.length, 2, 'baris B terhapus');
    assert.equal(b.find((r) => r.id === 'b-tx-1').isi.amt, 50000, 'baris B berubah');
    assert.ok(!(await B_PADA('data', 'id', 'sisipan-' + nama)).length);
  });

  test(`${nama} tidak bisa mengubah keluarga B atau keanggotaannya`, async () => {
    const c = K[nama].c;
    await c.from('keluarga').update({ nama: 'diretas', pengaturan: { x: 1 } }).eq('id', famB.id);
    const kb = (await B_PADA('keluarga', 'id', famB.id))[0];
    assert.equal(kb.nama, 'Keluarga B');
    const ang = await c.from('anggota').insert({ keluarga_id: famB.id, user_id: K[nama].id, peran: 'anggota' });
    assert.ok(ang.error, 'menyisipkan diri ke keluarga B harus ditolak');
    await c.from('anggota').delete().eq('keluarga_id', famB.id);
    assert.equal((await B_PADA('anggota', 'keluarga_id', famB.id)).length, 1);
    const gb = await c.rpc('gabung_keluarga', { p_kode: famB.kode_undangan });
    assert.ok(gb.error, 'akun yang sudah berkeluarga tidak boleh gabung keluarga lain');
  });

  test(`${nama}: push_langganan keluarga B tidak bisa didaftarkan, diubah, atau dihapus`, async () => {
    const c = K[nama].c;
    const ins = await c.from('push_langganan').insert({ endpoint: 'https://push.contoh.test/sisip-' + nama, keluarga_id: famB.id, user_id: K[nama].id, p256dh: 'x', auth: 'y' });
    assert.ok(ins.error, 'langganan push untuk keluarga B harus ditolak');
    const bEnd = 'https://push.contoh.test/b-' + akhiran;
    await c.from('push_langganan').update({ tagihan: false }).eq('endpoint', bEnd);
    await c.from('push_langganan').delete().eq('endpoint', bEnd);
    const row = (await B_PADA('push_langganan', 'endpoint', bEnd))[0];
    assert.ok(row && row.tagihan === true, 'langganan push B berubah atau terhapus');
  });
}

test('kolom sensitif tidak bisa diubah klien, termasuk untuk keluarga sendiri', async () => {
  for (const [kolom, nilai] of [['lunas', false], ['lunas_pada', null], ['trial_sampai', '2099-01-01T00:00:00Z'], ['kuota_ai_bulanan', 9999],
    ['kuota_ai_tambahan', 9999], ['maks_anggota', 99], ['kode_undangan', 'GANTI1'], ['pixel_purchase_pada', null], ['dibuat_oleh', K.A2.id]]) {
    const r = await K.A1.c.from('keluarga').update({ [kolom]: nilai }).eq('id', famA.id);
    assert.ok(r.error, `klien bisa mengubah kolom ${kolom}`);
  }
  const ka = (await B_PADA('keluarga', 'id', famA.id))[0];
  assert.equal(ka.lunas, true); assert.equal(ka.kuota_ai_bulanan, 10); assert.equal(ka.kuota_ai_tambahan, 0);
  const pes = await K.A1.c.from('pesanan').insert({ order_id: 'palsu-' + akhiran, keluarga_id: famA.id, jenis: 'lisensi', jumlah: 1, status: 'lunas' });
  assert.ok(pes.error, 'klien bisa membuat pesanan sendiri');
  const pk = await K.A1.c.from('pemakaian_ai').upsert({ keluarga_id: famA.id, bulan: '2026-12', jumlah: 0 });
  assert.ok(pk.error, 'klien bisa mengubah pemakaian asisten');
});

test('RPC khusus server ditolak untuk klien', async () => {
  for (const [fn, args] of [['tambah_kuota_ai', { k: famA.id, n: 100 }], ['catat_pemakaian_ai', { k: famB.id, b: '2026-12', pakai_tambahan: false }], ['push_panggil', { aksi: 'pagi' }]]) {
    for (const c of [K.A1.c, anon]) {
      const r = await c.rpc(fn, args);
      assert.ok(r.error, `${fn} bisa dipanggil klien`);
    }
  }
  assert.equal((await B_PADA('pemakaian_ai', 'keluarga_id', famB.id))[0].jumlah, 3);
  assert.equal((await K.A1.c.rpc('keluarga_lunas', { k: famB.id })).data, false, 'keluarga_lunas(B) bocor ke A');
  const px = await K.A1.c.rpc('klaim_pixel_purchase');
  assert.ifError(px.error);
  assert.equal((await B_PADA('keluarga', 'id', famB.id))[0].pixel_purchase_pada, null);
});

test('pengunjung tanpa login tidak bisa membaca apa pun', async () => {
  for (const tabel of ['keluarga', 'anggota', 'data', 'pesanan', 'pemakaian_ai', 'push_langganan', 'push_kunci']) {
    const { data } = await anon.from(tabel).select('*');
    assert.ok(!data || data.length === 0, `${tabel} terbaca tanpa login`);
  }
  assert.ok((await anon.rpc('buat_keluarga', { p_nama: 'x' })).error);
});

test('akun yang sudah login tidak bisa membaca kunci push', async () => {
  const { data } = await K.A1.c.from('push_kunci').select('*');
  assert.ok(!data || data.length === 0);
});

test('Realtime: perubahan data keluarga B tidak sampai ke A', async () => {
  const diterima = [];
  const ch = K.A1.c.channel('uji-' + akhiran)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'data', filter: 'keluarga_id=eq.' + famB.id }, (p) => diterima.push(p))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'data' }, (p) => { if ((p.new || p.old || {}).keluarga_id === famB.id) diterima.push(p); });
  await K.A1.c.realtime.setAuth(K.A1.token);
  await new Promise((res) => ch.subscribe((s) => { if (s === 'SUBSCRIBED') res(); }));
  await K.B1.c.from('data').insert({ keluarga_id: famB.id, id: 'b-rt-1', koleksi: 'tx', isi: { amt: 7 } });
  await K.B1.c.from('data').update({ isi: { amt: 8 } }).eq('keluarga_id', famB.id).eq('id', 'b-rt-1');
  await new Promise((r) => setTimeout(r, 2500));
  await K.A1.c.removeChannel(ch);
  assert.deepEqual(diterima, [], 'A menerima perubahan Realtime milik keluarga B');
});

// ---------- Edge Function ----------
const fungsi = (nama, { token, body, query = '', headers = {} } = {}) => fetch(`${E.url}/functions/v1/${nama}${query}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', apikey: E.anon, ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers },
  body: JSON.stringify(body || {}),
});

test('buat-pembayaran "cek" dari A tidak menyentuh pesanan keluarga B', async () => {
  const r = await fungsi('buat-pembayaran', { token: K.A1.token, body: { aksi: 'cek' } });
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal((await r.json()).lunas, false);
  const p = (await B_PADA('pesanan', 'keluarga_id', famB.id))[0];
  assert.equal(p.status, 'menunggu', 'pesanan B diubah oleh panggilan A');
});

test('buat-pembayaran dan asisten menolak tanpa login atau tanpa keluarga', async () => {
  for (const nama of ['buat-pembayaran', 'asisten']) {
    const tanpa = await fungsi(nama, { body: { aksi: 'cek', prompt: 'x' } });
    assert.ok([401, 403].includes(tanpa.status), `${nama} tanpa login: ${tanpa.status}`);
    const c = await fungsi(nama, { token: K.C.token, body: { aksi: 'cek', prompt: 'x' } });
    assert.ok([401, 403].includes(c.status), `${nama} oleh akun tanpa keluarga: ${c.status}`);
  }
});

test('mayar-notifikasi menolak tanpa token webhook yang benar', async () => {
  const body = { data: { customerEmail: K.B1.email, amount: 29000 } };
  for (const query of ['', '?token=salah']) {
    const r = await fungsi('mayar-notifikasi', { query, body });
    assert.equal(r.status, 401, `webhook dengan "${query || 'tanpa token'}" diterima`);
  }
  assert.equal((await B_PADA('pesanan', 'keluarga_id', famB.id))[0].status, 'menunggu');
  assert.equal((await B_PADA('keluarga', 'id', famB.id))[0].lunas, true);
});

test('push: jadwal butuh token cron, "tes" hanya menyentuh langganan milik pemanggil', async () => {
  for (const headers of [{}, { 'x-cron': 'salah' }]) {
    const r = await fungsi('push', { body: { aksi: 'pagi' }, headers });
    assert.equal(r.status, 401, 'jadwal push jalan tanpa token cron yang benar');
  }
  const r = await fungsi('push', { token: K.A1.token, body: { aksi: 'tes' } });
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal((await r.json()).terkirim, 0);
  assert.equal((await B_PADA('push_langganan', 'keluarga_id', famB.id)).length, 1, 'langganan push B tersentuh');
});
