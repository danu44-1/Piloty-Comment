# Piloty Comment (v0.3)

> **Platform Web Moderasi Komentar Video YouTube Otomatis & Terpusat**  
> *Pengembangan Terintegrasi: Pengembangan Aplikasi Web (PAW), Keamanan Komputasi & Siber (KKS), dan Kriptografi.*

---

## 1. Konsep Produk

**Nama Produk:** Piloty Comment  
**Tujuan:** Menyediakan platform berbasis web bagi YouTuber, Manajer Komunitas, dan Digital Publisher untuk mengelola, menyaring, dan memoderasi komentar secara terpusat dengan aturan moderasi berkepemilikan, antarmuka RESTful API terdokumentasi, serta kontrol akses dan keamanan berstandar industri.

**Sasaran Pengguna:**
* **Administrator Kanal (`ADMIN`):** Pemilik kanal/organisasi yang mengelola akun pengguna, peran akses, aturan moderasi bawaan sistem, serta seluruh aturan moderasi lintas moderator.
* **Moderator Konten (`MODERATOR`):** Operator moderasi (peran bawaan pengguna baru) yang membuat, mengubah, dan menghapus aturan moderasi miliknya sendiri serta mengelola akun dan sesi pribadinya.

---

## 2. Perkembangan Fitur (`v0.1` ➔ `v0.2` ➔ `v0.3`)

| Area Pengembangan | Milestone 1 (`v0.1`) | Milestone 2 (`v0.2`) | Milestone 3 (`v0.3` — Saat Ini) |
| :--- | :--- | :--- | :--- |
| **Arsitektur & Data** | Prototipe UI *client-side state*. | Next.js App Router, Server Actions, validasi Zod, PostgreSQL + Prisma 7 (`User` & `Session`). | Tetap mempertahankan seluruh fitur `v0.2`, diperluas dengan entitas **`ModerationRule`** (berkepemilikan `pemilikId`), **Cache Components** (`"use cache"` + `cacheTag("rules")`), dan lapisan layanan bersama (`lib/layanan/rules.ts`). |
| **RESTful API & Galat** | Belum ada. | Belum ada. | **12 endpoint REST** di `/api/v1` (`users`, `users/{id}`, `users/{id}/sessions`, `rules`, `rules/{id}`, `youtube/oembed`), format galat seragam **RFC 9457 Problem Details** (`application/problem+json`), dan validasi Zod `.strict()`. |
| **Layanan Eksternal** | Belum ada. | Belum ada. | Integrasi **YouTube oEmbed API** (`lib/eksternal/youtube.ts`, `GET /api/v1/youtube/oembed`, `KartuYoutubeOembed.tsx`) dari sisi server (`server-only`) dengan allowlist `videoId` anti-SSRF, timeout 3 detik, indikator loading `<Suspense>`, dan fallback UI + `503`. |
| **Dokumentasi API** | Belum ada. | Belum ada. | Spesifikasi **OpenAPI 3.1.0** di [`docs/api/openapi.yaml`](docs/api/openapi.yaml) (valid `@redocly/cli lint`) beserta bundel interaktif Redoc di [`docs/api/index.html`](docs/api/index.html). |
| **Autentikasi & RBAC** | Simulasi lokal / skrip Python. | Sesi kustom PostgreSQL + `scrypt`. | **`better-auth@1.7.30`** (sesi basis data 8 jam, `scrypt`, cookie `HttpOnly`/`SameSite=Lax`, `role` `input: false`), RBAC 2 peran (`MODERATOR` & `ADMIN`) di [`lib/otorisasi.ts`](lib/otorisasi.ts), DAL [`lib/dal.ts`](lib/dal.ts), panel `/admin/users`, dan kontrol kepemilikan anti-IDOR (`404`). |
| **Keamanan (OWASP 2025)** | Risiko awal (`sec-0.1`). | Hardening VM/Docker & KDF/AEAD (`sec-0.2`). | Pemetaan **8 kategori OWASP Top 10:2025** di [`docs/keamanan.md`](docs/keamanan.md): security headers + `poweredByHeader: false`, proteksi CSRF berbasis `Origin`, rate limiter login (5/menit), log keamanan terstruktur JSON, `.github/dependabot.yml`, dan penambalan `next@16.5.3`. |
| **Pengujian Otomatis** | Pengujian kriptografi dasar. | 10 skenario manual UI CRUD + uji KKS/Kriptografi. | **95 pengujian Vitest** (unit, API, Server Action, CSRF, RBAC, IDOR) + **14 pengujian E2E & keamanan Playwright** (Chromium) + **12 skenario KKS** — seluruhnya **lulus 100%**. |

---

## 3. Arsitektur Aplikasi & Alasan Desain RESTful API

### A. Arsitektur Berlapis
```text
Peramban / Klien HTTP
   │
   ├── Halaman Next.js App Router (Server & Client Components)
   │      ├── proxy.ts (pengalihan optimistik berbasis cookie sesi)
   │      ├── lib/dal.ts (verifikasi sesi asli Better Auth + least privilege)
   │      └── Server Actions ("use server": validasi Zod + izin + cakupan kepemilikan)
   │
   ├── RESTful API Route Handlers (/api/v1/*)
   │      ├── lib/api/origin.ts (validasi Origin / Sec-Fetch-Site anti-CSRF)
   │      ├── lib/dal.ts + lib/otorisasi.ts (401 / 403 / 404 anti-IDOR)
   │      ├── lib/api/problem-details.ts (RFC 9457 application/problem+json)
   │      └── lib/security-log.ts (log peristiwa keamanan JSON terstruktur)
   │
   ├── Lapisan Layanan Bersama (lib/layanan/rules.ts) ──► PostgreSQL (Prisma ORM 7)
   └── Layanan Eksternal Server-Only (lib/eksternal/youtube.ts) ──► YouTube oEmbed API
```

### B. Alasan Desain API (Kriteria A1)
1. **Penurunan Resource dari Kebutuhan Produk:**
   * `/api/v1/rules` & `/api/v1/rules/{id}`: Mendukung fungsi utama produk dalam mengelola katalog aturan moderasi komentar secara persisten di PostgreSQL dengan isolasi kepemilikan per moderator.
   * `/api/v1/users`, `/api/v1/users/{id}`, & `/api/v1/users/{id}/sessions`: Mendukung kebutuhan administrasi pengguna dan audit sesi aktif secara terstruktur oleh `ADMIN` tanpa pernah mengekspos kolom sensitif (`password`, `token`).
   * `/api/v1/youtube/oembed`: Menyediakan pratinjau metadata video target moderasi secara *live* di halaman `/rules` tanpa memaparkan konfigurasi layanan eksternal ke klien.
2. **Konvensi REST, Semantik HTTP, dan Versioning:** Resource menggunakan kata benda jamak huruf kecil di bawah prefiks versi `/api/v1`; pembuatan mengembalikan `201 Created` + header `Location`, penghapusan mengembalikan `204 No Content`, metode `PUT` tidak diekspor (`405`), dan pembaruan parsial menggunakan `PATCH`.
3. **Standar Galat RFC 9457 (`application/problem+json`):** Seluruh respons kesalahan (`400`, `401`, `403`, `404`, `409`, `422`, `500`, `503`) memakai struktur seragam (`type`, `title`, `status`, `detail`, `instance`, `invalid-params`) sehingga klien hanya memerlukan satu penangan galat dan tidak ada stack trace/detail Prisma yang bocor.
4. **Alasan Pemilihan Layanan Eksternal (YouTube oEmbed API):** Sangat relevan dengan domain moderasi video YouTube, gratis tanpa memerlukan API key berbayar, terdokumentasi resmi (`https://oembed.com/`), hanya mengirim ID video publik (tanpa PII pengguna), dipanggil khusus dari server (`server-only`) dengan validasi regex 11 karakter (anti-SSRF), batas waktu 3 detik (`AbortSignal.timeout`), validasi respons Zod, dan fallback UI (`KartuYoutubeOembed.tsx`) sehingga kegagalan jaringan tidak melumpuhkan halaman `/rules`.
5. **Strategi Cache (Next.js 16 Cache Components):** `cacheComponents: true` aktif pada `next.config.ts`. Hanya template aturan bawaan non-PII (`pemilikId = null`) yang di-cache dengan `"use cache"`, `cacheLife("hours")`, dan `cacheTag("rules")`, lalu direvalidasi melalui `revalidateTag("rules", "max")` pada setiap mutasi. Data pengguna, sesi, dan aturan berkepemilikan tidak pernah masuk cache bersama.

### C. Ringkasan Endpoint RESTful API (`/api/v1`)

| Metode | Path | Akses & Izin | Kode Status |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/users` | `ADMIN` (`pengguna:lihat`) | `200`, `400`, `401`, `403`, `422`, `500` |
| `POST` | `/api/v1/users` | `ADMIN` (`pengguna:kelola`) + Cek Origin | `201` (+`Location`), `400`, `401`, `403`, `409`, `422`, `500` |
| `GET` | `/api/v1/users/{id}` | `ADMIN` (`pengguna:lihat`) | `200`, `400`, `401`, `403`, `404`, `500` |
| `PATCH` | `/api/v1/users/{id}` | `ADMIN` (`pengguna:kelola`) + Cek Origin | `200`, `400`, `401`, `403`, `404`, `409`, `422`, `500` |
| `DELETE` | `/api/v1/users/{id}` | `ADMIN` (`pengguna:kelola`) + Cek Origin | `204`, `400`, `401`, `403`, `404`, `409` *(self-delete)*, `500` |
| `GET` | `/api/v1/users/{id}/sessions` | `ADMIN` (`pengguna:lihat`) | `200`, `400`, `401`, `403`, `404`, `500` |
| `GET` | `/api/v1/rules` | `MODERATOR` *(milik sendiri)* / `ADMIN` *(semua)* | `200`, `400`, `401`, `403`, `422`, `500` |
| `POST` | `/api/v1/rules` | `MODERATOR` / `ADMIN` (`rule:buat`) + Cek Origin | `201` (+`Location`), `400`, `401`, `403`, `409`, `422`, `500` |
| `GET` | `/api/v1/rules/{id}` | Pemilik / `ADMIN` *(anti-IDOR `404`)* | `200`, `400`, `401`, `403`, `404`, `500` |
| `PATCH` | `/api/v1/rules/{id}` | Pemilik / `ADMIN` *(anti-IDOR `404`)* + Cek Origin | `200`, `400`, `401`, `403`, `404`, `409`, `422`, `500` |
| `DELETE` | `/api/v1/rules/{id}` | Pemilik / `ADMIN` *(anti-IDOR `404`)* + Cek Origin | `204`, `400`, `401`, `403`, `404`, `500` |
| `GET` | `/api/v1/youtube/oembed` | Publik (validasi `videoId`, `Cache-Control: no-store`) | `200`, `422`, `503` |

*Dokumentasi OpenAPI 3.1 lengkap:* [`docs/api/openapi.yaml`](docs/api/openapi.yaml) | *Pratinjau statis Redoc:* [`docs/api/index.html`](docs/api/index.html).  
Untuk memvalidasi atau meninjau dokumentasi API secara lokal:
```bash
npx @redocly/cli lint docs/api/openapi.yaml
npx @redocly/cli preview-docs docs/api/openapi.yaml
```

---

## 4. Desain Database & Relasi Entitas (PostgreSQL + Prisma ORM 7)

```text
                 ┌──────────────────────────────────┐
                 │               User               │
                 ├──────────────────────────────────┤
                 │ id (PK, String - Better Auth)    │
                 │ name (String)                    │
                 │ email (UNIQUE, String)           │
                 │ emailVerified (Boolean)          │
                 │ role (String?, default MODERATOR)│
                 │ createdAt / updatedAt (DateTime) │
                 └───┬────────────┬─────────────┬───┘
                     │ 1:N        │ 1:N         │ 1:N (nullable)
            Cascade  │   Cascade  │    Cascade  │
                     ▼            ▼             ▼
         ┌──────────────┐ ┌──────────────┐ ┌─────────────────────────┐
         │   Session    │ │   Account    │ │     ModerationRule      │
         ├──────────────┤ ├──────────────┤ ├─────────────────────────┤
         │ id (PK, Str) │ │ id (PK, Str) │ │ id (PK, Int autoincrement)
         │ token (UNQ)  │ │ providerId   │ │ code (UNIQUE, String)   │
         │ expiresAt    │ │ password     │ │ title, description      │
         │ userAgent    │ │ (scrypt hash)│ │ category, enabled       │
         │ userId (FK)  │ │ userId (FK)  │ │ pemilikId (FK?, String) │
         └──────────────┘ └──────────────┘ └─────────────────────────┘
```
*(Dilengkapi tabel `Verification` bawaan adapter Better Auth.)*

---

## 5. Teknologi yang Digunakan

* **Kerangka Kerja:** Next.js `16.5.3` (App Router, Cache Components, Turbopack, Route Handlers, Server Actions)
* **UI & Styling:** React `19.2.8`, TypeScript `5`, Tailwind CSS v4
* **Database & ORM:** PostgreSQL + Prisma ORM `7.10.1` (`@prisma/adapter-pg`, `prisma.config.ts`)
* **Autentikasi & Otorisasi:** `better-auth@1.7.30` (sesi basis data, `scrypt`), RBAC `lib/otorisasi.ts`, DAL `lib/dal.ts`
* **Validasi & API Spec:** Zod `4.6.7`, RFC 9457 Problem Details, OpenAPI `3.1.0` (Redocly CLI)
* **Pengujian Otomatis:** Vitest `5.1.2` (unit, API, Server Action), Playwright `1.66.1` (E2E & keamanan peramban)
* **Kriptografi & Keamanan Lintas MK:** Modul Python `crypto/core_crypto.py` (PBKDF2-HMAC-SHA256) & `crypto/aead_crypto.py` (AES-256-GCM + AAD) pada [`KEPUTUSAN.md`](KEPUTUSAN.md), serta artefak pengerasan KKS pada [`security/`](security/).

---

## 6. Petunjuk Menjalankan Aplikasi & Pengujian

### Prasyarat
* Node.js v20+ dan PostgreSQL (disarankan menyiapkan dua basis data: `piloty` untuk pengembangan dan `piloty_test` untuk pengujian otomatis).

### A. Menjalankan Aplikasi Lokal
1. **Pasang dependensi:**
   ```bash
   npm ci
   ```
2. **Konfigurasi environment variables:**
   Salin [`.env.example`](.env.example) menjadi `.env` (dan `.env.test` dengan `DATABASE_URL` mengarah ke basis data uji `piloty_test`). Isi `BETTER_AUTH_SECRET` dengan string acak minimal 32 karakter dan `SEED_PASSWORD` dengan kata sandi uji sintetis (jangan pernah commit `.env` atau `.env.test`).
3. **Migrasi skema & seeding data sintetis:**
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
   `prisma/seed.ts` secara idempoten membuat 3 akun sintetis (`admin@piloty.test` peran `ADMIN`, `moderator-a@piloty.test` peran `MODERATOR`, `moderator-b@piloty.test` peran `MODERATOR`) menggunakan `SEED_PASSWORD`, 4 aturan bawaan sistem (`pemilikId = null`), serta 2 aturan berkepemilikan untuk verifikasi anti-IDOR.
4. **Jalankan server pengembangan atau produksi:**
   ```bash
   npm run dev
   # atau mode produksi (untuk memverifikasi Cache Components & security headers)
   npm run build
   npm run start
   ```

### B. Menjalankan Pengujian Otomatis & Pemeriksaan Keamanan
1. **Siapkan migrasi basis data uji (`.env.test`):**
   ```bash
   npm run db:test
   ```
2. **Jalankan pengujian Vitest (Unit, API, Server Action, CSRF, RBAC, IDOR):**
   ```bash
   npm run test:run
   ```
   *Hasil terverifikasi:* **11 test files, 95/95 tests passed**.
3. **Jalankan pengujian E2E & keamanan Playwright (Chromium):**
   ```bash
   npm run build
   npm run test:e2e
   ```
   *Hasil terverifikasi:* **14/14 tests passed** (mencakup login 3 akun seed, alur inti, akses tanpa sesi, peran tidak sesuai, anti-IDOR, security headers, XSS escaping, CSRF Origin, dan rate limiter login).
4. **Pemeriksaan kualitas kode, OpenAPI, KKS, dan audit dependensi:**
   ```bash
   npx tsc --noEmit
   npm run lint
   npx @redocly/cli lint docs/api/openapi.yaml
   npx tsx tests/access_and_password_tests.ts
   npm audit --omit=dev --audit-level=high
   ```

---

## 7. Dokumentasi Keamanan & Kriptografi

* **Dokumentasi Keamanan Lengkap `v0.3` (Matriks Akses, 8 Kategori OWASP Top 10:2025, Analisis Temuan, Hasil Pengujian, Keterbatasan & Risiko Residual):** [`docs/keamanan.md`](docs/keamanan.md)
* **Keputusan & Parameter Kriptografi (KDF PBKDF2-HMAC-SHA256 & AEAD AES-256-GCM):** [`KEPUTUSAN.md`](KEPUTUSAN.md)
* **Artefak Keamanan Komputasi & Siber (Asset Inventory, DFD, STRIDE, Risk Register, Hardening, Trivy, SBOM):** [`security/`](security/)
* **Dokumentasi Pengujian Milestone Sebelumnya (`v0.2`):** [`docs/testing/skenario-pengujian-v0.2.md`](docs/testing/skenario-pengujian-v0.2.md)
