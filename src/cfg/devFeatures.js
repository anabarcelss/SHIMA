const NotFound = require('../errors/NotFound.js');
const { isSwaggerEnabled } = require('../docs/mountSwagger.js');

// Verifica se o ambiente atual está configurado como produção
function isProductionEnv(env = process.env) {
    return String((env && env.APP_ENV) || '').trim().toLowerCase() === 'production';
}

// Relatos de erro ficam ativos fora de produção (APP_ENV !== 'production')
function isErrorReportsEnabled(env = process.env) {
    return !isProductionEnv(env);
}

// Retorna apenas flags públicas de ambiente para o frontend, sem expor segredos
function getPublicAppConfig(env = process.env) {
    const isProd = isProductionEnv(env);
    const rawEnv = String((env && (env.APP_ENV || env.NODE_ENV)) || 'development')
        .trim()
        .toLowerCase();

    return {
        environment: isProd ? 'production' : (rawEnv || 'development'),
        isDevelopment: !isProd,
        errorReportsEnabled: isErrorReportsEnabled(env),
        swaggerEnabled: isSwaggerEnabled(env),
    };
}

// Middleware que bloqueia rotas exclusivas de desenvolvimento quando APP_ENV=production
function requireErrorReportsEnabled(req, res, next) {
    if (!isErrorReportsEnabled(process.env)) {
        return next(new NotFound('Recurso não disponível neste ambiente.'));
    }
    return next();
}

module.exports = {
    isProductionEnv,
    isErrorReportsEnabled,
    getPublicAppConfig,
    requireErrorReportsEnabled,
};
