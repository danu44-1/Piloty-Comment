#!/usr/bin/env bash
# security/detection/simulate-app-guessing.sh
# Simulasi DET-01 (Password Guessing Login Aplikasi) + Uji Benign
# HANYA untuk produk Piloty Comment milik sendiri di lingkungan lab (piloty.test)
set -euo pipefail

BASE="${BASE:-https://piloty.test}"
CACERT="${CACERT:-root.crt}"
TEST_EMAIL="${TEST_EMAIL:-moderator-a@piloty.test}"
VALID_PASSWORD="${VALID_PASSWORD:-DemoPassword123!}"
MODE="${1:-attack}"

CURL_TLS=(--resolve "piloty.test:443:192.168.204.128")
if [ -f "${CACERT}" ]; then
  CURL_TLS+=(--cacert "${CACERT}")
else
  CURL_TLS+=(-k)
fi

if [ "${MODE}" = "benign" ]; then
  echo "[BENIGN] Mengirim 3 percobaan login salah lalu 1 login sah untuk ${TEST_EMAIL}..."
  for i in 1 2 3; do
    code=$(curl -s -o /dev/null -w "%{http_code}" "${CURL_TLS[@]}" \
      -H "Content-Type: application/json" -H "Origin: ${BASE}" \
      -d "{\"email\":\"${TEST_EMAIL}\",\"password\":\"SalahKetik${i}!\"}" \
      "${BASE}/api/auth/sign-in/email")
    echo "  Percobaan salah #${i} -> HTTP ${code}"
    sleep 4
  done
  code=$(curl -s -o /dev/null -w "%{http_code}" "${CURL_TLS[@]}" \
    -H "Content-Type: application/json" -H "Origin: ${BASE}" \
    -d "{\"email\":\"${TEST_EMAIL}\",\"password\":\"${VALID_PASSWORD}\"}" \
    "${BASE}/api/auth/sign-in/email")
  echo "  Login sah -> HTTP ${code} (Harapan: alert DET-01 TIDAK Firing)"
  exit 0
fi

echo "[ATTACK] Mengirim 15 percobaan password guessing ke ${BASE}/api/auth/sign-in/email..."
for i in $(seq 1 15); do
  code=$(curl -s -o /dev/null -w "%{http_code}" "${CURL_TLS[@]}" \
    -H "Content-Type: application/json" -H "Origin: ${BASE}" \
    -d "{\"email\":\"${TEST_EMAIL}\",\"password\":\"TebakSandiSalah${i}!\"}" \
    "${BASE}/api/auth/sign-in/email")
  echo "  Percobaan #${i} -> HTTP ${code}"
  sleep 1
done
echo "[DONE] Simulasi DET-01 selesai. Periksa Grafana Alerting (harapan: Pending -> Firing)."
