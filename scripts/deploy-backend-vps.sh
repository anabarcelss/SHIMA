#!/usr/bin/env bash
# Deploy inteligente e seguro do Backend SHIMA na VPS (/opt/SHIMA)
# Preserva .env e volumes Docker (mysql-data, wwebjs_auth, uploads_data, caddy_data)
# Faz backup automático do MySQL antes de novas migrations e rollback automático em falha.

set -euo pipefail

mostrar_ajuda() {
    cat <<'EOF'
Uso: DEPLOY_BRANCH=<backend-dev|backend> [BACKEND_DIR=/opt/SHIMA] bash scripts/deploy-backend-vps.sh

Variáveis suportadas:
  DEPLOY_BRANCH          Obrigatória: apenas 'backend-dev' ou 'backend'
  BACKEND_DIR            Diretório do repositório backend na VPS (padrão: /opt/SHIMA)
  FRONTEND_DIR           Diretório do repositório frontend na VPS (padrão: /opt/Front/SHIMA)
  BACKUP_SCRIPT          Caminho do script de backup MySQL (padrão: <BACKEND_DIR>/scripts/backup-mysql.sh)
  SMOKE_TEST_SCRIPT      Caminho do script de verificação pós-deploy (padrão: <FRONTEND_DIR>/deploy/verificar-vps.sh)
  SKIP_BACKUP            Se 'true', pula backup pré-migration (padrão: false)
  FORCE_REBUILD_BOT      Se 'true', força rebuild/restart do container bot (padrão: false)
  HEALTHCHECK_RETRIES    Tentativas de healthcheck por container (padrão: 45)
  HEALTHCHECK_INTERVAL_SEC Intervalo entre tentativas em segundos (padrão: 2)
  API_LOCAL_HEALTH_URL   Endpoint local de healthcheck da API (padrão: http://127.0.0.1:3000/health)
EOF
}

if [ "${1:-}" = "--help" ] || [ "${1:-}" = "-h" ]; then
    mostrar_ajuda
    exit 0
fi

rollback() {
    if [ "${ROLLBACK_DONE}" = "true" ]; then
        return 0
    fi
    ROLLBACK_DONE=true

    echo "[Rollback] Restaurando código para ${OLD_BRANCH} (${OLD_SHA}) sem remover .env ou volumes..." >&2
    if [ -n "${OLD_BRANCH}" ] && [ "${OLD_BRANCH}" != "HEAD" ]; then
        git checkout -f -B "${OLD_BRANCH}" "${OLD_SHA}" >/dev/null 2>&1 </dev/null || git checkout -f "${OLD_SHA}" >/dev/null 2>&1 </dev/null || true
    else
        git checkout -f "${OLD_SHA}" >/dev/null 2>&1 </dev/null || true
    fi

    if [ "${DEPLOY_TOUCHED_CONTAINERS}" = "true" ]; then
        echo "[Rollback] Subindo novamente a versão estável anterior..." >&2
        if [ "${BOT_CHANGED}" = "true" ]; then
            docker compose up -d --build --no-deps bot >/dev/null 2>&1 </dev/null || true
        fi
        docker compose up -d --build --no-deps api >/dev/null 2>&1 </dev/null || true
        if [ "${CADDY_CHANGED}" = "true" ]; then
            docker compose up -d --no-deps caddy >/dev/null 2>&1 </dev/null || true
            (docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile </dev/null || docker compose restart caddy </dev/null) >/dev/null 2>&1 || true
        fi
    fi
}

falhar_com_rollback() {
    local mensagem="$1"
    echo "[Deploy Backend] ERRO: ${mensagem}" >&2
    rollback
    exit 1
}

aguardar_container_healthy() {
    local nome_container="$1"
    local i=1

    while [ "${i}" -le "${HEALTHCHECK_RETRIES}" ]; do
        local status
        status="$(docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}{{if .State.Running}}healthy{{else}}unhealthy{{end}}{{end}}' "${nome_container}" 2>/dev/null || echo "missing")"
        if [ "${status}" = "healthy" ]; then
            echo "  [OK] Container ${nome_container} está healthy."
            return 0
        fi
        sleep "${HEALTHCHECK_INTERVAL_SEC}"
        i=$((i + 1))
    done

    echo "Container ${nome_container} não ficou healthy dentro do limite (${HEALTHCHECK_RETRIES} tentativas)." >&2
    return 1
}

main() {
    DEPLOY_BRANCH="${DEPLOY_BRANCH:-}"
    case "${DEPLOY_BRANCH}" in
        backend-dev|backend)
            ;;
        *)
            echo "Erro: DEPLOY_BRANCH inválida ou ausente ('${DEPLOY_BRANCH}'). Valores permitidos: backend-dev ou backend." >&2
            exit 1
            ;;
    esac

    if [ -n "${BACKEND_DIR:-}" ]; then
        :
    elif [ -n "${BASH_SOURCE[0]:-}" ]; then
        BACKEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    else
        BACKEND_DIR="/opt/SHIMA"
    fi

    FRONTEND_DIR="${FRONTEND_DIR:-/opt/Front/SHIMA}"
    BACKUP_SCRIPT="${BACKUP_SCRIPT:-${BACKEND_DIR}/scripts/backup-mysql.sh}"
    SMOKE_TEST_SCRIPT="${SMOKE_TEST_SCRIPT:-${FRONTEND_DIR}/deploy/verificar-vps.sh}"
    SKIP_BACKUP="${SKIP_BACKUP:-false}"
    FORCE_REBUILD_BOT="${FORCE_REBUILD_BOT:-false}"
    HEALTHCHECK_RETRIES="${HEALTHCHECK_RETRIES:-45}"
    HEALTHCHECK_INTERVAL_SEC="${HEALTHCHECK_INTERVAL_SEC:-2}"
    API_LOCAL_HEALTH_URL="${API_LOCAL_HEALTH_URL:-http://127.0.0.1:${DOCKER_API_PORT:-3000}/health}"

    if [ ! -d "${BACKEND_DIR}/.git" ] || [ ! -f "${BACKEND_DIR}/docker-compose.yml" ]; then
        echo "Erro: repositório backend ou docker-compose.yml não encontrado em ${BACKEND_DIR}." >&2
        exit 1
    fi

    cd "${BACKEND_DIR}"

    OLD_SHA="$(git rev-parse HEAD)"
    OLD_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
    DEPLOY_TOUCHED_CONTAINERS=false
    MIGRATIONS_CHANGED=false
    BOT_CHANGED=false
    CADDY_CHANGED=false
    ROLLBACK_DONE=false

    echo "[Deploy Backend] Buscando origin/${DEPLOY_BRANCH} em ${BACKEND_DIR}..."
    git fetch --prune origin "${DEPLOY_BRANCH}" </dev/null
    NEW_SHA="$(git rev-parse "origin/${DEPLOY_BRANCH}")"

    CHANGED_FILES="$(git diff --name-only "${OLD_SHA}" "${NEW_SHA}" || true)"

    if printf '%s\n' "${CHANGED_FILES}" | grep -qE '^src/migrations/'; then
        MIGRATIONS_CHANGED=true
    fi

    if [ "${FORCE_REBUILD_BOT}" = "true" ]; then
        BOT_CHANGED=true
    elif printf '%s\n' "${CHANGED_FILES}" | grep -qE '^(Dockerfile\.bot|package\.json|package-lock\.json|docker-compose\.yml|src/botApp\.js|src/botServer\.js|src/cfg/whatsappWeb\.js|src/cfg/botInternalAuth\.js|src/cfg/validateEnv\.js|src/cfg/secretValidation\.js|src/cfg/dbAppAuth\.js|src/config/|src/models/|scripts/bot-entrypoint\.sh)'; then
        BOT_CHANGED=true
    fi

    if printf '%s\n' "${CHANGED_FILES}" | grep -qE '^(Caddyfile|docker-compose\.yml)'; then
        CADDY_CHANGED=true
    fi

    echo "[Deploy Backend] Atualizando working tree para ${DEPLOY_BRANCH} (${NEW_SHA}) preservando .env e volumes..."
    git checkout -f -B "${DEPLOY_BRANCH}" "origin/${DEPLOY_BRANCH}" </dev/null

    if [ "${MIGRATIONS_CHANGED}" = "true" ] && [ "${SKIP_BACKUP}" != "true" ]; then
        echo "[Deploy Backend] Novas migrations detectadas; executando backup pré-migration..."
        if [ ! -f "${BACKUP_SCRIPT}" ]; then
            falhar_com_rollback "Script de backup não encontrado em ${BACKUP_SCRIPT}."
        fi
        if ! bash "${BACKUP_SCRIPT}" </dev/null; then
            falhar_com_rollback "Backup pré-migration falhou; abortando antes de alterar o banco."
        fi
    fi

    echo "[Deploy Backend] Garantindo MySQL ativo e construindo imagens migrate/api..."
    if ! docker compose up -d mysql </dev/null; then
        falhar_com_rollback "Falha ao garantir o serviço mysql."
    fi

    if ! docker compose build migrate api </dev/null; then
        falhar_com_rollback "Falha no build das imagens migrate/api."
    fi

    DEPLOY_TOUCHED_CONTAINERS=true

    echo "[Deploy Backend] Aplicando migrations via container migrate..."
    if ! docker compose run --rm migrate </dev/null; then
        falhar_com_rollback "Falha ao executar migrations (docker compose run --rm migrate)."
    fi

    if [ "${BOT_CHANGED}" = "true" ]; then
        echo "[Deploy Backend] Alterações no módulo do bot detectadas; reconstruindo/reiniciando shima-bot..."
        if ! docker compose up -d --build --no-deps bot </dev/null; then
            falhar_com_rollback "Falha ao atualizar container bot."
        fi
        if ! aguardar_container_healthy "shima-bot"; then
            falhar_com_rollback "Healthcheck do container shima-bot falhou."
        fi
    else
        echo "[Deploy Backend] Nenhuma alteração do bot WhatsApp; sessão do shima-bot preservada sem restart."
    fi

    echo "[Deploy Backend] Atualizando apenas o serviço api..."
    if ! docker compose up -d --no-deps api </dev/null; then
        falhar_com_rollback "Falha ao atualizar container api."
    fi

    if ! aguardar_container_healthy "shima-api"; then
        falhar_com_rollback "Healthcheck do container shima-api falhou."
    fi

    if [ "${CADDY_CHANGED}" = "true" ]; then
        echo "[Deploy Backend] Alteração em Caddyfile/Compose detectada; recarregando caddy..."
        if ! docker compose up -d --no-deps caddy </dev/null; then
            falhar_com_rollback "Falha ao atualizar container caddy."
        fi
        if ! (docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile </dev/null || docker compose restart caddy </dev/null); then
            falhar_com_rollback "Falha ao recarregar configuração do Caddy."
        fi
        if ! aguardar_container_healthy "shima-proxy"; then
            falhar_com_rollback "Healthcheck do container shima-proxy falhou."
        fi
    fi

    echo "[Deploy Backend] Validando HTTP /health local (${API_LOCAL_HEALTH_URL})..."
    if ! curl -fsS --max-time 10 "${API_LOCAL_HEALTH_URL}" </dev/null >/dev/null; then
        falhar_com_rollback "Endpoint ${API_LOCAL_HEALTH_URL} não respondeu HTTP 2xx."
    fi

    if [ -f "${SMOKE_TEST_SCRIPT}" ]; then
        echo "[Deploy Backend] Executando smoke test pós-deploy (${SMOKE_TEST_SCRIPT})..."
        if ! bash "${SMOKE_TEST_SCRIPT}" </dev/null; then
            falhar_com_rollback "Smoke test pós-deploy (${SMOKE_TEST_SCRIPT}) falhou."
        fi
    fi

    echo "[Deploy Backend] Concluído com sucesso! Branch=${DEPLOY_BRANCH} ${OLD_SHA} -> ${NEW_SHA}"
}

main "$@"
