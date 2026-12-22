// Componentes reutilizáveis da especificação OpenAPI 3.0.3 (esquemas, parâmetros, respostas e segurança)

const securitySchemes = {
    bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
            'Token JWT (HS256, issuer "shima-api", expiração de 15 minutos) obtido em POST /login. O middleware tokenValidate aceita "Bearer <token>" no cabeçalho Authorization ou o cookie HttpOnly `shima_access_token` (`SameSite=Lax`, `Secure` em produção, com proteção anti-CSRF via `Origin`/`Sec-Fetch-Site` em mutações).',
    },
};

const parameters = {
    IdParam: {
        name: 'id',
        in: 'path',
        required: true,
        description: 'Identificador numérico inteiro positivo do registro (1 a 2147483647).',
        schema: {
            type: 'integer',
            minimum: 1,
            maximum: 2147483647,
        },
        example: 1,
    },
    MenuItemIdQuery: {
        name: 'menu_item_id',
        in: 'query',
        required: false,
        description: 'Filtra as imagens pelo ID inteiro positivo do item do cardápio.',
        schema: {
            type: 'integer',
            minimum: 1,
            maximum: 2147483647,
        },
        example: 1,
    },
    UnitCategoryQuery: {
        name: 'category',
        in: 'query',
        required: false,
        description: 'Filtra as peças unitárias pela categoria (ex.: Sushi, Joy, Maki, Uramaki, Sashimi, Hot, Hot Especial).',
        schema: {
            type: 'string',
            minLength: 1,
            maxLength: 80,
        },
        example: 'Joy',
    },
    UnitCategoriaQuery: {
        name: 'categoria',
        in: 'query',
        required: false,
        description: 'Alias em português para o filtro `category`.',
        schema: {
            type: 'string',
            minLength: 1,
            maxLength: 80,
        },
        example: 'Joy',
    },
    PageQuery: {
        name: 'page',
        in: 'query',
        required: false,
        description: 'Número da página (1..100000). Quando informado junto ou separado de `limit`, retorna `{ data, meta }`.',
        schema: {
            type: 'integer',
            minimum: 1,
            maximum: 100000,
        },
        example: 1,
    },
    LimitQuery: {
        name: 'limit',
        in: 'query',
        required: false,
        description: 'Quantidade de registros por página (1..100, padrão 20 quando paginado; sem `page`/`limit` retorna array limitado a 100 itens).',
        schema: {
            type: 'integer',
            minimum: 1,
            maximum: 100,
        },
        example: 20,
    },
};

const schemas = {
    PaginationMeta: {
        type: 'object',
        required: ['total', 'page', 'limit', 'totalPages', 'hasNextPage', 'hasPrevPage'],
        properties: {
            total: { type: 'integer', example: 42 },
            page: { type: 'integer', example: 1 },
            limit: { type: 'integer', example: 20 },
            totalPages: { type: 'integer', example: 3 },
            hasNextPage: { type: 'boolean', example: true },
            hasPrevPage: { type: 'boolean', example: false },
        },
    },
    ErrorResponse: {
        type: 'object',
        required: ['msg', 'status'],
        properties: {
            msg: {
                type: 'string',
                description: 'Mensagem descritiva do erro.',
                example: 'Um ou mais dados fornecidos estão incorretos',
            },
            status: {
                type: 'integer',
                description: 'Código HTTP correspondente ao erro.',
                example: 400,
            },
        },
    },
    UpdateSuccessResponse: {
        type: 'object',
        required: ['msg', 'update'],
        properties: {
            msg: {
                type: 'string',
                example: 'Alterado com sucesso',
            },
            update: {
                type: 'boolean',
                description: 'Indica se houve alteração efetiva no banco de dados.',
                example: true,
            },
            whatsappNotified: {
                type: 'boolean',
                description: 'Presente quando a atualização dispara notificação via WhatsApp (Confirmado / Saiu para entrega).',
                example: true,
            },
            whatsappWarning: {
                type: 'string',
                description: 'Aviso amigável caso o status tenha sido atualizado mas o bot estivesse indisponível.',
                example: 'Status atualizado, mas não foi possível notificar o cliente no WhatsApp no momento.',
            },
        },
    },
    DeleteSuccessResponse: {
        type: 'object',
        required: ['msg'],
        properties: {
            msg: {
                type: 'string',
                example: 'ID 1 deletado com sucesso',
            },
        },
    },
    Address: {
        type: 'object',
        properties: {
            id: { type: 'integer', example: 1 },
            customer_id: { type: 'integer', example: 1 },
            name: {
                type: 'string',
                description: 'Nome/apelido escolhido pelo cliente para identificar o endereço (ex.: "Principal", "Casa", "Trabalho").',
                example: 'Casa',
            },
            CEP: { type: 'string', example: '29010000' },
            estado: { type: 'string', example: 'ES' },
            rua: { type: 'string', example: 'Rua das Flores' },
            numero_casa: { type: 'string', example: '200' },
            bairro: { type: 'string', example: 'Centro' },
            cidade: { type: 'string', example: 'Vitória' },
            referencia: {
                type: 'string',
                nullable: true,
                example: 'Próximo à praça',
            },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
        },
    },
    AddressInput: {
        type: 'object',
        description:
            'Endereço estruturado. Aceita o campo canônico `CEP` ou o alias `cep`, e `name` (aliases `apelido`/`label`, padrão `"Principal"`).',
        required: ['CEP', 'estado', 'rua', 'numero_casa', 'bairro', 'cidade'],
        properties: {
            name: {
                type: 'string',
                minLength: 2,
                maxLength: 80,
                default: 'Principal',
                description: 'Nome/apelido opcional do endereço (ex.: "Casa", "Trabalho").',
                example: 'Casa',
            },
            apelido: {
                type: 'string',
                minLength: 2,
                maxLength: 80,
                description: 'Alias opcional de `name`.',
                example: 'Casa',
            },
            label: {
                type: 'string',
                minLength: 2,
                maxLength: 80,
                description: 'Alias opcional de `name`.',
                example: 'Casa',
            },
            CEP: {
                type: 'string',
                description: '8 dígitos válidos (aceita máscara como "29010-000"; não pode ser "00000000").',
                example: '29010-000',
            },
            cep: {
                type: 'string',
                description: 'Alias opcional de `CEP` (rejeita se enviado junto com `CEP` em valor divergente).',
                example: '29010000',
            },
            estado: {
                type: 'string',
                minLength: 2,
                maxLength: 60,
                description: 'Estado ou UF (2 a 60 caracteres com letras; UFs de 2 letras são convertidas para maiúsculas).',
                example: 'ES',
            },
            rua: {
                type: 'string',
                minLength: 2,
                maxLength: 150,
                description: 'Logradouro (2 a 150 caracteres com letras).',
                example: 'Rua das Flores',
            },
            numero_casa: {
                oneOf: [
                    { type: 'string', minLength: 1, maxLength: 20 },
                    { type: 'integer', minimum: 1 },
                ],
                description: 'Número da residência (1 a 20 caracteres alfanuméricos).',
                example: '200',
            },
            bairro: {
                type: 'string',
                minLength: 2,
                maxLength: 120,
                description: 'Bairro (2 a 120 caracteres com letras).',
                example: 'Centro',
            },
            cidade: {
                type: 'string',
                minLength: 2,
                maxLength: 120,
                description: 'Cidade (2 a 120 caracteres com letras).',
                example: 'Vitória',
            },
            referencia: {
                type: 'string',
                nullable: true,
                maxLength: 255,
                description: 'Ponto de referência opcional (até 255 caracteres).',
                example: 'Próximo à praça',
            },
        },
    },
    AddressPartialInput: {
        type: 'object',
        minProperties: 1,
        description: 'Campos opcionais para atualização parcial de endereço (ao menos um campo válido deve ser informado).',
        properties: {
            name: { type: 'string', minLength: 2, maxLength: 80, example: 'Escritório' },
            apelido: { type: 'string', minLength: 2, maxLength: 80, description: 'Alias opcional para `name`.', example: 'Escritório' },
            label: { type: 'string', minLength: 2, maxLength: 80, description: 'Alias opcional para `name`.', example: 'Escritório' },
            CEP: { type: 'string', example: '29010-000' },
            cep: { type: 'string', example: '29010000' },
            estado: { type: 'string', minLength: 2, maxLength: 60, example: 'ES' },
            rua: { type: 'string', minLength: 2, maxLength: 150, example: 'Rua das Flores' },
            numero_casa: {
                oneOf: [
                    { type: 'string', minLength: 1, maxLength: 20 },
                    { type: 'integer', minimum: 1 },
                ],
                example: '205',
            },
            bairro: { type: 'string', minLength: 2, maxLength: 120, example: 'Centro' },
            cidade: { type: 'string', minLength: 2, maxLength: 120, example: 'Vitória' },
            referencia: { type: 'string', nullable: true, maxLength: 255, example: 'Portão azul' },
        },
    },
    CreateAddressRequest: {
        type: 'object',
        required: ['CEP', 'numero_casa'],
        description:
            'Criação de endereço nomeado vinculado ao cliente. Regra do ViaCEP: se `rua`, `bairro`, `cidade` ou `estado` forem omitidos, o servidor consulta automaticamente o ViaCEP pelo `CEP` informado para preenchê-los. `name` (aliases `apelido`/`label`) assume `"Principal"` quando omitido.',
        properties: {
            customer_id: {
                type: 'integer',
                minimum: 1,
                maximum: 2147483647,
                description:
                    'ID do cliente dono do endereço (opcional; usuários comuns só podem omitir ou informar o próprio ID, caso contrário recebem 403).',
                example: 1,
            },
            name: {
                type: 'string',
                minLength: 2,
                maxLength: 80,
                default: 'Principal',
                description: 'Nome do endereço (ex.: "Casa", "Trabalho"). Padrão: "Principal".',
                example: 'Trabalho',
            },
            apelido: {
                type: 'string',
                minLength: 2,
                maxLength: 80,
                description: 'Alias opcional para `name`.',
                example: 'Trabalho',
            },
            label: {
                type: 'string',
                minLength: 2,
                maxLength: 80,
                description: 'Alias opcional para `name`.',
                example: 'Trabalho',
            },
            CEP: { type: 'string', example: '29010-000' },
            cep: { type: 'string', example: '29010000' },
            estado: { type: 'string', minLength: 2, maxLength: 60, example: 'ES' },
            rua: { type: 'string', minLength: 2, maxLength: 150, example: 'Rua das Flores' },
            numero_casa: {
                oneOf: [
                    { type: 'string', minLength: 1, maxLength: 20 },
                    { type: 'integer', minimum: 1 },
                ],
                example: '200',
            },
            bairro: { type: 'string', minLength: 2, maxLength: 120, example: 'Centro' },
            cidade: { type: 'string', minLength: 2, maxLength: 120, example: 'Vitória' },
            referencia: { type: 'string', nullable: true, maxLength: 255, example: 'Próximo à praça' },
        },
    },
    Customer: {
        type: 'object',
        description: 'Registro público de cliente. O campo `password` é sempre omitido das respostas da API.',
        properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'João da Silva' },
            email: {
                type: 'string',
                nullable: true,
                description: 'Coluna mantida no banco de dados (atualmente opcional/nula no fluxo por CPF).',
                example: null,
            },
            cpf: { type: 'string', nullable: true, description: 'CPF normalizado com 11 dígitos (nulo em cadastros silenciosos do PDV).', example: '52998224725' },
            address: {
                type: 'string',
                nullable: true,
                description: 'Resumo textual sincronizado automaticamente a partir do endereço principal na tabela `addresses`.',
                example: 'Rua das Flores, 200 - Centro, Vitória/ES - CEP 29010000 (Próximo à praça)',
            },
            phone: { type: 'string', description: 'Telefone brasileiro único sanitizado (apenas dígitos, DDI 55 normalizado).', example: '27988460599' },
            role: { type: 'string', enum: ['user', 'admin'], example: 'user' },
            addresses: {
                type: 'array',
                description: 'Lista de endereços estruturados vinculados ao cliente.',
                items: { $ref: '#/components/schemas/Address' },
            },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
        },
    },
    RegisterNestedAddressRequest: {
        type: 'object',
        description: 'Formato canônico de cadastro com endereço estruturado em `address`.',
        required: ['name', 'password', 'repeatPassword', 'cpf', 'phone', 'address'],
        properties: {
            name: { type: 'string', minLength: 2, maxLength: 120, example: 'João da Silva' },
            password: {
                type: 'string',
                minLength: 8,
                maxLength: 72,
                description: 'Senha entre 8 e 72 bytes UTF-8.',
                example: 'SenhaForte123!',
            },
            repeatPassword: {
                type: 'string',
                minLength: 8,
                maxLength: 72,
                description: 'Confirmação idêntica a `password`.',
                example: 'SenhaForte123!',
            },
            cpf: {
                type: 'string',
                description: 'CPF válido de 11 dígitos (aceita pontuação/máscara).',
                example: '52998224725',
            },
            phone: {
                oneOf: [
                    { type: 'string' },
                    { type: 'integer' },
                ],
                description: 'Telefone brasileiro válido (DDD 11..99 com 10-11 dígitos ou 12-13 com DDI 55).',
                example: '27988460599',
            },
            address: { $ref: '#/components/schemas/AddressInput' },
        },
    },
    RegisterFlatAddressRequest: {
        type: 'object',
        description: 'Formato alternativo de cadastro com os campos de endereço diretamente na raiz do JSON (aceita `CEP` ou `cep`).',
        required: ['name', 'password', 'repeatPassword', 'cpf', 'phone', 'CEP', 'estado', 'rua', 'numero_casa', 'bairro', 'cidade'],
        properties: {
            name: { type: 'string', minLength: 2, maxLength: 120, example: 'Maria Oliveira' },
            password: { type: 'string', minLength: 8, maxLength: 72, example: 'SenhaForte123!' },
            repeatPassword: { type: 'string', minLength: 8, maxLength: 72, example: 'SenhaForte123!' },
            cpf: { type: 'string', example: '52998224725' },
            phone: {
                oneOf: [
                    { type: 'string' },
                    { type: 'integer' },
                ],
                example: '(27) 98846-0599',
            },
            CEP: { type: 'string', example: '29010-000' },
            cep: { type: 'string', example: '29010000' },
            estado: { type: 'string', minLength: 2, maxLength: 60, example: 'ES' },
            rua: { type: 'string', minLength: 2, maxLength: 150, example: 'Av. Nossa Senhora da Penha' },
            numero_casa: {
                oneOf: [
                    { type: 'string', minLength: 1, maxLength: 20 },
                    { type: 'integer', minimum: 1 },
                ],
                example: '500',
            },
            bairro: { type: 'string', minLength: 2, maxLength: 120, example: 'Praia do Canto' },
            cidade: { type: 'string', minLength: 2, maxLength: 120, example: 'Vitória' },
            referencia: { type: 'string', nullable: true, maxLength: 255, example: 'Apto 302' },
        },
    },
    RegisterCustomerRequest: {
        oneOf: [
            { $ref: '#/components/schemas/RegisterNestedAddressRequest' },
            { $ref: '#/components/schemas/RegisterFlatAddressRequest' },
        ],
        description:
            'Aceita endereço aninhado (`address: { ... }`) ou plano na raiz. Campos extras como `role` ou `id` são descartados pelo validador (`role` é sempre fixado como `"user"`).',
    },
    RegisterCustomerResponse: {
        type: 'object',
        required: ['msg', 'user'],
        properties: {
            msg: { type: 'string', example: 'Usuário criado com sucesso' },
            user: { $ref: '#/components/schemas/Customer' },
        },
    },
    LoginCpfRequest: {
        type: 'object',
        required: ['cpf', 'password'],
        properties: {
            cpf: {
                type: 'string',
                description: 'CPF cadastrado com 11 dígitos válidos (aceita máscara).',
                example: '52998224725',
            },
            password: {
                type: 'string',
                maxLength: 72,
                description: 'Senha cadastrada (até 72 bytes UTF-8).',
                example: 'SenhaForte123!',
            },
            rememberMe: {
                type: 'boolean',
                default: false,
                description: 'Quando `true`, estende a validade do cookie HttpOnly de refresh token para 30 dias (padrão: 7 dias).',
                example: true,
            },
        },
    },
    LoginPhoneRequest: {
        type: 'object',
        required: ['phone', 'password'],
        properties: {
            phone: {
                oneOf: [
                    { type: 'string' },
                    { type: 'integer' },
                ],
                description: 'Telefone/WhatsApp cadastrado (aceita máscara e DDI 55).',
                example: '(27) 98846-0599',
            },
            password: {
                type: 'string',
                maxLength: 72,
                description: 'Senha cadastrada (até 72 bytes UTF-8).',
                example: 'SenhaForte123!',
            },
            rememberMe: {
                type: 'boolean',
                default: false,
                description: 'Quando `true`, estende a validade do cookie HttpOnly de refresh token para 30 dias (padrão: 7 dias).',
                example: true,
            },
        },
    },
    LoginRequest: {
        oneOf: [
            { $ref: '#/components/schemas/LoginCpfRequest' },
            { $ref: '#/components/schemas/LoginPhoneRequest' },
        ],
        description: 'Aceita autenticação via CPF + senha ou telefone/WhatsApp + senha (não enviar ambos juntos).',
    },
    LoginUserSummary: {
        type: 'object',
        required: ['id', 'name', 'cpf', 'phone', 'role'],
        properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'João da Silva' },
            cpf: { type: 'string', example: '52998224725' },
            phone: { type: 'string', example: '27988460599' },
            role: { type: 'string', enum: ['user', 'admin'], example: 'user' },
        },
    },
    LoginResponse: {
        type: 'object',
        required: ['msg', 'token', 'user'],
        properties: {
            msg: { type: 'string', example: 'Tudo correto, Logando' },
            token: {
                type: 'string',
                description: 'Token JWT HS256 assinado com issuer "shima-api" e validade de 15 minutos.',
                example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
            },
            user: { $ref: '#/components/schemas/LoginUserSummary' },
        },
    },
    RefreshResponse: {
        type: 'object',
        required: ['msg', 'token', 'user'],
        properties: {
            msg: { type: 'string', example: 'Token renovado com sucesso' },
            token: {
                type: 'string',
                description: 'Novo token JWT HS256 válido por 15 minutos após rotação do cookie HttpOnly.',
                example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
            },
            user: { $ref: '#/components/schemas/LoginUserSummary' },
        },
    },
    LogoutResponse: {
        type: 'object',
        required: ['msg'],
        properties: {
            msg: { type: 'string', example: 'Logout realizado com sucesso' },
        },
    },
    UpdateCustomerRequest: {
        type: 'object',
        minProperties: 1,
        description:
            'Atualização parcial do cliente. Usuários não-admin precisam enviar `currentPassword` sempre que alterarem `cpf`, `phone` ou `password` (qualquer alteração dessas credenciais revoga os refresh tokens ativos). Endereço pode ser atualizado via objeto `address` ou campos planos na raiz (`CEP`/`cep`, `estado`, `rua`, `numero_casa`, `bairro`, `cidade`, `referencia`). Tentativas de alterar `role` ou `id` são ignoradas.',
        properties: {
            name: { type: 'string', minLength: 2, maxLength: 120, example: 'João da Silva Atualizado' },
            cpf: { type: 'string', example: '52998224725' },
            phone: {
                oneOf: [
                    { type: 'string' },
                    { type: 'integer' },
                ],
                example: '27999998888',
            },
            password: { type: 'string', minLength: 8, maxLength: 72, example: 'NovaSenha123!' },
            currentPassword: {
                type: 'string',
                maxLength: 72,
                description: 'Obrigatória para usuários não-admin ao alterar `cpf`, `phone` ou `password`.',
                example: 'SenhaForte123!',
            },
            address: { $ref: '#/components/schemas/AddressPartialInput' },
            CEP: { type: 'string', example: '29010-000' },
            cep: { type: 'string', example: '29010000' },
            estado: { type: 'string', minLength: 2, maxLength: 60, example: 'ES' },
            rua: { type: 'string', minLength: 2, maxLength: 150, example: 'Rua Nova' },
            numero_casa: {
                oneOf: [
                    { type: 'string', minLength: 1, maxLength: 20 },
                    { type: 'integer', minimum: 1 },
                ],
                example: '42',
            },
            bairro: { type: 'string', minLength: 2, maxLength: 120, example: 'Centro' },
            cidade: { type: 'string', minLength: 2, maxLength: 120, example: 'Vitória' },
            referencia: { type: 'string', nullable: true, maxLength: 255, example: 'Casa 2' },
        },
    },
    DeleteCustomerRequest: {
        type: 'object',
        description:
            'Confirmação de senha atual obrigatória para auto-exclusão por clientes não-admin (`role !== "admin"`). Opcional para administradores.',
        properties: {
            currentPassword: {
                type: 'string',
                minLength: 1,
                maxLength: 72,
                example: 'SenhaForte123!',
            },
        },
    },
    MenuImage: {
        type: 'object',
        properties: {
            id: { type: 'integer', example: 1 },
            menu_item_id: { type: 'integer', example: 1 },
            url: {
                type: 'string',
                maxLength: 2048,
                description:
                    'URL externa com extensão raster (.jpg, .jpeg, .png, .webp ou .avif; obrigatoriamente https:// sem hosts privados em APP_ENV=production) ou caminho relativo seguro iniciado por "/".',
                example: 'https://cdn.example.com/combo-salmao.jpg',
            },
            is_primary: {
                type: 'boolean',
                description: 'Indica se é a imagem principal do item do cardápio.',
                example: true,
            },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
        },
    },
    MenuItem: {
        type: 'object',
        properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'Combo Salmão Classic' },
            category: { type: 'string', nullable: true, example: 'Combos Classic' },
            ingredients: { type: 'string', nullable: true, example: 'Salmão, arroz, alga nori e cream cheese' },
            price: { type: 'number', format: 'float', example: 70 },
            description: { type: 'string', nullable: true, example: 'Combinado com 30 peças frescas' },
            quantity: { type: 'integer', nullable: true, example: 30 },
            stock: { type: 'integer', nullable: true, example: 15 },
            images: {
                type: 'array',
                description: 'Imagens do item ordenadas por `is_primary DESC, id ASC`.',
                items: { $ref: '#/components/schemas/MenuImage' },
            },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
        },
    },
    NestedMenuImageInput: {
        oneOf: [
            {
                type: 'string',
                description: 'URL http(s) ou caminho relativo iniciado por "/" (ex.: "/uploads/item.jpg").',
                example: 'https://cdn.example.com/combo-1.jpg',
            },
            {
                type: 'object',
                description: 'Objeto de imagem aninhada (aceita `url` ou o alias `image_url`; não informe `menu_item_id`).',
                properties: {
                    url: { type: 'string', example: 'https://cdn.example.com/combo-1.jpg' },
                    image_url: { type: 'string', description: 'Alias de `url`.', example: 'https://cdn.example.com/combo-1.jpg' },
                    is_primary: { type: 'boolean', example: true },
                },
            },
        ],
    },
    CreateMenuItemRequest: {
        type: 'object',
        required: ['name', 'price'],
        description:
            'Criação de item do cardápio. Opcionalmente aceita `images` (até 20 imagens) OU `image_url` (mutuamente exclusivos). Caso nenhuma imagem tenha `is_primary: true`, a primeira é marcada automaticamente como principal.',
        properties: {
            name: { type: 'string', minLength: 2, maxLength: 120, example: 'Combo Salmão Premium' },
            price: {
                type: 'number',
                minimum: 0,
                exclusiveMinimum: true,
                maximum: 100000,
                example: 92,
            },
            category: { type: 'string', minLength: 1, maxLength: 80, example: 'Combo Premium' },
            ingredients: { type: 'string', minLength: 1, maxLength: 255, example: 'Salmão fresco, atum e camarão' },
            description: { type: 'string', minLength: 1, maxLength: 255, example: '40 peças especiais do chef' },
            quantity: { type: 'integer', minimum: 0, maximum: 100000, example: 40 },
            stock: { type: 'integer', minimum: 0, maximum: 100000, example: 20 },
            images: {
                type: 'array',
                maxItems: 20,
                description: 'Lista opcional de imagens aninhadas (mutuamente exclusiva com `image_url`; no máximo 1 com `is_primary: true`).',
                items: { $ref: '#/components/schemas/NestedMenuImageInput' },
            },
            image_url: {
                type: 'string',
                description: 'Atalho opcional para criar uma única imagem principal (mutuamente exclusivo com `images`).',
                example: 'https://cdn.example.com/combo-premium.jpg',
            },
        },
    },
    UpdateMenuItemRequest: {
        type: 'object',
        minProperties: 1,
        description:
            'Atualização parcial do item do cardápio. Para gerenciar imagens após a criação, utilize as rotas `/menu/{id}/images` ou `/menu-images/`.',
        properties: {
            name: { type: 'string', minLength: 2, maxLength: 120, example: 'Combo Salmão Especial' },
            price: { type: 'number', minimum: 0, exclusiveMinimum: true, maximum: 100000, example: 98.5 },
            category: { type: 'string', minLength: 1, maxLength: 80, example: 'Combo Premium' },
            ingredients: { type: 'string', minLength: 1, maxLength: 255, example: 'Salmão maçaricado e cream cheese' },
            description: { type: 'string', minLength: 1, maxLength: 255, example: '40 peças selecionadas' },
            quantity: { type: 'integer', minimum: 0, maximum: 100000, example: 40 },
            stock: { type: 'integer', minimum: 0, maximum: 100000, example: 12 },
        },
    },
    CreateMenuImageRequest: {
        type: 'object',
        required: ['menu_item_id'],
        description:
            'Cria imagem vinculada a um item do cardápio. Informe `url` ou o alias `image_url` (se ambos forem enviados com valores distintos, retorna 400). A primeira imagem do item é marcada automaticamente como `is_primary: true`.',
        properties: {
            menu_item_id: { type: 'integer', minimum: 1, maximum: 2147483647, example: 1 },
            url: {
                type: 'string',
                minLength: 4,
                maxLength: 2048,
                description:
                    'URL com extensão raster (.jpg, .jpeg, .png, .webp ou .avif; obrigatoriamente https:// sem hosts privados em produção) ou caminho relativo iniciado por "/" sem path traversal.',
                example: 'https://cdn.example.com/sashimi-1.jpg',
            },
            image_url: {
                type: 'string',
                minLength: 4,
                maxLength: 2048,
                description: 'Alias opcional para `url`.',
                example: 'https://cdn.example.com/sashimi-1.jpg',
            },
            is_primary: { type: 'boolean', example: true },
        },
    },
    CreateNestedMenuImageRequest: {
        type: 'object',
        description:
            'Cria imagem para o item indicado na rota `/menu/{id}/images`. Informe `url` ou `image_url`. Caso `menu_item_id` seja enviado no corpo, deve coincidir com o `{id}` da URL.',
        properties: {
            url: {
                type: 'string',
                minLength: 4,
                maxLength: 2048,
                example: 'https://cdn.example.com/sashimi-2.jpg',
            },
            image_url: {
                type: 'string',
                minLength: 4,
                maxLength: 2048,
                description: 'Alias opcional para `url`.',
                example: 'https://cdn.example.com/sashimi-2.jpg',
            },
            is_primary: { type: 'boolean', example: false },
            menu_item_id: {
                type: 'integer',
                minimum: 1,
                maximum: 2147483647,
                description: 'Opcional; se informado, deve ser igual ao `{id}` da rota.',
                example: 1,
            },
        },
    },
    UpdateMenuImageRequest: {
        type: 'object',
        minProperties: 1,
        description:
            'Atualiza imagem existente. Mantém exclusividade de `is_primary: true` por item e promove automaticamente a imagem mais antiga restante caso a principal seja desmarcada ou movida de item.',
        properties: {
            menu_item_id: { type: 'integer', minimum: 1, maximum: 2147483647, example: 1 },
            url: { type: 'string', minLength: 4, maxLength: 2048, example: 'https://cdn.example.com/nova-foto.jpg' },
            image_url: { type: 'string', minLength: 4, maxLength: 2048, example: 'https://cdn.example.com/nova-foto.jpg' },
            is_primary: { type: 'boolean', example: true },
        },
    },
    OrderStatus: {
        type: 'string',
        enum: ['Em preparo', 'Pendente', 'Confirmado', 'Saiu para entrega', 'Entregue', 'Cancelado'],
        example: 'Em preparo',
    },
    PaymentMethod: {
        type: 'string',
        enum: ['Cartão Crédito', 'Cartão Débito', 'Cartão Crédito e Débito', 'Pix', 'Voucher', 'Dinheiro'],
        description:
            'Forma de pagamento normalizada. Também aceita variantes sem acento ou abreviações comuns (ex.: "pix", "credito", "cartao de credito", "debito", "cartao credito/debito", "voucher", "dinheiro").',
        example: 'Pix',
    },
    OrderItemInput: {
        type: 'object',
        description: 'Item de pedido multi-item (aceita `menu_item_id` ou alias `order_items_id` e `quantity`/`qty`).',
        properties: {
            menu_item_id: { type: 'integer', minimum: 1, maximum: 2147483647, example: 1 },
            order_items_id: { type: 'integer', minimum: 1, maximum: 2147483647, example: 1 },
            quantity: { type: 'integer', minimum: 1, maximum: 10000, default: 1, example: 2 },
            qty: { type: 'integer', minimum: 1, maximum: 10000, example: 2 },
        },
    },
    OrderItem: {
        type: 'object',
        properties: {
            id: { type: 'integer', example: 1 },
            order_id: { type: 'integer', example: 1 },
            menu_item_id: { type: 'integer', example: 1 },
            quantity: { type: 'integer', example: 2 },
            unit_price: { type: 'number', format: 'float', example: 70 },
            subtotal: { type: 'number', format: 'float', example: 140 },
            notes: { type: 'string', nullable: true, maxLength: 255, example: 'Sem cebolinha, Hashi adaptador' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
        },
    },
    Order: {
        type: 'object',
        properties: {
            id: { type: 'integer', example: 1 },
            customer_id: { type: 'integer', example: 1 },
            address_id: {
                type: 'integer',
                nullable: true,
                description: 'ID do endereço cadastrado selecionado para entrega (ou `null` em pedidos sem endereço vinculado).',
                example: 1,
            },
            order_date: { type: 'string', format: 'date-time' },
            order_items_id: { type: 'integer', example: 1 },
            total_amount: { type: 'number', format: 'float', example: 150 },
            delivery_fee: {
                type: 'number',
                format: 'float',
                description: 'Taxa de entrega calculada no servidor pelo bairro/cidade do endereço selecionado.',
                example: 10,
            },
            delivery_fee_to_be_arranged: {
                type: 'boolean',
                description: 'Indica `true` quando o bairro selecionado ainda não tem taxa fixa na tabela ("a combinar").',
                example: false,
            },
            delivery_address: {
                type: 'string',
                nullable: true,
                description: 'Snapshot textual do endereço escolhido (com `[Nome]`) gravado no momento do pedido.',
                example: '[Trabalho] Av. Dante Michelini, 1500 - Jardim Camburi, Vitória/ES - CEP 29090010',
            },
            order_type: {
                type: 'string',
                enum: ['delivery', 'pickup', 'dine_in'],
                description: 'Modalidade do pedido: entrega (`delivery`), retirada no balcão (`pickup`) ou consumo local (`dine_in`).',
                example: 'delivery',
            },
            table_number: {
                type: 'string',
                nullable: true,
                maxLength: 20,
                description: 'Número ou identificação opcional da mesa para pedidos `dine_in`.',
                example: '04',
            },
            status: { $ref: '#/components/schemas/OrderStatus' },
            origin: {
                type: 'string',
                enum: ['site', 'pdv', 'whatsapp'],
                description: 'Origem do pedido (`site`, `pdv` ou `whatsapp`).',
                example: 'site',
            },
            whatsapp_status: {
                type: 'string',
                enum: ['pending', 'sent', 'failed'],
                description: 'Estado da última tentativa de notificação no WhatsApp.',
                example: 'sent',
            },
            whatsapp_error: {
                type: 'string',
                nullable: true,
                maxLength: 255,
                description: 'Motivo operacional seguro caso o último envio no WhatsApp tenha falhado.',
                example: null,
            },
            payment_method: { $ref: '#/components/schemas/PaymentMethod' },
            notes: {
                type: 'string',
                nullable: true,
                maxLength: 1000,
                description: 'Adicionais, peças personalizadas, observações e troco.',
                example: 'Sem cebolinha; Troco para R$ 100,00',
            },
            is_preorder: {
                type: 'boolean',
                description: 'Indica se o pedido é uma encomenda agendada (Delivery ou Retirada).',
                example: false,
            },
            scheduled_for: {
                type: 'string',
                format: 'date-time',
                nullable: true,
                description: 'Data e horário estruturados da encomenda (Horário de Brasília). Obrigatório em encomendas criadas no PDV e opcional em encomendas legadas do site.',
                example: '2026-12-23T20:30:00.000-03:00',
            },
            preorder_note: {
                type: 'string',
                nullable: true,
                maxLength: 255,
                description: 'Observação opcional de dia/horário desejado para a encomenda.',
                example: 'Para amanhã às 19h30',
            },
            order_items: {
                type: 'array',
                description: 'Lista detalhada de itens do pedido gravados em `order_items`.',
                items: { $ref: '#/components/schemas/OrderItem' },
            },
            unit_items: {
                type: 'array',
                description: 'Peças unitárias ("Monte seu Combo") precificadas no servidor pela tabela `units`.',
                items: { $ref: '#/components/schemas/OrderUnitItem' },
            },
            addons: {
                type: 'array',
                description: 'Adicionais precificados no servidor pelo catálogo canônico.',
                items: { $ref: '#/components/schemas/OrderAddonItem' },
            },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
        },
    },
    UnitItemInput: {
        type: 'object',
        required: ['unit_id'],
        properties: {
            unit_id: { type: 'integer', minimum: 1, maximum: 2147483647, example: 1 },
            quantity: { type: 'integer', minimum: 1, maximum: 10000, default: 1, example: 4 },
        },
    },
    AddonInput: {
        type: 'object',
        required: ['name'],
        properties: {
            name: { type: 'string', example: 'Molho tarê' },
            quantity: { type: 'integer', minimum: 1, maximum: 10000, default: 1, example: 2 },
        },
    },
    OrderUnitItem: {
        type: 'object',
        properties: {
            unit_id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'Niguiri Salmão' },
            category: { type: 'string', example: 'Sushi' },
            quantity: { type: 'integer', example: 4 },
            unit_price: { type: 'number', format: 'float', example: 7.5 },
            subtotal: { type: 'number', format: 'float', example: 30 },
        },
    },
    OrderAddonItem: {
        type: 'object',
        properties: {
            name: { type: 'string', example: 'Molho tarê' },
            quantity: { type: 'integer', example: 2 },
            unit_price: { type: 'number', format: 'float', example: 3 },
            subtotal: { type: 'number', format: 'float', example: 6 },
        },
    },
    OrderAppItemInput: {
        oneOf: [
            { type: 'string', example: '2x Combo Salmão Classic' },
            {
                type: 'object',
                properties: {
                    name: { type: 'string', example: 'Combo Salmão Classic' },
                    title: { type: 'string', description: 'Alias para `name`.', example: 'Combo Salmão Classic' },
                    quantity: { type: 'integer', minimum: 1, example: 2 },
                    qty: { type: 'integer', minimum: 1, description: 'Alias para `quantity`.', example: 2 },
                    price: { type: 'number', minimum: 0, example: 70 },
                    unitPrice: { type: 'number', minimum: 0, description: 'Alias para `price`.', example: 70 },
                },
            },
        ],
    },
    CreateOrderRequest: {
        type: 'object',
        description:
            'Criação de pedido com baixa atômica de estoque (`LOCK.UPDATE`). Aceita `order_items` (lista de `{ menu_item_id, quantity }`), `unit_items` (peças de "Monte seu Combo" precificadas pela tabela `units`), `addons` (adicionais do catálogo canônico do servidor) ou o formato legado `{ order_items_id, quantity }`. `total_amount` é sempre calculado no servidor e o `status` inicial é definido conforme pagamento: `"Confirmado"` para Dinheiro/Cartão/Voucher e `"Pendente"` para Pix.',
        properties: {
            order_items: {
                type: 'array',
                minItems: 1,
                maxItems: 50,
                description: 'Lista de itens do pedido (baixa estoque atomicamente na transação).',
                items: { $ref: '#/components/schemas/OrderItemInput' },
            },
            unit_items: {
                type: 'array',
                minItems: 1,
                maxItems: 50,
                description: 'Lista de peças unitárias ("Monte seu Combo") precificadas no servidor pela tabela `units`.',
                items: { $ref: '#/components/schemas/UnitItemInput' },
            },
            addons: {
                type: 'array',
                minItems: 1,
                maxItems: 50,
                description: 'Lista de adicionais válidos precificados pelo catálogo canônico do servidor.',
                items: { $ref: '#/components/schemas/AddonInput' },
            },
            order_items_id: {
                type: 'integer',
                minimum: 1,
                maximum: 2147483647,
                description: 'ID do item do cardápio desejado (compatível com pedidos de item único).',
                example: 1,
            },
            quantity: {
                type: 'integer',
                minimum: 1,
                maximum: 2147483647,
                default: 1,
                description: 'Quantidade de unidades do item (padrão 1). Usada no cálculo do `total_amount` no servidor.',
                example: 2,
            },
            payment_method: {
                $ref: '#/components/schemas/PaymentMethod',
            },
            paymentMethod: {
                allOf: [{ $ref: '#/components/schemas/PaymentMethod' }],
                description: 'Alias opcional para `payment_method` (não pode divergir se ambos forem enviados).',
            },
            notes: {
                type: 'string',
                nullable: true,
                maxLength: 1000,
                description: 'Observações do pedido (adicionais, peças de Monte seu Combo, observação, troco).',
                example: 'Sem gergelim; Troco para R$ 100,00',
            },
            is_preorder: {
                type: 'boolean',
                default: false,
                description: 'Quando `true`, registra o pedido como encomenda (Delivery ou Retirada; bloqueado em `dine_in`). Encomendas criadas no PDV iniciam como `"Confirmado"` e exigem `scheduled_for` futuro; encomendas pelo site iniciam como `"Pendente"`.',
                example: false,
            },
            scheduled_for: {
                type: 'string',
                format: 'date-time',
                nullable: true,
                description: 'Data e horário futuros desejados para a encomenda (obrigatório quando `origin: "pdv"` e `is_preorder: true`).',
                example: '2026-12-23T20:30:00.000-03:00',
            },
            preorder_note: {
                type: 'string',
                nullable: true,
                maxLength: 255,
                description: 'Dia/horário desejado opcional para encomenda.',
                example: 'Amanhã às 19h',
            },
            customer_id: {
                type: 'integer',
                minimum: 1,
                maximum: 2147483647,
                description: 'Opcional; usuário comum recebe 403 ao tentar criar pedido para outro cliente.',
                example: 1,
            },
            address_id: {
                type: 'integer',
                nullable: true,
                minimum: 1,
                maximum: 2147483647,
                description:
                    'ID de um dos endereços do cliente em `/addresses/`. Obrigatório quando `order_type` é `"delivery"`. O servidor calcula a `delivery_fee` pelo bairro/cidade e soma automaticamente ao `total_amount`.',
                example: 1,
            },
            order_type: {
                type: 'string',
                enum: ['delivery', 'pickup', 'dine_in'],
                description: 'Modalidade do pedido (`delivery`, `pickup` ou `dine_in`). Se omitido, infere `delivery` quando `address_id` é informado e `pickup` caso contrário.',
                example: 'delivery',
            },
            table_number: {
                type: 'string',
                nullable: true,
                maxLength: 20,
                description: 'Número opcional da mesa quando `order_type` é `"dine_in"`.',
                example: '04',
            },
            order_date: {
                type: 'string',
                format: 'date-time',
                description: 'Opcional; aceito na validação, porém o servidor grava a data/hora atual na criação.',
            },
            status: {
                allOf: [{ $ref: '#/components/schemas/OrderStatus' }],
                description: 'Opcional para admin na criação; clientes recebem status automático conforme forma de pagamento.',
            },
            total_amount: {
                type: 'number',
                minimum: 0,
                exclusiveMinimum: true,
                maximum: 100000,
                description: 'Opcional na validação; ignorado na criação porque o servidor calcula pelo preço oficial do cardápio.',
            },
            address: { type: 'string', maxLength: 255, description: 'Campo opcional de app/entrega validado e sanitizado.' },
            addressNumber: { type: 'string', maxLength: 255, description: 'Número do endereço opcional.' },
            numero: { type: 'string', maxLength: 255, description: 'Alias opcional para `addressNumber`.' },
            customerName: { type: 'string', maxLength: 255, description: 'Nome opcional para exibição no app.' },
            phone: {
                oneOf: [{ type: 'string' }, { type: 'integer' }],
                description: 'Telefone brasileiro opcional.',
            },
            customerPhone: {
                oneOf: [{ type: 'string' }, { type: 'integer' }],
                description: 'Alias opcional para `phone`.',
            },
            customer_phone: {
                oneOf: [{ type: 'string' }, { type: 'integer' }],
                description: 'Alias opcional para `phone`.',
            },
            estimatedTime: {
                oneOf: [
                    { type: 'number', minimum: 0, exclusiveMinimum: true, maximum: 600 },
                    { type: 'string', maxLength: 60 },
                ],
                description: 'Previsão opcional de preparo/entrega.',
            },
            deliveryFee: {
                type: 'number',
                minimum: 0,
                maximum: 10000,
                description: 'Taxa de entrega opcional.',
            },
            delivery_fee: {
                type: 'number',
                nullable: true,
                minimum: 0,
                maximum: 10000,
                description: 'Taxa de entrega opcional (considerada apenas para administradores na criação).',
            },
            delivery_fee_to_be_arranged: {
                type: 'boolean',
                description: 'Indica se a taxa de entrega ficou a combinar.',
            },
            origin: {
                type: 'string',
                enum: ['site', 'pdv', 'whatsapp'],
                description: 'Origem do pedido (exclusivo para admin no PDV; clientes comuns recebem sempre `"site"`).',
                example: 'pdv',
            },
            customer: {
                type: 'object',
                description: 'Dados para cadastro silencioso ou vínculo automático por telefone no PDV (exclusivo admin).',
                properties: {
                    name: { type: 'string', minLength: 2, maxLength: 120, example: 'João Balcão' },
                    phone: { type: 'string', example: '55991234567' },
                },
            },
            delivery_address_data: {
                type: 'object',
                description: 'Endereço estruturado inline para entrega via PDV com preenchimento opcional via ViaCEP (exclusivo admin).',
                properties: {
                    name: { type: 'string', example: 'Principal' },
                    CEP: { type: 'string', example: '29010000' },
                    estado: { type: 'string', example: 'ES' },
                    rua: { type: 'string', example: 'Rua Teste' },
                    numero_casa: { type: 'string', example: '150' },
                    bairro: { type: 'string', example: 'Centro' },
                    cidade: { type: 'string', example: 'Vitória' },
                    referencia: { type: 'string', nullable: true, example: 'Portão azul' },
                },
            },
            items: {
                oneOf: [
                    { type: 'string' },
                    {
                        type: 'array',
                        items: { $ref: '#/components/schemas/OrderAppItemInput' },
                    },
                ],
                description: 'Detalhamento opcional de itens para o aplicativo.',
            },
        },
    },
    UpdateOrderRequest: {
        type: 'object',
        minProperties: 1,
        description: 'Atualização de pedido exclusiva para administradores.',
        properties: {
            customer_id: { type: 'integer', minimum: 1, maximum: 2147483647, example: 1 },
            order_items_id: { type: 'integer', minimum: 1, maximum: 2147483647, example: 2 },
            order_items: {
                type: 'array',
                description: 'Lista completa de itens atualizada (ajusta delta de estoque e recalcula total_amount).',
                items: {
                    type: 'object',
                    required: ['menu_item_id', 'quantity'],
                    properties: {
                        menu_item_id: { type: 'integer', minimum: 1 },
                        quantity: { type: 'integer', minimum: 1 },
                        notes: { type: 'string', nullable: true, maxLength: 255 },
                    },
                },
            },
            unit_items: {
                type: 'array',
                description: 'Lista completa de peças unitárias atualizada (respeita regra Hot de 5 em 5).',
                items: {
                    type: 'object',
                    required: ['unit_id', 'quantity'],
                    properties: {
                        unit_id: { type: 'integer', minimum: 1 },
                        quantity: { type: 'integer', minimum: 1 },
                    },
                },
            },
            addons: {
                type: 'array',
                description: 'Lista opcional de adicionais canônicos do pedido.',
                items: { type: 'object' },
            },
            discount_type: {
                type: 'string',
                enum: ['amount', 'percent'],
                description: 'Tipo de desconto aplicado pelo administrador no fechamento (valor em R$ ou % sobre os itens).',
            },
            discount_value: {
                type: 'number',
                minimum: 0,
                description: 'Valor ou percentual do desconto (mantendo valor líquido mínimo R$ 0,01).',
            },
            order_date: { type: 'string', format: 'date-time' },
            total_amount: { type: 'number', minimum: 0, exclusiveMinimum: true, maximum: 100000, example: 150 },
            delivery_fee: {
                type: 'number',
                nullable: true,
                minimum: 0,
                maximum: 10000,
                description: 'Taxa de entrega atualizada pelo administrador (0 para retirar; recalcula total_amount automaticamente quando omitido).',
                example: 10,
            },
            delivery_fee_to_be_arranged: {
                type: 'boolean',
                description: 'Indica se a taxa de entrega permanece a combinar.',
                example: false,
            },
            status: { $ref: '#/components/schemas/OrderStatus' },
            order_type: {
                type: 'string',
                enum: ['delivery', 'pickup', 'dine_in'],
                description: 'Modalidade do pedido (`delivery`, `pickup`, `dine_in`).',
                example: 'delivery',
            },
            table_number: {
                type: 'string',
                nullable: true,
                maxLength: 20,
                description: 'Número da mesa (para consumo local).',
                example: '04',
            },
            payment_method: { $ref: '#/components/schemas/PaymentMethod' },
            paymentMethod: {
                allOf: [{ $ref: '#/components/schemas/PaymentMethod' }],
                description: 'Alias opcional para `payment_method`.',
            },
            notes: {
                type: 'string',
                nullable: true,
                maxLength: 1000,
                description: 'Observações/detalhes do pedido.',
            },
            is_preorder: {
                type: 'boolean',
                description: 'Marca/desmarca o pedido como encomenda (`false` limpa automaticamente `scheduled_for` e `preorder_note`).',
            },
            scheduled_for: {
                type: 'string',
                format: 'date-time',
                nullable: true,
                description: 'Data e horário agendados da encomenda (Horário de Brasília).',
                example: '2026-12-23T20:30:00.000-03:00',
            },
            preorder_note: {
                type: 'string',
                nullable: true,
                maxLength: 255,
                description: 'Recado opcional da encomenda.',
            },
        },
    },
    TrackOrderWhatsappResponse: {
        type: 'object',
        required: ['msg', 'orderId', 'chatId'],
        properties: {
            msg: { type: 'string', example: 'Resumo do pedido #12 enviado para o seu WhatsApp!' },
            orderId: { type: 'integer', example: 12 },
            chatId: { type: 'string', example: '5527988460599@c.us' },
        },
    },
    DispatchOrderRequest: {
        type: 'object',
        description:
            'Corpo opcional para liberação de entrega (pode ser `{}`). Campos de telefone (`phone`, `customerPhone`, `customer_phone`) são rejeitados com 400 por segurança.',
        properties: {
            courierName: {
                type: 'string',
                maxLength: 120,
                description: 'Nome do entregador para inclusão na mensagem do WhatsApp.',
                example: 'Carlos Motoboy',
            },
            delivererName: {
                type: 'string',
                maxLength: 120,
                description: 'Alias alternativo para `courierName`.',
                example: 'Carlos Motoboy',
            },
            estimatedTime: {
                oneOf: [
                    { type: 'number', minimum: 0, exclusiveMinimum: true, maximum: 600, example: 25 },
                    { type: 'string', maxLength: 60, example: '20 a 30 minutos' },
                ],
                description: 'Previsão de entrega exibida ao cliente.',
            },
            forceResend: {
                type: 'boolean',
                description: 'Quando `true`, permite reenviar a notificação para pedidos já marcados como "Saiu para entrega" ou "Entregue".',
                example: false,
            },
        },
    },
    DispatchOrderResponse: {
        type: 'object',
        required: ['msg', 'orderId', 'status', 'chatId'],
        properties: {
            msg: {
                type: 'string',
                example: 'Pedido #12 liberado para entrega e cliente notificado.',
            },
            orderId: { type: 'integer', example: 12 },
            status: { type: 'string', example: 'Saiu para entrega' },
            chatId: { type: 'string', example: '5527988460599@c.us' },
        },
    },
    Unit: {
        type: 'object',
        properties: {
            id: { type: 'integer', example: 1 },
            category: { type: 'string', example: 'Sushi' },
            name: { type: 'string', example: 'Sushi Salmão' },
            price: { type: 'number', format: 'float', example: 3 },
            quantity_step: {
                type: 'integer',
                enum: [1, 5],
                description: 'Passo obrigatório de quantidade por sabor (5 para peças Hot/Hot Especial; 1 para demais peças).',
                example: 1,
            },
            image_url: {
                type: 'string',
                nullable: true,
                maxLength: 500,
                description: 'URL ou caminho relativo da foto da peça unitária.',
                example: '/uploads/menu/unit-sushi.jpg',
            },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
        },
    },
    CreateUnitRequest: {
        type: 'object',
        description:
            'Criação de peça unitária para seleção individual ou seção Monte seu Combo. Aceita `category`/`name`/`price` ou os aliases em português `categoria`/`nome`/`preco` (rejeita com 400 caso ambos sejam enviados com valores divergentes).',
        properties: {
            category: { type: 'string', minLength: 1, maxLength: 80, example: 'Joy' },
            categoria: { type: 'string', minLength: 1, maxLength: 80, description: 'Alias para `category`.', example: 'Joy' },
            name: { type: 'string', minLength: 2, maxLength: 120, example: 'Joy Cream Cheese' },
            nome: { type: 'string', minLength: 2, maxLength: 120, description: 'Alias para `name`.', example: 'Joy Cream Cheese' },
            price: {
                type: 'number',
                minimum: 0,
                exclusiveMinimum: true,
                maximum: 100000,
                example: 4.2,
            },
            preco: {
                type: 'number',
                minimum: 0,
                exclusiveMinimum: true,
                maximum: 100000,
                description: 'Alias para `price`.',
                example: 4.2,
            },
            image_url: {
                type: 'string',
                nullable: true,
                maxLength: 500,
                example: '/uploads/menu/unit-sushi.jpg',
            },
        },
    },
    UpdateUnitRequest: {
        type: 'object',
        minProperties: 1,
        description:
            'Atualização parcial de peça unitária (ao menos um campo válido deve ser informado em inglês ou alias em português).',
        properties: {
            category: { type: 'string', minLength: 1, maxLength: 80, example: 'Hot Especial' },
            categoria: { type: 'string', minLength: 1, maxLength: 80, example: 'Hot Especial' },
            name: { type: 'string', minLength: 2, maxLength: 120, example: 'Hot Salmão Alho-Poró' },
            nome: { type: 'string', minLength: 2, maxLength: 120, example: 'Hot Salmão Alho-Poró' },
            price: {
                type: 'number',
                minimum: 0,
                exclusiveMinimum: true,
                maximum: 100000,
                example: 4.1,
            },
            preco: {
                type: 'number',
                minimum: 0,
                exclusiveMinimum: true,
                maximum: 100000,
                example: 4.1,
            },
            image_url: {
                type: 'string',
                nullable: true,
                maxLength: 500,
                example: '/uploads/menu/unit-sushi.jpg',
            },
        },
    },
    City: {
        type: 'object',
        properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'Vitória' },
            normalized_name: { type: 'string', example: 'vitoria' },
            state: { type: 'string', example: 'ES' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
        },
    },
    DeliveryFee: {
        type: 'object',
        properties: {
            id: { type: 'integer', example: 1 },
            city_id: { type: 'integer', example: 1 },
            neighborhood: { type: 'string', example: 'JARDIM CAMBURI' },
            normalized_neighborhood: { type: 'string', example: 'jardim camburi' },
            region: { type: 'string', example: 'VIII - Jardim Camburi' },
            fee: { type: 'number', format: 'float', example: 14 },
            city: { $ref: '#/components/schemas/City' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
        },
    },
    CreateDeliveryFeeRequest: {
        type: 'object',
        description:
            'Cadastro de taxa de entrega para um bairro vinculado a uma cidade (exclusivo admin). Aceita `city_id` ou `cidade`/`city` e aliases em português (`bairro`, `regiao`, `taxa`).',
        properties: {
            city_id: { type: 'integer', minimum: 1, maximum: 2147483647, example: 2 },
            cidade: { type: 'string', minLength: 2, maxLength: 120, example: 'Vila Velha' },
            city: { type: 'string', minLength: 2, maxLength: 120, example: 'Vila Velha' },
            estado: { type: 'string', minLength: 2, maxLength: 2, example: 'ES' },
            bairro: { type: 'string', minLength: 2, maxLength: 120, example: 'Praia da Costa' },
            neighborhood: { type: 'string', minLength: 2, maxLength: 120, example: 'Praia da Costa' },
            regiao: { type: 'string', minLength: 2, maxLength: 120, example: 'Vila Velha - Orla' },
            region: { type: 'string', minLength: 2, maxLength: 120, example: 'Vila Velha - Orla' },
            taxa: { type: 'number', minimum: 0, maximum: 10000, example: 12.5 },
            fee: { type: 'number', minimum: 0, maximum: 10000, example: 12.5 },
        },
    },
    UpdateDeliveryFeeRequest: {
        type: 'object',
        minProperties: 1,
        description: 'Atualização parcial de taxa de entrega (exclusivo admin).',
        properties: {
            city_id: { type: 'integer', minimum: 1, maximum: 2147483647, example: 2 },
            cidade: { type: 'string', minLength: 2, maxLength: 120, example: 'Vila Velha' },
            bairro: { type: 'string', minLength: 2, maxLength: 120, example: 'Praia da Costa' },
            regiao: { type: 'string', minLength: 2, maxLength: 120, example: 'Vila Velha - Orla' },
            taxa: { type: 'number', minimum: 0, maximum: 10000, example: 15 },
            fee: { type: 'number', minimum: 0, maximum: 10000, example: 15 },
        },
    },
    CepDeliveryInfo: {
        type: 'object',
        properties: {
            covered: { type: 'boolean', example: true },
            to_be_arranged: { type: 'boolean', example: false },
            city_id: { type: 'integer', nullable: true, example: 1 },
            city: { type: 'string', nullable: true, example: 'Vitória' },
            neighborhood: { type: 'string', nullable: true, example: 'PRAIA DO CANTO' },
            region: { type: 'string', nullable: true, example: 'V - Praia do Canto' },
            fee: { type: 'number', format: 'float', nullable: true, example: 10 },
            message: { type: 'string', nullable: true, example: 'Taxa de entrega a combinar para esta localidade.' },
        },
    },
    CepLookupResponse: {
        type: 'object',
        properties: {
            CEP: { type: 'string', example: '29055200' },
            cep: { type: 'string', example: '29055-200' },
            rua: { type: 'string', example: 'Rua Aleixo Netto' },
            bairro: { type: 'string', example: 'Praia do Canto' },
            cidade: { type: 'string', example: 'Vitória' },
            estado: { type: 'string', example: 'ES' },
            complemento: { type: 'string', nullable: true, example: null },
            delivery: { $ref: '#/components/schemas/CepDeliveryInfo' },
        },
    },
    AdminCustomerSearchItem: {
        type: 'object',
        properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'João Balcão' },
            phone: { type: 'string', example: '55991234567' },
            address: { type: 'string', nullable: true, example: 'Rua A, 10 - Centro, Vitória/ES - CEP 29010000' },
            has_password: { type: 'boolean', example: false },
            addresses: {
                type: 'array',
                items: { $ref: '#/components/schemas/Address' },
            },
        },
    },
    ForgotPasswordRequest: {
        type: 'object',
        required: ['phone'],
        properties: {
            phone: { type: 'string', example: '(55) 99887-7665' },
        },
    },
    ResetPasswordRequest: {
        type: 'object',
        required: ['phone', 'code', 'newPassword'],
        properties: {
            phone: { type: 'string', example: '(55) 99887-7665' },
            code: { type: 'string', pattern: '^\\d{6}$', example: '123456' },
            newPassword: { type: 'string', minLength: 8, maxLength: 72, example: 'NovaSenha123!' },
            repeatPassword: { type: 'string', minLength: 8, maxLength: 72, example: 'NovaSenha123!' },
        },
    },
    ResendWhatsAppRequest: {
        type: 'object',
        properties: {
            type: {
                type: 'string',
                enum: ['confirmation', 'dispatch', 'auto'],
                default: 'auto',
                example: 'auto',
            },
        },
    },
    ResendWhatsAppResponse: {
        type: 'object',
        properties: {
            msg: { type: 'string', example: 'Mensagem de WhatsApp reenviada com sucesso.' },
            orderId: { type: 'integer', example: 12 },
            chatId: { type: 'string', nullable: true, example: '5527988460599@c.us' },
            type: { type: 'string', enum: ['confirmation', 'dispatch'], example: 'confirmation' },
            whatsapp_status: { type: 'string', enum: ['sent', 'failed'], example: 'sent' },
            whatsapp_error: { type: 'string', nullable: true, example: null },
        },
    },
    CreateSoftCustomerRequest: {
        type: 'object',
        required: ['name', 'phone'],
        properties: {
            name: { type: 'string', minLength: 2, maxLength: 120, example: 'Carlos PDV' },
            phone: { type: 'string', example: '(55) 99222-3344' },
            cpf: { type: 'string', nullable: true, example: '52998224725' },
            address: {
                type: 'object',
                nullable: true,
                properties: {
                    name: { type: 'string', example: 'Casa' },
                    CEP: { type: 'string', example: '29010-000' },
                    estado: { type: 'string', example: 'ES' },
                    rua: { type: 'string', example: 'Rua Central' },
                    numero_casa: { type: 'string', example: '45' },
                    bairro: { type: 'string', example: 'Centro' },
                    cidade: { type: 'string', example: 'Vitória' },
                    referencia: { type: 'string', nullable: true, example: 'Portão preto' },
                },
            },
        },
    },
    SoftCustomerResponse: {
        type: 'object',
        properties: {
            msg: { type: 'string', example: 'Cliente cadastrado com sucesso no PDV.' },
            customer: { $ref: '#/components/schemas/AdminCustomerSearchItem' },
            addresses: {
                type: 'array',
                items: { $ref: '#/components/schemas/Address' },
            },
        },
    },
    SoftAccountCheckResponse: {
        type: 'object',
        properties: {
            hasSoftAccount: { type: 'boolean', example: true },
        },
    },
    SoftAccountVerifyOtpRequest: {
        type: 'object',
        required: ['phone', 'code'],
        properties: {
            phone: { type: 'string', example: '(55) 99444-5566' },
            code: { type: 'string', pattern: '^\\d{6}$', example: '123456' },
        },
    },
    SoftAccountVerifyOtpResponse: {
        type: 'object',
        properties: {
            msg: { type: 'string', example: 'Código confirmado.' },
            prefill: {
                type: 'object',
                properties: {
                    name: { type: 'string', example: 'Carlos PDV' },
                    phone: { type: 'string', example: '55994445566' },
                    address: { $ref: '#/components/schemas/Address' },
                },
            },
        },
    },
};

const responses = {
    BadRequest: {
        description: 'Requisição inválida: erro de validação, sintaxe JSON ou regra de negócio.',
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
                example: {
                    msg: 'Um ou mais dados fornecidos estão incorretos',
                    status: 400,
                },
            },
        },
    },
    Unauthorized: {
        description: 'Não autenticado: token JWT ausente, inválido, expirado ou senha atual incorreta.',
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
                example: {
                    msg: 'Acesso negado.',
                    status: 401,
                },
            },
        },
    },
    Forbidden: {
        description: 'Acesso proibido: papel insuficiente (`admin` requerido) ou tentativa de acesso a recurso de outro usuário (anti-IDOR/BOLA).',
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
                example: {
                    msg: 'Acesso negado: permissão insuficiente.',
                    status: 403,
                },
            },
        },
    },
    NotFound: {
        description: 'Registro ou rota não encontrada.',
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
                example: {
                    msg: 'Registro não encontrado',
                    status: 404,
                },
            },
        },
    },
    Conflict: {
        description: 'Conflito de integridade referencial no banco de dados.',
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
                example: {
                    msg: 'Não é possível excluir registro vinculado a pedidos existentes.',
                    status: 409,
                },
            },
        },
    },
    PayloadTooLarge: {
        description: 'Corpo da requisição excede o limite de 16kb.',
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
                example: {
                    msg: 'Corpo da requisição excede o limite permitido (16kb).',
                    status: 413,
                },
            },
        },
    },
    TooManyRequests: {
        description: 'Limite de requisições por IP excedido (`express-rate-limit`).',
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
                example: {
                    msg: 'Você enviou muitas solicitações. Aguarde um pouco e tente novamente.',
                    status: 429,
                },
            },
        },
    },
    ServiceUnavailable: {
        description: 'Cliente do WhatsApp Web ainda não está conectado/pronto para enviar mensagens.',
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
                example: {
                    msg: 'Cliente do WhatsApp ainda não está pronto para enviar mensagens.',
                    status: 503,
                },
            },
        },
    },
    InternalServerError: {
        description: 'Erro interno inesperado do servidor.',
        content: {
            'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
                example: {
                    msg: 'Erro interno do servidor',
                    status: 500,
                },
            },
        },
    },
};

module.exports = {
    securitySchemes,
    parameters,
    schemas,
    responses,
};
