# Business Continuity Plan (BCP) & Business Impact Analysis (BIA) — Piloty Comment

**Versi Rilis:** `sec-0.3`  
**Tanggal:** 2026-12-20  
**Produk:** Piloty Comment  
**Rujukan:** NIST SP 800-34 Rev. 1 (*Contingency Planning Guide*), Materi KKS Pekan 10 & Pekan 13.

---

## 1. Business Impact Analysis (BIA)

Piloty Comment adalah aplikasi web manajemen moderasi komentar YouTube berbasis peran (`ADMIN` dan `MODERATOR`). Analisis dampak bisnis mengidentifikasi proses inti, ketergantungan sumber daya, dan prioritas pemulihan:

| Prioritas | Proses Bisnis | Sumber Daya Kritis | Dampak Bila Terhenti | Alternatif Sementara (*Workaround*) |
| :---: | :--- | :--- | :--- | :--- |
| **1 (Tinggi)** | **Autentikasi & Pengelolaan Sesi (`User`, `Session`, `Account`)** | `piloty-proxy` (Caddy), `piloty-app`, `piloty-db`, `/etc/piloty/secrets` | Moderator & Admin tidak dapat masuk; operasi moderasi terhenti total | Tidak ada workaround sistem; moderasi dilakukan manual langsung di YouTube Studio |
| **2 (Tinggi)** | **Moderasi Komentar & Manajemen `ModerationRule`** | `piloty-app`, `piloty-db` (`ModerationRule`), koneksi outbound YouTube oEmbed | Filter komentar & aturan moderasi tim tidak dapat diperbarui/digunakan | Moderator meninjau komentar manual di YouTube Studio hingga layanan pulih |
| **3 (Sedang)** | **Administrasi Pengguna & Peran (`/admin/users`)** | `piloty-app`, `piloty-db` (`User`, `Session`) | Penambahan moderator baru atau perubahan peran tertunda | Perubahan darurat dapat dilakukan langsung oleh Pengelola Teknis di basis data pasca-persetujuan Pemilik Produk |
| **4 (Pendukung)** | **Pemantauan & Alerting Terpusat (`Alloy → Loki → Grafana`)** | `piloty-alloy`, `piloty-loki`, `piloty-grafana`, `/var/log/journal` | Visibilitas terpusat & notifikasi otomatis terhenti sementara | Log lokal tetap tersimpan di `systemd-journald` pada VM (`journalctl`) dan disinkronkan ulang setelah Loki pulih |

---

## 2. Target MTD, RTO, dan RPO

| Proses Bisnis | MTD (*Maximum Tolerable Downtime*) | RTO (*Recovery Time Objective*) | RPO (*Recovery Point Objective*) | Justifikasi Ketercapaian & Konsistensi |
| :--- | :---: | :---: | :---: | :--- |
| **Autentikasi & Pengelolaan Sesi** | **12 jam** | **4 jam** | **24 jam** | Backup terenkripsi berjalan harian (02.00 WIB → RPO 24 jam). Durasi uji restore aktual jauh di bawah 5 menit; cadangan waktu hingga 4 jam mencakup triage, penyediaan ulang kontainer, rotasi secrets, dan verifikasi fungsional. |
| **Moderasi Komentar & `ModerationRule`** | **24 jam** | **4 jam** | **24 jam** | Perubahan aturan moderasi relatif jarang (beberapa kali per hari/pekan), sehingga kehilangan maksimal 24 jam data dapat diterima dan mudah direkonstruksi bila perlu. |
| **Administrasi Pengguna (`/admin/users`)** | **48 jam** | **8 jam** | **24 jam** | Pembuatan akun/ubah peran bukan operasi real-time setiap menit; dapat ditunda hingga layanan inti pulih penuh. |
| **Pemantauan Terpusat (`Loki/Grafana`)** | **24 jam** | **4 jam** | **—** (log mentah ada di `journald`) | Stack monitoring dapat dibangun ulang cepat dari `compose.yaml` dan `monitoring/` di Git; `journald` host menjadi buffer lokal. |

### Uji Konsistensi MTD / RTO / RPO (Pekan 13)
1. **RTO < MTD terpenuhi** pada seluruh proses (`4 jam < 12 jam`, `4 jam < 24 jam`, `8 jam < 48 jam`).
2. **RPO = 24 jam konsisten dengan jadwal backup harian:** Skrip `/usr/local/bin/backup-piloty` dijadwalkan setiap hari pukul **02.00 WIB** melalui `cron` dan disalin *offsite* ke laptop pengelola (`security/backup-restore.md`).
3. **RTO = 4 jam realistis terhadap uji restore nyata:** Mengacu hasil uji pemulihan pada [`security/backup-restore.md`](./backup-restore.md), waktu teknis dekripsi `age` + `pg_restore` ke kontainer baru hanya membutuhkan hitungan detik/menit, sehingga alokasi 4 jam sangat memadai untuk skenario kegagalan VM/database total sekaligus rotasi kredensial.

---

## 3. Urutan Prioritas Pemulihan (*Recovery Sequence*)

Apabila terjadi insiden `S1` (korupsi basis data, kompromi host, atau kerusakan disk):
1. **Infrastruktur Dasar & Keamanan (0–60 menit):** Provisioning/verifikasi VM bersih, `ufw` *default deny*, OpenSSH key-only, NTP (`timedatectl`), dan `/etc/piloty/secrets/` baru hasil rotasi.
2. **Zona Data (`piloty-db`) (60–120 menit):** Jalankan `postgres:17-alpine` di jaringan `backend` (`internal: true`), dekripsi arsip backup terverifikasi terakhir sebelum awal insiden memakai `backup-key.txt` dari laptop (`age -d`), lakukan `pg_restore`, dan verifikasi `SELECT count(*)` + role `app_runtime` (`scripts/db-init-roles.sql`).
3. **Zona Aplikasi & Reverse Proxy (`piloty-app`, `piloty-proxy`) (120–180 menit):** Jalankan `app` & `proxy` (Caddy TLS 1.2/1.3 + HSTS), uji login, RBAC, dan integritas `ModerationRule`.
4. **Zona Pemantauan & Komunikasi Pemulihan (`RC.CO`) (180–240 menit):** Pastikan `alloy → loki → grafana` kembali menerima log dan 4 aturan `DET-01`–`DET-04` aktif, lalu umumkan pemulihan layanan ke Pemilik Produk dan pengguna terdampak.

---

## 4. Pemeliharaan & Pengujian Berkala BCP

- **Pemantauan kegagalan backup:** Pemeriksaan berkala keberadaan & ukuran file terbaru di `/srv/backup/` (dan tindak lanjut temuan tabletop `ID.IM`: penambahan pengecekan/alert kegagalan backup harian agar tidak luput 3 hari berturut-turut).
- **Jadwal *Restore Test*:** Minimal 1 kali setiap bulan (dan setiap sebelum rilis besar) ke kontainer PostgreSQL terpisah, mencatat hasil dan waktu pada [`security/backup-restore.md`](./backup-restore.md).
- **Jadwal *Tabletop Exercise*:** Minimal 1 kali per semester/siklus rilis untuk memvalidasi kelengkapan playbook dan konsistensi RTO/RPO.
