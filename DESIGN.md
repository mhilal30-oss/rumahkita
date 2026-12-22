# DESIGN.md: Rumah Kita

> Ditulis oleh Claude pada 7 Desember 2026 dengan mencatat pilihan desain yang **sudah dipakai** di Rumah Kita, bukan arah baru. Pemilik produk (Muhammad Rizky Nurul Hilal) memeriksa dan mengoreksi file ini. Bagian yang belum dikonfirmasi pemilik ditandai `[PERLU DIKONFIRMASI]`.
>
> Peringatan jujur sesuai antislop (R-37): arah yang ditulis agen cenderung ke selera bawaan AI. File ini hanya merekam keputusan yang sudah ada dan sudah dilihat pemilik di aplikasi; jangan dipakai untuk mengarang gaya baru tanpa persetujuan pemilik.

## Identitas (Overview)

- **Produk:** aplikasi keluarga (PWA) untuk rumah tangga Indonesia: uang per dompet dan amplop, tagihan, cicilan, arisan, belanja, imunisasi anak, agenda.
- **Pengguna:** pasangan suami-istri bergaji bulanan, sering tanggal 25, yang mencatat berdua di HP masing-masing. Bukan pengguna teknis.
- **Kepribadian:** rapi seperti buku kas rumah tangga, tenang, jujur soal angka. Tidak heboh, tidak bergaya startup.
- **Motif identitas:** benda kertas rumah tangga Indonesia: amplop gaji, struk belanja dengan tepi bergerigi, buku catatan. Dipakai di ilustrasi landing (amplop, struk), harga berbentuk struk, dan kartu tanggal di iklan. Di aplikasi, motif hanya muncul sekali: ringkasan periode di Uang (`#mStats`) berbentuk struk dengan garis putus di atas dan tepi bawah bergerigi (`--struk`).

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

- **Aplikasi:** satu kolom di HP dengan navigasi bawah (Beranda, Uang, Catat, Tagihan, Lainnya). Agenda, Belanja, Anak, Sehat, Rumah, dan Asisten ada di Lainnya; bila menu Tagihan dimatikan, Agenda mengisi tempatnya. Di desktop (≥1100px) navigasi pindah ke sidebar kiri, kartu saldo dua kolom, dan Pengaturan tampil dua panel dengan tombol Simpan yang selalu terlihat. Uang dipecah menjadi sub-menu Catat, Anggaran, Utang, dan Tabungan. Pengaturan dikelompokkan: keluarga dan anggota, uang, tampilan, akun dan data.
- **Tambah data:** di HP, Tagihan, Agenda, dan Anak memakai satu pola: tombol "+ Tambah ..." di atas daftar yang membuka formulir di lembar bawah. Di desktop formulir tampil di samping daftar. Belanja sengaja tetap memakai isian di atas daftar karena barang dicatat beruntun.
- **Fokus per layar:** Beranda dibuka dengan "Perlu tindakan" dan saldo. Uang dibuka dengan form catat.
- **Landing:** dibuka dengan pertanyaan gajian sebagai judul, lalu demo suara, demo langsung di HP, masalah, fitur dengan screenshot asli, harga berbentuk struk, cara pasang, dan FAQ.

## Komponen (Components)

Dicatat dari CSS di `index.html` (v57). Semua warna memakai variabel palet (`--pan`, `--pan2`, `--hi`, `--acc`, `--ink`, `--mute`, `--line`, `--card`, `--bg`, `--ok`, `--warn`, `--chili`), jadi kelima palet dan tema gelap ikut berubah tanpa aturan tambahan. Semua yang bisa diketuk minimal 44px.

- **Tombol (`.btn`):** tegas dan rata, tanpa bayangan. Tinggi minimal 44px, radius 12px, padding samping 16px, huruf tebal 700.
  - Utama: latar `--pan`, teks putih. Satu tombol utama per form atau dialog.
  - `.ghost`: latar `--pan2`, teks `--ink`, untuk aksi kedua seperti Batal.
  - `.red`: latar `--chili`, hanya untuk aksi yang menghapus.
  - Ditekan: mengecil ke 96% (0,1 detik). Saat menyimpan (`data-st`): redup 85%, tombol dikunci, lalu teks berganti "Menyimpan…" → "Tersimpan ✓" atau "Tersimpan di HP" bila menunggu sinyal.
- **Tombol mikrofon (`.micbtn`):** satu-satunya tombol berwarna aksen. Bulat 48px, latar `--acc`, ikon `--onacc`.
- **Tombol ikon (`.x`):** tanpa latar, warna `--mute`, area ketuk 44×44px, radius 10px. Dipakai untuk ubah (pensil) dan hapus (×), selalu dengan `aria-label`.
- **Isian (`input`, `select`, `textarea`):** tinggi minimal 44px, huruf 16px supaya HP tidak memperbesar layar, garis 1px `--line`, latar `--bg`, radius 12px, padding 8px 12px. `select` memakai panah SVG sendiri. `textarea` minimal 90px.
- **Fokus:** semua elemen interaktif memakai garis 3px `--acc` dengan jarak 2px saat dipilih lewat keyboard. Jangan dihapus.
- **Kotak centang (`.chk`):** kotak 26px, radius 7px, garis 2px `--mute`. Saat dicentang: latar `--pan` (gelap: `--hi`) dengan centang putih. Area ketuk diperluas 11px ke segala arah. Ditekan mengecil ke 94%. Nonaktif: redup 50%.
- **Pilihan berderet (`.seg`):** wadah `--pan2` radius 12px dengan padding 4px. Pilihan aktif (`.on`) memakai latar `--card` dan bayangan tipis `0 1px 3px rgba(0,0,0,.12)`, satu-satunya bayangan di dalam kartu.
- **Kartu (`.card`):** latar `--card`, garis 1px `--line`, radius 18px, padding 18px (15px di HP). Tanpa bayangan.
  - Kartu "Perlu tindakan" (`.act`): latar `--pan2` tanpa garis. Bila ada yang telat atau jebol (`.act.bad`), latarnya kembali `--card` dengan garis kiri merah 4px (`inset 4px 0 0 --chili`).
  - Kartu "Berikutnya" (`.nextc`) di Beranda: hitung mundur ke acara terdekat (gajian, tagihan, atau acara keluarga) dengan angka besar (`clamp(28px,6vw,40px)`) dan langkah yang disarankan. Garis kiri kuning 4px (`inset 4px 0 0 --acc`) menandai bahwa ini satu-satunya kartu "yang paling dekat". Kartu disembunyikan bila tidak ada acara.
- **Chip pos (`.chip`):** membulat penuh, latar `--pan2`, tinggi 44px. Label bisa diketuk untuk mengubah, tombol × 44px di kanan berubah merah saat disentuh.
  - Chip filter (`.chips button`): garis 1px `--line`, latar `--card`, radius 20px, tinggi 40px, huruf 14px, bisa digeser ke samping.
- **Label status (`.tag`):** kecil dan tebal (12px, 700), radius 6px. Merah, kuning, dan hijau memakai warna status 16–20% di atas latar transparan, dengan teks warna status itu. Selalu berisi kata, bukan warna saja.
- **Batang amplop (`.bar`):** tinggi 10px, radius 6px, jalur `--pan2`. Isi `--pan` (gelap: `--hi`). Hampir habis `--warn`, jebol `--chili`, tercapai `--ok`. Lebarnya bergerak 0,5 detik.
- **Ikon kategori (`.ico`):** kotak 42px radius 13px, latar `--pan2`, ikon `--hi`. Pemasukan memakai `--ok` 14% dengan ikon `--ok`.
- **Navigasi:**
  - HP (`.bnav`): lima kolom tetap di bawah, latar `--card`, garis atas `--line`, tinggi item 54px, label 12px `--mute`. Menu aktif: label `--hi` tebal 800, ikon diberi pil `--pan` dengan ikon putih. Tombol Catat di tengah, Tagihan di kolom keempat.
  - Tab atas (`#nav`): di atas panel `--pan`, teks `#d6e1ee`. Tab aktif tampil seperti kertas terbuka: latar `--bg`, teks `--hi`, radius 12px hanya di sudut atas.
  - Sub-menu Uang (`.usub`): pil 44px radius 22px, latar `--pan2`. Aktif: latar `--pan`, teks putih.
- **Dialog (`dialog`):** radius 22px, latar `--card`, lebar maksimal 560px, padding 20px, tinggi maksimal 85% layar, latar belakang gelap 55%. Di HP menjadi lembar dari bawah (radius hanya di atas) dan menghormati area aman layar. Muncul dalam 0,24 detik.
- **Toast (`.toast`):** pil `--ink` dengan teks `--bg`, radius 12px, huruf 14px, di tengah bawah (84px dari bawah bila ada navigasi bawah). Toast dengan tombol (misalnya Urungkan) memakai tombol bergaris bawah dan garis hitung mundur tipis.
- **Spanduk (`.banner`):** latar `--sand`, radius 12px, huruf 14px. Mode offline (`.off`) memakai `--warn` 22% dengan garis `--warn` 45%.
- **Keadaan kosong (`.empty`):** teks tengah `--mute`, lebar maksimal 34 karakter, satu tombol aksi di bawahnya yang langsung membuka isian terkait.

## Dial (antislop Part 3)

- **Aplikasi:** `ENERGY 1 / RHYTHM 1 / MOTION 1`. Alat harian, tenang dan bisa ditebak. Gerak hanya untuk umpan balik: kartu masuk pelan saat pindah halaman, batang amplop terisi, toast, tombol ditekan. Semuanya berhenti saat `prefers-reduced-motion` aktif.
- **Landing:** `ENERGY 2 / RHYTHM 2 / MOTION 2`. Satu momen gerak (ketik suara → baris struk muncul), selebihnya diam. `[PERLU DIKONFIRMASI]`

## Bahasa dan copy (Voice and Copy)

- Bahasa Indonesia sehari-hari, sapaan "Anda", tanpa emoji dan tanpa slogan kosong. Setiap teks baru wajib punya terjemahan Inggris.
- Tombol menyebut aksi yang terjadi ("Simpan catatan", "Tandai lunas", "Nyalakan pengingat"), bukan "Mulai" atau "Pelajari".
- Angka dan klaim hanya yang nyata: harga Rp29.000, kuota asisten 10 pertanyaan per bulan, jadwal imunisasi dari Kemenkes. Tidak ada testimoni atau statistik pengguna sampai datanya ada.

Dial: ENERGY 1 / RHYTHM 1 / MOTION 1 (aplikasi); ENERGY 2 / RHYTHM 2 / MOTION 2 (landing)
