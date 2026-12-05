// Menerima webhook Mayar (payment.received). Mayar tidak menandatangani webhook, jadi:
// 1) (opsional) alamat webhook memakai ?token=<MAYAR_WEBHOOK_TOKEN>, dan
// 2) setiap pembayaran dicek ulang langsung ke API Mayar sebelum keluarga diaktifkan.
// Deploy TANPA verifikasi JWT.
// Bantuan bersama untuk semua Edge Function Rumah Kita
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const admin = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

/** Mengembalikan user yang login dan keluarganya, atau Response error. */
async function penggunaDanKeluarga(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return { error: json({ error: "Silakan masuk dulu." }, 401) };
  const db = admin();
  const { data: u, error } = await db.auth.getUser(token);
  if (error || !u?.user) return { error: json({ error: "Sesi berakhir. Silakan masuk lagi." }, 401) };
  const { data: m } = await db.from("anggota").select("keluarga_id").eq("user_id", u.user.id).maybeSingle();
  if (!m) return { error: json({ error: "Akun ini belum tergabung dalam keluarga." }, 403) };
  const { data: k } = await db.from("keluarga").select("*").eq("id", m.keluarga_id).single();
  return { db, user: u.user, keluarga: k };
}
// ---- selesai bagian bantuan ----

// ---- Mayar ----
const MAYAR = (Deno.env.get("MAYAR_API_BASE") ?? "https://api.mayar.id/hl/v1").replace(/\/$/, "");
const mayarHeaders = () => ({
  Authorization: `Bearer ${Deno.env.get("MAYAR_API_KEY")}`,
  "Content-Type": "application/json",
});
const SUDAH_BAYAR = ["paid", "closed", "settled", "settlement", "success", "completed"];

/** Cek status satu pesanan langsung ke Mayar; aktifkan bila sudah dibayar. Mengembalikan true bila lunas. */
async function verifikasiPesanan(db: SupabaseClient, p: Record<string, any>): Promise<boolean> {
  if (!p?.ref_luar) return false;
  if (p.status === "lunas") return true;
  const res = await fetch(`${MAYAR}/payment/${encodeURIComponent(p.ref_luar)}`, { headers: mayarHeaders() });
  if (!res.ok) { console.error("Mayar detail", res.status, await res.text()); return false; }
  const out = await res.json();
  const d = Array.isArray(out.data) ? out.data[0] : out.data;
  const st = String(d?.status ?? "").toLowerCase();
  if (!SUDAH_BAYAR.includes(st)) return false;
  if (Number(d?.amount) && Number(d.amount) !== p.jumlah) {
    console.error("Nominal tidak cocok", p.order_id, d.amount, p.jumlah);
    return false;
  }
  // Tandai lunas hanya sekali (idempoten)
  const { data: up } = await db.from("pesanan")
    .update({ status: "lunas", diperbarui_pada: new Date().toISOString() })
    .eq("order_id", p.order_id).neq("status", "lunas").select("order_id");
  if (up && up.length) {
    if (p.jenis === "lisensi") {
      await db.from("keluarga").update({ lunas: true, lunas_pada: new Date().toISOString() }).eq("id", p.keluarga_id);
    } else {
      await db.rpc("tambah_kuota_ai", { k: p.keluarga_id, n: 100 });
    }
  }
  return true;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  try {
    const token = new URL(req.url).searchParams.get("token") ?? "";
    const rahasia = Deno.env.get("MAYAR_WEBHOOK_TOKEN") ?? "";
    // Token opsional: bila MAYAR_WEBHOOK_TOKEN diisi, alamat webhook wajib memakainya.
    // Pengaman utama tetap: setiap pembayaran dicek ulang ke API Mayar.
    if (rahasia && token !== rahasia) return new Response("token tidak cocok", { status: 403 });

    const n = await req.json().catch(() => ({}));
    const d = n?.data ?? {};
    const email = String(d.customerEmail ?? "").toLowerCase();
    const db = admin();

    // Cari pesanan yang masih menunggu: utamakan yang cocok email & nominal, lalu verifikasi ke Mayar
    let q = db.from("pesanan").select("*").eq("status", "menunggu")
      .gte("dibuat_pada", new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString())
      .order("dibuat_pada", { ascending: false }).limit(20);
    if (email) q = q.ilike("email", email);
    if (Number(d.amount)) q = q.eq("jumlah", Math.round(Number(d.amount)));
    const { data: ps } = await q;
    let n2 = 0;
    for (const p of ps ?? []) if (await verifikasiPesanan(db, p)) n2++;
    return new Response(JSON.stringify({ ok: true, diaktifkan: n2 }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response("error", { status: 500 });
  }
});
