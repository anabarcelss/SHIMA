// Especificação OpenAPI das rotas de CRUD e configuração de Motoboys (/couriers)

const courierPaths = {
    '/couriers/': {
        get: {
            tags: ['Motoboys'],
            summary: 'Listar colaboradores e folha de ganhos/a pagar (Admin)',
            description:
                'Retorna colaboradores cadastrados com cargo (`role_title`), valor da diária (`daily_rate`), resumo do período (`period_summary`: dias trabalhados, diárias, taxas de entrega, bônus, total ganho) e livro-razão `payable_summary` (total ganho, já pago e pendente a pagar). Suporta `?active_only=true`, `?delivery_only=true`, `?role_title=...`, `?period=...` e `?start_date=&end_date=`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: 'active_only',
                    in: 'query',
                    required: false,
                    schema: { type: 'boolean' },
                    description: 'Quando `true`, lista apenas colaboradores ativos.',
                },
                {
                    name: 'delivery_only',
                    in: 'query',
                    required: false,
                    schema: { type: 'boolean' },
                    description: 'Quando `true`, filtra apenas cargos de entrega (Motoboy/Entregador) para uso no PDV.',
                },
                {
                    name: 'role_title',
                    in: 'query',
                    required: false,
                    schema: { type: 'string' },
                    description: 'Filtra colaboradores pelo cargo exato.',
                },
                {
                    name: 'period',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', enum: ['today', '7d', '30d', 'this_month', 'last_month', 'all', 'custom'] },
                    description: 'Período de apuração de `period_summary`.',
                },
                {
                    name: 'start_date',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', format: 'date' },
                },
                {
                    name: 'end_date',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', format: 'date' },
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
                                role_title: { type: 'string', default: 'Motoboy' },
                                daily_rate: { type: 'number', default: 0 },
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
                                role_title: { type: 'string', default: 'Motoboy' },
                                daily_rate: { type: 'number', default: 0 },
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
    '/couriers/{id}/work-logs': {
        get: {
            tags: ['Motoboys'],
            summary: 'Listar diárias e bônus de um colaborador (Admin)',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: { description: 'Lista de dias trabalhados e bônus do colaborador.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
        post: {
            tags: ['Motoboys'],
            summary: 'Registrar dia trabalhado (diária + bônus) do colaborador (Admin)',
            description: 'Registra presença e snapshot da diária + bônus opcional em uma data (`409` se já houver registro na mesma data).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            properties: {
                                work_date: { type: 'string', format: 'date' },
                                daily_rate: { type: 'number' },
                                bonus_amount: { type: 'number' },
                                notes: { type: 'string', nullable: true },
                            },
                        },
                    },
                },
            },
            responses: {
                201: { description: 'Diária registrada com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                409: { description: 'Já existe presença registrada nessa data.' },
            },
        },
    },
    '/couriers/{id}/work-logs/{logId}': {
        put: {
            tags: ['Motoboys'],
            summary: 'Atualizar diária/bônus de um colaborador (Admin)',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/IdParam' },
                { name: 'logId', in: 'path', required: true, schema: { type: 'integer' } },
            ],
            responses: {
                200: { description: 'Diária atualizada.' },
                400: { $ref: '#/components/responses/BadRequest' },
                404: { $ref: '#/components/responses/NotFound' },
                409: { description: 'Conflito de data duplicada.' },
            },
        },
        delete: {
            tags: ['Motoboys'],
            summary: 'Remover lançamento de diária (Admin)',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/IdParam' },
                { name: 'logId', in: 'path', required: true, schema: { type: 'integer' } },
            ],
            responses: {
                200: { description: 'Diária removida.' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/couriers/{id}/payments': {
        get: {
            tags: ['Motoboys'],
            summary: 'Listar pagamentos (abatimentos de A Pagar) de um colaborador (Admin)',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: { description: 'Lista de pagamentos efetuados ao colaborador.' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
        post: {
            tags: ['Motoboys'],
            summary: 'Registrar pagamento / acerto ao colaborador (Admin)',
            description: 'Registra pagamento parcial ou total que abate automaticamente do saldo pendente (A Pagar) do colaborador.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['amount'],
                            properties: {
                                payment_date: { type: 'string', format: 'date' },
                                amount: { type: 'number' },
                                payment_method: { type: 'string', default: 'Dinheiro' },
                                notes: { type: 'string', nullable: true },
                            },
                        },
                    },
                },
            },
            responses: {
                201: { description: 'Pagamento registrado com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/couriers/{id}/payments/{paymentId}': {
        delete: {
            tags: ['Motoboys'],
            summary: 'Estornar/remover pagamento de um colaborador (Admin)',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/IdParam' },
                { name: 'paymentId', in: 'path', required: true, schema: { type: 'integer' } },
            ],
            responses: {
                200: { description: 'Pagamento removido e saldo pendente recalculado.' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
    },
};

module.exports = courierPaths;
