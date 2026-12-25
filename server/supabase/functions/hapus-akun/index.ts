// Hak penghapusan data (UU PDP): hapus akun sendiri, atau hapus keluarga beserta semua datanya.
// Semua pengecekan peran dilakukan di sini, bukan di aplikasi.
//
// POST { aksi: "akun", konfirmasi: "HAPUS" }
//   - Anggota biasa: hanya akunnya yang dihapus; catatan keluarga tetap ada.
//   - Pemilik dengan anggota lain: peran pemilik pindah ke anggota yang paling lama bergabung.
//   - Anggota terakhir: keluarganya ikut dihapus.
//   - Keluarga lama yang diarsipkan saat akun ini pindah ke keluarga pasangan ikut dihapus.
// POST { aksi: "catatan", konfirmasi: "<nama keluarga>" }
//   - Hanya pemilik. Semua catatan keluarga dihapus. Keluarga, anggota, pengaturan,
//     status lunas, kuota asisten, dan riwayat pesanan tetap. Untuk mulai dari nol tanpa bayar lagi.
// POST { aksi: "keluarga", konfirmasi: "<nama keluarga>" }
//   - Hanya pemilik. Keluarga, catatan, anggota, pemakaian asisten, dan langganan
//     notifikasi dihapus. Akun para anggota tetap ada tanpa keluarga.
// Pada kedua kasus, riwayat pesanan disimpan tanpa email (lihat migrasi 001).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const admin = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

/** Hapus semua foto struk keluarga ini di bucket "struk" (migrasi 010). Bucket belum ada: tidak ada yang dihapus. */
async function hapusFoto(db: SupabaseClient, id: string) {
  const st = db.storage.from("struk");
  for (let i = 0; i < 20; i++) {
    const { data, error } = await st.list(id, { limit: 100 });
    if (error) {
      if (/not found/i.test(error.message ?? "")) return;
      throw error;
    }
    if (!data || !data.length) return;
    const r = await st.remove(data.map((f: { name: string }) => `${id}/${f.name}`));
    if (r.error) throw r.error;
  }
}

/** Kosongkan email di pesanan, hapus foto struk, lalu hapus keluarga. Tabel lain ikut terhapus lewat on delete cascade. */
async function hapusKeluarga(db: SupabaseClient, id: string) {
  await hapusFoto(db, id);
  const p = await db.from("pesanan").update({ email: null }).eq("keluarga_id", id);
  if (p.error) throw p.error;
  const k = await db.from("keluarga").delete().eq("id", id);
  if (k.error) throw k.error;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Metode tidak didukung." }, 405);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Silakan masuk dulu." }, 401);
  const db = admin();
  const { data: u, error: ue } = await db.auth.getUser(token);
  if (ue || !u?.user) return json({ error: "Sesi berakhir. Silakan masuk lagi." }, 401);
  const me = u.user.id;

  const body = await req.json().catch(() => ({}));
  const aksi = String(body?.aksi ?? "");
  const konfirmasi = String(body?.konfirmasi ?? "").trim();

  const { data: m } = await db.from("anggota").select("keluarga_id, peran").eq("user_id", me).maybeSingle();

  try {
    if (aksi === "catatan") {
      if (!m) return json({ error: "Akun ini belum tergabung dalam keluarga." }, 403);
      if (m.peran !== "pemilik") return json({ error: "Hanya pemilik keluarga yang bisa mengosongkan catatan." }, 403);
      const { data: k } = await db.from("keluarga").select("nama").eq("id", m.keluarga_id).single();
      if (!k || konfirmasi !== String(k.nama).trim()) return json({ error: "Nama keluarga tidak cocok." }, 400);
      const d = await db.from("data").delete().eq("keluarga_id", m.keluarga_id);
      if (d.error) throw d.error;
      await hapusFoto(db, m.keluarga_id);
      return json({ ok: true });
    }

    if (aksi === "keluarga") {
      if (!m) return json({ error: "Akun ini belum tergabung dalam keluarga." }, 403);
      if (m.peran !== "pemilik") return json({ error: "Hanya pemilik keluarga yang bisa menghapus keluarga." }, 403);
      const { data: k } = await db.from("keluarga").select("nama").eq("id", m.keluarga_id).single();
      if (!k || konfirmasi !== String(k.nama).trim()) return json({ error: "Nama keluarga tidak cocok." }, 400);
      await hapusKeluarga(db, m.keluarga_id);
      return json({ ok: true });
    }

    if (aksi === "akun") {
      if (konfirmasi !== "HAPUS") return json({ error: "Ketik HAPUS untuk konfirmasi." }, 400);
      if (m) {
        const { data: lain, error: le } = await db.from("anggota").select("user_id")
          .eq("keluarga_id", m.keluarga_id).neq("user_id", me).order("bergabung_pada", { ascending: true });
        if (le) throw le;
        if (!lain || !lain.length) {
          await hapusKeluarga(db, m.keluarga_id);
        } else if (m.peran === "pemilik") {
          const up = await db.from("anggota").update({ peran: "pemilik" })
            .eq("keluarga_id", m.keluarga_id).eq("user_id", lain[0].user_id);
          if (up.error) throw up.error;
        }
      }
      // Keluarga lama yang diarsipkan saat akun ini pindah ke keluarga pasangan (migrasi 005).
      const { data: arsip, error: ae } = await db.from("keluarga").select("id").eq("diarsipkan_oleh", me);
      if (ae) throw ae;
      for (const a of arsip ?? []) await hapusKeluarga(db, a.id);
      // Baris anggota dan langganan notifikasi ikut terhapus (on delete cascade).
      const d = await db.auth.admin.deleteUser(me);
      if (d.error) throw d.error;
      return json({ ok: true });
    }

    return json({ error: "Aksi tidak dikenal." }, 400);
  } catch (e) {
    console.error("hapus-akun", aksi, e);
    return json({ error: "Penghapusan gagal. Coba lagi, atau hubungi kami lewat WhatsApp." }, 500);
  }
});
