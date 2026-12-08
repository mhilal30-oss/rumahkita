-- =====================================================================
-- Migrasi 003: kode undangan yang sulit ditebak, dan kuota asisten yang tidak bisa terlewati
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 003_kode_undangan_dan_kuota_rollback.sql
--
-- 1) Kode undangan menjadi 12 karakter acak tanpa huruf/angka yang mirip
--    (0/O, 1/I/L). Kode lama 6 karakter DIGANTI semua, jadi link undangan
--    lama berhenti berlaku; Admin cukup menyalin link baru di Pengaturan.
-- 2) Kode yang salah dicatat per akun. Setelah 10 kode salah dalam satu jam,
--    akun itu harus menunggu. Kode yang benar tidak dihitung.
-- 3) Kuota asisten dipotong dulu secara atomik sebelum memanggil AI, dan
--    dikembalikan bila AI gagal, supaya pertanyaan bersamaan tidak lolos kuota.
-- =====================================================================
begin;

-- ---------- 1. kode acak ----------
-- 12 karakter dari 31 huruf/angka (sekitar 59 bit). Byte 6 dan 8 UUID dilewati karena sebagian bitnya tetap.
create or replace function public.kode_acak() returns text
language plpgsql volatile set search_path = public as $$
declare a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea := uuid_send(gen_random_uuid()); s text := ''; i int;
begin
  foreach i in array array[0,1,2,3,4,5,7,9,10,11,12,13] loop
    s := s || substr(a, (get_byte(b, i) % 31) + 1, 1);
  end loop;
  return s;
end $$;
revoke all on function public.kode_acak() from public, anon, authenticated;

-- ---------- 2. batas percobaan kode ----------
create table if not exists public.percobaan_undangan (
  user_id uuid not null references auth.users(id) on delete cascade,
  pada    timestamptz not null default now()
);
create index if not exists percobaan_undangan_user on public.percobaan_undangan(user_id, pada);
alter table public.percobaan_undangan enable row level security;  -- tanpa policy: hanya fungsi server yang bisa membaca/menulis

create or replace function public.cek_batas_undangan() returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from percobaan_undangan where user_id = auth.uid() and pada > now() - interval '1 hour') >= 10 then
    raise exception 'Terlalu banyak kode salah. Tunggu satu jam, lalu coba lagi.';
  end if;
end $$;
revoke all on function public.cek_batas_undangan() from public, anon, authenticated;

create or replace function public.catat_kode_salah() returns void
language sql security definer set search_path = public as $$
  delete from percobaan_undangan where user_id = auth.uid() and pada < now() - interval '1 day';
  insert into percobaan_undangan (user_id) values (auth.uid());
$$;
revoke all on function public.catat_kode_salah() from public, anon, authenticated;

create or replace function public.buat_keluarga(p_nama text) returns public.keluarga
language plpgsql security definer set search_path = public as $$
declare k keluarga; kode text;
begin
  if auth.uid() is null then raise exception 'Silakan masuk dulu.'; end if;
  if exists (select 1 from anggota where user_id = auth.uid()) then
    raise exception 'Akun ini sudah tergabung dalam sebuah keluarga.';
  end if;
  loop
    kode := kode_acak();
    exit when not exists (select 1 from keluarga where kode_undangan = kode);
  end loop;
  insert into keluarga (nama, kode_undangan, dibuat_oleh)
  values (coalesce(nullif(trim(p_nama), ''), 'Keluarga Kita'), kode, auth.uid())
  returning * into k;
  insert into anggota (keluarga_id, user_id, peran) values (k.id, auth.uid(), 'pemilik');
  return k;
end $$;

-- Kode salah: dicatat lalu mengembalikan null (bukan error, karena error membatalkan catatan percobaan).
create or replace function public.gabung_keluarga(p_kode text) returns public.keluarga
language plpgsql security definer set search_path = public as $$
declare k keluarga; n int;
begin
  if auth.uid() is null then raise exception 'Silakan masuk dulu.'; end if;
  if exists (select 1 from anggota where user_id = auth.uid()) then
    raise exception 'Akun ini sudah tergabung dalam sebuah keluarga.';
  end if;
  perform cek_batas_undangan();
  select * into k from keluarga where kode_undangan = upper(trim(p_kode));
  if not found then perform catat_kode_salah(); return null; end if;
  select count(*) into n from anggota where keluarga_id = k.id;
  if n >= k.maks_anggota then raise exception 'Keluarga ini sudah penuh.'; end if;
  insert into anggota (keluarga_id, user_id, peran) values (k.id, auth.uid(), 'anggota');
  return k;
end $$;

create or replace function public.lihat_undangan(p_kode text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare k keluarga; n int;
begin
  if auth.uid() is null then raise exception 'Silakan masuk dulu.'; end if;
  perform cek_batas_undangan();
  select * into k from keluarga where kode_undangan = upper(trim(p_kode));
  if not found then
    perform catat_kode_salah();
    return json_build_object('error', 'Link undangan ini sudah tidak berlaku.');
  end if;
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
    kode := kode_acak();
    exit when not exists (select 1 from keluarga where kode_undangan = kode);
  end loop;
  update keluarga set kode_undangan = kode where id = k;
  return kode;
end $$;

-- Ganti semua kode pendek yang masih ada.
update public.keluarga set kode_undangan = public.kode_acak() where length(kode_undangan) < 12;

-- ---------- 3. kuota asisten atomik ----------
-- Memotong satu kuota bila masih ada. Baris keluarga dikunci supaya pertanyaan bersamaan antre.
create or replace function public.pakai_kuota_ai(k uuid, b text)
returns table (boleh boolean, tambahan boolean, sisa int)
language plpgsql security definer set search_path = public as $$
declare kel keluarga; pakai int;
begin
  select * into kel from keluarga where id = k for update;
  if not found then return query select false, false, 0; return; end if;
  select coalesce((select jumlah from pemakaian_ai where keluarga_id = k and bulan = b), 0) into pakai;
  if pakai < kel.kuota_ai_bulanan then
    insert into pemakaian_ai (keluarga_id, bulan, jumlah) values (k, b, 1)
    on conflict (keluarga_id, bulan) do update set jumlah = pemakaian_ai.jumlah + 1;
    return query select true, false, (kel.kuota_ai_bulanan - pakai - 1) + kel.kuota_ai_tambahan;
  elsif kel.kuota_ai_tambahan > 0 then
    insert into pemakaian_ai (keluarga_id, bulan, jumlah) values (k, b, 1)
    on conflict (keluarga_id, bulan) do update set jumlah = pemakaian_ai.jumlah + 1;
    update keluarga set kuota_ai_tambahan = kuota_ai_tambahan - 1 where id = k;
    return query select true, true, kel.kuota_ai_tambahan - 1;
  else
    return query select false, false, 0;
  end if;
end $$;

-- Mengembalikan kuota yang sudah dipotong bila AI gagal menjawab.
create or replace function public.kembalikan_kuota_ai(k uuid, b text, tambahan boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update pemakaian_ai set jumlah = greatest(0, jumlah - 1) where keluarga_id = k and bulan = b;
  if tambahan then update keluarga set kuota_ai_tambahan = kuota_ai_tambahan + 1 where id = k; end if;
end $$;

revoke all on function public.pakai_kuota_ai(uuid, text), public.kembalikan_kuota_ai(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.pakai_kuota_ai(uuid, text), public.kembalikan_kuota_ai(uuid, text, boolean) to service_role;

commit;
