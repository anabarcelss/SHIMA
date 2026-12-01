// Especificação OpenAPI das rotas de relatos de erro e perfil de dispositivo (modo dev)

module.exports = {
    '/error-reports/my-device': {
        get: {
            tags: ['Relatos de Erro'],
            summary: 'Consultar perfil de dispositivo salvo do cliente autenticado',
            description: 'Disponível apenas fora de produção (`APP_ENV !== "production"`). Retorna o perfil de dispositivo salvo para o cliente autenticado ou `null`.',
            security: [{ bearerAuth: [] }],
            responses: {
                200: { description: 'Perfil de dispositivo consultado com sucesso.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
        put: {
            tags: ['Relatos de Erro'],
            summary: 'Salvar ou atualizar perfil de dispositivo do cliente autenticado',
            description: 'Disponível apenas fora de produção (`APP_ENV !== "production"`). Salva dispositivo, tipo de conexão e operadora/provedor vinculados ao `customer_id`.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['device_type', 'connection_type', 'carrier_or_provider'],
                            properties: {
                                device_type: { type: 'string', example: 'Android - Galaxy S23' },
                                connection_type: { type: 'string', enum: ['Wi-Fi', 'Dados móveis', 'Outro'], example: 'Wi-Fi' },
                                carrier_or_provider: { type: 'string', example: 'Vivo Fibra' },
                            },
                        },
                    },
                },
            },
            responses: {
                200: { description: 'Perfil de dispositivo salvo com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/error-reports/': {
        post: {
            tags: ['Relatos de Erro'],
            summary: 'Enviar relato de erro (logado ou anônimo)',
            description: 'Disponível apenas fora de produção (`APP_ENV !== "production"`). Se o cliente estiver autenticado, vincula ao `customer_id` e salva/reaproveita o perfil de dispositivo. Se deslogado (ex.: erro de cadastro ou login), exige os dados de dispositivo e aceita `contact_info` opcional.',
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['error_type', 'comment'],
                            properties: {
                                error_type: { type: 'string', enum: ['WhatsApp', 'Pedido', 'Cadastro', 'Login'], example: 'WhatsApp' },
                                comment: { type: 'string', example: 'Não recebi a confirmação do pedido no WhatsApp.' },
                                device_type: { type: 'string', example: 'iPhone 14' },
                                connection_type: { type: 'string', enum: ['Wi-Fi', 'Dados móveis', 'Outro'], example: 'Dados móveis' },
                                carrier_or_provider: { type: 'string', example: 'Claro 5G' },
                                contact_info: { type: 'string', example: '(27) 99999-0000' },
                                page_origin: { type: 'string', example: 'pagamento.html' },
                            },
                        },
                    },
                },
            },
            responses: {
                201: { description: 'Relato de erro registrado com ID próprio.' },
                400: { $ref: '#/components/responses/BadRequest' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
        get: {
            tags: ['Relatos de Erro'],
            summary: 'Listar relatos de erro (admin)',
            description: 'Exclusivo para administradores e ativo fora de produção. Suporta filtros `?error_type=`, `?status=`, `?page=` e `?limit=`.',
            security: [{ bearerAuth: [] }],
            responses: {
                200: { description: 'Lista de relatos de erro.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/error-reports/{id}': {
        get: {
            tags: ['Relatos de Erro'],
            summary: 'Detalhar relato de erro por ID (admin)',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: { description: 'Relato encontrado.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
        put: {
            tags: ['Relatos de Erro'],
            summary: 'Atualizar status do relato de erro (admin)',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['status'],
                            properties: {
                                status: { type: 'string', enum: ['Aberto', 'Em análise', 'Resolvido'] },
                            },
                        },
                    },
                },
            },
            responses: {
                200: { description: 'Status atualizado com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
        delete: {
            tags: ['Relatos de Erro'],
            summary: 'Excluir relato de erro (admin)',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: { description: 'Relato removido com sucesso.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
    },
};
