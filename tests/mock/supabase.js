// Tiruan supabase-js untuk tes tampilan. Playwright menyajikan file ini sebagai pengganti
// supabase.js dari jsDelivr, sehingga aplikasi tidak pernah menghubungi Supabase.
// Skenario diatur lewat window.__RK_MOCK sebelum halaman dimuat:
//   { skenario: 'masuk' | 'keluarga' | 'bayar' | 'aktif', sesi?: 'jaringan' | 'kedaluwarsa' }
//   sesi 'jaringan': pembaruan login gagal karena sinyal sampai M.sinyal = true.
//   sesi 'kedaluwarsa': login di perangkat sudah tidak berlaku di server.
// Isi awal opsional: pengaturan (objek) dan isi (baris tabel data: { id, koleksi, isi }).
// Semua data di sini contoh; tidak ada data asli siapa pun.
(function () {
  const M = (window.__RK_MOCK = Object.assign({ skenario: 'aktif' }, window.__RK_MOCK || {}));
  M.panggilan = [];
  // M.penyedia: cara login akun contoh (bawaan ['email']), dipakai alur Lupa PIN.
  const USER = { id: '00000000-0000-4000-8000-0000000000a1', email: 'contoh@example.com', app_metadata: { providers: M.penyedia || ['email'] } };
  const FAM_ID = '00000000-0000-4000-8000-00000000f001';
  const keluarga = {
    id: FAM_ID, nama: 'Keluarga Contoh', kode_undangan: 'CNTH01',
    lunas: M.skenario === 'aktif', trial_sampai: null, maks_anggota: M.maksAnggota || 4,
    kuota_ai_bulanan: 10, kuota_ai_tambahan: 0, pengaturan: M.pengaturan || {}, pixel_purchase_pada: null,
  };
  const db = {
    keluarga: M.skenario === 'masuk' || M.skenario === 'keluarga' ? [] : [keluarga],
    anggota: M.skenario === 'masuk' || M.skenario === 'keluarga' ? [] : [{ keluarga_id: FAM_ID, user_id: USER.id, peran: 'pemilik' }],
    data: (M.isi || []).map((r) => ({ keluarga_id: FAM_ID, ...r })), pemakaian_ai: [], push_langganan: [], pesanan: [],
    info_umum: M.infoUmum || [],
  };
  M.db = db;
  // Keluarga lain yang mengundang lewat link ?gabung=UNDG01 (skenario 'keluarga').
  const LAIN = [{ ...keluarga, id: '00000000-0000-4000-8000-00000000f002', nama: 'Keluarga Undangan', kode_undangan: 'UNDG01', lunas: true },
    { ...keluarga, id: '00000000-0000-4000-8000-00000000f003', nama: 'Keluarga Kode Panjang', kode_undangan: 'K7M2Q9X4TB8N', lunas: true }];
  const EMAIL = { [USER.id]: USER.email };
  M.email = EMAIL;
  const session = M.skenario === 'masuk' ? null : { user: USER, access_token: 'tiruan' };
  const ok = (data) => ({ data, error: null, count: Array.isArray(data) ? data.length : null });
  const salah = (message) => ({ data: null, error: { message, context: { json: async () => ({ error: message }) } } });

  function query(table) {
    const st = { op: 'select', f: [], body: null, one: null, from: 0, to: Infinity };
    const run = () => {
      M.panggilan.push({ table, op: st.op });
      const rows = db[table] || (db[table] = []);
      const match = (r) => st.f.every(([k, v]) => String(r[k]) === String(v));
      if (st.op === 'upsert' || st.op === 'insert') {
        const list = Array.isArray(st.body) ? st.body : [st.body];
        for (const b of list) {
          const key = table === 'data' ? (r) => r.keluarga_id === b.keluarga_id && r.id === b.id
            : table === 'push_langganan' ? (r) => r.endpoint === b.endpoint : () => false;
          const i = rows.findIndex(key);
          i < 0 ? rows.push({ ...b }) : (rows[i] = { ...rows[i], ...b });
        }
        return ok(null);
      }
      if (st.op === 'update') { rows.filter(match).forEach((r) => Object.assign(r, st.body)); return ok(null); }
      if (st.op === 'delete') { db[table] = rows.filter((r) => !match(r)); return ok(null); }
      const res = rows.filter(match).slice(st.from, st.to + 1).map((r) => ({ ...r }));
      if (st.one === 'single') return res.length ? ok(res[0]) : salah('baris tidak ditemukan');
      if (st.one === 'maybe') return ok(res[0] || null);
      return ok(res);
    };
    const q = {
      select() { return q; }, order() { return q; }, limit() { return q; },
      eq(k, v) { st.f.push([k, v]); return q; },
      range(a, b) { st.from = a; st.to = b; return q; },
      single() { st.one = 'single'; return q; }, maybeSingle() { st.one = 'maybe'; return q; },
      insert(b) { st.op = 'insert'; st.body = b; return q; }, upsert(b) { st.op = 'upsert'; st.body = b; return q; },
      update(b) { st.op = 'update'; st.body = b; return q; }, delete() { st.op = 'delete'; return q; },
      then(res, rej) { return Promise.resolve().then(run).then(res, rej); },
    };
    return q;
  }

  function createClient() {
    const auth = {
      getSession: async () => {
        M.panggilan.push({ auth: 'getSession' });
        if (M.sesi === 'jaringan' && !M.sinyal) return { data: { session: null }, error: { name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' } };
        if (M.sesi === 'kedaluwarsa') return { data: { session: null }, error: { name: 'AuthApiError', status: 400, message: 'Invalid Refresh Token: Refresh Token Not Found' } };
        return { data: { session } };
      },
      getUser: async () => ({ data: { user: session && session.user } }),
      onAuthStateChange: (cb) => { M.kabarSesi = cb; return { data: { subscription: { unsubscribe() {} } } }; },
      // M.sandiBenar: kata sandi yang diterima (untuk alur Lupa PIN); selain itu selalu salah.
      signInWithPassword: async ({ password } = {}) => {
        M.panggilan.push({ auth: 'signInWithPassword' });
        if (M.sandiBenar && password === M.sandiBenar) return { data: { user: USER, session }, error: null };
        return salah(M.galatMasuk || 'Invalid login credentials');
      },
      // M.daftar: 'langsung' (tanpa konfirmasi email), 'terdaftar' (email sudah dipakai), selain itu menunggu konfirmasi.
      signUp: async ({ email }) => {
        M.panggilan.push({ auth: 'signUp', email });
        if (M.daftar === 'langsung') {
          const baru = { user: { ...USER, email }, access_token: 'tiruan' };
          if (M.kabarSesi) M.kabarSesi('SIGNED_IN', baru);
          return { data: { user: baru.user, session: baru }, error: null };
        }
        return { data: { user: { ...USER, email, identities: M.daftar === 'terdaftar' ? [] : [{}] }, session: null }, error: null };
      },
      resend: async (opsi) => { M.panggilan.push({ auth: 'resend', ...opsi }); return M.galatUlang ? salah(M.galatUlang) : { data: {}, error: null }; },
      signInWithOtp: async (opsi) => { M.panggilan.push({ auth: 'signInWithOtp', ...opsi }); return { data: {}, error: null }; },
      signInWithOAuth: async () => ({ data: {}, error: null }),
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      updateUser: async () => ({ data: {}, error: null }),
      signOut: async (opsi) => { try { sessionStorage.setItem('rk_keluar', JSON.stringify(opsi || {})); } catch (e) {} return { error: null }; },
    };
    return {
      auth,
      from: query,
      rpc: async (name, args = {}) => {
        M.panggilan.push({ rpc: name, args });
        if (name === 'klaim_pixel_purchase') return ok([]);
        const saya = db.anggota.find((a) => a.user_id === USER.id);
        const admin = saya && saya.peran === 'pemilik';
        if (name === 'anggota_keluarga') {
          return ok(db.anggota.filter((a) => saya && a.keluarga_id === saya.keluarga_id)
            .map((a) => ({ user_id: a.user_id, email: EMAIL[a.user_id] || 'anggota@example.com', peran: a.peran, bergabung_pada: a.bergabung_pada || '2026-12-01T03:00:00Z' })));
        }
        if (name === 'lihat_undangan') {
          const k = [...db.keluarga, ...LAIN].find((x) => x.kode_undangan === String(args.p_kode || '').toUpperCase());
          if (!k) return ok({ error: 'Link undangan ini sudah tidak berlaku.' }); // server: kode salah dicatat, bukan error
          return ok({ nama: k.nama, penuh: db.anggota.filter((a) => a.keluarga_id === k.id).length >= k.maks_anggota });
        }
        if (name === 'gabung_keluarga') {
          const k = LAIN.find((x) => x.kode_undangan === String(args.p_kode || '').toUpperCase());
          if (!k) return ok(null); // server: kode salah dicatat lalu mengembalikan null
          db.keluarga.push(k); db.anggota.push({ keluarga_id: k.id, user_id: USER.id, peran: 'anggota' });
          return ok(k);
        }
        if (name === 'buat_keluarga') {
          if (saya) return salah('Akun ini sudah tergabung dalam sebuah keluarga.');
          // M.buatLunas: keluarga baru langsung aktif (seperti setelah bayar).
          // Selain itu mendapat masa coba 7 hari seperti migrasi 008, kecuali M.tanpaCoba (perilaku sebelum 008).
          Object.assign(keluarga, { nama: args.p_nama || 'Keluarga', lunas: !!M.buatLunas,
            trial_sampai: M.buatLunas || M.tanpaCoba ? null : new Date(Date.now() + 7 * 864e5).toISOString() });
          db.keluarga.push(keluarga); db.anggota.push({ keluarga_id: FAM_ID, user_id: USER.id, peran: 'pemilik' });
          return ok(keluarga);
        }
        if (name === 'pindah_keluarga') {
          // Versi sederhana migrasi 004: hanya untuk menguji tampilan. Aturan lengkap diuji di tests/isolasi.
          const k = LAIN.find((x) => x.kode_undangan === String(args.p_kode || '').trim().toUpperCase());
          if (!k) return ok({ error: 'Kode keluarga tidak ditemukan.' });
          if (M.galatPindah) return salah(M.galatPindah);
          const lama = saya.keluarga_id;
          let dipindah = 0;
          for (const r of db.data) if (r.keluarga_id === lama && args.p_bawa) { r.keluarga_id = k.id; dipindah++; }
          if (!db.keluarga.includes(k)) db.keluarga.push(k);
          saya.keluarga_id = k.id; saya.peran = 'anggota';
          const sisa = db.data.some((r) => r.keluarga_id === lama);
          if (!sisa) db.keluarga = db.keluarga.filter((x) => x.id !== lama);
          M.pindah = { bawa: !!args.p_bawa, dipindah };
          return ok({ id: k.id, nama: k.nama, dipindah, lama: sisa ? 'diarsipkan' : 'dihapus' });
        }
        if (name === 'ubah_peran') {
          if (!admin) return salah('Hanya Admin yang bisa mengubah peran.');
          const a = db.anggota.find((x) => x.user_id === args.p_user);
          if (args.p_peran === 'anggota' && !db.anggota.some((x) => x.peran === 'pemilik' && x.user_id !== args.p_user)) return salah('Keluarga harus punya minimal satu Admin.');
          a.peran = args.p_peran; return ok(null);
        }
        if (name === 'keluarkan_anggota') {
          if (!admin) return salah('Hanya Admin yang bisa mengeluarkan anggota.');
          db.anggota = db.anggota.filter((x) => x.user_id !== args.p_user); return ok(null);
        }
        if (name === 'buat_kode_baru') {
          if (!admin) return salah('Hanya Admin yang bisa membuat link baru.');
          keluarga.kode_undangan = 'BARU02'; return ok('BARU02');
        }
        // Referral: kode publik terpisah dari kode undangan, bonus hanya dicatat server.
        if (name === 'kode_referral_saya') return ok('REFTES12');
        if (name === 'ringkasan_referral_saya') return ok(M.referral || { tercatat: 0, aktif: 0, bonus: 0 });
        if (name === 'pakai_kode_referral') return ok({ ok: true, alasan: M.alasanReferral || 'tercatat' });
        return salah('Tidak tersedia di tes.');
      },
      functions: {
        invoke: async (name, opsi) => {
          M.panggilan.push({ fungsi: name, body: opsi && opsi.body });
          // Pesan ini sama dengan jawaban asli hapus-akun saat gagal, supaya terjemahannya ikut diuji.
          if (name === 'asisten' && M.asisten) return M.asisten(opsi && opsi.body);
          if (name === 'hapus-akun') return salah('Penghapusan gagal. Coba lagi, atau hubungi kami lewat WhatsApp.');
          // Jawaban fungsi yang disiapkan tes (mis. parse-receipt): { data } untuk berhasil, { galat } untuk pesan gagal.
          const j = M.fungsi && M.fungsi[name];
          if (j) return j.galat ? salah(j.galat) : { data: j.data, error: null };
          return salah('Fungsi server tidak dipanggil di tes.');
        },
      },
      // Penyimpanan foto struk (migrasi 010). M.foto: [{ name: '<keluarga>/<acak>.jpg', created_at }].
      // M.fotoGagal: unggah ditolak server. Batas 200 foto per keluarga ditiru seperti aturan di server.
      storage: {
        from: (bucket) => ({
          upload: async (path, blob, opsi) => {
            M.panggilan.push({ storage: 'upload', bucket, path, type: opsi && opsi.contentType, size: blob && blob.size });
            M.foto = M.foto || [];
            const dir = path.split('/')[0];
            if (M.fotoGagal || M.foto.filter((f) => f.name.startsWith(dir + '/')).length >= 200) return salah('new row violates row-level security policy');
            M.foto.push({ name: path, created_at: new Date().toISOString() });
            return { data: { path }, error: null };
          },
          list: async (dir) => {
            M.panggilan.push({ storage: 'list', bucket, dir });
            return ok((M.foto || []).filter((f) => f.name.startsWith(dir + '/'))
              .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
              .map((f) => ({ name: f.name.slice(dir.length + 1), created_at: f.created_at })));
          },
          remove: async (paths) => {
            M.panggilan.push({ storage: 'remove', bucket, paths });
            M.foto = (M.foto || []).filter((f) => !paths.includes(f.name));
            return ok(paths.map((name) => ({ name })));
          },
          createSignedUrl: async (path) => {
            M.panggilan.push({ storage: 'signedUrl', bucket, path });
            if (!(M.foto || []).some((f) => f.name === path)) return salah('Object not found');
            // Alamat asal yang sama, seperti tautan Supabase yang diizinkan connect-src; data: ditolak CSP.
            return { data: { signedUrl: location.origin + '/icons/icon-192.png?foto=' + encodeURIComponent(path) }, error: null };
          },
        }),
      },
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
      removeChannel: async () => {}, removeAllChannels: async () => {},
    };
  }
  window.supabase = { createClient };
})();
