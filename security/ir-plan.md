# Rencana Tanggap Insiden (Incident Response Plan) — Piloty Comment

**Versi Rilis:** `sec-0.3`  
**Tanggal:** 2026-12-20  
**Produk:** Piloty Comment (Next.js 16 + Better Auth + PostgreSQL 17 + Caddy + Alloy/Loki/Grafana)  
**Rujukan Standar & Regulasi:** NIST SP 800-61 Rev. 3 (April 2025), NIST CSF 2.0 (CSWP 29), RFC 3227, UU No. 27 Tahun 2022 (UU PDP), PP No. 33 Tahun 2026, Peraturan BSSN No. 1 Tahun 2024.

---

## 1. Tujuan & Ruang Lingkup

Dokumen ini menetapkan tata kelola, peran, wewenang keputusan, klasifikasi tingkat keparahan (*severity*), prosedur preservasi bukti digital, dan kewajiban pelaporan insiden siber untuk seluruh komponen **Piloty Comment** (host VM Ubuntu 26.04 LTS `pilotycom`, reverse proxy Caddy, aplikasi Next.js, basis data PostgreSQL, serta stack logging Alloy/Loki/Grafana).

Dokumen ini membedakan secara tegas antara:
- **Event:** kejadian teramati di sistem (mis. pengguna login, paket ditolak `ufw`).
- **Adverse Event:** kejadian berpotensi negatif (mis. >10 login gagal dalam 5 menit memicu alert `DET-01`).
- **Cybersecurity Incident:** kejadian yang secara aktual atau segera membahayakan kerahasiaan (*Confidentiality*), integritas (*Integrity*), atau ketersediaan (*Availability*) tanpa hak, atau melanggar kebijakan keamanan. **Alert bukan otomatis insiden; triage menentukan status insiden.**

---

## 2. Pemetaan Proses ke NIST SP 800-61r3 & CSF 2.0

| Fungsi & Kategori CSF 2.0 | Penerapan pada Piloty Comment | Dokumen / Bukti Terkait |
| :--- | :--- | :--- |
| **GV / ID** (Govern & Identify) | Inventaris aset, risk register `T-01`–`T-10`, klasifikasi data UU PDP, pembagian peran & wewenang | `asset-inventory.md`, `risk-register.md`, `data-classification.md`, `ir-plan.md` |
| **PR** (Protect) | Firewall `ufw`, segmentasi 3 zona Compose, TLS 1.2/1.3 & HSTS, Docker secrets, DB `app_runtime`, backup terenkripsi `age` | `firewall-rules.md`, `tls-check.txt`, `secrets.md`, `backup-restore.md` |
| **DE.CM** (Continuous Monitoring) | Pengumpulan log host (`sshd`, `ufw`) & kontainer (`app`, `proxy`, `db`) ke Loki via Alloy dengan NTP/UTC | `monitoring/config.alloy`, `compose.yaml` |
| **DE.AE** (Adverse Event Analysis) | 4 aturan deteksi (`DET-01`–`DET-04`), pemilahan TP/FP, dan triage awal | `security/detection/`, `alerts-analysis.md` |
| **RS.MA** (Incident Management) | Deklarasi insiden, penetapan severity `S1–S4`, penunjukan penanggung jawab | `ir-plan.md`, `playbooks/PB-01..03.md` |
| **RS.AN** (Incident Analysis) | Rekonstruksi timeline UTC, cakupan akun/data, IoC, preservasi bukti RFC 3227 | `playbooks/PB-01..03.md`, `tabletop-report.md` |
| **RS.MI** (Incident Mitigation) | Penahanan (*containment*) dan eradikasi sesuai kriteria keputusan | `playbooks/PB-01..03.md` |
| **RS.CO** (Reporting & Communication) | Eskalasi ke Pemilik Produk, notifikasi subjek data & lembaga (UU PDP / BSSN) | `ir-plan.md` (Bagian 6) |
| **RC.RP / RC.CO** (Recovery) | Pemulihan dari backup bersih (`age` + `pg_restore`), rotasi secrets, pengumuman pemulihan | `backup-restore.md`, `secrets.md`, `bcp.md` |
| **ID.IM** (Improvement) | *Blameless post-incident review* / *after action report* → pembaruan playbook, rule, dan risk register | `tabletop-report.md`, `risk-register.md` |

---

## 3. Peran, Kontak, dan Matriks Wewenang Keputusan

| Peran | Pemegang Peran | Kanal Kontak Utama & Cadangan | Tanggung Jawab Utama |
| :--- | :--- | :--- | :--- |
| **Pengelola Teknis Utama (*Incident Lead*)** | Mahasiswa Pengembang Piloty Comment | Alert Grafana (Webhook/Discord/Email) + Konsol VMware / SSH Host-Only | Triage alert, analisis log Loki, preservasi bukti, eksekusi penahanan & pemulihan teknis |
| **Pengelola Teknis Cadangan (*Backup On-Call*)** | Rekan Kelompok / PIC Cadangan Terdaftar | Telepon/Pesan Instan + Akses Konsol Hypervisor & Private Key Backup (prosedur serah terima terenkripsi) | Mengambil alih respons jika Pengelola Utama tidak merespons >30 menit pada S1–S2 |
| **Pemilik Produk (*Product Owner*)** | Dosen Pengampu KKS (dalam konteks praktikum/rilis produk) | Email Resmi / Kanal Akademik / Pesan Langsung | Menyetujui keputusan berdampak luas (hentikan seluruh layanan, notifikasi hukum UU PDP, penutupan insiden) |

### Matriks Wewenang Keputusan

| Keputusan | Pengelola Teknis | Pemilik Produk | Catatan & Syarat |
| :--- | :---: | :---: | :--- |
| Menetapkan *severity* awal (`S1–S4`) | **Memutuskan** | Diberi tahu | Dapat dinaikkan sewaktu analisis menemukan fakta baru |
| Mencabut sesi / menonaktifkan **1 akun** terdampak | **Memutuskan** | Diberi tahu | Tindakan terotorisasi pada playbook (`PB-01`, `PB-03`) |
| Memblokir IP sumber serangan di `ufw` | **Memutuskan** | Diberi tahu | Pastikan IP bukan gateway manajemen sah sebelum blokir |
| Menghentikan **seluruh layanan** (*full shutdown*) | Mengusulkan | **Memutuskan** | Berdampak pada seluruh pengguna; kecualikan hanya jika kerusakan masif aktif & Pemilik tak terjangkau |
| Rotasi secrets / pemulihan DB dari backup | **Memutuskan** (S2–S3) / Usul (S1) | **Menyetujui** (S1) | Wajib simpan bukti forensik terlebih dahulu sebelum menimpa data |
| Notifikasi ke subjek data & lembaga (UU PDP) | Menyiapkan draf & data | **Memutuskan** | Batas hukum maksimal **3 × 24 jam** sejak kegagalan diketahui |
| Menutup insiden (*incident closure*) | Mengusulkan | **Menyetujui** | Hanya setelah seluruh *exit criteria* terpenuhi |

---

## 4. Skala Severity & SLA Respons Awal

| Tingkat | Definisi Operasional pada Piloty Comment | Target Respons Awal | Eskalasi ke Pemilik Produk |
| :---: | :--- | :---: | :---: |
| **S1 — Kritis** | Kegagalan pelindungan data pribadi (`User`, `Account`, `Session` bocor/diunduh), pengambilalihan akun `ADMIN`, kompromi VM/kunci secrets, atau layanan lumpuh total melebihi ambang BCP. | **≤ 1 jam** | Segera (≤ 1 jam) |
| **S2 — Tinggi** | Akun `MODERATOR` berhasil diambil alih, manipulasi tidak sah terhadap `ModerationRule`, atau eskalasi hak akses terdeteksi berhasil. | **≤ 4 jam** | ≤ 1 jam setelah konfirmasi |
| **S3 — Sedang** | Serangan aktif berlangsung (mis. brute force login/SSH, percobaan 403 berulang) tetapi **berhasil tertahan kontrol** tanpa kompromi akun/data. | **≤ 1 hari kerja** | Ringkasan harian/mingguan |
| **S4 — Rendah** | Aktivitas *reconnaissance* / port scanning tunggal yang diblokir `ufw` atau anomali ringan tanpa dampak. | Dicatat & dipantau | Tidak perlu eskalasi segera |

---

## 5. Preservasi Bukti Digital (RFC 3227 & Chain of Custody)

Sebelum melakukan eradikasi, koreksi data, atau *restart* layanan yang dapat menghapus jejak memori, Pengelola Teknis wajib mengikuti **Order of Volatility (RFC 3227 Bagian 2.1)**:
1. **Paling volatil (kumpulkan lebih dulu):** Koneksi jaringan aktif (`ss -tunap`), proses berjalan (`ps auxf`), status kontainer (`docker ps`, `docker inspect`), tabel `session` aktif di PostgreSQL.
2. **Filesystem sementara & log:** Ekspor rentang log relevan dari Loki/Grafana & `journalctl` dalam format JSON/teks dengan **timestamp UTC** + catat keluaran `timedatectl` (selisih jam).
3. **Disk & snapshot konfigurasi:** Salinan `ModerationRule`/tabel terdampak (`pg_dump` forensik) sebelum pemulihan.
4. **Integritas & Penyimpanan Aman:**
   - Buat hash seluruh berkas bukti: `sha256sum * > SHA256SUMS` dan verifikasi dengan `sha256sum -c SHA256SUMS`.
   - Enkripsi paket bukti (karena dapat memuat data pribadi/IP) menggunakan `age` sebelum disimpan di laptop pengelola.
   - Catat *Chain of Custody*: ID Bukti (`EV-YYYY-MM-DD-NN`), deskripsi, nilai SHA-256, nama pengumpul, waktu UTC, lokasi penyimpanan, dan riwayat serah terima.

---

## 6. Kewajiban Pelaporan & Komunikasi (RS.CO / RC.CO)

| Regulasi / Kebijakan | Pemicu Wajib Lapor | Penerima Laporan | Batas Waktu | Isi Minimal |
| :--- | :--- | :--- | :---: | :--- |
| **UU No. 27 Tahun 2022 Pasal 46 & PP 33/2026** | Kegagalan pelindungan data pribadi (mis. tabel `User` / email / sesi / kredensial diakses atau dibocorkan pihak tidak berwenang) | Subjek data terdampak **dan** Lembaga Pelindungan Data Pribadi | **Maksimal 3 × 24 jam** sejak kegagalan diketahui | Data pribadi yang terungkap, kapan dan bagaimana terungkap, serta upaya penanganan & pemulihan |
| **Peraturan BSSN No. 1 Tahun 2024 Pasal 15** | Insiden siber berisiko tinggi (apabila dioperasikan pada kategori Infrastruktur Informasi Vital / referensi praktik terbaik pelaporan) | Tim Tanggap Insiden Siber (TTIS) sektoral & tembusan nasional (BSSN) | **Maksimal 1 × 24 jam** | Kontak pelapor, deskripsi insiden, kronologi (UTC), dampak serangan |
| **Internal Piloty Comment** | Seluruh insiden **S1–S2** | Pemilik Produk (Dosen) & pengguna terdampak (pada pemulihan RC.CO) | **≤ 1 jam** (S1–S2) | Ringkasan, severity, status penahanan, rencana pemulihan |

---

## 7. Pembelajaran Pascainsiden (*Blameless Review* — ID.IM)

Dalam waktu maksimal **7 hari** setelah penutupan insiden S1–S2 (atau segera setelah *tabletop exercise*), wajib disusun *Post-Incident Review / After Action Report* tanpa mencari pihak untuk disalahkan (*blameless*), yang hasilnya **wajib** menutup lingkaran perbaikan pada:
1. Revisi aturan deteksi (`security/detection/`).
2. Revisi playbook & BCP (`security/playbooks/`, `security/bcp.md`).
3. Pembaruan registri risiko (`security/risk-register.md`).
