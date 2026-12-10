# Dokumen Teknis Modul 9 — Konsumsi Layanan dan Pengujian API

**Nama/NIM :** Danu Dimas Putra / 105224003  
**Repositori :** [danu44-1/Piloty-Comment](https://github.com/danu44-1/Piloty-Comment/tree/week-9) — branch: `week-9`  

---

> **Klarifikasi Penyesuaian terhadap Contoh Modul 9:**  
> Mengacu pada ketentuan Modul 9 (*Bagian D.1 hal. 5*: penyesuaian nama entitas/path dengan produk, dan *Tugas Pendahuluan no. 2 hal. 19*: pemilihan layanan eksternal yang relevan dengan produk), implementasi pada **Piloty Comment** (platform moderasi komentar video YouTube fokus 1 akun kreator) disesuaikan sebagai berikut tanpa mengurangi satu pun kompetensi teknis maupun syarat rubrik:
> - **Layanan eksternal:** Menggunakan **YouTube oEmbed API** (`lib/eksternal/youtube.ts`, `GET /api/v1/youtube/oembed`, `YOUTUBE_OEMBED_URL`) menggantikan Open-Meteo (`/api/v1/cuaca`), karena Piloty Comment mengelola moderasi video YouTube.
> - **Data bersama yang di-cache:** Memindahkan entitas inti produk **`ModerationRule`** (aturan moderasi standar non-PII) dari array statis ke PostgreSQL (`lib/layanan/rules.ts`, `cacheTag("rules")`, `/api/v1/rules*`, halaman `/rules`) menggantikan entitas `Item`/`/katalog`, sementara **`User` dan `Session`** tetap dijaga sebagai data per pengguna yang **tidak pernah** masuk cache bersama dan seluruh 6 endpoint `/api/v1/users*` dari Modul 8 tetap dipertahankan serta diuji penuh oleh Vitest.
> - **Spesifikasi OpenAPI & Branch:** Melanjutkan lokasi `docs/api/openapi.yaml` (`servers[0].url: /api/v1`, skema `ProblemDetails`) dan konvensi branch `week-9` yang konsisten dengan Modul 4–8, serta basis data uji terpisah `piloty_test`.

---

## 1. Layanan Eksternal

### A. Profil Layanan
- **Nama layanan:** YouTube oEmbed API
- **URL dokumentasi:** https://oembed.com/ (endpoint resmi YouTube: `https://www.youtube.com/oembed`)
- **Data yang diambil:** Metadata publik video target moderasi — `title` (`judul`), `author_name` (`kanal`), `author_url` (`urlKanal`), `thumbnail_url` (`thumbnailUrl`), dan `provider_name` (`penyedia`).
- **Ketentuan pemakaian & kunci API:** Gratis untuk penggunaan wajar (*non-abusive*), tidak memerlukan kunci API, dan dipanggil khusus dari sisi server agar alamat konfigurasi tidak masuk bundel klien.

### B. Environment Variables & `.env.example`
- Variabel server-only (tanpa awalan `NEXT_PUBLIC_`):
  - `YOUTUBE_OEMBED_URL` — URL dasar layanan YouTube oEmbed (disimpan di `.env.local` yang tidak di-commit).
  - `YOUTUBE_DEFAULT_VIDEO_ID` — ID video YouTube default untuk pratinjau metadata.
- Isi berkas `.env.example` (ikut di-commit karena pengecualian `!.env.example` pada `.gitignore`):

```env
# Demo credentials for local development only.
DEMO_EMAIL=
DEMO_KATA_SANDI=
DATABASE_URL=
YOUTUBE_OEMBED_URL=
YOUTUBE_DEFAULT_VIDEO_ID=
```

### C. Batas Waktu, Validasi, dan Fallback (`lib/eksternal/youtube.ts`)
- Dilindungi `import "server-only"` agar build gagal jika tidak sengaja diimpor oleh Client Component.
- Parameter `videoId` divalidasi dengan regex 11 karakter YouTube (`/^[A-Za-z0-9_-]{11}$/`) sebelum membangun URL dengan `new URL` dan `searchParams` (sekaligus mencegah SSRF).
- Batas waktu ditetapkan **3 detik** melalui `AbortSignal.timeout(3000)`.
- Respons HTTP diperiksa dengan `if (!res.ok)` lalu bentuk JSON divalidasi dengan Zod `SkemaYoutubeOembed.safeParse(...)`.
- Setiap kegagalan (status 4xx/5xx, format berubah, `TimeoutError`, atau `TypeError` jaringan/DNS) dicatat di log server (`console.error("youtube: ...")`) dan fungsi selalu mengembalikan `null` tanpa melempar galat. Route Handler `app/api/v1/youtube/oembed/route.ts` memetakan `null` ke **503 Service Unavailable** (`application/problem+json`) dan respons sukses ke **200 OK** dengan header `Cache-Control: no-store`.

### D. Keluaran `curl.exe -i` untuk `GET /api/v1/youtube/oembed`

#### Kondisi Normal (`200 OK`)
```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
cache-control: no-store
content-type: application/json
Date: Thu, 10 Dec 2026 15:00:03 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"videoId":"dQw4w9WgXcQ","judul":"Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)","kanal":"Rick Astley","urlKanal":"https://www.youtube.com/@RickAstleyYT","thumbnailUrl":"https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg","penyedia":"YouTube"}
```

#### Kondisi Layanan Gagal (`YOUTUBE_OEMBED_URL=https://www.youtube.invalid/oembed` → `503 Service Unavailable`)
```http
HTTP/1.1 503 Service Unavailable
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Thu, 10 Dec 2026 15:00:30 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"type":"https://api.piloty.test/errors/service-unavailable","title":"Service Unavailable","status":503,"detail":"Layanan metadata YouTube oEmbed belum dapat dihubungi. Coba lagi beberapa saat.","instance":"/api/v1/youtube/oembed"}
```
*(Log server saat kondisi gagal: `youtube: gagal TypeError`.)*

---

## 2. Strategi Cache

### A. Konfigurasi `next.config.ts` (Cache Components)
```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
```
*(Opsi `output: "standalone"` dipertahankan untuk kompatibilitas Docker hardening dari Milestone 2.)*

### B. Tabel Pemisahan Data (Data Bersama vs Data Per Pengguna)

| Data Produk | Kategori | Masuk `"use cache"`? | Profil `cacheLife` | Tag (`cacheTag`) | Fungsi Pembatalan |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **Katalog Aturan Moderasi (`ModerationRule`)** — `daftarAturanModerasi()` di `lib/layanan/rules.ts` | **Data bersama** (konfigurasi referensi non-PII, jarang berubah dibanding arus komentar) | **Ya** | `"hours"` (stale 5 mnt, revalidate 1 jam, expire 1 hari) | `"rules"` | `revalidateTag("rules", "max")` pada `POST`, `PATCH`, `DELETE /api/v1/rules` |
| **Metadata Video YouTube Live** — `ambilMetadataYoutube()` di `components/KartuYoutubeOembed.tsx` | **Data eksternal dinamis** (cepat usang, bergantung jaringan luar) | **Tidak** (dalam `<Suspense>`) | — | — | `Cache-Control: no-store` pada Route Handler |
| **Akun Kreator (`User`) & Sesi Aktif (`Session`)** — `bacaSesi()`, `/settings`, `/api/v1/users*` | **Data per pengguna / sensitif** (terikat cookie `sesi` & kredensial) | **Tidak** (dilarang di cache bersama) | — | — | Dibaca saat permintaan (*per-request*) |

### C. Hasil Pengamatan Waktu *"Data aturan diambil pukul ... WIB"* pada `/rules`

| Tahap Pengamatan | Aksi yang Dilakukan | Nilai *"Data aturan diambil pukul ..."* | Judul Aturan #1 | Keterangan Perilaku Cache |
| :-: | :--- | :---: | :--- | :--- |
| 1 | Buka `http://localhost:3000/rules` (muat ke-1) | `22.00.06 WIB` | `Spam detection` | Cache awal terisi (`"use cache"`) |
| 2 | Muat ulang ke-2 & ke-3 sebelum mutasi | `22.00.06 WIB` (tetap sama) | `Spam detection` | **Cache hit** — waktu tidak berubah selama 3× muat ulang |
| 3 | `PATCH /api/v1/rules/1` (`{"title":"Spam detection (diperbarui)"}`) | `HTTP 200 OK` | Diperbarui di DB | Handler memanggil `revalidateTag("rules", "max")` |
| 4 | Muat ulang `/rules` ke-1 pasca-`PATCH` | `22.00.06 WIB` | `Spam detection` | **Stale** — data lama masih dilayani sambil pembaruan diambil di latar belakang (*stale-while-revalidate*) |
| 5 | Muat ulang `/rules` ke-2 pasca-`PATCH` | `22.00.16 WIB` | `Spam detection (diperbarui)` | **Fresh** — judul baru dan stempel waktu baru tampil |

*(Setelah pengamatan selesai, judul aturan #1 dikembalikan menjadi `"Spam detection"`.)*

---

## 3. Kondisi Antarmuka

Halaman `/rules` menerapkan ketiga kondisi antarmuka secara terpisah:
1. **Kondisi Memuat:** `app/rules/loading.tsx` membungkus segmen `/rules` dengan kerangka *skeleton* (`aria-busy="true"`, teks pembaca layar `sr-only`), ditambah batas `<Suspense>` khusus di sekitar `<KartuYoutubeOembed />` (*"Memuat metadata video YouTube…"*).
2. **Kondisi Sebagian (*Partial Failure*):** Saat `YOUTUBE_OEMBED_URL` diarahkan ke `https://www.youtube.invalid/oembed`, halaman `/rules` tetap mengembalikan `HTTP 200`, seluruh daftar aturan moderasi PostgreSQL tetap dapat digunakan, dan `<KartuYoutubeOembed />` menampilkan banner `role="status"` (*"Metadata video YouTube belum tersedia. Daftar aturan moderasi tetap dapat digunakan."*).
3. **Kondisi Galat (*Error Boundary*):** `app/rules/error.tsx` (`"use client"`, `role="alert"`) menangkap galat tak terduga saat rendering segmen, mencatat `error.digest`, dan menyediakan tombol **Coba lagi** yang memanggil `retry()` (Next.js 16.3+).

### Tangkapan Layar Tiga Kondisi Antarmuka

1. **Kondisi Memuat (`loading.tsx` / `<Suspense>`):**  
   Menampilkan kerangka *skeleton* halaman `/rules` serta indikator *DevTools* Next.js yang menunjukkan **`Cache Components: Enabled`** tanpa peringatan *Blocking Route*.
   ![Kondisi memuat halaman /rules dengan Cache Components aktif](../image/img_praktikum/week-9/loading-rules.png)

2. **Kondisi Sebagian (*Partial Failure* saat `YOUTUBE_OEMBED_URL` diarahkan ke domain `.invalid`):**  
   Banner peringatan `role="status"` (*"Metadata video YouTube belum tersedia. Daftar aturan moderasi tetap dapat digunakan seperti biasa."*) tampil di atas daftar aturan moderasi yang tetap dimuat utuh dari PostgreSQL (`4 aturan tersimpan di PostgreSQL`, stempel waktu cache `23.04.24 WIB`), sementara terminal server mencatat galat eksternal `youtube: gagal TypeError` dengan status halaman tetap `GET /rules 200`.
   ![Kondisi sebagian pada /rules saat YouTube oEmbed gagal](../image/img_praktikum/week-9/partial-youtube-gagal.png)
   ![Log terminal server mencatat youtube: gagal TypeError dengan GET /rules 200](../image/img_praktikum/week-9/partial-error_in_terminal.png)

3. **Kondisi Galat (*Error Boundary* `app/rules/error.tsx`):**  
   Saat galat tak terduga disimulasikan di segmen `/rules`, `error.tsx` menampilkan antarmuka `role="alert"` (*"Aturan moderasi gagal dimuat"*) beserta tombol **`Coba lagi`** yang memanggil `retry()` untuk memulihkan halaman.
   ![Kondisi galat error.tsx pada /rules dengan tombol Coba lagi](../image/img_praktikum/week-9/error-rules.png)

---

## 4. Pengujian API

### A. Tabel Endpoint × Skenario × Status Harapan (`docs/api/openapi.yaml`) × Hasil

Pengujian otomatis dijalankan menggunakan **Vitest 5.1.2** terhadap basis data uji terpisah **`piloty_test`** (`.env.test`, `fileParallelism: false`, `unstubGlobals: true`), mencakup **12 endpoint** (6 endpoint Modul 8 `/api/v1/users*`, 5 endpoint `/api/v1/rules*`, dan 1 endpoint layanan eksternal `/api/v1/youtube/oembed`) ditambah **4 skenario unit `fetch` tiruan** — total **35 kasus uji lulus (100%)**:

| No | Berkas Uji | Endpoint / Unit | Skenario Uji | Status Harapan (OpenAPI) | Hasil |
| :-: | :--- | :--- | :--- | :-: | :-: |
| 1 | `users.test.ts` | `GET /api/v1/users` | Daftar user sintetis tanpa `salt`/`passwordHash` | `200` | **Lulus** |
| 2 | `users.test.ts` | `GET /api/v1/users` | Query `limit=51` (> batas 50) | `422` (`problem+json`) | **Lulus** |
| 3 | `users.test.ts` | `POST /api/v1/users` | Buat user baru valid + header `Location` | `201` | **Lulus** |
| 4 | `users.test.ts` | `POST /api/v1/users` | Email duplikat (`P2002`) | `409` (`problem+json`) | **Lulus** |
| 5 | `users.test.ts` | `POST /api/v1/users` | Payload JSON rusak (`{rusak`) | `400` (`problem+json`) | **Lulus** |
| 6 | `users.test.ts` | `POST /api/v1/users` | Format email tidak valid | `422` (`problem+json`) | **Lulus** |
| 7 | `users.test.ts` | `POST /api/v1/users` | Kata sandi < 8 karakter | `422` (`problem+json`) | **Lulus** |
| 8 | `users-id.test.ts` | `GET /api/v1/users/{id}` | User ditemukan | `200` | **Lulus** |
| 9 | `users-id.test.ts` | `GET /api/v1/users/{id}` | ID non-integer (`abc`) | `400` (`problem+json`) | **Lulus** |
| 10 | `users-id.test.ts` | `GET /api/v1/users/{id}` | ID tidak ditemukan (`999999`) | `404` | **Lulus** |
| 11 | `users-id.test.ts` | `PATCH /api/v1/users/{id}` | Pembaruan email valid | `200` | **Lulus** |
| 12 | `users-id.test.ts` | `PATCH /api/v1/users/{id}` | Bodi kosong `{}` | `422` (`problem+json`) | **Lulus** |
| 13 | `users-id.test.ts` | `DELETE /api/v1/users/{id}` | Hapus user yang masih memiliki sesi (`P2003` / `Restrict`) | `409` (`problem+json`) | **Lulus** |
| 14 | `users-id.test.ts` | `DELETE /api/v1/users/{id}` | Hapus user tanpa sesi, lalu verifikasi `GET` `404` | `204` → `404` | **Lulus** |
| 15 | `users-id.test.ts` | `GET /api/v1/users/{id}/sessions` | Daftar sesi milik user ditemukan | `200` | **Lulus** |
| 16 | `users-id.test.ts` | `GET /api/v1/users/{id}/sessions` | User induk tidak ditemukan | `404` | **Lulus** |
| 17 | `rules.test.ts` | `GET /api/v1/rules` | Mengambil daftar aturan moderasi | `200` | **Lulus** |
| 18 | `rules.test.ts` | `GET /api/v1/rules` | Filter `category` di luar enum | `422` (`problem+json`) | **Lulus** |
| 19 | `rules.test.ts` | `POST /api/v1/rules` | Tambah aturan valid + `Location` + `revalidateTag("rules", "max")` | `201` | **Lulus** |
| 20 | `rules.test.ts` | `POST /api/v1/rules` | JSON rusak (`{rusak`) tanpa `revalidateTag` | `400` (`problem+json`) | **Lulus** |
| 21 | `rules.test.ts` | `POST /api/v1/rules` | Judul kosong tanpa `revalidateTag` | `422` (`problem+json`) | **Lulus** |
| 22 | `rules.test.ts` | `POST /api/v1/rules` | Kategori di luar pilihan tanpa `revalidateTag` | `422` (`problem+json`) | **Lulus** |
| 23 | `rules-id.test.ts` | `GET /api/v1/rules/{id}` | Detail aturan ditemukan | `200` | **Lulus** |
| 24 | `rules-id.test.ts` | `GET /api/v1/rules/{id}` | ID aturan tidak ditemukan | `404` | **Lulus** |
| 25 | `rules-id.test.ts` | `PATCH /api/v1/rules/{id}` | Pembaruan judul/status + `revalidateTag("rules", "max")` | `200` | **Lulus** |
| 26 | `rules-id.test.ts` | `PATCH /api/v1/rules/{id}` | Judul kosong tanpa `revalidateTag` | `422` | **Lulus** |
| 27 | `rules-id.test.ts` | `DELETE /api/v1/rules/{id}` | Hapus aturan + `revalidateTag("rules", "max")` → `GET` `404` | `204` → `404` | **Lulus** |
| 28 | `rules-id.test.ts` | `DELETE /api/v1/rules/{id}` | Hapus ID yang tidak ditemukan | `404` | **Lulus** |
| 29–32 | `eksternal/youtube.test.ts` | `ambilMetadataYoutube()` | 4 skenario `vi.stubGlobal("fetch")`: respons valid, HTTP `503` → `null`, format JSON berubah → `null`, `TimeoutError` → `null` | Data / `null` | **Lulus (4/4)** |
| 33 | `api/youtube.test.ts` | `GET /api/v1/youtube/oembed` | Layanan berhasil (`vi.mock`) + `Cache-Control: no-store` | `200` | **Lulus** |
| 34 | `api/youtube.test.ts` | `GET /api/v1/youtube/oembed` | Layanan mengembalikan `null` | `503` (`problem+json`) | **Lulus** |
| 35 | `api/youtube.test.ts` | `GET /api/v1/youtube/oembed` | Parameter `videoId` tidak valid | `422` (`problem+json`) | **Lulus** |

### B. Keluaran `npm run test:run` dan Lint OpenAPI

#### Keluaran `npm.cmd run test:run`
```text
 RUN  v5.1.2 C:/Users/dauser/Documents/Kepentingan_Kuliah_sems5/Project_PemWeb_Kriptografi_Keamanan

 ✓ tests/api/users-id.test.ts (9 tests) 3023ms
 ✓ tests/api/users.test.ts (7 tests)
 ✓ tests/api/rules.test.ts (6 tests)
 ✓ tests/api/rules-id.test.ts (6 tests) 612ms
 ✓ tests/eksternal/youtube.test.ts (4 tests) 103ms
 ✓ tests/api/youtube.test.ts (3 tests) 29ms

 Test Files  6 passed (6)
      Tests  35 passed (35)
   Duration  15.55s
```
*(Verifikasi isolasi basis data pengembangan `piloty` setelah pengujian: seluruh 5 baris `User`, 8 baris `Session`, dan 4 baris `ModerationRule` tetap utuh tidak berubah.)*

#### Keluaran `npx.cmd @redocly/cli lint docs/api/openapi.yaml`
```text
No configurations were provided -- using built in recommended configuration by default.

validating docs\api\openapi.yaml...
docs\api\openapi.yaml: validated in 200ms

Woohoo! Your API description is valid. 🎉
```
*(Dokumentasi HTML Redoc juga diperbarui: `docs/api/index.html (295 KiB)`.)*

### C. Pembaruan Koleksi Klien API (Thunder Client)
- Spesifikasi OpenAPI terbaru ([`docs/api/openapi.yaml`](../api/openapi.yaml), versi `0.3.0`, **12 operasi**) dan pratinjau HTML ([`docs/api/index.html`](../api/index.html)) telah diimpor ulang ke **Thunder Client** (koleksi `Piloty Comment API (12)` dengan *base URL* `http://localhost:3000/api/v1`).
- *(Catatan: fitur ekspor berkas JSON koleksi di Thunder Client hanya tersedia pada versi berbayar, sehingga kontrak sumber koleksi disimpan terversi pada [`docs/api/openapi.yaml`](../api/openapi.yaml) beserta tangkapan layar bukti eksekusi **Run Collection** di bawah ini.)*
- **Hasil Run Collection `Piloty Comment API (12)`:** `1 Iterations Passed / 0 Iterations Failed` (`All requests passed`, durasi total `7985ms`) — mencakup `GET /users/{id}/sessions` (`200`, Tests `1/1` pass), `GET/PATCH/DELETE /users/{id}` (`200`, `200`, `409` *onDelete: Restrict*), `GET/POST /users` (`200`, `409` email duplikat), `GET/PATCH/DELETE /rules/{id}` (`200`, `200`, `204`), `GET/POST /rules` (`200`, `201`), serta `GET /youtube/oembed` (`200`, `849ms`).
  ![Hasil Run Collection Thunder Client untuk 12 endpoint Piloty Comment API](../image/img_praktikum/week-9/uji_collections_%28TC_export_is_feature_paid%29.png)

### D. Bukti Uji Mutasi (Pemeriksaan Mutu Uji)
Kode validasi `POST /api/v1/rules` pada `app/api/v1/rules/route.ts` sengaja dirusak sementara dengan mengganti status galat validasi Zod `422` menjadi `400`:

#### 1) Keluaran Saat Kode Dirusak (Uji Terbukti Menangkap Regresi)
```text
 × tests/api/rules.test.ts > POST /api/v1/rules menolak masukan salah > judul kosong 25ms
   → expected 400 to be 422 // Object.is equality
 × tests/api/rules.test.ts > POST /api/v1/rules menolak masukan salah > kategori di luar pilihan 11ms
   → expected 400 to be 422 // Object.is equality

AssertionError: expected 400 to be 422 // Object.is equality
- Expected: 422
+ Received: 400
 ❯ tests/api/rules.test.ts:78:24

 Test Files  1 failed (1)
      Tests  2 failed | 4 passed (6)
```

#### 2) Keluaran Setelah Kode Dikembalikan ke `422`
```text
 Test Files  6 passed (6)
      Tests  35 passed (35)
```

---

## 5. Keputusan Teknis

1. **Pemisahan Data Bersama vs Per Pengguna (Keamanan Cache):**
   - `ModerationRule` dipilih sebagai data bersama yang di-cache (`"use cache"`) karena merupakan aturan referensi moderasi non-PII yang identik untuk seluruh tampilan moderasi dan jauh lebih jarang berubah dibanding aliran komentar.
   - `User` dan `Session` **tidak** dimasukkan ke cache bersama untuk mencegah kebocoran data lintas pengguna maupun paparan PII, sehingga selalu dibaca saat permintaan melalui cookie `HttpOnly`.
   - Metadata video YouTube tidak di-cache bersama dan dibungkus `<Suspense>` agar halaman aturan tetap cepat tampil sementara panggilan jaringan ke YouTube dialirkan secara terpisah (*streaming*).
2. **Pemilihan Profil `cacheLife("hours")` dan `revalidateTag("rules", "max")`:**
   - Profil `"hours"` memberi keseimbangan performa untuk aturan moderasi yang jarang berubah.
   - Pada Route Handler `POST`, `PATCH`, dan `DELETE /api/v1/rules`, dipilih `revalidateTag("rules", "max")` (*stale-while-revalidate*) sesuai rekomendasi Next.js 16 — terbukti dari pengamatan reload ke-1 pasca-`PATCH` yang masih melayani data lama (`22.00.06 WIB`) tanpa memblokir respons, diikuti pembaruan latar belakang yang tampil pada reload ke-2 (`22.00.16 WIB`). `updateTag()` tidak dipakai karena hanya tersedia pada Server Action, sementara `{ expire: 0 }` tidak diperlukan karena keterlambatan satu kali permintaan dapat diterima untuk pembaruan katalog aturan.
3. **Pemilihan Teknik Tiruan (*Mocking*) pada Vitest:**
   - `vi.stubGlobal("fetch", vi.fn(...))` dipakai pada `tests/eksternal/youtube.test.ts` untuk menguji langsung logika internal `ambilMetadataYoutube` (URL query, cek `res.ok`, validasi Zod, `TimeoutError`) tanpa jaringan nyata.
   - `vi.mock("@/lib/eksternal/youtube")` dipakai pada `tests/api/youtube.test.ts` agar pengujian Route Handler `/api/v1/youtube/oembed` terisolasi dari implementasi `fetch` dan fokus memverifikasi kontrak HTTP `200`/`503`/`422` serta header `Cache-Control: no-store`.
   - `vi.mock("next/cache")` dipakai pada uji Route Handler untuk mengganti `revalidateTag`/`cacheLife`/`cacheTag` di luar runtime Next.js sekaligus memverifikasi bahwa `revalidateTag("rules", "max")` hanya dipanggil saat mutasi berhasil (dan **tidak** dipanggil saat validasi gagal, terbantu opsi bawaan `clearMocks` Vitest 5).
   - `vi.mock("server-only", () => ({}))` ditambahkan di seluruh berkas uji yang mengimpor `@/lib/db/prisma` atau `@/lib/eksternal/youtube` karena kedua modul tersebut menerapkan penjagaan `server-only`.
4. **Pencegahan SSRF pada Endpoint Layanan Eksternal:**
   - Endpoint `GET /api/v1/youtube/oembed` hanya menerima parameter `videoId` 11 karakter yang tervalidasi regex (bukan URL sembarang dari klien), lalu menyusun URL tujuan ke host yang dikonfigurasi server (`YOUTUBE_OEMBED_URL`).

---

## 6. Kendala dan Penyelesaian

1. **Konflik peer dependency `@types/node` saat memasang Vitest 5:** `vitest@5.1.2` mensyaratkan `@types/node@^22.0.0 || >=24.0.0`, sedangkan proyek sebelumnya memakai `@types/node@^20`. Diselesaikan secara bersih dengan memperbarui `@types/node` ke `^22` (selaras dengan runtime Node.js `v22.22.2`).
2. **Kompatibilitas `NextRequest.nextUrl` dengan `new Request(...)` di Vitest:** Route Handler Modul 8 sebelumnya membaca `request.nextUrl.pathname` dan `request.nextUrl.searchParams` yang bernilai `undefined` saat dipanggil langsung dengan objek Web standar `new Request(...)`. Diselesaikan dengan merefaktor handler agar menerima `Request` standar dan memakai `new URL(request.url)` tanpa mengubah kontrak HTTP.
3. **Galat `server-only` dan urutan `deleteMany()` pada pengujian DB:** Karena `lib/db/prisma.ts` mengimpor `server-only`, seluruh berkas uji API menambahkan `vi.mock("server-only", () => ({}))`. Selain itu, karena relasi `Session → User` memakai `onDelete: Restrict`, `beforeEach` membersihkan `prisma.session.deleteMany()` terlebih dahulu sebelum `prisma.user.deleteMany()`.
4. **Galat prerender `usePathname()` dan `Blocking Route` (`new Date()` / `cookies()` pada `wajibSesi()`) saat `cacheComponents: true`:**
   - Komponen `AppShell` memanggil `usePathname()` di luar `<Suspense>` sehingga memicu `blocking-prerender-client-hook` pada `/video/[id]`; diselesaikan dengan membungkus `<AppShell>` di dalam `<Suspense>` pada `app/layout.tsx`.
   - Seluruh halaman terproteksi (`/`, `/video`, `/video/[id]`, `/comments`, `/rules`, `/settings`, dan `/auth/login`) sebelumnya memanggil `await wajibSesi()`/`bacaSesi()` (yang mengakses `cookies()`, Prisma, dan `sesi.expiresAt <= new Date()`) langsung di level atas `page.tsx`, sehingga memunculkan peringatan *Blocking Route* (`Next.js encountered the unstable value new Date() while prerendering`) di dev overlay saat pengguna sudah login. Diselesaikan secara aman dengan memindahkan *auth guard* dan seluruh konten terproteksi ke dalam sub-komponen Server Component di balik `<Suspense>` yang memanggil `await connection()` sebelum `wajibSesi()` (bukan dengan men-cache sesi atau memisahkan guard sebagai *sibling*, sehingga nol data privat masuk ke *static shell*), serta menambahkan `/settings/:path*` pada `matcher` `proxy.ts`.
5. **Execution Policy PowerShell pada `npm.ps1`:** Di Windows PowerShell, eksekusi `npm` terblokir kebijakan skrip; diselesaikan dengan memanggil `npm.cmd` dan `npx.cmd`.

---

## 7. Catatan Pemanfaatan AI

- **Alat yang Digunakan:** Antigravity (asisten pengkodean berbasis AI) beserta perkakas CLI lokal (`vitest`, `tsc`, `eslint`, `@redocly/cli`, `prisma`, `curl.exe`, `next build`).
- **Perintah/Prompt Utama:**
  1. Analisis menyeluruh Modul 9 PAW 2026 terhadap arsitektur produk Piloty Comment (pemisahan data bersama vs per pengguna, pemilihan layanan eksternal yang relevan dengan domain YouTube, dan kelayakan integrasi dengan skema Modul 8).
  2. Pembuatan model & migrasi Prisma `ModerationRule`, modul layanan eksternal `lib/eksternal/youtube.ts`, Route Handler `/api/v1/youtube/oembed` dan `/api/v1/rules*`, konfigurasi Cache Components & batas `<Suspense>`/`loading.tsx`/`error.tsx`, serta pembaruan `docs/api/openapi.yaml`.
  3. Penyusunan konfigurasi `vitest.config.mts`, 6 berkas uji otomatis (35 kasus uji), eksekusi uji mutasi, verifikasi live `curl.exe` & cache *stale-while-revalidate*, serta penyusunan dokumen teknis ini.
- **Bagian yang Menggunakan Bantuan AI:** Analisis arsitektur, implementasi kode server/API/UI/uji pada branch `week-9`, pembaruan `docs/api/openapi.yaml`, serta draf dokumentasi `docs/praktikum/modul-09.md`.
- **Cara Memverifikasinya:**
  1. Menjalankan `npm.cmd run test:run` pada basis data uji terpisah `piloty_test` (35/35 uji lulus) dan memeriksa langsung bahwa baris data pada basis data pengembangan `piloty` tidak berubah.
  2. Menjalankan uji mutasi (`422` → `400`) untuk memastikan suite uji benar-benar gagal saat kode dirusak (`expected 400 to be 422`) lalu kembali lulus penuh setelah dikembalikan.
  3. Menjalankan `npx.cmd tsc --noEmit`, `npm.cmd run lint`, `npm.cmd run build` (`14/14` rute sukses dengan `Cache Components` & `Partial Prefetching` aktif), serta `npx.cmd @redocly/cli lint docs/api/openapi.yaml` (`0 errors`, `0 warnings`).
  4. Menguji langsung server lokal menggunakan `curl.exe -i` (`200 no-store` dan `503 application/problem+json`), mengamati 4 tahap stempel waktu cache `/rules` pasca-`PATCH /api/v1/rules/1`, serta memverifikasi tampilan kondisi sebagian pada domain `.invalid`.
