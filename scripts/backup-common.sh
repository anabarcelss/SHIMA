#!/usr/bin/env bash
# Funções compartilhadas de ambiente e conexão MySQL para scripts de backup/restore.

SHIMA_PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Carrega chaves específicas do .env sem usar `source` e sem sobrescrever variáveis já definidas.
load_shima_env() {
    local env_file="${1:-${SHIMA_PROJECT_ROOT}/.env}"
    [ -f "$env_file" ] || return 0

    local allowed_keys="MYSQL_ROOT_PASSWORD PASSWORD DB_PASS DB_USER USERDB DB_NAME DATABASE DB_NAME_PROD DB_HOST HOST DB_PORT BACKUP_DIR BACKUP_RETENTION_DAYS BACKUP_S3_BUCKET BACKUP_S3_ENDPOINT BACKUP_RCLONE_DEST MYSQL_CONTAINER"
    local line key val

    while IFS= read -r line || [ -n "$line" ]; do
        line="${line%$'\r'}"
        case "$line" in
            ""|\#*) continue ;;
        esac

        if [[ "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
            key="${BASH_REMATCH[1]}"
            val="${BASH_REMATCH[2]}"

            case " $allowed_keys " in
                *" $key "*) ;;
                *) continue ;;
            esac

            # Remove aspas externas simples ou duplas apenas se fecharem o valor inteiro
            if [[ "$val" =~ ^\"(.*)\"$ ]]; then
                val="${BASH_REMATCH[1]}"
            elif [[ "$val" =~ ^\'(.*)\'$ ]]; then
                val="${BASH_REMATCH[1]}"
            fi

            if [ -z "${!key:-}" ]; then
                export "$key=$val"
            fi
        fi
    done < "$env_file"
}

is_mysql_container_running() {
    local container="${MYSQL_CONTAINER:-mysql-container}"
    if [ "${BACKUP_FORCE_LOCAL:-false}" = "true" ]; then
        return 1
    fi
    if ! command -v docker >/dev/null 2>&1; then
        return 1
    fi
    MSYS_NO_PATHCONV=1 docker ps --filter "name=^/${container}$" --filter "status=running" --format '{{.Names}}' 2>/dev/null | tr -d '\r' | grep -qx "$container"
}

resolve_mysql_connection() {
    load_shima_env

    SHIMA_MYSQL_CONTAINER="${MYSQL_CONTAINER:-mysql-container}"
    SHIMA_SOURCE_DB="${BACKUP_DB:-${DB_NAME:-${DATABASE:-shima_database}}}"
    SHIMA_DB_PASS="${MYSQL_ROOT_PASSWORD:-${PASSWORD:-${DB_PASS:-}}}"

    if [ -z "$SHIMA_DB_PASS" ]; then
        echo "Erro: senha do MySQL não encontrada em MYSQL_ROOT_PASSWORD/PASSWORD/DB_PASS." >&2
        return 1
    fi

    if is_mysql_container_running; then
        SHIMA_MYSQL_MODE="docker"
        SHIMA_DB_USER="root"
        SHIMA_DB_HOST="127.0.0.1"
        SHIMA_DB_PORT="3306"
    else
        SHIMA_MYSQL_MODE="local"
        SHIMA_DB_USER="${MYSQL_DUMP_USER:-${DB_USER:-${USERDB:-root}}}"
        SHIMA_DB_HOST="${DB_HOST:-${HOST:-127.0.0.1}}"
        SHIMA_DB_PORT="${DB_PORT:-3306}"
    fi
}

validate_mysql_identifier() {
    local identifier="$1"
    if [[ ! "$identifier" =~ ^[A-Za-z0-9_]+$ ]]; then
        echo "Erro: identificador de banco inválido: '$identifier'." >&2
        return 1
    fi
}

run_mysqldump_stdout() {
    local db_name="$1"
    validate_mysql_identifier "$db_name"

    local dump_opts=(--single-transaction --quick --routines --triggers --events --no-tablespaces --default-character-set=utf8mb4)

    if [ "$SHIMA_MYSQL_MODE" = "docker" ]; then
        if MSYS_NO_PATHCONV=1 docker exec "$SHIMA_MYSQL_CONTAINER" mysqldump --help 2>/dev/null | grep -q -- '--set-gtid-purged'; then
            dump_opts+=(--set-gtid-purged=OFF)
        fi
        MSYS_NO_PATHCONV=1 docker exec -e "MYSQL_PWD=${SHIMA_DB_PASS}" "$SHIMA_MYSQL_CONTAINER" \
            mysqldump -h "$SHIMA_DB_HOST" -P "$SHIMA_DB_PORT" -u "$SHIMA_DB_USER" \
            "${dump_opts[@]}" "$db_name"
    else
        if ! command -v mysqldump >/dev/null 2>&1; then
            echo "Erro: mysqldump não encontrado e container '${SHIMA_MYSQL_CONTAINER}' não está ativo." >&2
            return 1
        fi
        if mysqldump --help 2>/dev/null | grep -q -- '--set-gtid-purged'; then
            dump_opts+=(--set-gtid-purged=OFF)
        fi
        MYSQL_PWD="$SHIMA_DB_PASS" mysqldump \
            -h "$SHIMA_DB_HOST" -P "$SHIMA_DB_PORT" -u "$SHIMA_DB_USER" \
            "${dump_opts[@]}" "$db_name"
    fi
}

run_mysql_stdin() {
    local db_name="${1:-}"
    local extra_args=(-h "$SHIMA_DB_HOST" -P "$SHIMA_DB_PORT" -u "$SHIMA_DB_USER" --default-character-set=utf8mb4)

    if [ -n "$db_name" ]; then
        validate_mysql_identifier "$db_name"
        extra_args+=("$db_name")
    fi

    if [ "$SHIMA_MYSQL_MODE" = "docker" ]; then
        MSYS_NO_PATHCONV=1 docker exec -i -e "MYSQL_PWD=${SHIMA_DB_PASS}" "$SHIMA_MYSQL_CONTAINER" mysql "${extra_args[@]}"
    else
        if ! command -v mysql >/dev/null 2>&1; then
            echo "Erro: cliente mysql não encontrado e container '${SHIMA_MYSQL_CONTAINER}' não está ativo." >&2
            return 1
        fi
        MYSQL_PWD="$SHIMA_DB_PASS" mysql "${extra_args[@]}"
    fi
}

run_mysql_scalar() {
    local db_name="$1"
    local query="$2"
    validate_mysql_identifier "$db_name"

    if [ "$SHIMA_MYSQL_MODE" = "docker" ]; then
        MSYS_NO_PATHCONV=1 docker exec -e "MYSQL_PWD=${SHIMA_DB_PASS}" "$SHIMA_MYSQL_CONTAINER" \
            mysql -h "$SHIMA_DB_HOST" -P "$SHIMA_DB_PORT" -u "$SHIMA_DB_USER" -Nse "$query" "$db_name" | tr -d '\r'
    else
        MYSQL_PWD="$SHIMA_DB_PASS" mysql -h "$SHIMA_DB_HOST" -P "$SHIMA_DB_PORT" -u "$SHIMA_DB_USER" -Nse "$query" "$db_name" | tr -d '\r'
    fi
}
