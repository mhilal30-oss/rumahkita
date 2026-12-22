-- =====================================================================
-- Migrasi 004: dompet pribadi pasangan dan ingatan harga belanja
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 004_dompet_pribadi_dan_harga_rollback.sql
--
-- 1) Catatan bisa ditandai pribadi (is_private) dengan pemiliknya
--    (owner_user_id). Catatan pribadi hanya bisa dibaca, diubah, dan dihapus
--    oleh pemiliknya, termasuk lewat Realtime dan unduhan data, karena semua
--    jalur itu memakai RLS yang sama. Pasangan tetap melihat jatah bulanan
--    dompet itu (disimpan di pengaturan keluarga) dan uang yang dipindah ke
--    dompet itu, tetapi tidak melihat rincian belanjanya.
--    Bila akun pemilik dihapus, catatan pribadinya ikut terhapus.
-- 2) Koleksi baru 'harga': satu baris per nama barang berisi riwayat harga
--    terakhir (dari struk dan daftar belanja), untuk radar harga di Daftar
--    Belanja. Tidak pernah diisi dari dompet pribadi.
--
-- Aman untuk data yang sudah ada: semua catatan lama otomatis tidak pribadi
-- (is_private = false, owner_user_id kosong), jadi tidak ada yang berubah
-- bagi pengguna sampai ada yang menyalakan dompet pribadi.
-- =====================================================================
begin;

-- ---------- 1. kolom privasi ----------
alter table public.data
  add column if not exists is_private boolean not null default false,
  add column if not exists owner_user_id uuid references auth.users(id) on delete cascade;

alter table public.data drop constraint if exists data_pribadi_punya_pemilik;
alter table public.data add constraint data_pribadi_punya_pemilik
  check ((not is_private and owner_user_id is null) or (is_private and owner_user_id is not null));

create index if not exists data_pemilik_pribadi on public.data(owner_user_id) where is_private;

-- ---------- 2. koleksi 'harga' ----------
alter table public.data drop constraint if exists data_koleksi_check;
alter table public.data add constraint data_koleksi_check check (koleksi in
  ('tx','bills','shop','kids','events','goals','debts','health','contacts','docs','routine','chores','cicil','arisan','harga'));

-- ---------- 3. RLS: catatan pribadi hanya untuk pemiliknya ----------
drop policy if exists "baca data keluarga" on public.data;
create policy "baca data keluarga" on public.data
  for select to authenticated
  using (keluarga_id = public.keluarga_saya() and (not is_private or owner_user_id = auth.uid()));

drop policy if exists "tambah data keluarga" on public.data;
create policy "tambah data keluarga" on public.data
  for insert to authenticated
  with check (keluarga_id = public.keluarga_saya() and public.keluarga_lunas(keluarga_id)
              and (not is_private or owner_user_id = auth.uid()));

drop policy if exists "ubah data keluarga" on public.data;
create policy "ubah data keluarga" on public.data
  for update to authenticated
  using (keluarga_id = public.keluarga_saya() and (not is_private or owner_user_id = auth.uid()))
  with check (keluarga_id = public.keluarga_saya() and public.keluarga_lunas(keluarga_id)
              and (not is_private or owner_user_id = auth.uid()));

drop policy if exists "hapus data keluarga" on public.data;
create policy "hapus data keluarga" on public.data
  for delete to authenticated
  using (keluarga_id = public.keluarga_saya() and (not is_private or owner_user_id = auth.uid()));

commit;
