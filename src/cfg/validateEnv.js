const { resolveBotInternalUrl } = require('./botInternalAuth.js');

// Valida variáveis de ambiente essenciais no boot para falhar rápido caso estejam ausentes ou fracas
function validateEnv(env = process.env) {
    const jwtSecret = env.JWTSECRET;
    if (typeof jwtSecret !== 'string' || jwtSecret.length < 32) {
        throw new Error(
            'Configuração inválida: JWTSECRET deve estar definido com pelo menos 32 caracteres.'
        );
    }

    const rounds = Number(env.SALTROUNDS);
    if (!Number.isInteger(rounds) || rounds < 4 || rounds > 31) {
        throw new Error(
            'Configuração inválida: SALTROUNDS deve ser um número inteiro entre 4 e 31.'
        );
    }

    if (env.BOT_INTERNAL_TOKEN !== undefined) {
        const rawBotToken = String(env.BOT_INTERNAL_TOKEN).trim();
        if (rawBotToken !== '' && rawBotToken.length < 32) {
            throw new Error(
                'Configuração inválida: BOT_INTERNAL_TOKEN deve ter pelo menos 32 caracteres.'
            );
        }
    }

    if (env.BOT_INTERNAL_URL !== undefined && String(env.BOT_INTERNAL_URL).trim() !== '') {
        resolveBotInternalUrl(env);
    }
}

// Resolve a porta HTTP evitando colisão com PORT=3306 herdado do schema legado do MySQL (.env antigo)
function resolveServerPort(env = process.env, logger = console) {
    const rawAppPort = env.APP_PORT !== undefined ? String(env.APP_PORT).trim() : '';
    if (rawAppPort !== '') {
        const appPort = Number(rawAppPort);
        if (!Number.isInteger(appPort) || appPort < 1 || appPort > 65535) {
            throw new Error(
                'Configuração inválida: APP_PORT deve ser um número inteiro entre 1 e 65535.'
            );
        }
        return appPort;
    }

    const rawPort = env.PORT !== undefined ? String(env.PORT).trim() : '';
    if (rawPort === '') {
        return 3000;
    }

    const parsedPort = Number(rawPort);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
        throw new Error('Configuração inválida: PORT deve ser um número inteiro entre 1 e 65535.');
    }

    const mysqlPort = Number(env.DB_PORT) || 3306;
    if (parsedPort === mysqlPort) {
        if (logger && typeof logger.warn === 'function') {
            logger.warn(
                `[Aviso] PORT=${parsedPort} no .env coincide com a porta do MySQL; iniciando a API HTTP na porta 3000 (use PORT=3000 ou APP_PORT no .env).`
            );
        }
        return 3000;
    }

    return parsedPort;
}

module.exports = { validateEnv, resolveServerPort };
