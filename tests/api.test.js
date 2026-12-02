const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const dataSource = require('../src/models');
const OrderServices = require('../src/services/OrderServices.js');
const { EncryptPassword } = require('../src/cfg/bcryptHash.js');
const BaseError = require('../src/errors/BaseError.js');
const NotFound = require('../src/errors/NotFound.js');
const RequisicaoIncorreta = require('../src/errors/RequisicaoIncorreta.js');

const whatsappStubState = {
    botReady: true,
    sentDispatches: [],
    sentOrders: [],
};

// Injeta dublê controlado de whatsappWeb.js antes de carregar app.js para evitar abrir o navegador real
const whatsappModulePath = require.resolve('../src/cfg/whatsappWeb.js');
const orderServices = new OrderServices();

async function stubDispatchOrderForDelivery(orderId, dispatchData = {}) {
    if (dispatchData.adminRole !== undefined && dispatchData.adminRole !== 'admin') {
        throw new BaseError(
            'Acesso negado: apenas administradores podem liberar pedidos para entrega.',
            403
        );
    }
    if (!orderId) {
        throw new RequisicaoIncorreta('ID do pedido não informado.');
    }
    if (!whatsappStubState.botReady) {
        throw new BaseError(
            'Cliente do WhatsApp ainda não está pronto para enviar mensagens.',
            503
        );
    }

    const existing = await orderServices.getOrderWithDetailsById(orderId);
    if (!existing) {
        throw new NotFound(`Pedido #${orderId} não encontrado.`);
    }
    if (existing.status === 'Cancelado') {
        throw new RequisicaoIncorreta(
            `O pedido #${existing.id} está cancelado e não pode ser liberado para entrega.`
        );
    }
    if (
        (existing.status === 'Saiu para entrega' || existing.status === 'Entregue') &&
        !dispatchData.forceResend
    ) {
        throw new RequisicaoIncorreta(
            `O pedido #${existing.id} já foi liberado para entrega (status: ${existing.status}).`
        );
    }

    const { order } = await orderServices.releaseOrderForDelivery(orderId);
    const digits = String(dispatchData.phone || order.Customer?.phone || '5527988460599').replace(
        /\D/g,
        ''
    );
    const chatId = `${digits.startsWith('55') ? digits : `55${digits}`}@c.us`;
    whatsappStubState.sentDispatches.push({
        orderId: order.id,
        chatId,
        courierName: dispatchData.courierName || null,
    });

    return {
        orderId: order.id,
        status: order.status,
        chatId,
        message: `Pedido #${order.id} saiu para entrega`,
        sentMessage: { id: { _serialized: `mock-msg-${order.id}` } },
    };
}

async function stubDispatchLastCustomerOrder(options = {}) {
    if (options.adminRole !== undefined && options.adminRole !== 'admin') {
        throw new BaseError(
            'Acesso negado: apenas administradores podem liberar pedidos para entrega.',
            403
        );
    }
    const lastPendingId = await orderServices.getLastPendingOrderId();
    if (!lastPendingId) {
        throw new NotFound(
            'Não há pedidos pendentes ("Em preparo") aguardando liberação para entrega.'
        );
    }
    return stubDispatchOrderForDelivery(lastPendingId, options);
}

async function stubSendCustomerOrder(orderInput, appOrderData = {}) {
    const isObj = typeof orderInput === 'object' && orderInput !== null;
    const orderId = isObj ? orderInput.orderId ?? orderInput.order_id ?? orderInput.id : orderInput;
    if (!orderId) {
        throw new RequisicaoIncorreta('ID do pedido não informado.');
    }
    if (!whatsappStubState.botReady) {
        throw new BaseError('Cliente do WhatsApp ainda não está pronto para enviar mensagens.', 503);
    }
    const existing = await orderServices.getOrderWithDetailsById(orderId);
    if (!existing) {
        throw new NotFound(`Pedido #${orderId} não encontrado.`);
    }
    const digits = String(appOrderData.phone || existing.Customer?.phone || '5527988460599').replace(/\D/g, '');
    const chatId = `${digits.startsWith('55') ? digits : `55${digits}`}@c.us`;
    whatsappStubState.sentOrders.push({
        orderId: existing.id,
        chatId,
        notes: existing.notes || null,
    });
    return {
        orderId: existing.id,
        chatId,
        message: `Pedido #${existing.id} (${existing.status})`,
        sentMessage: { id: { _serialized: `mock-order-${existing.id}` } },
    };
}

require.cache[whatsappModulePath] = {
    id: whatsappModulePath,
    filename: whatsappModulePath,
    loaded: true,
    exports: {
        bot: {},
        waitUntilBotReady: async () => {},
        disconnectBot: async () => {},
        sendCustomerOrder: stubSendCustomerOrder,
        dispatchOrderForDelivery: stubDispatchOrderForDelivery,
        dispatchLastCustomerOrder: stubDispatchLastCustomerOrder,
    },
};

const app = require('../app.js');

describe('Bateria de Testes — Endpoints da API Shimã Sushi', () => {
    let server;
    let baseUrl;

    function buildValidCpf(offset = 0) {
        const num = 200000000 + ((Date.now() + offset * 131 + Math.floor(Math.random() * 50)) % 700000000);
        const digits = String(num).slice(0, 9).split('').map(Number);
        if (digits.every((d) => d === digits[0])) {
            digits[8] = (digits[8] + 1) % 10;
        }
        let sum1 = 0;
        for (let i = 0; i < 9; i++) sum1 += digits[i] * (10 - i);
        let d1 = (sum1 * 10) % 11;
        if (d1 === 10) d1 = 0;
        const ten = [...digits, d1];
        let sum2 = 0;
        for (let i = 0; i < 10; i++) sum2 += ten[i] * (11 - i);
        let d2 = (sum2 * 10) % 11;
        if (d2 === 10) d2 = 0;
        return `${digits.join('')}${d1}${d2}`;
    }

    const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const customerCpf = buildValidCpf(1);
    const extraCustomerCpf = buildValidCpf(2);
    const adminCpf = buildValidCpf(3);
    const unknownCpf = buildValidCpf(4);
    const customerAddress = {
        CEP: '29010-000',
        estado: 'ES',
        rua: 'Rua das Flores',
        numero_casa: '200',
        bairro: 'Centro',
        cidade: 'Vitória',
        referencia: 'Próximo à praça',
    };
    let customerPassword = 'SenhaUser123!';
    const adminPassword = 'SenhaAdmin123!';

    let customerId;
    let extraCustomerId;
    let adminId;
    let userToken;
    let adminToken;
    let createdMenuItemId;
    const createdOrderIds = [];

    async function apiRequest(path, { method = 'GET', token, body } = {}) {
        const headers = {};
        if (body !== undefined) {
            headers['Content-Type'] = 'application/json';
        }
        if (token) {
            headers.authorization = `Bearer ${token}`;
        }
        const response = await fetch(`${baseUrl}${path}`, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const text = await response.text();
        let data = text;
        try {
            data = JSON.parse(text);
        } catch (_) {
            // Mantém resposta textual quando não for JSON (ex.: GET /)
        }
        return { status: response.status, headers: response.headers, data };
    }

    before(async () => {
        await dataSource.sequelize.authenticate();

        // Cria admin temporário diretamente no banco para testar rotas exclusivas de admin
        const hashedAdminPw = await EncryptPassword(adminPassword);
        const admin = await dataSource.Customer.create({
            name: 'Admin Teste API',
            password: hashedAdminPw,
            cpf: adminCpf,
            address: 'Rua do Restaurante, 100 - Centro',
            phone: '27999990000',
            role: 'admin',
        });
        adminId = admin.id;

        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
        try {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdMenuItemId) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuItemId } }).catch(() => {});
            }
            const idsToDelete = [customerId, extraCustomerId, adminId].filter(Boolean);
            if (idsToDelete.length > 0) {
                await dataSource.Customer.destroy({ where: { id: idsToDelete } }).catch(() => {});
            }
        } finally {
            if (server) {
                if (typeof server.closeAllConnections === 'function') {
                    server.closeAllConnections();
                }
                await new Promise((resolve) => server.close(resolve));
            }
            await dataSource.sequelize.close().catch(() => {});
        }
    });

    describe('1. Rotas gerais e middleware 404', () => {
        it('GET / deve responder 200 com "Shimã Sushi API"', async () => {
            const res = await apiRequest('/');
            assert.equal(res.status, 200);
            assert.equal(res.data, 'Shimã Sushi API');
        });

        it('GET /rota-inexistente deve responder 404 padronizado via handler404', async () => {
            const res = await apiRequest('/rota-que-nao-existe');
            assert.equal(res.status, 404);
            assert.equal(res.data.status, 404);
            assert.equal(res.data.msg, 'Página não encontrada');
        });

        describe('1.1 Documentação OpenAPI / Swagger (/api-docs, /api-docs.json)', () => {
            function extractExpressRoutes(expressApp) {
                const router = expressApp.router || expressApp._router;
                const operations = [];
                function walk(stack, prefix = '') {
                    for (const layer of stack) {
                        if (layer.route) {
                            const fullPath = prefix + layer.route.path;
                            const methods = Object.keys(layer.route.methods).filter(
                                (m) => layer.route.methods[m] && m !== '_all'
                            );
                            const requiresAuth = layer.route.stack.some(
                                (routeLayer) => routeLayer.name === 'tokenValidate'
                            );
                            for (const method of methods) {
                                operations.push({
                                    method: method.toLowerCase(),
                                    path: fullPath,
                                    requiresAuth,
                                });
                            }
                        } else if (layer.handle && Array.isArray(layer.handle.stack)) {
                            walk(layer.handle.stack, prefix + (layer.path || ''));
                        }
                    }
                }
                walk(router.stack);
                return operations;
            }

            function normalizeRoutePath(routePath) {
                const withOpenApiParams = routePath.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
                return withOpenApiParams.length > 1
                    ? withOpenApiParams.replace(/\/+$/, '')
                    : withOpenApiParams;
            }

            it('GET /api-docs.json deve responder 200 com especificação OpenAPI 3.0.3 e esquemas completos', async () => {
                const res = await apiRequest('/api-docs.json');
                assert.equal(res.status, 200);
                assert.ok(
                    (res.headers.get('content-type') || '').includes('application/json'),
                    'Content-Type de /api-docs.json deve ser application/json'
                );

                const spec = res.data;
                assert.equal(spec.openapi, '3.0.3');
                assert.equal(spec.info?.title, 'Shimã Sushi API');
                assert.ok(spec.components?.securitySchemes?.bearerAuth);
                for (const schemaName of [
                    'Customer',
                    'Address',
                    'City',
                    'DeliveryFee',
                    'CepLookupResponse',
                    'MenuItem',
                    'MenuImage',
                    'Unit',
                    'Order',
                    'OrderItem',
                    'PaginationMeta',
                    'ErrorResponse',
                ]) {
                    assert.ok(
                        spec.components?.schemas?.[schemaName],
                        `Schema ${schemaName} deve estar definido em components.schemas`
                    );
                }

                // Valida conformidade estrita OpenAPI 3.0.3 ($ref interno e exclusiveMinimum/exclusiveMaximum booleanos)
                function resolveInternalRef(ref) {
                    if (typeof ref !== 'string' || !ref.startsWith('#/')) return null;
                    let cur = spec;
                    for (const part of ref.slice(2).split('/')) {
                        if (!cur || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, part)) {
                            return null;
                        }
                        cur = cur[part];
                    }
                    return cur;
                }

                function validateOpenApi3Node(node, nodePath = 'spec') {
                    if (!node || typeof node !== 'object') return;
                    if (Array.isArray(node)) {
                        node.forEach((item, idx) => validateOpenApi3Node(item, `${nodePath}[${idx}]`));
                        return;
                    }
                    if (Object.prototype.hasOwnProperty.call(node, '$ref')) {
                        const target = resolveInternalRef(node.$ref);
                        assert.ok(
                            target && typeof target === 'object',
                            `Referência $ref inválida em ${nodePath}: ${node.$ref}`
                        );
                        const siblingKeys = Object.keys(node).filter((k) => k !== '$ref');
                        assert.deepEqual(
                            siblingKeys,
                            [],
                            `OpenAPI 3.0.3 não permite chaves irmãs junto a $ref em ${nodePath}: ${siblingKeys.join(', ')}`
                        );
                    }
                    if (Object.prototype.hasOwnProperty.call(node, 'exclusiveMinimum')) {
                        assert.equal(
                            typeof node.exclusiveMinimum,
                            'boolean',
                            `exclusiveMinimum deve ser booleano em OpenAPI 3.0.3 (${nodePath})`
                        );
                    }
                    if (Object.prototype.hasOwnProperty.call(node, 'exclusiveMaximum')) {
                        assert.equal(
                            typeof node.exclusiveMaximum,
                            'boolean',
                            `exclusiveMaximum deve ser booleano em OpenAPI 3.0.3 (${nodePath})`
                        );
                    }
                    for (const [k, v] of Object.entries(node)) {
                        validateOpenApi3Node(v, `${nodePath}.${k}`);
                    }
                }

                validateOpenApi3Node(spec);
            });

            it('GET /api-docs e GET /api-docs/ devem servir a interface Swagger UI sem cair no 404', async () => {
                const redirectRes = await fetch(`${baseUrl}/api-docs`, { redirect: 'manual' });
                assert.ok(
                    redirectRes.status === 301 || redirectRes.status === 200,
                    `GET /api-docs deveria responder 301 ou 200, recebeu ${redirectRes.status}`
                );

                const uiRes = await apiRequest('/api-docs/');
                assert.equal(uiRes.status, 200);
                assert.ok(
                    (uiRes.headers.get('content-type') || '').includes('text/html'),
                    'GET /api-docs/ deve retornar HTML'
                );
                assert.ok(uiRes.data.includes('Shimã Sushi API — Documentação Swagger'));
                assert.ok(uiRes.data.includes('swagger-ui'));

                const initRes = await apiRequest('/api-docs/swagger-ui-init.js');
                assert.equal(initRes.status, 200);
                assert.ok(initRes.data.includes('Shimã Sushi API'));
            });

            it('OpenAPI deve cobrir 100% das rotas do Express sem endpoints faltantes ou fantasmas e manter paridade de segurança', async () => {
                const { data: spec } = await apiRequest('/api-docs.json');

                const expressOperations = extractExpressRoutes(app).filter(
                    (op) => op.path !== '/api-docs.json' && !op.path.startsWith('/api-docs')
                );
                const expressMap = new Map();
                for (const op of expressOperations) {
                    const key = `${op.method.toUpperCase()} ${normalizeRoutePath(op.path)}`;
                    expressMap.set(key, op);
                }

                const httpMethods = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head']);
                const openApiMap = new Map();
                for (const [docPath, pathItem] of Object.entries(spec.paths || {})) {
                    if (docPath === '/api-docs.json' || docPath.startsWith('/api-docs')) {
                        continue;
                    }
                    for (const [method, operation] of Object.entries(pathItem || {})) {
                        if (!httpMethods.has(method.toLowerCase())) continue;
                        const key = `${method.toUpperCase()} ${normalizeRoutePath(docPath)}`;
                        openApiMap.set(key, operation);
                    }
                }

                const expressKeys = Array.from(expressMap.keys()).sort();
                const openApiKeys = Array.from(openApiMap.keys()).sort();
                assert.deepEqual(
                    openApiKeys,
                    expressKeys,
                    'As rotas documentadas no OpenAPI devem corresponder exatamente às rotas registradas no Express'
                );
                assert.equal(openApiKeys.length, 69);

                for (const [key, expressOp] of expressMap.entries()) {
                    const docOp = openApiMap.get(key);
                    const hasBearerAuth =
                        Array.isArray(docOp.security) &&
                        docOp.security.some((sec) => Object.prototype.hasOwnProperty.call(sec, 'bearerAuth'));

                    if (expressOp.requiresAuth) {
                        assert.equal(
                            hasBearerAuth,
                            true,
                            `Rota protegida ${key} deve exigir bearerAuth no OpenAPI`
                        );
                    } else {
                        assert.equal(
                            !docOp.security || docOp.security.length === 0,
                            true,
                            `Rota pública ${key} não deve exigir autenticação no OpenAPI`
                        );
                    }
                }
            });
        });
    });

    describe('2. Clientes e Autenticação (/register, /login, /users/, /addresses/)', () => {
        it('POST /register sem campos obrigatórios deve retornar 400', async () => {
            const res = await apiRequest('/register', {
                method: 'POST',
                body: { name: 'Incompleto' },
            });
            assert.equal(res.status, 400);
            assert.equal(res.data.status, 400);
        });

        it('POST /register com senhas divergentes deve retornar 400', async () => {
            const res = await apiRequest('/register', {
                method: 'POST',
                body: {
                    name: 'Cliente Teste',
                    password: customerPassword,
                    repeatPassword: 'OutraSenha999',
                    cpf: customerCpf,
                    address: customerAddress,
                    phone: '27988460599',
                },
            });
            assert.equal(res.status, 400);
            assert.equal(res.data.msg, 'As senhas não coincidem');
        });

        it('POST /register válido deve retornar 201 com role user, CPF salvo, endereço na tabela addresses e sem expor password', async () => {
            const res = await apiRequest('/register', {
                method: 'POST',
                body: {
                    name: 'Cliente Teste API',
                    password: customerPassword,
                    repeatPassword: customerPassword,
                    cpf: `${customerCpf.slice(0, 3)}.${customerCpf.slice(3, 6)}.${customerCpf.slice(6, 9)}-${customerCpf.slice(9)}`,
                    address: customerAddress,
                    phone: '27988460599',
                },
            });
            assert.equal(res.status, 201);
            assert.equal(res.data.msg, 'Usuário criado com sucesso');
            assert.ok(res.data.user.id);
            assert.equal(res.data.user.cpf, customerCpf);
            assert.equal(res.data.user.role, 'user');
            assert.equal(res.data.user.password, undefined);
            assert.ok(Array.isArray(res.data.user.addresses));
            assert.equal(res.data.user.addresses.length, 1);
            assert.equal(res.data.user.addresses[0].CEP, '29010000');
            assert.equal(res.data.user.addresses[0].estado, 'ES');
            assert.equal(res.data.user.addresses[0].rua, 'Rua das Flores');
            assert.equal(res.data.user.addresses[0].numero_casa, '200');
            assert.equal(res.data.user.addresses[0].bairro, 'Centro');
            assert.equal(res.data.user.addresses[0].cidade, 'Vitória');
            assert.equal(res.data.user.addresses[0].referencia, 'Próximo à praça');
            customerId = res.data.user.id;
        });

        it('POST /register com CPF duplicado deve retornar 400', async () => {
            const res = await apiRequest('/register', {
                method: 'POST',
                body: {
                    name: 'Duplicado',
                    password: customerPassword,
                    repeatPassword: customerPassword,
                    cpf: customerCpf,
                    address: customerAddress,
                    phone: '27988460591',
                },
            });
            assert.equal(res.status, 400);
            assert.equal(res.data.msg, 'CPF já cadastrado');
        });

        it('POST /register com telefone duplicado (inclusive com DDI 55/máscara) deve retornar 400', async () => {
            const res = await apiRequest('/register', {
                method: 'POST',
                body: {
                    name: 'Telefone Duplicado',
                    password: customerPassword,
                    repeatPassword: customerPassword,
                    cpf: buildValidCpf(99),
                    address: customerAddress,
                    phone: '+55 (27) 98846-0599',
                },
            });
            assert.equal(res.status, 400);
            assert.equal(res.data.msg, 'Telefone já cadastrado');
        });

        it('POST /users/ deve registrar um segundo cliente via alias de cadastro com endereço plano', async () => {
            const res = await apiRequest('/users/', {
                method: 'POST',
                body: {
                    name: 'Cliente Alias Users',
                    password: customerPassword,
                    repeatPassword: customerPassword,
                    cpf: extraCustomerCpf,
                    CEP: '29055-200',
                    estado: 'es',
                    rua: 'Rua Alias',
                    numero_casa: '77',
                    bairro: 'Praia do Canto',
                    cidade: 'Vitória',
                    phone: '27988460598',
                },
            });
            assert.equal(res.status, 201);
            assert.equal(res.data.user.password, undefined);
            assert.equal(res.data.user.cpf, extraCustomerCpf);
            assert.equal(res.data.user.addresses[0].estado, 'ES');
            assert.equal(res.data.user.addresses[0].referencia, null);
            extraCustomerId = res.data.user.id;
        });

        it('POST /login sem dados deve retornar 400', async () => {
            const res = await apiRequest('/login', { method: 'POST', body: {} });
            assert.equal(res.status, 400);
        });

        it('POST /login com CPF/telefone inexistente ou senha incorreta deve retornar 401 uniforme (anti-enumeração)', async () => {
            const noUserRes = await apiRequest('/login', {
                method: 'POST',
                body: { cpf: unknownCpf, password: 'SenhaQualquer123' },
            });
            assert.equal(noUserRes.status, 401);
            assert.equal(noUserRes.data.msg, 'CPF ou senha inválidos');

            const wrongPwRes = await apiRequest('/login', {
                method: 'POST',
                body: { cpf: customerCpf, password: 'SenhaErrada123' },
            });
            assert.equal(wrongPwRes.status, 401);
            assert.equal(wrongPwRes.data.msg, 'CPF ou senha inválidos');

            const noPhoneRes = await apiRequest('/login', {
                method: 'POST',
                body: { phone: '(27) 91111-2222', password: 'SenhaQualquer123' },
            });
            assert.equal(noPhoneRes.status, 401);
            assert.equal(noPhoneRes.data.msg, 'Telefone ou senha inválidos');

            const wrongPhonePwRes = await apiRequest('/login', {
                method: 'POST',
                body: { phone: '+55 (27) 98846-0599', password: 'SenhaErrada123' },
            });
            assert.equal(wrongPhonePwRes.status, 401);
            assert.equal(wrongPhonePwRes.data.msg, 'Telefone ou senha inválidos');
        });

        it('POST /login válido deve autenticar cliente (CPF e telefone) e admin retornando tokens JWT e user público', async () => {
            const userLogin = await apiRequest('/login', {
                method: 'POST',
                body: { cpf: customerCpf, password: customerPassword },
            });
            assert.equal(userLogin.status, 200);
            assert.ok(userLogin.data.token);
            assert.ok(userLogin.headers.get('authorization'));
            assert.equal(userLogin.data.user.id, customerId);
            assert.equal(userLogin.data.user.password, undefined);
            userToken = userLogin.data.token;

            const phoneLogin = await apiRequest('/login', {
                method: 'POST',
                body: { phone: '+55 (27) 98846-0599', password: customerPassword },
            });
            assert.equal(phoneLogin.status, 200);
            assert.ok(phoneLogin.data.token);
            assert.ok(phoneLogin.headers.get('authorization'));
            assert.equal(phoneLogin.data.user.id, customerId);
            assert.equal(phoneLogin.data.user.phone, '27988460599');
            assert.equal(phoneLogin.data.user.password, undefined);

            const adminLogin = await apiRequest('/login', {
                method: 'POST',
                body: { cpf: adminCpf, password: adminPassword },
            });
            assert.equal(adminLogin.status, 200);
            assert.ok(adminLogin.data.token);
            assert.equal(adminLogin.data.user.role, 'admin');
            adminToken = adminLogin.data.token;
        });

        it('POST /refresh deve exigir cookie HttpOnly válido, rotacionar refresh token e emitir novo JWT (200); POST /logout deve revogar (200)', async () => {
            const semCookie = await apiRequest('/refresh', { method: 'POST' });
            assert.equal(semCookie.status, 401);

            const loginRes = await fetch(`${baseUrl}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cpf: customerCpf, password: customerPassword, rememberMe: true }),
            });
            assert.equal(loginRes.status, 200);
            const setCookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [];
            const refreshCookieLine = setCookies.find((c) => c.startsWith('shima_refresh_token='));
            assert.ok(refreshCookieLine, 'POST /login deve definir cookie shima_refresh_token');
            assert.ok(/httponly/i.test(refreshCookieLine));
            assert.ok(/samesite=lax/i.test(refreshCookieLine));
            const cookiePair = refreshCookieLine.split(';')[0];

            const refreshRes = await fetch(`${baseUrl}/refresh`, {
                method: 'POST',
                headers: { Cookie: cookiePair },
            });
            assert.equal(refreshRes.status, 200);
            assert.ok(refreshRes.headers.get('authorization'));
            const refreshJson = await refreshRes.json();
            assert.ok(refreshJson.token);
            assert.equal(refreshJson.user.id, customerId);
            assert.equal(refreshJson.user.password, undefined);

            const rotatedSetCookies = refreshRes.headers.getSetCookie ? refreshRes.headers.getSetCookie() : [];
            const rotatedCookieLine = rotatedSetCookies.find((c) => c.startsWith('shima_refresh_token='));
            assert.ok(rotatedCookieLine, 'POST /refresh deve rotacionar cookie shima_refresh_token');
            const rotatedCookiePair = rotatedCookieLine.split(';')[0];
            assert.notEqual(rotatedCookiePair, cookiePair);

            const logoutRes = await fetch(`${baseUrl}/logout`, {
                method: 'POST',
                headers: { Cookie: rotatedCookiePair },
            });
            assert.equal(logoutRes.status, 200);

            const afterLogoutRefresh = await fetch(`${baseUrl}/refresh`, {
                method: 'POST',
                headers: { Cookie: rotatedCookiePair },
            });
            assert.equal(afterLogoutRefresh.status, 401);
        });

        it('GET /users/ deve exigir admin (401/403) e retornar lista sem password para admin (200)', async () => {
            const noToken = await apiRequest('/users/');
            assert.equal(noToken.status, 401);

            const nonAdmin = await apiRequest('/users/', { token: userToken });
            assert.equal(nonAdmin.status, 403);

            const res = await apiRequest('/users/', { token: adminToken });
            assert.equal(res.status, 200);
            assert.ok(Array.isArray(res.data));
            assert.ok(res.data.length > 0);
            for (const user of res.data) {
                assert.equal(user.password, undefined);
            }
        });

        it('GET /users/:id deve bloquear anônimo (401) e outro usuário (403 BOLA), e permitir dono/admin (200/404)', async () => {
            const noToken = await apiRequest(`/users/${customerId}`);
            assert.equal(noToken.status, 401);

            const bolaAttempt = await apiRequest(`/users/${extraCustomerId}`, { token: userToken });
            assert.equal(bolaAttempt.status, 403);

            const okRes = await apiRequest(`/users/${customerId}`, { token: userToken });
            assert.equal(okRes.status, 200);
            assert.equal(okRes.data.id, customerId);
            assert.equal(okRes.data.cpf, customerCpf);
            assert.equal(okRes.data.password, undefined);
            assert.ok(Array.isArray(okRes.data.addresses));
            assert.equal(okRes.data.addresses.length, 1);

            const notFoundRes = await apiRequest('/users/999999', { token: adminToken });
            assert.equal(notFoundRes.status, 404);
        });

        it('PUT /users/:id deve exigir auth/dono (401/403), exigir currentPassword para senha/CPF e atualizar (200)', async () => {
            const noToken = await apiRequest(`/users/${customerId}`, {
                method: 'PUT',
                body: { name: 'Sem Auth' },
            });
            assert.equal(noToken.status, 401);

            const bolaAttempt = await apiRequest(`/users/${extraCustomerId}`, {
                method: 'PUT',
                token: userToken,
                body: { name: 'Invasor' },
            });
            assert.equal(bolaAttempt.status, 403);

            const emptyRes = await apiRequest(`/users/${customerId}`, {
                method: 'PUT',
                token: userToken,
                body: {},
            });
            assert.equal(emptyRes.status, 400);

            const notFoundRes = await apiRequest('/users/999999', {
                method: 'PUT',
                token: adminToken,
                body: { name: 'Ninguém' },
            });
            assert.equal(notFoundRes.status, 404);

            const newPassword = 'NovaSenhaUser456!';
            const missingCurrentPw = await apiRequest(`/users/${customerId}`, {
                method: 'PUT',
                token: userToken,
                body: { password: newPassword },
            });
            assert.equal(missingCurrentPw.status, 400);

            const wrongCurrentPw = await apiRequest(`/users/${customerId}`, {
                method: 'PUT',
                token: userToken,
                body: { password: newPassword, currentPassword: 'SenhaErradaAtual!' },
            });
            assert.equal(wrongCurrentPw.status, 401);

            const okRes = await apiRequest(`/users/${customerId}`, {
                method: 'PUT',
                token: userToken,
                body: {
                    name: 'Cliente Atualizado',
                    password: newPassword,
                    currentPassword: customerPassword,
                    address: { numero_casa: '250A', referencia: 'Portão azul' },
                },
            });
            assert.equal(okRes.status, 200);
            assert.equal(okRes.data.update, true);
            customerPassword = newPassword;

            const updatedCheck = await apiRequest(`/users/${customerId}`, { token: userToken });
            assert.equal(updatedCheck.status, 200);
            assert.equal(updatedCheck.data.addresses[0].numero_casa, '250A');
            assert.equal(updatedCheck.data.addresses[0].referencia, 'Portão azul');

            const reloginRes = await apiRequest('/login', {
                method: 'POST',
                body: { cpf: customerCpf, password: customerPassword },
            });
            assert.equal(reloginRes.status, 200);
            userToken = reloginRes.data.token;
        });

        it('GET/POST/PUT/DELETE /addresses/ deve respeitar auth/RBAC/anti-IDOR e validar campos', async () => {
            const noToken = await apiRequest('/addresses/');
            assert.equal(noToken.status, 401);

            const userList = await apiRequest('/addresses/', { token: userToken });
            assert.equal(userList.status, 200);
            assert.equal(userList.data.length, 1);
            const firstAddrId = userList.data[0].id;

            const extraUserList = await apiRequest('/addresses/', { token: adminToken });
            const extraAddr = extraUserList.data.find((a) => a.customer_id === extraCustomerId);
            assert.ok(extraAddr);

            // BOLA: usuário comum tentando ler/editar/deletar endereço de outro cliente
            assert.equal((await apiRequest(`/addresses/${extraAddr.id}`, { token: userToken })).status, 403);
            assert.equal(
                (await apiRequest(`/addresses/${extraAddr.id}`, {
                    method: 'PUT',
                    token: userToken,
                    body: { rua: 'Rua Invadida' },
                })).status,
                403
            );
            assert.equal(
                (await apiRequest(`/addresses/${extraAddr.id}`, {
                    method: 'DELETE',
                    token: userToken,
                })).status,
                403
            );

            // Criar endereço adicional para o próprio usuário
            const createdAddr = await apiRequest('/addresses/', {
                method: 'POST',
                token: userToken,
                body: {
                    CEP: '29060-110',
                    estado: 'ES',
                    rua: 'Av. Dante Michelini',
                    numero_casa: '500',
                    bairro: 'Jardim da Penha',
                    cidade: 'Vitória',
                    referencia: 'Kiosk 4',
                },
            });
            assert.equal(createdAddr.status, 201);
            assert.equal(createdAddr.data.customer_id, customerId);
            assert.equal(createdAddr.data.CEP, '29060110');

            // Atualizar endereço criado
            const updatedAddr = await apiRequest(`/addresses/${createdAddr.data.id}`, {
                method: 'PUT',
                token: userToken,
                body: { numero_casa: '510' },
            });
            assert.equal(updatedAddr.status, 200);

            // Excluir endereço adicional criado
            const deletedAddr = await apiRequest(`/addresses/${createdAddr.data.id}`, {
                method: 'DELETE',
                token: userToken,
            });
            assert.equal(deletedAddr.status, 200);

            const checkRemaining = await apiRequest(`/addresses/${firstAddrId}`, { token: userToken });
            assert.equal(checkRemaining.status, 200);
        });

        it('DELETE /users/:id deve exigir auth/dono/admin (401/403), retornar 404 para inexistente e 200 para exclusão válida', async () => {
            const noToken = await apiRequest(`/users/${extraCustomerId}`, { method: 'DELETE' });
            assert.equal(noToken.status, 401);

            const bolaAttempt = await apiRequest(`/users/${extraCustomerId}`, {
                method: 'DELETE',
                token: userToken,
            });
            assert.equal(bolaAttempt.status, 403);

            const notFoundRes = await apiRequest('/users/999999', {
                method: 'DELETE',
                token: adminToken,
            });
            assert.equal(notFoundRes.status, 404);

            const okRes = await apiRequest(`/users/${extraCustomerId}`, {
                method: 'DELETE',
                token: adminToken,
            });
            assert.equal(okRes.status, 200);
            extraCustomerId = null;
        });
    });

    describe('3. Cardápio (/menu/)', () => {
        it('GET /menu/ público deve retornar 200 com array de itens', async () => {
            const res = await apiRequest('/menu/');
            assert.equal(res.status, 200);
            assert.ok(Array.isArray(res.data));
            for (const item of res.data) {
                assert.ok(Array.isArray(item.images));
            }
        });

        it('POST /menu/ deve exigir JWT (401), exigir admin (403), validar body vazio (400) e criar item como admin (201)', async () => {
            const noToken = await apiRequest('/menu/', {
                method: 'POST',
                body: { name: 'Teste', price: 10 },
            });
            assert.equal(noToken.status, 401);

            const badToken = await apiRequest('/menu/', {
                method: 'POST',
                token: 'token.invalido.aqui',
                body: { name: 'Teste', price: 10 },
            });
            assert.equal(badToken.status, 401);

            const nonAdmin = await apiRequest('/menu/', {
                method: 'POST',
                token: userToken,
                body: { name: 'Item Não Admin', price: 25 },
            });
            assert.equal(nonAdmin.status, 403);

            const emptyBody = await apiRequest('/menu/', {
                method: 'POST',
                token: adminToken,
                body: {},
            });
            assert.equal(emptyBody.status, 400);

            const okRes = await apiRequest('/menu/', {
                method: 'POST',
                token: adminToken,
                body: {
                    name: `Combinado Teste ${uniqueSuffix}`,
                    category: 'Combinados',
                    ingredients: 'Salmão fresco e arroz shari',
                    price: 59.9,
                    description: 'Item criado pela bateria de testes',
                    quantity: 12,
                    stock: 20,
                },
            });
            assert.equal(okRes.status, 201);
            assert.ok(okRes.data.id);
            createdMenuItemId = okRes.data.id;
        });

        it('GET /menu/:id existente deve retornar 200 e inexistente 404', async () => {
            const okRes = await apiRequest(`/menu/${createdMenuItemId}`);
            assert.equal(okRes.status, 200);
            assert.equal(okRes.data.id, createdMenuItemId);

            const notFoundRes = await apiRequest('/menu/999999');
            assert.equal(notFoundRes.status, 404);
        });

        it('PUT /menu/:id deve exigir JWT (401), exigir admin (403), validar body/ID (400/404) e atualizar (200)', async () => {
            const noToken = await apiRequest(`/menu/${createdMenuItemId}`, {
                method: 'PUT',
                body: { price: 65.0 },
            });
            assert.equal(noToken.status, 401);

            const nonAdmin = await apiRequest(`/menu/${createdMenuItemId}`, {
                method: 'PUT',
                token: userToken,
                body: { price: 1.0 },
            });
            assert.equal(nonAdmin.status, 403);

            const emptyBody = await apiRequest(`/menu/${createdMenuItemId}`, {
                method: 'PUT',
                token: adminToken,
                body: {},
            });
            assert.equal(emptyBody.status, 400);

            const notFound = await apiRequest('/menu/999999', {
                method: 'PUT',
                token: adminToken,
                body: { price: 65.0 },
            });
            assert.equal(notFound.status, 404);

            const okRes = await apiRequest(`/menu/${createdMenuItemId}`, {
                method: 'PUT',
                token: adminToken,
                body: { price: 64.9 },
            });
            assert.equal(okRes.status, 200);
            assert.equal(okRes.data.update, true);
        });

        it('CRUD de imagens (/menu-images/ e /menu/:id/images) deve permitir leitura pública (200/400/404), exigir admin (401/403), gerenciar is_primary automaticamente e ordenar images em GET /menu/:id', async () => {
            const tempImageIds = [];
            try {
                // Leituras públicas iniciais
                const publicList = await apiRequest('/menu-images/');
                assert.equal(publicList.status, 200);
                assert.ok(Array.isArray(publicList.data));

                const badQuery = await apiRequest('/menu-images/?menu_item_id=abc');
                assert.equal(badQuery.status, 400);

                const missingMenuImages = await apiRequest('/menu/999999/images');
                assert.equal(missingMenuImages.status, 404);

                const missingImageById = await apiRequest('/menu-images/999999');
                assert.equal(missingImageById.status, 404);

                // Bloqueios 401 e 403 na escrita
                assert.equal(
                    (await apiRequest('/menu-images/', {
                        method: 'POST',
                        body: { menu_item_id: createdMenuItemId, url: '/images/menu/item-1.jpg' },
                    })).status,
                    401
                );
                assert.equal(
                    (await apiRequest('/menu-images/', {
                        method: 'POST',
                        token: userToken,
                        body: { menu_item_id: createdMenuItemId, url: '/images/menu/item-1.jpg' },
                    })).status,
                    403
                );
                assert.equal(
                    (await apiRequest(`/menu/${createdMenuItemId}/images`, {
                        method: 'POST',
                        token: userToken,
                        body: { url: '/images/menu/item-1.jpg' },
                    })).status,
                    403
                );

                // FK inexistente no POST /menu-images/ (400) e rota aninhada inexistente (404)
                const missingFk = await apiRequest('/menu-images/', {
                    method: 'POST',
                    token: adminToken,
                    body: { menu_item_id: 999999, url: 'https://cdn.example.com/sushi.jpg' },
                });
                assert.equal(missingFk.status, 400);

                const missingNestedFk = await apiRequest('/menu/999999/images', {
                    method: 'POST',
                    token: adminToken,
                    body: { url: 'https://cdn.example.com/sushi.jpg' },
                });
                assert.equal(missingNestedFk.status, 404);

                // 1) Primeira imagem sem is_primary -> deve ficar is_primary: true automaticamente
                const firstImgRes = await apiRequest('/menu-images/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        menu_item_id: createdMenuItemId,
                        url: 'https://cdn.example.com/combinado-1.jpg',
                    },
                });
                assert.equal(firstImgRes.status, 201);
                assert.equal(firstImgRes.data.is_primary, true);
                tempImageIds.push(firstImgRes.data.id);

                // 2) Segunda imagem sem is_primary -> deve ficar is_primary: false
                const secondImgRes = await apiRequest(`/menu/${createdMenuItemId}/images`, {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        url: '/images/menu/combinado-2.webp',
                    },
                });
                assert.equal(secondImgRes.status, 201);
                assert.equal(secondImgRes.data.is_primary, false);
                tempImageIds.push(secondImgRes.data.id);

                // 3) Terceira imagem com is_primary: true -> torna-se principal e desmarca a primeira
                const thirdImgRes = await apiRequest('/menu-images/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        menu_item_id: createdMenuItemId,
                        url: '/images/menu/combinado-3.webp',
                        is_primary: true,
                    },
                });
                assert.equal(thirdImgRes.status, 201);
                assert.equal(thirdImgRes.data.is_primary, true);
                tempImageIds.push(thirdImgRes.data.id);

                // Verifica ordenação (is_primary DESC, id ASC): [img3, img1, img2]
                const menuItemWithImgs = await apiRequest(`/menu/${createdMenuItemId}`);
                assert.equal(menuItemWithImgs.status, 200);
                assert.equal(menuItemWithImgs.data.images.length, 3);
                assert.equal(menuItemWithImgs.data.images[0].id, thirdImgRes.data.id);
                assert.equal(menuItemWithImgs.data.images[0].is_primary, true);
                assert.equal(menuItemWithImgs.data.images[1].id, firstImgRes.data.id);
                assert.equal(menuItemWithImgs.data.images[1].is_primary, false);
                assert.equal(menuItemWithImgs.data.images[2].id, secondImgRes.data.id);
                assert.equal(menuItemWithImgs.data.images[2].is_primary, false);

                // Filtro por query e rota aninhada pública
                const filteredList = await apiRequest(`/menu-images/?menu_item_id=${createdMenuItemId}`);
                assert.equal(filteredList.status, 200);
                assert.equal(filteredList.data.length, 3);

                const nestedList = await apiRequest(`/menu/${createdMenuItemId}/images`);
                assert.equal(nestedList.status, 200);
                assert.equal(nestedList.data.length, 3);

                const singleImg = await apiRequest(`/menu-images/${firstImgRes.data.id}`);
                assert.equal(singleImg.status, 200);
                assert.equal(singleImg.data.id, firstImgRes.data.id);

                // PUT /menu-images/:id (auth/RBAC + 400 + 404 + promoção de imagem #2)
                assert.equal(
                    (await apiRequest(`/menu-images/${secondImgRes.data.id}`, {
                        method: 'PUT',
                        body: { url: '/images/menu/sem-token.jpg' },
                    })).status,
                    401
                );
                assert.equal(
                    (await apiRequest(`/menu-images/${secondImgRes.data.id}`, {
                        method: 'PUT',
                        token: userToken,
                        body: { url: '/images/menu/nao-admin.jpg' },
                    })).status,
                    403
                );
                assert.equal(
                    (await apiRequest(`/menu-images/${secondImgRes.data.id}`, {
                        method: 'PUT',
                        token: adminToken,
                        body: {},
                    })).status,
                    400
                );
                assert.equal(
                    (await apiRequest(`/menu-images/${secondImgRes.data.id}`, {
                        method: 'PUT',
                        token: adminToken,
                        body: { menu_item_id: 999999 },
                    })).status,
                    400
                );
                assert.equal(
                    (await apiRequest('/menu-images/999999', {
                        method: 'PUT',
                        token: adminToken,
                        body: { url: '/images/menu/inexistente.jpg' },
                    })).status,
                    404
                );

                const updatePrimaryRes = await apiRequest(`/menu-images/${secondImgRes.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { url: '/images/menu/combinado-2-atualizada.webp', is_primary: true },
                });
                assert.equal(updatePrimaryRes.status, 200);
                assert.equal(updatePrimaryRes.data.update, true);

                const rechecked = await apiRequest(`/menu/${createdMenuItemId}/images`);
                assert.equal(rechecked.status, 200);
                assert.equal(rechecked.data[0].id, secondImgRes.data.id);
                assert.equal(rechecked.data[0].is_primary, true);
                assert.equal(rechecked.data[0].url, '/images/menu/combinado-2-atualizada.webp');
                assert.equal(rechecked.data.filter((img) => img.is_primary).length, 1);

                // DELETE /menu-images/:id (401/403/404/200 + promoção automática da imagem mais antiga restante #1)
                assert.equal(
                    (await apiRequest(`/menu-images/${secondImgRes.data.id}`, { method: 'DELETE' })).status,
                    401
                );
                assert.equal(
                    (await apiRequest(`/menu-images/${secondImgRes.data.id}`, {
                        method: 'DELETE',
                        token: userToken,
                    })).status,
                    403
                );
                assert.equal(
                    (await apiRequest('/menu-images/999999', {
                        method: 'DELETE',
                        token: adminToken,
                    })).status,
                    404
                );

                const delPrimary = await apiRequest(`/menu-images/${secondImgRes.data.id}`, {
                    method: 'DELETE',
                    token: adminToken,
                });
                assert.equal(delPrimary.status, 200);

                const afterDeleteList = await apiRequest(`/menu/${createdMenuItemId}/images`);
                assert.equal(afterDeleteList.status, 200);
                assert.equal(afterDeleteList.data.length, 2);
                assert.equal(afterDeleteList.data[0].id, firstImgRes.data.id);
                assert.equal(afterDeleteList.data[0].is_primary, true);
                assert.equal(afterDeleteList.data[1].id, thirdImgRes.data.id);
                assert.equal(afterDeleteList.data[1].is_primary, false);
            } finally {
                for (const imgId of tempImageIds) {
                    await dataSource.Menu_image.destroy({ where: { id: imgId } }).catch(() => {});
                }
            }
        });

        it('POST /menu/ com images aninhadas deve auto-definir primeira como principal (201) e DELETE /menu/:id deve excluir em cascata', async () => {
            let nestedMenuId = null;
            try {
                const createdWithImages = await apiRequest('/menu/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        name: `Combinado Com Fotos ${uniqueSuffix}`,
                        category: 'Combinados',
                        ingredients: 'Salmão fresco e atum',
                        price: 89.9,
                        images: [
                            'https://cdn.example.com/foto-1.jpg',
                            '/images/menu/foto-2.jpg',
                        ],
                    },
                });
                assert.equal(createdWithImages.status, 201);
                nestedMenuId = createdWithImages.data.id;
                assert.ok(Array.isArray(createdWithImages.data.images));
                assert.equal(createdWithImages.data.images.length, 2);
                assert.equal(createdWithImages.data.images[0].is_primary, true);
                assert.equal(createdWithImages.data.images[1].is_primary, false);

                const delMenuRes = await apiRequest(`/menu/${nestedMenuId}`, {
                    method: 'DELETE',
                    token: adminToken,
                });
                assert.equal(delMenuRes.status, 200);
                const leftoverCount = await dataSource.Menu_image.count({
                    where: { menu_item_id: nestedMenuId },
                });
                assert.equal(leftoverCount, 0);
                nestedMenuId = null;
            } finally {
                if (nestedMenuId) {
                    await dataSource.Menu_item.destroy({ where: { id: nestedMenuId } }).catch(() => {});
                }
            }
        });
    });

    describe('3.1 Peças Unitárias (/units/)', () => {
        it('GET /units/ e GET /units/:id devem ser públicos, aceitar filtro por categoria e POST/PUT/DELETE devem exigir admin', async () => {
            const createdUnitIds = [];
            try {
                // Leituras públicas
                const listRes = await apiRequest('/units/');
                assert.equal(listRes.status, 200);
                assert.ok(Array.isArray(listRes.data));
                assert.ok(listRes.data.length >= 32);
                const firstUnit = listRes.data.find((u) => u.id === 1);
                assert.ok(firstUnit);
                assert.equal(firstUnit.category, 'Sushi');
                assert.equal(firstUnit.name, 'Sushi Salmão');
                assert.equal(firstUnit.price, 3);

                const joyRes = await apiRequest('/units/?category=Joy');
                assert.equal(joyRes.status, 200);
                assert.equal(joyRes.data.length, 9);
                assert.ok(joyRes.data.every((u) => u.category === 'Joy' && u.price === 4.2));

                const ptFilterRes = await apiRequest('/units/?categoria=Hot%20Especial');
                assert.equal(ptFilterRes.status, 200);
                assert.equal(ptFilterRes.data.length, 5);
                assert.ok(ptFilterRes.data.every((u) => u.category === 'Hot Especial' && u.price === 4.1));

                const byIdRes = await apiRequest('/units/5');
                assert.equal(byIdRes.status, 200);
                assert.equal(byIdRes.data.name, 'Joy Cream Cheese');
                assert.equal(byIdRes.data.price, 4.2);

                assert.equal((await apiRequest('/units/0')).status, 400);
                assert.equal((await apiRequest('/units/999999')).status, 404);

                // Bloqueios 401 e 403 na escrita
                assert.equal(
                    (await apiRequest('/units/', {
                        method: 'POST',
                        body: { category: 'Sushi', name: 'Sushi Atum', price: 4.5 },
                    })).status,
                    401
                );
                assert.equal(
                    (await apiRequest('/units/', {
                        method: 'POST',
                        token: userToken,
                        body: { category: 'Sushi', name: 'Sushi Atum', price: 4.5 },
                    })).status,
                    403
                );

                // Criação pelo admin com campos em inglês
                const createdEn = await apiRequest('/units/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        category: 'Sushi',
                        name: `Sushi Atum ${uniqueSuffix}`,
                        price: 4.5,
                    },
                });
                assert.equal(createdEn.status, 201);
                assert.equal(createdEn.data.category, 'Sushi');
                assert.equal(createdEn.data.price, 4.5);
                createdUnitIds.push(createdEn.data.id);

                // Criação pelo admin com aliases em português
                const createdPt = await apiRequest('/units/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        categoria: 'Sashimi',
                        nome: `Sashimi Atum ${uniqueSuffix}`,
                        preco: 5.2,
                    },
                });
                assert.equal(createdPt.status, 201);
                assert.equal(createdPt.data.category, 'Sashimi');
                assert.equal(createdPt.data.name, `Sashimi Atum ${uniqueSuffix}`);
                assert.equal(createdPt.data.price, 5.2);
                createdUnitIds.push(createdPt.data.id);

                // PUT /units/:id (401/403/404/200)
                assert.equal(
                    (await apiRequest(`/units/${createdEn.data.id}`, {
                        method: 'PUT',
                        body: { price: 5.0 },
                    })).status,
                    401
                );
                assert.equal(
                    (await apiRequest(`/units/${createdEn.data.id}`, {
                        method: 'PUT',
                        token: userToken,
                        body: { price: 5.0 },
                    })).status,
                    403
                );
                assert.equal(
                    (await apiRequest('/units/999999', {
                        method: 'PUT',
                        token: adminToken,
                        body: { price: 5.0 },
                    })).status,
                    404
                );

                const updatedUnit = await apiRequest(`/units/${createdEn.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { preco: 4.8, nome: `Sushi Atum Selado ${uniqueSuffix}` },
                });
                assert.equal(updatedUnit.status, 200);
                assert.equal(updatedUnit.data.update, true);

                const recheckedUnit = await apiRequest(`/units/${createdEn.data.id}`);
                assert.equal(recheckedUnit.status, 200);
                assert.equal(recheckedUnit.data.price, 4.8);
                assert.equal(recheckedUnit.data.name, `Sushi Atum Selado ${uniqueSuffix}`);

                // DELETE /units/:id (401/403/404/200)
                assert.equal(
                    (await apiRequest(`/units/${createdPt.data.id}`, { method: 'DELETE' })).status,
                    401
                );
                assert.equal(
                    (await apiRequest(`/units/${createdPt.data.id}`, {
                        method: 'DELETE',
                        token: userToken,
                    })).status,
                    403
                );
                assert.equal(
                    (await apiRequest('/units/999999', {
                        method: 'DELETE',
                        token: adminToken,
                    })).status,
                    404
                );

                for (const unitId of [...createdUnitIds]) {
                    const delRes = await apiRequest(`/units/${unitId}`, {
                        method: 'DELETE',
                        token: adminToken,
                    });
                    assert.equal(delRes.status, 200);
                    createdUnitIds.splice(createdUnitIds.indexOf(unitId), 1);
                }
            } finally {
                if (createdUnitIds.length > 0) {
                    await dataSource.Unit.destroy({ where: { id: createdUnitIds } }).catch(() => {});
                }
            }
        });

        it('CRUD completo em /menu/pecas e /menu/pecas/:id deve retornar apenas unidades sem colidir com /menu/:id', async () => {
            const createdUnitIds = [];
            try {
                // Leituras públicas (não colide com GET /menu/:id -> validateIdParam)
                for (const route of ['/menu/pecas', '/menu/pecas/']) {
                    const listRes = await apiRequest(route);
                    assert.equal(listRes.status, 200);
                    assert.ok(Array.isArray(listRes.data));
                    assert.ok(listRes.data.length >= 32);
                    assert.ok(listRes.data.every((u) => !Object.prototype.hasOwnProperty.call(u, 'ingredients')));
                    const first = listRes.data.find((u) => u.id === 1);
                    assert.ok(first);
                    assert.equal(first.category, 'Sushi');
                    assert.equal(first.name, 'Sushi Salmão');
                    assert.equal(first.price, 3);
                }

                const joyRes = await apiRequest('/menu/pecas?categoria=Joy');
                assert.equal(joyRes.status, 200);
                assert.equal(joyRes.data.length, 9);
                assert.ok(joyRes.data.every((u) => u.category === 'Joy' && u.price === 4.2));

                const byIdRes = await apiRequest('/menu/pecas/5');
                assert.equal(byIdRes.status, 200);
                assert.equal(byIdRes.data.name, 'Joy Cream Cheese');
                assert.equal(byIdRes.data.price, 4.2);

                assert.equal((await apiRequest('/menu/pecas/0')).status, 400);
                assert.equal((await apiRequest('/menu/pecas/999999')).status, 404);

                // Bloqueios 401 e 403 em POST /menu/pecas
                assert.equal(
                    (await apiRequest('/menu/pecas', {
                        method: 'POST',
                        body: { category: 'Sushi', name: 'Sushi Especial Teste', price: 4.5 },
                    })).status,
                    401
                );
                assert.equal(
                    (await apiRequest('/menu/pecas', {
                        method: 'POST',
                        token: userToken,
                        body: { category: 'Sushi', name: 'Sushi Especial Teste', price: 4.5 },
                    })).status,
                    403
                );

                // Criação pelo admin com campos em inglês e aliases em português
                const createdEn = await apiRequest('/menu/pecas', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        category: 'Sushi',
                        name: `Sushi Peça Avulsa ${uniqueSuffix}`,
                        price: 4.5,
                    },
                });
                assert.equal(createdEn.status, 201);
                assert.equal(createdEn.data.price, 4.5);
                createdUnitIds.push(createdEn.data.id);

                const createdPt = await apiRequest('/menu/pecas', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        categoria: 'Hot Especial',
                        nome: `Hot Peça Especial ${uniqueSuffix}`,
                        preco: 5.5,
                    },
                });
                assert.equal(createdPt.status, 201);
                assert.equal(createdPt.data.category, 'Hot Especial');
                assert.equal(createdPt.data.price, 5.5);
                createdUnitIds.push(createdPt.data.id);

                // PUT /menu/pecas/:id (401/403/404/200)
                assert.equal(
                    (await apiRequest(`/menu/pecas/${createdEn.data.id}`, {
                        method: 'PUT',
                        body: { price: 5.0 },
                    })).status,
                    401
                );
                assert.equal(
                    (await apiRequest(`/menu/pecas/${createdEn.data.id}`, {
                        method: 'PUT',
                        token: userToken,
                        body: { price: 5.0 },
                    })).status,
                    403
                );
                assert.equal(
                    (await apiRequest('/menu/pecas/999999', {
                        method: 'PUT',
                        token: adminToken,
                        body: { price: 5.0 },
                    })).status,
                    404
                );

                const updated = await apiRequest(`/menu/pecas/${createdEn.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { preco: 4.9, nome: `Sushi Peça Atualizada ${uniqueSuffix}` },
                });
                assert.equal(updated.status, 200);
                assert.equal(updated.data.update, true);

                const rechecked = await apiRequest(`/menu/pecas/${createdEn.data.id}`);
                assert.equal(rechecked.status, 200);
                assert.equal(rechecked.data.price, 4.9);
                assert.equal(rechecked.data.name, `Sushi Peça Atualizada ${uniqueSuffix}`);

                // DELETE /menu/pecas/:id (401/403/404/200)
                assert.equal(
                    (await apiRequest(`/menu/pecas/${createdPt.data.id}`, { method: 'DELETE' })).status,
                    401
                );
                assert.equal(
                    (await apiRequest(`/menu/pecas/${createdPt.data.id}`, {
                        method: 'DELETE',
                        token: userToken,
                    })).status,
                    403
                );
                assert.equal(
                    (await apiRequest('/menu/pecas/999999', {
                        method: 'DELETE',
                        token: adminToken,
                    })).status,
                    404
                );

                for (const unitId of [...createdUnitIds]) {
                    const delRes = await apiRequest(`/menu/pecas/${unitId}`, {
                        method: 'DELETE',
                        token: adminToken,
                    });
                    assert.equal(delRes.status, 200);
                    createdUnitIds.splice(createdUnitIds.indexOf(unitId), 1);
                }
            } finally {
                if (createdUnitIds.length > 0) {
                    await dataSource.Unit.destroy({ where: { id: createdUnitIds } }).catch(() => {});
                }
            }
        });
    });

    describe('4. Pedidos e Liberação de Entrega pelo Admin (/pedidos/)', () => {
        let firstOrderId;
        let lastOrderId;

        it('POST /pedidos/ deve exigir JWT (401), bloquear IDOR (403), validar FK (400) e calcular total_amount no servidor (201)', async () => {
            const noToken = await apiRequest('/pedidos/', {
                method: 'POST',
                body: { order_items_id: createdMenuItemId },
            });
            assert.equal(noToken.status, 401);

            const emptyBody = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {},
            });
            assert.equal(emptyBody.status, 400);

            const idorCreate = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    customer_id: adminId,
                    order_items_id: createdMenuItemId,
                },
            });
            assert.equal(idorCreate.status, 403);

            const invalidFk = await apiRequest('/pedidos/', {
                method: 'POST',
                token: adminToken,
                body: {
                    customer_id: 999999,
                    order_items_id: createdMenuItemId,
                },
            });
            assert.equal(invalidFk.status, 400);

            const okRes = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    order_items_id: createdMenuItemId,
                    total_amount: 0.01,
                },
            });
            assert.equal(okRes.status, 201);
            assert.equal(okRes.data.customer_id, customerId);
            assert.equal(okRes.data.total_amount, 64.9);
            assert.equal(okRes.data.status, 'Pendente');
            firstOrderId = okRes.data.id;
            createdOrderIds.push(firstOrderId);
        });

        it('GET /pedidos/ deve exigir JWT (401) e filtrar apenas pedidos do próprio cliente (200)', async () => {
            const noToken = await apiRequest('/pedidos/');
            assert.equal(noToken.status, 401);

            const okRes = await apiRequest('/pedidos/', { token: userToken });
            assert.equal(okRes.status, 200);
            assert.ok(Array.isArray(okRes.data));
            assert.ok(okRes.data.some((order) => order.id === firstOrderId));
            for (const order of okRes.data) {
                assert.equal(order.customer_id, customerId);
            }
        });

        it('GET /pedidos/:id deve exigir auth/dono (401/403) e retornar 200 para dono e 404 para inexistente', async () => {
            const noToken = await apiRequest(`/pedidos/${firstOrderId}`);
            assert.equal(noToken.status, 401);

            // Cria pedido do admin temporariamente para validar bloqueio BOLA em GET /pedidos/:id
            const adminOrderRes = await apiRequest('/pedidos/', {
                method: 'POST',
                token: adminToken,
                body: { order_items_id: createdMenuItemId },
            });
            assert.equal(adminOrderRes.status, 201);
            const adminOrderId = adminOrderRes.data.id;
            try {
                const bolaGet = await apiRequest(`/pedidos/${adminOrderId}`, { token: userToken });
                assert.equal(bolaGet.status, 403);
            } finally {
                await apiRequest(`/pedidos/${adminOrderId}`, {
                    method: 'DELETE',
                    token: adminToken,
                });
            }

            const okRes = await apiRequest(`/pedidos/${firstOrderId}`, { token: userToken });
            assert.equal(okRes.status, 200);
            assert.equal(okRes.data.id, firstOrderId);

            const notFound = await apiRequest('/pedidos/999999', { token: adminToken });
            assert.equal(notFound.status, 404);
        });

        it('PUT /pedidos/:id deve exigir JWT/admin (401/403), validar body/ID (400/404) e atualizar (200)', async () => {
            const noToken = await apiRequest(`/pedidos/${firstOrderId}`, {
                method: 'PUT',
                body: { total_amount: 70.0 },
            });
            assert.equal(noToken.status, 401);

            const nonAdmin = await apiRequest(`/pedidos/${firstOrderId}`, {
                method: 'PUT',
                token: userToken,
                body: { status: 'Entregue' },
            });
            assert.equal(nonAdmin.status, 403);

            const emptyBody = await apiRequest(`/pedidos/${firstOrderId}`, {
                method: 'PUT',
                token: adminToken,
                body: {},
            });
            assert.equal(emptyBody.status, 400);

            const notFound = await apiRequest('/pedidos/999999', {
                method: 'PUT',
                token: adminToken,
                body: { total_amount: 70.0 },
            });
            assert.equal(notFound.status, 404);

            const okRes = await apiRequest(`/pedidos/${firstOrderId}`, {
                method: 'PUT',
                token: adminToken,
                body: { total_amount: 69.9 },
            });
            assert.equal(okRes.status, 200);
            assert.equal(okRes.data.update, true);
        });

        it('PATCH /pedidos/:id/despachar deve respeitar 401, 403 (não-admin), 503 (bot offline), 404, 200 e 400 (duplicado)', async () => {
            const noToken = await apiRequest(`/pedidos/${firstOrderId}/despachar`, {
                method: 'PATCH',
            });
            assert.equal(noToken.status, 401);

            const nonAdmin = await apiRequest(`/pedidos/${firstOrderId}/despachar`, {
                method: 'PATCH',
                token: userToken,
            });
            assert.equal(nonAdmin.status, 403);

            whatsappStubState.botReady = false;
            const botOffline = await apiRequest(`/pedidos/${firstOrderId}/despachar`, {
                method: 'PATCH',
                token: adminToken,
            });
            assert.equal(botOffline.status, 503);
            whatsappStubState.botReady = true;

            const notFound = await apiRequest('/pedidos/999999/despachar', {
                method: 'PATCH',
                token: adminToken,
            });
            assert.equal(notFound.status, 404);

            const okRes = await apiRequest(`/pedidos/${firstOrderId}/despachar`, {
                method: 'PATCH',
                token: adminToken,
                body: { courierName: 'Motoboy Teste', estimatedTime: '20 minutos' },
            });
            assert.equal(okRes.status, 200);
            assert.equal(okRes.data.orderId, firstOrderId);
            assert.equal(okRes.data.status, 'Saiu para entrega');

            const duplicateRes = await apiRequest(`/pedidos/${firstOrderId}/despachar`, {
                method: 'PATCH',
                token: adminToken,
            });
            assert.equal(duplicateRes.status, 400);
        });

        it('PATCH /pedidos/despachar-ultimo deve bloquear não-admin (403) e despachar o último pedido pendente como admin (200)', async () => {
            const secondOrderRes = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    order_items_id: createdMenuItemId,
                    quantity: 2,
                },
            });
            assert.equal(secondOrderRes.status, 201);
            assert.equal(secondOrderRes.data.total_amount, 129.8);
            lastOrderId = secondOrderRes.data.id;
            createdOrderIds.push(lastOrderId);

            const nonAdmin = await apiRequest('/pedidos/despachar-ultimo', {
                method: 'PATCH',
                token: userToken,
            });
            assert.equal(nonAdmin.status, 403);

            const okRes = await apiRequest('/pedidos/despachar-ultimo', {
                method: 'PATCH',
                token: adminToken,
                body: { estimatedTime: '25 minutos' },
            });
            assert.equal(okRes.status, 200);
            assert.equal(okRes.data.orderId, lastOrderId);
            assert.equal(okRes.data.status, 'Saiu para entrega');
        });

        it('Dinheiro/Cartão devem criar como "Confirmado", Pix como "Pendente", acompanhar-whatsapp deve respeitar anti-IDOR e PUT /pedidos/:id deve notificar no WhatsApp', async () => {
            whatsappStubState.sentOrders.length = 0;
            whatsappStubState.sentDispatches.length = 0;
            const tempOrderIds = [];

            try {
                const cashRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_items_id: createdMenuItemId,
                        payment_method: 'Dinheiro',
                        notes: 'Troco para R$ 100,00; Sem cebolinha',
                    },
                });
                assert.equal(cashRes.status, 201);
                assert.equal(cashRes.data.status, 'Confirmado');
                assert.equal(cashRes.data.notes, 'Troco para R$ 100,00; Sem cebolinha');
                tempOrderIds.push(cashRes.data.id);

                const pixRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_items_id: createdMenuItemId,
                        payment_method: 'Pix',
                    },
                });
                assert.equal(pixRes.status, 201);
                assert.equal(pixRes.data.status, 'Pendente');
                tempOrderIds.push(pixRes.data.id);

                // Acompanhar pedido pelo WhatsApp: bloqueia anônimo (401), outro cliente (403 IDOR), bot offline (503) e envia ao dono (200)
                assert.equal((await apiRequest(`/pedidos/${cashRes.data.id}/acompanhar-whatsapp`, { method: 'POST' })).status, 401);

                const adminOwnOrder = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: { order_items_id: createdMenuItemId, payment_method: 'Dinheiro' },
                });
                assert.equal(adminOwnOrder.status, 201);
                tempOrderIds.push(adminOwnOrder.data.id);

                const idorTrack = await apiRequest(`/pedidos/${adminOwnOrder.data.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    token: userToken,
                });
                assert.equal(idorTrack.status, 403);

                whatsappStubState.botReady = false;
                const offlineTrack = await apiRequest(`/pedidos/${cashRes.data.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    token: userToken,
                });
                assert.equal(offlineTrack.status, 503);
                whatsappStubState.botReady = true;

                const trackOk = await apiRequest(`/pedidos/${cashRes.data.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    token: userToken,
                });
                assert.equal(trackOk.status, 200);
                assert.equal(trackOk.data.orderId, cashRes.data.id);
                assert.ok(whatsappStubState.sentOrders.some((entry) => entry.orderId === cashRes.data.id));

                // Admin confirma Pix (Pendente -> Confirmado): aciona bot automaticamente
                const confirmPix = await apiRequest(`/pedidos/${pixRes.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Confirmado' },
                });
                assert.equal(confirmPix.status, 200);
                assert.equal(confirmPix.data.whatsappNotified, true);
                assert.ok(whatsappStubState.sentOrders.some((entry) => entry.orderId === pixRes.data.id));

                // Admin altera para 'Saiu para entrega' com bot offline: salva no banco com aviso amigável
                whatsappStubState.botReady = false;
                const putDispatchOffline = await apiRequest(`/pedidos/${pixRes.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Saiu para entrega' },
                });
                assert.equal(putDispatchOffline.status, 200);
                assert.equal(putDispatchOffline.data.update, true);
                assert.equal(putDispatchOffline.data.whatsappNotified, false);
                assert.ok(putDispatchOffline.data.whatsappWarning);
                whatsappStubState.botReady = true;

                // Admin altera cashRes para 'Saiu para entrega' com bot online: notifica envio
                const putDispatchOnline = await apiRequest(`/pedidos/${cashRes.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Saiu para entrega' },
                });
                assert.equal(putDispatchOnline.status, 200);
                assert.equal(putDispatchOnline.data.whatsappNotified, true);
                assert.ok(whatsappStubState.sentDispatches.some((entry) => entry.orderId === cashRes.data.id));
            } finally {
                for (const oid of tempOrderIds) {
                    await apiRequest(`/pedidos/${oid}`, {
                        method: 'DELETE',
                        token: adminToken,
                    });
                }
            }
        });

        it('POST /pedidos/ e PUT /pedidos/:id devem aceitar as formas de pagamento permitidas no req.body e rejeitar opção inválida (400)', async () => {
            const allowedMethods = [
                'Cartão Crédito',
                'Cartão Débito',
                'Cartão Crédito e Débito',
                'Pix',
                'Voucher',
                'Dinheiro',
            ];
            const paymentOrderIds = [];

            try {
                for (const method of allowedMethods) {
                    const createRes = await apiRequest('/pedidos/', {
                        method: 'POST',
                        token: userToken,
                        body: {
                            order_items_id: createdMenuItemId,
                            payment_method: method,
                        },
                    });
                    assert.equal(createRes.status, 201, `Esperava 201 para forma de pagamento ${method}`);
                    assert.equal(createRes.data.payment_method, method);
                    paymentOrderIds.push(createRes.data.id);

                    const getRes = await apiRequest(`/pedidos/${createRes.data.id}`, {
                        token: userToken,
                    });
                    assert.equal(getRes.status, 200);
                    assert.equal(getRes.data.payment_method, method);
                }

                const targetOrderId = paymentOrderIds[0];
                const updateRes = await apiRequest(`/pedidos/${targetOrderId}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { payment_method: 'Dinheiro' },
                });
                assert.equal(updateRes.status, 200);
                assert.equal(updateRes.data.update, true);

                const updatedGet = await apiRequest(`/pedidos/${targetOrderId}`, {
                    token: userToken,
                });
                assert.equal(updatedGet.status, 200);
                assert.equal(updatedGet.data.payment_method, 'Dinheiro');

                const invalidCreate = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_items_id: createdMenuItemId,
                        payment_method: 'Boleto',
                    },
                });
                assert.equal(invalidCreate.status, 400);
            } finally {
                for (const oid of paymentOrderIds) {
                    await apiRequest(`/pedidos/${oid}`, {
                        method: 'DELETE',
                        token: adminToken,
                    });
                }
            }
        });

        it('GET com ?page= & ?limit= deve paginar listagens (/users/, /addresses/, /menu/, /pedidos/) preservando array sem query', async () => {
            const paginatedCustomers = await apiRequest('/users/?page=1&limit=2', {
                token: adminToken,
            });
            assert.equal(paginatedCustomers.status, 200);
            assert.ok(Array.isArray(paginatedCustomers.data.data));
            assert.ok(paginatedCustomers.data.data.length >= 1 && paginatedCustomers.data.data.length <= 2);
            assert.equal(paginatedCustomers.data.meta.page, 1);
            assert.equal(paginatedCustomers.data.meta.limit, 2);
            assert.ok(Number(paginatedCustomers.headers.get('x-total-count')) >= 2);

            const paginatedAddresses = await apiRequest('/addresses/?page=1&limit=1', {
                token: userToken,
            });
            assert.equal(paginatedAddresses.status, 200);
            assert.equal(paginatedAddresses.data.data.length, 1);
            assert.equal(paginatedAddresses.data.meta.limit, 1);

            const paginatedMenu = await apiRequest('/menu/?page=1&limit=5');
            assert.equal(paginatedMenu.status, 200);
            assert.equal(paginatedMenu.data.data.length, 5);
            assert.ok(paginatedMenu.data.meta.total >= 26);

            const paginatedOrders = await apiRequest('/pedidos/?page=1&limit=1', {
                token: userToken,
            });
            assert.equal(paginatedOrders.status, 200);
            assert.equal(paginatedOrders.data.data.length, 1);
            assert.equal(paginatedOrders.data.data[0].customer_id, customerId);
            assert.ok(Array.isArray(paginatedOrders.data.data[0].order_items));
        });

        it('POST /pedidos/ multi-item deve calcular soma no servidor, decrementar estoque atomicamente e restaurar no cancelamento', async () => {
            const tempItemA = await dataSource.Menu_item.create({
                name: `Multi A ${uniqueSuffix}`,
                category: 'Sushi',
                ingredients: 'Salmão',
                price: 25.5,
                description: 'Item A estoque',
                quantity: 1,
                stock: 5,
            });
            const tempItemB = await dataSource.Menu_item.create({
                name: `Multi B ${uniqueSuffix}`,
                category: 'Joy',
                ingredients: 'Cream cheese',
                price: 15.0,
                description: 'Item B estoque',
                quantity: 1,
                stock: 2,
            });
            let multiOrderId = null;

            try {
                // Tentativa acima do estoque no item B deve falhar com 400 sem baixar estoque do item A
                const overStockRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_items: [
                            { menu_item_id: tempItemA.id, quantity: 2 },
                            { menu_item_id: tempItemB.id, quantity: 3 },
                        ],
                    },
                });
                assert.equal(overStockRes.status, 400);
                await tempItemA.reload();
                await tempItemB.reload();
                assert.equal(tempItemA.stock, 5);
                assert.equal(tempItemB.stock, 2);

                // Pedido multi-item válido: (2 * 25.5) + (1 * 15.0) = 66.0
                const okMultiRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_items: [
                            { menu_item_id: tempItemA.id, quantity: 2 },
                            { menu_item_id: tempItemB.id, quantity: 1 },
                        ],
                        payment_method: 'Pix',
                    },
                });
                assert.equal(okMultiRes.status, 201);
                multiOrderId = okMultiRes.data.id;
                assert.equal(okMultiRes.data.total_amount, 66);
                assert.equal(okMultiRes.data.order_items.length, 2);
                assert.equal(okMultiRes.data.order_items[0].subtotal, 51);
                assert.equal(okMultiRes.data.order_items[1].subtotal, 15);

                await tempItemA.reload();
                await tempItemB.reload();
                assert.equal(tempItemA.stock, 3);
                assert.equal(tempItemB.stock, 1);

                // Cancelamento pelo admin restaura estoque dos 2 itens e bloqueia reabertura
                const cancelRes = await apiRequest(`/pedidos/${multiOrderId}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Cancelado' },
                });
                assert.equal(cancelRes.status, 200);
                await tempItemA.reload();
                await tempItemB.reload();
                assert.equal(tempItemA.stock, 5);
                assert.equal(tempItemB.stock, 2);

                const reopenRes = await apiRequest(`/pedidos/${multiOrderId}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Em preparo' },
                });
                assert.equal(reopenRes.status, 400);
            } finally {
                if (multiOrderId) {
                    await dataSource.Order.destroy({ where: { id: multiOrderId } }).catch(() => {});
                }
                await dataSource.Menu_item.destroy({
                    where: { id: [tempItemA.id, tempItemB.id] },
                }).catch(() => {});
            }
        });

        it('DELETE /pedidos/:id e DELETE /menu/:id devem exigir JWT/admin (401/403), validar 404 e excluir (200)', async () => {
            const noTokenOrder = await apiRequest(`/pedidos/${firstOrderId}`, { method: 'DELETE' });
            assert.equal(noTokenOrder.status, 401);

            const nonAdminOrder = await apiRequest(`/pedidos/${firstOrderId}`, {
                method: 'DELETE',
                token: userToken,
            });
            assert.equal(nonAdminOrder.status, 403);

            const notFoundOrder = await apiRequest('/pedidos/999999', {
                method: 'DELETE',
                token: adminToken,
            });
            assert.equal(notFoundOrder.status, 404);

            for (const oid of [firstOrderId, lastOrderId]) {
                const delOrder = await apiRequest(`/pedidos/${oid}`, {
                    method: 'DELETE',
                    token: adminToken,
                });
                assert.equal(delOrder.status, 200);
            }
            createdOrderIds.length = 0;

            const noTokenMenu = await apiRequest(`/menu/${createdMenuItemId}`, { method: 'DELETE' });
            assert.equal(noTokenMenu.status, 401);

            const nonAdminMenu = await apiRequest(`/menu/${createdMenuItemId}`, {
                method: 'DELETE',
                token: userToken,
            });
            assert.equal(nonAdminMenu.status, 403);

            const notFoundMenu = await apiRequest('/menu/999999', {
                method: 'DELETE',
                token: adminToken,
            });
            assert.equal(notFoundMenu.status, 404);

            const delMenu = await apiRequest(`/menu/${createdMenuItemId}`, {
                method: 'DELETE',
                token: adminToken,
            });
            assert.equal(delMenu.status, 200);
            createdMenuItemId = null;
        });
    });

    describe('6. Ambiente (/app-config) e Relatos de Erro (/error-reports/)', () => {
        const createdReportIds = [];

        after(async () => {
            if (createdReportIds.length > 0) {
                await dataSource.Error_report.destroy({
                    where: { id: createdReportIds },
                }).catch(() => {});
            }
            if (customerId) {
                await dataSource.Customer_device_profile.destroy({
                    where: { customer_id: customerId },
                }).catch(() => {});
            }
        });

        it('GET /app-config deve expor flags públicas de ambiente sem segredos', async () => {
            const res = await apiRequest('/app-config');
            assert.equal(res.status, 200);
            assert.equal(res.data.isDevelopment, true);
            assert.equal(res.data.errorReportsEnabled, true);
            assert.equal(typeof res.data.swaggerEnabled, 'boolean');
            assert.equal(res.data.JWTSECRET, undefined);
            assert.equal(res.data.DB_PASS, undefined);
        });

        it('deve salvar perfil de dispositivo uma vez por customer_id, reaproveitar no segundo relato com novo ID e permitir edição', async () => {
            // Inicialmente sem perfil salvo
            const initialDevice = await apiRequest('/error-reports/my-device', { token: userToken });
            assert.equal(initialDevice.status, 200);
            assert.equal(initialDevice.data.deviceProfile, null);

            // Primeiro relato sem dados do aparelho deve retornar 400
            const missingDevice = await apiRequest('/error-reports/', {
                method: 'POST',
                token: userToken,
                body: {
                    error_type: 'WhatsApp',
                    comment: 'Mensagem de confirmação não chegou no meu WhatsApp.',
                },
            });
            assert.equal(missingDevice.status, 400);

            // Primeiro relato com dados do dispositivo salva perfil + cria relato #1
            const firstReport = await apiRequest('/error-reports/', {
                method: 'POST',
                token: userToken,
                body: {
                    error_type: 'WhatsApp',
                    comment: 'Não recebi o link de acompanhamento pelo WhatsApp.',
                    device_type: 'Android - Samsung Galaxy S23',
                    connection_type: 'Dados móveis',
                    carrier_or_provider: 'Vivo 5G',
                    page_origin: 'pagamento.html',
                },
            });
            assert.equal(firstReport.status, 201);
            assert.ok(firstReport.data.report.id);
            assert.equal(firstReport.data.report.customer_id, customerId);
            assert.ok(firstReport.data.report.device_profile_id);
            assert.equal(firstReport.data.report.error_type, 'WhatsApp');
            assert.equal(firstReport.data.report.status, 'Aberto');
            assert.equal(firstReport.data.deviceProfile.device_type, 'Android - Samsung Galaxy S23');
            createdReportIds.push(firstReport.data.report.id);

            // Segundo relato do mesmo cliente SEM reenviar dados do aparelho reaproveita o perfil e cria novo ID
            const secondReport = await apiRequest('/error-reports/', {
                method: 'POST',
                token: userToken,
                body: {
                    error_type: 'Pedido',
                    comment: 'O botão de adicionar item ao carrinho travou na segunda tentativa.',
                    page_origin: 'cardapio.html',
                },
            });
            assert.equal(secondReport.status, 201);
            assert.notEqual(secondReport.data.report.id, firstReport.data.report.id);
            assert.equal(secondReport.data.report.customer_id, customerId);
            assert.equal(secondReport.data.report.device_profile_id, firstReport.data.report.device_profile_id);
            assert.equal(secondReport.data.report.device_type, 'Android - Samsung Galaxy S23');
            assert.equal(secondReport.data.report.connection_type, 'Dados móveis');
            assert.equal(secondReport.data.report.carrier_or_provider, 'Vivo 5G');
            createdReportIds.push(secondReport.data.report.id);

            // Cliente pode editar os dados do aparelho caso troque de celular/operadora
            const updatedDevice = await apiRequest('/error-reports/my-device', {
                method: 'PUT',
                token: userToken,
                body: {
                    device_type: 'iPhone 15',
                    connection_type: 'Wi-Fi',
                    carrier_or_provider: 'Claro Fibra',
                },
            });
            assert.equal(updatedDevice.status, 200);
            assert.equal(updatedDevice.data.deviceProfile.device_type, 'iPhone 15');
            assert.equal(updatedDevice.data.deviceProfile.connection_type, 'Wi-Fi');
            assert.equal(updatedDevice.data.deviceProfile.carrier_or_provider, 'Claro Fibra');

            // Relato antigo mantém o snapshot histórico do aparelho anterior
            const oldReportAdmin = await apiRequest(`/error-reports/${firstReport.data.report.id}`, {
                token: adminToken,
            });
            assert.equal(oldReportAdmin.status, 200);
            assert.equal(oldReportAdmin.data.device_type, 'Android - Samsung Galaxy S23');
        });

        it('deve permitir relato anônimo (Cadastro/Login), proteger listagem/edição/exclusão por RBAC admin e bloquear em APP_ENV=production', async () => {
            // Relato anônimo (sem token) para erro de cadastro/login
            const anonReport = await apiRequest('/error-reports/', {
                method: 'POST',
                body: {
                    error_type: 'Cadastro',
                    comment: 'Ao preencher o CEP o formulário retornou erro inesperado.',
                    device_type: 'Motorola Edge 40',
                    connection_type: 'Wi-Fi',
                    carrier_or_provider: 'Vivo Fibra',
                    contact_info: 'Visitante (27) 99999-0000',
                    page_origin: 'cadastro.html',
                },
            });
            assert.equal(anonReport.status, 201);
            assert.equal(anonReport.data.report.customer_id, null);
            assert.equal(anonReport.data.report.device_profile_id, null);
            assert.equal(anonReport.data.report.contact_info, 'Visitante (27) 99999-0000');
            const anonId = anonReport.data.report.id;
            createdReportIds.push(anonId);

            // RBAC: listagem/status/exclusão exige admin (401 sem token, 403 para usuário comum)
            assert.equal((await apiRequest('/error-reports/')).status, 401);
            assert.equal((await apiRequest('/error-reports/', { token: userToken })).status, 403);
            assert.equal(
                (await apiRequest(`/error-reports/${anonId}`, {
                    method: 'PUT',
                    token: userToken,
                    body: { status: 'Resolvido' },
                })).status,
                403
            );
            assert.equal(
                (await apiRequest(`/error-reports/${anonId}`, { method: 'DELETE', token: userToken })).status,
                403
            );

            // Admin lista com filtro e nunca recebe password ou cpf do cliente
            const adminList = await apiRequest('/error-reports/?error_type=WhatsApp', {
                token: adminToken,
            });
            assert.equal(adminList.status, 200);
            assert.ok(Array.isArray(adminList.data) && adminList.data.length >= 1);
            const withCustomer = adminList.data.find((item) => item.customer);
            assert.ok(withCustomer);
            assert.equal(withCustomer.customer.password, undefined);
            assert.equal(withCustomer.customer.cpf, undefined);

            // Admin atualiza status e exclui o relato anônimo
            const updateRes = await apiRequest(`/error-reports/${anonId}`, {
                method: 'PUT',
                token: adminToken,
                body: { status: 'Em análise' },
            });
            assert.equal(updateRes.status, 200);

            const delRes = await apiRequest(`/error-reports/${anonId}`, {
                method: 'DELETE',
                token: adminToken,
            });
            assert.equal(delRes.status, 200);

            // Em APP_ENV=production, /app-config informa errorReportsEnabled: false e /error-reports retorna 404
            const prevAppEnv = process.env.APP_ENV;
            process.env.APP_ENV = 'production';
            try {
                const prodConfig = await apiRequest('/app-config');
                assert.equal(prodConfig.status, 200);
                assert.equal(prodConfig.data.isDevelopment, false);
                assert.equal(prodConfig.data.errorReportsEnabled, false);

                const prodPost = await apiRequest('/error-reports/', {
                    method: 'POST',
                    body: {
                        error_type: 'Login',
                        comment: 'Tentativa em ambiente de produção.',
                        device_type: 'iPhone',
                        connection_type: 'Wi-Fi',
                        carrier_or_provider: 'Vivo',
                    },
                });
                assert.equal(prodPost.status, 404);

                const prodList = await apiRequest('/error-reports/', { token: adminToken });
                assert.equal(prodList.status, 404);
            } finally {
                if (prevAppEnv === undefined) {
                    delete process.env.APP_ENV;
                } else {
                    process.env.APP_ENV = prevAppEnv;
                }
            }
        });
    });

    describe('7. Taxas de Entrega, ViaCEP, Múltiplos Endereços Nomeados e Seleção no Pedido', () => {
        const createdDeliveryFeeIds = [];
        const tempAddressIds = [];
        const tempOrderIds = [];
        let deliveryTestMenuItemId = null;
        let addrPrincipalId = null;
        let addrJardimCamburiId = null;
        let addrSaoPedroId = null;
        let addrVilaVelhaId = null;

        before(async () => {
            const tempItem = await dataSource.Menu_item.create({
                name: `Combo Entrega API ${uniqueSuffix}`,
                category: 'Combos',
                ingredients: 'Salmão fresco e cream cheese',
                price: 64.9,
                description: 'Item temporário para teste de taxa de entrega',
                quantity: 20,
                stock: 50,
            });
            deliveryTestMenuItemId = tempItem.id;
        });

        after(async () => {
            const { resetViaCepFetcher } = require('../src/cfg/viaCep.js');
            resetViaCepFetcher();
            if (tempOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
            }
            if (tempAddressIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: tempAddressIds } }).catch(() => {});
            }
            if (createdDeliveryFeeIds.length > 0) {
                await dataSource.Delivery_fee.destroy({ where: { id: createdDeliveryFeeIds } }).catch(() => {});
            }
            if (deliveryTestMenuItemId) {
                await dataSource.Menu_item.destroy({ where: { id: deliveryTestMenuItemId } }).catch(() => {});
            }
        });

        it('T4 & T5: leitura pública e CRUD admin de cidades e taxas de entrega preservando Vila Velha vazia ao final', async () => {
            const citiesRes = await apiRequest('/delivery-fees/cities');
            assert.equal(citiesRes.status, 200);
            assert.equal(citiesRes.data.length, 2);
            assert.deepEqual(
                citiesRes.data.map((c) => c.name),
                ['Vitória', 'Vila Velha']
            );

            const allFeesRes = await apiRequest('/delivery-fees/');
            assert.equal(allFeesRes.status, 200);
            assert.equal(allFeesRes.data.length, 80);

            const saoPedroRes = await apiRequest('/delivery-fees/?regiao=S%C3%A3o%20Pedro');
            assert.equal(saoPedroRes.status, 200);
            assert.equal(saoPedroRes.data.length, 10);
            assert.ok(saoPedroRes.data.every((f) => Number(f.fee) === 2 && f.region === 'VII - São Pedro'));

            const joanaRes = await apiRequest("/delivery-fees/?bairro=Joana%20D'Arc&cidade=Vit%C3%B3ria");
            assert.equal(joanaRes.status, 200);
            assert.equal(joanaRes.data.length, 1);
            assert.equal(joanaRes.data[0].neighborhood, 'JOANA D´ARC');
            assert.equal(joanaRes.data[0].region, 'IV - Maruípe');
            assert.equal(Number(joanaRes.data[0].fee), 6);

            const vvListRes = await apiRequest('/delivery-fees/?cidade=Vila%20Velha');
            assert.equal(vvListRes.status, 200);
            assert.deepEqual(vvListRes.data, []);

            // T5: Bloqueios 401 e 403
            assert.equal(
                (await apiRequest('/delivery-fees/', {
                    method: 'POST',
                    body: { cidade: 'Vila Velha', bairro: 'Praia da Costa', regiao: 'Vila Velha', taxa: 12.5 },
                })).status,
                401
            );
            assert.equal(
                (await apiRequest('/delivery-fees/', {
                    method: 'POST',
                    token: userToken,
                    body: { cidade: 'Vila Velha', bairro: 'Praia da Costa', regiao: 'Vila Velha', taxa: 12.5 },
                })).status,
                403
            );

            // CRUD admin em Vila Velha com limpeza obrigatória
            let tempFeeId = null;
            try {
                const createdFee = await apiRequest('/delivery-fees/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        cidade: 'Vila Velha',
                        bairro: 'Praia da Costa',
                        regiao: 'Vila Velha - Orla',
                        taxa: 12.5,
                    },
                });
                assert.equal(createdFee.status, 201);
                assert.equal(createdFee.data.fee, 12.5);
                assert.equal(createdFee.data.city.name, 'Vila Velha');
                tempFeeId = createdFee.data.id;
                createdDeliveryFeeIds.push(tempFeeId);

                const dupFee = await apiRequest('/delivery-fees/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        cidade: 'Vila Velha',
                        bairro: 'Praia da Costa',
                        regiao: 'Vila Velha - Orla',
                        taxa: 15,
                    },
                });
                assert.equal(dupFee.status, 400);

                const updatedFee = await apiRequest(`/delivery-fees/${tempFeeId}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { taxa: 15 },
                });
                assert.equal(updatedFee.status, 200);

                const getUpdated = await apiRequest(`/delivery-fees/${tempFeeId}`);
                assert.equal(getUpdated.status, 200);
                assert.equal(getUpdated.data.fee, 15);

                const delFee = await apiRequest(`/delivery-fees/${tempFeeId}`, {
                    method: 'DELETE',
                    token: adminToken,
                });
                assert.equal(delFee.status, 200);
                tempFeeId = null;
                createdDeliveryFeeIds.length = 0;

                const vvAfterDel = await apiRequest('/delivery-fees/?cidade=Vila%20Velha');
                assert.equal(vvAfterDel.status, 200);
                assert.deepEqual(vvAfterDel.data, []);
            } finally {
                if (tempFeeId) {
                    await dataSource.Delivery_fee.destroy({ where: { id: tempFeeId } }).catch(() => {});
                }
            }
        });

        it('T7: GET /cep/:cep deve consultar ViaCEP, retornar taxa de Vitória e isolar Centro de Vila Velha como a combinar', async () => {
            const { setViaCepFetcher, resetViaCepFetcher } = require('../src/cfg/viaCep.js');
            try {
                setViaCepFetcher(async (url) => {
                    if (url.includes('/29055200/')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    cep: '29055-200',
                                    logradouro: 'Rua Aleixo Netto',
                                    complemento: '',
                                    bairro: 'Praia do Canto',
                                    localidade: 'Vitória',
                                    uf: 'ES',
                                };
                            },
                        };
                    }
                    if (url.includes('/29100001/')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    cep: '29100-001',
                                    logradouro: 'Rua Henrique Moscoso',
                                    complemento: '',
                                    bairro: 'Centro',
                                    localidade: 'Vila Velha',
                                    uf: 'ES',
                                };
                            },
                        };
                    }
                    return {
                        ok: true,
                        status: 200,
                        async json() {
                            return { erro: true };
                        },
                    };
                });

                const vixRes = await apiRequest('/cep/29055-200');
                assert.equal(vixRes.status, 200);
                assert.equal(vixRes.data.CEP, '29055200');
                assert.equal(vixRes.data.cidade, 'Vitória');
                assert.equal(vixRes.data.bairro, 'Praia do Canto');
                assert.equal(vixRes.data.delivery.covered, true);
                assert.equal(vixRes.data.delivery.to_be_arranged, false);
                assert.equal(vixRes.data.delivery.city, 'Vitória');
                assert.equal(vixRes.data.delivery.region, 'V - Praia do Canto');
                assert.equal(vixRes.data.delivery.fee, 10);

                // Centro/Vila Velha NÃO herda taxa do Centro/Vitória
                const vvRes = await apiRequest('/cep/29100-001');
                assert.equal(vvRes.status, 200);
                assert.equal(vvRes.data.cidade, 'Vila Velha');
                assert.equal(vvRes.data.delivery.covered, false);
                assert.equal(vvRes.data.delivery.to_be_arranged, true);
                assert.equal(vvRes.data.delivery.city, 'Vila Velha');
                assert.equal(vvRes.data.delivery.fee, null);

                assert.equal((await apiRequest('/cep/123')).status, 400);
                assert.equal((await apiRequest('/cep/99999999')).status, 404);
            } finally {
                resetViaCepFetcher();
            }
        });

        it('T8: cliente pode adicionar múltiplos endereços nomeados e preencher campos faltantes via ViaCEP', async () => {
            const { setViaCepFetcher, resetViaCepFetcher } = require('../src/cfg/viaCep.js');
            try {
                // Endereço sem name assume 'Principal'
                const resDefault = await apiRequest('/addresses/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        CEP: '29010-000',
                        estado: 'ES',
                        rua: 'Rua Principal Teste',
                        numero_casa: '10',
                        bairro: 'Centro',
                        cidade: 'Vitória',
                    },
                });
                assert.equal(resDefault.status, 201);
                assert.equal(resDefault.data.name, 'Principal');
                addrPrincipalId = resDefault.data.id;
                tempAddressIds.push(addrPrincipalId);

                // Endereço com name explícito em Jardim Camburi (R$ 14,00)
                const resTrabalho = await apiRequest('/addresses/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        name: 'Trabalho',
                        CEP: '29090-010',
                        estado: 'ES',
                        rua: 'Av. Dante Michelini',
                        numero_casa: '1500',
                        bairro: 'Jardim Camburi',
                        cidade: 'Vitória',
                    },
                });
                assert.equal(resTrabalho.status, 201);
                assert.equal(resTrabalho.data.name, 'Trabalho');
                addrJardimCamburiId = resTrabalho.data.id;
                tempAddressIds.push(addrJardimCamburiId);

                // Auto-preenchimento via ViaCEP apenas com CEP + numero_casa + apelido
                setViaCepFetcher(async (url) => {
                    assert.ok(url.includes('/29030000/'));
                    return {
                        ok: true,
                        status: 200,
                        async json() {
                            return {
                                cep: '29030-000',
                                logradouro: 'Rodovia Serafim Derenzi',
                                complemento: '',
                                bairro: 'São Pedro',
                                localidade: 'Vitória',
                                uf: 'ES',
                            };
                        },
                    };
                });

                const resViaCep = await apiRequest('/addresses/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        apelido: 'Casa da Mãe',
                        CEP: '29030-000',
                        numero_casa: '45',
                    },
                });
                assert.equal(resViaCep.status, 201);
                assert.equal(resViaCep.data.name, 'Casa da Mãe');
                assert.equal(resViaCep.data.rua, 'Rodovia Serafim Derenzi');
                assert.equal(resViaCep.data.bairro, 'São Pedro');
                assert.equal(resViaCep.data.cidade, 'Vitória');
                assert.equal(resViaCep.data.estado, 'ES');
                addrSaoPedroId = resViaCep.data.id;
                tempAddressIds.push(addrSaoPedroId);

                // Endereço fora da tabela (Vila Velha)
                const resVilaVelha = await apiRequest('/addresses/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        label: 'Praia',
                        CEP: '29101-010',
                        estado: 'ES',
                        rua: 'Av. Champagnat',
                        numero_casa: '100',
                        bairro: 'Praia da Costa',
                        cidade: 'Vila Velha',
                    },
                });
                assert.equal(resVilaVelha.status, 201);
                assert.equal(resVilaVelha.data.name, 'Praia');
                addrVilaVelhaId = resVilaVelha.data.id;
                tempAddressIds.push(addrVilaVelhaId);

                const putName = await apiRequest(`/addresses/${addrTrabalhoIdCompat(addrJardimCamburiId)}`, {
                    method: 'PUT',
                    token: userToken,
                    body: { name: 'Escritório' },
                });
                assert.equal(putName.status, 200);

                const listRes = await apiRequest('/addresses/', { token: userToken });
                assert.equal(listRes.status, 200);
                const updatedWork = listRes.data.find((a) => a.id === addrJardimCamburiId);
                assert.equal(updatedWork.name, 'Escritório');
                assert.ok(listRes.data.some((a) => a.name === 'Casa da Mãe'));
                assert.ok(listRes.data.some((a) => a.name === 'Praia'));
            } finally {
                resetViaCepFetcher();
            }

            function addrTrabalhoIdCompat(id) {
                return id;
            }
        });

        it('T10, T11 & T12: seleção de address_id em POST /pedidos/ calcula taxa, soma em total_amount, trata Vila Velha e bloqueia IDOR', async () => {
            // T10: Jardim Camburi (R$ 14,00) + anti-adulteração
            const orderJC = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    order_items_id: deliveryTestMenuItemId,
                    address_id: addrJardimCamburiId,
                    deliveryFee: 0,
                    total_amount: 1,
                },
            });
            assert.equal(orderJC.status, 201);
            assert.equal(orderJC.data.address_id, addrJardimCamburiId);
            assert.equal(orderJC.data.delivery_fee, 14);
            assert.equal(orderJC.data.delivery_fee_to_be_arranged, false);
            assert.equal(orderJC.data.total_amount, 78.9);
            assert.ok(orderJC.data.delivery_address.includes('[Escritório]'));
            assert.ok(orderJC.data.delivery_address.includes('Jardim Camburi'));
            tempOrderIds.push(orderJC.data.id);

            // T10: São Pedro (R$ 2,00)
            const orderSP = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    order_items_id: deliveryTestMenuItemId,
                    address_id: addrSaoPedroId,
                },
            });
            assert.equal(orderSP.status, 201);
            assert.equal(orderSP.data.delivery_fee, 2);
            assert.equal(orderSP.data.delivery_fee_to_be_arranged, false);
            assert.equal(orderSP.data.total_amount, 66.9);
            tempOrderIds.push(orderSP.data.id);

            // T11: Vila Velha -> não bloqueia e marca delivery_fee_to_be_arranged = true
            const orderVV = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    order_items_id: deliveryTestMenuItemId,
                    address_id: addrVilaVelhaId,
                },
            });
            assert.equal(orderVV.status, 201);
            assert.equal(orderVV.data.address_id, addrVilaVelhaId);
            assert.equal(orderVV.data.delivery_fee, 0);
            assert.equal(orderVV.data.delivery_fee_to_be_arranged, true);
            assert.equal(orderVV.data.total_amount, 64.9);
            assert.ok(orderVV.data.delivery_address.includes('Vila Velha'));
            tempOrderIds.push(orderVV.data.id);

            // T12: Anti-IDOR e compatibilidade sem address_id
            const adminOwnAddr = await apiRequest('/addresses/', {
                method: 'POST',
                token: adminToken,
                body: {
                    name: 'Admin Base',
                    CEP: '29010-000',
                    estado: 'ES',
                    rua: 'Rua do Admin',
                    numero_casa: '1',
                    bairro: 'Centro',
                    cidade: 'Vitória',
                },
            });
            assert.equal(adminOwnAddr.status, 201);
            tempAddressIds.push(adminOwnAddr.data.id);

            const idorRes = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    order_items_id: deliveryTestMenuItemId,
                    address_id: adminOwnAddr.data.id,
                },
            });
            assert.equal(idorRes.status, 403);

            const userMissingAddrRes = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    order_items_id: deliveryTestMenuItemId,
                    address_id: 999999,
                },
            });
            assert.equal(userMissingAddrRes.status, 403);

            const adminMissingAddrRes = await apiRequest('/pedidos/', {
                method: 'POST',
                token: adminToken,
                body: {
                    order_items_id: deliveryTestMenuItemId,
                    address_id: 999999,
                },
            });
            assert.equal(adminMissingAddrRes.status, 400);

            const legacyOrder = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    order_items_id: deliveryTestMenuItemId,
                },
            });
            assert.equal(legacyOrder.status, 201);
            assert.equal(legacyOrder.data.address_id, null);
            assert.equal(legacyOrder.data.delivery_fee, 0);
            assert.equal(legacyOrder.data.delivery_fee_to_be_arranged, false);
            assert.equal(legacyOrder.data.total_amount, 64.9);
            tempOrderIds.push(legacyOrder.data.id);
        });
    });
});
