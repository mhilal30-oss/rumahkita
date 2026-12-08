-- =====================================================================
-- Rollback migrasi 002: hapus fungsi peran dan undangan.
-- Tidak ada data yang hilang. Peran yang sudah diubah tetap seperti terakhir,
-- dan kode undangan yang sudah dibuat ulang tetap berlaku.
-- =====================================================================
begin;

drop function if exists public.anggota_keluarga();
drop function if exists public.lihat_undangan(text);
drop function if exists public.ubah_peran(uuid, text);
drop function if exists public.keluarkan_anggota(uuid);
drop function if exists public.buat_kode_baru();

commit;
