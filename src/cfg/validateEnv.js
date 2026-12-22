const { resolveBotInternalUrl } = require('./botInternalAuth.js');
const { resolveDbAppUser, resolveDbAppPassword } = require('./dbAppAuth.js');
const { assertStrongSecret, isWeakOrPlaceholderSecret } = require('./secretValidation.js');
const {
    resolveTrustProxy,
    parseCorsOrigins,
    resolveRateLimits,
    resolveOtpRateLimit,
    resolveLoginRateLimit,
    resolveSessionRateLimit,
} = require('../middlewares/security.js');

// Valida variáveis de ambiente essenciais no boot para falhar rápido caso estejam ausentes ou fracas
function validateEnv(env = process.env) {
    const jwtSecret = assertStrongSecret(env.JWTSECRET, 'JWTSECRET', { minLength: 32 });

    const rounds = Number(env.SALTROUNDS);
    if (!Number.isInteger(rounds) || rounds < 4 || rounds > 31) {
        throw new Error(
            'Configuração inválida: SALTROUNDS deve ser um número inteiro entre 4 e 31.'
        );
    }

    const rawBotToken =
        env.BOT_INTERNAL_TOKEN !== undefined ? String(env.BOT_INTERNAL_TOKEN).trim() : '';
    if (rawBotToken !== '') {
        assertStrongSecret(rawBotToken, 'BOT_INTERNAL_TOKEN', { minLength: 32 });
    }

    const rawPrintAgentToken =
        env.PRINT_AGENT_TOKEN !== undefined ? String(env.PRINT_AGENT_TOKEN).trim() : '';
    if (rawPrintAgentToken !== '') {
        assertStrongSecret(rawPrintAgentToken, 'PRINT_AGENT_TOKEN', { minLength: 32 });
    }

    if (env.BOT_INTERNAL_URL !== undefined && String(env.BOT_INTERNAL_URL).trim() !== '') {
        resolveBotInternalUrl(env);
    }

    resolveTrustProxy(env);
    const corsOrigins = parseCorsOrigins(env);
    resolveRateLimits(env);
    resolveOtpRateLimit(env);
    resolveLoginRateLimit(env);
    resolveSessionRateLimit(env);

    const useDbAppUser = String(env.USE_DB_APP_USER || '').trim().toLowerCase() === 'true';
    let resolvedAppPass = null;
    if (useDbAppUser) {
        resolveDbAppUser(env);
        resolvedAppPass = resolveDbAppPassword(env);
    }

    const appEnv = String(env.APP_ENV || '').trim().toLowerCase();
    if (appEnv === 'production') {
        if (isWeakOrPlaceholderSecret(rawBotToken, { minLength: 32 })) {
            throw new Error(
                'Configuração inválida de produção: BOT_INTERNAL_TOKEN explícito (>= 32 caracteres aleatórios) é obrigatório quando APP_ENV=production.'
            );
        }
        if (rawBotToken === jwtSecret) {
            throw new Error(
                'Configuração insegura de produção: BOT_INTERNAL_TOKEN deve ser distinto de JWTSECRET.'
            );
        }
        if (rawPrintAgentToken !== '' && (rawPrintAgentToken === jwtSecret || rawPrintAgentToken === rawBotToken)) {
            throw new Error(
                'Configuração insegura de produção: PRINT_AGENT_TOKEN deve ser distinto de JWTSECRET e BOT_INTERNAL_TOKEN.'
            );
        }
        if (corsOrigins.length === 0) {
            throw new Error(
                'Configuração inválida de produção: CORS_ORIGINS deve listar ao menos uma origem explícita quando APP_ENV=production.'
            );
        }

        const rawMysqlRootPass =
            env.MYSQL_ROOT_PASSWORD !== undefined ? String(env.MYSQL_ROOT_PASSWORD).trim() : '';
        const isMigrateJob = String(env.IS_MIGRATE_JOB || '').trim().toLowerCase() === 'true';

        if (rawMysqlRootPass !== '' || isMigrateJob) {
            const effectiveRootPass = rawMysqlRootPass || String(env.DB_PASS ?? env.PASSWORD ?? '').trim();
            assertStrongSecret(effectiveRootPass, 'MYSQL_ROOT_PASSWORD', { minLength: 16 });
            if (resolvedAppPass && effectiveRootPass === resolvedAppPass) {
                throw new Error(
                    'Configuração insegura de produção: MYSQL_ROOT_PASSWORD deve ser distinta de DB_APP_PASS.'
                );
            }
        }

        if (!isMigrateJob) {
            const effectiveDbUser = useDbAppUser
                ? resolveDbAppUser(env)
                : String(env.DB_USER || env.USERDB || 'root').trim();
            if (!effectiveDbUser || effectiveDbUser.toLowerCase() === 'root') {
                throw new Error(
                    'Configuração insegura de produção: a aplicação não pode conectar ao MySQL como root quando APP_ENV=production.'
                );
            }
            if (useDbAppUser) {
                resolveDbAppPassword(env);
            } else {
                const rawDbPass = String(env.DB_PASS ?? env.PASSWORD ?? '').trim();
                assertStrongSecret(rawDbPass, 'DB_PASS', { minLength: 16 });
            }
        }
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
