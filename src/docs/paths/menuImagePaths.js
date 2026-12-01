// Especificação das rotas dedicadas às imagens dos itens do cardápio

module.exports = {
    '/menu-images/': {
        get: {
            tags: ['Imagens do Cardápio'],
            summary: 'Listar imagens do cardápio',
            description:
                'Lista publicamente todas as imagens ou filtra por `?menu_item_id=<id>`, ordenando por `menu_item_id ASC, is_primary DESC, id ASC` (ou `is_primary DESC, id ASC` quando filtrado).',
            parameters: [
                { $ref: '#/components/parameters/MenuItemIdQuery' },
                { $ref: '#/components/parameters/PageQuery' },
                { $ref: '#/components/parameters/LimitQuery' },
            ],
            responses: {
                200: {
                    description: 'Lista de imagens retornada com sucesso.',
                    content: {
                        'application/json': {
                            schema: {
                                oneOf: [
                                    {
                                        type: 'array',
                                        items: { $ref: '#/components/schemas/MenuImage' },
                                    },
                                    {
                                        type: 'object',
                                        required: ['data', 'meta'],
                                        properties: {
                                            data: {
                                                type: 'array',
                                                items: { $ref: '#/components/schemas/MenuImage' },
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
            tags: ['Imagens do Cardápio'],
            summary: 'Criar imagem de item do cardápio (Admin)',
            description:
                'Cria uma imagem vinculada a um `menu_item_id` existente (exclusivo `admin`). Aceita `url` ou `image_url` com extensão raster permitida (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`, bloqueando `.svg`, path traversal e, em `APP_ENV=production`, exigindo `https://` sem hosts privados), define automaticamente a primeira imagem do item como `is_primary: true` e garante apenas uma principal por item.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/CreateMenuImageRequest' },
                    },
                },
            },
            responses: {
                201: {
                    description: 'Imagem criada com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/MenuImage' },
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
    '/menu-images/{id}': {
        get: {
            tags: ['Imagens do Cardápio'],
            summary: 'Buscar imagem do cardápio por ID',
            description: 'Retorna publicamente os detalhes de uma imagem específica pelo seu ID.',
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Imagem encontrada.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/MenuImage' },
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
            tags: ['Imagens do Cardápio'],
            summary: 'Atualizar imagem do cardápio (Admin)',
            description:
                'Atualiza `url`/`image_url` (exigindo extensão raster `.jpg/.jpeg/.png/.webp/.avif`, sem `.svg`/traversal e com `https://` público em produção), `is_primary` ou `menu_item_id` (exclusivo `admin`). Mantém a integridade de imagem principal única e promove automaticamente a imagem mais antiga restante quando necessário.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/UpdateMenuImageRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Imagem atualizada com sucesso.',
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
            tags: ['Imagens do Cardápio'],
            summary: 'Excluir imagem do cardápio (Admin)',
            description:
                'Exclui a imagem (exclusivo `admin`) e promove automaticamente a imagem mais antiga restante do mesmo item caso a imagem removida fosse `is_primary: true`.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Imagem excluída com sucesso.',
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
    '/menu/{id}/images/upload': {
        post: {
            tags: ['Imagens do Cardápio'],
            summary: 'Enviar arquivo de imagem do item do cardápio (Admin)',
            description:
                'Recebe o binário da imagem (JPG, PNG, WEBP ou AVIF até 5MB), valida magic bytes reais, grava em `/uploads/menu/<uuid>.<ext>` e vincula ao item do cardápio (aceita `?is_primary=true`).',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/IdParam' },
                {
                    name: 'is_primary',
                    in: 'query',
                    required: false,
                    schema: { type: 'boolean' },
                    description: 'Se true, define imediatamente a imagem enviada como principal.',
                },
            ],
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
                201: {
                    description: 'Imagem enviada e vinculada com sucesso.',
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
            },
        },
    },
};
