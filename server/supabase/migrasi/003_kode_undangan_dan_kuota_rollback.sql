-- =====================================================================
-- Rollback migrasi 003: kembali ke fungsi undangan dan kuota versi 002.
-- Kode undangan yang sudah 12 karakter tetap dipakai (masih berlaku dengan
-- fungsi lama). Catatan percobaan kode salah ikut dihapus.
-- Jalankan juga Edge Function asisten versi sebelum migrasi 003, karena versi
-- baru memanggil pakai_kuota_ai yang dihapus di sini.
-- =====================================================================
begin;

create or replace function public.buat_keluarga(p_nama text) returns public.keluarga
language plpgsql security definer set search_path = public as $$
declare k keluarga; kode text;
begin
  if auth.uid() is null then raise exception 'Silakan masuk dulu.'; end if;
  if exists (select 1 from anggota where user_id = auth.uid()) then
    raise exception 'Akun ini sudah tergabung dalam sebuah keluarga.';
  end if;
  loop
    kode := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from keluarga where kode_undangan = kode);
  end loop;
  insert into keluarga (nama, kode_undangan, dibuat_oleh)
  values (coalesce(nullif(trim(p_nama), ''), 'Keluarga Kita'), kode, auth.uid())
  returning * into k;
  insert into anggota (keluarga_id, user_id, peran) values (k.id, auth.uid(), 'pemilik');
  return k;
end $$;

create or replace function public.gabung_keluarga(p_kode text) returns public.keluarga
language plpgsql security definer set search_path = public as $$
declare k keluarga; n int;
begin
  if auth.uid() is null then raise exception 'Silakan masuk dulu.'; end if;
  if exists (select 1 from anggota where user_id = auth.uid()) then
    raise exception 'Akun ini sudah tergabung dalam sebuah keluarga.';
  end if;
  select * into k from keluarga where kode_undangan = upper(trim(p_kode));
  if not found then raise exception 'Kode keluarga tidak ditemukan.'; end if;
  select count(*) into n from anggota where keluarga_id = k.id;
  if n >= k.maks_anggota then raise exception 'Keluarga ini sudah penuh.'; end if;
  insert into anggota (keluarga_id, user_id, peran) values (k.id, auth.uid(), 'anggota');
  return k;
end $$;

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

drop function if exists public.pakai_kuota_ai(uuid, text);
drop function if exists public.kembalikan_kuota_ai(uuid, text, boolean);
drop function if exists public.catat_kode_salah();
drop function if exists public.cek_batas_undangan();
drop function if exists public.kode_acak();
drop table if exists public.percobaan_undangan;

commit;
