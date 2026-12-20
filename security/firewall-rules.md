# Kebijakan Firewall, Segmentasi Jaringan, & TLS — Piloty Comment

**Versi Rilis:** `sec-0.3`  
**Tanggal:** 2026-12-20  
**Lingkungan Uji:** VM Ubuntu Server 26.04 LTS (`pilotycom`, NAT `ens33` `192.168.74.130/24`, Host-Only `ens37` `192.168.204.128/24`)  
**Prinsip Desain:** *Default Deny* (*Fail-Safe Defaults*), *Least Privilege*, Segmentasi Zona 3-Lapis, *Defense-in-Depth*  
**Risiko Terkait:** `T-01`, `T-02`, `T-03`, `T-04`, `T-06`

---

## 1. Kebijakan Firewall Host (`ufw`)

Host VM menjalankan *stateful host firewall* `ufw` dengan kebijakan bawaan **tolak seluruh trafik masuk** (*default deny incoming*), izinkan trafik keluar (*default allow outgoing*), dan logging aktif (`medium`) ke `systemd-journald` untuk keperluan deteksi pemindaian port (`DET-03`).

### Tabel *Allow List* Layanan & Port

| Layanan | Port / Proto | Sumber yang Diizinkan | Mekanisme Pembatasan | Alasan Operasional & Pemilik | Risiko Terkait |
| :--- | :---: | :--- | :--- | :--- | :---: |
| **HTTPS (Reverse Proxy Caddy)** | `443/tcp` | Pengguna (Host-Only / publik via proxy) | Diterbitkan khusus oleh kontainer `piloty-proxy` (jaringan `frontend`) | Layanan utama aplikasi web Piloty Comment dengan TLS 1.2/1.3 & HSTS | `T-01`, `T-04` |
| **HTTP Redirect (Caddy)** | `80/tcp` | Pengguna | Diterbitkan khusus oleh `piloty-proxy` — hanya melakukan redirect `308` ke HTTPS | Mengalihkan permintaan HTTP polos ke HTTPS secara otomatis | `T-04` |
| **SSH Administrasi** | `22/tcp` | **Hanya subnet Host-Only `192.168.204.0/24`** | `ufw allow from 192.168.204.0/24 to any port 22 proto tcp` + OpenSSH key-only (`00-hardening.conf`) | Jalur manajemen server terbatas bagi Pengelola Teknis; menutup brute force dari jaringan luar | `T-02`, `T-03` |
| **Grafana Dashboard (Monitoring)** | `3001/tcp` | **Hanya antarmuka Host-Only `192.168.204.128`** | Docker bind spesifik `192.168.204.128:3001:3000` + autentikasi admin | Pemantauan log terpusat Loki & alerting (`DET-01`–`DET-04`) bagi pengelola | `T-05` |
| **Next.js Application (`piloty-app`)** | `3000/tcp` | **Tidak ada dari luar** (hanya `piloty-proxy` via `frontend`) | **Tanpa `ports:`** di `compose.yaml` | Mencegah bypass reverse proxy, TLS, dan HSTS | `T-01`, `T-03`, `T-04` |
| **PostgreSQL (`piloty-db`)** | `5432/tcp` | **Tidak ada dari luar** (hanya `piloty-app` via `backend`) | **Tanpa `ports:`** & jaringan `backend` diset **`internal: true`** | Memutus eksposur basis data dari luar dan dari kontainer `proxy` | `T-06` |
| **Grafana Loki (`piloty-loki`)** | `3100/tcp` | **Tidak ada dari luar** (hanya `alloy` & `grafana` via `monitoring`) | **Tanpa `ports:`** di `compose.yaml` | Melindungi penyimpanan log audit dari manipulasi/pembacaan eksternal | `T-05` |
| **Seluruh Port Lainnya** | `*` | **Ditolak (*Default Deny*)** | `ufw default deny incoming` | *Fail-safe defaults*; percobaan akses ke port tertutup tercatat `[UFW BLOCK]` untuk `DET-03` | `T-04`, `T-06` |

### Catatan Jebakan Docker vs `ufw` & Trafik Keluar (*Outbound*)
1. **Docker Bypass `ufw`:** Sebagaimana dibahas pada Pekan 9, port yang dipublikasikan oleh Docker (`ports:`) melewati aturan *input* `ufw` melalui manipulasi `iptables/nftables`. Oleh karena itu, layanan internal (`app`, `db`, `loki`) **sama sekali tidak memiliki direktif `ports:`** pada [`compose.yaml`](../compose.yaml), sementara Grafana diikat secara eksplisit ke IP manajemen Host-Only (`192.168.204.128:3001:3000`), dan hasilnya dibuktikan lewat pemindaian `nmap` serta uji negatif `nc` dari luar VM (laptop).
2. **Trafik Keluar (*Outbound*):** Jaringan `backend` (`db`) memiliki **`internal: true`** sehingga kontainer basis data tidak memiliki rute ke internet sama sekali (memutus potensi eksfiltrasi langsung dari DB, ATT&CK `T1567.002`). Kontainer `app` membutuhkan akses keluar HTTPS ke `https://www.youtube.com/oembed` untuk mengambil metadata video YouTube sehingga tetap berada di `frontend` (outbound aktif). Pembatasan *egress allowlist* tingkat host dicatat sebagai *residual risk* pada `risk-register.md`.

---

## 2. Arsitektur Segmentasi Jaringan Docker Compose

```text
[Laptop / Klien]
   │  HTTPS :443 / HTTP :80 (piloty.test)        SSH :22 & Grafana :3001 (hanya Host-Only 192.168.204.0/24)
   ▼
┌─────────────────────────────────┐
│ Zona Publik (network: frontend) │
│   piloty-proxy (Caddy 2.9 TLS)  │
└──────────────┬──────────────────┘
               │ HTTP internal :3000
               ▼
┌─────────────────────────────────┐
│ Zona Aplikasi (frontend+backend)│
│   piloty-app (Next.js non-root) │  ──(tanpa ports: ke host)
└──────────────┬──────────────────┘
               │ PostgreSQL :5432 (app_runtime)
               ▼
┌─────────────────────────────────┐
│ Zona Data (backend, internal)   │  ──(internal: true, tanpa internet & tanpa ports:)
│   piloty-db (PostgreSQL 17)     │
└─────────────────────────────────┘

┌───────────────────────────────────────────────────────────┐
│ Zona Pemantauan (network: monitoring)                     │
│   journald (ro) ──▶ piloty-alloy ──▶ piloty-loki :3100    │
│                                           ▲               │
│                             piloty-grafana (Host-Only)    │
└───────────────────────────────────────────────────────────┘
```

- Kontainer `piloty-proxy` **tidak terhubung** ke jaringan `backend`, sehingga meskipun reverse proxy berhasil dikompromi, penyerang tidak dapat langsung menjangkau PostgreSQL `piloty-db`.
- Kontainer `piloty-db` berada pada jaringan `backend` dengan `internal: true` sehingga tidak memiliki jalur komunikasi ke luar internet.

---

## 3. Konfigurasi TLS 1.2/1.3 & HSTS (`Caddyfile`)

Reverse proxy [`Caddyfile`](../Caddyfile) menerapkan:
- `tls internal`: menerbitkan sertifikat dari CA lokal Caddy untuk domain lab `piloty.test` (RFC 6761) dengan protokol **hanya TLS 1.2 dan TLS 1.3** (SSL 3.0, TLS 1.0, TLS 1.1 ditolak sesuai RFC 8996).
- `Strict-Transport-Security "max-age=63072000; includeSubDomains"`: memaksa browser memakai HTTPS selama 2 tahun setelah kunjungan pertama untuk mencegah *TLS stripping*.
- Pengalihan otomatis HTTP (`:80`) → HTTPS (`:443`) oleh Caddy, serta penghapusan header `-Server` untuk mengurangi *fingerprinting*.

---

## 4. Perintah Konfigurasi & Verifikasi

```bash
# Konfigurasi ufw di VM (192.168.204.128)
sudo ufw allow from 192.168.204.0/24 to any port 22 proto tcp
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw logging medium
sudo ufw --force enable
sudo ufw status verbose
```

Hasil keluaran verifikasi penuh (sebelum, sesudah, uji negatif port `3000` & `5432`, serta pemeriksaan TLS/HSTS) terdokumentasi di:
- [`security/scan-before.txt`](./scan-before.txt)
- [`security/scan-after.txt`](./scan-after.txt)
- [`security/tls-check.txt`](./tls-check.txt)
