// Especificação das rotas de pedidos e despacho para entrega

module.exports = {
    '/pedidos/stream': {
        get: {
            tags: ['Pedidos'],
            summary: 'Stream SSE em tempo real de eventos operacionais do PDV (Admin)',
            description:
                'Abre conexão Server-Sent Events (`text/event-stream`) exclusiva para administradores autenticados via cookie `HttpOnly` (`shima_access_token`) ou cabeçalho `Authorization: Bearer`. Emite sinais leves de invalidação sem PII (`connected`, `order.created`, `order.updated`, `order.deleted`, `table.updated`, `cash_register.updated`, `store.status`, `printer.status`, `menu.updated`) e heartbeat `: ping` a cada 25s, com limites de 10 conexões por admin e 30 conexões globais.',
            security: [{ bearerAuth: [] }],
            responses: {
                200: {
                    description: 'Stream SSE conectado com sucesso.',
                    content: {
                        'text/event-stream': {
                            schema: { type: 'string' },
                        },
                    },
                },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
            },
        },
    },
    '/pedidos/mesa': {
        post: {
            tags: ['Pedidos'],
            summary: 'Enviar pedido público na mesa via QR Code (sem login nem telefone)',
            description:
                'Permite que clientes sentados na mesa enviem pedidos diretamente informando apenas o nome (`customer_name`), `table_number` e `table_token` válido. Cria o pedido com `order_type: "dine_in"`, `paid: false`, `whatsapp_status: "skipped"` e aciona impressão automática.',
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['table_number', 'table_token', 'customer_name'],
                            properties: {
                                table_number: { type: 'integer', minimum: 1 },
                                table_token: { type: 'string' },
                                customer_name: { type: 'string', minLength: 2, maxLength: 120 },
                                order_id: { type: 'integer', minimum: 1 },
                                append_to_open_order: { type: 'boolean' },
                                order_items: { type: 'array', items: { type: 'object' } },
                                unit_items: { type: 'array', items: { type: 'object' } },
                                addons: { type: 'array', items: { type: 'object' } },
                                notes: { type: 'string', nullable: true, maxLength: 1000 },
                            },
                        },
                    },
                },
            },
            responses: {
                201: { description: 'Pedido na mesa registrado com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/pedidos/mesa/{number}/fechar': {
        post: {
            tags: ['Pedidos'],
            summary: 'Fechar a conta agrupada da mesa (Admin — exige caixa aberto)',
            description:
                'Liquida todos os pedidos em aberto (`paid: false`, `order_type: "dine_in"`) da mesa especificada, marca como pagos/entregues e lança a entrada no turno de caixa aberto.',
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: 'number', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } },
            ],
            requestBody: {
                required: false,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            properties: {
                                payment_method: { type: 'string', example: 'Pix' },
                                discount_type: { type: 'string', enum: ['amount', 'percent'], example: 'percent' },
                                discount_value: { type: 'number', minimum: 0, example: 10 },
                                payments: { type: 'array', items: { type: 'object' } },
                            },
                        },
                    },
                },
            },
            responses: {
                200: { description: 'Conta da mesa fechada com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                409: { $ref: '#/components/responses/Conflict' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/pedidos/mesa/{number}/transferir': {
        post: {
            tags: ['Pedidos'],
            summary: 'Transferir ou juntar pedidos em aberto para outra mesa (Admin)',
            description:
                'Move atomicamente todos os pedidos em aberto (`paid: false`, `order_type: "dine_in"`) da mesa de origem para `target_table_number`. Quando a mesa de destino já estiver ocupada, exige `merge: true` (retornando `409` caso contrário) e emite SSE `table.updated`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: 'number', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } },
            ],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['target_table_number'],
                            properties: {
                                target_table_number: { type: 'integer', minimum: 1, example: 4 },
                                merge: { type: 'boolean', default: false, example: false },
                            },
                        },
                    },
                },
            },
            responses: {
                200: { description: 'Mesa transferida ou juntada com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                409: { $ref: '#/components/responses/Conflict' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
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
                'Por padrão, retorna apenas os pedidos do dia atual (Horário de Brasília). Para consultar todo o histórico, informe `include_history=true` ou `scope=all` (buscas diretas por `order_id` ou `search` numérico/#id também pesquisam em todo o histórico). Suporta busca por nome do cliente e/ou ID da comanda (`search`/`q`, `order_id`, `customer_name`), filtro por data específica (`date=YYYY-MM-DD`) e janela móvel de horas decorridas (`hours`, atravessando meia-noite sem cortar pelo dia). Usuários comuns (`user`) listam apenas os próprios pedidos; administradores (`admin`) visualizam todos os pedidos. Aceita `?page=` e `?limit=`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/PageQuery' },
                { $ref: '#/components/parameters/LimitQuery' },
                {
                    name: 'search',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', maxLength: 120 },
                    description: 'Busca unificada por nome do cliente (case-insensitive) ou ID da comanda (`42` ou `#42`).',
                },
                {
                    name: 'q',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', maxLength: 120 },
                    description: 'Alias para `search`.',
                },
                {
                    name: 'order_id',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', example: '42' },
                    description: 'Filtra pelo ID exato do pedido na comanda (aceita `42` ou `#42`; alias `id`).',
                },
                {
                    name: 'customer_name',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', maxLength: 120 },
                    description: 'Filtra pelo nome do cliente (parcial, case-insensitive; aliases `cliente`, `customer`).',
                },
                {
                    name: 'date',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', format: 'date', example: '2026-12-06' },
                    description: 'Filtra pedidos feitos na data específica `YYYY-MM-DD` (Horário de Brasília; alias `dia`).',
                },
                {
                    name: 'hours',
                    in: 'query',
                    required: false,
                    schema: { type: 'number', minimum: 0.01, maximum: 8760, example: 3 },
                    description: 'Filtra pedidos feitos nas últimas N horas (janela móvel que atravessa meia-noite; aliases `last_hours`, `horas`).',
                },
                {
                    name: 'include_history',
                    in: 'query',
                    required: false,
                    schema: { type: 'boolean', default: false },
                    description: 'Quando `true`, retorna todos os pedidos históricos em vez de apenas o dia atual (alias `history`).',
                },
                {
                    name: 'scope',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', enum: ['today', 'all'], default: 'today' },
                    description: 'Define o escopo padrão (`today` para dia atual em BRT usando data operacional da encomenda, `all` para todo o histórico).',
                },
                {
                    name: 'is_preorder',
                    in: 'query',
                    required: false,
                    schema: { type: 'boolean' },
                    description: 'Filtra pedidos marcados como encomenda (`true` ou `false`; alias `encomenda`).',
                },
                {
                    name: 'preorder_scope',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', enum: ['today', 'upcoming', 'active', 'all'] },
                    description: 'Escopo operacional para encomendas em ordem cronológica por `scheduled_for ASC`: `today` (de hoje), `upcoming` (próximos dias ativas), `active` (todas ativas) ou `all`.',
                },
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
            summary: 'Dashboard gerencial e inteligência de marketing/CRM do restaurante (Admin)',
            description:
                'Retorna métricas consolidadas (Horário de Brasília): resumo fixo de hoje, resumo do período (confirmado vs. pendente, descontos, entregas, ticket médio), formas de pagamento, origens, modalidades, vendas diárias, combos populares (somente combos com score ponderado), todos os itens populares e o bloco `marketing_insights` (ranking de bairros/regionais, peças do Monte seu Combo, personalizações/adicionais, horários/dias de pico e carteira CRM com VIPs, risco de churn e contas silenciosas sem expor `cpf`/`password`). Suporta atalhos, intervalo personalizado (`start_date`/`end_date`) e limiar `churn_days` (`7..180`, padrão `25`). Exclusivo `admin`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: 'period',
                    in: 'query',
                    required: false,
                    schema: {
                        type: 'string',
                        enum: ['today', '7d', '30d', 'this_month', 'last_month', 'all', 'custom'],
                        default: 'today',
                    },
                    description: 'Janela de análise para totais, quebras e ranking de combos.',
                },
                {
                    name: 'date',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', format: 'date', example: '2026-12-01' },
                    description: 'Data específica no formato YYYY-MM-DD (Horário de Brasília).',
                },
                {
                    name: 'start_date',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', format: 'date', example: '2026-12-04' },
                    description: 'Data inicial inclusiva do intervalo (YYYY-MM-DD, Horário de Brasília).',
                },
                {
                    name: 'end_date',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', format: 'date', example: '2026-12-31' },
                    description: 'Data final inclusiva do intervalo (YYYY-MM-DD, Horário de Brasília).',
                },
                {
                    name: 'churn_days',
                    in: 'query',
                    required: false,
                    schema: { type: 'integer', minimum: 7, maximum: 180, default: 25, example: 25 },
                    description: 'Quantidade mínima de dias sem pedido confirmado para classificar clientes recorrentes (2+ pedidos) em risco de churn no bloco `marketing_insights.customer_crm`.',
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
    '/pedidos/mesa/{number}/imprimir-pre-conta': {
        post: {
            tags: ['Pedidos', 'Impressão Térmica'],
            summary: 'Imprimir pré-conta consolidada com valores de uma mesa antes do pagamento (Admin)',
            description:
                'Consolida todos os pedidos em aberto da mesa em 1 única comanda com valores exibindo `PAGAMENTO: Não pago`, sem exigir caixa aberto e sem reenviar à cozinha.',
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: 'number',
                    in: 'path',
                    required: true,
                    schema: { type: 'integer', minimum: 1, maximum: 50 },
                },
            ],
            responses: {
                200: { description: 'Pré-conta consolidada enviada para a impressora térmica.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                503: { $ref: '#/components/responses/ServiceUnavailable' },
            },
        },
    },
    '/admin/orders/{id}/resend-whatsapp': {
        post: {
            tags: ['Pedidos'],
            summary: 'Reenviar notificação de WhatsApp do pedido (Admin)',
            description:
                'Aciona manualmente o bot de WhatsApp para reenviar a notificação do pedido (automática pelo status ou explícita via `type`), gravando `whatsapp_status` (`sent`/`failed`) e `whatsapp_error`.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: false,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/ResendWhatsAppRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Mensagem reenviada com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/ResendWhatsAppResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                503: { $ref: '#/components/responses/ServiceUnavailable' },
                504: { description: 'Timeout aguardando resposta do Bot WhatsApp.' },
            },
        },
    },
};
