const cors = require('cors');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const BaseError = require('../errors/BaseError.js');

const isTestRunner =
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.NODE_TEST_CONTEXT) ||
    process.execArgv.includes('--test');

const DEFAULT_LOCAL_CORS_ORIGINS = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5500',
    'http://127.0.0.1:5500',
];

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

/**
 * Resolve e valida a configuração do Express `trust proxy`, bloqueando `true` irrestrito.
 * @param {object} [env=process.env] Variáveis de ambiente
 * @returns {number|boolean|string}
 */
function resolveTrustProxy(env = process.env) {
    if (env.TRUST_PROXY === true) {
        throw new Error(
            'Configuração insegura: TRUST_PROXY não pode ser true irrestrito; informe o número exato de hops (ex.: 1) ou sub-rede confiável.'
        );
    }

    const raw = env.TRUST_PROXY !== undefined ? String(env.TRUST_PROXY).trim() : '';
    if (raw === '') {
        return 1;
    }

    const lower = raw.toLowerCase();
    if (lower === 'true') {
        throw new Error(
            'Configuração insegura: TRUST_PROXY não pode ser true irrestrito; informe o número exato de hops (ex.: 1) ou sub-rede confiável.'
        );
    }

    if (lower === 'false' || raw === '0') {
        return false;
    }

    if (/^\d+$/.test(raw)) {
        const hops = Number(raw);
        if (!Number.isInteger(hops) || hops < 1 || hops > 10) {
            throw new Error(
                'Configuração inválida: TRUST_PROXY numérico deve estar entre 1 e 10 hops.'
            );
        }
        return hops;
    }

    return raw;
}

/**
 * Faz o parse e validação estrita das origens permitidas no CORS (proíbe wildcard `*`).
 * @param {object} [env=process.env] Variáveis de ambiente
 * @returns {string[]}
 */
function parseCorsOrigins(env = process.env) {
    const raw = env.CORS_ORIGINS !== undefined ? String(env.CORS_ORIGINS).trim() : '';

    if (raw === '') {
        const appEnv = String(env.APP_ENV || '').trim().toLowerCase();
        if (appEnv === 'production') {
            return [];
        }
        return [...DEFAULT_LOCAL_CORS_ORIGINS];
    }

    const items = raw
        .split(',')
        .map((entry) => entry.trim().replace(/\/+$/, ''))
        .filter(Boolean);

    if (items.includes('*')) {
        throw new Error(
            'Configuração insegura: CORS_ORIGINS não permite wildcard (*); informe as origens exatas.'
        );
    }

    const normalized = [];
    for (const item of items) {
        let parsed;
        try {
            parsed = new URL(item);
        } catch (_) {
            throw new Error(
                `Configuração inválida: origem CORS "${item}" não é uma URL HTTP/HTTPS válida.`
            );
        }
        if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.origin !== item) {
            throw new Error(
                `Configuração inválida: origem CORS "${item}" deve conter apenas esquema, host e porta opcional (ex.: https://shimaoriental.tech).`
            );
        }
        if (!normalized.includes(item)) {
            normalized.push(item);
        }
    }

    return normalized;
}

/**
 * Resolve e valida os limites por IP (janela de 15 min) dos 3 perfis de rota.
 * @param {object} [env=process.env] Variáveis de ambiente
 * @param {object} [options]
 * @param {boolean} [options.isTest] Indica execução sob runner de testes
 * @returns {{general: number, write: number, auth: number}}
 */
function resolveRateLimits(env = process.env, { isTest = isTestRunner } = {}) {
    const parseLimitValue = (key, fallback) => {
        const raw = env[key] !== undefined ? String(env[key]).trim() : '';
        if (raw === '') {
            return fallback;
        }
        const parsed = Number(raw);
        if (!Number.isInteger(parsed) || parsed < 1) {
            throw new Error(
                `Configuração inválida: ${key} deve ser um número inteiro maior ou igual a 1.`
            );
        }
        return parsed;
    };

    return {
        general: parseLimitValue('RATE_LIMIT_MAX', isTest ? 1000 : 300),
        write: parseLimitValue('WRITE_RATE_LIMIT_MAX', isTest ? 1000 : 100),
        auth: parseLimitValue('AUTH_RATE_LIMIT_MAX', isTest ? 1000 : 15),
    };
}

/**
 * Resolve e valida o limite de solicitações de OTP no WhatsApp por IP (janela de 15 min).
 * @param {object} [env=process.env] Variáveis de ambiente
 * @param {object} [options]
 * @param {boolean} [options.isTest] Indica execução sob runner de testes
 * @returns {number}
 */
function resolveOtpRateLimit(env = process.env, { isTest = isTestRunner } = {}) {
    const fallback = isTest ? 1000 : 5;
    const raw = env.OTP_RATE_LIMIT_MAX !== undefined ? String(env.OTP_RATE_LIMIT_MAX).trim() : '';
    if (raw === '') {
        return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error(
            'Configuração inválida: OTP_RATE_LIMIT_MAX deve ser um número inteiro maior ou igual a 1.'
        );
    }
    return parsed;
}

/**
 * Middleware Helmet endurecido para respostas JSON da API (sem 'unsafe-inline').
 * @param {object} [overrides={}] Sobrescritas opcionais
 */
function createHelmetMiddleware(overrides = {}) {
    return helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'"],
                imgSrc: ["'self'", 'data:', 'https:'],
                connectSrc: ["'self'"],
                frameAncestors: ["'none'"],
                objectSrc: ["'none'"],
                baseUri: ["'self'"],
                formAction: ["'self'"],
            },
        },
        crossOriginResourcePolicy: { policy: 'cross-origin' },
        hsts: { maxAge: 31536000, includeSubDomains: true },
        referrerPolicy: { policy: 'no-referrer' },
        ...overrides,
    });
}

/**
 * Middleware Helmet aplicado exclusivamente na rota /api-docs quando Swagger UI está ativo.
 */
function createSwaggerHelmetMiddleware() {
    return createHelmetMiddleware({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'", "'unsafe-inline'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", 'data:', 'https:'],
                connectSrc: ["'self'"],
                frameAncestors: ["'none'"],
                objectSrc: ["'none'"],
            },
        },
    });
}

/**
 * Middleware CORS por whitelist estrita; requisições sem Origin (mobile/curl/testes) passam normalmente.
 * @param {object} [options]
 * @param {object} [options.env=process.env] Variáveis de ambiente
 */
function createCorsMiddleware({ env = process.env } = {}) {
    const allowedSet = new Set(parseCorsOrigins(env));

    return cors({
        origin(requestOrigin, callback) {
            if (!requestOrigin) {
                return callback(null, true);
            }
            const normalized = String(requestOrigin).trim().replace(/\/+$/, '');
            if (allowedSet.has(normalized)) {
                return callback(null, true);
            }
            return callback(new BaseError('Origem não permitida pela política de CORS.', 403));
        },
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        exposedHeaders: [
            'Authorization',
            'RateLimit-Limit',
            'RateLimit-Remaining',
            'RateLimit-Reset',
            'RateLimit-Policy',
            'X-Total-Count',
            'X-Page',
            'X-Limit',
            'X-Total-Pages',
        ],
        credentials: true,
        maxAge: 600,
        optionsSuccessStatus: 204,
    });
}

function isAuthPublicRoute(req) {
    const cleanPath = (req.path || '').replace(/\/+$/, '') || '/';
    return (
        req.method === 'POST' &&
        (cleanPath === '/login' ||
            cleanPath === '/register' ||
            cleanPath === '/users' ||
            cleanPath === '/refresh' ||
            cleanPath === '/logout' ||
            cleanPath === '/auth/forgot-password' ||
            cleanPath === '/auth/reset-password' ||
            cleanPath === '/auth/soft-account/check' ||
            cleanPath === '/auth/soft-account/request-otp' ||
            cleanPath === '/auth/soft-account/verify-otp')
    );
}

/**
 * Limiter geral de navegação e leitura (padrão 300 req / 15 min por IP).
 * @param {object} [overrides={}] Sobrescritas opcionais
 */
function createLimiter(overrides = {}) {
    const { general } = resolveRateLimits();

    return rateLimit({
        windowMs: FIFTEEN_MINUTES_MS,
        limit: general,
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => {
            const cleanPath = (req.path || '').replace(/\/+$/, '');
            return cleanPath === '/health' || (req.method === 'GET' && cleanPath === '/pedidos/stream');
        },
        handler: (req, res, next) => {
            return next(
                new BaseError(
                    'Você enviou muitas solicitações. Aguarde um pouco e tente novamente.',
                    429
                )
            );
        },
        ...overrides,
    });
}

/**
 * Limiter intermediário para operações de escrita/mutação (padrão 100 req / 15 min por IP).
 * Ignora GET/HEAD/OPTIONS e rotas públicas de autenticação (que possuem limiter próprio mais rígido).
 * @param {object} [overrides={}] Sobrescritas opcionais
 */
function createWriteLimiter(overrides = {}) {
    const { write } = resolveRateLimits();

    return rateLimit({
        windowMs: FIFTEEN_MINUTES_MS,
        limit: write,
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) =>
            !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) || isAuthPublicRoute(req),
        handler: (req, res, next) => {
            return next(
                new BaseError(
                    'Limite de operações de escrita atingido. Aguarde um pouco e tente novamente.',
                    429
                )
            );
        },
        ...overrides,
    });
}

/**
 * Limiter estrito para endpoints públicos de login e cadastro (padrão 15 req / 15 min por IP).
 * @param {object} [overrides={}] Sobrescritas opcionais
 */
function createAuthLimiter(overrides = {}) {
    const { auth } = resolveRateLimits();

    return rateLimit({
        windowMs: FIFTEEN_MINUTES_MS,
        limit: auth,
        standardHeaders: true,
        legacyHeaders: false,
        handler: (req, res, next) => {
            return next(
                new BaseError(
                    'Muitas tentativas de autenticação. Aguarde 15 minutos e tente novamente.',
                    429
                )
            );
        },
        ...overrides,
    });
}

/**
 * Limiter estrito para solicitação de código OTP no WhatsApp (padrão 5 req / 15 min por IP).
 * @param {object} [overrides={}] Sobrescritas opcionais
 */
function createOtpLimiter(overrides = {}) {
    const otp = resolveOtpRateLimit();

    return rateLimit({
        windowMs: FIFTEEN_MINUTES_MS,
        limit: otp,
        standardHeaders: true,
        legacyHeaders: false,
        handler: (req, res, next) => {
            return next(
                new BaseError(
                    'Muitas solicitações de código. Aguarde alguns minutos e tente novamente.',
                    429
                )
            );
        },
        ...overrides,
    });
}

module.exports = {
    DEFAULT_LOCAL_CORS_ORIGINS,
    resolveTrustProxy,
    parseCorsOrigins,
    resolveRateLimits,
    resolveOtpRateLimit,
    isAuthPublicRoute,
    createHelmetMiddleware,
    createSwaggerHelmetMiddleware,
    createCorsMiddleware,
    createLimiter,
    createWriteLimiter,
    createAuthLimiter,
    createOtpLimiter,
};
