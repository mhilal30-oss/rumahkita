-- =====================================================================
-- Migrasi 004: log webhook Mayar (anti kredit ganda) dan referral keluarga
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 004_referral_dan_log_webhook_rollback.sql
--
-- 1) payment_webhook_logs: satu baris per transaksi Mayar (mayar_payment_id unik).
--    Webhook yang dikirim ulang untuk transaksi yang sudah "processed" langsung
--    dibalas 200 tanpa menambah apa pun.
-- 2) kode_referral: kode publik per keluarga untuk link ?ref=KODE. Kode ini
--    BUKAN kode undangan; kode undangan tetap rahasia karena bisa dipakai bergabung.
-- 3) referral: keluarga baru mencatat kode pengundang sebelum membayar. Saat
--    aktivasi Rp29.000 terverifikasi lunas di Mayar, pengundang mendapat +50 kuota
--    asisten, sekali saja per keluarga baru (dijaga primary key).
-- 4) jeda_ai: asisten menolak pertanyaan kedua dari keluarga yang sama dalam 3 detik.
-- Tidak ada data pengguna yang diubah, kecuali kolom baru yang awalnya kosong.
-- =====================================================================
begin;

-- ---------- 1. log webhook ----------
create table if not exists public.payment_webhook_logs (
  id                bigint generated always as identity primary key,
  mayar_payment_id  text not null unique,     -- id transaksi dari isi webhook Mayar
  event             text,                     -- misalnya payment.received
  jumlah            int,
  status            text not null default 'diterima'
                    check (status in ('diterima','processed','tidak_cocok','gagal')),
  order_id          text,                     -- pesanan Rumah Kita yang diaktifkan
  percobaan         int not null default 1,   -- berapa kali Mayar mengirim webhook ini
  diterima_pada     timestamptz not null default now(),
  diproses_pada     timestamptz
);
-- Tanpa policy: hanya Edge Function (service role) yang bisa membaca dan menulis.
alter table public.payment_webhook_logs enable row level security;
revoke all on public.payment_webhook_logs from anon, authenticated;

-- ---------- 2. kode referral ----------
alter table public.keluarga add column if not exists kode_referral text unique;

-- 8 karakter dari huruf/angka yang tidak mirip satu sama lain.
create or replace function public.kode_referral_acak() returns text
language sql volatile set search_path = public as $$ select substr(public.kode_acak(), 1, 8) $$;
revoke all on function public.kode_referral_acak() from public, anon, authenticated;

-- Mengembalikan kode referral keluarga saya; dibuat saat pertama kali diminta.
create or replace function public.kode_referral_saya() returns text
language plpgsql security definer set search_path = public as $$
declare k uuid := public.keluarga_saya(); kode text;
begin
  if k is null then raise exception 'Akun ini belum tergabung dalam keluarga.'; end if;
  select kode_referral into kode from keluarga where id = k;
  if kode is not null then return kode; end if;
  loop
    kode := kode_referral_acak();
    exit when not exists (select 1 from keluarga where kode_referral = kode);
  end loop;
  update keluarga set kode_referral = kode where id = k and kode_referral is null;
  select kode_referral into kode from keluarga where id = k;
  return kode;
end $$;
revoke all on function public.kode_referral_saya() from public, anon;
grant execute on function public.kode_referral_saya() to authenticated;

-- ---------- 3. catatan referral ----------
create table if not exists public.referral (
  keluarga_baru   uuid primary key references public.keluarga(id) on delete cascade,
  pengundang      uuid references public.keluarga(id) on delete set null,
  dicatat_pada    timestamptz not null default now(),
  bonus           int,                 -- terisi saat bonus diberikan
  order_id        text,                -- pesanan aktivasi yang memicu bonus
  bonus_pada      timestamptz
);
create index if not exists referral_pengundang on public.referral(pengundang);
alter table public.referral enable row level security;  -- tanpa policy: hanya fungsi server
revoke all on public.referral from anon, authenticated;

-- Dipanggil aplikasi keluarga baru (Admin) sebelum aktivasi. Kode salah dicatat
-- seperti kode undangan salah, jadi menebak-nebak kode tetap dibatasi.
create or replace function public.pakai_kode_referral(p_kode text) returns json
language plpgsql security definer set search_path = public as $$
declare k uuid := public.keluarga_saya(); kel keluarga; asal keluarga;
begin
  if k is null then raise exception 'Akun ini belum tergabung dalam keluarga.'; end if;
  if not exists (select 1 from anggota where keluarga_id = k and user_id = auth.uid() and peran = 'pemilik') then
    return json_build_object('ok', false, 'alasan', 'bukan_admin');
  end if;
  select * into kel from keluarga where id = k;
  if kel.lunas then return json_build_object('ok', false, 'alasan', 'sudah_aktif'); end if;
  if exists (select 1 from referral where keluarga_baru = k) then
    return json_build_object('ok', true, 'alasan', 'sudah_tercatat');
  end if;
  perform cek_batas_undangan();
  select * into asal from keluarga where kode_referral = upper(trim(coalesce(p_kode, '')));
  if not found then
    perform catat_kode_salah();
    return json_build_object('ok', false, 'alasan', 'kode_salah');
  end if;
  if asal.id = k then return json_build_object('ok', false, 'alasan', 'diri_sendiri'); end if;
  insert into referral (keluarga_baru, pengundang) values (k, asal.id) on conflict do nothing;
  return json_build_object('ok', true, 'alasan', 'tercatat');
end $$;
revoke all on function public.pakai_kode_referral(text) from public, anon;
grant execute on function public.pakai_kode_referral(text) to authenticated;

-- Dipanggil Edge Function setelah aktivasi terverifikasi lunas. Bonus hanya sekali:
-- update baris referral yang bonusnya masih kosong; bila 0 baris, tidak ada kuota ditambah.
create or replace function public.beri_bonus_referral(k uuid, o text, n int default 50) returns boolean
language plpgsql security definer set search_path = public as $$
declare p uuid;
begin
  update referral set bonus = n, order_id = o, bonus_pada = now()
   where keluarga_baru = k and bonus is null and pengundang is not null and pengundang <> k
  returning pengundang into p;
  if p is null then return false; end if;
  update keluarga set kuota_ai_tambahan = kuota_ai_tambahan + n where id = p;
  return true;
end $$;
revoke all on function public.beri_bonus_referral(uuid, text, int) from public, anon, authenticated;
grant execute on function public.beri_bonus_referral(uuid, text, int) to service_role;

-- Ringkasan untuk Pengaturan: berapa keluarga yang sudah aktif lewat link saya.
create or replace function public.ringkasan_referral_saya() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'tercatat', count(*),
    'aktif', count(*) filter (where bonus is not null),
    'bonus', coalesce(sum(bonus), 0))
  from referral where pengundang = public.keluarga_saya()
$$;
revoke all on function public.ringkasan_referral_saya() from public, anon;
grant execute on function public.ringkasan_referral_saya() to authenticated;

-- ---------- 4. jeda antarpertanyaan asisten ----------
-- Satu pertanyaan per keluarga tiap 3 detik, dicek atomik sebelum kuota dipotong.
create table if not exists public.jeda_ai (
  keluarga_id  uuid primary key references public.keluarga(id) on delete cascade,
  terakhir     timestamptz not null default now()
);
alter table public.jeda_ai enable row level security;  -- tanpa policy: hanya fungsi server
revoke all on public.jeda_ai from anon, authenticated;

create or replace function public.cek_jeda_ai(k uuid, detik int default 3) returns boolean
language plpgsql security definer set search_path = public as $$
declare ok uuid;
begin
  insert into jeda_ai (keluarga_id, terakhir) values (k, now())
  on conflict (keluarga_id) do update set terakhir = now()
    where jeda_ai.terakhir < now() - make_interval(secs => detik)
  returning keluarga_id into ok;
  return ok is not null;
end $$;
revoke all on function public.cek_jeda_ai(uuid, int) from public, anon, authenticated;
grant execute on function public.cek_jeda_ai(uuid, int) to service_role;

commit;
