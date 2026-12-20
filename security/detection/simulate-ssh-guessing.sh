#!/usr/bin/env bash
# security/detection/simulate-ssh-guessing.sh
# Simulasi DET-02 (Password Guessing / Brute Force SSH)
# HANYA untuk VM Lab milik sendiri (192.168.204.128) memakai akun uji tidak valid
set -euo pipefail

TARGET_IP="${TARGET_IP:-192.168.204.128}"
COUNT="${COUNT:-14}"

echo "[ATTACK] Mengirim ${COUNT} percobaan autentikasi SSH gagal ke ${TARGET_IP}..."
for i in $(seq 1 "${COUNT}"); do
  ssh -o BatchMode=yes \
      -o PubkeyAuthentication=no \
      -o PreferredAuthentications=password \
      -o ConnectTimeout=3 \
      -o StrictHostKeyChecking=no \
      -o UserKnownHostsFile=/dev/null \
      "uji_invalid_${i}@${TARGET_IP}" "exit" 2>/dev/null || true
  echo "  Percobaan SSH #${i} (user uji_invalid_${i}) -> ditolak"
  sleep 1
done
echo "[DONE] Simulasi DET-02 selesai. Periksa log sshd di Loki dan alert Grafana."
