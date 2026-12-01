const crypto = require('crypto');
const BaseError = require('../errors/BaseError.js');
const { parseCorsOrigins } = require('./security.js');

const REFRESH_COOKIE_NAME = 'shima_refresh_token';
const ACCESS_COOKIE_NAME = 'shima_access_token';
const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;
const SHORT_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LONG_REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function generateOpaqueRefreshToken() {
    return crypto.randomBytes(48).toString('base64url');
}

function hashRefreshToken(rawToken) {
    return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function getRefreshTtlMs(rememberMe) {
    return Boolean(rememberMe) ? LONG_REFRESH_TTL_MS : SHORT_REFRESH_TTL_MS;
}

function parseCookies(cookieHeader) {
    const cookies = {};
    if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) {
        return cookies;
    }

    const parts = cookieHeader.split(';');
    for (const part of parts) {
        const eqIdx = part.indexOf('=');
        if (eqIdx <= 0) continue;
        const name = part.slice(0, eqIdx).trim();
        const rawVal = part.slice(eqIdx + 1).trim();
        if (!name) continue;
        try {
            cookies[name] = decodeURIComponent(rawVal);
        } catch (_err) {
            cookies[name] = rawVal;
        }
    }
    return cookies;
}

function getRefreshTokenFromRequest(req) {
    const cookieHeader = req && req.headers ? req.headers.cookie : '';
    const cookies = parseCookies(cookieHeader);
    const value = cookies[REFRESH_COOKIE_NAME];
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    if (trimmed.length < 32 || trimmed.length > 256 || !/^[A-Za-z0-9_-]+$/.test(trimmed)) {
        return null;
    }
    return trimmed;
}

function getAccessTokenFromRequest(req) {
    const cookieHeader = req && req.headers ? req.headers.cookie : '';
    const cookies = parseCookies(cookieHeader);
    const value = cookies[ACCESS_COOKIE_NAME];
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    if (
        trimmed.length < 20 ||
        trimmed.length > 4096 ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(trimmed)
    ) {
        return null;
    }
    return trimmed;
}

function shouldUseSecureCookie(req) {
    if (req && req.secure) {
        return true;
    }
    const protoHeader = req && req.headers ? req.headers['x-forwarded-proto'] : '';
    if (typeof protoHeader === 'string' && protoHeader.split(',')[0].trim().toLowerCase() === 'https') {
        return true;
    }
    const appEnv = String(process.env.APP_ENV || '').trim().toLowerCase();
    return appEnv === 'production';
}

function setRefreshCookie(req, res, rawToken, maxAgeMs) {
    res.cookie(REFRESH_COOKIE_NAME, rawToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: shouldUseSecureCookie(req),
        path: '/',
        maxAge: maxAgeMs,
    });
}

function clearRefreshCookie(req, res) {
    res.clearCookie(REFRESH_COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'lax',
        secure: shouldUseSecureCookie(req),
        path: '/',
    });
}

function setAccessCookie(req, res, rawJwt, maxAgeMs = ACCESS_TOKEN_TTL_MS) {
    res.cookie(ACCESS_COOKIE_NAME, rawJwt, {
        httpOnly: true,
        sameSite: 'lax',
        secure: shouldUseSecureCookie(req),
        path: '/',
        maxAge: maxAgeMs,
    });
}

function clearAccessCookie(req, res) {
    res.clearCookie(ACCESS_COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'lax',
        secure: shouldUseSecureCookie(req),
        path: '/',
    });
}

// Proteção anti-CSRF complementar ao SameSite=Lax em mutações autenticadas via cookie HttpOnly
function verifyCookieMutationOrigin(req, env = process.env) {
    const method = String((req && req.method) || '').toUpperCase();
    if (!MUTATION_METHODS.has(method)) {
        return null;
    }

    const headers = (req && req.headers) || {};
    const secFetchSite = headers['sec-fetch-site'];
    if (typeof secFetchSite === 'string' && secFetchSite.trim().toLowerCase() === 'cross-site') {
        return new BaseError('Requisição cross-site bloqueada pela proteção CSRF.', 403);
    }

    const origin = headers.origin;
    if (typeof origin === 'string' && origin.trim()) {
        const normalizedOrigin = origin.trim().replace(/\/+$/, '');
        const allowedOrigins = parseCorsOrigins(env);
        if (!allowedOrigins.includes(normalizedOrigin)) {
            return new BaseError('Origem não permitida para autenticação via cookie.', 403);
        }
    }

    return null;
}

module.exports = {
    REFRESH_COOKIE_NAME,
    ACCESS_COOKIE_NAME,
    ACCESS_TOKEN_TTL_MS,
    SHORT_REFRESH_TTL_MS,
    LONG_REFRESH_TTL_MS,
    generateOpaqueRefreshToken,
    hashRefreshToken,
    getRefreshTtlMs,
    parseCookies,
    getRefreshTokenFromRequest,
    getAccessTokenFromRequest,
    shouldUseSecureCookie,
    setRefreshCookie,
    clearRefreshCookie,
    setAccessCookie,
    clearAccessCookie,
    verifyCookieMutationOrigin,
};
