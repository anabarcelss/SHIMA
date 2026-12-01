#!/usr/bin/env bash
set -euo pipefail

# Ressincroniza a senha do usuário root no volume existente mysql-data com MYSQL_ROOT_PASSWORD do .env
# sem destruir volumes (preserva o banco de dados e a sessão do WhatsApp em wwebjs_auth).

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
    cat <<'EOF'
Uso: npm run db:sync-root (ou bash ./scripts/sync-mysql-root.sh)

Ressincroniza a senha do usuário 'root'@'localhost' e 'root'@'%' dentro do volume
mysql-data existente usando o valor atual de MYSQL_ROOT_PASSWORD/PASSWORD/DB_PASS do .env.

Importante:
  - NÃO apaga volumes (preserva mysql-data e a sessão do WhatsApp em wwebjs_auth).
  - Para apenas os serviços mysql, api e bot durante a ressincronização offline (--skip-networking).
  - Ao final, sobe a stack com "docker compose up -d", executando o migrate automaticamente.
EOF
    exit 0
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/backup-common.sh
source "${SCRIPT_DIR}/backup-common.sh"

ENV_FILE="${SHIMA_PROJECT_ROOT}/.env"
if [ -f "$ENV_FILE" ] && [ -w "$ENV_FILE" ]; then
    sed -i 's/\r$//' "$ENV_FILE"
fi

load_shima_env "$ENV_FILE"

TARGET_ROOT_PASS="${MYSQL_ROOT_PASSWORD:-${PASSWORD:-${DB_PASS:-}}}"
if [ -z "$TARGET_ROOT_PASS" ]; then
    echo "[Sync-Root] Erro: MYSQL_ROOT_PASSWORD (ou PASSWORD/DB_PASS) não definida no .env." >&2
    exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
    echo "[Sync-Root] Erro: comando 'docker' não encontrado." >&2
    exit 1
fi

cd "$SHIMA_PROJECT_ROOT"

echo "[Sync-Root] Parando mysql, api e bot (preservando todos os volumes)..."
docker compose stop mysql api bot

echo "[Sync-Root] Ressincronizando credenciais do root em modo isolado (--skip-grant-tables --skip-networking)..."
docker compose run --rm --no-deps --entrypoint /bin/bash mysql -ec '
  mysqld --user=mysql --skip-grant-tables --skip-networking --socket=/tmp/mysql_recover.sock &
  pid="$!"
  for i in $(seq 1 30); do
    mysqladmin --socket=/tmp/mysql_recover.sock ping --silent && break
    sleep 1
  done
  ESCAPED_PASS=$(printf "%s" "$MYSQL_ROOT_PASSWORD" | sed "s/'\''/'\'''\''/g")
  mysql --socket=/tmp/mysql_recover.sock -u root <<EOSQL
FLUSH PRIVILEGES;
CREATE USER IF NOT EXISTS '\''root'\''@'\''localhost'\'' IDENTIFIED BY '\''${ESCAPED_PASS}'\'';
ALTER USER '\''root'\''@'\''localhost'\'' IDENTIFIED BY '\''${ESCAPED_PASS}'\'';
CREATE USER IF NOT EXISTS '\''root'\''@'\''%'\'' IDENTIFIED BY '\''${ESCAPED_PASS}'\'';
ALTER USER '\''root'\''@'\''%'\'' IDENTIFIED BY '\''${ESCAPED_PASS}'\'';
GRANT ALL PRIVILEGES ON *.* TO '\''root'\''@'\''%'\'' WITH GRANT OPTION;
FLUSH PRIVILEGES;
EOSQL
  kill "$pid"
  wait "$pid" || true
'

echo "[Sync-Root] Subindo stack Docker (migrate ressincronizará shima_app automaticamente)..."
docker compose up -d

echo "[Sync-Root] Concluído. Verifique com: docker compose ps -a && docker compose logs --tail=30 migrate"
