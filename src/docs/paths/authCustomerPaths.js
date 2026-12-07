// Especificação das rotas de autenticação e gerenciamento de clientes

const registerOperation = (summary, description) => ({
    tags: ['Autenticação'],
    summary,
    description,
    requestBody: {
        required: true,
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/RegisterCustomerRequest' },
                examples: {
                    enderecoAninhado: {
                        summary: 'Cadastro canônico com objeto address',
                        value: {
                            name: 'João da Silva',
                            password: 'SenhaForte123!',
                            repeatPassword: 'SenhaForte123!',
                            cpf: '52998224725',
                            phone: '27988460599',
                            address: {
                                CEP: '29010-000',
                                estado: 'ES',
                                rua: 'Rua das Flores',
                                numero_casa: '200',
                                bairro: 'Centro',
                                cidade: 'Vitória',
                                referencia: 'Próximo à praça',
                            },
                        },
                    },
                    enderecoPlano: {
                        summary: 'Cadastro alternativo com endereço plano na raiz',
                        value: {
                            name: 'Maria Oliveira',
                            password: 'SenhaForte123!',
                            repeatPassword: 'SenhaForte123!',
                            cpf: '52998224725',
                            phone: '(27) 98846-0599',
                            cep: '29010000',
                            estado: 'es',
                            rua: 'Av. Nossa Senhora da Penha',
                            numero_casa: 500,
                            bairro: 'Praia do Canto',
                            cidade: 'Vitória',
                            referencia: 'Apto 302',
                        },
                    },
                },
            },
        },
    },
    responses: {
        201: {
            description: 'Cliente cadastrado com `role: "user"`, endereço salvo na tabela `addresses` e `password` omitida.',
            content: {
                'application/json': {
                    schema: { $ref: '#/components/schemas/RegisterCustomerResponse' },
                },
            },
        },
        400: {
            description: 'Dados inválidos, senhas divergentes, CPF ou telefone já cadastrado ou endereço incompleto.',
            content: {
                'application/json': {
                    schema: { $ref: '#/components/schemas/ErrorResponse' },
                    examples: {
                        cpfDuplicado: {
                            summary: 'CPF já cadastrado',
                            value: { msg: 'CPF já cadastrado', status: 400 },
                        },
                        telefoneDuplicado: {
                            summary: 'Telefone já cadastrado',
                            value: { msg: 'Telefone já cadastrado', status: 400 },
                        },
                        senhasDivergentes: {
                            summary: 'Senhas não coincidem',
                            value: { msg: 'As senhas não coincidem', status: 400 },
                        },
                    },
                },
            },
        },
        413: { $ref: '#/components/responses/PayloadTooLarge' },
        429: { $ref: '#/components/responses/TooManyRequests' },
        500: { $ref: '#/components/responses/InternalServerError' },
    },
});

module.exports = {
    '/register': {
        post: registerOperation(
            'Cadastrar novo cliente',
            'Cria uma conta de cliente (`role: "user"`) garantindo unicidade de CPF e telefone (com DDI 55 normalizado), criptografa a senha com bcrypt, cria o registro estruturado na tabela `addresses` e sincroniza o resumo em `customers.address`. Aceita endereço aninhado (`address: { ... }`) ou plano na raiz.'
        ),
    },
    '/login': {
        post: {
            tags: ['Autenticação'],
            summary: 'Autenticar cliente via CPF ou telefone/WhatsApp e senha',
            description:
                'Valida CPF ou telefone/WhatsApp (normalizando DDI 55) e senha com proteção anti-enumeração (tempo equalizado com hash dummy e resposta `401` uniforme). Retorna o token JWT HS256 válido por 15 minutos no corpo e no header `authorization`, emite os cookies `HttpOnly` `shima_access_token` (15 minutos) e `shima_refresh_token` (7 dias por padrão ou 30 dias quando `rememberMe: true`) e retorna os dados públicos do cliente (`user`).',
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/LoginRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Autenticação bem-sucedida.',
                    headers: {
                        authorization: {
                            description: 'Token JWT gerado.',
                            schema: { type: 'string' },
                        },
                    },
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/LoginResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: {
                    description: 'CPF não encontrado ou senha incorreta (resposta uniforme anti-enumeração).',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/ErrorResponse' },
                            example: {
                                msg: 'CPF ou senha inválidos',
                                status: 401,
                            },
                        },
                    },
                },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/refresh': {
        post: {
            tags: ['Autenticação'],
            summary: 'Renovar access token JWT via cookie HttpOnly de refresh',
            description:
                'Lê o cookie `HttpOnly` `shima_refresh_token` (com validação anti-CSRF via `Origin`/`Sec-Fetch-Site`), valida sua integridade/expiração/revogação em transação com bloqueio, rotaciona o refresh token com detecção de reuso (revogando todas as sessões ativas do cliente em caso de replay) e emite um novo JWT HS256 válido por 15 minutos no cookie `HttpOnly` `shima_access_token`, no corpo e no header `authorization`.',
            responses: {
                200: {
                    description: 'Access token renovado e cookies HttpOnly atualizados.',
                    headers: {
                        authorization: {
                            description: 'Novo token JWT gerado.',
                            schema: { type: 'string' },
                        },
                    },
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/RefreshResponse' },
                        },
                    },
                },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/logout': {
        post: {
            tags: ['Autenticação'],
            summary: 'Encerrar sessão revogando os cookies HttpOnly',
            description:
                'Revoga o registro correspondente ao cookie `HttpOnly` `shima_refresh_token` no banco de dados (com proteção anti-CSRF quando cookies estiverem presentes) e limpa os cookies `HttpOnly` `shima_access_token` e `shima_refresh_token` no navegador.',
            responses: {
                200: {
                    description: 'Sessão encerrada com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/LogoutResponse' },
                        },
                    },
                },
                403: { $ref: '#/components/responses/Forbidden' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/users/': {
        post: registerOperation(
            'Cadastrar novo cliente (alias de /register)',
            'Rota alternativa (alias) para `POST /register` com o mesmo contrato de cadastro, validações e criação transacional de cliente + endereço.'
        ),
        get: {
            tags: ['Clientes'],
            summary: 'Listar todos os clientes (Admin)',
            description:
                'Retorna os clientes cadastrados (sem `password`) acompanhados de seus endereços (`addresses`). Suporta busca por nome do cliente (`search`/`q`, `name`/`nome`) e pelo ID do pedido da comanda (`order_id`/`pedido_id` ou `search=#42`). Aceita `?page=` e `?limit=` para paginação `{ data, meta }` (sem query retorna array limitado a 100 itens). Acesso restrito a `admin`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                { $ref: '#/components/parameters/PageQuery' },
                { $ref: '#/components/parameters/LimitQuery' },
                {
                    name: 'search',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', maxLength: 120 },
                    description: 'Busca unificada por nome do cliente (case-insensitive) ou ID do pedido na comanda (`42` ou `#42`).',
                },
                {
                    name: 'q',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', maxLength: 120 },
                    description: 'Alias para `search`.',
                },
                {
                    name: 'name',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', maxLength: 120 },
                    description: 'Filtra pelo nome do cliente (parcial, case-insensitive; aliases `nome`, `customer_name`, `cliente`).',
                },
                {
                    name: 'order_id',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', example: '42' },
                    description: 'Retorna o cliente dono do pedido de ID informado (`42` ou `#42`; alias `pedido_id`).',
                },
            ],
            responses: {
                200: {
                    description: 'Lista de clientes retornada com sucesso.',
                    content: {
                        'application/json': {
                            schema: {
                                oneOf: [
                                    {
                                        type: 'array',
                                        items: { $ref: '#/components/schemas/Customer' },
                                    },
                                    {
                                        type: 'object',
                                        required: ['data', 'meta'],
                                        properties: {
                                            data: {
                                                type: 'array',
                                                items: { $ref: '#/components/schemas/Customer' },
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
                403: { $ref: '#/components/responses/Forbidden' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/users/{id}/profile-summary': {
        get: {
            tags: ['Clientes'],
            summary: 'Resumo completo do perfil do cliente',
            description:
                'Retorna os dados públicos do cliente (sem `password`), seus endereços cadastrados (`addresses`), histórico completo de pedidos (`orders` em ordem decrescente) e ranking dos combos mais pedidos (`favorite_combos`, excluindo cancelados). Permitido ao próprio usuário ou `admin`.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Resumo de perfil retornado com sucesso.',
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                404: { $ref: '#/components/responses/NotFound' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/users/{id}': {
        get: {
            tags: ['Clientes'],
            summary: 'Buscar cliente por ID',
            description:
                'Retorna os dados públicos do cliente (sem `password`) e seus endereços (`addresses`). Permitido apenas ao próprio dono do `:id` ou a um administrador (`requireSelfOrAdmin`).',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            responses: {
                200: {
                    description: 'Cliente encontrado.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/Customer' },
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
            tags: ['Clientes'],
            summary: 'Atualizar dados do cliente',
            description:
                'Atualiza dados do próprio cliente ou de qualquer cliente quando autenticado como `admin`. Clientes comuns (`user`) devem informar `currentPassword` para alterar `cpf`, `phone` ou `password` (e qualquer troca dessas credenciais revoga os refresh tokens ativos). Atualizações de endereço (objeto `address` ou campos planos) sincronizam a tabela `addresses` e o resumo `customers.address`.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/UpdateCustomerRequest' },
                        examples: {
                            atualizacaoBasica: {
                                summary: 'Atualizar nome e telefone (exige currentPassword para não-admin)',
                                value: {
                                    name: 'João da Silva Junior',
                                    phone: '27999998888',
                                    currentPassword: 'SenhaForte123!',
                                },
                            },
                            trocaSenha: {
                                summary: 'Alterar senha com confirmação da senha atual',
                                value: {
                                    currentPassword: 'SenhaForte123!',
                                    password: 'NovaSenhaForte456!',
                                },
                            },
                            atualizacaoEndereco: {
                                summary: 'Atualizar endereço via objeto aninhado',
                                value: {
                                    address: {
                                        rua: 'Rua Atualizada',
                                        numero_casa: '350',
                                    },
                                },
                            },
                        },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Cliente atualizado com sucesso.',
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
            tags: ['Clientes'],
            summary: 'Excluir cliente por ID',
            description:
                'Remove o cadastro do cliente (apenas próprio usuário ou `admin`), revogando seus refresh tokens em transação. Clientes comuns (`role !== "admin"`) devem informar `currentPassword` no corpo da requisição (caso contrário retorna `400`/`401`), e em auto-exclusão os cookies `HttpOnly` (`shima_access_token` e `shima_refresh_token`) são limpos na resposta. Retorna `409` caso existam pedidos vinculados ao cliente.',
            security: [{ bearerAuth: [] }],
            parameters: [{ $ref: '#/components/parameters/IdParam' }],
            requestBody: {
                required: false,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/DeleteCustomerRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Cliente excluído com sucesso.',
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
    '/auth/forgot-password': {
        post: {
            tags: ['Autenticação'],
            summary: 'Solicitar código OTP de recuperação ou ativação via WhatsApp',
            description:
                'Gera e envia um código numérico de 6 dígitos (validade de 10 minutos, hash SHA-256 no banco) para o WhatsApp cadastrado, inclusive contas silenciosas do PDV. Possui rate limit por IP e cooldown anti-enumeração de 60 segundos por telefone.',
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/ForgotPasswordRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Resposta genérica anti-enumeração confirmando envio caso o número esteja cadastrado.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/ErrorResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                503: { $ref: '#/components/responses/ServiceUnavailable' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/auth/reset-password': {
        post: {
            tags: ['Autenticação'],
            summary: 'Validar código OTP e redefinir senha',
            description:
                'Valida o código de 6 dígitos enviado no WhatsApp (expiração de 10 minutos e limite de 5 tentativas falhas), grava a nova senha com hash bcrypt único e revoga todos os refresh tokens ativos do cliente.',
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/ResetPasswordRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Senha redefinida com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/ErrorResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/admin/customers/search': {
        get: {
            tags: ['Clientes'],
            summary: 'Buscar clientes no PDV por nome ou telefone (Admin)',
            description:
                'Busca até 20 clientes por nome (curto ou completo) ou telefone normalizado sem expor `password`, `cpf` ou campos `reset_*`.',
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: 'q',
                    in: 'query',
                    required: true,
                    schema: { type: 'string', minLength: 1, maxLength: 120 },
                    description: 'Nome ou telefone (parcial ou completo) do cliente.',
                },
            ],
            responses: {
                200: {
                    description: 'Lista de clientes encontrados.',
                    content: {
                        'application/json': {
                            schema: {
                                type: 'array',
                                items: { $ref: '#/components/schemas/AdminCustomerSearchItem' },
                            },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                401: { $ref: '#/components/responses/Unauthorized' },
                403: { $ref: '#/components/responses/Forbidden' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/admin/customers/soft': {
        post: {
            tags: ['Clientes'],
            summary: 'Cadastrar cliente silencioso (soft) imediatamente pelo PDV (Admin)',
            description:
                'Cria um cliente sem senha (`password = null`, CPF opcional) e endereço opcional em uma única transação para uso imediato no modal do PDV.',
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/CreateSoftCustomerRequest' },
                    },
                },
            },
            responses: {
                201: {
                    description: 'Cliente soft criado com sucesso.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/SoftCustomerResponse' },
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
    '/auth/soft-account/check': {
        post: {
            tags: ['Autenticação'],
            summary: 'Verificar se telefone possui conta silenciosa do PDV (sem vazar PII)',
            description:
                'Retorna exclusivamente `{ hasSoftAccount: true | false }` para telefones cadastrados pelo PDV sem senha ativa, sem expor nome, endereço ou CPF.',
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/ForgotPasswordRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Indicador booleano sem dados pessoais.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/SoftAccountCheckResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/auth/soft-account/request-otp': {
        post: {
            tags: ['Autenticação'],
            summary: 'Solicitar código OTP no WhatsApp para carregar dados do PDV no cadastro',
            description:
                'Aplica rate limit OTP e cooldown de 60 segundos; envia código de 6 dígitos para o WhatsApp quando o número possui cadastro silencioso.',
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/ForgotPasswordRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Resposta anti-enumeração.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/ErrorResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                503: { $ref: '#/components/responses/ServiceUnavailable' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
    '/auth/soft-account/verify-otp': {
        post: {
            tags: ['Autenticação'],
            summary: 'Confirmar código OTP e obter nome/endereço do PDV para pré-preencher cadastro',
            description:
                'Valida o código de 6 dígitos enviado no WhatsApp e devolve somente nome, telefone e último endereço salvo pelo PDV.',
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/SoftAccountVerifyOtpRequest' },
                    },
                },
            },
            responses: {
                200: {
                    description: 'Dados liberados após verificação de posse via WhatsApp.',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/SoftAccountVerifyOtpResponse' },
                        },
                    },
                },
                400: { $ref: '#/components/responses/BadRequest' },
                413: { $ref: '#/components/responses/PayloadTooLarge' },
                429: { $ref: '#/components/responses/TooManyRequests' },
                500: { $ref: '#/components/responses/InternalServerError' },
            },
        },
    },
};
