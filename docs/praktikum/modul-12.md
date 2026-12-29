# Dokumen Teknis Modul 12 — Pengujian Otomatis

**Nama/NIM   :** Danu Dimas Putra / 105224003 <br>
**Repositori :** [danu44-1/Piloty-Comment](https://github.com/danu44-1/Piloty-Comment/tree/week-12) — branch: `week-12`

## 1. Strategi Pengujian

### Tabel Fitur Inti dan Pembagian Lapisan Pengujian

| Fitur Inti Produk | Unit Test (Vitest — project `unit`) | Integration Test (Vitest — project `integrasi` + PostgreSQL `piloty_uji`) | End-to-End Test (Playwright + `next build`/`next start`) | Skenario Negatif Utama |
| :--- | :--- | :--- | :--- | :--- |
| **Pengelolaan Aturan Moderasi (`ModerationRule`)** | Validasi skema Zod `z.strictObject` (`skemaPostRule`, `skemaPatchRule`, `skemaRuleQuery` di `lib/scheme/api-rule.test.ts`), matriks otorisasi RBAC & `cakupanRule` (`lib/otorisasi.test.ts`), dan mocking Server Action `buatRule`, `hapusRule`, `ubahStatusRule` (`app/rules/actions.test.ts`) + mock anti-IDOR `PATCH /api/v1/rules/[id]` (`tests/api/rule-idor.test.ts`). | Uji langsung DAL `lib/layanan/rules.ts` (`tests/integrasi/dal-rule.test.ts`: `daftarRuleMilik`, `ambilRuleMilik`, `buatRuleMilik`, `ubahRuleMilik`, `hapusRuleMilik`, `cariRule`), Route Handler `/api/v1/rules` & `/api/v1/rules/[id]` (`tests/api/rules.test.ts`, `rules-id.test.ts`, `akses-rule.test.ts`, `keamanan-api.test.ts`), serta Server Action `hapusRule` (`tests/aksi/hapus-rule.test.ts`). | Login 3 akun sintetis (`e2e/auth.setup.ts`), alur inti `MODERATOR` melihat aturan sendiri, membuat aturan baru lewat `FormTambahRule`, dan menghapusnya di `/rules` (`e2e/alur-inti.spec.ts`), serta uji XSS & CSRF (`e2e/keamanan.spec.ts`). | Tanpa login → redirect `/auth/login` & `POST /api/v1/rules` `401` (tidak menambah data di DB); injeksi `pemilikId` pada form & JSON (`422` / diabaikan); IDOR `moderator1` ke aturan ID `9002` milik `moderator2` → `404` tanpa membocorkan judul; payload SQLi `%' OR 1=1 --` → `[]`; payload XSS tampil sebagai teks biasa; CSRF `Origin` lintas situs → `403`. |
| **Autentikasi, Sesi, & Administrasi Pengguna (`ADMIN`)** | Matriks RBAC izin `pengguna:lihat`, `pengguna:ubah-peran`, `pengguna:kelola` (`lib/otorisasi.test.ts`), skema `skemaPostUser`, `skemaPatchUser`, `skemaId`, `skemaUserQuery`, serta *rate limiter* login `lib/rate-limit.ts` (`tests/unit/skema-dan-rate-limit.test.ts`). | Route Handler `/api/v1/users`, `/api/v1/users/[id]`, `/api/v1/users/[id]/sessions` (`tests/api/users.test.ts`, `users-id.test.ts`, `akses-rule.test.ts`, `keamanan-api.test.ts`) dan Server Action `ubahPeran` (`tests/aksi/hapus-rule.test.ts`) termasuk pencabutan sesi atomik di `$transaction`. | Panel `/admin/users` untuk `ADMIN` (`e2e/alur-inti.spec.ts`), penolakan `MODERATOR` & tanpa login (`e2e/akses.spec.ts`), serta *rate limiting* login percobaan ke-6 (`e2e/keamanan.spec.ts`). | Tanpa login ke `/admin/users` → redirect `/auth/login` & `GET /api/v1/users` `401`; `MODERATOR` ke `/admin/users` & `GET`/`POST /api/v1/users` → `403` tanpa membocorkan email `@uji.local`; `ADMIN` menurunkan/menghapus diri sendiri ditolak (`409`); injeksi `role: "ADMIN"` → `422`; 5 kali sandi salah pesan netral, percobaan ke-6 diblokir rate limiter. |
| **Sinkronisasi Kriptografi Hibrida & Audit Kunci (`v0.3-Crypto`)** | Alur kriptografi kunci publik Ed25519 + X25519/HKDF-SHA256/AES-256-GCM (`tests/crypto/alur-utama.test.ts`), siklus hidup kunci & audit rantai (`tests/crypto/fitur-audit-kunci.test.ts`), izin `crypto:*` (`lib/otorisasi.test.ts`), dan skema `lib/scheme/api-crypto.ts` (`tests/unit/skema-dan-rate-limit.test.ts`). | Integrasi penuh `/api/v1/crypto/*` dan sinkronisasi otomatis mutasi Rules (`buatRule` → `ubahStatusRule` → `hapusRule`) ke `CryptoKeyRecord` & `SignedRuleBundle` di PostgreSQL (`tests/crypto/api-crypto.test.ts`). | Verifikasi RBAC endpoint `GET /api/v1/crypto/audit` di peramban nyata: ditolak `403` untuk `MODERATOR` dan `200` untuk `ADMIN` (`e2e/akses.spec.ts`). | *Replay attack* paket ditolak `422`; manipulasi 1 bit ciphertext/AAD ditolak; `MODERATOR` mengakses `POST /api/v1/crypto/keys/rotate` & `GET /api/v1/crypto/audit` → `403`; `Origin` asing → `403`; respons API tidak pernah membocorkan `privateKey`. |
| **Integrasi Eksternal YouTube oEmbed** | Validasi allowlist `skemaYoutubeVideoId` anti-SSRF (`tests/unit/skema-dan-rate-limit.test.ts`), `ambilMetadataYoutube` dengan `fetch` tiruan (`tests/eksternal/youtube.test.ts`), dan Route Handler `/api/v1/youtube/oembed` dengan mock (`tests/api/youtube.test.ts`). | — *(sengaja tidak memanggil layanan YouTube nyata pada integrasi DB agar uji deterministik dan tidak bergantung jaringan eksternal)* | Verifikasi halaman `/rules` tetap beroperasi penuh saat layanan oEmbed gagal/timeout di lingkungan uji (`e2e/alur-inti.spec.ts`). | `videoId` berisi URL internal (`http://169.254.169.254/...`) atau *path traversal* (`../../etc/passwd`) ditolak `422`; upstream 503/timeout mengembalikan fallback `null` & API `503 Problem Details`. |

### Alasan Pemilihan Lapisan untuk Setiap Fitur
1. **Lapisan Unit (cepat, milidetik, tanpa basis data):** Dipakai untuk logika murni dan kontrol validasi yang memiliki banyak kombinasi kasus (batas panjang skema Zod `z.strictObject`, seluruh 24 kombinasi tabel matriks RBAC, algoritma rate limiter, kriptografi Ed25519/X25519, serta isolasi Server Action dengan `vi.mock`). Menguji kombinasi sebanyak ini di E2E akan lambat dan sulit melokalisasi penyebab kegagalan.
2. **Lapisan Integrasi (PostgreSQL `piloty_uji` nyata):** Dipakai untuk membuktikan kueri Prisma pada DAL (`lib/layanan/rules.ts`) dan Route Handler benar-benar menyertakan filter kepemilikan (`...cakupanRule(p)`), menegakkan *unique constraint* (`P2002`), menjalankan `$transaction` pencabutan sesi, serta mengarsipkan rantai audit kriptografi pada basis data nyata. Mock tidak cukup untuk membuktikan kueri SQL/Prisma benar.
3. **Lapisan End-to-End (Playwright terhadap `next build` + `next start`):** Karena Vitest belum mendukung *async Server Component* Next.js secara penuh, halaman `async` (`/rules`, `/admin/users`), alur autentikasi cookie Better Auth (`HttpOnly`), pengalihan `proxy.ts`, *security headers* di `next.config.ts`, serta penolakan HTTP nyata (`401`, `403`, `404` tanpa kebocoran data) dibuktikan langsung di peramban Chromium pada build produksi.
4. **Pemilihan status penolakan HTTP (RFC 9110):** `401 Unauthorized` dipakai untuk permintaan tanpa kredensial/sesi sah; `403 Forbidden` dipakai ketika sesi sah tetapi peran tidak berwenang (`MODERATOR` mengakses fitur `ADMIN`) atau asal permintaan lintas situs (CSRF); `404 Not Found` dipakai untuk akses objek milik pengguna lain (IDOR) agar server tidak membocorkan keberadaan ID objek milik akun lain (*existence oracle*).

---

## 2. Konfigurasi dan Data Uji

### Project Vitest (`vitest.config.mts`) dan Alasan `fileParallelism: false`
- `vitest.config.mts` memisahkan pengujian menjadi dua *project* inline:
  1. **`unit`:** Mencakup `{lib,app,components}/**/*.test.{ts,tsx}`, `tests/unit/**/*.test.ts`, `tests/eksternal/**/*.test.ts`, `tests/api/youtube.test.ts`, `tests/api/rule-idor.test.ts`, `tests/crypto/alur-utama.test.ts`, dan `tests/crypto/fitur-audit-kunci.test.ts`. Tidak menyentuh basis data sehingga berjalan paralel dalam hitungan milidetik–detik.
  2. **`integrasi`:** Mencakup `tests/integrasi/**/*.test.ts`, seluruh uji Route Handler berbasis DB (`tests/api/{rules,rules-id,akses-rule,users,users-id,keamanan-api}.test.ts`), `tests/aksi/**/*.test.ts`, dan `tests/crypto/api-crypto.test.ts`. Memuat variabel `.env.test` melalui `loadEnv(mode, process.cwd(), "")`, mendaftarkan `setupFiles: ["./tests/setup-integrasi.ts"]`, dan menyetel **`fileParallelism: false`**.
- **Alasan `fileParallelism: false` pada project `integrasi`:** Seluruh berkas uji integrasi berbagi satu basis data uji (`piloty_uji`) dan memanggil `bersihkanDb()` pada `beforeEach`. Jika beberapa berkas berjalan paralel secara bersamaan, berkas satu akan menghapus data yang sedang diuji berkas lain atau memicu bentrok *unique constraint* (`email`, `code`). Dengan `fileParallelism: false`, berkas integrasi berjalan berurutan sehingga keadaan awal selalu deterministik.

### Basis Data Uji, Penjaga `DATABASE_URL` 3 Lapis, Fixture, dan Seed Sintetis
- **Basis data terpisah (`piloty_uji`):** Dipisahkan total dari basis data pengembangan (`piloty`) dan dikonfigurasi melalui `.env.test` (diabaikan oleh `.gitignore`, sementara templat contohnya `.env.test.example` di-commit). Pada Modul 12 basis data uji distandarkan dari `piloty_test` menjadi `piloty_uji` agar mematuhi pola wajib `_uji`.
- **Penjaga `DATABASE_URL` tiga lapis (tidak pernah mencetak URL/kredensial):**
  1. `scripts/cek-db-uji.ts` — berjalan di paling awal skrip `npm run db:uji`; keluar dengan kode `1` bila `.env.test` tidak ada atau nama basis data pada `DATABASE_URL` tidak memuat `_uji` (terbukti menolak `piloty_test` dengan exit code `1`).
  2. `tests/setup-integrasi.ts` — meniru modul `server-only` (`vi.mock("server-only", () => ({}))`), melempar galat bila nama basis data pada `DATABASE_URL` tidak memuat `_uji`, dan menutup koneksi `prisma.$disconnect()` pada `afterAll`.
  3. `tests/fixture.ts` (`pastikanDbUji()` di dalam `bersihkanDb()`) — menolak penghapusan tabel bila `DATABASE_URL` tidak mengarah ke basis data `_uji`; juga membersihkan tabel kriptografi (`signedRuleBundle`, `cryptoKeyRecord`) agar tidak tersisa antar-uji.
- **Fixture & Seed Sintetis (`tests/fixture.ts` & `prisma/seed-uji.ts`):**
  - Seluruh akun memakai domain sintetis `@uji.local` (`moderator1@uji.local`, `moderator2@uji.local`, `admin@uji.local`) dan kata sandi dari variabel `SANDI_UJI` (di-hash menggunakan `hashPassword` dari `better-auth/crypto` pada tabel `account`, bukan data nyata).
  - `prisma/seed-uji.ts` menyisipkan 2 aturan sistem (`id: 1, 2`) dan 2 aturan berkepemilikan dengan **ID tetap `9001`** (`moderator1`) dan **`9002`** (`moderator2`), lalu menyinkronkan *sequence* PostgreSQL (`setval`) agar pembuatan aturan baru saat E2E dimulai dari `9003` tanpa bentrok.

### Konfigurasi `playwright.config.ts`
- Memuat `.env.test` melalui `dotenv` (`config({ path: ".env.test" })`) dan meneruskan variabel lingkungan uji (`DATABASE_URL`, `SANDI_UJI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:3100`) ke `webServer`.
- **`setup` project & `storageState`:** Project `setup` (`e2e/auth.setup.ts`) login sekali untuk masing-masing akun (`moderator1`, `moderator2`, `admin`) dan menyimpan cookie sesi ke `playwright/.auth/<akun>.json` (folder masuk `.gitignore`). Project `chromium` bergantung pada `setup` (`dependencies: ["setup"]`), memakai `workers: 1`, `fullyParallel: false`, `forbidOnly: !!process.env.CI`, `retries: process.env.CI ? 2 : 0`, dan `trace: "on-first-retry"`.
- **`webServer`:** Menjalankan `npm run build && npx next start -p 3100` (port terpisah dari `next dev` 3000) dengan `timeout: 180_000` dan `reuseExistingServer: !process.env.CI`.

---

## 3. Hasil Vitest

### Keluaran `npm run test:unit` (Lulus 100%)
```text
 RUN  v5.1.2 C:/Users/dauser/Documents/Kepentingan_Kuliah_sems5/Project_PemWeb_Kriptografi_Keamanan

 ✓  unit  lib/otorisasi.test.ts (26 tests) 13ms
 ✓  unit  tests/crypto/fitur-audit-kunci.test.ts (10 tests) 97ms
 ✓  unit  tests/crypto/alur-utama.test.ts (10 tests) 247ms
 ✓  unit  lib/scheme/api-rule.test.ts (21 tests) 25ms
 ✓  unit  app/rules/actions.test.ts (7 tests) 40ms
 ✓  unit  tests/eksternal/youtube.test.ts (4 tests) 49ms
 ✓  unit  tests/api/youtube.test.ts (3 tests) 13ms
 ✓  unit  tests/unit/skema-dan-rate-limit.test.ts (10 tests) 20ms
 ✓  unit  tests/api/rule-idor.test.ts (3 tests) 20ms

 Test Files  9 passed (9)
      Tests  94 passed (94)
   Duration  1.58s
```

### Keluaran `npm run test:integrasi` (Lulus 100% terhadap `piloty_uji`)
```text
 RUN  v5.1.2 C:/Users/dauser/Documents/Kepentingan_Kuliah_sems5/Project_PemWeb_Kriptografi_Keamanan

 ✓  integrasi  tests/integrasi/dal-rule.test.ts (6 tests) 3800ms
 ✓  integrasi  tests/crypto/api-crypto.test.ts (3 tests)
 ✓  integrasi  tests/api/keamanan-api.test.ts (9 tests) 636ms
 ✓  integrasi  tests/api/users-id.test.ts (9 tests) 559ms
 ✓  integrasi  tests/api/users.test.ts (7 tests)
 ✓  integrasi  tests/aksi/hapus-rule.test.ts (8 tests) 909ms
 ✓  integrasi  tests/api/akses-rule.test.ts (15 tests) 814ms
 ✓  integrasi  tests/api/rules-id.test.ts (6 tests) 589ms
 ✓  integrasi  tests/api/rules.test.ts (6 tests) 536ms

 Test Files  9 passed (9)
      Tests  69 passed (69)
   Duration  18.64s
```
Total gabungan Vitest (`unit` + `integrasi`): **18 berkas uji, 163/163 kasus lulus (0 gagal).**

### Bukti Uji Berubah Merah Ketika Kontrol Dirusak dengan Sengaja

#### Uji Merah 1 — Server Action `buatRule` (`app/rules/actions.ts`)
Sumber pemilik pada `buatRule` sementara diubah agar mengambil `id` dari `String(fd.get("pemilikId"))` alih-alih `p.id` dari sesi. Saat `npm run test:unit` dijalankan ulang, uji langsung berubah merah:
```text
 FAIL   unit  app/rules/actions.test.ts > Server Action buatRule (unit test terisolasi dengan vi.mock) > pemilik diambil dari sesi, bukan dari formulir (pemilikId liar diabaikan)
AssertionError: expected "vi.fn()" to be called with arguments: [ ObjectContaining{…}, …(1) ]

Received:
  1st vi.fn() call:
@@ -1,8 +1,8 @@
  [
    {
-     "id": "u-1",
+     "id": "u-2",
      "peran": "MODERATOR",
    },

 Test Files  1 failed | 8 passed (9)
      Tests  1 failed | 93 passed (94)
```
Kode `app/rules/actions.ts` kemudian dikembalikan dan `npm run test:unit` lulus kembali (`94/94`).

#### Uji Merah 2 — DAL `ambilRuleMilik` (`lib/layanan/rules.ts`)
Filter kepemilikan `...cakupanRule(p)` pada klausa `where` fungsi `ambilRuleMilik` sementara dihapus (`where: { id }`). Saat `tests/integrasi/dal-rule.test.ts` dijalankan ulang, uji anti-IDOR langsung berubah merah:
```text
 FAIL   integrasi  tests/integrasi/dal-rule.test.ts > DAL ModerationRule (lib/layanan/rules.ts) terhadap basis data uji > ambilRuleMilik mengembalikan null untuk aturan milik pengguna lain (anti-IDOR)
AssertionError: expected { id: 9069, …(8) } to be null

- Expected:
null

+ Received:
{
  "category": "spam",
  "code": "rahasia-mod-b",
  "id": 9069,
  "pemilikId": "uji-moderator-b-2e88e77c",
  "title": "Aturan Rahasia B"
}

 Test Files  1 failed (1)
      Tests  1 failed | 5 passed (6)
```
Kode `lib/layanan/rules.ts` kemudian dikembalikan dan seluruh integration test lulus kembali (`69/69`).

---

## 4. Hasil Playwright

### Keluaran Eksekusi E2E (Build Produksi `next build && next start -p 3100`)
```text
Seed uji selesai: 3 akun sintetis (@uji.local) dan 4 aturan moderasi (ID tetap 9001 & 9002).

Running 17 tests using 1 worker

  ok  1 [setup] › e2e\auth.setup.ts:6:3 › masuk sebagai moderator1 (2.1s)
  ok  2 [setup] › e2e\auth.setup.ts:6:3 › masuk sebagai moderator2 (873ms)
  ok  3 [setup] › e2e\auth.setup.ts:6:3 › masuk sebagai admin (646ms)
  ok  4 [chromium] › e2e\akses.spec.ts:6:3 › Tanpa login (Unauthenticated) › halaman /rules dan /admin/users dialihkan ke /auth/login (434ms)
  ok  5 [chromium] › e2e\akses.spec.ts:16:3 › Tanpa login (Unauthenticated) › POST /api/v1/rules ditolak 401 dan tidak menambah aturan di basis data (633ms)
  ok  6 [chromium] › e2e\akses.spec.ts:50:3 › Tanpa login (Unauthenticated) › GET /api/v1/users ditolak 401 RFC 9457 (165ms)
  ok  7 [chromium] › e2e\akses.spec.ts:62:3 › Sebagai moderator1 (Peran salah & Anti-IDOR) › peran salah: halaman /admin/users menampilkan 403 tanpa daftar email (719ms)
  ok  8 [chromium] › e2e\akses.spec.ts:71:3 › Sebagai moderator1 (Peran salah & Anti-IDOR) › peran salah: GET dan POST /api/v1/users ditolak 403 tanpa bocor email (214ms)
  ok  9 [chromium] › e2e\akses.spec.ts:93:3 › Sebagai moderator1 (Peran salah & Anti-IDOR) › peran salah: GET /api/v1/crypto/audit ditolak 403 untuk MODERATOR (168ms)
  ok 10 [chromium] › e2e\akses.spec.ts:103:3 › Sebagai moderator1 (Peran salah & Anti-IDOR) › objek milik moderator2 (ID 9002) menghasilkan 404 tanpa data pada GET, PATCH, dan DELETE (297ms)
  ok 11 [chromium] › e2e\akses.spec.ts:143:3 › Sebagai admin (Kontrol positif) › daftar pengguna dan audit kriptografi dapat dibaca (200) (359ms)
  ok 12 [chromium] › e2e\alur-inti.spec.ts:6:3 › Alur Inti MODERATOR (Moderation Rules) › melihat aturan milik sendiri, tidak melihat milik moderator lain, serta membuat dan menghapus aturan (7.9s)
  ok 13 [chromium] › e2e\alur-inti.spec.ts:42:3 › Alur Inti ADMIN (Manajemen Pengguna & Peran) › admin dapat membuka /admin/users dan melihat daftar pengguna sintetis (575ms)
  ok 14 [chromium] › e2e\keamanan.spec.ts:4:3 › Pengujian Keamanan Dasar OWASP Top 10:2025 › A02: security headers terpasang dan X-Powered-By dihapus (77ms)
  ok 15 [chromium] › e2e\keamanan.spec.ts:22:5 › Pengujian Keamanan Dasar OWASP Top 10:2025 › A05 & A01: XSS Escaping dan CSRF Origin pada sesi sah › A05: payload XSS pada aturan moderasi tampil sebagai teks biasa dan tidak dieksekusi (1.1s)
  ok 16 [chromium] › e2e\keamanan.spec.ts:49:5 › Pengujian Keamanan Dasar OWASP Top 10:2025 › A05 & A01: XSS Escaping dan CSRF Origin pada sesi sah › A01: POST API dari Origin lintas situs ditolak 403 meski cookie sesi sah (44ms)
  ok 17 [chromium] › e2e\keamanan.spec.ts:76:5 › Pengujian Keamanan Dasar OWASP Top 10:2025 › A07: Pesan Galat Netral dan Rate Limiting Login › 5 percobaan login salah mengembalikan pesan netral, percobaan ke-6 diblokir rate limiter (1.8s)

  17 passed (55.8s)
```

### Tangkapan Layar Laporan HTML Playwright
> *(Jalankan `npx playwright show-report` untuk membuka `playwright-report/index.html`, lalu simpan tangkapan layar ke `docs/image/img_praktikum/week-12/playwright-report.png` dan tautkan di bawah ini.)*
>
> ![Laporan HTML Playwright Modul 12](../../docs/image/img_praktikum/week-12/laporan-playwright.png)

### Tabel Skenario Akses Tidak Sah (dan Kontrol Positif)

| Skenario | Permintaan | Akun | Status Diharapkan | Status Aktual | Asersi Tambahan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Tanpa login (halaman) | `GET /rules`, `GET /admin/users` | Tanpa sesi (`cookies: []`) | Dialihkan ke `/auth/login` | Dialihkan ke `/auth/login` | URL akhir cocok `/\/auth\/login/` |
| Tanpa login (API mutasi) | `POST /api/v1/rules` | Tanpa sesi (`cookies: []`) | `401` | `401` | `application/problem+json` & verifikasi via admin tidak ada aturan baru (`tanpa-sesi-e2e`) di DB |
| Tanpa login (API admin) | `GET /api/v1/users` | Tanpa sesi (`cookies: []`) | `401` | `401` | `application/problem+json` |
| Peran salah (halaman) | `GET /admin/users` | `moderator1@uji.local` (`MODERATOR`) | Tampil `403 Forbidden` | Tampil `403 Forbidden` | Teks `moderator2@uji.local` tidak tampil |
| Peran salah (API pengguna) | `GET /api/v1/users`, `POST /api/v1/users` | `moderator1@uji.local` (`MODERATOR`) | `403` | `403` | `application/problem+json` & respons tidak memuat `@uji.local` |
| Peran salah (API audit kripto) | `GET /api/v1/crypto/audit` | `moderator1@uji.local` (`MODERATOR`) | `403` | `403` | `application/problem+json` |
| Objek milik pengguna lain (IDOR) | `GET`, `PATCH`, `DELETE /api/v1/rules/9002` | `moderator1@uji.local` (`MODERATOR`) | `404` | `404` | Respons tidak memuat `"Blokir Tautan Phishing (Mod 2)"` & verifikasi via `moderator2` data tetap utuh (`200`) |
| CSRF lintas situs | `POST /api/v1/rules` (`Origin: https://jahat.example`) | `moderator1@uji.local` (`MODERATOR`) | `403` | `403` | `type` memuat `csrf-origin-mismatch` |
| Kontrol positif (API admin) | `GET /api/v1/users`, `GET /api/v1/crypto/audit` | `admin@uji.local` (`ADMIN`) | `200` | `200` | Daftar pengguna memuat `admin@uji.local` |

---

## 5. Cakupan Kode dan Audit Dependensi

### Ringkasan Laporan Cakupan (`npm run test:cakupan`)
Ambang batas pada `vitest.config.mts`: **`lines: 70%`, `branches: 60%`** — **seluruhnya terpenuhi (exit code `0`)**:

```text
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-------------------|---------|----------|---------|---------|-------------------
All files          |   80.56 |    70.19 |   88.09 |   80.96 |
 app/admin/users   |   88.88 |       65 |     100 |    92.3 |
  actions.ts       |   88.88 |       65 |     100 |    92.3 | 57,87
 app/rules         |   85.96 |    61.11 |     100 |      88 |
  actions.ts       |   85.96 |    61.11 |     100 |      88 | 33,56-62,93,130
 lib               |     100 |      100 |     100 |     100 |
  otorisasi.ts     |     100 |      100 |     100 |     100 |
  rate-limit.ts    |     100 |      100 |     100 |     100 |
 lib/api           |    92.3 |    71.73 |   84.61 |    92.1 |
  origin.ts        |     100 |    92.85 |     100 |     100 | 18
  problem-details  |   85.71 |     62.5 |   83.33 |      85 | 74,112,223
 lib/crypto        |   77.36 |    67.11 |   86.58 |   77.64 |
  bundle-flow.ts   |   90.09 |    83.58 |     100 |   91.42 | ...62,267,308,417
  canonical.ts     |   79.74 |    75.38 |     100 |   79.22 | ...59,173,192,195
  hybrid.ts        |    86.2 |    71.42 |     100 |    86.2 | ...92,220,224,237
  keys.ts          |   68.18 |    48.83 |   76.19 |   67.61 | ...68-273,301,346
  service.ts       |   66.42 |    51.38 |   73.91 |   66.92 | ...90-392,488-499
  signing.ts       |   86.66 |      100 |     100 |   86.66 | 42,82
 lib/eksternal     |   84.61 |     90.9 |     100 |   84.61 |
  youtube.ts       |   84.61 |     90.9 |     100 |   84.61 | 41-42,52-53
 lib/layanan       |   73.68 |      100 |    87.5 |   72.22 |
  rules.ts         |   73.68 |      100 |    87.5 |   72.22 | 62-71
 lib/scheme        |   86.95 |    81.81 |   88.88 |   86.95 |
  api-crypto.ts    |    87.5 |      100 |       0 |    87.5 | 17
  api-rule.ts      |     100 |      100 |     100 |     100 |
  api-user.ts      |   84.37 |    79.48 |     100 |   84.37 | 36,41,75,80,139
```

**Analisis baris yang belum tercakup:**
- `lib/layanan/rules.ts` baris `62-71` adalah fungsi `daftarAturanModerasi()` yang memakai direktif `"use cache"` Next.js (`cacheLife`/`cacheTag`) dan dibuktikan pada runtime build produksi Playwright, bukan Vitest node.
- `app/rules/actions.ts` baris `33, 56-62, 93, 130` merupakan cabang defensif `boleh(...)` untuk peran masa depan tanpa izin `rule:*` (saat ini kedua peran `MODERATOR` & `ADMIN` memiliki izin `rule:*` sesuai matriks akses) serta cabang tangkapan galat Prisma `P2002` pada Server Action (jalur `P2002` sudah diuji pada Route Handler).
- `app/admin/users/actions.ts` baris `57, 87` adalah cabang galat validasi `SkemaUbahPeran` dan target `userId` tidak ditemukan.
- `lib/crypto/keys.ts` dan `lib/crypto/service.ts` menyisakan cabang *fallback* pemuatan kunci dari environment variable `PILOTY_SIGNING_PRIVATE_KEY_HEX` dan `PILOTY_WORKER_X25519_PRIVATE_KEY_HEX` (tidak disetel pada `.env.test` demi *zero secrets*).

### Keluaran `npm audit` dan Tindak Lanjutnya
Perintah: `npm audit --omit=dev --audit-level=high` → tersimpan pada [`docs/bukti/audit-modul-12.txt`](../bukti/audit-modul-12.txt) (kode keluar: `1`, **0 critical**, 4 high pada satu rantai dependensi CLI `prisma@7.10.1`):
- `effect <=3.22.0` (`GHSA-7589-6fvf-x4pw`, ReDoS pada `Schema.TemplateLiteral`) melalui `@prisma/config` → `prisma@7.10.1`.
- `mysql2 <=3.24.6` (`GHSA-f763-mv98-7rv9`, SQLi mode `NO_BACKSLASH_ESCAPES`) melalui `prisma@7.10.1`.
- **Tindak lanjut & mitigasi (juga dicatat di [`docs/keamanan.md`](../keamanan.md)):**
  1. `npm audit fix --force` **tidak dijalankan** karena menaikkan `prisma` ke versi mayor `8.0.1` (*breaking change*).
  2. **Risiko runtime web sangat rendah / tidak berlaku:** Aplikasi memakai PostgreSQL (`@prisma/adapter-pg`), **tidak menggunakan `mysql2`** sama sekali, dan `@prisma/config` hanya dijalankan oleh CLI Prisma saat migrasi/generate (bukan pada server HTTP produksi Next.js).
  3. Pembaruan akan diterapkan secara otomatis begitu rilis minor Prisma 7.x yang kompatibel menambal dependensi transitif tersebut melalui PR Dependabot.

### Isi `.github/dependabot.yml`
```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5
```

---

## 6. Kendala dan Penyelesaian

| No | Kendala Nyata yang Ditemui | Penyelesaian |
| :-: | :--- | :--- |
| 1 | **Bentrok binary CLI `dotenv` (`dotenv@18.0.9` vs `dotenv-cli@11.1.0`):** Perintah `dotenv -e .env.test -- ...` gagal dengan pesan *usage* `dotenv run` karena `dotenv@18.0.9` di `dependencies` menimpa binary `dotenv` milik `dotenv-cli`. | Mengganti pemanggilan di skrip `package.json` (`db:uji`, `db:test`) menjadi binary eksplisit `dotenv-cli -e .env.test -- ...` sehingga pemuatan `.env.test` berjalan konsisten di Windows maupun Linux/CI. |
| 2 | **Impor `"server-only"` pada `lib/db/prisma.ts` saat menjalankan `prisma/seed-uji.ts` lewat `tsx`:** `tests/fixture.ts` mengimpor `prisma` dari `@/lib/db/prisma` yang berpelindung `import "server-only"`. | Menjalankan `tsx` dengan flag resmi Node.js `--conditions=react-server` pada skrip `db:uji` (`tsx --conditions=react-server prisma/seed-uji.ts`) tanpa menghapus `import "server-only"` dari kode produk. |
| 3 | **Plugin `nextCookies()` Better Auth di luar konteks HTTP Next.js:** Pembuatan akun uji berulang melalui `auth.api.signUpEmail` di luar *request scope* Next.js rentan bentrok dengan `next/headers` (`cookies()`) dan *rate limiter*. | Pada `tests/fixture.ts`, akun sintetis dibuat secara atomik via `prisma.$transaction` menggunakan `hashPassword` resmi dari `better-auth/crypto` pada tabel `user` + `account` (`providerId: "credential"`), terbukti kompatibel 100% dengan login web Playwright Better Auth. |
| 4 | **Penjaga agen AI Prisma 7 pada `prisma migrate reset --force`:** Prisma menolak menjalankan `prisma migrate reset --force` saat dipanggil dari lingkungan agen AI (`Error: Prisma Migrate detected that it was invoked by Antigravity`). | Tidak mengakali penjaga Prisma; eksekusi `npm run db:uji` (termasuk `CI=1 npm run uji:semua`) dijalankan langsung oleh mahasiswa pada terminal lokal setelah guard `scripts/cek-db-uji.ts` memastikan targetnya adalah `piloty_uji`. |
| 5 | **Standarisasi nama basis data uji (`piloty_test` → `piloty_uji`) dan variabel `SANDI_UJI`:** `.env.test` sebelumnya mengarah ke `piloty_test` sehingga ditolak penjaga `_uji` (`scripts/cek-db-uji.ts` keluar dengan kode `1`). | Mengubah nama basis data uji menjadi `piloty_uji` (tetap 2 basis data: `piloty` + `piloty_uji`), menambahkan `SANDI_UJI` di `.env.test`, serta menyediakan templat `.env.test.example`. |
| 6 | **Peringatan `next start` dengan `output: standalone`:** Saat Playwright menjalankan `webServer` (`npm run build && npx next start -p 3100`), Next.js mencetak peringatan karena `next.config.ts` memuat `output: "standalone"` (dari deployment Docker Tugas 3 KKS), namun server tetap berjalan normal dan seluruh 17/17 E2E lulus. | Dicatat sebagai observasi; `output: "standalone"` dipertahankan agar tidak memengaruhi konfigurasi `Dockerfile` produksi. |

---

## 7. Catatan Pemanfaatan AI

- **Alat yang digunakan:** Antigravity (asisten pengodean AI di lingkungan editor lokal).
- **Perintah utama yang diberikan:**
  1. Analisis kesesuaian PDF Modul 12 dan `prompt-modul-12.md` terhadap kondisi repositori Piloty Comment sebelum melakukan perubahan apa pun.
  2. Konfigurasi dua project Vitest (`unit` dan `integrasi`), coverage v8, penjaga basis data uji (`scripts/cek-db-uji.ts`, `tests/setup-integrasi.ts`, `tests/fixture.ts`), unit test skema Zod/RBAC/Server Action dengan `vi.mock`, integration test DAL, `prisma/seed-uji.ts`, serta penyelarasan E2E Playwright dan penyusunan dokumen teknis.
- **Bagian yang dibantu AI:** Pemetaan struktur uji terhadap 15 suite eksisting, pembuatan kerangka `vitest.config.mts`, `scripts/cek-db-uji.ts`, `tests/setup-integrasi.ts`, `tests/fixture.ts`, `lib/scheme/api-rule.test.ts`, `lib/otorisasi.test.ts`, `app/rules/actions.test.ts`, `tests/integrasi/dal-rule.test.ts`, `prisma/seed-uji.ts`, penguatan asersi `e2e/akses.spec.ts`, dan penyusunan draf `docs/praktikum/modul-12.md`.
- **Cara memverifikasi seluruh keluaran AI:**
  1. Memverifikasi penjaga basis data uji dengan menjalankannya terhadap `.env.test` lama (`piloty_test`) hingga terbukti gagal (exit code `1`) sebelum mengubah ke `piloty_uji`.
  2. Menjalankan `npm run db:uji` secara mandiri di terminal pengguna untuk menerapkan 6 migrasi dan seed sintetis pada `piloty_uji`.
  3. Melakukan **dua eksperimen uji merah** dengan merusak kontrol produk secara sengaja: (a) mengubah sumber pemilik pada `buatRule` (`app/rules/actions.ts`) → unit test gagal (`"u-2"` alih-alih `"u-1"`), dan (b) menghapus `...cakupanRule(p)` pada `ambilRuleMilik` (`lib/layanan/rules.ts`) → integration test DAL gagal (mengembalikan objek milik `moderator-b` alih-alih `null`), lalu mengembalikan kode dan memeriksa `git diff` kedua berkas tersebut kosong.
  4. Menjalankan seluruh suite pengujian (`npm run test:unit`, `npm run test:integrasi`, `npm run test:cakupan`, Playwright E2E, `tsc --noEmit`, `npm run lint`, dan `npm audit --omit=dev --audit-level=high`) serta meninjau seluruh diff pada *working tree* sebelum commit.
