// Menerima notifikasi pembayaran dari Midtrans, lalu mengaktifkan keluarga atau menambah kuota.
// Deploy TANPA verifikasi JWT (lihat supabase/config.toml), karena yang memanggil adalah server Midtrans.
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

async function sha512(s: string) {
  const buf = await crypto.subtle.digest("SHA-512", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  try {
    const n = await req.json();
    const key = Deno.env.get("MIDTRANS_SERVER_KEY")!;
    const sig = await sha512(`${n.order_id}${n.status_code}${n.gross_amount}${key}`);
    if (sig !== n.signature_key) return new Response("signature tidak cocok", { status: 403 });

    const db = admin();
    const { data: p } = await db.from("pesanan").select("*").eq("order_id", n.order_id).maybeSingle();
    if (!p) return new Response("pesanan tidak ditemukan", { status: 404 });

    const st = n.transaction_status;
    const lunas = st === "settlement" || (st === "capture" && n.fraud_status === "accept");
    const gagal = ["expire", "cancel", "deny", "failure"].includes(st);

    if (lunas && p.status !== "lunas") {
      if (Math.round(Number(n.gross_amount)) !== p.jumlah) {
        console.error("Nominal tidak cocok", n.order_id, n.gross_amount, p.jumlah);
        return new Response("nominal tidak cocok", { status: 400 });
      }
      await db.from("pesanan").update({ status: "lunas", diperbarui_pada: new Date().toISOString() })
        .eq("order_id", p.order_id);
      if (p.jenis === "lisensi") {
        await db.from("keluarga").update({ lunas: true, lunas_pada: new Date().toISOString() })
          .eq("id", p.keluarga_id);
      } else {
        await db.rpc("tambah_kuota_ai", { k: p.keluarga_id, n: 100 });
      }
    } else if (gagal && p.status === "menunggu") {
      await db.from("pesanan").update({ status: "gagal", diperbarui_pada: new Date().toISOString() })
        .eq("order_id", p.order_id);
    }
    return new Response("ok");
  } catch (e) {
    console.error(e);
    return new Response("error", { status: 500 });
  }
});
