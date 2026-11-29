#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/backup-common.sh
source "${SCRIPT_DIR}/backup-common.sh"

resolve_mysql_connection
SOURCE_DB="$SHIMA_SOURCE_DB"
validate_mysql_identifier "$SOURCE_DB"

TMP_BACKUP_DIR="$(mktemp -d)"
TMP_DB="shima_restore_verify_$$"
validate_mysql_identifier "$TMP_DB"

cleanup() {
    local exit_code=$?
    rm -rf "$TMP_BACKUP_DIR"
    printf "DROP DATABASE IF EXISTS \`%s\`;\n" "$TMP_DB" | run_mysql_stdin >/dev/null 2>&1 || true
    exit "$exit_code"
}
trap cleanup EXIT

echo "[Verify] Executando backup temporário de '${SOURCE_DB}'..."
BACKUP_OUTPUT="$(BACKUP_DIR="$TMP_BACKUP_DIR" BACKUP_S3_BUCKET="" BACKUP_RCLONE_DEST="" bash "${SCRIPT_DIR}/backup-mysql.sh")"
BACKUP_FILE="$(printf '%s\n' "$BACKUP_OUTPUT" | awk -F= '/^BACKUP_FILE=/{print substr($0, 13)}' | tail -n 1)"

if [ -z "$BACKUP_FILE" ] || [ ! -f "$BACKUP_FILE" ]; then
    echo "[Verify] Erro: falha ao localizar arquivo de backup gerado." >&2
    exit 1
fi

echo "[Verify] Restaurando backup em banco isolado '${TMP_DB}'..."
bash "${SCRIPT_DIR}/restore-mysql.sh" "$BACKUP_FILE" --target-db "$TMP_DB" --create-db

TABLES=(SequelizeMeta customers addresses menu_items units orders order_items)
for tbl in "${TABLES[@]}"; do
    src_count="$(run_mysql_scalar "$SOURCE_DB" "SELECT COUNT(*) FROM \`${tbl}\`;")"
    dst_count="$(run_mysql_scalar "$TMP_DB" "SELECT COUNT(*) FROM \`${tbl}\`;")"

    if [ "$src_count" != "$dst_count" ]; then
        echo "[Verify] FALHA: divergência na tabela '${tbl}' (origem=${src_count}, restaurado=${dst_count})." >&2
        exit 1
    fi

    if [ "$tbl" = "SequelizeMeta" ] && [ "${dst_count:-0}" -le 0 ]; then
        echo "[Verify] FALHA: SequelizeMeta vazia após restauração." >&2
        exit 1
    fi

    echo "[Verify] OK tabela '${tbl}': ${dst_count} registro(s)."
done

echo "[Verify] Integridade de backup e restauração confirmada com sucesso."
