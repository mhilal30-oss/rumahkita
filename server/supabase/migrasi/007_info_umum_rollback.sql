-- Rollback migrasi 007: hapus tabel info_umum.
-- Aplikasi otomatis kembali memakai nisab dan daftar libur bawaan.
begin;
drop policy if exists info_umum_baca on public.info_umum;
drop table if exists public.info_umum;
commit;
