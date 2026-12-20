#!/usr/bin/env bash
# security/detection/simulate-admin-403.sh
# Simulasi DET-04 (Akses Tidak Sah Berulang ke Rute Admin) + Uji Benign
# HANYA untuk produk Piloty Comment milik sendiri di lingkungan lab (piloty.test)
set -euo pipefail

BASE="${BASE:-https://piloty.test}"
CACERT="${CACERT:-root.crt}"
MOD_EMAIL="${MOD_EMAIL:-moderator-a@piloty.test}"
MOD_PASSWORD="${MOD_PASSWORD:-DemoPassword123!}"
MODE="${1:-attack}"
COOKIE_JAR="$(mktemp)"
trap 'rm -f "${COOKIE_JAR}"' EXIT

CURL_TLS=(--resolve "piloty.test:443:192.168.204.128")
if [ -f "${CACERT}" ]; then
  CURL_TLS+=(--cacert "${CACERT}")
else
  CURL_TLS+=(-k)
fi

echo "[AUTH] Login sebagai akun uji MODERATOR (${MOD_EMAIL})..."
login_code=$(curl -s -o /dev/null -w "%{http_code}" "${CURL_TLS[@]}" \
  -c "${COOKIE_JAR}" \
  -H "Content-Type: application/json" -H "Origin: ${BASE}" \
  -d "{\"email\":\"${MOD_EMAIL}\",\"password\":\"${MOD_PASSWORD}\"}" \
  "${BASE}/api/auth/sign-in/email")
echo "  Login status -> HTTP ${login_code}"

if [ "${MODE}" = "benign" ]; then
  echo "[BENIGN] 1 kali salah akses ke /api/v1/users oleh MODERATOR (harapan: TIDAK Firing)..."
  code=$(curl -s -o /dev/null -w "%{http_code}" "${CURL_TLS[@]}" -b "${COOKIE_JAR}" "${BASE}/api/v1/users")
  echo "  GET /api/v1/users -> HTTP ${code}"
  exit 0
fi

echo "[ATTACK] 6 percobaan akses rute administratif oleh MODERATOR..."
for i in $(seq 1 6); do
  code=$(curl -s -o /dev/null -w "%{http_code}" "${CURL_TLS[@]}" -b "${COOKIE_JAR}" "${BASE}/api/v1/users")
  echo "  Percobaan #${i} GET /api/v1/users -> HTTP ${code}"
  sleep 1
done
echo "[DONE] Simulasi DET-04 selesai. Periksa log access.forbidden di Loki dan alert Grafana."
