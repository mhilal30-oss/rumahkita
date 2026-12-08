-- =====================================================================
-- Migrasi 001: riwayat pembayaran tetap tersimpan saat keluarga dihapus
-- Jalankan SEKALI di Supabase: SQL Editor > New query > tempel > Run.
-- Rollback: 001_simpan_riwayat_pembayaran_rollback.sql
--
-- Sebelumnya, menghapus keluarga ikut menghapus baris pesanan. Catatan transaksi
-- perlu disimpan untuk keperluan pajak, jadi kini baris pesanan tetap ada dengan
-- keluarga_id kosong. Email di pesanan dikosongkan oleh fungsi hapus-akun sebelum
-- keluarga dihapus, sehingga yang tersisa hanya nomor pesanan, jenis, jumlah,
-- status, ref Mayar, dan tanggal.
-- =====================================================================
begin;

alter table public.pesanan alter column keluarga_id drop not null;

do $$
declare c text;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.pesanan'::regclass and con.contype = 'f'
      and con.confrelid = 'public.keluarga'::regclass
  loop
    execute format('alter table public.pesanan drop constraint %I', c);
  end loop;
end $$;

alter table public.pesanan
  add constraint pesanan_keluarga_id_fkey foreign key (keluarga_id)
  references public.keluarga(id) on delete set null;

commit;
