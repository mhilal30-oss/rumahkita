-- =====================================================================
-- Migrasi 009: satu keluarga boleh sampai 4 akun (sebelumnya 2)
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 009_empat_anggota_rollback.sql
--
-- 1. Bawaan kolom keluarga.maks_anggota menjadi 4 untuk keluarga baru.
-- 2. Keluarga yang masih memakai batas lama 2 dinaikkan menjadi 4.
--    Hanya angka batas yang berubah; catatan, anggota, dan status bayar tidak disentuh.
--    Keluarga yang batasnya sudah diatur pemilik ke angka lain (bukan 2) dibiarkan.
-- Fungsi gabung_keluarga dan lihat_undangan sudah membaca maks_anggota, jadi
-- tidak ada fungsi yang perlu diganti.
-- =====================================================================
begin;
alter table public.keluarga alter column maks_anggota set default 4;
update public.keluarga set maks_anggota = 4 where maks_anggota = 2;
commit;
