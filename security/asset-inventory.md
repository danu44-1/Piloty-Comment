# Inventaris Aset (Asset Inventory) — Piloty Comment

**Versi Rilis:** `sec-0.3` (diperbarui dari `sec-0.1`/`sec-0.2` menyesuaikan arsitektur `v0.3` Better Auth + Prisma + 3-Zona Docker Compose)  
**Tanggal:** 2026-12-20  
**Produk:** Piloty Comment  

Dokumen ini mencatat seluruh aset Data (`DA`), Software (`SW`), dan Hardware/Infrastruktur (`HW`) beserta rating CIA (*Confidentiality*, *Integrity*, *Availability*) dan status perlindungannya pada rilis `sec-0.3`.

| ID Aset | Nama Aset | Tipe | Rating (C / I / A) | Deskripsi & Status Perlindungan (`sec-0.3`) |
| :--- | :--- | :---: | :---: | :--- |
| **DA-01** | Data Pengguna & Kredensial (`User`, `Account`, `Verification`) | Data | **High / High / Med** | Profil (`name`, `email`, `role`) dan hash kata sandi (`scrypt` via Better Auth) di PostgreSQL. Dilindungi RBAC, DTO minimal, TLS 1.2/1.3 + HSTS, isolasi jaringan `backend` (`internal: true`), role `app_runtime`, dan backup terenkripsi `age`. |
| **DA-02** | Sesi & Cookie Autentikasi (`Session`) | Data | **High / High / Med** | Token sesi aktif Better Auth (masa berlaku 8 jam). Cookie `HttpOnly`, `SameSite=Lax`, `Secure`; kolom `token` tidak pernah dikembalikan API; otomatis dicabut saat perubahan peran. |
| **DA-03** | Log Audit & Keamanan (`security-log` & `journald`) | Data | **Med / High / Med** | Log terstruktur JSON UTC (`waktu`, `event`, `ip`, `account` hash SHA-256) tanpa PII/password mentah, dikirim *read-only* oleh Alloy ke Loki di jaringan `monitoring` terpisah. |
| **DA-04** | Data Komentar & Metadata YouTube (`oEmbed`) | Data | **Low / Med / Low** | Metadata video dari YouTube oEmbed API & payload komentar audiens. Dilindungi validasi Zod, rendering React pure text (anti-XSS `T-10`), CSP ketat, dan TLS in-transit. |
| **DA-05** | Aturan Moderasi (`ModerationRule`) | Data | **Low / High / High** | Konfigurasi kata kunci terlarang & filter spam di PostgreSQL. Dilindungi RBAC + kepemilikan objek (`cakupanRule` anti-IDOR), role `app_runtime` tanpa DDL, dan backup harian terenkripsi. |
| **DA-06** | Secrets Infrastruktur (`/etc/piloty/secrets/*`) | Data | **High / High / High** | `db_password`, `db_runtime_password`, `database_url`, `better_auth_secret`, `grafana_admin_password`. Disimpan di luar repo (`chmod 600` per UID kontainer), diakses via `/run/secrets/*`, diaudit `gitleaks` bersih. |
| **DA-07** | Arsip Backup & Kunci `age` | Data | **High / High / High** | Arsip `piloty-*.dump.age` (retensi 14 hari + salinan offsite laptop) dan kunci privat `backup-key.txt` yang disimpan eksklusif di laptop pengelola (VM hanya menyimpan *public key*). |
| **SW-01** | Aplikasi Web Next.js (`piloty-app`) | Software | **Med / High / High** | Next.js 16 standalone + Better Auth + Prisma 7 berjalan sebagai kontainer non-root (`1001:1001`), `read_only: true`, `cap_drop: ALL`, tanpa publikasi port host. |
| **SW-02** | Reverse Proxy TLS (`piloty-proxy` / Caddy 2.9) | Software | **Med / High / High** | Satu-satunya layanan publik (`80/443`), menangani TLS 1.2/1.3, redirect HTTP→HTTPS, dan header HSTS (`Caddyfile`). |
| **SW-03** | Stack Monitoring & Alerting (`Alloy`, `Loki`, `Grafana`) | Software | **Med / High / Med** | Pengumpulan log terpusat dan 4 aturan deteksi (`DET-01`–`DET-04`) di jaringan `monitoring`; Grafana hanya terbuka di IP Host-Only `192.168.204.128:3001`. |
| **HW-01** | VM Server Aplikasi & Monitoring (`pilotycom`) | Hardware | **High / High / High** | VM Ubuntu Server 26.04 LTS (NAT + Host-Only), `ufw` *default deny incoming*, SSH key-only khusus `192.168.204.0/24`, NTP aktif (`timedatectl`). |
| **HW-02** | Basis Data PostgreSQL (`piloty-db`) | Hardware | **High / High / High** | Kontainer `postgres:17-alpine` terisolasi pada jaringan `backend` (`internal: true`), tanpa port host dan tanpa akses internet langsung. |
