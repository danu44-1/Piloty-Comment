# Strategi Backup 3-2-1 Terenkripsi & Laporan Uji Pemulihan (*Restore Test*) — Piloty Comment

**Versi Rilis:** `sec-0.3`  
**Tanggal:** 2026-12-20  
**Produk:** Piloty Comment  
**Rujukan:** NIST SP 800-34 Rev. 1, UU PDP (UU 27/2022) & PP 33/2026 (ketahanan, enkripsi, retensi, pemulihan tepat waktu), Materi KKS Pekan 10 & Pekan 13.  
**Risiko Terkait:** `T-06` (DB Credential/Data Breach), `T-08` (Availability/DoS), `T-09` (Sabotase Aturan Moderasi).

---

## 1. Strategi Backup 3-2-1 & Enkripsi Asimetris (`age`)

| Elemen 3-2-1 | Implementasi pada Piloty Comment (`sec-0.3`) |
| :--- | :--- |
| **3 Salinan Data** | (1) Basis data produksi PostgreSQL 17 (`piloty_postgres_data` di VM); (2) Arsip backup terenkripsi harian di `/srv/backup/` pada VM; (3) Salinan *offsite* di laptop pengelola (`%USERPROFILE%\.piloty-backup\offsite\`). |
| **2 Media Berbeda** | Volume disk VM Ubuntu Server 26.04 (`pilotycom`) **dan** penyimpanan host laptop pengelola terpisah. |
| **1 Salinan Offsite + Enkripsi** | Salinan di luar VM terenkripsi dengan **kriptografi asimetris `age` (X25519)**; dilengkapi `sha256sum` untuk verifikasi integritas arsip. |
| **Pemisahan Kunci (*Key Separation*)** | Pasangan kunci dibuat **di laptop** (`age-keygen -pq=false`). VM **hanya menyimpan *public key*** (`/etc/piloty/backup-recipients.txt`). Jika VM diambil alih penyerang, penyerang **tidak dapat mendekripsi** arsip backup lama. |

---

## 2. Jadwal Backup, Skrip, dan Retensi

- **Skrip Otomatis:** [`scripts/backup-piloty.sh`](../scripts/backup-piloty.sh) dipasang di `/usr/local/bin/backup-piloty` (`chmod 750`).
- **Jadwal Otomatis (`cron`):** `/etc/cron.d/piloty-backup` menjalankan backup setiap hari pukul **02.00 WIB**:
  ```cron
  0 2 * * * root /usr/local/bin/backup-piloty >> /var/log/piloty-backup.log 2>&1
  ```
- **Target RPO (`bcp.md`):** **24 jam** (konsisten dengan jadwal backup harian).
- **Retensi Otomatis (UU PDP):** Arsip backup yang berusia > **14 hari** dihapus otomatis (`find /srv/backup -name "piloty-*.dump.age*" -mtime +14 -delete`) agar data akun yang telah dihapus tidak bertahan tanpa batas.
- **Public Key `age` di VM (`/etc/piloty/backup-recipients.txt`):** `age17m4chls2jvs2j4y3pyukdy2tth8pvz359h0u76a06ltecadmwfgslgpm9c` *(kunci publik aman dicatat; kunci privat hanya disimpan secara lokal di laptop pengelola).*

---

## 3. Bukti Eksekusi Backup Terenkripsi Nyata

- **Tanggal & Versi:** `2026-12-20T13:12:21Z` (20:12:21 WIB), rilis `sec-0.3`
- **Perintah di VM:**
  ```bash
  sudo /usr/local/bin/backup-piloty
  ```
- **Hasil:**
  - **Berkas arsip:** `/srv/backup/piloty-20261220-131221Z.dump.age`
  - **Ukuran:** `16.451 bytes`, izin berkas `-rw-------` (`600 root:root`)
  - **SHA-256:** `86d15b3a5400877d2c60a01dd2e99db2b0b9a765e7f8142e749480819969e4a9`
  - **Salinan Offsite (Laptop):** `C:\Users\dauser\.piloty-backup\offsite\piloty-20261220-131221Z.dump.age`
  - **Verifikasi Ciphertext (`head -n 2`):**
    ```text
    age-encryption.org/v1
    -> X25519 zIwbOT4GuAxdZJ9xNfHy/vyN13648lQJan6GTCSvWzs
    ```
    *(Membuktikan arsip terenkripsi biner `age`, bukan dump SQL plaintext).*

---

## 4. Laporan Uji Pemulihan (*Restore Test*) #1

Uji pemulihan dilakukan pada kontainer PostgreSQL sementara (`uji-restore`) yang **terpisah dari basis data produksi** menggunakan salinan *offsite* dan kunci privat `backup-key.txt` yang didekripsi di sisi laptop (kunci privat tidak pernah dikirim ke VM).

### Metadata & Waktu Pemulihan
- **Tanggal Uji:** `2026-12-20` (`sec-0.3`)
- **Berkas Backup Diuji:** `piloty-20261220-131221Z.dump.age` (dari salinan *offsite* laptop)
- **Waktu Mulai (UTC):** `2026-12-20T13:16:24Z` (20:16:24 WIB)
- **Waktu Selesai (UTC):** `2026-12-20T13:16:28Z` (20:16:28 WIB)
- **Durasi Aktual Pemulihan:** **`3,79 detik`** (mencakup pembuatan kontainer `postgres:17-alpine`, `createdb`, `pg_restore --no-owner --no-privileges`, hingga basis data siap di-query)
- **Perbandingan terhadap Target RTO (`bcp.md`):** Target RTO = **4 jam** → **TERCAPAI** dengan margin sangat besar (waktu teknis restore < 4 detik; sisa alokasi 4 jam mencukupi untuk triage, provisioning ulang VM/secrets bila diperlukan, dan verifikasi layanan).

### Perintah Uji Pemulihan
```bash
# 1. Di laptop (dekripsi dengan private key lokal, tidak pernah dikirim ke VM)
age -d -i ~/.piloty-backup/backup-key.txt ~/.piloty-backup/offsite/piloty-20261220-131221Z.dump.age > /tmp/tmp-restore.dump

# 2. Di VM (kontainer sementara terpisah dari produksi)
sudo docker run -d --name uji-restore -e POSTGRES_PASSWORD=uji_restore_temp postgres:17-alpine
sudo docker exec uji-restore createdb -U postgres piloty
sudo docker exec -i uji-restore pg_restore -U postgres -d piloty --no-owner --no-privileges < /tmp/uji-restore.dump
sudo docker exec uji-restore psql -U postgres -d piloty -c \
  'SELECT '\''user'\'' AS tabel, count(*) FROM "user" UNION ALL SELECT '\''account'\'', count(*) FROM "account" UNION ALL SELECT '\''ModerationRule'\'', count(*) FROM "ModerationRule" UNION ALL SELECT '\''session'\'', count(*) FROM "session";'
sudo docker rm -f uji-restore
```

### Verifikasi Integritas Data (Jumlah Baris Produksi vs Hasil Restore)

| Tabel Utama (`prisma/schema.prisma`) | Produksi (`piloty-db`) | Hasil Restore (`uji-restore`) | Status |
| :--- | :---: | :---: | :---: |
| `"user"` | `3` | `3` | **COCOK (100%)** |
| `"account"` | `3` | `3` | **COCOK (100%)** |
| `"ModerationRule"` | `6` | `6` | **COCOK (100%)** |
| `"session"` | `0` | `0` | **COCOK (100%)** |

### Kendala yang Ditemukan & Perbaikannya
1. **Kompatibilitas versi `age` (PQC vs X25519):** `age v1.4.0` di Windows secara bawaan menghasilkan kunci hibrida pasca-kuantum (`age1pq1...`), sedangkan `age v1.2.1` di Ubuntu 26.04 hanya mendukung kunci klasik X25519 (`age1...`). **Perbaikan:** Kunci dibuat dengan profil X25519 (`age-keygen -pq=false`) dan diuji enkripsi-dekripsi lintas OS sebelum dipakai pada skrip produksi.
2. **Izin file backup (`600 root:root`):** Salinan *offsite* harus memperhatikan izin akses agar tidak gagal terbaca saat sinkronisasi. **Perbaikan:** Prosedur transfer offsite didokumentasikan memakai saluran terenkripsi `scp` terotorisasi dan verifikasi `sha256sum`.

### Jadwal *Restore Test* Berikutnya
- **Tanggal target:** `2027-01-20` (rutin bulanan + setiap sebelum rilis besar), sekaligus verifikasi ulang peran `app_runtime` pasca-restore.
