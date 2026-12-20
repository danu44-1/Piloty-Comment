# Playbook PB-03: Akses Tidak Sah ke Rute Administratif & Penyalahgunaan Hak Akses

## 1. Identitas Playbook
- **ID Playbook:** `PB-03`
- **Versi & Tanggal:** `sec-0.3` (2026-12-20)
- **Pemicu (*Trigger*):** `DET-04` (`access.forbidden` HTTP 403 pada `/admin/*` atau `/api/v1/users*` `> 3` kali dalam 10 menit per IP)
- **Pemetaan MITRE ATT&CK:** `T1078` (Valid Accounts), `T1548` (Abuse Elevation Control Mechanism), `T1087` (Account Discovery)
- **Risiko Terkait (`risk-register.md`):** `T-01` (High — Bypass Otorisasi / Session Hijacking), `T-05` (Low — Repudiation/Audit Trail), `T-09` (Low — Sabotase Aturan Moderasi)
- **Target Pemulihan (`bcp.md`):** RTO Proses Manajemen User & Moderasi = **4 jam**, RPO = **24 jam**

---

## 2. Peran & Wewenang (GV / RS.MA)
- **Penanggung Jawab Utama:** Pengelola Teknis (Mahasiswa).
- **Otoritas Eskalasi:** Pemilik Produk (Dosen) — wajib diberitahu ≤ 1 jam untuk `S1`–`S2` (terutama jika akun moderator terbukti diambil alih atau ada indikasi kebocoran data pengguna).

---

## 3. Triage & Penetapan Severity (`DE.AE`, `RS.MA`)

1. **Inspeksi log `access.forbidden` di Loki:**
   ```logql
   {container="piloty-app"} | json | event="access.forbidden" | rute=~"(/admin.*|/api/v1/users.*)"
   ```
   Catat `userId`, `peran`, `ip`, `rute`, dan `waktu` (UTC).
2. **Korelasi riwayat login & tindakan akun `userId` tersebut:**
   ```logql
   {container="piloty-app"} | json | ip="<IP_SUMBER>"
   ```
   Periksa:
   - Apakah sebelum 403 terdapat rentetan `auth.login.failed` (`DET-01`) yang diikuti `auth.login.success`? *(Indikator kuat account takeover!)*
   - Apakah ada event `auth.role.changed` yang tidak sah?
   - Apakah akun tersebut melakukan perubahan/penghapusan massal `ModerationRule`?
3. **Tetapkan Severity:**
   - **S3 (Sedang):** Pemilik akun `MODERATOR` yang sah salah akses/probing endpoint admin, seluruh permintaan **ditolak 403** oleh RBAC (`lib/otorisasi.ts`), dan tidak ada indikasi pembajakan akun.
   - **S2 (Tinggi):** Akun `MODERATOR` yang melakukan probing ternyata berasal dari IP asing atau didahului `DET-01` (terindikasi *account takeover*), atau terdapat modifikasi `ModerationRule` tidak sah.
   - **S1 (Kritis):** Terjadi *bypass* RBAC (respons HTTP 200 pada `/admin/*` atau `/api/v1/users*` oleh non-ADMIN), perubahan peran tak sah ke `ADMIN`, atau data daftar pengguna (`email`, `name`) berhasil diakses/diekstrak tanpa hak.

---

## 4. Analisis & Preservasi Bukti (`RS.AN`)
1. Tangkap daftar sesi aktif dan peran seluruh pengguna di DB:
   ```bash
   docker compose exec -T db psql -U app_owner -d piloty \
     -c 'SELECT id, email, role, "updatedAt" FROM "user" ORDER BY "updatedAt" DESC;'
   docker compose exec -T db psql -U app_owner -d piloty \
     -c 'SELECT id, "userId", "ipAddress", "userAgent", "createdAt" FROM "session";'
   ```
2. Tangkap daftar perubahan terbaru pada `ModerationRule`:
   ```bash
   docker compose exec -T db psql -U app_owner -d piloty \
     -c 'SELECT id, code, enabled, "pemilikId", "updatedAt" FROM "ModerationRule" ORDER BY "updatedAt" DESC;'
   ```
3. Ekspor log aplikasi & reverse proxy (`piloty-proxy`) untuk `<IP_SUMBER>` dalam rentang kejadian, lalu buat `sha256sum * > SHA256SUMS`.

---

## 5. Decision Points: Penahanan & Eradikasi (`RS.MI`)

| Decision Point | Kriteria Pemicu | Tindakan Disetujui | Wewenang |
| :--- | :--- | :--- | :---: |
| **DP-1: Probing Tertahan RBAC (`S3`)** | Semua permintaan 403; akun dikendalikan pemilik sah | Konfirmasi ke pemilik akun `MODERATOR`; catat kejadian; tidak perlu pencabutan massal | Pengelola Teknis |
| **DP-2: Akun Moderator Dibajak (`S2`)** | Probing 403 diikuti bukti `DET-01` atau IP asing tak dikenal | 1. Cabut seluruh sesi `userId` tersebut dari tabel `"session"`.<br>2. Reset kata sandi akun terdampak.<br>3. Kembalikan perubahan `ModerationRule` yang dimodifikasi pelaku. | Pengelola Teknis (lapor Pemilik Produk ≤ 1 jam) |
| **DP-3: Bypass Otorisasi / Eskalasi ke ADMIN (`S1`)** | Ditemukan respons 200 ilegal atau `role='ADMIN'` tak sah / kebocoran data `User` | 1. Turunkan peran tidak sah dan cabut **semua sesi** (rotasi `BETTER_AUTH_SECRET`).<br>2. Usulkan penghentian layanan sementara kepada Pemilik Produk untuk patching bug RBAC.<br>3. Mulai prosedur notifikasi **UU PDP Pasal 46 (≤ 3 × 24 jam)** jika data pribadi terungkap.<br>4. Siapkan pemulihan DB dari backup bersih (`backup-restore.md`). | Usul Pengelola Teknis → **Keputusan Pemilik Produk** |

---

## 6. Komunikasi, Pemulihan, & Exit Criteria (`RS.CO`, `RC.RP`, `ID.IM`)
- **Komunikasi:** `S1`–`S2` dilaporkan ke Pemilik Produk ≤ 1 jam; bila terjadi kegagalan pelindungan data pribadi (`S1`), notifikasi subjek data & lembaga ≤ 3 × 24 jam.
- **Pemulihan:** Verifikasi ulang matriks akses positif/negatif (`401` tanpa sesi, `403` untuk `MODERATOR`, `200` khusus `ADMIN`), pastikan hanya akun admin sah yang memiliki `role = 'ADMIN'`, dan pulihkan `ModerationRule` jika sempat dirusak.
- **Exit Criteria:**
  - [ ] Seluruh sesi akun terkompromi dicabut dan kredensial baru diterapkan.
  - [ ] Tidak ada akun dengan peran `ADMIN` di luar daftar resmi.
  - [ ] Bukti forensik terverifikasi `sha256sum -c SHA256SUMS`.
  - [ ] Pemilik Produk menyetujui penutupan dan *post-incident review* dijadwalkan ≤ 7 hari.
