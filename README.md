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

## Penyimpanan KV Permanen (`NOTES_KV`)

Binding `NOTES_KV` sudah langsung diaktifkan di `wrangler.jsonc` menggunakan fitur **Automatic Resource Provisioning** Wrangler v4:
- Saat dijalankan di lokal (`npm run dev`), Wrangler otomatis membuat penyimpanan KV lokal di `.wrangler/state` sehingga footer menampilkan `storage: cloudflare-kv (permanen)`.
- Saat di-deploy ke Cloudflare (baik lewat `npm run deploy` maupun auto-deploy GitHub **Workers Builds**), Cloudflare otomatis membuatkan KV Namespace dan mengaitkannya ke `NOTES_KV` (atau memakai binding `NOTES_KV` yang sudah ada di Worker).

Jika di lingkungan CI tertentu auto-provisioning gagal (misalnya token tidak punya izin buat KV), buat KV Namespace secara manual di **Cloudflare Dashboard → Storage & Databases → KV → Create a namespace**, lalu tambahkan `"id": "<KV_NAMESPACE_ID>"` di dalam blok `kv_namespaces` pada `wrangler.jsonc`.
