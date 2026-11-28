# Mini Guestbook — Cloudflare Workers

Aplikasi web + API serverless sederhana untuk tugas magang: berjalan di atas **Cloudflare Workers** dengan frontend statis (`./public`) dan backend API TypeScript (`src/index.ts`), siap dihubungkan langsung ke **GitHub** untuk auto-deploy.

---

## Struktur Proyek

```
cf-workers-guestbook/
├── src/index.ts         # Worker serverless (routing /api/notes & /api/health + fallback ASSETS)
├── public/              # Frontend HTML/CSS/JS statis (diserve dari Edge Cache)
├── wrangler.jsonc       # Konfigurasi Cloudflare Workers + Static Assets
├── package.json         # Script dev, deploy, dan typecheck
├── SERVERLESS.md        # Penjelasan teknologi inti serverless (untuk laporan/presentasi)
└── README.md            # Panduan setup & deploy lewat GitHub
```

---

## Jalankan di Lokal

```bash
npm install
npm run typecheck
npm run dev
```

Lalu buka URL lokal yang ditampilkan Wrangler (biasanya `http://127.0.0.1:8787`).

---

## Cara Hubungkan ke GitHub & Deploy ke Cloudflare Workers

### 1. Push folder ini ke repository GitHub baru
```bash
git init
git add .
git commit -m "feat: initial cloudflare workers mini guestbook"
git branch -M main
git remote add origin https://github.com/Cahya815/<nama-repo>.git
git push -u origin main
```

### 2. Hubungkan di Dashboard Cloudflare (Workers Builds)
1. Buka **Cloudflare Dashboard** → **Compute (Workers)** → **Workers & Pages** → **Create**.
2. Pilih **Import a repository** (hubungkan akun GitHub kamu).
3. Pilih repository `<nama-repo>` yang baru kamu push.
4. Konfigurasi build:
   - **Build command:** `npm run typecheck` (atau kosongkan jika tidak perlu)
   - **Deploy command:** `npx wrangler deploy`
5. Klik **Save and Deploy**.

Setelah aktif, setiap kali kamu `git push` ke branch `main`, Cloudflare otomatis membangun dan men-deploy ulang Worker ke seluruh edge network.

---

## (Opsional) Aktifkan Penyimpanan KV Permanen

Secara default saat pertama kali deploy, aplikasi tetap langsung jalan menggunakan fallback memory sementara di dalam isolate (`storage: isolate-memory`) supaya deploy awal dari GitHub tidak gagal karena ID binding yang belum ada.

Jika ingin pesan tersimpan permanen lintas node edge:
1. Di Dashboard Cloudflare → **Storage & Databases** → **KV** → **Create a namespace** (misal nama: `guestbook-notes`).
2. Buka Worker kamu → **Settings** → **Bindings** → **Add** → **KV Namespace**:
   - Variable name: `NOTES_KV`
   - KV namespace: pilih `guestbook-notes`
3. Deploy ulang (atau trigger re-deploy). Aplikasi otomatis beralih ke `storage: cloudflare-kv`.
