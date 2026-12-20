# Manajemen Rahasia (Secrets Management) & Audit Riwayat Git — Piloty Comment

**Versi Rilis:** `sec-0.3`  
**Tanggal:** 2026-12-20  
**Produk:** Piloty Comment  
**Rujukan:** Materi KKS Pekan 10 (*Secrets Management*, Docker Compose Secrets, GitGuardian/Gitleaks), OWASP A02/A05, Mitigasi `T-06` & `T-07`.

---

## 1. Prinsip Penyimpanan Secrets

1. **Zero secrets di repositori Git dan image Docker:** Tidak ada nilai kata sandi, kunci signing, maupun connection string produksi yang disimpan di kode, `compose.yaml`, `Dockerfile`, maupun berkas `.env` yang dilacak Git (`.gitignore` dan `.dockerignore` memblokir `.env*`, `*.key`, `*.age`, `backup-key.txt`, `root.crt`).
2. **Zero secrets di environment variable Compose:** Seluruh kredensial runtime disimpan sebagai berkas terpisah pada host VM di direktori `/etc/piloty/secrets/` (di luar `/srv/piloty`) lalu dipasang secara *read-only* oleh Docker Compose ke `/run/secrets/<nama>`.
3. **Hak akses minimum per UID kontainer (`chmod 600`):** Setiap berkas rahasia hanya dimiliki oleh UID proses yang membutuhkannya (`70:70` untuk PostgreSQL, `1001:1001` untuk `nextjs`, `472:472` untuk Grafana, `0:0` untuk `root`).
4. **Pemisahan kunci backup (*asymmetric key split*):** Kunci privat `age` (`backup-key.txt`) dibuat dan disimpan **hanya di laptop pengelola** (di luar repositori); VM hanya menyimpan *public key* (`/etc/piloty/backup-recipients.txt`) sehingga pengambilalihan VM tidak memungkinkan dekripsi backup lama.

---

## 2. Inventaris Secrets (Tanpa Nilai Rahasia)

| Nama Secret | Lokasi di Host VM / Laptop | Izin & Pemilik | Konsumen (`/run/secrets/...`) | Fungsi | Jadwal & Pemicu Rotasi | Risiko Terkait |
| :--- | :--- | :---: | :--- | :--- | :--- | :---: |
| `db_password` | `/etc/piloty/secrets/db_password` (VM) | `600` (`70:70`) | `piloty-db` (`POSTGRES_PASSWORD_FILE`) | Kata sandi role pemilik skema `app_owner` PostgreSQL | Setiap 90 hari atau segera bila terindikasi bocor | `T-06`, `T-07` |
| `db_runtime_password` | `/etc/piloty/secrets/db_runtime_password` (VM) | `600` (`0:0`) | Hanya dipakai `root` saat provisioning/rotasi role `app_runtime` | Kata sandi role runtime berhak minimum `app_runtime` | Setiap 90 hari (sinkron dengan `database_url`) | `T-06`, `T-07` |
| `database_url` | `/etc/piloty/secrets/database_url` (VM) | `600` (`1001:1001`) | `piloty-app` via [`docker-entrypoint.sh`](../docker-entrypoint.sh) | Connection string Prisma memakai role `app_runtime` | Setiap 90 hari (bersamaan dengan `db_runtime_password`) | `T-06`, `T-07` |
| `better_auth_secret` | `/etc/piloty/secrets/better_auth_secret` (VM) | `600` (`1001:1001`) | `piloty-app` via [`docker-entrypoint.sh`](../docker-entrypoint.sh) | Kunci penandatanganan & enkripsi sesi Better Auth (256-bit CSPRNG) | Setiap 90 hari atau **segera saat insiden `S1`** (mencabut seluruh sesi global) | `T-01`, `T-07` |
| `grafana_admin_password` | `/etc/piloty/secrets/grafana_admin_password` (VM) | `600` (`472:472`) | `piloty-grafana` (`GF_SECURITY_ADMIN_PASSWORD__FILE`) | Kata sandi akun admin Grafana (menggantikan bawaan `admin`) | Setiap 90 hari atau saat pergantian pengelola | `T-05`, `T-07` |
| `backup-key.txt` (Private Key `age`) | `%USERPROFILE%\.piloty-backup\backup-key.txt` (**Laptop**, di luar repo) | Terbatas ke akun pengguna laptop | Pengelola saat `age -d` (uji restore / pemulihan insiden) | Kunci privat X25519 untuk mendekripsi arsip `piloty-*.dump.age` | Setiap 180 hari atau segera bila laptop/media dicurigai kompromi | `T-06`, `T-07` |
| `backup-recipients.txt` (Public Key `age`) | `/etc/piloty/backup-recipients.txt` (VM) | `644` (`0:0`) | Skrip `/usr/local/bin/backup-piloty` | Kunci publik X25519 untuk mengenkripsi hasil `pg_dump` | Diperbarui bersamaan dengan rotasi `backup-key.txt` | `T-06` |

---

## 3. Audit Riwayat Git (`gitleaks`) & Penanganan Temuan Historis

### A. Hasil Pemindaian Riwayat Penuh (`gitleaks`)
- **Tanggal & Versi:** 2026-12-20, rilis `sec-0.3`
- **Alat & Versi:** `gitleaks v8.30.1`
- **Perintah:**
  ```powershell
  gitleaks git -v --redact --report-path security/gitleaks.json
  gitleaks dir . --redact
  ```
- **Hasil:** **31 commit dipindai (~2,08 MB) → `no leaks found` (exit code `0`)**. Berkas laporan tersimpan pada [`security/gitleaks.json`](./gitleaks.json) (`[]`).

### B. Tindak Lanjut Audit Manual atas Fallback Historis `sec-0.2`
Meskipun `gitleaks` pada riwayat penuh melaporkan **0 temuan**, audit kode manual terhadap [`compose.yaml`](../compose.yaml) rilis `sec-0.2` (commit `728f1bd`) menemukan adanya fallback kata sandi bawaan (`${POSTGRES_PASSWORD:-...}`) pada lingkungan lab lama. Sesuai prinsip Pekan 10 (*"rotasi adalah langkah utama"*):
1. **Penghapusan:** Direktif fallback tersebut telah dihapus sepenuhnya pada `sec-0.3` dan diganti dengan `POSTGRES_PASSWORD_FILE: /run/secrets/db_password`.
2. **Rotasi Penuh:** Basis data VM baru `sec-0.3` menggunakan kata sandi acak CSPRNG baru (`openssl rand -hex 20`) untuk `app_owner` dan `app_runtime` yang tidak pernah menggunakan nilai lama tersebut.
3. **Pencegahan Berulang:** Penggunaan Docker Compose `secrets:`, penolakan `.env*`/`*.key`/`*.age` di `.gitignore` & `.dockerignore`, serta pemeriksaan `gitleaks git --pre-commit --staged` sebelum commit dan pengaktifan *GitHub Secret Scanning & Push Protection*.

---

## 4. Prosedur Rotasi Secrets

### 1. Rotasi `db_runtime_password` & `database_url`
```bash
NEW_PW=$(openssl rand -hex 20)
# 1. Perbarui role di PostgreSQL
sudo docker compose -f /srv/piloty/compose.yaml exec -T db \
  psql -U app_owner -d piloty -c "ALTER ROLE app_runtime WITH PASSWORD '${NEW_PW}';"
# 2. Perbarui berkas secret di host dengan izin tetap 600
printf "%s" "${NEW_PW}" | sudo tee /etc/piloty/secrets/db_runtime_password >/dev/null
printf "postgresql://app_runtime:%s@db:5432/piloty" "${NEW_PW}" | sudo tee /etc/piloty/secrets/database_url >/dev/null
sudo chown 0:0 /etc/piloty/secrets/db_runtime_password
sudo chown 1001:1001 /etc/piloty/secrets/database_url
sudo chmod 600 /etc/piloty/secrets/db_runtime_password /etc/piloty/secrets/database_url
# 3. Recreate kontainer app agar membaca secret baru
sudo docker compose -f /srv/piloty/compose.yaml up -d --force-recreate app
```

### 2. Rotasi `better_auth_secret` (Darurat S1 / Berkala)
```bash
openssl rand -hex 32 | tr -d '\n' | sudo tee /etc/piloty/secrets/better_auth_secret >/dev/null
sudo chown 1001:1001 /etc/piloty/secrets/better_auth_secret
sudo chmod 600 /etc/piloty/secrets/better_auth_secret
# Hapus seluruh sesi aktif di DB dan recreate app
sudo docker compose -f /srv/piloty/compose.yaml exec -T db psql -U app_owner -d piloty -c 'DELETE FROM "session";'
sudo docker compose -f /srv/piloty/compose.yaml up -d --force-recreate app
```

### 3. Rotasi Kunci Backup `age`
1. Di laptop: jalankan `age-keygen -pq=false -o backup-key-baru.txt`.
2. Unggah *public key* baru ke `/etc/piloty/backup-recipients.txt` di VM.
3. Jalankan 1 kali `/usr/local/bin/backup-piloty` dan lakukan uji restore dengan kunci baru sebelum mengarsipkan kunci lama (kunci lama tetap disimpan aman sampai seluruh arsip lama kedaluwarsa 14 hari).
