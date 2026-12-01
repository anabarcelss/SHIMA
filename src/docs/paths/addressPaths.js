// Especificação das rotas de endereços dos clientes

module.exports = {
    '/addresses/': {
        get: {
            tags: ['Endereços'],
            summary: 'Listar endereços',
            description:
                'Usuários comuns (`user`) listam apenas os próprios endereços em ordem crescente de ID; administradores (`admin`) listam todos os endereços cadastrados. Aceita `?page=` e `?limit=`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/PageQuery' },
                { $ref: '#/components/parameters/LimitQuery' },
            ],
            responses: {
                200: {
                    description: 'Lista de endereços retornada com sucesso.',
                    content: {
                        'application/json': {
                            schema: {
                                oneOf: [
                                    {
                                        type: 'array',
                                        items: { $ref: '#/components/schemas/Address' },
                                    },
                                    {
                                        type: 'object',
                                        required: ['data', 'meta'],
                                        properties: {
                                            data: {
                                                type: 'array',
                                                items: { $ref: '#/components/schemas/Address' },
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
        post: {
            tags: ['Endereços'],
            summary: 'Cadastrar novo endereço nomeado (com auto-preenchimento ViaCEP)',
            description:
                'Cria um endereço nomeado (`name`/`apelido`/`label`, padrão `"Principal"`) vinculado ao usuário autenticado (ou ao `customer_id` informado quando `admin`) e atualiza automaticamente o resumo `customers.address`. O cliente pode cadastrar múltiplos endereços. Regra do ViaCEP: caso `rua`, `bairro`, `cidade` ou `estado` sejam omitidos junto a `CEP` + `numero_casa`, o servidor consulta o ViaCEP automaticamente.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/CreateAddressRequest' },
                        examples: {
                            padrao: {
                                summary: 'Endereço vinculado ao usuário do JWT',
                                value: {
                                    CEP: '29010-000',
                                    estado: 'ES',
                                    rua: 'Rua das Flores',
                                    numero_casa: '200',
                                    bairro: 'Centro',
                                    cidade: 'Vitória',
                                    referencia: 'Próximo à praça',
                                },
                            },
                            aliasCepMinusculo: {
                                summary: 'Endereço usando alias `cep` minúsculo',
                                value: {
                                    cep: '29100-110',
                                    estado: 'es',
                                    rua: 'Av. Champagnat',
                                    numero_casa: 120,
                                    bairro: 'Praia da Costa',
                                    cidade: 'Vila Velha',
                                },
                            },
                        },
                    },
                },
            },
            responses: {
                201: {
                    description: 'Endereço cadastrado com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/Address' },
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
    '/addresses/{id}': {
        get: {
            tags: ['Endereços'],
            summary: 'Buscar endereço por ID',
            description: 'Retorna um endereço específico. Permitido apenas ao dono do endereço ou a um administrador (`requireAddressOwnerOrAdmin`).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Endereço encontrado.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/Address' },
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
            tags: ['Endereços'],
            summary: 'Atualizar endereço por ID',
            description: 'Atualiza parcialmente um endereço do próprio cliente (ou qualquer endereço como `admin`) e ressincroniza `customers.address`.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/AddressPartialInput' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Endereço atualizado com sucesso.',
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
            tags: ['Endereços'],
            summary: 'Excluir endereço por ID',
            description: 'Remove o endereço (dono ou `admin`) e atualiza o resumo `customers.address` com o próximo endereço mais antigo (ou `null` se não houver mais endereços).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Endereço removido com sucesso.',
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
};
