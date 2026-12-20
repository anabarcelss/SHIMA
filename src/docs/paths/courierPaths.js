// Especificação OpenAPI das rotas de CRUD e configuração de Motoboys (/couriers)

const courierPaths = {
    '/couriers/': {
        get: {
            tags: ['Motoboys'],
            summary: 'Listar motoboys cadastrados (Admin)',
            description:
                'Retorna todos os motoboys com totais históricos de entregas, taxas e valor recebido do SHIMA. Aceita `?active_only=true`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: 'active_only',
                    in: 'query',
                    required: false,
                    schema: { type: 'boolean' },
                    description: 'Quando `true`, lista apenas motoboys ativos.',
                },
            ],
            responses: {
                200: {
                    description: 'Lista de motoboys.',
                    content: {
                        'application/json': {
                            schema: {
                                type: 'array',
                                items: { type: 'object' },
                            },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
        post: {
            tags: ['Motoboys'],
            summary: 'Cadastrar motoboy (Admin)',
            description:
                'Cadastra um novo motoboy. Se `is_default: true`, desmarca automaticamente qualquer outro motoboy padrão.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['name'],
                            properties: {
                                name: { type: 'string' },
                                phone: { type: 'string', nullable: true },
                                notes: { type: 'string', nullable: true },
                                is_active: { type: 'boolean' },
                                is_default: { type: 'boolean' },
                            },
                        },
                    },
                },
            },
            responses: {
                201: {
                    description: 'Motoboy cadastrado com sucesso.',
                    content: {
                        'application/json': {
                            schema: { type: 'object' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/couriers/{id}': {
        get: {
            tags: ['Motoboys'],
            summary: 'Buscar motoboy e histórico de entregas (Admin)',
            description: 'Retorna os dados do motoboy, totais acumulados e entregas vinculadas.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Motoboy encontrado com entregas realizadas.',
                    content: {
                        'application/json': {
                            schema: { type: 'object' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
        put: {
            tags: ['Motoboys'],
            summary: 'Atualizar motoboy (Admin)',
            description: 'Atualiza cadastro, status ativo ou definição de padrão do motoboy.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            properties: {
                                name: { type: 'string' },
                                phone: { type: 'string', nullable: true },
                                notes: { type: 'string', nullable: true },
                                is_active: { type: 'boolean' },
                                is_default: { type: 'boolean' },
                            },
                        },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Motoboy atualizado com sucesso.',
                    content: {
                        'application/json': {
                            schema: { type: 'object' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
        delete: {
            tags: ['Motoboys'],
            summary: 'Excluir motoboy (Admin)',
            description:
                'Remove o cadastro do motoboy preservando pedidos históricos (`orders.courier_id` vira `NULL` e `courier_name` permanece).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Motoboy removido com sucesso.',
                    content: {
                        'application/json': {
                            schema: { type: 'object' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/couriers/{id}/toggle': {
        patch: {
            tags: ['Motoboys'],
            summary: 'Pausar ou reativar motoboy (Admin)',
            description: 'Alterna `is_active`. Se desativado, remove automaticamente a marcação `is_default`.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: false,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            properties: {
                                is_active: { type: 'boolean' },
                            },
                        },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Status do motoboy atualizado.',
                    content: {
                        'application/json': {
                            schema: { type: 'object' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/couriers/{id}/default': {
        patch: {
            tags: ['Motoboys'],
            summary: 'Definir motoboy padrão para entregas (Admin)',
            description:
                'Marca um motoboy ativo como padrão para novas entregas (site e PDV), desmarcando os demais.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: false,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            properties: {
                                is_default: { type: 'boolean' },
                            },
                        },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Motoboy padrão atualizado.',
                    content: {
                        'application/json': {
                            schema: { type: 'object' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
};

module.exports = courierPaths;
