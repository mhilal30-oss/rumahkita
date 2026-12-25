-- Rollback migrasi 010: mencabut akses ke bucket "struk".
-- Setelah ini tidak ada yang bisa melihat, mengunggah, atau menghapus foto struk lewat aplikasi.
-- Foto yang sudah ada TIDAK dihapus oleh skrip ini (Supabase melarang hapus langsung lewat SQL).
-- Untuk menghapus foto dan bucket-nya: Storage > struk > pilih semua > Delete, lalu Delete bucket.
begin;
drop policy if exists "struk: lihat foto keluarga" on storage.objects;
drop policy if exists "struk: unggah foto keluarga" on storage.objects;
drop policy if exists "struk: hapus foto keluarga" on storage.objects;
drop function if exists public.jumlah_foto_struk(uuid);
update storage.buckets set public = false where id = 'struk';
commit;
