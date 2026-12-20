# Klasifikasi Data & Pelindungan Data Pribadi — Piloty Comment

**Versi Rilis:** `sec-0.3`  
**Tanggal:** 2026-12-20  
**Produk:** Piloty Comment  
**Rujukan Hukum & Standar:** UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP), PP No. 33 Tahun 2026, Stallings & Brown Bab 5, Materi KKS Pekan 10.

---

## 1. Skema Klasifikasi Data Produk

Seluruh data yang disimpan atau diproses oleh **Piloty Comment** (merujuk skema aktual [`prisma/schema.prisma`](../prisma/schema.prisma) dan layanan pendukung) diklasifikasikan ke dalam empat tingkat sensitivitas yang menentukan rating *Confidentiality* (C) pada inventaris aset dan kontrol teknis minimumnya:

| ID Aset | Data / Objek | Lokasi Penyimpanan | Kelas Data | Jenis Data Pribadi (UU PDP Pasal 4) | Kontrol Teknis Minimum | Retensi & Pemusnahan | Risiko Terkait |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- | :---: |
| **DA-04a** | Metadata video YouTube publik (judul, thumbnail oEmbed) | Respons API `GET /api/v1/youtube/oembed` (non-persisten) | **Publik** | Bukan data pribadi | Integritas respons & validasi URL/ID video via Zod; proteksi CSP `img-src` | Tidak disimpan persisten | `T-04`, `T-10` |
| **DA-05** | Konfigurasi aturan moderasi (`ModerationRule`: `code`, `title`, `description`, `category`, `enabled`, `pemilikId`) | PostgreSQL `piloty` tabel `"ModerationRule"` | **Internal** | Bukan data pribadi (terkait ID pemilik) | Hanya pengguna login; RBAC + *object-level ownership* (`cakupanRule` anti-IDOR); akses DB `app_runtime` tanpa hak DDL | Selama akun aktif; *cascade delete* saat akun dihapus | `T-03`, `T-09` |
| **DA-03** | Log keamanan aplikasi & host (`waktu` UTC, `event`, `ip`, `account` hash SHA-256 12-hex, `rute`, `status`) | `journald` → Loki (`loki_data`) di jaringan `monitoring` | **Internal** (naik ke **Rahasia** jika memuat IP pengguna) | Pseudonimisasi (tanpa email/password mentah) | *Redaction* ketat di `lib/security-log.ts`; Loki tanpa port publik; Grafana hanya Host-Only berautentikasi | Retensi log operasional 30 hari (lab: rotasi otomatis) | `T-05`, `T-07` |
| **DA-01a** | Profil pengguna (`User`: `id`, `name`, `email`, `emailVerified`, `image`, `role`) | PostgreSQL `piloty` tabel `"user"` | **Rahasia** | **Data Pribadi Umum** (Pasal 4 ayat 3 — kombinasi nama + email mengidentifikasi individu) | RBAC khusus `ADMIN` pada `/admin/users` & `/api/v1/users`; DTO minimal; TLS 1.2/1.3 + HSTS; DB terisolasi di jaringan `backend` (`internal: true`); tidak dicatat mentah di log; backup terenkripsi `age` | Dihapus saat akun dihapus; arsip backup lama kedaluwarsa otomatis setelah **14 hari** | `T-01`, `T-06` |
| **DA-04b** | Payload komentar audiens YouTube (nama penulis, isi teks komentar) | Diproses di memori aplikasi & dirender di UI | **Rahasia** | **Data Pribadi Umum** (nama akun publik + interaksi) | Sanitasi/rendering pure text React (tanpa `dangerouslySetInnerHTML`), CSP ketat, TLS in-transit | Non-persisten pada rilis `sec-0.3` | `T-04`, `T-10` |
| **DA-02** | Sesi autentikasi (`Session`: `token`, `ipAddress`, `userAgent`, `expiresAt`) | PostgreSQL `piloty` tabel `"session"` & cookie browser | **Sangat Rahasia** | Data Pribadi Umum (`ipAddress`, `userAgent`) + Kredensial Sesi | Cookie `HttpOnly`, `SameSite=Lax`, `Secure` (HTTPS); kolom `token` tidak pernah dikirim di API DTO (`/sessions`); masa berlaku 8 jam; pencabutan otomatis saat ubah peran | Dihapus saat logout/ubah peran/kedaluwarsa | `T-01`, `T-06` |
| **DA-01b** | Kredensial & token akun (`Account`: hash `password`, `accessToken`, `refreshToken`, `idToken`; `Verification`: `value`) | PostgreSQL `piloty` tabel `"account"` & `"verification"` | **Sangat Rahasia** | Kredensial Autentikasi Kritis | Hashing kata sandi lambat (`scrypt` via Better Auth), tidak pernah kembali di respons API atau log, DB tidak terekspos & role `app_runtime` | Dihapus *cascade* saat akun dihapus; backup kedaluwarsa 14 hari | `T-02`, `T-06` |
| **DA-06** | Secrets infrastruktur (`db_password`, `database_url`, `better_auth_secret`, `grafana_admin_password`) | Host VM `/etc/piloty/secrets/` (`chmod 600` per UID layanan) → `/run/secrets/*` | **Sangat Rahasia** | Kunci Kriptografi & Kredensial Sistem | Di luar repositori Git & environment variable; `gitleaks` bersih; kepemilikan UID khusus (`70`, `1001`, `472`); rotasi berkala | Dimusnahkan segera setelah rotasi berhasil | `T-07` |
| **DA-07** | Arsip backup basis data (`piloty-*.dump.age`) & kunci dekripsi `backup-key.txt` | Arsip di `/srv/backup/` VM + salinan offsite laptop; **private key HANYA di laptop** | **Sangat Rahasia** | Memuat seluruh salinan Data Pribadi Umum & Kredensial | Enkripsi asimetris `age` (X25519) memakai *public key* saja di VM (`backup-recipients.txt`), izin file `600`, verifikasi integritas `sha256sum`, uji restore berkala | Retensi otomatis **14 hari** di VM (`find -mtime +14 -delete`) dan disinkronkan pada salinan offsite | `T-06`, `T-09` |

---

## 2. Penerapan Prinsip Pemrosesan UU PDP (Pasal 16 ayat 2 & PP 33/2026)

| Prinsip UU PDP | Keputusan Desain pada Piloty Comment |
| :--- | :--- |
| **Pengumpulan terbatas & spesifik** | Aplikasi hanya menyimpan `name` dan `email` untuk akun moderator/admin — tidak meminta NIK, alamat rumah, nomor HP, atau data pribadi spesifik (strategi *risk avoidance*). |
| **Sesuai tujuan & minimasi paparan** | Endpoint `/api/v1/users` dan `/api/v1/users/{id}/sessions` menerapkan DTO minimal (tidak pernah mengeluarkan kolom `password` maupun `session.token`). |
| **Keamanan pemrosesan (Pasal 39 & PP 33/2026)** | Pseudonimisasi email pada log (`samarkanAkun` SHA-256 12-hex), enkripsi in-transit (TLS 1.2/1.3 + HSTS), enkripsi backup (`age`), isolasi jaringan `backend` (`internal: true`), dan pemisahan role basis data (`app_runtime`). |
| **Retensi & pemusnahan** | Penghapusan akun men-*cascade* `Session`, `Account`, dan `ModerationRule`; arsip backup lama otomatis dihapus setelah 14 hari agar data yang telah dihapus tidak bertahan selamanya di salinan lama. |
| **Notifikasi kegagalan (Pasal 46)** | Prosedur pelaporan maksimal **3 × 24 jam** ke subjek data dan lembaga tertanam pada [`security/ir-plan.md`](./ir-plan.md) dan [`security/playbooks/PB-01-password-guessing.md`](./playbooks/PB-01-password-guessing.md). |
| **Akuntabilitas** | Seluruh klasifikasi, konfigurasi, dan bukti uji terdokumentasi di folder `security/` dan dilacak per rilis (`sec-0.3`). |

---

## 3. Keamanan Basis Data: Pemisahan Role PostgreSQL (*Least Privilege*)

Sesuai Pekan 10 (Stallings & Brown Bab 5.4–5.5), akses basis data dipisahkan menjadi dua peran melalui [`scripts/db-init-roles.sql`](../scripts/db-init-roles.sql):
1. **`app_owner`:** Pemilik skema basis data `piloty`. Hanya dipakai untuk migrasi skema (`prisma migrate deploy`), seeding awal, dan `pg_dump` terjadwal.
2. **`app_runtime`:** Dipakai oleh kontainer aplikasi `piloty-app` saat runtime (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`). Hanya diberi hak `CONNECT`, `USAGE` pada schema `public`, serta `SELECT, INSERT, UPDATE, DELETE` pada tabel operasional — **tidak dapat menjalankan DDL (`DROP TABLE`, `CREATE TABLE`, `ALTER TABLE`)**.

### Bukti Uji Negatif Hak Akses `app_runtime`
- **Tanggal & Versi:** 2026-12-20 (`sec-0.3`)
- **Perintah:**
  ```bash
  # Uji positif: membaca data operasional sebagai app_runtime
  docker compose exec -T -e PGPASSWORD="<secret>" db psql -U app_runtime -d piloty \
    -c 'SELECT count(*) AS users FROM "user"; SELECT count(*) AS rules FROM "ModerationRule";'

  # Uji negatif 1 & 2: mencoba operasi DDL destruktif sebagai app_runtime
  docker compose exec -T -e PGPASSWORD="<secret>" db psql -U app_runtime -d piloty -c 'DROP TABLE "ModerationRule";'
  docker compose exec -T -e PGPASSWORD="<secret>" db psql -U app_runtime -d piloty -c 'CREATE TABLE uji_ilegal (id int);'
  ```
- **Hasil Verifikasi Nyata:**
  ```text
  --- Uji Positif ---
   users: 3 | rules: 6 (BERHASIL)

  --- Uji Negatif 1 (DROP TABLE) ---
  ERROR:  must be owner of table ModerationRule

  --- Uji Negatif 2 (CREATE TABLE) ---
  ERROR:  permission denied for schema public
  LINE 1: CREATE TABLE uji_ilegal (id int);
  ```
  *Kesimpulan:* Apabila proses aplikasi `piloty-app` dikompromi, penyerang tetap tidak dapat menjatuhkan tabel maupun mengubah skema basis data.
