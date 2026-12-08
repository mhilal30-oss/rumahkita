-- =====================================================================
-- Rollback migrasi 001: kembali ke perilaku lama (pesanan ikut terhapus
-- bersama keluarganya).
-- PERHATIAN: baris pesanan milik keluarga yang sudah dihapus (keluarga_id
-- kosong) ikut DIHAPUS PERMANEN oleh rollback ini, karena kolomnya kembali
-- wajib diisi. Unduh dulu bila masih diperlukan:
--   select * from public.pesanan where keluarga_id is null;
-- =====================================================================
begin;

delete from public.pesanan where keluarga_id is null;

alter table public.pesanan drop constraint if exists pesanan_keluarga_id_fkey;
alter table public.pesanan
  add constraint pesanan_keluarga_id_fkey foreign key (keluarga_id)
  references public.keluarga(id) on delete cascade;
alter table public.pesanan alter column keluarga_id set not null;

commit;
