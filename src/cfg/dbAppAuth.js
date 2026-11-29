const crypto = require('crypto');

const INVALID_SAMPLE_PASSWORDS = new Set(['troque_esta_senha', 'troque_esta_senha_app']);

/**
 * Resolve e valida o nome do usuário MySQL dedicado de menor privilégio para a API e o Bot.
 * @param {object} [env=process.env] Variáveis de ambiente
 * @returns {string}
 */
function resolveDbAppUser(env = process.env) {
    const raw =
        env.DB_APP_USER !== undefined && String(env.DB_APP_USER).trim() !== ''
            ? String(env.DB_APP_USER).trim()
            : 'shima_app';

    if (!/^[A-Za-z0-9_]{1,32}$/.test(raw) || raw.toLowerCase() === 'root') {
        throw new Error(
            'Configuração inválida: DB_APP_USER deve conter apenas letras, números ou _ (1..32 chars) e não pode ser root.'
        );
    }

    return raw;
}

/**
 * Resolve a senha do usuário MySQL dedicado da aplicação.
 * Em APP_ENV=production exige DB_APP_PASS explícito; em ambiente local pode derivar via HMAC do JWTSECRET.
 * @param {object} [env=process.env] Variáveis de ambiente
 * @returns {string}
 */
function resolveDbAppPassword(env = process.env) {
    const raw = env.DB_APP_PASS !== undefined ? String(env.DB_APP_PASS).trim() : '';

    if (raw !== '') {
        if (raw.length < 16 || INVALID_SAMPLE_PASSWORDS.has(raw.toLowerCase())) {
            throw new Error(
                'Configuração inválida: DB_APP_PASS deve ter pelo menos 16 caracteres e não usar valor de exemplo.'
            );
        }
        return raw;
    }

    const appEnv = String(env.APP_ENV || '').trim().toLowerCase();
    if (appEnv === 'production') {
        throw new Error(
            'Configuração inválida de produção: DB_APP_PASS deve ser definido explicitamente com pelo menos 16 caracteres quando APP_ENV=production.'
        );
    }

    const jwtSecret = env.JWTSECRET;
    if (typeof jwtSecret !== 'string' || jwtSecret.length < 32) {
        throw new Error(
            'Configuração inválida: JWTSECRET (>= 32 chars) ou DB_APP_PASS é obrigatório para autenticar o usuário da aplicação no MySQL.'
        );
    }

    return crypto
        .createHmac('sha256', jwtSecret)
        .update('shima-mysql-app-v1')
        .digest('hex')
        .slice(0, 48);
}

module.exports = {
    resolveDbAppUser,
    resolveDbAppPassword,
};
