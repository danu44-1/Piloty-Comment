# KEPUTUSAN.md — Arsitektur dan Keputusan Kriptografi (Piloty Comment v0.3-Crypto)

> **Mata Kuliah:** Kriptografi (Semester Ganjil 2026/2027)  
> **Tag Tugas 3:** `v0.3-Crypto` *(dikomit pada repositori Git tanpa mengubah deployment VM produksi `sec-0.3` maupun tag PAW `v0.3`)*  
> **Produk:** Piloty Comment (YouTube Comment Moderation Dashboard)  
> **Cakupan:** Tugas 3 Bagian A (Ed25519 + Enkripsi Hibrida X25519/HKDF-SHA256/AES-256-GCM) & Bagian B (Manajemen Siklus Hidup Kunci Berversi NIST SP 800-57 + Audit Arsip Moderasi Tahan Manipulasi), melengkapi riwayat Tugas 1 (`v0.1`) & Tugas 2 (`v0.2`).

---

## Bagian I — Keputusan Desain Tugas 3 (`v0.3-Crypto` — Bagian B)

**Fitur Tugas 3 Bagian B:** *Manajemen Siklus Hidup Kunci Berversi (`kid`) dan Laporan Audit Arsip Aturan Moderasi Tahan Manipulasi* untuk **Administrator Kanal (`ADMIN`)** dan **Auditor Keamanan**.  
**Masalah yang dijawab (`security/threat-model.md` `T-05` & batas TLS Minggu 12):** TLS (`Caddyfile`, `sec-0.3`) hanya melindungi data selama di kanal jaringan, tidak melindungi bukti asal maupun keutuhan arsip setelah data tersimpan atau dipindahkan ke *moderation worker*. Selain itu, tanpa pengelolaan siklus hidup kunci yang terstruktur, rotasi kunci akan merusak verifikasi arsip lama, kebocoran kunci tidak dapat dipisahkan jendela waktunya, dan paket lama dapat di-replay atau dihapus dari tengah arsip tanpa jejak.

---

### Keputusan 1 — Manajemen Siklus Hidup Kunci Publik Berversi (NIST SP 800-57)

#### 1. Pertanyaan
Bagaimana laporan audit paket aturan moderasi tetap akurat setelah kunci penandatanganan Ed25519 kanal diganti (rotasi terjadwal) atau dicabut karena diduga bocor?

#### 2. Konteks
- Piloty Comment adalah platform moderasi berbasis Next.js 16 + PostgreSQL/Prisma dengan dua peran (`ADMIN` & `MODERATOR`) dan kontainer runtime `read_only: true` (`compose.yaml`, `sec-0.3`).
- Pengguna utama fitur: `ADMIN` (Pemilik Kanal) dan Auditor yang harus memeriksa riwayat perubahan/ekspor `ModerationRule` lintas waktu, termasuk setelah rotasi kunci berkala maupun respons insiden kebocoran kunci.
- NIST SP 800-57 Part 1 Rev. 5 merekomendasikan *cryptoperiod* kunci privat tanda tangan 1–3 tahun, sedangkan kunci publik verifikasi tetap dibutuhkan selama arsip historis masih harus diverifikasi (status `Active` → `Deactivated` / `Compromised`).

#### 3. Kriteria (Urut Prioritas & Bobot)
1. **Integritas audit historis (bobot ×3):** Arsip lama yang ditandatangani sebelum rotasi tetap berstatus `SAH`; arsip yang diterima sejak waktu dugaan kebocoran ditandai `MENCURIGAKAN` berbasis jam server.
2. **Respons terhadap kebocoran kunci (bobot ×2):** Kunci bocor dapat langsung ditolak untuk paket baru dan dipisahkan jendela dampaknya sejak `revokedSince`.
3. **Kesederhanaan operasional & kompatibilitas produk (bobot ×2):** Dapat berjalan langsung di arsitektur Next.js + PostgreSQL (`read_only: true`) untuk satu organisasi / ≤ 10 kanal tanpa infrastruktur CA terpisah.
4. **Jalur ke skala lebih besar (bobot ×1):** Struktur `kid` dan metadata kunci mudah ditingkatkan ke sertifikat X.509 di masa depan.

#### 4. Alternatif yang Dibandingkan

| Kriteria (Bobot) | A. Timpa kunci di konfigurasi/DB | B. Registri kunci berversi (`kid` + status NIST SP 800-57) | C. PKI internal X.509 (CA + CRL) |
| :--- | :--- | :--- | :--- |
| **Integritas audit historis (×3)** | **1** — Arsip lama langsung gagal diverifikasi (`RUSAK`, uji `B-A1`) | **3** — Kunci lama berstatus `deactivated`, arsip lama tetap `SAH` (uji `B-F6`) | **3** — Validasi historis dapat dilakukan dengan arsip sertifikat |
| **Respons kebocoran kunci (×2)** | **1** — Tidak bisa membedakan data sebelum vs sesudah bocor | **3** — Status `compromised` + `revokedSince` jam server (uji `B-F7`) | **3** — Pencabutan via CRL / masa berlaku pendek |
| **Kesederhanaan operasional (×2)** | **3** — Sangat sederhana | **2** — Rendah: 1 tabel Prisma `crypto_key_record` + modul `lib/crypto/keys.ts` | **1** — Tinggi: perlu pengelolaan Root CA luring, Intermediate CA, penerbitan CSR, dan distribusi CRL |
| **Jalur ke skala (×1)** | **1** — Tidak mendukung rotasi multi-versi | **2** — `kid` eksplisit mudah dipetakan ke rantai sertifikat/JWK | **3** — Standar PKI skala besar multi-organisasi |
| **Total Skor Berbobot** | **12** | **21** | **20** |

*Alternatif yang ditolak sejak awal (D):* Menandatangani ulang seluruh arsip lama memakai kunci baru saat rotasi. Ditolak karena bukti asal historis hilang dan pemegang kunci baru dapat menulis ulang riwayat (*violation of non-repudiation*).

#### 5. Keputusan & Pemicu Tinjau Ulang
Dipilih **Alternatif B (Registri Kunci Berversi `kid` + Status NIST SP 800-57)** untuk `v0.3-Crypto`.
- **Pemicu tinjau ulang:** Beralih ke **Alternatif C (PKI X.509 + CA internal)** apabila Piloty Comment berkembang menjadi platform *multi-tenant* dengan lebih dari **10 kanal independen** atau melibatkan banyak organisasi penerbit yang tidak lagi dapat memverifikasi sidik jari kunci publik secara manual/out-of-band.

#### 6. Konsekuensi & Risiko Baru
- Setiap paket hibrida wajib membawa `kid` (diikat pula di AAD `piloty-v0.3|<channelId>|rule-bundle|kid:<kid>`). Penerima **hanya** menerima paket baru dari kunci berstatus `active`.
- **Kunci privat tidak pernah disimpan di PostgreSQL atau repositori Git;** saat rotasi/pencabutan, kunci privat lama dihapus dari memori runtime (*destruction*), sementara kunci publik lama tetap di `crypto_key_record` (`deactivated`/`compromised`).
- Audit memakai **jam server (`receivedAt`)**, bukan jam di dalam payload (`exportedAt`), sehingga penyerang yang mencuri kunci privat tidak dapat memundurkan stempel waktu untuk meloloskan kiriman palsu (terbukti pada uji `B-F7`).
- **Risiko baru:** Tabel `crypto_key_record` kini merupakan aset kritis (jika penyerang memiliki akses tulis DB langsung, ia dapat mendaftarkan kunci publik palsu). Mitigasi lapis saat ini: hanya `ADMIN` melalui RBAC `crypto:kunci-kelola` + anti-CSRF yang dapat mengubah registri, serta isolasi DB `backend` (`internal: true`) + role `app_runtime`. Rencana `v1.0`: menandatangani entri registri memakai kunci *root operator* luring.
- Nilai `revokedSince` adalah estimasi investigasi: terlalu lambat berarti kiriman penyerang dapat lolos `SAH`; terlalu awal berarti kiriman sah ikut ditandai `MENCURIGAKAN` untuk peninjauan manual.

#### 7. Bukti Uji & Uji Mutasi
- **Suite otomatis:** [`tests/crypto/fitur-audit-kunci.test.ts`](tests/crypto/fitur-audit-kunci.test.ts) (`B-F4`, `B-F5`, `B-F6`, `B-F7`, `B-F10`, `B-A1`) dan [`tests/crypto/api-crypto.test.ts`](tests/crypto/api-crypto.test.ts).
- **Bukti empiris penolakan Alternatif A:** Uji `B-A1` membuktikan penimpaan kunci lama langsung mengubah arsip historis yang sah menjadi `RUSAK`.
- **Uji mutasi:**
  - *Mutasi M1:* Menghapus pemeriksaan `keyEntry.status !== "active"` di `receiveAndVerifyBundle()` → uji `B-F5` dan `B-F7` langsung gagal.
  - *Mutasi M2:* Mengubah pemeriksaan `auditSignedArchive()` dari jam server `record.receivedAt` ke jam payload `exportedAt` → uji anti-backdating `B-F7` langsung gagal.

---

### Keputusan 2 — Anti-Replay dan Deteksi Penghapusan/Penukaran Arsip Audit

#### 1. Pertanyaan
Bagaimana penerima menolak paket aturan moderasi yang dikirim ulang (*replay*), dan bagaimana laporan audit mendeteksi jika orang dalam menghapus atau menukar urutan entri di arsip?

#### 2. Konteks
- Tanpa pelacakan urutan, paket hibrida yang sah dapat dikirim ulang dua kali ke worker (*replay attack*).
- Jika setiap paket diverifikasi secara terpisah, penghapusan satu baris di tengah tabel arsip `signed_rule_bundle` atau penukaran urutan dua arsip tidak akan terdeteksi.

#### 3. Kriteria (Urut Prioritas)
1. Paket ulang (*replay*) wajib ditolak saat penerimaan.
2. Penghapusan entri di tengah arsip atau penukaran urutan wajib terdeteksi sebagai `CELAH` saat audit.
3. Tidak memerlukan penambahan kunci baru di luar kunci Ed25519 Bagian A.
4. Dapat pulih otomatis bila satu paket tertunda lalu dikirim ulang dalam urutan benar.

#### 4. Alternatif yang Dibandingkan

| Kriteria | A. Daftar hash paket pernah diterima | B. Nomor urut (`seq`) bertanda tangan | C. Rantai tanda tangan lintas kiriman (`prevSig`) |
| :--- | :--- | :--- | :--- |
| **Kiriman ulang ditolak** | Ya (hanya paket identik byte-per-byte) | Ya | **Ya** (uji `B-F2`) |
| **Paket hilang/tertukar terdeteksi saat diterima** | Tidak | Ya (lompatan `seq`) | **Ya** (uji `B-F3`) |
| **Penghapusan/penukaran di arsip terdeteksi audit** | Tidak | Ya (celah `seq`) | **Ya — `CELAH` terikat kriptografis** (uji `B-F9`) |
| **Ketahanan terhadap pemalsuan ulang tanpa kunci** | Rendah (hash tidak mengikat rantai) | Sedang (tiap entri berdiri sendiri) | **Tinggi** (setiap tanda tangan mengikat seluruh riwayat sebelumnya melalui `prevSig`) |
| **Perilaku bila satu paket hilang** | Paket berikutnya diterima | Diterima, celah dicatat | Paket berikutnya **ditahan** sampai paket hilang dikirim ulang |

#### 5. Keputusan & Pemicu Tinjau Ulang
Dipilih **Alternatif C (Rantai Tanda Tangan Lintas Kiriman `prevSig`)**. Kelengkapan dan keterurutan kebijakan moderasi lebih penting bagi `ADMIN`/auditor dibanding menerima paket yang melompat.
- **Pemicu tinjau ulang:** Beralih ke **Alternatif B** apabila di masa depan sistem berjalan *multi-writer* secara konkuren di banyak node terdistribusi dengan koneksi putus berjam-jam sehingga penahanan urutan ketat menimbulkan *head-of-line blocking*.

#### 6. Konsekuensi & Keterbatasan Jujur
- Setiap paket menandatangani `prevSig || canonicalJson(payload)` (dimulai dari `GENESIS_HASH`). Rantai tetap bersambung mulus bahkan setelah rotasi kunci Ed25519 (uji `B-F4`).
- **Keterbatasan `B-K3` (*Tail Truncation*):** Jika orang dalam menghapus entri **paling akhir** di arsip saja, arsip lokal yang tersisa masih terlihat `BERSIH` karena tidak ada entri sesudahnya yang menunjuk ke entri yang terhapus. Rencana `v1.0`: mencocokkan ujung arsip (`tip`) server dengan ujung yang dicatat secara independen di sisi penerbit / log eksternal (Loki).
- **Keterbatasan Forward Secrecy:** Enkripsi hibrida ke kunci publik X25519 statis milik worker menggunakan kunci sementara di sisi pengirim, sehingga jika kunci privat X25519 statis worker bocor, paket lama ke worker tersebut dapat dibuka (*dicatat eksplisit sesuai materi Minggu 10*).

#### 7. Bukti Uji & Uji Mutasi
- **Suite otomatis:** `B-F1`, `B-F2`, `B-F3`, `B-F8`, `B-F9`, `B-K3` pada [`tests/crypto/fitur-audit-kunci.test.ts`](tests/crypto/fitur-audit-kunci.test.ts).
- **Uji mutasi:**
  - *Mutasi M3:* Menghapus pengecekan `payload.prevSig !== tip` di `receiveAndVerifyBundle()` → uji `B-F2` (replay) dan `B-F3` (melompat) langsung gagal.
  - *Mutasi M4:* Menghapus pemeriksaan `record.prevSig !== expectedPrev` di `auditSignedArchive()` → uji `B-F9` (hapus tengah / tukar urutan) langsung gagal.

---

### Keputusan 3 — Integrasi Runtime Produk (`node:crypto` OpenSSL 3) vs Modul Python Historis (`v0.1`–`v0.2`)

- **Pertanyaan:** Bagaimana memastikan mekanisme kunci publik & manajemen kunci benar-benar terintegrasi ke alur utama aplikasi web Next.js tanpa merusak regresi Tugas 1–2 maupun kontainer `node:22-alpine`?
- **Keputusan:** Implementasi Tugas 3 (`v0.3-Crypto`) dibangun di **`lib/crypto/*`** memakai **`node:crypto` standar Node.js 22 (OpenSSL 3)** yang langsung dipanggil di belakang layar oleh Server Actions menu `Rules` (`app/rules/actions.ts`), Route Handlers (`/api/v1/crypto/*`), seksi Keamanan Kanal khusus `ADMIN` di `/settings`, Prisma PostgreSQL, dan Vitest — tanpa menambah dependensi npm pihak ketiga dan **tanpa fallback algoritma buatan sendiri** (mengatasi catatan fallback manual pada prototipe `crypto/aead_crypto.py`).
- **Kompatibilitas T1–T2:** Modul Python [`crypto/core_crypto.py`](crypto/core_crypto.py) dan [`crypto/aead_crypto.py`](crypto/aead_crypto.py) tetap dipertahankan utuh untuk regresi T1–T2, sementara `lib/crypto/hybrid.ts` juga menyediakan `sealSecretT2Compatible` / `openSecretT2Compatible` dengan parameter identik T1–T2 (PBKDF2-HMAC-SHA256 210.000 iterasi + AES-256-GCM nonce 96-bit + tag 128-bit + AAD) yang terverifikasi pada uji `A-V10`.

---

## Bagian II — Riwayat Keputusan Kriptografi Tugas 2 (`v0.2` — Enkripsi Terautentikasi AEAD)

> *Bagian di bawah ini dipertahankan utuh sebagai dokumentasi historis Milestone `v0.2` (Tugas 2).*

### 1. Matriks Keputusan: Kebutuhan ➔ Mekanisme ➔ Alasan (v0.2)

Berdasarkan analisis ancaman STRIDE (`security/threat-model.md`) dan inventaris aset (`security/asset-inventory.md`), berikut adalah penetapan keputusan kriptografi pada Piloty Comment:

| No | Kebutuhan Perlindungan Data Produk | Mekanisme Kriptografi yang Dipilih | Alasan Pemilihan & Keunggulan Keamanan |
| :-: | :--- | :--- | :--- |
| **1** | **Kerahasiaan & Integritas Kredensial YouTube API / OAuth Token Publisher (`DA-02` / `DA-04`)**<br>Token API mengendalikan akses kanal YouTube. Jika database bocor, token tidak boleh terbuka (*confidentiality*). Token juga tidak boleh dapat dimodifikasi tanpa terdeteksi (*integrity*). | **Enkripsi Terautentikasi (AEAD) menggunakan AES-256-GCM** (*Galois/Counter Mode*, NIST SP 800-38D). | Enkripsi simetris murni (seperti AES-CBC atau AES-CTR) tidak memberikan jaminan integritas data dan rentan terhadap manipulasi bit (*bit-flipping attack*) serta serangan *padding oracle* (Vaudenay, 2002). AES-GCM menggabungkan enkripsi CTR dengan autentikasi Galois MAC dalam satu operasi primitif yang cepat, terstandarisasi, dan terbukti aman terhadap serangan *Chosen-Ciphertext Attack* (IND-CCA2). |
| **2** | **Pencegahan Pemindahan Ciphertext Antar-Akun (*Context Binding*)**<br>Mencegah penyerang menyalin token terenkripsi milik satu kanal YouTube dan memasangnya pada kanal lain di dalam database (*token replay / confusion attack*). | **Associated Additional Data (AAD)** diikatkan pada proses enkripsi AES-GCM menggunakan identitas Publisher (`channel_id` atau `publisher_uuid`). | AAD ikut diotentikasi ke dalam 128-bit authentication tag tanpa dienkripsi. Jika penyerang memindahkan ciphertext ke akun lain, proses dekripsi akan menolak secara otomatis (*fail-closed*) karena AAD tidak cocok, sehingga token tidak dapat disalahgunakan lintas kanal. |
| **3** | **Pembangkitan Kunci dari Kredensial Publisher (Integrasi Komponen T1 ➔ T2)**<br>Kunci enkripsi simetris tidak boleh dibuat dari fungsi hash cepat (seperti SHA-256 biasa) karena rentan *dictionary attack*. Kunci harus diturunkan dari master secret milik publisher. | **Key Derivation Function (KDF) PBKDF2-HMAC-SHA256** dari Tugas 1 (`crypto/core_crypto.py`), dengan parameter 210.000 iterasi dan *salt* 16 byte unik CSPRNG. | Menerapkan pola integrasi **Kunci Mengalir (*Key Flows*)** sesuai materi kuliah Minggu 06. Modul T2 (`aead_crypto.py`) mengimpor dan memanggil KDF T1 (`core_crypto.py`) untuk menurunkan kunci 256-bit (32 byte). Kunci diturunkan secara dinamis saat dibutuhkan tanpa menyimpan kunci simetris mentah di disk. |
| **4** | **Pencegahan Bencana Nonce-Reuse (*The Forbidden Attack*)**<br>Pengulangan nilai nonce pada AES-GCM dengan kunci yang sama berakibat fatal: kunci autentikasi Galois dapat bocor dan kerahasiaan berubah menjadi *two-time pad*. | **Pembangkitan Nonce 96-bit (12 byte) Segar menggunakan CSPRNG** (`secrets.token_bytes(12)`) pada setiap kali fungsi enkripsi dijalankan. | NIST SP 800-38D merekomendasikan panjang nonce 96 bit untuk AES-GCM. Pembangkitan acak dengan CSPRNG memastikan probabilitas tabrakan nonce dapat diabaikan hingga miliaran enkripsi per kunci. |
| **5** | **Penyimpanan Kunci di Luar Repositori**<br>Kunci master atau kata sandi tidak boleh tersimpan dalam *source code* repositori Git. | **Pemuatan via Variabel Lingkungan (`PILOTY_MASTER_KEY`)** dengan *fallback* file profil rahasia berizin terbatas di luar repositori. | Memenuhi Ketentuan Implementasi LMS dan praktik terbaik NIST SP 800-57. Kunci tidak pernah ter-commit ke riwayat git atau tercetak di log aplikasi. |

---

## 2. Parameter Kriptografi Terdokumentasi

Berikut adalah spesifikasi parameter teknis yang diterapkan pada berkas implementasi `crypto/aead_crypto.py`:

* **Algoritma Primitif:** AES-GCM (*Advanced Encryption Standard in Galois/Counter Mode*)
* **Pustaka Kriptografi:** Pustaka terstandarisasi dan terpelihara `cryptography.hazmat.primitives.ciphers.aead.AESGCM` (Python).
* **Panjang Kunci Enkripsi ($K$):** 256 bit (32 byte), diturunkan dari master password melalui PBKDF2-HMAC-SHA256 (210.000 iterasi) atau dibangkitkan via CSPRNG `AESGCM.generate_key(bit_length=256)`.
* **Panjang Nonce / IV ($N$):** 96 bit (12 byte), dibangkitkan segar (*fresh random*) via `secrets.token_bytes(12)`.
* **Panjang Tag Otentikasi ($T$):** 128 bit (16 byte), dihitung secara otomatis oleh GMAC pada akhir ciphertext.
* **Associated Additional Data (AAD):** String kanonis identitas kanal/publisher (misal: `channel:UC_danu_piloty_2026`) yang dinormalkan ke byte UTF-8.
* **Representasi Serialisasi Data:**
  $$\text{Payload} = \text{base64}(\text{salt}_{16\text{B}} \parallel \text{nonce}_{12\text{B}} \parallel \text{ciphertext} \parallel \text{tag}_{16\text{B}})$$
  Format ini memastikan seluruh elemen yang dibutuhkan untuk verifikasi dan dekripsi tersimpan secara portabel dan aman.

---

## 3. Penanganan Masukan dan Prinsip Gagal Tertutup (*Fail-Closed*)

Sesuai materi kuliah Minggu 06 Bagian B (*Penanganan Masukan & Batas Kepercayaan*):
1. **Validasi Allowlist:** Masukan plaintext dan AAD diperiksa tipe datanya (`str` atau `bytes`) dan dinormalkan menggunakan UTF-8. Input yang kosong atau bertipe salah ditolak sebelum menyentuh fungsi kriptografi.
2. **Prinsip Gagal Tertutup (*Fail-Closed*):**
   * Jika ciphertext dimodifikasi sekecil 1 bit pun, dekripsi langsung melempar galat `AuthenticationError` (membungkus `InvalidTag`).
   * Jika tag dimodifikasi atau kunci yang dimasukkan salah, operasi dekripsi dibatalkan dan mengembalikan pesan kesalahan umum tanpa membocorkan informasi *plaintext* atau kunci.
   * Ragu atau terjadi anomali integritas berarti **TOLAK**.

---

## 4. Hubungan Komponen Lanjutan (T1 ➔ T2)

Alur integrasi komponen di dalam repositori:

```text
[Input: Master Password & Data Sensitif]
                  │
                  ▼
┌────────────────────────────────────────────────────────┐
│ KOMPONEN T1 (v0.1) — crypto/core_crypto.py             │
│ • Fungsi: KDF PBKDF2-HMAC-SHA256 (210.000 iterasi)     │
│ • Sumber Salt: CSPRNG 16 byte                          │
└────────────────────────────────────────────────────────┘
                  │
                  │ (Kunci 32 byte mengalir)
                  ▼
┌────────────────────────────────────────────────────────┐
│ KOMPONEN T2 (v0.2) — crypto/aead_crypto.py             │
│ • Mengimpor AuthCrypto dari core_crypto.py             │
│ • Enkripsi Terautentikasi: AES-256-GCM                 │
│ • Nonce Unik: 12 byte CSPRNG (secrets.token_bytes)     │
│ • Context Binding: Associated Data (AAD = channel_id)  │
└────────────────────────────────────────────────────────┘
                  │
                  ▼
[Keluaran: Payload Terautentikasi (Salt + Nonce + Ciphertext + Tag)]
```

Uji yang melintasi sambungan (`crypto/test_aead_crypto.py`):
Jika sambungan ke KDF T1 diubah (misalnya iterasi atau algoritma tidak sesuai), kunci yang dihasilkan akan berbeda, sehingga verifikasi tag pada T2 akan gagal dan melempar `AuthenticationError`.
* ![AEAD](../Project_PemWeb_Kriptografi_Keamanan/docs/image/testing/uji_AEAD_encrypt.png)
