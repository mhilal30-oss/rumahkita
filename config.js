// Alamat dan kunci publik Supabase (aman untuk publik; data dijaga aturan RLS di database)
window.RUMAHKITA_CONFIG = {
  supabaseUrl: 'https://tgirrgzvvqwjdtnadrgw.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRnaXJyZ3p2dnF3amR0bmFkcmd3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjU4NzUsImV4cCI6MjExMjA0MTg3NX0.A4-YznuVkSVuPlEL2ig_WLH5fSpTyUeUIcX4JdZQCUA',
  // Harga lisensi. Harus sama dengan secret HARGA_LISENSI di Supabase:
  // 39000 sampai 31 Januari 2027 (harga perintis), 49000 mulai 1 Februari 2027 pukul 00.00 WIB.
  harga: Date.now() < Date.parse('2027-02-01T00:00:00+07:00') ? 'Rp39.000' : 'Rp49.000',
  hargaPerintis: Date.now() < Date.parse('2027-02-01T00:00:00+07:00'),
  metaPixel: '4666768523534782',  // isi dengan Pixel ID dari Meta Events Manager, contoh '1234567890123456'
  google: false   // ubah ke true setelah login Google disetel di Supabase
};
