#!/usr/bin/env bash
# Valida ponta a ponta TLS, redirects, CSP, CORS e bloqueio de arquivos sensíveis na VPS

set -euo pipefail

API_DOMAIN="${API_DOMAIN:-api.shimaoriental.tech}"
FRONTEND_DOMAIN="${FRONTEND_DOMAIN:-shimaoriental.tech}"
FRONTEND_WWW_DOMAIN="${FRONTEND_WWW_DOMAIN:-www.shimaoriental.tech}"

FALHAS=0

checar() {
    local descricao="$1"
    local condicao="$2"
    if [ "${condicao}" = "ok" ]; then
        echo "  [OK] ${descricao}"
    else
        echo "  [FALHOU] ${descricao}" >&2
        FALHAS=$((FALHAS + 1))
    fi
}

echo "Validando deploy SHIMA (${FRONTEND_DOMAIN} ↔ ${API_DOMAIN})..."

# 1) Saúde da API
STATUS_HEALTH="$(curl -sS -o /dev/null -w '%{http_code}' "https://${API_DOMAIN}/health" || echo "000")"
checar "GET https://${API_DOMAIN}/health retorna 200 (recebido: ${STATUS_HEALTH})" "$([ "${STATUS_HEALTH}" = "200" ] && echo ok || echo erro)"

# 2) Redirect canônico www -> domínio raiz (301)
HEADERS_WWW="$(curl -sS -I "https://${FRONTEND_WWW_DOMAIN}/" || true)"
STATUS_WWW="$(printf '%s\n' "${HEADERS_WWW}" | awk 'NR==1 {print $2}')"
LOC_WWW="$(printf '%s\n' "${HEADERS_WWW}" | awk 'tolower($1)=="location:" {gsub(/\r/,"",$2); print $2}')"
checar "https://${FRONTEND_WWW_DOMAIN}/ redireciona 301 para https://${FRONTEND_DOMAIN}/ (status: ${STATUS_WWW}, location: ${LOC_WWW})" "$([ "${STATUS_WWW}" = "301" ] && [ "${LOC_WWW}" = "https://${FRONTEND_DOMAIN}/" ] && echo ok || echo erro)"

# 3) Raiz / redireciona 302 para /html/index.html
HEADERS_ROOT="$(curl -sS -I "https://${FRONTEND_DOMAIN}/" || true)"
STATUS_ROOT="$(printf '%s\n' "${HEADERS_ROOT}" | awk 'NR==1 {print $2}')"
LOC_ROOT="$(printf '%s\n' "${HEADERS_ROOT}" | awk 'tolower($1)=="location:" {gsub(/\r/,"",$2); print $2}')"
checar "https://${FRONTEND_DOMAIN}/ redireciona 302 para /html/index.html (status: ${STATUS_ROOT}, location: ${LOC_ROOT})" "$([ "${STATUS_ROOT}" = "302" ] && [ "${LOC_ROOT}" = "/html/index.html" ] && echo ok || echo erro)"

# 4) Página inicial com cabeçalhos de segurança e CSP alinhada
HEADERS_INDEX="$(curl -sS -I "https://${FRONTEND_DOMAIN}/html/index.html" || true)"
STATUS_INDEX="$(printf '%s\n' "${HEADERS_INDEX}" | awk 'NR==1 {print $2}')"
checar "GET /html/index.html retorna 200 (recebido: ${STATUS_INDEX})" "$([ "${STATUS_INDEX}" = "200" ] && echo ok || echo erro)"
STATUS_FAVICON="$(curl -sS -o /dev/null -w '%{http_code}' "https://${FRONTEND_DOMAIN}/favicon.ico" || echo "000")"
checar "GET /favicon.ico retorna 200 (recebido: ${STATUS_FAVICON})" "$([ "${STATUS_FAVICON}" = "200" ] && echo ok || echo erro)"
checar "Cabeçalho X-Frame-Options: DENY presente" "$(printf '%s\n' "${HEADERS_INDEX}" | grep -qiE '^x-frame-options:[[:space:]]*DENY' && echo ok || echo erro)"
checar "CSP HTTP contém frame-ancestors 'none'" "$(printf '%s\n' "${HEADERS_INDEX}" | grep -qi "frame-ancestors 'none'" && echo ok || echo erro)"
checar "CSP HTTP contém img-src 'self' https: data:" "$(printf '%s\n' "${HEADERS_INDEX}" | grep -qi "img-src 'self' https: data:" && echo ok || echo erro)"

# 5) Preflight CORS entre frontend e API
HEADERS_CORS="$(curl -sS -i -X OPTIONS "https://${API_DOMAIN}/login" \
    -H "Origin: https://${FRONTEND_DOMAIN}" \
    -H "Access-Control-Request-Method: POST" \
    -H "Access-Control-Request-Headers: Content-Type" || true)"
checar "CORS libera Origin https://${FRONTEND_DOMAIN}" "$(printf '%s\n' "${HEADERS_CORS}" | grep -qiE "^access-control-allow-origin:[[:space:]]*https://${FRONTEND_DOMAIN}" && echo ok || echo erro)"
checar "CORS habilita Access-Control-Allow-Credentials: true" "$(printf '%s\n' "${HEADERS_CORS}" | grep -qiE '^access-control-allow-credentials:[[:space:]]*true' && echo ok || echo erro)"

# 6) Bloqueio 404 para arquivos e pastas não-públicas
for caminho in "/.env" "/.git/HEAD" "/tests/runTests.js" "/Backend/" "/deploy/integrar-vps.sh"; do
    STATUS_BLOCK="$(curl -sS -o /dev/null -w '%{http_code}' "https://${FRONTEND_DOMAIN}${caminho}" || echo "000")"
    checar "Caminho sensível ${caminho} retorna 404 (recebido: ${STATUS_BLOCK})" "$([ "${STATUS_BLOCK}" = "404" ] && echo ok || echo erro)"
done

if [ "${FALHAS}" -gt 0 ]; then
    echo "Verificação concluída com ${FALHAS} falha(s)." >&2
    exit 1
fi

echo "Todas as verificações pós-deploy passaram!"
