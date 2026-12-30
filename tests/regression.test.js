const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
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

function resolveBashExecutable() {
    if (process.platform !== 'win32') return 'bash';
    const candidates = [
        process.env.GIT_BASH_PATH,
        'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
        'C:\\Program Files (x86)\\Git\\usr\\bin\\bash.exe',
    ].filter(Boolean);
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
    }
    return 'bash';
}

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
    clearWhatsAppDedupCache,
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

        for (const legacySeeder of [
            'src/seeders/20261110230612-demo-customers.js',
            'src/seeders/20261116223000-demo-menu-items.js',
            'src/seeders/20261116223001-demo-orders.js',
        ]) {
            assert.equal(
                fs.existsSync(path.join(rootDir, legacySeeder)),
                false,
                `Seeder antigo ${legacySeeder} não deve existir no repositório`
            );
        }

        const seederFiles = fs
            .readdirSync(path.join(rootDir, 'src/seeders'))
            .filter((file) => file.endsWith('.js'));
        assert.ok(seederFiles.length >= 3);
        for (const file of seederFiles) {
            const content = fs.readFileSync(path.join(rootDir, 'src/seeders', file), 'utf8');
            assert.ok(!content.includes("'123456'") && !content.includes("'guigui123'"));
        }

        const customerSeeder = fs.readFileSync(
            path.join(rootDir, 'src/seeders/20261129120001-seed-customers.js'),
            'utf8'
        );
        assert.ok(customerSeeder.includes('SEED_ADMIN_PASSWORD'));
        assert.ok(customerSeeder.includes('SEED_USER_PASSWORD'));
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
                assert.equal(createdData.status, 'Pendente');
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

    it('REG-016: sincronia de customers.cpf (nullable + UNIQUE pós-PDV), preservação de email no DB/importações e tabela addresses com todas as colunas', async () => {
        const validator = require('../src/middlewares/inputValidator.js');
        assert.equal(typeof validator.sanitizeEmail, 'function', 'sanitizeEmail deve permanecer exportado nas importações');
        assert.equal(typeof validator.sanitizeCpf, 'function');
        assert.equal(typeof validator.isValidCpf, 'function');

        // 1) Model Customer e tabela customers (cpf nullable para cadastro silencioso PDV, mantendo índice UNIQUE)
        const cpfAttr = dataSource.Customer.rawAttributes.cpf;
        assert.ok(cpfAttr, 'Model Customer deve declarar o atributo cpf');
        assert.equal(cpfAttr.allowNull, true);
        assert.ok(dataSource.Customer.rawAttributes.email, 'Model Customer deve manter email sincronizado com DB');

        const [custCpfCols] = await dataSource.sequelize.query("SHOW COLUMNS FROM customers LIKE 'cpf'");
        assert.equal(custCpfCols.length, 1);
        assert.equal(custCpfCols[0].Null, 'YES');

        const [custCpfIdx] = await dataSource.sequelize.query(
            "SHOW INDEX FROM customers WHERE Column_name = 'cpf' AND Non_unique = 0"
        );
        assert.ok(custCpfIdx.length >= 1, 'Tabela customers deve manter índice UNIQUE em cpf');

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
                        phone: '27988460516',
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
                phone: '27988460517',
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

    it('REG-018: seeder oficial do cardápio SHIMA (41 itens em 8 categorias) deve ser idempotente, respeitar limites de validação e responder no GET /menu/', async () => {
        const menuSeeder = require('../src/seeders/20261129120002-seed-menu-items.js');
        const { MENU_ITEMS } = menuSeeder;

        assert.equal(MENU_ITEMS.length, 41);
        assert.equal(new Set(MENU_ITEMS.map((item) => item.name)).size, 41, 'Nomes do cardápio devem ser únicos');
        assert.deepEqual(
            MENU_ITEMS.map((item) => item.price),
            [
                45, 48, 52, 52,
                70, 70, 75, 92,
                82, 110, 130, 150,
                24, 31, 49,
                41, 61,
                65, 83,
                47, 42,
                33,
                12, 12, 7, 7,
                12, 7, 7, 7, 7,
                4, 3, 10, 10, 8, 12,
                76, 76, 74, 45,
            ]
        );
        assert.deepEqual(
            MENU_ITEMS.map((item) => item.quantity),
            [
                20, 20, 20, 20,
                30, 30, 40, 40,
                30, 50, 70, 70,
                1, 1, 1,
                1, 1,
                1, 1,
                1, 1,
                10,
                1, 1, 1, 1,
                1, 1, 1, 1, 1,
                1, 1, 1, 1, 1, 1,
                40, 40, 40, 20,
            ]
        );

        const categoryCounts = MENU_ITEMS.reduce((acc, item) => {
            acc[item.category] = (acc[item.category] || 0) + 1;
            return acc;
        }, {});
        assert.deepEqual(categoryCounts, {
            'Combos Simples': 4,
            'Combos Classic': 4,
            'Combos Premium': 4,
            Yakisoba: 4,
            Promoções: 7,
            Temaki: 2,
            Entradas: 1,
            Bebidas: 15,
        });

        for (const item of MENU_ITEMS) {
            assert.ok(item.name.length >= 2 && item.name.length <= 120, `name inválido: ${item.name}`);
            assert.ok(item.category.length >= 1 && item.category.length <= 80, `category inválida: ${item.name}`);
            assert.ok(item.ingredients.length >= 1 && item.ingredients.length <= 255, `ingredients > 255: ${item.name}`);
            assert.ok(item.description.length >= 1 && item.description.length <= 255, `description > 255: ${item.name}`);
            assert.ok(Number.isInteger(item.quantity) && item.quantity > 0, `quantity inválida: ${item.name}`);
            assert.ok(Number.isInteger(item.stock) && item.stock >= 0, `stock inválido: ${item.name}`);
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
            assert.equal(dbItems.length, 41, 'Execuções repetidas do seeder não devem duplicar itens');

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
            try {
                fs.symlinkSync('dead-container-9999', lockSymlink);
            } catch (symlinkErr) {
                if (symlinkErr && symlinkErr.code === 'EPERM' && process.platform === 'win32') {
                    // Windows sem privilégio de symlink: valida remoção do arquivo de lock e uso explícito de lstatSync para symlinks quebrados no Linux/Docker
                    fs.writeFileSync(lockSymlink, 'dead-container-9999', 'utf8');
                    const botAuthSource = fs.readFileSync(
                        path.join(rootDir, 'src/cfg/botInternalAuth.js'),
                        'utf8'
                    );
                    assert.ok(botAuthSource.includes('fs.lstatSync(targetPath)'));
                } else {
                    throw symlinkErr;
                }
            }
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
                phone: '27988460520',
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

    it('REG-021: Fase 1 (Caddy HTTPS, trust proxy, helmet, cors whitelist, 3 perfis de rate limit, usuário MySQL shima_app e hardening APP_ENV=production)', async () => {
        const express = require('express');
        const http = require('node:http');
        const { spawnSync } = require('node:child_process');
        const errorHandler = require('../src/middlewares/errorHandler.js');
        const { validateEnv } = require('../src/cfg/validateEnv.js');
        const { resolveDbAppUser, resolveDbAppPassword } = require('../src/cfg/dbAppAuth.js');
        const {
            resolveTrustProxy,
            parseCorsOrigins,
            resolveRateLimits,
            createAuthLimiter,
            createWriteLimiter,
        } = require('../src/middlewares/security.js');

        // 1) trust proxy: hops explícitos (1) e bloqueio de true irrestrito
        const app = require('../app.js');
        assert.equal(app.get('trust proxy'), 1);
        assert.throws(() => resolveTrustProxy({ TRUST_PROXY: 'true' }));
        assert.throws(() => resolveTrustProxy({ TRUST_PROXY: true }));
        assert.equal(resolveTrustProxy({ TRUST_PROXY: '2' }), 2);
        assert.equal(resolveTrustProxy({ TRUST_PROXY: '0' }), false);

        const proxyApp = express();
        proxyApp.set('trust proxy', 1);
        proxyApp.use(app.createLimiter({ windowMs: 60000, limit: 1 }));
        proxyApp.get('/ip', (req, res) => res.status(200).json({ ip: req.ip }));
        proxyApp.use(errorHandler);

        const proxySrv = http.createServer(proxyApp);
        await new Promise((resolve) => proxySrv.listen(0, '127.0.0.1', resolve));
        try {
            const proxyUrl = `http://127.0.0.1:${proxySrv.address().port}/ip`;
            const ip1First = await fetch(proxyUrl, { headers: { 'X-Forwarded-For': '203.0.113.10' } });
            assert.equal(ip1First.status, 200);
            const ip2First = await fetch(proxyUrl, { headers: { 'X-Forwarded-For': '203.0.113.20' } });
            assert.equal(ip2First.status, 200);
            const ip1Second = await fetch(proxyUrl, { headers: { 'X-Forwarded-For': '203.0.113.10' } });
            assert.equal(ip1Second.status, 429);
        } finally {
            await new Promise((resolve) => proxySrv.close(resolve));
        }

        // 2) Helmet + CORS por whitelist no app real
        assert.throws(() => parseCorsOrigins({ CORS_ORIGINS: '*' }));
        assert.throws(() => parseCorsOrigins({ CORS_ORIGINS: 'https://app.com/rota' }));
        assert.deepEqual(parseCorsOrigins({ APP_ENV: 'production' }), []);

        const localDefaultOrigins = parseCorsOrigins({ APP_ENV: 'local' });
        assert.ok(localDefaultOrigins.includes('http://localhost:5500'));
        assert.ok(localDefaultOrigins.includes('http://127.0.0.1:5500'));

        const localCorsApp = express();
        localCorsApp.use(app.createCorsMiddleware({ env: { APP_ENV: 'local' } }));
        localCorsApp.post('/register/', (req, res) => res.status(201).json({ ok: true }));
        localCorsApp.use(errorHandler);

        const localCorsSrv = http.createServer(localCorsApp);
        await new Promise((resolve) => localCorsSrv.listen(0, '127.0.0.1', resolve));
        try {
            const localCorsUrl = `http://127.0.0.1:${localCorsSrv.address().port}`;
            const liveServerPreflight = await fetch(`${localCorsUrl}/register/`, {
                method: 'OPTIONS',
                headers: {
                    Origin: 'http://127.0.0.1:5500',
                    'Access-Control-Request-Method': 'POST',
                    'Access-Control-Request-Headers': 'content-type',
                },
            });
            assert.equal(liveServerPreflight.status, 204);
            assert.equal(
                liveServerPreflight.headers.get('access-control-allow-origin'),
                'http://127.0.0.1:5500'
            );

            const blockedLocalPreflight = await fetch(`${localCorsUrl}/register/`, {
                method: 'OPTIONS',
                headers: {
                    Origin: 'https://malicioso.exemplo.com',
                    'Access-Control-Request-Method': 'POST',
                },
            });
            assert.equal(blockedLocalPreflight.status, 403);
            assert.equal(blockedLocalPreflight.headers.get('access-control-allow-origin'), null);
        } finally {
            if (typeof localCorsSrv.closeAllConnections === 'function') {
                localCorsSrv.closeAllConnections();
            }
            await new Promise((resolve) => localCorsSrv.close(resolve));
        }

        await withEphemeralServer(async (url) => {
            const rootRes = await fetch(`${url}/`);
            assert.equal(rootRes.status, 200);
            assert.equal(rootRes.headers.get('x-content-type-options'), 'nosniff');
            assert.equal(rootRes.headers.get('x-frame-options'), 'SAMEORIGIN');
            assert.ok(
                (rootRes.headers.get('strict-transport-security') || '').includes('max-age=31536000')
            );
            assert.ok(
                (rootRes.headers.get('content-security-policy') || '').includes("default-src 'self'")
            );
            assert.equal(rootRes.headers.get('referrer-policy'), 'no-referrer');
            assert.equal(rootRes.headers.get('cross-origin-resource-policy'), 'cross-origin');
            assert.equal(rootRes.headers.get('x-powered-by'), null);

            // CORS preflight e GET de origem permitida
            const preflightRes = await fetch(`${url}/menu/`, {
                method: 'OPTIONS',
                headers: {
                    Origin: 'http://localhost:5173',
                    'Access-Control-Request-Method': 'GET',
                },
            });
            assert.equal(preflightRes.status, 204);
            assert.equal(
                preflightRes.headers.get('access-control-allow-origin'),
                'http://localhost:5173'
            );

            const allowedOriginRes = await fetch(`${url}/`, {
                headers: { Origin: 'http://localhost:5173' },
            });
            assert.equal(allowedOriginRes.status, 200);
            assert.equal(
                allowedOriginRes.headers.get('access-control-allow-origin'),
                'http://localhost:5173'
            );
            assert.ok(
                (allowedOriginRes.headers.get('access-control-expose-headers') || '').includes(
                    'Authorization'
                )
            );

            // Origem não autorizada -> 403 padronizado
            const blockedOriginRes = await fetch(`${url}/`, {
                headers: { Origin: 'https://malicioso.exemplo.com' },
            });
            assert.equal(blockedOriginRes.status, 403);
            assert.deepEqual(await blockedOriginRes.json(), {
                msg: 'Origem não permitida pela política de CORS.',
                status: 403,
            });
        });

        // 3) Rate Limiting em 3 perfis independentes (leitura 300 / escrita 100 / auth 15)
        assert.deepEqual(resolveRateLimits({}, { isTest: false }), {
            general: 300,
            write: 100,
            auth: 15,
        });
        assert.throws(() => resolveRateLimits({ AUTH_RATE_LIMIT_MAX: '0' }, { isTest: false }));

        const rlApp = express();
        rlApp.use(app.createLimiter({ windowMs: 60000, limit: 6 }));
        rlApp.use(createWriteLimiter({ windowMs: 60000, limit: 2 }));
        const authLimiter = createAuthLimiter({ windowMs: 60000, limit: 1 });
        rlApp.post('/login', authLimiter, (req, res) => res.status(200).json({ ok: true }));
        rlApp.post('/pedidos/', (req, res) => res.status(201).json({ ok: true }));
        rlApp.get('/menu/', (req, res) => res.status(200).json({ ok: true }));
        rlApp.use(errorHandler);

        const rlSrv = http.createServer(rlApp);
        await new Promise((resolve) => rlSrv.listen(0, '127.0.0.1', resolve));
        try {
            const rlUrl = `http://127.0.0.1:${rlSrv.address().port}`;
            assert.equal((await fetch(`${rlUrl}/login`, { method: 'POST' })).status, 200);
            const authBlocked = await fetch(`${rlUrl}/login`, { method: 'POST' });
            assert.equal(authBlocked.status, 429);
            assert.ok((await authBlocked.json()).msg.includes('autenticação'));

            assert.equal((await fetch(`${rlUrl}/pedidos/`, { method: 'POST' })).status, 201);
            assert.equal((await fetch(`${rlUrl}/pedidos/`, { method: 'POST' })).status, 201);
            const writeBlocked = await fetch(`${rlUrl}/pedidos/`, { method: 'POST' });
            assert.equal(writeBlocked.status, 429);
            assert.ok((await writeBlocked.json()).msg.includes('escrita'));

            // Leituras continuam passando após bloqueio de auth e escrita
            assert.equal((await fetch(`${rlUrl}/menu/`)).status, 200);
        } finally {
            await new Promise((resolve) => rlSrv.close(resolve));
        }

        // 4) Hardening de produção, usuário MySQL shima_app, Caddyfile, compose e env:generate
        for (const phase1File of [
            'Caddyfile',
            '.env.production.example',
            'scripts/generateEnvSecrets.js',
            'src/cfg/dbAppAuth.js',
            'src/middlewares/security.js',
        ]) {
            assert.equal(
                fs.existsSync(path.join(rootDir, phase1File)),
                true,
                `Arquivo da Fase 1 ausente: ${phase1File}`
            );
        }

        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        for (const expectedCompose of [
            '127.0.0.1:${DOCKER_API_PORT:-${APP_PORT:-3000}}:3000',
            'ENABLE_SWAGGER: ${ENABLE_SWAGGER:-false}',
            'USE_DB_APP_USER: "true"',
            'IS_MIGRATE_JOB: "true"',
            'caddy:',
            'caddy:2-alpine',
            'Caddyfile:/etc/caddy/Caddyfile:ro',
        ]) {
            assert.ok(
                compose.includes(expectedCompose),
                `docker-compose.yml deve conter ${expectedCompose}`
            );
        }

        const caddyfile = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8');
        assert.ok(caddyfile.includes('reverse_proxy api:3000'));
        assert.ok(caddyfile.includes('{$DOMAIN::80}'));

        assert.equal(resolveDbAppUser({}), 'shima_app');
        assert.throws(() => resolveDbAppUser({ DB_APP_USER: 'root' }));
        assert.throws(() => resolveDbAppPassword({ DB_APP_PASS: 'curta' }));
        assert.throws(() => resolveDbAppPassword({ APP_ENV: 'production' }));
        assert.equal(
            resolveDbAppPassword({ JWTSECRET: 'segredo-local-com-mais-de-32-caracteres-ok' }).length,
            48
        );

        const validProdEnv = {
            APP_ENV: 'production',
            JWTSECRET: '9f4d8c2a1b7e6053d4f8a2c9e1b704589f4d8c2a1b7e6053d4f8a2c9e1b70458',
            SALTROUNDS: '12',
            BOT_INTERNAL_TOKEN: '2c8e4b1a7d39f056e8a1b4d7c209f5362c8e4b1a7d39f056e8a1b4d7c209f536',
            CORS_ORIGINS: 'https://shima.com.br',
            TRUST_PROXY: '1',
            USE_DB_APP_USER: 'true',
            DB_APP_USER: 'shima_app',
            DB_APP_PASS: '7b1d9f4a2e6c0385b9d1a4f7c2e80365b9d1a4f7c2e80365',
        };
        assert.doesNotThrow(() => validateEnv(validProdEnv));
        assert.throws(() => validateEnv({ ...validProdEnv, JWTSECRET: 'a'.repeat(64) }));
        assert.throws(() => validateEnv({ ...validProdEnv, JWTSECRET: 'substitua_com_npm_run_env_generate_minimo_32_caracteres' }));
        assert.throws(() => validateEnv({ ...validProdEnv, BOT_INTERNAL_TOKEN: '' }));
        assert.throws(() => validateEnv({ ...validProdEnv, BOT_INTERNAL_TOKEN: validProdEnv.JWTSECRET }));
        assert.throws(() => validateEnv({ ...validProdEnv, CORS_ORIGINS: '' }));
        assert.throws(() => validateEnv({ ...validProdEnv, DB_APP_PASS: '' }));
        assert.throws(() =>
            validateEnv({
                ...validProdEnv,
                USE_DB_APP_USER: 'false',
                DB_USER: 'root',
                DB_PASS: '7b1d9f4a2e6c0385b9d1a4f7c2e80365b9d1a4f7c2e80365',
            })
        );
        assert.doesNotThrow(() =>
            validateEnv({
                ...validProdEnv,
                IS_MIGRATE_JOB: 'true',
                USE_DB_APP_USER: 'false',
                DB_USER: 'root',
                MYSQL_ROOT_PASSWORD: 'RootProdStrong#2026!9a8b7c',
            })
        );

        const genRes = spawnSync(
            process.execPath,
            [path.join(rootDir, 'scripts/generateEnvSecrets.js')],
            { cwd: rootDir, encoding: 'utf8' }
        );
        assert.equal(genRes.status, 0);
        const generated = Object.fromEntries(
            genRes.stdout
                .split('\n')
                .filter((line) => line && !line.startsWith('#') && line.includes('='))
                .map((line) => {
                    const idx = line.indexOf('=');
                    return [line.slice(0, idx), line.slice(idx + 1)];
                })
        );
        assert.equal(generated.APP_ENV, 'production');
        assert.equal(generated.ENABLE_SWAGGER, 'false');
        assert.equal(generated.JWTSECRET.length, 64);
        assert.equal(generated.BOT_INTERNAL_TOKEN.length, 64);
        assert.notEqual(generated.JWTSECRET, generated.BOT_INTERNAL_TOKEN);
        assert.equal(generated.DB_APP_PASS.length, 48);
        assert.equal(generated.MYSQL_ROOT_PASSWORD.length, 48);
        assert.notEqual(generated.DB_APP_PASS, generated.MYSQL_ROOT_PASSWORD);
        assert.equal(generated.DOMAIN, 'api.shimaoriental.tech');
        assert.equal(
            generated.CORS_ORIGINS,
            'https://shimaoriental.tech,https://www.shimaoriental.tech'
        );
        assert.equal(generated.TRUST_PROXY, '1');
        assert.deepEqual(parseCorsOrigins({ CORS_ORIGINS: generated.CORS_ORIGINS }), [
            'https://shimaoriental.tech',
            'https://www.shimaoriental.tech',
        ]);

        const prodExample = fs.readFileSync(path.join(rootDir, '.env.production.example'), 'utf8');
        assert.ok(prodExample.includes('DOMAIN=api.shimaoriental.tech'));
        assert.ok(
            prodExample.includes('CORS_ORIGINS=https://shimaoriental.tech,https://www.shimaoriental.tech')
        );

        const swaggerSpec = require('../src/docs/swaggerSpec.js');
        assert.ok(
            Array.isArray(swaggerSpec.servers) &&
                swaggerSpec.servers.some((srv) => srv && srv.url === 'https://api.shimaoriental.tech')
        );
    });

    it('REG-022: integridade e idempotência dos novos seeders (customers + addresses, 42 itens do cardápio e orders) sem resíduos antigos', async () => {
        const customerSeeder = require('../src/seeders/20261129120001-seed-customers.js');
        const menuSeeder = require('../src/seeders/20261129120002-seed-menu-items.js');
        const orderSeeder = require('../src/seeders/20261129120003-seed-orders.js');
        const { isValidCpf } = require('../src/middlewares/inputValidator.js');

        // 1) Validação estrutural dos clientes e endereços seedados
        assert.equal(customerSeeder.CUSTOMERS.length, 10);
        assert.equal(
            customerSeeder.CUSTOMERS.filter((c) => c.role === 'admin').length,
            1,
            'Deve existir exatamente 1 administrador no seed de clientes'
        );
        for (const c of customerSeeder.CUSTOMERS) {
            assert.equal(isValidCpf(c.cpf), true, `CPF inválido no seeder: ${c.cpf}`);
            assert.ok(/^\d{8}$/.test(c.structuredAddress.CEP), `CEP inválido no seeder: ${c.cpf}`);
            assert.ok(/^\d{10,11}$/.test(c.phone), `Telefone inválido no seeder: ${c.phone}`);
        }

        // 2) Nenhum item legado (#01..#12) presente no banco
        const legacyItems = await dataSource.Menu_item.findAll({
            where: {
                name: [
                    '#01 Combo Simples (20 peças)',
                    '#02 Combo Simples (20 peças)',
                    '#12 Combo Premium SHIMA (60 peças)',
                ],
            },
            attributes: ['id', 'name'],
        });
        assert.equal(legacyItems.length, 0, 'Itens legados do cardápio antigo não devem permanecer no banco');

        const queryInterface = dataSource.sequelize.getQueryInterface();
        const seededCpfs = customerSeeder.CUSTOMERS.map((c) => c.cpf);
        const [preCustomers] = await dataSource.sequelize.query(
            'SELECT cpf FROM customers WHERE cpf IN (:cpfs)',
            { replacements: { cpfs: seededCpfs } }
        );
        const [preOrderCount] = await dataSource.sequelize.query(
            'SELECT COUNT(*) AS total FROM orders'
        );
        const ordersWereEmpty = Number(preOrderCount[0]?.total || 0) === 0;
        const preCpfSet = new Set(preCustomers.map((r) => r.cpf));
        const cpfsAddedByTest = seededCpfs.filter((cpf) => !preCpfSet.has(cpf));

        try {
            // Executa duas vezes seguidas para comprovar idempotência dos 3 seeders
            await customerSeeder.up(queryInterface, dataSource.Sequelize);
            await customerSeeder.up(queryInterface, dataSource.Sequelize);
            await menuSeeder.up(queryInterface, dataSource.Sequelize);
            await orderSeeder.up(queryInterface, dataSource.Sequelize);
            await orderSeeder.up(queryInterface, dataSource.Sequelize);

            const dbSeededCustomers = await dataSource.Customer.findAll({
                where: { cpf: seededCpfs },
                include: [{ model: dataSource.Address, as: 'addresses' }],
            });
            assert.equal(dbSeededCustomers.length, 10);
            for (const cust of dbSeededCustomers) {
                assert.ok(cust.addresses.length >= 1, `Cliente ${cust.cpf} deve possuir endereço estruturado em addresses`);
            }

            const [orderIntegrity] = await dataSource.sequelize.query(`
                SELECT o.id, o.total_amount, c.id AS cid, m.id AS mid
                FROM orders o
                INNER JOIN customers c ON c.id = o.customer_id
                INNER JOIN menu_items m ON m.id = o.order_items_id
            `);
            assert.ok(orderIntegrity.length >= 26, 'Pedidos seedados devem cobrir o novo cardápio com FKs íntegras');
            for (const row of orderIntegrity) {
                assert.ok(Number(row.total_amount) > 0);
            }
        } finally {
            if (ordersWereEmpty) {
                await dataSource.Order.destroy({ where: {} }).catch(() => {});
            }
            if (cpfsAddedByTest.length > 0) {
                await dataSource.Customer.destroy({ where: { cpf: cpfsAddedByTest } }).catch(() => {});
            }
        }
    });

    it('REG-023: Fase 2 garante /health real fora do rate limit, graceful shutdown, limites Docker e verificação backup/restore', async () => {
        const http = require('node:http');
        const os = require('node:os');
        const { spawnSync } = require('node:child_process');
        const express = require('express');
        const routes = require('../src/routes/index.js');
        const handler404 = require('../src/middlewares/handler404.js');
        const errorHandler = require('../src/middlewares/errorHandler.js');
        const { createLimiter } = require('../src/middlewares/security.js');
        const { setupGracefulShutdown } = require('../src/cfg/gracefulShutdown.js');

        // 1) /health real fora do rate limiter, sem cache e sensível ao estado do banco e shutdown
        let dbMode = 'ok';
        const mockDb = {
            sequelize: {
                authenticate: async () => {
                    if (dbMode === 'down') {
                        throw new Error('ECONNREFUSED');
                    }
                    if (dbMode === 'timeout') {
                        await new Promise((resolve) => setTimeout(resolve, 250));
                    }
                },
            },
        };

        const healthApp = express();
        routes.mountHealthRoute(healthApp, { db: mockDb, timeoutMs: 80 });
        healthApp.use(createLimiter({ limit: 3, windowMs: 60000 }));
        healthApp.get('/ping', (req, res) => res.status(200).json({ ok: true }));
        healthApp.use(handler404);
        healthApp.use(errorHandler);

        const healthServer = await new Promise((resolve) => {
            const srv = healthApp.listen(0, '127.0.0.1', () => resolve(srv));
        });

        try {
            const { port } = healthServer.address();
            const baseUrl = `http://127.0.0.1:${port}`;

            // Mesmo acima do limite (3), /health responde 200 sem cabeçalho de rate limit
            for (let i = 0; i < 5; i += 1) {
                const res = await fetch(`${baseUrl}/health`);
                assert.equal(res.status, 200);
                assert.equal(res.headers.get('cache-control'), 'no-store');
                assert.equal(res.headers.get('ratelimit-limit'), null);
                assert.equal(res.headers.get('x-ratelimit-limit'), null);
                const body = await res.json();
                assert.equal(body.status, 'ok');
                assert.equal(body.database, 'up');
                assert.equal(typeof body.uptime, 'number');
            }

            // Apenas GET/HEAD em /health exato são aceitos
            assert.equal((await fetch(`${baseUrl}/health`, { method: 'POST' })).status, 404);
            assert.equal((await fetch(`${baseUrl}/health/extra`)).status, 404);

            // Rota normal respeita o limiter (com /health/extra = 1 + 2 /ping = 3 passam, próximo bloqueia com 429)
            assert.equal((await fetch(`${baseUrl}/ping`)).status, 200);
            assert.equal((await fetch(`${baseUrl}/ping`)).status, 200);
            assert.equal((await fetch(`${baseUrl}/ping`)).status, 429);

            // Mesmo com IP bloqueado por 429 no restante da API, GET /health continua 200
            assert.equal((await fetch(`${baseUrl}/health`)).status, 200);

            // Banco fora do ar -> 503 database: 'down'
            dbMode = 'down';
            const downRes = await fetch(`${baseUrl}/health`);
            assert.equal(downRes.status, 503);
            assert.equal(downRes.headers.get('cache-control'), 'no-store');
            const downBody = await downRes.json();
            assert.equal(downBody.database, 'down');
            assert.equal(downBody.status, 503);

            // Timeout do authenticate() -> 503 database: 'down'
            dbMode = 'timeout';
            const timeoutRes = await fetch(`${baseUrl}/health`);
            assert.equal(timeoutRes.status, 503);
            assert.equal((await timeoutRes.json()).database, 'down');

            // Encerramento em curso -> 503 database: 'closing'
            dbMode = 'ok';
            healthApp.locals.isShuttingDown = true;
            const closingRes = await fetch(`${baseUrl}/health`);
            assert.equal(closingRes.status, 503);
            assert.equal(closingRes.headers.get('cache-control'), 'no-store');
            assert.equal((await closingRes.json()).database, 'closing');
            healthApp.locals.isShuttingDown = false;
        } finally {
            await new Promise((resolve) => healthServer.close(resolve));
        }

        // 2) Graceful shutdown drena requisição em voo (80ms) antes de fechar DB e sair com 0
        const drainApp = express();
        drainApp.get('/slow', (req, res) => {
            setTimeout(() => res.status(200).json({ finished: true }), 80);
        });
        const drainServer = http.createServer(drainApp);
        await new Promise((resolve) => drainServer.listen(0, '127.0.0.1', resolve));

        let dbClosed = false;
        let exitCode = null;
        const silentLogger = { log: () => {}, error: () => {} };
        const shutdown = setupGracefulShutdown({
            server: drainServer,
            app: drainApp,
            db: {
                sequelize: {
                    close: async () => {
                        dbClosed = true;
                    },
                },
            },
            timeoutMs: 3000,
            logger: silentLogger,
            exit: (code) => {
                exitCode = code;
            },
        });

        const drainPort = drainServer.address().port;
        const slowRequestPromise = fetch(`http://127.0.0.1:${drainPort}/slow`);
        await new Promise((resolve) => setTimeout(resolve, 20));
        const shutdownPromise = shutdown('SIGTERM');
        assert.equal(drainApp.locals.isShuttingDown, true);

        const slowResponse = await slowRequestPromise;
        assert.equal(slowResponse.status, 200);
        assert.deepEqual(await slowResponse.json(), { finished: true });

        await shutdownPromise;
        assert.equal(dbClosed, true);
        assert.equal(exitCode, 0);
        assert.equal(drainServer.listening, false);

        // 3) Graceful shutdown força saída (código 1) se timeout expirar
        let forcedAllClosed = false;
        let forcedExitCode = null;
        const stuckServer = {
            listening: true,
            closeIdleConnections: () => {},
            closeAllConnections: () => {
                forcedAllClosed = true;
            },
            close: () => {
                // Simula conexão travada que nunca invoca o callback
            },
        };
        const stuckShutdown = setupGracefulShutdown({
            server: stuckServer,
            app: { locals: {} },
            db: { sequelize: { close: async () => {} } },
            timeoutMs: 40,
            logger: silentLogger,
            exit: (code) => {
                forcedExitCode = code;
            },
        });
        stuckShutdown('SIGTERM');
        await new Promise((resolve) => setTimeout(resolve, 90));
        assert.equal(forcedAllClosed, true);
        assert.equal(forcedExitCode, 1);

        // 4) Hardening operacional em docker-compose.yml, Dockerfile.api, Caddyfile, ignore e package.json
        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        const dockerfileApi = fs.readFileSync(path.join(rootDir, 'Dockerfile.api'), 'utf8');
        const caddyfile = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8');
        const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
        const dockerignore = fs.readFileSync(path.join(rootDir, '.dockerignore'), 'utf8');
        const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

        assert.match(compose, /--innodb-buffer-pool-size=\$\{MYSQL_BUFFER_POOL_SIZE:-256M\}/);
        assert.match(compose, /init:\s*true/);
        assert.match(compose, /stop_grace_period:\s*15s/);
        assert.ok(compose.includes('http://127.0.0.1:3000/health'));
        for (const limitMem of ['768M', '256M', '1G', '128M']) {
            assert.ok(compose.includes(`memory: ${limitMem}`), `Limite de RAM ${limitMem} esperado no docker-compose.yml`);
        }
        assert.equal((compose.match(/max-size:\s*"10m"/g) || []).length, 5);
        assert.equal((compose.match(/max-file:\s*"3"/g) || []).length, 5);
        assert.ok(dockerfileApi.includes('/health'));
        assert.match(caddyfile, /health_uri\s+\/health/);
        assert.ok(gitignore.includes('backups/'));
        assert.ok(dockerignore.includes('backups'));
        assert.ok(pkg.scripts['db:backup']);
        assert.ok(pkg.scripts['db:restore']);
        assert.ok(pkg.scripts['db:backup:verify']);

        // 5) Scripts de backup/restore rejeitam checksum adulterado e passam na verificação ponta a ponta
        const tmpVerifyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shima-sha-check-'));
        try {
            const fakeGz = path.join(tmpVerifyDir, 'corrupt.sql.gz');
            fs.writeFileSync(fakeGz, 'not-a-valid-gzip');
            fs.writeFileSync(`${fakeGz}.sha256`, `${'0'.repeat(64)}  corrupt.sql.gz\n`);
            const bashExe = resolveBashExecutable();
            const bashEnv = path.isAbsolute(bashExe)
                ? { ...process.env, PATH: `${path.dirname(bashExe)}${path.delimiter}${process.env.PATH || ''}` }
                : process.env;
            const badRestore = spawnSync(bashExe, ['scripts/restore-mysql.sh', fakeGz], {
                cwd: rootDir,
                encoding: 'utf8',
                env: bashEnv,
            });
            assert.notEqual(badRestore.status, 0);
        } finally {
            fs.rmSync(tmpVerifyDir, { recursive: true, force: true });
        }

        const verifyBashExe = resolveBashExecutable();
        const verifyBashEnv = path.isAbsolute(verifyBashExe)
            ? { ...process.env, PATH: `${path.dirname(verifyBashExe)}${path.delimiter}${process.env.PATH || ''}` }
            : process.env;
        const verifyRes = spawnSync(verifyBashExe, ['scripts/verify-backup-restore.sh'], {
            cwd: rootDir,
            encoding: 'utf8',
            env: verifyBashEnv,
            timeout: 60000,
        });
        assert.equal(
            verifyRes.status,
            0,
            `verify-backup-restore.sh falhou (${verifyRes.status}):\n${verifyRes.stdout}\n${verifyRes.stderr}`
        );
        assert.ok(
            (verifyRes.stdout || '').includes('Integridade de backup e restauração confirmada com sucesso.')
        );
    });

    it('REG-024: tabela units (Monte seu Combo), 31 peças base seedadas (39 no catálogo oficial), idempotência do seeder e endpoints /units/ com RBAC', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const unitSeeder = require('../src/seeders/20261129120004-seed-units.js');

        // 1) Model, schema no MySQL e registro em SequelizeMeta
        assert.ok(dataSource.Unit, 'Model Unit deve estar registrado em dataSource');

        const [cols] = await dataSource.sequelize.query('SHOW COLUMNS FROM units');
        assert.deepEqual(
            cols.map((c) => c.Field),
            ['id', 'category', 'name', 'price', 'createdAt', 'updatedAt', 'is_active', 'image_url']
        );

        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261129150000-create-units.js'"
        );
        assert.equal(migrations.length, 1);

        // 2) Garante estado populado e valida idempotência ao executar o seeder duas vezes seguidas
        const qi = dataSource.sequelize.getQueryInterface();
        await unitSeeder.up(qi);
        await unitSeeder.up(qi);

        assert.equal(unitSeeder.UNIT_ITEMS.length, 31);
        const rows = await dataSource.Unit.findAll({
            where: { id: unitSeeder.UNIT_ITEMS.map((item) => item.id) },
            order: [['id', 'ASC']],
        });
        assert.equal(rows.length, 31);

        const expectedCategories = new Set([
            'Sushi',
            'Joy',
            'Maki',
            'Uramaki',
            'Sashimi',
            'Hot',
            'Hot Especial',
        ]);
        const foundCategories = new Set(rows.map((r) => r.category));
        assert.deepEqual(foundCategories, expectedCategories);

        for (let idx = 0; idx < unitSeeder.UNIT_ITEMS.length; idx += 1) {
            const expected = unitSeeder.UNIT_ITEMS[idx];
            const actual = rows[idx];
            assert.equal(actual.id, expected.id);
            assert.equal(actual.category, expected.category);
            assert.equal(actual.name, expected.name);
            assert.equal(typeof actual.price, 'number');
            assert.equal(actual.price, expected.price);
        }

        // 3) Verifica endpoints públicos GET /units/ e bloqueio 401/403 para não-admin
        const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });
        await withEphemeralServer(async (url) => {
            const listRes = await fetch(`${url}/units/`);
            assert.equal(listRes.status, 200);
            const listBody = await listRes.json();
            assert.ok(listBody.length >= 39);
            assert.equal(typeof listBody[0].price, 'number');

            const joyRes = await fetch(`${url}/units/?categoria=Joy`);
            assert.equal(joyRes.status, 200);
            const joyBody = await joyRes.json();
            assert.equal(joyBody.length, 11);
            assert.ok(
                joyBody.some((u) => u.name === 'Joy Doritos'),
                'GET /units/?categoria=Joy deve incluir Joy Doritos'
            );
            const joyCamarao = joyBody.find((u) => u.name === 'Joy Camarão');
            assert.ok(joyCamarao && Number(joyCamarao.price) === 4.5, 'GET /units/?categoria=Joy deve incluir Joy Camarão a R$ 4,50');

            const anonPost = await fetch(`${url}/units/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ category: 'Sushi', name: 'Teste Sem Auth', price: 3.0 }),
            });
            assert.equal(anonPost.status, 401);

            const userPost = await fetch(`${url}/units/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    authorization: `Bearer ${userJwt}`,
                },
                body: JSON.stringify({ category: 'Sushi', name: 'Teste User Comum', price: 3.0 }),
            });
            assert.equal(userPost.status, 403);
        });
    });

    it('REG-025: /menu/pecas e /menu/pecas/:id registrados antes de /menu/:id em menuItemRoutes.js com CRUD completo de unidades e isolamento de menu_items', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');

        // 1) Precedência explícita em menuItemRoutes.js (rotas /menu/pecas registradas antes de /menu/:id)
        const routeSource = fs.readFileSync(
            path.join(rootDir, 'src', 'routes', 'menuItemRoutes.js'),
            'utf8'
        );
        const pecasIndex = routeSource.indexOf('routes.get("/menu/pecas"');
        const menuIdIndex = routeSource.indexOf('routes.get("/menu/:id"');
        assert.ok(pecasIndex !== -1, 'menuItemRoutes.js deve registrar GET /menu/pecas');
        assert.ok(menuIdIndex !== -1, 'menuItemRoutes.js deve registrar GET /menu/:id');
        assert.ok(pecasIndex < menuIdIndex, '/menu/pecas deve ser registrado antes de /menu/:id');

        const regAdminCpf = buildValidCpf(25);
        const hashedPw = await EncryptPassword('RegMenuPecas123!');
        let regAdminId = null;
        let createdUnitId = null;

        try {
            const adminUser = await dataSource.Customer.create({
                name: 'Admin Reg Menu Pecas',
                password: hashedPw,
                cpf: regAdminCpf,
                address: 'Rua Regressão, 250',
                phone: '27988460525',
                role: 'admin',
            });
            regAdminId = adminUser.id;

            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });
            const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // Isolamento: GET /menu/pecas retorna apenas unidades e GET /menu/ apenas menu_items
                const pecasRes = await fetch(`${url}/menu/pecas`);
                assert.equal(pecasRes.status, 200);
                const pecasBody = await pecasRes.json();
                assert.ok(pecasBody.length >= 32);
                assert.ok(pecasBody.every((item) => !Object.prototype.hasOwnProperty.call(item, 'ingredients')));

                const menuRes = await fetch(`${url}/menu/`);
                assert.equal(menuRes.status, 200);
                const menuBody = await menuRes.json();
                assert.ok(menuBody.length >= 26);

                // Bloqueios 401/403
                assert.equal(
                    (await fetch(`${url}/menu/pecas`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ category: 'Sushi', name: 'Teste Sem Auth', price: 3.0 }),
                    })).status,
                    401
                );
                assert.equal(
                    (await fetch(`${url}/menu/pecas`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            authorization: `Bearer ${userJwt}`,
                        },
                        body: JSON.stringify({ category: 'Sushi', name: 'Teste User Comum', price: 3.0 }),
                    })).status,
                    403
                );

                // Ciclo CRUD completo POST -> GET /:id -> PUT /:id -> DELETE /:id
                const createRes = await fetch(`${url}/menu/pecas`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        categoria: 'Joy',
                        nome: `Joy Regressao ${uniqueSuffix}`,
                        preco: 4.9,
                    }),
                });
                assert.equal(createRes.status, 201);
                const createdData = await createRes.json();
                createdUnitId = createdData.id;
                assert.equal(createdData.category, 'Joy');
                assert.equal(createdData.price, 4.9);

                const getOneRes = await fetch(`${url}/menu/pecas/${createdUnitId}`);
                assert.equal(getOneRes.status, 200);
                assert.equal((await getOneRes.json()).name, `Joy Regressao ${uniqueSuffix}`);

                const putRes = await fetch(`${url}/menu/pecas/${createdUnitId}`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ preco: 5.1 }),
                });
                assert.equal(putRes.status, 200);
                assert.equal((await putRes.json()).update, true);

                const delRes = await fetch(`${url}/menu/pecas/${createdUnitId}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(delRes.status, 200);
                createdUnitId = null;

                assert.equal((await fetch(`${url}/menu/pecas/${createdData.id}`)).status, 404);
            });
        } finally {
            if (createdUnitId) {
                await dataSource.Unit.destroy({ where: { id: createdUnitId } }).catch(() => {});
            }
            if (regAdminId) {
                await dataSource.Customer.destroy({ where: { id: regAdminId } }).catch(() => {});
            }
        }
    });

    it('REG-026: Fase 3 garante pool Sequelize (max:15, min:2), índices compostos, paginação e baixa atômica multi-item (LOCK.UPDATE) sem overselling', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');

        // 1) Pool Sequelize configurado conforme Fase 3
        const poolCfg = dataSource.sequelize.config.pool;
        assert.ok(poolCfg);
        assert.equal(poolCfg.max, 15);
        assert.equal(poolCfg.min, 2);
        assert.equal(poolCfg.acquire, 30000);
        assert.equal(poolCfg.idle, 10000);

        // 2) Migrations, tabela order_items e índices no MySQL
        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name IN ('20261129160000-add-performance-indexes.js', '20261129160500-create-order-items.js') ORDER BY name ASC"
        );
        assert.equal(migrations.length, 2);

        const [orderItemCols] = await dataSource.sequelize.query('SHOW COLUMNS FROM order_items');
        assert.deepEqual(
            orderItemCols.map((c) => c.Field),
            ['id', 'order_id', 'menu_item_id', 'quantity', 'unit_price', 'subtotal', 'createdAt', 'updatedAt', 'notes']
        );

        const expectedIndexes = [
            { table: 'orders', name: 'orders_status_id_idx' },
            { table: 'orders', name: 'orders_customer_id_id_idx' },
            { table: 'menu_items', name: 'menu_items_category_idx' },
            { table: 'addresses', name: 'addresses_customer_id_id_idx' },
            { table: 'order_items', name: 'order_items_order_id_idx' },
            { table: 'order_items', name: 'order_items_menu_item_id_idx' },
        ];
        for (const spec of expectedIndexes) {
            const [idxRows] = await dataSource.sequelize.query(`SHOW INDEX FROM \`${spec.table}\``);
            assert.ok(
                idxRows.some((row) => row.Key_name === spec.name),
                `Índice '${spec.name}' esperado na tabela '${spec.table}'`
            );
        }

        // 3) Paginação com distinct + concorrência transacional LOCK.UPDATE (anti-overselling)
        const regAdminCpf = buildValidCpf(26);
        const hashedPw = await EncryptPassword('RegFase3Pass123!');
        let regAdminId = null;
        let itemA = null;
        let itemB = null;
        const createdIds = [];

        try {
            const adminUser = await dataSource.Customer.create({
                name: 'Admin Reg Fase 3',
                password: hashedPw,
                cpf: regAdminCpf,
                address: 'Rua Regressão, 300',
                phone: '27988460526',
                role: 'admin',
            });
            regAdminId = adminUser.id;
            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });
            const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });

            itemA = await dataSource.Menu_item.create({
                name: `Item Conc A ${uniqueSuffix}`,
                category: 'Sushi',
                ingredients: 'Salmão',
                price: 20.0,
                description: 'Controle concorrência A',
                quantity: 1,
                stock: 3,
            });
            itemB = await dataSource.Menu_item.create({
                name: `Item Conc B ${uniqueSuffix}`,
                category: 'Joy',
                ingredients: 'Cream cheese',
                price: 10.0,
                description: 'Controle concorrência B',
                quantity: 1,
                stock: 5,
            });

            await withEphemeralServer(async (url) => {
                // Paginação sem inflação do count (distinct) e retrocompatibilidade sem query params
                const usersPage = await fetch(`${url}/users/?page=1&limit=2`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(usersPage.status, 200);
                const usersBody = await usersPage.json();
                assert.equal(usersBody.data.length, 2);
                assert.equal(usersBody.meta.total, await dataSource.Customer.count());

                const ordersArray = await fetch(`${url}/pedidos/`, {
                    headers: { authorization: `Bearer ${userJwt}` },
                });
                assert.equal(ordersArray.status, 200);
                assert.ok(Array.isArray(await ordersArray.json()));

                // Dispara 2 compras simultâneas pedindo 2 unidades do itemA (estoque 3) + 2 do itemB (estoque 5)
                const makeConcurrentOrder = () =>
                    fetch(`${url}/pedidos/`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            authorization: `Bearer ${userJwt}`,
                        },
                        body: JSON.stringify({
                            order_items: [
                                { menu_item_id: itemA.id, quantity: 2 },
                                { menu_item_id: itemB.id, quantity: 2 },
                            ],
                        }),
                    });

                const [res1, res2] = await Promise.all([makeConcurrentOrder(), makeConcurrentOrder()]);
                const statuses = [res1.status, res2.status].sort((a, b) => a - b);
                assert.deepEqual(statuses, [201, 400], 'Apenas 1 pedido concorrente pode concluir e 1 deve falhar por estoque');

                const winnerRes = res1.status === 201 ? res1 : res2;
                const winnerData = await winnerRes.json();
                createdIds.push(winnerData.id);
                assert.equal(winnerData.total_amount, 60);
                assert.equal(winnerData.order_items.length, 2);

                await itemA.reload();
                await itemB.reload();
                assert.equal(itemA.stock, 1);
                assert.equal(itemB.stock, 3);

                // Cancelamento devolve estoque dos dois itens
                const cancelRes = await fetch(`${url}/pedidos/${winnerData.id}`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ status: 'Cancelado' }),
                });
                assert.equal(cancelRes.status, 200);
                await itemA.reload();
                await itemB.reload();
                assert.equal(itemA.stock, 3);
                assert.equal(itemB.stock, 5);
            });
        } finally {
            if (createdIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdIds } }).catch(() => {});
            }
            const itemIds = [itemA?.id, itemB?.id].filter(Boolean);
            if (itemIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: itemIds } }).catch(() => {});
            }
            if (regAdminId) {
                await dataSource.Customer.destroy({ where: { id: regAdminId } }).catch(() => {});
            }
        }
    });

    it('REG-027: phone UNIQUE (model/MySQL/SequelizeMeta), normalização DDI 55 sem afetar DDD 55 e login por CPF ou telefone', async () => {
        const { sanitizePhone } = require('../src/middlewares/inputValidator.js');

        // 1) Model, coluna anulável (para pedidos em mesa/PDV sem telefone obrigatório), índice UNIQUE e migration registrada em SequelizeMeta
        const phoneAttr = dataSource.Customer.rawAttributes.phone;
        assert.ok(phoneAttr, 'Model Customer deve declarar o atributo phone');
        assert.equal(phoneAttr.allowNull, true);
        assert.equal(phoneAttr.unique, true);

        const [cols] = await dataSource.sequelize.query('SHOW COLUMNS FROM customers');
        const phoneCol = cols.find((c) => c.Field === 'phone');
        assert.ok(phoneCol, 'Coluna phone deve existir em customers');
        assert.equal(phoneCol.Null, 'YES');

        const [indexes] = await dataSource.sequelize.query('SHOW INDEX FROM customers');
        const phoneUniqueIdx = indexes.find(
            (idx) => idx.Key_name === 'customers_phone_unique' && Number(idx.Non_unique) === 0
        );
        assert.ok(phoneUniqueIdx, 'Índice UNIQUE customers_phone_unique deve existir em customers');

        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261130160000-add-unique-phone-to-customers.js'"
        );
        assert.equal(migrations.length, 1);

        // 2) Normalização de DDI 55 sem corromper DDD 55 ou zeros à esquerda
        assert.equal(sanitizePhone('+55 (27) 98846-0527'), '27988460527');
        assert.equal(sanitizePhone('+55 027 98846-0527'), '27988460527');
        assert.equal(sanitizePhone('552733334444'), '2733334444');
        assert.equal(sanitizePhone('55988776655'), '55988776655');
        assert.equal(sanitizePhone('5555988776655'), '55988776655');
        assert.equal(sanitizePhone('(027) 98846-0527'), '27988460527');

        // 3) Fluxo HTTP: unicidade de telefone, bloqueio de CPF+phone simultâneos, anti-enumeração e login por telefone/CPF
        const regCpfA = buildValidCpf(27);
        const regCpfB = buildValidCpf(28);
        const phoneA = '27988460527';
        const phoneDdd55 = '55988776655';
        const createdIds = [];

        try {
            await withEphemeralServer(async (url) => {
                const createA = await fetch(`${url}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: 'Reg Phone A',
                        password: 'SenhaPhone123!',
                        repeatPassword: 'SenhaPhone123!',
                        cpf: regCpfA,
                        phone: '+55 (27) 98846-0527',
                        address: {
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Rua Regressão Phone',
                            numero_casa: '10',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                        },
                    }),
                });
                assert.equal(createA.status, 201);
                const dataA = await createA.json();
                createdIds.push(dataA.user.id);
                assert.equal(dataA.user.phone, phoneA);

                // Tentativa de cadastrar outro CPF com o mesmo telefone (com DDI 55 e máscara) -> 400
                const dupPhoneReg = await fetch(`${url}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: 'Reg Phone Duplicado',
                        password: 'SenhaPhone123!',
                        repeatPassword: 'SenhaPhone123!',
                        cpf: regCpfB,
                        phone: '(027) 98846-0527',
                        address: {
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Rua Regressão Phone',
                            numero_casa: '20',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                        },
                    }),
                });
                assert.equal(dupPhoneReg.status, 400);
                assert.equal((await dupPhoneReg.json()).msg, 'Telefone já cadastrado');

                // Cadastro com DDD 55 preservado
                const createB = await fetch(`${url}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: 'Reg Phone DDD55',
                        password: 'SenhaPhone123!',
                        repeatPassword: 'SenhaPhone123!',
                        cpf: regCpfB,
                        phone: '(55) 98877-6655',
                        address: {
                            CEP: '97010-000',
                            estado: 'RS',
                            rua: 'Rua Santa Maria',
                            numero_casa: '55',
                            bairro: 'Centro',
                            cidade: 'Santa Maria',
                        },
                    }),
                });
                assert.equal(createB.status, 201);
                const dataB = await createB.json();
                createdIds.push(dataB.user.id);
                assert.equal(dataB.user.phone, phoneDdd55);

                // Login por telefone (dígitos puros, máscara e +55) -> 200 com token e user sem password
                for (const phoneInput of [phoneA, '(27) 98846-0527', '+55 (27) 98846-0527']) {
                    const loginPhoneRes = await fetch(`${url}/login`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ phone: phoneInput, password: 'SenhaPhone123!' }),
                    });
                    assert.equal(loginPhoneRes.status, 200);
                    assert.ok(loginPhoneRes.headers.get('authorization'));
                    const loginPhoneJson = await loginPhoneRes.json();
                    assert.ok(loginPhoneJson.token);
                    assert.equal(loginPhoneJson.user.id, dataA.user.id);
                    assert.equal(loginPhoneJson.user.name, 'Reg Phone A');
                    assert.equal(loginPhoneJson.user.password, undefined);
                }

                // Login com DDD 55 e DDI +55 -> 200
                const loginDdd55 = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phone: '+55 (55) 98877-6655', password: 'SenhaPhone123!' }),
                });
                assert.equal(loginDdd55.status, 200);
                const loginDdd55Json = await loginDdd55.json();
                assert.equal(loginDdd55Json.user.id, dataB.user.id);

                // Login por CPF mantém user público e token
                const loginCpfRes = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cpf: regCpfA, password: 'SenhaPhone123!' }),
                });
                assert.equal(loginCpfRes.status, 200);
                const loginCpfJson = await loginCpfRes.json();
                assert.equal(loginCpfJson.user.id, dataA.user.id);
                assert.equal(loginCpfJson.user.password, undefined);

                // PUT /users/:id não permite trocar para telefone de outro cliente
                const dupPhonePut = await fetch(`${url}/users/${dataB.user.id}`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${loginDdd55Json.token}`,
                    },
                    body: JSON.stringify({ phone: phoneA, currentPassword: 'SenhaPhone123!' }),
                });
                assert.equal(dupPhonePut.status, 400);
                assert.equal((await dupPhonePut.json()).msg, 'Telefone já cadastrado');

                // Anti-enumeração uniforme em /login por telefone
                const unknownPhone = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phone: '(27) 91234-5678', password: 'SenhaPhone123!' }),
                });
                assert.equal(unknownPhone.status, 401);

                const wrongPhonePw = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phone: phoneA, password: 'SenhaErrada123!' }),
                });
                assert.equal(wrongPhonePw.status, 401);
                assert.equal((await unknownPhone.json()).msg, (await wrongPhonePw.json()).msg);

                // Enviar cpf e phone juntos no /login deve retornar 400
                const bothFields = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cpf: regCpfA, phone: phoneA, password: 'SenhaPhone123!' }),
                });
                assert.equal(bothFields.status, 400);
            });
        } finally {
            if (createdIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdIds } }).catch(() => {});
            }
        }
    });

    it('REG-028: refresh token em cookie HttpOnly (SHA-256 no MySQL, 7d vs 30d, rotação, detecção de reuso e revogação em /logout)', async () => {
        const crypto = require('node:crypto');
        const { REFRESH_COOKIE_NAME } = require('../src/middlewares/refreshToken.js');

        // 1) Migration registrada e tabela refresh_tokens estruturada
        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261130170000-create-refresh-tokens.js'"
        );
        assert.equal(migrations.length, 1);

        const [cols] = await dataSource.sequelize.query('SHOW COLUMNS FROM refresh_tokens');
        const colNames = cols.map((c) => c.Field);
        for (const expectedCol of ['id', 'customer_id', 'token_hash', 'remember_me', 'expires_at', 'revoked_at', 'replaced_by_hash']) {
            assert.ok(colNames.includes(expectedCol), `Coluna ${expectedCol} deve existir em refresh_tokens`);
        }

        const regCpf = buildValidCpf(29);
        const regPhone = `2798${String(Date.now()).slice(-7)}`;
        const createdIds = [];

        try {
            await withEphemeralServer(async (url) => {
                const createRes = await fetch(`${url}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: 'Reg Refresh',
                        password: 'SenhaRefresh123!',
                        repeatPassword: 'SenhaRefresh123!',
                        cpf: regCpf,
                        phone: regPhone,
                        address: {
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Rua Refresh',
                            numero_casa: '28',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                        },
                    }),
                });
                assert.equal(createRes.status, 201);
                const createdData = await createRes.json();
                const userId = createdData.user.id;
                createdIds.push(userId);

                // 2) rememberMe: false -> Max-Age 7 dias (604800s) e cookie HttpOnly; SameSite=Lax
                const loginShort = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cpf: regCpf, password: 'SenhaRefresh123!', rememberMe: false }),
                });
                assert.equal(loginShort.status, 200);
                const shortCookieLine = (loginShort.headers.getSetCookie() || []).find((c) =>
                    c.startsWith(`${REFRESH_COOKIE_NAME}=`)
                );
                assert.ok(shortCookieLine);
                assert.ok(/httponly/i.test(shortCookieLine));
                assert.ok(/samesite=lax/i.test(shortCookieLine));
                assert.ok(/max-age=604800\b/i.test(shortCookieLine), `Esperava Max-Age=604800, veio: ${shortCookieLine}`);

                // 3) rememberMe: true -> Max-Age 30 dias (2592000s) e hash SHA-256 salvo no MySQL (nunca o token bruto)
                const loginLong = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phone: regPhone, password: 'SenhaRefresh123!', rememberMe: true }),
                });
                assert.equal(loginLong.status, 200);
                const longCookieLine = (loginLong.headers.getSetCookie() || []).find((c) =>
                    c.startsWith(`${REFRESH_COOKIE_NAME}=`)
                );
                assert.ok(longCookieLine);
                assert.ok(/max-age=2592000\b/i.test(longCookieLine), `Esperava Max-Age=2592000, veio: ${longCookieLine}`);
                const longPair = longCookieLine.split(';')[0];
                const rawTokenA = longPair.slice(`${REFRESH_COOKIE_NAME}=`.length);
                const expectedHashA = crypto.createHash('sha256').update(rawTokenA).digest('hex');

                const savedRecordA = await dataSource.Refresh_token.findOne({
                    where: { customer_id: userId, token_hash: expectedHashA },
                });
                assert.ok(savedRecordA, 'Banco deve armazenar o hash SHA-256 do refresh token');
                assert.equal(savedRecordA.remember_me, true);
                assert.notEqual(savedRecordA.token_hash, rawTokenA);
                assert.equal(await dataSource.Refresh_token.findOne({ where: { token_hash: rawTokenA } }), null);

                // 4) Rotação em POST /refresh gera token B e revoga token A com replaced_by_hash
                const refreshRes = await fetch(`${url}/refresh`, {
                    method: 'POST',
                    headers: { Cookie: longPair },
                });
                assert.equal(refreshRes.status, 200);
                const refreshCookieB = (refreshRes.headers.getSetCookie() || []).find((c) =>
                    c.startsWith(`${REFRESH_COOKIE_NAME}=`)
                );
                assert.ok(refreshCookieB);
                const pairB = refreshCookieB.split(';')[0];
                const rawTokenB = pairB.slice(`${REFRESH_COOKIE_NAME}=`.length);
                assert.notEqual(rawTokenB, rawTokenA);
                const expectedHashB = crypto.createHash('sha256').update(rawTokenB).digest('hex');

                await savedRecordA.reload();
                assert.ok(savedRecordA.revoked_at !== null);
                assert.equal(savedRecordA.replaced_by_hash, expectedHashB);

                // 5) Replay do token A revogado dispara detecção de reuso e revoga também token B (401 em ambos)
                const replayRes = await fetch(`${url}/refresh`, {
                    method: 'POST',
                    headers: { Cookie: longPair },
                });
                assert.equal(replayRes.status, 401);

                const blockedBRes = await fetch(`${url}/refresh`, {
                    method: 'POST',
                    headers: { Cookie: pairB },
                });
                assert.equal(blockedBRes.status, 401);

                // 6) Novo login + POST /logout revoga o token no MySQL e limpa o cookie
                const login3 = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cpf: regCpf, password: 'SenhaRefresh123!' }),
                });
                const cookie3 = (login3.headers.getSetCookie() || []).find((c) =>
                    c.startsWith(`${REFRESH_COOKIE_NAME}=`)
                );
                const pair3 = cookie3.split(';')[0];

                const logoutRes = await fetch(`${url}/logout`, {
                    method: 'POST',
                    headers: { Cookie: pair3 },
                });
                assert.equal(logoutRes.status, 200);
                const clearedCookie = (logoutRes.headers.getSetCookie() || []).find((c) =>
                    c.startsWith(`${REFRESH_COOKIE_NAME}=`)
                );
                assert.ok(clearedCookie && /expires=Thu, 01 Jan 1970|max-age=0/i.test(clearedCookie));

                const afterLogout = await fetch(`${url}/refresh`, {
                    method: 'POST',
                    headers: { Cookie: pair3 },
                });
                assert.equal(afterLogout.status, 401);
            });
        } finally {
            if (createdIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdIds } }).catch(() => {});
            }
        }
    });

    it('REG-029: orders.notes (migration/model), status Dinheiro/Cartão vs Pix, acompanhar-whatsapp sem dados sensíveis e notificação automática em PUT /pedidos/:id', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');

        // 1) Migration registrada e coluna orders.notes no MySQL
        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261130180000-add-notes-to-orders.js'"
        );
        assert.equal(migrations.length, 1);

        const [cols] = await dataSource.sequelize.query('SHOW COLUMNS FROM orders');
        assert.ok(cols.some((c) => c.Field === 'notes'), 'Coluna notes deve existir em orders');

        const adminCpf = buildValidCpf(30);
        const hashedAdmin = await EncryptPassword('SenhaAdminReg29!');
        const adminUser = await dataSource.Customer.create({
            name: 'Admin Reg 29',
            password: hashedAdmin,
            cpf: adminCpf,
            address: 'Rua Admin, 10 - Centro',
            phone: '27988460501',
            role: 'admin',
        });

        const clientCpf = buildValidCpf(31);
        const hashedClient = await EncryptPassword('SenhaClientReg29!');
        const clientUser = await dataSource.Customer.create({
            name: 'Cliente Reg 29',
            password: hashedClient,
            cpf: clientCpf,
            address: 'Av. Teste, 55 - Praia do Canto',
            phone: '27988460502',
            role: 'user',
        });

        const createdOrderIds = [];
        const userJwt = await generateToken({ id: clientUser.id, cpf: clientUser.cpf, role: 'user' });
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });

        try {
            await withEphemeralServer(async (url) => {
                // 2) Dinheiro cria Confirmado com notes (enviando 1 confirmação automática sem dados sensíveis); Pix cria Pendente
                mockState.sendMessageCalls.length = 0;
                const cashRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        payment_method: 'Dinheiro',
                        notes: '2x Molho tarê; Troco para R$ 100,00',
                    }),
                });
                assert.equal(cashRes.status, 201);
                const cashOrder = await cashRes.json();
                createdOrderIds.push(cashOrder.id);
                assert.equal(cashOrder.status, 'Confirmado');
                assert.equal(cashOrder.notes, '2x Molho tarê; Troco para R$ 100,00');
                assert.equal(mockState.sendMessageCalls.length, 1);
                const msgAutoConfirm = mockState.sendMessageCalls[0].text;
                assert.ok(msgAutoConfirm.includes(`#${cashOrder.id}`));
                assert.ok(msgAutoConfirm.includes('Confirmado'));
                assert.ok(msgAutoConfirm.includes('2x Molho tarê; Troco para R$ 100,00'));
                assert.equal(msgAutoConfirm.includes(clientCpf), false, 'Mensagem nunca deve expor CPF');
                assert.equal(msgAutoConfirm.includes('SenhaClientReg29'), false);

                const pixRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        payment_method: 'Pix',
                        notes: 'Sem cebolinha',
                    }),
                });
                assert.equal(pixRes.status, 201);
                const pixOrder = await pixRes.json();
                createdOrderIds.push(pixOrder.id);
                assert.equal(pixOrder.status, 'Pendente');

                // 3) Acompanhar pelo WhatsApp bloqueia outro usuário comum (403 anti-IDOR), evita duplicar confirmação já enviada (skipped: true) e envia dados não-sensíveis ao dono para pedido ainda não enviado (Pix)
                const adminOwnRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ order_items_id: tempMenuItemId, payment_method: 'Dinheiro' }),
                });
                const adminOwnOrder = await adminOwnRes.json();
                createdOrderIds.push(adminOwnOrder.id);

                const idorTrack = await fetch(`${url}/pedidos/${adminOwnOrder.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    headers: { authorization: `Bearer ${userJwt}` },
                });
                assert.equal(idorTrack.status, 403);

                mockState.sendMessageCalls.length = 0;
                const cashTrackRes = await fetch(`${url}/pedidos/${cashOrder.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    headers: { authorization: `Bearer ${userJwt}` },
                });
                assert.equal(cashTrackRes.status, 200);
                const cashTrackBody = await cashTrackRes.json();
                assert.equal(cashTrackBody.skipped, true);
                assert.equal(mockState.sendMessageCalls.length, 0);

                const trackRes = await fetch(`${url}/pedidos/${pixOrder.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    headers: { authorization: `Bearer ${userJwt}` },
                });
                assert.equal(trackRes.status, 200);
                assert.equal(mockState.sendMessageCalls.length, 1);
                const msgAcompanhamento = mockState.sendMessageCalls[0].text;
                assert.ok(msgAcompanhamento.includes(`#${pixOrder.id}`));
                assert.ok(msgAcompanhamento.includes('Pendente'));
                assert.ok(msgAcompanhamento.includes('Sem cebolinha'));
                assert.equal(msgAcompanhamento.includes(clientCpf), false, 'Mensagem nunca deve expor CPF');
                assert.equal(msgAcompanhamento.includes('SenhaClientReg29'), false);

                // 4) Admin confirma Pix e depois marca como 'Saiu para entrega': bot notifica em ambas as transições
                mockState.sendMessageCalls.length = 0;
                const confirmPut = await fetch(`${url}/pedidos/${pixOrder.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Confirmado' }),
                });
                assert.equal(confirmPut.status, 200);
                const confirmJson = await confirmPut.json();
                assert.equal(confirmJson.whatsappNotified, true);
                assert.equal(mockState.sendMessageCalls.length, 1);
                assert.ok(mockState.sendMessageCalls[0].text.includes('Confirmado'));
                assert.ok(mockState.sendMessageCalls[0].text.includes('Sem cebolinha'));

                mockState.sendMessageCalls.length = 0;
                const dispatchPut = await fetch(`${url}/pedidos/${pixOrder.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Saiu para entrega' }),
                });
                assert.equal(dispatchPut.status, 200);
                const dispatchJson = await dispatchPut.json();
                assert.equal(dispatchJson.whatsappNotified, true);
                assert.equal(mockState.sendMessageCalls.length, 1);
                assert.ok(mockState.sendMessageCalls[0].text.includes('Pedido Saiu para Entrega!'));
                assert.ok(mockState.sendMessageCalls[0].text.includes('Sem cebolinha'));
                assert.equal(mockState.sendMessageCalls[0].text.includes(clientCpf), false);

                // 5) Se o bot ficar offline, PUT mantém o status atualizado no MySQL e retorna whatsappWarning
                bot.info = null;
                bot.pupPage = null;
                const offlinePut = await fetch(`${url}/pedidos/${cashOrder.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Saiu para entrega' }),
                });
                assert.equal(offlinePut.status, 200);
                const offlineJson = await offlinePut.json();
                assert.equal(offlineJson.update, true);
                assert.equal(offlineJson.whatsappNotified, false);
                assert.ok(offlineJson.whatsappWarning);
            });
        } finally {
            bot.info = { wid: { _serialized: '5527999999999@c.us' } };
            bot.pupPage = {};
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: [adminUser.id, clientUser.id] } }).catch(() => {});
        }
    });

    it('REG-030: hardening de auditoria (customer_id NOT NULL, unit_items + addons server-side, currentPassword/revogação em phone e anti-oracle 403)', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');

        // 1) Migration e coluna customer_id NOT NULL no MySQL
        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261201100000-harden-orders-customer-not-null.js'"
        );
        assert.equal(migrations.length, 1);
        const [cols] = await dataSource.sequelize.query('SHOW COLUMNS FROM orders');
        const customerCol = cols.find((c) => c.Field === 'customer_id');
        assert.equal(customerCol?.Null, 'NO');

        // 2) Pedido somente com unit_items + addons tem total_amount calculado no servidor e customer_id obrigatório
        const clientCpf = buildValidCpf(32);
        const hashedClient = await EncryptPassword('SenhaReg30Client!');
        const clientUser = await dataSource.Customer.create({
            name: 'Cliente Reg 30',
            password: hashedClient,
            cpf: clientCpf,
            address: 'Rua Reg 30, 10',
            phone: '27988460530',
            role: 'user',
        });
        const createdOrderIds = [];
        const unit = await dataSource.Unit.findOne({ order: [['id', 'ASC']] });
        assert.ok(unit, 'Deve existir ao menos uma unidade seedada na tabela units');

        try {
            const { REFRESH_COOKIE_NAME } = require('../src/middlewares/refreshToken.js');
            const clientJwt = await generateToken({ id: clientUser.id, cpf: clientUser.cpf, role: 'user' });
            await withEphemeralServer(async (url) => {
                // Login para emitir refresh token e validar revogação após troca de phone
                const loginRes = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cpf: clientCpf, password: 'SenhaReg30Client!' }),
                });
                const refreshCookie = (loginRes.headers.getSetCookie() || []).find((c) =>
                    c.startsWith(`${REFRESH_COOKIE_NAME}=`)
                );
                const cookiePair = refreshCookie.split(';')[0];

                // unit_items (2x) + addons (1x Wasabi R$ 4,00) ignora total_amount adulterado
                const expectedTotal = Number((Number(unit.price) * 2 + 4.0).toFixed(2));
                const comboRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${clientJwt}` },
                    body: JSON.stringify({
                        unit_items: [{ unit_id: unit.id, quantity: 2 }],
                        addons: [{ name: 'Wasabi', quantity: 1 }],
                        payment_method: 'Pix',
                        total_amount: 0.01,
                    }),
                });
                assert.equal(comboRes.status, 201);
                const comboBody = await comboRes.json();
                createdOrderIds.push(comboBody.id);
                assert.equal(comboBody.total_amount, expectedTotal);
                assert.equal(comboBody.order_items_id, null);
                assert.equal(comboBody.unit_items.length, 1);
                assert.equal(comboBody.addons.length, 1);

                // Anti-oracle 403 uniforme para usuário comum em pedido inexistente vs outro cliente
                const missingOrderRes = await fetch(`${url}/pedidos/9999999`, {
                    headers: { authorization: `Bearer ${clientJwt}` },
                });
                assert.equal(missingOrderRes.status, 403);

                // Despacho sem role admin bloqueado com 403 já no roteador
                const nonAdminDispatch = await fetch(`${url}/pedidos/despachar-ultimo`, {
                    method: 'PATCH',
                    headers: { authorization: `Bearer ${clientJwt}` },
                });
                assert.equal(nonAdminDispatch.status, 403);

                // Alterar phone sem currentPassword -> 400; com currentPassword -> 200 e revoga refresh token
                const noPwPhoneRes = await fetch(`${url}/users/${clientUser.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${clientJwt}` },
                    body: JSON.stringify({ phone: '27988460531' }),
                });
                assert.equal(noPwPhoneRes.status, 400);

                const okPhoneRes = await fetch(`${url}/users/${clientUser.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${clientJwt}` },
                    body: JSON.stringify({ phone: '27988460531', currentPassword: 'SenhaReg30Client!' }),
                });
                assert.equal(okPhoneRes.status, 200);

                const refreshAfterPhone = await fetch(`${url}/refresh`, {
                    method: 'POST',
                    headers: { Cookie: cookiePair },
                });
                assert.equal(refreshAfterPhone.status, 401);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: clientUser.id } }).catch(() => {});
        }
    });

    it('REG-031: cookie HttpOnly shima_access_token autentica com proteção anti-CSRF, DELETE /users/:id exige currentPassword para não-admin e /menu-images bloqueia .svg', async () => {
        const cpfCliente = buildValidCpf(3101);
        const phoneCliente = '27988460535';
        const senhaCliente = 'SenhaReg31Client!';
        const clientUser = await dataSource.Customer.create({
            name: 'Cliente Reg 31',
            password: await EncryptPassword(senhaCliente),
            cpf: cpfCliente,
            address: 'Rua Reg 31, 31 - Centro, Vitória/ES',
            phone: phoneCliente,
            role: 'user',
        });

        let deletedByEndpoint = false;
        try {
            await withEphemeralServer(async (url) => {
                // 1) Login emite ambos os cookies HttpOnly (shima_access_token e shima_refresh_token)
                const loginRes = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cpf: cpfCliente, password: senhaCliente }),
                });
                assert.equal(loginRes.status, 200);
                const setCookies = loginRes.headers.getSetCookie();
                const accessCookie = setCookies.find((c) => c.startsWith('shima_access_token='));
                const refreshCookie = setCookies.find((c) => c.startsWith('shima_refresh_token='));
                assert.ok(accessCookie && accessCookie.includes('HttpOnly'));
                assert.ok(refreshCookie && refreshCookie.includes('HttpOnly'));

                const cookieHeader = `${accessCookie.split(';')[0]}; ${refreshCookie.split(';')[0]}`;

                // 2) GET /users/:id autentica usando apenas o cookie HttpOnly shima_access_token
                const meRes = await fetch(`${url}/users/${clientUser.id}`, {
                    headers: { Cookie: cookieHeader },
                });
                assert.equal(meRes.status, 200);

                // 3) Mutação via cookie com Sec-Fetch-Site: cross-site é bloqueada (403)
                const csrfRes = await fetch(`${url}/users/${clientUser.id}`, {
                    method: 'DELETE',
                    headers: {
                        'Content-Type': 'application/json',
                        Cookie: cookieHeader,
                        'Sec-Fetch-Site': 'cross-site',
                    },
                    body: JSON.stringify({ currentPassword: senhaCliente }),
                });
                assert.equal(csrfRes.status, 403);

                // 4) Auto-exclusão sem currentPassword -> 400; com senha errada -> 401; com senha certa -> 200 e limpa cookies
                const noPwDel = await fetch(`${url}/users/${clientUser.id}`, {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
                    body: JSON.stringify({}),
                });
                assert.equal(noPwDel.status, 400);

                const wrongPwDel = await fetch(`${url}/users/${clientUser.id}`, {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
                    body: JSON.stringify({ currentPassword: 'SenhaErrada31!' }),
                });
                assert.equal(wrongPwDel.status, 401);

                const okDel = await fetch(`${url}/users/${clientUser.id}`, {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
                    body: JSON.stringify({ currentPassword: senhaCliente }),
                });
                assert.equal(okDel.status, 200);
                deletedByEndpoint = true;
                const clearCookies = okDel.headers.getSetCookie();
                assert.ok(clearCookies.some((c) => c.startsWith('shima_access_token=')));
                assert.ok(clearCookies.some((c) => c.startsWith('shima_refresh_token=')));

                // 5) Refresh antigo após exclusão da conta falha com 401
                const refreshAfterDel = await fetch(`${url}/refresh`, {
                    method: 'POST',
                    headers: { Cookie: refreshCookie.split(';')[0] },
                });
                assert.equal(refreshAfterDel.status, 401);
            });
        } finally {
            if (!deletedByEndpoint) {
                await dataSource.Customer.destroy({ where: { id: clientUser.id } }).catch(() => {});
            }
        }
    });

    it('REG-032: migration 20261201120000-sync-entradas-and-bebidas-menu.js registrada em SequelizeMeta, idempotente e servindo Entradas + 15 Bebidas no GET /menu/', async () => {
        const syncMigration = require('../src/migrations/20261201120000-sync-entradas-and-bebidas-menu.js');
        const { TARGET_ITEMS } = syncMigration;

        assert.equal(TARGET_ITEMS.length, 16);

        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261201120000-sync-entradas-and-bebidas-menu.js'"
        );
        assert.equal(migrations.length, 1);

        const queryInterface = dataSource.sequelize.getQueryInterface();
        await syncMigration.up(queryInterface, dataSource.Sequelize);
        await syncMigration.up(queryInterface, dataSource.Sequelize);

        const targetNames = TARGET_ITEMS.map((item) => item.name);
        const dbTargets = await dataSource.Menu_item.findAll({
            where: { name: targetNames },
            order: [['id', 'ASC']],
        });
        assert.equal(dbTargets.length, 16, 'Migration de Entradas e Bebidas deve ser idempotente sem duplicar itens');

        await withEphemeralServer(async (url) => {
            const res = await fetch(`${url}/menu/`);
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.ok(Array.isArray(body));

            const entradas = body.filter((item) => item.category === 'Entradas');
            const bebidas = body.filter((item) => item.category === 'Bebidas');
            assert.ok(entradas.some((item) => item.name === 'Bolinhas de Salmão (10 unidades)' && Number(item.price) === 33));
            assert.ok(bebidas.length >= 15);
            assert.ok(bebidas.some((item) => item.name === 'Guaraná 1,5L' && String(item.description).includes('Guaraná Antarctica')));
            assert.ok(bebidas.some((item) => item.name === 'H2OH! Limão 500ml' && Number(item.price) === 10));
            assert.ok(bebidas.some((item) => item.name === 'H2OH! Limoneto 500ml' && Number(item.price) === 10));
        });
    });

    it('REG-033: bot WhatsApp evita 504 por Chromium congelado (Runtime.callFunctionOn), valida sessão/página, preserva status do pedido se envio falhar e alinha timeouts no Compose', async () => {
        const http = require('node:http');
        const { createBotApp } = require('../src/botApp.js');
        const { resolveBotInternalToken } = require('../src/cfg/botInternalAuth.js');

        // 1) Puppeteer configurado com protocolTimeout e flags anti-throttling/anti-freeze
        assert.ok(
            Number(bot.options?.puppeteer?.protocolTimeout) >= 60000,
            'protocolTimeout do Puppeteer deve estar configurado (>= 60000ms)'
        );
        for (const flag of [
            '--disable-gpu',
            '--disable-software-rasterizer',
            '--disable-background-timer-throttling',
            '--disable-renderer-backgrounding',
            '--disable-backgrounding-occluded-windows',
            '--disable-ipc-flooding-protection',
        ]) {
            assert.ok(
                Array.isArray(bot.options?.puppeteer?.args) &&
                    bot.options.puppeteer.args.includes(flag),
                `puppeteer.args deve incluir ${flag}`
            );
        }

        // 2) docker-compose.yml propaga timeouts alinhados entre api (45s) e bot
        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        for (const expectedEnv of [
            'BOT_HTTP_TIMEOUT_MS: ${BOT_HTTP_TIMEOUT_MS:-45000}',
            'BOT_WAIT_READY_MS: ${BOT_WAIT_READY_MS:-8000}',
            'WHATSAPP_LOOKUP_TIMEOUT_MS: ${WHATSAPP_LOOKUP_TIMEOUT_MS:-12000}',
            'WHATSAPP_SEND_TIMEOUT_MS: ${WHATSAPP_SEND_TIMEOUT_MS:-15000}',
            'PUPPETEER_PROTOCOL_TIMEOUT_MS: ${PUPPETEER_PROTOCOL_TIMEOUT_MS:-120000}',
        ]) {
            assert.ok(
                compose.includes(expectedEnv),
                `docker-compose.yml deve propagar ${expectedEnv}`
            );
        }

        // 3) Se sendMessage falhar com Runtime.callFunctionOn timed out ou estourar WHATSAPP_SEND_TIMEOUT_MS,
        //    o pedido NÃO deve ficar preso como 'Saiu para entrega' no MySQL
        const order = await dataSource.Order.create({
            customer_id: tempCustomerId,
            order_date: new Date(),
            order_items_id: tempMenuItemId,
            total_amount: 55.0,
            status: 'Em preparo',
        });

        const origSendMessage = bot.sendMessage;
        const origGetNumberId = bot.getNumberId;
        const origGetState = bot.getState;
        const origPupPage = bot.pupPage;
        const origInfo = bot.info;
        const prevSendTimeout = process.env.WHATSAPP_SEND_TIMEOUT_MS;
        const prevLookupTimeout = process.env.WHATSAPP_LOOKUP_TIMEOUT_MS;
        const prevStateTimeout = process.env.WHATSAPP_STATE_TIMEOUT_MS;

        try {
            // 3a) Erro real reportado: Runtime.callFunctionOn timed out -> 503 e pedido permanece 'Em preparo'
            bot.sendMessage = async () => {
                throw new Error(
                    "Runtime.callFunctionOn timed out. Increase the 'protocolTimeout' setting in launch/connect calls for a higher timeout if needed."
                );
            };
            await assert.rejects(
                () => dispatchOrderForDelivery(order.id, { adminRole: 'admin' }),
                (err) => err.status === 503
            );
            const afterRuntimeErr = await dataSource.Order.findByPk(order.id);
            assert.equal(afterRuntimeErr.status, 'Em preparo');

            // 3b) sendMessage travado além de WHATSAPP_SEND_TIMEOUT_MS -> 504 controlado e pedido permanece 'Em preparo'
            process.env.WHATSAPP_SEND_TIMEOUT_MS = '60';
            bot.sendMessage = () => new Promise(() => {});
            await assert.rejects(
                () => dispatchOrderForDelivery(order.id, { adminRole: 'admin' }),
                (err) => err.status === 504
            );
            const afterSendTimeout = await dataSource.Order.findByPk(order.id);
            assert.equal(afterSendTimeout.status, 'Em preparo');

            // 3c) Página fechada (pupPage.isClosed() === true) -> 503 imediato
            bot.sendMessage = origSendMessage;
            bot.pupPage = { isClosed: () => true };
            await assert.rejects(
                () => dispatchOrderForDelivery(order.id, { adminRole: 'admin' }),
                (err) => err.status === 503
            );
            bot.pupPage = origPupPage;

            // 3d) Sessão em CONFLICT ou getState() travado -> 503 imediato (não pendura até 504)
            bot.getState = async () => 'CONFLICT';
            await assert.rejects(
                () => dispatchOrderForDelivery(order.id, { adminRole: 'admin' }),
                (err) => err.status === 503
            );

            process.env.WHATSAPP_STATE_TIMEOUT_MS = '50';
            bot.getState = () => new Promise(() => {});
            await assert.rejects(
                () => dispatchOrderForDelivery(order.id, { adminRole: 'admin' }),
                (err) => err.status === 503
            );

            // 3e) Fallback para JID próprio quando getNumberId dá timeout enviando para o próprio número do bot
            bot.getState = async () => 'CONNECTED';
            process.env.WHATSAPP_SEND_TIMEOUT_MS = '2000';
            process.env.WHATSAPP_LOOKUP_TIMEOUT_MS = '50';
            bot.info = { wid: { user: '5527988460599', _serialized: '5527988460599@c.us' } };
            bot.getNumberId = () => new Promise(() => {});

            const selfFallbackRes = await dispatchOrderForDelivery(order.id, {
                adminRole: 'admin',
                phone: '27988460599',
            });
            assert.equal(selfFallbackRes.status, 'Saiu para entrega');
            assert.equal(selfFallbackRes.chatId, '5527988460599@c.us');

            const afterSuccess = await dataSource.Order.findByPk(order.id);
            assert.equal(afterSuccess.status, 'Saiu para entrega');

            // 4) botApp converte 504 de waitUntilBotReady em 503 e rejeita página fechada com 503
            const testEnv = {
                JWTSECRET: 'segredo-reg033-bot-timeout-teste-com-mais-de-32-caracteres',
            };
            const token = resolveBotInternalToken(testEnv);
            const stuckWhatsapp = {
                bot: { info: { wid: { _serialized: '5527988460599@c.us' } }, pupPage: { isClosed: () => true } },
                isWaitingQr: () => false,
                waitUntilBotReady: async () => {
                    throw new BaseError('Tempo esgotado aguardando o WhatsApp ficar pronto.', 504);
                },
                dispatchOrderForDelivery: async () => {
                    throw new Error('Não deve chamar dispatch quando página está fechada');
                },
                getBotDiagnostics: () => ({
                    botReady: false,
                    authenticated: true,
                    qrPending: false,
                    pageClosed: true,
                    waState: 'RECOVERING',
                    readyAt: null,
                    lastError: 'Runtime.callFunctionOn timed out',
                }),
            };
            const botApp = createBotApp({ whatsapp: stuckWhatsapp, env: testEnv, waitReadyMs: 50 });
            const botServer = http.createServer(botApp);
            await new Promise((resolve) => botServer.listen(0, '127.0.0.1', resolve));
            try {
                const baseUrl = `http://127.0.0.1:${botServer.address().port}`;
                const healthRes = await fetch(`${baseUrl}/internal/health`, {
                    headers: { 'x-bot-internal-token': token },
                });
                assert.equal(healthRes.status, 200);
                const healthJson = await healthRes.json();
                assert.equal(healthJson.botReady, false);
                assert.equal(healthJson.pageClosed, true);
                assert.equal(healthJson.waState, 'RECOVERING');

                const dispatchRes = await fetch(`${baseUrl}/internal/dispatch/${order.id}`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-bot-internal-token': token,
                    },
                    body: JSON.stringify({}),
                });
                assert.equal(dispatchRes.status, 503);
            } finally {
                await new Promise((resolve) => botServer.close(resolve));
            }
        } finally {
            bot.sendMessage = origSendMessage;
            bot.getNumberId = origGetNumberId;
            bot.getState = origGetState;
            bot.pupPage = origPupPage;
            bot.info = origInfo;
            if (prevSendTimeout === undefined) delete process.env.WHATSAPP_SEND_TIMEOUT_MS;
            else process.env.WHATSAPP_SEND_TIMEOUT_MS = prevSendTimeout;
            if (prevLookupTimeout === undefined) delete process.env.WHATSAPP_LOOKUP_TIMEOUT_MS;
            else process.env.WHATSAPP_LOOKUP_TIMEOUT_MS = prevLookupTimeout;
            if (prevStateTimeout === undefined) delete process.env.WHATSAPP_STATE_TIMEOUT_MS;
            else process.env.WHATSAPP_STATE_TIMEOUT_MS = prevStateTimeout;
            await dataSource.Order.destroy({ where: { id: order.id } }).catch(() => {});
        }
    });

    it('REG-034: tabelas customer_device_profiles e error_reports sincronizadas, perfil salvo 1x por cliente, relatos com IDs distintos e bloqueio em APP_ENV=production', async () => {
        const [metaRows] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name IN ('20261201150000-create-customer-device-profiles.js', '20261201150500-create-error-reports.js')"
        );
        assert.equal(metaRows.length, 2, 'As migrations de customer_device_profiles e error_reports devem estar em SequelizeMeta');

        const cpfCliente = buildValidCpf(3401);
        const customer = await dataSource.Customer.create({
            name: 'Cliente Reg 34',
            password: await EncryptPassword('SenhaReg34!'),
            cpf: cpfCliente,
            address: 'Rua Reg 34, 34 - Centro, Vitória/ES',
            phone: '27988460534',
            role: 'user',
        });

        const createdReportIds = [];
        try {
            const { generateToken } = require('../src/middlewares/jwToken.js');
            const token = await generateToken({ id: customer.id, cpf: customer.cpf, role: 'user' });
            await withEphemeralServer(async (url) => {
                // 1) /app-config em dev ativa relatos de erro
                const cfgRes = await fetch(`${url}/app-config`);
                assert.equal(cfgRes.status, 200);
                const cfgJson = await cfgRes.json();
                assert.equal(cfgJson.isDevelopment, true);
                assert.equal(cfgJson.errorReportsEnabled, true);

                // 2) Primeiro relato salva perfil de dispositivo no customer_id
                const rep1 = await fetch(`${url}/error-reports/`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({
                        error_type: 'Login',
                        comment: 'Demorou para redirecionar após entrar com WhatsApp.',
                        device_type: 'Android - Xiaomi Redmi Note 13',
                        connection_type: 'Wi-Fi',
                        carrier_or_provider: 'Vivo Fibra',
                    }),
                });
                assert.equal(rep1.status, 201);
                const rep1Json = await rep1.json();
                createdReportIds.push(rep1Json.report.id);

                // 3) Segundo relato omite dispositivo e reaproveita o perfil salvo com novo ID
                const rep2 = await fetch(`${url}/error-reports/`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({
                        error_type: 'WhatsApp',
                        comment: 'Não abriu o resumo no WhatsApp.',
                    }),
                });
                assert.equal(rep2.status, 201);
                const rep2Json = await rep2.json();
                createdReportIds.push(rep2Json.report.id);
                assert.notEqual(rep2Json.report.id, rep1Json.report.id);
                assert.equal(rep2Json.report.device_profile_id, rep1Json.report.device_profile_id);
                assert.equal(rep2Json.report.device_type, 'Android - Xiaomi Redmi Note 13');
                assert.equal(rep2Json.report.connection_type, 'Wi-Fi');
                assert.equal(rep2Json.report.carrier_or_provider, 'Vivo Fibra');

                // 4) Em APP_ENV=production a rota de relatos retorna 404
                const prevAppEnv = process.env.APP_ENV;
                process.env.APP_ENV = 'production';
                try {
                    const blocked = await fetch(`${url}/error-reports/my-device`, {
                        headers: { authorization: `Bearer ${token}` },
                    });
                    assert.equal(blocked.status, 404);
                } finally {
                    if (prevAppEnv === undefined) delete process.env.APP_ENV;
                    else process.env.APP_ENV = prevAppEnv;
                }
            });
        } finally {
            if (createdReportIds.length > 0) {
                await dataSource.Error_report.destroy({ where: { id: createdReportIds } }).catch(() => {});
            }
            await dataSource.Customer_device_profile.destroy({ where: { customer_id: customer.id } }).catch(() => {});
            await dataSource.Customer.destroy({ where: { id: customer.id } }).catch(() => {});
        }
    });

    it('REG-035: fila serializada FIFO no WhatsApp, bypass de getState quando CONNECTED/loading_screen, watchdog inteligente, cache TTL de getNumberId e isolamento de falhas', async () => {
        const whatsappMod = require('../src/cfg/whatsappWeb.js');

        // Cria 4 pedidos pendentes para simular cliques rápidos simultâneos no painel admin
        const createdOrders = [];
        for (let i = 0; i < 4; i++) {
            const o = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: new Date(),
                order_items_id: tempMenuItemId,
                total_amount: 42.5 + i,
                status: 'Em preparo',
            });
            createdOrders.push(o);
        }

        const origSendMessage = bot.sendMessage;
        const origGetNumberId = bot.getNumberId;
        const origGetState = bot.getState;
        const origDestroy = bot.destroy;
        const origPupPage = bot.pupPage;
        const origInfo = bot.info;
        const prevCacheTtl = process.env.WHATSAPP_CHATID_CACHE_TTL_MS;

        try {
            bot.info = { wid: { user: '5527988460599', _serialized: '5527988460599@c.us' } };
            bot.pupPage = { isClosed: () => false };
            bot.emit('ready');

            // 1) Cliques rápidos simultâneos -> fila FIFO executa 1 por vez (concorrência máxima === 1)
            let inFlight = 0;
            let maxConcurrent = 0;
            const sendOrder = [];
            bot.getNumberId = async (digits) => ({ _serialized: `${digits}@c.us` });
            bot.sendMessage = async (chatId, text, options) => {
                inFlight += 1;
                maxConcurrent = Math.max(maxConcurrent, inFlight);
                const match = text.match(/Número do pedido:\* #(\d+)/);
                if (match) sendOrder.push(Number(match[1]));
                await new Promise((r) => setTimeout(r, 35));
                inFlight -= 1;
                return { id: { _serialized: `fifo-${sendOrder.length}` }, body: text, options };
            };

            const batchResults = await Promise.all(
                createdOrders.map((o) =>
                    dispatchOrderForDelivery(o.id, { adminRole: 'admin' })
                )
            );
            assert.equal(batchResults.length, 4);
            assert.ok(batchResults.every((r) => r.status === 'Saiu para entrega'));
            assert.equal(maxConcurrent, 1, 'Fila FIFO deve garantir no máximo 1 envio simultâneo no Chromium');
            assert.deepEqual(
                sendOrder,
                createdOrders.map((o) => o.id),
                'Ordem de execução deve preservar a ordem FIFO de chegada'
            );

            // 2) Bot CONNECTED com loading_screen (96%/99%) e getState lento -> envia sem chamar getState nem bot.destroy
            const orderSync = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: new Date(),
                order_items_id: tempMenuItemId,
                total_amount: 60.0,
                status: 'Em preparo',
            });
            createdOrders.push(orderSync);

            let destroyCalls = 0;
            let getStateCalls = 0;
            bot.destroy = async () => {
                destroyCalls += 1;
            };
            bot.getState = () => {
                getStateCalls += 1;
                return new Promise(() => {}); // simula Chromium ocupado em 99% que demoraria >4s
            };
            bot.emit('loading_screen', 96, 'WhatsApp');
            bot.emit('loading_screen', 99, 'WhatsApp');

            const syncRes = await dispatchOrderForDelivery(orderSync.id, { adminRole: 'admin' });
            assert.equal(syncRes.status, 'Saiu para entrega');
            assert.equal(getStateCalls, 0, 'Não deve bloquear em getState quando já está CONNECTED com página viva');
            assert.equal(destroyCalls, 0, 'Não deve destruir Chromium durante loading_screen 96%/99%');

            // 3) Watchdog inteligente respeita loading_screen recente e não consulta getState nem mata browser
            assert.equal(
                typeof whatsappMod.runWatchdogCheck,
                'function',
                'whatsappWeb.js deve exportar runWatchdogCheck para validação do watchdog'
            );
            const wdWhileSync = await whatsappMod.runWatchdogCheck();
            assert.equal(wdWhileSync.skipped, true);
            assert.equal(wdWhileSync.reason, 'sync_in_progress');
            assert.equal(getStateCalls, 0);
            assert.equal(destroyCalls, 0);

            // 4) Cache TTL (10 min) para getNumberId + limpeza automática em disconnected
            process.env.WHATSAPP_CHATID_CACHE_TTL_MS = '600000';
            assert.equal(typeof whatsappMod.clearChatIdCache, 'function');
            whatsappMod.clearChatIdCache();

            let lookupCount = 0;
            bot.getNumberId = async (digits) => {
                lookupCount += 1;
                return { _serialized: `${digits}@c.us` };
            };
            await sendTextMessage('27988460599', 'Primeira mensagem cache');
            await sendTextMessage('27988460599', 'Segunda mensagem cache');
            assert.equal(lookupCount, 1, 'Segunda chamada dentro do TTL deve reutilizar chatId em cache');

            bot.emit('disconnected', 'TEST_CACHE_INVALIDATION');
            bot.info = { wid: { user: '5527988460599', _serialized: '5527988460599@c.us' } };
            bot.pupPage = { isClosed: () => false };
            bot.emit('ready');

            await sendTextMessage('27988460599', 'Terceira mensagem pós-reconexão');
            assert.equal(lookupCount, 2, 'Desconexão deve limpar cache de chatId e forçar novo lookup');

            // 5) Falha em 1 item da fila NÃO trava o próximo item e preserva status no MySQL
            const orderFail = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: new Date(),
                order_items_id: tempMenuItemId,
                total_amount: 70.0,
                status: 'Em preparo',
            });
            const orderNext = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: new Date(),
                order_items_id: tempMenuItemId,
                total_amount: 80.0,
                status: 'Em preparo',
            });
            createdOrders.push(orderFail, orderNext);

            let attempt = 0;
            bot.sendMessage = async (chatId, text, options) => {
                attempt += 1;
                if (attempt === 1) {
                    throw new BaseError('Falha simulada no primeiro item da fila.', 504);
                }
                return { id: { _serialized: `after-fail-${attempt}` }, body: text, options };
            };

            const [firstSettled, secondSettled] = await Promise.allSettled([
                dispatchOrderForDelivery(orderFail.id, { adminRole: 'admin' }),
                dispatchOrderForDelivery(orderNext.id, { adminRole: 'admin' }),
            ]);
            assert.equal(firstSettled.status, 'rejected');
            assert.equal(firstSettled.reason.status, 504);
            assert.equal(secondSettled.status, 'fulfilled');
            assert.equal(secondSettled.value.status, 'Saiu para entrega');

            const dbFail = await dataSource.Order.findByPk(orderFail.id);
            const dbNext = await dataSource.Order.findByPk(orderNext.id);
            assert.equal(dbFail.status, 'Em preparo', 'Pedido que falhou na fila deve permanecer Em preparo');
            assert.equal(dbNext.status, 'Saiu para entrega', 'Pedido seguinte na fila deve concluir normalmente');
        } finally {
            bot.sendMessage = origSendMessage;
            bot.getNumberId = origGetNumberId;
            bot.getState = origGetState;
            bot.destroy = origDestroy;
            bot.pupPage = origPupPage;
            bot.info = origInfo;
            bot.emit('ready');
            if (typeof whatsappMod.clearChatIdCache === 'function') {
                whatsappMod.clearChatIdCache();
            }
            if (prevCacheTtl === undefined) delete process.env.WHATSAPP_CHATID_CACHE_TTL_MS;
            else process.env.WHATSAPP_CHATID_CACHE_TTL_MS = prevCacheTtl;
            const idsToDelete = createdOrders.map((o) => o.id);
            if (idsToDelete.length > 0) {
                await dataSource.Order.destroy({ where: { id: idsToDelete } }).catch(() => {});
            }
        }
    });

    it('REG-036: destaques da Home (is_featured/featured_order em menu_items, GET /menu/?featured=true) e upload seguro de imagens (/menu/:id/images/upload)', async () => {
        const [metaRows] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261201160000-add-featured-to-menu-items.js'"
        );
        assert.equal(metaRows.length, 1, 'Migration de is_featured/featured_order deve estar em SequelizeMeta');

        const { generateToken } = require('../src/middlewares/jwToken.js');
        const cpfAdmin = buildValidCpf(3601);
        const admin = await dataSource.Customer.create({
            name: 'Admin Reg 36',
            password: await EncryptPassword('SenhaReg36!'),
            cpf: cpfAdmin,
            address: 'Rua Reg 36, 36 - Centro, Vitória/ES',
            phone: '27988460536',
            role: 'admin',
        });

        let createdItemId = null;
        let uploadedImgId = null;
        try {
            const adminToken = await generateToken({ id: admin.id, cpf: admin.cpf, role: 'admin' });
            const validPng = Buffer.from([
                0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
                0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
            ]);

            await withEphemeralServer(async (url) => {
                // 1) Cria combo já marcado como destaque (ordem 1)
                const createRes = await fetch(`${url}/menu/`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        authorization: `Bearer ${adminToken}`,
                    },
                    body: JSON.stringify({
                        name: 'Combo Destaque Reg 36',
                        category: 'Combos Premium',
                        price: 89.9,
                        quantity: 24,
                        stock: 10,
                        is_featured: true,
                        featured_order: 1,
                    }),
                });
                assert.equal(createRes.status, 201);
                const created = await createRes.json();
                createdItemId = created.id;
                assert.equal(created.is_featured, true);
                assert.equal(created.featured_order, 1);

                // 2) Upload sem auth -> 401; arquivo SVG disfarçado -> 400; PNG válido -> 201 e acessível em GET /uploads/menu/...
                const unauthUp = await fetch(`${url}/menu/${createdItemId}/images/upload`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'image/png' },
                    body: validPng,
                });
                assert.equal(unauthUp.status, 401);

                const fakeSvgUp = await fetch(`${url}/menu/${createdItemId}/images/upload`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'image/png',
                        authorization: `Bearer ${adminToken}`,
                    },
                    body: Buffer.from('<svg onload=alert(1)></svg>'),
                });
                assert.equal(fakeSvgUp.status, 400);

                const okUp = await fetch(`${url}/menu/${createdItemId}/images/upload?is_primary=true`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'image/png',
                        authorization: `Bearer ${adminToken}`,
                    },
                    body: validPng,
                });
                assert.equal(okUp.status, 201);
                const uploaded = await okUp.json();
                uploadedImgId = uploaded.id;
                assert.ok(uploaded.url.startsWith('/uploads/menu/'));
                assert.equal(uploaded.is_primary, true);

                // Arquivo acessível via GET com X-Content-Type-Options: nosniff
                const imgGet = await fetch(`${url}${uploaded.url}`);
                assert.equal(imgGet.status, 200);
                assert.equal(imgGet.headers.get('x-content-type-options'), 'nosniff');

                // 3) GET /menu/?featured=true retorna o combo destacado com a foto enviada
                const featRes = await fetch(`${url}/menu/?featured=true`);
                assert.equal(featRes.status, 200);
                const featList = await featRes.json();
                assert.ok(featList.every((item) => item.is_featured === true));
                const found = featList.find((item) => item.id === createdItemId);
                assert.ok(found);
                assert.equal(found.images[0].url, uploaded.url);

                // 4) DELETE /menu-images/:id remove o registro e o arquivo físico do disco
                const delImg = await fetch(`${url}/menu-images/${uploadedImgId}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminToken}` },
                });
                assert.equal(delImg.status, 200);
                uploadedImgId = null;

                const imgAfterDel = await fetch(`${url}${uploaded.url}`);
                assert.equal(imgAfterDel.status, 404);
            });
        } finally {
            if (uploadedImgId) {
                await dataSource.Menu_image.destroy({ where: { id: uploadedImgId } }).catch(() => {});
            }
            if (createdItemId) {
                await dataSource.Menu_item.destroy({ where: { id: createdItemId } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: admin.id } }).catch(() => {});
        }
    });

    it('REG-037: docker-migrate detecta senha divergente (ER_ACCESS_DENIED_ERROR 1045) sem esperar 30 tentativas, mantém retry em ECONNREFUSED e provê script db:sync-root', async () => {
        const { spawnSync } = require('node:child_process');
        const migrateScriptPath = path.join(rootDir, 'scripts/docker-migrate.js');
        const migrateSource = fs.readFileSync(migrateScriptPath, 'utf8');
        assert.ok(
            migrateSource.includes('require.main === module'),
            'scripts/docker-migrate.js deve guardar main() com require.main === module antes de ser importado em testes'
        );

        const { waitForDatabase, isMySQLAccessDeniedError } = require('../scripts/docker-migrate.js');
        assert.equal(typeof waitForDatabase, 'function');
        assert.equal(typeof isMySQLAccessDeniedError, 'function');

        const silentLogger = { log: () => {} };

        // 1) Erro ER_ACCESS_DENIED_ERROR / 1045 falha rápido em 2 tentativas com mensagem orientativa
        let authAttempts = 0;
        await assert.rejects(
            () =>
                waitForDatabase({
                    authenticateFn: async () => {
                        authAttempts += 1;
                        const err = new Error(
                            "Access denied for user 'root'@'172.16.1.3' (using password: YES)"
                        );
                        err.parent = { code: 'ER_ACCESS_DENIED_ERROR', errno: 1045 };
                        throw err;
                    },
                    maxAttempts: 30,
                    retryDelayMs: 5,
                    maxAuthFailures: 2,
                    logger: silentLogger,
                }),
            (err) =>
                err instanceof Error &&
                err.message.includes('MYSQL_ROOT_PASSWORD') &&
                err.message.includes('db:sync-root')
        );
        assert.equal(authAttempts, 2);

        // 2) Erro transitório ECONNREFUSED continua tentando até o MySQL subir
        let connAttempts = 0;
        await waitForDatabase({
            authenticateFn: async () => {
                connAttempts += 1;
                if (connAttempts < 3) {
                    const err = new Error('connect ECONNREFUSED 172.16.1.2:3306');
                    err.parent = { code: 'ECONNREFUSED' };
                    throw err;
                }
            },
            maxAttempts: 10,
            retryDelayMs: 5,
            maxAuthFailures: 2,
            logger: silentLogger,
        });
        assert.equal(connAttempts, 3);

        // 3) Script scripts/sync-mysql-root.sh existe, é seguro (sem down -v), responde --help com 0 e consta no package.json
        const syncScriptPath = path.join(rootDir, 'scripts/sync-mysql-root.sh');
        assert.equal(fs.existsSync(syncScriptPath), true);
        const syncScript = fs.readFileSync(syncScriptPath, 'utf8');
        assert.ok(syncScript.includes('--skip-grant-tables'));
        assert.ok(syncScript.includes('--skip-networking'));
        assert.equal(syncScript.includes('down -v'), false);

        const helpBashExe = resolveBashExecutable();
        const helpBashEnv = path.isAbsolute(helpBashExe)
            ? { ...process.env, PATH: `${path.dirname(helpBashExe)}${path.delimiter}${process.env.PATH || ''}` }
            : process.env;
        const helpRes = spawnSync(helpBashExe, [syncScriptPath, '--help'], {
            cwd: rootDir,
            encoding: 'utf8',
            env: helpBashEnv,
        });
        assert.equal(helpRes.status, 0, `sync-mysql-root.sh --help falhou (${helpRes.status}): ${helpRes.stderr || helpRes.stdout}`);

        const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
        assert.equal(pkg.scripts['db:sync-root'], 'bash ./scripts/sync-mysql-root.sh');
    });

    it('REG-038: contenção de memória/cache do bot (BOT_MEMORY_LIMIT=3G, cleanVolatileChromiumCaches preservando IndexedDB/Cookies) e watchdog sem loop infinito de reinício', async () => {
        const os = require('node:os');
        const whatsappMod = require('../src/cfg/whatsappWeb.js');
        const { cleanVolatileChromiumCaches } = require('../src/cfg/botInternalAuth.js');

        assert.equal(typeof cleanVolatileChromiumCaches, 'function');

        // 1) Limpeza segura de caches voláteis preserva sessão real do WhatsApp
        const tmpAuth = fs.mkdtempSync(path.join(os.tmpdir(), 'shima-reg038-cache-'));
        try {
            const sessionDir = path.join(tmpAuth, 'session-shima');
            const defaultDir = path.join(sessionDir, 'Default');
            const volatileDefault = ['Cache', 'Code Cache', 'GPUCache', 'DawnWebGPUCache', 'DawnGraphiteCache'];
            const volatileSession = ['component_crx_cache', 'WasmTtsEngine', 'OnDeviceHeadSuggestModel'];

            for (const dirName of volatileDefault) {
                const dirPath = path.join(defaultDir, dirName);
                fs.mkdirSync(dirPath, { recursive: true });
                fs.writeFileSync(path.join(dirPath, 'data.bin'), 'cache');
            }
            for (const dirName of volatileSession) {
                const dirPath = path.join(sessionDir, dirName);
                fs.mkdirSync(dirPath, { recursive: true });
                fs.writeFileSync(path.join(dirPath, 'mod.dat'), 'cache');
            }

            const indexedDbDir = path.join(defaultDir, 'IndexedDB');
            const localStorageDir = path.join(defaultDir, 'Local Storage');
            fs.mkdirSync(indexedDbDir, { recursive: true });
            fs.mkdirSync(localStorageDir, { recursive: true });
            fs.writeFileSync(path.join(indexedDbDir, 'wa.ldb'), 'auth');
            fs.writeFileSync(path.join(localStorageDir, 'leveldb'), 'auth');
            fs.writeFileSync(path.join(defaultDir, 'Cookies'), 'auth');

            const removed = cleanVolatileChromiumCaches(tmpAuth);
            assert.ok(removed.length >= 8);
            for (const dirName of volatileDefault) {
                assert.equal(fs.existsSync(path.join(defaultDir, dirName)), false);
            }
            for (const dirName of volatileSession) {
                assert.equal(fs.existsSync(path.join(sessionDir, dirName)), false);
            }
            assert.equal(fs.existsSync(path.join(indexedDbDir, 'wa.ldb')), true);
            assert.equal(fs.existsSync(path.join(localStorageDir, 'leveldb')), true);
            assert.equal(fs.existsSync(path.join(defaultDir, 'Cookies')), true);
        } finally {
            fs.rmSync(tmpAuth, { recursive: true, force: true });
        }

        // 2) Flags de contenção no Puppeteer
        const expectedFlags = [
            '--disk-cache-size=52428800',
            '--media-cache-size=16777216',
            '--disable-component-update',
            '--disable-site-isolation-trials',
            '--js-flags=--max-old-space-size=512',
        ];
        for (const flag of expectedFlags) {
            assert.ok(
                Array.isArray(bot.options?.puppeteer?.args) && bot.options.puppeteer.args.includes(flag),
                `bot.options.puppeteer.args deve incluir ${flag}`
            );
        }

        // 3) Compose, .env.production.example e botServer.js
        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        assert.ok(compose.includes('memory: ${BOT_MEMORY_LIMIT:-3G}'));
        assert.ok(compose.includes('memory: 1G'));

        const prodEnv = fs.readFileSync(path.join(rootDir, '.env.production.example'), 'utf8');
        assert.ok(prodEnv.includes('BOT_MEMORY_LIMIT=3G'));

        const botServerSource = fs.readFileSync(path.join(rootDir, 'src/botServer.js'), 'utf8');
        assert.ok(botServerSource.includes('cleanVolatileChromiumCaches'));
        assert.ok(botServerSource.includes('BOT_SKIP_CACHE_CLEANUP'));

        // 4) Watchdog sem loop infinito de reinício quando getState dá timeout com aba viva
        const origInfo = bot.info;
        const origPupPage = bot.pupPage;
        const origPupBrowser = bot.pupBrowser;
        const origGetState = bot.getState;
        const origDestroy = bot.destroy;
        const prevWdTimeout = process.env.WHATSAPP_WATCHDOG_TIMEOUT_MS;
        const prevSyncGrace = process.env.WHATSAPP_SYNC_GRACE_MS;
        const prevAutoRestart = process.env.WHATSAPP_WATCHDOG_AUTO_RESTART;

        try {
            let destroyCalls = 0;
            bot.info = { wid: { user: '5527988460599', _serialized: '5527988460599@c.us' } };
            bot.pupPage = { isClosed: () => false };
            bot.pupBrowser = { isConnected: () => true };
            bot.destroy = async () => {
                destroyCalls += 1;
            };
            bot.getState = () => new Promise(() => {});
            bot.emit('ready');

            process.env.WHATSAPP_WATCHDOG_TIMEOUT_MS = '25';
            process.env.WHATSAPP_SYNC_GRACE_MS = '1';
            delete process.env.WHATSAPP_WATCHDOG_AUTO_RESTART;
            await new Promise((r) => setTimeout(r, 5));

            for (let i = 0; i < 4; i++) {
                const wd = await whatsappMod.runWatchdogCheck();
                assert.equal(wd.skipped, false);
                assert.equal(wd.ok, false);
                assert.equal(wd.recovered, false);
            }
            assert.equal(destroyCalls, 0);
        } finally {
            bot.info = origInfo;
            bot.pupPage = origPupPage;
            bot.pupBrowser = origPupBrowser;
            bot.getState = origGetState;
            bot.destroy = origDestroy;
            bot.emit('ready');
            if (prevWdTimeout === undefined) delete process.env.WHATSAPP_WATCHDOG_TIMEOUT_MS;
            else process.env.WHATSAPP_WATCHDOG_TIMEOUT_MS = prevWdTimeout;
            if (prevSyncGrace === undefined) delete process.env.WHATSAPP_SYNC_GRACE_MS;
            else process.env.WHATSAPP_SYNC_GRACE_MS = prevSyncGrace;
            if (prevAutoRestart === undefined) delete process.env.WHATSAPP_WATCHDOG_AUTO_RESTART;
            else process.env.WHATSAPP_WATCHDOG_AUTO_RESTART = prevAutoRestart;
        }
    });

    it('REG-039: taxas de entrega (80 bairros Vitória + Vila Velha vazia), ViaCEP (GET /cep/:cep), endereços nomeados e seleção em pedidos', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const { setViaCepFetcher, resetViaCepFetcher } = require('../src/cfg/viaCep.js');
        const { formatOrderMessage, formatDispatchMessage } = require('../src/cfg/whatsappWeb.js');

        // 1) Migrations aplicadas e estado inicial exato de cities / delivery_fees
        const [metaRows] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name IN ('20261201170000-create-cities-and-delivery-fees.js', '20261201171000-add-name-to-addresses.js', '20261201172000-add-delivery-fields-to-orders.js') ORDER BY name ASC"
        );
        assert.equal(metaRows.length, 3);

        const cities = await dataSource.City.findAll({ order: [['id', 'ASC']] });
        assert.deepEqual(
            cities.map((c) => c.name),
            ['Vitória', 'Vila Velha']
        );
        const vitoriaCity = cities[0];
        const vilaVelhaCity = cities[1];
        assert.equal(await dataSource.Delivery_fee.count({ where: { city_id: vitoriaCity.id } }), 80);
        assert.equal(await dataSource.Delivery_fee.count({ where: { city_id: vilaVelhaCity.id } }), 0);

        const regAdminCpf = buildValidCpf(39);
        const regOtherCpf = buildValidCpf(40);
        const hashedPw = await EncryptPassword('Reg039Pass123!');
        let regAdminId = null;
        let regOtherId = null;
        const createdAddrIds = [];
        const createdOrderIds = [];

        try {
            const adminUser = await dataSource.Customer.create({
                name: 'Admin REG039',
                password: hashedPw,
                cpf: regAdminCpf,
                address: 'Rua Reg, 39',
                phone: '27988460539',
                role: 'admin',
            });
            regAdminId = adminUser.id;

            const otherUser = await dataSource.Customer.create({
                name: 'Outro REG039',
                password: hashedPw,
                cpf: regOtherCpf,
                address: 'Rua Outro, 40',
                phone: '27988460540',
                role: 'user',
            });
            regOtherId = otherUser.id;

            const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });
            const otherJwt = await generateToken({ id: regOtherId, cpf: regOtherCpf, role: 'user' });
            const adminJwt = await generateToken({ id: regAdminId, cpf: regAdminCpf, role: 'admin' });

            setViaCepFetcher(async (url) => {
                if (url.includes('/29045900/')) {
                    return {
                        ok: true,
                        status: 200,
                        async json() {
                            return {
                                cep: '29045-900',
                                logradouro: 'Av. Maruípe',
                                complemento: '',
                                bairro: "Joana D'Arc",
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
                return { ok: true, status: 200, async json() { return { erro: true }; } };
            });

            await withEphemeralServer(async (url) => {
                // 2) GET /cep/:cep normaliza JOANA D'ARC -> JOANA D´ARC (R$ 6,00) e isola Centro/Vila Velha (a combinar)
                const vixCepRes = await fetch(`${url}/cep/29045-900`);
                assert.equal(vixCepRes.status, 200);
                const vixCepJson = await vixCepRes.json();
                assert.equal(vixCepJson.delivery.covered, true);
                assert.equal(vixCepJson.delivery.fee, 6);
                assert.equal(vixCepJson.delivery.region, 'IV - Maruípe');

                const vvCepRes = await fetch(`${url}/cep/29100-001`);
                assert.equal(vvCepRes.status, 200);
                const vvCepJson = await vvCepRes.json();
                assert.equal(vvCepJson.delivery.covered, false);
                assert.equal(vvCepJson.delivery.to_be_arranged, true);
                assert.equal(vvCepJson.delivery.fee, null);

                // 3) Auto-preenchimento ViaCEP + nomes em múltiplos endereços
                const addr1Res = await fetch(`${url}/addresses/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({ name: 'Consultório', CEP: '29045-900', numero_casa: '88' }),
                });
                assert.equal(addr1Res.status, 201);
                const addr1 = await addr1Res.json();
                createdAddrIds.push(addr1.id);
                assert.equal(addr1.name, 'Consultório');
                assert.equal(addr1.rua, 'Av. Maruípe');
                assert.equal(addr1.cidade, 'Vitória');

                const addr2Res = await fetch(`${url}/addresses/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({ apelido: 'Praia VV', CEP: '29100-001', numero_casa: '15' }),
                });
                assert.equal(addr2Res.status, 201);
                const addr2 = await addr2Res.json();
                createdAddrIds.push(addr2.id);
                assert.equal(addr2.name, 'Praia VV');
                assert.equal(addr2.cidade, 'Vila Velha');

                const otherAddrRes = await fetch(`${url}/addresses/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${otherJwt}` },
                    body: JSON.stringify({
                        name: 'Casa Outro',
                        CEP: '29010-000',
                        estado: 'ES',
                        rua: 'Rua Terceiro',
                        numero_casa: '1',
                        bairro: 'Centro',
                        cidade: 'Vitória',
                    }),
                });
                assert.equal(otherAddrRes.status, 201);
                const otherAddr = await otherAddrRes.json();
                createdAddrIds.push(otherAddr.id);

                // 4) Pedido com address_id coberto soma taxa (49.9 + 6.0 = 55.9) ignorando total forjado
                const orderCoveredRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        address_id: addr1.id,
                        deliveryFee: 0,
                        total_amount: 1,
                    }),
                });
                assert.equal(orderCoveredRes.status, 201);
                const orderCovered = await orderCoveredRes.json();
                createdOrderIds.push(orderCovered.id);
                assert.equal(orderCovered.delivery_fee, 6);
                assert.equal(orderCovered.delivery_fee_to_be_arranged, false);
                assert.equal(orderCovered.total_amount, 55.9);

                // 5) Pedido em Vila Velha não bloqueia e marca a combinar
                const orderVvRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        address_id: addr2.id,
                    }),
                });
                assert.equal(orderVvRes.status, 201);
                const orderVv = await orderVvRes.json();
                createdOrderIds.push(orderVv.id);
                assert.equal(orderVv.delivery_fee, 0);
                assert.equal(orderVv.delivery_fee_to_be_arranged, true);
                assert.equal(orderVv.total_amount, 49.9);

                // 6) Anti-IDOR em address_id -> 403
                const idorOrderRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        address_id: otherAddr.id,
                    }),
                });
                assert.equal(idorOrderRes.status, 403);

                // 7) Formatação WhatsApp sem dupla contagem + A combinar
                const fullCovered = await orderServices.getOrderWithDetailsById(orderCovered.id);
                const msgCovered = formatOrderMessage(fullCovered);
                assert.ok(msgCovered.includes('[Consultório]'));
                assert.ok(msgCovered.includes('💰 *Preço:* R$ 49,90'));
                assert.ok(msgCovered.includes('🛵 *Taxa de entrega:* R$ 6,00'));
                assert.ok(msgCovered.includes('🧾 *Total:* R$ 55,90'));

                const fullVv = await orderServices.getOrderWithDetailsById(orderVv.id);
                const msgVv = formatDispatchMessage(fullVv);
                assert.ok(msgVv.includes('[Praia VV]'));
                assert.ok(msgVv.includes('🛵 *Taxa de entrega:* A combinar'));
                assert.ok(msgVv.includes('🧾 *Total:* R$ 49,90'));

                // Verifica leitura admin via GET /pedidos/:id
                const checkAdmin = await fetch(`${url}/pedidos/${orderCovered.id}`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(checkAdmin.status, 200);
            });
        } finally {
            resetViaCepFetcher();
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdAddrIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddrIds } }).catch(() => {});
            }
            if (regAdminId || regOtherId) {
                await dataSource.Customer.destroy({
                    where: { id: [regAdminId, regOtherId].filter(Boolean) },
                }).catch(() => {});
            }
        }
    });

    it('REG-040: Caddyfile libera /favicon.ico na whitelist pública mantendo caminhos sensíveis bloqueados com 404', () => {
        const caddyfile = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8');
        const allowedMatch = caddyfile.match(/@allowed\s*\{[\s\S]*?\}/);
        assert.ok(allowedMatch, 'Caddyfile deve definir @allowed');
        assert.ok(allowedMatch[0].includes('/favicon.ico'), '@allowed deve incluir /favicon.ico');
        assert.ok(caddyfile.includes('@blocked'));
        assert.ok(caddyfile.includes('/tests/*'));
        assert.ok(caddyfile.includes('/deploy/*'));
        assert.ok(caddyfile.includes('*.sql'));
        assert.ok(caddyfile.includes('respond @blocked 404'));
    });

    it('REG-041: migration 20261201180000-sync-promocoes-menu.js sincroniza categoria Promoções (4 novos combos + 3 Yakisobas + 10 Hot) com idempotência e preservando stock', async () => {
        const promoMigration = require('../src/migrations/20261201180000-sync-promocoes-menu.js');
        const { TARGET_ITEMS } = promoMigration;

        assert.equal(TARGET_ITEMS.length, 7);
        const byName = new Map(TARGET_ITEMS.map((item) => [item.name, item]));
        assert.equal(byName.get('Combo Diário de 40 Peças 1')?.price, 76);
        assert.equal(byName.get('Combo Diário de 40 Peças 1')?.quantity, 40);
        assert.ok(byName.get('Combo Diário de 40 Peças 1')?.ingredients.includes('5 Sushi Kani'));
        assert.equal(byName.get('Combo Diário de 40 Peças 2')?.price, 76);
        assert.equal(byName.get('Combo Diário de 40 Peças 2')?.quantity, 40);
        assert.equal(byName.get('Combo Diário de Hots (40 peças)')?.price, 74);
        assert.equal(byName.get('Combo Diário de Hots (40 peças)')?.ingredients, '40 Hot Philadelphia');
        assert.equal(byName.get('Combo Diário de Hots Pequeno (20 peças)')?.price, 45);
        assert.equal(byName.get('Combo Diário de Hots Pequeno (20 peças)')?.ingredients, '20 Hot Philadelphia');
        assert.equal(byName.get('Yakisoba Médio + 10 Hot Philadelphia')?.category, 'Promoções');
        assert.equal(byName.get('Yakisoba Grande + 10 Hot Philadelphia')?.category, 'Promoções');
        assert.equal(byName.get('Yakisoba Família + 10 Hot Philadelphia')?.category, 'Promoções');

        const queryInterface = dataSource.sequelize.getQueryInterface();
        await promoMigration.up(queryInterface, dataSource.Sequelize);
        await promoMigration.up(queryInterface, dataSource.Sequelize);

        const promoItems = await dataSource.Menu_item.findAll({
            where: { name: TARGET_ITEMS.map((i) => i.name) },
            order: [['id', 'ASC']],
        });
        assert.equal(promoItems.length, 7);
        for (const row of promoItems) {
            assert.equal(row.category, 'Promoções');
        }
    });

    it('REG-042: admin pode zerar estoque em PUT /menu/:id bloqueando pedido (400) e cliente com estoque positivo abate -1 por item', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const regAdminCpf = buildValidCpf(420);
        const hashedPw = await EncryptPassword('StockReg123!');
        let regAdminId = null;
        let stockMenuId = null;
        const createdOrderIds = [];

        try {
            const admin = await dataSource.Customer.create({
                name: 'Admin Estoque Reg',
                password: hashedPw,
                cpf: regAdminCpf,
                address: 'Rua Admin Estoque, 1',
                phone: `2799${String(Date.now()).slice(-7)}`,
                role: 'admin',
            });
            regAdminId = admin.id;

            const item = await dataSource.Menu_item.create({
                name: `Combo Estoque ${uniqueSuffix}`,
                category: 'Promoções',
                ingredients: 'Hot Philadelphia',
                price: 45,
                description: 'Item teste estoque',
                quantity: 20,
                stock: 5,
            });
            stockMenuId = item.id;

            const adminJwt = await generateToken({ id: admin.id, cpf: admin.cpf, role: 'admin' });
            const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // Admin zera estoque para 0
                const zeroRes = await fetch(`${url}/menu/${stockMenuId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ stock: 0 }),
                });
                assert.equal(zeroRes.status, 200);

                // Cliente tenta pedir item zerado -> 400 sem criar pedido
                const failOrder = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({ order_items: [{ menu_item_id: stockMenuId, quantity: 1 }], payment_method: 'Pix' }),
                });
                assert.equal(failOrder.status, 400);
                const failBody = await failOrder.json();
                assert.ok(failBody.msg.includes('Disponível: 0, solicitado: 1'));

                // Admin repõe estoque para 3
                const restockRes = await fetch(`${url}/menu/${stockMenuId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ stock: 3 }),
                });
                assert.equal(restockRes.status, 200);

                // Pedido 1 (qty 1): stock 3 -> 2
                const ok1 = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({ order_items: [{ menu_item_id: stockMenuId, quantity: 1 }], payment_method: 'Pix' }),
                });
                assert.equal(ok1.status, 201);
                createdOrderIds.push((await ok1.json()).id);
                assert.equal((await dataSource.Menu_item.findByPk(stockMenuId)).stock, 2);

                // Pedido 2 (qty 2): stock 2 -> 0
                const ok2 = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({ order_items: [{ menu_item_id: stockMenuId, quantity: 2 }], payment_method: 'Pix' }),
                });
                assert.equal(ok2.status, 201);
                createdOrderIds.push((await ok2.json()).id);
                assert.equal((await dataSource.Menu_item.findByPk(stockMenuId)).stock, 0);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (stockMenuId) {
                await dataSource.Menu_item.destroy({ where: { id: stockMenuId } }).catch(() => {});
            }
            if (regAdminId) {
                await dataSource.Customer.destroy({ where: { id: regAdminId } }).catch(() => {});
            }
        }
    });

    it('REG-043: abrir/fechar restaurante (/store/status + /app-config) e middleware exclusivo bloqueiam pedidos de cliente sem travar outras rotas nem admin', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const regAdminCpf = buildValidCpf(430);
        const hashedPw = await EncryptPassword('StoreReg123!');
        let regAdminId = null;
        const createdOrderIds = [];
        const createdAddrIds = [];

        try {
            const admin = await dataSource.Customer.create({
                name: 'Admin Loja Reg',
                password: hashedPw,
                cpf: regAdminCpf,
                address: 'Rua Loja, 1',
                phone: `2799${String(Date.now() + 100).slice(-7)}`,
                role: 'admin',
            });
            regAdminId = admin.id;
            const adminJwt = await generateToken({ id: admin.id, cpf: admin.cpf, role: 'admin' });
            const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // Cliente comum não pode fechar a loja (403)
                const userCloseRes = await fetch(`${url}/store/status`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({ is_open: false }),
                });
                assert.equal(userCloseRes.status, 403);

                // Admin fecha o restaurante
                const adminCloseRes = await fetch(`${url}/store/status`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_open: false }),
                });
                assert.equal(adminCloseRes.status, 200);
                const closedStatus = await adminCloseRes.json();
                assert.equal(closedStatus.is_open, false);

                // GET /store/status e GET /app-config refletem restaurante fechado
                const statusRes = await fetch(`${url}/store/status`);
                assert.equal(statusRes.status, 200);
                assert.equal((await statusRes.json()).is_open, false);

                const cfgRes = await fetch(`${url}/app-config`);
                assert.equal(cfgRes.status, 200);
                assert.equal((await cfgRes.json()).restaurantOpen, false);

                const beforeStock = (await dataSource.Menu_item.findByPk(tempMenuItemId)).stock;

                // Cliente tenta pedido normal com loja fechada -> 403 RESTAURANT_CLOSED sem mexer no estoque
                const blockedOrderRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items: [{ menu_item_id: tempMenuItemId, quantity: 1 }],
                        payment_method: 'Dinheiro',
                    }),
                });
                assert.equal(blockedOrderRes.status, 403);
                const blockedBody = await blockedOrderRes.json();
                assert.equal(blockedBody.code, 'RESTAURANT_CLOSED');
                assert.equal(blockedBody.restaurant_open, false);
                assert.equal(blockedBody.can_preorder, true);
                assert.equal((await dataSource.Menu_item.findByPk(tempMenuItemId)).stock, beforeStock);

                // Rotas que NÃO enviam pedido continuam funcionando normalmente com loja fechada
                assert.equal((await fetch(`${url}/menu/`)).status, 200);
                assert.equal((await fetch(`${url}/pedidos/`, { headers: { authorization: `Bearer ${userJwt}` } })).status, 200);
                assert.equal((await fetch(`${url}/users/${tempCustomerId}`, { headers: { authorization: `Bearer ${userJwt}` } })).status, 200);
                const addrCreate = await fetch(`${url}/addresses/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        name: 'Loja Fechada End',
                        CEP: '29010000',
                        estado: 'ES',
                        rua: 'Rua Normal',
                        numero_casa: '12',
                        bairro: 'Centro',
                        cidade: 'Vitória',
                    }),
                });
                assert.equal(addrCreate.status, 201);
                createdAddrIds.push((await addrCreate.json()).id);

                // Admin consegue registrar pedido manual mesmo com loja fechada
                const adminOrderRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        customer_id: tempCustomerId,
                        order_items: [{ menu_item_id: tempMenuItemId, quantity: 1 }],
                        payment_method: 'Dinheiro',
                    }),
                });
                assert.equal(adminOrderRes.status, 201);
                createdOrderIds.push((await adminOrderRes.json()).id);
            });
        } finally {
            await dataSource.Store_setting.update({ is_open: true, closed_message: null }, { where: { id: 1 } }).catch(() => {});
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdAddrIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddrIds } }).catch(() => {});
            }
            if (regAdminId) {
                await dataSource.Customer.destroy({ where: { id: regAdminId } }).catch(() => {});
            }
        }
    });

    it('REG-044: encomenda com restaurante fechado nasce Pendente mesmo em Dinheiro/Cartão, abate e restaura estoque e normaliza ao reabrir', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const regAdminCpf = buildValidCpf(440);
        const hashedPw = await EncryptPassword('PreorderReg123!');
        let regAdminId = null;
        let promoMenuId = null;
        const createdOrderIds = [];

        try {
            const admin = await dataSource.Customer.create({
                name: 'Admin Encomenda Reg',
                password: hashedPw,
                cpf: regAdminCpf,
                address: 'Rua Encomenda, 1',
                phone: `2799${String(Date.now() + 200).slice(-7)}`,
                role: 'admin',
            });
            regAdminId = admin.id;
            const item = await dataSource.Menu_item.create({
                name: `Combo Encomenda ${uniqueSuffix}`,
                category: 'Promoções',
                ingredients: 'Hot Philadelphia',
                price: 76,
                description: 'Combo encomenda teste',
                quantity: 40,
                stock: 5,
            });
            promoMenuId = item.id;

            const adminJwt = await generateToken({ id: admin.id, cpf: admin.cpf, role: 'admin' });
            const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // Fecha restaurante
                await fetch(`${url}/store/status`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_open: false }),
                });

                // Encomenda em Dinheiro -> 201 com status 'Pendente' e is_preorder: true
                const preDinheiroRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items: [{ menu_item_id: promoMenuId, quantity: 1 }],
                        payment_method: 'Dinheiro',
                        is_preorder: true,
                        preorder_note: 'Para amanhã às 19h',
                    }),
                });
                assert.equal(preDinheiroRes.status, 201);
                const preDinheiro = await preDinheiroRes.json();
                createdOrderIds.push(preDinheiro.id);
                assert.equal(preDinheiro.is_preorder, true);
                assert.equal(preDinheiro.preorder_note, 'Para amanhã às 19h');
                assert.equal(preDinheiro.status, 'Pendente');
                assert.equal((await dataSource.Menu_item.findByPk(promoMenuId)).stock, 4);

                // Encomenda em Cartão Crédito -> também nasce 'Pendente'
                const preCartaoRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items: [{ menu_item_id: promoMenuId, quantity: 1 }],
                        payment_method: 'Cartão Crédito',
                        is_preorder: true,
                    }),
                });
                assert.equal(preCartaoRes.status, 201);
                const preCartao = await preCartaoRes.json();
                createdOrderIds.push(preCartao.id);
                assert.equal(preCartao.is_preorder, true);
                assert.equal(preCartao.status, 'Pendente');
                assert.equal((await dataSource.Menu_item.findByPk(promoMenuId)).stock, 3);

                // Cancelar encomenda 2 restaura estoque (3 -> 4)
                const cancelPreRes = await fetch(`${url}/pedidos/${preCartao.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Cancelado' }),
                });
                assert.equal(cancelPreRes.status, 200);
                assert.equal((await dataSource.Menu_item.findByPk(promoMenuId)).stock, 4);

                // Admin aprova encomenda 1 -> Confirmado
                const confirmPreRes = await fetch(`${url}/pedidos/${preDinheiro.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Confirmado' }),
                });
                assert.equal(confirmPreRes.status, 200);

                // Admin reabre restaurante -> pedido normal em Dinheiro volta a ser Confirmado automaticamente
                const reopenRes = await fetch(`${url}/store/status`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_open: true }),
                });
                assert.equal(reopenRes.status, 200);

                const normalOrderRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items: [{ menu_item_id: promoMenuId, quantity: 1 }],
                        payment_method: 'Dinheiro',
                    }),
                });
                assert.equal(normalOrderRes.status, 201);
                const normalOrder = await normalOrderRes.json();
                createdOrderIds.push(normalOrder.id);
                assert.equal(normalOrder.is_preorder, false);
                assert.equal(normalOrder.status, 'Confirmado');
            });
        } finally {
            await dataSource.Store_setting.update({ is_open: true, closed_message: null }, { where: { id: 1 } }).catch(() => {});
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (promoMenuId) {
                await dataSource.Menu_item.destroy({ where: { id: promoMenuId } }).catch(() => {});
            }
            if (regAdminId) {
                await dataSource.Customer.destroy({ where: { id: regAdminId } }).catch(() => {});
            }
        }
    });

    it('REG-045: GET /users/:id/profile-summary protege contra IDOR (401/403), exclui cancelados dos combos favoritos e traz pedidos e endereços', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const profileCpf = buildValidCpf(450);
        const otherCpf = buildValidCpf(451);
        const hashedPw = await EncryptPassword('PerfilReg123!');
        let profileUserId = null;
        let otherUserId = null;
        const createdMenuIds = [];
        const createdOrderIds = [];

        try {
            const user = await dataSource.Customer.create({
                name: 'Cliente Perfil Reg',
                password: hashedPw,
                cpf: profileCpf,
                address: 'Rua Perfil, 10',
                phone: `2799${String(Date.now() + 300).slice(-7)}`,
                role: 'user',
            });
            profileUserId = user.id;

            const other = await dataSource.Customer.create({
                name: 'Outro Cliente Reg',
                password: hashedPw,
                cpf: otherCpf,
                address: 'Rua Outro, 20',
                phone: `2799${String(Date.now() + 400).slice(-7)}`,
                role: 'user',
            });
            otherUserId = other.id;

            await dataSource.Address.create({
                customer_id: profileUserId,
                name: 'Casa',
                CEP: '29010000',
                estado: 'ES',
                rua: 'Rua Perfil',
                numero_casa: '10',
                bairro: 'Centro',
                cidade: 'Vitória',
            });

            const comboA = await dataSource.Menu_item.create({
                name: `Combo Favorito A ${uniqueSuffix}`,
                category: 'Promoções',
                ingredients: 'Hot',
                price: 74,
                description: 'Favorito A',
                quantity: 40,
                stock: 20,
            });
            const comboB = await dataSource.Menu_item.create({
                name: `Combo Favorito B ${uniqueSuffix}`,
                category: 'Combos Simples',
                ingredients: 'Sushi',
                price: 45,
                description: 'Favorito B',
                quantity: 20,
                stock: 20,
            });
            const comboCancelado = await dataSource.Menu_item.create({
                name: `Combo Cancelado C ${uniqueSuffix}`,
                category: 'Combos Classic',
                ingredients: 'Sashimi',
                price: 70,
                description: 'Cancelado C',
                quantity: 30,
                stock: 20,
            });
            createdMenuIds.push(comboA.id, comboB.id, comboCancelado.id);

            const userJwt = await generateToken({ id: profileUserId, cpf: profileCpf, role: 'user' });
            const otherJwt = await generateToken({ id: otherUserId, cpf: otherCpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // Cria 2 pedidos válidos (2x Combo A, 1x Combo B) + 1 cancelado direto no banco (5x Combo C)
                const r1 = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({ order_items: [{ menu_item_id: comboA.id, quantity: 2 }], payment_method: 'Pix' }),
                });
                assert.equal(r1.status, 201);
                createdOrderIds.push((await r1.json()).id);

                const r2 = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({ order_items: [{ menu_item_id: comboB.id, quantity: 1 }], payment_method: 'Dinheiro' }),
                });
                assert.equal(r2.status, 201);
                createdOrderIds.push((await r2.json()).id);

                const canceledOrder = await dataSource.Order.create({
                    customer_id: profileUserId,
                    order_date: new Date(),
                    order_items_id: comboCancelado.id,
                    total_amount: 350,
                    status: 'Cancelado',
                    payment_method: 'Pix',
                });
                createdOrderIds.push(canceledOrder.id);
                await dataSource.Order_item.create({
                    order_id: canceledOrder.id,
                    menu_item_id: comboCancelado.id,
                    quantity: 5,
                    unit_price: 70,
                    subtotal: 350,
                });

                // 401 sem token e 403 para outro usuário
                assert.equal((await fetch(`${url}/users/${profileUserId}/profile-summary`)).status, 401);
                assert.equal(
                    (await fetch(`${url}/users/${profileUserId}/profile-summary`, {
                        headers: { authorization: `Bearer ${otherJwt}` },
                    })).status,
                    403
                );

                // 200 dono da conta
                const summaryRes = await fetch(`${url}/users/${profileUserId}/profile-summary`, {
                    headers: { authorization: `Bearer ${userJwt}` },
                });
                assert.equal(summaryRes.status, 200);
                const summary = await summaryRes.json();
                assert.equal(summary.user.id, profileUserId);
                assert.equal(summary.user.password, undefined);
                assert.equal(summary.addresses.length, 1);
                assert.equal(summary.orders.length, 3);
                assert.ok(summary.orders[0].id > summary.orders[1].id);
                assert.equal(summary.favorite_combos.length, 2);
                assert.equal(summary.favorite_combos[0].menu_item_id, comboA.id);
                assert.equal(summary.favorite_combos[0].total_quantity, 2);
                assert.equal(summary.favorite_combos[1].menu_item_id, comboB.id);
                assert.equal(summary.favorite_combos[1].total_quantity, 1);
                assert.equal(
                    summary.favorite_combos.some((f) => f.menu_item_id === comboCancelado.id),
                    false
                );
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (profileUserId || otherUserId) {
                await dataSource.Customer.destroy({
                    where: { id: [profileUserId, otherUserId].filter(Boolean) },
                }).catch(() => {});
            }
        }
    });

    it('REG-046: GET /pedidos/dashboard retorna métricas do dia (Brasília), soma total, formas de pagamento, combos populares e filtros com RBAC admin', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const regAdminCpf = buildValidCpf(460);
        const hashedPw = await EncryptPassword('DashReg123!');
        let regAdminId = null;
        let dashMenu1Id = null;
        let dashMenu2Id = null;
        const createdOrderIds = [];

        try {
            const admin = await dataSource.Customer.create({
                name: 'Admin Dashboard Reg',
                password: hashedPw,
                cpf: regAdminCpf,
                address: 'Rua Dash, 1',
                phone: `2799${String(Date.now() + 500).slice(-7)}`,
                role: 'admin',
            });
            regAdminId = admin.id;

            const item1 = await dataSource.Menu_item.create({
                name: `Combo Dash 1 ${uniqueSuffix}`,
                category: 'Promoções',
                ingredients: 'Hot',
                price: 76,
                description: 'Dash 1',
                quantity: 40,
                stock: 50,
            });
            const item2 = await dataSource.Menu_item.create({
                name: `Combo Dash 2 ${uniqueSuffix}`,
                category: 'Combos Simples',
                ingredients: 'Sushi',
                price: 45,
                description: 'Dash 2',
                quantity: 20,
                stock: 50,
            });
            dashMenu1Id = item1.id;
            dashMenu2Id = item2.id;

            const now = new Date();
            const o1 = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: now,
                order_items_id: dashMenu1Id,
                total_amount: 152,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
            });
            await dataSource.Order_item.create({
                order_id: o1.id,
                menu_item_id: dashMenu1Id,
                quantity: 2,
                unit_price: 76,
                subtotal: 152,
            });
            const o2 = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: now,
                order_items_id: dashMenu2Id,
                total_amount: 45,
                status: 'Pendente',
                payment_method: 'Pix',
                is_preorder: true,
            });
            await dataSource.Order_item.create({
                order_id: o2.id,
                menu_item_id: dashMenu2Id,
                quantity: 1,
                unit_price: 45,
                subtotal: 45,
            });
            const oCanceled = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: now,
                order_items_id: dashMenu2Id,
                total_amount: 90,
                status: 'Cancelado',
                payment_method: 'Cartão Crédito',
            });
            await dataSource.Order_item.create({
                order_id: oCanceled.id,
                menu_item_id: dashMenu2Id,
                quantity: 2,
                unit_price: 45,
                subtotal: 90,
            });
            createdOrderIds.push(o1.id, o2.id, oCanceled.id);

            const adminJwt = await generateToken({ id: admin.id, cpf: admin.cpf, role: 'admin' });
            const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                assert.equal((await fetch(`${url}/pedidos/dashboard`)).status, 401);
                assert.equal(
                    (await fetch(`${url}/pedidos/dashboard`, { headers: { authorization: `Bearer ${userJwt}` } })).status,
                    403
                );
                assert.equal(
                    (await fetch(`${url}/pedidos/dashboard?period=invalido`, { headers: { authorization: `Bearer ${adminJwt}` } })).status,
                    400
                );
                assert.equal(
                    (await fetch(`${url}/pedidos/dashboard?date=99-99-9999`, { headers: { authorization: `Bearer ${adminJwt}` } })).status,
                    400
                );

                const resToday = await fetch(`${url}/pedidos/dashboard?period=today`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(resToday.status, 200);
                const dash = await resToday.json();

                assert.ok(dash.today && dash.period);
                assert.equal(typeof dash.restaurant_open, 'boolean');
                assert.ok(dash.today.valid_orders >= 2);
                assert.ok(dash.today.canceled_orders >= 1);
                assert.ok(dash.today.pending_orders >= 1);
                assert.ok(dash.today.preorder_count >= 1);
                assert.ok(dash.today.total_revenue >= 197);
                assert.ok(Array.isArray(dash.payment_methods));
                assert.ok(dash.payment_methods.some((p) => p.method === 'Dinheiro' && p.count >= 1));
                assert.ok(Array.isArray(dash.popular_combos));
                const foundItem1 = dash.popular_combos.find((c) => c.menu_item_id === dashMenu1Id);
                const foundItem2 = dash.popular_combos.find((c) => c.menu_item_id === dashMenu2Id);
                assert.ok(foundItem1 && foundItem1.total_quantity >= 2);
                assert.ok(foundItem2 && foundItem2.total_quantity === 1);

                const resAll = await fetch(`${url}/pedidos/dashboard?period=all`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(resAll.status, 200);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (dashMenu1Id || dashMenu2Id) {
                await dataSource.Menu_item.destroy({ where: { id: [dashMenu1Id, dashMenu2Id].filter(Boolean) } }).catch(() => {});
            }
            if (regAdminId) {
                await dataSource.Customer.destroy({ where: { id: regAdminId } }).catch(() => {});
            }
        }
    });

    it('REG-047: Caddyfile configura Cache-Control no-cache para HTML/CSS/JS mantendo /favicon.ico liberado e bloqueios 404', () => {
        const caddyfile = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8');
        const revalMatch = caddyfile.match(/@revalidate\s*\{[\s\S]*?\}/);
        assert.ok(revalMatch, 'Caddyfile deve definir matcher @revalidate');
        assert.ok(revalMatch[0].includes('/html/*'));
        assert.ok(revalMatch[0].includes('/css/*'));
        assert.ok(revalMatch[0].includes('/js/*'));
        assert.ok(revalMatch[0].includes('/app.js'));
        assert.ok(caddyfile.includes('header @revalidate Cache-Control "no-cache"'));

        const allowedMatch = caddyfile.match(/@allowed\s*\{[\s\S]*?\}/);
        assert.ok(allowedMatch && allowedMatch[0].includes('/favicon.ico'));
        assert.ok(caddyfile.includes('respond @blocked 404'));
    });

    it('REG-048: dependências usam importação padrão sem path.resolve/path.join estático e OpenAPI documenta todas as 78 rotas', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
        const hasSocketIoClient =
            Boolean(pkg.devDependencies && pkg.devDependencies['socket.io-client']) ||
            Boolean(pkg.dependencies && pkg.dependencies['socket.io-client']);
        assert.equal(
            hasSocketIoClient,
            true,
            'package.json deve declarar socket.io-client em devDependencies (ou dependencies)'
        );

        const resolvedClientPath = require.resolve('socket.io-client');
        assert.ok(
            resolvedClientPath.startsWith(path.join(rootDir, 'node_modules') + path.sep),
            `socket.io-client deve resolver dentro de node_modules local, recebeu: ${resolvedClientPath}`
        );

        const externalRepoPattern = new RegExp('Impress' + '[aã]o\\s+Shima', 'i');
        const externalNodeModulesPattern = new RegExp('\\.\\.' + '/\\.\\./[^\\s\'"`]*node_modules');
        const requirePathResolvePattern = new RegExp('require\\s*\\(\\s*' + 'path\\.resolve\\s*\\(');
        const requireStaticJoinPattern = new RegExp(
            'require\\s*\\(\\s*' + 'path\\.join\\s*\\(\\s*__dirname\\s*,\\s*[\'"`]'
        );

        function collectJsFiles(dirPath) {
            const collected = [];
            for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
                if (entry.name === 'node_modules' || entry.name === '.git' || entry.name.startsWith('.wwebjs')) {
                    continue;
                }
                const fullPath = path.join(dirPath, entry.name);
                if (entry.isDirectory()) {
                    collected.push(...collectJsFiles(fullPath));
                } else if (entry.name.endsWith('.js')) {
                    collected.push(fullPath);
                }
            }
            return collected;
        }

        const projectJsFiles = [
            path.join(rootDir, 'app.js'),
            path.join(rootDir, 'server.js'),
            ...collectJsFiles(path.join(rootDir, 'src')),
            ...collectJsFiles(path.join(rootDir, 'tests')),
            ...collectJsFiles(path.join(rootDir, 'scripts')),
        ];

        for (const filePath of projectJsFiles) {
            const relPath = path.relative(rootDir, filePath);
            const content = fs.readFileSync(filePath, 'utf8');
            assert.equal(
                externalRepoPattern.test(content),
                false,
                `Arquivo ${relPath} não deve referenciar diretório irmão externo`
            );
            assert.equal(
                externalNodeModulesPattern.test(content),
                false,
                `Arquivo ${relPath} não deve usar caminho relativo externo para node_modules fora do repositório`
            );
            assert.equal(
                requirePathResolvePattern.test(content),
                false,
                `Arquivo ${relPath} não deve usar path.resolve dentro de require()`
            );
            assert.equal(
                requireStaticJoinPattern.test(content),
                false,
                `Arquivo ${relPath} não deve usar path.join(__dirname, literal) dentro de require()`
            );
        }

        const swaggerSpec = require('../src/docs/swaggerSpec.js');
        const httpMethods = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head']);
        let totalOps = 0;
        for (const [docPath, pathItem] of Object.entries(swaggerSpec.paths || {})) {
            if (docPath === '/api-docs.json' || docPath.startsWith('/api-docs')) {
                continue;
            }
            for (const method of Object.keys(pathItem || {})) {
                if (httpMethods.has(method.toLowerCase())) {
                    totalOps += 1;
                }
            }
        }

        assert.ok(swaggerSpec.paths['/impressora/status']?.get, 'OpenAPI deve documentar GET /impressora/status');
        assert.ok(swaggerSpec.paths['/impressora/config']?.put, 'OpenAPI deve documentar PUT /impressora/config');
        assert.ok(
            swaggerSpec.paths['/pedidos/pendentes-impressao']?.get,
            'OpenAPI deve documentar GET /pedidos/pendentes-impressao'
        );
        assert.ok(
            swaggerSpec.paths['/pedidos/{id}/imprimir']?.post,
            'OpenAPI deve documentar POST /pedidos/{id}/imprimir'
        );
        assert.ok(
            swaggerSpec.paths['/catalog-options/']?.get,
            'OpenAPI deve documentar GET /catalog-options/'
        );
        assert.ok(
            swaggerSpec.paths['/catalog-options/{id}/toggle']?.patch,
            'OpenAPI deve documentar PATCH /catalog-options/{id}/toggle'
        );
        assert.ok(
            swaggerSpec.paths['/menu/destaques']?.get,
            'OpenAPI deve documentar GET /menu/destaques'
        );
        assert.ok(
            swaggerSpec.paths['/menu/{id}/complement-groups']?.put,
            'OpenAPI deve documentar PUT /menu/{id}/complement-groups'
        );
        assert.ok(
            swaggerSpec.paths['/pedidos/mesa/{number}/imprimir-pre-conta']?.post,
            'OpenAPI deve documentar POST /pedidos/mesa/{number}/imprimir-pre-conta'
        );
        assert.ok(
            swaggerSpec.paths['/store/highlights-config']?.get,
            'OpenAPI deve documentar GET /store/highlights-config'
        );
        assert.ok(
            swaggerSpec.paths['/store/highlights-config']?.put,
            'OpenAPI deve documentar PUT /store/highlights-config'
        );
        assert.ok(
            swaggerSpec.paths['/pedidos/stream']?.get,
            'OpenAPI deve documentar GET /pedidos/stream'
        );
        assert.ok(
            swaggerSpec.paths['/units/{id}/toggle']?.patch,
            'OpenAPI deve documentar PATCH /units/{id}/toggle'
        );
        assert.ok(
            swaggerSpec.paths['/menu/pecas/{id}/toggle']?.patch,
            'OpenAPI deve documentar PATCH /menu/pecas/{id}/toggle'
        );
        assert.ok(
            swaggerSpec.paths['/menu/{id}/units']?.put,
            'OpenAPI deve documentar PUT /menu/{id}/units'
        );
        assert.ok(
            swaggerSpec.paths['/couriers/']?.get,
            'OpenAPI deve documentar GET /couriers/'
        );
        assert.ok(
            swaggerSpec.paths['/couriers/{id}/default']?.patch,
            'OpenAPI deve documentar PATCH /couriers/{id}/default'
        );
        assert.ok(
            swaggerSpec.paths['/units/{id}/image/upload']?.post,
            'OpenAPI deve documentar POST /units/{id}/image/upload'
        );
        assert.ok(
            swaggerSpec.paths['/couriers/{id}/work-logs']?.post,
            'OpenAPI deve documentar POST /couriers/{id}/work-logs'
        );
        assert.ok(
            swaggerSpec.paths['/couriers/{id}/payments']?.post,
            'OpenAPI deve documentar POST /couriers/{id}/payments'
        );
        assert.ok(
            swaggerSpec.paths['/menu/pecas/{id}/image/upload']?.post,
            'OpenAPI deve documentar POST /menu/pecas/{id}/image/upload'
        );
        assert.equal(totalOps, 122, `OpenAPI deve documentar exatamente 122 operações, encontrou ${totalOps}`);
    });

    it('REG-049: tabela orders persiste order_type (delivery/pickup/dine_in) e table_number, exige endereço em delivery, zera taxa em pickup/dine_in e retorna delivery em /addresses?include_delivery_fee=true', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });
        const createdAddrIds = [];
        const createdOrderIds = [];

        try {
            await withEphemeralServer(async (url) => {
                // 1) Cria endereço em Vitória (Centro -> taxa R$ 10,00)
                const addrRes = await fetch(`${url}/addresses/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        name: 'Casa REG049',
                        CEP: '29010000',
                        estado: 'ES',
                        rua: 'Av. Vitória',
                        numero_casa: '150',
                        bairro: 'Centro',
                        cidade: 'Vitória',
                    }),
                });
                assert.equal(addrRes.status, 201);
                const addr = await addrRes.json();
                createdAddrIds.push(addr.id);

                // 2) GET /addresses?include_delivery_fee=true retorna objeto delivery com a taxa do bairro
                const addrListRes = await fetch(`${url}/addresses/?include_delivery_fee=true`, {
                    headers: { authorization: `Bearer ${userJwt}` },
                });
                assert.equal(addrListRes.status, 200);
                const addrList = await addrListRes.json();
                const foundAddr = addrList.find((a) => a.id === addr.id);
                assert.ok(foundAddr && foundAddr.delivery);
                assert.equal(foundAddr.delivery.covered, true);
                assert.equal(foundAddr.delivery.fee, 10);

                // 3) order_type: 'delivery' sem address_id -> 400
                const missingAddrRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        payment_method: 'Dinheiro',
                        order_type: 'delivery',
                    }),
                });
                assert.equal(missingAddrRes.status, 400);

                // 4) order_type inválido -> 400
                const invalidTypeRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        payment_method: 'Dinheiro',
                        order_type: 'drone',
                    }),
                });
                assert.equal(invalidTypeRes.status, 400);

                // 5) order_type: 'delivery' com address_id -> salva endereço e taxa de entrega
                const deliveryRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        payment_method: 'Dinheiro',
                        order_type: 'delivery',
                        address_id: addr.id,
                        table_number: '99',
                    }),
                });
                assert.equal(deliveryRes.status, 201);
                const deliveryOrder = await deliveryRes.json();
                createdOrderIds.push(deliveryOrder.id);
                assert.equal(deliveryOrder.order_type, 'delivery');
                assert.equal(deliveryOrder.address_id, addr.id);
                assert.equal(deliveryOrder.delivery_fee, 10);
                assert.equal(deliveryOrder.table_number, null);
                assert.ok(String(deliveryOrder.delivery_address).includes('Av. Vitória, 150'));

                // 6) order_type: 'pickup' zera taxa, address_id e table_number mesmo se enviados
                const pickupRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        payment_method: 'Dinheiro',
                        order_type: 'pickup',
                        address_id: addr.id,
                        table_number: '08',
                    }),
                });
                assert.equal(pickupRes.status, 201);
                const pickupOrder = await pickupRes.json();
                createdOrderIds.push(pickupOrder.id);
                assert.equal(pickupOrder.order_type, 'pickup');
                assert.equal(pickupOrder.address_id, null);
                assert.equal(pickupOrder.delivery_address, null);
                assert.equal(pickupOrder.delivery_fee, 0);
                assert.equal(pickupOrder.table_number, null);

                // 7) order_type: 'dine_in' persiste table_number e zera endereço/taxa
                const dineInRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_items_id: tempMenuItemId,
                        payment_method: 'Cartão Débito',
                        order_type: 'dine_in',
                        table_number: '07',
                        address_id: addr.id,
                    }),
                });
                assert.equal(dineInRes.status, 201);
                const dineInOrder = await dineInRes.json();
                createdOrderIds.push(dineInOrder.id);
                assert.equal(dineInOrder.order_type, 'dine_in');
                assert.equal(dineInOrder.table_number, '07');
                assert.equal(dineInOrder.address_id, null);
                assert.equal(dineInOrder.delivery_address, null);
                assert.equal(dineInOrder.delivery_fee, 0);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } });
            }
            if (createdAddrIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddrIds } });
            }
        }
    });

    it('REG-050: tabela order_unit_items persiste peças de Monte seu Combo sem poluir notes e retorna unit_items em GET /pedidos, /profile-summary, impressão e WhatsApp', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const { buildPrintJobPayload } = require('../src/services/PrintServices.js');
        const { formatOrderMessage } = require('../src/cfg/whatsappWeb.js');
        const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });
        const createdOrderIds = [];
        const createdUnitIds = [];

        try {
            const unit1 = await dataSource.Unit.create({
                category: 'Sushis',
                name: 'Sushi Salmão REG050',
                price: 4.5,
            });
            const unit2 = await dataSource.Unit.create({
                category: 'Hots',
                name: 'Hot Philadelphia REG050',
                price: 3.5,
            });
            createdUnitIds.push(unit1.id, unit2.id);

            await withEphemeralServer(async (url) => {
                // 1) POST /pedidos com order_items + unit_items sem notes não polui notes
                const createRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        order_items: [{ menu_item_id: tempMenuItemId, quantity: 1 }],
                        unit_items: [
                            { unit_id: unit1.id, quantity: 2 },
                            { unit_id: unit2.id, quantity: 5 },
                        ],
                    }),
                });
                assert.equal(createRes.status, 201);
                const created = await createRes.json();
                createdOrderIds.push(created.id);

                const savedUnitRows = await dataSource.Order_unit_item.findAll({ where: { order_id: created.id } });
                assert.equal(savedUnitRows.length, 2, 'order_unit_items deve persistir as 2 peças no MySQL');
                assert.ok(Array.isArray(created.unit_items) && created.unit_items.length === 2);
                assert.equal(created.unit_items[0].name, 'Sushi Salmão REG050');
                assert.equal(created.unit_items[0].quantity, 2);
                assert.equal(created.unit_items[1].name, 'Hot Philadelphia REG050');
                assert.equal(created.unit_items[1].quantity, 5);

                // 2) POST /pedidos com notes explícito preserva apenas a observação real
                const createObsRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        unit_items: [{ unit_id: unit1.id, quantity: 3 }],
                        notes: 'Sem gengibre',
                    }),
                });
                assert.equal(createObsRes.status, 201);
                const createdObs = await createObsRes.json();
                createdOrderIds.push(createdObs.id);
                assert.equal(createdObs.notes, 'Sem gengibre');

                // 3) GET /pedidos/, GET /pedidos/:id e GET /users/:id/profile-summary retornam unit_items
                const listRes = await fetch(`${url}/pedidos/`, {
                    headers: { authorization: `Bearer ${userJwt}` },
                });
                assert.equal(listRes.status, 200);
                const listData = await listRes.json();
                const listedOrder = listData.find((o) => o.id === created.id);
                assert.ok(listedOrder && Array.isArray(listedOrder.unit_items) && listedOrder.unit_items.length === 2);

                const detailRes = await fetch(`${url}/pedidos/${created.id}`, {
                    headers: { authorization: `Bearer ${userJwt}` },
                });
                assert.equal(detailRes.status, 200);
                const detailOrder = await detailRes.json();
                assert.ok(Array.isArray(detailOrder.unit_items) && detailOrder.unit_items.length === 2);
                assert.equal(detailOrder.unit_items[0].unit_id, unit1.id);
                assert.equal(Number(detailOrder.unit_items[0].subtotal), 9);

                const profileRes = await fetch(`${url}/users/${tempCustomerId}/profile-summary`, {
                    headers: { authorization: `Bearer ${userJwt}` },
                });
                assert.equal(profileRes.status, 200);
                const profileData = await profileRes.json();
                const profileOrder = profileData.orders.find((o) => o.id === created.id);
                assert.ok(profileOrder, 'Pedido criado deve constar no profile-summary');
                assert.ok(Array.isArray(profileOrder.order_items) && profileOrder.order_items.length === 1);
                assert.ok(Array.isArray(profileOrder.unit_items) && profileOrder.unit_items.length === 2);
                assert.equal(profileOrder.unit_items[0].name, 'Sushi Salmão REG050');
                assert.equal(profileOrder.unit_items[1].name, 'Hot Philadelphia REG050');

                // 4) PrintServices e whatsappWeb incluem unit_items na lista de itens
                const detailedOrder = await orderServices.getOrderWithDetailsById(created.id);
                const printPayload = buildPrintJobPayload(detailedOrder, { ticketType: 'kitchen' });
                const printNames = printPayload.items.map((it) => it.name);
                assert.ok(printNames.includes('Sushi Salmão REG050'), 'Cupom de impressão deve listar peças unitárias');
                assert.ok(printNames.includes('Hot Philadelphia REG050'), 'Cupom de impressão deve listar peças unitárias');
                assert.equal(printPayload.items.length, 3);

                const whatsappMsg = formatOrderMessage(detailedOrder.toJSON());
                assert.ok(whatsappMsg.includes('2x Sushi Salmão REG050'));
                assert.ok(whatsappMsg.includes('5x Hot Philadelphia REG050'));
                assert.equal(whatsappMsg.includes('Observações / Detalhes'), false);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } });
            }
            if (createdUnitIds.length > 0) {
                await dataSource.Unit.destroy({ where: { id: createdUnitIds } });
            }
        }
    });

    it('REG-051: script npm run lint bloqueia require com path.resolve, path.join estático e caminhos para node_modules', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
        assert.equal(pkg.scripts.lint, 'node ./scripts/lint-imports.js');

        const { lintSourceContent } = require('../scripts/lint-imports.js');
        const execLint = spawnSync(process.execPath, [path.join(rootDir, 'scripts/lint-imports.js')], {
            cwd: rootDir,
            encoding: 'utf8',
        });
        assert.equal(execLint.status, 0, `npm run lint deve passar no repositório backend: ${execLint.stderr || execLint.stdout}`);

        assert.ok(
            lintSourceContent('const a = require(' + 'path.resolve(__dirname, "./x.js"));', 'src/exemplo.js').length > 0,
            'Deve bloquear path.resolve dentro de require'
        );
        assert.ok(
            lintSourceContent('const b = require(' + 'path.join(__dirname, "x.js"));', 'src/exemplo.js').length > 0,
            'Deve bloquear path.join(__dirname, literal) dentro de require'
        );
        assert.ok(
            lintSourceContent('const c = require(' + '"../..' + '/node_modules/pacote");', 'src/exemplo.js').length > 0,
            'Deve bloquear require apontando para node_modules'
        );
        assert.equal(
            lintSourceContent("const ok = require('./x.js');\nconst dir = path.resolve(__dirname, '../uploads');", 'src/exemplo.js').length,
            0,
            'Deve permitir require() padrão e path.resolve fora de require()'
        );
        assert.equal(
            lintSourceContent('const m = require(' + 'path.join(__dirname, file));', 'src/models/index.js').length,
            0,
            'Deve preservar exceção documentada em src/models/index.js'
        );
    });

    it('REG-052: busca por cliente/ID da comanda em /pedidos e /users, visão padrão do dia, histórico, janela de horas e virada da meia-noite', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('BuscaReg052!');
        const phoneSuffix = String(Date.now()).slice(-6);
        const createdOrderIds = [];
        const createdCustomerIds = [];

        const toBrtDateStr = (dt) =>
            new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/Sao_Paulo',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            }).format(dt);

        try {
            const [custFtRows] = await dataSource.sequelize.query(
                "SHOW INDEX FROM customers WHERE Key_name = 'ft_customers_name' AND Index_type = 'FULLTEXT'"
            );
            assert.equal(custFtRows.length, 1, 'Tabela customers deve possuir índice FULLTEXT ft_customers_name');
            const [ftMigRows] = await dataSource.sequelize.query(
                "SELECT name FROM SequelizeMeta WHERE name = '20261206120000-add-fulltext-search-indexes.js'"
            );
            assert.equal(ftMigRows.length, 1, 'Migration de FULLTEXT deve estar aplicada em SequelizeMeta');

            const adminUser = await dataSource.Customer.create({
                name: `Admin Busca REG052 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(520),
                address: 'Rua Admin Busca, 1',
                phone: `27971${phoneSuffix}`,
                role: 'admin',
            });
            const customerAlfa = await dataSource.Customer.create({
                name: `Cliente Busca Alfa REG052 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(521),
                address: 'Rua Alfa, 10',
                phone: `27972${phoneSuffix}`,
                role: 'user',
            });
            const customerBeta = await dataSource.Customer.create({
                name: `Cliente Busca Beta REG052 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(522),
                address: 'Rua Beta, 20',
                phone: `27973${phoneSuffix}`,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, customerAlfa.id, customerBeta.id);

            const nowMs = Date.now();
            const order30mAgo = await dataSource.Order.create({
                customer_id: customerAlfa.id,
                order_date: new Date(nowMs),
                order_items_id: tempMenuItemId,
                total_amount: 49.9,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
            });
            const order2hAgo = await dataSource.Order.create({
                customer_id: customerAlfa.id,
                order_date: new Date(nowMs - 2 * 60 * 60 * 1000),
                order_items_id: tempMenuItemId,
                total_amount: 49.9,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
            });
            const order6hAgo = await dataSource.Order.create({
                customer_id: customerBeta.id,
                order_date: new Date(nowMs - 6 * 60 * 60 * 1000),
                order_items_id: tempMenuItemId,
                total_amount: 49.9,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
            });
            const order3DaysAgoDate = new Date(nowMs - 3 * 24 * 60 * 60 * 1000);
            const order3DaysAgo = await dataSource.Order.create({
                customer_id: customerBeta.id,
                order_date: order3DaysAgoDate,
                order_items_id: tempMenuItemId,
                total_amount: 49.9,
                status: 'Entregue',
                payment_method: 'Pix',
            });

            // Pedidos em datas fixas para testar no MySQL real a virada da meia-noite (22h00 do dia anterior vs 00h30 do dia seguinte)
            const midnightOld = await dataSource.Order.create({
                customer_id: customerAlfa.id,
                order_date: new Date('2026-06-15T20:00:00.000-03:00'),
                order_items_id: tempMenuItemId,
                total_amount: 49.9,
                status: 'Entregue',
                payment_method: 'Pix',
            });
            const midnight22h = await dataSource.Order.create({
                customer_id: customerAlfa.id,
                order_date: new Date('2026-06-15T22:00:00.000-03:00'),
                order_items_id: tempMenuItemId,
                total_amount: 49.9,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
            });
            const midnight00h15 = await dataSource.Order.create({
                customer_id: customerBeta.id,
                order_date: new Date('2026-06-16T00:15:00.000-03:00'),
                order_items_id: tempMenuItemId,
                total_amount: 49.9,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
            });

            createdOrderIds.push(
                order30mAgo.id,
                order2hAgo.id,
                order6hAgo.id,
                order3DaysAgo.id,
                midnightOld.id,
                midnight22h.id,
                midnight00h15.id
            );

            // 1) Verifica virada da meia-noite diretamente contra o MySQL real
            const afterMidnightRef = new Date('2026-06-16T00:30:00.000-03:00');
            const defaultMidnightList = await orderServices.getAllRegistries({
                filters: {},
                now: afterMidnightRef,
            });
            const defaultMidnightIds = defaultMidnightList.map((o) => o.id);
            assert.equal(defaultMidnightIds.includes(midnight00h15.id), true);
            assert.equal(defaultMidnightIds.includes(midnight22h.id), false);
            assert.equal(defaultMidnightIds.includes(midnightOld.id), false);

            const threeHoursMidnightList = await orderServices.getAllRegistries({
                filters: { hours: 3 },
                now: afterMidnightRef,
            });
            const threeHoursMidnightIds = threeHoursMidnightList.map((o) => o.id);
            assert.equal(
                threeHoursMidnightIds.includes(midnight22h.id),
                true,
                'Filtro de 3 horas após a meia-noite deve incluir pedido de 22:00 do dia anterior'
            );
            assert.equal(threeHoursMidnightIds.includes(midnight00h15.id), true);
            assert.equal(threeHoursMidnightIds.includes(midnightOld.id), false);

            const twoHoursMidnightList = await orderServices.getAllRegistries({
                filters: { hours: 2 },
                now: afterMidnightRef,
            });
            const twoHoursMidnightIds = twoHoursMidnightList.map((o) => o.id);
            assert.equal(twoHoursMidnightIds.includes(midnight00h15.id), true);
            assert.equal(twoHoursMidnightIds.includes(midnight22h.id), false);

            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });
            const alfaJwt = await generateToken({ id: customerAlfa.id, cpf: customerAlfa.cpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // 2) GET /pedidos/ padrão (apenas hoje em BRT) vs histórico
                const defaultRes = await fetch(`${url}/pedidos/`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(defaultRes.status, 200);
                const defaultIds = (await defaultRes.json()).map((o) => o.id);
                assert.equal(defaultIds.includes(order30mAgo.id), true);
                assert.equal(defaultIds.includes(order3DaysAgo.id), false);

                const historyRes = await fetch(`${url}/pedidos/?include_history=true`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(historyRes.status, 200);
                const historyIds = (await historyRes.json()).map((o) => o.id);
                assert.equal(historyIds.includes(order30mAgo.id), true);
                assert.equal(historyIds.includes(order3DaysAgo.id), true);

                const scopeAllRes = await fetch(`${url}/pedidos/?scope=all`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(scopeAllRes.status, 200);
                const scopeAllIds = (await scopeAllRes.json()).map((o) => o.id);
                assert.equal(scopeAllIds.includes(order3DaysAgo.id), true);

                // 3) Filtro por data específica (?date=YYYY-MM-DD)
                const oldDateStr = toBrtDateStr(order3DaysAgoDate);
                const byDateRes = await fetch(`${url}/pedidos/?date=${oldDateStr}`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(byDateRes.status, 200);
                const byDateIds = (await byDateRes.json()).map((o) => o.id);
                assert.equal(byDateIds.includes(order3DaysAgo.id), true);
                assert.equal(byDateIds.includes(order30mAgo.id), false);

                // 4) Filtro por horas decorridas (?hours=1, ?hours=3, ?hours=12)
                const h1Ids = (
                    await (await fetch(`${url}/pedidos/?hours=1`, { headers: { authorization: `Bearer ${adminJwt}` } })).json()
                ).map((o) => o.id);
                assert.equal(h1Ids.includes(order30mAgo.id), true);
                assert.equal(h1Ids.includes(order2hAgo.id), false);
                assert.equal(h1Ids.includes(order6hAgo.id), false);

                const h3Ids = (
                    await (await fetch(`${url}/pedidos/?hours=3`, { headers: { authorization: `Bearer ${adminJwt}` } })).json()
                ).map((o) => o.id);
                assert.equal(h3Ids.includes(order30mAgo.id), true);
                assert.equal(h3Ids.includes(order2hAgo.id), true);
                assert.equal(h3Ids.includes(order6hAgo.id), false);

                const h12Ids = (
                    await (await fetch(`${url}/pedidos/?hours=12`, { headers: { authorization: `Bearer ${adminJwt}` } })).json()
                ).map((o) => o.id);
                assert.equal(h12Ids.includes(order30mAgo.id), true);
                assert.equal(h12Ids.includes(order2hAgo.id), true);
                assert.equal(h12Ids.includes(order6hAgo.id), true);
                assert.equal(h12Ids.includes(order3DaysAgo.id), false);

                // 5) Busca por ID do pedido da comanda (inclusive pedido histórico) e nome do cliente + paginação
                const byOrderIdRes = await fetch(`${url}/pedidos/?order_id=${order3DaysAgo.id}`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(byOrderIdRes.status, 200);
                const byOrderIdRows = await byOrderIdRes.json();
                assert.equal(byOrderIdRows.length, 1);
                assert.equal(byOrderIdRows[0].id, order3DaysAgo.id);

                const byHashSearchRes = await fetch(
                    `${url}/pedidos/?search=${encodeURIComponent(`#${order3DaysAgo.id}`)}`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(byHashSearchRes.status, 200);
                const byHashSearchRows = await byHashSearchRes.json();
                assert.equal(byHashSearchRows.length, 1);
                assert.equal(byHashSearchRows[0].id, order3DaysAgo.id);

                const byNamePaginatedRes = await fetch(
                    `${url}/pedidos/?search=${encodeURIComponent('alfa reg052')}&include_history=true&page=1&limit=2`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(byNamePaginatedRes.status, 200);
                const byNamePaginated = await byNamePaginatedRes.json();
                assert.equal(byNamePaginated.meta.total, 4);
                assert.equal(byNamePaginated.data.length, 2);
                assert.ok(byNamePaginated.data.every((o) => o.customer_id === customerAlfa.id));

                // Busca FULLTEXT padrão: operadores booleanos e termos < 3 chars retornam [], prefixo >= 3 chars e nomes com a/i funcionam
                const wildcardOrderRes = await fetch(
                    `${url}/pedidos/?search=${encodeURIComponent('+-*()@%')}&include_history=true`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(wildcardOrderRes.status, 200);
                assert.deepEqual(await wildcardOrderRes.json(), []);

                const shortOrderRes = await fetch(
                    `${url}/pedidos/?search=al&include_history=true`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(shortOrderRes.status, 200);
                assert.deepEqual(await shortOrderRes.json(), []);

                const threeCharOrderRes = await fetch(
                    `${url}/pedidos/?search=alf&include_history=true`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(threeCharOrderRes.status, 200);
                const threeCharOrderIds = (await threeCharOrderRes.json()).map((o) => o.id);
                assert.equal(threeCharOrderIds.includes(order30mAgo.id), true);

                // Anti-IDOR: cliente Alfa nunca enxerga pedidos do cliente Beta mesmo buscando ID/nome/histórico
                const idorById = await fetch(`${url}/pedidos/?order_id=${order3DaysAgo.id}`, {
                    headers: { authorization: `Bearer ${alfaJwt}` },
                });
                assert.equal(idorById.status, 200);
                assert.deepEqual(await idorById.json(), []);

                const idorByName = await fetch(
                    `${url}/pedidos/?search=${encodeURIComponent('Beta')}&include_history=true`,
                    { headers: { authorization: `Bearer ${alfaJwt}` } }
                );
                assert.equal(idorByName.status, 200);
                assert.deepEqual(await idorByName.json(), []);

                // 6) Busca em GET /users/ (RBAC, nome do cliente, ID do pedido da comanda, paginação e LIKE escape)
                assert.equal((await fetch(`${url}/users/?search=Alfa`)).status, 401);
                assert.equal(
                    (await fetch(`${url}/users/?search=Alfa`, { headers: { authorization: `Bearer ${alfaJwt}` } })).status,
                    403
                );

                const userByNameRes = await fetch(
                    `${url}/users/?name=${encodeURIComponent(`alfa reg052 ${uniqueSuffix}`)}`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(userByNameRes.status, 200);
                const userByNameRows = await userByNameRes.json();
                assert.equal(userByNameRows.length, 1);
                assert.equal(userByNameRows[0].id, customerAlfa.id);

                const userByOrderIdRes = await fetch(
                    `${url}/users/?order_id=${encodeURIComponent(`#${order3DaysAgo.id}`)}`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(userByOrderIdRes.status, 200);
                const userByOrderIdRows = await userByOrderIdRes.json();
                assert.equal(userByOrderIdRows.length, 1);
                assert.equal(userByOrderIdRows[0].id, customerBeta.id);

                const userByUnifiedSearchRes = await fetch(
                    `${url}/users/?search=${order3DaysAgo.id}`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(userByUnifiedSearchRes.status, 200);
                const userByUnifiedSearchRows = await userByUnifiedSearchRes.json();
                assert.equal(userByUnifiedSearchRows.length, 1);
                assert.equal(userByUnifiedSearchRows[0].id, customerBeta.id);

                const userAndMismatchRes = await fetch(
                    `${url}/users/?order_id=${order3DaysAgo.id}&name=Alfa`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(userAndMismatchRes.status, 200);
                assert.deepEqual(await userAndMismatchRes.json(), []);

                const userMissingOrderPaginatedRes = await fetch(
                    `${url}/users/?order_id=99999999&page=1&limit=10`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(userMissingOrderPaginatedRes.status, 200);
                const userMissingPaginated = await userMissingOrderPaginatedRes.json();
                assert.equal(userMissingPaginated.meta.total, 0);
                assert.deepEqual(userMissingPaginated.data, []);

                const userPaginatedRes = await fetch(
                    `${url}/users/?search=${encodeURIComponent(`REG052 ${uniqueSuffix}`)}&page=1&limit=1`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(userPaginatedRes.status, 200);
                const userPaginated = await userPaginatedRes.json();
                assert.equal(userPaginated.meta.total, 3);
                assert.equal(userPaginated.data.length, 1);

                const wildcardUserRes = await fetch(
                    `${url}/users/?search=${encodeURIComponent('+-*()@%')}`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(wildcardUserRes.status, 200);
                assert.deepEqual(await wildcardUserRes.json(), []);

                const oneCharUserRes = await fetch(
                    `${url}/users/?search=a`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(oneCharUserRes.status, 200);
                assert.deepEqual(await oneCharUserRes.json(), []);

                const twoCharUserRes = await fetch(
                    `${url}/users/?search=al`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(twoCharUserRes.status, 200);
                assert.deepEqual(await twoCharUserRes.json(), []);

                const threeCharUserRes = await fetch(
                    `${url}/users/?search=alf`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(threeCharUserRes.status, 200);
                const threeCharUserRows = await threeCharUserRes.json();
                assert.ok(threeCharUserRows.some((u) => u.id === customerAlfa.id));

                // Verifica nome com letras 'a' e 'i' no FULLTEXT padrão (Mariana Oliveira do seeder)
                const marianaUserRes = await fetch(
                    `${url}/users/?search=Mariana`,
                    { headers: { authorization: `Bearer ${adminJwt}` } }
                );
                assert.equal(marianaUserRes.status, 200);
                const marianaRows = await marianaUserRes.json();
                assert.ok(marianaRows.some((u) => u.name.includes('Mariana')));
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-053: busca FULLTEXT padrão em GET /menu/ (nome, categoria, ingredientes, prefixo >= 3, #ID, relevância, paginação e idempotência da migration)', async () => {
        const ftMigration = require('../src/migrations/20261206120000-add-fulltext-search-indexes.js');
        const createdMenuIds = [];

        try {
            const [menuFtRows] = await dataSource.sequelize.query(
                "SHOW INDEX FROM menu_items WHERE Key_name = 'ft_menu_items_search' AND Index_type = 'FULLTEXT'"
            );
            assert.equal(menuFtRows.length, 3, 'menu_items deve possuir índice FULLTEXT em name, category e ingredients');

            // Re-execução idempotente da migration não deve falhar
            await ftMigration.up(dataSource.sequelize.getQueryInterface(), dataSource.Sequelize);

            const item1 = await dataSource.Menu_item.create({
                name: 'Combinado Especial Salmão REG053',
                category: 'Combos Premium',
                ingredients: 'Salmão fresco e cream cheese',
                price: 89.9,
                description: 'Combinado especial de salmão',
                quantity: 20,
                stock: 10,
            });
            const item2 = await dataSource.Menu_item.create({
                name: 'Bolinhas de Salmão REG053',
                category: 'Entradas',
                ingredients: 'Salmão empanado',
                price: 34.0,
                description: 'Bolinhas crocantes',
                quantity: 10,
                stock: 8,
            });
            const item3 = await dataSource.Menu_item.create({
                name: 'Temaki Atum REG053',
                category: 'Temaki',
                ingredients: 'Atum fresco e cebolinha',
                price: 32.0,
                description: 'Temaki de atum',
                quantity: 1,
                stock: 5,
            });
            createdMenuIds.push(item1.id, item2.id, item3.id);

            await dataSource.Menu_image.create({
                menu_item_id: item1.id,
                url: '/img/reg053.jpg',
                is_primary: true,
            });

            await withEphemeralServer(async (url) => {
                const fullNameRes = await fetch(`${url}/menu/?search=${encodeURIComponent('combinado especial')}`);
                assert.equal(fullNameRes.status, 200);
                const fullNameRows = await fullNameRes.json();
                assert.ok(fullNameRows.some((m) => m.id === item1.id));

                const partialRes = await fetch(`${url}/menu/?search=${encodeURIComponent('comb esp')}`);
                assert.equal(partialRes.status, 200);
                const partialRows = await partialRes.json();
                assert.ok(partialRows.some((m) => m.id === item1.id));

                const salPrefixRes = await fetch(`${url}/menu/?search=sal`);
                assert.equal(salPrefixRes.status, 200);
                const salPrefixRows = await salPrefixRes.json();
                assert.ok(salPrefixRows.some((m) => m.id === item1.id));
                assert.ok(salPrefixRows.some((m) => m.id === item2.id));

                const stopwordRes = await fetch(`${url}/menu/?search=${encodeURIComponent('Bolinhas de Salmão')}`);
                assert.equal(stopwordRes.status, 200);
                const stopwordRows = await stopwordRes.json();
                assert.ok(stopwordRows.some((m) => m.id === item2.id));

                const byCategoryRes = await fetch(`${url}/menu/?search=${encodeURIComponent('Temaki')}`);
                assert.equal(byCategoryRes.status, 200);
                assert.ok((await byCategoryRes.json()).some((m) => m.id === item3.id));

                const byIngredientRes = await fetch(`${url}/menu/?search=${encodeURIComponent('Atum')}`);
                assert.equal(byIngredientRes.status, 200);
                assert.ok((await byIngredientRes.json()).some((m) => m.id === item3.id));

                const byHashIdRes = await fetch(`${url}/menu/?search=${encodeURIComponent(`#${item1.id}`)}`);
                assert.equal(byHashIdRes.status, 200);
                const byHashIdRows = await byHashIdRes.json();
                assert.equal(byHashIdRows.length, 1);
                assert.equal(byHashIdRows[0].id, item1.id);
                assert.ok(Array.isArray(byHashIdRows[0].images) && byHashIdRows[0].images.length === 1);

                const byNumIdRes = await fetch(`${url}/menu/?search=${item1.id}`);
                assert.equal(byNumIdRes.status, 200);
                assert.ok((await byNumIdRes.json()).some((m) => m.id === item1.id));

                const oneCharRes = await fetch(`${url}/menu/?search=a`);
                assert.equal(oneCharRes.status, 200);
                assert.deepEqual(await oneCharRes.json(), []);

                const twoCharRes = await fetch(`${url}/menu/?search=sa`);
                assert.equal(twoCharRes.status, 200);
                assert.deepEqual(await twoCharRes.json(), []);

                const symbolsRes = await fetch(`${url}/menu/?search=${encodeURIComponent('+-*()@%')}`);
                assert.equal(symbolsRes.status, 200);
                assert.deepEqual(await symbolsRes.json(), []);

                const paginatedRes = await fetch(`${url}/menu/?search=REG053&page=1&limit=1`);
                assert.equal(paginatedRes.status, 200);
                const paginated = await paginatedRes.json();
                assert.equal(paginated.meta.total, 3);
                assert.equal(paginated.data.length, 1);
            });
        } finally {
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
        }
    });

    it('REG-054: cabeçalho Cache-Control no-store em /pedidos e /users e isolamento estrito nas transições sequenciais de busca e horas', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('Reg054Senha!');
        const phoneSuffix = String(Date.now()).slice(-6);
        const createdOrderIds = [];
        const createdCustomerIds = [];

        try {
            const adminUser = await dataSource.Customer.create({
                name: `Admin REG054 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(540),
                address: 'Rua Adm 54, 1',
                phone: `27941${phoneSuffix}`,
                role: 'admin',
            });
            const cliUm = await dataSource.Customer.create({
                name: `Helena Unica Reg054 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(541),
                address: 'Rua Helena, 10',
                phone: `27942${phoneSuffix}`,
                role: 'user',
            });
            const cliDois = await dataSource.Customer.create({
                name: `Mateus Exclusivo Reg054 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(542),
                address: 'Rua Mateus, 20',
                phone: `27943${phoneSuffix}`,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUm.id, cliDois.id);

            const nowMs = Date.now();
            const ped30m = await dataSource.Order.create({
                customer_id: cliUm.id,
                order_date: new Date(nowMs - 30 * 60 * 1000),
                order_items_id: tempMenuItemId,
                total_amount: 55.0,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
            });
            const ped2h = await dataSource.Order.create({
                customer_id: cliDois.id,
                order_date: new Date(nowMs - 2 * 60 * 60 * 1000),
                order_items_id: tempMenuItemId,
                total_amount: 65.0,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
            });
            const ped5h = await dataSource.Order.create({
                customer_id: cliDois.id,
                order_date: new Date(nowMs - 5 * 60 * 60 * 1000),
                order_items_id: tempMenuItemId,
                total_amount: 75.0,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
            });
            const ped3d = await dataSource.Order.create({
                customer_id: cliDois.id,
                order_date: new Date(nowMs - 3 * 24 * 60 * 60 * 1000),
                order_items_id: tempMenuItemId,
                total_amount: 85.0,
                status: 'Entregue',
                payment_method: 'Pix',
            });
            createdOrderIds.push(ped30m.id, ped2h.id, ped5h.id, ped3d.id);

            const adminJwt = await generateToken({
                id: adminUser.id,
                cpf: adminUser.cpf,
                role: adminUser.role,
            });
            const headers = { authorization: `Bearer ${adminJwt}` };

            await withEphemeralServer(async (url) => {
                // 1) Cache-Control: no-store em /users e /pedidos + isolamento em /users
                const usersAllRes = await fetch(`${url}/users/`, { headers });
                assert.equal(usersAllRes.status, 200);
                assert.equal(usersAllRes.headers.get('cache-control'), 'no-store');
                const usersAll = await usersAllRes.json();
                assert.ok(usersAll.some((u) => u.id === cliUm.id));
                assert.ok(usersAll.some((u) => u.id === cliDois.id));

                const usersByNameRes = await fetch(`${url}/users/?search=Helena`, { headers });
                assert.equal(usersByNameRes.status, 200);
                const usersByName = await usersByNameRes.json();
                assert.ok(usersByName.some((u) => u.id === cliUm.id));
                assert.equal(usersByName.some((u) => u.id === cliDois.id), false);

                const usersByHashOrderRes = await fetch(`${url}/users/?search=${encodeURIComponent(`#${ped2h.id}`)}`, { headers });
                assert.equal(usersByHashOrderRes.status, 200);
                const usersByHashOrder = await usersByHashOrderRes.json();
                assert.deepEqual(usersByHashOrder.map((u) => u.id), [cliDois.id]);

                const usersByNumOrderRes = await fetch(`${url}/users/?search=${ped3d.id}`, { headers });
                assert.equal(usersByNumOrderRes.status, 200);
                assert.deepEqual((await usersByNumOrderRes.json()).map((u) => u.id), [cliDois.id]);

                // 2) Isolamento sequencial em /pedidos por nome, #ID e janelas de horas (1h, 3h, 12h)
                const pedHojeRes = await fetch(`${url}/pedidos/`, { headers });
                assert.equal(pedHojeRes.status, 200);
                assert.equal(pedHojeRes.headers.get('cache-control'), 'no-store');

                const pedByNameRes = await fetch(`${url}/pedidos/?search=Helena`, { headers });
                assert.equal(pedByNameRes.status, 200);
                const pedByNameIds = (await pedByNameRes.json()).map((o) => o.id);
                assert.ok(pedByNameIds.includes(ped30m.id));
                assert.equal(pedByNameIds.includes(ped2h.id), false);
                assert.equal(pedByNameIds.includes(ped5h.id), false);

                const pedByIdRes = await fetch(`${url}/pedidos/?search=${encodeURIComponent(`#${ped3d.id}`)}`, { headers });
                assert.equal(pedByIdRes.status, 200);
                assert.deepEqual((await pedByIdRes.json()).map((o) => o.id), [ped3d.id]);

                const ped1hIds = (await (await fetch(`${url}/pedidos/?hours=1`, { headers })).json()).map((o) => o.id);
                assert.ok(ped1hIds.includes(ped30m.id));
                assert.equal(ped1hIds.includes(ped2h.id), false);
                assert.equal(ped1hIds.includes(ped5h.id), false);
                assert.equal(ped1hIds.includes(ped3d.id), false);

                const ped3hIds = (await (await fetch(`${url}/pedidos/?hours=3`, { headers })).json()).map((o) => o.id);
                assert.ok(ped3hIds.includes(ped30m.id));
                assert.ok(ped3hIds.includes(ped2h.id));
                assert.equal(ped3hIds.includes(ped5h.id), false);
                assert.equal(ped3hIds.includes(ped3d.id), false);

                const ped12hIds = (await (await fetch(`${url}/pedidos/?hours=12`, { headers })).json()).map((o) => o.id);
                assert.ok(ped12hIds.includes(ped30m.id));
                assert.ok(ped12hIds.includes(ped2h.id));
                assert.ok(ped12hIds.includes(ped5h.id));
                assert.equal(ped12hIds.includes(ped3d.id), false);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-055: edição, adição e remoção de taxa de entrega (delivery_fee) no pedido com recálculo automático do total e bloqueio para usuário comum', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('Reg055Senha!');
        const phoneSuffix = String(Date.now()).slice(-6);
        const createdOrderIds = [];
        const createdAddressIds = [];
        const createdCustomerIds = [];

        try {
            const adminUser = await dataSource.Customer.create({
                name: `Admin Taxa REG055 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(550),
                address: 'Rua Adm 55, 1',
                phone: `27944${phoneSuffix}`,
                role: 'admin',
            });
            const cliUser = await dataSource.Customer.create({
                name: `Cliente Taxa REG055 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(551),
                address: 'Rua Cli 55, 2',
                phone: `27945${phoneSuffix}`,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUser.id);

            const addrPraia = await dataSource.Address.create({
                customer_id: cliUser.id,
                name: 'Casa',
                CEP: '29055200',
                estado: 'ES',
                rua: 'Rua Aleixo Netto',
                numero_casa: '100',
                bairro: 'Praia do Canto',
                cidade: 'Vitória',
            });
            createdAddressIds.push(addrPraia.id);

            const adminJwt = await generateToken({
                id: adminUser.id,
                cpf: adminUser.cpf,
                role: adminUser.role,
            });
            const userJwt = await generateToken({
                id: cliUser.id,
                cpf: cliUser.cpf,
                role: cliUser.role,
            });

            await withEphemeralServer(async (url) => {
                // 1) Usuário comum tentando forjar delivery_fee: 0 no POST tem a taxa ignorada e paga R$ 10,00 de Praia do Canto
                const userPostRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${userJwt}`,
                    },
                    body: JSON.stringify({
                        order_items: [{ menu_item_id: tempMenuItemId, quantity: 1 }],
                        order_type: 'delivery',
                        address_id: addrPraia.id,
                        payment_method: 'Pix',
                        delivery_fee: 0,
                    }),
                });
                assert.equal(userPostRes.status, 201);
                const userOrder = await userPostRes.json();
                createdOrderIds.push(userOrder.id);
                assert.equal(Number(userOrder.delivery_fee), 10);
                const itemPrice = Number(Number(userOrder.total_amount - 10).toFixed(2));

                // 2) Admin cria pedido Delivery com taxa manual R$ 15,00
                const adminPostRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        customer_id: cliUser.id,
                        order_items: [{ menu_item_id: tempMenuItemId, quantity: 1 }],
                        order_type: 'delivery',
                        address_id: addrPraia.id,
                        payment_method: 'Pix',
                        delivery_fee: 15,
                    }),
                });
                assert.equal(adminPostRes.status, 201);
                const adminOrder = await adminPostRes.json();
                createdOrderIds.push(adminOrder.id);
                assert.equal(Number(adminOrder.delivery_fee), 15);
                assert.equal(Number(adminOrder.total_amount), Number((itemPrice + 15).toFixed(2)));

                // 3) Admin altera delivery_fee no PUT de 10 para 14 -> total_amount aumenta +4 automaticamente
                const putAlterRes = await fetch(`${url}/pedidos/${userOrder.id}`, {
                    method: 'PUT',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ delivery_fee: 14 }),
                });
                assert.equal(putAlterRes.status, 200);
                const afterAlter = await dataSource.Order.findByPk(userOrder.id);
                assert.equal(Number(afterAlter.delivery_fee), 14);
                assert.equal(Boolean(afterAlter.delivery_fee_to_be_arranged), false);
                assert.equal(Number(afterAlter.total_amount), Number((itemPrice + 14).toFixed(2)));

                // 4) Admin retira a taxa (delivery_fee: 0) -> total_amount desconta 14 automaticamente
                const putRemoveRes = await fetch(`${url}/pedidos/${userOrder.id}`, {
                    method: 'PUT',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ delivery_fee: 0 }),
                });
                assert.equal(putRemoveRes.status, 200);
                const afterRemove = await dataSource.Order.findByPk(userOrder.id);
                assert.equal(Number(afterRemove.delivery_fee), 0);
                assert.equal(Number(afterRemove.total_amount), itemPrice);

                // 5) Adiciona taxa R$ 12,50 a pedido que estava "a combinar" -> limpa delivery_fee_to_be_arranged e soma +12,50
                await afterRemove.update({ delivery_fee_to_be_arranged: true });
                const putAddRes = await fetch(`${url}/pedidos/${userOrder.id}`, {
                    method: 'PUT',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ delivery_fee: 12.5 }),
                });
                assert.equal(putAddRes.status, 200);
                const afterAdd = await dataSource.Order.findByPk(userOrder.id);
                assert.equal(Number(afterAdd.delivery_fee), 12.5);
                assert.equal(Boolean(afterAdd.delivery_fee_to_be_arranged), false);
                assert.equal(Number(afterAdd.total_amount), Number((itemPrice + 12.5).toFixed(2)));

                // 6) Valida taxa negativa (400) e remoção de taxa ao mudar modalidade para pickup
                const badFeeRes = await fetch(`${url}/pedidos/${userOrder.id}`, {
                    method: 'PUT',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ delivery_fee: -5 }),
                });
                assert.equal(badFeeRes.status, 400);

                const toPickupRes = await fetch(`${url}/pedidos/${userOrder.id}`, {
                    method: 'PUT',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({ order_type: 'pickup' }),
                });
                assert.equal(toPickupRes.status, 200);
                const afterPickup = await dataSource.Order.findByPk(userOrder.id);
                assert.equal(afterPickup.order_type, 'pickup');
                assert.equal(Number(afterPickup.delivery_fee), 0);
                assert.equal(Number(afterPickup.total_amount), itemPrice);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdAddressIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddressIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-056: peças unitárias Hot exigem múltiplos de 5 por sabor em POST /pedidos/, expõem quantity_step em /units e preservam menu_items prontos', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('Reg056Senha!');
        const phoneSuffix = String(Date.now()).slice(-6);
        const createdOrderIds = [];
        const createdUnitIds = [];
        const createdMenuIds = [];
        const createdCustomerIds = [];

        try {
            const adminUser = await dataSource.Customer.create({
                name: `Admin Hot REG056 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(560),
                address: 'Rua Adm 56, 1',
                phone: `27934${phoneSuffix}`,
                role: 'admin',
            });
            const cliUser = await dataSource.Customer.create({
                name: `Cliente Hot REG056 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(561),
                address: 'Rua Cli 56, 2',
                phone: `27935${phoneSuffix}`,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUser.id);

            const unitSushi = await dataSource.Unit.create({
                category: 'Sushi',
                name: 'Sushi Salmão REG056',
                price: 3.0,
            });
            const unitHotSalmao = await dataSource.Unit.create({
                category: 'Hot',
                name: 'Hot Salmão REG056',
                price: 3.1,
            });
            const unitHotEspecial = await dataSource.Unit.create({
                category: 'Hot Especial',
                name: 'Hot Salmão Alho-Poró REG056',
                price: 4.1,
            });
            createdUnitIds.push(unitSushi.id, unitHotSalmao.id, unitHotEspecial.id);

            const menuHot = await dataSource.Menu_item.create({
                name: `Porção 10 Hot Filadélfia REG056 ${uniqueSuffix}`,
                category: 'Hot',
                ingredients: '10 peças de Hot Filadélfia',
                price: 35.0,
                description: 'Porção pronta',
                quantity: 10,
                stock: 8,
            });
            createdMenuIds.push(menuHot.id);

            const adminJwt = await generateToken({
                id: adminUser.id,
                cpf: adminUser.cpf,
                role: adminUser.role,
            });
            const userJwt = await generateToken({
                id: cliUser.id,
                cpf: cliUser.cpf,
                role: cliUser.role,
            });

            await withEphemeralServer(async (url) => {
                // 1) GET /units/ e GET /menu/pecas expõem quantity_step corretamente
                const unitsRes = await fetch(`${url}/units/`);
                assert.equal(unitsRes.status, 200);
                const unitsBody = await unitsRes.json();
                const fetchedSushi = unitsBody.find((u) => u.id === unitSushi.id);
                const fetchedHot = unitsBody.find((u) => u.id === unitHotSalmao.id);
                const fetchedHotEsp = unitsBody.find((u) => u.id === unitHotEspecial.id);
                assert.equal(fetchedSushi?.quantity_step, 1);
                assert.equal(fetchedHot?.quantity_step, 5);
                assert.equal(fetchedHotEsp?.quantity_step, 5);

                const pecasRes = await fetch(`${url}/menu/pecas`);
                assert.equal(pecasRes.status, 200);
                const pecasBody = await pecasRes.json();
                assert.equal(pecasBody.find((u) => u.id === unitHotSalmao.id)?.quantity_step, 5);
                assert.equal(pecasBody.find((u) => u.id === unitSushi.id)?.quantity_step, 1);

                // Admin cadastra nova peça Hot e API já retorna quantity_step: 5
                const createHotUnitRes = await fetch(`${url}/units/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        category: 'Hots',
                        name: `Hot Couve REG056 ${uniqueSuffix}`,
                        price: 4.5,
                    }),
                });
                assert.equal(createHotUnitRes.status, 201);
                const createdHotUnit = await createHotUnitRes.json();
                createdUnitIds.push(createdHotUnit.id);
                assert.equal(createdHotUnit.quantity_step, 5);

                // 2) Rejeita quantidades 1, 2, 4 e 6 de Hot (e não abate estoque do menu_item enviado junto)
                const stockBefore = Number((await dataSource.Menu_item.findByPk(menuHot.id)).stock);
                for (const badQty of [1, 2, 4, 6]) {
                    const badRes = await fetch(`${url}/pedidos/`, {
                        method: 'POST',
                        headers: {
                            'content-type': 'application/json',
                            authorization: `Bearer ${userJwt}`,
                        },
                        body: JSON.stringify({
                            order_type: 'pickup',
                            payment_method: 'Pix',
                            order_items: [{ menu_item_id: menuHot.id, quantity: 1 }],
                            unit_items: [{ unit_id: unitHotSalmao.id, quantity: badQty }],
                        }),
                    });
                    assert.equal(badRes.status, 400, `Quantidade ${badQty} em peça Hot deve retornar 400`);
                    const badJson = await badRes.json();
                    assert.ok(String(badJson.msg || '').includes('5 em 5 unidades'));
                }
                const stockAfterRejected = Number((await dataSource.Menu_item.findByPk(menuHot.id)).stock);
                assert.equal(stockAfterRejected, stockBefore, 'Pedido Hot inválido não pode abater estoque de menu_item');

                // 3) Rejeita soma de sabores distintos (3x Hot Salmão + 2x Hot Especial) e também rejeita para admin
                const mixedFlavorsRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${userJwt}`,
                    },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        unit_items: [
                            { unit_id: unitHotSalmao.id, quantity: 3 },
                            { unit_id: unitHotEspecial.id, quantity: 2 },
                        ],
                    }),
                });
                assert.equal(mixedFlavorsRes.status, 400);

                const adminBadRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        customer_id: cliUser.id,
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        unit_items: [{ unit_id: unitHotEspecial.id, quantity: 3 }],
                    }),
                });
                assert.equal(adminBadRes.status, 400);

                // 4) Entradas duplicadas do mesmo unit_id Hot: 2+2=4 -> 400; 2+3=5 -> 201
                const dupBadRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${userJwt}`,
                    },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        unit_items: [
                            { unit_id: unitHotSalmao.id, quantity: 2 },
                            { unit_id: unitHotSalmao.id, quantity: 2 },
                        ],
                    }),
                });
                assert.equal(dupBadRes.status, 400);

                const dupOkRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${userJwt}`,
                    },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        unit_items: [
                            { unit_id: unitHotSalmao.id, quantity: 2 },
                            { unit_id: unitHotSalmao.id, quantity: 3 },
                        ],
                    }),
                });
                assert.equal(dupOkRes.status, 201);
                const dupOkJson = await dupOkRes.json();
                createdOrderIds.push(dupOkJson.id);
                assert.equal(Number(dupOkJson.total_amount), Number((5 * 3.1).toFixed(2)));

                // 5) Aceita 5x Hot + 10x Hot Especial + 2x Sushi livre + 1x porção pronta de Hot no cardápio
                const validComboRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${userJwt}`,
                    },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        order_items: [{ menu_item_id: menuHot.id, quantity: 1 }],
                        unit_items: [
                            { unit_id: unitHotSalmao.id, quantity: 5 },
                            { unit_id: unitHotEspecial.id, quantity: 10 },
                            { unit_id: unitSushi.id, quantity: 2 },
                        ],
                    }),
                });
                assert.equal(validComboRes.status, 201);
                const validComboJson = await validComboRes.json();
                createdOrderIds.push(validComboJson.id);
                const expectedComboTotal = Number((35.0 + 5 * 3.1 + 10 * 4.1 + 2 * 3.0).toFixed(2));
                assert.equal(Number(validComboJson.total_amount), expectedComboTotal);

                // 6) Item pronto de menu_items com "Hot" no nome continua sendo pedido normalmente com quantity 1
                const menuOnlyRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${userJwt}`,
                    },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        order_items: [{ menu_item_id: menuHot.id, quantity: 1 }],
                    }),
                });
                assert.equal(menuOnlyRes.status, 201);
                const menuOnlyJson = await menuOnlyRes.json();
                createdOrderIds.push(menuOnlyJson.id);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdUnitIds.length > 0) {
                await dataSource.Unit.destroy({ where: { id: createdUnitIds } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-057: normalização unificada de telefone (+55/0055/055/550/DDD 55) entre sanitizePhone, CustomerServices.getCustomerByPhone e bot WhatsApp', async () => {
        const { sanitizePhone } = require('../src/middlewares/inputValidator.js');
        const cs = new CustomerServices();
        const createdIds = [];

        try {
            assert.equal(sanitizePhone('005527988460527'), '27988460527');
            assert.equal(sanitizePhone('05527988460527'), '27988460527');
            assert.equal(sanitizePhone('+55 027 98846-0527'), '27988460527');
            assert.equal(sanitizePhone('+55 (55) 99887-7665'), '55998877665');

            const cDdd55 = await dataSource.Customer.create({
                name: 'Cliente Reg DDD55',
                password: null,
                cpf: null,
                address: null,
                phone: '55998877600',
                role: 'user',
            });
            createdIds.push(cDdd55.id);

            const cEs = await dataSource.Customer.create({
                name: 'Cliente Reg ES',
                password: null,
                cpf: null,
                address: null,
                phone: '27998877600',
                role: 'user',
            });
            createdIds.push(cEs.id);

            // Busca bidirecional encontra 11 dígitos mesmo quando consultado com prefixo DDI 55
            const foundByDdi = await cs.getCustomerByPhone('5527998877600');
            assert.ok(foundByDdi);
            assert.equal(foundByDdi.id, cEs.id);

            const foundDdd55 = await cs.getCustomerByPhone('+55 (55) 99887-7600');
            assert.ok(foundDdd55);
            assert.equal(foundDdd55.id, cDdd55.id);
        } finally {
            if (createdIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdIds } }).catch(() => {});
            }
        }
    });

    it('REG-058: proteção contra password === null em /login, PUT /users/:id e DELETE /users/:id + garantia de hash bcrypt único', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const createdIds = [];
        try {
            const silentUser = await dataSource.Customer.create({
                name: 'Silencioso Reg 058',
                password: null,
                cpf: null,
                address: null,
                phone: '27991118899',
                role: 'user',
            });
            createdIds.push(silentUser.id);
            const silentJwt = await generateToken({ id: silentUser.id, cpf: null, role: 'user' });

            await withEphemeralServer(async (url) => {
                // Login nunca dá 500
                const loginRes = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ phone: '27991118899', password: 'Teste123!' }),
                });
                assert.equal(loginRes.status, 401);

                // PUT /users/:id com currentPassword nunca dá 500
                const putRes = await fetch(`${url}/users/${silentUser.id}`, {
                    method: 'PUT',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${silentJwt}`,
                    },
                    body: JSON.stringify({
                        password: 'NovaSenha123!',
                        currentPassword: 'QualquerSenha123!',
                    }),
                });
                assert.equal(putRes.status, 401);

                // DELETE /users/:id com currentPassword nunca dá 500
                const delRes = await fetch(`${url}/users/${silentUser.id}`, {
                    method: 'DELETE',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${silentJwt}`,
                    },
                    body: JSON.stringify({ currentPassword: 'QualquerSenha123!' }),
                });
                assert.equal(delRes.status, 401);

                // Upgrade em /register aplica hash único (bcrypt.compare true e prefixo $2b$ ou $2a$)
                const bcrypt = require('bcrypt');
                const plain = 'SenhaUnicaReg123!';
                const regRes = await fetch(`${url}/register`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        name: 'Silencioso Ativado Reg',
                        password: plain,
                        repeatPassword: plain,
                        cpf: buildValidCpf(88),
                        phone: '27991118899',
                        address: {
                            CEP: '29010-000',
                            estado: 'ES',
                            rua: 'Rua Reg',
                            numero_casa: '10',
                            bairro: 'Centro',
                            cidade: 'Vitória',
                        },
                    }),
                });
                assert.equal(regRes.status, 201);
                const updatedDb = await dataSource.Customer.findByPk(silentUser.id);
                assert.ok(/^\$2[aby]\$\d{2}\$/.test(updatedDb.password));
                assert.equal(await bcrypt.compare(plain, updatedDb.password), true);
            });
        } finally {
            if (createdIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdIds } }).catch(() => {});
            }
        }
    });

    it('REG-059: envio conjunto de addons + notes em POST /pedidos/ preserva ambos no pedido persistido', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const createdCustomerIds = [];
        const createdMenuIds = [];
        const createdOrderIds = [];
        try {
            const cust = await dataSource.Customer.create({
                name: 'Cliente Reg 059',
                password: await EncryptPassword('Reg059123!'),
                cpf: buildValidCpf(89),
                address: 'Rua 059',
                phone: '27992228899',
                role: 'user',
            });
            createdCustomerIds.push(cust.id);
            const menu = await dataSource.Menu_item.create({
                name: `Temaki Reg059 ${uniqueSuffix}`,
                category: 'Temaki',
                ingredients: 'Salmão',
                price: 30.0,
                description: 'Reg059',
                quantity: 1,
                stock: 10,
            });
            createdMenuIds.push(menu.id);
            const userJwt = await generateToken({ id: cust.id, cpf: cust.cpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                const res = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${userJwt}`,
                    },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        order_items: [{ menu_item_id: menu.id, quantity: 1 }],
                        addons: [{ name: 'Molho shoyo', quantity: 2 }],
                        notes: 'Caprichar no gergelim',
                    }),
                });
                assert.equal(res.status, 201);
                const body = await res.json();
                createdOrderIds.push(body.id);
                assert.equal(Number(body.total_amount), 36.0);
                assert.ok(body.notes.includes('Caprichar no gergelim'));
                assert.ok(body.notes.includes('2x Molho shoyo'));
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-060: OrderController e CustomerController nunca importam whatsappWeb.js diretamente e OpenAPI documenta as 4 novas rotas', () => {
        for (const rel of ['src/controller/OrderController.js', 'src/controller/CustomerController.js', 'src/services/OrderWhatsAppServices.js']) {
            const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
            assert.equal(src.includes('whatsappWeb.js'), false, `${rel} não deve importar whatsappWeb.js diretamente`);
        }

        const swaggerSpec = require('../src/docs/swaggerSpec.js');
        assert.ok(swaggerSpec.paths['/admin/customers/search']?.get, 'OpenAPI deve documentar GET /admin/customers/search');
        assert.ok(swaggerSpec.paths['/admin/orders/{id}/resend-whatsapp']?.post, 'OpenAPI deve documentar POST /admin/orders/{id}/resend-whatsapp');
        assert.ok(swaggerSpec.paths['/auth/forgot-password']?.post, 'OpenAPI deve documentar POST /auth/forgot-password');
        assert.ok(swaggerSpec.paths['/auth/reset-password']?.post, 'OpenAPI deve documentar POST /auth/reset-password');
        assert.ok(swaggerSpec.paths['/store/schedule']?.put, 'OpenAPI deve documentar PUT /store/schedule');
    });

    it('REG-061: grade padrão 18:30-22:30 abre/fecha automaticamente em BRT e respeita sobrescrita manual até o próximo marco', async () => {
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const { cloneDefaultBusinessHours } = require('../src/cfg/storeSchedule.js');
        const svc = new StoreSettingServices();

        try {
            await svc.updateStoreSchedule({
                auto_schedule_enabled: true,
                business_hours: cloneDefaultBusinessHours(),
            });

            // 18:29 fechado -> 18:30 aberto -> 22:29 aberto -> 22:30 fechado
            assert.equal((await svc.getStoreStatus({ now: new Date('2026-12-08T18:29:00.000-03:00') })).is_open, false);
            assert.equal((await svc.getStoreStatus({ now: new Date('2026-12-08T18:30:00.000-03:00') })).is_open, true);
            assert.equal((await svc.getStoreStatus({ now: new Date('2026-12-08T22:29:00.000-03:00') })).is_open, true);
            assert.equal((await svc.getStoreStatus({ now: new Date('2026-12-08T22:30:00.000-03:00') })).is_open, false);

            // Abertura manual antecipada às 17:00 mantém aberta às 17:30 e fecha sozinha às 22:30
            await svc.updateStoreStatus({ is_open: true }, { now: new Date('2026-12-08T17:00:00.000-03:00') });
            const at1730 = await svc.getStoreStatus({ now: new Date('2026-12-08T17:30:00.000-03:00') });
            assert.equal(at1730.is_open, true);
            assert.equal(at1730.manual_override_active, true);

            const at2230 = await svc.getStoreStatus({ now: new Date('2026-12-08T22:30:00.000-03:00') });
            assert.equal(at2230.is_open, false);
            assert.equal(at2230.manual_override_active, false);

            // Fechamento manual às 20:00 mantém fechada às 20:30 e reabre sozinha às 18:30 do dia seguinte
            await svc.updateStoreStatus({ is_open: false }, { now: new Date('2026-12-08T20:00:00.000-03:00') });
            const at2030 = await svc.getStoreStatus({ now: new Date('2026-12-08T20:30:00.000-03:00') });
            assert.equal(at2030.is_open, false);
            assert.equal(at2030.manual_override_active, true);

            const nextDay1830 = await svc.getStoreStatus({ now: new Date('2026-12-09T18:30:00.000-03:00') });
            assert.equal(nextDay1830.is_open, true);
            assert.equal(nextDay1830.manual_override_active, false);
        } finally {
            StoreSettingServices.resetNowProvider();
            await svc.updateStoreSchedule({
                auto_schedule_enabled: true,
                business_hours: cloneDefaultBusinessHours(),
            }).catch(() => {});
            await svc.updateStoreStatus({ is_open: true, closed_message: null }).catch(() => {});
        }
    });

    it('REG-062: sincronia da coluna order_items.notes entre model, MySQL e SequelizeMeta + cobertura OpenAPI das 78 rotas', async () => {
        const notesAttr = dataSource.Order_item.rawAttributes.notes;
        assert.ok(notesAttr, 'Model Order_item deve declarar atributo notes');
        assert.equal(notesAttr.allowNull, true);

        const [cols] = await dataSource.sequelize.query("SHOW COLUMNS FROM order_items LIKE 'notes'");
        assert.equal(cols.length, 1);
        assert.equal(cols[0].Null, 'YES');

        const [migrations] = await dataSource.sequelize.query(
            "SELECT name FROM SequelizeMeta WHERE name = '20261207163000-add-notes-to-order-items.js'"
        );
        assert.equal(migrations.length, 1);

        const swaggerSpec = require('../src/docs/swaggerSpec.js');
        assert.ok(swaggerSpec.paths['/admin/customers/soft']?.post);
        assert.ok(swaggerSpec.paths['/auth/soft-account/check']?.post);
        assert.ok(swaggerSpec.paths['/auth/soft-account/request-otp']?.post);
        assert.ok(swaggerSpec.paths['/auth/soft-account/verify-otp']?.post);
    });

    it('REG-063: endpoint /auth/soft-account/check não vaza dados pessoais de cliente existente nem exige autenticação', async () => {
        const { validateSoftAccountCheckInput, validateSoftAccountVerifyOtpInput, validateCreateSoftCustomerInput } =
            require('../src/middlewares/inputValidator.js');
        assert.equal(typeof validateSoftAccountCheckInput, 'function');
        assert.equal(typeof validateSoftAccountVerifyOtpInput, 'function');
        assert.equal(typeof validateCreateSoftCustomerInput, 'function');

        const tempCust = await dataSource.Customer.create({
            name: 'Cliente Reg063 Sigilo',
            password: null,
            cpf: null,
            address: 'Rua Sigilosa, 999 - Centro',
            phone: '55991119900',
            role: 'user',
        });
        try {
            await withEphemeralServer(async (url) => {
                const res = await fetch(`${url}/auth/soft-account/check`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phone: '+55 (55) 99111-9900' }),
                });
                assert.equal(res.status, 200);
                const json = await res.json();
                assert.deepEqual(json, { hasSoftAccount: true });
                const rawStr = JSON.stringify(json);
                assert.equal(rawStr.includes('Sigilo'), false);
                assert.equal(rawStr.includes('999'), false);
            });
        } finally {
            await dataSource.Customer.destroy({ where: { id: tempCust.id } }).catch(() => {});
        }
    });

    it('REG-064: trava atômica por assinatura (order_dispatch_locks) bloqueia race condition duplicada no WhatsApp (retirada/confirmação) e libera apenas em erro ou reenvio manual', async () => {
        const { dispatchOrderWhatsApp } = require('../src/services/OrderWhatsAppServices.js');
        const tempCust = await dataSource.Customer.create({
            name: 'Cliente Reg064 Retirada',
            password: null,
            cpf: null,
            phone: '27998887766',
            role: 'user',
        });
        const tempMenu = await dataSource.Menu_item.create({
            name: 'Prato Reg064',
            category: 'Temaki',
            price: 35.0,
            stock: 10,
            quantity: 1,
        });
        const tempOrder = await dataSource.Order.create({
            customer_id: tempCust.id,
            order_date: new Date(),
            order_items_id: tempMenu.id,
            total_amount: 35.0,
            order_type: 'pickup',
            payment_method: 'Dinheiro',
            status: 'Confirmado',
            paid: true,
        });

        try {
            let sendsConfirmation = 0;
            let sendsDispatch = 0;
            let failOnce = false;
            const fakeBot = {
                getHealth: async () => ({ botReady: true }),
                sendCustomerOrder: async (orderId) => {
                    if (failOnce) {
                        const err = new Error('Bot indisponível temporariamente');
                        err.status = 503;
                        throw err;
                    }
                    sendsConfirmation += 1;
                    await new Promise((r) => setTimeout(r, 25));
                    return { orderId, chatId: '5527998887766@c.us' };
                },
                dispatchOrderForDelivery: async (orderId) => {
                    sendsDispatch += 1;
                    await new Promise((r) => setTimeout(r, 25));
                    return { orderId, chatId: '5527998887766@c.us', status: 'Saiu para entrega' };
                },
            };

            // 1) Duas chamadas concorrentes para confirmação automática -> exatamente 1 envio real
            const [c1, c2] = await Promise.all([
                dispatchOrderWhatsApp(tempOrder.id, 'confirmation', { botClient: fakeBot }),
                dispatchOrderWhatsApp(tempOrder.id, 'confirmation', { botClient: fakeBot }),
            ]);
            assert.equal(sendsConfirmation, 1);
            assert.ok(c1.deduplicated || c2.deduplicated);

            // 2) Tentativa posterior automática continua bloqueada (já enviado 1x)
            const c3 = await dispatchOrderWhatsApp(tempOrder.id, 'confirmation', { botClient: fakeBot });
            assert.equal(sendsConfirmation, 1);
            assert.equal(c3.deduplicated, true);

            // 3) Se ocorreu erro na tentativa (dispatch failed), libera nova tentativa; após sucesso, bloqueia duplicação simultânea
            failOnce = true;
            await dispatchOrderWhatsApp(tempOrder.id, 'confirmation', { manual: true, botClient: fakeBot });
            failOnce = false;
            await dispatchOrderWhatsApp(tempOrder.id, 'confirmation', { manual: true, botClient: fakeBot });
            assert.equal(sendsConfirmation, 2);

            // 4) Race condition na liberação/retirada -> exatamente 1 dispatch
            await Promise.all([
                dispatchOrderWhatsApp(tempOrder.id, 'dispatch', { botClient: fakeBot }),
                dispatchOrderWhatsApp(tempOrder.id, 'dispatch', { botClient: fakeBot }),
            ]);
            assert.equal(sendsDispatch, 1);

            // 5) Race condition de trava de impressão diretamente no MySQL (Order_dispatch_locks sem deadlock InnoDB)
            const { PrintServices } = require('../src/services/PrintServices.js');
            let liveEmitted = 0;
            const livePrintServices = new PrintServices({
                printSocket: {
                    emitPrintJob() {
                        liveEmitted += 1;
                        return true;
                    },
                },
            });
            await Promise.all([
                livePrintServices.dispatchOrderPrintJobs(tempOrder.id, { ticketTypes: ['kitchen', 'delivery'], reprint: false }),
                livePrintServices.dispatchOrderPrintJobs(tempOrder.id, { ticketTypes: ['kitchen', 'delivery'], reprint: false }),
            ]);
            assert.equal(liveEmitted, 2);
        } finally {
            await dataSource.Order.destroy({ where: { id: tempOrder.id } }).catch(() => {});
            await dataSource.Menu_item.destroy({ where: { id: tempMenu.id } }).catch(() => {});
            await dataSource.Customer.destroy({ where: { id: tempCust.id } }).catch(() => {});
        }
    });

    it('REG-066: POST /pedidos/, PUT /pedidos/:id e POST /pedidos/mesa/:number/fechar validam soma completa de múltiplos pagamentos e registram caixa líquido', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('Reg066Senha!');
        const createdOrderIds = [];
        const createdCustomerIds = [];
        let createdCashRegisterId = null;
        let createdMenu = null;

        try {
            const adminUser = await dataSource.Customer.create({
                name: `Admin MultiPay REG066 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(660),
                address: 'Rua Adm 66, 1',
                phone: `27966${String(Date.now()).slice(-6)}`,
                role: 'admin',
            });
            const cliUser = await dataSource.Customer.create({
                name: `Cliente Mesa REG066 ${uniqueSuffix}`,
                password: null,
                cpf: null,
                phone: null,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUser.id);

            createdMenu = await dataSource.Menu_item.create({
                name: `Combo REG066 ${uniqueSuffix}`,
                category: 'Combinados',
                price: 50.0,
                stock: 20,
                quantity: 1,
            });

            let openCash = await dataSource.Cash_register.findOne({ where: { status: 'open' } });
            if (!openCash) {
                openCash = await dataSource.Cash_register.create({
                    opened_by_id: adminUser.id,
                    opened_by_name: adminUser.name,
                    status: 'open',
                    initial_balance: 100.0,
                    opened_at: new Date(),
                });
                createdCashRegisterId = openCash.id;
                await dataSource.Cash_movement.create({
                    cash_register_id: openCash.id,
                    type: 'initial',
                    direction: 'in',
                    amount: 100.0,
                    payment_method: 'Dinheiro',
                    description: 'SALDO INICIAL',
                    created_by_name: adminUser.name,
                });
            }

            const adminJwt = await generateToken({
                id: adminUser.id,
                cpf: adminUser.cpf,
                role: adminUser.role,
            });

            await withEphemeralServer(async (url) => {
                // 1) POST /pedidos/ com payments inferior ao total (50) -> 400
                const postUnder = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        status: 'Confirmado',
                        paid: true,
                        require_open_cash_register: true,
                        order_items: [{ menu_item_id: createdMenu.id, quantity: 1 }],
                        payments: [{ payment_method: 'Pix', amount: 30 }],
                    }),
                });
                assert.equal(postUnder.status, 400);

                // 2) Cria pedido em aberto na Mesa 08 (R$ 50, paid: false)
                const postMesa = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'dine_in',
                        table_number: '8',
                        payment_method: 'Pix',
                        status: 'Em preparo',
                        paid: false,
                        order_items: [{ menu_item_id: createdMenu.id, quantity: 1 }],
                    }),
                });
                assert.equal(postMesa.status, 201);
                const pedidoMesa = await postMesa.json();
                createdOrderIds.push(pedidoMesa.id);

                // 3) PUT /pedidos/:id adicionando +1 item (total R$ 100) com soma insuficiente (R$ 80) -> 400 e rollback
                const putUnder = await fetch(`${url}/pedidos/${pedidoMesa.id}`, {
                    method: 'PUT',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        order_items: [{ menu_item_id: createdMenu.id, quantity: 2 }],
                        paid: true,
                        status: 'Confirmado',
                        require_open_cash_register: true,
                        payments: [
                            { payment_method: 'Pix', amount: 30 },
                            { payment_method: 'Dinheiro', amount: 50 },
                        ],
                    }),
                });
                assert.equal(putUnder.status, 400);
                const pedidoNaoAlterado = await dataSource.Order.findByPk(pedidoMesa.id);
                assert.equal(Number(pedidoNaoAlterado.total_amount), 50);
                assert.equal(pedidoNaoAlterado.paid, false);

                // 4) PUT /pedidos/:id adicionando +1 item (total R$ 100) mantendo em aberto (paid: false) -> 200
                const putAddOpen = await fetch(`${url}/pedidos/${pedidoMesa.id}`, {
                    method: 'PUT',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        order_items: [{ menu_item_id: createdMenu.id, quantity: 2 }],
                        paid: false,
                        status: 'Em preparo',
                    }),
                });
                assert.equal(putAddOpen.status, 200);
                const pedidoAtualizado = await dataSource.Order.findByPk(pedidoMesa.id);
                assert.equal(Number(pedidoAtualizado.total_amount), 100);
                assert.equal(pedidoAtualizado.paid, false);

                // 5) POST /pedidos/mesa/8/fechar com excesso eletrônico (Pix 60 + Crédito 50 > 100) -> 400
                const closeOverElectronic = await fetch(`${url}/pedidos/mesa/8/fechar`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        payment_method: 'Pix',
                        payments: [
                            { payment_method: 'Pix', amount: 60 },
                            { payment_method: 'Cartão Crédito', amount: 50 },
                        ],
                    }),
                });
                assert.equal(closeOverElectronic.status, 400);

                // 6) POST /pedidos/mesa/8/fechar com Dinheiro 80 + Pix 40 (total 120, troco 20) -> 200 e caixa líquido 60 + 40 = 100
                const closeOk = await fetch(`${url}/pedidos/mesa/8/fechar`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${adminJwt}`,
                    },
                    body: JSON.stringify({
                        payment_method: 'Dinheiro',
                        payments: [
                            { payment_method: 'Dinheiro', amount: 80 },
                            { payment_method: 'Pix', amount: 40 },
                        ],
                    }),
                });
                assert.equal(closeOk.status, 200);
                const movs = await dataSource.Cash_movement.findAll({
                    where: { cash_register_id: openCash.id, order_id: pedidoMesa.id, is_reversed: false },
                    order: [['id', 'ASC']],
                });
                assert.equal(movs.length, 2);
                const movDin = movs.find((m) => m.payment_method === 'Dinheiro');
                const movPix = movs.find((m) => m.payment_method === 'Pix');
                assert.equal(Number(movDin.amount), 60);
                assert.equal(Number(movPix.amount), 40);
            });
        } finally {
            for (const oid of createdOrderIds) {
                await dataSource.Cash_movement.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdCashRegisterId) {
                await dataSource.Cash_movement.destroy({ where: { cash_register_id: createdCashRegisterId } }).catch(() => {});
                await dataSource.Cash_register.destroy({ where: { id: createdCashRegisterId } }).catch(() => {});
            }
            if (createdMenu) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenu.id } }).catch(() => {});
            }
            for (const cid of createdCustomerIds) {
                await dataSource.Customer.destroy({ where: { id: cid } }).catch(() => {});
            }
        }
    });

    it('REG-067: cliente na mesa (POST /pedidos/mesa com append_to_open_order) anexa itens na mesma comanda aberta, imprime apenas os novos itens em 1 via kitchen e permite reimpressão completa', async () => {
        const http = require('node:http');
        const { io: ioClient } = require('socket.io-client');
        const app = require('../app.js');
        const printSocket = require('../src/cfg/printSocket.js');
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const { PrintServices } = require('../src/services/PrintServices.js');
        const { generateToken } = require('../src/middlewares/jwToken.js');

        const storeSvc = new StoreSettingServices();
        const printSvc = new PrintServices();
        const hashedPw = await EncryptPassword('Reg067Senha!');
        const createdOrderIds = [];
        const createdCustomerIds = [];
        const createdMenuIds = [];
        const createdUnitIds = [];
        let createdCashRegisterId = null;

        const origToken = process.env.PRINT_AGENT_TOKEN;
        const testPrintToken = 'reg067_print_tok_8f3a2c1d9e4b5067';
        process.env.PRINT_AGENT_TOKEN = testPrintToken;

        await printSocket.closePrintSocket();
        const srv = http.createServer(app);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        const url = `http://127.0.0.1:${srv.address().port}`;

        let agentClient = null;
        const receivedJobs = [];

        try {
            printSocket.initPrintSocket(srv, {
                tokenResolver: () => testPrintToken,
                onPrintAck: async ({ orderId, ticketType, printedAt }) => {
                    await printSvc.markOrderTicketPrinted({ orderId, ticketType, printedAt });
                },
            });

            agentClient = ioClient(url, {
                auth: { token: testPrintToken },
                reconnection: false,
                transports: ['websocket'],
            });
            await new Promise((resolve) => {
                agentClient.on('connect', () => {
                    agentClient.emit('agent:hello', { mode: 'mock', paperSizeMm: '80', columns: 48 });
                    setTimeout(resolve, 40);
                });
            });
            agentClient.on('print:job', (job) => {
                receivedJobs.push(job);
                agentClient.emit('print:ack', {
                    jobId: job.jobId,
                    orderId: job.order.id,
                    ticketType: job.ticketType,
                    printedAt: new Date().toISOString(),
                });
            });

            await storeSvc.updateStoreStatus({ is_open: true, closed_message: null });
            await storeSvc.updateTablesConfig({ table_count: 10 });

            const adminUser = await dataSource.Customer.create({
                name: `Admin Mesa REG067 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(670),
                address: 'Rua Adm 67, 1',
                phone: `27967${String(Date.now()).slice(-6)}`,
                role: 'admin',
            });
            createdCustomerIds.push(adminUser.id);
            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });

            const combo = await dataSource.Menu_item.create({
                name: `Combo Reg067 ${uniqueSuffix}`,
                category: 'Combos Simples',
                price: 45.0,
                stock: 10,
                quantity: 1,
            });
            const bebida = await dataSource.Menu_item.create({
                name: `Coca Reg067 ${uniqueSuffix}`,
                category: 'Bebidas',
                price: 6.0,
                stock: 20,
                quantity: 1,
            });
            createdMenuIds.push(combo.id, bebida.id);

            const hotUnit = await dataSource.Unit.create({
                category: 'Hot',
                name: `Hot Filadélfia Reg067 ${uniqueSuffix}`,
                price: 3.0,
            });
            createdUnitIds.push(hotUnit.id);

            // Garante mesa 6 limpa antes do teste
            await dataSource.Order.destroy({ where: { order_type: 'dine_in', table_number: '6', paid: false } });

            const tablesRes = await fetch(`${url}/store/tables`, {
                headers: { authorization: `Bearer ${adminJwt}` },
            });
            const tablesData = await tablesRes.json();
            const mesa6Token = tablesData.tables.find((t) => t.table_number === 6).token;

            // 1) 1º pedido na Mesa 6 -> cria comanda aberta e imprime 1 via kitchen (sem delivery)
            const r1 = await fetch(`${url}/pedidos/mesa`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    table_number: 6,
                    table_token: mesa6Token,
                    customer_name: 'Lucas Mesa 06',
                    append_to_open_order: true,
                    order_items: [{ menu_item_id: combo.id, quantity: 1 }],
                }),
            });
            assert.equal(r1.status, 201);
            const p1 = await r1.json();
            createdOrderIds.push(p1.id);
            createdCustomerIds.push(p1.customer_id);
            assert.equal(p1.paid, false);
            assert.equal(p1.status, 'Em preparo');
            assert.equal(Number(p1.total_amount), 45);

            await new Promise((r) => setTimeout(r, 140));
            const jobsAfter1 = receivedJobs.filter((j) => Number(j.order.id) === Number(p1.id));
            assert.equal(jobsAfter1.length, 1, '1º pedido na mesa deve imprimir apenas 1 via (kitchen)');
            assert.equal(jobsAfter1[0].ticketType, 'kitchen');
            assert.equal(jobsAfter1[0].isAddition, false);
            assert.equal(jobsAfter1[0].items.length, 1);

            // 2) 2º pedido na Mesa 6 com order_id + append_to_open_order -> anexa na mesma comanda #id e imprime só as 2 bebidas
            const r2 = await fetch(`${url}/pedidos/mesa`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    table_number: 6,
                    table_token: mesa6Token,
                    customer_name: 'Lucas Mesa 06',
                    order_id: p1.id,
                    append_to_open_order: true,
                    order_items: [{ menu_item_id: bebida.id, quantity: 2 }],
                    notes: 'Trazer copos',
                }),
            });
            assert.equal(r2.status, 201);
            const p2 = await r2.json();
            assert.equal(Number(p2.id), Number(p1.id), '2º pedido na mesa deve anexar à mesma comanda aberta');
            assert.equal(p2.appended, true);
            assert.equal(Number(p2.total_amount), 57);
            assert.equal(p2.order_items.length, 2);

            const comboAfter2 = await dataSource.Menu_item.findByPk(combo.id);
            const bebidaAfter2 = await dataSource.Menu_item.findByPk(bebida.id);
            assert.equal(Number(comboAfter2.stock), 9, 'Estoque do combo não deve ser descontado de novo');
            assert.equal(Number(bebidaAfter2.stock), 18, 'Estoque da bebida deve descontar apenas 2');

            await new Promise((r) => setTimeout(r, 140));
            const jobsAfter2 = receivedJobs.filter((j) => Number(j.order.id) === Number(p1.id));
            assert.equal(jobsAfter2.length, 2, '2º pedido anexado deve disparar 1 cupom automático de adição');
            assert.equal(jobsAfter2[1].ticketType, 'kitchen');
            assert.equal(jobsAfter2[1].isAddition, true);
            assert.equal(jobsAfter2[1].items.length, 1);
            assert.equal(jobsAfter2[1].items[0].name, bebida.name);
            assert.equal(jobsAfter2[1].items[0].quantity, 2);
            assert.equal(jobsAfter2[1].order.total_amount, 12);
            assert.equal(jobsAfter2[1].order.comanda_total_amount, 57);

            // 3) 3º pedido sem order_id (reescaneou QR) mas com append_to_open_order: true e 5x Hot (unit_items)
            const r3 = await fetch(`${url}/pedidos/mesa`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    table_number: 6,
                    table_token: mesa6Token,
                    customer_name: 'Lucas Mesa 06',
                    append_to_open_order: true,
                    unit_items: [{ unit_id: hotUnit.id, quantity: 5 }],
                }),
            });
            assert.equal(r3.status, 201);
            const p3 = await r3.json();
            assert.equal(Number(p3.id), Number(p1.id));
            assert.equal(p3.appended, true);
            assert.equal(Number(p3.total_amount), 72);
            assert.equal(p3.unit_items.length, 1);

            await new Promise((r) => setTimeout(r, 140));
            const jobsAfter3 = receivedJobs.filter((j) => Number(j.order.id) === Number(p1.id));
            assert.equal(jobsAfter3.length, 3);
            assert.equal(jobsAfter3[2].ticketType, 'kitchen');
            assert.equal(jobsAfter3[2].isAddition, true);
            assert.equal(jobsAfter3[2].items.length, 1);
            assert.equal(jobsAfter3[2].items[0].name, hotUnit.name);
            assert.equal(jobsAfter3[2].items[0].quantity, 5);

            // 4) Reimpressão manual via POST /pedidos/:id/imprimir imprime TODOS os itens consolidados
            const reprintRes = await fetch(`${url}/pedidos/${p1.id}/imprimir`, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${adminJwt}`,
                },
                body: JSON.stringify({ ticketType: 'kitchen', reprint: true }),
            });
            assert.equal(reprintRes.status, 200);
            const jobsAfterReprint = receivedJobs.filter((j) => Number(j.order.id) === Number(p1.id));
            assert.equal(jobsAfterReprint.length, 4);
            assert.equal(jobsAfterReprint[3].reprint, true);
            assert.equal(jobsAfterReprint[3].isAddition, false);
            assert.equal(jobsAfterReprint[3].items.length, 3);
            assert.equal(jobsAfterReprint[3].order.total_amount, 72);

            // 5) Fecha conta da Mesa 6 -> próximo pedido abre NOVA comanda
            let openCash = await dataSource.Cash_register.findOne({ where: { status: 'open' } });
            if (!openCash) {
                openCash = await dataSource.Cash_register.create({
                    opened_by_id: adminUser.id,
                    opened_by_name: adminUser.name,
                    status: 'open',
                    initial_balance: 50.0,
                    opened_at: new Date(),
                });
                createdCashRegisterId = openCash.id;
            }
            const closeRes = await fetch(`${url}/pedidos/mesa/6/fechar`, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${adminJwt}`,
                },
                body: JSON.stringify({ payment_method: 'Pix' }),
            });
            assert.equal(closeRes.status, 200);

            const r4 = await fetch(`${url}/pedidos/mesa`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    table_number: 6,
                    table_token: mesa6Token,
                    customer_name: 'Novo Cliente Mesa 06',
                    append_to_open_order: true,
                    order_items: [{ menu_item_id: combo.id, quantity: 1 }],
                }),
            });
            assert.equal(r4.status, 201);
            const p4 = await r4.json();
            createdOrderIds.push(p4.id);
            createdCustomerIds.push(p4.customer_id);
            assert.notEqual(Number(p4.id), Number(p1.id), 'Após fechar a mesa, novo pedido deve abrir nova comanda');
        } finally {
            if (agentClient) agentClient.disconnect();
            await printSocket.closePrintSocket();
            await new Promise((resolve) => srv.close(resolve));
            if (origToken === undefined) delete process.env.PRINT_AGENT_TOKEN;
            else process.env.PRINT_AGENT_TOKEN = origToken;

            for (const oid of createdOrderIds) {
                await dataSource.Cash_movement.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_unit_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdCashRegisterId) {
                await dataSource.Cash_movement.destroy({ where: { cash_register_id: createdCashRegisterId } }).catch(() => {});
                await dataSource.Cash_register.destroy({ where: { id: createdCashRegisterId } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdUnitIds.length > 0) {
                await dataSource.Unit.destroy({ where: { id: createdUnitIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-068: admin adicionando itens (order_items + unit_items) via PUT /pedidos/:id em comanda já impressa dispara auto-print só da diferença e permite reimpressão completa', async () => {
        const http = require('node:http');
        const { io: ioClient } = require('socket.io-client');
        const app = require('../app.js');
        const printSocket = require('../src/cfg/printSocket.js');
        const { PrintServices } = require('../src/services/PrintServices.js');
        const { generateToken } = require('../src/middlewares/jwToken.js');

        const printSvc = new PrintServices();
        const hashedPw = await EncryptPassword('Reg068Senha!');
        const createdOrderIds = [];
        const createdCustomerIds = [];
        const createdMenuIds = [];
        const createdUnitIds = [];

        const origToken = process.env.PRINT_AGENT_TOKEN;
        const testPrintToken = 'reg068_print_tok_7a1c4e9b2d6f8034';
        process.env.PRINT_AGENT_TOKEN = testPrintToken;

        await printSocket.closePrintSocket();
        const srv = http.createServer(app);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        const url = `http://127.0.0.1:${srv.address().port}`;

        let agentClient = null;
        const receivedJobs = [];

        try {
            printSocket.initPrintSocket(srv, {
                tokenResolver: () => testPrintToken,
                onPrintAck: async ({ orderId, ticketType, printedAt }) => {
                    await printSvc.markOrderTicketPrinted({ orderId, ticketType, printedAt });
                },
            });

            agentClient = ioClient(url, {
                auth: { token: testPrintToken },
                reconnection: false,
                transports: ['websocket'],
            });
            await new Promise((resolve) => {
                agentClient.on('connect', () => {
                    agentClient.emit('agent:hello', { mode: 'mock', paperSizeMm: '80', columns: 48 });
                    setTimeout(resolve, 40);
                });
            });
            agentClient.on('print:job', (job) => {
                receivedJobs.push(job);
                agentClient.emit('print:ack', {
                    jobId: job.jobId,
                    orderId: job.order.id,
                    ticketType: job.ticketType,
                    printedAt: new Date().toISOString(),
                });
            });

            const adminUser = await dataSource.Customer.create({
                name: `Admin Edit REG068 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(680),
                address: 'Rua Adm 68, 1',
                phone: `27968${String(Date.now()).slice(-6)}`,
                role: 'admin',
            });
            const cliUser = await dataSource.Customer.create({
                name: `Cliente Edit REG068 ${uniqueSuffix}`,
                password: null,
                cpf: null,
                phone: null,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUser.id);
            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });

            const temaki = await dataSource.Menu_item.create({
                name: `Temaki Reg068 ${uniqueSuffix}`,
                category: 'Temaki',
                price: 30.0,
                stock: 10,
                quantity: 1,
            });
            const yakisoba = await dataSource.Menu_item.create({
                name: `Yakisoba Reg068 ${uniqueSuffix}`,
                category: 'Yakisoba',
                price: 38.0,
                stock: 10,
                quantity: 1,
            });
            createdMenuIds.push(temaki.id, yakisoba.id);

            const hotUnit = await dataSource.Unit.create({
                category: 'Hot',
                name: `Hot Salmão Reg068 ${uniqueSuffix}`,
                price: 3.0,
            });
            createdUnitIds.push(hotUnit.id);

            // 1) Cria comanda de mesa aberta (1x Temaki R$ 30) e faz a 1ª impressão
            const createRes = await fetch(`${url}/pedidos/`, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${adminJwt}`,
                },
                body: JSON.stringify({
                    origin: 'pdv',
                    customer_id: cliUser.id,
                    order_type: 'dine_in',
                    table_number: '7',
                    payment_method: 'Pix',
                    status: 'Em preparo',
                    paid: false,
                    order_items: [{ menu_item_id: temaki.id, quantity: 1 }],
                }),
            });
            assert.equal(createRes.status, 201);
            const createdOrder = await createRes.json();
            createdOrderIds.push(createdOrder.id);

            // Simula 1ª impressão já concluída na cozinha (trava gravada como 'sent')
            const firstPrint = await fetch(`${url}/pedidos/${createdOrder.id}/imprimir`, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${adminJwt}`,
                },
                body: JSON.stringify({ ticketType: 'kitchen', reprint: false }),
            });
            assert.equal(firstPrint.status, 200);
            const countBeforeEdit = receivedJobs.filter((j) => Number(j.order.id) === Number(createdOrder.id)).length;
            assert.equal(countBeforeEdit, 1);

            // 2) Admin edita comanda adicionando +1 Temaki, +1 Yakisoba (com obs) e +5 Hot (unit_items)
            const putAddRes = await fetch(`${url}/pedidos/${createdOrder.id}`, {
                method: 'PUT',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${adminJwt}`,
                },
                body: JSON.stringify({
                    order_items: [
                        { menu_item_id: temaki.id, quantity: 2 },
                        { menu_item_id: yakisoba.id, quantity: 1, notes: 'Sem brócolis' },
                    ],
                    unit_items: [{ unit_id: hotUnit.id, quantity: 5 }],
                    paid: false,
                    status: 'Em preparo',
                }),
            });
            assert.equal(putAddRes.status, 200);
            const putAddBody = await putAddRes.json();
            assert.equal(Number(putAddBody.total_amount), 113); // 2*30 + 38 + 5*3

            const temakiAfter = await dataSource.Menu_item.findByPk(temaki.id);
            const yakisobaAfter = await dataSource.Menu_item.findByPk(yakisoba.id);
            assert.equal(Number(temakiAfter.stock), 8); // 10 - 1 inicial - 1 delta
            assert.equal(Number(yakisobaAfter.stock), 9); // 10 - 1 delta

            const savedUnits = await dataSource.Order_unit_item.findAll({ where: { order_id: createdOrder.id } });
            assert.equal(savedUnits.length, 1);
            assert.equal(Number(savedUnits[0].quantity), 5);

            await new Promise((r) => setTimeout(r, 140));
            const jobsAfterAdd = receivedJobs.filter((j) => Number(j.order.id) === Number(createdOrder.id));
            assert.equal(jobsAfterAdd.length, 2, 'Adição via PUT deve emitir 1 cupom automático só com a diferença');
            const addJob = jobsAfterAdd[1];
            assert.equal(addJob.ticketType, 'kitchen');
            assert.equal(addJob.isAddition, true);
            assert.equal(addJob.items.length, 3);
            const deltaTemaki = addJob.items.find((i) => i.name === temaki.name);
            const deltaYaki = addJob.items.find((i) => i.name === yakisoba.name);
            const deltaHot = addJob.items.find((i) => i.name === hotUnit.name);
            assert.equal(deltaTemaki.quantity, 1, 'Delta de Temaki deve ser apenas +1');
            assert.equal(deltaYaki.quantity, 1);
            assert.equal(deltaYaki.notes, 'Sem brócolis');
            assert.equal(deltaHot.quantity, 5);
            assert.equal(addJob.order.total_amount, 83); // 30 + 38 + 15
            assert.equal(addJob.order.comanda_total_amount, 113);

            // 3) PUT sem novos itens (apenas muda forma de pagamento) -> NÃO dispara impressão automática
            const putNoItems = await fetch(`${url}/pedidos/${createdOrder.id}`, {
                method: 'PUT',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${adminJwt}`,
                },
                body: JSON.stringify({ payment_method: 'Cartão Crédito' }),
            });
            assert.equal(putNoItems.status, 200);
            await new Promise((r) => setTimeout(r, 120));
            assert.equal(
                receivedJobs.filter((j) => Number(j.order.id) === Number(createdOrder.id)).length,
                2,
                'PUT sem adição de itens não deve disparar impressão automática'
            );

            // 4) Reimpressão manual -> traz TODOS os itens consolidados (2x Temaki + 1x Yakisoba + 5x Hot)
            const reprintRes = await fetch(`${url}/pedidos/${createdOrder.id}/imprimir`, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${adminJwt}`,
                },
                body: JSON.stringify({ ticketType: 'kitchen', reprint: true }),
            });
            assert.equal(reprintRes.status, 200);
            const jobsFinal = receivedJobs.filter((j) => Number(j.order.id) === Number(createdOrder.id));
            assert.equal(jobsFinal.length, 3);
            assert.equal(jobsFinal[2].reprint, true);
            assert.equal(jobsFinal[2].isAddition, false);
            assert.equal(jobsFinal[2].items.length, 3);
            assert.equal(jobsFinal[2].items.find((i) => i.name === temaki.name).quantity, 2);
            assert.equal(jobsFinal[2].order.total_amount, 113);
        } finally {
            if (agentClient) agentClient.disconnect();
            await printSocket.closePrintSocket();
            await new Promise((resolve) => srv.close(resolve));
            if (origToken === undefined) delete process.env.PRINT_AGENT_TOKEN;
            else process.env.PRINT_AGENT_TOKEN = origToken;

            for (const oid of createdOrderIds) {
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_unit_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdUnitIds.length > 0) {
                await dataSource.Unit.destroy({ where: { id: createdUnitIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-069: desconto em R$ e % no fechamento (POST /pedidos/, PUT /pedidos/:id, POST /pedidos/mesa/:number/fechar), RBAC admin, preservação do frete e lançamento líquido no Caixa/Dashboard', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const storeSvc = new StoreSettingServices();
        const hashedPw = await EncryptPassword('Reg069Senha!');
        const createdOrderIds = [];
        const createdCustomerIds = [];
        const createdMenuIds = [];
        const createdAddressIds = [];
        let createdCashRegisterId = null;

        try {
            await storeSvc.updateStoreStatus({ is_open: true, closed_message: null });
            await storeSvc.updateTablesConfig({ table_count: 10 });

            const adminUser = await dataSource.Customer.create({
                name: `Admin Desc REG069 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(690),
                address: 'Rua Adm 69, 1',
                phone: `27969${String(Date.now()).slice(-6)}`,
                role: 'admin',
            });
            const cliUser = await dataSource.Customer.create({
                name: `Cliente Desc REG069 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(691),
                address: 'Rua Cli 69, 2',
                phone: `27968${String(Date.now()).slice(-6)}`,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUser.id);

            const addrCli = await dataSource.Address.create({
                customer_id: cliUser.id,
                name: 'Casa Reg069',
                CEP: '29055200',
                estado: 'ES',
                rua: 'Rua Desconto',
                numero_casa: '10',
                bairro: 'Praia do Canto',
                cidade: 'Vitória',
            });
            createdAddressIds.push(addrCli.id);

            const prato100 = await dataSource.Menu_item.create({
                name: `Combo 100 Reg069 ${uniqueSuffix}`,
                category: 'Combos Premium',
                price: 100.0,
                stock: 20,
                quantity: 1,
            });
            const prato80 = await dataSource.Menu_item.create({
                name: `Combo 80 Reg069 ${uniqueSuffix}`,
                category: 'Combos Classic',
                price: 80.0,
                stock: 20,
                quantity: 1,
            });
            const prato50 = await dataSource.Menu_item.create({
                name: `Combo 50 Reg069 ${uniqueSuffix}`,
                category: 'Combos Simples',
                price: 50.0,
                stock: 20,
                quantity: 1,
            });
            const prato70 = await dataSource.Menu_item.create({
                name: `Combo 70 Reg069 ${uniqueSuffix}`,
                category: 'Combos Simples',
                price: 70.0,
                stock: 20,
                quantity: 1,
            });
            createdMenuIds.push(prato100.id, prato80.id, prato50.id, prato70.id);

            let openCash = await dataSource.Cash_register.findOne({ where: { status: 'open' } });
            if (!openCash) {
                openCash = await dataSource.Cash_register.create({
                    opened_by_id: adminUser.id,
                    opened_by_name: adminUser.name,
                    status: 'open',
                    initial_balance: 100.0,
                    opened_at: new Date(),
                });
                createdCashRegisterId = openCash.id;
                await dataSource.Cash_movement.create({
                    cash_register_id: openCash.id,
                    type: 'initial',
                    direction: 'in',
                    amount: 100.0,
                    payment_method: 'Dinheiro',
                    description: 'SALDO INICIAL',
                    created_by_name: adminUser.name,
                });
            }

            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });
            const cliJwt = await generateToken({ id: cliUser.id, cpf: cliUser.cpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // 1) Cliente comum tentando aplicar desconto -> 403 Forbidden
                const userTryDiscount = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${cliJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        order_items: [{ menu_item_id: prato80.id, quantity: 1 }],
                        discount_type: 'percent',
                        discount_value: 20,
                    }),
                });
                assert.equal(userTryDiscount.status, 403);

                // 2) Admin Delivery (R$ 100 itens + R$ 10 frete) com 10% desconto -> desconto R$ 10 só nos itens, frete R$ 10 preservado, líquido R$ 100
                const adminDelivery = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'delivery',
                        address_id: addrCli.id,
                        delivery_fee: 10.0,
                        payment_method: 'Pix',
                        status: 'Confirmado',
                        paid: true,
                        require_open_cash_register: true,
                        order_items: [{ menu_item_id: prato100.id, quantity: 1 }],
                        discount_type: 'percent',
                        discount_value: 10,
                        payments: [{ payment_method: 'Pix', amount: 100 }],
                    }),
                });
                assert.equal(adminDelivery.status, 201);
                const deliveryOrder = await adminDelivery.json();
                createdOrderIds.push(deliveryOrder.id);
                assert.equal(Number(deliveryOrder.discount_amount), 10);
                assert.equal(Number(deliveryOrder.delivery_fee), 10);
                assert.equal(Number(deliveryOrder.total_amount), 100);

                const deliveryMovs = await dataSource.Cash_movement.findAll({
                    where: { cash_register_id: openCash.id, order_id: deliveryOrder.id, is_reversed: false },
                });
                assert.equal(deliveryMovs.length, 1);
                assert.equal(Number(deliveryMovs[0].amount), 100);

                // 3) Admin fecha comanda em aberto (R$ 80) via PUT /pedidos/:id com R$ 15 de desconto -> líquido R$ 65 (Dinheiro 70, troco 5)
                const openComandaRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        status: 'Em preparo',
                        paid: false,
                        order_items: [{ menu_item_id: prato80.id, quantity: 1 }],
                    }),
                });
                assert.equal(openComandaRes.status, 201);
                const openComanda = await openComandaRes.json();
                createdOrderIds.push(openComanda.id);

                // 4) Descontos inválidos -> 400 sem alterar pedido
                for (const invalidBody of [
                    { discount_type: 'amount', discount_value: 80 },
                    { discount_type: 'amount', discount_value: 100 },
                    { discount_type: 'percent', discount_value: 100 },
                    { discount_type: 'percent', discount_value: 150 },
                    { discount_type: 'amount', discount_value: -5 },
                ]) {
                    const badRes = await fetch(`${url}/pedidos/${openComanda.id}`, {
                        method: 'PUT',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify(invalidBody),
                    });
                    assert.equal(badRes.status, 400, `Esperava 400 para ${JSON.stringify(invalidBody)}`);
                }

                const closeComandaRes = await fetch(`${url}/pedidos/${openComanda.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        discount_type: 'amount',
                        discount_value: 15,
                        paid: true,
                        status: 'Confirmado',
                        payment_method: 'Dinheiro',
                        require_open_cash_register: true,
                        payments: [{ payment_method: 'Dinheiro', amount: 70 }],
                    }),
                });
                assert.equal(closeComandaRes.status, 200);
                const comandaDb = await dataSource.Order.findByPk(openComanda.id);
                assert.equal(Number(comandaDb.discount_amount), 15);
                assert.equal(Number(comandaDb.total_amount), 65);

                const comandaMovs = await dataSource.Cash_movement.findAll({
                    where: { cash_register_id: openCash.id, order_id: openComanda.id, is_reversed: false },
                });
                assert.equal(comandaMovs.length, 1);
                assert.equal(Number(comandaMovs[0].amount), 65);

                // 5) Fechar Mesa 09 agrupada (R$ 50 + R$ 70 = R$ 120) com 15% (-R$ 18 -> líquido R$ 102) em Pix 52 + Crédito 50
                await dataSource.Order.destroy({ where: { order_type: 'dine_in', table_number: '9', paid: false } });
                const m9aRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'dine_in',
                        table_number: '9',
                        payment_method: 'Pix',
                        status: 'Em preparo',
                        paid: false,
                        order_items: [{ menu_item_id: prato50.id, quantity: 1 }],
                    }),
                });
                const m9bRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'dine_in',
                        table_number: '9',
                        payment_method: 'Pix',
                        status: 'Em preparo',
                        paid: false,
                        order_items: [{ menu_item_id: prato70.id, quantity: 1 }],
                    }),
                });
                assert.equal(m9aRes.status, 201);
                assert.equal(m9bRes.status, 201);
                const m9a = await m9aRes.json();
                const m9b = await m9bRes.json();
                createdOrderIds.push(m9a.id, m9b.id);

                const closeMesa9Res = await fetch(`${url}/pedidos/mesa/9/fechar`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        payment_method: 'Pix',
                        discount_type: 'percent',
                        discount_value: 15,
                        payments: [
                            { payment_method: 'Pix', amount: 52 },
                            { payment_method: 'Cartão Crédito', amount: 50 },
                        ],
                    }),
                });
                assert.equal(closeMesa9Res.status, 200);
                const closeMesa9Body = await closeMesa9Res.json();
                assert.equal(Number(closeMesa9Body.discount_amount), 18);
                assert.equal(Number(closeMesa9Body.total_amount), 102);

                const m9aDb = await dataSource.Order.findByPk(m9a.id);
                const m9bDb = await dataSource.Order.findByPk(m9b.id);
                assert.equal(Number((Number(m9aDb.discount_amount) + Number(m9bDb.discount_amount)).toFixed(2)), 18);
                assert.equal(Number((Number(m9aDb.total_amount) + Number(m9bDb.total_amount)).toFixed(2)), 102);

                const mesa9Movs = await dataSource.Cash_movement.findAll({
                    where: { cash_register_id: openCash.id, order_id: [m9a.id, m9b.id], is_reversed: false },
                });
                const sumMesa9Movs = mesa9Movs.reduce((acc, m) => acc + Number(m.amount), 0);
                assert.equal(Number(sumMesa9Movs.toFixed(2)), 102);
            });
        } finally {
            for (const oid of createdOrderIds) {
                await dataSource.Cash_movement.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdCashRegisterId) {
                await dataSource.Cash_movement.destroy({ where: { cash_register_id: createdCashRegisterId } }).catch(() => {});
                await dataSource.Cash_register.destroy({ where: { id: createdCashRegisterId } }).catch(() => {});
            }
            if (createdAddressIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddressIds } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-070: reabrir pedido pago, adicionar item e cobrar diferença substitui movimentação no caixa sem duplicar, imprime adição, bloqueia 409 com caixa fechado e mantém 0 novas mensagens WhatsApp', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const OrderController = require('../src/controller/OrderController.js');
        const hashedPw = await EncryptPassword('ReopenReg070!');
        const phoneSuffix = String(Date.now()).slice(-6);
        const createdOrderIds = [];
        const createdAddressIds = [];
        const createdMenuIds = [];
        const createdCustomerIds = [];
        let createdCashRegisterId = null;

        const origAutoPrint = OrderController.prototype._triggerAutoPrint;
        const origAddPrint = OrderController.prototype._triggerAdditionPrint;
        const printCalls = [];

        try {
            OrderController.prototype._triggerAutoPrint = function (oid, opts) {
                printCalls.push({ kind: 'auto', oid, opts });
            };
            OrderController.prototype._triggerAdditionPrint = function (oid, opts) {
                printCalls.push({ kind: 'addition', oid, opts });
            };

            const adminUser = await dataSource.Customer.create({
                name: `Admin REG070 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(700),
                address: 'Rua Admin 70',
                phone: `27970${phoneSuffix}`,
                role: 'admin',
            });
            const cliUser = await dataSource.Customer.create({
                name: `Cliente REG070 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(701),
                address: 'Rua Aleixo, 10',
                phone: `27971${phoneSuffix}`,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUser.id);

            const addr = await dataSource.Address.create({
                customer_id: cliUser.id,
                name: 'Casa',
                CEP: '29055200',
                estado: 'ES',
                rua: 'Rua Aleixo Netto',
                numero_casa: '10',
                bairro: 'Praia do Canto',
                cidade: 'Vitória',
            });
            createdAddressIds.push(addr.id);

            const yakisoba = await dataSource.Menu_item.create({
                name: `Yakisoba REG070 ${uniqueSuffix}`,
                category: 'Yakisoba',
                price: 38.0,
                quantity: 1,
                stock: 50,
            });
            const temaki = await dataSource.Menu_item.create({
                name: `Temaki REG070 ${uniqueSuffix}`,
                category: 'Temaki',
                price: 29.5,
                quantity: 1,
                stock: 50,
            });
            createdMenuIds.push(yakisoba.id, temaki.id);

            const openCash = await dataSource.Cash_register.create({
                opened_by_id: adminUser.id,
                opened_by_name: adminUser.name,
                status: 'open',
                initial_balance: 100.0,
                opened_at: new Date(),
            });
            createdCashRegisterId = openCash.id;
            await dataSource.Cash_movement.create({
                cash_register_id: openCash.id,
                type: 'initial',
                direction: 'in',
                amount: 100.0,
                payment_method: 'Dinheiro',
                description: 'SALDO INICIAL',
                is_reversed: false,
                created_by_name: adminUser.name,
            });

            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin', name: adminUser.name });

            await withEphemeralServer(async (url) => {
                // 1) Cria pedido Delivery pago em Pix (38 + 10 = 48)
                const createRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'delivery',
                        address_id: addr.id,
                        payment_method: 'Pix',
                        status: 'Confirmado',
                        paid: true,
                        require_open_cash_register: true,
                        payments: [{ payment_method: 'Pix', amount: 48 }],
                        order_items: [{ menu_item_id: yakisoba.id, quantity: 1 }],
                    }),
                });
                assert.equal(createRes.status, 201);
                const created = await createRes.json();
                createdOrderIds.push(created.id);
                assert.equal(Number(created.total_amount), 48);

                // 2) Reabre pedido já pago, adiciona Temaki (29,50 -> total 77,50) e paga diferença (Pix 48 + Dinheiro 30 -> troco 0,50)
                const reopenRes = await fetch(`${url}/pedidos/${created.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        order_items: [
                            { menu_item_id: yakisoba.id, quantity: 1 },
                            { menu_item_id: temaki.id, quantity: 1 },
                        ],
                        paid: true,
                        payment_method: 'Pix',
                        require_open_cash_register: true,
                        payments: [
                            { payment_method: 'Pix', amount: 48 },
                            { payment_method: 'Dinheiro', amount: 30 },
                        ],
                    }),
                });
                assert.equal(reopenRes.status, 200);
                const reopened = await reopenRes.json();
                assert.equal(Number(reopened.total_amount), 77.5);

                const allMovs = await dataSource.Cash_movement.findAll({
                    where: { cash_register_id: openCash.id, order_id: created.id },
                });
                const reversedMovs = allMovs.filter((m) => m.is_reversed);
                const activeMovs = allMovs.filter((m) => !m.is_reversed);
                assert.equal(reversedMovs.length, 1, 'Movimento antigo de R$ 48 deve ser estornado (is_reversed: true)');
                assert.equal(activeMovs.length, 2, 'Devem existir 2 movimentos ativos (Pix 48 + Dinheiro líquido 29,50)');
                const activeSum = Number(activeMovs.reduce((acc, m) => acc + Number(m.amount), 0).toFixed(2));
                assert.equal(activeSum, 77.5);

                const cashCurrentRes = await fetch(`${url}/cash-register/current`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(cashCurrentRes.status, 200);
                const cashCurrent = await cashCurrentRes.json();
                assert.equal(Number(cashCurrent.summary.cash_balance), 129.5);
                assert.equal(Number(cashCurrent.summary.total_balance), 177.5);

                assert.ok(
                    printCalls.some((p) => p.kind === 'addition' && Number(p.oid) === created.id),
                    'Adição na reabertura deve disparar impressão de adição'
                );

                // 3) Com caixa fechado, recobrar exige 409
                await openCash.update({ status: 'closed', closed_at: new Date() });
                const closedReopenRes = await fetch(`${url}/pedidos/${created.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        paid: true,
                        require_open_cash_register: true,
                        payments: [{ payment_method: 'Pix', amount: 77.5 }],
                    }),
                });
                assert.equal(closedReopenRes.status, 409);
            });
        } finally {
            OrderController.prototype._triggerAutoPrint = origAutoPrint;
            OrderController.prototype._triggerAdditionPrint = origAddPrint;
            for (const oid of createdOrderIds) {
                await dataSource.Cash_movement.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdCashRegisterId) {
                await dataSource.Cash_movement.destroy({ where: { cash_register_id: createdCashRegisterId } }).catch(() => {});
                await dataSource.Cash_register.destroy({ where: { id: createdCashRegisterId } }).catch(() => {});
            }
            if (createdAddressIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddressIds } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-071: pedido PDV dispara exatamente 1 confirmação WhatsApp, bloqueia duplicação em track/reabertura/reenvio concorrente (409) e envia 1 aviso ao despachar', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const { dispatchOrderWhatsApp } = require('../src/services/OrderWhatsAppServices.js');
        const botClientMod = require('../src/cfg/botClient.js');
        const hashedPw = await EncryptPassword('BotReg071!');
        const phoneSuffix = String(Date.now()).slice(-6);
        const createdOrderIds = [];
        const createdMenuIds = [];
        const createdCustomerIds = [];
        const sentBotEvents = [];
        const origCreateBotClient = botClientMod.createBotClient;

        try {
            let delayNextConfirmationMs = 0;
            botClientMod.createBotClient = () => ({
                getHealth: async () => ({ botReady: true }),
                sendCustomerOrder: async (oid) => {
                    if (delayNextConfirmationMs > 0) {
                        await new Promise((r) => setTimeout(r, delayNextConfirmationMs));
                    }
                    sentBotEvents.push({ type: 'confirmation', orderId: Number(oid) });
                    return { orderId: Number(oid), chatId: '5527999999999@c.us' };
                },
                dispatchOrderForDelivery: async (oid) => {
                    sentBotEvents.push({ type: 'dispatch', orderId: Number(oid) });
                    await dataSource.Order.update({ status: 'Saiu para entrega' }, { where: { id: Number(oid) } });
                    return { orderId: Number(oid), status: 'Saiu para entrega', chatId: '5527999999999@c.us' };
                },
            });

            const adminUser = await dataSource.Customer.create({
                name: `Admin REG071 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(710),
                address: 'Rua Admin 71',
                phone: `27972${phoneSuffix}`,
                role: 'admin',
            });
            const cliUser = await dataSource.Customer.create({
                name: `Cliente REG071 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(711),
                address: 'Rua Cli 71',
                phone: `27973${phoneSuffix}`,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUser.id);

            const prato = await dataSource.Menu_item.create({
                name: `Combo REG071 ${uniqueSuffix}`,
                category: 'Combos Individuais',
                price: 50.0,
                quantity: 12,
                stock: 50,
            });
            createdMenuIds.push(prato.id);

            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });
            const cliJwt = await generateToken({ id: cliUser.id, cpf: cliUser.cpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // 1) POST /pedidos/ (PDV Confirmado) -> 1 confirmação
                const createRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        status: 'Confirmado',
                        paid: true,
                        order_items: [{ menu_item_id: prato.id, quantity: 1 }],
                    }),
                });
                assert.equal(createRes.status, 201);
                const created = await createRes.json();
                createdOrderIds.push(created.id);
                await new Promise((r) => setTimeout(r, 80));
                assert.equal(sentBotEvents.filter((e) => e.type === 'confirmation').length, 1);

                // 2) /acompanhar-whatsapp após confirmação já enviada -> skipped, ainda 1 confirmação
                const trackRes = await fetch(`${url}/pedidos/${created.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    headers: { authorization: `Bearer ${cliJwt}` },
                });
                assert.equal(trackRes.status, 200);
                const trackBody = await trackRes.json();
                assert.equal(trackBody.skipped, true);
                assert.equal(sentBotEvents.filter((e) => e.type === 'confirmation').length, 1);

                // 3) Chamada duplicada de dispatchOrderWhatsApp e reabertura PUT (Confirmado e Em preparo -> Confirmado) -> ainda 1
                const dupDispatch = await dispatchOrderWhatsApp(created.id, 'confirmation', {
                    botClient: botClientMod.createBotClient(),
                });
                assert.equal(dupDispatch.deduplicated, true);

                const putAdd = await fetch(`${url}/pedidos/${created.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        order_items: [{ menu_item_id: prato.id, quantity: 2 }],
                        status: 'Em preparo',
                    }),
                });
                assert.equal(putAdd.status, 200);
                const putBackConfirmed = await fetch(`${url}/pedidos/${created.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Confirmado' }),
                });
                assert.equal(putBackConfirmed.status, 200);
                assert.equal(sentBotEvents.filter((e) => e.type === 'confirmation').length, 1);

                // 4) Duplo clique concorrente em POST /admin/orders/:id/resend-whatsapp -> 1 passa (200) e 2º bloqueia com 409
                delayNextConfirmationMs = 120;
                const [resend1, resend2] = await Promise.all([
                    fetch(`${url}/admin/orders/${created.id}/resend-whatsapp`, {
                        method: 'POST',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({ type: 'confirmation' }),
                    }),
                    fetch(`${url}/admin/orders/${created.id}/resend-whatsapp`, {
                        method: 'POST',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({ type: 'confirmation' }),
                    }),
                ]);
                delayNextConfirmationMs = 0;
                const resendStatuses = [resend1.status, resend2.status].sort((a, b) => a - b);
                assert.deepEqual(resendStatuses, [200, 409], 'Duplo clique concorrente em resend-whatsapp deve retornar 200 e 409');
                assert.equal(sentBotEvents.filter((e) => e.type === 'confirmation').length, 2);

                // 5) Despacho envia exatamente 1 mensagem de dispatch
                const dispatchRes = await fetch(`${url}/pedidos/${created.id}/despachar`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ courierName: 'Moto REG071' }),
                });
                assert.equal(dispatchRes.status, 200);
                assert.equal(sentBotEvents.filter((e) => e.type === 'dispatch').length, 1);
            });
        } finally {
            botClientMod.createBotClient = origCreateBotClient;
            for (const oid of createdOrderIds) {
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-072: pedido PDV/mesa sem pagamento nasce com "Não confirmada" (paid:false), adicionar item em pedido pago volta para paid:false preservando Caixa e quitação posterior consolida sem duplicar', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const PrintServices = require('../src/services/PrintServices.js');
        const OrderController = require('../src/controller/OrderController.js');
        const hashedPw = await EncryptPassword('PayFlowReg072!');
        const phoneSuffix = String(Date.now()).slice(-6);
        const createdOrderIds = [];
        const createdAddressIds = [];
        const createdMenuIds = [];
        const createdCustomerIds = [];
        let createdCashRegisterId = null;
        const origAutoPrint = OrderController.prototype._triggerAutoPrint;
        const origAddPrint = OrderController.prototype._triggerAdditionPrint;

        try {
            OrderController.prototype._triggerAutoPrint = () => {};
            OrderController.prototype._triggerAdditionPrint = () => {};

            const adminUser = await dataSource.Customer.create({
                name: `Admin REG072 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(720),
                address: 'Rua Admin 72',
                phone: `27974${phoneSuffix}`,
                role: 'admin',
            });
            const cliUser = await dataSource.Customer.create({
                name: `Cliente REG072 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(721),
                address: 'Rua Aleixo, 72',
                phone: `27975${phoneSuffix}`,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUser.id);

            const addr = await dataSource.Address.create({
                customer_id: cliUser.id,
                name: 'Casa',
                CEP: '29055200',
                estado: 'ES',
                rua: 'Rua Aleixo Netto',
                numero_casa: '72',
                bairro: 'Praia do Canto',
                cidade: 'Vitória',
            });
            createdAddressIds.push(addr.id);

            const yakisoba = await dataSource.Menu_item.create({
                name: `Yakisoba REG072 ${uniqueSuffix}`,
                category: 'Yakisoba',
                price: 38.0,
                quantity: 1,
                stock: 50,
            });
            const temaki = await dataSource.Menu_item.create({
                name: `Temaki REG072 ${uniqueSuffix}`,
                category: 'Temaki',
                price: 29.5,
                quantity: 1,
                stock: 50,
            });
            createdMenuIds.push(yakisoba.id, temaki.id);

            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin', name: adminUser.name });

            await withEphemeralServer(async (url) => {
                // 1) Pedido PDV sem pagamento e com caixa fechado -> 201 com paid:false e payment_method:'Não confirmada'
                const unpaidRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'pickup',
                        paid: false,
                        status: 'Em preparo',
                        order_items: [{ menu_item_id: yakisoba.id, quantity: 1 }],
                    }),
                });
                assert.equal(unpaidRes.status, 201);
                const unpaidOrder = await unpaidRes.json();
                createdOrderIds.push(unpaidOrder.id);
                assert.equal(unpaidOrder.paid, false);
                assert.equal(unpaidOrder.payment_method, 'Não confirmada');

                // 2) Abre caixa com R$ 100 e cria pedido Delivery pago no Pix (38 + 10 = 48)
                const openCash = await dataSource.Cash_register.create({
                    opened_by_id: adminUser.id,
                    opened_by_name: adminUser.name,
                    status: 'open',
                    initial_balance: 100.0,
                    opened_at: new Date(),
                });
                createdCashRegisterId = openCash.id;
                await dataSource.Cash_movement.create({
                    cash_register_id: openCash.id,
                    type: 'initial',
                    direction: 'in',
                    amount: 100.0,
                    payment_method: 'Dinheiro',
                    description: 'SALDO INICIAL',
                    is_reversed: false,
                    created_by_name: adminUser.name,
                });

                const paidRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'delivery',
                        address_id: addr.id,
                        payment_method: 'Pix',
                        status: 'Confirmado',
                        paid: true,
                        require_open_cash_register: true,
                        payments: [{ payment_method: 'Pix', amount: 48 }],
                        order_items: [{ menu_item_id: yakisoba.id, quantity: 1 }],
                    }),
                });
                assert.equal(paidRes.status, 201);
                const paidOrder = await paidRes.json();
                createdOrderIds.push(paidOrder.id);
                assert.equal(paidOrder.paid, true);

                // 3) Adiciona Temaki (+29,50 -> 77,50) SEM pagar a diferença -> vira paid:false, payment_method:'Não confirmada' e preserva R$ 48 no Caixa
                const addPendingRes = await fetch(`${url}/pedidos/${paidOrder.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        order_items: [
                            { menu_item_id: yakisoba.id, quantity: 1 },
                            { menu_item_id: temaki.id, quantity: 1 },
                        ],
                        paid: false,
                        payment_method: 'Não confirmada',
                    }),
                });
                assert.equal(addPendingRes.status, 200);
                const orderPendingDb = await dataSource.Order.findByPk(paidOrder.id);
                assert.equal(orderPendingDb.paid, false);
                assert.equal(orderPendingDb.payment_method, 'Não confirmada');

                const movsParcial = await dataSource.Cash_movement.findAll({
                    where: { cash_register_id: openCash.id, order_id: paidOrder.id, is_reversed: false },
                });
                assert.equal(movsParcial.length, 1);
                assert.equal(Number(movsParcial[0].amount), 48);

                // Print payload deve sair com 'Não confirmada' e pending_amount: 29.5
                const detailedPending = await orderServices.getOrderWithDetailsById(paidOrder.id);
                const printPayload = PrintServices.buildPrintJobPayload(detailedPending, {
                    ticketType: 'kitchen',
                    paidAmount: 48,
                });
                assert.equal(printPayload.order.payment_method, 'Não confirmada');
                assert.equal(printPayload.order.pending_amount, 29.5);

                // 4) Quita os R$ 29,50 restantes em Dinheiro -> estorna 48 antigo e grava consolidado Pix 48 + Dinheiro 29,50 sem duplicar
                const settleRes = await fetch(`${url}/pedidos/${paidOrder.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        paid: true,
                        payment_method: 'Pix',
                        require_open_cash_register: true,
                        payments: [
                            { payment_method: 'Pix', amount: 48 },
                            { payment_method: 'Dinheiro', amount: 29.5 },
                        ],
                    }),
                });
                assert.equal(settleRes.status, 200);
                const settledOrderDb = await dataSource.Order.findByPk(paidOrder.id);
                assert.equal(settledOrderDb.paid, true);
                assert.equal(settledOrderDb.payment_method, 'Pix');

                const cashCurrentRes = await fetch(`${url}/cash-register/current`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                const cashCurrent = await cashCurrentRes.json();
                assert.equal(Number(cashCurrent.summary.cash_balance), 129.5);
                assert.equal(Number(cashCurrent.summary.total_balance), 177.5);
            });
        } finally {
            OrderController.prototype._triggerAutoPrint = origAutoPrint;
            OrderController.prototype._triggerAdditionPrint = origAddPrint;
            for (const oid of createdOrderIds) {
                await dataSource.Cash_movement.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdCashRegisterId) {
                await dataSource.Cash_movement.destroy({ where: { cash_register_id: createdCashRegisterId } }).catch(() => {});
                await dataSource.Cash_register.destroy({ where: { id: createdCashRegisterId } }).catch(() => {});
            }
            if (createdAddressIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddressIds } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-073: skip_auto_print em POST/PUT /pedidos evita dupla impressão ao finalizar/editar no PDV e é ignorado para cliente não-admin', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const OrderController = require('../src/controller/OrderController.js');
        const phoneSuffix = String(Date.now()).slice(-6);
        const createdOrderIds = [];
        const createdMenuIds = [];
        const createdCustomerIds = [];
        const autoPrintCalls = [];
        const additionPrintCalls = [];
        const origAutoPrint = OrderController.prototype._triggerAutoPrint;
        const origAddPrint = OrderController.prototype._triggerAdditionPrint;

        OrderController.prototype._triggerAutoPrint = function (oid, opts) {
            autoPrintCalls.push({ oid, opts });
        };
        OrderController.prototype._triggerAdditionPrint = function (oid, opts) {
            additionPrintCalls.push({ oid, opts });
        };

        try {
            const adminCpf = buildValidCpf(7301);
            const cliCpf = buildValidCpf(7302);
            const adminUser = await dataSource.Customer.create({
                name: `Admin Reg073 ${uniqueSuffix}`,
                password: await EncryptPassword('SenhaReg073!'),
                cpf: adminCpf,
                address: 'Rua Admin 73',
                phone: `27973${phoneSuffix}`,
                role: 'admin',
            });
            const cliUser = await dataSource.Customer.create({
                name: `Cliente Reg073 ${uniqueSuffix}`,
                password: await EncryptPassword('SenhaReg073!'),
                cpf: cliCpf,
                address: 'Rua Cli 73',
                phone: null,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, cliUser.id);

            const yakisoba = await dataSource.Menu_item.create({
                name: `Yakisoba Reg073 ${uniqueSuffix}`,
                price: 38.0,
                category: 'Yakisobas',
                quantity: 1,
                stock: 20,
            });
            const temaki = await dataSource.Menu_item.create({
                name: `Temaki Reg073 ${uniqueSuffix}`,
                price: 29.5,
                category: 'Temakis',
                quantity: 1,
                stock: 20,
            });
            createdMenuIds.push(yakisoba.id, temaki.id);

            const adminJwt = await generateToken({
                id: adminUser.id,
                cpf: adminUser.cpf,
                role: 'admin',
                name: adminUser.name,
            });
            const cliJwt = await generateToken({
                id: cliUser.id,
                cpf: cliUser.cpf,
                role: 'user',
                name: cliUser.name,
            });

            await withEphemeralServer(async (url) => {
                // 1) Admin cria pedido Confirmado com skip_auto_print: true -> não dispara _triggerAutoPrint
                const resNewSkip = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        status: 'Confirmado',
                        paid: true,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: yakisoba.id, quantity: 1 }],
                    }),
                });
                assert.equal(resNewSkip.status, 201);
                const orderNewSkip = await resNewSkip.json();
                createdOrderIds.push(orderNewSkip.id);
                assert.equal(autoPrintCalls.filter((c) => c.oid === orderNewSkip.id).length, 0);

                // 2) Admin cria pedido não pago (Em preparo) e depois finaliza via PUT (Confirmado) com skip_auto_print: true -> 0 auto-print
                const resUnpaid = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: cliUser.id,
                        order_type: 'pickup',
                        payment_method: 'Não confirmada',
                        status: 'Em preparo',
                        paid: false,
                        order_items: [{ menu_item_id: yakisoba.id, quantity: 1 }],
                    }),
                });
                assert.equal(resUnpaid.status, 201);
                const orderUnpaid = await resUnpaid.json();
                createdOrderIds.push(orderUnpaid.id);

                const resPutConfirmSkip = await fetch(`${url}/pedidos/${orderUnpaid.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        status: 'Confirmado',
                        paid: true,
                        payment_method: 'Pix',
                        skip_auto_print: true,
                        order_items: [
                            { menu_item_id: yakisoba.id, quantity: 1 },
                            { menu_item_id: temaki.id, quantity: 1 },
                        ],
                    }),
                });
                assert.equal(resPutConfirmSkip.status, 200);
                assert.equal(autoPrintCalls.filter((c) => c.oid === orderUnpaid.id).length, 0);
                assert.equal(additionPrintCalls.filter((c) => c.oid === orderUnpaid.id).length, 0);

                // 3) Cliente não-admin enviando skip_auto_print: true -> ignorado, _triggerAutoPrint continua disparando
                const resUserOrder = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${cliJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: yakisoba.id, quantity: 1 }],
                    }),
                });
                assert.equal(resUserOrder.status, 201);
                const userOrder = await resUserOrder.json();
                createdOrderIds.push(userOrder.id);
                assert.equal(autoPrintCalls.filter((c) => c.oid === userOrder.id).length, 1);
            });
        } finally {
            OrderController.prototype._triggerAutoPrint = origAutoPrint;
            OrderController.prototype._triggerAdditionPrint = origAddPrint;
            for (const oid of createdOrderIds) {
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-074: POST /addresses por admin com customer_id, PDV sem pagamento nasce paid:false, GET /pedidos/:id retorna Customer.addresses sem PII e DELETE /pedidos/:id estorna Caixa e devolve estoque sem duplicar', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const OrderController = require('../src/controller/OrderController.js');
        const hashedPw = await EncryptPassword('PdvFlowReg074!');
        const phoneSuffix = String(Date.now()).slice(-6);
        const createdOrderIds = [];
        const createdAddressIds = [];
        const createdMenuIds = [];
        const createdCustomerIds = [];
        let createdCashRegisterId = null;
        const origAutoPrint = OrderController.prototype._triggerAutoPrint;
        const origAddPrint = OrderController.prototype._triggerAdditionPrint;

        try {
            OrderController.prototype._triggerAutoPrint = () => {};
            OrderController.prototype._triggerAdditionPrint = () => {};

            const adminUser = await dataSource.Customer.create({
                name: `Admin REG074 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(740),
                address: 'Rua Admin 74',
                phone: `27971${phoneSuffix}`,
                role: 'admin',
            });
            const otherUser = await dataSource.Customer.create({
                name: `Cliente Comum REG074 ${uniqueSuffix}`,
                password: hashedPw,
                cpf: buildValidCpf(741),
                address: 'Rua Comum 74',
                phone: `27972${phoneSuffix}`,
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, otherUser.id);

            const menuItem = await dataSource.Menu_item.create({
                name: `Yakisoba REG074 ${uniqueSuffix}`,
                category: 'Yakisoba',
                price: 38.0,
                quantity: 1,
                stock: 20,
            });
            createdMenuIds.push(menuItem.id);

            const adminJwt = await generateToken({
                id: adminUser.id,
                cpf: adminUser.cpf,
                role: 'admin',
                name: adminUser.name,
            });
            const otherUserJwt = await generateToken({
                id: otherUser.id,
                cpf: otherUser.cpf,
                role: 'user',
                name: otherUser.name,
            });

            await withEphemeralServer(async (url) => {
                // 1) Admin cria cliente soft e cadastra 2 endereços via POST /addresses com customer_id
                const softRes = await fetch(`${url}/admin/customers/soft`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        name: `Cliente Soft REG074 ${uniqueSuffix}`,
                        phone: `27973${phoneSuffix}`,
                    }),
                });
                assert.equal(softRes.status, 201);
                const softData = await softRes.json();
                const softCustomer = softData.customer || softData;
                createdCustomerIds.push(softCustomer.id);

                const addr1Res = await fetch(`${url}/addresses/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        customer_id: softCustomer.id,
                        name: 'Casa',
                        CEP: '29055200',
                        estado: 'ES',
                        rua: 'Rua Aleixo Netto',
                        numero_casa: '100',
                        bairro: 'Praia do Canto',
                        cidade: 'Vitória',
                    }),
                });
                assert.equal(addr1Res.status, 201);
                const addr1 = await addr1Res.json();
                createdAddressIds.push(addr1.id);

                const addr2Res = await fetch(`${url}/addresses/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        customer_id: softCustomer.id,
                        name: 'Trabalho',
                        CEP: '29010000',
                        estado: 'ES',
                        rua: 'Av. Jerônimo Monteiro',
                        numero_casa: '250',
                        bairro: 'Centro',
                        cidade: 'Vitória',
                    }),
                });
                assert.equal(addr2Res.status, 201);
                const addr2 = await addr2Res.json();
                createdAddressIds.push(addr2.id);

                // Cliente comum tentando cadastrar endereço para outro customer_id -> 403
                const forbiddenAddrRes = await fetch(`${url}/addresses/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${otherUserJwt}` },
                    body: JSON.stringify({
                        customer_id: softCustomer.id,
                        name: 'Invasor',
                        CEP: '29010000',
                        estado: 'ES',
                        rua: 'Rua Invasor',
                        numero_casa: '1',
                        bairro: 'Centro',
                        cidade: 'Vitória',
                    }),
                });
                assert.equal(forbiddenAddrRes.status, 403);

                // Abre caixa para validar que pedido não pago não gera movimentação e pedido pago é estornado no DELETE
                await dataSource.Cash_register.update(
                    { status: 'closed', closed_at: new Date() },
                    { where: { status: 'open' } }
                );
                const openCash = await dataSource.Cash_register.create({
                    opened_by_id: adminUser.id,
                    opened_by_name: adminUser.name,
                    status: 'open',
                    initial_balance: 100.0,
                    opened_at: new Date(),
                });
                createdCashRegisterId = openCash.id;
                await dataSource.Cash_movement.create({
                    cash_register_id: openCash.id,
                    type: 'initial',
                    direction: 'in',
                    amount: 100.0,
                    payment_method: 'Dinheiro',
                    description: 'SALDO INICIAL',
                    is_reversed: false,
                    created_by_name: adminUser.name,
                });

                // 2) Pedido PDV sem payment_method e sem paid -> nasce paid:false, 'Não confirmada', zero movimentação no Caixa
                const unpaidPdvRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: softCustomer.id,
                        order_type: 'delivery',
                        address_id: addr1.id,
                        status: 'Em preparo',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    }),
                });
                assert.equal(unpaidPdvRes.status, 201);
                const unpaidPdv = await unpaidPdvRes.json();
                createdOrderIds.push(unpaidPdv.id);
                assert.equal(unpaidPdv.paid, false);
                assert.equal(unpaidPdv.payment_method, 'Não confirmada');

                const movsUnpaid = await dataSource.Cash_movement.findAll({
                    where: { order_id: unpaidPdv.id },
                });
                assert.equal(movsUnpaid.length, 0);

                // 3) GET /pedidos/:id retorna Customer.addresses com os 2 endereços e sem expor password/cpf/reset_*
                const detailRes = await fetch(`${url}/pedidos/${unpaidPdv.id}`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(detailRes.status, 200);
                const detailOrder = await detailRes.json();
                assert.ok(detailOrder.Customer, 'GET /pedidos/:id deve retornar Customer');
                assert.equal(detailOrder.Customer.password, undefined);
                assert.equal(detailOrder.Customer.cpf, undefined);
                assert.equal(detailOrder.Customer.reset_code_hash, undefined);
                assert.ok(
                    Array.isArray(detailOrder.Customer.addresses) && detailOrder.Customer.addresses.length === 2,
                    `GET /pedidos/:id deve incluir Customer.addresses com 2 endereços, recebeu: ${JSON.stringify(detailOrder.Customer.addresses)}`
                );

                // 4) Pedido PDV pago (2 un. -> estoque cai de 19 para 17, Caixa sobe para 176): DELETE por user -> 403; DELETE por admin -> 200, estorna Caixa e devolve estoque
                const stockBeforePaid = (await dataSource.Menu_item.findByPk(menuItem.id)).stock;
                const paidPdvRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: softCustomer.id,
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        status: 'Confirmado',
                        paid: true,
                        require_open_cash_register: true,
                        payments: [{ payment_method: 'Pix', amount: 76.0 }],
                        order_items: [{ menu_item_id: menuItem.id, quantity: 2 }],
                    }),
                });
                assert.equal(paidPdvRes.status, 201);
                const paidPdv = await paidPdvRes.json();
                createdOrderIds.push(paidPdv.id);

                assert.equal((await dataSource.Menu_item.findByPk(menuItem.id)).stock, stockBeforePaid - 2);
                const cashBeforeDelete = await (
                    await fetch(`${url}/cash-register/current`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                assert.equal(Number(cashBeforeDelete.summary.total_balance), 176.0);

                // Cliente comum tenta excluir -> 403
                const delForbiddenRes = await fetch(`${url}/pedidos/${paidPdv.id}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${otherUserJwt}` },
                });
                assert.equal(delForbiddenRes.status, 403);

                // Admin exclui pedido pago -> 200, 404 ao consultar, Caixa volta a 100.00, estoque volta para stockBeforePaid
                const delPaidRes = await fetch(`${url}/pedidos/${paidPdv.id}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(delPaidRes.status, 200);

                const afterDelGet = await fetch(`${url}/pedidos/${paidPdv.id}`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(afterDelGet.status, 404);

                const cashAfterDelete = await (
                    await fetch(`${url}/cash-register/current`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                assert.equal(
                    Number(cashAfterDelete.summary.total_balance),
                    100.0,
                    `DELETE /pedidos/:id deve estornar movimentação no Caixa (esperado 100.00, obtido ${cashAfterDelete.summary.total_balance})`
                );
                assert.equal(
                    (await dataSource.Menu_item.findByPk(menuItem.id)).stock,
                    stockBeforePaid,
                    'DELETE /pedidos/:id deve devolver o estoque dos itens do pedido'
                );

                // 5) Pedido já Cancelado antes do DELETE não pode devolver estoque em duplicidade
                const stockBeforeCanceled = (await dataSource.Menu_item.findByPk(menuItem.id)).stock;
                const toCancelRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: softCustomer.id,
                        order_type: 'pickup',
                        paid: false,
                        status: 'Em preparo',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    }),
                });
                assert.equal(toCancelRes.status, 201);
                const toCancelOrder = await toCancelRes.json();
                createdOrderIds.push(toCancelOrder.id);
                assert.equal((await dataSource.Menu_item.findByPk(menuItem.id)).stock, stockBeforeCanceled - 1);

                const cancelPutRes = await fetch(`${url}/pedidos/${toCancelOrder.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Cancelado' }),
                });
                assert.equal(cancelPutRes.status, 200);
                assert.equal((await dataSource.Menu_item.findByPk(menuItem.id)).stock, stockBeforeCanceled);

                const delCanceledRes = await fetch(`${url}/pedidos/${toCancelOrder.id}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(delCanceledRes.status, 200);
                assert.equal(
                    (await dataSource.Menu_item.findByPk(menuItem.id)).stock,
                    stockBeforeCanceled,
                    'DELETE /pedidos/:id em pedido já Cancelado não pode devolver estoque duas vezes'
                );
            });
        } finally {
            OrderController.prototype._triggerAutoPrint = origAutoPrint;
            OrderController.prototype._triggerAdditionPrint = origAddPrint;
            for (const oid of createdOrderIds) {
                await dataSource.Cash_movement.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdCashRegisterId) {
                await dataSource.Cash_movement.destroy({ where: { cash_register_id: createdCashRegisterId } }).catch(() => {});
                await dataSource.Cash_register.destroy({ where: { id: createdCashRegisterId } }).catch(() => {});
            }
            if (createdAddressIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddressIds } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-075: dispatchOrderForDelivery valida prontidão (503) e status já despachado (400) antes do cache de deduplicação e permite concluir despacho no MySQL após timeout 504', async () => {
        const origSendMessage = bot.sendMessage;
        const origPupPage = bot.pupPage;
        const prevSendTimeout = process.env.WHATSAPP_SEND_TIMEOUT_MS;
        const createdOrderIds = [];

        clearWhatsAppDedupCache();
        mockState.sendMessageCalls.length = 0;

        try {
            const orderA = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: new Date(),
                order_items_id: tempMenuItemId,
                total_amount: 45.0,
                status: 'Em preparo',
                payment_method: 'Pix',
            });
            const orderB = await dataSource.Order.create({
                customer_id: tempCustomerId,
                order_date: new Date(),
                order_items_id: tempMenuItemId,
                total_amount: 45.0,
                status: 'Em preparo',
                payment_method: 'Dinheiro',
            });
            createdOrderIds.push(orderA.id, orderB.id);

            // 1) Pedido A: 1º despacho -> 'Saiu para entrega' (1 msg); 2º sem forceResend -> 400; automático -> deduplicated; manual -> 2ª msg
            const resA1 = await dispatchOrderForDelivery(orderA.id, { adminRole: 'admin' });
            assert.equal(resA1.status, 'Saiu para entrega');
            assert.equal(mockState.sendMessageCalls.length, 1);

            await assert.rejects(
                () => dispatchOrderForDelivery(orderA.id, { adminRole: 'admin' }),
                (err) => err && err.status === 400
            );
            assert.equal(mockState.sendMessageCalls.length, 1);

            const resAAuto = await dispatchOrderForDelivery(orderA.id, {
                adminRole: 'admin',
                forceResend: true,
                skipDedup: false,
            });
            assert.equal(resAAuto.deduplicated, true);
            assert.equal(mockState.sendMessageCalls.length, 1);

            const resAManual = await dispatchOrderForDelivery(orderA.id, {
                adminRole: 'admin',
                forceResend: true,
            });
            assert.equal(resAManual.status, 'Saiu para entrega');
            assert.equal(mockState.sendMessageCalls.length, 2);

            // 2) Pedido B: timeout 504 mantém 'Em preparo'; página fechada retorna 503; recuperação conclui atualização no MySQL
            process.env.WHATSAPP_SEND_TIMEOUT_MS = '60';
            bot.sendMessage = () => new Promise(() => {});
            await assert.rejects(
                () => dispatchOrderForDelivery(orderB.id, { adminRole: 'admin' }),
                (err) => err && err.status === 504
            );
            const orderBAfter504 = await dataSource.Order.findByPk(orderB.id);
            assert.equal(orderBAfter504.status, 'Em preparo');

            bot.sendMessage = origSendMessage;
            if (prevSendTimeout === undefined) delete process.env.WHATSAPP_SEND_TIMEOUT_MS;
            else process.env.WHATSAPP_SEND_TIMEOUT_MS = prevSendTimeout;
            bot.pupPage = { isClosed: () => true };
            await assert.rejects(
                () => dispatchOrderForDelivery(orderB.id, { adminRole: 'admin' }),
                (err) => err && err.status === 503
            );

            bot.pupPage = origPupPage;
            const resBRecovered = await dispatchOrderForDelivery(orderB.id, { adminRole: 'admin' });
            assert.equal(resBRecovered.status, 'Saiu para entrega');
            const orderBFinal = await dataSource.Order.findByPk(orderB.id);
            assert.equal(orderBFinal.status, 'Saiu para entrega');
        } finally {
            bot.sendMessage = origSendMessage;
            bot.pupPage = origPupPage;
            if (prevSendTimeout === undefined) delete process.env.WHATSAPP_SEND_TIMEOUT_MS;
            else process.env.WHATSAPP_SEND_TIMEOUT_MS = prevSendTimeout;
            clearWhatsAppDedupCache();
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
        }
    });

    it('REG-076: /catalog-options CRUD/RBAC/toggle pausa peça vinculada em /units e DELETE retorna 409 com affected_combos até ?force=true', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });
        const hashedPw = await EncryptPassword('AdminReg076!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG076 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(760),
            address: 'Rua Admin 76',
            phone: `27976${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin', name: adminUser.name });

        let createdOptId = null;
        let createdComboId = null;
        let doritosWasPaused = false;
        let doritosOptId = null;

        try {
            await withEphemeralServer(async (url) => {
                // 1) GET público lista opções sem auth; escrita exige admin (401/403)
                const listRes = await fetch(`${url}/catalog-options/`);
                assert.equal(listRes.status, 200);
                const list = await listRes.json();
                const doritos = list.find((o) => o.name === 'Doritos' && o.type === 'piece_complement');
                assert.ok(doritos, 'Doritos deve estar presente em GET /catalog-options/');
                doritosOptId = doritos.id;

                const anonPost = await fetch(`${url}/catalog-options/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ type: 'piece_complement', name: 'Teste Sem Auth', price: 1.0 }),
                });
                assert.equal(anonPost.status, 401);

                const userPost = await fetch(`${url}/catalog-options/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({ type: 'piece_complement', name: 'Teste User', price: 1.0 }),
                });
                assert.equal(userPost.status, 403);

                // 2) Pausar Doritos oculta Joy Doritos em GET /units/ e preserva em ?include_paused=true
                const pauseRes = await fetch(`${url}/catalog-options/${doritos.id}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: false }),
                });
                assert.equal(pauseRes.status, 200);
                doritosWasPaused = true;

                const unitsPublic = await (await fetch(`${url}/units/?categoria=Joy`)).json();
                assert.equal(
                    unitsPublic.some((u) => u.name === 'Joy Doritos'),
                    false,
                    'Joy Doritos deve ser ocultado de /units quando Doritos estiver pausado'
                );

                const unitsAdmin = await (
                    await fetch(`${url}/units/?categoria=Joy&include_paused=true`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                const joyDoritosAdmin = unitsAdmin.find((u) => u.name === 'Joy Doritos');
                assert.ok(joyDoritosAdmin, 'Admin com include_paused=true deve ver Joy Doritos');
                assert.equal(joyDoritosAdmin.is_paused_by_option, true);

                // Reativa Doritos
                const resumeRes = await fetch(`${url}/catalog-options/${doritos.id}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: true }),
                });
                assert.equal(resumeRes.status, 200);
                doritosWasPaused = false;

                // 3) Cria opção temporária, vincula como padrão em um combo e valida DELETE 409 -> ?force=true 200
                const createOptRes = await fetch(`${url}/catalog-options/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ type: 'piece_complement', name: 'Temp Crispy REG076', price: 1.5 }),
                });
                assert.equal(createOptRes.status, 201);
                const createdOpt = await createOptRes.json();
                createdOptId = createdOpt.id;

                const tempCombo = await dataSource.Menu_item.create({
                    name: 'Combo Temp REG076',
                    category: 'Combos Classic',
                    price: 55.0,
                    stock: 10,
                });
                createdComboId = tempCombo.id;

                const putGroupsRes = await fetch(`${url}/menu/${createdComboId}/complement-groups`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        groups: [
                            {
                                label: '5 Hot Crispy',
                                piece_count: 5,
                                group_mode: 'swap_free',
                                default_option_id: createdOptId,
                                allow_remove: true,
                            },
                        ],
                    }),
                });
                assert.equal(putGroupsRes.status, 200);

                const delConflictRes = await fetch(`${url}/catalog-options/${createdOptId}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(delConflictRes.status, 409);
                const conflictBody = await delConflictRes.json();
                assert.ok(Array.isArray(conflictBody.affected_combos) && conflictBody.affected_combos.length >= 1);

                const delForceRes = await fetch(`${url}/catalog-options/${createdOptId}?force=true`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(delForceRes.status, 200);
                createdOptId = null;
            });
        } finally {
            if (doritosWasPaused && doritosOptId) {
                await dataSource.Catalog_option.update(
                    { is_active: true },
                    { where: { id: doritosOptId } }
                ).catch(() => {});
            }
            if (createdComboId) {
                await dataSource.Menu_item_complement_group.destroy({
                    where: { menu_item_id: createdComboId },
                }).catch(() => {});
                await dataSource.Menu_item.destroy({ where: { id: createdComboId } }).catch(() => {});
            }
            if (createdOptId) {
                await dataSource.Catalog_option.destroy({ where: { id: createdOptId } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: adminUser.id } }).catch(() => {});
        }
    });

    it('REG-077: personalização de combos (swap_free R$ 0 e Joy Cream Cheese +Doritos +R$ 5,00), adicionais estruturados e preservação na edição PDV', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('AdminReg077!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG077 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(770),
            address: 'Rua Admin 77',
            phone: `27977${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin', name: adminUser.name });
        const createdOrderIds = [];
        const createdComboIds = [];

        try {
            await withEphemeralServer(async (url) => {
                const catalog = await (await fetch(`${url}/catalog-options/`)).json();
                const optCream = catalog.find((o) => o.name === 'Cream cheese');
                const optAlho = catalog.find((o) => o.name === 'Alho-poró');
                const optDoritos = catalog.find((o) => o.name === 'Doritos');
                const optTare = catalog.find((o) => o.name === 'Molho tarê');
                assert.ok(optCream && optAlho && optDoritos && optTare);

                const combo = await dataSource.Menu_item.create({
                    name: 'Combo Custom REG077',
                    category: 'Combos Classic',
                    price: 80.0,
                    stock: 20,
                });
                createdComboIds.push(combo.id);

                const g1 = await dataSource.Menu_item_complement_group.create({
                    menu_item_id: combo.id,
                    label: '5 Hot Alho-Poró',
                    piece_count: 5,
                    group_mode: 'swap_free',
                    default_option_id: optAlho.id,
                    allow_remove: true,
                    sort_order: 1,
                });
                const g2 = await dataSource.Menu_item_complement_group.create({
                    menu_item_id: combo.id,
                    label: '5 Joy Cream Cheese',
                    piece_count: 5,
                    group_mode: 'base_paid_topping',
                    default_option_id: optCream.id,
                    allow_remove: true,
                    extra_unit_price: 1.0,
                    sort_order: 2,
                });

                // Combo R$ 80 + swap R$ 0 + paid_group_topping Doritos (5x R$1 = R$ 5) + 2x Molho tarê (2x R$3 = R$ 6) = R$ 91,00
                const createRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'pickup',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [
                            {
                                menu_item_id: combo.id,
                                quantity: 1,
                                customizations: [
                                    { customization_type: 'swap', group_id: g1.id, selected_option_id: optDoritos.id },
                                    { customization_type: 'paid_group_topping', group_id: g2.id, selected_option_id: optDoritos.id },
                                ],
                            },
                        ],
                        addons: [{ catalog_option_id: optTare.id, name: optTare.name, quantity: 2 }],
                    }),
                });
                assert.equal(createRes.status, 201);
                const created = await createRes.json();
                createdOrderIds.push(created.id);
                assert.equal(Number(created.total_amount), 91.0);

                // GET /pedidos/:id retorna customizations e order_addons
                const detailRes = await fetch(`${url}/pedidos/${created.id}`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(detailRes.status, 200);
                const detail = await detailRes.json();
                assert.equal(detail.order_addons.length, 1);
                assert.equal(detail.order_addons[0].name, 'Molho tarê');
                assert.equal(detail.order_items[0].customizations.length, 2);

                // Edição PDV preservando personalizações e alterando qtd de Molho tarê para 3 -> R$ 94,00
                const putRes = await fetch(`${url}/pedidos/${created.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        skip_auto_print: true,
                        order_items: [
                            {
                                menu_item_id: combo.id,
                                quantity: 1,
                                customizations: [
                                    { customization_type: 'swap', group_id: g1.id, selected_option_id: optDoritos.id },
                                    { customization_type: 'paid_group_topping', group_id: g2.id, selected_option_id: optDoritos.id },
                                ],
                            },
                        ],
                        addons: [{ catalog_option_id: optTare.id, name: optTare.name, quantity: 3 }],
                    }),
                });
                assert.equal(putRes.status, 200);
                const updated = await putRes.json();
                assert.equal(Number(updated.total_amount), 94.0);
            });
        } finally {
            for (const oid of createdOrderIds) {
                const oiRows = await dataSource.Order_item.findAll({
                    where: { order_id: oid },
                    attributes: ['id'],
                }).catch(() => []);
                const oiIds = oiRows.map((r) => r.id);
                if (oiIds.length > 0) {
                    await dataSource.Order_item_customization.destroy({
                        where: { order_item_id: oiIds },
                    }).catch(() => {});
                }
                await dataSource.Order_addon.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            for (const cid of createdComboIds) {
                await dataSource.Menu_item_complement_group.destroy({ where: { menu_item_id: cid } }).catch(() => {});
                await dataSource.Menu_item.destroy({ where: { id: cid } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: adminUser.id } }).catch(() => {});
        }
    });

    it('REG-078: adicionais avulsos sem combo são permitidos em Retirada/Mesa/QR e bloqueados (400) no Delivery', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const userJwt = await generateToken({ id: tempCustomerId, cpf: tempCustomerCpf, role: 'user' });
        const hashedPw = await EncryptPassword('AdminReg078!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG078 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(780),
            address: 'Rua Admin 78',
            phone: `27978${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin', name: adminUser.name });
        const createdOrderIds = [];

        try {
            await withEphemeralServer(async (url) => {
                // 1) Delivery somente adicionais -> 400
                const delivRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_type: 'delivery',
                        payment_method: 'Pix',
                        addons: [{ name: 'Molho tarê', quantity: 2 }],
                    }),
                });
                assert.equal(delivRes.status, 400);

                // 2) Retirada somente adicionais -> 201 (total R$ 10,00 = 2x R$3 + 1x R$4)
                const pickRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'pickup',
                        paid: false,
                        skip_auto_print: true,
                        addons: [
                            { name: 'Molho tarê', quantity: 2 },
                            { name: 'Gengibre', quantity: 1 },
                        ],
                    }),
                });
                assert.equal(pickRes.status, 201);
                const pickOrder = await pickRes.json();
                createdOrderIds.push(pickOrder.id);
                assert.equal(Number(pickOrder.total_amount), 10.0);
                assert.equal(pickOrder.order_items_id, null);

                // 3) Mesa (dine_in) somente adicionais -> 201
                const mesaRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'dine_in',
                        table_number: '9',
                        paid: false,
                        skip_auto_print: true,
                        addons: [{ name: 'Wasabi', quantity: 1 }],
                    }),
                });
                assert.equal(mesaRes.status, 201);
                const mesaOrder = await mesaRes.json();
                createdOrderIds.push(mesaOrder.id);
                assert.equal(Number(mesaOrder.total_amount), 4.0);
            });
        } finally {
            for (const oid of createdOrderIds) {
                await dataSource.Order_addon.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: adminUser.id } }).catch(() => {});
        }
    });

    it('REG-079: Yakisoba — pausar legume injeta Sem <legume> automaticamente e pausar proteína bloqueia Yakisoba Misto/Carne e sabor na Promoção', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('AdminReg079!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG079 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(790),
            address: 'Rua Admin 79',
            phone: `27979${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin', name: adminUser.name });
        const createdOrderIds = [];
        const createdMenuIds = [];
        let brocolisId = null;
        let carneId = null;

        try {
            const yakiFrango = await dataSource.Menu_item.create({
                name: 'Yakisoba de Frango REG079',
                category: 'Yakisobas',
                price: 30.0,
                stock: 10,
            });
            const yakiMisto = await dataSource.Menu_item.create({
                name: 'Yakisoba Misto REG079',
                category: 'Yakisobas',
                price: 34.0,
                stock: 10,
            });
            const promoYaki = await dataSource.Menu_item.create({
                name: 'Yakisoba P + 10 Hot REG079',
                category: 'Promoções',
                price: 55.0,
                stock: 10,
            });
            createdMenuIds.push(yakiFrango.id, yakiMisto.id, promoYaki.id);

            await withEphemeralServer(async (url) => {
                const catalog = await (await fetch(`${url}/catalog-options/`)).json();
                const brocolis = catalog.find((o) => o.type === 'yakisoba_vegetable' && o.name === 'Brócolis');
                const carne = catalog.find((o) => o.type === 'yakisoba_protein' && o.name === 'Carne');
                assert.ok(brocolis && carne);
                brocolisId = brocolis.id;
                carneId = carne.id;

                // Pausa Brócolis e Carne
                await fetch(`${url}/catalog-options/${brocolisId}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: false }),
                });
                await fetch(`${url}/catalog-options/${carneId}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: false }),
                });

                // 1) Yakisoba Frango continua à venda e recebe Sem Brócolis automaticamente
                const okRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'pickup',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: yakiFrango.id, quantity: 1 }],
                    }),
                });
                assert.equal(okRes.status, 201);
                const okOrder = await okRes.json();
                createdOrderIds.push(okOrder.id);

                const okDetail = await (
                    await fetch(`${url}/pedidos/${okOrder.id}`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                assert.ok(
                    okDetail.order_items[0].customizations.some(
                        (c) => c.customization_type === 'yakisoba_remove_veg' && c.selected_option_name === 'Brócolis'
                    ),
                    'Legume pausado deve ser injetado automaticamente como yakisoba_remove_veg'
                );

                // 2) Yakisoba Misto -> bloqueado (400) porque Carne está pausada
                const mistoRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'pickup',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: yakiMisto.id, quantity: 1 }],
                    }),
                });
                assert.equal(mistoRes.status, 400);

                // 3) Promoção Yakisoba sabor Carne -> bloqueado (400)
                const promoCarneRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'pickup',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [
                            {
                                menu_item_id: promoYaki.id,
                                quantity: 1,
                                customizations: [{ customization_type: 'yakisoba_flavor', value: 'Carne' }],
                            },
                        ],
                    }),
                });
                assert.equal(promoCarneRes.status, 400);
            });
        } finally {
            if (brocolisId) {
                await dataSource.Catalog_option.update({ is_active: true }, { where: { id: brocolisId } }).catch(() => {});
            }
            if (carneId) {
                await dataSource.Catalog_option.update({ is_active: true }, { where: { id: carneId } }).catch(() => {});
            }
            for (const oid of createdOrderIds) {
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: adminUser.id } }).catch(() => {});
        }
    });

    it('REG-080: POST /pedidos/mesa/:number/imprimir-pre-conta consolida pedidos abertos sem exigir caixa aberto', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('AdminReg080!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG080 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(800),
            address: 'Rua Admin 80',
            phone: `27980${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin', name: adminUser.name });
        const { PrintServices } = require('../src/services/PrintServices.js');
        const printSocketModule = require('../src/cfg/printSocket.js');
        const origDispatchPreBill = PrintServices.prototype.dispatchTablePreBillPrintJob;
        const origGetPrintAgentStatus = printSocketModule.getPrintAgentStatus;
        const createdOrderIds = [];
        let capturedPreBill = null;

        try {
            // Garante caixa fechado para provar que pré-conta não exige caixa aberto
            await dataSource.Cash_register.update({ status: 'closed', closed_at: new Date() }, { where: { status: 'open' } });

            PrintServices.prototype.dispatchTablePreBillPrintJob = async function (tableNum, opts) {
                capturedPreBill = { tableNum, opts };
                return {
                    found: true,
                    dispatched: true,
                    ok: true,
                    tableNumber: String(tableNum),
                    orderIds: createdOrderIds.slice(),
                    job: {
                        isPreBill: !opts?.paid,
                        order: {
                            table_number: String(tableNum),
                            paid: Boolean(opts?.paid),
                            payment_display_label: opts?.paid ? opts.paymentMethod : 'Não pago',
                            total_amount: 46.0,
                        },
                    },
                };
            };

            await withEphemeralServer(async (url) => {
                const o1 = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'dine_in',
                        table_number: '11',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: tempMenuItemId, quantity: 1 }],
                    }),
                });
                assert.equal(o1.status, 201);
                createdOrderIds.push((await o1.json()).id);

                const o2 = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'dine_in',
                        table_number: '11',
                        paid: false,
                        skip_auto_print: true,
                        addons: [{ name: 'Molho tarê', quantity: 2 }],
                    }),
                });
                assert.equal(o2.status, 201);
                createdOrderIds.push((await o2.json()).id);

                // Com agente offline deve retornar 503 sem disparar o job
                const offlineRes = await fetch(`${url}/pedidos/mesa/11/imprimir-pre-conta`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({}),
                });
                assert.equal(offlineRes.status, 503);

                // Com agente online e caixa fechado deve imprimir pré-conta com sucesso (200)
                printSocketModule.getPrintAgentStatus = () => ({ online: true, socketCount: 1 });
                const preRes = await fetch(`${url}/pedidos/mesa/11/imprimir-pre-conta`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({}),
                });
                assert.equal(preRes.status, 200);
                const preBody = await preRes.json();
                assert.equal(preBody.job.isPreBill, true);
                assert.equal(preBody.job.order.payment_display_label, 'Não pago');
                assert.ok(capturedPreBill && String(capturedPreBill.tableNum) === '11');
            });
        } finally {
            printSocketModule.getPrintAgentStatus = origGetPrintAgentStatus;
            PrintServices.prototype.dispatchTablePreBillPrintJob = origDispatchPreBill;
            for (const oid of createdOrderIds) {
                await dataSource.Order_addon.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: adminUser.id } }).catch(() => {});
        }
    });

    it('REG-081: GET /menu/destaques ranqueia automaticamente os combos mais vendidos ignorando pedidos Cancelados e combos sem estoque', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('AdminReg081!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG081 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(810),
            address: 'Rua Admin 81',
            phone: `27981${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin', name: adminUser.name });
        const createdOrderIds = [];
        const createdMenuIds = [];

        try {
            const comboA = await dataSource.Menu_item.create({
                name: 'Combo Destaque A REG081',
                category: 'Combos Classic',
                price: 75.0,
                stock: 700,
            });
            const comboB = await dataSource.Menu_item.create({
                name: 'Combo Destaque B REG081',
                category: 'Combos Premium',
                price: 95.0,
                stock: 600,
            });
            const comboZero = await dataSource.Menu_item.create({
                name: 'Combo Sem Estoque REG081',
                category: 'Combos Classic',
                price: 60.0,
                stock: 0,
            });
            createdMenuIds.push(comboA.id, comboB.id, comboZero.id);

            await withEphemeralServer(async (url) => {
                // Vende 500 unidades de comboB (ativo) e 600 unidades de comboA (Cancelado -> não deve contar!)
                const ordB = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'pickup',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: comboB.id, quantity: 500 }],
                    }),
                });
                assert.equal(ordB.status, 201);
                createdOrderIds.push((await ordB.json()).id);

                const ordACanceled = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: tempCustomerId,
                        order_type: 'pickup',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: comboA.id, quantity: 600 }],
                    }),
                });
                assert.equal(ordACanceled.status, 201);
                const ordAObj = await ordACanceled.json();
                createdOrderIds.push(ordAObj.id);

                await fetch(`${url}/pedidos/${ordAObj.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Cancelado' }),
                });

                const destRes = await fetch(`${url}/menu/destaques?limit=8`);
                assert.equal(destRes.status, 200);
                const destaques = await destRes.json();
                assert.ok(Array.isArray(destaques) && destaques.length > 0);
                assert.equal(
                    destaques[0].id,
                    comboB.id,
                    `Combo B (500 vendas ativas) deveria liderar /menu/destaques, recebeu primeiro id=${destaques[0].id}`
                );
                assert.equal(destaques[0].highlight_rank, 1);
                assert.equal(
                    destaques.some((d) => d.id === comboZero.id),
                    false,
                    'Combo sem estoque não deve aparecer em /menu/destaques'
                );
            });
        } finally {
            for (const oid of createdOrderIds) {
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: adminUser.id } }).catch(() => {});
        }
    });

    it('REG-082: pedido de Mesa no PDV funciona sem cliente/nome (criando e reutilizando cliente silencioso "Mesa XX"), enquanto QR Code público continua exigindo customer_name', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('AdminReg082!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG082 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(820),
            address: 'Rua Admin 82',
            phone: `27982${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const adminJwt = await generateToken({
            id: adminUser.id,
            cpf: adminUser.cpf,
            role: 'admin',
            name: adminUser.name,
        });
        const createdOrderIds = [];
        let createdTableCustomerId = null;

        try {
            await withEphemeralServer(async (url) => {
                // 1) PDV Mesa 9 sem customer_id nem customer -> 201 com cliente silencioso "Mesa 09"
                const res1 = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        order_type: 'dine_in',
                        table_number: '9',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: tempMenuItemId, quantity: 1 }],
                    }),
                });
                assert.equal(res1.status, 201);
                const ord1 = await res1.json();
                createdOrderIds.push(ord1.id);
                assert.notEqual(
                    Number(ord1.customer_id),
                    Number(adminUser.id),
                    'Pedido de mesa PDV sem cliente não deve ser vinculado à conta do administrador'
                );
                assert.equal(ord1.whatsapp_status, 'skipped');
                createdTableCustomerId = Number(ord1.customer_id);

                const mesaCustomer = await dataSource.Customer.findByPk(createdTableCustomerId);
                assert.ok(mesaCustomer);
                assert.equal(mesaCustomer.name, 'Mesa 09');
                assert.equal(mesaCustomer.phone, null);
                assert.equal(mesaCustomer.password, null);

                // 2) Segundo pedido na mesma Mesa 09 sem cliente -> reutiliza o mesmo customer_id sem duplicar
                const res2 = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        order_type: 'dine_in',
                        table_number: '09',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: tempMenuItemId, quantity: 1 }],
                    }),
                });
                assert.equal(res2.status, 201);
                const ord2 = await res2.json();
                createdOrderIds.push(ord2.id);
                assert.equal(Number(ord2.customer_id), createdTableCustomerId);

                // 3) Pedido público via QR Code (POST /pedidos/mesa) sem customer_name continua retornando 400
                const qrRes = await fetch(`${url}/pedidos/mesa`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        table_number: 9,
                        table_token: 'tok_qualquer_teste_123456',
                        order_items: [{ menu_item_id: tempMenuItemId, quantity: 1 }],
                    }),
                });
                assert.equal(qrRes.status, 400);
                const qrBody = await qrRes.json();
                assert.ok(String(qrBody.msg || qrBody.message || '').includes('Informe seu nome para o pedido na mesa'));
            });
        } finally {
            for (const oid of createdOrderIds) {
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdTableCustomerId) {
                await dataSource.Customer.destroy({ where: { id: createdTableCustomerId } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: adminUser.id } }).catch(() => {});
        }
    });

    it('REG-083: cardápio exibe apenas os 4 tamanhos de Yakisoba (Pequeno/Médio/Grande/Família) com sabor obrigatório e precificação server-side por sabor', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const hashedPw = await EncryptPassword('AdminReg083!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG083 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(830),
            address: 'Rua Admin 83',
            phone: `27983${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const adminJwt = await generateToken({
            id: adminUser.id,
            cpf: adminUser.cpf,
            role: 'admin',
            name: adminUser.name,
        });
        const createdOrderIds = [];
        const carneOpt = await dataSource.Catalog_option.findOne({
            where: { type: 'yakisoba_protein', name: 'Carne' },
        });
        const origCarneActive = carneOpt ? carneOpt.is_active : true;

        try {
            await withEphemeralServer(async (url) => {
                // 1) GET /menu/ mostra apenas os 4 tamanhos na categoria Yakisoba (sem legados nem arquivados)
                const menuRes = await fetch(`${url}/menu/`);
                assert.equal(menuRes.status, 200);
                const menuList = await menuRes.json();
                const yakis = menuList.filter((m) => m.category === 'Yakisoba');
                const yakNames = yakis.map((m) => m.name).sort();
                assert.deepEqual(yakNames, [
                    'Yakisoba Família',
                    'Yakisoba Grande',
                    'Yakisoba Médio',
                    'Yakisoba Pequeno',
                ]);
                assert.equal(
                    menuList.some((m) => m.category === 'Yakisoba (Arquivo)'),
                    false,
                    'Itens arquivados não devem aparecer em GET /menu/'
                );

                const yakPeq = yakis.find((m) => m.name === 'Yakisoba Pequeno');
                const yakMed = yakis.find((m) => m.name === 'Yakisoba Médio');
                const yakFam = yakis.find((m) => m.name === 'Yakisoba Família');
                assert.equal(Number(yakPeq.price), 24);
                assert.equal(Number(yakMed.price), 31);
                assert.equal(Number(yakFam.price), 65);

                // 2) Sem sabor -> 400
                const semSaborRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        order_type: 'dine_in',
                        table_number: '12',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: yakPeq.id, quantity: 1 }],
                    }),
                });
                assert.equal(semSaborRes.status, 400);

                // 3) Pequeno Misto -> R$ 26,00 | Médio Misto -> R$ 35,00 | Família Misto -> R$ 65,00
                const pedidoRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        order_type: 'dine_in',
                        table_number: '12',
                        paid: false,
                        skip_auto_print: true,
                        order_items: [
                            {
                                menu_item_id: yakPeq.id,
                                quantity: 1,
                                customizations: [{ customization_type: 'yakisoba_flavor', value: 'Misto' }],
                            },
                            {
                                menu_item_id: yakMed.id,
                                quantity: 1,
                                customizations: [{ customization_type: 'yakisoba_flavor', value: 'Misto' }],
                            },
                            {
                                menu_item_id: yakFam.id,
                                quantity: 1,
                                customizations: [{ customization_type: 'yakisoba_flavor', value: 'Misto' }],
                            },
                        ],
                    }),
                });
                assert.equal(pedidoRes.status, 201);
                const pedidoBody = await pedidoRes.json();
                createdOrderIds.push(pedidoBody.id);
                assert.equal(Number(pedidoBody.total_amount), 126.0, '26 + 35 + 65 = 126,00');

                // 4) Pausar Carne bloqueia Misto/Carne (400) mas libera Frango (R$ 24,00)
                if (carneOpt) {
                    await carneOpt.update({ is_active: false });
                    const bloqCarne = await fetch(`${url}/pedidos/`, {
                        method: 'POST',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({
                            origin: 'pdv',
                            order_type: 'dine_in',
                            table_number: '12',
                            paid: false,
                            skip_auto_print: true,
                            order_items: [
                                {
                                    menu_item_id: yakPeq.id,
                                    quantity: 1,
                                    customizations: [{ customization_type: 'yakisoba_flavor', value: 'Carne' }],
                                },
                            ],
                        }),
                    });
                    assert.equal(bloqCarne.status, 400);

                    const okFrango = await fetch(`${url}/pedidos/`, {
                        method: 'POST',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({
                            origin: 'pdv',
                            order_type: 'dine_in',
                            table_number: '12',
                            paid: false,
                            skip_auto_print: true,
                            order_items: [
                                {
                                    menu_item_id: yakPeq.id,
                                    quantity: 1,
                                    customizations: [{ customization_type: 'yakisoba_flavor', value: 'Frango' }],
                                },
                            ],
                        }),
                    });
                    assert.equal(okFrango.status, 201);
                    const frangoBody = await okFrango.json();
                    createdOrderIds.push(frangoBody.id);
                    assert.equal(Number(frangoBody.total_amount), 24.0);
                }
            });
        } finally {
            if (carneOpt) {
                await carneOpt.update({ is_active: origCarneActive }).catch(() => {});
            }
            for (const oid of createdOrderIds) {
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: adminUser.id } }).catch(() => {});
        }
    });

    it('REG-084: GET /addresses/?mine=true isola endereços do admin no checkout, POST ?include_delivery_fee=true retorna taxa e PUT /pedidos/:id atualiza delivery_address e frete ao trocar address_id', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
        const adminUser = await dataSource.Customer.create({
            name: `Admin Addr REG084 ${suffix}`,
            phone: `2799${String(suffix).slice(-7)}`,
            password: 'hash_not_used_in_jwt_test',
            cpf: null,
            address: null,
            role: 'admin',
        });
        const clientUser = await dataSource.Customer.create({
            name: `Cliente Addr REG084 ${suffix}`,
            phone: `2798${String(suffix).slice(-7)}`,
            password: 'hash_not_used_in_jwt_test',
            cpf: null,
            address: null,
            role: 'user',
        });
        const adminJwt = await generateToken({
            id: adminUser.id,
            cpf: adminUser.cpf,
            role: 'admin',
            name: adminUser.name,
        });

        const createdAddressIds = [];
        const createdOrderIds = [];
        try {
            await withEphemeralServer(async (url) => {
                // 1) Cria endereço para o cliente e outro para o admin via POST /addresses/?include_delivery_fee=true
                const clientAddrRes = await fetch(`${url}/addresses/?include_delivery_fee=true`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        customer_id: clientUser.id,
                        name: 'Casa Cliente',
                        CEP: '29055200',
                        estado: 'ES',
                        rua: 'Rua Aleixo Netto',
                        numero_casa: '100',
                        bairro: 'Praia do Canto',
                        cidade: 'Vitória',
                    }),
                });
                assert.equal(clientAddrRes.status, 201);
                const clientAddr = await clientAddrRes.json();
                createdAddressIds.push(clientAddr.id);
                assert.ok(clientAddr.delivery && typeof clientAddr.delivery.covered === 'boolean');

                const clientAddr2Res = await fetch(`${url}/addresses/?include_delivery_fee=true`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        customer_id: clientUser.id,
                        name: 'Trabalho Cliente',
                        CEP: '29060720',
                        estado: 'ES',
                        rua: 'Avenida Adalberto Simão Nader',
                        numero_casa: '500',
                        bairro: 'Jardim Camburi',
                        cidade: 'Vitória',
                    }),
                });
                assert.equal(clientAddr2Res.status, 201);
                const clientAddr2 = await clientAddr2Res.json();
                createdAddressIds.push(clientAddr2.id);

                const adminAddrRes = await fetch(`${url}/addresses/?include_delivery_fee=true`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        name: 'Casa Admin',
                        CEP: '29055200',
                        estado: 'ES',
                        rua: 'Rua Saturnino de Brito',
                        numero_casa: '77',
                        bairro: 'Praia do Canto',
                        cidade: 'Vitória',
                    }),
                });
                assert.equal(adminAddrRes.status, 201);
                const adminAddr = await adminAddrRes.json();
                createdAddressIds.push(adminAddr.id);
                assert.equal(Number(adminAddr.customer_id), Number(adminUser.id));

                // 2) GET /addresses/?mine=true&include_delivery_fee=true para admin retorna APENAS endereços do próprio admin
                const mineRes = await fetch(`${url}/addresses/?mine=true&include_delivery_fee=true`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(mineRes.status, 200);
                const mineList = await mineRes.json();
                assert.ok(Array.isArray(mineList));
                assert.equal(mineList.length, 1);
                assert.equal(Number(mineList[0].id), Number(adminAddr.id));
                assert.equal(Number(mineList[0].customer_id), Number(adminUser.id));

                // 3) Cria pedido PDV delivery no primeiro endereço e troca para o segundo via PUT /pedidos/:id
                const menuItem = await dataSource.Menu_item.findOne({ order: [['id', 'ASC']] });
                assert.ok(menuItem, 'Precisa haver ao menos 1 item de cardápio');
                const orderRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: clientUser.id,
                        order_type: 'delivery',
                        address_id: clientAddr.id,
                        paid: false,
                        skip_auto_print: true,
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    }),
                });
                assert.equal(orderRes.status, 201);
                const createdOrder = await orderRes.json();
                createdOrderIds.push(createdOrder.id);
                assert.ok(String(createdOrder.delivery_address || '').includes('Rua Aleixo Netto'));

                // Trocar para endereço de outro cliente (adminAddr) deve bloquear com 403
                const wrongOwnerPut = await fetch(`${url}/pedidos/${createdOrder.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        order_type: 'delivery',
                        address_id: adminAddr.id,
                        skip_auto_print: true,
                    }),
                });
                assert.equal(wrongOwnerPut.status, 403);

                // Trocar para o segundo endereço do mesmo cliente atualiza delivery_address e recalcula taxa/total
                const updatePut = await fetch(`${url}/pedidos/${createdOrder.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        order_type: 'delivery',
                        address_id: clientAddr2.id,
                        skip_auto_print: true,
                    }),
                });
                assert.equal(updatePut.status, 200);

                const reloadedOrder = await dataSource.Order.findByPk(createdOrder.id);
                assert.equal(Number(reloadedOrder.address_id), Number(clientAddr2.id));
                assert.ok(
                    String(reloadedOrder.delivery_address || '').includes('Jardim Camburi'),
                    `delivery_address deveria refletir o novo endereço, obtido: ${reloadedOrder.delivery_address}`
                );
                if (clientAddr2.delivery && clientAddr2.delivery.covered) {
                    assert.equal(Number(reloadedOrder.delivery_fee), Number(clientAddr2.delivery.fee));
                }
            });
        } finally {
            for (const oid of createdOrderIds) {
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            for (const aid of createdAddressIds) {
                await dataSource.Address.destroy({ where: { id: aid } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: clientUser.id } }).catch(() => {});
            await dataSource.Customer.destroy({ where: { id: adminUser.id } }).catch(() => {});
        }
    });

    it('REG-085: Dashboard filtra por intervalo start_date/end_date separando Combos vs Outros Itens e /store/highlights-config controla /menu/destaques ignorando Pendentes e outliers', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const storeSvc = new StoreSettingServices();
        const prevHighlightsConfig = await storeSvc.getHighlightsConfig();

        const hashedPw = await EncryptPassword('DashReg85!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG085 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(850),
            address: 'Rua Dash 85',
            phone: `27985${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const commonUser = await dataSource.Customer.create({
            name: `User REG085 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(851),
            address: 'Rua User 85',
            phone: `27986${String(Date.now()).slice(-6)}`,
            role: 'user',
        });
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin', name: adminUser.name });
        const userJwt = await generateToken({ id: commonUser.id, cpf: commonUser.cpf, role: 'user', name: commonUser.name });

        const createdMenuIds = [];
        const createdOrderIds = [];

        try {
            const comboPopular = await dataSource.Menu_item.create({
                name: `Combo Frequente REG085 ${uniqueSuffix}`,
                category: 'Combos Classic',
                ingredients: 'Salmão',
                price: 80.0,
                stock: 100,
            });
            const comboOutlier = await dataSource.Menu_item.create({
                name: `Combo Outlier REG085 ${uniqueSuffix}`,
                category: 'Combos Premium',
                ingredients: 'Salmão Especial',
                price: 90.0,
                stock: 100,
            });
            const comboPendingOnly = await dataSource.Menu_item.create({
                name: `Combo Pendente Pix REG085 ${uniqueSuffix}`,
                category: 'Combos Simples',
                ingredients: 'Hot',
                price: 55.0,
                stock: 100,
            });
            const bebidaTop = await dataSource.Menu_item.create({
                name: `Coca-Cola REG085 ${uniqueSuffix}`,
                category: 'Bebidas',
                ingredients: '350ml',
                price: 7.0,
                stock: 200,
            });
            createdMenuIds.push(comboPopular.id, comboOutlier.id, comboPendingOnly.id, bebidaTop.id);

            const mkOrder = async ({ dateIso, status, payment_method, origin, order_type, discount_amount, items }) => {
                const subtotal = items.reduce((acc, it) => acc + it.unit_price * it.quantity, 0);
                const total = Math.max(0.01, Number((subtotal - (discount_amount || 0)).toFixed(2)));
                const ord = await dataSource.Order.create({
                    customer_id: commonUser.id,
                    order_date: new Date(dateIso),
                    order_items_id: items[0].menu_item_id,
                    total_amount: total,
                    discount_amount: discount_amount || 0,
                    delivery_fee: 0,
                    status,
                    payment_method,
                    origin,
                    order_type,
                });
                createdOrderIds.push(ord.id);
                for (const it of items) {
                    await dataSource.Order_item.create({
                        order_id: ord.id,
                        menu_item_id: it.menu_item_id,
                        quantity: it.quantity,
                        unit_price: it.unit_price,
                        subtotal: Number((it.unit_price * it.quantity).toFixed(2)),
                    });
                }
                return ord;
            };

            // 6 pedidos distintos confirmados de 1 unidade do comboPopular entre 05/12/2026 e 12/12/2026
            const dates = [
                '2026-12-05T19:00:00.000-03:00',
                '2026-12-06T19:30:00.000-03:00',
                '2026-12-08T20:00:00.000-03:00',
                '2026-12-09T20:15:00.000-03:00',
                '2026-12-10T21:00:00.000-03:00',
                '2026-12-12T21:30:00.000-03:00',
            ];
            for (const dIso of dates) {
                await mkOrder({
                    dateIso: dIso,
                    status: 'Entregue',
                    payment_method: 'Pix',
                    origin: 'site',
                    order_type: 'delivery',
                    discount_amount: 5,
                    items: [
                        { menu_item_id: comboPopular.id, quantity: 1, unit_price: 80.0 },
                        { menu_item_id: bebidaTop.id, quantity: 3, unit_price: 7.0 },
                    ],
                });
            }

            // 1 pedido isolado atípico de 20 unidades do comboOutlier em 11/12/2026
            await mkOrder({
                dateIso: '2026-12-11T19:00:00.000-03:00',
                status: 'Confirmado',
                payment_method: 'Cartão Crédito',
                origin: 'pdv',
                order_type: 'pickup',
                discount_amount: 0,
                items: [{ menu_item_id: comboOutlier.id, quantity: 20, unit_price: 90.0 }],
            });

            // 5 pedidos Pendentes (Pix não pago!) do comboPendingOnly — não devem pontuar nem subir nos Destaques
            for (let i = 0; i < 5; i += 1) {
                await mkOrder({
                    dateIso: '2026-12-12T18:00:00.000-03:00',
                    status: 'Pendente',
                    payment_method: 'Pix',
                    origin: 'site',
                    order_type: 'delivery',
                    discount_amount: 0,
                    items: [{ menu_item_id: comboPendingOnly.id, quantity: 2, unit_price: 55.0 }],
                });
            }

            await withEphemeralServer(async (url) => {
                // 1) Intervalo invertido -> 400
                const badRange = await fetch(`${url}/pedidos/dashboard?start_date=2026-12-31&end_date=2026-12-04`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(badRange.status, 400);

                // 2) Intervalo 2026-12-04..2026-12-31 no Dashboard
                const dashRes = await fetch(`${url}/pedidos/dashboard?start_date=2026-12-04&end_date=2026-12-31`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(dashRes.status, 200);
                const dash = await dashRes.json();

                assert.equal(dash.period.filter, 'custom');
                assert.equal(dash.period.start_date_brt, '2026-12-04');
                assert.equal(dash.period.end_date_brt, '2026-12-31');
                assert.equal(dash.period.days_count, 28);
                assert.ok(dash.period.confirmed_orders >= 7);
                assert.ok(dash.period.total_discounts >= 30);
                assert.ok(dash.order_types && dash.order_types.delivery && dash.order_types.pickup);
                assert.ok(Array.isArray(dash.daily_sales) && dash.daily_sales.length >= 6);

                // popular_combos contém apenas combos (NUNCA Bebidas!)
                assert.equal(
                    dash.popular_combos.some((c) => Number(c.menu_item_id) === bebidaTop.id),
                    false,
                    'Bebida não pode aparecer em popular_combos do Dashboard'
                );
                assert.equal(
                    dash.popular_items.some((c) => Number(c.menu_item_id) === bebidaTop.id),
                    true,
                    'Bebida deve aparecer em popular_items para visualização de Todos os Itens'
                );

                // Score balanceado: comboPopular (6 pedidos distintos) lidera sobre comboOutlier (1 pedido de 20 un.)
                const idxPop = dash.popular_combos.findIndex((c) => Number(c.menu_item_id) === comboPopular.id);
                const idxOut = dash.popular_combos.findIndex((c) => Number(c.menu_item_id) === comboOutlier.id);
                const entryPend = dash.popular_combos.find((c) => Number(c.menu_item_id) === comboPendingOnly.id);
                assert.ok(idxPop >= 0 && idxOut >= 0 && idxPop < idxOut, 'Combo com 6 pedidos distintos deve superar 1 outlier de 20 un.');
                if (entryPend) {
                    assert.equal(entryPend.popularity_score, 0, 'Combo apenas com pedidos Pendentes deve ter score 0');
                }

                // 3) RBAC em /store/highlights-config
                assert.equal((await fetch(`${url}/store/highlights-config`)).status, 401);
                assert.equal(
                    (await fetch(`${url}/store/highlights-config`, { headers: { authorization: `Bearer ${userJwt}` } })).status,
                    403
                );

                // 4) Salva base personalizada (04/12/2026..31/12/2026, Top 6) via PUT /store/highlights-config
                const putCfg = await fetch(`${url}/store/highlights-config`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        mode: 'custom',
                        start_date: '2026-12-04',
                        end_date: '2026-12-31',
                        limit: 6,
                    }),
                });
                assert.equal(putCfg.status, 200);
                const cfgPayload = await putCfg.json();
                assert.equal(cfgPayload.config.mode, 'custom');
                assert.equal(cfgPayload.config.limit, 6);
                assert.equal(cfgPayload.apply_recency_bonus, false);
                assert.ok(Array.isArray(cfgPayload.preview) && cfgPayload.preview.length <= 6);

                // 5) GET /menu/destaques (sem ?limit=) respeita o limite salvo (6), ignora Pendentes e mantém comboPopular à frente de comboOutlier
                const destRes = await fetch(`${url}/menu/destaques`);
                assert.equal(destRes.status, 200);
                const destaques = await destRes.json();
                assert.ok(Array.isArray(destaques) && destaques.length > 0 && destaques.length <= 6);

                const destIdxPop = destaques.findIndex((d) => Number(d.id) === comboPopular.id);
                const destIdxOut = destaques.findIndex((d) => Number(d.id) === comboOutlier.id);
                const destEntryPend = destaques.find((d) => Number(d.id) === comboPendingOnly.id);
                assert.ok(destIdxPop >= 0 && destIdxOut >= 0 && destIdxPop < destIdxOut);
                if (destEntryPend) {
                    assert.equal(destEntryPend.popularity_score, 0, 'Pendente Pix nunca deve gerar pontuação em /menu/destaques');
                }
            });
        } finally {
            await storeSvc.updateHighlightsConfig(prevHighlightsConfig).catch(() => {});
            for (const oid of createdOrderIds) {
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: [adminUser.id, commonUser.id] } }).catch(() => {});
        }
    });

    it('REG-086: Caddyfile opera em modo dual (React SPA em /dist ou raiz + fallback legado /html) mantendo @blocked 404, @allowed e @revalidate', () => {
        const caddyfile = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8');

        const blockedMatch = caddyfile.match(/@blocked\s*\{[\s\S]*?\}/);
        assert.ok(blockedMatch, 'Caddyfile deve definir @blocked');
        assert.ok(blockedMatch[0].includes('/src/*'), '@blocked deve bloquear /src/* para não expor código-fonte React');
        assert.ok(blockedMatch[0].includes('/tests/*'), '@blocked deve bloquear /tests/*');
        assert.ok(blockedMatch[0].includes('/deploy/*'), '@blocked deve bloquear /deploy/*');
        assert.ok(blockedMatch[0].includes('/node_modules/*'), '@blocked deve bloquear /node_modules/*');
        assert.ok(blockedMatch[0].includes('*.sql'), '@blocked deve bloquear *.sql');
        assert.ok(caddyfile.includes('respond @blocked 404'));

        const revalMatch = caddyfile.match(/@revalidate\s*\{[\s\S]*?\}/);
        assert.ok(revalMatch, 'Caddyfile deve definir @revalidate');
        assert.ok(revalMatch[0].includes('/index.html'), '@revalidate deve incluir /index.html');
        assert.ok(revalMatch[0].includes('/dist/index.html'), '@revalidate deve incluir /dist/index.html');
        assert.ok(revalMatch[0].includes('/html/*'), '@revalidate deve preservar /html/*');
        assert.ok(revalMatch[0].includes('/css/*'), '@revalidate deve preservar /css/*');
        assert.ok(revalMatch[0].includes('/js/*'), '@revalidate deve preservar /js/*');
        assert.ok(revalMatch[0].includes('/app.js'), '@revalidate deve preservar /app.js');
        assert.ok(caddyfile.includes('header @revalidate Cache-Control "no-cache"'));

        assert.ok(caddyfile.includes('/assets/*'), 'Caddyfile deve configurar cache imutável para /assets/*');
        assert.ok(caddyfile.includes('immutable'), 'Bundles com hash em /assets/* devem usar Cache-Control immutable');

        const reactDistMatcher = caddyfile.match(/@react_dist\s*\{[\s\S]*?\}/);
        assert.ok(reactDistMatcher && reactDistMatcher[0].includes('file /dist/index.html'), 'Deve autodetectar /dist/index.html');
        assert.match(caddyfile, /handle\s+@react_dist\s*\{[\s\S]*?root\s+\*\s+\/srv\/frontend\/dist[\s\S]*?try_files\s+\{path\}\s+\/index\.html[\s\S]*?file_server/);

        const reactRootMatcher = caddyfile.match(/@react_root\s*\{[\s\S]*?\}/);
        assert.ok(reactRootMatcher && reactRootMatcher[0].includes('file /index.html'), 'Deve autodetectar /index.html na raiz');
        assert.match(caddyfile, /handle\s+@react_root\s*\{[\s\S]*?try_files\s+\{path\}\s+\/index\.html[\s\S]*?file_server/);

        const allowedMatch = caddyfile.match(/@allowed\s*\{[\s\S]*?\}/);
        assert.ok(allowedMatch && allowedMatch[0].includes('/favicon.ico') && allowedMatch[0].includes('/html/*'));

        // Bloqueio @blocked precisa vir antes do modo React e o redirect legado deve ficar dentro do fallback handle
        const posBlocked = caddyfile.indexOf('respond @blocked 404');
        const posReactDist = caddyfile.indexOf('handle @react_dist');
        const posLegacyHandle = caddyfile.indexOf('handle {', posReactDist);
        const posRedirLegacy = caddyfile.indexOf('redir / /html/index.html 302');
        assert.ok(posBlocked > 0 && posBlocked < posReactDist, 'respond @blocked 404 deve vir antes do handle @react_dist');
        assert.ok(posLegacyHandle > posReactDist, 'Bloco legado deve ficar em um handle fallback após os modos React');
        assert.ok(posRedirLegacy > posLegacyHandle, 'redir / /html/index.html 302 deve ficar dentro do handle fallback para não atropelar o SPA React');
    });

    it('REG-087: GET /pedidos/stream entrega eventos SSE reais em tempo real para criação/edição de pedidos, mesa QR, caixa e status da loja', async () => {
        const http = require('node:http');
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const { pdvEventBus } = require('../src/cfg/pdvEventBus.js');
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const storeSvc = new StoreSettingServices();
        const prevStoreStatus = await storeSvc.getStoreStatus();
        const createdOrderIds = [];
        const createdMenuIds = [];
        const createdCustomerIds = [];
        let createdCashId = null;

        const adminCpf = buildValidCpf(8701);
        const cliCpf = buildValidCpf(8702);
        const hashedPw = await EncryptPassword('SenhaReg087!');
        const phoneSuffix = String(Date.now()).slice(-6);
        const adminUser = await dataSource.Customer.create({
            name: 'Admin Reg087 SSE',
            password: hashedPw,
            cpf: adminCpf,
            address: 'Rua SSE 87',
            phone: `27987${phoneSuffix}`,
            role: 'admin',
        });
        const cliUser = await dataSource.Customer.create({
            name: 'Cliente Reg087 SSE',
            password: hashedPw,
            cpf: cliCpf,
            address: 'Rua Cliente SSE 87',
            phone: null,
            role: 'user',
        });
        createdCustomerIds.push(adminUser.id, cliUser.id);

        const itemMenu = await dataSource.Menu_item.create({
            name: `Combo Reg087 SSE ${phoneSuffix}`,
            price: 38.0,
            category: 'Combos Classic',
            ingredients: 'Salmão fresco',
            stock: 20,
        });
        createdMenuIds.push(itemMenu.id);

        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminCpf, role: 'admin', name: adminUser.name });
        const cliJwt = await generateToken({ id: cliUser.id, cpf: cliCpf, role: 'user', name: cliUser.name });

        try {
            await storeSvc.updateStoreStatus({ is_open: true });
            await withEphemeralServer(async (url) => {
                const received = [];
                let sseReq;
                let sseRes;
                await new Promise((resolve, reject) => {
                    sseReq = http.request(
                        new URL(`${url}/pedidos/stream`),
                        { method: 'GET', headers: { Authorization: `Bearer ${adminJwt}` } },
                        (res) => {
                            sseRes = res;
                            assert.equal(res.statusCode, 200);
                            let buf = '';
                            res.setEncoding('utf8');
                            res.on('data', (chunk) => {
                                buf += chunk.replace(/\r\n/g, '\n');
                                let idx = buf.indexOf('\n\n');
                                while (idx !== -1) {
                                    const block = buf.slice(0, idx);
                                    buf = buf.slice(idx + 2);
                                    if (!block.startsWith(':') && block.trim()) {
                                        let ev = 'message';
                                        let dt = '';
                                        for (const ln of block.split('\n')) {
                                            if (ln.startsWith('event:')) ev = ln.slice(6).trim();
                                            if (ln.startsWith('data:')) dt += ln.slice(5).trim();
                                        }
                                        if (dt) {
                                            try {
                                                received.push({ event: ev, data: JSON.parse(dt) });
                                            } catch (_e) {
                                                received.push({ event: ev, data: dt });
                                            }
                                        }
                                    }
                                    idx = buf.indexOf('\n\n');
                                }
                                if (received.some((r) => r.event === 'connected')) {
                                    resolve();
                                }
                            });
                        }
                    );
                    sseReq.on('error', reject);
                    sseReq.end();
                });

                try {
                    const createRes = await fetch(`${url}/pedidos/`, {
                        method: 'POST',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${cliJwt}` },
                        body: JSON.stringify({
                            order_type: 'pickup',
                            payment_method: 'Pix',
                            order_items: [{ menu_item_id: itemMenu.id, quantity: 1 }],
                        }),
                    });
                    assert.equal(createRes.status, 201);
                    const createdOrder = await createRes.json();
                    createdOrderIds.push(createdOrder.id);

                    const putRes = await fetch(`${url}/pedidos/${createdOrder.id}`, {
                        method: 'PUT',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({ status: 'Em preparo' }),
                    });
                    assert.equal(putRes.status, 200);

                    const storeRes = await fetch(`${url}/store/status`, {
                        method: 'PUT',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({ is_open: true }),
                    });
                    assert.equal(storeRes.status, 200);

                    await new Promise((r) => setTimeout(r, 120));
                    assert.ok(received.some((e) => e.event === 'order.created' && Number(e.data.orderId) === Number(createdOrder.id)));
                    assert.ok(received.some((e) => e.event === 'order.updated' && Number(e.data.orderId) === Number(createdOrder.id)));
                    assert.ok(received.some((e) => e.event === 'store.status' && e.data.is_open === true));
                } finally {
                    pdvEventBus.closeAll();
                    if (sseReq) sseReq.destroy();
                    if (sseRes) sseRes.destroy();
                }
            });
        } finally {
            await storeSvc
                .updateStoreStatus({
                    is_open: Boolean(prevStoreStatus && prevStoreStatus.is_open),
                    closed_message: prevStoreStatus ? prevStoreStatus.closed_message : undefined,
                })
                .catch(() => {});
            for (const oid of createdOrderIds) {
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdCashId) {
                await dataSource.Cash_movement.destroy({ where: { cash_register_id: createdCashId } }).catch(() => {});
                await dataSource.Cash_register.destroy({ where: { id: createdCashId } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-089: POST /pedidos/mesa/:number/transferir exige admin, valida mesa destino/conflito 409 sem merge e transfere/junta pedidos atomicamente', async () => {
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const storeSvc = new StoreSettingServices();
        const prevTables = await storeSvc.getTablesConfig();
        const createdOrderIds = [];
        const createdMenuIds = [];
        const createdCustomerIds = [];

        const adminCpf = buildValidCpf(8901);
        const cliCpf = buildValidCpf(8902);
        const hashedPw = await EncryptPassword('SenhaReg089!');
        const suf = String(Date.now()).slice(-6);
        const adminUser = await dataSource.Customer.create({
            name: 'Admin Reg089 Mesa',
            password: hashedPw,
            cpf: adminCpf,
            address: 'Rua Reg089',
            phone: `27989${suf}`,
            role: 'admin',
        });
        const cliUser = await dataSource.Customer.create({
            name: 'Cliente Reg089 Mesa',
            password: hashedPw,
            cpf: cliCpf,
            address: 'Rua Cli089',
            phone: null,
            role: 'user',
        });
        createdCustomerIds.push(adminUser.id, cliUser.id);
        const item = await dataSource.Menu_item.create({
            name: `Combo Reg089 ${suf}`,
            price: 40.0,
            category: 'Combos Classic',
            ingredients: 'Salmão',
            stock: 20,
        });
        createdMenuIds.push(item.id);
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminCpf, role: 'admin', name: adminUser.name });
        const cliJwt = await generateToken({ id: cliUser.id, cpf: cliCpf, role: 'user', name: cliUser.name });

        try {
            await storeSvc.updateTablesConfig({ table_count: 10 });
            const existingOpen = await dataSource.Order.findAll({
                where: { order_type: 'dine_in', table_number: ['2', '4', '5'], paid: false },
                attributes: ['id'],
            });
            for (const oldOrd of existingOpen) {
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oldOrd.id } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oldOrd.id } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oldOrd.id } }).catch(() => {});
            }

            await withEphemeralServer(async (url) => {
                // Criar 2 pedidos abertos na Mesa 2 e 1 pedido aberto na Mesa 5
                for (const tbl of ['2', '2', '5']) {
                    const r = await fetch(`${url}/pedidos/`, {
                        method: 'POST',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({
                            origin: 'pdv',
                            customer_id: cliUser.id,
                            order_type: 'dine_in',
                            table_number: tbl,
                            paid: false,
                            skip_auto_print: true,
                            order_items: [{ menu_item_id: item.id, quantity: 1 }],
                        }),
                    });
                    assert.equal(r.status, 201);
                    const created = await r.json();
                    createdOrderIds.push(created.id);
                }

                // Sem token -> 401
                const unauth = await fetch(`${url}/pedidos/mesa/2/transferir`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ target_table_number: 4 }),
                });
                assert.equal(unauth.status, 401);

                // Cliente comum -> 403
                const forb = await fetch(`${url}/pedidos/mesa/2/transferir`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${cliJwt}` },
                    body: JSON.stringify({ target_table_number: 4 }),
                });
                assert.equal(forb.status, 403);

                // Mesma mesa -> 400
                const same = await fetch(`${url}/pedidos/mesa/2/transferir`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ target_table_number: 2 }),
                });
                assert.equal(same.status, 400);

                // Mesa fora do limite -> 400
                const out = await fetch(`${url}/pedidos/mesa/2/transferir`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ target_table_number: 99 }),
                });
                assert.equal(out.status, 400);

                // Destino ocupado sem merge -> 409
                const conflict = await fetch(`${url}/pedidos/mesa/2/transferir`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ target_table_number: 5, merge: false }),
                });
                assert.equal(conflict.status, 409);

                // Transferência para mesa livre 4 -> 200
                const moved = await fetch(`${url}/pedidos/mesa/2/transferir`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ target_table_number: 4, merge: false }),
                });
                assert.equal(moved.status, 200);
                const movedBody = await moved.json();
                assert.equal(movedBody.transferred_count, 2);
                assert.equal(movedBody.merged, false);

                // Mesa 2 agora vazia -> 404
                const empty = await fetch(`${url}/pedidos/mesa/2/transferir`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ target_table_number: 4 }),
                });
                assert.equal(empty.status, 404);

                // Junção da mesa 4 na mesa 5 ocupada (merge: true) -> 200
                const merged = await fetch(`${url}/pedidos/mesa/4/transferir`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ target_table_number: 5, merge: true }),
                });
                assert.equal(merged.status, 200);
                const mergedBody = await merged.json();
                assert.equal(mergedBody.merged, true);
                assert.equal(mergedBody.transferred_count, 2);

                const openMesa5 = await dataSource.Order.findAll({
                    where: { id: createdOrderIds, table_number: '5' },
                });
                assert.equal(openMesa5.length, 3);
            });
        } finally {
            await storeSvc.updateTablesConfig({ table_count: Number(prevTables.table_count || 10) }).catch(() => {});
            for (const oid of createdOrderIds) {
                await dataSource.Order_dispatch_lock.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {});
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-090: POST /cash-register/close valida counted_cash opcional, calcula conferência no servidor e mantém {} retrocompatível', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const createdCashIds = [];
        const createdCustomerIds = [];
        const adminCpf = buildValidCpf(9001);
        const hashedPw = await EncryptPassword('SenhaReg090!');
        const suf = String(Date.now()).slice(-6);
        const adminUser = await dataSource.Customer.create({
            name: 'Admin Reg090 Caixa',
            password: hashedPw,
            cpf: adminCpf,
            address: 'Rua Reg090',
            phone: `27990${suf}`,
            role: 'admin',
        });
        createdCustomerIds.push(adminUser.id);
        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminCpf, role: 'admin', name: adminUser.name });

        const prevOpen = await dataSource.Cash_register.findOne({ where: { status: 'open' } });
        if (prevOpen) {
            await prevOpen.update({ status: 'closed', closed_at: new Date() });
        }

        try {
            await withEphemeralServer(async (url) => {
                // 1) Abre caixa com R$ 100 + suprimento R$ 80 -> esperado Dinheiro = R$ 180
                const open1 = await fetch(`${url}/cash-register/open`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ initial_balance: 100 }),
                });
                assert.equal(open1.status, 201);
                const open1Body = await open1.json();
                createdCashIds.push(open1Body.cashRegister.id);

                const mov1 = await fetch(`${url}/cash-register/movements`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ direction: 'in', amount: 80, description: 'Reforço troco', payment_method: 'Dinheiro' }),
                });
                assert.equal(mov1.status, 201);

                // Negativo -> 400
                const badClose = await fetch(`${url}/cash-register/close`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ counted_cash: -5 }),
                });
                assert.equal(badClose.status, 400);

                // Fecha com falta (-4.50)
                const close1 = await fetch(`${url}/cash-register/close`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ counted_cash: 175.5, notes: 'Turno noite' }),
                });
                assert.equal(close1.status, 200);
                const close1Body = await close1.json();
                assert.deepEqual(close1Body.conference, {
                    expected_cash: 180,
                    counted_cash: 175.5,
                    cash_difference: -4.5,
                    status: 'shortage',
                });
                assert.ok(String(close1Body.cashRegister.notes || '').includes('Turno noite'));
                assert.ok(String(close1Body.cashRegister.notes || '').includes('Conferência:'));

                // 2) Legado com {} continua funcionando com conference: null
                const open2 = await fetch(`${url}/cash-register/open`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ initial_balance: 50 }),
                });
                assert.equal(open2.status, 201);
                const open2Body = await open2.json();
                createdCashIds.push(open2Body.cashRegister.id);

                const close2 = await fetch(`${url}/cash-register/close`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({}),
                });
                assert.equal(close2.status, 200);
                const close2Body = await close2.json();
                assert.equal(close2Body.conference, null);
            });
        } finally {
            for (const cid of createdCashIds) {
                await dataSource.Cash_movement.destroy({ where: { cash_register_id: cid } }).catch(() => {});
                await dataSource.Cash_register.destroy({ where: { id: cid } }).catch(() => {});
            }
            if (prevOpen) {
                await prevOpen.update({ status: 'open', closed_at: null }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-093: pausa direta de peça unitária oculta em /units, pausa combos vinculados em cascata preservando stock, bloqueia pedidos e só restaura quando todas as peças voltam; complemento pausado mantém troca flexível', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const createdCustomerIds = [];
        const createdUnitIds = [];
        const createdMenuIds = [];
        const createdOrderIds = [];
        const origCreamActive = [];
        let creamOption = null;
        let sashimiBlack = null;
        let joyCream = null;
        let comboBlack = null;
        let comboMix = null;

        try {
            const adminUser = await dataSource.Customer.create({
                name: 'Admin REG093',
                password: 'hashed-password-test',
                cpf: '88122334455',
                phone: '27988110093',
                address: 'Rua Teste, 93',
                role: 'admin',
            });
            const buyer = await dataSource.Customer.create({
                name: 'Cliente REG093',
                password: 'hashed-password-test',
                cpf: '88122334456',
                phone: '27988110094',
                address: 'Rua Teste, 94',
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, buyer.id);

            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });
            const buyerJwt = await generateToken({ id: buyer.id, cpf: buyer.cpf, role: 'user' });

            sashimiBlack = await dataSource.Unit.findOne({ where: { name: 'Sashimi Salmão Black' } });
            joyCream = await dataSource.Unit.findOne({ where: { name: 'Joy Cream Cheese' } });
            comboBlack = await dataSource.Menu_item.findOne({ where: { name: 'Combo Shima Black (40 peças)' } });
            comboMix = await dataSource.Menu_item.findOne({ where: { name: 'Combo Shima Mix (20 peças)' } });
            creamOption = await dataSource.Catalog_option.findOne({
                where: { type: 'piece_complement', name: 'Cream cheese' },
            });
            assert.ok(sashimiBlack && joyCream && comboBlack && comboMix, 'Combos e peças oficiais devem existir');
            const origStockBlack = Number(comboBlack.stock);
            if (creamOption) origCreamActive.push(Boolean(creamOption.is_active));

            await withEphemeralServer(async (url) => {
                // 1) Pausar Sashimi Salmão Black -> oculta em /units, visível com ?include_paused=true, pausa Combo Shima Black
                const pauseBlackRes = await fetch(`${url}/units/${sashimiBlack.id}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: false }),
                });
                assert.equal(pauseBlackRes.status, 200);
                const pauseBlackBody = await pauseBlackRes.json();
                assert.equal(pauseBlackBody.unit.is_active, false);
                assert.ok(pauseBlackBody.affected_combos.some((c) => Number(c.id) === Number(comboBlack.id)));

                const pubUnitsRes = await fetch(`${url}/units/`);
                const pubUnits = await pubUnitsRes.json();
                assert.equal(pubUnits.some((u) => Number(u.id) === Number(sashimiBlack.id)), false);

                const admUnitsRes = await fetch(`${url}/units/?include_paused=true`);
                const admUnits = await admUnitsRes.json();
                const pausedSashimi = admUnits.find((u) => Number(u.id) === Number(sashimiBlack.id));
                assert.equal(pausedSashimi.is_active, false);
                assert.equal(pausedSashimi.is_paused, true);

                const blackMenuRes = await fetch(`${url}/menu/${comboBlack.id}`);
                const blackMenu = await blackMenuRes.json();
                assert.equal(blackMenu.is_paused_by_unit, true);
                assert.equal(blackMenu.is_available, false);
                assert.equal(Number(blackMenu.stock), origStockBlack, 'Estoque original do combo deve ser preservado');
                assert.ok(blackMenu.paused_unit_names.includes('Sashimi Salmão Black'));

                // Bloqueia pedido direto da peça pausada e do combo pausado
                const orderUnitRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${buyerJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        unit_items: [{ unit_id: sashimiBlack.id, quantity: 2 }],
                    }),
                });
                assert.equal(orderUnitRes.status, 400);

                const orderComboRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${buyerJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        order_items: [{ menu_item_id: comboBlack.id, quantity: 1 }],
                    }),
                });
                assert.equal(orderComboRes.status, 400);

                // Destaques excluem combo pausado por peça
                const highlightsRes = await fetch(`${url}/menu/destaques?limit=20`);
                const highlights = await highlightsRes.json();
                assert.equal(highlights.some((h) => Number(h.id) === Number(comboBlack.id)), false);

                // 2) Pausar também Joy Cream Cheese -> Combo Mix também pausa; reativar só Sashimi Black mantém Combo Black pausado
                const pauseJoyRes = await fetch(`${url}/menu/pecas/${joyCream.id}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: false }),
                });
                assert.equal(pauseJoyRes.status, 200);

                const mixPaused = await (await fetch(`${url}/menu/${comboMix.id}`)).json();
                assert.equal(mixPaused.is_paused_by_unit, true);

                await fetch(`${url}/units/${sashimiBlack.id}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: true }),
                });
                const blackStillPaused = await (await fetch(`${url}/menu/${comboBlack.id}`)).json();
                assert.equal(blackStillPaused.is_paused_by_unit, true, 'Combo Black deve seguir pausado enquanto Joy Cream Cheese estiver pausada');
                assert.deepEqual(blackStillPaused.paused_unit_names, ['Joy Cream Cheese']);

                // Reativar Joy Cream Cheese -> todos voltam disponíveis com estoque intacto
                await fetch(`${url}/units/${joyCream.id}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: true }),
                });
                const blackRestored = await (await fetch(`${url}/menu/${comboBlack.id}`)).json();
                assert.equal(blackRestored.is_paused_by_unit, false);
                assert.equal(blackRestored.is_available, true);
                assert.equal(Number(blackRestored.stock), origStockBlack);

                // 3) Pausar complemento "Cream cheese" pausa a peça por opção, MAS não pausa os combos (Q5)
                if (creamOption) {
                    const toggleOptRes = await fetch(`${url}/catalog-options/${creamOption.id}/toggle`, {
                        method: 'PATCH',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({ is_active: false }),
                    });
                    assert.equal(toggleOptRes.status, 200);
                    const joyByOpt = await (await fetch(`${url}/units/${joyCream.id}`)).json();
                    assert.equal(joyByOpt.is_paused_by_option, true);
                    assert.equal(joyByOpt.is_active, true);
                    const mixAfterOpt = await (await fetch(`${url}/menu/${comboMix.id}`)).json();
                    assert.equal(mixAfterOpt.is_paused_by_unit, false, 'Pausar complemento não deve pausar combo personalizável');

                    await fetch(`${url}/catalog-options/${creamOption.id}/toggle`, {
                        method: 'PATCH',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({ is_active: origCreamActive[0] }),
                    });
                }

                // 4) Editar vínculos de combo via PUT /menu/:id/units
                const tempUnit = await dataSource.Unit.create({
                    category: 'Teste',
                    name: 'Peça Temp REG093',
                    price: 5.0,
                    is_active: true,
                });
                const tempCombo = await dataSource.Menu_item.create({
                    name: 'Combo Temp REG093',
                    category: 'Combos Simples',
                    ingredients: 'Teste vínculo manual',
                    price: 40.0,
                    description: 'Teste',
                    quantity: 10,
                    stock: 5,
                });
                createdUnitIds.push(tempUnit.id);
                createdMenuIds.push(tempCombo.id);

                const linkRes = await fetch(`${url}/menu/${tempCombo.id}/units`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ unit_ids: [tempUnit.id] }),
                });
                assert.equal(linkRes.status, 200);
                const linkedBody = await linkRes.json();
                assert.deepEqual(linkedBody.linked_unit_ids, [tempUnit.id]);

                await fetch(`${url}/units/${tempUnit.id}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: false }),
                });
                const tempComboAfter = await (await fetch(`${url}/menu/${tempCombo.id}`)).json();
                assert.equal(tempComboAfter.is_paused_by_unit, true);
            });
        } finally {
            if (sashimiBlack) await sashimiBlack.update({ is_active: true }).catch(() => {});
            if (joyCream) await joyCream.update({ is_active: true }).catch(() => {});
            if (creamOption && origCreamActive.length > 0) {
                await creamOption.update({ is_active: origCreamActive[0] }).catch(() => {});
            }
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdMenuIds.length > 0) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuIds } }).catch(() => {});
            }
            if (createdUnitIds.length > 0) {
                await dataSource.Unit.destroy({ where: { id: createdUnitIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-094: CRUD de motoboys, motoboy padrão único, vínculo em orders, recálculo de taxas/totais no banco, Dashboard Taxas do Motoboy e exclusão segura ON DELETE SET NULL', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const createdCustomerIds = [];
        const createdAddrIds = [];
        const createdOrderIds = [];
        const createdCourierIds = [];
        const prevDefaultCouriers = [];

        try {
            const existingDefaults = await dataSource.Courier.findAll({ where: { is_default: true } });
            for (const ec of existingDefaults) {
                prevDefaultCouriers.push(ec.id);
                await ec.update({ is_default: false });
            }

            const adminUser = await dataSource.Customer.create({
                name: 'Admin REG094',
                password: 'hashed-password-test',
                cpf: '88122334477',
                phone: '27988110095',
                address: 'Rua Teste, 95',
                role: 'admin',
            });
            const buyer = await dataSource.Customer.create({
                name: 'Cliente REG094',
                password: 'hashed-password-test',
                cpf: '88122334478',
                phone: '27988110096',
                address: 'Rua Teste, 96',
                role: 'user',
            });
            createdCustomerIds.push(adminUser.id, buyer.id);

            const addr = await dataSource.Address.create({
                customer_id: buyer.id,
                name: 'Casa',
                CEP: '29055010',
                estado: 'ES',
                rua: 'Rua João da Cruz',
                numero_casa: '100',
                bairro: 'Praia do Canto',
                cidade: 'Vitória',
            });
            createdAddrIds.push(addr.id);

            const menuItem = await dataSource.Menu_item.findOne({ order: [['id', 'ASC']] });
            assert.ok(menuItem, 'Deve existir ao menos 1 item no cardápio');

            const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });
            const buyerJwt = await generateToken({ id: buyer.id, cpf: buyer.cpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // 1) RBAC: não-admin e anônimo bloqueados em /couriers
                assert.equal((await fetch(`${url}/couriers/`)).status, 401);
                assert.equal(
                    (await fetch(`${url}/couriers/`, { headers: { authorization: `Bearer ${buyerJwt}` } })).status,
                    403
                );

                // 2) Criar 2 motoboys e testar unicidade de padrão + bloqueio de inativo como padrão
                const c1Res = await fetch(`${url}/couriers/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ name: 'Carlos Moto', phone: '27999001122', is_default: true }),
                });
                assert.equal(c1Res.status, 201);
                const c1 = await c1Res.json();
                createdCourierIds.push(c1.id);
                assert.equal(c1.is_default, true);

                const c2Res = await fetch(`${url}/couriers/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ name: 'Lucas Entrega', is_active: true }),
                });
                assert.equal(c2Res.status, 201);
                const c2 = await c2Res.json();
                createdCourierIds.push(c2.id);

                // Desativar c2 e tentar marcar como padrão -> 400
                await fetch(`${url}/couriers/${c2.id}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: false }),
                });
                const badDefaultRes = await fetch(`${url}/couriers/${c2.id}/default`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_default: true }),
                });
                assert.equal(badDefaultRes.status, 400);

                // Reativar c2
                await fetch(`${url}/couriers/${c2.id}/toggle`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_active: true }),
                });

                // 3) Pedido delivery confirmado sem courier_id -> auto-atribui motoboy padrão (Carlos Moto)
                const pedConfRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${buyerJwt}` },
                    body: JSON.stringify({
                        order_type: 'delivery',
                        address_id: addr.id,
                        payment_method: 'Dinheiro',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    }),
                });
                assert.equal(pedConfRes.status, 201);
                const pedConf = await pedConfRes.json();
                createdOrderIds.push(pedConf.id);
                assert.equal(Number(pedConf.courier_id), Number(c1.id));
                assert.equal(pedConf.courier_name, 'Carlos Moto');
                const fee1 = Number(pedConf.delivery_fee || 0);
                assert.ok(fee1 > 0, 'Pedido em Praia do Canto deve possuir taxa de entrega > 0');

                // Pedido Pendente (Pix) -> NÃO entra nos totais ainda
                const pedPixRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${buyerJwt}` },
                    body: JSON.stringify({
                        order_type: 'delivery',
                        address_id: addr.id,
                        payment_method: 'Pix',
                        order_items: [{ menu_item_id: menuItem.id, quantity: 1 }],
                    }),
                });
                assert.equal(pedPixRes.status, 201);
                const pedPix = await pedPixRes.json();
                createdOrderIds.push(pedPix.id);

                let c1Detail = await (
                    await fetch(`${url}/couriers/${c1.id}`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                assert.equal(c1Detail.total_deliveries, 1);
                assert.equal(c1Detail.total_fees_count, 1);
                assert.equal(Number(c1Detail.total_received_amount), fee1);

                // Confirmar o Pix -> agora soma nos totais gravados no banco (2 entregas)
                const confirmPixRes = await fetch(`${url}/pedidos/${pedPix.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Confirmado' }),
                });
                assert.equal(confirmPixRes.status, 200);

                c1Detail = await (
                    await fetch(`${url}/couriers/${c1.id}`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                assert.equal(c1Detail.total_deliveries, 2);
                assert.equal(c1Detail.total_fees_count, 2);
                assert.equal(Number(c1Detail.total_received_amount), Number((fee1 * 2).toFixed(2)));
                assert.ok(Array.isArray(c1Detail.deliveries) && c1Detail.deliveries.length === 2);

                // 4) Trocar motoboy do pedido 2 para c2 -> recalcula ambos
                const reassignRes = await fetch(`${url}/pedidos/${pedPix.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ courier_id: c2.id }),
                });
                assert.equal(reassignRes.status, 200);

                const c1After = await (
                    await fetch(`${url}/couriers/${c1.id}`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                const c2After = await (
                    await fetch(`${url}/couriers/${c2.id}`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                assert.equal(c1After.total_deliveries, 1);
                assert.equal(c2After.total_deliveries, 1);
                assert.equal(Number(c2After.total_received_amount), fee1);

                // 5) Dashboard traz taxas e breakdown por motoboy
                const dashRes = await fetch(`${url}/pedidos/dashboard?period=today`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(dashRes.status, 200);
                const dash = await dashRes.json();
                assert.ok(dash.motoboy_fees, 'Dashboard deve expor motoboy_fees');
                assert.ok(dash.today.confirmed_delivery_fees_count >= 2);
                assert.ok(Number(dash.today.confirmed_delivery_fees) >= Number((fee1 * 2).toFixed(2)));
                assert.ok(dash.motoboy_fees.by_courier.some((c) => Number(c.courier_id) === Number(c1.id)));
                assert.ok(dash.motoboy_fees.by_courier.some((c) => Number(c.courier_id) === Number(c2.id)));

                // 6) Excluir motoboy c2 -> pedido histórico preservado com courier_id null e courier_name mantido
                const delRes = await fetch(`${url}/couriers/${c2.id}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(delRes.status, 200);
                const preservedOrder = await dataSource.Order.findByPk(pedPix.id);
                assert.equal(preservedOrder.courier_id, null);
                assert.equal(preservedOrder.courier_name, 'Lucas Entrega');
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdCourierIds.length > 0) {
                await dataSource.Courier.destroy({ where: { id: createdCourierIds } }).catch(() => {});
            }
            for (const pcid of prevDefaultCouriers) {
                await dataSource.Courier.update({ is_default: true }, { where: { id: pcid } }).catch(() => {});
            }
            if (createdAddrIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddrIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-095: PDV permite pedido/impressão livre só com 1 item (Cliente Avulso, sem endereço no delivery) enquanto não-PDV segue exigindo endereço, e Yakisoba Médio Misto persiste unit_price R$ 35,00 no POST, PUT e GET', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const printSocketModule = require('../src/cfg/printSocket.js');
        const origGetStatus = printSocketModule.getPrintAgentStatus;
        const origEmitAck = printSocketModule.emitPrintJobWithResult;
        const capturedJobs = [];
        printSocketModule.getPrintAgentStatus = () => ({ online: true, lastSeenAt: new Date().toISOString() });
        printSocketModule.emitPrintJobWithResult = async (job) => {
            capturedJobs.push(job);
            return { ok: true, ack: { ok: true, jobId: job.jobId } };
        };

        const hashedPw = await EncryptPassword('AdminReg093!');
        const adminUser = await dataSource.Customer.create({
            name: `Admin REG093 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(930),
            address: 'Rua Admin 93',
            phone: `27993${String(Date.now()).slice(-6)}`,
            role: 'admin',
        });
        const commonUser = await dataSource.Customer.create({
            name: `User REG093 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(931),
            address: 'Rua User 93',
            phone: `27994${String(Date.now()).slice(-6)}`,
            role: 'user',
        });
        const adminJwt = await generateToken({
            id: adminUser.id,
            cpf: adminUser.cpf,
            role: 'admin',
            name: adminUser.name,
        });
        const userJwt = await generateToken({
            id: commonUser.id,
            cpf: commonUser.cpf,
            role: 'user',
            name: commonUser.name,
        });

        const createdOrderIds = [];
        let createdYakId = null;
        let createdAvulsoCustomerId = null;
        const existedAvulso = await dataSource.Customer.findOne({
            where: { name: 'Cliente Avulso', password: null, phone: null, cpf: null, role: 'user' },
        });

        try {
            const yakMed = await dataSource.Menu_item.create({
                name: 'Yakisoba Médio',
                category: 'Yakisoba',
                ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial',
                price: 31.0,
                description: 'Teste REG-093',
                quantity: 1,
                stock: 20,
            });
            createdYakId = yakMed.id;

            await withEphemeralServer(async (url) => {
                // 1) PDV Delivery só com 1 item (sem cliente, sem endereço) -> 201 com Cliente Avulso e Yakisoba Misto R$ 35,00
                const postPdv = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        order_type: 'delivery',
                        paid: false,
                        payment_method: 'Não confirmada',
                        skip_auto_print: true,
                        order_items: [
                            {
                                menu_item_id: yakMed.id,
                                quantity: 1,
                                customizations: [{ customization_type: 'yakisoba_flavor', value: 'Misto' }],
                            },
                        ],
                    }),
                });
                assert.equal(postPdv.status, 201, 'PDV admin deve permitir delivery só com item sem cliente/endereço');
                const ord1 = await postPdv.json();
                createdOrderIds.push(ord1.id);
                assert.notEqual(Number(ord1.customer_id), Number(adminUser.id));
                assert.equal(ord1.whatsapp_status, 'skipped');
                assert.equal(Number(ord1.total_amount), 35.0, 'Yakisoba Médio Misto deve totalizar R$ 35,00');
                assert.equal(Number(ord1.order_items[0].unit_price), 35.0, 'unit_price do Yakisoba Médio Misto deve ser R$ 35,00');
                assert.equal(ord1.order_items[0].customizations[0].selected_option_name, 'Misto');
                assert.equal(Number(ord1.order_items[0].customizations[0].subtotal), 4.0);

                const avulso = await dataSource.Customer.findByPk(ord1.customer_id);
                assert.ok(avulso && avulso.name === 'Cliente Avulso');
                if (!existedAvulso) createdAvulsoCustomerId = avulso.id;

                // 2) Impressão manual em kitchen, delivery e both
                for (const tType of ['kitchen', 'delivery', 'both']) {
                    const pr = await fetch(`${url}/pedidos/${ord1.id}/imprimir`, {
                        method: 'POST',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({ ticketType: tType, reprint: true }),
                    });
                    assert.equal(pr.status, 200, `Impressão ${tType} deve funcionar sem cliente/endereço`);
                }
                const lastKitchen = capturedJobs.find((j) => j.ticketType === 'kitchen');
                const lastDelivery = capturedJobs.find((j) => j.ticketType === 'delivery');
                assert.ok(lastKitchen && lastKitchen.items[0].unit_price === 35.0);
                assert.ok(lastKitchen.items[0].kitchen_pieces.some((p) => p.text === 'Sabor: Misto [ALTERADO]'));
                assert.ok(lastDelivery && lastDelivery.order.total_amount === 35.0);
                assert.ok(String(lastDelivery.items[0].notes || '').includes('Sabor: Misto (+R$ 4,00)'));

                // 3) PUT /pedidos/:id preservando Yakisoba Médio Misto (R$ 35,00)
                const putRes = await fetch(`${url}/pedidos/${ord1.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        skip_auto_print: true,
                        order_items: [
                            {
                                menu_item_id: yakMed.id,
                                quantity: 1,
                                customizations: [{ customization_type: 'yakisoba_flavor', value: 'Sabor: Misto' }],
                            },
                        ],
                    }),
                });
                assert.equal(putRes.status, 200);
                const ordAfterPut = await (
                    await fetch(`${url}/pedidos/${ord1.id}`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                assert.equal(Number(ordAfterPut.total_amount), 35.0);
                assert.equal(Number(ordAfterPut.order_items[0].unit_price), 35.0);
                assert.equal(ordAfterPut.order_items[0].customizations[0].selected_option_name, 'Misto');

                // 4) Segundo pedido PDV pickup sem cliente reutiliza o mesmo Cliente Avulso
                const postPickup = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        order_type: 'pickup',
                        paid: false,
                        payment_method: 'Não confirmada',
                        skip_auto_print: true,
                        order_items: [
                            {
                                menu_item_id: yakMed.id,
                                quantity: 1,
                                customizations: [{ customization_type: 'yakisoba_flavor', value: 'Frango' }],
                            },
                        ],
                    }),
                });
                assert.equal(postPickup.status, 201);
                const ord2 = await postPickup.json();
                createdOrderIds.push(ord2.id);
                assert.equal(Number(ord2.customer_id), Number(ord1.customer_id));

                // 5) Cliente comum (não-PDV) em delivery sem address_id continua recebendo 400 (usa is_preorder: true para validar independente do horário da loja)
                const siteNoAddr = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_type: 'delivery',
                        payment_method: 'Dinheiro',
                        is_preorder: true,
                        order_items: [
                            {
                                menu_item_id: yakMed.id,
                                quantity: 1,
                                customizations: [{ customization_type: 'yakisoba_flavor', value: 'Misto' }],
                            },
                        ],
                    }),
                });
                assert.equal(siteNoAddr.status, 400, 'Cliente não-PDV deve continuar obrigado a informar endereço no delivery');
            });
        } finally {
            printSocketModule.getPrintAgentStatus = origGetStatus;
            printSocketModule.emitPrintJobWithResult = origEmitAck;
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdYakId) {
                await dataSource.Menu_item.destroy({ where: { id: createdYakId } }).catch(() => {});
            }
            if (createdAvulsoCustomerId) {
                await dataSource.Customer.destroy({ where: { id: createdAvulsoCustomerId } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: [adminUser.id, commonUser.id] } }).catch(() => {});
        }
    });

    it('REG-096: Encomendas PDV com scheduled_for estruturado, filtros operacionais (scope=today vs preorder_scope=today|upcoming|active), estoque, confirmação de site e edição preservando horário', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const printSocketModule = require('../src/cfg/printSocket.js');
        const hashedPw = await EncryptPassword('Reg096Senha!');
        const phoneSuffix = String(Date.now()).slice(-6);

        const toBrtDateStr = (d) =>
            new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/Sao_Paulo',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            }).format(d);

        const adminUser = await dataSource.Customer.create({
            name: `Admin REG096 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(960),
            address: 'Rua Adm 96, 1',
            phone: `27996${phoneSuffix}`,
            role: 'admin',
        });
        const commonUser = await dataSource.Customer.create({
            name: `Cliente REG096 ${uniqueSuffix}`,
            password: hashedPw,
            cpf: buildValidCpf(961),
            address: 'Rua Cli 96, 2',
            phone: `27995${phoneSuffix}`,
            role: 'user',
        });

        const adminJwt = await generateToken({ id: adminUser.id, cpf: adminUser.cpf, role: 'admin' });
        const userJwt = await generateToken({ id: commonUser.id, cpf: commonUser.cpf, role: 'user' });

        const capturedPrints = [];
        const origGetStatus = printSocketModule.getPrintAgentStatus;
        const origEmit = printSocketModule.emitPrintJob;
        const origEmitAck = printSocketModule.emitPrintJobWithResult;
        printSocketModule.getPrintAgentStatus = () => ({ online: true, connectedAt: new Date().toISOString() });
        printSocketModule.emitPrintJob = (job) => {
            capturedPrints.push(job);
            return true;
        };
        printSocketModule.emitPrintJobWithResult = async (job) => {
            capturedPrints.push(job);
            return { ok: true, jobId: job.jobId, printedAt: new Date().toISOString() };
        };

        const createdOrderIds = [];
        let createdMenuId = null;

        try {
            const item = await dataSource.Menu_item.create({
                name: `Combo Encomenda REG096 ${uniqueSuffix}`,
                category: 'Combos Simples',
                ingredients: '20 peças',
                price: 50.0,
                description: 'Item para REG-096',
                quantity: 20,
                stock: 10,
            });
            createdMenuId = item.id;

            const nowMs = Date.now();
            const twoHoursLater = new Date(nowMs + 2 * 60 * 60 * 1000);
            const twoDaysLater = new Date(nowMs + 2 * 24 * 60 * 60 * 1000);
            const pastTwoHours = new Date(nowMs - 2 * 60 * 60 * 1000);

            await withEphemeralServer(async (url) => {
                // 1) POST PDV encomenda sem scheduled_for -> 400
                const resMissingDate = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: commonUser.id,
                        order_type: 'pickup',
                        payment_method: 'Não confirmada',
                        paid: false,
                        is_preorder: true,
                        order_items: [{ menu_item_id: item.id, quantity: 1 }],
                    }),
                });
                assert.equal(resMissingDate.status, 400);

                // 2) POST PDV encomenda no passado -> 400
                const resPast = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: commonUser.id,
                        order_type: 'pickup',
                        payment_method: 'Não confirmada',
                        paid: false,
                        is_preorder: true,
                        scheduled_for: pastTwoHours.toISOString(),
                        order_items: [{ menu_item_id: item.id, quantity: 1 }],
                    }),
                });
                assert.equal(resPast.status, 400);

                // 3) POST PDV encomenda em Mesa (dine_in) -> 400
                const resDineIn = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: commonUser.id,
                        order_type: 'dine_in',
                        table_number: '02',
                        payment_method: 'Não confirmada',
                        paid: false,
                        is_preorder: true,
                        scheduled_for: twoHoursLater.toISOString(),
                        order_items: [{ menu_item_id: item.id, quantity: 1 }],
                    }),
                });
                assert.equal(resDineIn.status, 400);

                // 4) POST PDV encomenda para daqui a 2 dias (retirada, paid: false, sem caixa aberto) -> 201, Confirmado, estoque abatido, sem auto-print
                const resFuture = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        origin: 'pdv',
                        customer_id: commonUser.id,
                        order_type: 'pickup',
                        payment_method: 'Não confirmada',
                        paid: false,
                        is_preorder: true,
                        scheduled_for: twoDaysLater.toISOString(),
                        preorder_note: 'Evento de sábado',
                        order_items: [{ menu_item_id: item.id, quantity: 2 }],
                    }),
                });
                assert.equal(resFuture.status, 201);
                const ordFuture = await resFuture.json();
                createdOrderIds.push(ordFuture.id);
                assert.equal(ordFuture.is_preorder, true);
                assert.equal(ordFuture.status, 'Confirmado');
                assert.equal(ordFuture.paid, false);
                assert.equal(ordFuture.preorder_note, 'Evento de sábado');
                assert.ok(ordFuture.scheduled_for);

                const itemAfterFuture = await dataSource.Menu_item.findByPk(item.id);
                assert.equal(Number(itemAfterFuture.stock), 8, 'Criação de encomenda deve reservar estoque imediatamente');
                await new Promise((r) => setTimeout(r, 80));
                assert.equal(
                    capturedPrints.filter((j) => Number(j.order?.id) === ordFuture.id).length,
                    0,
                    'Encomenda agendada para > 60 min não deve auto-imprimir na criação'
                );

                // 5) POST PDV encomenda para hoje (+2h em BRT, ou se já virar dia usa fim do dia atual se possível)
                // Para garantir teste determinístico de "hoje" vs "+2 dias", criamos uma encomenda marcada para hoje em BRT (se +30m ainda for hoje em BRT)
                const todayBrt = toBrtDateStr(new Date(nowMs));
                const futureDateBrt = toBrtDateStr(twoDaysLater);
                const todayTarget = new Date(nowMs + 30 * 60 * 1000);
                const todayOrderIsSameBrtDay = toBrtDateStr(todayTarget) === todayBrt;

                let ordToday = null;
                if (todayOrderIsSameBrtDay) {
                    const resToday = await fetch(`${url}/pedidos/`, {
                        method: 'POST',
                        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                        body: JSON.stringify({
                            origin: 'pdv',
                            customer_id: commonUser.id,
                            order_type: 'pickup',
                            payment_method: 'Não confirmada',
                            paid: false,
                            skip_auto_print: true,
                            is_preorder: true,
                            scheduled_for: todayTarget.toISOString(),
                            preorder_note: 'Retirada ainda hoje',
                            order_items: [{ menu_item_id: item.id, quantity: 1 }],
                        }),
                    });
                    assert.equal(resToday.status, 201);
                    ordToday = await resToday.json();
                    createdOrderIds.push(ordToday.id);
                }

                // 6) GET /pedidos/?scope=today NÃO polui "Hoje" com a encomenda de +2 dias; GET /pedidos/?date=<+2d> retorna ela
                const listTodayRes = await fetch(`${url}/pedidos/?scope=today`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(listTodayRes.status, 200);
                const listTodayIds = (await listTodayRes.json()).map((o) => o.id);
                assert.equal(listTodayIds.includes(ordFuture.id), false, 'Encomenda de +2 dias não deve poluir lista de Hoje');
                if (ordToday) {
                    assert.equal(listTodayIds.includes(ordToday.id), true, 'Encomenda agendada para hoje deve aparecer em Hoje');
                }

                const listFutureDateRes = await fetch(`${url}/pedidos/?date=${futureDateBrt}`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(listFutureDateRes.status, 200);
                const listFutureDateIds = (await listFutureDateRes.json()).map((o) => o.id);
                assert.equal(listFutureDateIds.includes(ordFuture.id), true, 'Filtro por data específica deve achar encomenda pelo dia de scheduled_for');

                // 7) Filtros dedicados preorder_scope=upcoming e preorder_scope=active (ordem cronológica)
                const upcomingRes = await fetch(`${url}/pedidos/?is_preorder=true&preorder_scope=upcoming`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(upcomingRes.status, 200);
                const upcomingIds = (await upcomingRes.json()).map((o) => o.id);
                assert.equal(upcomingIds.includes(ordFuture.id), true);
                if (ordToday) {
                    assert.equal(upcomingIds.includes(ordToday.id), false);
                }

                const activeRes = await fetch(`${url}/pedidos/?is_preorder=true&preorder_scope=active`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(activeRes.status, 200);
                const activeRows = await activeRes.json();
                const activeIds = activeRows.map((o) => o.id);
                assert.equal(activeIds.includes(ordFuture.id), true);
                if (ordToday) {
                    assert.equal(activeIds.includes(ordToday.id), true);
                    assert.ok(activeIds.indexOf(ordToday.id) < activeIds.indexOf(ordFuture.id), 'Encomendas ativas devem vir em ordem cronológica por scheduled_for ASC');
                }

                // 8) Site (cliente comum) cria encomenda sem scheduled_for -> 201 Pendente (retrocompatibilidade); admin confirma definindo scheduled_for
                const resSitePreorder = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        is_preorder: true,
                        preorder_note: 'Encomenda pelo site para amanhã 19h',
                        order_items: [{ menu_item_id: item.id, quantity: 1 }],
                    }),
                });
                assert.equal(resSitePreorder.status, 201);
                const ordSite = await resSitePreorder.json();
                createdOrderIds.push(ordSite.id);
                assert.equal(ordSite.status, 'Pendente');
                assert.equal(ordSite.is_preorder, true);
                assert.equal(ordSite.scheduled_for, null);

                const confirmSiteRes = await fetch(`${url}/pedidos/${ordSite.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        status: 'Confirmado',
                        scheduled_for: new Date(nowMs + 26 * 60 * 60 * 1000).toISOString(),
                    }),
                });
                assert.equal(confirmSiteRes.status, 200);
                const ordSiteAfter = await dataSource.Order.findByPk(ordSite.id);
                assert.equal(ordSiteAfter.status, 'Confirmado');
                assert.ok(ordSiteAfter.scheduled_for);

                // 9) Editar pedido cuja hora agendada já chegou (forçando scheduled_for no passado no BD) mantém o horário sem 400
                const arrivedAt = new Date(nowMs - 20 * 60 * 1000);
                await dataSource.Order.update({ scheduled_for: arrivedAt }, { where: { id: ordFuture.id } });
                const editArrivedRes = await fetch(`${url}/pedidos/${ordFuture.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({
                        is_preorder: true,
                        scheduled_for: arrivedAt.toISOString(),
                        preorder_note: 'Nota atualizada após horário chegar',
                    }),
                });
                assert.equal(editArrivedRes.status, 200, 'Editar encomenda cujo horário já chegou mantendo o mesmo scheduled_for não deve dar 400');

                // 10) Desmarcar is_preorder: false limpa scheduled_for e preorder_note
                const unmarkRes = await fetch(`${url}/pedidos/${ordFuture.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ is_preorder: false }),
                });
                assert.equal(unmarkRes.status, 200);
                const afterUnmark = await dataSource.Order.findByPk(ordFuture.id);
                assert.equal(Boolean(afterUnmark.is_preorder), false);
                assert.equal(afterUnmark.scheduled_for, null);
                assert.equal(afterUnmark.preorder_note, null);

                // 11) Enviar p/ Preparo em encomenda (Confirmado -> Em preparo com skip_auto_print: false) dispara impressão de cozinha
                const printsBeforePrep = capturedPrints.length;
                const sendPrepRes = await fetch(`${url}/pedidos/${ordSite.id}`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ status: 'Em preparo', skip_auto_print: false }),
                });
                assert.equal(sendPrepRes.status, 200);
                await new Promise((r) => setTimeout(r, 120));
                const newKitchenPrints = capturedPrints
                    .slice(printsBeforePrep)
                    .filter((j) => Number(j.order?.id) === ordSite.id && j.ticketType === 'kitchen');
                assert.equal(newKitchenPrints.length, 1, 'Enviar encomenda para Em preparo deve disparar impressão de cozinha');
            });
        } finally {
            printSocketModule.getPrintAgentStatus = origGetStatus;
            printSocketModule.emitPrintJob = origEmit;
            printSocketModule.emitPrintJobWithResult = origEmitAck;
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdMenuId) {
                await dataSource.Menu_item.destroy({ where: { id: createdMenuId } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: [adminUser.id, commonUser.id] } }).catch(() => {});
        }
    });

    it('REG-097: Rate limit por IP, isenção /uploads/menu/*, sessionLimiter separado e zeramento do rate limit de login ao autenticar com sucesso no MySQL', async () => {
        const express = require('express');
        const http = require('node:http');
        const CustomerController = require('../src/controller/CustomerController.js');
        const { validateLoginInput } = require('../src/middlewares/inputValidator.js');
        const errorHandler = require('../src/middlewares/errorHandler.js');
        const {
            createLimiter,
            createLoginLimiter,
            createSessionLimiter,
        } = require('../src/middlewares/security.js');

        const plainPassword = 'Reg097LoginOk!';
        const hashedPassword = await EncryptPassword(plainPassword);
        const phoneSuffix = String(Date.now()).slice(-6);
        const testPhone = `27997${phoneSuffix}`;
        const testCpf = buildValidCpf(970);

        const customer = await dataSource.Customer.create({
            name: `Cliente REG097 ${uniqueSuffix}`,
            password: hashedPassword,
            cpf: testCpf,
            address: 'Rua Reg 97, 97',
            phone: testPhone,
            role: 'user',
        });

        try {
            const customerController = new CustomerController();
            const testApp = express();
            testApp.set('trust proxy', 1);
            testApp.use(express.json());
            const loginLim = createLoginLimiter({ windowMs: 60000, limit: 2 });
            const sessionLim = createSessionLimiter({ windowMs: 60000, limit: 3 });

            testApp.post('/login', loginLim, validateLoginInput, (req, res, next) =>
                customerController.customerLogin(req, res, next)
            );
            testApp.post('/refresh', sessionLim, (req, res, next) =>
                customerController.refreshSession(req, res, next)
            );
            testApp.post('/logout', sessionLim, (req, res, next) =>
                customerController.customerLogout(req, res, next)
            );
            testApp.use(errorHandler);

            const srv = http.createServer(testApp);
            await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
            try {
                const url = `http://127.0.0.1:${srv.address().port}`;
                const ip1 = '203.0.113.71';
                const ip2 = '203.0.113.72';

                // 1) No IP1: 1 falha (401) -> 1 sucesso (200) ZERA contador -> 2 novas falhas (401, 401) -> 3ª retorna 429
                const fail1 = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip1 },
                    body: JSON.stringify({ phone: testPhone, password: 'SenhaErrada1!' }),
                });
                assert.equal(fail1.status, 401);

                const okLogin = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip1 },
                    body: JSON.stringify({ phone: testPhone, password: plainPassword }),
                });
                assert.equal(okLogin.status, 200);
                const okBody = await okLogin.json();
                assert.ok(okBody.token, 'Login real deve emitir JWT');
                const setCookies = typeof okLogin.headers.getSetCookie === 'function' ? okLogin.headers.getSetCookie() : [];
                const refreshCookie = setCookies.find((c) => c.startsWith('shima_refresh_token='));
                assert.ok(refreshCookie, 'Login real deve emitir cookie HttpOnly shima_refresh_token');

                // Após sucesso, contador do login no IP1 foi zerado -> permite 2 novas tentativas falhas antes de 429
                const failAfterReset1 = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip1 },
                    body: JSON.stringify({ phone: testPhone, password: 'SenhaErrada2!' }),
                });
                assert.equal(failAfterReset1.status, 401);

                const failAfterReset2 = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip1 },
                    body: JSON.stringify({ phone: testPhone, password: 'SenhaErrada3!' }),
                });
                assert.equal(failAfterReset2.status, 401);

                const blockedIp1 = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip1 },
                    body: JSON.stringify({ phone: testPhone, password: plainPassword }),
                });
                assert.equal(blockedIp1.status, 429, '3ª tentativa após zeramento deve retornar 429 no IP1');

                // 2) Novo IP (IP2) começa zerado e autentica normalmente
                const okIp2 = await fetch(`${url}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip2 },
                    body: JSON.stringify({ cpf: testCpf, password: plainPassword }),
                });
                assert.equal(okIp2.status, 200, 'Novo IP deve começar zerado e conseguir logar normalmente');

                // 3) POST /refresh e POST /logout no IP1 continuam funcionando (sessionLimiter separado do loginLimiter)
                const rawRefreshPair = refreshCookie.split(';')[0];
                const refreshRes = await fetch(`${url}/refresh`, {
                    method: 'POST',
                    headers: { 'X-Forwarded-For': ip1, Cookie: rawRefreshPair },
                });
                assert.equal(refreshRes.status, 200, 'POST /refresh não deve ser bloqueado pelo loginLimiter');

                const rotatedCookies = typeof refreshRes.headers.getSetCookie === 'function' ? refreshRes.headers.getSetCookie() : [];
                const rotatedRefresh = (rotatedCookies.find((c) => c.startsWith('shima_refresh_token=')) || rawRefreshPair).split(';')[0];
                const logoutRes = await fetch(`${url}/logout`, {
                    method: 'POST',
                    headers: { 'X-Forwarded-For': ip1, Cookie: rotatedRefresh },
                });
                assert.equal(logoutRes.status, 200, 'POST /logout não deve ser bloqueado pelo loginLimiter');
            } finally {
                await new Promise((resolve) => srv.close(resolve));
            }

            // 4) Verifica montagem real em customerRoutes.js e isenção de /uploads/menu/* no createLimiter
            const customerRoutesSrc = fs.readFileSync(
                path.join(rootDir, 'src/routes/customerRoutes.js'),
                'utf8'
            );
            assert.ok(customerRoutesSrc.includes('createLoginLimiter'), 'customerRoutes.js deve usar createLoginLimiter');
            assert.ok(customerRoutesSrc.includes('createSessionLimiter'), 'customerRoutes.js deve usar createSessionLimiter');
            assert.match(customerRoutesSrc, /routes\.post\(['"]\/login['"],\s*loginLimiter/);
            assert.match(customerRoutesSrc, /routes\.post\(['"]\/refresh['"],\s*sessionLimiter/);
            assert.match(customerRoutesSrc, /routes\.post\(['"]\/logout['"],\s*sessionLimiter/);

            const staticApp = express();
            staticApp.set('trust proxy', 1);
            staticApp.use(createLimiter({ windowMs: 60000, limit: 2 }));
            staticApp.get('/uploads/menu/:file', (req, res) => res.status(200).send('ok'));
            staticApp.get('/menu', (req, res) => res.status(200).json({ ok: true }));
            staticApp.use(errorHandler);
            const staticSrv = http.createServer(staticApp);
            await new Promise((resolve) => staticSrv.listen(0, '127.0.0.1', resolve));
            try {
                const sUrl = `http://127.0.0.1:${staticSrv.address().port}`;
                for (let i = 0; i < 4; i += 1) {
                    assert.equal((await fetch(`${sUrl}/uploads/menu/foto-${i}.jpg`, { headers: { 'X-Forwarded-For': '203.0.113.75' } })).status, 200);
                }
                const apiAfterStatic = await fetch(`${sUrl}/menu`, { headers: { 'X-Forwarded-For': '203.0.113.75' } });
                assert.equal(apiAfterStatic.status, 200);
                assert.equal(apiAfterStatic.headers.get('ratelimit-remaining'), '1');
            } finally {
                await new Promise((resolve) => staticSrv.close(resolve));
            }
        } finally {
            await dataSource.Refresh_token.destroy({ where: { customer_id: customer.id } }).catch(() => {});
            await dataSource.Customer.destroy({ where: { id: customer.id } }).catch(() => {});
        }
    });

    it('REG-098: Monte seu Combo expõe 39 peças oficiais (flambados de Sushi/Sashimi, Joy Camarão R$ 4,50, Hot Camarão R$ 4,00 de 5 em 5, sem Sushi Salmão Black) e calcula pedidos corretamente no MySQL', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const plainPassword = 'Reg098UserOk!';
        const hashedPassword = await EncryptPassword(plainPassword);
        const phoneSuffix = String(Date.now()).slice(-6);
        const customer = await dataSource.Customer.create({
            name: `Cliente REG098 ${uniqueSuffix}`,
            password: hashedPassword,
            cpf: buildValidCpf(980),
            address: 'Rua Reg 98, 98',
            phone: `27998${phoneSuffix}`,
            role: 'user',
        });
        const createdOrderIds = [];

        try {
            const userJwt = await generateToken({ id: customer.id, cpf: customer.cpf, role: 'user' });

            await withEphemeralServer(async (url) => {
                // 1) Catálogo geral (39 peças oficiais)
                const allRes = await fetch(`${url}/units/`);
                assert.equal(allRes.status, 200);
                const allUnits = await allRes.json();
                assert.ok(Array.isArray(allUnits));
                assert.equal(allUnits.length, 39, `Esperadas 39 peças unitárias ativas, recebeu ${allUnits.length}`);

                // Peças que NÃO devem existir
                assert.equal(allUnits.some((u) => u.name === 'Sushi Salmão Black'), false, 'Sushi Salmão Black deve ter sido removido');
                assert.equal(allUnits.some((u) => u.name === 'Sushi Kani Flambado'), false, 'Kani não tem versão flambada');
                assert.equal(allUnits.some((u) => u.name === 'Sashimi Salmão Black Flambado'), false, 'Salmão Black não tem versão flambada');

                // Sashimi Salmão Black deve permanecer intacto
                const sashimiBlack = allUnits.find((u) => u.name === 'Sashimi Salmão Black');
                assert.ok(sashimiBlack && sashimiBlack.category === 'Sashimi' && Number(sashimiBlack.price) === 4.2);

                // Filtros por categoria
                const sushiUnits = await (await fetch(`${url}/units/?category=Sushi`)).json();
                assert.equal(sushiUnits.length, 5);
                assert.ok(sushiUnits.every((u) => u.category === 'Sushi' && Number(u.price) === 3.0 && u.quantity_step === 1));

                const sashimiUnits = await (await fetch(`${url}/units/?category=Sashimi`)).json();
                assert.equal(sashimiUnits.length, 5);
                assert.ok(sashimiUnits.every((u) => u.category === 'Sashimi' && Number(u.price) === 4.2 && u.quantity_step === 1));

                const joyUnits = await (await fetch(`${url}/units/?category=Joy`)).json();
                assert.equal(joyUnits.length, 11);

                const hotUnits = await (await fetch(`${url}/units/?category=Hot`)).json();
                assert.equal(hotUnits.length, 4);
                assert.ok(hotUnits.every((u) => u.category === 'Hot' && u.quantity_step === 5));

                // Verifica exatamente as 6 novas peças (preço, passo e sem vínculo de catalog_options)
                const expectedNew = [
                    { name: 'Sushi Salmão Flambado', category: 'Sushi', price: 3.0, step: 1 },
                    { name: 'Sushi Peixe Branco Flambado', category: 'Sushi', price: 3.0, step: 1 },
                    { name: 'Sashimi Salmão Flambado', category: 'Sashimi', price: 4.2, step: 1 },
                    { name: 'Sashimi Peixe Branco Flambado', category: 'Sashimi', price: 4.2, step: 1 },
                    { name: 'Joy Camarão', category: 'Joy', price: 4.5, step: 1 },
                    { name: 'Hot Camarão', category: 'Hot', price: 4.0, step: 5 },
                ];
                const byName = new Map();
                for (const spec of expectedNew) {
                    const found = allUnits.find((u) => u.name === spec.name);
                    assert.ok(found, `Peça "${spec.name}" deve estar listada em GET /units/`);
                    assert.equal(found.category, spec.category);
                    assert.equal(Number(found.price), spec.price);
                    assert.equal(found.quantity_step, spec.step);
                    assert.equal(found.linked_option_id, null, `${spec.name} não deve vincular-se a catalog_options`);
                    byName.set(spec.name, found);
                }

                // 2) Hot Camarão exige múltiplo de 5 (quantity: 3 -> 400; quantity: 5 -> 201 com R$ 20,00)
                const hotCamarao = byName.get('Hot Camarão');
                const badHotRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        unit_items: [{ unit_id: hotCamarao.id, quantity: 3 }],
                    }),
                });
                assert.equal(badHotRes.status, 400, 'Hot Camarão com 3 unidades deve ser bloqueado (regra de 5 em 5)');
                const badHotBody = await badHotRes.json();
                assert.ok(String(badHotBody.msg || '').includes('5 em 5'));

                const okHotRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Dinheiro',
                        unit_items: [{ unit_id: hotCamarao.id, quantity: 5 }],
                    }),
                });
                assert.equal(okHotRes.status, 201);
                const okHotOrder = await okHotRes.json();
                createdOrderIds.push(okHotOrder.id);
                assert.equal(Number(okHotOrder.total_amount), 20.0);
                assert.equal(okHotOrder.unit_items.length, 1);
                assert.equal(okHotOrder.unit_items[0].name, 'Hot Camarão');
                assert.equal(Number(okHotOrder.unit_items[0].subtotal), 20.0);

                // 3) Pedido combinando Joy Camarão (2x 4,50) + Sushi Salmão Flambado (2x 3,00) + Sashimi Peixe Branco Flambado (1x 4,20) = 19,20
                const comboRes = await fetch(`${url}/pedidos/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${userJwt}` },
                    body: JSON.stringify({
                        order_type: 'pickup',
                        payment_method: 'Pix',
                        unit_items: [
                            { unit_id: byName.get('Joy Camarão').id, quantity: 2 },
                            { unit_id: byName.get('Sushi Salmão Flambado').id, quantity: 2 },
                            { unit_id: byName.get('Sashimi Peixe Branco Flambado').id, quantity: 1 },
                        ],
                    }),
                });
                assert.equal(comboRes.status, 201);
                const comboOrder = await comboRes.json();
                createdOrderIds.push(comboOrder.id);
                assert.equal(Number(comboOrder.total_amount), 19.2);
                const subtotalsByName = Object.fromEntries(
                    comboOrder.unit_items.map((ui) => [ui.name, Number(ui.subtotal)])
                );
                assert.equal(subtotalsByName['Joy Camarão'], 9.0);
                assert.equal(subtotalsByName['Sushi Salmão Flambado'], 6.0);
                assert.equal(subtotalsByName['Sashimi Peixe Branco Flambado'], 4.2);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            await dataSource.Customer.destroy({ where: { id: customer.id } }).catch(() => {});
        }
    });

    it('REG-099: GET /pedidos/dashboard retorna marketing_insights (bairros/regionais, peças Monte seu Combo, personalizações, pico horário/dia e CRM anti-PII) com RBAC estrito', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        const hashedPassword = await EncryptPassword('Teste@1234');
        const createdOrderIds = [];
        const createdCustomerIds = [];
        const createdAddressIds = [];

        const admin = await dataSource.Customer.create({
            name: `Admin REG099 ${suffix}`,
            cpf: buildValidCpf(991),
            phone: `2799${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            password: hashedPassword,
            address: 'Vitória - ES',
            role: 'admin',
        });
        createdCustomerIds.push(admin.id);

        const vip = await dataSource.Customer.create({
            name: `Cliente VIP REG099 ${suffix}`,
            cpf: buildValidCpf(992),
            phone: `2798${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            password: hashedPassword,
            address: 'Jardim Camburi, Vitória - ES',
            role: 'user',
        });
        createdCustomerIds.push(vip.id);

        const churnUser = await dataSource.Customer.create({
            name: `Cliente Churn REG099 ${suffix}`,
            cpf: buildValidCpf(993),
            phone: `2797${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            password: hashedPassword,
            address: 'São Pedro, Vitória - ES',
            role: 'user',
        });
        createdCustomerIds.push(churnUser.id);

        const silentUser = await dataSource.Customer.create({
            name: `Cliente Silencioso REG099 ${suffix}`,
            cpf: null,
            phone: `2796${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            password: null,
            address: 'Centro, Vitória - ES',
            role: 'user',
        });
        createdCustomerIds.push(silentUser.id);

        const adminJwt = await generateToken({ id: admin.id, cpf: admin.cpf, role: 'admin' });
        const userJwt = await generateToken({ id: vip.id, cpf: vip.cpf, role: 'user' });

        try {
            const addrCamburi = await dataSource.Address.create({
                customer_id: vip.id,
                name: 'Casa',
                CEP: '29090-000',
                estado: 'ES',
                rua: 'Av. Dante Michelini',
                numero_casa: '100',
                bairro: 'Jardim Camburi',
                cidade: 'Vitória',
            });
            createdAddressIds.push(addrCamburi.id);

            const menuItem = await dataSource.Menu_item.findOne({ order: [['id', 'ASC']] });
            const unitItem = await dataSource.Unit.findOne({ order: [['id', 'ASC']] });
            assert.ok(menuItem && unitItem, 'Cardápio e peças unitárias devem existir no banco de teste');

            const now = new Date();
            const recentDate = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
            const oldDate1 = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);
            const oldDate2 = new Date(now.getTime() - 32 * 24 * 60 * 60 * 1000);

            // Pedido recente do VIP com endereço estruturado, unit_item e order_addon
            const vipOrder = await dataSource.Order.create({
                customer_id: vip.id,
                address_id: addrCamburi.id,
                order_date: recentDate,
                order_items_id: menuItem.id,
                total_amount: 145.0,
                delivery_fee: 14.0,
                order_type: 'delivery',
                origin: 'site',
                status: 'Entregue',
                payment_method: 'Pix',
                paid: true,
            });
            createdOrderIds.push(vipOrder.id);

            await dataSource.Order_item.create({
                order_id: vipOrder.id,
                menu_item_id: menuItem.id,
                quantity: 1,
                unit_price: Number(menuItem.price),
                subtotal: Number(menuItem.price),
            });
            await dataSource.Order_unit_item.create({
                order_id: vipOrder.id,
                unit_id: unitItem.id,
                name: unitItem.name,
                category: unitItem.category,
                quantity: 3,
                unit_price: Number(unitItem.price),
                subtotal: Number((Number(unitItem.price) * 3).toFixed(2)),
            });
            if (dataSource.Order_addon) {
                await dataSource.Order_addon.create({
                    order_id: vipOrder.id,
                    name: 'Molho tarê',
                    quantity: 2,
                    unit_price: 3.0,
                    subtotal: 6.0,
                });
            }

            // 2 pedidos antigos confirmados do churnUser (> 25 dias)
            for (const dt of [oldDate1, oldDate2]) {
                const o = await dataSource.Order.create({
                    customer_id: churnUser.id,
                    order_date: dt,
                    order_items_id: menuItem.id,
                    total_amount: 950.0,
                    delivery_fee: 2.0,
                    order_type: 'delivery',
                    origin: 'site',
                    status: 'Entregue',
                    payment_method: 'Pix',
                    paid: true,
                });
                createdOrderIds.push(o.id);
                await dataSource.Order_item.create({
                    order_id: o.id,
                    menu_item_id: menuItem.id,
                    quantity: 1,
                    unit_price: Number(menuItem.price),
                    subtotal: Number(menuItem.price),
                });
            }

            // Pedido confirmado de conta silenciosa com telefone
            const silentOrder = await dataSource.Order.create({
                customer_id: silentUser.id,
                order_date: recentDate,
                order_items_id: menuItem.id,
                total_amount: 960.0,
                delivery_fee: 0,
                order_type: 'pickup',
                origin: 'pdv',
                status: 'Entregue',
                payment_method: 'Dinheiro',
                paid: true,
            });
            createdOrderIds.push(silentOrder.id);

            await withEphemeralServer(async (url) => {
                // RBAC: 401 sem token e 403 para user comum
                assert.equal((await fetch(`${url}/pedidos/dashboard?period=30d&churn_days=25`)).status, 401);
                assert.equal(
                    (
                        await fetch(`${url}/pedidos/dashboard?period=30d&churn_days=25`, {
                            headers: { authorization: `Bearer ${userJwt}` },
                        })
                    ).status,
                    403
                );

                // Validação 400 para churn_days inválido
                assert.equal(
                    (
                        await fetch(`${url}/pedidos/dashboard?period=30d&churn_days=3`, {
                            headers: { authorization: `Bearer ${adminJwt}` },
                        })
                    ).status,
                    400
                );

                // 200 Admin com marketing_insights completo e sem vazamento de PII
                const res = await fetch(`${url}/pedidos/dashboard?period=30d&churn_days=25`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(res.status, 200);
                const body = await res.json();

                assert.ok(body.today && body.period && Array.isArray(body.popular_combos));
                assert.ok(body.marketing_insights, 'Payload deve conter marketing_insights');

                const mkt = body.marketing_insights;
                const camburi = mkt.neighborhoods.find((n) => n.neighborhood === 'Jardim Camburi');
                assert.ok(camburi, 'Jardim Camburi deve constar no ranking de bairros');
                assert.equal(camburi.region, 'VIII - Jardim Camburi');
                assert.ok(camburi.orders_count >= 1);

                assert.ok(
                    mkt.popular_units.some((u) => u.name === unitItem.name),
                    'Peça unitária vendida deve constar em popular_units'
                );
                assert.ok(
                    mkt.popular_customizations.some((c) => c.name === 'Molho tarê'),
                    'Adicional avulso vendido deve constar em popular_customizations'
                );
                assert.ok(Array.isArray(mkt.peak_hours) && Array.isArray(mkt.weekdays) && mkt.weekdays.length === 7);

                assert.equal(mkt.customer_crm.churn_days_threshold, 25);
                assert.ok(
                    mkt.customer_crm.churn_risk_customers.some((c) => Number(c.customer_id) === churnUser.id),
                    'Cliente recorrente há 32 dias sem pedir deve constar em churn_risk_customers'
                );
                assert.ok(
                    mkt.customer_crm.silent_accounts.customers.some((c) => Number(c.customer_id) === silentUser.id),
                    'Conta silenciosa com telefone deve constar em silent_accounts'
                );

                const rawJson = JSON.stringify(mkt);
                assert.equal(rawJson.includes(vip.cpf), false);
                assert.equal(rawJson.includes(churnUser.cpf), false);
                assert.equal(rawJson.includes('"cpf"'), false);
                assert.equal(rawJson.includes('"password"'), false);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdAddressIds.length > 0) {
                await dataSource.Address.destroy({ where: { id: createdAddressIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });

    it('REG-100: Colaboradores (cargo, diária, dias trabalhados, bônus, taxas, tabela A Pagar/pagamentos e filtro delivery_only) ponta a ponta no MySQL', async () => {
        const { generateToken } = require('../src/middlewares/jwToken.js');
        const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        const hashedPassword = await EncryptPassword('Teste@1234');
        const createdCourierIds = [];
        const createdOrderIds = [];
        const createdCustomerIds = [];

        const admin = await dataSource.Customer.create({
            name: `Admin REG100 ${suffix}`,
            cpf: buildValidCpf(1001),
            phone: `2799${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            password: hashedPassword,
            address: 'Vitória - ES',
            role: 'admin',
        });
        createdCustomerIds.push(admin.id);

        const user = await dataSource.Customer.create({
            name: `User REG100 ${suffix}`,
            cpf: buildValidCpf(1002),
            phone: `2798${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            password: hashedPassword,
            address: 'Vitória - ES',
            role: 'user',
        });
        createdCustomerIds.push(user.id);

        const adminJwt = await generateToken({ id: admin.id, cpf: admin.cpf, role: 'admin' });
        const userJwt = await generateToken({ id: user.id, cpf: user.cpf, role: 'user' });
        const menuItem = await dataSource.Menu_item.findOne({ order: [['id', 'ASC']] });
        assert.ok(menuItem, 'Deve existir item do cardápio');

        try {
            await withEphemeralServer(async (url) => {
                // 1) Criar gerente Guilherme (diária R$ 100) e motoboy Carlos (diária R$ 80)
                const gRes = await fetch(`${url}/couriers/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ name: `Guilherme ${suffix}`, role_title: 'Gerente', daily_rate: 100 }),
                });
                assert.equal(gRes.status, 201);
                const guilherme = await gRes.json();
                createdCourierIds.push(guilherme.id);
                assert.equal(guilherme.role_title, 'Gerente');
                assert.equal(Number(guilherme.daily_rate), 100);

                const mRes = await fetch(`${url}/couriers/`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ name: `Carlos Moto ${suffix}`, role_title: 'Motoboy', daily_rate: 80 }),
                });
                assert.equal(mRes.status, 201);
                const carlos = await mRes.json();
                createdCourierIds.push(carlos.id);

                // 2) RBAC em work-logs e payments
                assert.equal((await fetch(`${url}/couriers/${guilherme.id}/work-logs`, { method: 'POST' })).status, 401);
                assert.equal(
                    (
                        await fetch(`${url}/couriers/${guilherme.id}/work-logs`, {
                            method: 'POST',
                            headers: { 'content-type': 'application/json', authorization: `Bearer ${userJwt}` },
                            body: JSON.stringify({ work_date: '2026-12-28' }),
                        })
                    ).status,
                    403
                );

                // 3) Registrar 2 dias trabalhados do Guilherme (dia 1 + bônus R$ 20, dia 2 padrão R$ 100)
                const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
                const yestIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
                    new Date(Date.now() - 86400000)
                );

                const log1Res = await fetch(`${url}/couriers/${guilherme.id}/work-logs`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ work_date: yestIso, bonus_amount: 20, notes: 'Movimento alto' }),
                });
                assert.equal(log1Res.status, 201);
                const log1 = await log1Res.json();
                assert.equal(Number(log1.daily_rate), 100);
                assert.equal(Number(log1.bonus_amount), 20);

                // Duplicar mesma data -> 409 Conflict
                const dupRes = await fetch(`${url}/couriers/${guilherme.id}/work-logs`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ work_date: yestIso }),
                });
                assert.equal(dupRes.status, 409);

                const log2Res = await fetch(`${url}/couriers/${guilherme.id}/work-logs`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ work_date: todayIso }),
                });
                assert.equal(log2Res.status, 201);

                // 4) Registrar pagamento parcial de R$ 100 -> pendente cai de R$ 220 para R$ 120
                const pay1Res = await fetch(`${url}/couriers/${guilherme.id}/payments`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ amount: 100, payment_date: todayIso, payment_method: 'Dinheiro', notes: 'Vale' }),
                });
                assert.equal(pay1Res.status, 201);
                const pay1 = await pay1Res.json();

                // Entrega confirmada do Carlos (+R$ 14 taxa) + 1 diária (R$ 80) = R$ 94
                const ord = await dataSource.Order.create({
                    customer_id: user.id,
                    courier_id: carlos.id,
                    order_date: new Date(),
                    order_items_id: menuItem.id,
                    total_amount: 84,
                    delivery_fee: 14,
                    order_type: 'delivery',
                    origin: 'site',
                    status: 'Entregue',
                    payment_method: 'Pix',
                    paid: true,
                });
                createdOrderIds.push(ord.id);

                const carlosLogRes = await fetch(`${url}/couriers/${carlos.id}/work-logs`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
                    body: JSON.stringify({ work_date: todayIso }),
                });
                assert.equal(carlosLogRes.status, 201);

                // 5) GET /couriers/?period=30d valida saldos de Guilherme e Carlos
                const listRes = await fetch(`${url}/couriers/?period=30d`, {
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(listRes.status, 200);
                const list = await listRes.json();
                const gRow = list.find((c) => Number(c.id) === guilherme.id);
                const cRow = list.find((c) => Number(c.id) === carlos.id);

                assert.ok(gRow && cRow);
                assert.equal(gRow.period_summary.worked_days, 2);
                assert.equal(gRow.period_summary.daily_total, 200);
                assert.equal(gRow.period_summary.bonus_total, 20);
                assert.equal(gRow.period_summary.total_earnings, 220);
                assert.equal(gRow.payable_summary.total_earned, 220);
                assert.equal(gRow.payable_summary.paid_amount, 100);
                assert.equal(gRow.payable_summary.pending_amount, 120);

                assert.equal(cRow.period_summary.daily_total, 80);
                assert.equal(cRow.period_summary.delivery_fees_total, 14);
                assert.equal(cRow.period_summary.total_earnings, 94);
                assert.equal(cRow.payable_summary.pending_amount, 94);

                // 6) delivery_only=true retorna Carlos (Motoboy) mas NÃO Guilherme (Gerente)
                const delivOnly = await (
                    await fetch(`${url}/couriers/?active_only=true&delivery_only=true`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                assert.equal(delivOnly.some((c) => Number(c.id) === carlos.id), true);
                assert.equal(delivOnly.some((c) => Number(c.id) === guilherme.id), false);

                // 7) Exclusão do pagamento devolve o saldo pendente para R$ 220
                const delPay = await fetch(`${url}/couriers/${guilherme.id}/payments/${pay1.id}`, {
                    method: 'DELETE',
                    headers: { authorization: `Bearer ${adminJwt}` },
                });
                assert.equal(delPay.status, 200);

                const detailAfter = await (
                    await fetch(`${url}/couriers/${guilherme.id}?period=30d`, {
                        headers: { authorization: `Bearer ${adminJwt}` },
                    })
                ).json();
                assert.equal(detailAfter.payable_summary.paid_amount, 0);
                assert.equal(detailAfter.payable_summary.pending_amount, 220);
            });
        } finally {
            if (createdOrderIds.length > 0) {
                await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {});
            }
            if (createdCourierIds.length > 0) {
                await dataSource.Courier.destroy({ where: { id: createdCourierIds } }).catch(() => {});
            }
            if (createdCustomerIds.length > 0) {
                await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {});
            }
        }
    });
});
