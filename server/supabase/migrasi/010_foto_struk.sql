-- =====================================================================
-- Migrasi 010: simpan foto struk dan bukti bayar (rencana 20)
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 010_foto_struk_rollback.sql
--
-- 1. Bucket privat "struk". Foto disimpan di folder <keluarga_id>/<acak>.jpg,
--    JPEG saja, paling besar 600 KB per foto (aplikasi mengecilkannya dulu).
-- 2. Hanya anggota keluarga itu yang bisa melihat, mengunggah, dan menghapus
--    foto di folder keluarganya. Tidak ada akses publik dan tidak ada ubah isi.
-- 3. Unggah hanya untuk keluarga aktif (lunas atau masa coba) dan paling banyak
--    200 foto per keluarga. Aplikasi menghapus foto terlama sebelum batas tercapai
--    dan menghapus foto yang lebih tua dari 12 bulan.
-- Tidak ada data pengguna yang diubah, dan tidak ada extension baru.
-- Foto yang tercatat dari dompet pribadi TIDAK diunggah oleh aplikasi, karena folder
-- keluarga bisa dibaca semua anggota.
-- =====================================================================
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('struk', 'struk', false, 600000, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 600000, allowed_mime_types = array['image/jpeg'];

-- Jumlah foto keluarga ini. security definer supaya hitungan tidak terpengaruh RLS.
create or replace function public.jumlah_foto_struk(k uuid) returns int
language sql stable security definer set search_path = public, storage as $$
  select count(*)::int from storage.objects
  where bucket_id = 'struk' and (storage.foldername(name))[1] = k::text
$$;
revoke all on function public.jumlah_foto_struk(uuid) from public, anon;
grant execute on function public.jumlah_foto_struk(uuid) to authenticated, service_role;

drop policy if exists "struk: lihat foto keluarga" on storage.objects;
create policy "struk: lihat foto keluarga" on storage.objects
  for select to authenticated
  using (bucket_id = 'struk' and (storage.foldername(name))[1] = public.keluarga_saya()::text);

drop policy if exists "struk: unggah foto keluarga" on storage.objects;
create policy "struk: unggah foto keluarga" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'struk'
    and (storage.foldername(name))[1] = public.keluarga_saya()::text
    and array_length(storage.foldername(name), 1) = 1
    and public.keluarga_lunas(public.keluarga_saya())
    and public.jumlah_foto_struk(public.keluarga_saya()) < 200
  );

drop policy if exists "struk: hapus foto keluarga" on storage.objects;
create policy "struk: hapus foto keluarga" on storage.objects
  for delete to authenticated
  using (bucket_id = 'struk' and (storage.foldername(name))[1] = public.keluarga_saya()::text);

commit;
