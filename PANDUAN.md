# Panduan memasang Rumah Kita

Isi paket:

```
web/                    → diunggah ke hosting (Rumahweb)
  index.html            aplikasi
  config.js             DIISI: alamat & anon key Supabase
  manifest.webmanifest  agar bisa "Tambahkan ke layar utama"
  sw.js                 agar tetap terbuka saat sinyal lemah
  icons/                ikon aplikasi
  .htaccess             HTTPS paksa + tipe file (Apache/LiteSpeed)
supabase/
  schema.sql            struktur database + aturan keamanan
  functions/            3 fungsi server (asisten, buat-pembayaran, mayar-notifikasi)
  config.toml           pengaturan fungsi bila memakai Supabase CLI
```

Alamat contoh di panduan ini: `https://rumahkita.kriyakalastudio.com`. Ganti bila memakai alamat lain.

**Kunci rahasia (Anthropic, Mayar, token webhook, Supabase service_role) hanya boleh diisi di Secrets Supabase. Jangan pernah ditulis di config.js atau dikirim lewat chat.**

---

## 1. Supabase: database (±5 menit)

1. Buka project Supabase Anda (atau buat baru, region **Singapore** paling dekat).
2. **SQL Editor › New query** → tempel seluruh isi `supabase/schema.sql` → **Run**. Harus muncul *Success*.
3. **Project Settings › API** → salin **Project URL** dan **anon / publishable key** → tempel ke `web/config.js`.
4. **Authentication › URL Configuration**
   - Site URL: `https://rumahkita.kriyakalastudio.com/`
   - Redirect URLs: tambahkan `https://rumahkita.kriyakalastudio.com/**`

### Login
- **Daftar langsung masuk:** **Authentication › Sign In / Providers › User Signups** → matikan **Confirm email**, lalu **Save changes**. Pendaftar langsung lanjut membuat keluarga dan membayar. Kalau saklar ini menyala, aplikasi meminta konfirmasi dan menyediakan tombol kirim ulang. Tinjau lagi saklar ini sebelum menyalakan login Google.
- **Email** langsung jalan, tapi pengirim email bawaan Supabase dibatasi beberapa email per jam. Sebelum dijual, isi **Authentication › Emails › SMTP Settings** dengan email domain Anda (mis. dari Rumahweb).
- **Google** (disarankan, pembeli tidak perlu buka email): **Authentication › Sign In / Providers › Google** → isi Client ID dan Client Secret dari Google Cloud Console (buat *OAuth client* jenis Web; *Authorized redirect URI* = `https://<project-anda>.supabase.co/auth/v1/callback`). Bila belum sempat, ubah `google: false` di `config.js` agar tombolnya disembunyikan.

## 2. Supabase: fungsi server (±10 menit)

Lewat dasbor, tanpa instal apa pun:

1. **Edge Functions › Deploy a new function › Via Editor**.
2. Nama `asisten` → hapus contoh kode → tempel isi `supabase/functions/asisten/index.ts` → **Deploy**.
3. Ulangi untuk `buat-pembayaran` dan `mayar-notifikasi` (nama harus persis).
4. Buka fungsi **mayar-notifikasi › Details** → matikan **Verify JWT / Enforce JWT verification**. Yang memanggil fungsi ini adalah server Mayar, bukan pengguna.
5. **Edge Functions › Secrets** → tambahkan:

| Nama | Isi |
| --- | --- |
| `ANTHROPIC_API_KEY` | kunci dari console.anthropic.com › API Keys |
| `MAYAR_API_KEY` | API key dari dashboard Mayar |
| `MAYAR_WEBHOOK_TOKEN` | kata acak panjang buatan Anda |
| `APP_URL` | alamat aplikasi, mis. `https://rumahkita.kriyakalastudio.com/` |
| `APP_ORIGIN` | `https://rumahkita.kriyakalastudio.com` |
| `HARGA_LISENSI` | `29000` (opsional) |
| `HARGA_KUOTA` | `15000` (opsional) |

`SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` sudah tersedia otomatis.

Di console.anthropic.com, isi saldo dan pasang **batas pengeluaran bulanan** supaya biaya asisten tidak pernah melewati batas.

> Memakai Supabase CLI? Cukup `supabase link`, lalu `supabase functions deploy asisten buat-pembayaran mayar-notifikasi` dari folder ini. `config.toml` sudah mematikan JWT untuk webhook.

## 3. Mayar: pembayaran (±10 menit)

1. Masuk ke dashboard Mayar → **Integration › API Key** → buat API key.
2. Di Supabase › Edge Functions › Secrets, isi:
   - `MAYAR_API_KEY` = API key tadi
   - `MAYAR_WEBHOOK_TOKEN` = kata acak panjang buatan Anda sendiri (mis. 32 huruf/angka)
   - `MAYAR_API_BASE` = kosongkan untuk produksi (`https://api.mayar.id/hl/v1`), atau alamat sandbox Mayar saat uji coba
3. Mayar › **Integration › Webhook** → URL Webhook:
   `https://<project-anda>.supabase.co/functions/v1/mayar-notifikasi?token=<MAYAR_WEBHOOK_TOKEN>` → Simpan → Test.
4. Uji: buat keluarga → isi nomor WA → **Bayar sekarang** → bayar di halaman Mayar → aplikasi aktif dalam beberapa detik. Bila tidak, tekan **Saya sudah bayar, cek lagi** (aplikasi mengecek langsung ke Mayar).

Catatan keamanan: Mayar tidak menandatangani webhook. Karena itu alamat webhook memakai token rahasia, dan setiap pembayaran dicek ulang ke API Mayar sebelum keluarga diaktifkan. Jangan bagikan alamat webhook lengkap dengan tokennya.

## 4. Rumahweb: unggah aplikasi (±10 menit)

**Dengan cPanel:**
1. **Domains** (atau Subdomains) → buat `rumahkita.kriyakalastudio.com`, folder misalnya `public_html/rumahkita`.
2. **SSL/TLS Status** → jalankan AutoSSL. HTTPS **wajib**, tanpa itu aplikasi tidak bisa dipasang ke layar utama.
3. **File Manager** → buka folder tadi → aktifkan *Show Hidden Files* → unggah **isi** folder `web/` (termasuk `.htaccess`).

**VPS tanpa cPanel (seperti server Kasa):** salin isi `web/` ke folder web server lewat SFTP dan pasang sertifikat SSL. `.htaccess` hanya berlaku di Apache/LiteSpeed; di Nginx cukup pastikan HTTPS aktif.

Setiap kali memperbarui `index.html`, cukup unggah ulang. HP pengguna otomatis mendapat versi terbaru saat aplikasi dibuka.

## 5. Uji akhir sebelum dijual

- [ ] Buka alamat aplikasi → layar **Masuk** muncul
- [ ] Masuk dengan email atau Google
- [ ] Buat keluarga → layar **Aktifkan** muncul dengan kode keluarga
- [ ] Bayar di sandbox → aplikasi terbuka sendiri dalam beberapa detik
- [ ] HP kedua: masuk dengan akun lain → **Gabung** dengan kode → tidak diminta bayar
- [ ] Catat pengeluaran di HP pertama → muncul di HP kedua tanpa dimuat ulang
- [ ] Tanya Asisten → jawaban muncul dan sisa kuota berkurang
- [ ] Pengaturan › Beli 100 pertanyaan → setelah bayar sandbox, kuota tambahan bertambah 100
- [ ] Menu browser › **Tambahkan ke layar utama** → ikon Rumah Kita muncul

## Catatan

- Satu akun hanya bisa tergabung di satu keluarga. Batas anggota per keluarga = 2 (ubah kolom `maks_anggota` di tabel `keluarga` bila ingin menambah).
- Data dari versi Rumah Kita yang dibuka lewat Claude tidak pindah otomatis ke versi ini.
- Notifikasi pengingat ke HP belum termasuk paket ini. Pengingat saat ini muncul di kotak "Perlu tindakan" setiap aplikasi dibuka.
- Fitur di aplikasi: tombol **Unduh cadangan** dan **Pulihkan dari file** di Pengaturan, kunci **PIN** per HP (lupa PIN = keluar dari akun lalu masuk lagi), dan nisab zakat mengikuti SK Ketua BAZNAS No. 15 Tahun 2026 (Rp7.640.144/bulan). Perbarui angka nisab di `index.html` (cari `7640144`) setiap BAZNAS menetapkan nilai baru.
- Melihat pembeli: **Table Editor › keluarga** (kolom `lunas`) dan **pesanan**.
