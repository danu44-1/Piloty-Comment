# Playbook PB-02: Pemindaian Port Jaringan (Port Scanning / Reconnaissance)

## 1. Identitas Playbook
- **ID Playbook:** `PB-02`
- **Versi & Tanggal:** `sec-0.3` (2026-12-20)
- **Pemicu (*Trigger*):** `DET-03` (`UFW BLOCK` terhadap `> 20` port tujuan unik `DPT` dari satu `SRC` dalam 5 menit)
- **Pemetaan MITRE ATT&CK:** `T1046` (Network Service Discovery)
- **Risiko Terkait (`risk-register.md`):** `T-04` (Low — MitM/Traffic Interception), `T-06` (High — Eksposur Basis Data PostgreSQL)
- **Target Pemulihan (`bcp.md`):** Tidak ada downtime diharapkan pada kondisi tertahan; bila berkembang ke gangguan layanan, RTO = **4 jam**.

---

## 2. Peran & Wewenang (GV / RS.MA)
- **Penanggung Jawab Utama:** Pengelola Teknis (Mahasiswa).
- **Otoritas Eskalasi:** Pemilik Produk (Dosen) — dihubungi bila pemindaian berkembang menjadi eksploitasi layanan atau serangan lanjutan (`S1`–`S2`).

---

## 3. Triage & Penetapan Severity (`DE.AE`, `RS.MA`)

1. **Periksa log `UFW BLOCK` di Grafana Explore (Loki):**
   ```logql
   {ident="kernel"} |= "UFW BLOCK" |= "SRC=<IP_SUMBER>"
   ```
   Identifikasi port tujuan (`DPT`) yang dipindai — khususnya apakah menyasar port internal sensitif (`3000`, `5432`, `3100`, `3001`, `22`).
2. **Verifikasi apakah aktivitas sah:** Cocokkan `<IP_SUMBER>` dan waktu UTC dengan jadwal audit/pemindaian `nmap` internal pengelola. Jika cocok → tandai **False Positive (pengujian terjadwal)** dan catat di log triage.
3. **Korelasi serangan lanjutan (kritis!):** Periksa apakah `<IP_SUMBER>` juga muncul pada log `sshd`, `piloty-proxy`, atau `piloty-app`:
   ```logql
   {job="vm-piloty"} |= "<IP_SUMBER>"
   ```
4. **Tetapkan Severity:**
   - **S4 (Rendah):** Pemindaian tunggal, seluruh paket ke port tertutup diblokir `ufw`, tidak ada koneksi berhasil ke layanan internal, dan tidak diikuti upaya login/eksploitasi.
   - **S3 (Sedang):** Pemindaian berulang/agresif atau menyasar port manajemen/internal (`22`, `3000`, `5432`, `3001`) namun seluruhnya tertahan firewall & segmentasi.
   - **S2 / S1 (Eskalasi):** Jika korelasi menunjukkan `<IP_SUMBER>` melanjutkan ke brute force (`DET-01`/`DET-02`) atau akses tidak sah (`DET-04`), **segera aktifkan `PB-01` atau `PB-03`** dan naikkan severity sesuai fakta!

---

## 4. Analisis & Preservasi Bukti (`RS.AN`)
1. Pastikan tidak ada port tak terduga yang terbuka di host:
   ```bash
   sudo ss -tlpn
   sudo ufw status verbose
   ```
2. Verifikasi `piloty-app` dan `piloty-db` tidak menerbitkan port host (`docker compose ps`).
3. Ekspor log `UFW BLOCK` terkait `<IP_SUMBER>` beserta timestamp UTC dan simpan `sha256sum` bila eskalasi ke `S3` ke atas.

---

## 5. Decision Points: Penahanan & Eradikasi (`RS.MI`)

| Decision Point | Kriteria Pemicu | Tindakan Disetujui | Wewenang |
| :--- | :--- | :--- | :---: |
| **DP-1: Scan Tunggal Tertahan (`S4`)** | Semua paket diblokir `ufw`; tidak ada upaya lanjutan | Catat `<IP_SUMBER>` sebagai IoC, pantau 24 jam tanpa mengubah aturan layanan publik | Pengelola Teknis |
| **DP-2: Scan Berulang / Agresif (`S3`)** | Pemindaian berulang >2 jendela 5m atau membebani log/CPU | Blokir sementara `<IP_SUMBER>` di `ufw` (dengan syarat bukan IP manajemen pengelola yang sah) dan verifikasi aturan `DOCKER-USER` bila perlu | Pengelola Teknis |
| **DP-3: Ditemukan Port Internal Terekspos / Eksploitasi (`S1`–`S2`)** | `ss -tlpn` menemukan port `3000`/`5432`/`3100` terbuka tak sengaja, atau ada akses lanjut | Segera tutup publikasi port pada `compose.yaml` & `docker compose up -d`, preservasi bukti, eskalasi ke Pemilik Produk, dan lanjutkan ke `PB-01` / `PB-03` | Pengelola Teknis → **Eskalasi Pemilik Produk** |

---

## 6. Komunikasi, Pemulihan, & Exit Criteria (`RS.CO`, `RC.RP`, `ID.IM`)
- **Komunikasi:** `S4` cukup dicatat di log pemantauan; `S3` dirangkum ke laporan mingguan; `S1`–`S2` eskalasi ≤ 1 jam ke Pemilik Produk.
- **Pemulihan:** Jalankan pemindaian verifikasi ulang (`nmap` + uji negatif `nc` ke `3000` dan `5432`) bila ada perubahan konfigurasi firewall/Compose.
- **Exit Criteria:**
  - [ ] Tidak ada port di luar *allow list* (`security/firewall-rules.md`) yang terbuka.
  - [ ] Tidak ada aktivitas lanjutan berbahaya dari `<IP_SUMBER>` dalam korelasi Loki.
  - [ ] Temuan (termasuk FP pengujian terjadwal) dicatat di `security/alerts-analysis.md`.
