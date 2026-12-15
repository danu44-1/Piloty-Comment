# Matriks Akses & Kebijakan Keamanan — Piloty Comment

Dokumen ini mencatat matriks akses berbasis peran (*Role-Based Access Control* / RBAC) dan aturan kepemilikan objek yang ditegakkan pada server **Piloty Comment** (disinkronkan dengan `lib/otorisasi.ts`, `lib/dal.ts`, dan `docs/praktikum/modul-10.md`).

Prinsip yang diterapkan:
- **Deny by default:** izin yang tidak tercantum pada matriks `IZIN` di `lib/otorisasi.ts` otomatis ditolak.
- **Least privilege:** pengguna yang mendaftar sendiri melalui `/auth/signup` atau `/api/auth/sign-up/email` selalu memperoleh peran terendah (`MODERATOR`) karena kolom `role` disetel `input: false`; nilai peran yang kosong atau tidak dikenal dipetakan secara defensif ke `MODERATOR` di `lib/dal.ts`.
- **Defense in depth:** `proxy.ts` hanya melakukan pengalihan optimistik; pemeriksaan sesi (`401`), peran (`403`), dan kepemilikan objek di klausa `where` kueri (`404`) ditegakkan di setiap halaman, Server Action, dan Route Handler.

---

## Matriks Akses (`resource:aksi` × Peran)

| Izin / Aksi (`resource:aksi`) | Pintu Masuk Produk | Tamu (Tanpa Sesi) | `MODERATOR` *(Default)* | `ADMIN` |
| :--- | :--- | :---: | :---: | :---: |
| Membuka halaman autentikasi publik | `/auth/login`, `/auth/signup`, `/api/auth/*` | Ya | Ya | Ya |
| Melihat metadata oEmbed publik | `GET /api/v1/youtube/oembed` | Ya | Ya | Ya |
| Melihat daftar aturan dalam cakupan (`rule:lihat`) | `/rules`, `GET /api/v1/rules`, `GET /api/v1/rules/{id}` (milik sendiri) | Tidak (`401` / redirect) | Ya *(milik sendiri)* | Ya *(semua)* |
| Membuat aturan moderasi (`rule:buat`) | Server Action `buatRule`, `POST /api/v1/rules` | Tidak (`401`) | Ya *(pemilik dari sesi)* | Ya |
| Mengubah aturan milik sendiri (`rule:ubah`) | Server Action `ubahStatusRule`, `PATCH /api/v1/rules/{id}` | Tidak (`401`) | Ya *(milik sendiri)* | Ya |
| Menghapus aturan milik sendiri (`rule:hapus`) | Server Action `hapusRule`, `DELETE /api/v1/rules/{id}` | Tidak (`401`) | Ya *(milik sendiri)* | Ya |
| Mengakses / mengubah / menghapus aturan milik pengguna lain (`rule:kelola-semua`) | `GET` / `PATCH` / `DELETE /api/v1/rules/{id}`, `hapusRule`, `ubahStatusRule` | Tidak (`401`) | **Tidak (`404`)** | Ya |
| Mengelola akun & sesi milik sendiri | `/settings` (`perbaruiEmail`, `perbaruiKataSandi`, `akhiriSesiTertentuAction`, `hapusAkunPengguna`) | Tidak (`401` / redirect) | Ya *(milik sendiri)* | Ya *(milik sendiri)* |
| Melihat daftar pengguna (`pengguna:lihat`) | `/admin/users`, `GET /api/v1/users`, `GET /api/v1/users/{id}`, `GET /api/v1/users/{id}/sessions` | Tidak (`401`) | **Tidak (`403`)** | Ya |
| Mengubah peran pengguna (`pengguna:ubah-peran`) | Server Action `ubahPeran` di `/admin/users` | Tidak (`401`) | **Tidak (`403`)** | Ya *(menolak self-demotion & mencabut sesi target)* |
| Mengelola akun pengguna via REST API (`pengguna:kelola`) | `POST /api/v1/users`, `PATCH /api/v1/users/{id}`, `DELETE /api/v1/users/{id}` | Tidak (`401`) | **Tidak (`403`)** | Ya *(menolak hapus diri sendiri `409`)* |

---

## Aturan Kepemilikan Objek & Semantik Kode Status

- **Entitas berkepemilikan:** `ModerationRule` menyimpan pemilik pada kolom `pemilikId String?` yang berelasi ke `User.id` (`onDelete: Cascade`). Aturan bawaan sistem hasil seed memiliki `pemilikId = null` dan hanya dapat diubah/dihapus oleh `ADMIN`.
- **Helper cakupan (`cakupanRule`):** bagi `MODERATOR` mengembalikan `{ pemilikId: p.id }`, sedangkan bagi `ADMIN` (pemegang izin `rule:kelola-semua`) mengembalikan `{}`.
- **Semantik kode penolakan HTTP:**
  - **`401 Unauthorized`**: pengguna belum masuk atau sesi tidak sah/kedaluwarsa.
  - **`403 Forbidden`**: pengguna terautentikasi, tetapi perannya tidak memiliki izin pada matriks `IZIN`.
  - **`404 Not Found`**: objek `ModerationRule` tidak ada atau dimiliki oleh pengguna lain — respons disamakan untuk mencegah *ID enumeration* / *existence oracle* (OWASP A01:2025).
