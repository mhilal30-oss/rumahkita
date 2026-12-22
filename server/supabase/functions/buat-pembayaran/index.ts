// Membuat tagihan Mayar untuk aktivasi atau kuota asisten, dan mengecek pembayaran yang tertunda.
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
      // Bonus referral +50 kuota untuk keluarga pengundang. Hanya sekali per keluarga baru (dijaga di database).
      const { error: eb } = await db.rpc("beri_bonus_referral", { k: p.keluarga_id, o: p.order_id, n: 50 });
      if (eb) console.error("Bonus referral", eb.message);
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

const PRODUK = {
  lisensi: { harga: Number(Deno.env.get("HARGA_LISENSI") ?? 29000), nama: "Rumah Kita - satu keluarga" },
  kuota: { harga: Number(Deno.env.get("HARGA_KUOTA") ?? 15000), nama: "Rumah Kita - 100 pertanyaan asisten" },
} as const;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const r = await penggunaDanKeluarga(req);
    if (r.error) return r.error;
    const { db, user, keluarga: k } = r;
    const body = await req.json().catch(() => ({}));

    // Cek ulang pembayaran yang belum terkonfirmasi (tombol "Saya sudah bayar")
    if (body.aksi === "cek") {
      const { data: ps } = await db.from("pesanan").select("*").eq("keluarga_id", k.id).eq("status", "menunggu")
        .order("dibuat_pada", { ascending: false }).limit(5);
      let lunas = false;
      for (const p of ps ?? []) lunas = (await verifikasiPesanan(db, p)) || lunas;
      return json({ lunas });
    }

    const jenis = body.jenis;
    if (jenis !== "lisensi" && jenis !== "kuota") return json({ error: "Jenis pembelian tidak dikenal." }, 400);
    if (jenis === "lisensi" && k.lunas) return json({ error: "Rumah Kita sudah aktif untuk keluarga ini." }, 409);
    if (jenis === "kuota" && !k.lunas) return json({ error: "Aktifkan Rumah Kita dulu." }, 402);
    const hp = String(body.hp ?? "").replace(/[^\d+]/g, "");
    if (hp.replace(/\D/g, "").length < 9) return json({ error: "Isi nomor WhatsApp yang aktif untuk bukti pembayaran." }, 400);

    const p = PRODUK[jenis as keyof typeof PRODUK];
    const orderId = `RK-${jenis === "lisensi" ? "L" : "K"}-${Date.now()}-${k.id.slice(0, 8)}`;
    const appUrl = Deno.env.get("APP_URL") ?? "https://rumahkita.kriyakalastudio.com/";
    const res = await fetch(`${MAYAR}/payment/create`, {
      method: "POST",
      headers: mayarHeaders(),
      body: JSON.stringify({
        name: k.nama || (user.email ?? "Pembeli"),
        email: user.email,
        amount: p.harga,
        mobile: hp,
        redirectUrl: appUrl ? `${appUrl}?bayar=selesai` : undefined,
        description: `${p.nama} (${orderId})`,
        expiredAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      }),
    });
    const out = await res.json().catch(() => ({}));
    const d = Array.isArray(out.data) ? out.data[0] : out.data;
    if (!res.ok || !d?.link || !d?.id) {
      console.error("Mayar create", res.status, out);
      return json({ error: "Pembayaran belum bisa dibuat. Coba lagi sebentar." }, 502);
    }
    const { error: e1 } = await db.from("pesanan").insert({
      order_id: orderId, keluarga_id: k.id, jenis, jumlah: p.harga, ref_luar: d.id, email: user.email,
    });
    if (e1) throw e1;
    return json({ redirect_url: d.link, order_id: orderId });
  } catch (e) {
    console.error(e);
    return json({ error: "Terjadi kesalahan di server." }, 500);
  }
});
