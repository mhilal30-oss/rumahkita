// Notifikasi push Rumah Kita: kunci publik, simpan langganan, tes, dan kiriman terjadwal
// (pagi: tagihan, cicilan, catatan rutin, arisan, utang, agenda dan kontrol dokter, obat, dokumen; malam: catatan harian).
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

/** Tanggal ISO (WIB) n hari dari hari ini. */
const isoPlus = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const selisihHari = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);

/** Pengingat selain tagihan dan cicilan: berisi [sisaHari, teks] untuk hari ini (0) dan besok (1). Dokumen juga 7 hari sebelumnya. */
function pengingatLain(rows: { koleksi: string; isi: any }[], set: any, sudahRutin: Set<string>, t: ReturnType<typeof hariIni>) {
  const out: [number, string][] = [];
  const besok = isoPlus(t.iso, 1);
  const kena = (iso: string) => iso === t.iso ? 0 : iso === besok ? 1 : -1;
  for (const r of (set?.rutin ?? []) as any[]) {
    if (!r?.id || !r.amt) continue;
    const day = Math.min(Number(r.day) || 1, t.last), left = day - t.day;
    if ((left === 0 || left === 1) && !sudahRutin.has(r.id)) out.push([left, `catat ${r.name} ${rp(Number(r.amt))}`]);
  }
  for (const { koleksi, isi: x } of rows) {
    if (!x) continue;
    if (koleksi === "events" && x.date) {
      let tgl = "";
      for (const iso of [t.iso, besok]) {
        if (iso < x.date) continue;
        const ok = !x.rep ? iso === x.date
          : x.rep === "w" ? selisihHari(x.date, iso) % 7 === 0
          : x.rep === "m" ? iso.slice(8) === x.date.slice(8)
          : x.rep === "y" ? iso.slice(5) === x.date.slice(5) : false;
        if (ok) { tgl = iso; break; }
      }
      const k = tgl ? kena(tgl) : -1;
      if (k >= 0) out.push([k, (x.kind === "kontrol" ? "kontrol " : "") + x.title + (x.time ? " jam " + x.time : "")]);
    } else if (koleksi === "routine" && x.last && x.every) {
      const k = kena(isoPlus(x.last, Number(x.every)));
      if (k >= 0) out.push([k, (x.kind === "obat" ? "tebus obat " : "") + x.name]);
    } else if (koleksi === "debts" && x.due && !x.settled) {
      const k = kena(x.due);
      if (k >= 0) out.push([k, (x.dir === "owe" ? "bayar utang ke " : "tagih piutang dari ") + x.who + " " + rp(Number(x.amt))]);
    } else if (koleksi === "docs" && x.exp) {
      const sisa = selisihHari(t.iso, x.exp);
      if (sisa === 0 || sisa === 1) out.push([sisa, x.name + " habis berlaku"]);
      else if (sisa === 7) out.push([7, x.name + " habis berlaku 7 hari lagi"]);
    } else if (koleksi === "arisan" && x.start && !x.got && x.freq) {
      const n = Number(x.n) || 0, paid = (x.paid ?? []) as number[];
      for (const iso of [t.iso, besok]) {
        const d = selisihHari(x.start, iso);
        if (d < 0) continue;
        let ke = 0;
        if (x.freq === "w" && d % 7 === 0) ke = d / 7 + 1;
        else if (x.freq === "m" && iso.slice(8) === x.start.slice(8)) ke = (Number(iso.slice(0, 4)) - Number(x.start.slice(0, 4))) * 12 + Number(iso.slice(5, 7)) - Number(x.start.slice(5, 7)) + 1;
        if (ke >= 1 && ke <= n && !paid.includes(ke)) { out.push([kena(iso), `setor ${x.name} ${rp(Number(x.amt))}`]); break; }
      }
    }
  }
  return out;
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
      const { data: mentah } = await db.from("data").select("koleksi,isi").eq("keluarga_id", kid).in("koleksi", ["bills", "cicil", "events", "routine", "debts", "docs", "arisan"]);
      // Catatan di tempat sampah (isi._hapus) tidak diingatkan.
      const semua = (mentah ?? []).filter((r) => !r.isi?._hapus);
      const rows = semua.filter((r) => r.koleksi === "bills" || r.koleksi === "cicil");
      const hari: string[] = [], besok: string[] = [], nanti: string[] = [];
      for (const r of rows) {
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
      const adaTagihan = hari.length + besok.length > 0;
      // Pengingat lain. Catatan rutin yang sudah dicatat bulan ini tidak diingatkan.
      const { data: kel } = await db.from("keluarga").select("pengaturan").eq("id", kid).single();
      const set = kel?.pengaturan ?? {};
      const sudahRutin = new Set<string>();
      if ((set.rutin ?? []).length) {
        const { data: tx } = await db.from("data").select("isi").eq("keluarga_id", kid).eq("koleksi", "tx").eq("isi->>rutinKey", t.ym).is("isi->>_hapus", null);
        (tx ?? []).forEach((x: any) => x.isi?.rutin && sudahRutin.add(x.isi.rutin));
      }
      for (const [k, teks] of pengingatLain(semua, set, sudahRutin, t)) (k === 0 ? hari : k === 1 ? besok : nanti).push(teks);
      if (hari.length || besok.length || nanti.length) {
        const bagian = [hari.length ? "Hari ini: " + hari.join(", ") : "", besok.length ? "Besok: " + besok.join(", ") : "", nanti.length ? "Segera: " + nanti.join(", ") : ""].filter(Boolean);
        const title = adaTagihan && hari.length ? "Ada tagihan jatuh tempo hari ini" : adaTagihan ? "Tagihan jatuh tempo besok" : hari.length ? "Pengingat hari ini" : "Pengingat untuk besok";
        payload = { title, body: bagian.join(". ") + ".", url: adaTagihan ? "./#tagihan" : "./#beranda", tag: "pagi-" + t.iso };
      }
    } else {
      const { count } = await db.from("data").select("id", { count: "exact", head: true })
        .eq("keluarga_id", kid).eq("koleksi", "tx").eq("isi->>date", t.iso).is("isi->>_hapus", null);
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
