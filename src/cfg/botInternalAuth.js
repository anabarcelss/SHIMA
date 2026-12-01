const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { isWeakOrPlaceholderSecret } = require('./secretValidation.js');

const CHROMIUM_LOCK_FILES = [
    'SingletonLock',
    'SingletonCookie',
    'SingletonSocket',
    'DevToolsActivePort',
];

// Pastas de cache descartáveis na raiz de cada sessão do Chromium (nunca incluem dados de login)
const VOLATILE_CHROMIUM_SESSION_DIRS = [
    'component_crx_cache',
    'WasmTtsEngine',
    'OnDeviceHeadSuggestModel',
    'GrShaderCache',
    'ShaderCache',
    'GraphiteDawnCache',
    'Crashpad',
];

// Pastas de cache descartáveis dentro de Default/ (preservam IndexedDB, Local Storage, Session Storage e Cookies)
const VOLATILE_CHROMIUM_DEFAULT_DIRS = [
    'Cache',
    'Code Cache',
    'GPUCache',
    'DawnCache',
    'DawnWebGPUCache',
    'DawnGraphiteCache',
    path.join('Service Worker', 'CacheStorage'),
    path.join('Service Worker', 'ScriptCache'),
    'blob_storage',
];

/**
 * Resolve o token interno compartilhado entre a API e o servidor HTTP do Bot.
 * Se BOT_INTERNAL_TOKEN não estiver definido, deriva uma chave determinística via HMAC-SHA256 do JWTSECRET.
 * @param {object} [env=process.env] Variáveis de ambiente
 * @returns {string}
 */
function resolveBotInternalToken(env = process.env) {
    const raw =
        env.BOT_INTERNAL_TOKEN !== undefined ? String(env.BOT_INTERNAL_TOKEN).trim() : '';

    if (raw !== '') {
        if (isWeakOrPlaceholderSecret(raw, { minLength: 32 })) {
            throw new Error(
                'Configuração inválida: BOT_INTERNAL_TOKEN deve ter pelo menos 32 caracteres aleatórios e não usar valor de exemplo.'
            );
        }
        return raw;
    }

    const appEnv = String(env.APP_ENV || '').trim().toLowerCase();
    if (appEnv === 'production') {
        throw new Error(
            'Configuração inválida de produção: BOT_INTERNAL_TOKEN explícito (>= 32 caracteres) é obrigatório quando APP_ENV=production.'
        );
    }

    const jwtSecret = env.JWTSECRET;
    if (isWeakOrPlaceholderSecret(jwtSecret, { minLength: 32 })) {
        throw new Error(
            'Configuração inválida: JWTSECRET (>= 32 chars forte) ou BOT_INTERNAL_TOKEN é obrigatório para autenticar o serviço do Bot.'
        );
    }

    return crypto.createHmac('sha256', jwtSecret.trim()).update('shima-bot-internal-v1').digest('hex');
}

/**
 * Compara o token enviado no cabeçalho HTTP usando tempo constante sobre hashes SHA-256.
 * @param {string} providedToken Token recebido na requisição
 * @param {string} expectedToken Token esperado configurado no servidor
 * @returns {boolean}
 */
function verifyBotInternalToken(providedToken, expectedToken) {
    if (
        typeof providedToken !== 'string' ||
        !providedToken ||
        typeof expectedToken !== 'string' ||
        expectedToken.length < 32
    ) {
        return false;
    }

    const hashProvided = crypto.createHash('sha256').update(providedToken).digest();
    const hashExpected = crypto.createHash('sha256').update(expectedToken).digest();
    return crypto.timingSafeEqual(hashProvided, hashExpected);
}

/**
 * Resolve e valida a porta do servidor HTTP interno do container Bot.
 * @param {object} [env=process.env] Variáveis de ambiente
 * @returns {number}
 */
function resolveBotPort(env = process.env) {
    const raw =
        env.BOT_INTERNAL_PORT !== undefined ? String(env.BOT_INTERNAL_PORT).trim() : '';
    if (raw === '') {
        return 3001;
    }

    const port = Number(raw);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(
            'Configuração inválida: BOT_INTERNAL_PORT deve ser um número inteiro entre 1 e 65535.'
        );
    }

    return port;
}

/**
 * Resolve e valida a URL base HTTP do serviço interno do Bot (ex.: http://bot:3001).
 * Retorna null quando não configurada (modo local em processo único).
 * @param {object} [env=process.env] Variáveis de ambiente
 * @returns {string|null}
 */
function resolveBotInternalUrl(env = process.env) {
    const raw =
        env.BOT_INTERNAL_URL !== undefined
            ? String(env.BOT_INTERNAL_URL).trim().replace(/\/+$/, '')
            : '';
    if (raw === '') {
        return null;
    }

    let parsed;
    try {
        parsed = new URL(raw);
    } catch (_) {
        throw new Error(
            'Configuração inválida: BOT_INTERNAL_URL deve ser uma URL HTTP/HTTPS válida.'
        );
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(
            'Configuração inválida: BOT_INTERNAL_URL deve ser uma URL HTTP/HTTPS válida.'
        );
    }

    return raw;
}

/**
 * Remove arquivos e symlinks de lock órfãos deixados pelo Chromium entre reinícios de container.
 * Usa lstatSync porque SingletonLock é frequentemente um symlink quebrado (existsSync retorna false).
 * @param {string} authDir Diretório raiz de autenticação (.wwebjs_auth)
 * @returns {string[]} Lista dos caminhos removidos
 */
function cleanStaleChromiumLocks(authDir) {
    if (!authDir || !fs.existsSync(authDir)) {
        return [];
    }

    const candidateDirs = [authDir];
    try {
        const entries = fs.readdirSync(authDir, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const sessionDir = path.join(authDir, entry.name);
            candidateDirs.push(sessionDir);
            const defaultProfileDir = path.join(sessionDir, 'Default');
            try {
                if (fs.statSync(defaultProfileDir).isDirectory()) {
                    candidateDirs.push(defaultProfileDir);
                }
            } catch (_) {
                // Diretório Default opcional pode não existir ainda
            }
        }
    } catch (_) {
        return [];
    }

    const removed = [];
    for (const dir of candidateDirs) {
        for (const lockName of CHROMIUM_LOCK_FILES) {
            const targetPath = path.join(dir, lockName);
            try {
                fs.lstatSync(targetPath);
            } catch (_) {
                continue;
            }
            fs.rmSync(targetPath, { force: true });
            removed.push(targetPath);
        }
    }

    return removed;
}

/**
 * Remove apenas diretórios de cache voláteis acumulados pelo Chromium em .wwebjs_auth/session-*,
 * preservando integralmente os dados de autenticação do WhatsApp (IndexedDB, Local Storage,
 * Session Storage, Sessions e Cookies) para evitar pressão de memória/page cache sem deslogar.
 * @param {string} authDir Diretório raiz de autenticação (.wwebjs_auth)
 * @returns {string[]} Lista dos caminhos de cache removidos
 */
function cleanVolatileChromiumCaches(authDir) {
    if (!authDir || !fs.existsSync(authDir)) {
        return [];
    }

    let entries;
    try {
        entries = fs.readdirSync(authDir, { withFileTypes: true });
    } catch (_) {
        return [];
    }

    const removed = [];
    for (const entry of entries) {
        if (!entry.isDirectory()) continue;

        const sessionDir = path.resolve(authDir, entry.name);
        const sessionPrefix = `${sessionDir}${path.sep}`;
        const targets = [
            ...VOLATILE_CHROMIUM_SESSION_DIRS.map((rel) => path.resolve(sessionDir, rel)),
            ...VOLATILE_CHROMIUM_DEFAULT_DIRS.map((rel) => path.resolve(sessionDir, 'Default', rel)),
        ];

        for (const targetPath of targets) {
            if (!targetPath.startsWith(sessionPrefix)) {
                continue;
            }
            try {
                fs.lstatSync(targetPath);
            } catch (_) {
                continue;
            }
            fs.rmSync(targetPath, { recursive: true, force: true });
            removed.push(targetPath);
        }
    }

    return removed;
}

module.exports = {
    CHROMIUM_LOCK_FILES,
    VOLATILE_CHROMIUM_SESSION_DIRS,
    VOLATILE_CHROMIUM_DEFAULT_DIRS,
    resolveBotInternalToken,
    verifyBotInternalToken,
    resolveBotPort,
    resolveBotInternalUrl,
    cleanStaleChromiumLocks,
    cleanVolatileChromiumCaches,
};
