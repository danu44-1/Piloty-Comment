# Analisis Peringatan Keamanan (*Alerts Analysis*: True Positive, False Positive, & Tuning)

**Versi Rilis:** `sec-0.3`  
**Tanggal:** 2026-12-20  
**Produk:** Piloty Comment  
**Stack Logging Terpusat:** `systemd-journald` (VM) → Grafana Alloy `v1.5.1` (*read-only*) → Grafana Loki `3.3.2` → Grafana `11.4.0` (`http://192.168.204.128:3001`)  
**Rujukan:** OWASP A09:2025 (*Security Logging and Alerting Failures*), NIST SP 800-92, Materi KKS Pekan 11 & 12.

---

## 1. Verifikasi Logging Terpusat & Sinkronisasi Waktu

### A. Sinkronisasi Waktu (NTP & UTC)
Perintah di VM (`timedatectl`):
```text
               Local time: Sun 2026-12-20 20:16:29 WIB
           Universal time: Sun 2026-12-20 13:16:29 UTC
                 RTC time: Sun 2026-12-20 13:16:29
                Time zone: Asia/Jakarta (WIB, +0700)
System clock synchronized: yes
              NTP service: active
```
Seluruh log aplikasi dicatat dalam format **JSON UTC ISO 8601** (`time`/`waktu`), tanpa pernah mencatat kata sandi, token sesi, cookie, maupun alamat email mentah (email disamarkan dengan SHA-256 12-hex melalui `samarkanAkun()` di [`lib/security-log.ts`](../lib/security-log.ts)).

### B. Sumber Log Terkumpul di Loki (`{job="vm-piloty"}`)
Hasil kueri API Loki (`/loki/api/v1/labels`, `container/values`, `ident/values`):
- **Labels aktif:** `container`, `ident`, `job`, `service_name`, `unit`.
- **Kontainer terpantau:** `piloty-app`, `piloty-db`, `piloty-proxy`.
- **Layanan host terpantau:** `sshd`, `sshd-session`, `kernel` (`UFW BLOCK`), `sudo`, `cron`, `piloty-backup`.

---

## 2. Ringkasan Eksekusi 4 Skenario Deteksi & Uji *Benign*

Seluruh simulasi dijalankan **eksklusif terhadap produk dan VM Lab milik sendiri** (`piloty.test` / `192.168.204.128`) memakai akun uji sintetis (`moderator-a@piloty.test`, `uji_invalid_1..14`).

| ID Rule | Skenario Uji | Skrip / Perintah | Nilai Metrik Loki | Status Grafana (`for: 1m`) | Klasifikasi | Risiko Terkait |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| **DET-01** | **Benign:** 3× salah ketik sandi (≤ threshold 10) | `simulate-app-guessing.sh benign` | `3` / 5m | **`Normal` (`inactive`)** | *True Negative* (tidak bising) | `T-02` |
| **DET-01** | **Serangan:** 15× password guessing ke `/api/auth/sign-in/email` | `simulate-app-guessing.sh attack` | **`20`** / 5m (`> 10`) | **`Firing` (`Alerting`, `13:23:50Z`)** | **True Positive (TP)** | `T-02`, `T-08` |
| **DET-02** | **Serangan:** 14× percobaan SSH gagal (`uji_invalid_1..14`) | `simulate-ssh-guessing.sh` | **`14`** / 5m (`> 10`) | **`Firing` (`Alerting`, `13:23:50Z`)** | **True Positive (TP)** | `T-02`, `T-03` |
| **DET-03** | **Pra-tuning (Noise CDN):** Paket `ACK RST` terlambat dari `172.217.194.94` & `74.125.200.95` di `ens33` | Lalu lintas normal `docker pull` / HTTPS outbound | Muncul di stream `UFW BLOCK` | `Normal` (berpotensi FP saat trafik padat) | **Potensi False Positive (FP)** → Ditala | `T-04`, `T-06` |
| **DET-03** | **Pra-tuning (Serangan 40 port):** `nmap -sT -p 2001-2040` terhadap ambang awal `> 20` | `simulate-port-scan.sh` | `10` DPT unik (`≤ 20` karena `ufw limit-burst 10`) | `inactive` (**False Negative** sebelum tuning!) | **False Negative (FN)** → Ditala ke `SYN` & `> 8` | `T-04`, `T-06` |
| **DET-03** | **Pasca-tuning (`SYN` & `> 8`):** `nmap -sT -p 2001-2040` | `simulate-port-scan.sh` | **`16` → `9`** DPT `SYN` unik / 5m (`> 8`, 0 noise CDN) | **`Pending` (`13:25:50Z`) → `Firing` (`13:26:50Z`)** | **True Positive (TP)** | `T-04`, `T-06` |
| **DET-04** | **Benign:** 1× salah akses `/api/v1/users` oleh `MODERATOR` | `simulate-admin-403.sh benign` | `1` / 10m (`≤ 3`) | **`Normal` (`inactive`)** | *True Negative* (tidak bising) | `T-01` |
| **DET-04** | **Serangan:** 6× akses paksa `/api/v1/users` oleh `MODERATOR` | `simulate-admin-403.sh attack` | **`7`** / 10m (`> 3`) | **`Firing` (`Alerting`, `13:22:50Z`)** | **True Positive (TP)** | `T-01`, `T-05` |

---

## 3. Pemilahan True Positive vs False Positive Berdasarkan Bukti Log Mentah

### A. Bukti Log True Positive — `DET-01` (Password Guessing Login Aplikasi)
Potongan log JSON mentah dari Loki (`{container="piloty-app"} |= "\"kategori\":\"security\""`):
```json
{"time":"2026-12-20T13:22:05.506Z","waktu":"2026-12-20T13:22:05.506Z","level":"warn","kategori":"security","event":"auth.login.failed","peristiwa":"auth.login.failed","rute":"/api/auth/sign-in/email","ip":"192.168.204.1","account":"af2c6c06cdb9","alasan":"kredensial-tidak-cocok","status":401}
{"time":"2026-12-20T13:22:01.752Z","waktu":"2026-12-20T13:22:01.752Z","level":"warn","kategori":"security","event":"auth.login.rate_limited","peristiwa":"auth.login.rate_limited","rute":"/api/auth/sign-in/email","ip":"192.168.204.1","account":"af2c6c06cdb9","alasan":"better-auth-rate-limited","status":429}
```
- **Analisis:** Dalam rentang < 20 detik, IP `192.168.204.1` memicu rentetan `401` dan `429` pada akun hash `af2c6c06cdb9` (total 20 event dalam 5 menit termasuk percobaan uji sebelumnya). Tidak ada email maupun kata sandi mentah pada log. Terkonfirmasi **True Positive** (melampaui ambang `> 10` dan bertahan melewati `for: 1m`).

### B. Bukti Log True Positive — `DET-02` (Password Guessing SSH)
Potongan log mentah dari Loki (`{ident=~"sshd.*"}`):
```text
Invalid user uji_invalid_14 from 192.168.204.1 port 53396
Connection closed by invalid user uji_invalid_14 192.168.204.1 port 53396 [preauth]
Invalid user uji_invalid_13 from 192.168.204.1 port 53394
Connection closed by invalid user uji_invalid_13 192.168.204.1 port 53394 [preauth]
```
- **Analisis:** 14 percobaan user tidak sah (`uji_invalid_1..14`) dari `192.168.204.1` dalam 5 menit, seluruhnya ditolak pada tahap `[preauth]` karena OpenSSH key-only (`AllowUsers piloty`, `PasswordAuthentication no`). Terkonfirmasi **True Positive** (`Firing` pukul `13:23:50Z`).

### C. Bukti Log True Positive — `DET-04` (Akses Tidak Sah ke Rute Admin)
Potongan log JSON mentah dari Loki (`{container="piloty-app"} | json | event=~"(auth\\.login\\.success|access\\.forbidden)"`):
```json
{"time":"2026-12-20T13:21:31.240Z","waktu":"2026-12-20T13:21:31.240Z","level":"info","kategori":"security","event":"auth.login.success","peristiwa":"auth.login.success","rute":"/api/auth/sign-in/email","ip":"192.168.204.1","account":"af2c6c06cdb9","status":200}
{"time":"2026-12-20T13:21:31.296Z","waktu":"2026-12-20T13:21:31.296Z","level":"warn","kategori":"security","event":"access.forbidden","peristiwa":"access.forbidden","rute":"/api/v1/users","ip":"192.168.204.1","userId":"seed-mod-a","peran":"MODERATOR","status":403}
{"time":"2026-12-20T13:21:36.604Z","waktu":"2026-12-20T13:21:36.604Z","level":"warn","kategori":"security","event":"access.forbidden","peristiwa":"access.forbidden","rute":"/api/v1/users","ip":"192.168.204.1","userId":"seed-mod-a","peran":"MODERATOR","status":403}
```
- **Analisis:** Akun `seed-mod-a` (`peran: MODERATOR`, hash email `af2c6c06cdb9`) login sah (`200`) lalu berulang kali mencoba mengakses endpoint administratif `/api/v1/users` sebanyak 6× tambahan (total 7× dalam 10 menit). Seluruh permintaan ditolak RBAC dengan HTTP `403`, dan alert **`DET-04`** berpindah `Normal → Pending (13:21:50Z) → Firing (13:22:50Z)`. Terkonfirmasi **True Positive**.

### D. Bukti Log False Positive & False Negative — `DET-03` (Port Scanning `UFW BLOCK`)
1. **Bukti False Positive (Noise CDN di `ens33`):**
   ```text
   [UFW BLOCK] IN=ens33 OUT= ... SRC=74.125.200.95 DST=192.168.74.130 PROTO=TCP SPT=443 DPT=38858 RES=0x00 ACK RST URGP=0
   [UFW BLOCK] IN=ens33 OUT= ... SRC=172.217.194.94 DST=192.168.74.130 PROTO=TCP SPT=443 DPT=34216 RES=0x00 ACK RST URGP=0
   ```
   - **Mengapa False Positive:** Baris di atas adalah paket TCP `ACK RST` terlambat dari server eksternal (`SPT=443`) menuju port ephemeral lokal (`DPT=34216..38858`) sesudah koneksi keluar selesai (mis. saat `docker pull` / update paket). Ini **bukan** port scanning masuk.
2. **Bukti True Positive Port Scan (Paket `SYN` di `ens37`):**
   ```text
   [UFW BLOCK] IN=ens37 OUT= ... SRC=192.168.204.1 DST=192.168.204.128 PROTO=TCP SPT=53336 DPT=2027 RES=0x00 SYN URGP=0
   [UFW BLOCK] IN=ens37 OUT= ... SRC=192.168.204.1 DST=192.168.204.128 PROTO=TCP SPT=53334 DPT=2037 RES=0x00 SYN URGP=0
   ```
   - **Mengapa False Negative pada konfigurasi awal:** Saat `simulate-port-scan.sh` memindai 40 port (`2001–2040`) dalam 4,55 detik, kebijakan kernel `ufw logging medium` menerapkan batas log bawaan (`--limit 3/min --limit-burst 10`) sehingga hanya **10** baris `DPT` unik yang dicatat dalam satu burst. Ambang awal `> 20` tidak tercapai (`10 ≤ 20`).

---

## 4. Penyetelan (*Tuning*) Aturan Deteksi & Hasilnya

Berdasarkan bukti log di atas, dilakukan dua penyetelan konkret pada **`DET-03`** ([`DET-03-port-scanning.yml`](./detection/DET-03-port-scanning.yml) dan [`monitoring/grafana/provisioning/alerting/rules.yml`](../monitoring/grafana/provisioning/alerting/rules.yml)):

| Parameter `DET-03` | Sebelum Tuning | Sesudah Tuning | Dampak Terukur |
| :--- | :--- | :--- | :--- |
| **Filter Flag TCP** | Tanpa filter (`\|= "UFW BLOCK"`) | Ditambahkan **`\|= " SYN "`** | Menghilangkan 100% noise `ACK RST` dari IP CDN eksternal (`172.217.194.94`, `74.125.200.95`) — **mencegah False Positive**. |
| **Ambang (*Threshold*)** | `> 20` DPT unik / 5m | **`> 8`** DPT unik `SYN` / 5m | Mengatasi keterbatasan `ufw logging medium` (`limit-burst 10`) agar burst port scan tertangkap cepat (**menghilangkan False Negative**), namun tetap aman dari trafik normal (1–3 port). |
| **Pending Period** | `1m` | Dipertahankan `1m` | Mencegah lonjakan sesaat dan mengelompokkan notifikasi per IP sumber. |

### Hasil Verifikasi Pasca-Tuning `DET-03`
- **Waktu Uji:** `2026-12-20T13:25:50Z` – `13:29:10Z` (UTC)
- **Hasil Loki & Grafana Unified Alerting** (bukti lengkap pada [`security/detection/alerts-firing-evidence.txt`](./detection/alerts-firing-evidence.txt)):
  - Metrik `DET-03` (`SYN` only) mencatat **`16` DPT unik** (lalu `9` pada jendela geser 5m) khusus dari IP pemindai `192.168.204.1`, dengan **0 hasil** dari IP CDN eksternal (`172.217.194.94` / `74.125.200.95`).
  - Status rule `DET-03` bertransisi mulus **`Normal → Pending (13:25:50Z) → Firing / Alerting (13:26:50Z)`** (`health=ok`).
  - Sementara itu, `DET-01` dan `DET-02` yang sempat `Firing` pukul `13:23:50Z` otomatis kembali ke **`Normal` (`13:27:50Z`)** sesudah jendela 5 menit berakhir, membuktikan siklus lengkap **`Normal → Pending → Firing → Normal`** bekerja end-to-end pada seluruh 4 aturan deteksi.
