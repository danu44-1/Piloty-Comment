#!/usr/bin/env bash
# security/detection/simulate-port-scan.sh
# Simulasi DET-03 (Port Scanning pada VM Lab)
# HANYA untuk VM Lab milik sendiri (192.168.204.128)
set -euo pipefail

TARGET_IP="${TARGET_IP:-192.168.204.128}"

echo "[ATTACK] Menjalankan pemindaian 40 port tertutup ke ${TARGET_IP} untuk memicu UFW BLOCK..."
nmap -sT -Pn -p 2001-2040 --max-retries 0 --host-timeout 15s "${TARGET_IP}"
echo "[DONE] Simulasi DET-03 selesai. Periksa log kernel UFW BLOCK di Loki dan alert Grafana."
