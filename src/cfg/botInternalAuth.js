const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const CHROMIUM_LOCK_FILES = [
    'SingletonLock',
    'SingletonCookie',
    'SingletonSocket',
    'DevToolsActivePort',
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
        if (raw.length < 32) {
            throw new Error(
                'Configuração inválida: BOT_INTERNAL_TOKEN deve ter pelo menos 32 caracteres.'
            );
        }
        return raw;
    }

    const jwtSecret = env.JWTSECRET;
    if (typeof jwtSecret !== 'string' || jwtSecret.length < 32) {
        throw new Error(
            'Configuração inválida: JWTSECRET (>= 32 chars) ou BOT_INTERNAL_TOKEN é obrigatório para autenticar o serviço do Bot.'
        );
    }

    return crypto.createHmac('sha256', jwtSecret).update('shima-bot-internal-v1').digest('hex');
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

module.exports = {
    CHROMIUM_LOCK_FILES,
    resolveBotInternalToken,
    verifyBotInternalToken,
    resolveBotPort,
    resolveBotInternalUrl,
    cleanStaleChromiumLocks,
};
