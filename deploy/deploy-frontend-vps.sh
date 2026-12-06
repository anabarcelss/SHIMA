#!/usr/bin/env bash
# Deploy zero-downtime do Frontend estático SHIMA na VPS (/opt/Front/SHIMA)
# O Caddy serve /opt/Front/SHIMA como volume somente-leitura (:ro), sem exigir restart de containers.

set -euo pipefail

mostrar_ajuda() {
    cat <<'EOF'
Uso: DEPLOY_BRANCH=<frontend-dev|main> [FRONTEND_DIR=/opt/Front/SHIMA] bash deploy/deploy-frontend-vps.sh

Variáveis suportadas:
  DEPLOY_BRANCH          Obrigatória: apenas 'frontend-dev' ou 'main'
  FRONTEND_DIR           Diretório do repositório frontend na VPS (padrão: /opt/Front/SHIMA)
  SMOKE_TEST_SCRIPT      Caminho do script de verificação pós-deploy (padrão: <FRONTEND_DIR>/deploy/verificar-vps.sh)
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

    echo "[Rollback Frontend] Restaurando arquivos para ${OLD_BRANCH} (${OLD_SHA})..." >&2
    if [ -n "${OLD_BRANCH}" ] && [ "${OLD_BRANCH}" != "HEAD" ]; then
        git checkout -f -B "${OLD_BRANCH}" "${OLD_SHA}" >/dev/null 2>&1 </dev/null || git checkout -f "${OLD_SHA}" >/dev/null 2>&1 </dev/null || true
    else
        git checkout -f "${OLD_SHA}" >/dev/null 2>&1 </dev/null || true
    fi
}

falhar_com_rollback() {
    local mensagem="$1"
    echo "[Deploy Frontend] ERRO: ${mensagem}" >&2
    rollback
    exit 1
}

main() {
    DEPLOY_BRANCH="${DEPLOY_BRANCH:-}"
    case "${DEPLOY_BRANCH}" in
        frontend-dev|main)
            ;;
        *)
            echo "Erro: DEPLOY_BRANCH inválida ou ausente ('${DEPLOY_BRANCH}'). Valores permitidos: frontend-dev ou main." >&2
            exit 1
            ;;
    esac

    if [ -n "${FRONTEND_DIR:-}" ]; then
        :
    elif [ -n "${BASH_SOURCE[0]:-}" ]; then
        FRONTEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    else
        FRONTEND_DIR="/opt/Front/SHIMA"
    fi

    SMOKE_TEST_SCRIPT="${SMOKE_TEST_SCRIPT:-${FRONTEND_DIR}/deploy/verificar-vps.sh}"

    if [ ! -d "${FRONTEND_DIR}/.git" ]; then
        echo "Erro: repositório Git do frontend não encontrado em ${FRONTEND_DIR}." >&2
        exit 1
    fi

    cd "${FRONTEND_DIR}"

    OLD_SHA="$(git rev-parse HEAD)"
    OLD_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
    ROLLBACK_DONE=false

    echo "[Deploy Frontend] Buscando origin/${DEPLOY_BRANCH} em ${FRONTEND_DIR}..."
    git fetch --prune origin "${DEPLOY_BRANCH}" </dev/null
    NEW_SHA="$(git rev-parse "origin/${DEPLOY_BRANCH}")"

    echo "[Deploy Frontend] Atualizando arquivos estáticos para ${DEPLOY_BRANCH} (${NEW_SHA})..."
    git checkout -f -B "${DEPLOY_BRANCH}" "origin/${DEPLOY_BRANCH}" </dev/null

    if [ ! -f "${FRONTEND_DIR}/html/index.html" ] || [ ! -f "${FRONTEND_DIR}/app.js" ]; then
        falhar_com_rollback "Arquivos essenciais (html/index.html ou app.js) ausentes após atualização."
    fi

    if [ -f "${SMOKE_TEST_SCRIPT}" ]; then
        echo "[Deploy Frontend] Executando smoke test pós-deploy (${SMOKE_TEST_SCRIPT})..."
        if ! bash "${SMOKE_TEST_SCRIPT}" </dev/null; then
            falhar_com_rollback "Smoke test pós-deploy (${SMOKE_TEST_SCRIPT}) falhou."
        fi
    fi

    echo "[Deploy Frontend] Concluído com sucesso! Branch=${DEPLOY_BRANCH} ${OLD_SHA} -> ${NEW_SHA}"
}

main "$@"
