// Especificação das rotas de pedidos e despacho para entrega

module.exports = {
    '/pedidos/': {
        post: {
            tags: ['Pedidos'],
            summary: 'Criar novo pedido',
            description:
                'Cria um pedido vinculado ao cliente autenticado (apenas `admin` pode informar `customer_id` de outro cliente). Aceita `order_items`/`order_items_id` (cardápio), `unit_items` (peças unitárias da tabela `units`), `addons` (adicionais do catálogo canônico) e `address_id` (seleção de um dos endereços do cliente). Quando `address_id` é informado, a taxa de entrega (`delivery_fee`) é calculada no servidor pelo bairro/cidade e somada automaticamente ao `total_amount` (ou marcada como a combinar quando fora da tabela). O `status` inicial é definido em `"Confirmado"` para Dinheiro/Cartão/Voucher e `"Pendente"` para `"Pix"`.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/CreateOrderRequest' },
                        examples: {
                            pedidoPadrao: {
                                summary: 'Pedido padrão com quantidade e Pix',
                                value: {
                                    order_items_id: 1,
                                    quantity: 2,
                                    payment_method: 'Pix',
                                },
                            },
                            pedidoComboPersonalizado: {
                                summary: 'Monte seu Combo (unit_items + addons precificados no servidor)',
                                value: {
                                    unit_items: [
                                        { unit_id: 1, quantity: 4 },
                                        { unit_id: 2, quantity: 2 },
                                    ],
                                    addons: [{ name: 'Molho tarê', quantity: 1 }],
                                    payment_method: 'Pix',
                                },
                            },
                            pedidoComAliasECamposApp: {
                                summary: 'Pedido com alias paymentMethod e metadados de entrega do app',
                                value: {
                                    order_items_id: 1,
                                    quantity: 1,
                                    paymentMethod: 'Cartão Crédito',
                                    address: 'Rua das Flores',
                                    addressNumber: '200',
                                    estimatedTime: '30 a 40 min',
                                    deliveryFee: 0,
                                },
                            },
                        },
                    },
                },
            },
            responses: {
                201: {
                    description: 'Pedido criado com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/Order' },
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
        get: {
            tags: ['Pedidos'],
            summary: 'Listar pedidos',
            description:
                'Usuários comuns (`user`) listam apenas os próprios pedidos; administradores (`admin`) visualizam todos os pedidos cadastrados, incluindo `order_items`. Aceita `?page=` e `?limit=`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/PageQuery' },
                { $ref: '#/components/parameters/LimitQuery' },
            ],
            responses: {
                200: {
                    description: 'Lista de pedidos retornada com sucesso.',
                    content: {
                        'application/json': {
                            schema: {
                                oneOf: [
                                    {
                                        type: 'array',
                                        items: { $ref: '#/components/schemas/Order' },
                                    },
                                    {
                                        type: 'object',
                                        required: ['data', 'meta'],
                                        properties: {
                                            data: {
                                                type: 'array',
                                                items: { $ref: '#/components/schemas/Order' },
                                            },
                                            meta: { $ref: '#/components/schemas/PaginationMeta' },
                                        },
                                    },
                                ],
                            },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/pedidos/dashboard': {
        get: {
            tags: ['Pedidos'],
            summary: 'Dashboard gerencial do restaurante (Admin)',
            description:
                'Retorna métricas consolidadas (Horário de Brasília): quantidade de pedidos do dia, soma total de pedidos, ticket médio, pedidos pendentes e cancelados, distribuição por formas de pagamento e combos/itens mais populares. Exclusivo `admin`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: 'period',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', enum: ['today', '7d', '30d', 'all'], default: 'today' },
                    description: 'Janela de análise para totais, formas de pagamento e ranking de combos.',
                },
                {
                    name: 'date',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', format: 'date', example: '2026-12-01' },
                    description: 'Data específica no formato YYYY-MM-DD (Horário de Brasília).',
                },
            ],
            responses: {
                200: {
                    description: 'Métricas do dashboard administrativo.',
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/pedidos/despachar-ultimo': {
        patch: {
            tags: ['Pedidos'],
            summary: 'Despachar último pedido pendente (Admin)',
            description:
                'Seleciona o pedido pendente de maior ID (`status` diferente de `"Saiu para entrega"`, `"Entregue"` e `"Cancelado"`), altera seu status para `"Saiu para entrega"` e envia a notificação automática via WhatsApp Web para o telefone cadastrado do cliente (exclusivo `admin`).',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: false,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/DispatchOrderRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Último pedido pendente liberado para entrega e cliente notificado.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/DispatchOrderResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                503: { $ref: '#/components/responses/ServiceUnavailable' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/pedidos/{id}/despachar': {
        patch: {
            tags: ['Pedidos'],
            summary: 'Despachar pedido específico por ID (Admin)',
            description:
                'Libera o pedido `{id}` para entrega (`status` → `"Saiu para entrega"`) e envia notificação via WhatsApp Web para o cliente (exclusivo `admin`). Rejeita pedidos cancelados ou já despachados sem `forceResend: true`.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: false,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/DispatchOrderRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Pedido liberado para entrega e cliente notificado.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/DispatchOrderResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                503: { $ref: '#/components/responses/ServiceUnavailable' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/pedidos/{id}/acompanhar-whatsapp': {
        post: {
            tags: ['Pedidos'],
            summary: 'Acompanhar pedido pelo WhatsApp',
            description:
                'Aciona o bot do WhatsApp para enviar os detalhes não-sensíveis do pedido `{id}` para o telefone do próprio cliente dono do pedido (ou acessado pelo admin).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Resumo do pedido enviado via WhatsApp.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/TrackOrderWhatsappResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                503: { $ref: '#/components/responses/ServiceUnavailable' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/pedidos/{id}': {
        get: {
            tags: ['Pedidos'],
            summary: 'Buscar pedido por ID',
            description: 'Retorna os detalhes de um pedido específico. Permitido apenas ao dono do pedido (`customer_id`) ou a um administrador (`requireOrderOwnerOrAdmin`).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Pedido encontrado.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/Order' },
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
            tags: ['Pedidos'],
            summary: 'Atualizar pedido por ID (Admin)',
            description:
                'Atualiza campos de um pedido existente (exclusivo `admin`). Quando o status transiciona para `"Confirmado"` ou `"Saiu para entrega"`, tenta notificar o cliente no WhatsApp automaticamente via bot.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/UpdateOrderRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Pedido atualizado com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/UpdateSuccessResponse' },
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
            tags: ['Pedidos'],
            summary: 'Excluir pedido por ID (Admin)',
            description: 'Remove um pedido do banco de dados (exclusivo `admin`).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Pedido excluído com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/DeleteSuccessResponse' },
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
    '/pedidos/pendentes-impressao': {
        get: {
            tags: ['Impressão Térmica'],
            summary: 'Listar pedidos pendentes de impressão (Agente Local)',
            description:
                'Retorna jobs pendentes de impressão (via Cozinha ou Motoboy ainda não confirmada) para pedidos confirmados nas últimas 12 horas. Autenticado pelo cabeçalho `x-print-agent-token`.',
            responses: {
                200: { description: 'Lista de jobs pendentes retornada.' },
                401: { $ref: '#/components/responses/Unauthorized' },
            },
        },
    },
    '/pedidos/{id}/imprimir': {
        post: {
            tags: ['Impressão Térmica'],
            summary: 'Imprimir ou reimprimir comanda de pedido (Admin)',
            description:
                'Envia comando manual para o agente de impressão imprimir a via da Cozinha (`kitchen`), Motoboy (`delivery`) ou ambas (`both`), atualizando opcionalmente `courier_name` e `estimated_delivery_at`.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: { description: 'Impressão confirmada pelo agente.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                502: { description: 'Erro na impressora térmica.' },
                503: { description: 'Agente de impressão offline.' },
            },
        },
    },
    '/impressora/status': {
        get: {
            tags: ['Impressão Térmica'],
            summary: 'Consultar status do agente e configuração da impressora (Admin)',
            security: [{ bearerAuth: [] }],
            responses: {
                200: { description: 'Status e configuração retornados.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
            },
        },
    },
    '/impressora/config': {
        put: {
            tags: ['Impressão Térmica'],
            summary: 'Atualizar configuração de papel e tempo padrão de entrega (Admin)',
            security: [{ bearerAuth: [] }],
            responses: {
                200: { description: 'Configuração atualizada.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
            },
        },
    },
};
