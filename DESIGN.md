# DESIGN.md: Rumah Kita

> Ditulis oleh Claude pada 7 Desember 2026 dengan mencatat pilihan desain yang **sudah dipakai** di Rumah Kita, bukan arah baru. Pemilik produk (Muhammad Rizky Nurul Hilal) memeriksa dan mengoreksi file ini. Bagian yang belum dikonfirmasi pemilik ditandai `[PERLU DIKONFIRMASI]`.
>
> Peringatan jujur sesuai antislop (R-37): arah yang ditulis agen cenderung ke selera bawaan AI. File ini hanya merekam keputusan yang sudah ada dan sudah dilihat pemilik di aplikasi; jangan dipakai untuk mengarang gaya baru tanpa persetujuan pemilik.

## Identitas (Overview)

- **Produk:** aplikasi keluarga (PWA) untuk rumah tangga Indonesia: uang per dompet dan amplop, tagihan, cicilan, arisan, belanja, imunisasi anak, agenda.
- **Pengguna:** pasangan suami-istri bergaji bulanan, sering tanggal 25, yang mencatat berdua di HP masing-masing. Bukan pengguna teknis.
- **Kepribadian:** rapi seperti buku kas rumah tangga, tenang, jujur soal angka. Tidak heboh, tidak bergaya startup.
- **Motif identitas:** benda kertas rumah tangga Indonesia: amplop gaji, struk belanja dengan tepi bergerigi, buku catatan. Dipakai di ilustrasi landing (amplop, struk), harga berbentuk struk, dan kartu tanggal di iklan.

## Palet (Colors)

Aplikasi punya 5 palet pilihan pengguna (disimpan per HP) dan tema terang, gelap, atau otomatis. Setiap palet memakai pola yang sama: satu warna panel (`--pan`), satu warna sorot (`--hi`), satu aksen (`--acc`), plus warna status yang punya makna.

| Peran | Biru (bawaan) terang / gelap | Alasan |
|---|---|---|
| Panel / header (`--pan`) | `#1f3a5f` / `#22406a` | Navy tinta buku kas: serius untuk urusan uang tanpa terasa dingin. |
| Sorot (`--hi`) | `#1f3a5f` / `#8fb4e0` | Garis bawah tab, batang amplop, teks penting. |
| Aksen (`--acc`) | `#e9a23b` / `#f0b04f` | Kuning amplop gaji: dipakai hanya untuk aksi utama (mikrofon, tombol aktifkan) dan harga. |
| Status ok / bahaya / waspada | `#2e7d5b` / `#c0392b` / `#b7791f` | Lunas, telat atau jebol, hampir habis. Selalu disertai teks, bukan warna saja. |
| Latar / kartu | `#f4f6f9` / `#0d131b`, `#ffffff` / `#131c27` | Netral. |

Palet lain: Terakota, Nila, Hijau, Grafit. Masing-masing mengganti `--pan`, `--hi`, dan `--acc` dengan pola yang sama.

Landing (`/info/`) memakai palet Biru plus kertas (`#fffdf6`) dan kraft (`#d7b07a`) untuk motif amplop dan struk.

## Tipografi (Typography)

- **Aplikasi:** Plus Jakarta Sans 400–800. Alasan: huruf sans karya desainer Indonesia, angka rupiah tetap jelas di ukuran kecil, dan nyaman dibaca di HP murah.
- **Landing dan materi iklan:** judul memakai Bricolage Grotesque 700–800, isi memakai Plus Jakarta Sans. Alasan: Bricolage memberi suara judul yang hangat dan agak "tulisan tangan cetak", cocok dengan motif kertas, tanpa jadi huruf monospace atau terminal.
- Tidak ada label huruf kapital dengan spasi lebar. Angka uang ditulis lengkap ("Rp29.000"), kecuali grafik yang memakai "jt".

## Bentuk dan kedalaman (Shape and Elevation)

- **Radius:** kartu 16–18px, tombol dan input 12px, chip pos membulat penuh. Variasinya disengaja: kartu sebagai wadah, tombol lebih tegas, chip terbaca sebagai satu benda yang bisa diketuk.
- **Bayangan:** hanya untuk elemen yang mengambang (dialog, toast, HP di landing). Kartu di aplikasi memakai garis tipis, bukan bayangan.
- **Garis kiri merah** di kartu "Perlu tindakan" hanya muncul kalau ada item yang telat atau jebol. Garis itu penanda status, bukan hiasan.
- **Ikon:** set garis buatan sendiri (path SVG di `IC`), bentuk geometris sederhana, satu ukuran stroke. Setiap ikon mewakili isi yang nyata: dompet untuk Uang, dokumen untuk Tagihan.

## Tata letak (Layout)

- **Aplikasi:** satu kolom di HP dengan navigasi bawah (Beranda, Uang, Tagihan, Anak, Lainnya). Di desktop (≥1100px) navigasi pindah ke sidebar kiri, dan Pengaturan tampil dua panel. Uang dipecah menjadi sub-menu Catat, Anggaran, Utang, dan Tabungan.
- **Fokus per layar:** Beranda dibuka dengan "Perlu tindakan" dan saldo. Uang dibuka dengan form catat.
- **Landing:** dibuka dengan pertanyaan gajian sebagai judul, lalu demo suara, demo langsung di HP, masalah, fitur dengan screenshot asli, harga berbentuk struk, cara pasang, dan FAQ.

## Dial (antislop Part 3)

- **Aplikasi:** `ENERGY 1 / RHYTHM 1 / MOTION 1`. Alat harian, tenang dan bisa ditebak. Gerak hanya untuk umpan balik: kartu masuk pelan saat pindah halaman, batang amplop terisi, toast, tombol ditekan. Semuanya berhenti saat `prefers-reduced-motion` aktif.
- **Landing:** `ENERGY 2 / RHYTHM 2 / MOTION 2`. Satu momen gerak (ketik suara → baris struk muncul), selebihnya diam. `[PERLU DIKONFIRMASI]`

## Bahasa dan copy (Voice and Copy)

- Bahasa Indonesia sehari-hari, sapaan "Anda", tanpa emoji dan tanpa slogan kosong. Setiap teks baru wajib punya terjemahan Inggris.
- Tombol menyebut aksi yang terjadi ("Simpan catatan", "Tandai lunas", "Nyalakan pengingat"), bukan "Mulai" atau "Pelajari".
- Angka dan klaim hanya yang nyata: harga Rp29.000, kuota asisten 10 pertanyaan per bulan, jadwal imunisasi dari Kemenkes. Tidak ada testimoni atau statistik pengguna sampai datanya ada.

Dial: ENERGY 1 / RHYTHM 1 / MOTION 1 (aplikasi); ENERGY 2 / RHYTHM 2 / MOTION 2 (landing)
