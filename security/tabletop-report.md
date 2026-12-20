# Laporan Gladi Tabletop & Simulasi Insiden (*After Action Report*) — Piloty Comment

**Versi Rilis:** `sec-0.3`  
**Tanggal Pelaksanaan:** 2026-12-20  
**Produk:** Piloty Comment  
**Rujukan:** NIST SP 800-84 (*Guide to Test, Training, and Exercise Programs*), NIST SP 800-61r3, NIST CSF 2.0, Templat CISA CTEP, UU PDP (UU 27/2022 Pasal 46), RFC 3227.

---

## 1. Latar Belakang, Tujuan, & Peserta

### Tujuan Latihan
1. Menguji kejelasan dan kelengkapan [`security/ir-plan.md`](./ir-plan.md), playbook [`PB-01`](./playbooks/PB-01-password-guessing.md), [`PB-02`](./playbooks/PB-02-port-scanning.md), [`PB-03`](./playbooks/PB-03-unauthorized-admin-access.md), serta [`security/bcp.md`](./bcp.md) pada skenario serangan berantai terhadap **Piloty Comment**.
2. Memverifikasi alur keputusan (*decision points*), wewenang eskalasi, preservasi bukti digital, kewajiban notifikasi UU PDP, serta ketercapaian target **RTO (4 jam)** dan **RPO (24 jam)**.
3. Mengidentifikasi celah (*gaps*) operasional sebelum terjadi insiden nyata dan menerapkan perbaikannya secara konkret (`ID.IM`).

### Peserta & Peran
| Peran dalam Gladi | Pelaksana | Tugas |
| :--- | :--- | :--- |
| **Fasilitator** | Penguji / Pembaca Skenario | Membacakan *inject* 1–5, mengajukan pertanyaan kritis, menjaga alur waktu |
| **Pencatat (*Scribe*)** | Pengembang Piloty Comment | Mencatat keputusan, waktu UTC, kategori CSF 2.0, serta celah yang muncul |
| **Pengelola Teknis (*Incident Lead*)** | Mahasiswa Pengembang Piloty Comment | Menjalankan triage, kueri Loki, penahanan, preservasi bukti, dan pemulihan |
| **Pemilik Produk (*Product Owner*)** | Simulasi Peran Dosen / Pemilik Kanal | Menyetujui keputusan besar (isolasi penuh, notifikasi UU PDP, penutupan insiden) |

---

## 2. Skenario Simulasi: *"Sabotase Moderasi & Pengambilalihan Akun Tengah Malam"*

**Konteks:** Pada malam menjelang siaran langsung peluncuran video utama kanal YouTube, seorang penyerang melakukan rangkaian serangan dari fase *reconnaissance* hingga *account takeover* terhadap akun `MODERATOR` (`moderator-a@piloty.test`), menonaktifkan aturan moderasi, mencoba mengakses panel admin `/admin/users`, dan mengklaim memegang daftar email pengguna. Seluruh waktu cerita menggunakan **WIB**, sedangkan seluruh log sistem dan timeline bukti menggunakan **UTC** (`WIB - 7 jam`).

---

## 3. Kronologi, Keputusan per *Inject*, & Pemetaan CSF 2.0

| Inject | Waktu (WIB / UTC) | Kejadian / Sinyal Sistem | Playbook & Kategori CSF 2.0 | Keputusan & Tindakan yang Diambil |
| :---: | :---: | :--- | :--- | :--- |
| **1** | 23:10 WIB (`16:10 UTC`) | **`DET-03` Firing:** Satu IP sumber memindai 40 port tertutup VM `pilotycom` (`UFW BLOCK` mencakup port `3000`, `5432`, `3100`). | [`PB-02`](./playbooks/PB-02-port-scanning.md) · `DE.CM`, `DE.AE`, `RS.MA` | **Triage:** Verifikasi bukan jadwal audit internal → **True Positive**. Cek `ss -tlpn`: port `3000`/`5432`/`3100` tertutup rapat (terblokir `ufw` & segmentasi). **Severity awal: `S4` (Rendah)**. IP dicatat sebagai IoC untuk korelasi. |
| **2** | 23:40 WIB (`16:40 UTC`) | **`DET-01` Firing:** 15 percobaan `auth.login.failed`/`rate_limited` dari IP yang sama terhadap `moderator-a@piloty.test`, disusul **`auth.login.success`** pukul `16:44 UTC`. | [`PB-01`](./playbooks/PB-01-password-guessing.md) · `DE.AE`, `RS.MA`, `RS.AN`, `RS.MI` | **Eskalasi Severity → `S2` (Tinggi)** (DP-2: ada login berhasil pasca brute force). **Celah terdeteksi:** notifikasi pukul 23:40 WIB baru terbaca pengelola pukul `00:15 WIB` (`17:15 UTC`, jeda 35 menit). Pengelola segera menangkap bukti volatil (tabel `"session"`, log Loki `16:00–17:20 UTC`), mencabut seluruh sesi `seed-mod-a`, mereset kata sandi akun, dan melapor ke Pemilik Produk ≤ 1 jam. |
| **3** | 07:30 WIB (`00:30 UTC`) | **`DET-04` Firing** (tercatat `16:49 UTC`, 6× `403 Forbidden` pada `/api/v1/users` & `/admin/users` oleh `seed-mod-a`) + laporan tim bahwa 2 aturan moderasi milik Moderator A (`anti-scam-mod-a`) dinonaktifkan. | [`PB-03`](./playbooks/PB-03-unauthorized-admin-access.md) · `RS.AN`, `RS.MI` | **Analisis:** Verifikasi log `piloty-app` membuktikan RBAC **berhasil menahan** seluruh 6 upaya akses ke `/api/v1/users` (seluruhnya `403`, tidak ada respons `200`). Pelaku hanya dapat mengubah `ModerationRule` milik akun yang dibajak (terbatas oleh anti-IDOR `cakupanRule`). Pengelola mempreservasi snapshot tabel `"ModerationRule"` + `sha256sum` sebelum mengaktifkan kembali aturan yang dinonaktifkan. |
| **4** | 08:15 WIB (`01:15 UTC`) | Tangkapan layar berisi daftar 3 alamat email pengguna beredar di grup publik dengan klaim "database Piloty Comment bocor". | [`ir-plan.md`](./ir-plan.md) & [`PB-03`](./playbooks/PB-03-unauthorized-admin-access.md) · `RS.AN`, `RS.CO` | **Verifikasi Fakta:** Audit log `piloty-proxy` & `piloty-app` serta akses DB (`app_runtime`) menunjukkan tidak ada respons `200` pada `/api/v1/users` untuk sesi pelaku dan tidak ada akses langsung ke port `5432`. Namun karena ada indikasi klaim kebocoran **Data Pribadi Umum** (`email`, UU PDP Pasal 4 ayat 3), severity sementara dinaikkan ke **`S1` (Kritis)** untuk investigasi menyeluruh: rotasi `BETTER_AUTH_SECRET` (cabut seluruh sesi global), dan siapkan draf pemberitahuan **UU PDP Pasal 46 (batas 3 × 24 jam)** untuk diputuskan Pemilik Produk jika terbukti terjadi eksfiltrasi. |
| **5** | 09:00 WIB (`02:00 UTC`) | Saat menyiapkan pemulihan bersih (*clean recovery*) dari backup, pengelola mendapati **backup otomatis harian gagal sejak 3 hari lalu** (arsip terakhir berusia 72 jam). | [`bcp.md`](./bcp.md) & [`backup-restore.md`](./backup-restore.md) · `RC.RP`, `RC.CO`, `ID.IM` | **Keputusan Pemulihan:** Verifikasi integritas arsip valid terakhir (`sha256sum`) dari salinan *offsite* laptop, dekripsi memakai `backup-key.txt` (`age -d`), pulihkan ke kontainer uji terlebih dahulu (durasi teknis **3,79 detik**), lalu lakukan *diff* manual terhadap perubahan `ModerationRule` 3 hari terakhir dari log audit agar tidak kehilangan perubahan sah. Layanan dinyatakan pulih penuh pukul `04:15 UTC` (11:15 WIB) setelah persetujuan Pemilik Produk (`RC.CO`). |

---

## 4. Preservasi Bukti Digital & *Chain of Custody* (RFC 3227)

Bukti dikumpulkan mengikuti urutan volatilitas (koneksi & sesi aktif → log Loki/journald UTC → snapshot tabel DB) dan diverifikasi integritasnya menggunakan `sha256sum`:

| ID Bukti | Deskripsi Bukti | Waktu Pengumpulan (UTC) | Pengumpul | Integritas (`SHA-256` — contoh verifikasi paket) | Penyimpanan |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `EV-2026-12-20-01` | Ekspor `timedatectl` + daftar koneksi `ss -tunap` & sesi aktif `"session"` (tanpa `token`) | `2026-12-20T17:16Z` | Pengelola Teknis | Diverifikasi via `sha256sum -c SHA256SUMS` | Laptop pengelola (terenkripsi `age`) |
| `EV-2026-12-20-02` | Ekspor log JSON `piloty-app`, `piloty-proxy`, `sshd`, & `kernel UFW BLOCK` (`16:00–17:30 UTC`) dari Loki | `2026-12-20T17:18Z` | Pengelola Teknis | Diverifikasi via `sha256sum -c SHA256SUMS` | Laptop pengelola (terenkripsi `age`) |
| `EV-2026-12-20-03` | Snapshot tabel `"ModerationRule"` & `"user"` sebelum pemulihan + verifikasi integritas arsip backup (`86d15b3a...9e4a9`) | `2026-12-20T02:10Z` | Pengelola Teknis | `86d15b3a5400877d2c60a01dd2e99db2b0b9a765e7f8142e749480819969e4a9` | Laptop pengelola (`offsite/`) |

---

## 5. Evaluasi Ketercapaian Target RTO & RPO (C5)

| Metrik BCP | Target (`bcp.md`) | Capaian pada Simulasi | Status | Analisis Kritis |
| :--- | :---: | :---: | :---: | :--- |
| **RTO** (*Recovery Time Objective*) | **4 jam** | **~2 jam 15 menit** total (triage + rotasi secrets + uji restore **3,79 detik** + validasi diff & verifikasi layanan) | **TERCAPAI** | Proses teknis `age -d \| pg_restore` sangat cepat (3,79 detik) karena skema ringkas dan runbook `backup-restore.md` sudah teruji sebelumnya. Bottleneck terbesar bukan pemulihan DB, melainkan proses verifikasi manual log dan rotasi kredensial. |
| **RPO** (*Recovery Point Objective*) | **24 jam** | **72 jam** (pada skenario Inject 5 akibat backup harian gagal diam-diam selama 3 hari) | **TIDAK TERCAPAI (pada Inject 5)** | **Temuan kritis:** Meskipun skrip backup harian sudah terjadwal di `cron`, tidak adanya mekanisme **peringatan kegagalan backup (*dead-man's switch*)** membuat kegagalan selama 3 hari tidak diketahui sampai insiden terjadi. Ini membuktikan RPO 24 jam **hanya valid jika kegagalan backup dipantau aktif**. |

---

## 6. Celah yang Ditemukan & Perbaikan Konkret (`ID.IM` — Menutup Lingkaran)

| No | Celah (*Gap*) yang Ditemukan dalam Gladi | Dampak pada Insiden | Perbaikan Konkret | Status Tindak Lanjut (`sec-0.3`) |
| :---: | :--- | :--- | :--- | :---: |
| **1** | **Jeda respons malam hari (35 menit):** Alert `DET-01` pukul 23:40 WIB tidak segera ditangani karena tidak ada eskalasi *backup on-call* saat pengelola utama tidur. | Memberi jendela waktu bagi penyerang menonaktifkan `ModerationRule` sebelum sesi dicabut. | Menetapkan peran **Pengelola Teknis Cadangan (*Backup On-Call*)** dengan batas eskalasi >30 menit untuk S1–S2 dan menambahkan rute notifikasi *severity=high* di [`ir-plan.md`](./ir-plan.md) & [`PB-01`](./playbooks/PB-01-password-guessing.md). | **DITERAPKAN** |
| **2** | **Kegagalan backup tidak terpantau (penyebab RPO gagal pada Inject 5):** `cron` menulis ke `/var/log/piloty-backup.log` tanpa mengirim status sukses/gagal ke `journald`/Loki. | Backup dapat gagal berhari-hari tanpa diketahui sehingga RPO 24 jam meleset menjadi 72 jam. | Memperbarui [`scripts/backup-piloty.sh`](../scripts/backup-piloty.sh) agar mencatat status keberhasilan/kegagalan ke `logger -t piloty-backup` (`journald` → Loki) sehingga dapat dipantau terpusat, serta menambahkan pengecekan rutin pada [`bcp.md`](./bcp.md). | **DITERAPKAN** |
| **3** | **Akun belum memakai MFA (2FA):** Pengambilalihan akun `MODERATOR` dimungkinkan hanya dengan satu faktor (kata sandi) bila sandi lemah/bocor. | Risiko *account takeover* (`T-01`, `T-02`) tetap ada walau rate limiter & deteksi aktif. | Mencatat ketiadaan MFA secara eksplisit sebagai ***residual risk*** pada [`risk-register.md`](./risk-register.md) dengan rencana implementasi TOTP/WebAuthn Better Auth pada tahap Final Project, serta memperketat audit `auth.login.success` pasca-`DET-01` pada `PB-01`. | **DITERAPKAN** |
| **4** | **Potensi *False Positive* pada `DET-03` dari paket `ACK RST` CDN:** Paket TCP `ACK RST` terlambat pada interface NAT (`ens33`) ikut tercatat `[UFW BLOCK]` dan dapat membisingkan rule port scan. | Risiko *alert fatigue* pada operator saat jam sibuk. | Menyetel aturan `DET-03` di [`alerts-analysis.md`](./alerts-analysis.md) untuk memfokuskan deteksi pada paket `SYN` baru (atau interface target) guna menghilangkan noise `ACK RST`. | **DITERAPKAN** |

---

## 7. Kesimpulan *Blameless Post-Incident Review*

Gladi tabletop menunjukkan bahwa **kontrol pencegahan berlapis** (segmentasi `backend` `internal: true`, RBAC anti-IDOR, dan backup terenkripsi `age`) berhasil menahan eskalasi ke level `ADMIN` maupun akses langsung ke PostgreSQL, serta memungkinkan pemulihan teknis jauh di bawah RTO 4 jam. Namun gladi berhasil mengungkap **4 celah proses dan pemantauan nyata** (eskalasi malam hari, pemantauan kesehatan backup agar RPO 24 jam terjaga, ketiadaan MFA, dan tuning noise `DET-03`) yang seluruhnya telah ditindaklanjuti ke dokumen dan skrip pada rilis `sec-0.3`.
