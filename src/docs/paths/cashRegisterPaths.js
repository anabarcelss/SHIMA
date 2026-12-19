// Especificação das rotas de Caixa do PDV (abertura, fechamento, movimentações e histórico)

module.exports = {
    '/cash-register/current': {
        get: {
            tags: ['Caixa'],
            summary: 'Consultar caixa aberto atual e saldo (Admin)',
            description:
                'Retorna o turno de caixa aberto (`is_open`, `cashRegister`), a lista de movimentações (`movements`) e o resumo calculado separadamente para `cash_balance` (Somente Dinheiro) e `total_balance` (TUDO). Aceita `?include_reversed=true`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: 'include_reversed',
                    in: 'query',
                    required: false,
                    schema: { type: 'boolean' },
                    description: 'Quando true, inclui lançamentos estornados no array de movimentações.',
                },
            ],
            responses: {
                200: { description: 'Estado atual do caixa retornado com sucesso.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/cash-register/open': {
        post: {
            tags: ['Caixa'],
            summary: 'Abrir novo turno de caixa (Admin)',
            description:
                'Abre um novo turno de caixa com saldo inicial em dinheiro (`initial_balance`) e cria o lançamento inicial automático. Retorna 409 se já houver um caixa aberto.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: false,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            properties: {
                                initial_balance: { type: 'number', minimum: 0, example: 98.2 },
                                notes: { type: 'string', nullable: true, maxLength: 255 },
                            },
                        },
                    },
                },
            },
            responses: {
                201: { description: 'Caixa aberto com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                409: { $ref: '#/components/responses/Conflict' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/cash-register/close': {
        post: {
            tags: ['Caixa'],
            summary: 'Fechar o caixa aberto atual (Admin)',
            description:
                'Consolida os saldos finais (`cash_balance` e `total_balance`), calcula opcionalmente a conferência de gaveta (`conference: { expected_cash, counted_cash, cash_difference, status }`) quando `counted_cash` é enviado e encerra o turno atual.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: false,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            properties: {
                                counted_cash: { type: 'number', minimum: 0, example: 175.5 },
                                notes: { type: 'string', nullable: true, maxLength: 255 },
                            },
                        },
                    },
                },
            },
            responses: {
                200: { description: 'Caixa fechado com sucesso (incluindo objeto conference quando counted_cash for informado).' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                409: { $ref: '#/components/responses/Conflict' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/cash-register/movements': {
        post: {
            tags: ['Caixa'],
            summary: 'Lançar entrada (suprimento) ou saída (sangria) no caixa aberto (Admin)',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['direction', 'amount', 'description'],
                            properties: {
                                direction: { type: 'string', enum: ['in', 'out'] },
                                amount: { type: 'number', minimum: 0, exclusiveMinimum: true, example: 20 },
                                description: { type: 'string', maxLength: 255, example: 'Troco extra' },
                                payment_method: {
                                    type: 'string',
                                    description: 'Forma de pagamento da movimentação. Aceita "iFood" exclusivamente em entradas (direction="in"), sendo consolidada no Dashboard do Admin ao fechar o caixa.',
                                    example: 'Dinheiro',
                                },
                            },
                        },
                    },
                },
            },
            responses: {
                201: { description: 'Movimentação lançada com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                409: { $ref: '#/components/responses/Conflict' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/cash-register/movements/{id}': {
        delete: {
            tags: ['Caixa'],
            summary: 'Excluir lançamento do caixa aberto (Admin)',
            description: 'Remove um lançamento não-inicial do turno de caixa aberto atual.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: { description: 'Lançamento excluído com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                409: { $ref: '#/components/responses/Conflict' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/cash-register/history': {
        get: {
            tags: ['Caixa'],
            summary: 'Listar histórico paginado de turnos de caixa (Admin)',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/PageQuery' },
                { $ref: '#/components/parameters/LimitQuery' },
            ],
            responses: {
                200: { description: 'Histórico de caixas retornado com sucesso.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
};
