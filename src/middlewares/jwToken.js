const jwt = require("jsonwebtoken");
require("dotenv/config");
const BaseError = require("../errors/BaseError.js");

const secret = process.env.JWTSECRET;
if (!secret || secret.length < 32) {
    throw new Error("Configuração inválida: JWTSECRET deve possuir ao menos 32 caracteres.");
}

async function generateToken(user) {
    const token = jwt.sign({ user }, secret, {
        algorithm: 'HS256',
        expiresIn: '15m',
        issuer: 'shima-api',
    });
    return token;
}

// Valida o token JWT encaminhando erros de autenticação ao middleware errorHandler
async function tokenValidate(req, res, next) {
    const token = req.headers['authorization'];
    if (!token) {
        return next(new BaseError('Acesso negado.', 401));
    }
    try {
        const rawToken = token.startsWith("Bearer ") ? token.slice(7) : token;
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

module.exports = { generateToken, tokenValidate };