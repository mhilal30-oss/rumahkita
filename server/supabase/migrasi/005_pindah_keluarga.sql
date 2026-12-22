-- =====================================================================
-- Migrasi 005: pindah ke keluarga pasangan tanpa kehilangan catatan
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 005_pindah_keluarga_rollback.sql
--
-- Untuk akun yang terlanjur membuat keluarga sendiri lalu diundang pasangan.
-- Hanya bisa dari keluarga yang anggotanya akun itu sendiri.
--   p_bawa = true : semua catatan dan dompet ikut pindah ke keluarga pasangan.
--   p_bawa = false: catatan tidak ikut; keluarga lama diarsipkan.
-- Keluarga lama yang sudah kosong dan belum dibayar dihapus. Selain itu
-- diarsipkan: tidak punya anggota (tidak bisa dibuka siapa pun lewat RLS),
-- kode undangannya diganti, dan ikut terhapus bila akun itu dihapus.
-- Status lunas tidak dipindahkan: keluarga lama yang sudah aktif tidak boleh
-- pindah ke keluarga yang belum aktif (minta pasangan yang bergabung).
-- =====================================================================
begin;

alter table public.keluarga add column if not exists diarsipkan_pada timestamptz;
alter table public.keluarga add column if not exists diarsipkan_oleh uuid references auth.users(id) on delete cascade;

create or replace function public.pindah_keluarga(p_kode text, p_bawa boolean) returns json
language plpgsql security definer set search_path = public as $$
declare
  saya uuid := auth.uid();
  lama keluarga; baru keluarga;
  n int; n_pindah int := 0; kode text;
  dl jsonb; db jsonb; gabung jsonb;
begin
  if saya is null then raise exception 'Silakan masuk dulu.'; end if;
  select k.* into lama from keluarga k join anggota a on a.keluarga_id = k.id where a.user_id = saya;
  if not found then raise exception 'Akun ini belum punya keluarga. Pakai Gabung dengan kode.'; end if;
  perform cek_batas_undangan();
  select * into baru from keluarga where kode_undangan = upper(trim(p_kode));
  -- Kode salah dicatat lalu dijawab biasa (raise akan membatalkan catatan percobaan).
  if not found then perform catat_kode_salah(); return json_build_object('error', 'Kode keluarga tidak ditemukan.'); end if;
  if baru.id = lama.id then raise exception 'Anda sudah tergabung di keluarga ini.'; end if;

  -- Kunci kedua keluarga dengan urutan tetap supaya dua akun yang pindah bersamaan tidak saling menunggu.
  perform 1 from keluarga where id in (lama.id, baru.id) order by id for update;
  select * into lama from keluarga where id = lama.id;
  select * into baru from keluarga where id = baru.id;
  if not exists (select 1 from anggota where user_id = saya and keluarga_id = lama.id) then
    raise exception 'Keanggotaan berubah. Muat ulang aplikasi lalu coba lagi.';
  end if;
  select count(*) into n from anggota where keluarga_id = lama.id;
  if n > 1 then raise exception 'Keluarga Anda sekarang masih punya anggota lain. Pindah hanya bisa dari keluarga yang anggotanya Anda sendiri.'; end if;
  select count(*) into n from anggota where keluarga_id = baru.id;
  if n >= baru.maks_anggota then raise exception 'Keluarga ini sudah penuh.'; end if;
  if lama.lunas and not baru.lunas then
    raise exception 'Keluarga Anda sudah aktif, sedangkan keluarga pasangan belum. Minta pasangan bergabung ke keluarga Anda dengan kode keluarga Anda.';
  end if;

  if p_bawa then
    -- Id catatan dibuat acak di HP. Bila kebetulan sama dengan catatan pasangan, diberi akhiran supaya tidak menimpa.
    update data d set keluarga_id = baru.id,
      id = case when exists (select 1 from data x where x.keluarga_id = baru.id and x.id = d.id)
                then d.id || '-' || substr(md5(random()::text), 1, 6) else d.id end
    where d.keluarga_id = lama.id;
    get diagnostics n_pindah = row_count;

    dl := case when jsonb_typeof(lama.pengaturan->'wallets') = 'array' then lama.pengaturan->'wallets' else '[]'::jsonb end;
    db := case when jsonb_typeof(baru.pengaturan->'wallets') = 'array' then baru.pengaturan->'wallets' else '[]'::jsonb end;
    if jsonb_array_length(dl) > 0 then
      gabung := db || coalesce((select jsonb_agg(w) from jsonb_array_elements(dl) w
        where not exists (select 1 from jsonb_array_elements(db) b where b->>'id' = w->>'id')), '[]'::jsonb);
      update keluarga set pengaturan = pengaturan
        || jsonb_build_object('wallets', gabung,
             'openBal', (select coalesce(sum(case when (w->>'bal') ~ '^-?[0-9]+(\.[0-9]+)?$' then (w->>'bal')::numeric else 0 end), 0) from jsonb_array_elements(gabung) w),
             'openDate', coalesce(nullif(baru.pengaturan->>'openDate', ''), nullif(lama.pengaturan->>'openDate', ''), to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD')))
      where id = baru.id;
    end if;
  end if;

  delete from anggota where user_id = saya;
  insert into anggota (keluarga_id, user_id, peran) values (baru.id, saya, 'anggota');
  update push_langganan set keluarga_id = baru.id where user_id = saya;

  if not lama.lunas and not exists (select 1 from data where keluarga_id = lama.id) then
    delete from keluarga where id = lama.id;
    return json_build_object('id', baru.id, 'nama', baru.nama, 'dipindah', n_pindah, 'lama', 'dihapus');
  end if;
  loop
    kode := kode_acak();
    exit when not exists (select 1 from keluarga where kode_undangan = kode);
  end loop;
  update keluarga set diarsipkan_pada = now(), diarsipkan_oleh = saya, kode_undangan = kode where id = lama.id;
  return json_build_object('id', baru.id, 'nama', baru.nama, 'dipindah', n_pindah, 'lama', 'diarsipkan');
end $$;

revoke all on function public.pindah_keluarga(text, boolean) from public, anon;
grant execute on function public.pindah_keluarga(text, boolean) to authenticated;

commit;
