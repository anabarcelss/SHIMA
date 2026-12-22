#!/usr/bin/env node
// Gera segredos criptográficos fortes e independentes para configuração de produção na VPS

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function generateSecrets() {
    const jwtSecret = crypto.randomBytes(32).toString('hex');
    let botInternalToken = crypto.randomBytes(32).toString('hex');
    while (botInternalToken === jwtSecret) {
        botInternalToken = crypto.randomBytes(32).toString('hex');
    }

    return {
        jwtSecret,
        botInternalToken,
        dbAppPass: crypto.randomBytes(24).toString('hex'),
        mysqlRootPassword: crypto.randomBytes(24).toString('hex'),
    };
}

function buildProductionEnvContent(secrets) {
    return [
        '# Configuracao de Producao (VPS) — Shimã Sushi API',
        '# Gerado automaticamente por scripts/generateEnvSecrets.js (NAO versione este arquivo)',
        'APP_ENV=production',
        'NODE_ENV=production',
        'APP_PORT=3000',
        'DOCKER_API_PORT=3000',
        'HTTP_PORT=80',
        'HTTPS_PORT=443',
        '',
        '# Dominio publico para HTTPS automatico no Caddy e origens permitidas no CORS',
        'DOMAIN=api.shimaoriental.tech',
        'FRONTEND_DOMAIN=shimaoriental.tech',
        'FRONTEND_WWW_DOMAIN=www.shimaoriental.tech',
        'FRONTEND_ROOT=/opt/Front/SHIMA',
        'CORS_ORIGINS=https://shimaoriental.tech,https://www.shimaoriental.tech',
        'TRUST_PROXY=1',
        'ENABLE_SWAGGER=false',
        '',
        '# Rate Limiting por perfil (requisicoes a cada 15 minutos por IP)',
        'RATE_LIMIT_MAX=300',
        'WRITE_RATE_LIMIT_MAX=100',
        'AUTH_RATE_LIMIT_MAX=15',
        'LOGIN_RATE_LIMIT_MAX=15',
        'SESSION_RATE_LIMIT_MAX=60',
        'OTP_RATE_LIMIT_MAX=5',
        '',
        '# Banco de Dados MySQL (api/bot conectam como shima_app; migrate usa root)',
        'DB_HOST=mysql',
        'DB_PORT=3306',
        'DB_NAME=shima_database',
        'DB_NAME_PROD=shima_database',
        'DB_APP_USER=shima_app',
        `DB_APP_PASS=${secrets.dbAppPass}`,
        `MYSQL_ROOT_PASSWORD=${secrets.mysqlRootPassword}`,
        '',
        '# Segredos Criptograficos',
        'SALTROUNDS=12',
        `JWTSECRET=${secrets.jwtSecret}`,
        `BOT_INTERNAL_TOKEN=${secrets.botInternalToken}`,
        'BOT_INTERNAL_PORT=3001',
        'BOT_HTTP_TIMEOUT_MS=45000',
        'BOT_MEMORY_LIMIT=3G',
        '',
        '# Seeders (mantenha false em producao)',
        'RUN_SEEDERS=false',
        '',
    ].join('\n');
}

function parseArgs(argv) {
    let outputPath = null;
    let force = false;

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--force') {
            force = true;
        } else if (arg === '--output' || arg === '-o') {
            outputPath = argv[i + 1] || '';
            i++;
        } else if (arg.startsWith('--output=')) {
            outputPath = arg.slice('--output='.length);
        }
    }

    return { outputPath, force };
}

function main() {
    const { outputPath, force } = parseArgs(process.argv.slice(2));
    const secrets = generateSecrets();
    const content = buildProductionEnvContent(secrets);

    if (!outputPath) {
        process.stdout.write(content);
        return;
    }

    const resolvedPath = path.resolve(process.cwd(), outputPath);
    if (fs.existsSync(resolvedPath) && !force) {
        console.error(
            `Arquivo já existe: ${resolvedPath}. Use --force se deseja sobrescrever.`
        );
        process.exit(1);
    }

    fs.writeFileSync(resolvedPath, content, { encoding: 'utf8', mode: 0o600 });
    fs.chmodSync(resolvedPath, 0o600);
    console.log(`Arquivo de produção gerado com permissão 0600 em: ${resolvedPath}`);
}

main();
