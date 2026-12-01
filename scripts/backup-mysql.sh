#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/backup-common.sh
source "${SCRIPT_DIR}/backup-common.sh"

resolve_mysql_connection

TARGET_DB="$SHIMA_SOURCE_DB"
validate_mysql_identifier "$TARGET_DB"

EFFECTIVE_BACKUP_DIR="${BACKUP_DIR:-${SHIMA_PROJECT_ROOT}/backups}"
if [[ "$EFFECTIVE_BACKUP_DIR" != /* ]]; then
    EFFECTIVE_BACKUP_DIR="${SHIMA_PROJECT_ROOT}/${EFFECTIVE_BACKUP_DIR#./}"
fi
mkdir -p "$EFFECTIVE_BACKUP_DIR"

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${EFFECTIVE_BACKUP_DIR}/${TARGET_DB}_${TIMESTAMP}.sql.gz"
TMP_FILE="${OUT_FILE}.tmp.$$"

cleanup_tmp() {
    rm -f "$TMP_FILE"
}
trap cleanup_tmp EXIT

echo "[Backup] Iniciando dump consistente do banco '${TARGET_DB}' via modo '${SHIMA_MYSQL_MODE}'..."
run_mysqldump_stdout "$TARGET_DB" | gzip -9 > "$TMP_FILE"

if ! gzip -t "$TMP_FILE"; then
    echo "[Backup] Erro: arquivo comprimido inválido ou corrompido." >&2
    exit 1
fi

HEADER_SAMPLE="$(gzip -dc "$TMP_FILE" 2>/dev/null | head -n 50 || true)"
if [[ "$HEADER_SAMPLE" != *"MySQL dump"* ]]; then
    echo "[Backup] Erro: cabeçalho 'MySQL dump' não encontrado no backup gerado." >&2
    exit 1
fi

mv "$TMP_FILE" "$OUT_FILE"
trap - EXIT

if command -v sha256sum >/dev/null 2>&1; then
    (
        cd "$(dirname "$OUT_FILE")"
        sha256sum "$(basename "$OUT_FILE")" > "$(basename "$OUT_FILE").sha256"
    )
fi

if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
    if ! command -v aws >/dev/null 2>&1; then
        echo "[Backup] Erro: BACKUP_S3_BUCKET definido, mas AWS CLI não está instalado." >&2
        exit 1
    fi
    S3_ARGS=()
    if [ -n "${BACKUP_S3_ENDPOINT:-}" ]; then
        S3_ARGS+=(--endpoint-url "$BACKUP_S3_ENDPOINT")
    fi
    S3_PREFIX="s3://${BACKUP_S3_BUCKET%/}"
    echo "[Backup] Enviando arquivo para ${S3_PREFIX}..."
    aws s3 cp "${S3_ARGS[@]}" "$OUT_FILE" "${S3_PREFIX}/$(basename "$OUT_FILE")"
    if [ -f "${OUT_FILE}.sha256" ]; then
        aws s3 cp "${S3_ARGS[@]}" "${OUT_FILE}.sha256" "${S3_PREFIX}/$(basename "$OUT_FILE").sha256"
    fi
elif [ -n "${BACKUP_RCLONE_DEST:-}" ]; then
    if ! command -v rclone >/dev/null 2>&1; then
        echo "[Backup] Erro: BACKUP_RCLONE_DEST definido, mas rclone não está instalado." >&2
        exit 1
    fi
    echo "[Backup] Enviando arquivo via rclone para ${BACKUP_RCLONE_DEST}..."
    rclone copy "$OUT_FILE" "$BACKUP_RCLONE_DEST"
    if [ -f "${OUT_FILE}.sha256" ]; then
        rclone copy "${OUT_FILE}.sha256" "$BACKUP_RCLONE_DEST"
    fi
fi

RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
if [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && [ "$RETENTION_DAYS" -gt 0 ]; then
    find "$EFFECTIVE_BACKUP_DIR" -maxdepth 1 -type f \
        \( -name "${TARGET_DB}_*.sql.gz" -o -name "${TARGET_DB}_*.sql.gz.sha256" \) \
        -mtime "+${RETENTION_DAYS}" -delete
fi

echo "[Backup] Concluído com sucesso."
echo "BACKUP_FILE=${OUT_FILE}"
