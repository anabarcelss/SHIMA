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
};
