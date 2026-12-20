// Especificação das rotas de peças unitárias (Monte seu Combo)

function createUnitCrudPaths(collectionPath, itemPath, tags = ['Unidades']) {
    return {
        [collectionPath]: {
            get: {
                tags,
                summary: 'Listar peças unitárias',
                description:
                    'Lista publicamente as peças unitárias ordenadas por ID, com filtro opcional por `?category=` ou `?categoria=`.',
                parameters: [
                    { $ref: '#/components/parameters/UnitCategoryQuery' },
                    { $ref: '#/components/parameters/UnitCategoriaQuery' },
                    { $ref: '#/components/parameters/PageQuery' },
                    { $ref: '#/components/parameters/LimitQuery' },
                ],
                responses: {
                    200: {
                        description: 'Lista de peças unitárias.',
                        content: {
                            'application/json': {
                                schema: {
                                    oneOf: [
                                        {
                                            type: 'array',
                                            items: { $ref: '#/components/schemas/Unit' },
                                        },
                                        {
                                            type: 'object',
                                            required: ['data', 'meta'],
                                            properties: {
                                                data: {
                                                    type: 'array',
                                                    items: { $ref: '#/components/schemas/Unit' },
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
                tags,
                summary: 'Criar peça unitária (Admin)',
                description:
                    'Cadastra uma nova peça unitária para seleção avulsa ou seção Monte seu Combo (exclusivo `admin`).',
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/CreateUnitRequest' },
                        },
                    },
                },
                responses: {
                    201: {
                        description: 'Peça unitária criada com sucesso.',
                        content: {
                            'application/json': {
                                schema: { $ref: '#/components/schemas/Unit' },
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
        [itemPath]: {
            get: {
                tags,
                summary: 'Buscar peça unitária por ID',
                description: 'Retorna publicamente uma peça unitária específica pelo ID.',
                parameters: [{ $ref: '#/components/parameters/IdParam' }],
                responses: {
                    200: {
                        description: 'Peça unitária encontrada.',
                        content: {
                            'application/json': {
                                schema: { $ref: '#/components/schemas/Unit' },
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
                tags,
                summary: 'Atualizar peça unitária (Admin)',
                description: 'Atualiza campos de uma peça unitária existente (exclusivo `admin`).',
                security: [{ bearerAuth: [] }],
                parameters: [{ $ref: '#/components/parameters/IdParam' }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/UpdateUnitRequest' },
                        },
                    },
                },
                responses: {
                    200: {
                        description: 'Peça unitária atualizada com sucesso.',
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
                tags,
                summary: 'Excluir peça unitária (Admin)',
                description: 'Remove uma peça unitária pelo ID (exclusivo `admin`).',
                security: [{ bearerAuth: [] }],
                parameters: [{ $ref: '#/components/parameters/IdParam' }],
                responses: {
                    200: {
                        description: 'Peça unitária excluída com sucesso.',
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
        [`${itemPath}/image/upload`]: {
            post: {
                tags,
                summary: 'Enviar foto da peça unitária (Admin)',
                description:
                    'Recebe arquivo binário de imagem raster (JPG, PNG, WEBP ou AVIF, até 5MB), valida magic bytes reais, grava em `/uploads/menu/` e atualiza `image_url` da peça (exclusivo `admin`).',
                security: [{ bearerAuth: [] }],
                parameters: [{ $ref: '#/components/parameters/IdParam' }],
                requestBody: {
                    required: true,
                    content: {
                        'image/jpeg': { schema: { type: 'string', format: 'binary' } },
                        'image/png': { schema: { type: 'string', format: 'binary' } },
                        'image/webp': { schema: { type: 'string', format: 'binary' } },
                        'image/avif': { schema: { type: 'string', format: 'binary' } },
                    },
                },
                responses: {
                    200: {
                        description: 'Foto da peça atualizada com sucesso.',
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
        },
        [`${itemPath}/toggle`]: {
            patch: {
                tags,
                summary: 'Pausar ou reativar peça unitária (Admin)',
                description:
                    'Alterna `is_active` da peça unitária (exclusivo `admin`). Pausar uma peça pausa automaticamente os combos vinculados a ela em `menu_item_units` preservando o estoque original.',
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
                        description: 'Peça atualizada com lista de combos afetados.',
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
}

const unitPaths = createUnitCrudPaths('/units/', '/units/{id}', ['Unidades']);
Object.defineProperty(unitPaths, 'createUnitCrudPaths', {
    value: createUnitCrudPaths,
    enumerable: false,
});

module.exports = unitPaths;
