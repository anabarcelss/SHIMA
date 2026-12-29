// Especificação OpenAPI das rotas de opções de catálogo (complementos de peças, molhos/adicionais avulsos e ingredientes do Yakisoba)
module.exports = {
    '/catalog-options/': {
        get: {
            tags: ['Complementos e Ingredientes'],
            summary: 'Listar opções de catálogo (complementos, molhos avulsos, geleias do Big Hot e ingredientes do Yakisoba)',
            description:
                'Lista publicamente os complementos de peças (`piece_complement`), adicionais avulsos/molhos (`standalone_addon`), ingredientes do Yakisoba (`yakisoba_vegetable`, `yakisoba_protein`) e geleias exclusivas do Big Hot (`big_hot_jelly`), incluindo status `is_active` para refletir pausas no cardápio e PDV.',
            parameters: [
                {
                    name: 'type',
                    in: 'query',
                    required: false,
                    schema: {
                        type: 'string',
                        enum: [
                            'piece_complement',
                            'standalone_addon',
                            'yakisoba_vegetable',
                            'yakisoba_protein',
                            'big_hot_jelly',
                        ],
                    },
                },
                {
                    name: 'active_only',
                    in: 'query',
                    required: false,
                    schema: { type: 'boolean' },
                },
            ],
            responses: {
                200: { description: 'Lista de opções do catálogo.' },
                400: { $ref: '#/components/responses/BadRequest' },
            },
        },
        post: {
            tags: ['Complementos e Ingredientes'],
            summary: 'Criar opção de catálogo (Admin)',
            security: [{ bearerAuth: [] }],
            responses: {
                201: { description: 'Opção criada com sucesso.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                409: { description: 'Opção duplicada na mesma categoria.' },
            },
        },
    },
    '/catalog-options/{id}': {
        put: {
            tags: ['Complementos e Ingredientes'],
            summary: 'Atualizar opção de catálogo (Admin)',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: { description: 'Opção atualizada.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                409: { description: 'Nome duplicado.' },
            },
        },
        delete: {
            tags: ['Complementos e Ingredientes'],
            summary: 'Excluir opção de catálogo (Admin)',
            description:
                'Remove a opção do catálogo preservando snapshots de pedidos antigos. Retorna `409` com `affected_combos` se for padrão de algum combo, a menos que `?force=true` seja informado.',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/IdParam' },
                { name: 'force', in: 'query', required: false, schema: { type: 'boolean' } },
            ],
            responses: {
                200: { description: 'Opção excluída com sucesso.' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                409: { description: 'Opção vinculada como padrão de combo.' },
            },
        },
    },
    '/catalog-options/{id}/toggle': {
        patch: {
            tags: ['Complementos e Ingredientes'],
            summary: 'Pausar ou reativar opção de catálogo (Admin)',
            description:
                'Alterna `is_active` (ou aplica valor explícito), sincronizando automaticamente peças unitárias vinculadas e exigindo troca nos combos afetados.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: { description: 'Status atualizado com contagem de unidades e combos afetados.' },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
            },
        },
    },
};
