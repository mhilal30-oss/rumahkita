# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Pasangan suami-istri di Indonesia yang bergaji bulanan (sering gajian tanggal 25) dan mencatat keuangan rumah tangga berdua, masing-masing dari HP sendiri. Bukan pengguna teknis. Tugas utama mereka: tahu sisa uang di tiap dompet dan amplop, membayar tagihan tepat waktu, dan mengatur kebutuhan keluarga, termasuk anak.

## Product Purpose

Rumah Kita adalah aplikasi keluarga (PWA) untuk mencatat uang per dompet dan amplop, mengingatkan tagihan, cicilan, dan arisan, menyusun daftar belanja, mencatat imunisasi dan kesehatan anak, serta menyimpan agenda keluarga.

Ukuran keberhasilan yang ditetapkan pemilik: penjualan, yaitu jumlah keluarga yang membayar lisensi.

## Positioning

Empat hal yang dipilih pemilik sebagai pembeda dari aplikasi keuangan lain dan spreadsheet:

- **Dipakai berdua:** satu keluarga, pasangan mencatat dari HP masing-masing dan datanya langsung tersinkron.
- **Lebih dari uang:** tagihan, arisan, belanja, anak, kesehatan, rumah, dan agenda ada di satu aplikasi.
- **Sekali bayar:** Rp29.000 untuk satu keluarga termasuk pasangan, tanpa langganan.
- **Pola gajian Indonesia:** amplop gaji, siklus gajian bulanan, zakat dengan nisab BAZNAS, dan istilah rumah tangga sehari-hari.

## Operating Context

- Dipakai di HP, sering sambil beraktivitas, kadang dengan sinyal lemah. Aplikasi tetap terbuka saat offline, dan catatan yang dibuat saat offline dikirim begitu sinyal kembali.
- Bisa dipasang ke layar utama HP sebagai PWA. Pintasan langsung ke form catat dan catat dengan suara.
- Halaman: Beranda, Uang (Catat, Anggaran, Utang, Tabungan), Tagihan, Belanja, Anak, Sehat, Rumah, Agenda, Asisten, Pengaturan. Menu bawah HP: Beranda, Uang, Catat, Tagihan, Lainnya.
- Mode demo (`?demo=1`) untuk calon pembeli mencoba tanpa akun dan tanpa menghubungi server.

## Capabilities and Constraints

- Frontend satu file `index.html` tanpa proses build, diterbitkan lewat GitHub Pages. Backend Supabase (database, aturan keamanan per keluarga, Edge Functions).
- Pembayaran lewat Mayar. Status lunas dan kuota hanya diubah server setelah verifikasi ke Mayar.
- Asisten AI dengan kuota pertanyaan; tambahan 100 pertanyaan dijual Rp15.000.
- Fitur lain yang sudah ada: dompet pribadi, baca foto struk, kunci PIN per HP, lupa PIN, pindah keluarga, kode referral, unduh cadangan dan pulihkan dari file.
- Teks UI bahasa Indonesia sehari-hari dengan terjemahan Inggris untuk setiap teks.
- Tidak ada rahasia di frontend; hanya anon key Supabase di `config.js`.
- Layanan berbayar atau API pihak ketiga baru butuh persetujuan pemilik.

## Brand Commitments

- Nama: Rumah Kita. Alamat: rumahkita.kriyakalastudio.com.
- Bahasa: Indonesia sehari-hari, menyapa pengguna dengan "Anda", tanpa emoji dan tanpa slogan kosong.
- Arah tampilan yang sudah dipakai dicatat di `DESIGN.md`. File ini tidak mengatur tampilan.

## Evidence on Hand

- Mode demo dengan data contoh buatan (bukan data asli siapa pun).
- Screenshot asli aplikasi di `info/img/`.
- Belum ada testimoni, ulasan, atau angka jumlah pengguna yang boleh dipakai. Jangan mengarangnya.

## Product Principles

1. **Berdua, bukan sendiri.** Setiap fitur harus masuk akal dipakai dua orang dalam satu keluarga dengan data yang sama.
2. **Jujur soal angka.** Sisa uang, tagihan, dan harga ditampilkan apa adanya; status bayar hanya dari verifikasi server.
3. **Bayar sekali.** Satu harga untuk satu keluarga, tanpa langganan.
4. **Mengikuti cara keluarga Indonesia mengatur uang.** Amplop, gajian, arisan, dan zakat lebih dulu daripada istilah keuangan umum.
5. **Tetap jalan saat sinyal lemah.** Mencatat tidak boleh gagal hanya karena sedang offline.

## Accessibility & Inclusion

Tombol dan area ketuk minimal 44px, kontras teks minimal 4.5:1, dua bahasa (Indonesia dan Inggris), tema terang dan gelap, serta tanpa scroll horizontal di lebar 390px dan 1366px. Pemilik menyatakan standar ini sudah cukup.
