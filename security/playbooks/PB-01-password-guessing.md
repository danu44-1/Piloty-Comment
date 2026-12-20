# Playbook PB-01: Password Guessing, Brute Force, & Pengambilalihan Akun

## 1. Identitas Playbook
- **ID Playbook:** `PB-01`
- **Versi & Tanggal:** `sec-0.3` (2026-12-20)
- **Pemicu (*Trigger*):** `DET-01` (Password guessing login aplikasi `> 10` gagal/5m per IP) dan `DET-02` (Password guessing SSH `> 10` gagal/5m per IP)
- **Pemetaan MITRE ATT&CK:** `T1110.001` (Password Guessing), `T1110.003` (Password Spraying), `T1078` (Valid Accounts)
- **Risiko Terkait (`risk-register.md`):** `T-02` (Critical — Brute Force Login & SSH), `T-01` (High — Session Hijacking/Bypass), `T-08` (Medium — DoS endpoint auth)
- **Target Pemulihan (`bcp.md`):** RTO Proses Autentikasi = **4 jam**, RPO = **24 jam**

---

## 2. Peran & Wewenang (GV / RS.MA)
- **Penanggung Jawab Utama:** Pengelola Teknis (Mahasiswa).
- **Cadangan (*Backup On-Call*):** PIC Cadangan (bila Pengelola Utama tidak merespons >30 menit).
- **Otoritas Eskalasi:** Pemilik Produk (Dosen) — wajib dihubungi ≤ 1 jam untuk `S1`–`S2` dan berwenang atas penghentian layanan penuh serta notifikasi UU PDP.

---

## 3. Triage & Penetapan Severity (`DE.AE`, `RS.MA`)

Jalankan pemeriksaan berikut dalam urutan tetap dan catat seluruh temuan beserta **waktu UTC**:

1. **Verifikasi True Positive vs False Positive:**
   - Periksa log mentah di Grafana Explore (datasource `Loki`):
     ```logql
     {container="piloty-app"} | json | event=~"auth\\.login\\..*" | ip="<IP_SUMBER>"
     ```
     atau untuk SSH (`DET-02`):
     ```logql
     {ident=~"sshd.*"} |= "<IP_SUMBER>"
     ```
   - Cocokkan `<IP_SUMBER>` dengan jadwal pengujian internal/QA yang terdokumentasi. Jika bukan pengujian sah → **True Positive**.
2. **Cek apakah terjadi kompromi akun (`auth.login.success` setelah gagal):**
   ```logql
   {container="piloty-app"} | json | event="auth.login.success" | ip="<IP_SUMBER>"
   ```
   Dan cek aktivitas pasca-login (`access.forbidden`, perubahan peran, perubahan `ModerationRule`, akses `/api/v1/users`).
3. **Tetapkan Severity berdasarkan fakta:**
   - **S3 (Sedang):** Seluruh percobaan gagal (`auth.login.failed` / `auth.login.rate_limited` atau SSH ditolak *publickey*), **tidak ada** `auth.login.success` dari `<IP_SUMBER>`.
   - **S2 (Tinggi):** Ditemukan `auth.login.success` dari `<IP_SUMBER>` yang tidak diakui pemilik akun (akun `MODERATOR` diambil alih), atau terdapat perubahan `ModerationRule` tidak sah.
   - **S1 (Kritis):** Akun `ADMIN` berhasil dimasuki, atau log/DB menunjukkan data pribadi (`User`/`Session`/`Account`) dibaca/diunduh tanpa hak, atau akses SSH berhasil masuk ke VM.

---

## 4. Analisis & Preservasi Bukti (`RS.AN`)

Sebelum mencabut sesi atau memulihkan data (untuk `S1`–`S2`), kumpulkan bukti sesuai urutan volatilitas RFC 3227:
1. Catat waktu sinkronisasi: `timedatectl` (simpan offset UTC).
2. Tangkap sesi aktif di DB: `docker compose exec -T db psql -U app_owner -d piloty -c 'SELECT id, "userId", "ipAddress", "userAgent", "createdAt", "expiresAt" FROM "session";'` *(jangan simpan kolom `token` dalam laporan terbuka)*.
3. Ekspor log Loki rentang T-30m hingga T+15m untuk `<IP_SUMBER>` dan hash akun terdampak.
4. Untuk `DET-02` (SSH): simpan `ss -tunap`, `last -a`, dan ekspor `journalctl -u ssh --since "-1 hour"`.
5. Buat checksum integritas: `sha256sum * > SHA256SUMS` dan catat di lembar *Chain of Custody*.

---

## 5. Decision Points: Penahanan & Eradikasi (`RS.MI`)

| Decision Point | Kriteria Pemicu | Tindakan Disetujui | Wewenang |
| :--- | :--- | :--- | :---: |
| **DP-1: Serangan Tertahan (`S3`)** | Tidak ada `auth.login.success`; beban server stabil | Pantau 30 menit; bila terus membanjiri endpoint auth, blokir IP sumber sementara via `sudo ufw insert 1 deny from <IP_SUMBER>` (pastikan bukan IP manajemen sah) | Pengelola Teknis |
| **DP-2: Akun Terkompromi (`S2`)** | Ada `auth.login.success` tak sah pada akun `MODERATOR` | 1. Cabut **seluruh sesi** akun terdampak di tabel `"session"` (`DELETE FROM "session" WHERE "userId" = '<ID>';`).<br>2. Reset kata sandi akun terdampak ke nilai acak sementara & hubungi pemilik akun lewat kanal luar sistem.<br>3. Audit perubahan `ModerationRule` oleh `pemilikId` tersebut. | Pengelola Teknis (lapor Pemilik Produk ≤ 1 jam) |
| **DP-3: Kompromi Admin / Data Pribadi (`S1`)** | Akun `ADMIN` terkompromi, akses `/api/v1/users` tak sah, atau akses SSH tak sah | 1. Cabut seluruh sesi admin & rotasi `BETTER_AUTH_SECRET` (membatalkan semua sesi aktif secara global) sesuai `security/secrets.md`.<br>2. Usulkan mode pemeliharaan / isolasi proxy sementara kepada Pemilik Produk.<br>3. Aktifkan evaluasi kewajiban notifikasi **UU PDP Pasal 46 (≤ 3 × 24 jam)**.<br>4. Jika SSH/host terkompromi: rotasi seluruh kunci SSH & seluruh secret di `/etc/piloty/secrets/`. | Usul Pengelola Teknis → **Keputusan Pemilik Produk** |

---

## 6. Komunikasi (`RS.CO`, `RC.CO`)
- **Internal (`S1`–`S2`):** Lapor ke Pemilik Produk ≤ 1 jam memuat ringkasan, timeline UTC, akun/data terdampak, dan status penahanan.
- **Pengguna Terdampak:** Beri tahu pemilik akun lewat kanal terpisah (bukan sesi aplikasi) agar mengganti kata sandi unik dan tidak memakai ulang sandi lama.
- **Hukum (UU PDP / PP 33/2026):** Bila terbukti terjadi pengungkapan data pribadi tanpa hak (`S1`), kirim notifikasi tertulis ke subjek data dan lembaga maksimal **3 × 24 jam**.

---

## 7. Pemulihan & Exit Criteria (`RC.RP`, `ID.IM`)

**Langkah Pemulihan:**
1. Pastikan penyebab awal ditutup (kata sandi baru kuat untuk akun terdampak; jika `S1`, seluruh secrets telah dirotasi sesuai [security/secrets.md](../secrets.md)).
2. Bila ada manipulasi massal `ModerationRule` atau data pengguna, pulihkan dari backup terenkripsi bersih sebelum waktu awal insiden mengikuti runbook [security/backup-restore.md](../backup-restore.md).
3. Verifikasi kesehatan layanan (`docker compose ps`, login uji, kueri Loki bersih).
4. Tingkatkan pemantauan terhadap `<IP_SUMBER>` dan hash akun terdampak selama 24 jam.

**Exit Criteria (Syarat Penutupan Insiden):**
- [ ] Tidak ada sesi lama yang masih aktif dan tidak ada akses lanjutan dari IoC selama ≥ 2 jam pasca-penahanan.
- [ ] Data dan aturan moderasi terverifikasi benar (atau selesai dipulihkan).
- [ ] Seluruh bukti forensik terverifikasi `sha256sum -c SHA256SUMS` dan tersimpan terenkripsi.
- [ ] Pemilik Produk menyetujui penutupan insiden; *blameless post-incident review* dijadwalkan maksimal dalam 7 hari.
