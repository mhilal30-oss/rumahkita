// Webhook Mayar (payment.received). Mayar tidak menandatangani webhook, jadi:
// 1) alamat webhook WAJIB memakai ?token=<MAYAR_WEBHOOK_TOKEN>; tanpa itu dibalas 401, dan
// 2) setiap pembayaran tetap dicek ulang langsung ke API Mayar (status "paid" dan nominal sama) sebelum diaktifkan.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";

const admin = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

// ---- Verifikasi pembayaran ke Mayar (dipakai mayar-notifikasi dan buat-pembayaran) ----
const MAYAR_HL = (Deno.env.get("MAYAR_API_BASE") ?? "https://api.mayar.id/hl/v1").replace(/\/v1\/?$/, "").replace(/\/$/, "");
const mayarHeaders = () => ({ Authorization: `Bearer ${Deno.env.get("MAYAR_API_KEY")}`, "Content-Type": "application/json" });

/** Lunas hanya bila Mayar menyatakan link "paid", atau ada transaksi berstatus "paid", dan nominalnya sama persis.
 *  Status "closed" berarti link ditutup/kedaluwarsa, BUKAN dibayar. */
async function dibayarDiMayar(p: Record<string, any>): Promise<boolean> {
  const res = await fetch(`${MAYAR_HL}/v1/payment/${encodeURIComponent(p.ref_luar)}`, { headers: mayarHeaders() });
  if (!res.ok) { console.error("Mayar detail", res.status, await res.text()); return false; }
  const out = await res.json();
  const d = Array.isArray(out.data) ? out.data[0] : out.data;
  if (!d) return false;
  if (Number(d.amount) !== Number(p.jumlah)) { console.error("Nominal link tidak cocok", p.order_id, d.amount, p.jumlah); return false; }
  if (String(d.status ?? "").toLowerCase() === "paid") return true;
  for (const t of Array.isArray(d.transactions) ? d.transactions : []) {
    if (!t?.id) continue;
    const r = await fetch(`${MAYAR_HL}/v2/transactions/${encodeURIComponent(t.id)}`, { headers: mayarHeaders() });
    if (!r.ok) continue;
    const o = await r.json().catch(() => ({}));
    const x = Array.isArray(o.data) ? o.data[0] : o.data;
    if (String(x?.status ?? "").toLowerCase() === "paid" && Number(x?.amount) === Number(p.jumlah)) return true;
  }
  console.log("Belum dibayar", p.order_id, d.status);
  return false;
}

/** Cek satu pesanan ke Mayar; tandai lunas sekali saja (idempoten). Mengembalikan true bila lunas. */
async function verifikasiPesanan(db: SupabaseClient, p: Record<string, any>): Promise<boolean> {
  if (!p?.ref_luar) return false;
  if (p.status === "lunas") return true;
  if (!(await dibayarDiMayar(p))) return false;
  const { data: up } = await db.from("pesanan")
    .update({ status: "lunas", diperbarui_pada: new Date().toISOString() })
    .eq("order_id", p.order_id).neq("status", "lunas").select("order_id");
  if (up && up.length) {
    if (p.jenis === "lisensi") {
      await db.from("keluarga").update({ lunas: true, lunas_pada: new Date().toISOString() }).eq("id", p.keluarga_id);
      await kirimCapi(p).catch((e) => console.error("CAPI", e));
    } else {
      await db.rpc("tambah_kuota_ai", { k: p.keluarga_id, n: 100 });
    }
  }
  return true;
}

/** Meta Conversions API: event Purchase dari server. Jalan hanya bila META_CAPI_TOKEN diisi.
 *  event_id = order_id, sama dengan event di browser, supaya Meta menghitungnya sekali. */
async function kirimCapi(p: Record<string, any>) {
  const token = Deno.env.get("META_CAPI_TOKEN"), pixel = Deno.env.get("META_PIXEL_ID") ?? "4666768523534782";
  if (!token) return;
  const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.trim().toLowerCase())))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const body = {
    data: [{
      event_name: "Purchase", event_time: Math.floor(Date.now() / 1000), event_id: p.order_id, action_source: "website",
      event_source_url: Deno.env.get("APP_URL") ?? "https://rumahkita.kriyakalastudio.com/",
      user_data: p.email ? { em: [await sha(String(p.email))] } : {},
      custom_data: { currency: "IDR", value: Number(p.jumlah), content_name: "Rumah Kita" },
    }],
  };
  const r = await fetch(`https://graph.facebook.com/v21.0/${pixel}/events?access_token=${encodeURIComponent(token)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) console.error("CAPI", r.status, await r.text());
}
// ---- selesai verifikasi ----

/** Bandingkan dua teks dalam waktu tetap. */
function samaPersis(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let beda = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) beda |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return beda === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  // Wajib: token rahasia di alamat webhook (?token=...) atau header x-webhook-token.
  // Tanpa MAYAR_WEBHOOK_TOKEN di secrets, semua request ditolak (gagal tertutup).
  const rahasia = Deno.env.get("MAYAR_WEBHOOK_TOKEN") ?? "";
  const token = new URL(req.url).searchParams.get("token") ?? req.headers.get("x-webhook-token") ?? "";
  if (!rahasia || !token || !samaPersis(token, rahasia)) {
    return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { "Content-Type": "application/json" } });
  }
  try {
    const n = await req.json().catch(() => ({}));
    const d = n?.data ?? {};
    const email = String(d.customerEmail ?? "").toLowerCase();
    const amount = Math.round(Number(d.amount) || 0);
    // Sapuan hanya untuk request sah, dan tetap dipersempit ke email/nominal dari webhook bila ada.
    const db = admin();
    let q = db.from("pesanan").select("*").eq("status", "menunggu")
      .gte("dibuat_pada", new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString())
      .order("dibuat_pada", { ascending: false }).limit(20);
    if (email) q = q.ilike("email", email);
    if (amount) q = q.eq("jumlah", amount);
    const { data: ps } = await q;
    let jumlah = 0;
    for (const p of ps ?? []) if (await verifikasiPesanan(db, p)) jumlah++;
    return new Response(JSON.stringify({ ok: true, diaktifkan: jumlah }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response("error", { status: 500 });
  }
});
