#!/usr/bin/env bash
# Integra o frontend estático (/opt/Front/SHIMA) ao proxy Caddy da stack Docker do backend (/opt/SHIMA)
# Preserva intactos os segredos existentes em /opt/SHIMA/.env e os volumes Docker (mysql-data, wwebjs_auth, caddy_data)

set -euo pipefail

BACKEND_DIR="${BACKEND_DIR:-/opt/SHIMA}"
FRONTEND_DIR="${FRONTEND_DIR:-/opt/Front/SHIMA}"
ENV_FILE="${BACKEND_DIR}/.env"

DOMAIN_API="${DOMAIN_API:-api.shimaoriental.tech}"
FRONTEND_DOMAIN="${FRONTEND_DOMAIN:-shimaoriental.tech}"
FRONTEND_WWW_DOMAIN="${FRONTEND_WWW_DOMAIN:-www.shimaoriental.tech}"
CORS_ORIGINS="${CORS_ORIGINS:-https://${FRONTEND_DOMAIN},https://${FRONTEND_WWW_DOMAIN}}"
TRUST_PROXY="${TRUST_PROXY:-1}"

if [ ! -f "${BACKEND_DIR}/docker-compose.yml" ]; then
    echo "Erro: docker-compose.yml não encontrado em ${BACKEND_DIR}" >&2
    exit 1
fi

if [ ! -f "${ENV_FILE}" ]; then
    echo "Erro: ${ENV_FILE} não encontrado. Configure primeiro o .env de produção do backend." >&2
    exit 1
fi

if [ ! -f "${FRONTEND_DIR}/html/index.html" ] || [ ! -f "${FRONTEND_DIR}/app.js" ]; then
    echo "Erro: arquivos públicos do frontend (html/index.html e app.js) não encontrados em ${FRONTEND_DIR}" >&2
    exit 1
fi

BACKUP_ENV="${ENV_FILE}.bak.$(date +%Y%m%d_%H%M%S)"
cp "${ENV_FILE}" "${BACKUP_ENV}"
chmod 600 "${BACKUP_ENV}"
echo "Backup do .env salvo em: ${BACKUP_ENV}"

atualizar_variavel_env() {
    local chave="$1"
    local valor="$2"
    local temp_file
    temp_file="$(mktemp)"

    if grep -qE "^${chave}=" "${ENV_FILE}"; then
        awk -v k="${chave}" -v v="${valor}" '
            index($0, k "=") == 1 { print k "=" v; next }
            { print }
        ' "${ENV_FILE}" > "${temp_file}"
    else
        cat "${ENV_FILE}" > "${temp_file}"
        printf "\n%s=%s\n" "${chave}" "${valor}" >> "${temp_file}"
    fi

    mv "${temp_file}" "${ENV_FILE}"
    chmod 600 "${ENV_FILE}"
}

# Atualiza apenas variáveis de integração/domínio sem tocar em JWTSECRET, senhas MySQL ou BOT_INTERNAL_TOKEN
atualizar_variavel_env "DOMAIN" "${DOMAIN_API}"
atualizar_variavel_env "FRONTEND_DOMAIN" "${FRONTEND_DOMAIN}"
atualizar_variavel_env "FRONTEND_WWW_DOMAIN" "${FRONTEND_WWW_DOMAIN}"
atualizar_variavel_env "FRONTEND_ROOT" "${FRONTEND_DIR}"
atualizar_variavel_env "CORS_ORIGINS" "${CORS_ORIGINS}"
atualizar_variavel_env "TRUST_PROXY" "${TRUST_PROXY}"

echo "Variáveis de domínio/CORS atualizadas em ${ENV_FILE} (segredos preservados)."

echo "Reiniciando a stack Docker em ${BACKEND_DIR} (mantendo todos os volumes persistentes)..."
cd "${BACKEND_DIR}"
docker compose down
docker compose up -d --build

aguardar_container_healthy() {
    local nome_container="$1"
    local tentativas=45
    local i=1

    while [ "${i}" -le "${tentativas}" ]; do
        local status
        status="$(docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${nome_container}" 2>/dev/null || echo "missing")"
        if [ "${status}" = "healthy" ]; then
            echo "  [OK] ${nome_container} está healthy."
            return 0
        fi
        sleep 2
        i=$((i + 1))
    done

    echo "Erro: ${nome_container} não ficou healthy dentro do tempo limite." >&2
    docker compose ps -a >&2
    exit 1
}

echo "Aguardando healthchecks da API e do proxy Caddy..."
aguardar_container_healthy "shima-api"
aguardar_container_healthy "shima-proxy"

echo "Stack SHIMA reiniciada e integrada com sucesso!"
docker compose ps
