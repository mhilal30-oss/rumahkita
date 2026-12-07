# Rumah Kita: catatan untuk agen

PWA keuangan dan agenda keluarga. Frontend satu file `index.html` tanpa build, di GitHub Pages (branch `main`); backend Supabase (`server/supabase`). Setiap rilis wajib menaikkan nama cache di `sw.js` dan `APPV` di `index.html`.

- Tidak ada rahasia di frontend atau repo; hanya anon key di `config.js`.
- Status lunas dan kuota hanya diubah server setelah verifikasi ke Mayar.
- Teks UI bahasa Indonesia sehari-hari tanpa emoji atau slogan kosong; setiap teks baru wajib punya terjemahan Inggris.
- Setiap perubahan tampilan diuji di lebar 390px dan 1366px tanpa scroll horizontal.
- Jangan ubah record DNS apa pun.

<!-- antislop:start -->
## antislop
For UI, copy, people, mobile layout, code comments, or a pixel clone from a reference, read `DESIGN.md` for direction, then `antislop/antislop.md` (core), then the skill for the task:
- UI / visual: `antislop/skills/antislop-ui/SKILL.md`
- Copy & text: `antislop/skills/antislop-copywriting/SKILL.md`
- People: `antislop/skills/antislop-human/SKILL.md`
- Mobile / responsive: `antislop/skills/antislop-layoutmobile/SKILL.md`
- Code comments: `antislop/skills/antislop-code/SKILL.md`
- Pixel clone or measured design spec: `antislop/skills/antislop-pixel/SKILL.md`
Before starting UI, web, copy, or code comment work, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice. For a task with no UI, copy, interface, or comment surface, do not load or apply antislop and do not ask the mode question.
Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select antislop's mode.
If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
To update antislop later: download `antislop.md` again from https://github.com/miqdadbadjuber/anti-slop (release 4.1.0 is installed here, see `antislop/VERSION`).
Audit reports live in `anti-slop/audit-NNN-YYYY-MM-DD.md`.
<!-- antislop:end -->
