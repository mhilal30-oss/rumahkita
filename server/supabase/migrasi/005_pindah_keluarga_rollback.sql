-- =====================================================================
-- Rollback migrasi 005: hapus fungsi pindah_keluarga dan kolom arsip.
-- Catatan yang sudah dipindahkan pengguna tetap di keluarga barunya (itu
-- tindakan pengguna, bukan perubahan skema). Keluarga yang sudah diarsipkan
-- tetap ada tanpa anggota; kolom penandanya ikut hilang. Periksa dulu:
--   select id, nama, diarsipkan_pada from keluarga where diarsipkan_pada is not null;
-- Jalankan juga Edge Function hapus-akun versi sebelum migrasi 005, karena
-- versi baru membaca kolom diarsipkan_oleh.
-- =====================================================================
begin;

drop function if exists public.pindah_keluarga(text, boolean);
alter table public.keluarga drop column if exists diarsipkan_oleh;
alter table public.keluarga drop column if exists diarsipkan_pada;

commit;
