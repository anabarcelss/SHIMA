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
    sentTexts: [],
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

async function stubSendTextMessage(phone, text) {
    if (!whatsappStubState.botReady) {
        throw new BaseError('Cliente do WhatsApp ainda não está pronto para enviar mensagens.', 503);
    }
    const digits = String(phone || '').replace(/\D/g, '');
    const chatId = `${digits.startsWith('55') ? digits : `55${digits}`}@c.us`;
    whatsappStubState.sentTexts.push({
        phone: String(phone || ''),
        text: String(text || ''),
        chatId,
    });
    return {
        chatId,
        message: String(text || ''),
        sentMessage: { id: { _serialized: `mock-text-${whatsappStubState.sentTexts.length}` } },
    };
}

require.cache[whatsappModulePath] = {
    id: whatsappModulePath,
    filename: whatsappModulePath,
    loaded: true,
    exports: {
        bot: {
            get info() {
                return whatsappStubState.botReady ? { wid: { _serialized: '5527999999999@c.us' } } : null;
            },
            get pupPage() {
                return whatsappStubState.botReady ? { isClosed: () => false } : null;
            },
        },
        waitUntilBotReady: async () => {
            if (!whatsappStubState.botReady) {
                throw new BaseError('Cliente do WhatsApp ainda não está pronto para enviar mensagens.', 503);
            }
        },
        disconnectBot: async () => {},
        isWaitingQr: () => !whatsappStubState.botReady,
        getBotDiagnostics: () => ({
            botReady: whatsappStubState.botReady,
            authenticated: whatsappStubState.botReady,
            qrPending: !whatsappStubState.botReady,
            waState: whatsappStubState.botReady ? 'CONNECTED' : 'DISCONNECTED',
        }),
        sendCustomerOrder: stubSendCustomerOrder,
        dispatchOrderForDelivery: stubDispatchOrderForDelivery,
        dispatchLastCustomerOrder: stubDispatchLastCustomerOrder,
        sendTextMessage: stubSendTextMessage,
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
                assert.equal(openApiKeys.length, 115);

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
                assert.equal(joyRes.data.length, 11);
                assert.ok(joyRes.data.every((u) => u.category === 'Joy'));
                const joyCamarao = joyRes.data.find((u) => u.name === 'Joy Camarão');
                assert.ok(joyCamarao, 'Joy Camarão deve estar na categoria Joy');
                assert.equal(joyCamarao.price, 4.5);
                assert.equal(joyCamarao.quantity_step, 1);
                assert.ok(
                    joyRes.data
                        .filter((u) => u.name !== 'Joy Camarão')
                        .every((u) => u.price === 4.2),
                    'Demais 10 peças de Joy devem manter preço R$ 4,20'
                );
                assert.ok(joyRes.data.some((u) => u.name === 'Joy Doritos'));

                const ptFilterRes = await apiRequest('/units/?categoria=Hot%20Especial');
                assert.equal(ptFilterRes.status, 200);
                assert.equal(ptFilterRes.data.length, 6);
                assert.ok(ptFilterRes.data.every((u) => u.category === 'Hot Especial' && u.price === 4.1));
                assert.ok(ptFilterRes.data.some((u) => u.name === 'Hot Salmão Doritos'));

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
                assert.equal(joyRes.data.length, 11);
                assert.ok(joyRes.data.every((u) => u.category === 'Joy'));
                const joyCamaraoMenu = joyRes.data.find((u) => u.name === 'Joy Camarão');
                assert.ok(joyCamaraoMenu, 'Joy Camarão deve aparecer em /menu/pecas?categoria=Joy');
                assert.equal(joyCamaraoMenu.price, 4.5);
                assert.equal(joyCamaraoMenu.quantity_step, 1);
                assert.ok(
                    joyRes.data
                        .filter((u) => u.name !== 'Joy Camarão')
                        .every((u) => u.price === 4.2),
                    'Demais 10 peças de Joy em /menu/pecas devem manter preço R$ 4,20'
                );
                assert.ok(joyRes.data.some((u) => u.name === 'Joy Doritos'));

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
                assert.ok(whatsappStubState.sentOrders.some((entry) => entry.orderId === cashRes.data.id));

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

                // Acompanhar pedido pelo WhatsApp: bloqueia anônimo (401), outro cliente (403 IDOR), evita duplicar confirmação já enviada (skipped: true), bloqueia bot offline (503) e envia ao dono (200) para pedido ainda não enviado (Pix)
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

                const sentCountBeforeCashTrack = whatsappStubState.sentOrders.length;
                const cashAlreadySentTrack = await apiRequest(`/pedidos/${cashRes.data.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    token: userToken,
                });
                assert.equal(cashAlreadySentTrack.status, 200);
                assert.equal(cashAlreadySentTrack.data.skipped, true);
                assert.equal(whatsappStubState.sentOrders.length, sentCountBeforeCashTrack);

                whatsappStubState.botReady = false;
                const offlineTrack = await apiRequest(`/pedidos/${pixRes.data.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    token: userToken,
                });
                assert.equal(offlineTrack.status, 503);
                whatsappStubState.botReady = true;

                const trackOk = await apiRequest(`/pedidos/${pixRes.data.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    token: userToken,
                });
                assert.equal(trackOk.status, 200);
                assert.equal(trackOk.data.orderId, pixRes.data.id);
                assert.ok(whatsappStubState.sentOrders.some((entry) => entry.orderId === pixRes.data.id));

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

    describe('8. PDV, Cadastro Silencioso, Reenvio WhatsApp e Recuperação de Senha OTP', () => {
        it('T-BE-01: GET /admin/customers/search e GET /users/ devem exigir admin, buscar nome curto/completo e telefone (+55/DDD 55) sem expor dados sensíveis', async () => {
            const crypto = require('node:crypto');
            const createdIds = [];
            try {
                const c1 = await dataSource.Customer.create({
                    name: 'Luana Costa Silva',
                    password: null,
                    cpf: null,
                    address: 'Rua A, 10 - Centro',
                    phone: '55998877665',
                    role: 'user',
                    reset_code_hash: crypto.createHash('sha256').update('123456').digest('hex'),
                    reset_attempts: 2,
                });
                const c2 = await dataSource.Customer.create({
                    name: 'Lu Oliveira',
                    password: await EncryptPassword('SenhaLu123!'),
                    cpf: buildValidCpf(91),
                    address: 'Rua B, 20 - Centro',
                    phone: '27999881122',
                    role: 'user',
                });
                createdIds.push(c1.id, c2.id);

                // Sem token -> 401; cliente comum -> 403
                assert.equal((await apiRequest('/admin/customers/search?q=Luana')).status, 401);
                assert.equal(
                    (await apiRequest('/admin/customers/search?q=Luana', { token: userToken })).status,
                    403
                );

                // Nome completo
                const resFull = await apiRequest('/admin/customers/search?q=Luana%20Costa', { token: adminToken });
                assert.equal(resFull.status, 200);
                assert.ok(Array.isArray(resFull.data));
                assert.ok(resFull.data.length <= 20);
                const foundLuana = resFull.data.find((u) => u.id === c1.id);
                assert.ok(foundLuana);
                assert.equal(foundLuana.has_password, false);
                assert.equal(foundLuana.password, undefined);
                assert.equal(foundLuana.cpf, undefined);
                assert.equal(foundLuana.reset_code_hash, undefined);
                assert.equal(foundLuana.reset_expires_at, undefined);
                assert.equal(foundLuana.reset_attempts, undefined);
                assert.equal(foundLuana.reset_requested_at, undefined);

                // Nome curto de 2 letras ("Lu")
                const resShort = await apiRequest('/admin/customers/search?q=Lu', { token: adminToken });
                assert.equal(resShort.status, 200);
                assert.ok(resShort.data.some((u) => u.id === c1.id));
                assert.ok(resShort.data.some((u) => u.id === c2.id));

                // Trecho de telefone e telefone formatado com +55 e DDD 55
                const resPartialPhone = await apiRequest('/admin/customers/search?q=9988', { token: adminToken });
                assert.equal(resPartialPhone.status, 200);
                assert.ok(resPartialPhone.data.some((u) => u.id === c1.id));

                const resDdd55 = await apiRequest(
                    `/admin/customers/search?q=${encodeURIComponent('+55 (55) 99887-7665')}`,
                    { token: adminToken }
                );
                assert.equal(resDdd55.status, 200);
                assert.equal(resDdd55.data.some((u) => u.id === c1.id), true);
                assert.equal(resDdd55.data.find((u) => u.id === c1.id).phone, '55998877665');

                // GET /users/?search= também encontra por telefone
                const resUsersPhone = await apiRequest('/users/?search=55998877665', { token: adminToken });
                assert.equal(resUsersPhone.status, 200);
                assert.ok(resUsersPhone.data.some((u) => u.id === c1.id));
            } finally {
                if (createdIds.length > 0) {
                    await dataSource.Customer.destroy({ where: { id: createdIds } }).catch(() => {});
                }
            }
        });

        it('T-BE-02 & T-BE-03: POST /pedidos/ PDV cria cliente silencioso, calcula taxa/estoque com loja fechada, reutiliza telefone existente e bloqueia user (403)', async () => {
            const tempCustomerIds = [];
            const tempOrderIds = [];
            let pdvMenu = null;
            let pdvHotUnit = null;
            try {
                pdvMenu = await dataSource.Menu_item.create({
                    name: `Combo PDV ${uniqueSuffix}`,
                    category: 'Combos Simples',
                    ingredients: 'Salmão e arroz',
                    price: 50.0,
                    description: 'Combo para teste PDV',
                    quantity: 10,
                    stock: 8,
                });
                pdvHotUnit = await dataSource.Unit.create({
                    category: 'Hot',
                    name: `Hot PDV ${uniqueSuffix}`,
                    price: 3.0,
                });

                // Fecha a loja para comprovar que PDV (admin) opera com loja fechada
                const closeRes = await apiRequest('/store/status', {
                    method: 'PUT',
                    token: adminToken,
                    body: { is_open: false, closed_message: 'Fechado teste PDV' },
                });
                assert.equal(closeRes.status, 200);

                whatsappStubState.botReady = true;
                const pdvOrderRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        order_type: 'delivery',
                        payment_method: 'Dinheiro',
                        change_for: 200,
                        customer: {
                            name: 'João Balcão',
                            phone: '+55 (55) 99123-4567',
                        },
                        delivery_address_data: {
                            name: 'Casa',
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Av. Jerônimo Monteiro',
                            numero_casa: '150',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                            referencia: 'Portão azul',
                        },
                        order_items: [{ menu_item_id: pdvMenu.id, quantity: 2 }],
                        unit_items: [{ unit_id: pdvHotUnit.id, quantity: 5 }],
                        addons: [{ name: 'Molho tarê', quantity: 1 }],
                        notes: 'Sem cebolinha',
                    },
                });
                assert.equal(pdvOrderRes.status, 201);
                tempOrderIds.push(pdvOrderRes.data.id);
                tempCustomerIds.push(pdvOrderRes.data.customer_id);

                assert.equal(pdvOrderRes.data.origin, 'pdv');
                assert.equal(pdvOrderRes.data.status, 'Confirmado');
                assert.equal(pdvOrderRes.data.delivery_fee, 10);
                // Total: (2 * 50) + (5 * 3) + 3 (tarê) + 10 (taxa Centro) = 128
                assert.equal(Number(pdvOrderRes.data.total_amount), 128);
                assert.ok(pdvOrderRes.data.notes.includes('Sem cebolinha'));
                assert.ok(pdvOrderRes.data.notes.includes('Molho tarê'));

                const silentCustomer = await dataSource.Customer.findByPk(pdvOrderRes.data.customer_id, {
                    include: [{ model: dataSource.Address, as: 'addresses' }],
                });
                assert.ok(silentCustomer);
                assert.equal(silentCustomer.password, null);
                assert.equal(silentCustomer.cpf, null);
                assert.equal(silentCustomer.phone, '55991234567');
                assert.equal(silentCustomer.addresses.length, 1);
                assert.ok(silentCustomer.address.includes('Av. Jerônimo Monteiro'));

                const menuAfterDec = await dataSource.Menu_item.findByPk(pdvMenu.id);
                assert.equal(Number(menuAfterDec.stock), 6);

                // Cancelamento restaura +2
                const cancelRes = await apiRequest(`/pedidos/${pdvOrderRes.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Cancelado' },
                });
                assert.equal(cancelRes.status, 200);
                const menuAfterRestore = await dataSource.Menu_item.findByPk(pdvMenu.id);
                assert.equal(Number(menuAfterRestore.stock), 8);

                // T-BE-03 (a): 2º pedido PDV reutiliza mesmo cliente sem duplicar (pickup + Pix -> Pendente)
                const pickupRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        customer: {
                            name: 'Outro Nome Ignorado',
                            phone: '55991234567',
                        },
                        order_items: [{ menu_item_id: pdvMenu.id, quantity: 1 }],
                    },
                });
                assert.equal(pickupRes.status, 201);
                tempOrderIds.push(pickupRes.data.id);
                assert.equal(pickupRes.data.customer_id, silentCustomer.id);
                assert.equal(pickupRes.data.delivery_fee, 0);
                assert.equal(pickupRes.data.status, 'Pendente');
                assert.equal(pickupRes.data.whatsapp_status, 'pending');

                // T-BE-03 (b): Mesa (dine_in) + Pix já confirmado
                const mesaRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        order_type: 'dine_in',
                        table_number: '04',
                        payment_method: 'Pix',
                        status: 'Confirmado',
                        customer_id: silentCustomer.id,
                        order_items: [{ menu_item_id: pdvMenu.id, quantity: 1 }],
                    },
                });
                assert.equal(mesaRes.status, 201);
                tempOrderIds.push(mesaRes.data.id);
                assert.equal(mesaRes.data.table_number, '04');
                assert.equal(mesaRes.data.status, 'Confirmado');

                // T-BE-03 (c): Cliente comum tentando enviar origin 'pdv' ou objeto customer -> 403
                const reopenRes = await apiRequest('/store/status', {
                    method: 'PUT',
                    token: adminToken,
                    body: { is_open: true },
                });
                assert.equal(reopenRes.status, 200);

                const userOriginErr = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        origin: 'pdv',
                        order_type: 'pickup',
                        order_items: [{ menu_item_id: pdvMenu.id, quantity: 1 }],
                    },
                });
                assert.equal(userOriginErr.status, 403);

                const userCustomerErr = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_type: 'pickup',
                        customer: { name: 'Intruso', phone: '27999887766' },
                        order_items: [{ menu_item_id: pdvMenu.id, quantity: 1 }],
                    },
                });
                assert.equal(userCustomerErr.status, 403);
            } finally {
                await apiRequest('/store/status', {
                    method: 'PUT',
                    token: adminToken,
                    body: { is_open: true, closed_message: null },
                }).catch(() => {});
                if (tempOrderIds.length > 0) {
                    await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
                }
                if (pdvMenu) {
                    await dataSource.Menu_item.destroy({ where: { id: pdvMenu.id } }).catch(() => {});
                }
                if (pdvHotUnit) {
                    await dataSource.Unit.destroy({ where: { id: pdvHotUnit.id } }).catch(() => {});
                }
                if (tempCustomerIds.length > 0) {
                    await dataSource.Customer.destroy({ where: { id: tempCustomerIds } }).catch(() => {});
                }
            }
        });

        it('T-BE-04: Upgrade de conta silenciosa em POST /register preserva pedidos/endereços PDV, bloqueia conflito de CPF e protege POST /login contra password null', async () => {
            const tempCustomerIds = [];
            const tempOrderIds = [];
            let menuItem = null;
            try {
                menuItem = await dataSource.Menu_item.create({
                    name: `Item Upgrade ${uniqueSuffix}`,
                    category: 'Temaki',
                    ingredients: 'Salmão',
                    price: 32.0,
                    description: 'Teste upgrade',
                    quantity: 1,
                    stock: 20,
                });

                const pdvRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        order_type: 'delivery',
                        payment_method: 'Dinheiro',
                        customer: {
                            name: 'Cliente Silencioso PDV',
                            phone: '27993334455',
                        },
                        delivery_address_data: {
                            name: 'Trabalho PDV',
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Rua do Comércio',
                            numero_casa: '50',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                        },
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    },
                });
                assert.equal(pdvRes.status, 201);
                const silentId = pdvRes.data.customer_id;
                tempCustomerIds.push(silentId);
                tempOrderIds.push(pdvRes.data.id);

                // 1) Login antes de ativar conta -> 401 uniforme (sem 500 no bcrypt)
                const preLogin = await apiRequest('/login', {
                    method: 'POST',
                    body: { phone: '27993334455', password: 'QualquerSenha123!' },
                });
                assert.equal(preLogin.status, 401);
                assert.equal(preLogin.data.msg, 'Telefone ou senha inválidos');

                // 2) Tentativa de upgrade com CPF já pertencente a outro usuário -> 400
                const cpfConflict = await apiRequest('/register', {
                    method: 'POST',
                    body: {
                        name: 'Cliente Ativado',
                        password: 'NovaSenhaForte123!',
                        repeatPassword: 'NovaSenhaForte123!',
                        cpf: customerCpf,
                        phone: '27993334455',
                        address: {
                            CEP: '29055-200',
                            estado: 'ES',
                            rua: 'Rua Aleixo Netto',
                            numero_casa: '99',
                            bairro: 'Praia do Canto',
                            cidade: 'Vitória',
                        },
                    },
                });
                assert.equal(cpfConflict.status, 400);
                assert.equal(cpfConflict.data.msg, 'CPF já cadastrado');

                // 3) Upgrade válido pelo site -> 201 preservando ID, adicionando endereço e mantendo pedido PDV
                const freeCpf = buildValidCpf(92);
                const upgradeRes = await apiRequest('/register', {
                    method: 'POST',
                    body: {
                        name: 'Cliente Silencioso Ativado',
                        password: 'NovaSenhaForte123!',
                        repeatPassword: 'NovaSenhaForte123!',
                        cpf: freeCpf,
                        phone: '27993334455',
                        address: {
                            name: 'Casa Site',
                            CEP: '29055-200',
                            estado: 'ES',
                            rua: 'Rua Aleixo Netto',
                            numero_casa: '99',
                            bairro: 'Praia do Canto',
                            cidade: 'Vitória',
                        },
                    },
                });
                assert.equal(upgradeRes.status, 201);
                assert.equal(upgradeRes.data.user.id, silentId);
                assert.equal(upgradeRes.data.user.password, undefined);

                const addrsAfter = await dataSource.Address.findAll({ where: { customer_id: silentId } });
                assert.equal(addrsAfter.length, 2);

                // 4) Segundo /register no mesmo telefone agora já ativado -> 400
                const dupReg = await apiRequest('/register', {
                    method: 'POST',
                    body: {
                        name: 'Duplicado',
                        password: 'NovaSenhaForte123!',
                        repeatPassword: 'NovaSenhaForte123!',
                        cpf: buildValidCpf(93),
                        phone: '27993334455',
                        address: {
                            CEP: '29055-200',
                            estado: 'ES',
                            rua: 'Rua X',
                            numero_casa: '1',
                            bairro: 'Praia do Canto',
                            cidade: 'Vitória',
                        },
                    },
                });
                assert.equal(dupReg.status, 400);
                assert.equal(dupReg.data.msg, 'Telefone já cadastrado');

                // 5) Login com nova senha e histórico preservado
                const postLogin = await apiRequest('/login', {
                    method: 'POST',
                    body: { phone: '27993334455', password: 'NovaSenhaForte123!' },
                });
                assert.equal(postLogin.status, 200);
                assert.ok(postLogin.data.token);

                const historyRes = await apiRequest('/pedidos/', { token: postLogin.data.token });
                assert.equal(historyRes.status, 200);
                assert.ok(historyRes.data.some((o) => o.id === pdvRes.data.id && o.origin === 'pdv'));
            } finally {
                if (tempOrderIds.length > 0) {
                    await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
                }
                if (menuItem) {
                    await dataSource.Menu_item.destroy({ where: { id: menuItem.id } }).catch(() => {});
                }
                if (tempCustomerIds.length > 0) {
                    await dataSource.Customer.destroy({ where: { id: tempCustomerIds } }).catch(() => {});
                }
            }
        });

        it('T-BE-05: GET /pedidos/dashboard deve incluir resumo por origem (site, pdv, whatsapp) sem alterar chaves existentes', async () => {
            const tempOrderIds = [];
            let menuItem = null;
            try {
                menuItem = await dataSource.Menu_item.create({
                    name: `Item Dash Origin ${uniqueSuffix}`,
                    category: 'Entradas',
                    ingredients: 'Salmão',
                    price: 25.0,
                    description: 'Teste dashboard',
                    quantity: 1,
                    stock: 30,
                });

                const siteRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    },
                });
                assert.equal(siteRes.status, 201);
                tempOrderIds.push(siteRes.data.id);

                const pdvRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        customer_id: customerId,
                        order_items: [{ menu_item_id: menuItem.id, quantity: 2 }],
                    },
                });
                assert.equal(pdvRes.status, 201);
                tempOrderIds.push(pdvRes.data.id);

                const canceledPdv = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        customer_id: customerId,
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    },
                });
                tempOrderIds.push(canceledPdv.data.id);
                await apiRequest(`/pedidos/${canceledPdv.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Cancelado' },
                });

                const dashRes = await apiRequest('/pedidos/dashboard?period=today', { token: adminToken });
                assert.equal(dashRes.status, 200);
                assert.ok(dashRes.data.today);
                assert.ok(dashRes.data.period);
                assert.ok(Array.isArray(dashRes.data.payment_methods));
                assert.ok(Array.isArray(dashRes.data.popular_combos));
                assert.ok(dashRes.data.origins);
                assert.ok(dashRes.data.origins.site.count >= 1);
                assert.ok(dashRes.data.origins.site.total >= 25);
                assert.ok(dashRes.data.origins.pdv.count >= 1);
                assert.ok(dashRes.data.origins.pdv.total >= 50);
            } finally {
                if (tempOrderIds.length > 0) {
                    await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
                }
                if (menuItem) {
                    await dataSource.Menu_item.destroy({ where: { id: menuItem.id } }).catch(() => {});
                }
            }
        });

        it('T-BE-06 & T-BE-07: disparo automático na criação + reenvio manual POST /admin/orders/:id/resend-whatsapp com bot online e desconectado', async () => {
            const tempOrderIds = [];
            let menuItem = null;
            try {
                menuItem = await dataSource.Menu_item.create({
                    name: `Item WA ${uniqueSuffix}`,
                    category: 'Yakisoba',
                    ingredients: 'Macarrão',
                    price: 40.0,
                    description: 'Teste WhatsApp',
                    quantity: 1,
                    stock: 30,
                });

                // T-BE-06 (a): Confirmado + bot online -> whatsapp_status = 'sent'
                whatsappStubState.botReady = true;
                const sentOrderRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    },
                });
                assert.equal(sentOrderRes.status, 201);
                tempOrderIds.push(sentOrderRes.data.id);
                assert.equal(sentOrderRes.data.whatsapp_status, 'sent');
                assert.equal(sentOrderRes.data.whatsapp_error, null);

                // T-BE-06 (b): Confirmado + bot offline -> ainda retorna 201 com whatsapp_status = 'failed'
                whatsappStubState.botReady = false;
                const failedOrderRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    },
                });
                assert.equal(failedOrderRes.status, 201);
                tempOrderIds.push(failedOrderRes.data.id);
                assert.equal(failedOrderRes.data.whatsapp_status, 'failed');
                assert.ok(failedOrderRes.data.whatsapp_error && failedOrderRes.data.whatsapp_error.length > 0);

                // T-BE-06 (c): Pendente (Pix) -> whatsapp_status = 'pending'
                const pendingOrderRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    },
                });
                assert.equal(pendingOrderRes.status, 201);
                tempOrderIds.push(pendingOrderRes.data.id);
                assert.equal(pendingOrderRes.data.whatsapp_status, 'pending');
                assert.equal(pendingOrderRes.data.whatsapp_error, null);

                // T-BE-07: Reenvio manual RBAC e casos de erro
                assert.equal(
                    (await apiRequest(`/admin/orders/${failedOrderRes.data.id}/resend-whatsapp`, { method: 'POST', body: {} })).status,
                    401
                );
                assert.equal(
                    (await apiRequest(`/admin/orders/${failedOrderRes.data.id}/resend-whatsapp`, { method: 'POST', token: userToken, body: {} })).status,
                    403
                );
                assert.equal(
                    (await apiRequest('/admin/orders/999999/resend-whatsapp', { method: 'POST', token: adminToken, body: {} })).status,
                    404
                );

                // Reenvio com bot desconectado -> 503 claro + failed no banco
                const resendOffline = await apiRequest(
                    `/admin/orders/${pendingOrderRes.data.id}/resend-whatsapp`,
                    { method: 'POST', token: adminToken, body: {} }
                );
                assert.equal(resendOffline.status, 503);
                assert.equal(
                    resendOffline.data.msg,
                    'Bot desconectado. Verifique a leitura do QR Code no container bot.'
                );
                assert.equal(resendOffline.data.whatsapp_status, 'failed');
                const dbPendingAfterFail = await dataSource.Order.findByPk(pendingOrderRes.data.id);
                assert.equal(dbPendingAfterFail.whatsapp_status, 'failed');

                // Bot volta a ficar online -> reenvio de pedido Confirmado -> 200 e status 'sent'
                whatsappStubState.botReady = true;
                const resendOnlineConfirm = await apiRequest(
                    `/admin/orders/${failedOrderRes.data.id}/resend-whatsapp`,
                    { method: 'POST', token: adminToken, body: {} }
                );
                assert.equal(resendOnlineConfirm.status, 200);
                assert.equal(resendOnlineConfirm.data.whatsapp_status, 'sent');
                assert.equal(resendOnlineConfirm.data.whatsapp_error, null);

                // Pedido 'Saiu para entrega' -> reenvia aviso de saída sem alterar status
                await apiRequest(`/pedidos/${sentOrderRes.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Saiu para entrega' },
                });
                const dispatchesBefore = whatsappStubState.sentDispatches.length;
                const resendDispatched = await apiRequest(
                    `/admin/orders/${sentOrderRes.data.id}/resend-whatsapp`,
                    { method: 'POST', token: adminToken, body: {} }
                );
                assert.equal(resendDispatched.status, 200);
                assert.equal(resendDispatched.data.whatsapp_status, 'sent');
                assert.equal(whatsappStubState.sentDispatches.length, dispatchesBefore + 1);

                // Pedido cancelado -> 400
                await apiRequest(`/pedidos/${pendingOrderRes.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Cancelado' },
                });
                const resendCanceled = await apiRequest(
                    `/admin/orders/${pendingOrderRes.data.id}/resend-whatsapp`,
                    { method: 'POST', token: adminToken, body: {} }
                );
                assert.equal(resendCanceled.status, 400);
            } finally {
                whatsappStubState.botReady = true;
                if (tempOrderIds.length > 0) {
                    await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
                }
                if (menuItem) {
                    await dataSource.Menu_item.destroy({ where: { id: menuItem.id } }).catch(() => {});
                }
            }
        });

        it('T-BE-08 & T-BE-09: fluxo completo OTP forgot-password / reset-password (anti-enumeração, cooldown 60s, bot offline, 5 tentativas, expiração e revogação de refresh tokens)', async () => {
            const tempCustomerIds = [];
            try {
                // Conta silenciosa (password: null, cpf: null) com DDD 55
                const silentUser = await dataSource.Customer.create({
                    name: 'Cliente OTP Silencioso',
                    password: null,
                    cpf: null,
                    address: null,
                    phone: '55997766554',
                    role: 'user',
                });
                tempCustomerIds.push(silentUser.id);

                // Conta ativa com refresh token para testar revogação após reset
                const activeUser = await dataSource.Customer.create({
                    name: 'Cliente OTP Ativo',
                    password: await EncryptPassword('SenhaAntiga123!'),
                    cpf: buildValidCpf(94),
                    address: 'Rua OTP, 10',
                    phone: '27996655443',
                    role: 'user',
                });
                tempCustomerIds.push(activeUser.id);

                // Telefone inválido -> 400
                const badPhoneRes = await apiRequest('/auth/forgot-password', {
                    method: 'POST',
                    body: { phone: '123' },
                });
                assert.equal(badPhoneRes.status, 400);

                // Bot desconectado -> 503 sem gravar hash fantasma
                whatsappStubState.botReady = false;
                const botDownOtpRes = await apiRequest('/auth/forgot-password', {
                    method: 'POST',
                    body: { phone: '+55 (55) 99776-6554' },
                });
                assert.equal(botDownOtpRes.status, 503);
                const silentAfterDown = await dataSource.Customer.findByPk(silentUser.id);
                assert.equal(silentAfterDown.reset_code_hash, null);

                // Bot online -> envio de OTP para conta silenciosa DDD 55
                whatsappStubState.botReady = true;
                const textsBefore = whatsappStubState.sentTexts.length;
                const forgotOk = await apiRequest('/auth/forgot-password', {
                    method: 'POST',
                    body: { phone: '+55 (55) 99776-6554' },
                });
                assert.equal(forgotOk.status, 200);
                assert.equal(
                    forgotOk.data.msg,
                    'Se o número estiver cadastrado, você receberá um código no WhatsApp.'
                );
                assert.equal(whatsappStubState.sentTexts.length, textsBefore + 1);
                const otpMatch = whatsappStubState.sentTexts[whatsappStubState.sentTexts.length - 1].text.match(/\b(\d{6})\b/);
                assert.ok(otpMatch, 'Mensagem WhatsApp deve conter código numérico de 6 dígitos');
                const validOtpSilent = otpMatch[1];

                const silentWithOtp = await dataSource.Customer.findByPk(silentUser.id);
                assert.ok(/^[0-9a-f]{64}$/.test(silentWithOtp.reset_code_hash));
                assert.notEqual(silentWithOtp.reset_code_hash, validOtpSilent);
                assert.equal(silentWithOtp.reset_attempts, 0);
                assert.ok(silentWithOtp.reset_expires_at);
                assert.ok(silentWithOtp.reset_requested_at);

                // Cooldown 60s para telefone existente -> 429
                const cooldownExisting = await apiRequest('/auth/forgot-password', {
                    method: 'POST',
                    body: { phone: '55997766554' },
                });
                assert.equal(cooldownExisting.status, 429);

                // Telefone inexistente -> 200 genérico (sem chamar bot) e 2ª tentativa -> 429 uniforme (anti-enumeração)
                const textsBeforeNonExist = whatsappStubState.sentTexts.length;
                const forgotNonExist = await apiRequest('/auth/forgot-password', {
                    method: 'POST',
                    body: { phone: '27990001122' },
                });
                assert.equal(forgotNonExist.status, 200);
                assert.equal(forgotNonExist.data.msg, forgotOk.data.msg);
                assert.equal(whatsappStubState.sentTexts.length, textsBeforeNonExist);

                const cooldownNonExist = await apiRequest('/auth/forgot-password', {
                    method: 'POST',
                    body: { phone: '27990001122' },
                });
                assert.equal(cooldownNonExist.status, 429);

                // T-BE-09: Validações de entrada no reset-password
                assert.equal(
                    (
                        await apiRequest('/auth/reset-password', {
                            method: 'POST',
                            body: { phone: '55997766554', code: '12ab', newPassword: 'NovaSenha123!' },
                        })
                    ).status,
                    400
                );
                assert.equal(
                    (
                        await apiRequest('/auth/reset-password', {
                            method: 'POST',
                            body: { phone: '55997766554', code: validOtpSilent, newPassword: 'curta' },
                        })
                    ).status,
                    400
                );
                assert.equal(
                    (
                        await apiRequest('/auth/reset-password', {
                            method: 'POST',
                            body: {
                                phone: '55997766554',
                                code: validOtpSilent,
                                newPassword: 'NovaSenha123!',
                                repeatPassword: 'OutraSenha123!',
                            },
                        })
                    ).status,
                    400
                );

                // 5 tentativas erradas invalidam o código na 5ª falha
                const wrongCode = validOtpSilent === '000000' ? '111111' : '000000';
                for (let attempt = 1; attempt <= 5; attempt++) {
                    const failRes = await apiRequest('/auth/reset-password', {
                        method: 'POST',
                        body: {
                            phone: '55997766554',
                            code: wrongCode,
                            newPassword: 'NovaSenha123!',
                            repeatPassword: 'NovaSenha123!',
                        },
                    });
                    assert.equal(failRes.status, 400);
                    assert.equal(failRes.data.msg, 'Código inválido ou expirado. Solicite um novo código.');
                }

                // 6ª tentativa mesmo com código original deve falhar (código invalidado)
                const afterLimitRes = await apiRequest('/auth/reset-password', {
                    method: 'POST',
                    body: {
                        phone: '55997766554',
                        code: validOtpSilent,
                        newPassword: 'NovaSenha123!',
                        repeatPassword: 'NovaSenha123!',
                    },
                });
                assert.equal(afterLimitRes.status, 400);

                // Novo fluxo para conta silenciosa com DDD 55: limpa reset_requested_at para testar reset válido e expirado
                await dataSource.Customer.update(
                    { reset_requested_at: null, reset_attempts: 0 },
                    { where: { id: silentUser.id } }
                );
                // Usa outro formato equivalente que ainda passa no cooldown? Melhor: testa no activeUser!
                // Primeiro faz login no activeUser para obter cookie shima_refresh_token
                const activeLoginRes = await apiRequest('/login', {
                    method: 'POST',
                    body: { phone: '27996655443', password: 'SenhaAntiga123!' },
                });
                assert.equal(activeLoginRes.status, 200);
                const setCookies = activeLoginRes.headers.getSetCookie();
                const refreshCookiePair = setCookies.find((c) => c.startsWith('shima_refresh_token='));
                assert.ok(refreshCookiePair);
                const refreshCookieHeader = refreshCookiePair.split(';')[0];

                const forgotActive = await apiRequest('/auth/forgot-password', {
                    method: 'POST',
                    body: { phone: '27996655443' },
                });
                assert.equal(forgotActive.status, 200);
                const activeOtpCode = whatsappStubState.sentTexts[whatsappStubState.sentTexts.length - 1].text.match(/\b(\d{6})\b/)[1];

                // Força expiração e valida rejeição 400
                await dataSource.Customer.update(
                    { reset_expires_at: new Date(Date.now() - 60000) },
                    { where: { id: activeUser.id } }
                );
                const expiredReset = await apiRequest('/auth/reset-password', {
                    method: 'POST',
                    body: {
                        phone: '27996655443',
                        code: activeOtpCode,
                        newPassword: 'SenhaRedefinida123!',
                        repeatPassword: 'SenhaRedefinida123!',
                    },
                });
                assert.equal(expiredReset.status, 400);

                // Restaura expiração futura e conclui reset com sucesso -> revoga refresh tokens
                await dataSource.Customer.update(
                    { reset_expires_at: new Date(Date.now() + 5 * 60000), reset_attempts: 0 },
                    { where: { id: activeUser.id } }
                );
                const resetOk = await apiRequest('/auth/reset-password', {
                    method: 'POST',
                    body: {
                        phone: '27996655443',
                        code: activeOtpCode,
                        newPassword: 'SenhaRedefinida123!',
                        repeatPassword: 'SenhaRedefinida123!',
                    },
                });
                assert.equal(resetOk.status, 200);

                const activeAfterReset = await dataSource.Customer.findByPk(activeUser.id);
                assert.equal(activeAfterReset.reset_code_hash, null);
                assert.equal(activeAfterReset.reset_expires_at, null);
                assert.equal(activeAfterReset.reset_attempts, 0);

                // Refresh token antigo deve ter sido revogado (401)
                const oldRefreshAttempt = await fetch(`${baseUrl}/refresh`, {
                    method: 'POST',
                    headers: { Cookie: refreshCookieHeader },
                });
                assert.equal(oldRefreshAttempt.status, 401);

                // Login com senha antiga falha e com senha nova passa
                assert.equal(
                    (
                        await apiRequest('/login', {
                            method: 'POST',
                            body: { phone: '27996655443', password: 'SenhaAntiga123!' },
                        })
                    ).status,
                    401
                );
                assert.equal(
                    (
                        await apiRequest('/login', {
                            method: 'POST',
                            body: { phone: '27996655443', password: 'SenhaRedefinida123!' },
                        })
                    ).status,
                    200
                );
                // Conta silenciosa (cpf: null) completa o reset via OTP e faz login normalmente por WhatsApp
                const silentResetUser = await dataSource.Customer.create({
                    name: 'Silencioso OTP Login',
                    password: null,
                    cpf: null,
                    address: null,
                    phone: '55994443322',
                    role: 'user',
                });
                tempCustomerIds.push(silentResetUser.id);

                const forgotSilentLogin = await apiRequest('/auth/forgot-password', {
                    method: 'POST',
                    body: { phone: '55994443322' },
                });
                assert.equal(forgotSilentLogin.status, 200);
                const silentOtp = whatsappStubState.sentTexts[whatsappStubState.sentTexts.length - 1].text.match(/\b(\d{6})\b/)[1];

                const resetSilentOk = await apiRequest('/auth/reset-password', {
                    method: 'POST',
                    body: {
                        phone: '55994443322',
                        code: silentOtp,
                        newPassword: 'SenhaSilenciosa123!',
                        repeatPassword: 'SenhaSilenciosa123!',
                    },
                });
                assert.equal(resetSilentOk.status, 200);

                const silentPostLogin = await apiRequest('/login', {
                    method: 'POST',
                    body: { phone: '55994443322', password: 'SenhaSilenciosa123!' },
                });
                assert.equal(silentPostLogin.status, 200);
                assert.equal(silentPostLogin.data.user.cpf, null);
            } finally {
                whatsappStubState.botReady = true;
                if (tempCustomerIds.length > 0) {
                    await dataSource.Customer.destroy({ where: { id: tempCustomerIds } }).catch(() => {});
                }
            }
        });

        it('T-BE-10: PUT /store/schedule configura grade semanal, múltiplos turnos, virada de meia-noite e sobrescrita manual temporária', async () => {
            const StoreSettingServices = require('../src/services/StoreSettingServices.js');
            const { cloneDefaultBusinessHours } = require('../src/cfg/storeSchedule.js');
            const tempOrderIds = [];
            let menuItem = null;

            try {
                menuItem = await dataSource.Menu_item.create({
                    name: `Item Horario ${uniqueSuffix}`,
                    category: 'Temaki',
                    ingredients: 'Salmão',
                    price: 34.0,
                    description: 'Teste horários',
                    quantity: 1,
                    stock: 20,
                });

                // RBAC e validações
                assert.equal((await apiRequest('/store/schedule', { method: 'PUT', body: {} })).status, 401);
                assert.equal(
                    (await apiRequest('/store/schedule', { method: 'PUT', token: userToken, body: {} })).status,
                    403
                );

                // Turnos sobrepostos no mesmo dia -> 400
                const badSchedule = cloneDefaultBusinessHours();
                badSchedule['2'] = {
                    enabled: true,
                    shifts: [
                        { open: '11:00', close: '15:00' },
                        { open: '14:00', close: '22:00' },
                    ],
                };
                assert.equal(
                    (
                        await apiRequest('/store/schedule', {
                            method: 'PUT',
                            token: adminToken,
                            body: { auto_schedule_enabled: true, business_hours: badSchedule },
                        })
                    ).status,
                    400
                );

                // Grade válida: Segunda (1) fechada, Terça (2) 2 turnos (11:00-14:30 e 18:30-22:30), Sexta (5) 18:30-01:00
                const customSchedule = cloneDefaultBusinessHours();
                customSchedule['1'] = { enabled: false, shifts: [] };
                customSchedule['2'] = {
                    enabled: true,
                    shifts: [
                        { open: '11:00', close: '14:30' },
                        { open: '18:30', close: '22:30' },
                    ],
                };
                customSchedule['5'] = {
                    enabled: true,
                    shifts: [{ open: '18:30', close: '01:00' }],
                };

                const saveRes = await apiRequest('/store/schedule', {
                    method: 'PUT',
                    token: adminToken,
                    body: { auto_schedule_enabled: true, business_hours: customSchedule },
                });
                assert.equal(saveRes.status, 200);
                assert.equal(saveRes.data.auto_schedule_enabled, true);
                assert.equal(saveRes.data.business_hours['1'].enabled, false);
                assert.equal(saveRes.data.business_hours['2'].shifts.length, 2);

                // Datas de referência em BRT (-03:00):
                // 2026-12-07 é Segunda-feira; 2026-12-08 Terça; 2026-12-09 Quarta; 2026-12-12 Sábado
                let fakeNow = new Date('2026-12-07T20:00:00.000-03:00');
                StoreSettingServices.setNowProvider(() => fakeNow);

                // Segunda 20:00 (dia fechado) -> fechado para cliente, liberado para encomenda e admin
                const monStatus = await apiRequest('/store/status');
                assert.equal(monStatus.status, 200);
                assert.equal(monStatus.data.is_open, false);

                const monBlocked = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: { order_type: 'pickup', order_items: [{ menu_item_id: menuItem.id, quantity: 1 }] },
                });
                assert.equal(monBlocked.status, 403);
                assert.equal(monBlocked.data.code, 'RESTAURANT_CLOSED');

                const monPreorder = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_type: 'pickup',
                        is_preorder: true,
                        preorder_note: 'Terça às 12h',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    },
                });
                assert.equal(monPreorder.status, 201);
                tempOrderIds.push(monPreorder.data.id);

                // Terça 12:00 (1º turno 11:00-14:30) -> aberto
                fakeNow = new Date('2026-12-08T12:00:00.000-03:00');
                assert.equal((await apiRequest('/store/status')).data.is_open, true);
                const tueLunchOrder = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: { order_type: 'pickup', order_items: [{ menu_item_id: menuItem.id, quantity: 1 }] },
                });
                assert.equal(tueLunchOrder.status, 201);
                tempOrderIds.push(tueLunchOrder.data.id);

                // Terça 16:00 (intervalo entre turnos) -> fechado
                fakeNow = new Date('2026-12-08T16:00:00.000-03:00');
                assert.equal((await apiRequest('/store/status')).data.is_open, false);
                assert.equal(
                    (
                        await apiRequest('/pedidos/', {
                            method: 'POST',
                            token: userToken,
                            body: { order_type: 'pickup', order_items: [{ menu_item_id: menuItem.id, quantity: 1 }] },
                        })
                    ).status,
                    403
                );

                // Terça 18:30 -> aberto; Terça 22:30 -> fechado
                fakeNow = new Date('2026-12-08T18:30:00.000-03:00');
                assert.equal((await apiRequest('/store/status')).data.is_open, true);
                fakeNow = new Date('2026-12-08T22:30:00.000-03:00');
                assert.equal((await apiRequest('/store/status')).data.is_open, false);

                // Madrugada de Sábado 00:30 (turno de Sexta 18:30-01:00) -> aberto; 01:00 -> fechado
                fakeNow = new Date('2026-12-12T00:30:00.000-03:00');
                assert.equal((await apiRequest('/store/status')).data.is_open, true);
                fakeNow = new Date('2026-12-12T01:00:00.000-03:00');
                assert.equal((await apiRequest('/store/status')).data.is_open, false);

                // Sobrescrita manual na Terça 19:00 fechando loja -> mantém fechada às 19:30 e reabre sozinha Quarta 18:30
                fakeNow = new Date('2026-12-08T19:00:00.000-03:00');
                const overrideClose = await apiRequest('/store/status', {
                    method: 'PUT',
                    token: adminToken,
                    body: { is_open: false },
                });
                assert.equal(overrideClose.status, 200);
                assert.equal(overrideClose.data.manual_override_active, true);

                fakeNow = new Date('2026-12-08T19:30:00.000-03:00');
                const stillClosed = await apiRequest('/store/status');
                assert.equal(stillClosed.data.is_open, false);
                assert.equal(stillClosed.data.manual_override_active, true);

                fakeNow = new Date('2026-12-09T18:30:00.000-03:00');
                const wedAutoOpen = await apiRequest('/store/status');
                assert.equal(wedAutoOpen.data.is_open, true);
                assert.equal(wedAutoOpen.data.manual_override_active, false);
            } finally {
                StoreSettingServices.resetNowProvider();
                await apiRequest('/store/schedule', {
                    method: 'PUT',
                    token: adminToken,
                    body: {
                        auto_schedule_enabled: true,
                        business_hours: cloneDefaultBusinessHours(),
                    },
                }).catch(() => {});
                await apiRequest('/store/status', {
                    method: 'PUT',
                    token: adminToken,
                    body: { is_open: true, closed_message: null },
                }).catch(() => {});
                if (tempOrderIds.length > 0) {
                    await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
                }
                if (menuItem) {
                    await dataSource.Menu_item.destroy({ where: { id: menuItem.id } }).catch(() => {});
                }
            }
        });

        it('T-BE-11: POST /admin/customers/soft cria cliente silencioso imediato no PDV com ou sem endereço e bloqueia não-admin/duplicado', async () => {
            const tempCustomerIds = [];
            try {
                // Sem token -> 401; usuário comum -> 403
                assert.equal(
                    (await apiRequest('/admin/customers/soft', {
                        method: 'POST',
                        body: { name: 'Sem Auth', phone: '55992223344' },
                    })).status,
                    401
                );
                assert.equal(
                    (await apiRequest('/admin/customers/soft', {
                        method: 'POST',
                        token: userToken,
                        body: { name: 'User Comum', phone: '55992223344' },
                    })).status,
                    403
                );

                // Admin cria cliente soft com endereço completo (DDD 55) e sem senha/CPF
                const softWithAddr = await apiRequest('/admin/customers/soft', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        name: 'Carlos Soft PDV',
                        phone: '+55 (55) 99222-3344',
                        address: {
                            name: 'Casa',
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Rua dos Desenhos',
                            numero_casa: '45',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                            referencia: 'Portão preto',
                        },
                    },
                });
                assert.equal(softWithAddr.status, 201);
                assert.equal(softWithAddr.data.customer.phone, '55992223344');
                assert.equal(softWithAddr.data.customer.password, undefined);
                assert.equal(softWithAddr.data.customer.reset_code_hash, undefined);
                assert.equal(softWithAddr.data.addresses.length, 1);
                tempCustomerIds.push(softWithAddr.data.customer.id);

                const dbCust1 = await dataSource.Customer.findByPk(softWithAddr.data.customer.id);
                assert.equal(dbCust1.password, null);
                assert.equal(dbCust1.cpf, null);

                // Segundo cliente soft sem endereço (Retirada/Mesa)
                const softNoAddr = await apiRequest('/admin/customers/soft', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        name: 'Mariana Balcão',
                        phone: '27993334455',
                    },
                });
                assert.equal(softNoAddr.status, 201);
                assert.equal(softNoAddr.data.addresses.length, 0);
                tempCustomerIds.push(softNoAddr.data.customer.id);

                // Telefone duplicado -> 400 sem alterar registro existente
                const dupRes = await apiRequest('/admin/customers/soft', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        name: 'Tentativa Duplicada',
                        phone: '55992223344',
                    },
                });
                assert.equal(dupRes.status, 400);
                const checkName = await dataSource.Customer.findByPk(softWithAddr.data.customer.id);
                assert.equal(checkName.name, 'Carlos Soft PDV');
            } finally {
                if (tempCustomerIds.length > 0) {
                    await dataSource.Customer.destroy({ where: { id: tempCustomerIds } }).catch(() => {});
                }
            }
        });

        it('T-BE-12: Soft Account Prefill OTP (/auth/soft-account/check, /request-otp, /verify-otp) sem vazar PII e upgrade sem duplicar endereço', async () => {
            const { resetOtpCooldownStore } = require('../src/cfg/otpCooldown.js');
            const tempCustomerIds = [];
            const tempOrderIds = [];
            let menuItem = null;
            try {
                resetOtpCooldownStore();
                whatsappStubState.botReady = true;
                whatsappStubState.sentTexts.length = 0;

                menuItem = await dataSource.Menu_item.create({
                    name: `Item Soft Prefill ${Date.now()}`,
                    category: 'Combos Simples',
                    ingredients: 'Salmão, Cream cheese',
                    price: 50.0,
                    quantity: 20,
                    stock: 10,
                });

                // 1) Admin cria cliente soft com endereço + lança pedido PDV para ele
                const softRes = await apiRequest('/admin/customers/soft', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        name: 'Juliana Prefill PDV',
                        phone: '55994445566',
                        address: {
                            name: 'Trabalho',
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Av. Central PDV',
                            numero_casa: '88',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                            referencia: 'Loja 2',
                        },
                    },
                });
                assert.equal(softRes.status, 201);
                const softId = softRes.data.customer.id;
                tempCustomerIds.push(softId);

                const pdvOrder = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        customer_id: softId,
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        status: 'Confirmado',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    },
                });
                assert.equal(pdvOrder.status, 201);
                tempOrderIds.push(pdvOrder.data.id);

                // Conta ativa para garantir que check retorna false para conta comum
                const activeCust = await dataSource.Customer.create({
                    name: 'Conta Comum Check',
                    password: await EncryptPassword('SenhaComum123!'),
                    cpf: buildValidCpf(96),
                    address: 'Rua Ativa, 1',
                    phone: '27995556677',
                    role: 'user',
                });
                tempCustomerIds.push(activeCust.id);

                // 2) /auth/soft-account/check nunca vaza PII
                const checkUnknown = await apiRequest('/auth/soft-account/check', {
                    method: 'POST',
                    body: { phone: '27991112233' },
                });
                assert.equal(checkUnknown.status, 200);
                assert.deepEqual(Object.keys(checkUnknown.data), ['hasSoftAccount']);
                assert.equal(checkUnknown.data.hasSoftAccount, false);

                const checkActive = await apiRequest('/auth/soft-account/check', {
                    method: 'POST',
                    body: { phone: '27995556677' },
                });
                assert.equal(checkActive.status, 200);
                assert.deepEqual(Object.keys(checkActive.data), ['hasSoftAccount']);
                assert.equal(checkActive.data.hasSoftAccount, false);

                const checkSoft = await apiRequest('/auth/soft-account/check', {
                    method: 'POST',
                    body: { phone: '+55 (55) 99444-5566' },
                });
                assert.equal(checkSoft.status, 200);
                assert.deepEqual(Object.keys(checkSoft.data), ['hasSoftAccount']);
                assert.equal(checkSoft.data.hasSoftAccount, true);

                // 3) Bot offline -> 503 sem gravar hash
                whatsappStubState.botReady = false;
                const reqOffline = await apiRequest('/auth/soft-account/request-otp', {
                    method: 'POST',
                    body: { phone: '55994445566' },
                });
                assert.equal(reqOffline.status, 503);
                assert.equal((await dataSource.Customer.findByPk(softId)).reset_code_hash, null);

                // 4) Bot online -> 200 envia código + segunda tentativa imediata -> 429 cooldown
                whatsappStubState.botReady = true;
                const reqOk = await apiRequest('/auth/soft-account/request-otp', {
                    method: 'POST',
                    body: { phone: '55994445566' },
                });
                assert.equal(reqOk.status, 200);
                const msgEnviada = whatsappStubState.sentTexts.at(-1);
                const codeMatch = msgEnviada && msgEnviada.text.match(/(\d{6})/);
                assert.ok(codeMatch);
                const otpValido = codeMatch[1];

                const cooldownRes = await apiRequest('/auth/soft-account/request-otp', {
                    method: 'POST',
                    body: { phone: '55994445566' },
                });
                assert.equal(cooldownRes.status, 429);

                // 5) Código errado retorna 400 (e 5ª falha invalida), aqui testa 1 erro e depois válido
                const wrongCode = otpValido === '000000' ? '111111' : '000000';
                const badVerify = await apiRequest('/auth/soft-account/verify-otp', {
                    method: 'POST',
                    body: { phone: '55994445566', code: wrongCode },
                });
                assert.equal(badVerify.status, 400);
                assert.equal(badVerify.data.prefill, undefined);

                const okVerify = await apiRequest('/auth/soft-account/verify-otp', {
                    method: 'POST',
                    body: { phone: '55994445566', code: otpValido },
                });
                assert.equal(okVerify.status, 200);
                assert.equal(okVerify.data.prefill.name, 'Juliana Prefill PDV');
                assert.equal(okVerify.data.prefill.phone, '55994445566');
                assert.equal(okVerify.data.prefill.address.rua, 'Av. Central PDV');
                assert.equal(okVerify.data.prefill.cpf, undefined);
                assert.equal(okVerify.data.prefill.password, undefined);

                // 6) Cliente completa cadastro em POST /register usando mesmo endereço -> promove sem duplicar endereço
                const cpfUpgrade = buildValidCpf(97);
                const regRes = await apiRequest('/register', {
                    method: 'POST',
                    body: {
                        name: okVerify.data.prefill.name,
                        phone: okVerify.data.prefill.phone,
                        cpf: cpfUpgrade,
                        password: 'SenhaAtivadaSoft123!',
                        repeatPassword: 'SenhaAtivadaSoft123!',
                        address: {
                            CEP: okVerify.data.prefill.address.CEP,
                            estado: okVerify.data.prefill.address.estado,
                            rua: okVerify.data.prefill.address.rua,
                            numero_casa: okVerify.data.prefill.address.numero_casa,
                            bairro: okVerify.data.prefill.address.bairro,
                            cidade: okVerify.data.prefill.address.cidade,
                            referencia: okVerify.data.prefill.address.referencia,
                        },
                    },
                });
                assert.equal(regRes.status, 201);
                assert.equal(regRes.data.user.id, softId);

                const addrsCount = await dataSource.Address.count({ where: { customer_id: softId } });
                assert.equal(addrsCount, 1, 'Upgrade com endereço idêntico não deve duplicar endereço existente');

                const ordersCount = await dataSource.Order.count({ where: { customer_id: softId } });
                assert.equal(ordersCount, 1);

                // 7) Limite de 5 tentativas no verify-otp
                resetOtpCooldownStore();
                const soft2 = await dataSource.Customer.create({
                    name: 'Teste Tentativas Soft',
                    password: null,
                    cpf: null,
                    phone: '55994449988',
                    role: 'user',
                });
                tempCustomerIds.push(soft2.id);
                await apiRequest('/auth/soft-account/request-otp', {
                    method: 'POST',
                    body: { phone: '55994449988' },
                });
                const code2 = whatsappStubState.sentTexts.at(-1).text.match(/(\d{6})/)[1];
                const bad2 = code2 === '000000' ? '222222' : '000000';
                for (let t = 0; t < 5; t += 1) {
                    const failAttempt = await apiRequest('/auth/soft-account/verify-otp', {
                        method: 'POST',
                        body: { phone: '55994449988', code: bad2 },
                    });
                    assert.equal(failAttempt.status, 400);
                }
                const afterLock = await apiRequest('/auth/soft-account/verify-otp', {
                    method: 'POST',
                    body: { phone: '55994449988', code: code2 },
                });
                assert.equal(afterLock.status, 400);
            } finally {
                whatsappStubState.botReady = true;
                resetOtpCooldownStore();
                if (tempOrderIds.length > 0) {
                    await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
                }
                if (menuItem) {
                    await dataSource.Menu_item.destroy({ where: { id: menuItem.id } }).catch(() => {});
                }
                if (tempCustomerIds.length > 0) {
                    await dataSource.Customer.destroy({ where: { id: tempCustomerIds } }).catch(() => {});
                }
            }
        });

        it('T-BE-13: criação multi-item com order_items.notes individuais e edição multi-item em PUT /pedidos/:id com delta atômico de estoque e recálculo de total', async () => {
            const tempOrderIds = [];
            let combo = null;
            let yakisoba = null;
            try {
                combo = await dataSource.Menu_item.create({
                    name: `Combo MultiNotas ${Date.now()}`,
                    category: 'Combos Classic',
                    ingredients: 'Salmão, Cream cheese, Cebolinha',
                    price: 60.0,
                    quantity: 20,
                    stock: 10,
                });
                yakisoba = await dataSource.Menu_item.create({
                    name: `Yakisoba MultiNotas ${Date.now()}`,
                    category: 'Yakisoba',
                    ingredients: 'Macarrão, Carne, Legumes',
                    price: 35.0,
                    quantity: 1,
                    stock: 8,
                });

                // 1) Cria pedido com 3 linhas em order_items (mesmo prato com obs diferentes + 3º prato)
                const createRes = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        customer_id: customerId,
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        status: 'Confirmado',
                        order_items: [
                            { menu_item_id: combo.id, quantity: 1, notes: 'Sem cebolinha, Hashi adaptador' },
                            { menu_item_id: combo.id, quantity: 1, notes: 'Sem cream cheese' },
                            { menu_item_id: yakisoba.id, quantity: 1, notes: 'Molhos separados' },
                        ],
                    },
                });
                assert.equal(createRes.status, 201);
                tempOrderIds.push(createRes.data.id);
                assert.equal(Number(createRes.data.total_amount), 155.0);
                assert.equal(createRes.data.order_items.length, 3);
                assert.equal(createRes.data.order_items[0].notes, 'Sem cebolinha, Hashi adaptador');
                assert.equal(createRes.data.order_items[1].notes, 'Sem cream cheese');
                assert.equal(createRes.data.order_items[2].notes, 'Molhos separados');

                // Estoque abatido corretamente (combo: 10 - 2 = 8; yakisoba: 8 - 1 = 7)
                assert.equal((await dataSource.Menu_item.findByPk(combo.id)).stock, 8);
                assert.equal((await dataSource.Menu_item.findByPk(yakisoba.id)).stock, 7);

                // GET /pedidos/:id mantém os 3 itens e suas observações
                const getRes = await apiRequest(`/pedidos/${createRes.data.id}`, {
                    method: 'GET',
                    token: adminToken,
                });
                assert.equal(getRes.status, 200);
                assert.equal(getRes.data.order_items.length, 3);
                assert.equal(getRes.data.order_items[1].notes, 'Sem cream cheese');

                // Usuário comum não pode editar itens -> 403
                const forbiddenPut = await apiRequest(`/pedidos/${createRes.data.id}`, {
                    method: 'PUT',
                    token: userToken,
                    body: {
                        order_items: [{ menu_item_id: combo.id, quantity: 1 }],
                    },
                });
                assert.equal(forbiddenPut.status, 403);

                // 2) Admin edita pedido substituindo por 1x combo (com nova nota) + 2x yakisoba -> restaura 1 combo e consome +1 yakisoba
                const updateRes = await apiRequest(`/pedidos/${createRes.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: {
                        order_items: [
                            { menu_item_id: combo.id, quantity: 1, notes: 'Sem salmão extra' },
                            { menu_item_id: yakisoba.id, quantity: 2, notes: 'Bem passado' },
                        ],
                    },
                });
                assert.equal(updateRes.status, 200);
                assert.equal(Number(updateRes.data.total_amount), 130.0);
                assert.equal(updateRes.data.order_items.length, 2);
                assert.equal(updateRes.data.order_items[0].notes, 'Sem salmão extra');
                assert.equal(updateRes.data.order_items[1].notes, 'Bem passado');

                assert.equal((await dataSource.Menu_item.findByPk(combo.id)).stock, 9);
                assert.equal((await dataSource.Menu_item.findByPk(yakisoba.id)).stock, 6);

                // 3) Tentativa de edição excedendo estoque -> 400 sem alterar pedido/estoque
                const overStockRes = await apiRequest(`/pedidos/${createRes.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: {
                        order_items: [{ menu_item_id: combo.id, quantity: 50 }],
                    },
                });
                assert.equal(overStockRes.status, 400);
                assert.equal((await dataSource.Menu_item.findByPk(combo.id)).stock, 9);
            } finally {
                if (tempOrderIds.length > 0) {
                    await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
                }
                if (combo) await dataSource.Menu_item.destroy({ where: { id: combo.id } }).catch(() => {});
                if (yakisoba) await dataSource.Menu_item.destroy({ where: { id: yakisoba.id } }).catch(() => {});
            }
        });
    });

    describe('Mesas, QR Code Público, Telefone Opcional no PDV e Controle de Caixa MySQL', () => {
        it('deve configurar quantidade de mesas, gerar SVG QR local, validar token e permitir múltiplos pedidos públicos na mesa só com nome', async () => {
            const tempOrderIds = [];
            const tempCustomerIds = [];
            let prato = null;
            const StoreSettingServices = require('../src/services/StoreSettingServices.js');
            const storeSvc = new StoreSettingServices();

            try {
                prato = await dataSource.Menu_item.create({
                    name: 'Temaki Teste QR Mesa',
                    category: 'Temaki',
                    price: 29.5,
                    quantity: 1,
                    stock: 20,
                });

                // Usuário comum não pode configurar mesas -> 403
                const forbiddenTables = await apiRequest('/store/tables', {
                    method: 'PUT',
                    token: userToken,
                    body: { table_count: 8 },
                });
                assert.equal(forbiddenTables.status, 403);

                // Admin configura 8 mesas (rejeitando 0 e 201)
                const badZero = await apiRequest('/store/tables', {
                    method: 'PUT',
                    token: adminToken,
                    body: { table_count: 0 },
                });
                assert.equal(badZero.status, 400);

                const okTables = await apiRequest('/store/tables', {
                    method: 'PUT',
                    token: adminToken,
                    body: { table_count: 8 },
                });
                assert.equal(okTables.status, 200);
                assert.equal(okTables.data.table_count, 8);
                assert.equal(okTables.data.tables.length, 8);

                const mesa3 = okTables.data.tables.find((t) => t.table_number === 3);
                assert.ok(mesa3 && mesa3.token && mesa3.token.length >= 8);

                // SVG QR Code gerado localmente pelo backend
                const qrRes = await fetch(`${baseUrl}/store/tables/3/qr`, {
                    headers: { Authorization: `Bearer ${adminToken}` },
                });
                assert.equal(qrRes.status, 200);
                assert.ok((qrRes.headers.get('content-type') || '').includes('image/svg+xml'));
                const svgBody = await qrRes.text();
                assert.ok(svgBody.includes('<svg') && svgBody.includes('<rect'));

                // Validação pública de mesa e token
                const pubOk = await apiRequest(`/public/mesa/3?token=${encodeURIComponent(mesa3.token)}`);
                assert.equal(pubOk.status, 200);
                assert.equal(pubOk.data.table_number, 3);
                assert.equal(pubOk.data.restaurant_open, true);

                const pubBadTok = await apiRequest('/public/mesa/3?token=invalido123');
                assert.equal(pubBadTok.status, 403);

                const pubOutRange = await apiRequest(`/public/mesa/99?token=${encodeURIComponent(mesa3.token)}`);
                assert.equal(pubOutRange.status, 404);

                // Pedido público na Mesa 3 (sem token JWT, sem telefone, apenas nome)
                const ord1 = await apiRequest('/pedidos/mesa', {
                    method: 'POST',
                    body: {
                        table_number: 3,
                        table_token: mesa3.token,
                        customer_name: 'João Mesa',
                        order_items: [{ menu_item_id: prato.id, quantity: 1 }],
                        notes: 'Sem cebolinha',
                    },
                });
                assert.equal(ord1.status, 201);
                tempOrderIds.push(ord1.data.id);
                tempCustomerIds.push(ord1.data.customer_id);
                assert.equal(ord1.data.order_type, 'dine_in');
                assert.equal(ord1.data.table_number, '3');
                assert.equal(ord1.data.paid, false);
                assert.equal(ord1.data.status, 'Em preparo');
                assert.equal(ord1.data.whatsapp_status, 'skipped');
                assert.equal(Number(ord1.data.total_amount), 29.5);

                const cust1 = await dataSource.Customer.findByPk(ord1.data.customer_id);
                assert.equal(cust1.phone, null);
                assert.equal(cust1.name, 'João Mesa');

                // 2ª rodada na mesma Mesa 3 gera segundo pedido separado
                const ord2 = await apiRequest('/pedidos/mesa', {
                    method: 'POST',
                    body: {
                        table_number: 3,
                        table_token: mesa3.token,
                        customer_name: 'João Mesa',
                        order_items: [{ menu_item_id: prato.id, quantity: 2 }],
                    },
                });
                assert.equal(ord2.status, 201);
                tempOrderIds.push(ord2.data.id);
                if (ord2.data.customer_id !== ord1.data.customer_id) tempCustomerIds.push(ord2.data.customer_id);
                assert.notEqual(ord2.data.id, ord1.data.id);
                assert.equal(ord2.data.table_number, '3');
                assert.equal(ord2.data.paid, false);

                // Regenerar token invalida token antigo imediatamente
                const regenRes = await apiRequest('/store/tables/3/regenerate-token', {
                    method: 'POST',
                    token: adminToken,
                });
                assert.equal(regenRes.status, 200);
                assert.notEqual(regenRes.data.token, mesa3.token);

                const rejectedOldToken = await apiRequest('/pedidos/mesa', {
                    method: 'POST',
                    body: {
                        table_number: 3,
                        table_token: mesa3.token,
                        customer_name: 'Invasor',
                        order_items: [{ menu_item_id: prato.id, quantity: 1 }],
                    },
                });
                assert.equal(rejectedOldToken.status, 403);

                // Loja fechada bloqueia pedido público na mesa (403 RESTAURANT_CLOSED)
                await storeSvc.updateStoreStatus({ is_open: false });
                const closedRes = await apiRequest('/pedidos/mesa', {
                    method: 'POST',
                    body: {
                        table_number: 3,
                        table_token: regenRes.data.token,
                        customer_name: 'João Tarde',
                        order_items: [{ menu_item_id: prato.id, quantity: 1 }],
                    },
                });
                assert.equal(closedRes.status, 403);
            } finally {
                await storeSvc.updateStoreStatus({ is_open: true, closed_message: null }).catch(() => {});
                await storeSvc.updateTablesConfig({ table_count: 10 }).catch(() => {});
                if (tempOrderIds.length > 0) {
                    await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
                }
                if (tempCustomerIds.length > 0) {
                    await dataSource.Customer.destroy({ where: { id: tempCustomerIds } }).catch(() => {});
                }
                if (prato) {
                    await dataSource.Menu_item.destroy({ where: { id: prato.id } }).catch(() => {});
                }
            }
        });

        it('deve aceitar cliente PDV apenas com Nome (telefone opcional sem colisão UNIQUE), controlar Caixa aberto/fechado e fechar Mesa agrupada', async () => {
            const tempOrderIds = [];
            const tempCustomerIds = [];
            const tempCashIds = [];
            let combo = null;

            try {
                combo = await dataSource.Menu_item.create({
                    name: 'Combo Caixa PDV Teste',
                    category: 'Combos Individuais',
                    price: 50.0,
                    quantity: 12,
                    stock: 30,
                });

                // 1) Telefone opcional no PDV: dois clientes criados só com nome (phone: null)
                const softA = await apiRequest('/admin/customers/soft', {
                    method: 'POST',
                    token: adminToken,
                    body: { name: 'Balcão Sem Fone A' },
                });
                assert.equal(softA.status, 201);
                tempCustomerIds.push(softA.data.customer.id);
                assert.equal(softA.data.customer.phone, null);

                const softB = await apiRequest('/admin/customers/soft', {
                    method: 'POST',
                    token: adminToken,
                    body: { name: 'Balcão Sem Fone B' },
                });
                assert.equal(softB.status, 201);
                tempCustomerIds.push(softB.data.customer.id);
                assert.equal(softB.data.customer.phone, null);

                // 2) Pedido em mesa sem pagamento em aberto
                const tablesRes = await apiRequest('/store/tables', { method: 'GET', token: adminToken });
                const mesa5Token = tablesRes.data.tables.find((t) => t.table_number === 5).token;
                const ordMesaA = await apiRequest('/pedidos/mesa', {
                    method: 'POST',
                    body: {
                        table_number: 5,
                        table_token: mesa5Token,
                        customer_name: 'Maria Mesa 5',
                        order_items: [{ menu_item_id: combo.id, quantity: 1 }],
                    },
                });
                assert.equal(ordMesaA.status, 201);
                tempOrderIds.push(ordMesaA.data.id);
                tempCustomerIds.push(ordMesaA.data.customer_id);

                // Garante estado inicial sem caixa aberto
                const curBefore = await apiRequest('/cash-register/current', { method: 'GET', token: adminToken });
                if (curBefore.data && curBefore.data.cashRegister) {
                    await apiRequest('/cash-register/close', { method: 'POST', token: adminToken, body: {} });
                }

                // Tentar fechar mesa ou pagar PDV com caixa fechado -> 409
                const blockedCloseTable = await apiRequest('/pedidos/mesa/5/fechar', {
                    method: 'POST',
                    token: adminToken,
                    body: { payment_method: 'Dinheiro' },
                });
                assert.equal(blockedCloseTable.status, 409);

                const blockedPdvPay = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        require_open_cash_register: true,
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        status: 'Confirmado',
                        customer: { name: 'Cliente Balcão Caixa Fechado' },
                        order_items: [{ menu_item_id: combo.id, quantity: 1 }],
                    },
                });
                assert.equal(blockedPdvPay.status, 409);

                // 3) Abre caixa com R$ 98,20
                const openRes = await apiRequest('/cash-register/open', {
                    method: 'POST',
                    token: adminToken,
                    body: { initial_balance: 98.2, notes: 'Abertura teste caixa' },
                });
                assert.equal(openRes.status, 201);
                tempCashIds.push(openRes.data.cashRegister.id);
                assert.equal(openRes.data.cashRegister.status, 'open');
                assert.equal(Number(openRes.data.summary.cash_balance), 98.2);
                assert.equal(Number(openRes.data.summary.total_balance), 98.2);

                // Pedido PDV pago em Dinheiro (R$ 50) + cliente sem telefone -> entra no Caixa e skipped WhatsApp
                const pdvPaidCash = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        origin: 'pdv',
                        require_open_cash_register: true,
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        status: 'Confirmado',
                        paid: true,
                        customer: { name: 'Cliente Sem Fone Pagou' },
                        order_items: [{ menu_item_id: combo.id, quantity: 1 }],
                    },
                });
                assert.equal(pdvPaidCash.status, 201);
                tempOrderIds.push(pdvPaidCash.data.id);
                tempCustomerIds.push(pdvPaidCash.data.customer_id);
                assert.equal(pdvPaidCash.data.whatsapp_status, 'skipped');
                assert.equal(pdvPaidCash.data.paid, true);

                // Fecha Mesa 5 em Pix (R$ 50)
                const closeMesa5 = await apiRequest('/pedidos/mesa/5/fechar', {
                    method: 'POST',
                    token: adminToken,
                    body: { payment_method: 'Pix' },
                });
                assert.equal(closeMesa5.status, 200);
                assert.equal(closeMesa5.data.closed_count, 1);

                // Suprimento +20 Dinheiro e Sangria -15 Dinheiro
                const supRes = await apiRequest('/cash-register/movements', {
                    method: 'POST',
                    token: adminToken,
                    body: { direction: 'in', amount: 20, description: 'Troco extra', payment_method: 'Dinheiro' },
                });
                assert.equal(supRes.status, 201);
                const sangriaRes = await apiRequest('/cash-register/movements', {
                    method: 'POST',
                    token: adminToken,
                    body: { direction: 'out', amount: 15, description: 'Pagamento gelo', payment_method: 'Dinheiro' },
                });
                assert.equal(sangriaRes.status, 201);

                // Saldos: Somente Dinheiro = 98.20 + 50 + 20 - 15 = 153.20; TUDO = 153.20 + 50 (Pix) = 203.20
                const curRes = await apiRequest('/cash-register/current', { method: 'GET', token: adminToken });
                assert.equal(curRes.status, 200);
                assert.equal(Number(curRes.data.summary.cash_balance), 153.2);
                assert.equal(Number(curRes.data.summary.total_balance), 203.2);

                // Exclui suprimento manual -> Somente Dinheiro volta para 133.20
                const delMovRes = await apiRequest(`/cash-register/movements/${supRes.data.movement.id}`, {
                    method: 'DELETE',
                    token: adminToken,
                });
                assert.equal(delMovRes.status, 200);
                assert.equal(Number(delMovRes.data.summary.cash_balance), 133.2);

                // Cancela pedido pdvPaidCash -> estorno no caixa -> Somente Dinheiro volta para 83.20
                const cancelRes = await apiRequest(`/pedidos/${pdvPaidCash.data.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { status: 'Cancelado' },
                });
                assert.equal(cancelRes.status, 200);
                const curAfterCancel = await apiRequest('/cash-register/current', { method: 'GET', token: adminToken });
                assert.equal(Number(curAfterCancel.data.summary.cash_balance), 83.2);
                assert.equal(Number(curAfterCancel.data.summary.total_balance), 133.2);

                // Fecha caixa e valida histórico
                const closeCashRes = await apiRequest('/cash-register/close', {
                    method: 'POST',
                    token: adminToken,
                    body: {},
                });
                assert.equal(closeCashRes.status, 200);
                assert.equal(closeCashRes.data.cashRegister.status, 'closed');

                const histRes = await apiRequest('/cash-register/history', { method: 'GET', token: adminToken });
                assert.equal(histRes.status, 200);
                assert.ok(histRes.data.data.some((r) => r.id === openRes.data.cashRegister.id));
            } finally {
                if (tempOrderIds.length > 0) {
                    await dataSource.Order.destroy({ where: { id: tempOrderIds } }).catch(() => {});
                }
                if (tempCashIds.length > 0) {
                    await dataSource.Cash_register.destroy({ where: { id: tempCashIds } }).catch(() => {});
                }
                if (tempCustomerIds.length > 0) {
                    await dataSource.Customer.destroy({ where: { id: tempCustomerIds } }).catch(() => {});
                }
                if (combo) {
                    await dataSource.Menu_item.destroy({ where: { id: combo.id } }).catch(() => {});
                }
            }
        });

        it('CRUD /catalog-options (big_hot_jelly) exclusivo admin e pedido POST /pedidos/ com Big Hot', async () => {
            const ts = Date.now();
            let createdOptionId = null;
            let tempBigHot = null;
            let createdOrderId = null;

            try {
                // 1) GET público ?type=big_hot_jelly lista opções sem exigir login
                const listInit = await apiRequest('/catalog-options/?type=big_hot_jelly');
                assert.equal(listInit.status, 200);
                assert.ok(Array.isArray(listInit.data));
                const seededNames = listInit.data.map((o) => o.name);
                assert.ok(seededNames.includes('Geleia de morango'));
                assert.ok(seededNames.includes('Geleia de pimenta'));
                assert.ok(seededNames.includes('Geleia de menta com hortelã'));

                // 2) Usuário comum não pode criar opção big_hot_jelly (403)
                const forbiddenCreate = await apiRequest('/catalog-options/', {
                    method: 'POST',
                    token: userToken,
                    body: { type: 'big_hot_jelly', name: 'Geleia proibida', price: 0 },
                });
                assert.equal(forbiddenCreate.status, 403);

                // 3) Admin cria nova geleia, edita nome/preço e pausa/reativa
                const createOpt = await apiRequest('/catalog-options/', {
                    method: 'POST',
                    token: adminToken,
                    body: { type: 'big_hot_jelly', name: `Geleia Abacaxi ${ts}`, price: 0, sort_order: 9 },
                });
                assert.equal(createOpt.status, 201);
                createdOptionId = createOpt.data.id;
                assert.equal(createOpt.data.type, 'big_hot_jelly');
                assert.equal(Number(createOpt.data.price), 0);

                const updateOpt = await apiRequest(`/catalog-options/${createdOptionId}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { name: `Geleia Abacaxi Especial ${ts}`, price: 2.0 },
                });
                assert.equal(updateOpt.status, 200);
                assert.equal(Number(updateOpt.data.price), 2.0);

                const pauseOpt = await apiRequest(`/catalog-options/${createdOptionId}/toggle`, {
                    method: 'PATCH',
                    token: adminToken,
                    body: { is_active: false },
                });
                assert.equal(pauseOpt.status, 200);
                assert.equal(pauseOpt.data.option.is_active, false);

                // 4) Garante um item Big Hot para teste de pedido real no MySQL
                tempBigHot = await dataSource.Menu_item.create({
                    name: `Big Hot Teste ${ts}`,
                    category: 'Temaki',
                    ingredients: 'Alga nori, arroz, salmão, cream cheese',
                    price: 47.0,
                    description: 'Big Hot temporário de teste HTTP',
                    quantity: 1,
                    stock: 20,
                });

                // Sem escolha de geleia -> 400
                const missingJelly = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        order_items: [{ menu_item_id: tempBigHot.id, quantity: 1 }],
                    },
                });
                assert.equal(missingJelly.status, 400);

                // Geleia pausada -> 400
                const pausedJellyOrder = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        order_items: [
                            {
                                menu_item_id: tempBigHot.id,
                                quantity: 1,
                                customizations: [
                                    { customization_type: 'big_hot_jelly', option_id: createdOptionId },
                                ],
                            },
                        ],
                    },
                });
                assert.equal(pausedJellyOrder.status, 400);

                // Reativa a geleia e cria pedido com ela (+R$ 2,00 -> total R$ 49,00)
                const resumeOpt = await apiRequest(`/catalog-options/${createdOptionId}/toggle`, {
                    method: 'PATCH',
                    token: adminToken,
                    body: { is_active: true },
                });
                assert.equal(resumeOpt.status, 200);

                const validOrder = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: {
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        order_items: [
                            {
                                menu_item_id: tempBigHot.id,
                                quantity: 1,
                                customizations: [
                                    { customization_type: 'big_hot_jelly', option_id: createdOptionId },
                                ],
                            },
                        ],
                    },
                });
                assert.equal(validOrder.status, 201);
                createdOrderId = validOrder.data.id;
                assert.equal(Number(validOrder.data.total_amount), 49.0);

                // 5) Admin remove a geleia criada preservando o pedido
                const deleteOpt = await apiRequest(`/catalog-options/${createdOptionId}`, {
                    method: 'DELETE',
                    token: adminToken,
                });
                assert.equal(deleteOpt.status, 200);
                createdOptionId = null;
            } finally {
                if (createdOrderId) {
                    await dataSource.Order.destroy({ where: { id: createdOrderId } }).catch(() => {});
                }
                if (tempBigHot) {
                    await dataSource.Menu_item.destroy({ where: { id: tempBigHot.id } }).catch(() => {});
                }
                if (createdOptionId) {
                    await dataSource.Catalog_option.destroy({ where: { id: createdOptionId } }).catch(() => {});
                }
            }
        });
    });
});
