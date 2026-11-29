#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/backup-common.sh
source "${SCRIPT_DIR}/backup-common.sh"

usage() {
    cat <<'EOF'
Uso: ./scripts/restore-mysql.sh <arquivo.sql.gz> [--target-db <nome_db>] [--create-db]
EOF
}

BACKUP_FILE=""
TARGET_DB=""
CREATE_DB="false"

while [ $# -gt 0 ]; do
    case "$1" in
        -h|--help)
            usage
            exit 0
            ;;
        --target-db)
            if [ $# -lt 2 ]; then
                echo "Erro: --target-db exige o nome do banco." >&2
                exit 1
            fi
            TARGET_DB="$2"
            shift 2
            ;;
        --create-db)
            CREATE_DB="true"
            shift
            ;;
        -*)
            echo "Erro: opção desconhecida '$1'." >&2
            usage >&2
            exit 1
            ;;
        *)
            if [ -n "$BACKUP_FILE" ]; then
                echo "Erro: argumento extra inesperado '$1'." >&2
                exit 1
            fi
            BACKUP_FILE="$1"
            shift
            ;;
    esac
done

if [ -z "$BACKUP_FILE" ]; then
    usage >&2
    exit 1
fi

if [ ! -f "$BACKUP_FILE" ] || [ ! -r "$BACKUP_FILE" ]; then
    echo "[Restore] Erro: arquivo de backup não encontrado ou sem leitura: $BACKUP_FILE" >&2
    exit 1
fi

if [ -f "${BACKUP_FILE}.sha256" ] && command -v sha256sum >/dev/null 2>&1; then
    echo "[Restore] Verificando checksum SHA-256..."
    if ! (cd "$(dirname "$BACKUP_FILE")" && sha256sum -c "$(basename "$BACKUP_FILE").sha256" --status); then
        echo "[Restore] Erro: falha na verificação de integridade SHA-256." >&2
        exit 1
    fi
fi

if ! gzip -t "$BACKUP_FILE"; then
    echo "[Restore] Erro: arquivo gzip corrompido: $BACKUP_FILE" >&2
    exit 1
fi

resolve_mysql_connection
TARGET_DB="${TARGET_DB:-$SHIMA_SOURCE_DB}"
validate_mysql_identifier "$TARGET_DB"

if [ "$CREATE_DB" = "true" ]; then
    echo "[Restore] Garantindo existência do banco '${TARGET_DB}'..."
    printf "CREATE DATABASE IF NOT EXISTS \`%s\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n" "$TARGET_DB" | run_mysql_stdin
fi

echo "[Restore] Restaurando '${BACKUP_FILE}' em '${TARGET_DB}' via modo '${SHIMA_MYSQL_MODE}'..."
gzip -dc "$BACKUP_FILE" | run_mysql_stdin "$TARGET_DB"
echo "[Restore] Restauração concluída com sucesso em '${TARGET_DB}'."
