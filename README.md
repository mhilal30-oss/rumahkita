# Rumah Kita

Aplikasi keluarga Indonesia (PWA). Folder utama = aplikasi web yang diterbitkan lewat GitHub Pages. `server/supabase` = database dan fungsi server. Lihat PANDUAN.md.

## Menjalankan tes

Semua tes ada di folder `tests/` dan tidak mengubah aplikasi atau database produksi. Butuh Node.js 20 atau lebih baru.

```
cd tests
npm install
npm run pasang          # sekali saja: mengunduh Chromium untuk Playwright
```

### Tes tampilan

```
npm run tes:tampilan
```

Membuka aplikasi di `http://127.0.0.1:4173/` (server statis `tests/server.mjs`) dengan Supabase tiruan (`tests/mock/supabase.js`), jadi tidak ada data yang dikirim ke server. Yang diperiksa, di lebar 390px dan 1366px, bahasa Indonesia dan Inggris, tema terang dan gelap:

- semua halaman (Beranda, Uang beserta Catat, Anggaran, Utang, Tabungan, Tagihan, Belanja, Anak, Sehat, Rumah, Agenda, Asisten), setiap bagian Pengaturan, menu Lainnya, serta layar masuk, daftar, pilih keluarga, dan pembayaran;
- tidak ada scroll horizontal;
- tidak ada error di konsol;
- di mode Inggris, tidak ada teks Indonesia yang tersisa (data yang diketik pengguna dan nama diri seperti BPJS atau Posyandu tidak dihitung);
- mode demo (`?demo=1`) tidak menghubungi Supabase sama sekali.

Laporan HTML tersimpan di `tests/laporan/`.

### Tes pemisahan data antarkeluarga

Butuh Docker Desktop yang sedang berjalan. Tes ini memakai Supabase **lokal** di komputer Anda, dengan skema dan Edge Function yang disalin dari `server/supabase`. Tes menolak berjalan bila alamatnya bukan `127.0.0.1`.

```
npm run supabase:mulai     # menyalin skema dan fungsi, lalu menyalakan Supabase lokal
npm run tes:isolasi
npm run supabase:berhenti  # mematikan dan menghapus database lokal
```

Tes membuat dua keluarga contoh (A dan B) dan membuktikan bahwa akun keluarga A tidak bisa membaca, menambah, mengubah, atau menghapus data keluarga B lewat tabel, RPC, Realtime, Edge Function, maupun `push_langganan`. Tes juga memastikan kolom `lunas`, kuota, `trial_sampai`, dan `pixel_purchase_pada` tidak bisa diubah dari aplikasi. Pembayaran memakai server Mayar palsu di komputer sendiri, jadi tidak ada transaksi sungguhan.
