-- =====================================================================
-- Rumah Kita — struktur database Supabase
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- =====================================================================


-- Satu baris per keluarga (satu pembelian = satu keluarga)
create table if not exists public.keluarga (
  id                 uuid primary key default gen_random_uuid(),
  nama               text not null default 'Keluarga Kita',
  kode_undangan      text not null unique,
  lunas              boolean not null default false,
  lunas_pada         timestamptz,
  trial_sampai       timestamptz,  -- masa coba opsional; kosong = langsung wajib aktivasi
  maks_anggota       int not null default 2,
  kuota_ai_bulanan   int not null default 10,
  kuota_ai_tambahan  int not null default 0,
  pengaturan         jsonb not null default '{}'::jsonb,
  dibuat_oleh        uuid references auth.users(id) on delete set null,
  dibuat_pada        timestamptz not null default now()
);

-- Siapa saja anggota tiap keluarga. Satu akun hanya boleh di satu keluarga.
create table if not exists public.anggota (
  keluarga_id     uuid not null references public.keluarga(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  peran           text not null default 'anggota' check (peran in ('pemilik','anggota')),
  bergabung_pada  timestamptz not null default now(),
  primary key (keluarga_id, user_id)
);
create unique index if not exists anggota_satu_keluarga on public.anggota(user_id);

-- Semua catatan aplikasi (uang, tagihan, belanja, anak, dst.) dalam satu tabel
create table if not exists public.data (
  keluarga_id  uuid not null references public.keluarga(id) on delete cascade,
  id           text not null,
  koleksi      text not null check (koleksi in
               ('tx','bills','shop','kids','events','goals','debts','health','contacts','docs','routine','chores','cicil','arisan','harga')),
  isi          jsonb not null,
  diubah_pada  timestamptz not null default now(),
  diubah_oleh  uuid default auth.uid(),
  -- Catatan pribadi (dompet pribadi pasangan): hanya pemiliknya yang bisa membaca. Lihat migrasi 004.
  is_private    boolean not null default false,
  owner_user_id uuid references auth.users(id) on delete cascade,
  primary key (keluarga_id, id),
  check (pg_column_size(isi) < 200000),
  constraint data_pribadi_punya_pemilik
    check ((not is_private and owner_user_id is null) or (is_private and owner_user_id is not null))
);
create index if not exists data_pemilik_pribadi on public.data(owner_user_id) where is_private;
create index if not exists data_keluarga_koleksi on public.data(keluarga_id, koleksi);

-- Pesanan pembayaran (Mayar)
create table if not exists public.pesanan (
  order_id        text primary key,
  keluarga_id     uuid references public.keluarga(id) on delete set null,  -- kosong bila keluarga sudah dihapus (riwayat disimpan untuk pajak)
  jenis           text not null check (jenis in ('lisensi','kuota')),
  jumlah          int not null,
  status          text not null default 'menunggu',
  ref_luar        text,            -- id permintaan bayar di Mayar
  email           text,
  dibuat_pada     timestamptz not null default now(),
  diperbarui_pada timestamptz not null default now()
);

-- Pemakaian asisten AI per bulan
create table if not exists public.pemakaian_ai (
  keluarga_id  uuid not null references public.keluarga(id) on delete cascade,
  bulan        text not null,               -- 'YYYY-MM'
  jumlah       int not null default 0,
  primary key (keluarga_id, bulan)
);

-- ---------------------------------------------------------------------
-- Fungsi bantu
-- ---------------------------------------------------------------------
create or replace function public.keluarga_saya() returns uuid
language sql stable security definer set search_path = public as $$
  select keluarga_id from anggota where user_id = auth.uid() limit 1
$$;

create or replace function public.keluarga_lunas(k uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select lunas or coalesce(trial_sampai > now(), false) from keluarga where id = k and id = keluarga_saya()), false)
$$;

-- Membuat keluarga baru; pembuatnya jadi pemilik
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

-- Bergabung ke keluarga pasangan dengan kode undangan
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

-- Dipakai webhook pembayaran (service role saja)
create or replace function public.tambah_kuota_ai(k uuid, n int) returns void
language sql security definer set search_path = public as $$
  update keluarga set kuota_ai_tambahan = kuota_ai_tambahan + n where id = k
$$;

create or replace function public.catat_pemakaian_ai(k uuid, b text, pakai_tambahan boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into pemakaian_ai (keluarga_id, bulan, jumlah) values (k, b, 1)
  on conflict (keluarga_id, bulan) do update set jumlah = pemakaian_ai.jumlah + 1;
  if pakai_tambahan then
    update keluarga set kuota_ai_tambahan = greatest(0, kuota_ai_tambahan - 1) where id = k;
  end if;
end $$;

revoke all on function public.buat_keluarga(text), public.gabung_keluarga(text) from public, anon;
grant execute on function public.buat_keluarga(text), public.gabung_keluarga(text) to authenticated;
revoke all on function public.tambah_kuota_ai(uuid,int), public.catat_pemakaian_ai(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.tambah_kuota_ai(uuid,int), public.catat_pemakaian_ai(uuid,text,boolean) to service_role;

-- ---------------------------------------------------------------------
-- Keamanan baris (RLS): tiap keluarga hanya melihat datanya sendiri
-- ---------------------------------------------------------------------
alter table public.keluarga     enable row level security;
alter table public.anggota      enable row level security;
alter table public.data         enable row level security;
alter table public.pesanan      enable row level security;
alter table public.pemakaian_ai enable row level security;

drop policy if exists "baca keluarga sendiri" on public.keluarga;
create policy "baca keluarga sendiri" on public.keluarga
  for select to authenticated using (id = public.keluarga_saya());
drop policy if exists "ubah nama dan pengaturan" on public.keluarga;
create policy "ubah nama dan pengaturan" on public.keluarga
  for update to authenticated using (id = public.keluarga_saya()) with check (id = public.keluarga_saya());
-- Anggota hanya boleh mengubah nama & pengaturan, bukan status lunas/kuota
revoke update on public.keluarga from anon, authenticated;
grant update (nama, pengaturan) on public.keluarga to authenticated;

drop policy if exists "lihat anggota keluarga" on public.anggota;
create policy "lihat anggota keluarga" on public.anggota
  for select to authenticated using (keluarga_id = public.keluarga_saya());

-- Catatan pribadi (is_private) hanya bisa dibaca, diubah, dan dihapus pemiliknya.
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

drop policy if exists "lihat pesanan sendiri" on public.pesanan;
create policy "lihat pesanan sendiri" on public.pesanan
  for select to authenticated using (keluarga_id = public.keluarga_saya());

drop policy if exists "lihat pemakaian ai" on public.pemakaian_ai;
create policy "lihat pemakaian ai" on public.pemakaian_ai
  for select to authenticated using (keluarga_id = public.keluarga_saya());

-- ---------------------------------------------------------------------
-- Sinkron langsung ke HP pasangan (Realtime)
-- ---------------------------------------------------------------------
do $$ begin
  begin alter publication supabase_realtime add table public.data;     exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.keluarga; exception when duplicate_object then null; end;
end $$;

-- ---------------------------------------------------------------------
-- Masa uji coba (aktif sekarang): keluarga baru langsung aktif tanpa bayar.
-- Saat pembayaran Mayar siap, jalankan:
--   alter table public.keluarga alter column lunas set default false;
-- ---------------------------------------------------------------------
-- Mode jual: keluarga baru wajib aktivasi; calon pembeli mencoba lewat mode demo (tanpa akun, ?demo=1).


-- ===== Notifikasi push (lihat functions/push) =====
create extension if not exists pg_net;
create extension if not exists pg_cron;
create table if not exists public.push_langganan (
  endpoint text primary key,
  keluarga_id uuid not null references public.keluarga(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null, auth text not null,
  tagihan boolean not null default true, harian boolean not null default true,
  dibuat_pada timestamptz not null default now()
);
alter table public.push_langganan enable row level security;
create policy "push milik sendiri dibaca" on public.push_langganan for select to authenticated using (user_id = auth.uid());
create policy "push milik sendiri ditambah" on public.push_langganan for insert to authenticated with check (user_id = auth.uid() and keluarga_id = public.keluarga_saya());
create policy "push milik sendiri diubah" on public.push_langganan for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and keluarga_id = public.keluarga_saya());
create policy "push milik sendiri dihapus" on public.push_langganan for delete to authenticated using (user_id = auth.uid());
-- Kunci VAPID dibuat otomatis oleh fungsi push; tabel ini tertutup untuk klien.
create table if not exists public.push_kunci (
  id int primary key default 1 check (id = 1), publik text, privat text,
  cron_token text not null default encode(extensions.gen_random_bytes(24), 'hex')
);
alter table public.push_kunci enable row level security;
insert into public.push_kunci (id) values (1) on conflict do nothing;
create or replace function public.push_panggil(aksi text) returns void
language sql security definer set search_path = public, extensions as $$
  select net.http_post(url := '<SUPABASE_URL>/functions/v1/push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron',(select cron_token from public.push_kunci where id = 1)),
    body := jsonb_build_object('aksi', aksi), timeout_milliseconds := 30000);
$$;
revoke all on function public.push_panggil(text) from public, anon, authenticated;
-- 07.02 WIB: tagihan; 20.02 WIB: catatan harian
select cron.schedule('rumahkita-push-pagi', '2 0 * * *', $$select public.push_panggil('pagi')$$);
select cron.schedule('rumahkita-push-malam', '2 13 * * *', $$select public.push_panggil('malam')$$);

-- ===== Meta Pixel Purchase: sekali per keluarga, lintas browser =====
alter table public.keluarga add column if not exists pixel_purchase_pada timestamptz;
create or replace function public.klaim_pixel_purchase()
returns table(order_id text, jumlah int)
language plpgsql security definer set search_path = public as $$
declare k uuid := public.keluarga_saya();
begin
  if k is null then return; end if;
  update public.keluarga set pixel_purchase_pada = now()
   where id = k and lunas and pixel_purchase_pada is null
     and exists (select 1 from public.pesanan p where p.keluarga_id = k and p.jenis = 'lisensi' and p.status = 'lunas');
  if not found then return; end if;
  return query select p.order_id, p.jumlah from public.pesanan p
    where p.keluarga_id = k and p.jenis = 'lisensi' and p.status = 'lunas'
    order by p.diperbarui_pada desc nulls last limit 1;
end $$;
revoke all on function public.klaim_pixel_purchase() from public, anon;
grant execute on function public.klaim_pixel_purchase() to authenticated;


-- ---------------------------------------------------------------------
-- Peran Admin/Anggota dan link undangan (sama dengan migrasi 002)
-- ---------------------------------------------------------------------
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
    kode := kode_acak();
    exit when not exists (select 1 from keluarga where kode_undangan = kode);
  end loop;
  update keluarga set kode_undangan = kode where id = k;
  return kode;
end $$;

revoke all on function public.anggota_keluarga(), public.lihat_undangan(text), public.ubah_peran(uuid, text),
  public.keluarkan_anggota(uuid), public.buat_kode_baru() from public, anon;
grant execute on function public.anggota_keluarga(), public.lihat_undangan(text), public.ubah_peran(uuid, text),
  public.keluarkan_anggota(uuid), public.buat_kode_baru() to authenticated;

-- ---------------------------------------------------------------------
-- Pindah ke keluarga pasangan (migrasi 005): gabungkan catatan atau mulai baru.
-- Keluarga lama yang kosong dan belum dibayar dihapus, selain itu diarsipkan.
-- ---------------------------------------------------------------------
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

-- ===== Migrasi 006: log webhook Mayar dan referral keluarga (lihat migrasi/006_*) =====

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


-- ---------------------------------------------------------------------
-- Info umum: nisab zakat dan libur nasional (sama dengan migrasi 007)
-- ---------------------------------------------------------------------
create table if not exists public.info_umum (
  kunci        text primary key check (kunci in ('nisab_bulanan','libur')),
  nilai        jsonb not null,
  catatan      text,
  diubah_pada  timestamptz not null default now()
);
alter table public.info_umum enable row level security;
revoke all on public.info_umum from anon, authenticated;
grant select on public.info_umum to authenticated;
drop policy if exists info_umum_baca on public.info_umum;
create policy info_umum_baca on public.info_umum for select to authenticated using (true);
