const crypto = require('crypto');

const REFRESH_COOKIE_NAME = 'shima_refresh_token';
const SHORT_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LONG_REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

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

module.exports = {
    REFRESH_COOKIE_NAME,
    SHORT_REFRESH_TTL_MS,
    LONG_REFRESH_TTL_MS,
    generateOpaqueRefreshToken,
    hashRefreshToken,
    getRefreshTtlMs,
    parseCookies,
    getRefreshTokenFromRequest,
    shouldUseSecureCookie,
    setRefreshCookie,
    clearRefreshCookie,
};
