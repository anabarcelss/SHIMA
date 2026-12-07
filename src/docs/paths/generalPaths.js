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
                                    restaurantOpen: { type: 'boolean', example: true },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
    '/store/status': {
        get: {
            tags: ['Geral'],
            summary: 'Consultar se o restaurante está aberto ou fechado',
            description: 'Retorna o estado atual de atendimento do restaurante (`is_open`) e eventual mensagem de fechamento.',
            responses: {
                200: {
                    description: 'Estado atual do restaurante.',
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    id: { type: 'integer', example: 1 },
                                    is_open: { type: 'boolean', example: true },
                                    closed_message: { type: 'string', nullable: true, example: null },
                                },
                            },
                        },
                    },
                },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
        put: {
            tags: ['Geral'],
            summary: 'Abrir ou fechar o restaurante (Admin)',
            description: 'Atualiza o status operacional do restaurante (`is_open`). Quando fechado, o middleware exclusivo de envio de pedidos bloqueia pedidos normais de clientes com 403 (`RESTAURANT_CLOSED`), liberando apenas encomendas (`is_preorder: true`) para avaliação do admin.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['is_open'],
                            properties: {
                                is_open: { type: 'boolean', example: false },
                                closed_message: { type: 'string', nullable: true, maxLength: 255, example: 'Voltamos às 18h30.' },
                            },
                        },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Status atualizado com sucesso.',
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/store/schedule': {
        put: {
            tags: ['Geral'],
            summary: 'Configurar grade semanal de horários automáticos (Admin)',
            description:
                'Define os dias da semana e turnos de funcionamento automático no Horário de Brasília (`America/Sao_Paulo`), permitindo múltiplos turnos por dia e fechamento em dias específicos.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['auto_schedule_enabled', 'business_hours'],
                            properties: {
                                auto_schedule_enabled: { type: 'boolean', example: true },
                                business_hours: {
                                    type: 'object',
                                    description: 'Mapa dos dias 0 (Domingo) a 6 (Sábado) com enabled e shifts [{ open, close }].',
                                },
                            },
                        },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Grade semanal de horários atualizada com sucesso.',
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
};
