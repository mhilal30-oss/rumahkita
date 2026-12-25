-- =====================================================================
-- Migrasi 007: info umum yang bisa diperbarui tanpa merilis ulang aplikasi
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 007_info_umum_rollback.sql
--
-- Tabel info_umum berisi angka dan daftar yang sama untuk semua keluarga:
--   nisab_bulanan : nisab zakat penghasilan per bulan (BAZNAS) dan sumbernya
--   libur         : daftar libur nasional dan cuti bersama [tanggal, nama, 'L'|'C']
-- Semua pengguna yang sudah masuk bisa MEMBACA. Tidak ada yang bisa menulis dari
-- aplikasi; pemilik memperbarui isinya lewat Table Editor atau SQL Editor.
-- Aplikasi tetap memakai angka bawaan bila tabel ini belum ada atau kosong.
-- Tidak ada data pengguna yang diubah.
-- =====================================================================
begin;

create table if not exists public.info_umum (
  kunci        text primary key check (kunci in ('nisab_bulanan','libur')),
  nilai        jsonb not null,
  catatan      text,
  diubah_pada  timestamptz not null default now()
);

alter table public.info_umum enable row level security;
revoke all on public.info_umum from anon, authenticated;
grant select on public.info_umum to authenticated;

drop policy if exists info_umum_baca on public.info_umum;
create policy info_umum_baca on public.info_umum for select to authenticated using (true);

-- Isi awal sama dengan angka bawaan di aplikasi (v107).
insert into public.info_umum (kunci, nilai, catatan) values
('nisab_bulanan', '{"nilai": 7640144, "tahun": 2026, "sumber": "SK Ketua BAZNAS No. 15 Tahun 2026", "acuan": "85 g emas 14 karat"}',
 'Ubah "nilai" dan "tahun" saat BAZNAS menetapkan nisab baru.'),
('libur', '[["2026-12-24","Cuti bersama Natal","C"],["2026-12-25","Hari Raya Natal","L"],["2027-01-01","Tahun Baru 2027 Masehi","L"],["2027-01-05","Isra Mikraj 1448 H","L"],["2027-02-05","Cuti bersama Imlek","C"],["2027-02-06","Tahun Baru Imlek 2578","L"],["2027-03-08","Hari Suci Nyepi","L"],["2027-03-09","Cuti bersama Idulfitri","C"],["2027-03-10","Idulfitri 1448 H","L"],["2027-03-11","Idulfitri 1448 H","L"],["2027-03-12","Cuti bersama Idulfitri","C"],["2027-03-15","Cuti bersama Idulfitri","C"],["2027-03-25","Cuti bersama Wafat Yesus Kristus","C"],["2027-03-26","Wafat Yesus Kristus","L"],["2027-03-28","Hari Paskah","L"],["2027-05-01","Hari Buruh","L"],["2027-05-06","Kenaikan Yesus Kristus","L"],["2027-05-17","Iduladha 1448 H","L"],["2027-05-18","Cuti bersama Iduladha","C"],["2027-05-19","Cuti bersama Waisak","C"],["2027-05-20","Hari Raya Waisak","L"],["2027-06-01","Hari Lahir Pancasila","L"],["2027-06-06","Tahun Baru Islam 1449 H","L"],["2027-08-15","Maulid Nabi Muhammad","L"],["2027-08-17","HUT Kemerdekaan RI","L"],["2027-12-24","Cuti bersama Natal","C"],["2027-12-25","Hari Raya Natal","L"],["2027-12-26","Isra Mikraj 1449 H","L"]]',
 'Format tiap baris: [tanggal YYYY-MM-DD, nama, L untuk libur nasional atau C untuk cuti bersama]. Ubah sesuai SKB 3 Menteri terbaru.')
on conflict (kunci) do nothing;

commit;
