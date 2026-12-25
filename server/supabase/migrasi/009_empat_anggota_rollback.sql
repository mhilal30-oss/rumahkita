-- Rollback migrasi 009: bawaan batas kembali 2.
-- Keluarga dengan batas 4 dikembalikan ke 2 HANYA bila anggotanya masih 2 orang atau kurang,
-- supaya tidak ada anggota yang terkunci di keluarga yang melebihi batas.
-- Keluarga yang sudah punya 3 atau 4 anggota tetap 4; putuskan manual bila perlu.
begin;
alter table public.keluarga alter column maks_anggota set default 2;
update public.keluarga k set maks_anggota = 2
where k.maks_anggota = 4
  and (select count(*) from public.anggota a where a.keluarga_id = k.id) <= 2;
commit;
