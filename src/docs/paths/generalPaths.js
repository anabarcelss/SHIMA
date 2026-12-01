// Especificação das rotas gerais da API

module.exports = {
    '/': {
        get: {
            tags: ['Geral'],
            summary: 'Verificar status da API',
            description: 'Rota raiz pública utilizada para verificar se a Shimã Sushi API está ativa.',
            responses: {
                200: {
                    description: 'API respondendo normalmente.',
                    content: {
                        'text/html': {
                            schema: { type: 'string', example: 'Shimã Sushi API' },
                        },
                        'text/plain': {
                            schema: { type: 'string', example: 'Shimã Sushi API' },
                        },
                    },
                },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/app-config': {
        get: {
            tags: ['Geral'],
            summary: 'Consultar flags públicas de ambiente',
            description: 'Retorna flags públicas não-sensíveis indicando se o ambiente está em desenvolvimento e se o recurso de relatos de erro e o Swagger estão ativos.',
            responses: {
                200: {
                    description: 'Configurações públicas do ambiente.',
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    environment: { type: 'string', example: 'development' },
                                    isDevelopment: { type: 'boolean', example: true },
                                    errorReportsEnabled: { type: 'boolean', example: true },
                                    swaggerEnabled: { type: 'boolean', example: true },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
};
