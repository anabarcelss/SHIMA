// Especificação das rotas do cardápio e rotas aninhadas de imagens e peças unitárias
const { createUnitCrudPaths } = require('./unitPaths.js');

module.exports = {
    '/menu/': {
        get: {
            tags: ['Cardápio'],
            summary: 'Listar itens do cardápio',
            description:
                'Lista publicamente os itens do cardápio ordenados por ID (ou por relevância quando `?search=` for informado), incluindo `images`. Suporta busca Full-Text por nome, categoria, ingredientes ou ID (`?search=` / `?q=`), filtro de destaques (`?featured=true|false`) e paginação (`?page=` e `?limit=`).',
            parameters: [
                { $ref: '#/components/parameters/PageQuery' },
                { $ref: '#/components/parameters/LimitQuery' },
                {
                    name: 'featured',
                    in: 'query',
                    required: false,
                    schema: { type: 'boolean' },
                    description: 'Quando `true`, retorna apenas os destaques da Home ordenados por `featured_order`.',
                },
                {
                    name: 'search',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', maxLength: 120 },
                    description: 'Busca Full-Text por nome, categoria ou ingredientes, ou por ID exato (`4` ou `#4`).',
                },
                {
                    name: 'q',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', maxLength: 120 },
                    description: 'Alias para `search`.',
                },
            ],
            responses: {
                200: {
                    description: 'Lista de itens do cardápio.',
                    content: {
                        'application/json': {
                            schema: {
                                oneOf: [
                                    {
                                        type: 'array',
                                        items: { $ref: '#/components/schemas/MenuItem' },
                                    },
                                    {
                                        type: 'object',
                                        required: ['data', 'meta'],
                                        properties: {
                                            data: {
                                                type: 'array',
                                                items: { $ref: '#/components/schemas/MenuItem' },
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
            tags: ['Cardápio'],
            summary: 'Criar item do cardápio (Admin)',
            description:
                'Cria um novo item no cardápio (exclusivo `admin`). Aceita imagens opcionais via `images` (array de URLs ou objetos, máx. 20) ou `image_url` (string única) com extensão raster (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`; em produção exige `https://` sem hosts privados); se nenhuma imagem tiver `is_primary: true`, a primeira é marcada automaticamente como principal.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/CreateMenuItemRequest' },
                        examples: {
                            comListaImagens: {
                                summary: 'Item completo com array `images`',
                                value: {
                                    name: 'Combo Salmão Premium',
                                    category: 'Combo Premium',
                                    ingredients: 'Salmão fresco, atum e camarão',
                                    price: 110,
                                    description: '50 peças especiais do chef',
                                    quantity: 50,
                                    stock: 15,
                                    images: [
                                        { url: 'https://cdn.example.com/combo-capa.jpg', is_primary: true },
                                        'https://cdn.example.com/combo-detalhe.jpg',
                                    ],
                                },
                            },
                            comImageUrlSimples: {
                                summary: 'Item com atalho `image_url`',
                                value: {
                                    name: 'Temaki Salmão',
                                    category: 'Combos Simples',
                                    price: 45,
                                    image_url: 'https://cdn.example.com/temaki.jpg',
                                },
                            },
                            semImagens: {
                                summary: 'Item mínimo sem imagens',
                                value: {
                                    name: 'Hot Roll 20 peças',
                                    price: 48,
                                },
                            },
                        },
                    },
                },
            },
            responses: {
                201: {
                    description: 'Item do cardápio criado com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/MenuItem' },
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
    '/menu/{id}': {
        get: {
            tags: ['Cardápio'],
            summary: 'Buscar item do cardápio por ID',
            description: 'Retorna os detalhes públicos de um item específico do cardápio com suas imagens ordenadas.',
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Item do cardápio encontrado.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/MenuItem' },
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
            tags: ['Cardápio'],
            summary: 'Atualizar item do cardápio (Admin)',
            description: 'Atualiza os campos de um item existente do cardápio (exclusivo `admin`).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/UpdateMenuItemRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Item atualizado com sucesso.',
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
            tags: ['Cardápio'],
            summary: 'Excluir item do cardápio (Admin)',
            description:
                'Remove o item do cardápio e suas imagens vinculadas em cascata (`ON DELETE CASCADE`). Retorna `409` caso existam pedidos referenciando o item.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Item excluído com sucesso.',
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
                409: { $ref: '#/components/responses/Conflict' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/menu/{id}/units': {
        put: {
            tags: ['Cardápio'],
            summary: 'Definir peças unitárias vinculadas ao combo (Admin)',
            description:
                'Substitui atomicamente as peças unitárias (`menu_item_units`) que compõem o combo `{id}`. Pausar qualquer uma dessas peças pausa o combo automaticamente.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            required: ['unit_ids'],
                            properties: {
                                unit_ids: {
                                    type: 'array',
                                    items: { type: 'integer', minimum: 1 },
                                },
                            },
                        },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Vínculos de peças atualizados com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/MenuItem' },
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
    '/menu/{id}/images': {
        get: {
            tags: ['Cardápio', 'Imagens do Cardápio'],
            summary: 'Listar imagens de um item do cardápio',
            description: 'Lista publicamente as imagens associadas ao item informado, ordenadas por `is_primary DESC, id ASC`. Retorna `404` se o item não existir.',
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Lista de imagens do item.',
                    content: {
                        'application/json': {
                            schema: {
                                type: 'array',
                                items: { $ref: '#/components/schemas/MenuImage' },
                            },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                404: { $ref: '#/components/responses/NotFound' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
        post: {
            tags: ['Cardápio', 'Imagens do Cardápio'],
            summary: 'Adicionar imagem a um item do cardápio (Admin)',
            description:
                'Adiciona uma nova imagem vinculada ao item `{id}` (exclusivo `admin`), exigindo extensão raster (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`; em produção exige `https://` sem hosts privados). A primeira imagem do item é marcada automaticamente com `is_primary: true`; enviar `is_primary: true` desmarca a principal anterior.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/CreateNestedMenuImageRequest' },
                    },
                },
            },
            responses: {
                201: {
                    description: 'Imagem adicionada ao item com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/MenuImage' },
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
    },
    '/menu/destaques': {
        get: {
            tags: ['Cardápio'],
            summary: 'Listar combos mais vendidos (aba Destaques automática)',
            description:
                'Retorna automaticamente os Top N combos mais vendidos usando a base temporal e limite configurados em `/store/highlights-config` (padrão 30 dias / Top 8), com score ponderado (pedidos distintos + unidades amortecidas + recência em janelas móveis), excluindo pedidos Cancelados, Pendentes e itens sem estoque.',
            parameters: [
                {
                    name: 'limit',
                    in: 'query',
                    required: false,
                    schema: { type: 'integer', minimum: 1, maximum: 20, default: 8 },
                },
            ],
            responses: {
                200: { description: 'Ranking automático dos combos mais vendidos.' },
                400: { $ref: '#/components/responses/BadRequest' },
            },
        },
    },
    '/menu/{id}/complement-groups': {
        put: {
            tags: ['Cardápio', 'Complementos e Ingredientes'],
            summary: 'Configurar grupos de complementos personalizáveis de um combo (Admin)',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: { description: 'Grupos de complementos atualizados com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    ...createUnitCrudPaths('/menu/pecas', '/menu/pecas/{id}', ['Cardápio', 'Unidades']),
};
