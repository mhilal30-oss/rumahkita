// Notifikasi push Rumah Kita: kunci publik, simpan langganan, tes, dan kiriman terjadwal (pagi: tagihan, malam: catatan harian).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const admin = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const rp = (n: number) => "Rp" + Math.round(n || 0).toLocaleString("id-ID");

/** Kunci VAPID dibuat sekali lalu disimpan di tabel tertutup. */
async function kunci(db: SupabaseClient) {
  const { data } = await db.from("push_kunci").select("*").eq("id", 1).single();
  if (data?.publik && data?.privat) return data;
  const k = webpush.generateVAPIDKeys();
  const { data: up } = await db.from("push_kunci").update({ publik: k.publicKey, privat: k.privateKey }).eq("id", 1).is("publik", null).select("*");
  if (up && up.length) return up[0];
  return (await db.from("push_kunci").select("*").eq("id", 1).single()).data;
}

async function kirim(db: SupabaseClient, sub: Record<string, any>, payload: Record<string, unknown>) {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: 6 * 3600 },
    );
    return true;
  } catch (e: any) {
    if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("push_langganan").delete().eq("endpoint", sub.endpoint);
    else console.error("push", e?.statusCode, e?.body ?? e);
    return false;
  }
}

/** Tanggal hari ini di WIB. */
function hariIni() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  const y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  const ym = `${y}-${String(m + 1).padStart(2, "0")}`;
  return { ym, iso: `${ym}-${String(day).padStart(2, "0")}`, day, last: new Date(Date.UTC(y, m + 1, 0)).getUTCDate() };
}

async function keluargaAktif(db: SupabaseClient, ids: string[]) {
  const { data } = await db.from("keluarga").select("id,lunas,trial_sampai").in("id", ids);
  const now = Date.now();
  return new Set((data ?? []).filter((k) => k.lunas || (k.trial_sampai && new Date(k.trial_sampai).getTime() > now)).map((k) => k.id));
}

async function jadwal(db: SupabaseClient, waktu: "pagi" | "malam") {
  const kolom = waktu === "pagi" ? "tagihan" : "harian";
  const { data: subs } = await db.from("push_langganan").select("*").eq(kolom, true);
  if (!subs?.length) return { terkirim: 0 };
  const per = new Map<string, any[]>();
  subs.forEach((s) => per.set(s.keluarga_id, [...(per.get(s.keluarga_id) ?? []), s]));
  const aktif = await keluargaAktif(db, [...per.keys()]);
  const t = hariIni();
  let n = 0;
  for (const [kid, ss] of per) {
    if (!aktif.has(kid)) continue;
    let payload: Record<string, unknown> | null = null;
    if (waktu === "pagi") {
      const { data: rows } = await db.from("data").select("koleksi,isi").eq("keluarga_id", kid).in("koleksi", ["bills", "cicil"]);
      const hari: string[] = [], besok: string[] = [];
      for (const r of rows ?? []) {
        const b = r.isi ?? {};
        const day = Number(b.day);
        if (!day) continue;
        const paid = r.koleksi === "bills" ? (b.paid ?? []).includes(t.ym) : (b.paidM ?? []).includes(t.ym);
        if (paid) continue;
        if (r.koleksi === "cicil" && Number(b.done) >= Number(b.tenor || 1)) continue;
        const left = Math.min(day, t.last) - t.day;
        const teks = `${b.name} ${rp(Number(b.amt))}`;
        if (left === 0) hari.push(teks); else if (left === 1) besok.push(teks);
      }
      if (hari.length || besok.length) {
        const bagian = [hari.length ? "Hari ini: " + hari.join(", ") : "", besok.length ? "Besok: " + besok.join(", ") : ""].filter(Boolean);
        payload = { title: hari.length ? "Ada tagihan jatuh tempo hari ini" : "Tagihan jatuh tempo besok", body: bagian.join(". ") + ".", url: "./#tagihan", tag: "tagihan-" + t.iso };
      }
    } else {
      const { count } = await db.from("data").select("id", { count: "exact", head: true })
        .eq("keluarga_id", kid).eq("koleksi", "tx").eq("isi->>date", t.iso);
      if (!count) payload = { title: "Belum ada catatan hari ini", body: "Ada pengeluaran hari ini? Catat sekarang selagi ingat, cukup bilang “bensin 50 ribu”.", url: "./#uang/catat", tag: "harian-" + t.iso };
    }
    if (!payload) continue;
    for (const s of ss) if (await kirim(db, s, payload)) n++;
  }
  return { terkirim: n };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const db = admin();
    const body = await req.json().catch(() => ({}));
    const k = await kunci(db);
    webpush.setVapidDetails("mailto:rumahkita@kriyakalastudio.com", k.publik, k.privat);

    if (body.aksi === "kunci") return json({ publik: k.publik });

    // Kiriman terjadwal dari pg_cron, dicek dengan token di tabel tertutup
    if (body.aksi === "pagi" || body.aksi === "malam") {
      if (!req.headers.get("x-cron") || req.headers.get("x-cron") !== k.cron_token) return json({ error: "Tidak diizinkan." }, 401);
      return json(await jadwal(db, body.aksi));
    }

    // Aksi pengguna: perlu login
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = token ? await db.auth.getUser(token) : { data: null };
    if (!u?.user) return json({ error: "Silakan masuk dulu." }, 401);

    if (body.aksi === "tes") {
      const { data: subs } = await db.from("push_langganan").select("*").eq("user_id", u.user.id);
      let n = 0;
      for (const s of subs ?? []) if (await kirim(db, s, { title: "Pengingat Rumah Kita aktif", body: "Seperti inilah pengingat tagihan dan catatan harian akan muncul.", url: "./#beranda", tag: "tes" })) n++;
      return json({ terkirim: n });
    }
    return json({ error: "Aksi tidak dikenal." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Terjadi kesalahan di server." }, 500);
  }
});
