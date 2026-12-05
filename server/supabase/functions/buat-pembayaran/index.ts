// Membuat transaksi Midtrans Snap (QRIS) untuk aktivasi atau kuota asisten tambahan.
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

const PRODUK = {
  lisensi: { harga: Number(Deno.env.get("HARGA_LISENSI") ?? 99000), nama: "Rumah Kita - satu keluarga" },
  kuota: { harga: Number(Deno.env.get("HARGA_KUOTA") ?? 15000), nama: "Rumah Kita - 100 pertanyaan asisten" },
} as const;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const r = await penggunaDanKeluarga(req);
    if (r.error) return r.error;
    const { db, user, keluarga: k } = r;

    const { jenis } = await req.json().catch(() => ({}));
    if (jenis !== "lisensi" && jenis !== "kuota") return json({ error: "Jenis pembelian tidak dikenal." }, 400);
    if (jenis === "lisensi" && k.lunas) return json({ error: "Rumah Kita sudah aktif untuk keluarga ini." }, 409);
    if (jenis === "kuota" && !k.lunas) return json({ error: "Aktifkan Rumah Kita dulu." }, 402);

    const p = PRODUK[jenis as keyof typeof PRODUK];
    const orderId = `RK-${jenis === "lisensi" ? "L" : "K"}-${Date.now()}-${k.id.slice(0, 8)}`;
    const { error: e1 } = await db.from("pesanan").insert({
      order_id: orderId, keluarga_id: k.id, jenis, jumlah: p.harga,
    });
    if (e1) throw e1;

    const prod = Deno.env.get("MIDTRANS_PRODUCTION") === "true";
    const url = prod
      ? "https://app.midtrans.com/snap/v1/transactions"
      : "https://app.sandbox.midtrans.com/snap/v1/transactions";
    const appUrl = Deno.env.get("APP_URL") ?? "";
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: "Basic " + btoa(Deno.env.get("MIDTRANS_SERVER_KEY")! + ":"),
      },
      body: JSON.stringify({
        transaction_details: { order_id: orderId, gross_amount: p.harga },
        item_details: [{ id: jenis, price: p.harga, quantity: 1, name: p.nama }],
        customer_details: { email: user.email },
        enabled_payments: ["other_qris"],
        callbacks: appUrl ? { finish: `${appUrl}?bayar=selesai` } : undefined,
      }),
    });
    const out = await res.json();
    if (!res.ok || !out.redirect_url) {
      console.error("Midtrans", res.status, out);
      return json({ error: "Pembayaran belum bisa dibuat. Coba lagi sebentar." }, 502);
    }
    return json({ redirect_url: out.redirect_url, order_id: orderId });
  } catch (e) {
    console.error(e);
    return json({ error: "Terjadi kesalahan di server." }, 500);
  }
});
