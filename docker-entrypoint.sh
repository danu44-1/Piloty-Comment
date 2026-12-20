#!/bin/sh
# docker-entrypoint.sh
# Membaca Docker Compose secrets dari /run/secrets/* tanpa mengekspos nilai di compose.yaml atau .env
# Rujukan: Pekan 10 KKS (Secrets Management) & Mitigasi T-07
set -eu

if [ -f /run/secrets/database_url ]; then
  DATABASE_URL="$(tr -d '\r\n' < /run/secrets/database_url)"
  export DATABASE_URL
fi

if [ -f /run/secrets/better_auth_secret ]; then
  BETTER_AUTH_SECRET="$(tr -d '\r\n' < /run/secrets/better_auth_secret)"
  export BETTER_AUTH_SECRET
fi

exec "$@"
