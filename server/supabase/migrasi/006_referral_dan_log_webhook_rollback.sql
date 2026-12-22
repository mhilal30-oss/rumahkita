-- =====================================================================
-- Rollback migrasi 006: hapus log webhook, catatan referral, dan kode referral.
-- Bonus kuota yang sudah diberikan TETAP ada di kuota_ai_tambahan pengundang.
-- Jalankan juga Edge Function mayar-notifikasi, buat-pembayaran, dan asisten
-- versi sebelum migrasi 006, karena versi baru memakai tabel dan fungsi di bawah.
-- =====================================================================
begin;

drop function if exists public.cek_jeda_ai(uuid, int);
drop table if exists public.jeda_ai;

drop function if exists public.ringkasan_referral_saya();
drop function if exists public.beri_bonus_referral(uuid, text, int);
drop function if exists public.pakai_kode_referral(text);
drop function if exists public.kode_referral_saya();
drop function if exists public.kode_referral_acak();
drop table if exists public.referral;
alter table public.keluarga drop column if exists kode_referral;
drop table if exists public.payment_webhook_logs;

commit;
