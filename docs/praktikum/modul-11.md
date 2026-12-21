# Dokumen Teknis Modul 11 — Laboratorium Keamanan Aplikasi Web

**Nama/NIM :** Danu Dimas Putra / 105224003  
**Repositori :** [danu44-1/Piloty-Comment](https://github.com/danu44-1/Piloty-Comment/tree/week-11) — branch: `week-11`

> **Klarifikasi Penyesuaian Produk terhadap Contoh Modul 11:**  
> Seluruh pengujian laboratorium pada produk **Piloty Comment** (platform moderasi komentar video YouTube) memetakan entitas generik modul ke arsitektur aktual produk yang telah konsisten sejak Modul 4–10 dan Milestone 3 (`v0.3` / `sec-0.3`):
> - **Entitas berkepemilikan:** `ModerationRule` (`title`, `description`, `enabled`, `category`, `pemilikId`) menggantikan `Item` (`judul`, `deskripsi`, `tersedia`, `kategori`, `pemilikId`).
> - **Peran RBAC:** `MODERATOR` (peran default pendaftar publik) dan `ADMIN` (akses penuh seluruh aturan & manajemen pengguna) menggantikan `PENGGUNA` dan `ADMIN`.
> - **Titik uji produk:** `PATCH /api/v1/rules/[id]` (A01 IDOR), `GET /api/v1/rules?q=` (A05 SQLi), `components/rules/RulesPage.tsx` pada `/rules` (A05 Stored XSS), `next.config.ts` + `scripts/cek-header.mjs` (A02), `package-lock.json` + `.env*` (A03), `POST /api/auth/sign-in/email` (A07), dan `lib/security-log.ts` + `app/api/auth/[...all]/route.ts` (A09).

---

## 1. Pernyataan Batas Etis dan Lingkungan Uji

### A. Pernyataan Batas Etis Pengujian
Saya menyatakan bahwa seluruh aktivitas reproduksi kerentanan dan pengujian keamanan pada Modul 11 ini dilakukan secara bertanggung jawab dengan mematuhi batas etis berikut:
1. **Target eksklusif:** Seluruh permintaan uji dan payload hanya diarahkan ke produk **Piloty Comment** milik sendiri yang berjalan secara lokal di `http://localhost:3000`.
2. **Data sintetis:** Seluruh pengujian hanya menggunakan akun dan data rekaan berdomain cadangan `@contoh.test`, bukan data nyata maupun akun milik orang lain.
3. **Larangan pengujian pihak lain:** Tidak ada payload yang dikirimkan ke produk teman, situs kampus, layanan publik, maupun sistem elektronik milik pihak lain (sejalan dengan Pasal 30 UU ITE dan aturan akademik).
4. **Responsible disclosure & kebersihan kode:** Apabila menemukan celah pada repositori orang lain, saya tidak akan mengujinya melainkan melaporkannya secara pribadi kepada pemilik repositori atau asisten. Seluruh kode rentan sementara (`// LAB, RENTAN`) telah dihapus sebelum pengujian regresi akhir, dan folder cookie `.lab/` serta `.env.local` tidak dimasukkan ke repositori Git.

### B. Spesifikasi Lingkungan & Akun Sintetis
| Komponen | Versi / Detail Aktual |
| :--- | :--- |
| Target Uji | `http://localhost:3000` (lokal, Windows + PostgreSQL lokal) |
| Node.js | `v22.22.2` (`fetch` bawaan aktif; kompatibel penuh dengan `scripts/cek-header.mjs`) |
| Next.js | `next@16.5.3` (memenuhi syarat minimal `>= 16.3.8`) |
| Better Auth | `better-auth@1.7.30` |
| Prisma ORM | `@prisma/client@7.10.1` + `@prisma/adapter-pg@7.10.1` |
| Vitest | `vitest@5.1.2` |

**Akun sintetis & data uji (`@contoh.test`):**
- `ani@contoh.test` (peran `MODERATOR`, kata sandi `Lab-Ani-2026!`) — pemilik dua aturan moderasi:
  - **ID `7`** (`lab-ani-aktif`): `"Aturan Panel Spam Ani"`, `enabled: true`
  - **ID `8`** (`lab-ani-nonaktif`): `"Aturan Rahasia Nonaktif Ani"`, `enabled: false`
- `budi@contoh.test` (peran `MODERATOR`, kata sandi `Lab-Budi-2026!`) — pengguna non-pemilik untuk simulasi IDOR.
- `admin-lab@contoh.test` (peran `ADMIN` disetel di basis data, kata sandi `Lab-Admin-2026!`) — administrator untuk memverifikasi cakupan peran `ADMIN`.

---

## 2. Matriks Akses dan Uji Akses Tidak Sah (A01)

### A. Matriks Akses Produk (Diperbarui dari Modul 10)
Sumber kebenaran runtime: [`lib/otorisasi.ts`](../../lib/otorisasi.ts) (*deny by default*).

| Aksi / Izin | Rute / Server Action | Tamu | `MODERATOR` | `ADMIN` | Aturan Kepemilikan |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Daftar & masuk | `/auth/signup`, `/auth/login`, `/api/auth/*` | Ya | Ya | Ya | Peran pendaftar selalu `MODERATOR` (`input: false`) |
| Metadata YouTube publik | `GET /api/v1/youtube/oembed` | Ya | Ya | Ya | Publik (allowlist 11 karakter anti-SSRF) |
| Lihat & cari aturan (`rule:lihat`) | `/rules`, `GET /api/v1/rules` (termasuk `?q=`), `GET /api/v1/rules/[id]` | `401` | Ya | Ya | `MODERATOR`: `{ pemilikId: p.id }`; `ADMIN`: `{}` |
| Buat aturan (`rule:buat`) | `buatRule`, `POST /api/v1/rules` | `401` | Ya | Ya | `pemilikId` selalu berasal dari sesi server |
| Ubah aturan (`rule:ubah`) | `ubahStatusRule`, `PATCH /api/v1/rules/[id]` | `401` | Ya | Ya | `MODERATOR`: hanya miliknya (`404` bila milik lain); `ADMIN`: semua |
| Hapus aturan (`rule:hapus`) | `hapusRule`, `DELETE /api/v1/rules/[id]` | `401` | Ya | Ya | `MODERATOR`: hanya miliknya (`404` bila milik lain); `ADMIN`: semua |
| Kelola akun sendiri | `/settings` | `401` | Ya | Ya | Hanya akun & sesi miliknya sendiri |
| Administrasi pengguna (`pengguna:*`) | `/admin/users`, `/api/v1/users*` | `401` | **`403`** | Ya | Khusus `ADMIN` (menolak *self-delete* `409` & *self-demotion*) |

### B. Reproduksi dan Mitigasi IDOR pada `PATCH /api/v1/rules/[id]`
1. **Bukti sebelum ([`docs/bukti/a01-sebelum.txt`](../bukti/a01-sebelum.txt)):** Saat `PATCH` diubah sementara (`// LAB, RENTAN`) agar hanya memeriksa sesi tanpa `pemilikId`, `budi@contoh.test` berhasil mengubah aturan `#7` milik `ani@contoh.test`:
   ```http
   HTTP/1.1 200 OK
   {"id":7,"code":"lab-ani-aktif","title":"Diubah oleh Budi",...}
   ```
   Judul aturan `#7` segera dikembalikan melalui akun Ani setelah bukti disimpan.
2. **Mitigasi:** Handler `PATCH` pada [`app/api/v1/rules/[id]/route.ts`](../../app/api/v1/rules/%5Bid%5D/route.ts) kembali menggunakan `ubahRuleMilik(p, id, hasilValidasi.data)` di [`lib/layanan/rules.ts`](../../lib/layanan/rules.ts) yang mengeksekusi `prisma.moderationRule.updateMany({ where: { id, ...cakupanRule(p) }, data })`, validasi Zod `.strict()` (`422`), pencatatan log keamanan `catatPeristiwaKeamanan("access.denied", ...)` saat `count === 0`, serta pengembalian respons `404 Not Found`.
3. **Bukti sesudah ([`docs/bukti/a01-sesudah.txt`](../bukti/a01-sesudah.txt)):**
   - **Budi (`MODERATOR`, non-pemilik):** `HTTP/1.1 404 Not Found` (`application/problem+json`).
   - **Ani (`MODERATOR`, pemilik sah):** `HTTP/1.1 200 OK`.
   - **Admin (`ADMIN`, pemegang `rule:kelola-semua`):** `HTTP/1.1 200 OK`.
   - **Bonus Pengayaan CSRF (A01):** Permintaan `PATCH` dengan cookie Ani namun membawa `-H "Origin: http://situs-lain.test"` ditolak `HTTP/1.1 403 Forbidden` oleh `tolakAsalLain()` pada [`lib/api/origin.ts`](../../lib/api/origin.ts).

### C. Uji Regresi Vitest (`tests/api/rule-idor.test.ts`)
Pengujian unit terisolasi tanpa basis data pada [`tests/api/rule-idor.test.ts`](../../tests/api/rule-idor.test.ts) (mock `server-only`, `@/lib/dal`, `@/lib/db/prisma`) memverifikasi tiga skenario:
- Saat kode rentan sementara dipasang: **2 dari 3 uji gagal** (membuktikan pengujian benar-benar menangkap celah IDOR).
- Setelah mitigasi diterapkan (`npx vitest run tests/api/rule-idor.test.ts`):
  ```text
   ✓ tests/api/rule-idor.test.ts (3 tests) 46ms
   Test Files  1 passed (1)
        Tests  3 passed (3)
  ```
  - Tanpa sesi → `401` dan `updateMany` tidak dipanggil.
  - `MODERATOR` Budi → `404` dan `updateMany` dipanggil dengan `where: { id: 1, pemilikId: "u-budi" }`.
  - `ADMIN` → `200` dan `updateMany` dipanggil dengan `where: { id: 1 }` tanpa properti `pemilikId`.

### D. Keputusan Teknis (A01)
- **`updateMany` dengan `pemilikId` di klausa `where`:** Prisma `update()` hanya menerima kunci unik, sedangkan `updateMany()` menerima kombinasi `{ id, pemilikId }` sehingga penegakan kepemilikan terjadi secara atomik di tingkat kueri SQL (tidak mungkin menyentuh baris milik pengguna lain meski lapisan depan terlewati).
- **Respons `404 Not Found` seragam:** Item yang tidak ada dan item milik pengguna lain sama-sama mengembalikan `404` sehingga penyerang tidak dapat melakukan *ID enumeration / existence oracle* untuk menebak ID aturan milik moderator lain.

---

## 3. Analisis dan Mitigasi Injection (A05)

### A. SQL Injection pada Pencarian `GET /api/v1/rules?q=`
- **Kode rentan sementara (`// LAB, RENTAN`):**
  ```ts
  export async function cariRule(q: string) {
    return prisma.$queryRawUnsafe(
      `SELECT id, code, title, category, enabled FROM "ModerationRule"
       WHERE enabled = true AND title ILIKE '%${q}%'`,
    );
  }
  ```
- **Payload uji:** `q=%' OR 1=1 -- ` (dikirim bersama cookie sesi `-b .lab/ani.txt` karena endpoint terproteksi autentikasi).
- **Bukti sebelum ([`docs/bukti/a05-sql-sebelum.txt`](../bukti/a05-sql-sebelum.txt)):** Pencarian normal `q=panel` hanya mengembalikan aturan `#7` (`enabled: true`), tetapi payload SQLi membocorkan **seluruh 7 baris** di tabel `"ModerationRule"`, termasuk aturan rahasia Ani yang nonaktif (`id: 8`, `"Aturan Rahasia Nonaktif Ani"`, `enabled: false`) serta aturan bawaan sistem (`pemilikId: null`).
- **Kode perbaikan ([`lib/layanan/rules.ts`](../../lib/layanan/rules.ts) & [`lib/scheme/api-rule.ts`](../../lib/scheme/api-rule.ts)):**
  - Validasi Zod pada `skemaRuleQuery`: `q: z.string().trim().max(50).optional()`.
  - Kueri aman menggunakan query builder terparameterisasi + isolasi kepemilikan:
    ```ts
    export async function cariRule(p: Pengguna, q: string) {
      const rows = await prisma.moderationRule.findMany({
        where: {
          ...cakupanRule(p),
          enabled: true,
          title: { contains: q, mode: "insensitive" },
        },
        orderBy: { id: "desc" },
        take: 50,
      });
      return rows.map(serialisasiRule);
    }
    ```
- **Bukti sesudah ([`docs/bukti/a05-sql-sesudah.txt`](../bukti/a05-sql-sesudah.txt)):**
  ```json
  {"data":[]}
  ```
  Payload diperlakukan murni sebagai teks literal parameter *prepared statement*, sementara pencarian normal `q=panel` tetap mengembalikan aturan `#7` milik Ani. Parameter opsional `q` juga disinkronkan pada kontrak [`docs/api/openapi.yaml`](../api/openapi.yaml).

### B. Stored XSS pada Deskripsi Aturan (`components/rules/RulesPage.tsx`)
- **Kode rentan sementara (`// LAB, RENTAN`):**
  ```tsx
  <p
    className="mt-1 text-xs leading-5 text-slate-500"
    dangerouslySetInnerHTML={{ __html: rule.description.replaceAll("\n", "<br>") }}
  />
  ```
- **Payload uji:** `<img src=x onerror="alert('XSS ' + document.domain)">` disimpan pada deskripsi aturan `#7` milik Ani.
- **Bukti sebelum:** Saat Ani membuka `http://localhost:3000/rules`, Chromium mengeksekusi dialog **`alert("XSS localhost")`** dan menyisipkan elemen `<img src="x" onerror="alert('XSS ' + document.domain)">` langsung ke DOM (terdokumentasi pada [`docs/bukti/a05-xss-sebelum.png`](../bukti/a05-xss-sebelum.png) dan [`docs/bukti/a05-xss-sebelum.json`](../bukti/a05-xss-sebelum.json)).

  ![Bukti Sebelum Stored XSS](../bukti/a05-xss-sebelum.png)

- **Kode perbaikan ([`components/rules/RulesPage.tsx`](../../components/rules/RulesPage.tsx)):**
  ```tsx
  {/* AMAN: React meng-escape teks; baris baru diatur oleh CSS */}
  <p className="mt-1 whitespace-pre-line text-xs leading-5 text-slate-500">
    {rule.description}
  </p>
  ```
- **Bukti sesudah:** Setelah dimuat ulang, **0 dialog muncul**, **0 elemen `<img>` terinjeksi**, **0 galat Console**, dan payload tampil utuh sebagai teks biasa ([`docs/bukti/a05-xss-sesudah.png`](../bukti/a05-xss-sesudah.png) & [`docs/bukti/a05-xss-sesudah.json`](../bukti/a05-xss-sesudah.json)).

  ![Bukti Sesudah Stored XSS](../bukti/a05-xss-sesudah.png)

- **Audit kode (`git grep`):** `git grep -n "dangerouslySetInnerHTML\|queryRawUnsafe\|executeRawUnsafe\|LAB, RENTAN\|LAB, SEMENTARA" -- app lib components scripts tests` menghasilkan **0 temuan** (exit code 1).

---

## 4. Konfigurasi dan Rantai Pasok (A02, A03)

### A. Security Headers & CSP (A02)
Konfigurasi header keamanan dipasang terpusat di [`next.config.ts`](../../next.config.ts) (`poweredByHeader: false` dan `async headers()` untuk `source: "/(.*)"`) dan diverifikasi otomatis oleh [`scripts/cek-header.mjs`](../../scripts/cek-header.mjs). *(Catatan transparan: header telah terpasang sejak hardening `v0.3`, sehingga pengujian sebelum mereproduksi kondisi bawaan Next.js dengan menonaktifkan sementara `headers()` & `poweredByHeader` guna membuktikan `cek-header.mjs` akurat mendeteksi celah.)*

- **Bukti sebelum ([`docs/bukti/a02-sebelum.txt`](../bukti/a02-sebelum.txt), exit code `1`):**
  ```text
  HILANG content-security-policy
  HILANG x-content-type-options
  HILANG referrer-policy
  HILANG permissions-policy
  BOCOR  x-powered-by: Next.js
  ```
- **Bukti sesudah ([`docs/bukti/a02-sesudah.txt`](../bukti/a02-sesudah.txt), exit code `0`):**
  ```text
  OK     content-security-policy
  OK     x-content-type-options
  OK     referrer-policy
  OK     permissions-policy
  ```
- **Kebijakan CSP & Keputusan Teknis:**
  ```text
  default-src 'self'; script-src 'self' 'unsafe-inline'[ 'unsafe-eval' saat dev];
  style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://i.ytimg.com https://img.youtube.com;
  font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self';
  form-action 'self'; frame-ancestors 'none'
  ```
  - **CSP statis dibanding berbasis nonce:** Dipilih CSP statis di `next.config.ts` agar fitur Next.js 16 `cacheComponents: true` & `partialPrefetching: true` tetap bekerja optimal (CSP nonce di `proxy.ts` memaksa seluruh halaman dirender dinamis setiap permintaan). Keterbatasan `'unsafe-inline'` (terbukti pada reproduksi XSS di atas) dimitigasi oleh auto-escaping React (0 `dangerouslySetInnerHTML`) dan dicatat sebagai risiko residual.
  - **`'unsafe-eval'` kondisional (`isDev`):** Hanya aktif saat `NODE_ENV === "development"` untuk kebutuhan debug Turbopack/React, dan otomatis hilang pada build produksi.
  - **Allowlist `img-src` YouTube:** Mengizinkan `https://i.ytimg.com` dan `https://img.youtube.com` secara spesifik untuk thumbnail `KartuYoutubeOembed` sehingga halaman `/rules` bebas pelanggaran CSP di Console.

### B. Pemeriksaan Secrets & Audit Dependensi (A03)
- **Pemeriksaan Secrets:**
  - `git ls-files | Select-String -Pattern "\.env"` → hanya **`.env.example`** yang terlacak Git.
  - `git log --all --oneline -- .env .env.local` → **kosong** (tidak pernah masuk riwayat commit).
  - Pemeriksaan `NEXT_PUBLIC_` pada `.env.local` → **kosong** (tidak ada kredensial yang terpapar ke bundel klien).
  - Folder `.lab/` tercatat di [`.gitignore`](../../.gitignore) dan diverifikasi tidak muncul pada `git status`.
- **Audit Dependensi & Integritas Lockfile ([`docs/bukti/a03-sebelum.txt`](../bukti/a03-sebelum.txt) & [`docs/bukti/a03-sesudah.txt`](../bukti/a03-sesudah.txt)):**
  - `npm ci` lulus (exit code `0`): memasang ulang 560 paket persis dari `package-lock.json` dan menghasilkan Prisma Client `7.10.1`.
  - `npm audit signatures` lulus (exit code `0`): **560 paket memiliki tanda tangan registri terverifikasi** dan **179 paket memiliki atestasi terverifikasi**.
  - `npm ls next` → **`next@16.5.3`** (sudah menambal 16 advisori dari `16.3.6` termasuk kerentanan `"use cache"`).
  - **Triase temuan `npm audit --omit=dev --audit-level=high`:** Tersisa **0 Critical** dan 1 rantai *high* (`effect <=3.22.0`, `GHSA-7589-6fvf-x4pw`) yang ditarik oleh `@prisma/config` → `prisma@7.10.1`. `npm audit fix --force` **sengaja tidak dijalankan** karena akan menurunkan Prisma ke `6.12.0` (*breaking change* terhadap `prisma.config.ts`). Risiko runtime sangat rendah karena `@prisma/config` hanya dipakai oleh CLI Prisma saat migrasi/generate, bukan saat memproses masukan HTTP pengguna; pembaruan dipantau melalui `.github/dependabot.yml`.

---

## 5. Autentikasi dan Log Keamanan (A07, A09)

### A. Rate Limiting Login pada `/api/auth/sign-in/email` (A07)
- **Bukti sebelum ([`docs/bukti/a07-sebelum.txt`](../bukti/a07-sebelum.txt)):** Saat pembatasan laju Better Auth nonaktif pada mode dev (`rateLimit.enabled: false`), 8 percobaan login salah berturut-turut seluruhnya dijawab:
  ```text
  401, 401, 401, 401, 401, 401, 401, 401
  ```
  Pengujian terhadap email terdaftar (`budi@contoh.test`) dan tidak terdaftar (`tidakada@contoh.test`) sama-sama mengembalikan pesan identik `{"message":"Invalid email or password","code":"INVALID_EMAIL_OR_PASSWORD"}` sehingga keberadaan akun tidak bocor.
- **Perbaikan ([`lib/auth.ts`](../../lib/auth.ts)):** Menambahkan aturan khusus `customRules` pada `rateLimit`:
  ```ts
  rateLimit: {
    enabled: true, // aktif di development maupun produksi (OWASP A07:2025)
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
    },
  },
  ```
- **Bukti sesudah ([`docs/bukti/a07-sesudah.txt`](../bukti/a07-sesudah.txt)):** 8 percobaan salah berturut-turut dijawab:
  ```text
  401, 401, 401, 401, 401, 429, 429, 429
  ```
  Respons `429` menyertakan header **`x-retry-after: 60`**.
- **Keputusan Teknis:** Batas 5 percobaan per 60 detik per IP selaras dengan rate limiter Server Action di [`lib/rate-limit.ts`](../../lib/rate-limit.ts) dan aturan deteksi `DET-01` (`security/detection/DET-01-app-password-guessing.yml`), sehingga tetap meloloskan pengguna sah yang salah ketik 1–3 kali namun cepat meredam *brute-force*. Keterbatasan penyimpanan in-memory (hitungan hilang saat server restart dan tidak berbagi lintas kontainer) dicatat untuk dimigrasikan ke Redis pada Final Project.

### B. Log Keamanan Terstruktur Tanpa Data Sensitif (A09)
- **Arsitektur terpusat & bebas *double-logging*:**
  - Pencatatan terstruktur dikonsolidasikan di [`lib/security-log.ts`](../../lib/security-log.ts) (`catatPeristiwaKeamanan` dengan `JSON.stringify`, penyaring `FIELD_TERLARANG`, serta `samarkanAkun` berbasis hash SHA-256 12-hex).
  - Kegagalan login dan rate limit pada `POST /api/auth/sign-in/email` dicatat oleh wrapper [`app/api/auth/[...all]/route.ts`](../../app/api/auth/%5B...all%5D/route.ts) (sengaja tidak diduplikasi ke `hooks.after` Better Auth agar tidak terjadi *double-logging* yang menggeser ambang alert `DET-01` `count() by ip > 10`).
  - Penolakan IDOR `404` pada `PATCH` dan `DELETE /api/v1/rules/[id]` kini dicatat sebagai peristiwa `"access.denied"` (terpisah dari `"access.forbidden"` pada `DET-04` agar tidak memicu *false positive* rute admin).
- **Bukti sesudah ([`docs/bukti/a09-sesudah.txt`](../bukti/a09-sesudah.txt)):**
  ```json
  {"time":"2026-12-21T11:27:43.131Z","waktu":"2026-12-21T11:27:43.131Z","level":"warn","kategori":"security","event":"auth.login.failed","peristiwa":"auth.login.failed","rute":"/api/auth/sign-in/email","ip":"::1","account":"0c07863937b1","alasan":"kredensial-tidak-cocok","status":401}
  {"time":"2026-12-21T11:27:44.335Z","waktu":"2026-12-21T11:27:44.335Z","level":"warn","kategori":"security","event":"auth.login.rate_limited","peristiwa":"auth.login.rate_limited","rute":"/api/auth/sign-in/email","ip":"::1","account":"0c07863937b1","alasan":"better-auth-rate-limited","status":429}
  {"time":"2026-12-21T11:27:48.670Z","waktu":"2026-12-21T11:27:48.670Z","level":"warn","kategori":"security","event":"access.denied","peristiwa":"access.denied","rute":"PATCH /api/v1/rules/[id]","userId":"DQ1L0exWbXGZ9r53ahbPmvvau4I5Jawz","peran":"MODERATOR","targetId":"7","alasan":"objek-tidak-ditemukan-atau-bukan-milik","status":404}
  ```
- **Data yang dicatat:** `time`/`waktu` (ISO 8601 UTC), `level`, `kategori`, `event`, `rute`, `ip`, `userId` / `account` (hash SHA-256 12-hex), `peran`, `targetId`, `alasan`, dan `status`.
- **Data yang sengaja TIDAK dicatat:** Kata sandi (`password`/`kataSandi`), isi cookie, token sesi (`session_token`), `BETTER_AUTH_SECRET`, kunci API, maupun alamat email lengkap.

---

## 6. Ringkasan Risiko dan Uji Regresi Akhir

- **Tabel risiko lengkap:** Lihat [`docs/keamanan.md`](../keamanan.md) Bagian 2 (memuat pemetaan 8 kategori OWASP Top 10:2025 serta tabel bukti sebelum dan sesudah untuk **6 kategori lab**: A01, A02, A03, A05, A07, A09).
- **Risiko residual yang belum ditutup pada lingkungan lokal:**
  1. Penyimpanan *rate limiter* masih *in-memory* (reset saat server restart; perlu Redis/Upstash untuk multi-instance di produksi).
  2. CSP masih statis dengan `'unsafe-inline'` demi kompatibilitas `cacheComponents: true` (pertahanan utama XSS tetap auto-escaping React; evaluasi CSP nonce pada Final Project).
  3. Header HSTS dan flag cookie `Secure` baru berlaku penuh saat diakses lewat HTTPS pada deployment produksi (pekan 14–16).
  4. Paket transitif CLI dev-only `effect <=3.22.0` via `@prisma/config` menunggu rilis minor Prisma 7.x.

### Rekap Uji Regresi Akhir (Kondisi Bersih)
| Pemeriksaan | Perintah | Hasil |
| :--- | :--- | :--- |
| TypeScript | `npx tsc --noEmit` | **LULUS** (exit code `0`) |
| ESLint | `npm run lint` | **LULUS** (exit code `0`) |
| Suite Vitest penuh | `npm run test:run` | **LULUS** (**12/12 files, 98/98 tests**, termasuk `rule-idor.test.ts`) |
| Verifikasi header HTTP | `node scripts/cek-header.mjs` | **LULUS** (exit code `0`, 4/4 `OK`, tanpa `x-powered-by`) |
| Audit kode rentan / sisa `LAB` | `git grep` pada `app lib components scripts tests` | **BERSIH** (0 temuan) |
| Audit dependensi & signature | `npm audit --omit=dev --audit-level=high` & `npm audit signatures` | **TERTRIASE** (0 critical, 560 signature terverifikasi, `next@16.5.3`) |
| Uji KKS RBAC & scrypt (`sec-0.2`) | `npx tsx tests/access_and_password_tests.ts` | **LULUS** (tanpa regresi lintas mata kuliah) |

---

## 7. Catatan Pemanfaatan AI

- **Alat yang digunakan:** Antigravity (model Gemini) pada editor proyek lokal.
- **Perintah utama yang diberikan:**
  1. Menganalisis kesesuaian *Modul 11 Praktikum PAW 2026* dan *Panduan Prompting Antigravity (Dengan Peran Admin)* terhadap arsitektur produk Piloty Comment (`v0.3` / `sec-0.3`) tanpa melakukan perubahan sebelum analisis disetujui.
  2. Mengidentifikasi potensi bentrokan antar-kebutuhan `v0.3`, `sec-0.3` (`DET-01`/`DET-04`), dan Modul 11 (termasuk temuan risiko *double-logging* pada `app/api/auth/[...all]/route.ts` vs `hooks.after`).
  3. Membantu mengeksekusi siklus reproduksi sementara (`// LAB, RENTAN`), mitigasi, pengambilan bukti ke `docs/bukti/`, pembuatan `scripts/cek-header.mjs` & `tests/api/rule-idor.test.ts`, sinkronisasi `docs/api/openapi.yaml`, pembaruan `docs/keamanan.md`, serta penyusunan kerangka `docs/praktikum/modul-11.md` pada working tree sebelum commit.
- **Bagian yang digunakan:** Rancangan pemetaan entitas & pencegahan bentrokan `DET-01`/`DET-04`, implementasi parameter pencarian aman `cariRule`, penambahan `customRules` di `lib/auth.ts`, penambahan log `access.denied`, unit test mock `tests/api/rule-idor.test.ts`, skrip `scripts/cek-header.mjs`, dan penyusunan dokumentasi.
- **Cara memverifikasi:** Setiap klaim dan perubahan diverifikasi secara independen dengan menjalankan perintah nyata di lingkungan lokal: `curl.exe` terhadap server `http://localhost:3000` (menyimpan respons mentah sebelum/sesudah ke `docs/bukti/`), pengujian peramban Chromium (Playwright) untuk membuktikan eksekusi `alert("XSS localhost")` sebelum perbaikan dan tampilan teks murni sesudahnya, pengujian gagal→lulus pada `tests/api/rule-idor.test.ts`, pemeriksaan log JSON server secara langsung, `git grep`, `npx tsc --noEmit`, `npm run lint`, `npm run test:run` (98/98 lulus), `node scripts/cek-header.mjs`, serta inspeksi `git status` dan `git diff` pada working tree sebelum commit.
