// Menyalin skema dan Edge Function dari server/supabase ke Supabase lokal tes,
// supaya yang diuji selalu persis kode produksi di repo. Hasil salinan tidak di-commit.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '..', '..', 'server', 'supabase');
const dst = path.join(here, 'supabase');

fs.rmSync(path.join(dst, 'migrations'), { recursive: true, force: true });
fs.rmSync(path.join(dst, 'functions'), { recursive: true, force: true });
fs.mkdirSync(path.join(dst, 'migrations'), { recursive: true });
fs.copyFileSync(path.join(src, 'schema.sql'), path.join(dst, 'migrations', '20260101000000_skema.sql'));
fs.cpSync(path.join(src, 'functions'), path.join(dst, 'functions'), { recursive: true });
console.log('Skema dan fungsi disalin ke', dst);
