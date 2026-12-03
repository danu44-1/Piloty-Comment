# Dokumen Teknis Modul 8 — RESTful API dengan Route Handlers

**Nama/NIM :** Danu Dimas Putra / 105224003  
**Repositori :** [danu44-1/Piloty-Comment](https://github.com/danu44-1/Piloty-Comment/tree/week-8) — branch: `week-8`  

---

## 1. Daftar Endpoint

Resource utama yang dikelola oleh Prisma ORM pada database PostgreSQL saat ini adalah `User` beserta entitas berelasinya `Session` (`1:N` dengan `onDelete: Restrict`). Seluruh endpoint diletakkan di bawah `/api/v1` terpisah dari `page.tsx`.

*(Catatan: Berkas `docs/kebutuhan.md` belum tersedia sebagai file terpisah di repositori, sehingga acuan kebutuhan dipetakan dari spesifikasi produk pada `README.md` — pengelolaan akun kreator dan manajemen sesi autentikasi.)*

| No | Metode | Path Aktual | Kebutuhan (Acuan Produk) | Kode Status yang Mungkin |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `GET` | `/api/v1/users` | Daftar akun kreator dengan paginasi (`page`, `limit` maks. 50) dan filter pencarian | `200`, `400`, `422`, `500` |
| 2 | `POST` | `/api/v1/users` | Pendaftaran akun kreator baru dengan hashing `scrypt` + CSPRNG salt 16-byte | `201`, `400`, `409`, `422`, `500` |
| 3 | `GET` | `/api/v1/users/{id}` | Pengambilan detail publik akun kreator tunggal (tanpa `salt`/`passwordHash`) | `200`, `400`, `404`, `500` |
| 4 | `PATCH` | `/api/v1/users/{id}` | Pembaruan parsial atribut akun (`email` dan/atau `kataSandi`), menolak `{}` | `200`, `400`, `404`, `409`, `422`, `500` |
| 5 | `DELETE` | `/api/v1/users/{id}` | Penghapusan akun kreator dengan penegakan aturan `onDelete: Restrict` | `204`, `400`, `404`, `409`, `500` |
| 6 | `GET` | `/api/v1/users/{id}/sessions` | Pengambilan daftar sesi aktif milik pengguna tertentu (`User` -> `Session[]`) | `200`, `400`, `404`, `500` |

> **Metode `PUT`:** Secara sengaja tidak diekspor pada `/api/v1/users/{id}` sehingga permintaan `PUT` otomatis dijawab **`405 Method Not Allowed`** oleh Next.js App Router.

---

## 2. Implementasi Route Handler dan Validasi

### A. Struktur Folder `app/api/v1`
```text
app/api/v1/
└── users/
    ├── route.ts                 # GET (daftar + paginasi/filter), POST (buat akun)
    └── [id]/
        ├── route.ts             # GET (detail), PATCH (ubah parsial), DELETE (hapus + cek FK)
        └── sessions/
            └── route.ts         # GET (daftar sesi berelasi milik pengguna)
```

### B. Helper Problem Details (`lib/api/problem-details.ts`)
Penamaan berkas helper disesuaikan dengan konvensi proyek menjadi `lib/api/problem-details.ts` (setara dengan `lib/api/problem.ts` pada panduan modul):

```typescript
import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { skemaId } from "@/lib/scheme/api-user";

export const CONTENT_TYPE_PROBLEM_JSON = "application/problem+json";

export interface InvalidParam {
  name: string;
  reason: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  "invalid-params"?: InvalidParam[];
  [key: string]: unknown;
}

export interface BuatProblemDetailsOptions {
  type?: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  invalidParams?: InvalidParam[];
  extensions?: Record<string, unknown>;
}

export function responProblemDetails(opsi: BuatProblemDetailsOptions): NextResponse {
  const payload: ProblemDetails = {
    type: opsi.type ?? `https://api.piloty.test/errors/${opsi.status}`,
    title: opsi.title,
    status: opsi.status,
    detail: opsi.detail,
    ...(opsi.instance ? { instance: opsi.instance } : {}),
    ...(opsi.invalidParams && opsi.invalidParams.length > 0
      ? { "invalid-params": opsi.invalidParams }
      : {}),
    ...(opsi.extensions ?? {}),
  };

  return NextResponse.json(payload, {
    status: opsi.status,
    headers: {
      "Content-Type": CONTENT_TYPE_PROBLEM_JSON,
    },
  });
}

export function galatJsonRusak(instance?: string, detail?: string): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/bad-request",
    title: "Bad Request",
    status: 400,
    detail: detail ?? "Sintaks payload JSON rusak atau tidak dapat diuraikan.",
    instance,
  });
}

export function galatQueryRusak(instance?: string, detail?: string): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/bad-request",
    title: "Bad Request",
    status: 400,
    detail: detail ?? "Sintaks atau pengodean parameter kueri URL tidak valid.",
    instance,
  });
}

export function galatValidasiZod(error: ZodError, instance?: string): NextResponse {
  const invalidParams: InvalidParam[] = error.issues.map((issue) => ({
    name: issue.path.length > 0 ? issue.path.join(".") : "body",
    reason: issue.message,
  }));

  return responProblemDetails({
    type: "https://api.piloty.test/errors/validation-error",
    title: "Unprocessable Content",
    status: 422,
    detail: "Data masukan tidak memenuhi ketentuan validasi skema.",
    instance,
    invalidParams,
  });
}

export function bacaIdDariParam(
  param: unknown,
  instance?: string,
): { id: number; errorResponse?: never } | { id?: never; errorResponse: NextResponse } {
  const hasil = skemaId.safeParse(param);
  if (!hasil.success) {
    return {
      errorResponse: responProblemDetails({
        type: "https://api.piloty.test/errors/invalid-id",
        title: "Bad Request",
        status: 400,
        detail: "Parameter ID harus berupa bilangan bulat positif.",
        instance,
        invalidParams: [
          {
            name: "id",
            reason: hasil.error.issues[0]?.message ?? "ID harus berupa bilangan bulat positif.",
          },
        ],
      }),
    };
  }

  return { id: hasil.data };
}

export function galatTidakDitemukan(
  resource: string,
  id: number | string,
  instance?: string,
): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/not-found",
    title: "Not Found",
    status: 404,
    detail: `${resource} dengan pengenal '${id}' tidak ditemukan.`,
    instance,
  });
}

export function galatKonflik(detail: string, instance?: string): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/conflict",
    title: "Conflict",
    status: 409,
    detail,
    instance,
  });
}

export function galatServer(detail?: string, instance?: string): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/internal-server-error",
    title: "Internal Server Error",
    status: 500,
    detail: detail ?? "Terjadi kesalahan internal pada pemrosesan server.",
    instance,
  });
}
```

### C. Skema Validasi Zod (`lib/scheme/api-user.ts`)
Seluruh skema API dipisahkan pada `lib/scheme/api-user.ts` (menggunakan Zod v4) tanpa merusak skema form UI Modul 5:

```typescript
import { z } from "zod";

export const skemaId = z.preprocess(
  (v) => (typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : v),
  z
    .string({ error: "ID wajib diisi." })
    .regex(/^[1-9]\d*$/, { error: "ID harus berupa bilangan bulat positif." })
    .transform((val) => Number.parseInt(val, 10)),
);

export const skemaIdParam = z.object({
  id: skemaId,
});

export const skemaPostUser = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const obj = { ...(raw as Record<string, unknown>) };
      if (obj.kataSandi === undefined && typeof obj.password === "string") {
        obj.kataSandi = obj.password;
      }
      return obj;
    }
    return raw;
  },
  z.object({
    email: z
      .string({ error: "Email wajib diisi." })
      .trim()
      .min(1, { error: "Email wajib diisi." })
      .pipe(z.email({ error: "Format email tidak valid." })),
    kataSandi: z
      .string({ error: "Kata sandi wajib diisi." })
      .min(8, { error: "Kata sandi minimal 8 karakter." }),
  }),
);

export const skemaPatchUser = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const obj = { ...(raw as Record<string, unknown>) };
      if (obj.kataSandi === undefined && typeof obj.password === "string") {
        obj.kataSandi = obj.password;
      }
      return obj;
    }
    return raw;
  },
  z
    .object({
      email: z
        .string({ error: "Email harus berupa teks." })
        .trim()
        .min(1, { error: "Email tidak boleh kosong jika diisi." })
        .pipe(z.email({ error: "Format email tidak valid." }))
        .optional(),
      kataSandi: z
        .string({ error: "Kata sandi harus berupa teks." })
        .min(8, { error: "Kata sandi minimal 8 karakter." })
        .optional(),
    })
    .refine((data) => data.email !== undefined || data.kataSandi !== undefined, {
      error: "Minimal satu field (email atau kataSandi) harus disertakan untuk pembaruan.",
    }),
);

export const skemaUserQuery = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const obj = { ...(raw as Record<string, unknown>) };
      if (obj.page === undefined && obj.halaman !== undefined) obj.page = obj.halaman;
      if (obj.limit === undefined && obj.batas !== undefined) obj.limit = obj.batas;
      if (obj.search === undefined && obj.q !== undefined) obj.search = obj.q;
      return obj;
    }
    return raw;
  },
  z.object({
    page: z.coerce
      .number({ error: "Halaman (page) harus berupa angka." })
      .int({ error: "Halaman (page) harus berupa bilangan bulat." })
      .min(1, { error: "Halaman (page) minimal bernilai 1." })
      .default(1),
    limit: z.coerce
      .number({ error: "Batas (limit) harus berupa angka." })
      .int({ error: "Batas (limit) harus berupa bilangan bulat." })
      .min(1, { error: "Batas (limit) minimal bernilai 1." })
      .max(50, { error: "Batas (limit) maksimal bernilai 50." })
      .default(10),
    search: z.string({ error: "Pencarian harus berupa teks." }).trim().optional(),
    email: z.string({ error: "Filter email harus berupa teks." }).trim().optional(),
  }),
);
```

### D. Aturan Pemetaan Hasil ke Kode Status HTTP
* **`400 Bad Request`:** JSON payload rusak (`request.json()` melempar `SyntaxError`), parameter path `id` bukan bilangan bulat positif (mis. `abc`, `0`, `-1`), atau sintaks kueri URL rusak.
* **`404 Not Found`:** `findUnique` mengembalikan `null` pada `GET /users/{id}` dan `GET /users/{id}/sessions`, atau Prisma melempar kode `P2025` pada `PATCH` / `DELETE`.
* **`409 Conflict`:** Prisma melempar `P2002` (email duplikat pada `POST` atau `PATCH`), atau `P2003` (pelanggaran foreign key `onDelete: Restrict` saat `DELETE` akun yang masih memiliki `Session`).
* **`422 Unprocessable Content`:** JSON/query valid secara sintaks, namun gagal lolos skema Zod (`email` tidak valid, `kataSandi` < 8 karakter, body `PATCH` kosong `{}`, atau `limit > 50`).
* **`405 Method Not Allowed`:** Metode HTTP tidak diekspor pada `route.ts` (misal `PUT`).
* **`500 Internal Server Error`:** Kegagalan tak terduga basis data/server; detail teknis hanya dicatat di log server (`console.error`), tidak dikirim ke klien.

---

## 3. Format Galat Problem Details

Seluruh respons galat dikembalikan dengan header `Content-Type: application/problem+json` mengikuti RFC 9457. Berikut contoh respons lengkap aktual (header dan body) dari pengujian:

### A. Contoh `400 Bad Request` (Payload JSON Rusak & ID Tidak Valid)
```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "type": "https://api.piloty.test/errors/bad-request",
  "title": "Bad Request",
  "status": 400,
  "detail": "Sintaks payload JSON rusak atau tidak dapat diuraikan.",
  "instance": "/api/v1/users"
}
```
```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "type": "https://api.piloty.test/errors/invalid-id",
  "title": "Bad Request",
  "status": 400,
  "detail": "Parameter ID harus berupa bilangan bulat positif.",
  "instance": "/api/v1/users/abc",
  "invalid-params": [
    {
      "name": "id",
      "reason": "ID harus berupa bilangan bulat positif."
    }
  ]
}
```

### B. Contoh `404 Not Found`
```http
HTTP/1.1 404 Not Found
Content-Type: application/problem+json

{
  "type": "https://api.piloty.test/errors/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "Pengguna dengan pengenal '999999' tidak ditemukan.",
  "instance": "/api/v1/users/999999"
}
```

### C. Contoh `409 Conflict` (Duplikasi Email `P2002` & Relasi `onDelete: Restrict` `P2003`)
```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "https://api.piloty.test/errors/conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "Pengguna tidak dapat dihapus karena masih memiliki relasi data sesi aktif (aturan relasi onDelete: Restrict).",
  "instance": "/api/v1/users/10"
}
```

### D. Contoh `422 Unprocessable Content` (Validasi Skema Zod)
```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://api.piloty.test/errors/validation-error",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "Data masukan tidak memenuhi ketentuan validasi skema.",
  "instance": "/api/v1/users",
  "invalid-params": [
    {
      "name": "email",
      "reason": "Format email tidak valid."
    },
    {
      "name": "kataSandi",
      "reason": "Kata sandi minimal 8 karakter."
    }
  ]
}
```

---

## 4. Spesifikasi OpenAPI

* **Berkas Spesifikasi:** [`docs/api/openapi.yaml`](../api/openapi.yaml) (OpenAPI `3.1.0`, `security: []`, 6 operasi dengan `operationId` unik dan `$ref` komponen).
* **Dokumentasi HTML Redoc:** [`docs/api/index.html`](../api/index.html) (306 KiB).

### Keluaran `npx @redocly/cli lint docs/api/openapi.yaml`
```text
No configurations were provided -- using built in recommended configuration by default.

validating docs\api\openapi.yaml...
docs\api\openapi.yaml: validated in 122ms

Woohoo! Your API description is valid. 🎉
```
*(0 errors, 0 warnings.)*

### Keluaran `npx @redocly/cli build-docs docs/api/openapi.yaml -o docs/api/index.html`
```text
Prerendering docs
🎉 bundled successfully in: docs\api\index.html (306 KiB) [⏱ 325ms].
```

### Selisih yang Ditemukan antara Spesifikasi dan Kode, beserta Perbaikannya
1. **Kesalahan sintaks YAML pada deskripsi `: Restrict`:** Deskripsi respons `409` pada `DELETE /users/{id}` yang memuat `: Restrict` tanpa tanda kutip memicu galat parsing YAML; diperbaiki dengan memberi tanda petik tunggal pada nilai string tersebut.
2. **Peringatan `license` dan `no-server-example.com` pada Redocly:** Menambahkan objek `license` (`MIT`) dan `security: []` di tingkat root agar memenuhi aturan bawaan `recommended`. Nilai `servers[0].url` disetel ke `/api/v1` (relatif) agar lolos lint tanpa peringatan tanpa berkas konfigurasi tambahan, dengan catatan saat diimpor ke klien API (Thunder Client/Bruno), URL dasar perlu dilengkapi menjadi `http://localhost:3000/api/v1`.
3. **Alias field & parameter kueri di Zod vs OpenAPI:** Implementasi `lib/scheme/api-user.ts` menerima alias `password` (untuk `kataSandi`) serta `halaman`, `batas`, `q` (untuk `page`, `limit`, `search`) lewat `z.preprocess`, sementara kontrak publik `openapi.yaml` mendokumentasikan nama kanonis `kataSandi`, `page`, `limit`, `search`, dan `email`.
4. **Perilaku `GET /users?search=%E0%A4%A` lewat HTTP nyata:** Pada handler `app/api/v1/users/route.ts` terdapat `decodeURIComponent(request.url)` untuk menangkap kueri rusak sebagai `400`, namun saat diuji lewat `next dev`, Next.js `NextRequest` menormalisasi percent-encoding tersebut sebelum masuk handler sehingga mengembalikan `200 OK` (tercatat jujur sebagai `Gagal` pada kasus no. 4).

---

## 5. Hasil Pengujian Manual

Pengujian manual dijalankan langsung menggunakan **`curl.exe`** terhadap server Next.js lokal (`next dev`) dan PostgreSQL lokal dengan akun seed `demo@piloty.test` (`<ID_SEED> = 10`, memiliki 2 relasi `Session`) serta akun dummy sementara (`<ID_BARU> = 20`), ditambah verifikasi klien grafis **Thunder Client**.

### A. Tabel 20 Kasus Uji `curl.exe`

| No | Permintaan (`curl.exe`) | Status Harapan | Status Aktual | Lulus/Gagal |
| :-: | :--- | :--- | :--- | :-: |
| 1 | `GET /api/v1/users` | `200` (data + pagination, tanpa rahasia) | `200` (`4` baris user, `page=1, limit=10`) | **Lulus** |
| 2 | `GET /api/v1/users?page=1&limit=2&search=demo@piloty.test` | `200` (cocok dengan akun seed) | `200` (`id:10`, `demo@piloty.test`, `limit:2`) | **Lulus** |
| 3 | `GET /api/v1/users?limit=51` | `422` (`application/problem+json`) | `422` (`invalid-params` pada `limit`) | **Lulus** |
| 4 | `GET /api/v1/users?search=%E0%A4%A` | `400` (`application/problem+json`) | `200` (`NextRequest` menormalisasi URL) | **Gagal** |
| 5 | `POST /api/v1/users` (JSON rusak `{"email": `) | `400` (`application/problem+json`) | `400` (`title: "Bad Request"`) | **Lulus** |
| 6 | `POST /api/v1/users` (email & kataSandi invalid) | `422` (`application/problem+json`) | `422` (`invalid-params`: `email`, `kataSandi`) | **Lulus** |
| 7 | `POST /api/v1/users` (user dummy `@piloty.test` valid) | `201` + header `Location` | `201` + `Location: /api/v1/users/20` | **Lulus** |
| 8 | `POST /api/v1/users` (email duplikat `demo@piloty.test`) | `409` (`P2002`) | `409` (`title: "Conflict"`) | **Lulus** |
| 9 | `GET /api/v1/users/20` | `200` (detail tanpa `salt`/`passwordHash`) | `200` (`id:20`, tanpa kolom rahasia) | **Lulus** |
| 10 | `GET /api/v1/users/abc` | `400` (ID non-integer positif) | `400` (`invalid-params` pada `id`) | **Lulus** |
| 11 | `GET /api/v1/users/999999` | `404` (`Not Found`) | `404` (`title: "Not Found"`) | **Lulus** |
| 12 | `PATCH /api/v1/users/20` (`{"email":"curl.updated...@piloty.test"}`) | `200` (`email` diperbarui) | `200` (`email` & `updatedAt` diperbarui) | **Lulus** |
| 13 | `PATCH /api/v1/users/20` (`{}` body kosong) | `422` (menolak body kosong) | `422` (`invalid-params` pada `body`) | **Lulus** |
| 14 | `PATCH /api/v1/users/999999` | `404` (`P2025`) | `404` (`title: "Not Found"`) | **Lulus** |
| 15 | `GET /api/v1/users/10/sessions` (relasi akun seed) | `200` (`data[]` sesi milik user 10) | `200` (`2` record `Session` milik `userId:10`) | **Lulus** |
| 16 | `GET /api/v1/users/999999/sessions` | `404` (`Not Found`) | `404` (`title: "Not Found"`) | **Lulus** |
| 17 | `DELETE /api/v1/users/10` (akun seed dengan sesi aktif) | `409` (`P2003` / `onDelete: Restrict`) | `409` (`title: "Conflict"`) | **Lulus** |
| 18 | `DELETE /api/v1/users/20` (akun dummy tanpa sesi) | `204` (body kosong) | `204` (body kosong `""`) | **Lulus** |
| 19 | `DELETE /api/v1/users/20` (hapus ulang) | `404` (`P2025`) | `404` (`title: "Not Found"`) | **Lulus** |
| 20 | `PUT /api/v1/users/10` | `405` (`Method Not Allowed`) | `405` (body kosong `""`) | **Lulus** |

**Persentase Kelulusan `curl.exe`:** **19 / 20 = 95%** *(memenuhi syarat minimal 12 kasus dan $\ge 90\%$ lulus)*.

### B. Potongan Keluaran `curl.exe -i`
```http
# Kasus 7: POST /api/v1/users -> 201 Created + Location
STATUS: 201
CONTENT_TYPE: application/json
LOCATION: /api/v1/users/20
BODY: {"id":20,"uuid":"60bc0a5c-1b66-4b13-9e42-1fa8f86edc40","email":"curl.uji.1796304261@piloty.test","createdAt":"2026-12-03T13:24:22.675Z","updatedAt":"2026-12-03T13:24:22.675Z"}

# Kasus 17: DELETE /api/v1/users/10 -> 409 Conflict (P2003 onDelete: Restrict)
STATUS: 409
CONTENT_TYPE: application/problem+json
BODY: {"type":"https://api.piloty.test/errors/conflict","title":"Conflict","status":409,"detail":"Pengguna tidak dapat dihapus karena masih memiliki relasi data sesi aktif (aturan relasi onDelete: Restrict).","instance":"/api/v1/users/10"}

# Kasus 18: DELETE /api/v1/users/20 -> 204 No Content
STATUS: 204
BODY: 
```

### C. Pengujian Klien Grafis (Thunder Client)
1. **Asersi Status pada Single Request (`GET /users/{id}/sessions`):**
   * Uji `ResponseCode equal 200` pada tab `Tests` menghasilkan **`Pass (1/1)`** dengan status `200 OK`, ukuran `154 Bytes`, dan waktu respon `155 ms`.
   * ![Uji asersi status GET sessions pada Thunder Client](../image/img_praktikum/week-8/test_SessionGET.png)
2. **Run Collection (6 Operasi API):**
   * Eksekusi berurutan pada koleksi `Piloty Comment API (6)` menghasilkan **`1 Iterations Passed / 0 Iterations Failed`** (`All requests passed`):
     * Pada eksekusi awal sebelum duplikasi (`uji_dengan_ThunClient.png`): `GET sessions` (`200`), `GET detail` (`200`), `PATCH` (`200`), `DEL` (`409` karena akun masih berelasi sesi), `GET koleksi` (`200`), dan `POST` (`201`).
     * Pada eksekusi setelah penambahan test (`uji_setelahTest.png`): `GET sessions` (`200`, Tests **`1/1 Pass`**), `GET detail` (`200`), `PATCH` (`200`), `DEL` (`409`), `GET koleksi` (`200`), dan `POST` (`409` karena email uji pada body sudah ada di database dari eksekusi sebelumnya). *(Catatan: kolom `Tests` masih `0/0` pada 5 request selain `GET sessions`.)*
   * ![Hasil Run Collection Thunder Client setelah penambahan assertion](../image/img_praktikum/week-8/uji_setelahTest.png)
   * ![Hasil Run Collection Thunder Client dengan POST 201 dan DEL 409](../image/img_praktikum/week-8/uji_dengan_ThunClient.png)

---

## 6. Keputusan Teknis dan Kendala

1. **Alasan Pemilihan `400` vs `422` (RFC 9110 & RFC 9457):**
   * Mengacu pada **RFC 9110 §15.5.1**, `400 Bad Request` dipakai ketika klien mengirim permintaan yang tidak dapat diuraikan atau melanggar bentuk protokol/sintaks dasar (JSON malformed, path `id` non-integer seperti `abc`, atau encoding kueri rusak).
   * Mengacu pada **RFC 9110 §15.5.21**, `422 Unprocessable Content` dipakai ketika sintaks JSON/query valid dan dapat diuraikan server, tetapi nilainya tidak memenuhi aturan domain/skema Zod (email invalid, `kataSandi` < 8 karakter, body `PATCH` kosong `{}`, dan `limit > 50`). Pemilihan `422` pada `limit > 50` berbeda dari contoh modul (`400` untuk `batas=500`) agar pemisahan antara kesalahan sintaks (`400`) dan pelanggaran batas aturan validasi (`422`) konsisten di seluruh endpoint dan `openapi.yaml`. Seluruh galat mengikuti format **RFC 9457** (`application/problem+json`).
2. **Alasan `409 Conflict` pada `DELETE` (RFC 9110 §15.5.10):**
   * Relasi `User` -> `Session` pada `prisma/schema.prisma` menggunakan `onDelete: Restrict`. Penghapusan tidak memakai `Cascade` secara diam-diam pada API agar sesi autentikasi yang masih aktif terlindungi dan tidak menimbulkan penghapusan tak disengaja. Ketika Prisma melempar `P2003`, handler memetakannya menjadi `409 Conflict` sesuai RFC 9110 §15.5.10 (konflik dengan state resource/relasi saat ini).
3. **Batas Maksimum Paginasi (`limit` maksimal `50`):**
   * Dibatasi maksimum `50` item per permintaan untuk mencegah *unbounded query* yang dapat membebani memori server dan database. Pembacaan baris (`findMany`) dan penghitungan `total` (`count`) dibungkus dalam `prisma.$transaction` agar metadata paginasi konsisten.
4. **Struktur Path & Peniadaan `PUT`:**
   * Menggunakan kata benda jamak (`/api/v1/users`), parameter ID eksplisit (`/api/v1/users/{id}`), dan sub-resource relasi (`/api/v1/users/{id}/sessions`). Metode `PUT` tidak diimplementasikan karena penggantian entitas penuh berisiko menimpa kolom internal sensitif (`id`, `uuid`, `salt`, `passwordHash`) dan relasi `sessions`; mutasi dilakukan secara parsial melalui `PATCH`.
5. **Kendala yang Ditemui:**
   * **PowerShell `curl` vs `curl.exe`:** Di Windows PowerShell, `curl` adalah alias `Invoke-WebRequest`, sehingga pengujian terminal harus memanggil `curl.exe` dan menulis payload dari berkas/escaping UTF-8 agar tidak terkena kesalahan kutip.
   * **Normalisasi URL oleh Next.js `NextRequest`:** Request `GET /users?search=%E0%A4%A` dinormalisasi oleh lapisan HTTP Next.js sebelum `decodeURIComponent(request.url)` dijalankan di handler (kasus no. 4).
   * **Batasan Thunder Client Versi Gratis:** Muncul notifikasi *"Local Environment is supported only in the paid version"*, sehingga setelah impor `openapi.yaml` (yang memakai `servers.url: /api/v1`), URL penuh `http://localhost:3000/api/v1` atau global environment perlu dikonfigurasi pada request Thunder Client agar tidak langsung `Error (0 ms)`.

---

## 7. Catatan Pemanfaatan AI

* **Alat yang Digunakan:** Antigravity (asisten pengkodean berbasis AI) beserta CLI validator/runtime lokal (`tsc`, `eslint`, `@redocly/cli`, `curl.exe`).
* **Perintah/Prompt Utama yang Diberikan:**
  1. Inspeksi read-only arsitektur proyek, Prisma schema, dan skema Zod yang ada untuk menentukan resource API utama.
  2. Pembuatan skema Zod (`skemaPostUser`, `skemaPatchUser`, `skemaUserQuery`, `skemaId`) dan helper RFC 9457 Problem Details (`400`, `404`, `409`, `422`, `500`).
  3. Implementasi 6 Route Handlers di bawah `app/api/v1/users` (tanpa `PUT` dan tanpa mengubah `prisma/schema.prisma`).
  4. Penyusunan `docs/api/openapi.yaml` (OpenAPI 3.1.0), pengujian `curl.exe`, serta perapihan struktur `docs/praktikum/modul-08.md` mengikuti format Modul 8 PAW.
* **Bagian yang Menggunakan Bantuan AI:**
  * Pembuatan berkas `lib/scheme/api-user.ts`, `lib/api/problem-details.ts`, `app/api/v1/users/route.ts`, `app/api/v1/users/[id]/route.ts`, `app/api/v1/users/[id]/sessions/route.ts`, `docs/api/openapi.yaml`, skrip uji `scripts/test-api.ts`, serta penyusunan dokumen teknis ini.
* **Cara Memverifikasinya:**
  1. Memeriksa kesesuaian tipe dan sintaks dengan menjalankan `npx tsc --noEmit` dan `npm run lint` (keduanya selesai dengan exit code `0` tanpa error).
  2. Memvalidasi kontrak OpenAPI dengan `npx @redocly/cli lint docs/api/openapi.yaml` (`0 errors`, `0 warnings`) dan memeriksa hasil pratinjau `docs/api/index.html`.
  3. Menjalankan 20 kasus uji HTTP langsung menggunakan `curl.exe -i` ke server `next dev` dan PostgreSQL lokal (mencatat hasil nyata 19/20 lulus dan menandai kasus no. 4 gagal sesuai respons aktual), serta menguji koleksi endpoint dan asersi `ResponseCode` di Thunder Client.
