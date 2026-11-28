const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const EventEmitter = require('node:events');
const Module = require('node:module');

const dataSource = require('../src/models');
const CustomerServices = require('../src/services/CustomerServices.js');
const OrderServices = require('../src/services/OrderServices.js');
const { EncryptPassword } = require('../src/cfg/bcryptHash.js');
const BaseError = require('../src/errors/BaseError.js');
const NotFound = require('../src/errors/NotFound.js');
const RequisicaoIncorreta = require('../src/errors/RequisicaoIncorreta.js');

const rootDir = path.resolve(__dirname, '..');

const mockState = {
    getNumberIdCalls: [],
    sendMessageCalls: [],
    numberExists: true,
};

// Isola puppeteer e whatsapp-web.js antes de carregar whatsappWeb.js
const origLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'puppeteer') {
        return {
            connect: async () => {
                throw new Error('Mock: não anexar ao navegador real em testes de regressão');
            },
        };
    }

    if (request === 'whatsapp-web.js') {
        class MockLocalAuth {
            constructor(opts = {}) {
                this.clientId = opts.clientId;
                this.dataPath = path.resolve(opts.dataPath || './.wwebjs_auth/');
            }
        }

        class MockClient extends EventEmitter {
            constructor(options = {}) {
                super();
                this.options = options;
                this.authStrategy = options.authStrategy;
                this.info = null;
                this.pupPage = null;
                this.pupBrowser = null;
            }

            async initialize() {
                this.info = { wid: { _serialized: '5527999999999@c.us' } };
                this.pupPage = {};
                this.emit('ready');
            }

            async destroy() {
                this.info = null;
                this.pupPage = null;
            }

            async getNumberId(digits) {
                mockState.getNumberIdCalls.push(digits);
                if (!mockState.numberExists) return null;
                return { _serialized: '2310776348749@lid' };
            }

            async sendMessage(chatId, text, options = {}) {
                mockState.sendMessageCalls.push({ chatId, text, options });
                return { id: { _serialized: `reg-msg-${mockState.sendMessageCalls.length}` }, body: text };
            }
        }

        return { Client: MockClient, LocalAuth: MockLocalAuth };
    }

    return origLoad.apply(this, arguments);
};

const {
    bot,
    sendCustomerOrder,
    sendRandomCustomerOrder,
    dispatchOrderForDelivery,
    sendTextMessage,
    waitUntilBotReady,
    disconnectBot,
} = require('../src/cfg/whatsappWeb.js');

describe('Suíte de Não-Regressão — Estado Atual e Bugs Corrigidos', () => {
    function buildValidCpf(offset = 0) {
        const num = 500000000 + ((Date.now() + offset * 197 + Math.floor(Math.random() * 50)) % 400000000);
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
    const tempCustomerCpf = buildValidCpf(1);
    const otherUserCpf = buildValidCpf(2);
    const unknownCpf = buildValidCpf(3);
    const customerServices = new CustomerServices();
    const orderServices = new OrderServices();

    let tempCustomerId;
    let tempMenuItemId;
    let tempOrder1Id;
    let tempOrder2Id;

    before(async () => {
        await dataSource.sequelize.authenticate();
        await waitUntilBotReady(5000);

        const hashedPw = await EncryptPassword('Regressao123!');
        const customer = await dataSource.Customer.create({
            name: 'Cliente Regressão',
            password: hashedPw,
            email: `reg.${uniqueSuffix}@shima.test`,
            cpf: tempCustomerCpf,
            address: 'Rua da Regressão, 10 - Centro',
            phone: '27988460599',
            role: 'user',
        });
        tempCustomerId = customer.id;

        const menuItem = await dataSource.Menu_item.create({
            name: `Combinado Regressão ${uniqueSuffix}`,
            category: 'Combinados',
            ingredients: 'Salmão fresco',
            price: 49.9,
            description: 'Item temporário de não-regressão',
            quantity: 10,
            stock: 20,
        });
        tempMenuItemId = menuItem.id;

        const order1 = await dataSource.Order.create({
            customer_id: tempCustomerId,
            order_date: new Date('2026-11-25T18:00:00Z'),
            order_items_id: tempMenuItemId,
            total_amount: 49.9,
            status: 'Em preparo',
        });
        const order2 = await dataSource.Order.create({
            customer_id: tempCustomerId,
            order_date: new Date('2026-11-25T18:05:00Z'),
            order_items_id: tempMenuItemId,
            total_amount: 99.8,
            status: 'Em preparo',
        });
        tempOrder1Id = order1.id;
        tempOrder2Id = order2.id;
    });

    beforeEach(() => {
        mockState.getNumberIdCalls.length = 0;
        mockState.sendMessageCalls.length = 0;
        mockState.numberExists = true;
        bot.info = { wid: { _serialized: '5527999999999@c.us' } };
        bot.pupPage = {};
    });

    after(async () => {
        const orderIds = [tempOrder1Id, tempOrder2Id].filter(Boolean);
        if (orderIds.length > 0) {
            await dataSource.Order.destroy({ where: { id: orderIds } });
        }
        if (tempMenuItemId) {
            await dataSource.Menu_item.destroy({ where: { id: tempMenuItemId } });
        }
        if (tempCustomerId) {
            await dataSource.Customer.destroy({ where: { id: tempCustomerId } });
        }
        await disconnectBot().catch(() => {});
        await dataSource.sequelize.close();
    });

    it('REG-001: whatsapp-web.js deve usar fork github:wwebjs/whatsapp-web.js com WAWebBackendEventBus (correção /login/)', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
        assert.equal(pkg.dependencies['whatsapp-web.js'], 'github:wwebjs/whatsapp-web.js');
        assert.equal(pkg.allowScripts['whatsapp-web.js@1.34.8'], false);

        const clientPath = path.join(rootDir, 'node_modules/whatsapp-web.js/src/Client.js');
        const clientSource = fs.readFileSync(clientPath, 'utf8');
        assert.ok(
            clientSource.includes('WAWebBackendEventBus'),
            'Client.js deve conter suporte a WAWebBackendEventBus para evitar timeout em /login/'
        );
    });

    it('REG-002: sessão/cache fora de src/, .gitignore atualizado e userAgent sem HeadlessChrome', () => {
        const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
        assert.ok(gitignore.includes('.env'));
        assert.ok(gitignore.includes('.wwebjs_auth/'));
        assert.ok(gitignore.includes('.wwebjs_cache/'));

        assert.equal(
            fs.existsSync(path.join(rootDir, 'src/cfg/session-shima')),
            false,
            'src/cfg/session-shima não deve existir dentro de src/'
        );

        assert.equal(typeof bot.options.userAgent, 'string');
        assert.ok(bot.options.userAgent.length > 0);
        assert.ok(!bot.options.userAgent.includes('HeadlessChrome'));
        assert.ok(!bot.options.userAgent.includes('Chrome/101'));

        assert.equal(bot.authStrategy.clientId, 'shima');
        assert.equal(bot.authStrategy.dataPath, path.join(rootDir, '.wwebjs_auth'));
    });

    it('REG-003: eventos message e message_create devem responder auto-mensagem sem duplicata nem loop', async () => {
        const replies = [];
        const makeMsg = (overrides) => ({
            fromMe: false,
            isStatus: false,
            from: '5527988460599@c.us',
            to: '5527999999999@c.us',
            body: '!ping',
            reply: async (text, chatId, options) => {
                replies.push({ text, chatId, options });
            },
            ...overrides,
        });

        const incoming = makeMsg({ fromMe: false, body: '!ping' });
        bot.emit('message_create', incoming);
        bot.emit('message', incoming);

        const selfMsg = makeMsg({ fromMe: true, body: 'teste' });
        bot.emit('message_create', selfMsg);

        bot.emit('message', makeMsg({ from: 'status@broadcast', body: '!ping' }));
        bot.emit(
            'message_create',
            makeMsg({ fromMe: true, body: '🍣 Olá! Bot do Shimã Sushi online e funcionando!' })
        );
        bot.emit(
            'message_create',
            makeMsg({ fromMe: true, body: '🍣 *Shimã Sushi — Confirmação de Pedido*\n#1' })
        );
        bot.emit(
            'message_create',
            makeMsg({ fromMe: true, body: '🛵 *Shimã Sushi — Pedido Saiu para Entrega!*\n#1' })
        );

        await new Promise((resolve) => setTimeout(resolve, 40));

        assert.equal(replies.length, 2);
        assert.deepEqual(replies[0].options, {});
        assert.deepEqual(replies[1].options, { sendSeen: false });
    });

    it('REG-004: normalização de DDI 55 e preservação de JID @lid em números brasileiros', async () => {
        const res = await sendTextMessage('27988460599', 'Mensagem regressão @lid');
        assert.deepEqual(mockState.getNumberIdCalls, ['5527988460599']);
        assert.equal(res.chatId, '2310776348749@lid');
        assert.equal(mockState.sendMessageCalls.length, 1);
        assert.deepEqual(mockState.sendMessageCalls[0].options, { sendSeen: false });
    });

    it('REG-005: sincronia do campo orders.status entre model Order, tabela MySQL e SequelizeMeta', async () => {
        const statusAttr = dataSource.Order.rawAttributes.status;
        assert.ok(statusAttr, 'Model Order deve declarar o atributo status');
        assert.equal(statusAttr.allowNull, false);
        assert.equal(statusAttr.defaultValue, 'Em preparo');

        const [cols] = await dataSource.sequelize.query("SHOW COLUMNS FROM orders LIKE 'status'");
        assert.equal(cols.length, 1);
        assert.equal(cols[0].Default, 'Em preparo');

        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261125150500-add-status-to-orders.js'"
        );
        assert.equal(migrations.length, 1);
    });

    it('REG-006: sendRandomCustomerOrder deve sortear IDs reais existentes e usar o item real do banco', async () => {
        const ids = await orderServices.getAllOrderIds();
        assert.ok(ids.includes(tempOrder1Id));
        assert.ok(ids.includes(tempOrder2Id));
        for (let i = 1; i < ids.length; i++) {
            assert.ok(ids[i] > ids[i - 1], 'getAllOrderIds deve retornar IDs em ordem crescente');
        }

        const directRes = await sendCustomerOrder(tempOrder1Id);
        assert.ok(directRes.message.includes(`Combinado Regressão ${uniqueSuffix}`));

        const randomRes = await sendRandomCustomerOrder('27988460599');
        const pickedOrder = await orderServices.getOrderWithDetailsById(randomRes.orderId);
        assert.ok(pickedOrder, 'Pedido sorteado deve existir no banco');
        if (pickedOrder.Menu_item) {
            assert.ok(randomRes.message.includes(pickedOrder.Menu_item.name));
        }
    });

    it('REG-007: liberação pelo Admin exige role admin, mantém atomicidade no 404 e atualiza para "Saiu para entrega"', async () => {
        await assert.rejects(
            () => dispatchOrderForDelivery(tempOrder2Id, { adminRole: 'user' }),
            (err) => err.status === 403
        );

        mockState.numberExists = false;
        await assert.rejects(
            () => dispatchOrderForDelivery(tempOrder2Id, { adminRole: 'admin' }),
            (err) => err.status === 404
        );
        const stillPending = await dataSource.Order.findByPk(tempOrder2Id);
        assert.equal(stillPending.status, 'Em preparo');

        mockState.numberExists = true;
        const dispatched = await dispatchOrderForDelivery(tempOrder2Id, { adminRole: 'admin' });
        assert.equal(dispatched.status, 'Saiu para entrega');
        assert.ok(dispatched.message.startsWith('🛵 *Shimã Sushi — Pedido Saiu para Entrega!*'));

        const dbDispatched = await dataSource.Order.findByPk(tempOrder2Id);
        assert.equal(dbDispatched.status, 'Saiu para entrega');

        await assert.rejects(
            () => dispatchOrderForDelivery(tempOrder2Id, { adminRole: 'admin' }),
            (err) => err.status === 400
        );
    });

    it('REG-008: integridade CommonJS, server.js/app.js, ocultação de password e contrato { msg, status }', async () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
        assert.equal(pkg.type, 'commonjs');

        const serverSource = fs.readFileSync(path.join(rootDir, 'server.js'), 'utf8');
        assert.ok(!/\bimport\s+/.test(serverSource) && !/\bexport\s+default\b/.test(serverSource));

        const app = require('../app.js');
        assert.equal(typeof app, 'function');

        const safeCustomer = await customerServices.getRegistryById(tempCustomerId);
        assert.equal(safeCustomer.password, undefined);

        const safeOrder = await orderServices.getOrderWithDetailsById(tempOrder1Id);
        assert.equal(safeOrder.Customer.password, undefined);

        const captureError = (errInstance) => {
            let capturedStatus;
            let capturedPayload;
            const fakeRes = {
                status(code) {
                    capturedStatus = code;
                    return this;
                },
                send(payload) {
                    capturedPayload = payload;
                },
            };
            errInstance.sendResponse(fakeRes);
            return { capturedStatus, capturedPayload };
        };

        const err500 = captureError(new BaseError());
        assert.equal(err500.capturedStatus, 500);
        assert.deepEqual(err500.capturedPayload, { msg: 'Erro interno do servidor', status: 500 });

        const err404 = captureError(new NotFound());
        assert.equal(err404.capturedStatus, 404);
        assert.deepEqual(err404.capturedPayload, { msg: 'Página não encontrada', status: 404 });

        const err400 = captureError(new RequisicaoIncorreta());
        assert.equal(err400.capturedStatus, 400);
        assert.deepEqual(err400.capturedPayload, {
            msg: 'Um ou mais dados fornecidos estão incorretos',
            status: 400,
        });
    });

    it('REG-009: remoção de config.json/jwtToken.js, config.js/.env.example ativos e fim de senhas hardcoded no compose/seeder', () => {
        assert.equal(
            fs.existsSync(path.join(rootDir, 'src/config/config.json')),
            false,
            'src/config/config.json não deve existir no repositório'
        );
        assert.equal(
            fs.existsSync(path.join(rootDir, 'src/cfg/jwtToken.js')),
            false,
            'src/cfg/jwtToken.js legado não deve existir'
        );
        assert.equal(fs.existsSync(path.join(rootDir, 'src/config/config.js')), true);
        assert.equal(fs.existsSync(path.join(rootDir, '.env.example')), true);

        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        assert.ok(compose.includes('127.0.0.1:3306:3306'));
        assert.ok(!compose.includes('guigui123'));

        const seeder = fs.readFileSync(
            path.join(rootDir, 'src/seeders/20261110230612-demo-customers.js'),
            'utf8'
        );
        assert.ok(!seeder.includes("'123456'") && !seeder.includes("'guigui123'"));
        assert.ok(seeder.includes('SEED_ADMIN_PASSWORD'));
    });

    async function withEphemeralServer(runFn) {
        const http = require('node:http');
        const app = require('../app.js');
        const srv = http.createServer(app);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        const { port } = srv.address();
        const url = `http://127.0.0.1:${port}`;
        try {
            await runFn(url);
        } finally {
            await new Promise((resolve) => srv.close(resolve));
        }
    }

    it('REG-010: bloqueio anti-IDOR/RBAC (401/403) em /users, /menu, /pedidos e remoção de GET /teste (404)', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('RegAuth123!');
        const otherUser = await dataSource.Customer.create({
            name: 'Outro Cliente Reg',
            password: hashedPw,
            email: `reg.other.${uniqueSuffix}@shima.test`,
            cpf: otherUserCpf,
            address: 'Rua Outro, 20 - Centro',
            phone: '27988460501',
            role: 'user',
        });

        try {
            const userToken = await generateToken({
                id: tempCustomerId,
                cpf: tempCustomerCpf,
                role: 'user',
            });

            await withEphemeralServer(async (url) => {
                // Sem token -> 401
                for (const [method, endpoint] of [
                    ['GET', '/users/'],
                    ['GET', `/users/${tempCustomerId}`],
                    ['PUT', `/users/${tempCustomerId}`],
                    ['DELETE', `/users/${tempCustomerId}`],
                    ['POST', '/menu/'],
                    ['GET', `/pedidos/${tempOrder1Id}`],
                    ['PUT', `/pedidos/${tempOrder1Id}`],
                ]) {
                    const res = await fetch(`${url}${endpoint}`, { method });
                    assert.equal(res.status, 401, `${method} ${endpoint} deveria retornar 401`);
                }

                // Usuário comum tentando acessar outro usuário, editar menu ou alterar pedido -> 403
                for (const [method, endpoint, body] of [
                    ['GET', '/users/', undefined],
                    ['GET', `/users/${otherUser.id}`, undefined],
                    ['PUT', `/users/${otherUser.id}`, { name: 'Hack' }],
                    ['DELETE', `/users/${otherUser.id}`, undefined],
                    ['POST', '/menu/', { name: 'Hack Menu', price: 1 }],
                    ['PUT', `/menu/${tempMenuItemId}`, { price: 1 }],
                    ['DELETE', `/menu/${tempMenuItemId}`, undefined],
                    ['PUT', `/pedidos/${tempOrder1Id}`, { total_amount: 1 }],
                    ['DELETE', `/pedidos/${tempOrder1Id}`, undefined],
                ]) {
                    const res = await fetch(`${url}${endpoint}`, {
                        method,
                        headers: {
                            authorization: `Bearer ${userToken}`,
                            ...(body ? { 'Content-Type': 'application/json' } : {}),
                        },
                        body: body ? JSON.stringify(body) : undefined,
                    });
                    assert.equal(res.status, 403, `${method} ${endpoint} deveria retornar 403`);
                }

                // GET /teste removido -> 404
                const debugRouteRes = await fetch(`${url}/teste`);
                assert.equal(debugRouteRes.status, 404);
            });
        } finally {
            await dataSource.Customer.destroy({ where: { id: otherUser.id } });
        }
    });

    it('REG-011: cálculo de total_amount no servidor, vínculo de customer_id ao JWT e bloqueio de despacho Cancelado (400)', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const userToken = await generateToken({
            id: tempCustomerId,
            cpf: tempCustomerCpf,
            role: 'user',
        });

        let createdOrderId = null;
        let canceledOrderId = null;

        try {
            await withEphemeralServer(async (url) => {
                // Ignora total_amount adulterado (0.01) e calcula 49.9 * 2 = 99.8 no servidor
                const createRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${userToken}`,
                    },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        quantity: 2,
                        total_amount: 0.01,
                    }),
                });
                assert.equal(createRes.status, 201);
                const createdData = await createRes.json();
                createdOrderId = createdData.id;
                assert.equal(createdData.customer_id, tempCustomerId);
                assert.equal(createdData.total_amount, 99.8);
                assert.equal(createdData.status, 'Em preparo');
            });

            const canceledOrder = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: new Date(),
                order_items_id: tempMenuItemId,
                total_amount: 49.9,
                status: 'Cancelado',
            });
            canceledOrderId = canceledOrder.id;

            await assert.rejects(
                () => dispatchOrderForDelivery(canceledOrderId, { adminRole: 'admin' }),
                (err) => err.status === 400
            );
            const stillCanceled = await dataSource.Order.findByPk(canceledOrderId);
            assert.equal(stillCanceled.status, 'Cancelado');
        } finally {
            const toDelete = [createdOrderId, canceledOrderId].filter(Boolean);
            if (toDelete.length > 0) {
                await dataSource.Order.destroy({ where: { id: toDelete } });
            }
        }
    });

    it('REG-012: validação HS256/issuer no JWT, 401 uniforme no /login, borda HTTP (400/413) e remoção de x-powered-by', async () => {
        const jwt = require('jsonwebtoken');
        const secret = process.env.JWTSECRET;
        const tokenWithoutIssuer = jwt.sign(
            { user: { id: tempCustomerId, role: 'admin' } },
            secret,
            { algorithm: 'HS256', expiresIn: '15m' }
        );

        await withEphemeralServer(async (url) => {
            // Token sem issuer esperado -> 401
            const noIssuerRes = await fetch(`${url}/pedidos/`, {
                headers: { authorization: `Bearer ${tokenWithoutIssuer}` },
            });
            assert.equal(noIssuerRes.status, 401);

            // Anti-enumeração no /login: mesma resposta 401 e mesmo msg
            const unknownRes = await fetch(`${url}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    cpf: unknownCpf,
                    password: 'SenhaQualquer123',
                }),
            });
            assert.equal(unknownRes.status, 401);
            const unknownJson = await unknownRes.json();

            const wrongPwRes = await fetch(`${url}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    cpf: tempCustomerCpf,
                    password: 'SenhaIncorreta123',
                }),
            });
            assert.equal(wrongPwRes.status, 401);
            const wrongPwJson = await wrongPwRes.json();
            assert.equal(unknownJson.msg, wrongPwJson.msg);
            assert.equal(unknownRes.headers.get('x-powered-by'), null);

            // JSON inválido -> 400
            const malformedRes = await fetch(`${url}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{"cpf":',
            });
            assert.equal(malformedRes.status, 400);

            // Payload > 16kb -> 413
            const tooLargeRes = await fetch(`${url}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    cpf: tempCustomerCpf,
                    password: 'a'.repeat(20000),
                }),
            });
            assert.equal(tooLargeRes.status, 413);
        });
    });

    it('REG-013: sincronia de orders.payment_method entre model Order, MySQL, SequelizeMeta, whitelist e validação req.body', async () => {
        const paymentAttr = dataSource.Order.rawAttributes.payment_method;
        assert.ok(paymentAttr, 'Model Order deve declarar o atributo payment_method');
        assert.equal(paymentAttr.allowNull, false);
        assert.equal(paymentAttr.defaultValue, 'Pix');

        const [cols] = await dataSource.sequelize.query(
            "SHOW COLUMNS FROM orders LIKE 'payment_method'"
        );
        assert.equal(cols.length, 1);
        assert.equal(cols[0].Default, 'Pix');

        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261125210500-add-payment-method-to-orders.js'"
        );
        assert.equal(migrations.length, 1);

        assert.ok(orderServices.createFields.includes('payment_method'));
        assert.ok(orderServices.updateFields.includes('payment_method'));

        const { generateToken } = require('../src/middlewares/jwToken.js');
        const userToken = await generateToken({
            id: tempCustomerId,
            cpf: tempCustomerCpf,
            role: 'user',
        });

        let createdOrderId = null;
        try {
            await withEphemeralServer(async (url) => {
                const createRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${userToken}`,
                    },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        payment_method: 'Cartão Crédito e Débito',
                    }),
                });
                assert.equal(createRes.status, 201);
                const createdData = await createRes.json();
                createdOrderId = createdData.id;
                assert.equal(createdData.payment_method, 'Cartão Crédito e Débito');

                const badPaymentRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${userToken}`,
                    },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        payment_method: 'Cheque',
                    }),
                });
                assert.equal(badPaymentRes.status, 400);
            });
        } finally {
            if (createdOrderId) {
                await dataSource.Order.destroy({ where: { id: createdOrderId } });
            }
        }
    });

    it('REG-014: express-rate-limit sem opção inválida maximo, aplicado antes das rotas e respondendo 429 padronizado sem ERR_HTTP_HEADERS_SENT', async () => {
        const appSource = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
        const serverSource = fs.readFileSync(path.join(rootDir, 'server.js'), 'utf8');
        assert.ok(!/\bmaximo\s*:/.test(appSource), 'app.js não deve usar a opção inválida maximo');
        assert.ok(!/\bmaximo\s*:/.test(serverSource), 'server.js não deve usar a opção inválida maximo');

        await withEphemeralServer(async (url) => {
            const rootRes = await fetch(`${url}/`);
            assert.equal(rootRes.status, 200);
            assert.ok(
                rootRes.headers.get('ratelimit-limit') !== null,
                'Cabeçalho RateLimit-Limit deve estar presente nas rotas da aplicação'
            );
        });

        const express = require('express');
        const http = require('node:http');
        const app = require('../app.js');
        const errorHandler = require('../src/middlewares/errorHandler.js');

        const loggedErrors = [];
        const loggedWarnings = [];
        const customLogger = {
            error: (err) => loggedErrors.push(err),
            warn: (warn) => loggedWarnings.push(warn),
        };

        const testApp = express();
        testApp.use(
            app.createLimiter({
                windowMs: 60 * 1000,
                limit: 2,
                logger: customLogger,
            })
        );
        testApp.get('/ping', (req, res) => res.status(200).json({ ok: true }));
        testApp.use(errorHandler);

        const srv = http.createServer(testApp);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        const { port } = srv.address();
        const testUrl = `http://127.0.0.1:${port}/ping`;

        try {
            const r1 = await fetch(testUrl);
            assert.equal(r1.status, 200);

            const r2 = await fetch(testUrl);
            assert.equal(r2.status, 200);

            const r3 = await fetch(testUrl);
            assert.equal(r3.status, 429);
            const r3Body = await r3.json();
            assert.deepEqual(r3Body, {
                msg: 'Você enviou muitas solicitações. Aguarde um pouco e tente novamente.',
                status: 429,
            });

            assert.equal(loggedErrors.length, 0, 'express-rate-limit não deve emitir ValidationError');
            assert.equal(loggedWarnings.length, 0, 'express-rate-limit não deve emitir avisos de depreciação');
        } finally {
            await new Promise((resolve) => srv.close(resolve));
        }
    });

    it('REG-015: server.js permanece ativo em porta livre, evita colisão com PORT=3306 do MySQL e falha com código 1 em EADDRINUSE no Express 5', async () => {
        const net = require('node:net');
        const { spawn } = require('node:child_process');
        const { resolveServerPort } = require('../src/cfg/validateEnv.js');

        const warnings = [];
        const mockLogger = { warn: (msg) => warnings.push(msg) };

        assert.equal(resolveServerPort({}, mockLogger), 3000);
        assert.equal(resolveServerPort({ PORT: '4050' }, mockLogger), 4050);
        assert.equal(resolveServerPort({ PORT: '3306' }, mockLogger), 3000);
        assert.equal(warnings.length, 1);
        assert.equal(resolveServerPort({ PORT: '3306', APP_PORT: '4060' }, mockLogger), 4060);
        assert.throws(() => resolveServerPort({ PORT: 'abc' }, mockLogger));
        assert.throws(() => resolveServerPort({ APP_PORT: '70000' }, mockLogger));

        // 1) Porta ocupada: não pode imprimir falso "Servidor rodando" nem sair com código 0
        const blocker = net.createServer();
        await new Promise((resolve) => blocker.listen(0, '0.0.0.0', resolve));
        const occupiedPort = blocker.address().port;

        try {
            const conflictRun = await new Promise((resolve) => {
                const child = spawn(process.execPath, [path.join(rootDir, 'server.js')], {
                    cwd: rootDir,
                    env: { ...process.env, APP_PORT: String(occupiedPort) },
                    stdio: ['ignore', 'pipe', 'pipe'],
                });
                let stdout = '';
                let stderr = '';
                child.stdout.on('data', (chunk) => {
                    stdout += chunk.toString();
                });
                child.stderr.on('data', (chunk) => {
                    stderr += chunk.toString();
                });
                child.on('close', (code) => resolve({ code, stdout, stderr }));
            });

            assert.equal(conflictRun.code, 1);
            assert.ok(conflictRun.stderr.includes('EADDRINUSE'));
            assert.ok(!conflictRun.stdout.includes(`Servidor rodando na porta ${occupiedPort}`));
        } finally {
            await new Promise((resolve) => blocker.close(resolve));
        }

        // 2) Porta livre: servidor deve subir, permanecer vivo e responder HTTP 200
        const probe = net.createServer();
        await new Promise((resolve) => probe.listen(0, '0.0.0.0', resolve));
        const freePort = probe.address().port;
        await new Promise((resolve) => probe.close(resolve));

        const liveChild = spawn(process.execPath, [path.join(rootDir, 'server.js')], {
            cwd: rootDir,
            env: { ...process.env, APP_PORT: String(freePort) },
            stdio: ['ignore', 'pipe', 'pipe'],
        });

        try {
            await new Promise((resolve, reject) => {
                let stdout = '';
                let stderr = '';
                const timer = setTimeout(() => {
                    reject(new Error(`Timeout aguardando boot do server.js. stderr=${stderr}`));
                }, 5000);

                liveChild.stdout.on('data', (chunk) => {
                    stdout += chunk.toString();
                    if (stdout.includes(`Servidor rodando na porta ${freePort}`)) {
                        clearTimeout(timer);
                        resolve();
                    }
                });
                liveChild.stderr.on('data', (chunk) => {
                    stderr += chunk.toString();
                });
                liveChild.once('exit', (code) => {
                    clearTimeout(timer);
                    reject(
                        new Error(
                            `server.js encerrou prematuramente com código ${code}. stderr=${stderr}`
                        )
                    );
                });
            });

            // Aguarda 250ms para garantir que o processo permanece ativo no event loop
            await new Promise((resolve) => setTimeout(resolve, 250));
            assert.equal(liveChild.exitCode, null, 'server.js deve continuar em execução após ligar');

            const res = await fetch(`http://127.0.0.1:${freePort}/`);
            assert.equal(res.status, 200);
            assert.equal(await res.text(), 'Shimã Sushi API');
        } finally {
            liveChild.kill('SIGTERM');
            await new Promise((resolve) => liveChild.once('close', resolve));
        }
    });

    it('REG-016: sincronia de customers.cpf (NOT NULL + UNIQUE), preservação de email no DB/importações e tabela addresses com todas as colunas', async () => {
        const validator = require('../src/middlewares/inputValidator.js');
        assert.equal(typeof validator.sanitizeEmail, 'function', 'sanitizeEmail deve permanecer exportado nas importações');
        assert.equal(typeof validator.sanitizeCpf, 'function');
        assert.equal(typeof validator.isValidCpf, 'function');

        // 1) Model Customer e tabela customers
        const cpfAttr = dataSource.Customer.rawAttributes.cpf;
        assert.ok(cpfAttr, 'Model Customer deve declarar o atributo cpf');
        assert.equal(cpfAttr.allowNull, false);
        assert.ok(dataSource.Customer.rawAttributes.email, 'Model Customer deve manter email sincronizado com DB');

        const [custCpfCols] = await dataSource.sequelize.query("SHOW COLUMNS FROM customers LIKE 'cpf'");
        assert.equal(custCpfCols.length, 1);
        assert.equal(custCpfCols[0].Null, 'NO');

        const [custEmailCols] = await dataSource.sequelize.query("SHOW COLUMNS FROM customers LIKE 'email'");
        assert.equal(custEmailCols.length, 1);

        // 2) Model Address e tabela addresses com colunas exatas
        assert.ok(dataSource.Address, 'Model Address deve estar registrado em dataSource');
        const [addrCols] = await dataSource.sequelize.query('SHOW COLUMNS FROM addresses');
        const colNames = addrCols.map((c) => c.Field);
        for (const requiredCol of ['CEP', 'estado', 'rua', 'numero_casa', 'bairro', 'cidade', 'referencia']) {
            assert.ok(colNames.includes(requiredCol), `Tabela addresses deve conter coluna ${requiredCol}`);
        }

        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name IN ('20261127110000-add-cpf-to-customers.js', '20261127110500-create-addresses.js')"
        );
        assert.equal(migrations.length, 2);

        // 3) Cadastro via /register com CPF + endereço estruturado e login via CPF
        const regCpf = buildValidCpf(19);
        let createdUserId = null;

        try {
            await withEphemeralServer(async (url) => {
                const invalidCpfRes = await fetch(`${url}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: 'Reg CPF Inválido',
                        password: 'SenhaSegura123!',
                        repeatPassword: 'SenhaSegura123!',
                        cpf: '111.111.111-11',
                        phone: '27988460599',
                        address: {
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Rua Teste',
                            numero_casa: '10',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                        },
                    }),
                });
                assert.equal(invalidCpfRes.status, 400);

                const createRes = await fetch(`${url}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: 'Reg CPF Válido',
                        password: 'SenhaSegura123!',
                        repeatPassword: 'SenhaSegura123!',
                        cpf: `${regCpf.slice(0, 3)}.${regCpf.slice(3, 6)}.${regCpf.slice(6, 9)}-${regCpf.slice(9)}`,
                        phone: '27988460599',
                        address: {
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Rua da Regressão',
                            numero_casa: '42',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                            referencia: 'Esquina',
                        },
                    }),
                });
                assert.equal(createRes.status, 201);
                const createdData = await createRes.json();
                createdUserId = createdData.user.id;
                assert.equal(createdData.user.cpf, regCpf);
                assert.equal(createdData.user.addresses.length, 1);
                assert.equal(createdData.user.addresses[0].CEP, '29010000');

                const loginRes = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cpf: regCpf, password: 'SenhaSegura123!' }),
                });
                assert.equal(loginRes.status, 200);
            });
        } finally {
            if (createdUserId) {
                await dataSource.Customer.destroy({ where: { id: createdUserId } });
            }
        }
    });

    it('REG-017: tabela menu_images vinculada a menu_items (FK CASCADE), endpoints /menu-images/ + /menu/:id/images, RBAC e inclusão no GET /menu/', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');

        // 1) Models, associações e schema no MySQL + SequelizeMeta
        assert.ok(dataSource.Menu_image, 'Model Menu_image deve estar registrado em dataSource');
        assert.ok(dataSource.Menu_item.associations.images, 'Menu_item deve associar hasMany Menu_image como images');
        assert.ok(dataSource.Menu_image.associations.menuItem, 'Menu_image deve associar belongsTo Menu_item como menuItem');

        const [cols] = await dataSource.sequelize.query('SHOW COLUMNS FROM menu_images');
        const colNames = cols.map((c) => c.Field);
        assert.deepEqual(colNames, ['id', 'menu_item_id', 'url', 'is_primary', 'createdAt', 'updatedAt']);

        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261128153000-create-menu-images.js'"
        );
        assert.equal(migrations.length, 1);

        // 2) RBAC, auto-primary na primeira imagem, auto-promoção no DELETE, leitura pública e ON DELETE CASCADE
        const regAdminCpf = buildValidCpf(21);
        const hashedPw = await EncryptPassword('RegMenuImg123!');
        let regAdminId = null;
        let createdMenuId = null;

        try {
            const adminUser = await dataSource.Customer.create({
                name: 'Admin Reg Menu Image',
                password: hashedPw,
                cpf: regAdminCpf,
                address: 'Rua Regressão, 200',
                phone: '27988460599',
                role: 'admin',
            });
            regAdminId = adminUser.id;

            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });
            const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // Escrita sem token (401) e com usuário comum (403)
                const anonPost = await fetch(`${url}/menu-images/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ menu_item_id: tempMenuItemId, url: '/images/menu/reg.jpg' }),
                });
                assert.equal(anonPost.status, 401);

                const userPost = await fetch(`${url}/menu-images/`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${userJwt}`,
                    },
                    body: JSON.stringify({ menu_item_id: tempMenuItemId, url: '/images/menu/reg.jpg' }),
                });
                assert.equal(userPost.status, 403);

                // Cria item temporário + duas imagens (primeira auto-principal)
                const menuRes = await fetch(`${url}/menu/`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        name: `Item Reg Imagem ${uniqueSuffix}`,
                        category: 'Sashimi',
                        ingredients: 'Salmão fresco',
                        price: 55.0,
                    }),
                });
                assert.equal(menuRes.status, 201);
                const menuData = await menuRes.json();
                createdMenuId = menuData.id;

                const img1Res = await fetch(`${url}/menu/${createdMenuId}/images`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ url: 'https://cdn.example.com/reg-sashimi-1.jpg' }),
                });
                assert.equal(img1Res.status, 201);
                const img1Data = await img1Res.json();
                assert.equal(img1Data.is_primary, true);

                const img2Res = await fetch(`${url}/menu/${createdMenuId}/images`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ url: 'https://cdn.example.com/reg-sashimi-2.jpg' }),
                });
                assert.equal(img2Res.status, 201);
                const img2Data = await img2Res.json();
                assert.equal(img2Data.is_primary, false);

                // Leitura pública em GET /menu/:id e GET /menu/:id/images
                const publicItemRes = await fetch(`${url}/menu/${createdMenuId}`);
                assert.equal(publicItemRes.status, 200);
                const publicItem = await publicItemRes.json();
                assert.equal(publicItem.images.length, 2);
                assert.equal(publicItem.images[0].id, img1Data.id);
                assert.equal(publicItem.images[0].is_primary, true);

                // Ao excluir a imagem principal (#1), a restante (#2) deve ser promovida automaticamente
                const delImg1Res = await fetch(`${url}/menu-images/${img1Data.id}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(delImg1Res.status, 200);

                const publicImgsRes = await fetch(`${url}/menu/${createdMenuId}/images`);
                assert.equal(publicImgsRes.status, 200);
                const publicImgs = await publicImgsRes.json();
                assert.equal(publicImgs.length, 1);
                assert.equal(publicImgs[0].id, img2Data.id);
                assert.equal(publicImgs[0].is_primary, true);

                // Exclusão do menu_item deve remover menu_images restantes em cascata
                const delRes = await fetch(`${url}/menu/${createdMenuId}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(delRes.status, 200);

                const remainingImages = await dataSource.Menu_image.count({
                    where: { menu_item_id: createdMenuId },
                });
                assert.equal(remainingImages, 0);
                createdMenuId = null;
            });
        } finally {
            if (createdMenuId) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuId } }).catch(() => {});
            }
            if (regAdminId) {
                await dataSource.Customer.destroy({ where: { id: regAdminId } }).catch(() => {});
            }
        }
    });

    it('REG-018: seeder oficial do cardápio SHIMA (#01 a #12) deve ser idempotente, respeitar limites de validação e responder no GET /menu/', async () => {
        const menuSeeder = require('../src/seeders/20261116223000-demo-menu-items.js');
        const { MENU_ITEMS } = menuSeeder;

        assert.equal(MENU_ITEMS.length, 12);
        assert.deepEqual(
            MENU_ITEMS.map((item) => item.price),
            [45, 48, 52, 52, 70, 70, 75, 92, 82, 110, 130, 150]
        );
        assert.deepEqual(
            MENU_ITEMS.map((item) => item.quantity),
            [20, 20, 20, 20, 30, 30, 40, 40, 30, 50, 70, 60]
        );

        const categoryCounts = MENU_ITEMS.reduce((acc, item) => {
            acc[item.category] = (acc[item.category] || 0) + 1;
            return acc;
        }, {});
        assert.deepEqual(categoryCounts, {
            'Combos Simples': 4,
            'Combos Classic': 4,
            'Combo Premium': 4,
        });

        for (const item of MENU_ITEMS) {
            assert.ok(item.name.length >= 2 && item.name.length <= 120);
            assert.ok(item.category.length >= 1 && item.category.length <= 80);
            assert.ok(item.ingredients.length >= 1 && item.ingredients.length <= 255);
            assert.ok(item.description.length >= 1 && item.description.length <= 255);
            assert.ok(Number.isInteger(item.quantity) && item.quantity > 0);
            assert.ok(Number.isInteger(item.stock) && item.stock >= 0);
        }

        const expectedNames = MENU_ITEMS.map((item) => item.name);
        const preExistingRows = await dataSource.Menu_item.findAll({
            where: { name: expectedNames },
            attributes: ['name'],
        });
        const preExistingNames = new Set(preExistingRows.map((row) => row.name));
        const namesAddedByTest = expectedNames.filter((name) => !preExistingNames.has(name));

        try {
            const queryInterface = dataSource.sequelize.getQueryInterface();
            await menuSeeder.up(queryInterface, dataSource.Sequelize);
            await menuSeeder.up(queryInterface, dataSource.Sequelize);

            const dbItems = await dataSource.Menu_item.findAll({
                where: { name: expectedNames },
                order: [['id', 'ASC']],
            });
            assert.equal(dbItems.length, 12, 'Execuções repetidas do seeder não devem duplicar itens');

            await withEphemeralServer(async (url) => {
                const res = await fetch(`${url}/menu/`);
                assert.equal(res.status, 200);
                const body = await res.json();
                assert.ok(Array.isArray(body));

                const byName = new Map(body.map((entry) => [entry.name, entry]));
                for (const expected of MENU_ITEMS) {
                    const found = byName.get(expected.name);
                    assert.ok(found, `Item ausente no GET /menu/: ${expected.name}`);
                    assert.equal(found.category, expected.category);
                    assert.equal(found.price, expected.price);
                    assert.equal(found.quantity, expected.quantity);
                }
            });
        } finally {
            if (namesAddedByTest.length > 0) {
                await dataSource.Menu_item.destroy({
                    where: { name: namesAddedByTest },
                }).catch(() => {});
            }
        }
    });

    it('REG-019: Swagger (devDependency) deve responder em dev/test, ficar desabilitado por padrão em NODE_ENV=production (salvo ENABLE_SWAGGER=true) e nunca falhar caso swagger-ui-express não esteja instalado (--omit=dev)', async () => {
        const express = require('express');
        const http = require('node:http');
        const handler404 = require('../src/middlewares/handler404.js');
        const errorHandler = require('../src/middlewares/errorHandler.js');
        const { mountSwagger } = require('../src/docs/mountSwagger.js');

        const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
        assert.ok(
            pkg.devDependencies && pkg.devDependencies['swagger-ui-express'],
            'swagger-ui-express deve estar em devDependencies'
        );
        assert.equal(
            pkg.dependencies && pkg.dependencies['swagger-ui-express'],
            undefined,
            'swagger-ui-express não deve estar em dependencies de produção'
        );

        await withEphemeralServer(async (url) => {
            const jsonRes = await fetch(`${url}/api-docs.json`);
            assert.equal(jsonRes.status, 200);
            const spec = await jsonRes.json();
            assert.equal(spec.openapi, '3.0.3');

            const uiRes = await fetch(`${url}/api-docs/`);
            assert.equal(uiRes.status, 200);
        });

        async function runIsolatedApp(mountOptions, callback) {
            const testApp = express();
            testApp.get('/', (req, res) => res.status(200).send('Shimã Sushi API'));
            const mounted = mountSwagger(testApp, mountOptions);
            testApp.use(handler404);
            testApp.use(errorHandler);

            const srv = http.createServer(testApp);
            await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
            const { port } = srv.address();
            try {
                await callback(`http://127.0.0.1:${port}`, mounted);
            } finally {
                await new Promise((resolve) => srv.close(resolve));
            }
        }

        // 1. NODE_ENV=production sem ENABLE_SWAGGER desativa Swagger (404 padronizado)
        await runIsolatedApp({ env: { NODE_ENV: 'production' } }, async (url, mounted) => {
            assert.equal(mounted, false);

            const jsonRes = await fetch(`${url}/api-docs.json`);
            assert.equal(jsonRes.status, 404);
            assert.deepEqual(await jsonRes.json(), { msg: 'Página não encontrada', status: 404 });

            const uiRes = await fetch(`${url}/api-docs/`);
            assert.equal(uiRes.status, 404);
            assert.deepEqual(await uiRes.json(), { msg: 'Página não encontrada', status: 404 });
        });

        // 2. NODE_ENV=production + ENABLE_SWAGGER=true habilita Swagger normalmente
        await runIsolatedApp(
            { env: { NODE_ENV: 'production', ENABLE_SWAGGER: 'true' } },
            async (url, mounted) => {
                assert.equal(mounted, true);

                const jsonRes = await fetch(`${url}/api-docs.json`);
                assert.equal(jsonRes.status, 200);
                const spec = await jsonRes.json();
                assert.equal(spec.info?.title, 'Shimã Sushi API');

                const uiRes = await fetch(`${url}/api-docs/`);
                assert.equal(uiRes.status, 200);
            }
        );

        // 3. Cenário --omit=dev (swagger-ui-express ausente) não derruba o boot e mantém demais rotas ativas
        const omitDevLoader = () => {
            const err = new Error("Cannot find module 'swagger-ui-express'");
            err.code = 'MODULE_NOT_FOUND';
            throw err;
        };
        await runIsolatedApp(
            { env: { NODE_ENV: 'development' }, loader: omitDevLoader },
            async (url, mounted) => {
                assert.equal(mounted, false);

                const rootRes = await fetch(`${url}/`);
                assert.equal(rootRes.status, 200);
                assert.equal(await rootRes.text(), 'Shimã Sushi API');

                const jsonRes = await fetch(`${url}/api-docs.json`);
                assert.equal(jsonRes.status, 404);
            }
        );
    });

    it('REG-020: containers desacoplados (mysql/migrate/bot/api), docker.md, auth interna HMAC, limpeza de locks Chromium e despacho HTTP api -> bot', async () => {
        const os = require('node:os');
        const http = require('node:http');
        const {
            resolveBotInternalToken,
            verifyBotInternalToken,
            resolveBotPort,
            resolveBotInternalUrl,
            cleanStaleChromiumLocks,
        } = require('../src/cfg/botInternalAuth.js');
        const { createBotApp } = require('../src/botApp.js');
        const { createBotClient } = require('../src/cfg/botClient.js');
        const { generateToken } = require('../src/middlewares/jwToken.js');

        // 1) Artefatos Docker, documentação docker.md e desacoplamento do OrderController
        for (const requiredFile of [
            'Dockerfile.api',
            'Dockerfile.bot',
            '.dockerignore',
            'docker-compose.yml',
            'docker.md',
            'scripts/docker-migrate.js',
            'scripts/bot-entrypoint.sh',
            'src/botApp.js',
            'src/botServer.js',
            'src/cfg/botClient.js',
            'src/cfg/botInternalAuth.js',
        ]) {
            assert.equal(
                fs.existsSync(path.join(rootDir, requiredFile)),
                true,
                `Arquivo obrigatório ausente: ${requiredFile}`
            );
        }

        const dockerfileApi = fs.readFileSync(path.join(rootDir, 'Dockerfile.api'), 'utf8');
        assert.ok(dockerfileApi.includes('PUPPETEER_SKIP_DOWNLOAD=true'));
        assert.ok(dockerfileApi.includes('USER node'));
        assert.ok(!/\bchromium\b/i.test(dockerfileApi), 'Dockerfile.api não deve instalar Chromium');

        const dockerfileBot = fs.readFileSync(path.join(rootDir, 'Dockerfile.bot'), 'utf8');
        assert.ok(dockerfileBot.includes('chromium'));
        assert.ok(dockerfileBot.includes('tini'));
        assert.ok(dockerfileBot.includes('src/botServer.js'));
        assert.ok(dockerfileBot.includes('PUPPETEER_SKIP_DOWNLOAD=true'));

        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        for (const expectedSnippet of [
            'mysql:',
            'migrate:',
            'bot:',
            'api:',
            'shima-net:',
            'mysql-data:',
            'wwebjs_auth:',
            'wwebjs_cache:',
            '127.0.0.1:3306:3306',
            'BOT_INTERNAL_URL: http://bot:3001',
            'ENABLE_SWAGGER:',
            'expose:',
        ]) {
            assert.ok(compose.includes(expectedSnippet), `docker-compose.yml deve conter ${expectedSnippet}`);
        }
        const botBlock = compose.split('\n  api:')[0].split('\n  bot:')[1] || '';
        assert.ok(
            !/^\s+ports:\s*$/m.test(botBlock),
            'Serviço bot não deve publicar portas no host (apenas expose interno)'
        );

        const dockerDoc = fs.readFileSync(path.join(rootDir, 'docker.md'), 'utf8');
        for (const docTopic of ['mysql', 'migrate', 'bot', 'api', 'X-Bot-Internal-Token', '/internal/health', '/internal/dispatch']) {
            assert.ok(dockerDoc.includes(docTopic), `docker.md deve documentar ${docTopic}`);
        }

        const orderCtrlSource = fs.readFileSync(
            path.join(rootDir, 'src/controller/OrderController.js'),
            'utf8'
        );
        assert.ok(orderCtrlSource.includes('botClient.js'));
        assert.ok(!orderCtrlSource.includes('whatsappWeb.js'));

        // 2) Auth interna HMAC/explícita, URLs, portas e remoção de symlinks quebrados (SingletonLock)
        const baseJwt = 'segredo-jwt-regressao-docker-shima-2026-xyz';
        const derivedA = resolveBotInternalToken({ JWTSECRET: baseJwt });
        const derivedB = resolveBotInternalToken({ JWTSECRET: baseJwt });
        assert.equal(derivedA.length, 64);
        assert.equal(derivedA, derivedB);
        assert.equal(verifyBotInternalToken(derivedA, derivedB), true);
        assert.equal(verifyBotInternalToken('token-invalido', derivedB), false);
        assert.throws(() => resolveBotInternalToken({ BOT_INTERNAL_TOKEN: 'curto', JWTSECRET: baseJwt }));
        assert.equal(resolveBotPort({}), 3001);
        assert.throws(() => resolveBotPort({ BOT_INTERNAL_PORT: '99999' }));
        assert.equal(resolveBotInternalUrl({}), null);
        assert.equal(resolveBotInternalUrl({ BOT_INTERNAL_URL: 'http://bot:3001/' }), 'http://bot:3001');
        assert.throws(() => resolveBotInternalUrl({ BOT_INTERNAL_URL: 'ftp://bot:3001' }));

        const tmpAuthDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shima-locks-'));
        try {
            const sessionDir = path.join(tmpAuthDir, 'session-shima');
            fs.mkdirSync(sessionDir, { recursive: true });
            const lockSymlink = path.join(sessionDir, 'SingletonLock');
            const activePortFile = path.join(sessionDir, 'DevToolsActivePort');
            fs.symlinkSync('dead-container-9999', lockSymlink);
            fs.writeFileSync(activePortFile, '9222\n/devtools/browser/1', 'utf8');

            const removed = cleanStaleChromiumLocks(tmpAuthDir);
            assert.equal(removed.length, 2);
            assert.throws(() => fs.lstatSync(lockSymlink));
            assert.equal(fs.existsSync(activePortFile), false);
        } finally {
            fs.rmSync(tmpAuthDir, { recursive: true, force: true });
        }

        // 3) Fluxo HTTP desacoplado ponta a ponta: OrderController -> botClient -> botApp -> MySQL
        const botState = {
            ready: false,
            qrPending: true,
            dispatchedIds: [],
            sentOrders: [],
            sentTexts: [],
        };

        const fakeWhatsapp = {
            bot: { info: null, pupPage: null },
            isWaitingQr: () => botState.qrPending,
            waitUntilBotReady: async () => {},
            dispatchOrderForDelivery: async (orderId, opts = {}) => {
                if (opts.adminRole !== 'admin') {
                    throw new BaseError('Acesso negado', 403);
                }
                const existing = await orderServices.getOrderWithDetailsById(orderId);
                if (!existing) throw new NotFound(`Pedido #${orderId} não encontrado.`);
                const { order } = await orderServices.releaseOrderForDelivery(orderId);
                botState.dispatchedIds.push(order.id);
                return {
                    orderId: order.id,
                    status: order.status,
                    chatId: '5527988460599@c.us',
                    message: `Pedido #${order.id} saiu para entrega`,
                };
            },
            dispatchLastCustomerOrder: async (phoneOrOpts = {}, extra = {}) => {
                const opts = typeof phoneOrOpts === 'string' ? { ...extra, phone: phoneOrOpts } : phoneOrOpts;
                const lastId = await orderServices.getLastPendingOrderId();
                if (!lastId) throw new NotFound('Sem pedidos pendentes');
                return fakeWhatsapp.dispatchOrderForDelivery(lastId, opts);
            },
            sendCustomerOrder: async (orderId) => {
                botState.sentOrders.push(Number(orderId));
                return {
                    orderId: Number(orderId),
                    chatId: '5527988460599@c.us',
                    message: `Confirmação #${orderId}`,
                };
            },
            sendRandomCustomerOrder: async (phone) => ({
                orderId: tempOrder1Id,
                chatId: `${phone}@c.us`,
                message: `Aleatório #${tempOrder1Id}`,
            }),
            sendTextMessage: async (phone, text) => {
                botState.sentTexts.push({ phone, text });
                return { chatId: `${phone}@c.us`, message: text };
            },
        };

        const testEnv = { JWTSECRET: baseJwt };
        const botApp = createBotApp({ whatsapp: fakeWhatsapp, env: testEnv, waitReadyMs: 0 });
        const botServer = http.createServer(botApp);
        await new Promise((resolve) => botServer.listen(0, '127.0.0.1', resolve));
        const botPort = botServer.address().port;
        const botUrl = `http://127.0.0.1:${botPort}`;

        const regAdminCpf = buildValidCpf(25);
        const hashedPw = await EncryptPassword('RegDocker123!');
        let regAdminId = null;
        let orderAId = null;
        let orderBId = null;
        const prevBotUrl = process.env.BOT_INTERNAL_URL;
        const prevBotToken = process.env.BOT_INTERNAL_TOKEN;

        try {
            // Autenticação no servidor interno do bot (401/403/200)
            const noTokenHealth = await fetch(`${botUrl}/internal/health`);
            assert.equal(noTokenHealth.status, 401);

            const badTokenHealth = await fetch(`${botUrl}/internal/health`, {
                headers: { 'x-bot-internal-token': 'token-errado-de-proposito-0000000000000000' },
            });
            assert.equal(badTokenHealth.status, 403);

            const pendingHealth = await fetch(`${botUrl}/internal/health`, {
                headers: { 'x-bot-internal-token': derivedA },
            });
            assert.equal(pendingHealth.status, 200);
            const pendingJson = await pendingHealth.json();
            assert.deepEqual(pendingJson, {
                status: 'ok',
                botReady: false,
                authenticated: false,
                qrPending: true,
            });

            const adminUser = await dataSource.Customer.create({
                name: 'Admin Reg Docker',
                password: hashedPw,
                cpf: regAdminCpf,
                address: 'Rua Docker, 10',
                phone: '27988460599',
                role: 'admin',
            });
            regAdminId = adminUser.id;
            const adminJwt = await generateToken({
                id: adminUser.id,
                cpf: adminUser.cpf,
                role: 'admin',
            });

            const [oA, oB] = await Promise.all([
                dataSource.Order.create({
                    customer_id: tempCustomerId,
                    order_date: new Date(),
                    order_items_id: tempMenuItemId,
                    total_amount: 49.9,
                    status: 'Em preparo',
                }),
                dataSource.Order.create({
                    customer_id: tempCustomerId,
                    order_date: new Date(),
                    order_items_id: tempMenuItemId,
                    total_amount: 49.9,
                    status: 'Em preparo',
                }),
            ]);
            orderAId = oA.id;
            orderBId = oB.id;

            process.env.BOT_INTERNAL_URL = botUrl;
            process.env.BOT_INTERNAL_TOKEN = derivedA;

            await withEphemeralServer(async (apiUrl) => {
                // Enquanto bot aguarda QR Code, despacho na API propaga 503
                const notReadyRes = await fetch(`${apiUrl}/pedidos/${orderAId}/despachar`, {
                    method: 'PATCH',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(notReadyRes.status, 503);

                // Bot fica pronto
                botState.ready = true;
                botState.qrPending = false;
                fakeWhatsapp.bot.info = { wid: { _serialized: '5527999999999@c.us' } };
                fakeWhatsapp.bot.pupPage = {};

                const readyHealth = await fetch(`${botUrl}/internal/health`, {
                    headers: { 'x-bot-internal-token': derivedA },
                });
                assert.equal(readyHealth.status, 200);
                assert.equal((await readyHealth.json()).botReady, true);

                // Despacho específico via API -> HTTP -> botApp -> MySQL
                const dispatchRes = await fetch(`${apiUrl}/pedidos/${orderAId}/despachar`, {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ courierName: 'Moto Docker' }),
                });
                assert.equal(dispatchRes.status, 200);
                const dispatchBody = await dispatchRes.json();
                assert.equal(dispatchBody.orderId, orderAId);
                assert.equal(dispatchBody.status, 'Saiu para entrega');

                // Despacho do último pedido pendente via API -> HTTP -> botApp -> MySQL
                const dispatchLastRes = await fetch(`${apiUrl}/pedidos/despachar-ultimo`, {
                    method: 'PATCH',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(dispatchLastRes.status, 200);
                const dispatchLastBody = await dispatchLastRes.json();
                assert.equal(dispatchLastBody.orderId, orderBId);
                assert.equal(dispatchLastBody.status, 'Saiu para entrega');
            });

            // Demais endpoints internos via createBotClient remoto
            const remoteClient = createBotClient({
                env: { BOT_INTERNAL_URL: botUrl, BOT_INTERNAL_TOKEN: derivedA },
            });
            assert.equal(remoteClient.isRemote, true);
            const sentOrder = await remoteClient.sendCustomerOrder(orderAId);
            assert.equal(sentOrder.orderId, orderAId);
            const sentRandom = await remoteClient.sendRandomCustomerOrder('27988460599');
            assert.equal(sentRandom.orderId, tempOrder1Id);
            const sentText = await remoteClient.sendTextMessage('27988460599', 'Oi Docker');
            assert.equal(sentText.message, 'Oi Docker');

            const updatedA = await dataSource.Order.findByPk(orderAId);
            const updatedB = await dataSource.Order.findByPk(orderBId);
            assert.equal(updatedA.status, 'Saiu para entrega');
            assert.equal(updatedB.status, 'Saiu para entrega');
            assert.deepEqual(botState.dispatchedIds, [orderAId, orderBId]);

            // Porta fechada no cliente remoto deve falhar com 503
            const closedClient = createBotClient({
                env: { BOT_INTERNAL_URL: 'http://127.0.0.1:1', BOT_INTERNAL_TOKEN: derivedA },
                timeoutMs: 1500,
            });
            await assert.rejects(
                () => closedClient.getHealth(),
                (err) => err.status === 503
            );
        } finally {
            if (prevBotUrl === undefined) {
                delete process.env.BOT_INTERNAL_URL;
            } else {
                process.env.BOT_INTERNAL_URL = prevBotUrl;
            }
            if (prevBotToken === undefined) {
                delete process.env.BOT_INTERNAL_TOKEN;
            } else {
                process.env.BOT_INTERNAL_TOKEN = prevBotToken;
            }
            const tempOrders = [orderAId, orderBId].filter(Boolean);
            if (tempOrders.length > 0) {
                await dataSource.Order.destroy({ where: { id: tempOrders } }).catch(() => {});
            }
            if (regAdminId) {
                await dataSource.Customer.destroy({ where: { id: regAdminId } }).catch(() => {});
            }
            await new Promise((resolve) => botServer.close(resolve));
        }
    });
});
