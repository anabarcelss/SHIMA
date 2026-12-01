// Especificação das rotas de consulta de CEP (ViaCEP) e taxas de entrega por cidade/bairro/região

module.exports = {
    '/cep/{cep}': {
        get: {
            tags: ['CEP / ViaCEP'],
            summary: 'Consultar endereço por CEP via ViaCEP e calcular taxa de entrega',
            description:
                'Regra de negócio obrigatória: toda tela com campo de CEP utiliza o ViaCEP. Retorna os dados sanitizados do endereço obtidos no ViaCEP junto com o objeto `delivery` indicando se o bairro está na área coberta (`covered: true` + `fee` + `region`) ou se a taxa é a combinar (`to_be_arranged: true`, isolando cidades homônimas como Centro de Vila Velha vs Centro de Vitória).',
            parameters: [
                {
                    name: 'cep',
                    in: 'path',
                    required: true,
                    description: 'CEP brasileiro com 8 dígitos (aceita máscara, ex.: "29055-200").',
                    schema: { type: 'string', example: '29055-200' },
                },
            ],
            responses: {
                200: {
                    description: 'CEP localizado no ViaCEP com cálculo de taxa de entrega.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/CepLookupResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                404: { $ref: '#/components/responses/NotFound' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                503: { $ref: '#/components/responses/ServiceUnavailable' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/delivery-fees/cities': {
        get: {
            tags: ['Taxas de Entrega'],
            summary: 'Listar cidades cadastradas para entrega',
            description:
                'Retorna publicamente as cidades registradas no catálogo de entregas (ex.: Vitória/ES com os 80 bairros iniciais e Vila Velha/ES pronta para cadastro manual pelo admin).',
            responses: {
                200: {
                    description: 'Lista de cidades retornada com sucesso.',
                    content: {
                        'application/json': {
                            schema: {
                                type: 'array',
                                items: { $ref: '#/components/schemas/City' },
                            },
                        },
                    },
                },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/delivery-fees/': {
        get: {
            tags: ['Taxas de Entrega'],
            summary: 'Listar taxas de entrega por cidade, bairro e região',
            description:
                'Lista publicamente os bairros e suas taxas de entrega (aceita filtros `?cidade=`/`?city=`, `?bairro=`/`?neighborhood=`, `?regiao=`/`?region=` e paginação `?page=`/`?limit=`).',
            parameters: [
                {
                    name: 'cidade',
                    in: 'query',
                    required: false,
                    description: 'Filtra pelo nome ou ID da cidade (ex.: "Vitória" ou "Vila Velha").',
                    schema: { type: 'string', example: 'Vitória' },
                },
                {
                    name: 'bairro',
                    in: 'query',
                    required: false,
                    description: 'Filtra pelo bairro (normaliza acentos, apóstrofos e prefixos do/da).',
                    schema: { type: 'string', example: "Joana D'Arc" },
                },
                {
                    name: 'regiao',
                    in: 'query',
                    required: false,
                    description: 'Filtra pela regional administrativa (com ou sem prefixo romano, ex.: "São Pedro" ou "VII - São Pedro").',
                    schema: { type: 'string', example: 'São Pedro' },
                },
                { $ref: '#/components/parameters/PageQuery' },
                { $ref: '#/components/parameters/LimitQuery' },
            ],
            responses: {
                200: {
                    description: 'Lista de taxas de entrega.',
                    content: {
                        'application/json': {
                            schema: {
                                oneOf: [
                                    {
                                        type: 'array',
                                        items: { $ref: '#/components/schemas/DeliveryFee' },
                                    },
                                    {
                                        type: 'object',
                                        required: ['data', 'meta'],
                                        properties: {
                                            data: {
                                                type: 'array',
                                                items: { $ref: '#/components/schemas/DeliveryFee' },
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
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
        post: {
            tags: ['Taxas de Entrega'],
            summary: 'Cadastrar taxa de entrega por bairro (Admin)',
            description:
                'Cadastra um novo bairro vinculado a uma cidade (ex.: bairros de Vila Velha escolhidos manualmente pelo administrador) com região e valor da taxa (exclusivo `admin`).',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/CreateDeliveryFeeRequest' },
                    },
                },
            },
            responses: {
                201: {
                    description: 'Taxa de entrega cadastrada com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/DeliveryFee' },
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
    '/delivery-fees/{id}': {
        get: {
            tags: ['Taxas de Entrega'],
            summary: 'Buscar taxa de entrega por ID',
            description: 'Retorna publicamente os detalhes de uma taxa de entrega específica.',
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Taxa de entrega encontrada.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/DeliveryFee' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                404: { $ref: '#/components/responses/NotFound' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
        put: {
            tags: ['Taxas de Entrega'],
            summary: 'Atualizar taxa de entrega por ID (Admin)',
            description: 'Atualiza cidade, bairro, região ou valor da taxa de entrega (exclusivo `admin`).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/UpdateDeliveryFeeRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Taxa de entrega atualizada com sucesso.',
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
            tags: ['Taxas de Entrega'],
            summary: 'Excluir taxa de entrega por ID (Admin)',
            description: 'Remove uma taxa de entrega cadastrada (exclusivo `admin`).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Taxa de entrega excluída com sucesso.',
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
