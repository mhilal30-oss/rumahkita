-- =====================================================================
-- Migrasi 008: masa coba gratis 7 hari untuk keluarga baru
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 008_masa_coba_rollback.sql
--
-- 1. buat_keluarga mengisi trial_sampai = sekarang + 7 hari. Aplikasi, asisten,
--    dan pengingat push sudah membaca kolom ini (lunas ATAU trial_sampai > now()).
-- 2. Selama belum lunas, asisten dibatasi 3 pertanyaan per bulan kuota
--    (termasuk baca struk), dan kuota tambahan tidak dipakai.
--    Setelah lunas, kuota kembali 10 per bulan seperti biasa.
-- Keluarga yang sudah ada TIDAK diubah: trial hanya untuk keluarga yang dibuat
-- setelah migrasi ini dijalankan. Tidak ada data pengguna yang diubah.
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
    kode := kode_acak();
    exit when not exists (select 1 from keluarga where kode_undangan = kode);
  end loop;
  insert into keluarga (nama, kode_undangan, dibuat_oleh, trial_sampai)
  values (coalesce(nullif(trim(p_nama), ''), 'Keluarga Kita'), kode, auth.uid(), now() + interval '7 days')
  returning * into k;
  insert into anggota (keluarga_id, user_id, peran) values (k.id, auth.uid(), 'pemilik');
  return k;
end $$;

create or replace function public.pakai_kuota_ai(k uuid, b text)
returns table (boleh boolean, tambahan boolean, sisa int)
language plpgsql security definer set search_path = public as $$
declare kel keluarga; pakai int; batas int;
begin
  select * into kel from keluarga where id = k for update;
  if not found then return query select false, false, 0; return; end if;
  -- Masa coba (belum lunas): paling banyak 3 pertanyaan, tanpa kuota tambahan.
  batas := case when kel.lunas then kel.kuota_ai_bulanan else least(kel.kuota_ai_bulanan, 3) end;
  select coalesce((select jumlah from pemakaian_ai where keluarga_id = k and bulan = b), 0) into pakai;
  if pakai < batas then
    insert into pemakaian_ai (keluarga_id, bulan, jumlah) values (k, b, 1)
    on conflict (keluarga_id, bulan) do update set jumlah = pemakaian_ai.jumlah + 1;
    return query select true, false, (batas - pakai - 1) + (case when kel.lunas then kel.kuota_ai_tambahan else 0 end);
  elsif kel.lunas and kel.kuota_ai_tambahan > 0 then
    insert into pemakaian_ai (keluarga_id, bulan, jumlah) values (k, b, 1)
    on conflict (keluarga_id, bulan) do update set jumlah = pemakaian_ai.jumlah + 1;
    update keluarga set kuota_ai_tambahan = kuota_ai_tambahan - 1 where id = k;
    return query select true, true, kel.kuota_ai_tambahan - 1;
  else
    return query select false, false, 0;
  end if;
end $$;

revoke all on function public.pakai_kuota_ai(uuid, text) from public, anon, authenticated;
grant execute on function public.pakai_kuota_ai(uuid, text) to service_role;

commit;
