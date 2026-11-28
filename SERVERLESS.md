# Penjelasan Teknologi Inti Serverless — Cloudflare Workers

Dokumen ini merangkum cara kerja arsitektur serverless di balik aplikasi **Mini Guestbook** pada repository ini.

---

## 1. Apa yang Dimaksud "Serverless" di Aplikasi Ini?

*Serverless* bukan berarti tidak ada komputer/server fisik sama sekali. Server tetap ada di data center Cloudflare, tetapi **developer tidak perlu menyewa, menyalakan, mem-patch OS, mengurus Nginx, atau mengatur kapasitas CPU/RAM server tersebut**.

Tugas developer hanya menulis fungsi yang merespons permintaan HTTP (`fetch` handler di `src/index.ts`), lalu platform otomatis menjalankan dan menskalakannya.

---

## 2. Teknologi Inti di Balik Cloudflare Workers

### A. V8 Isolates (Bukan VM, Bukan Container Docker)
- **Server Tradisional / VM:** Membawa sistem operasi lengkap (Linux), proses background, dan runtime — butuh detik hingga menit untuk booting.
- **Container (Docker) / Serverless berbasis Container:** Lebih ringan dari VM, tapi tetap mem-boot container image setiap instance baru menyala (*cold start*).
- **Cloudflare Workers (V8 Isolates):** Menggunakan engine **V8** (engine JavaScript/WebAssembly milik Chrome/Chromium). Satu proses server bisa menjalankan ribuan **Isolate** terpisah secara aman dengan overhead memori sangat kecil. Hasilnya: **cold start mendekati 0 milidetik** karena hanya menyalakan konteks V8 ringan, bukan OS baru.

### B. Event-Driven Execution (Hidup Saat Ada Request)
Pada `src/index.ts`, kode dieksekusi lewat pola standar Web API (`Request` & `Response`):
```ts
export default {
  async fetch(request: Request, env: Env): Promise<Response> { ... }
}
```
Worker **tidak menunggu idle sambil memakan biaya server 24 jam**. Saat ada pengunjung mengirim `GET /api/notes` atau `POST /api/notes`, isolate langsung aktif memproses request tersebut lalu selesai.

### C. Edge Network Execution (Dekat dengan Pengguna)
Berbeda dengan VM biasa yang hanya berada di 1 region (misalnya Singapura saja), kode Worker disebar ke jaringan **Edge Cloudflare** di ratusan kota di seluruh dunia. Request user diproses di lokasi terdekat (bisa dilihat dari kode `cf.colo` pada response `/api/health`).

### D. Pemisahan Compute & State (Stateless Worker + KV)
- Karena isolate bersifat **stateless** dan bisa didaur ulang kapan saja oleh runtime, penyimpanan permanen **dipisahkan keluar dari compute**.
- Di aplikasi ini:
  - **Static Assets (`./public`)** di-serve langsung dari Edge Cache tanpa membebani CPU Worker.
  - **Compute (`src/index.ts`)** menangani validasi input, sanitasi, rate limiting, dan routing API.
  - **State/Data (`NOTES_KV`)** disimpan di **Cloudflare Workers KV** (key-value store terdistribusi, bukan object storage file/blob seperti R2/S3). Jika binding `NOTES_KV` belum dipasang, kode menyediakan fallback in-memory per isolate agar tetap bisa diuji.

### E. Git-to-Edge CI/CD (Integrasi GitHub Langsung)
Saat repository GitHub dihubungkan ke **Cloudflare Workers Builds**:
1. Developer melakukan `git push` ke branch utama.
2. Cloudflare otomatis menarik commit terbaru, mem-bundle TypeScript lewat Wrangler, dan mengunggah aset statis beserta Worker ke edge network.
3. Preview deployment dan rollback versi tercatat langsung per commit.

---

## 3. Kenapa Ini Bukan Object Storage?

Object storage (seperti Amazon S3, Azure Blob Storage, atau Cloudflare R2) berfungsi sebagai gudang penyimpanan file statis/biner (gambar, video, PDF, backup).

Sedangkan proyek ini adalah **aplikasi compute serverless**: Worker secara aktif mengeksekusi logika program (mem-parse JSON, memvalidasi panjang karakter, menerapkan *rate limit* per IP, dan mengembalikan response API dinamis) sebelum berinteraksi dengan penyimpanan data teks.
