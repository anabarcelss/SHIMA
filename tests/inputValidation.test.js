const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const dataSource = require('../src/models');
const OrderServices = require('../src/services/OrderServices.js');
const { EncryptPassword } = require('../src/cfg/bcryptHash.js');
const BaseError = require('../src/errors/BaseError.js');
const NotFound = require('../src/errors/NotFound.js');
const RequisicaoIncorreta = require('../src/errors/RequisicaoIncorreta.js');

const capturedDispatches = [];
const orderServices = new OrderServices();

// Dublê isolado de whatsappWeb.js para capturar parâmetros sanitizados no despacho sem abrir Chrome
const whatsappModulePath = require.resolve('../src/cfg/whatsappWeb.js');
require.cache[whatsappModulePath] = {
    id: whatsappModulePath,
    filename: whatsappModulePath,
    loaded: true,
    exports: {
        bot: {},
        waitUntilBotReady: async () => {},
        disconnectBot: async () => {},
        dispatchOrderForDelivery: async (orderId, dispatchData = {}) => {
            if (dispatchData.adminRole !== undefined && dispatchData.adminRole !== 'admin') {
                throw new BaseError('Acesso negado', 403);
            }
            const existing = await orderServices.getOrderWithDetailsById(orderId);
            if (!existing) {
                throw new NotFound(`Pedido #${orderId} não encontrado.`);
            }
            if (existing.status === 'Saiu para entrega' && !dispatchData.forceResend) {
                throw new RequisicaoIncorreta(`Pedido #${orderId} já despachado.`);
            }
            const { order } = await orderServices.releaseOrderForDelivery(orderId);
            capturedDispatches.push({ orderId: order.id, dispatchData });
            return {
                orderId: order.id,
                status: order.status,
                chatId: '5527988460599@c.us',
                message: 'Despachado',
                sentMessage: {},
            };
        },
        dispatchLastCustomerOrder: async (options = {}) => {
            const lastId = await orderServices.getLastPendingOrderId();
            if (!lastId) throw new NotFound('Sem pedidos pendentes.');
            return require.cache[whatsappModulePath].exports.dispatchOrderForDelivery(lastId, options);
        },
    },
};

const app = require('../app.js');

describe('Bateria de Testes — Sanitização e Validação de Inputs (Login, Usuários e Pedidos)', () => {
    let server;
    let baseUrl;

    function buildValidCpf(offset = 0) {
        const num = 300000000 + ((Date.now() + offset * 173 + Math.floor(Math.random() * 50)) % 600000000);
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

    function formatCpfWithMask(cpf) {
        return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
    }

    const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const userCpfClean = buildValidCpf(1);
    const userCpfRaw = `  ${formatCpfWithMask(userCpfClean)}  `;
    const secondUserCpf = buildValidCpf(2);
    const adminCpf = buildValidCpf(3);
    const validAddress = {
        CEP: '29010-000',
        estado: 'es',
        rua: 'Rua das Flores',
        numero_casa: '120',
        bairro: 'Centro',
        cidade: 'Vitória',
        referencia: 'Perto da praça',
    };
    const passwordValid = 'SenhaSegura123!';

    let sanitizedUserId;
    let secondUserId;
    let adminId;
    let userToken;
    let adminToken;
    let menuItemId;
    const createdOrderIds = [];

    async function apiRequest(path, { method = 'GET', token, body } = {}) {
        const headers = {};
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        if (token) headers.authorization = `Bearer ${token}`;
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
            // Resposta textual
        }
        return { status: response.status, data };
    }

    before(async () => {
        await dataSource.sequelize.authenticate();

        const hashedAdminPw = await EncryptPassword(passwordValid);
        const admin = await dataSource.Customer.create({
            name: 'Admin Validação',
            password: hashedAdminPw,
            cpf: adminCpf,
            address: 'Rua Admin, 100 - Centro',
            phone: '27999990001',
            role: 'admin',
        });
        adminId = admin.id;

        const menuItem = await dataSource.Menu_item.create({
            name: `Temaki Validação ${uniqueSuffix}`,
            category: 'Temaki',
            ingredients: 'Salmão',
            price: 42.5,
            description: 'Item temporário para validação de pedidos',
            quantity: 1,
            stock: 20,
        });
        menuItemId = menuItem.id;

        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;

        const adminLogin = await apiRequest('/login', {
            method: 'POST',
            body: { cpf: adminCpf, password: passwordValid },
        });
        adminToken = adminLogin.data.token;
    });

    after(async () => {
        if (createdOrderIds.length > 0) {
            await dataSource.Order.destroy({ where: { id: createdOrderIds } });
        }
        if (menuItemId) {
            await dataSource.Menu_item.destroy({ where: { id: menuItemId } });
        }
        const idsToDelete = [sanitizedUserId, secondUserId, adminId].filter(Boolean);
        if (idsToDelete.length > 0) {
            await dataSource.Customer.destroy({ where: { id: idsToDelete } });
        }
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        await dataSource.sequelize.close();
    });

    describe('1. Registro de Usuário (/register e /users/) — Sanitização e Mass Assignment', () => {
        it('deve remover tags <script>/HTML, normalizar CPF/telefone/endereço e ignorar tentativa de enviar role: "admin"', async () => {
            const res = await apiRequest('/register', {
                method: 'POST',
                body: {
                    name: '  <script>alert(1)</script>João   <b>Silva</b>  ',
                    password: passwordValid,
                    repeatPassword: passwordValid,
                    cpf: userCpfRaw,
                    address: {
                        CEP: ' 29010-000 ',
                        estado: ' es ',
                        rua: '  Rua   <img src=x onerror=alert(1)> das Flores  ',
                        numero_casa: ' 120 ',
                        bairro: '<b>Centro</b>',
                        cidade: '  Vitória  ',
                        referencia: '<script>xss</script>Perto da   praça',
                    },
                    phone: '(027) 98846-0599',
                    role: 'admin',
                },
            });

            assert.equal(res.status, 201);
            assert.equal(res.data.user.name, 'João Silva');
            assert.equal(res.data.user.cpf, userCpfClean);
            assert.equal(res.data.user.phone, '27988460599');
            assert.equal(res.data.user.role, 'user');
            assert.equal(res.data.user.addresses[0].CEP, '29010000');
            assert.equal(res.data.user.addresses[0].estado, 'ES');
            assert.equal(res.data.user.addresses[0].rua, 'Rua das Flores');
            assert.equal(res.data.user.addresses[0].numero_casa, '120');
            assert.equal(res.data.user.addresses[0].bairro, 'Centro');
            assert.equal(res.data.user.addresses[0].cidade, 'Vitória');
            assert.equal(res.data.user.addresses[0].referencia, 'Perto da praça');
            sanitizedUserId = res.data.user.id;
        });

        it('deve rejeitar dados inválidos (XSS vazio, CPF inválido, senha curta/longa, DDD inválido, endereço inválido, tipo objeto)', async () => {
            const basePayload = {
                name: 'Maria Souza',
                password: passwordValid,
                repeatPassword: passwordValid,
                cpf: buildValidCpf(9),
                address: validAddress,
                phone: '27988460599',
            };

            const flippedCpf = `${basePayload.cpf.slice(0, 10)}${basePayload.cpf[10] === '0' ? '1' : '0'}`;

            const invalidCases = [
                { ...basePayload, name: '<script>evil()</script>' },
                { ...basePayload, name: '123456' },
                { ...basePayload, cpf: '111.111.111-11' },
                { ...basePayload, cpf: '00000000000' },
                { ...basePayload, cpf: '1234567890' },
                { ...basePayload, cpf: flippedCpf },
                { ...basePayload, cpf: { $ne: null } },
                { ...basePayload, cpf: 12345678909 },
                { ...basePayload, password: '123', repeatPassword: '123' },
                { ...basePayload, password: 'a'.repeat(73), repeatPassword: 'a'.repeat(73) },
                { ...basePayload, phone: '00988460599' },
                { ...basePayload, phone: '12345' },
                { ...basePayload, address: 'Rua simples texto' },
                { ...basePayload, address: { ...validAddress, CEP: '1234' } },
                { ...basePayload, address: { ...validAddress, CEP: '00000000' } },
                { ...basePayload, address: { ...validAddress, estado: '12' } },
                { ...basePayload, address: { ...validAddress, rua: 'A' } },
                { ...basePayload, address: { ...validAddress, numero_casa: '' } },
                { ...basePayload, address: { ...validAddress, bairro: '<script>x</script>' } },
                { ...basePayload, address: { ...validAddress, cidade: '1' } },
                { ...basePayload, name: { $ne: null } },
                { ...basePayload, phone: ['27988460599'] },
            ];

            for (const payload of invalidCases) {
                const res = await apiRequest('/register', { method: 'POST', body: payload });
                assert.equal(res.status, 400, `Esperava 400 para payload: ${JSON.stringify(payload)}`);
            }
        });
    });

    describe('2. Login (/login) — Sanitização e Proteção contra Injeção de Tipo', () => {
        it('deve autenticar corretamente quando o CPF ou telefone vêm com máscara, espaços ou DDI 55', async () => {
            const res = await apiRequest('/login', {
                method: 'POST',
                body: {
                    cpf: userCpfRaw,
                    password: passwordValid,
                },
            });
            assert.equal(res.status, 200);
            assert.ok(res.data.token);
            assert.equal(res.data.user.password, undefined);
            userToken = res.data.token;

            const phoneRes = await apiRequest('/login', {
                method: 'POST',
                body: {
                    phone: '+55 (27) 98846-0599',
                    password: passwordValid,
                },
            });
            assert.equal(phoneRes.status, 200);
            assert.ok(phoneRes.data.token);
            assert.equal(phoneRes.data.user.phone, '27988460599');
        });

        it('deve bloquear operator injection, CPF/telefone inválido, ambos juntos e senha acima do limite com 400', async () => {
            const badCases = [
                { cpf: { $ne: null }, password: passwordValid },
                { phone: { $ne: null }, password: passwordValid },
                { phone: ['27988460599'], password: passwordValid },
                { cpf: userCpfClean, phone: '27988460599', password: passwordValid },
                { phone: '00988460599', password: passwordValid },
                { phone: '12345', password: passwordValid },
                { cpf: userCpfClean, password: ['123456'] },
                { cpf: '111.111.111-11', password: passwordValid },
                { cpf: '12345', password: passwordValid },
                { cpf: userCpfClean, password: 'x'.repeat(129) },
                { cpf: userCpfClean, password: 'abc\0def' },
            ];

            for (const body of badCases) {
                const res = await apiRequest('/login', { method: 'POST', body });
                assert.equal(res.status, 400);
            }
        });
    });

    describe('3. Atualização e Parâmetros de Usuário (/users/:id)', () => {
        it('deve exigir autenticação (401) e rejeitar :id não numérico ou <= 0 com 400', async () => {
            const noToken = await apiRequest(`/users/${sanitizedUserId}`);
            assert.equal(noToken.status, 401);

            for (const badId of ['abc', '0', '-5', '1.5']) {
                const res = await apiRequest(`/users/${badId}`, { token: userToken });
                assert.equal(res.status, 400);
            }
        });

        it('deve bloquear tentativa de escalonar role para admin, CPF duplicado e formatos inválidos no PUT /users/:id', async () => {
            const secondRes = await apiRequest('/users/', {
                method: 'POST',
                body: {
                    name: 'Segundo Usuário',
                    password: passwordValid,
                    repeatPassword: passwordValid,
                    cpf: secondUserCpf,
                    address: validAddress,
                    phone: '27988460598',
                },
            });
            assert.equal(secondRes.status, 201);
            secondUserId = secondRes.data.user.id;

            // Apenas role não permitido -> 400
            const roleOnly = await apiRequest(`/users/${sanitizedUserId}`, {
                method: 'PUT',
                token: userToken,
                body: { role: 'admin' },
            });
            assert.equal(roleOnly.status, 400);

            // Trocar CPF sem currentPassword -> 400
            const cpfNoPw = await apiRequest(`/users/${sanitizedUserId}`, {
                method: 'PUT',
                token: userToken,
                body: { cpf: secondUserCpf },
            });
            assert.equal(cpfNoPw.status, 400);

            // CPF já pertencente a outro usuário (com currentPassword válida) -> 400
            const dupCpf = await apiRequest(`/users/${sanitizedUserId}`, {
                method: 'PUT',
                token: userToken,
                body: { cpf: secondUserCpf, currentPassword: passwordValid },
            });
            assert.equal(dupCpf.status, 400);
            assert.equal(dupCpf.data.msg, 'CPF já cadastrado');

            // Trocar telefone sem currentPassword -> 400
            const phoneNoPw = await apiRequest(`/users/${sanitizedUserId}`, {
                method: 'PUT',
                token: userToken,
                body: { phone: '(27) 99999-8888' },
            });
            assert.equal(phoneNoPw.status, 400);

            // Telefone já pertencente a outro usuário (com currentPassword válida) -> 400
            const dupPhone = await apiRequest(`/users/${sanitizedUserId}`, {
                method: 'PUT',
                token: userToken,
                body: { phone: '+55 (27) 98846-0598', currentPassword: passwordValid },
            });
            assert.equal(dupPhone.status, 400);
            assert.equal(dupPhone.data.msg, 'Telefone já cadastrado');

            // Dados válidos acompanhados de role: 'admin' -> atualiza dados limpos, mas mantém role: 'user'
            const cleanUpdate = await apiRequest(`/users/${sanitizedUserId}`, {
                method: 'PUT',
                token: userToken,
                body: {
                    name: '<b>João Atualizado</b>',
                    phone: '(27) 99999-8888',
                    currentPassword: passwordValid,
                    role: 'admin',
                },
            });
            assert.equal(cleanUpdate.status, 200);

            const checkUser = await apiRequest(`/users/${sanitizedUserId}`, { token: userToken });
            assert.equal(checkUser.status, 200);
            assert.equal(checkUser.data.name, 'João Atualizado');
            assert.equal(checkUser.data.phone, '27999998888');
            assert.equal(checkUser.data.role, 'user');
        });

        it('deve validar sanitização, zero à esquerda em CPF/CEP e entradas inválidas/IDOR em /addresses/', async () => {
            const { sanitizeCpf, sanitizeCep, isValidCpf, isValidCep } = require('../src/middlewares/inputValidator.js');
            assert.equal(sanitizeCpf('012.345.678-90'), '01234567890');
            assert.equal(isValidCpf('01234567890'), true);
            assert.equal(sanitizeCep('01001-000'), '01001000');
            assert.equal(isValidCep('01001000'), true);

            assert.equal((await apiRequest('/addresses/abc', { token: userToken })).status, 400);
            assert.equal((await apiRequest('/addresses/0', { token: userToken })).status, 400);

            const idorPost = await apiRequest('/addresses/', {
                method: 'POST',
                token: userToken,
                body: { ...validAddress, customer_id: secondUserId },
            });
            assert.equal(idorPost.status, 403);

            const badAddrCases = [
                {},
                { ...validAddress, CEP: '123' },
                { ...validAddress, CEP: '29010000', cep: '29020000' },
                { ...validAddress, estado: '123' },
                { ...validAddress, rua: '<script>x</script>' },
                { ...validAddress, numero_casa: '' },
                { ...validAddress, bairro: 'A' },
                { ...validAddress, cidade: '99' },
            ];
            for (const body of badAddrCases) {
                const res = await apiRequest('/addresses/', { method: 'POST', token: userToken, body });
                assert.equal(res.status, 400);
            }

            const cleanCreate = await apiRequest('/addresses/', {
                method: 'POST',
                token: userToken,
                body: {
                    CEP: '01001-000',
                    estado: 'sp',
                    rua: '<b>Praça da Sé</b>',
                    numero_casa: '10',
                    bairro: 'Sé',
                    cidade: 'São Paulo',
                    referencia: '<script>x</script>Marco Zero',
                },
            });
            assert.equal(cleanCreate.status, 201);
            assert.equal(cleanCreate.data.CEP, '01001000');
            assert.equal(cleanCreate.data.estado, 'SP');
            assert.equal(cleanCreate.data.rua, 'Praça da Sé');
            assert.equal(cleanCreate.data.referencia, 'Marco Zero');

            const createdAddrId = cleanCreate.data.id;
            try {
                const emptyPut = await apiRequest(`/addresses/${createdAddrId}`, {
                    method: 'PUT',
                    token: userToken,
                    body: { campoInvalido: 'x' },
                });
                assert.equal(emptyPut.status, 400);

                const okPut = await apiRequest(`/addresses/${createdAddrId}`, {
                    method: 'PUT',
                    token: userToken,
                    body: { numero_casa: '<b>15B</b>', referencia: null },
                });
                assert.equal(okPut.status, 200);
            } finally {
                await apiRequest(`/addresses/${createdAddrId}`, {
                    method: 'DELETE',
                    token: userToken,
                });
            }
        });
    });

    describe('4. Pedidos de Clientes (/pedidos/) — Sanitização e Validação', () => {
        let validOrderId;

        it('deve rejeitar :id inválido em GET/PUT/DELETE/PATCH /pedidos/:id com 400', async () => {
            assert.equal((await apiRequest('/pedidos/abc', { token: userToken })).status, 400);
            assert.equal((await apiRequest('/pedidos/0', { token: userToken })).status, 400);
            assert.equal(
                (await apiRequest('/pedidos/abc/despachar', { method: 'PATCH', token: adminToken }))
                    .status,
                400
            );
        });

        it('deve validar todos os campos inválidos no POST /pedidos/ com 400', async () => {
            const baseOrder = {
                customer_id: sanitizedUserId,
                order_items_id: menuItemId,
                order_date: new Date().toISOString(),
                total_amount: 42.5,
            };

            const badOrders = [
                { ...baseOrder, customer_id: 'abc' },
                { ...baseOrder, order_items_id: 0 },
                { ...baseOrder, total_amount: -10 },
                { ...baseOrder, total_amount: 'caro' },
                { ...baseOrder, total_amount: true },
                { ...baseOrder, order_date: 'data-invalida' },
                { ...baseOrder, status: 'Status Inventado' },
                { ...baseOrder, phone: '123' },
                { ...baseOrder, deliveryFee: -5 },
                { ...baseOrder, items: [{ name: '<script>x</script>', quantity: 1 }] },
            ];

            for (const body of badOrders) {
                const res = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para pedido: ${JSON.stringify(body)}`);
            }
        });

        it('deve criar pedido válido vinculando customer_id ao JWT e calculando total_amount no servidor', async () => {
            const res = await apiRequest('/pedidos/', {
                method: 'POST',
                token: userToken,
                body: {
                    order_items_id: menuItemId,
                    quantity: 2,
                    total_amount: 0.01,
                    address: '<script>xss</script>Rua Limpa, 99',
                },
            });
            assert.equal(res.status, 201);
            assert.equal(res.data.customer_id, sanitizedUserId);
            assert.equal(res.data.total_amount, 85);
            assert.equal(res.data.status, 'Pendente');
            assert.ok(res.data.order_date);
            validOrderId = res.data.id;
            createdOrderIds.push(validOrderId);
        });

        it('deve validar PUT /pedidos/:id (admin), bloquear sobrescrita de phone e sanitizar textos opcionais no despacho', async () => {
            const badPut = await apiRequest(`/pedidos/${validOrderId}`, {
                method: 'PUT',
                token: adminToken,
                body: { status: 'Invalido' },
            });
            assert.equal(badPut.status, 400);

            const noAllowedFields = await apiRequest(`/pedidos/${validOrderId}`, {
                method: 'PUT',
                token: adminToken,
                body: { campoDesconhecido: 123 },
            });
            assert.equal(noAllowedFields.status, 400);

            const badNotesType = await apiRequest(`/pedidos/${validOrderId}`, {
                method: 'PUT',
                token: adminToken,
                body: { notes: ['invalido'] },
            });
            assert.equal(badNotesType.status, 400);

            const tooLongNotes = await apiRequest(`/pedidos/${validOrderId}`, {
                method: 'PUT',
                token: adminToken,
                body: { notes: 'a'.repeat(1001) },
            });
            assert.equal(tooLongNotes.status, 400);

            const sanitizedNotesPut = await apiRequest(`/pedidos/${validOrderId}`, {
                method: 'PUT',
                token: adminToken,
                body: { notes: '<script>x</script>Sem cebolinha' },
            });
            assert.equal(sanitizedNotesPut.status, 200);
            const checkedOrder = await apiRequest(`/pedidos/${validOrderId}`, { token: adminToken });
            assert.equal(checkedOrder.data.notes, 'Sem cebolinha');

            const badDispatchPhone = await apiRequest(`/pedidos/${validOrderId}/despachar`, {
                method: 'PATCH',
                token: adminToken,
                body: { phone: '999' },
            });
            assert.equal(badDispatchPhone.status, 400);

            const overridePhoneAttempt = await apiRequest(`/pedidos/${validOrderId}/despachar`, {
                method: 'PATCH',
                token: adminToken,
                body: { phone: '27988460599' },
            });
            assert.equal(overridePhoneAttempt.status, 400);

            const cleanDispatch = await apiRequest(`/pedidos/${validOrderId}/despachar`, {
                method: 'PATCH',
                token: adminToken,
                body: {
                    courierName: '<script>alert(1)</script><b>Carlos   Entregador</b>',
                    estimatedTime: '20 minutos',
                },
            });
            assert.equal(cleanDispatch.status, 200);
            assert.equal(capturedDispatches.length, 1);
            assert.equal(capturedDispatches[0].dispatchData.courierName, 'Carlos Entregador');
            assert.equal(capturedDispatches[0].dispatchData.estimatedTime, '20 minutos');
            assert.equal(capturedDispatches[0].dispatchData.phone, undefined);
        });

        it('deve sanitizar e normalizar payment_method/paymentMethod no req.body e rejeitar formas inválidas (400)', async () => {
            const normalizationCases = [
                { body: { order_items_id: menuItemId, payment_method: '  <b>pix</b>  ' }, expected: 'Pix' },
                { body: { order_items_id: menuItemId, payment_method: 'cartao de credito' }, expected: 'Cartão Crédito' },
                { body: { order_items_id: menuItemId, payment_method: 'CARTAO DEBITO' }, expected: 'Cartão Débito' },
                { body: { order_items_id: menuItemId, payment_method: 'cartão crédito e débito' }, expected: 'Cartão Crédito e Débito' },
                { body: { order_items_id: menuItemId, payment_method: 'VOUCHER' }, expected: 'Voucher' },
                { body: { order_items_id: menuItemId, payment_method: 'dinheiro' }, expected: 'Dinheiro' },
                { body: { order_items_id: menuItemId, paymentMethod: 'Voucher' }, expected: 'Voucher' },
            ];

            for (const testCase of normalizationCases) {
                const res = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body: testCase.body,
                });
                assert.equal(res.status, 201, `Esperava 201 para ${JSON.stringify(testCase.body)}`);
                assert.equal(res.data.payment_method, testCase.expected);
                createdOrderIds.push(res.data.id);
            }

            const invalidPaymentPayloads = [
                { order_items_id: menuItemId, payment_method: 'Boleto' },
                { order_items_id: menuItemId, payment_method: 'Fiado' },
                { order_items_id: menuItemId, payment_method: '' },
                { order_items_id: menuItemId, payment_method: '   ' },
                { order_items_id: menuItemId, payment_method: '<script>alert(1)</script>' },
                { order_items_id: menuItemId, payment_method: 123 },
                { order_items_id: menuItemId, payment_method: true },
                { order_items_id: menuItemId, payment_method: null },
                { order_items_id: menuItemId, payment_method: ['Pix'] },
                { order_items_id: menuItemId, payment_method: { metodo: 'Pix' } },
                { order_items_id: menuItemId, payment_method: 'Pix', paymentMethod: 'Dinheiro' },
            ];

            for (const body of invalidPaymentPayloads) {
                const res = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para payment_method: ${JSON.stringify(body)}`);
            }
        });
    });

    describe('5. Cardápio (/menu/), Bytes UTF-8 no Bcrypt e Borda HTTP (400/413)', () => {
        it('deve validar :id e inputs de POST/PUT /menu/ bloqueando mass assignment e valores inválidos', async () => {
            const badMenuId = await apiRequest('/menu/abc');
            assert.equal(badMenuId.status, 400);

            const invalidMenuPayloads = [
                { name: 'Item Preço Zero', price: 0 },
                { name: 'Item Preço Negativo', price: -15.5 },
                { name: 'Item Estoque Negativo', price: 20, stock: -1 },
                { name: '<script>x</script>', price: 20 },
            ];
            for (const body of invalidMenuPayloads) {
                const res = await apiRequest('/menu/', {
                    method: 'POST',
                    token: adminToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para menu: ${JSON.stringify(body)}`);
            }

            const createdMenu = await apiRequest('/menu/', {
                method: 'POST',
                token: adminToken,
                body: {
                    id: 9999,
                    name: '<b>Hot   Roll Especial</b>',
                    category: 'Fritos',
                    ingredients: 'Salmão e cream cheese',
                    price: '34.556',
                    stock: 15,
                },
            });
            assert.equal(createdMenu.status, 201);
            assert.notEqual(createdMenu.data.id, 9999);
            assert.equal(createdMenu.data.name, 'Hot Roll Especial');
            assert.equal(createdMenu.data.price, 34.56);

            const extraMenuId = createdMenu.data.id;
            try {
                const noAllowedPut = await apiRequest(`/menu/${extraMenuId}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { id: 1, campoDesconhecido: 'x' },
                });
                assert.equal(noAllowedPut.status, 400);
            } finally {
                await apiRequest(`/menu/${extraMenuId}`, {
                    method: 'DELETE',
                    token: adminToken,
                });
            }
        });

        it('deve validar e sanitizar /menu-images/, /menu/:id/images e images aninhadas em /menu/', async () => {
            const badImgId = await apiRequest('/menu-images/abc');
            assert.equal(badImgId.status, 400);

            const badQuery = await apiRequest('/menu-images/?menu_item_id=0');
            assert.equal(badQuery.status, 400);

            const invalidImagePayloads = [
                { menu_item_id: menuItemId, url: 'javascript:alert(1)' },
                { menu_item_id: menuItemId, url: 'data:text/html,<script>alert(1)</script>' },
                { menu_item_id: menuItemId, url: '//evil.com/a.png' },
                { menu_item_id: menuItemId, url: '/images/../../etc/passwd' },
                { menu_item_id: menuItemId, url: '/images/%2e%2e/etc/passwd' },
                { menu_item_id: menuItemId, url: 'https://cdn.example.com/<script>.png' },
                { menu_item_id: menuItemId, url: 'https://cdn.example.com/foto com espaco.png' },
                { menu_item_id: menuItemId, url: 'https://cdn.example.com/ok.png', is_primary: 'sim' },
                {
                    menu_item_id: menuItemId,
                    url: 'https://cdn.example.com/a.png',
                    image_url: 'https://cdn.example.com/b.png',
                },
            ];

            for (const body of invalidImagePayloads) {
                const res = await apiRequest('/menu-images/', {
                    method: 'POST',
                    token: adminToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para imagem: ${JSON.stringify(body)}`);
            }

            // Conflito entre :id da rota aninhada e menu_item_id no corpo
            const conflictNested = await apiRequest(`/menu/${menuItemId}/images`, {
                method: 'POST',
                token: adminToken,
                body: {
                    menu_item_id: menuItemId + 1,
                    url: 'https://cdn.example.com/ok.png',
                },
            });
            assert.equal(conflictNested.status, 400);

            // Validação de imagens aninhadas inválidas no POST /menu/
            const invalidNestedMenuPayloads = [
                {
                    name: 'Sushi URL Invalida',
                    price: 30,
                    image_url: 'javascript:alert(1)',
                },
                {
                    name: 'Sushi Duas Primarias',
                    price: 30,
                    images: [
                        { url: 'https://cdn.example.com/1.png', is_primary: true },
                        { url: 'https://cdn.example.com/2.png', is_primary: true },
                    ],
                },
                {
                    name: 'Sushi Conflito Campos',
                    price: 30,
                    image_url: 'https://cdn.example.com/1.png',
                    images: ['https://cdn.example.com/2.png'],
                },
            ];
            for (const body of invalidNestedMenuPayloads) {
                const res = await apiRequest('/menu/', {
                    method: 'POST',
                    token: adminToken,
                    body,
                });
                assert.equal(res.status, 400);
            }

            // Sanitização de URL, bloqueio de mass assignment de id e rejeição de campos removidos (alt_text/display_order)
            let createdImageId = null;
            try {
                const sanitizedRes = await apiRequest('/menu-images/', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        id: 9999,
                        menu_item_id: menuItemId,
                        url: '  https://cdn.example.com/temaki-valido.png  ',
                        is_primary: true,
                    },
                });
                assert.equal(sanitizedRes.status, 201);
                createdImageId = sanitizedRes.data.id;
                assert.notEqual(createdImageId, 9999);
                assert.equal(sanitizedRes.data.url, 'https://cdn.example.com/temaki-valido.png');
                assert.equal(sanitizedRes.data.is_primary, true);

                const emptyUpdate = await apiRequest(`/menu-images/${createdImageId}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { id: 1, alt_text: 'ignorado', display_order: 2 },
                });
                assert.equal(emptyUpdate.status, 400);
            } finally {
                if (createdImageId) {
                    await apiRequest(`/menu-images/${createdImageId}`, {
                        method: 'DELETE',
                        token: adminToken,
                    });
                }
            }
        });

        it('deve bloquear senha com mais de 72 bytes UTF-8, JSON malformado (400) e payload > 16kb (413)', async () => {
            const emojiPw = '😀'.repeat(20); // 20 chars, mas 80 bytes UTF-8 (> 72)
            const regRes = await apiRequest('/register', {
                method: 'POST',
                body: {
                    name: 'Teste UTF8',
                    password: emojiPw,
                    repeatPassword: emojiPw,
                    cpf: buildValidCpf(11),
                    address: validAddress,
                    phone: '27988460599',
                },
            });
            assert.equal(regRes.status, 400);

            const loginUtf8 = await apiRequest('/login', {
                method: 'POST',
                body: { cpf: userCpfClean, password: emojiPw },
            });
            assert.equal(loginUtf8.status, 400);

            const malformedRes = await fetch(`${baseUrl}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{"cpf":',
            });
            assert.equal(malformedRes.status, 400);
            const malformedJson = await malformedRes.json();
            assert.equal(malformedJson.status, 400);

            const largeRes = await apiRequest('/login', {
                method: 'POST',
                body: { cpf: userCpfClean, password: 'a'.repeat(20000) },
            });
            assert.equal(largeRes.status, 413);
        });

        it('deve validar, sanitizar e rejeitar conflitos ou mass assignment em /units/ e /menu/pecas', async () => {
            // Query inválida em GET /units/ e GET /menu/pecas
            assert.equal((await apiRequest('/units/?category=')).status, 400);
            assert.equal((await apiRequest('/units/?categoria=%20')).status, 400);
            assert.equal((await apiRequest('/units/?category=Joy&categoria=Hot')).status, 400);
            assert.equal((await apiRequest('/menu/pecas?category=')).status, 400);
            assert.equal((await apiRequest('/menu/pecas?categoria=%20')).status, 400);
            assert.equal((await apiRequest('/menu/pecas?category=Joy&categoria=Hot')).status, 400);

            const invalidUnitPayloads = [
                {},
                { category: 'Joy', name: 'Joy Salmão' },
                { name: 'Joy Salmão', price: 4.2 },
                { category: 'Joy', price: 4.2 },
                { category: 'Joy', name: 'Joy Salmão', price: 0 },
                { category: 'Joy', name: 'Joy Salmão', price: -3.5 },
                { category: 'Joy', name: 'Joy Salmão', price: 'caro' },
                { category: '1234', name: 'Joy Salmão', price: 4.2 },
                { category: 'Joy', name: '1', price: 4.2 },
                { category: 'Joy', categoria: 'Hot', name: 'Joy Salmão', price: 4.2 },
                { category: 'Joy', name: 'Joy Salmão', nome: 'Joy Cream Cheese', price: 4.2 },
                { category: 'Joy', name: 'Joy Salmão', price: 4.2, preco: 4.5 },
            ];

            for (const body of invalidUnitPayloads) {
                const res = await apiRequest('/units/', {
                    method: 'POST',
                    token: adminToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para unidade em /units/: ${JSON.stringify(body)}`);

                const resPecas = await apiRequest('/menu/pecas', {
                    method: 'POST',
                    token: adminToken,
                    body,
                });
                assert.equal(resPecas.status, 400, `Esperava 400 para unidade em /menu/pecas: ${JSON.stringify(body)}`);
            }

            let createdUnitId = null;
            try {
                // Sanitiza HTML/XSS e ignora mass assignment de id em /menu/pecas
                const createdRes = await apiRequest('/menu/pecas', {
                    method: 'POST',
                    token: adminToken,
                    body: {
                        id: 99999,
                        categoria: '<b>Hot</b> Especial',
                        nome: 'Hot Salmão <script>alert(1)</script>Especial',
                        preco: '4.10',
                    },
                });
                assert.equal(createdRes.status, 201);
                createdUnitId = createdRes.data.id;
                assert.notEqual(createdUnitId, 99999);
                assert.equal(createdRes.data.category, 'Hot Especial');
                assert.equal(createdRes.data.name, 'Hot Salmão Especial');
                assert.equal(createdRes.data.price, 4.1);

                // PUT sem nenhum campo válido permitido na whitelist -> 400
                const emptyUpdate = await apiRequest(`/units/${createdUnitId}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { id: 1, stock: 99, role: 'admin' },
                });
                assert.equal(emptyUpdate.status, 400);

                const emptyUpdatePecas = await apiRequest(`/menu/pecas/${createdUnitId}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: { id: 1, stock: 99, role: 'admin' },
                });
                assert.equal(emptyUpdatePecas.status, 400);
            } finally {
                if (createdUnitId) {
                    await dataSource.Unit.destroy({ where: { id: createdUnitId } }).catch(() => {});
                }
            }
        });

        it('deve validar query de paginação (?page/?limit) e entradas inválidas de order_items no POST /pedidos/', async () => {
            for (const badPagination of [
                '/menu/?page=0',
                '/menu/?page=-1',
                '/menu/?page=abc',
                '/menu/?limit=0',
                '/menu/?limit=101',
                '/menu/?limit=10&limit=20',
                '/pedidos/?page=0',
                '/users/?limit=abc',
            ]) {
                const token = badPagination.startsWith('/menu') ? undefined : adminToken;
                assert.equal((await apiRequest(badPagination, { token })).status, 400, badPagination);
            }

            const badOrderItemsPayloads = [
                { order_items: [] },
                { order_items: 'invalido' },
                { order_items: [{ quantity: 1 }] },
                { order_items: [{ menu_item_id: 0, quantity: 1 }] },
                { order_items: [{ menu_item_id: menuItemId, quantity: 0 }] },
                { order_items: [{ menu_item_id: menuItemId, quantity: -2 }] },
                { order_items: [{ menu_item_id: menuItemId, order_items_id: menuItemId + 1 }] },
                { order_items: [{ menu_item_id: menuItemId }], order_items_id: menuItemId },
            ];
            for (const body of badOrderItemsPayloads) {
                const res = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para order_items: ${JSON.stringify(body)}`);
            }
        });

        it('deve validar entradas inválidas de relatos de erro (/error-reports/) e perfil de dispositivo (/error-reports/my-device)', async () => {
            const badDevicePayloads = [
                {},
                { device_type: 'A', connection_type: 'Wi-Fi', carrier_or_provider: 'Vivo' },
                { device_type: 'Android', connection_type: 'Satélite', carrier_or_provider: 'Vivo' },
                { device_type: 'Android', connection_type: 'Wi-Fi', carrier_or_provider: 'X' },
            ];
            for (const body of badDevicePayloads) {
                const res = await apiRequest('/error-reports/my-device', {
                    method: 'PUT',
                    token: userToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para my-device: ${JSON.stringify(body)}`);
            }

            const badReportPayloads = [
                {},
                { error_type: 'Bot', comment: 'Erro qualquer no sistema', device_type: 'iPhone', connection_type: 'Wi-Fi', carrier_or_provider: 'Vivo' },
                { error_type: 'Login', comment: 'Oi', device_type: 'iPhone', connection_type: 'Wi-Fi', carrier_or_provider: 'Vivo' },
                { error_type: 'Login', comment: 'Não consegui fazer login pelo CPF.' },
                { error_type: 'Cadastro', comment: 'Erro no cadastro de endereço.', device_type: 'Android', connection_type: '3G Invalido', carrier_or_provider: 'TIM' },
            ];
            for (const body of badReportPayloads) {
                const res = await apiRequest('/error-reports/', {
                    method: 'POST',
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para error-report: ${JSON.stringify(body)}`);
            }

            assert.equal(
                (await apiRequest('/error-reports/?error_type=Invalido', { token: adminToken })).status,
                400
            );
            assert.equal(
                (await apiRequest('/error-reports/?status=Invalido', { token: adminToken })).status,
                400
            );
            assert.equal(
                (await apiRequest('/error-reports/abc', { token: adminToken })).status,
                400
            );
        });

        it('deve validar entradas inválidas de taxas de entrega (/delivery-fees/), CEP (/cep/:cep) e nome de endereço (/addresses/) (T6, T9)', async () => {
            // T6: Validação/sanitização em /delivery-fees/ e /cep/:cep
            const badFeePayloads = [
                {},
                { cidade: 'Vitória', bairro: 'Centro', regiao: 'I - Centro', taxa: -5 },
                { cidade: 'Vitória', bairro: '<script>x</script>', regiao: 'I - Centro', taxa: 10 },
                { cidade: 'Vitória', bairro: 'Centro Novo', regiao: 'I - Centro', fee: 10, taxa: 12 },
                { cidade: 'Cidade Inexistente', bairro: 'Bairro Qualquer', regiao: 'Região X', taxa: 10 },
            ];
            for (const body of badFeePayloads) {
                const res = await apiRequest('/delivery-fees/', {
                    method: 'POST',
                    token: adminToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para delivery-fee: ${JSON.stringify(body)}`);
            }

            assert.equal((await apiRequest('/delivery-fees/abc')).status, 400);
            assert.equal((await apiRequest('/delivery-fees/0')).status, 400);
            assert.equal((await apiRequest('/cep/abc')).status, 400);
            assert.equal((await apiRequest('/cep/00000000')).status, 400);

            // T9: Sanitização e validação de name/apelido/label em /addresses/
            const badAddrNamePayloads = [
                { ...validAddress, name: 'A' },
                { ...validAddress, name: '<script>x</script>' },
                { ...validAddress, name: 'Casa', apelido: 'Trabalho' },
            ];
            for (const body of badAddrNamePayloads) {
                const res = await apiRequest('/addresses/', {
                    method: 'POST',
                    token: userToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para nome do endereço: ${JSON.stringify(body)}`);
            }
        });

        it('deve validar entradas de is_preorder, preorder_note, /store/status e /pedidos/dashboard', async () => {
            const badPreorderPayloads = [
                { order_items_id: menuItemId, is_preorder: 'sim' },
                { order_items_id: menuItemId, is_preorder: 123 },
                { order_items_id: menuItemId, is_preorder: true, preorder_note: ['lista'] },
                { order_items_id: menuItemId, is_preorder: true, preorder_note: 'a'.repeat(256) },
            ];
            for (const body of badPreorderPayloads) {
                const res = await apiRequest('/pedidos/', {
                    method: 'POST',
                    token: userToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para encomenda inválida: ${JSON.stringify(body)}`);
            }

            const badStorePayloads = [
                {},
                { is_open: 'false' },
                { is_open: 1 },
                { is_open: false, closed_message: 'a'.repeat(256) },
            ];
            for (const body of badStorePayloads) {
                const res = await apiRequest('/store/status', {
                    method: 'PUT',
                    token: adminToken,
                    body,
                });
                assert.equal(res.status, 400, `Esperava 400 para /store/status: ${JSON.stringify(body)}`);
            }

            assert.equal(
                (await apiRequest('/pedidos/dashboard?period=bimestral', { token: adminToken })).status,
                400
            );
            assert.equal(
                (await apiRequest('/pedidos/dashboard?date=2026-13-45', { token: adminToken })).status,
                400
            );

            for (const badOrderQuery of [
                '/pedidos/?hours=0',
                '/pedidos/?hours=-1',
                '/pedidos/?hours=abc',
                '/pedidos/?date=2026-02-30',
                '/pedidos/?date=2026-12-06&hours=2',
                '/pedidos/?order_id=abc',
                '/pedidos/?order_id=0',
                '/pedidos/?scope=invalido',
                '/pedidos/?include_history=talvez',
                '/pedidos/?hours=1&hours=2',
            ]) {
                assert.equal(
                    (await apiRequest(badOrderQuery, { token: adminToken })).status,
                    400,
                    `Esperava 400 para ${badOrderQuery}`
                );
            }

            for (const badCustomerQuery of [
                '/users/?order_id=abc',
                '/users/?order_id=0',
                '/users/?search=a&search=b',
            ]) {
                assert.equal(
                    (await apiRequest(badCustomerQuery, { token: adminToken })).status,
                    400,
                    `Esperava 400 para ${badCustomerQuery}`
                );
            }

            for (const badMenuQuery of [
                '/menu/?search=a&search=b',
                '/menu/?search=salmao&q=atum',
                '/menu/?search=%3Cscript%3E%3C%2Fscript%3E',
                `/menu/?search=${'a'.repeat(121)}`,
            ]) {
                assert.equal(
                    (await apiRequest(badMenuQuery)).status,
                    400,
                    `Esperava 400 para ${badMenuQuery}`
                );
            }
        });

        it('deve validar sanitizePhone (0055/055/550/DDD 55) e novos validadores de OTP, busca admin e PDV', () => {
            const {
                sanitizePhone,
                validateForgotPasswordInput,
                validateResetPasswordInput,
                validateAdminCustomerSearchQuery,
                validateResendWhatsAppInput,
                validateCreateOrderInput,
            } = require('../src/middlewares/inputValidator.js');

            assert.equal(sanitizePhone('005527988460527'), '27988460527');
            assert.equal(sanitizePhone('05527988460527'), '27988460527');
            assert.equal(sanitizePhone('+55 027 98846-0527'), '27988460527');
            assert.equal(sanitizePhone('55998877665'), '55998877665');
            assert.equal(sanitizePhone('+55 (55) 99887-7665'), '55998877665');

            const runMw = (mw, req) =>
                new Promise((resolve) => {
                    mw(req, {}, (err) => resolve({ err: err || null, req }));
                });

            // Forgot password
            return Promise.resolve().then(async () => {
                const okForgot = await runMw(validateForgotPasswordInput, {
                    body: { phone: '+55 (55) 99887-7665' },
                });
                assert.equal(okForgot.err, null);
                assert.equal(okForgot.req.body.phone, '55998877665');

                const badForgot = await runMw(validateForgotPasswordInput, {
                    body: { phone: '123' },
                });
                assert.equal(badForgot.err?.status, 400);

                // Reset password
                const okReset = await runMw(validateResetPasswordInput, {
                    body: {
                        phone: '55998877665',
                        code: '123456',
                        newPassword: 'SenhaForte123!',
                        repeatPassword: 'SenhaForte123!',
                    },
                });
                assert.equal(okReset.err, null);

                const badResetCode = await runMw(validateResetPasswordInput, {
                    body: { phone: '55998877665', code: '12ab', newPassword: 'SenhaForte123!' },
                });
                assert.equal(badResetCode.err?.status, 400);

                // Admin customer search
                const okSearch = await runMw(validateAdminCustomerSearchQuery, {
                    query: { q: '  Lu  ' },
                });
                assert.equal(okSearch.err, null);
                assert.equal(okSearch.req.adminCustomerSearchQuery, 'Lu');

                const badSearch = await runMw(validateAdminCustomerSearchQuery, { query: {} });
                assert.equal(badSearch.err?.status, 400);

                // Resend WhatsApp
                const okResend = await runMw(validateResendWhatsAppInput, { body: { type: 'dispatch' } });
                assert.equal(okResend.err, null);
                assert.equal(okResend.req.body.type, 'dispatch');

                const badResend = await runMw(validateResendWhatsAppInput, { body: { type: 'promo' } });
                assert.equal(badResend.err?.status, 400);

                // PDV order input (origin + customer + delivery_address_data sem address_id)
                const okPdv = await runMw(validateCreateOrderInput, {
                    body: {
                        origin: 'pdv',
                        order_type: 'delivery',
                        payment_method: 'Dinheiro',
                        customer: { name: 'Maria PDV', phone: '(55) 99123-4567' },
                        delivery_address_data: { CEP: '29010-000', numero_casa: '120' },
                        order_items: [{ menu_item_id: 1, quantity: 1 }],
                    },
                });
                assert.equal(okPdv.err, null);
                assert.equal(okPdv.req.body.origin, 'pdv');
                assert.equal(okPdv.req.body.customer.phone, '55991234567');
                assert.equal(okPdv.req.body.delivery_address_data.CEP, '29010000');
            });
        });
    });
});
