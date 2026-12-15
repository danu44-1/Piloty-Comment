# Dokumen Teknis Modul 10 — Autentikasi dan Otorisasi

**Nama/NIM :** Danu Dimas Putra / 105224003  
**Repositori :** [danu44-1/Piloty-Comment](https://github.com/danu44-1/Piloty-Comment/tree/week-10) — branch: `week-10`  
**Pustaka :** `better-auth 1.7.30` (dengan `@prisma/adapter-pg 7.10.1`, `next 16.3.6`, `zod 4.6.7`, `vitest 5.1.2`)

---

> **Klarifikasi Penyesuaian terhadap Contoh Modul 10:**  
> Mengacu pada ketentuan Modul 10 (*Bagian D.3 hal. 5*: penyesuaian nama peran dan entitas dengan produk masing-masing), implementasi pada **Piloty Comment** (platform moderasi komentar video YouTube) memetakan contoh generik modul tanpa mengurangi satu pun kompetensi teknis maupun syarat rubrik:
> - **Peran produk:** Menggunakan **`MODERATOR`** (peran default pendaftar publik) dan **`ADMIN`** (administrator / pemilik penuh) menggantikan `PENGGUNA` / `ADMIN`, konsisten dengan domain moderasi YouTube dan dokumentasi keamanan produk sebelumnya (`security/access-tests.md`).
> - **Entitas berkepemilikan:** Menggunakan **`ModerationRule`** dengan kolom `pemilikId String?` menggantikan entitas `Item`, serta mempertahankan aturan bawaan sistem (`pemilikId = null`) agar hanya dapat dikelola `ADMIN`.
> - **Konvensi rute produk:** Mempertahankan rute yang sudah konsisten sejak Modul 4–9 — `/auth/login`, `/auth/signup`, `/rules`, `/settings`, `/api/v1/rules`, `/api/v1/rules/[id]`, dan `/api/v1/users*` — serta menambahkan halaman pengayaan khusus admin **`/admin/users`**.

---

## 1. Rancangan Autentikasi

### A. Metode Masuk, Strategi Sesi, Masa Berlaku, dan Atribut Cookie
- **Metode masuk:** Email dan kata sandi menggunakan **Better Auth 1.7.30** yang dikonfigurasi pada `lib/auth.ts` dengan adaptor `prismaAdapter(prisma, { provider: "postgresql" })`, endpoint tunggal `app/api/auth/[...all]/route.ts` (`toNextJsHandler(auth)`), dan plugin `nextCookies()` pada posisi terakhir agar pemanggilan `auth.api.signInEmail` / `auth.api.signUpEmail` / `auth.api.signOut` dari Server Action otomatis menyetel dan menghapus cookie sesi.
- **Strategi sesi:** *Database-backed session* pada tabel `session` PostgreSQL (`User`, `Session`, `Account`, `Verification`). Karena sesi tercatat di basis data, sesi dapat dicabut seketika dengan menghapus barisnya (termasuk saat pengguna keluar, mencabut sesi di `/settings`, atau saat `ADMIN` mengubah peran pengguna di `/admin/users`).
- **Masa berlaku sesi:** Bawaan Better Auth **7 hari** (`expiresAt` pada tabel `session`).
- **Atribut cookie sesi:** Peramban hanya menerima token acak pada cookie `better-auth.session_token` dengan atribut **`HttpOnly`** (tidak dapat dibaca JavaScript / mitigasi pencurian sesi lewat XSS), **`SameSite=Lax`**, dan **`Secure`** otomatis pada mode produksi (HTTPS).
- **Pesan galat netral:** Pada Server Action `masuk` (`app/auth/login/actions.ts`), baik kegagalan validasi bentuk masukan maupun kegagalan kredensial (`isAPIError`) mengembalikan pesan netral yang identik — `"Email atau kata sandi salah."` — untuk mencegah *user enumeration*.

### B. Algoritma Hash Kata Sandi dan Batas Panjang
- **Algoritma hash:** `scrypt` bawaan Better Auth (disimpan pada kolom `Account.password` untuk provider `credential`, dengan salt acak unik per pengguna). Tidak ada kode hashing kustom baru pada alur daftar/masuk; fungsi `verifyPassword` dan `hashPassword` dari `better-auth/crypto` juga dipakai pada operasi pengelolaan akun agar seluruh kredensial konsisten memakai `scrypt` standar OWASP Password Storage Cheat Sheet.
- **Batas panjang kata sandi:** Minimum **8 karakter** dan maksimum **128 karakter**, ditegakkan ganda pada konfigurasi `emailAndPassword` (`minPasswordLength: 8`, `maxPasswordLength: 128`) di `lib/auth.ts` serta skema Zod (`lib/scheme/signup.ts`, `lib/scheme/login.ts`, `lib/scheme/api-user.ts`).

### C. Pembuatan Akun `ADMIN` dan Proteksi Kolom `role`
- **Pembuatan akun `ADMIN`:** Akun `ADMIN` **tidak pernah** dibuat melalui formulir pendaftaran umum. Akun didaftarkan terlebih dahulu sebagai akun biasa, lalu dinaikkan perannya langsung melalui skrip server `prisma/jadikan-admin.ts`:
  ```bash
  npx tsx prisma/jadikan-admin.ts admin@contoh.test
  ```
- **Alasan `role` tidak dapat diisi dari input pengguna:**
  1. Pada `lib/auth.ts`, `user.additionalFields.role` disetel dengan `defaultValue: "MODERATOR"` dan **`input: false`**, sehingga Better Auth mengabaikan atau menolak properti `role` yang disisipkan pada payload `POST /api/auth/sign-up/email` (mencegah *mass assignment* / *privilege escalation*).
  2. Pada Server Action `daftar` (`app/auth/signup/actions.ts`), Zod `skemaDaftar` hanya menerima `nama`, `email`, `kataSandi`, dan `konfirmasiKataSandi`, membuang kunci asing seperti `role`.
  3. Pada Data Access Layer `lib/dal.ts`, nilai selain `"ADMIN"` selalu dipetakan secara defensif ke `"MODERATOR"` (`sesi.user.role === "ADMIN" ? "ADMIN" : "MODERATOR"`), sehingga nilai kosong atau tidak dikenal tetap menerima hak akses terkecil (*least privilege*).

---

## 2. Matriks Akses

Tabel matriks akses di bawah ini juga telah disalin ke [`docs/keamanan.md`](../keamanan.md).

| Izin / Aksi (`resource:aksi`) | Pintu Masuk | Tamu | `MODERATOR` | `ADMIN` |
| :--- | :--- | :---: | :---: | :---: |
| Membuka autentikasi publik | `/auth/login`, `/auth/signup`, `/api/auth/*` | Ya | Ya | Ya |
| Melihat metadata video oEmbed | `GET /api/v1/youtube/oembed` | Ya | Ya | Ya |
| Melihat aturan dalam cakupan (`rule:lihat`) | `/rules`, `GET /api/v1/rules`, `GET /api/v1/rules/{id}` (milik sendiri) | Tidak (`401`) | Ya *(milik sendiri)* | Ya *(semua)* |
| Membuat aturan moderasi (`rule:buat`) | `buatRule`, `POST /api/v1/rules` | Tidak (`401`) | Ya | Ya |
| Mengubah aturan milik sendiri (`rule:ubah`) | `ubahStatusRule`, `PATCH /api/v1/rules/{id}` | Tidak (`401`) | Ya | Ya |
| Menghapus aturan milik sendiri (`rule:hapus`) | `hapusRule`, `DELETE /api/v1/rules/{id}` | Tidak (`401`) | Ya | Ya |
| Mengakses / mengubah / menghapus aturan milik orang lain (`rule:kelola-semua`) | `GET`/`PATCH`/`DELETE /api/v1/rules/{id}`, `hapusRule`, `ubahStatusRule` | Tidak (`401`) | **Tidak (`404`)** | Ya |
| Melihat daftar pengguna (`pengguna:lihat`) | `/admin/users`, `GET /api/v1/users`, `GET /api/v1/users/{id}`, `GET /api/v1/users/{id}/sessions` | Tidak (`401`) | **Tidak (`403`)** | Ya |
| Mengubah peran pengguna (`pengguna:ubah-peran`) | Server Action `ubahPeran` (`/admin/users`) | Tidak (`401`) | **Tidak (`403`)** | Ya |
| Mengelola akun pengguna via API (`pengguna:kelola`) | `POST /api/v1/users`, `PATCH/DELETE /api/v1/users/{id}` | Tidak (`401`) | **Tidak (`403`)** | Ya |

### Aturan Kepemilikan Objek dan Kode Status Penolakan
- **Kolom kepemilikan:** `ModerationRule.pemilikId String?` berelasi ke `User.id` (`onDelete: Cascade`) dengan indeks `@@index([pemilikId])`.
- **Aturan cakupan (`cakupanRule(p)` di `lib/otorisasi.ts`):**
  - Bila `boleh(p, "rule:kelola-semua")` bernilai `true` (`ADMIN`), cakupan kosong `{}` sehingga dapat mengakses seluruh aturan termasuk aturan bawaan sistem (`pemilikId = null`).
  - Bila `false` (`MODERATOR`), cakupan adalah `{ pemilikId: p.id }` yang ditempel langsung pada klausa `where` Prisma (`findMany`, `findFirst`, `updateMany`, `deleteMany`).
- **Pemetaan kode status:**
  - **`401 Unauthorized`** (`application/problem+json`): tidak ada sesi atau sesi tidak sah.
  - **`403 Forbidden`** (`application/problem+json`): sesi sah, tetapi peran tidak memiliki izin di matriks `IZIN`.
  - **`404 Not Found`** (`application/problem+json`): ID aturan tidak ada **atau** dimiliki pengguna lain.

---

## 3. Penegakan di Server

### A. Daftar Pintu Masuk & Lapis Pemeriksaan

| Pintu Masuk | Jenis | Cek Sesi (DAL) | Cek Izin (`boleh`) | Validasi Input (Zod) | Kepemilikan di Kueri |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/`, `/video`, `/video/[id]`, `/comments` | Server Component | `sesiWajib()` (redirect `/auth/login`) | Terautentikasi | Parameter rute | — |
| `/rules` | Server Component | `sesiWajib()` (dalam `<Suspense>`) | `MODERATOR` / `ADMIN` | — | `daftarRuleMilik(p)` memuat `cakupanRule(p)` |
| `/settings` | Server Component | `ambilSesiLengkap()` (redirect `/auth/login`) | Akun sendiri | — | `where: { id: sesi.id }` & `where: { userId: sesi.id }` |
| `/admin/users` | Server Component | `sesiWajib()` (dalam `<Suspense>`) | `boleh(p, "pengguna:lihat")` (tampil 403 bila ditolak) | — | DTO minimal tanpa kata sandi/token |
| `buatRule` (`app/rules/actions.ts`) | Server Action | `ambilSesi()` | `boleh(p, "rule:buat")` | `skemaPostRule` (tanpa `pemilikId`) | `pemilikId: p.id` selalu dari sesi |
| `ubahStatusRule` (`app/rules/actions.ts`) | Server Action | `ambilSesi()` | `boleh(p, "rule:ubah")` | `IdRule` + boolean `enabled` | `updateMany({ where: { id, ...cakupanRule(p) } })` |
| `hapusRule` (`app/rules/actions.ts`) | Server Action | `ambilSesi()` | `boleh(p, "rule:hapus")` | `IdRule` | `deleteMany({ where: { id, ...cakupanRule(p) } })` |
| `ubahPeran` (`app/admin/users/actions.ts`) | Server Action | `ambilSesi()` | `boleh(p, "pengguna:ubah-peran")` | `SkemaUbahPeran` | Tolak *self-demotion* + hapus seluruh sesi target |
| `perbaruiEmail`, `perbaruiKataSandi`, `perpanjangSesiAction`, `akhiriSesiTertentuAction`, `hapusAkunPengguna` | Server Action | `ambilSesiLengkap()` | Akun sendiri | Skema Zod akun | Semua mutasi memakai `sesi.id` / `{ id: sessionId, userId: sesi.id }` |
| `GET` / `POST /api/v1/rules` | Route Handler | `ambilSesi()` -> `401` | `rule:lihat` / `rule:buat` -> `403` | `skemaRuleQuery` / `skemaPostRule` | `daftarRuleMilik(p)` / `pemilikId: p.id` |
| `GET` / `PATCH` / `DELETE /api/v1/rules/[id]` | Route Handler | `ambilSesi()` -> `401` | `rule:lihat` / `rule:ubah` / `rule:hapus` -> `403` | `bacaIdDariParam`, `skemaPatchRule` | `findFirst` / `updateMany` / `deleteMany` + `cakupanRule(p)` -> `404` |
| `GET` / `POST /api/v1/users` | Route Handler | `ambilSesi()` -> `401` | `pengguna:lihat` / `pengguna:kelola` -> `403` | `skemaUserQuery` / `skemaPostUser` | Khusus `ADMIN`, DTO minimal, role default `MODERATOR` |
| `GET` / `PATCH` / `DELETE /api/v1/users/[id]` & `/sessions` | Route Handler | `ambilSesi()` -> `401` | `pengguna:lihat` / `pengguna:kelola` -> `403` | `bacaIdPenggunaDariParam`, `skemaPatchUser` | Khusus `ADMIN`, tolak hapus diri sendiri (`409`), tanpa `token` |

### B. Peran `proxy.ts` dan Hasil Uji Cookie Palsu
- `proxy.ts` memakai `getSessionCookie(request)` dari `better-auth/cookies` untuk pengalihan optimistik rute privat (`/`, `/comments/:path*`, `/rules/:path*`, `/settings/:path*`, `/video/:path*`, `/admin/:path*`) tanpa menyertakan `/auth/login`, `/auth/signup`, maupun `/api/auth/*` pada `matcher`.
- Fungsi `getSessionCookie()` hanya mengecek keberadaan cookie, **bukan** validitas sesi di database. Kasus **CVE-2025-29927** membuktikan bahwa mengandalkan middleware/proxy sebagai satu-satunya pagar dapat ditembus.
- **Hasil uji cookie palsu (`GET /rules`):**
  1. **Tanpa cookie:** `proxy.ts` langsung membalas `HTTP/1.1 307 Temporary Redirect` dengan `location: /auth/login`.
  2. **Dengan cookie palsu (`Cookie: better-auth.session_token=palsu`):** `proxy.ts` meloloskan permintaan karena cookie ditemukan, tetapi `sesiWajib()` pada `lib/dal.ts` memverifikasi ke Better Auth (`auth.api.getSession`), mendeteksi sesi tidak sah, dan memicu `NEXT_REDIRECT;replace;/auth/login;307` (`<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/auth/login"/>`) tanpa satu pun data aturan moderasi yang bocor.

---

## 4. Bukti Uji Akses Tidak Sah

### A. Tabel Skenario Pengujian

| No | Peran / Sesi | Permintaan / Aksi | Status Diharapkan | Status Aktual | Keterangan |
| :---: | :--- | :--- | :---: | :---: | :--- |
| 1 | Tamu (`null`) | `DELETE /api/v1/rules/{id}` | `401` | `401` | Lulus (Vitest) |
| 2 | `MODERATOR` B (bukan pemilik) | `DELETE /api/v1/rules/{id}` milik A | `404` | `404` | Lulus anti-IDOR (Vitest) |
| 3 | `MODERATOR` A (pemilik) | `DELETE /api/v1/rules/{id}` milik A | `204` | `204` | Lulus (Vitest) |
| 4 | `ADMIN` | `DELETE /api/v1/rules/{id}` milik A | `204` | `204` | Lulus bypass `rule:kelola-semua` (Vitest) |
| 5 | Tamu (`null`) | `GET /api/v1/rules/{id}` | `401` | `401` | Lulus (Vitest) |
| 6 | `MODERATOR` B (bukan pemilik) | `GET /api/v1/rules/{id}` milik A | `404` | `404` | Lulus anti-IDOR (Vitest) |
| 7 | `MODERATOR` A (pemilik) | `GET /api/v1/rules/{id}` milik A | `200` | `200` | Lulus (Vitest) |
| 8 | `ADMIN` | `GET /api/v1/rules/{id}` milik A | `200` | `200` | Lulus (Vitest) |
| 9 | Tamu (`null`) | `PATCH /api/v1/rules/{id}` | `401` | `401` | Lulus (Vitest) |
| 10 | `MODERATOR` B (bukan pemilik) | `PATCH /api/v1/rules/{id}` milik A | `404` | `404` | Lulus anti-IDOR (Vitest) |
| 11 | `MODERATOR` A (pemilik) | `PATCH /api/v1/rules/{id}` milik A | `200` | `200` | Lulus (Vitest) |
| 12 | `ADMIN` | `PATCH /api/v1/rules/{id}` milik A | `200` | `200` | Lulus (Vitest) |
| 13 | Tamu (`null`) | `GET /api/v1/users` | `401` | `401` | Lulus (Vitest & `curl`) |
| 14 | `MODERATOR` A | `GET /api/v1/users` | `403` | `403` | Lulus RBAC (Vitest & `curl`) |
| 15 | `ADMIN` | `GET /api/v1/users` | `200` | `200` | Lulus DTO minimal (Vitest & `curl`) |
| 16 | Tamu (`null`) | Server Action `hapusRule` langsung | Ditolak (sisa 1) | `"Silakan masuk terlebih dahulu."` (sisa 1) | Lulus (Vitest) |
| 17 | `MODERATOR` B | Server Action `hapusRule` langsung (ID milik A) | Ditolak (sisa 1) | `"Aturan tidak ditemukan."` (sisa 1) | Lulus anti-IDOR (Vitest) |
| 18 | `MODERATOR` A | Server Action `hapusRule` langsung (ID milik A) | Dihapus (sisa 0) | `"Aturan dihapus."` (sisa 0) | Lulus (Vitest) |
| 19 | `ADMIN` | Server Action `hapusRule` langsung (ID milik A) | Dihapus (sisa 0) | `"Aturan dihapus."` (sisa 0) | Lulus (Vitest) |
| 20 | `MODERATOR` A | Server Action `ubahPeran` langsung | Ditolak (`role` tetap) | `"Akses ditolak."` (`MODERATOR`) | Lulus RBAC (Vitest) |
| 21 | `ADMIN` | Server Action `ubahPeran` (turunkan diri sendiri) | Ditolak | `"Admin tidak dapat menurunkan perannya sendiri."` | Lulus (Vitest) |
| 22 | `ADMIN` | Server Action `ubahPeran` (ubah peran B) | Sukses + sesi B habis | `role = ADMIN`, sisa sesi B `0` | Lulus (Vitest) |
| 23 | Tamu (`role=ADMIN`) | `POST /api/auth/sign-up/email` (injeksi peran) | Tersimpan `MODERATOR` | `penyusup@contoh.test` tersimpan `role: "MODERATOR"` | Lulus `input: false` (`curl`) |
| 24 | Cookie palsu | `GET /rules` dengan `better-auth.session_token=palsu` | Redirect ke `/auth/login`, tanpa data | `NEXT_REDIRECT;replace;/auth/login;307`, data bocor `false` | Lulus DAL (`curl`) |

### B. Keluaran `npx vitest run` (Seluruh Uji Lulus)

```text
> npx vitest run tests/api/akses-rule.test.ts tests/aksi/hapus-rule.test.ts --reporter=verbose --silent=passed-only

 RUN  v5.1.2 C:/Users/dauser/Documents/Kepentingan_Kuliah_sems5/Project_PemWeb_Kriptografi_Keamanan

 ✓ tests/api/akses-rule.test.ts > DELETE /api/v1/rules/{id} (matriks akses & anti-IDOR) > tanpa sesi menghasilkan 401
 ✓ tests/api/akses-rule.test.ts > DELETE /api/v1/rules/{id} (matriks akses & anti-IDOR) > pengguna lain (IDOR) menghasilkan 404
 ✓ tests/api/akses-rule.test.ts > DELETE /api/v1/rules/{id} (matriks akses & anti-IDOR) > pemilik menghasilkan 204
 ✓ tests/api/akses-rule.test.ts > DELETE /api/v1/rules/{id} (matriks akses & anti-IDOR) > admin menghasilkan 204
 ✓ tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > GET oleh tanpa sesi menghasilkan 401
 ✓ tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > GET oleh pengguna lain (IDOR) menghasilkan 404
 ✓ tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > GET oleh pemilik menghasilkan 200
 ✓ tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > GET oleh admin menghasilkan 200
 ✓ tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > PATCH oleh tanpa sesi menghasilkan 401
 ✓ tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > PATCH oleh pengguna lain (IDOR) menghasilkan 404
 ✓ tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > PATCH oleh pemilik menghasilkan 200
 ✓ tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > PATCH oleh admin menghasilkan 200
 ✓ tests/api/akses-rule.test.ts > GET /api/v1/users (khusus ADMIN: 401 vs 403 vs 200) > tanpa sesi menghasilkan 401
 ✓ tests/api/akses-rule.test.ts > GET /api/v1/users (khusus ADMIN: 401 vs 403 vs 200) > MODERATOR (bukan admin) menghasilkan 403
 ✓ tests/api/akses-rule.test.ts > GET /api/v1/users (khusus ADMIN: 401 vs 403 vs 200) > ADMIN menghasilkan 200
 ✓ tests/aksi/hapus-rule.test.ts > Server Action hapusRule dipanggil langsung > tanpa sesi
 ✓ tests/aksi/hapus-rule.test.ts > Server Action hapusRule dipanggil langsung > pengguna lain (IDOR)
 ✓ tests/aksi/hapus-rule.test.ts > Server Action hapusRule dipanggil langsung > pemilik
 ✓ tests/aksi/hapus-rule.test.ts > Server Action hapusRule dipanggil langsung > admin
 ✓ tests/aksi/hapus-rule.test.ts > Server Action ubahPeran dipanggil langsung (RBAC & cabut sesi) > menolak panggilan tanpa sesi
 ✓ tests/aksi/hapus-rule.test.ts > Server Action ubahPeran dipanggil langsung (RBAC & cabut sesi) > menolak MODERATOR yang mencoba mengubah peran
 ✓ tests/aksi/hapus-rule.test.ts > Server Action ubahPeran dipanggil langsung (RBAC & cabut sesi) > menolak ADMIN menurunkan perannya sendiri
 ✓ tests/aksi/hapus-rule.test.ts > Server Action ubahPeran dipanggil langsung (RBAC & cabut sesi) > mengizinkan ADMIN mengubah peran pengguna lain dan mencabut seluruh sesinya

 Test Files  2 passed (2)
      Tests  23 passed (23)
```

*(Keseluruhan suite termasuk pengujian API & layanan eksternal Modul 8–9: **8 passed (8)** berkas uji, **58 passed (58)** skenario uji.)*

### C. Keluaran Uji Regresi IDOR (Filter `cakupanRule` Dilepas Sementara)

Saat `cakupanRule` pada `lib/otorisasi.ts` diubah sementara menjadi `() => ({})`, seluruh 4 pengujian IDOR langsung gagal (*fail*), membuktikan bahwa pengujian benar-benar memeriksa filter kepemilikan di kueri database:

```text
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/api/akses-rule.test.ts > DELETE /api/v1/rules/{id} (matriks akses & anti-IDOR) > pengguna lain (IDOR) menghasilkan 404
AssertionError: expected 204 to be 404 // Object.is equality

 FAIL  tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > GET oleh pengguna lain (IDOR) menghasilkan 404
AssertionError: expected 200 to be 404 // Object.is equality

 FAIL  tests/api/akses-rule.test.ts > GET dan PATCH /api/v1/rules/{id} (kepemilikan objek) > PATCH oleh pengguna lain (IDOR) menghasilkan 404
AssertionError: expected 200 to be 404 // Object.is equality

 FAIL  tests/aksi/hapus-rule.test.ts > Server Action hapusRule dipanggil langsung > pengguna lain (IDOR)
AssertionError: expected 'Aturan dihapus.' to be 'Aturan tidak ditemukan.' // Object.is equality

 Test Files  2 failed (2)
      Tests  4 failed | 19 passed (23)
```

*(Setelah keluaran disimpan, `cakupanRule` langsung dikembalikan dan seluruh 58 uji kembali lulus.)*

### D. Keluaran `curl` 401, 403, 200 dan Uji Injeksi `role=ADMIN`

#### 1. Uji `GET /api/auth/get-session` (Checkpoint 1)
```http
HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json

null
```

#### 2. Uji Injeksi Peran (`POST /api/auth/sign-up/email` dengan `"role":"ADMIN"`)
Payload yang dikirim: `{"name":"Penyusup","email":"penyusup@contoh.test","password":"rahasia-uji-123","role":"ADMIN"}`.  
Setelah akun `admin@contoh.test` dinaikkan melalui `npx tsx prisma/jadikan-admin.ts admin@contoh.test`:
```text
Peran diperbarui: {
  id: '79LgDRG5ZH6xW9oP9LnSyTvQ3WyOrtxV',
  name: 'Admin Piloty',
  email: 'admin@contoh.test',
  role: 'ADMIN'
}
```
Verifikasi melalui `GET /api/v1/users` (sesi `ADMIN`) membuktikan akun `penyusup@contoh.test` tetap tersimpan dengan **`"role":"MODERATOR"`**, bukan `"ADMIN"`.

#### 3. `curl -i http://localhost:3000/api/v1/users` — Tanpa Sesi (`401 Unauthorized`)
```http
HTTP/1.1 401 Unauthorized
content-type: application/problem+json

{"type":"https://api.piloty.test/errors/unauthorized","title":"Unauthorized","status":401,"detail":"Silakan masuk terlebih dahulu.","instance":"/api/v1/users"}
```

#### 4. `curl -i http://localhost:3000/api/v1/users -H "Cookie: better-auth.session_token=<nilai-cookie-A>"` — Sesi `MODERATOR` (`403 Forbidden`)
```http
HTTP/1.1 403 Forbidden
content-type: application/problem+json

{"type":"https://api.piloty.test/errors/forbidden","title":"Forbidden","status":403,"detail":"Peran Anda tidak memiliki izin ini.","instance":"/api/v1/users"}
```

#### 5. `curl -i http://localhost:3000/api/v1/users -H "Cookie: better-auth.session_token=<nilai-cookie-admin>"` — Sesi `ADMIN` (`200 OK`)
```http
HTTP/1.1 200 OK
content-type: application/json

{"data":[{"id":"RFOVPnCAAGNyRiT4lsMs6q9bW90jDpDd","name":"Penyusup","email":"penyusup@contoh.test","role":"MODERATOR","createdAt":"2026-12-14T16:26:32.458Z","updatedAt":"2026-12-14T16:26:32.458Z"},{"id":"GNUcgJ5VCl6dWiC5Puq3IpDeKmKZ2GwX","name":"Moderator A","email":"a@contoh.test","role":"MODERATOR","createdAt":"2026-12-14T16:26:32.698Z","updatedAt":"2026-12-14T16:26:32.698Z"},{"id":"79LgDRG5ZH6xW9oP9LnSyTvQ3WyOrtxV","name":"Admin Piloty","email":"admin@contoh.test","role":"ADMIN","createdAt":"2026-12-14T16:26:33.045Z","updatedAt":"2026-12-14T16:26:35.466Z"}],"pagination":{"page":1,"limit":10,"total":3,"totalPages":1}}
```
*(Seluruh nilai cookie asli telah disamarkan dan berkas sementara cookie jar langsung dihapus setelah pengujian.)*

---

## 5. Keputusan Teknis

### A. Pemilihan Better Auth 1.7.30 dibanding Auth.js v5
- **Alasan pemilihan:**
  1. **Stabilitas & dukungan resmi:** Better Auth berada pada rilis stabil `1.7.30` (bukan beta seperti `next-auth@beta`) serta menyediakan integrasi resmi Next.js App Router melalui plugin `nextCookies()` dan `toNextJsHandler()` (*Better Auth Documentation: Next.js integration* [1]).
  2. **Integrasi langsung Prisma 7 & `additionalFields`:** Adaptor `prismaAdapter` bekerja langsung dengan `@prisma/adapter-pg` dan mendukung `user.additionalFields.role` dengan `input: false` untuk mencegah injeksi peran di level pustaka (*Better Auth Documentation: Extending core schema* [3]).
  3. **Sesi basis data & hashing `scrypt` bawaan:** Sesuai rekomendasi OWASP A07:2025 dan *OWASP Password Storage Cheat Sheet* [9], sesi tersimpan di PostgreSQL agar dapat dicabut segera dan kata sandi menggunakan `scrypt` tanpa implementasi kriptografi ad-hoc.
- **Konsekuensi bagi produk (*Piloty Comment*):**
  - Model `User` dan `Session` buatan manual dari Modul 6 (`id Int`, `salt`, `passwordHash`) dimigrasikan ke 4 tabel standar Better Auth (`user`, `session`, `account`, `verification`) dengan `id String` dan relasi `onDelete: Cascade`.
  - Halaman `/settings` dan Route Handler `/api/v1/users*` disesuaikan agar menerima `id String` serta menggunakan `auth.api.changePassword` dan `better-auth/crypto` (`verifyPassword`/`hashPassword`) tanpa mengekspos kolom sensitif.

### B. Pilihan `404 Not Found` dibanding `403 Forbidden` untuk Objek Milik Pengguna Lain
- Ketika `MODERATOR` B mengakses, mengubah, atau menghapus `ModerationRule` milik `MODERATOR` A (`GET`/`PATCH`/`DELETE /api/v1/rules/{id}` atau Server Action `hapusRule`), server mengembalikan **`404 Not Found`** (atau pesan `"Aturan tidak ditemukan."`), bukan `403 Forbidden`.
- **Alasan:** Mengacu pada *OWASP Authorization Cheat Sheet* [8] dan *OWASP Top 10:2025 A01: Broken Access Control* [7], mengembalikan `403` untuk ID milik pengguna lain dan `404` untuk ID yang tidak ada akan menciptakan *existence oracle* yang memudahkan penyerang memetakan ID aturan yang valid di sistem. Dengan menyatukan filter kepemilikan di klausa `where` (`{ id, ...cakupanRule(p) }`), jumlah baris yang terpengaruh adalah `0` untuk kedua kasus tersebut sehingga informasi eksistensi ID tidak bocor.
- Sebaliknya, pada endpoint khusus peran seperti `GET /api/v1/users` yang memang hanya untuk `ADMIN`, server mengembalikan **`403 Forbidden`** karena keberadaan endpoint bukan rahasia dan pengguna yang terautentikasi memang ditolak berdasarkan perannya.

### C. Strategi Sesi & Pemisahan `proxy.ts` dari Data Access Layer
- Mengikuti panduan resmi Next.js (*How to implement authentication in Next.js* [5] dan *How to think about data security in Next.js* [6]), `proxy.ts` dibatasi untuk pengalihan optimistik, sementara verifikasi sesi sungguhan terpusat pada `lib/dal.ts` (`import "server-only"` + `React.cache`).
- Karena `next.config.ts` mengaktifkan `cacheComponents: true`, setiap komponen yang membaca sesi (`app/layout.tsx`, `app/rules/page.tsx`, `app/admin/users/page.tsx`, `app/settings/page.tsx`) tetap dibungkus `<Suspense>`, dan daftar aturan milik pengguna (`daftarRuleMilik`) dipisahkan dari fungsi `"use cache"` agar tidak terjadi kebocoran cache antar sesi pengguna.

---

## 6. Kendala dan Penyelesaian

| No | Kendala yang Ditemui | Penyelesaian |
| :---: | :--- | :--- |
| 1 | `prisma migrate dev` menolak berjalan secara non-interaktif karena tabel lama `"User"` dan `"Session"` dari Modul 6 berisi data sintetis dan berubah ke skema Better Auth (`user`, `session`, `account`, `verification`). | Menggunakan `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` untuk membuat berkas migrasi `20261214160000_auth_dan_pemilik`, lalu menerapkannya via `prisma migrate deploy` pada database dev (`piloty`) dan database uji (`piloty_test`), diikuti `npx prisma generate`. |
| 2 | Risiko kebocoran data lintas pengguna bila fungsi `"use cache"` bersama (`daftarAturanModerasi`) dari Modul 9 langsung dipakai untuk aturan berkepemilikan. | Memisahkan `daftarAturanModerasi()` khusus untuk template bawaan non-PII (`pemilikId: null`) dan membuat fungsi berkepemilikan per-request `daftarRuleMilik(p)` tanpa `"use cache"`. |
| 3 | Pengujian Modul 8–9 (`tests/api/users*.test.ts` & `tests/api/rules*.test.ts`) gagal setelah seluruh Route Handler diberi proteksi sesi dan `User.id` berganti menjadi `String`. | Memperbarui *setup* pengujian lama agar meniru sesi `ADMIN` melalui `vi.mock("@/lib/dal")` dan menyesuaikan data uji ke skema Better Auth (`id String`, tanpa kolom `salt`/`passwordHash`), sehingga seluruh 58 pengujian lulus serentak. |
| 4 | Format label `it.each` pada Vitest 5 mencetak `NaN` saat urutan tuple `[nama, pengguna, status]` diformat dengan `"%s menghasilkan %d"`. | Menyelaraskan urutan tuple menjadi `[nama, status, pengguna]` sehingga seluruh nama skenario tercetak akurat (`401`, `403`, `404`, `200`, `204`). |
| 5 | Pengiriman payload JSON langsung melalui `curl.exe -d '{...}'` pada PowerShell Windows menghapus tanda kutip ganda sehingga Better Auth mengembalikan `Invalid JSON in request body`. | Mengirim payload menggunakan berkas JSON sementara via `--data-binary "@file.json"` (lalu menghapus berkas sementara dan cookie jar setelah selesai). |

---

## 7. Catatan Pemanfaatan AI

- **Alat yang digunakan:** Antigravity (asisten pengkodean AI di IDE).
- **Perintah utama yang diberikan:**
  1. Menganalisis keterkaitan Modul 10 Praktikum PAW 2026 dengan kondisi kode dan tujuan produk *Piloty Comment*, termasuk pemetaan peran `MODERATOR` / `ADMIN` dan entitas kepemilikan `ModerationRule`.
  2. Mengimplementasikan migrasi Better Auth `1.7.30` pada Prisma 7, membuat `lib/auth.ts`, `lib/otorisasi.ts`, `lib/dal.ts`, memperbarui `proxy.ts`, Server Actions (`/auth`, `/rules`, `/settings`, `/admin/users`), Route Handlers (`/api/v1/rules*`, `/api/v1/users*`), serta menyusun pengujian Vitest dan dokumen teknis.
- **Bagian yang dibantu AI:** Pemetaan arsitektur RBAC & kepemilikan, penulisan kode implementasi Modul 10 (termasuk halaman pengayaan `/admin/users` dan aksi `ubahPeran`), adaptasi pengujian lama & baru, serta penyusunan draf `docs/keamanan.md` dan `docs/praktikum/modul-10.md`.
- **Cara memverifikasi seluruh keluaran:**
  1. **Pemeriksaan tipe & kualitas kode:** Menjalankan `npx tsc --noEmit` (0 galat) dan `npm run lint` (0 galat, 0 peringatan).
  2. **Pengujian otomatis (Vitest):** Menjalankan `npm run test:run` pada basis data uji `piloty_test` dan memastikan seluruh **8 berkas / 58 uji** lulus (termasuk 23 uji akses tidak sah, RBAC, IDOR, dan `ubahPeran`).
  3. **Uji regresi IDOR:** Melepas filter kepemilikan `cakupanRule` sementara dan menjalankan ulang pengujian untuk memastikan 4 skenario IDOR benar-benar gagal, lalu mengembalikan kode dan menguji ulang hingga hijau.
  4. **Pengujian langsung server lokal (`curl.exe`):** Menguji `GET /api/auth/get-session`, injeksi `role: "ADMIN"` ke `/api/auth/sign-up/email`, `prisma/jadikan-admin.ts`, `GET /api/v1/users` (`401`, `403`, `200`), serta cookie palsu `better-auth.session_token=palsu` pada `/rules`.
  5. **Peninjauan manual:** Memeriksa seluruh berkas yang dimodifikasi dan `git status` agar `.env` serta nilai rahasia/cookie tidak ikut tercatat di repositori maupun dokumen.

---

## Daftar Pustaka

- [1] Better Auth. (2026). *Next.js integration*. https://www.better-auth.com/docs/integrations/next
- [2] Better Auth. (2026). *Email & Password*. https://www.better-auth.com/docs/authentication/email-password
- [3] Better Auth. (2026). *Database: Extending core schema*. https://www.better-auth.com/docs/concepts/database
- [5] Vercel. (2026). *How to implement authentication in Next.js*. https://nextjs.org/docs/app/guides/authentication
- [6] Vercel. (2026). *How to think about data security in Next.js*. https://nextjs.org/docs/app/guides/data-security
- [7] OWASP Foundation. (2025). *A01:2025 Broken Access Control*. https://top10.owasp.org/2025/A01_2025-Broken_Access_Control/
- [8] OWASP Foundation. (2026). *Authorization Cheat Sheet*. https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- [9] OWASP Foundation. (2026). *Password Storage Cheat Sheet*. https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
