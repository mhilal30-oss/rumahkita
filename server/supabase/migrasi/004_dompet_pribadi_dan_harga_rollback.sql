-- =====================================================================
-- Rollback migrasi 004: kembali ke RLS dan koleksi versi 003.
--
-- PENTING: setelah rollback, catatan yang tadinya pribadi bisa dibaca semua
-- anggota keluarga. Karena itu rollback ini BERHENTI bila masih ada catatan
-- pribadi. Minta pemilik dompet pribadi mematikan "Jadikan Dompet Pribadi"
-- di Pengaturan dulu (catatannya jadi terbuka atas keputusan pemiliknya),
-- lalu jalankan rollback ini lagi.
--
-- Riwayat harga (koleksi 'harga') DIHAPUS, karena koleksi itu tidak dikenal
-- versi 003. Isinya hanya ingatan harga dan akan terisi lagi bila fitur
-- dipasang ulang. Jalankan juga index.html dan Edge Function versi sebelum
-- migrasi 004.
-- =====================================================================
begin;

do $$
declare n int;
begin
  select count(*) into n from public.data where is_private;
  if n > 0 then
    raise exception 'Masih ada % catatan pribadi. Minta pemiliknya mematikan dompet pribadi dulu, lalu ulangi rollback.', n;
  end if;
end $$;

drop policy if exists "baca data keluarga" on public.data;
create policy "baca data keluarga" on public.data
  for select to authenticated using (keluarga_id = public.keluarga_saya());
drop policy if exists "tambah data keluarga" on public.data;
create policy "tambah data keluarga" on public.data
  for insert to authenticated
  with check (keluarga_id = public.keluarga_saya() and public.keluarga_lunas(keluarga_id));
drop policy if exists "ubah data keluarga" on public.data;
create policy "ubah data keluarga" on public.data
  for update to authenticated
  using (keluarga_id = public.keluarga_saya())
  with check (keluarga_id = public.keluarga_saya() and public.keluarga_lunas(keluarga_id));
drop policy if exists "hapus data keluarga" on public.data;
create policy "hapus data keluarga" on public.data
  for delete to authenticated using (keluarga_id = public.keluarga_saya());

delete from public.data where koleksi = 'harga';
alter table public.data drop constraint if exists data_koleksi_check;
alter table public.data add constraint data_koleksi_check check (koleksi in
  ('tx','bills','shop','kids','events','goals','debts','health','contacts','docs','routine','chores','cicil','arisan'));

drop index if exists public.data_pemilik_pribadi;
alter table public.data drop constraint if exists data_pribadi_punya_pemilik;
alter table public.data drop column if exists owner_user_id;
alter table public.data drop column if exists is_private;

commit;
