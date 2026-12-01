// Montagem condicional do Swagger UI / OpenAPI JSON sem quebrar ambientes --omit=dev
const swaggerSpec = require('./swaggerSpec.js');
const { createSwaggerHelmetMiddleware } = require('../middlewares/security.js');

/**
 * Determina se a documentação Swagger deve ser exposta no ambiente atual.
 * Ativa por padrão fora de produção ou quando ENABLE_SWAGGER=true/1.
 */
function isSwaggerEnabled(env = process.env) {
    const flag = env.ENABLE_SWAGGER !== undefined ? String(env.ENABLE_SWAGGER).trim().toLowerCase() : '';
    if (flag === 'true' || flag === '1') return true;
    if (flag === 'false' || flag === '0') return false;
    return env.NODE_ENV !== 'production';
}

/**
 * Carrega swagger-ui-express de forma segura para tolerar instalações sem devDependencies.
 */
function loadSwaggerUi(loader = require) {
    try {
        return loader('swagger-ui-express');
    } catch (err) {
        if (err && err.code === 'MODULE_NOT_FOUND') {
            return null;
        }
        throw err;
    }
}

/**
 * Registra as rotas GET /api-docs.json e /api-docs quando habilitado e disponível.
 */
function mountSwagger(app, { env = process.env, loader = require } = {}) {
    if (!isSwaggerEnabled(env)) {
        return false;
    }

    const swaggerUi = loadSwaggerUi(loader);
    if (!swaggerUi) {
        return false;
    }

    app.get('/api-docs.json', (req, res) => {
        res.status(200).json(swaggerSpec);
    });

    app.use(
        '/api-docs',
        createSwaggerHelmetMiddleware(),
        swaggerUi.serve,
        swaggerUi.setup(swaggerSpec, {
            customSiteTitle: 'Shimã Sushi API — Documentação Swagger',
            swaggerOptions: {
                persistAuthorization: true,
                docExpansion: 'list',
            },
        })
    );

    return true;
}

module.exports = { isSwaggerEnabled, loadSwaggerUi, mountSwagger, swaggerSpec };
