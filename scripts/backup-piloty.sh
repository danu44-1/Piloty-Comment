#!/usr/bin/env bash
# scripts/backup-piloty.sh (dipasang di /usr/local/bin/backup-piloty pada VM)
# Backup terenkripsi asimetris (age public key) dengan retensi 14 hari
# Rujukan: Pekan 10 KKS (Strategi 3-2-1, UU PDP & PP 33/2026), Mitigasi T-06 & T-09
set -euo pipefail

APP_DIR="${APP_DIR:-/srv/piloty}"
BACKUP_DIR="${BACKUP_DIR:-/srv/backup}"
RECIPIENTS_FILE="${RECIPIENTS_FILE:-/etc/piloty/backup-recipients.txt}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TS="$(date -u +%Y%m%d-%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/piloty-${TS}.dump.age"

trap 'logger -t piloty-backup -p user.err "{\"event\":\"backup.failed\",\"waktu\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"file\":\"${OUT_FILE}\"}"' ERR

mkdir -p "${BACKUP_DIR}"
cd "${APP_DIR}"

docker compose exec -T db pg_dump -U app_owner -Fc piloty \
  | age -R "${RECIPIENTS_FILE}" \
  > "${OUT_FILE}"

chmod 600 "${OUT_FILE}"
sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"

# Hapus arsip backup yang melewati masa retensi (UU PDP prinsip retensi)
find "${BACKUP_DIR}" -name "piloty-*.dump.age*" -mtime "+${RETENTION_DAYS}" -delete

BYTES="$(stat -c%s "${OUT_FILE}")"
logger -t piloty-backup -p user.info "{\"event\":\"backup.success\",\"waktu\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"file\":\"${OUT_FILE}\",\"bytes\":${BYTES}}"
echo "Backup terenkripsi berhasil: ${OUT_FILE} (${BYTES} bytes)"
