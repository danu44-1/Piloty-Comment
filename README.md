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
* Node.js v22.12+ dan PostgreSQL (menyiapkan dua basis data terpisah: `piloty` untuk pengembangan dan `piloty_uji` untuk pengujian otomatis).

### A. Menjalankan Aplikasi Lokal
1. **Pasang dependensi:**
   ```bash
   npm ci
   ```
2. **Konfigurasi environment variables:**
   Salin [`.env.example`](.env.example) menjadi `.env`, lalu salin [`.env.test.example`](.env.test.example) menjadi `.env.test` dengan `DATABASE_URL` mengarah ke basis data uji `piloty_uji` dan `SANDI_UJI` berisi kata sandi sintetis (jangan pernah commit `.env` atau `.env.test`).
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
1. **Siapkan migrasi & seed sintetis basis data uji (`piloty_uji` via `.env.test`):**
   ```bash
   npm run db:uji
   ```
2. **Jalankan pengujian Vitest (Unit, Integrasi, & Laporan Cakupan v8):**
   ```bash
   npm run test:unit
   npm run test:integrasi
   npm run test:cakupan
   ```
   *Hasil terverifikasi:* **18 test files, 163/163 tests passed** (`94` unit + `69` integrasi), cakupan **80,96% lines / 70,19% branches**.
3. **Jalankan pengujian E2E & keamanan Playwright (Chromium terhadap build produksi):**
   ```bash
   npm run e2e
   ```
   *Hasil terverifikasi:* **17/17 tests passed** (3 setup akun `@uji.local`, alur inti, akses tanpa sesi `401` + cek DB, peran salah `403`, anti-IDOR ID `9002` → `404`, kontrol positif `ADMIN 200`, security headers, XSS escaping, CSRF Origin, dan rate limiter login).
4. **Jalankan seluruh pemeriksaan sekaligus (mode CI):**
   ```bash
   CI=1 npm run uji:semua   # PowerShell: $env:CI=1; npm run uji:semua
   ```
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
* **Keputusan & Parameter Kriptografi (`v0.2` AEAD & `v0.3-Crypto` Kunci Publik + Manajemen Kunci):** [`KEPUTUSAN.md`](KEPUTUSAN.md)
* **Artefak Keamanan Komputasi & Siber (Asset Inventory, DFD, STRIDE, Risk Register, Hardening, Trivy, SBOM):** [`security/`](security/)
* **Dokumentasi Pengujian Milestone Sebelumnya (`v0.2`):** [`docs/testing/skenario-pengujian-v0.2.md`](docs/testing/skenario-pengujian-v0.2.md)

---

## 8. Kriptografi Kunci Publik, Manajemen Kunci, & Audit Moderasi (`v0.3-Crypto` — Tugas 3 Kriptografi)

> **Klarifikasi Penandaan Git (`v0.3-Crypto`):** Pada repositori lintas mata kuliah ini, tag `v0.3` telah digunakan untuk Milestone 3 PAW dan tag `sec-0.3` untuk Tugas 3 KKS (deployment VM produksi). Seluruh implementasi **Tugas 3 Kriptografi (Bagian A + Bagian B)** ditandai sebagai **`v0.3-Crypto`** di repositori Git (khusus verifikasi kode, pengujian otomatis, dan demonstrasi lokal tanpa mengubah deployment VM produksi `sec-0.3` maupun memutus regresi PAW/KKS).

### A. Alur Utama Kunci Publik (Bagian A — *Sign-then-Encrypt*)
Untuk menjawab ancaman **`T-05` (Repudiation)** dan batas **TLS** (*TLS hanya melindungi kanal jaringan, bukan keaslian & integritas paket setelah tersimpan/diteruskan*), Piloty Comment mengintegrasikan alur utama **Ed25519 + Enkripsi Hibrida (X25519 + HKDF-SHA256 + AES-256-GCM)** langsung pada katalog `ModerationRule` nyata:

```text
[Publisher / Piloty App: POST /api/v1/crypto/bundles/export]
   1. Ambil ModerationRule aktif sesuai cakupan RBAC (daftarRuleMilik)
   2. Validasi allowlist & kanonisasi JSON deterministik (lib/crypto/canonical.ts)
   3. Tanda tangan digital berantai Ed25519 (RFC 8032 / FIPS 186-5):
      sig = Sign_Ed25519(priv_ed25519, prevSig || canonical(payload))
   4. Enkripsi hibrida (RFC 7748 + RFC 5869 + NIST SP 800-38D / pola HPKE RFC 9180):
      • Bangkitkan pasangan X25519 sementara (epk) per paket
      • K_aes = HKDF-SHA256(X25519(eph_priv, worker_pub), info="piloty-v0.3-hybrid|" || epk || worker_pub)
      • AAD   = "piloty-v0.3|<channelId>|rule-bundle|kid:<kid>"
      • Paket = epk (32B) || nonce (12B CSPRNG) || AES-256-GCM(payload + sig, AAD) || tag (16B)
            │
            ▼ (Base64 Hybrid Bundle)
[Verifier / Moderation Worker: POST /api/v1/crypto/bundles/verify]
   1. Buka enkripsi hibrida memakai kunci privat X25519 worker & AAD yang diharapkan (gagal tertutup)
   2. Validasi ketat skema isi terdekripsi (terbuka ≠ tepercaya)
   3. Periksa sambungan rantai prevSig === tip (tolak replay & paket melompat)
   4. Periksa status kunci di registri berversi (hanya status "active" diterima untuk paket baru)
   5. Verifikasi tanda tangan Ed25519 dengan kunci publik dari registri (enkripsi ≠ autentikasi pengirim)
   6. Simpan ke arsip PostgreSQL (signed_rule_bundle) memakai JAM SERVER (receivedAt)
```

**Penunjuk Berkas Bagian A & B:**
* **Bagian A (Alur Utama Kunci Publik — Terintegrasi di Menu `Rules`):** [`lib/crypto/canonical.ts`](lib/crypto/canonical.ts), [`lib/crypto/signing.ts`](lib/crypto/signing.ts), [`lib/crypto/hybrid.ts`](lib/crypto/hybrid.ts), [`lib/crypto/bundle-flow.ts`](lib/crypto/bundle-flow.ts), [`app/rules/actions.ts`](app/rules/actions.ts) *(sinkronisasi otomatis di belakang layar saat `buatRule`/`ubahStatusRule`/`hapusRule`)*, [`app/rules/page.tsx`](app/rules/page.tsx) & [`components/rules/CryptoSyncBanner.tsx`](components/rules/CryptoSyncBanner.tsx), [`app/api/v1/crypto/bundles/export/route.ts`](app/api/v1/crypto/bundles/export/route.ts), [`app/api/v1/crypto/bundles/verify/route.ts`](app/api/v1/crypto/bundles/verify/route.ts), uji [`tests/crypto/alur-utama.test.ts`](tests/crypto/alur-utama.test.ts).
* **Bagian B (Fitur Manajemen Kunci Berversi & Audit Arsip — Seksi Khusus `ADMIN` di Menu `Settings`):** [`lib/crypto/keys.ts`](lib/crypto/keys.ts), [`lib/crypto/service.ts`](lib/crypto/service.ts), [`prisma/schema.prisma`](prisma/schema.prisma) (`CryptoKeyRecord`, `SignedRuleBundle`), [`app/api/v1/crypto/keys/route.ts`](app/api/v1/crypto/keys/route.ts), [`app/api/v1/crypto/keys/rotate/route.ts`](app/api/v1/crypto/keys/rotate/route.ts), [`app/api/v1/crypto/keys/revoke/route.ts`](app/api/v1/crypto/keys/revoke/route.ts), [`app/api/v1/crypto/audit/route.ts`](app/api/v1/crypto/audit/route.ts), UI [`app/settings/page.tsx`](app/settings/page.tsx) & [`components/settings/ChannelSecuritySection.tsx`](components/settings/ChannelSecuritySection.tsx), keputusan [`KEPUTUSAN.md`](KEPUTUSAN.md), uji [`tests/crypto/fitur-audit-kunci.test.ts`](tests/crypto/fitur-audit-kunci.test.ts) & [`tests/crypto/api-crypto.test.ts`](tests/crypto/api-crypto.test.ts).

### B. Tabel Peran Kunci Produk (Kriteria A2)

| Kunci | Jenis & Algoritma | Pembuat & Pemegang | Tujuan | Tempat Simpan |
| :--- | :--- | :--- | :--- | :--- |
| **Kunci Privat Penerbit Kanal** | Privat · Ed25519 (32 B seed) | Aplikasi Publisher (`ADMIN`) | Menandatangani rantai paket `ModerationRule` (autentikasi asal & nirsangkal) | Variabel lingkungan `PILOTY_SIGNING_PRIVATE_KEY_HEX` / `/run/secrets/piloty_signing_ed25519_key` (luar repo; memori runtime saat dev; **dimusnahkan** saat rotasi/cabut) |
| **Kunci Publik Penerbit Kanal** | Publik · Ed25519 (32 B) | Didaftarkan `ADMIN`, dipakai Verifier & Auditor | Memverifikasi tanda tangan paket baru (`active`) & arsip historis (`deactivated`/`compromised`) | Tabel PostgreSQL `crypto_key_record` (berversi `kid` + sidik jari SHA-256) |
| **Kunci Privat Worker/Verifier** | Privat · X25519 (32 B) | Moderation Worker / Server Verifier | Membuka enkripsi hibrida paket yang ditujukan ke worker | Variabel lingkungan `PILOTY_WORKER_X25519_PRIVATE_KEY_HEX` / `/run/secrets/piloty_worker_x25519_key` (luar repo) |
| **Kunci Publik Worker/Verifier** | Publik · X25519 (32 B) | Dibagikan ke Publisher | Membungkus paket hibrida hanya untuk worker tujuan | Konfigurasi endpoint / info publik `GET /api/v1/crypto/keys` |
| **Kunci Sementara (*Ephemeral*)** | Privat+Publik · X25519 (32 B) | Publisher (sekali pakai per paket via CSPRNG) | Kesepakatan kunci per paket agar setiap paket memakai kunci AES baru (`epk` disertakan di header 32 B) | **Tidak disimpan** (langsung dibuang setelah `sealHybridPacket`) |
| **Kunci Sesi Data (DEK)** | Simetris · AES-256-GCM (32 B) | Diturunkan kedua sisi via HKDF-SHA256 | Kerahasiaan + integritas isi paket dengan nonce 96-bit CSPRNG & AAD `channelId+kid` | **Tidak disimpan** (diturunkan dinamis per paket) |

**Autentikasi Kunci Publik:** Pada `v0.3-Crypto`, keaslian kunci publik Ed25519 dan X25519 dipastikan melalui perbandingan **sidik jari SHA-256** (*fingerprint* 16 byte berformat `XX:XX:...`) secara *out-of-band* oleh `ADMIN` dan dicatat pada registri berversi yang dilindungi RBAC `crypto:kunci-kelola`. Peningkatan ke sertifikat X.509/CA internal dicatat sebagai pemicu tinjau ulang di [`KEPUTUSAN.md`](KEPUTUSAN.md).

### C. Fitur Bagian B: Manajemen Kunci Berversi & Audit Arsip Tahan Manipulasi
* **Pengguna:** `ADMIN` (Pemilik Kanal) dan Auditor Keamanan.
* **Pertanyaan yang dijawab:** *Apakah seluruh arsip kebijakan moderasi benar-benar asli dari penerbit sah, lengkap tanpa penghapusan/replay, dan tetap valid diaudit setelah rotasi maupun kebocoran kunci?*

| Kejadian / Ancaman | Sebelum Fitur (`v0.2` / tanpa manajemen kunci) | Sesudah Fitur (`v0.3-Crypto`) |
| :--- | :--- | :--- |
| **Paket sah dikirim ulang (*replay*)** | Dapat diterima berulang kali | **Ditolak** saat penerimaan: `"Kiriman ulang (replay)"` (`B-F2`) |
| **Paket hilang, paket berikutnya tiba** | Diterima tanpa mendeteksi celah | **Ditahan** sampai paket hilang dikirim ulang (`B-F3`) |
| **Rotasi kunci terjadwal** | Timpa kunci membuat arsip lama `RUSAK` (`B-A1`) | Kunci lama jadi `deactivated` (ditolak untuk paket baru `B-F5`, arsip lama tetap **`SAH`** `B-F6`) |
| **Kunci bocor & penyerang memundurkan jam** | Tidak bisa memisahkan data sebelum vs sesudah bocor | Pencabutan `compromised` + `revokedSince` berbasis **jam server** menandai **`MENCURIGAKAN`** (`B-F7`) |
| **Orang dalam mengubah isi arsip di DB** | Tidak terdeteksi bila hanya mengandalkan TLS | Audit menandai **`RUSAK`** karena tanda tangan Ed25519 gagal (`B-F8`) |
| **Orang dalam menghapus/menukar entri arsip** | Tidak terdeteksi | Audit menandai **`CELAH`** karena rantai `prevSig` terputus (`B-F9`) |

### D. Cara Menjalankan & Menguji Bagian A dan B
1. **Migrasi basis data uji & jalankan seluruh suite pengujian (termasuk 23 uji kriptografi baru + 98 uji PAW lama):**
   ```bash
   npm run db:test
   npm run test:run
   ```
   Untuk menjalankan khusus suite Tugas 3 Kriptografi:
   ```bash
   npx vitest run tests/crypto/
   ```
   Untuk uji regresi modul Python T1 & T2:
   ```bash
   py -m unittest crypto.test_core_crypto crypto.test_aead_crypto -v
   ```
2. **Demonstrasi interaktif di aplikasi web (Alur `Rules` → `Settings`):**
   * Jalankan `npm run dev`, masuk sebagai `admin@piloty.test`.
   * **Di menu `Rules` (`/rules`):** Tambah/ubah/hapus aturan moderasi → sinkronisasi kriptografi Ed25519 + X25519/HKDF/AES-256-GCM berjalan otomatis di belakang layar dan jumlah arsip terverifikasi pada strip status bertambah. Klik **"Ekspor Paket Hibrida"** untuk menyalin `packetBase64` + `kid`.
   * **Di menu `Settings` (`/settings#keamanan-kanal`, hanya tampil untuk `ADMIN`):**
     - Tempel `packetBase64` pada **Verifikasi Paket Kebijakan Eksternal** (uji negatif: ubah 1 karakter atau kirim ulang paket yang sama → langsung `DITOLAK (fail-closed)`).
     - Klik **"Rotasi Kunci (kid baru)"** → `kid` lama menjadi `deactivated`, arsip lama pada **Laporan Audit** tetap **`SAH`**.
     - Klik **"Cabut (Compromised)"** → arsip pada/setelah `revokedSince` ditandai **`MENCURIGAKAN`**.

### E. Keterbatasan Jujur & Rencana Menuju `v1.0`
1. **Pemotongan arsip paling akhir (`B-K3`, *tail truncation*):** Menghapus entri paling akhir dari arsip saja belum terlihat dari arsip tunggal; rencana `v1.0` membandingkan `tip` arsip terhadap ujung yang dicatat secara independen di log eksternal (Loki) / sisi penerbit.
2. **Forward Secrecy sisi penerima:** Enkripsi hibrida ke kunci publik X25519 statis worker melindungi kerahasiaan tiap paket dengan `epk` segar, namun kebocoran kunci privat X25519 statis worker dapat membuka paket lama yang ditujukan ke worker tersebut.
3. **Perlindungan integritas tabel registri:** Saat ini dilindungi RBAC `ADMIN` + isolasi jaringan DB; rencana `v1.0` menambahkan tanda tangan kunci operator luring atau PKI internal X.509 saat skala kanal > 10.
