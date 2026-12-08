-- =====================================================================
-- Migrasi 002: peran Admin/Anggota dan link undangan
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 002_peran_dan_undangan_rollback.sql
--
-- Tidak mengubah tabel atau data. Hanya menambah fungsi. Di database peran
-- Admin tetap bernilai 'pemilik' (tampil sebagai "Admin" di aplikasi).
-- Setiap fungsi memeriksa keluarga dan peran pemanggil di server.
-- =====================================================================
begin;

-- Daftar anggota keluarga sendiri, termasuk email (hanya untuk sesama anggota).
create or replace function public.anggota_keluarga()
returns table (user_id uuid, email text, peran text, bergabung_pada timestamptz)
language sql stable security definer set search_path = public as $$
  select a.user_id, u.email::text, a.peran, a.bergabung_pada
  from public.anggota a join auth.users u on u.id = a.user_id
  where a.keluarga_id = public.keluarga_saya()
  order by a.bergabung_pada
$$;

-- Nama keluarga dari kode undangan, hanya untuk akun yang sudah masuk.
create or replace function public.lihat_undangan(p_kode text) returns json
language plpgsql stable security definer set search_path = public as $$
declare k keluarga; n int;
begin
  if auth.uid() is null then raise exception 'Silakan masuk dulu.'; end if;
  select * into k from keluarga where kode_undangan = upper(trim(p_kode));
  if not found then raise exception 'Link undangan ini sudah tidak berlaku.'; end if;
  select count(*) into n from anggota where keluarga_id = k.id;
  return json_build_object('nama', k.nama, 'penuh', n >= k.maks_anggota);
end $$;

-- Admin mengubah peran anggota keluarganya. Keluarga selalu punya minimal satu Admin.
create or replace function public.ubah_peran(p_user uuid, p_peran text) returns void
language plpgsql security definer set search_path = public as $$
declare k uuid := public.keluarga_saya(); n int;
begin
  if k is null then raise exception 'Akun ini belum tergabung dalam keluarga.'; end if;
  if not exists (select 1 from anggota where keluarga_id = k and user_id = auth.uid() and peran = 'pemilik') then
    raise exception 'Hanya Admin yang bisa mengubah peran.';
  end if;
  if p_peran not in ('pemilik', 'anggota') then raise exception 'Peran tidak dikenal.'; end if;
  if not exists (select 1 from anggota where keluarga_id = k and user_id = p_user) then
    raise exception 'Anggota tidak ditemukan.';
  end if;
  perform 1 from anggota where keluarga_id = k for update;
  if p_peran = 'anggota' then
    select count(*) into n from anggota where keluarga_id = k and peran = 'pemilik' and user_id <> p_user;
    if n = 0 then raise exception 'Keluarga harus punya minimal satu Admin.'; end if;
  end if;
  update anggota set peran = p_peran where keluarga_id = k and user_id = p_user;
end $$;

-- Admin mengeluarkan anggota lain. Langganan notifikasi anggota itu ikut dihapus.
create or replace function public.keluarkan_anggota(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare k uuid := public.keluarga_saya();
begin
  if k is null then raise exception 'Akun ini belum tergabung dalam keluarga.'; end if;
  if not exists (select 1 from anggota where keluarga_id = k and user_id = auth.uid() and peran = 'pemilik') then
    raise exception 'Hanya Admin yang bisa mengeluarkan anggota.';
  end if;
  if p_user = auth.uid() then raise exception 'Admin tidak bisa mengeluarkan dirinya sendiri.'; end if;
  if not exists (select 1 from anggota where keluarga_id = k and user_id = p_user) then
    raise exception 'Anggota tidak ditemukan.';
  end if;
  delete from push_langganan where keluarga_id = k and user_id = p_user;
  delete from anggota where keluarga_id = k and user_id = p_user;
end $$;

-- Admin membuat kode undangan baru; kode dan link lama langsung tidak berlaku.
create or replace function public.buat_kode_baru() returns text
language plpgsql security definer set search_path = public as $$
declare k uuid := public.keluarga_saya(); kode text;
begin
  if k is null then raise exception 'Akun ini belum tergabung dalam keluarga.'; end if;
  if not exists (select 1 from anggota where keluarga_id = k and user_id = auth.uid() and peran = 'pemilik') then
    raise exception 'Hanya Admin yang bisa membuat link baru.';
  end if;
  loop
    kode := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from keluarga where kode_undangan = kode);
  end loop;
  update keluarga set kode_undangan = kode where id = k;
  return kode;
end $$;

revoke all on function public.anggota_keluarga(), public.lihat_undangan(text), public.ubah_peran(uuid, text),
  public.keluarkan_anggota(uuid), public.buat_kode_baru() from public, anon;
grant execute on function public.anggota_keluarga(), public.lihat_undangan(text), public.ubah_peran(uuid, text),
  public.keluarkan_anggota(uuid), public.buat_kode_baru() to authenticated;

commit;
