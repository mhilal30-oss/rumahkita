// Helper bersama tes yang berjalan terhadap Supabase LOKAL (Docker), bukan produksi.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
const WORKDIR = path.dirname(fileURLToPath(import.meta.url));

export function envLokal() {
  const out = execSync('npx supabase status -o env --workdir .', { cwd: WORKDIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const env = Object.fromEntries(out.split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
  const url = env.API_URL;
  if (!url || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error('Supabase lokal belum jalan (npm run supabase:mulai). Tes ini tidak boleh memakai server produksi.');
  return { url, anon: env.ANON_KEY || env.PUBLISHABLE_KEY, service: env.SERVICE_ROLE_KEY || env.SECRET_KEY };
}

export const E = envLokal();
export const opsi = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(E.url, E.service, opsi);
export const anon = createClient(E.url, E.anon, opsi);
export const SANDI = 'sandi-tes-' + Math.random().toString(36).slice(2);
export const akhiran = Date.now().toString(36);

export async function akun(nama) {
  const email = `${nama}-${akhiran}@contoh.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: SANDI, email_confirm: true });
  assert.ifError(error);
  const c = createClient(E.url, E.anon, opsi);
  const { data: s, error: e2 } = await c.auth.signInWithPassword({ email, password: SANDI });
  assert.ifError(e2);
  return { id: data.user.id, email, c, token: s.session.access_token };
}


export const fungsi = (nama, { token, body, query = '', headers = {} } = {}) => fetch(`${E.url}/functions/v1/${nama}${query}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', apikey: E.anon, ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers },
  body: JSON.stringify(body || {}),
});
