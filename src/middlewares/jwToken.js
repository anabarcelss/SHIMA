const jwt = require("jsonwebtoken");
require("dotenv/config");
const BaseError = require("../errors/BaseError.js");
const { assertStrongSecret } = require("../cfg/secretValidation.js");
const {
    getAccessTokenFromRequest,
    verifyCookieMutationOrigin,
} = require("./refreshToken.js");

const secret = assertStrongSecret(process.env.JWTSECRET, "JWTSECRET", { minLength: 32 });

async function generateToken(user) {
    const token = jwt.sign({ user }, secret, {
        algorithm: 'HS256',
        expiresIn: '15m',
        issuer: 'shima-api',
    });
    return token;
}

// Valida o token JWT (Authorization header ou cookie HttpOnly shima_access_token) com proteção anti-CSRF
async function tokenValidate(req, res, next) {
    const authHeader = req.headers['authorization'];
    let rawToken = null;

    if (authHeader) {
        rawToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : authHeader;
        req.authSource = 'header';
    } else {
        const cookieToken = getAccessTokenFromRequest(req);
        if (!cookieToken) {
            return next(new BaseError('Acesso negado.', 401));
        }
        const csrfErr = verifyCookieMutationOrigin(req);
        if (csrfErr) {
            return next(csrfErr);
        }
        rawToken = cookieToken;
        req.authSource = 'cookie';
    }

    try {
        const decoded = jwt.verify(rawToken, secret, {
            algorithms: ['HS256'],
            issuer: 'shima-api',
        });
        req.user = decoded;
        next();
    } catch (e) {
        return next(new BaseError('Token inválido ou expirado.', 401));
    }
}

// Autenticação opcional: associa req.user quando há credencial válida e permite acesso anônimo quando ausente
async function optionalTokenValidate(req, res, next) {
    const authHeader = req.headers['authorization'];

    if (authHeader) {
        const rawToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : authHeader;
        req.authSource = 'header';
        try {
            req.user = jwt.verify(rawToken, secret, {
                algorithms: ['HS256'],
                issuer: 'shima-api',
            });
            return next();
        } catch (e) {
            return next(new BaseError('Token inválido ou expirado.', 401));
        }
    }

    const cookieToken = getAccessTokenFromRequest(req);
    if (!cookieToken) {
        req.user = null;
        req.authSource = null;
        return next();
    }

    const csrfErr = verifyCookieMutationOrigin(req);
    if (csrfErr) {
        return next(csrfErr);
    }

    try {
        req.user = jwt.verify(cookieToken, secret, {
            algorithms: ['HS256'],
            issuer: 'shima-api',
        });
        req.authSource = 'cookie';
    } catch (_e) {
        // Cookie expirado não deve impedir o cliente de relatar erro no login/cadastro
        req.user = null;
        req.authSource = null;
    }
    return next();
}

module.exports = { generateToken, tokenValidate, optionalTokenValidate };