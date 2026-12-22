const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const Module = require('node:module');

const dataSource = require('../src/models');
const { EncryptPassword } = require('../src/cfg/bcryptHash.js');

const mockWhatsAppState = {
    getNumberIdCalls: [],
    sendMessageCalls: [],
    numberExists: true,
    resolvedJidSuffix: '@lid',
};

// Intercepta whatsapp-web.js e puppeteer antes de carregar whatsappWeb.js
// para evitar qualquer conexão ao navegador ativo via DevToolsActivePort
const origLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'puppeteer') {
        return {
            connect: async () => {
                throw new Error('Mock: não anexar ao navegador real durante os testes');
            },
        };
    }

    if (request === 'whatsapp-web.js') {
        class MockClient extends EventEmitter {
            constructor() {
                super();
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
                mockWhatsAppState.getNumberIdCalls.push(digits);
                if (!mockWhatsAppState.numberExists) return null;
                const serialized =
                    mockWhatsAppState.resolvedJidSuffix === '@lid'
                        ? '2310776348749@lid'
                        : `${digits}@c.us`;
                return { _serialized: serialized };
            }

            async sendMessage(chatId, text, options = {}) {
                mockWhatsAppState.sendMessageCalls.push({ chatId, text, options });
                return { id: { _serialized: `mock-${mockWhatsAppState.sendMessageCalls.length}` }, body: text };
            }
        }

        class MockLocalAuth {}
        return { Client: MockClient, LocalAuth: MockLocalAuth };
    }

    return origLoad.apply(this, arguments);
};

const {
    bot,
    sendCustomerOrder,
    sendRandomCustomerOrder,
    dispatchOrderForDelivery,
    dispatchLastCustomerOrder,
    sendTextMessage,
    formatOrderMessage,
    formatDispatchMessage,
    waitUntilBotReady,
    disconnectBot,
    resolveWhatsAppChatId,
    formatPhoneDisplay,
} = require('../src/cfg/whatsappWeb.js');

describe('Bateria de Testes — Bot do WhatsApp (whatsappWeb.js)', () => {
    const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    let testCustomerId;
    let testMenuItemId;
    let firstOrderId;
    let secondOrderId;

    before(async () => {
        await dataSource.sequelize.authenticate();
        await waitUntilBotReady(5000);

        const cpfDigits = (() => {
            const num = 400000000 + (Date.now() % 500000000);
            const digits = String(num).slice(0, 9).split('').map(Number);
            let s1 = 0;
            for (let i = 0; i < 9; i++) s1 += digits[i] * (10 - i);
            let d1 = (s1 * 10) % 11;
            if (d1 === 10) d1 = 0;
            const ten = [...digits, d1];
            let s2 = 0;
            for (let i = 0; i < 10; i++) s2 += ten[i] * (11 - i);
            let d2 = (s2 * 10) % 11;
            if (d2 === 10) d2 = 0;
            return `${digits.join('')}${d1}${d2}`;
        })();

        const hashedPw = await EncryptPassword('TesteBot123!');
        const customer = await dataSource.Customer.create({
            name: 'Cliente Bot Teste',
            password: hashedPw,
            email: `bot.teste.${uniqueSuffix}@shima.test`,
            cpf: cpfDigits,
            address: 'Av. Nossa Senhora da Penha, 500 - Praia do Canto',
            phone: '27988460599',
            role: 'user',
        });
        testCustomerId = customer.id;

        const menuItem = await dataSource.Menu_item.create({
            name: `Temaki Teste Bot ${uniqueSuffix}`,
            category: 'Temaki',
            ingredients: 'Salmão fresco e cream cheese',
            price: 35.0,
            description: 'Item temporário para suíte do bot',
            quantity: 1,
            stock: 50,
        });
        testMenuItemId = menuItem.id;

        // Cria 2 pedidos temporários reais no MySQL (segundo com total_amount = 70.0 para testar inferência 2x)
        const order1 = await dataSource.Order.create({
            customer_id: testCustomerId,
            order_date: new Date('2026-11-25T17:10:00Z'),
            order_items_id: testMenuItemId,
            total_amount: 35.0,
            status: 'Em preparo',
        });
        const order2 = await dataSource.Order.create({
            customer_id: testCustomerId,
            order_date: new Date('2026-11-25T17:20:00Z'),
            order_items_id: testMenuItemId,
            total_amount: 70.0,
            status: 'Em preparo',
        });
        firstOrderId = order1.id;
        secondOrderId = order2.id;
    });

    beforeEach(() => {
        mockWhatsAppState.getNumberIdCalls.length = 0;
        mockWhatsAppState.sendMessageCalls.length = 0;
        mockWhatsAppState.numberExists = true;
        mockWhatsAppState.resolvedJidSuffix = '@lid';
        bot.info = { wid: { _serialized: '5527999999999@c.us' } };
        bot.pupPage = {};
    });

    after(async () => {
        const orderIds = [firstOrderId, secondOrderId].filter(Boolean);
        if (orderIds.length > 0) {
            await dataSource.Order.destroy({ where: { id: orderIds } });
        }
        if (testMenuItemId) {
            await dataSource.Menu_item.destroy({ where: { id: testMenuItemId } });
        }
        if (testCustomerId) {
            await dataSource.Customer.destroy({ where: { id: testCustomerId } });
        }
        await disconnectBot().catch(() => {});
        await dataSource.sequelize.close();
    });

    describe('1. Formatação de mensagens (formatOrderMessage e formatDispatchMessage)', () => {
        it('formatOrderMessage deve incluir os 9 campos, inferir quantidade, formatar telefone e entrega grátis', () => {
            const sampleOrder = {
                id: 77,
                order_date: new Date('2026-11-25T17:10:00Z'),
                total_amount: 70.0,
                Customer: {
                    name: 'Maria Clara',
                    phone: '27988460599',
                    address: 'Rua das Palmeiras, 300 - Centro',
                },
                Menu_item: {
                    name: 'Temaki Salmão',
                    price: 35.0,
                },
            };

            const freeDeliveryMsg = formatOrderMessage(sampleOrder, {
                addressNumber: 'Apto 101',
                estimatedTime: 35,
                deliveryFee: 0,
            });

            for (const expected of [
                '🍣 *Shimã Sushi — Confirmação de Pedido*',
                '#77',
                'Maria Clara',
                '(27) 98846-0599',
                'Rua das Palmeiras, 300 - Centro, Nº Apto 101',
                '2x Temaki Salmão (R$ 35,00)',
                '25/11/2026 às 14:10',
                '35 minutos',
                'R$ 70,00',
                'Grátis (R$ 0,00)',
            ]) {
                assert.ok(freeDeliveryMsg.includes(expected), `Esperava encontrar: ${expected}`);
            }

            const multiItemPaidMsg = formatOrderMessage(sampleOrder, {
                items: [
                    { name: 'Combo Prime', quantity: 1, price: 189.9 },
                    { name: 'Coca-Cola', quantity: 2, price: 7.5 },
                ],
                subtotal: 204.9,
                deliveryFee: 8.9,
                estimatedTime: '45 a 55 minutos',
            });
            assert.ok(multiItemPaidMsg.includes('1x Combo Prime (R$ 189,90)'));
            assert.ok(multiItemPaidMsg.includes('2x Coca-Cola (R$ 7,50)'));
            assert.ok(multiItemPaidMsg.includes('R$ 8,90'));
            assert.ok(multiItemPaidMsg.includes('R$ 213,80'));
        });

        it('formatDispatchMessage deve formatar aviso de saída para entrega com entregador opcional e previsão', () => {
            const sampleOrder = {
                id: 88,
                status: 'Saiu para entrega',
                total_amount: 68.9,
                Customer: {
                    name: 'Juliana Pereira',
                    phone: '27988460599',
                    address: 'Av. Atlântica, 980',
                },
                Menu_item: { name: 'Combo Individual', price: 68.9 },
            };

            const defaultMsg = formatDispatchMessage(sampleOrder);
            assert.ok(defaultMsg.includes('🛵 *Shimã Sushi — Pedido Saiu para Entrega!*'));
            assert.ok(defaultMsg.includes('📌 *Status:* Saiu para entrega'));
            assert.ok(defaultMsg.includes('⏱️ *Previsão de chegada:* 20 a 30 minutos'));
            assert.ok(!defaultMsg.includes('Entregador:'));

            const withCourierMsg = formatDispatchMessage(sampleOrder, {
                courierName: 'Carlos Motoboy',
                estimatedTime: '15 minutos',
            });
            assert.ok(withCourierMsg.includes('🏍️ *Entregador:* Carlos Motoboy'));
            assert.ok(withCourierMsg.includes('⏱️ *Previsão de chegada:* 15 minutos'));
        });

        it('formatOrderMessage e formatDispatchMessage devem exibir a forma de pagamento do pedido e aceitar override opcional', () => {
            const sampleOrder = {
                id: 99,
                status: 'Em preparo',
                order_date: new Date('2026-11-25T17:10:00Z'),
                total_amount: 85.0,
                payment_method: 'Cartão Crédito',
                Customer: {
                    name: 'Lucas Andrade',
                    phone: '27988460599',
                    address: 'Av. Beira Mar, 400',
                },
                Menu_item: { name: 'Combinado Especial', price: 85.0 },
            };

            const orderMsg = formatOrderMessage(sampleOrder);
            assert.ok(orderMsg.includes('💳 *Forma de pagamento:* Cartão Crédito'));

            const orderOverrideMsg = formatOrderMessage(sampleOrder, { payment_method: 'Voucher' });
            assert.ok(orderOverrideMsg.includes('💳 *Forma de pagamento:* Voucher'));

            const dispatchMsg = formatDispatchMessage(sampleOrder);
            assert.ok(dispatchMsg.includes('💳 *Forma de pagamento:* Cartão Crédito'));

            const dispatchOverrideMsg = formatDispatchMessage(sampleOrder, { paymentMethod: 'Dinheiro' });
            assert.ok(dispatchOverrideMsg.includes('💳 *Forma de pagamento:* Dinheiro'));
        });

        it('formatOrderMessage e formatDispatchMessage devem exibir endereço do pedido, taxa real sem dupla contagem e "A combinar"', () => {
            const coveredOrder = {
                id: 101,
                status: 'Confirmado',
                order_date: new Date('2026-12-01T18:00:00Z'),
                total_amount: 78.9,
                delivery_fee: 14.0,
                delivery_fee_to_be_arranged: false,
                delivery_address: '[Trabalho] Av. Dante Michelini, 1500 - Jardim Camburi, Vitória/ES - CEP 29090010',
                payment_method: 'Pix',
                Customer: {
                    name: 'Cliente Taxa Jardim Camburi',
                    phone: '27988460599',
                    address: 'Rua Outro Endereço, 10 - Centro',
                },
                Menu_item: { name: 'Combo Salmão', price: 64.9 },
            };

            const coveredOrderMsg = formatOrderMessage(coveredOrder);
            assert.ok(
                coveredOrderMsg.includes('[Trabalho] Av. Dante Michelini, 1500 - Jardim Camburi, Vitória/ES - CEP 29090010'),
                'Deve exibir o endereço selecionado no pedido'
            );
            assert.ok(coveredOrderMsg.includes('💰 *Preço:* R$ 64,90'), 'Preço dos itens não deve somar a taxa duas vezes');
            assert.ok(coveredOrderMsg.includes('🛵 *Taxa de entrega:* R$ 14,00'));
            assert.ok(coveredOrderMsg.includes('🧾 *Total:* R$ 78,90'));

            const coveredDispatchMsg = formatDispatchMessage(coveredOrder);
            assert.ok(
                coveredDispatchMsg.includes('[Trabalho] Av. Dante Michelini, 1500 - Jardim Camburi, Vitória/ES - CEP 29090010')
            );
            assert.ok(coveredDispatchMsg.includes('💰 *Preço:* R$ 64,90'));
            assert.ok(coveredDispatchMsg.includes('🛵 *Taxa de entrega:* R$ 14,00'));
            assert.ok(coveredDispatchMsg.includes('🧾 *Total:* R$ 78,90'));

            const toArrangeOrder = {
                id: 102,
                status: 'Confirmado',
                order_date: new Date('2026-12-01T18:05:00Z'),
                total_amount: 64.9,
                delivery_fee: 0,
                delivery_fee_to_be_arranged: true,
                delivery_address: '[Praia] Av. Champagnat, 100 - Praia da Costa, Vila Velha/ES - CEP 29101010',
                payment_method: 'Pix',
                Customer: {
                    name: 'Cliente Vila Velha',
                    phone: '27988460599',
                    address: 'Rua Outro Endereço, 10 - Centro',
                },
                Menu_item: { name: 'Combo Salmão', price: 64.9 },
            };

            const toArrangeOrderMsg = formatOrderMessage(toArrangeOrder);
            assert.ok(toArrangeOrderMsg.includes('🛵 *Taxa de entrega:* A combinar'));
            assert.ok(toArrangeOrderMsg.includes('🧾 *Total:* R$ 64,90'));

            const toArrangeDispatchMsg = formatDispatchMessage(toArrangeOrder);
            assert.ok(toArrangeDispatchMsg.includes('🛵 *Taxa de entrega:* A combinar'));
            assert.ok(toArrangeDispatchMsg.includes('🧾 *Total:* R$ 64,90'));
        });

        it('formatOrderMessage e formatDispatchMessage devem adaptar textos para retirada no balcão (pickup) e consumo local (dine_in)', () => {
            const pickupOrder = {
                id: 103,
                order_type: 'pickup',
                status: 'Confirmado',
                order_date: new Date('2026-12-02T19:00:00Z'),
                total_amount: 52.0,
                delivery_fee: 0,
                payment_method: 'Dinheiro',
                Customer: {
                    name: 'Cliente Retirada',
                    phone: '27988460599',
                    address: 'Endereço antigo que não deve aparecer',
                },
                Menu_item: { name: 'Combo Fresh', price: 52.0 },
            };

            const pickupMsg = formatOrderMessage(pickupOrder);
            assert.ok(pickupMsg.includes('🛍️ *Modalidade:* Retirada no balcão'));
            assert.equal(pickupMsg.includes('Endereço antigo'), false);
            assert.equal(pickupMsg.includes('Taxa de entrega'), false);

            const pickupDispatch = formatDispatchMessage(pickupOrder);
            assert.ok(pickupDispatch.includes('Pedido Pronto para Retirada!'));
            assert.ok(pickupDispatch.includes('pronto para retirada no balcão'));
            assert.equal(pickupDispatch.includes('Endereço antigo'), false);

            const dineInOrder = {
                id: 104,
                order_type: 'dine_in',
                table_number: '12',
                status: 'Confirmado',
                order_date: new Date('2026-12-02T19:10:00Z'),
                total_amount: 65.0,
                delivery_fee: 0,
                payment_method: 'Cartão Débito',
                Customer: {
                    name: 'Cliente Mesa',
                    phone: '27988460599',
                    address: 'Endereço antigo que não deve aparecer',
                },
                Menu_item: { name: 'Combo Salmão', price: 65.0 },
            };

            const dineInMsg = formatOrderMessage(dineInOrder);
            assert.ok(dineInMsg.includes('🍽️ *Modalidade:* Consumo local (Mesa 12)'));
            assert.equal(dineInMsg.includes('Taxa de entrega'), false);

            const dineInDispatch = formatDispatchMessage(dineInOrder);
            assert.ok(dineInDispatch.includes('Pedido Pronto!'));
            assert.ok(dineInDispatch.includes('pronto para ser servido'));
            assert.ok(dineInDispatch.includes('Consumo local (Mesa 12)'));
        });

        it('formatOrderMessage deve exibir 📅 *Agendado para:* DD/MM/AAAA às HH:MM em encomendas com scheduled_for e preservar fallback legado sem scheduled_for', () => {
            const scheduledPreorder = {
                id: 105,
                order_type: 'delivery',
                status: 'Confirmado',
                order_date: new Date('2026-12-21T21:00:00Z'),
                is_preorder: true,
                scheduled_for: new Date('2026-12-23T20:30:00-03:00'),
                preorder_note: 'Entregar na festa da sala 3',
                total_amount: 95.0,
                delivery_fee: 10.0,
                payment_method: 'Pix',
                delivery_address: 'Rua Aleixo Netto, 100 - Praia do Canto, Vitória/ES',
                Customer: { name: 'Ana Encomenda', phone: '27988460599' },
                Menu_item: { name: 'Combo Salmão', price: 85.0 },
            };

            const scheduledMsg = formatOrderMessage(scheduledPreorder);
            assert.ok(
                scheduledMsg.includes('📅 *Agendado para:* 23/12/2026 às 20:30'),
                `Esperava linha de agendamento BRT na mensagem:\n${scheduledMsg}`
            );

            const legacyPreorder = {
                ...scheduledPreorder,
                id: 106,
                scheduled_for: null,
            };
            const legacyMsg = formatOrderMessage(legacyPreorder);
            assert.equal(legacyMsg.includes('*Agendado para:*'), false, 'Encomenda legada sem scheduled_for não deve exibir data quebrada');
            assert.ok(legacyMsg.includes('#106'));
        });
    });

    describe('2. Envio de texto e pedidos (sendTextMessage, sendCustomerOrder, sendRandomCustomerOrder)', () => {
        it('sendTextMessage deve validar texto vazio (400), telefone curto (400), sem WhatsApp (404), bot offline (503) e enviar normalizado', async () => {
            await assert.rejects(
                () => sendTextMessage('27988460599', '   '),
                (err) => err.status === 400
            );

            await assert.rejects(
                () => sendTextMessage('12345', 'Oi'),
                (err) => err.status === 400
            );

            mockWhatsAppState.numberExists = false;
            await assert.rejects(
                () => sendTextMessage('27988460599', 'Teste'),
                (err) => err.status === 404
            );
            mockWhatsAppState.numberExists = true;

            bot.info = null;
            await assert.rejects(
                () => sendTextMessage('27988460599', 'Teste'),
                (err) => err.status === 503
            );
            bot.info = { wid: { _serialized: '5527999999999@c.us' } };
            mockWhatsAppState.getNumberIdCalls.length = 0;

            const res = await sendTextMessage('27988460599', 'Olá do teste!');
            assert.deepEqual(mockWhatsAppState.getNumberIdCalls, ['5527988460599']);
            assert.equal(res.chatId, '2310776348749@lid');
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 1);
            assert.deepEqual(mockWhatsAppState.sendMessageCalls[0].options, { sendSeen: false });
        });

        it('sendCustomerOrder deve validar ID ausente (400), pedido inexistente (404) e buscar pedido real no MySQL', async () => {
            await assert.rejects(
                () => sendCustomerOrder(),
                (err) => err.status === 400
            );

            await assert.rejects(
                () => sendCustomerOrder(999999),
                (err) => err.status === 404
            );

            const res = await sendCustomerOrder(firstOrderId, { deliveryFee: 6.5 });
            assert.equal(res.orderId, firstOrderId);
            assert.ok(res.message.includes(`#${firstOrderId}`));
            assert.ok(res.message.includes('Cliente Bot Teste'));
            assert.ok(res.message.includes(`Temaki Teste Bot ${uniqueSuffix}`));
            assert.ok(res.message.includes('R$ 41,50'));
        });

        it('sendRandomCustomerOrder deve sortear um ID real existente na tabela orders e enviar', async () => {
            const res = await sendRandomCustomerOrder('27988460599');
            assert.ok(typeof res.orderId === 'number' && res.orderId > 0);
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 1);
            assert.ok(res.message.includes(`#${res.orderId}`));
        });
    });

    describe('3. Liberação pelo Admin (dispatchOrderForDelivery e dispatchLastCustomerOrder)', () => {
        it('deve bloquear usuário não-admin com 403 em ambas as funções', async () => {
            await assert.rejects(
                () => dispatchOrderForDelivery(firstOrderId, { adminRole: 'user' }),
                (err) => err.status === 403
            );
            await assert.rejects(
                () => dispatchLastCustomerOrder('27988460599', { adminRole: 'user' }),
                (err) => err.status === 403
            );
        });

        it('se o número não existir no WhatsApp (404), NÃO deve alterar o status do pedido no MySQL', async () => {
            mockWhatsAppState.numberExists = false;
            await assert.rejects(
                () => dispatchOrderForDelivery(firstOrderId, { adminRole: 'admin' }),
                (err) => err.status === 404
            );

            const orderAfterFail = await dataSource.Order.findByPk(firstOrderId);
            assert.equal(orderAfterFail.status, 'Em preparo');
        });

        it('dispatchOrderForDelivery e dispatchLastCustomerOrder devem atualizar status para "Saiu para entrega" e bloquear duplicado', async () => {
            // Despacha o último pedido pendente criado (secondOrderId)
            const lastDispatch = await dispatchLastCustomerOrder('27988460599', {
                adminRole: 'admin',
                courierName: 'Moto Teste',
            });
            assert.equal(lastDispatch.orderId, secondOrderId);
            assert.equal(lastDispatch.status, 'Saiu para entrega');
            assert.ok(lastDispatch.message.includes('🛵 *Shimã Sushi — Pedido Saiu para Entrega!*'));
            assert.ok(lastDispatch.message.includes(`• 2x Temaki Teste Bot ${uniqueSuffix}`));

            const updatedSecond = await dataSource.Order.findByPk(secondOrderId);
            assert.equal(updatedSecond.status, 'Saiu para entrega');

            // Novo despacho no mesmo pedido sem forceResend deve retornar 400
            await assert.rejects(
                () => dispatchOrderForDelivery(secondOrderId, { adminRole: 'admin' }),
                (err) => err.status === 400
            );

            // Com forceResend: true deve permitir reenviar mantendo status
            const forced = await dispatchOrderForDelivery(secondOrderId, {
                adminRole: 'admin',
                forceResend: true,
            });
            assert.equal(forced.status, 'Saiu para entrega');
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 2);
        });
    });

    describe('4. Eventos interativos e waitUntilBotReady', () => {
        it('deve responder 1 vez para mensagem de terceiro, 1 vez para mensagem própria e ignorar loops/status', async () => {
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

            // Mensagem recebida de terceiro (Client real emite message_create e message)
            const thirdPartyMsg = makeMsg({ fromMe: false, body: '!ping' });
            bot.emit('message_create', thirdPartyMsg);
            bot.emit('message', thirdPartyMsg);

            // Mensagem enviada pelo próprio número (Client real emite apenas message_create)
            const selfMsg = makeMsg({ fromMe: true, body: 'teste' });
            bot.emit('message_create', selfMsg);

            // Mensagens que devem ser ignoradas (status, texto comum e respostas do bot)
            bot.emit('message', makeMsg({ from: 'status@broadcast', body: '!ping' }));
            bot.emit('message', makeMsg({ isStatus: true, body: '!ping' }));
            bot.emit('message', makeMsg({ body: 'bom dia' }));
            bot.emit(
                'message_create',
                makeMsg({
                    fromMe: true,
                    body: '🍣 Olá! Bot do Shimã Sushi online e funcionando!',
                })
            );
            bot.emit(
                'message_create',
                makeMsg({
                    fromMe: true,
                    body: '🍣 *Shimã Sushi — Confirmação de Pedido*\n...',
                })
            );
            bot.emit(
                'message_create',
                makeMsg({
                    fromMe: true,
                    body: '🛵 *Shimã Sushi — Pedido Saiu para Entrega!*\n...',
                })
            );

            await new Promise((resolve) => setTimeout(resolve, 40));

            assert.equal(replies.length, 2);
            assert.deepEqual(replies[0].options, {});
            assert.deepEqual(replies[1].options, { sendSeen: false });
        });

        it('waitUntilBotReady deve resolver quando pronto, rejeitar 504 em timeout e 401 em auth_failure', async () => {
            await waitUntilBotReady(500);

            try {
                bot.emit('disconnected', 'TESTE_TIMEOUT');
                bot.info = null;
                await assert.rejects(
                    () => waitUntilBotReady(50),
                    (err) => err.status === 504
                );

                const authPromise = waitUntilBotReady(500);
                bot.emit('auth_failure', 'Sessão expirada');
                await assert.rejects(authPromise, (err) => err.status === 401);
            } finally {
                bot.info = { wid: { _serialized: '5527999999999@c.us' } };
                bot.pupPage = {};
                bot.emit('ready');
            }
        });
    });

    describe('5. Serviço desacoplado dispatchOrderWhatsApp e normalização de telefone no bot', () => {
        it('resolveWhatsAppChatId e formatPhoneDisplay devem normalizar +55, 0055, 550 e preservar DDD 55', async () => {
            const chatDdd55 = await resolveWhatsAppChatId('+55 (55) 99887-7665');
            assert.ok(chatDdd55);
            assert.equal(mockWhatsAppState.getNumberIdCalls.at(-1), '5555998877665');

            const chatPrefix550 = await resolveWhatsAppChatId('+55 027 98846-0527');
            assert.ok(chatPrefix550);
            assert.equal(mockWhatsAppState.getNumberIdCalls.at(-1), '5527988460527');

            const chatPrefix0055 = await resolveWhatsAppChatId('005527988460527');
            assert.ok(chatPrefix0055);
            assert.equal(mockWhatsAppState.getNumberIdCalls.at(-1), '5527988460527');

            assert.equal(formatPhoneDisplay('+55 027 98846-0527'), '(27) 98846-0527');
            assert.equal(formatPhoneDisplay('55998877665'), '(55) 99887-7665');
        });

        it('dispatchOrderWhatsApp deve enviar confirmação/despacho quando online e registrar falha segura quando desconectado', async () => {
            const { dispatchOrderWhatsApp, BOT_DISCONNECTED_MSG } = require('../src/services/OrderWhatsAppServices.js');

            // Online -> confirmação
            const fakeClientOnline = {
                getHealth: async () => ({ botReady: true }),
                sendCustomerOrder: async (id) => ({ orderId: id, chatId: '5527988460599@c.us' }),
                dispatchOrderForDelivery: async (id) => ({ orderId: id, chatId: '5527988460599@c.us' }),
            };
            const okRes = await dispatchOrderWhatsApp(firstOrderId, 'confirmation', { botClient: fakeClientOnline });
            assert.equal(okRes.ok, true);
            assert.equal(okRes.whatsapp_status, 'sent');
            assert.equal(okRes.whatsapp_error, null);

            const dbSent = await dataSource.Order.findByPk(firstOrderId);
            assert.equal(dbSent.whatsapp_status, 'sent');
            assert.equal(dbSent.whatsapp_error, null);

            // Desconectado -> throwOnError: false retorna failed e grava no banco sem lançar (manual: true para retestar após sucesso no mesmo pedido)
            const fakeClientOffline = {
                getHealth: async () => ({ botReady: false }),
            };
            const softFail = await dispatchOrderWhatsApp(firstOrderId, 'confirmation', {
                botClient: fakeClientOffline,
                throwOnError: false,
                manual: true,
            });
            assert.equal(softFail.ok, false);
            assert.equal(softFail.whatsapp_status, 'failed');
            assert.equal(softFail.whatsapp_error, BOT_DISCONNECTED_MSG);

            // Desconectado -> throwOnError: true lança 503 operacional
            await assert.rejects(
                () =>
                    dispatchOrderWhatsApp(firstOrderId, 'auto', {
                        botClient: fakeClientOffline,
                        throwOnError: true,
                        manual: true,
                    }),
                (err) => err.status === 503 && err.message === BOT_DISCONNECTED_MSG
            );
        });

        it('formatOrderMessage deve exibir e sanitizar observações individuais de order_items', () => {
            const msg = formatOrderMessage({
                id: 999,
                order_date: new Date('2026-12-07T19:00:00.000-03:00'),
                total_amount: 95.0,
                payment_method: 'Pix',
                order_type: 'pickup',
                Customer: { name: 'Cliente Itens Obs', phone: '27988460599' },
                order_items: [
                    {
                        quantity: 1,
                        unit_price: 60.0,
                        notes: 'Sem *cream cheese*\nSem cebolinha',
                        menuItem: { name: 'Combo Salmão 20 peças', price: 60.0 },
                    },
                    {
                        quantity: 1,
                        unit_price: 35.0,
                        notes: null,
                        menuItem: { name: 'Yakisoba Clássico', price: 35.0 },
                    },
                ],
            });
            assert.ok(msg.includes('Combo Salmão 20 peças'));
            assert.ok(msg.includes('Obs: Sem cream cheese Sem cebolinha'));
            assert.ok(msg.includes('Yakisoba Clássico'));
        });

        it('formatOrderMessage e formatDispatchMessage exibem Desconto: -R$ X,XX preservando preço dos itens e omitindo quando zero', () => {
            const orderWithDiscount = {
                id: 998,
                order_date: new Date('2026-12-10T19:00:00.000-03:00'),
                total_amount: 55.0,
                delivery_fee: 8.0,
                delivery_fee_to_be_arranged: false,
                discount_amount: 10.0,
                delivery_address: 'Rua das Flores, 123 - Centro, Vitória/ES',
                payment_method: 'Pix',
                order_type: 'delivery',
                Customer: { name: 'Cliente Desconto', phone: '27988460599' },
                order_items: [
                    {
                        quantity: 1,
                        unit_price: 57.0,
                        subtotal: 57.0,
                        menuItem: { name: 'Combo Shima Desconto', price: 57.0 },
                    },
                ],
            };

            const confirmMsg = formatOrderMessage(orderWithDiscount);
            assert.ok(confirmMsg.includes('💰 *Preço:* R$ 57,00'), `Esperava preço R$ 57,00 em:\n${confirmMsg}`);
            assert.ok(confirmMsg.includes('🛵 *Taxa de entrega:* R$ 8,00'), `Esperava taxa R$ 8,00 em:\n${confirmMsg}`);
            assert.ok(confirmMsg.includes('🏷️ *Desconto:* -R$ 10,00'), `Esperava linha de desconto em:\n${confirmMsg}`);
            assert.ok(confirmMsg.includes('🧾 *Total:* R$ 55,00'), `Esperava total R$ 55,00 em:\n${confirmMsg}`);

            const dispatchMsg = formatDispatchMessage(orderWithDiscount, { courierName: 'Lucas' });
            assert.ok(dispatchMsg.includes('💰 *Preço:* R$ 57,00'));
            assert.ok(dispatchMsg.includes('🛵 *Taxa de entrega:* R$ 8,00'));
            assert.ok(dispatchMsg.includes('🏷️ *Desconto:* -R$ 10,00'));
            assert.ok(dispatchMsg.includes('🧾 *Total:* R$ 55,00'));

            const orderNoDiscount = {
                ...orderWithDiscount,
                discount_amount: 0,
                total_amount: 65.0,
            };
            assert.equal(formatOrderMessage(orderNoDiscount).includes('*Desconto:*'), false);
            assert.equal(formatDispatchMessage(orderNoDiscount).includes('*Desconto:*'), false);
        });

        it('BOT-DEDUP-01: chamadas concorrentes e sequenciais de sendCustomerOrder enviam 1 única mensagem e forceResend permite reenvio manual', async () => {
            const whatsappMod = require('../src/cfg/whatsappWeb.js');
            assert.equal(typeof whatsappMod.clearWhatsAppDedupCache, 'function');
            whatsappMod.clearWhatsAppDedupCache();
            mockWhatsAppState.sendMessageCalls.length = 0;

            const [r1, r2] = await Promise.all([
                sendCustomerOrder(firstOrderId, { deliveryFee: 6.5 }),
                sendCustomerOrder(firstOrderId, { deliveryFee: 6.5 }),
            ]);
            assert.equal(r1.orderId, firstOrderId);
            assert.equal(r2.orderId, firstOrderId);
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 1);

            const r3 = await sendCustomerOrder(firstOrderId, { deliveryFee: 6.5 });
            assert.equal(r3.deduplicated, true);
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 1);

            const rManual = await sendCustomerOrder(firstOrderId, { deliveryFee: 6.5, forceResend: true });
            assert.equal(rManual.orderId, firstOrderId);
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 2);
        });

        it('BOT-PIX-01: ao receber mensagem de confirmação de pedido via Pix do cliente, envia automaticamente a chave Pix com deduplicação por pedido', async () => {
            const whatsappMod = require('../src/cfg/whatsappWeb.js');
            const expectedPixReply =
                'Segue PIX para confirmação do pedido:\n\n (27) 99863-0737 - Agnaldo Moura dos Santos\n\nApós o pagamento, envie o comprovante. 😊🍣';

            assert.equal(whatsappMod.PIX_CONFIRMATION_REPLY, expectedPixReply);
            whatsappMod.clearWhatsAppDedupCache();
            mockWhatsAppState.sendMessageCalls.length = 0;

            const customerChatId = '5527999991111@c.us';
            const pixMsgOrder42 =
                'Olá! Gostaria de confirmar meu pedido #42 no Shima (pagamento via Pix).\nModalidade: Entrega\n\nItens:\n- 1x Combo Shima Start\nTotal: R$ 45,00';

            // 1) Mensagem de confirmação Pix do cliente -> envia exatamente a mensagem Pix
            await whatsappMod.handleIncomingMessage({
                from: customerChatId,
                to: '5527988460599@c.us',
                fromMe: false,
                isStatus: false,
                body: pixMsgOrder42,
            });
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 1);
            assert.equal(mockWhatsAppState.sendMessageCalls[0].chatId, customerChatId);
            assert.equal(mockWhatsAppState.sendMessageCalls[0].text, expectedPixReply);

            // 2) Reenvio duplicado do mesmo pedido #42 na janela -> não duplica envio
            await whatsappMod.handleIncomingMessage({
                from: customerChatId,
                fromMe: false,
                isStatus: false,
                body: pixMsgOrder42,
            });
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 1);

            // 3) Novo pedido #43 do mesmo cliente -> envia novamente o Pix
            await whatsappMod.handleIncomingMessage({
                from: customerChatId,
                fromMe: false,
                isStatus: false,
                body: 'Olá! Gostaria de confirmar meu pedido #43 no Shima (pagamento via Pix).\nTotal: R$ 52,00',
            });
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 2);

            // 4) Mensagens comuns, fromMe, grupos e status NÃO disparam Pix
            await whatsappMod.handleIncomingMessage({
                from: customerChatId,
                fromMe: false,
                isStatus: false,
                body: 'Oi, boa noite! Qual o prazo de entrega?',
            });
            await whatsappMod.handleIncomingMessage({
                from: customerChatId,
                fromMe: true,
                isStatus: false,
                body: 'Olá! Gostaria de confirmar meu pedido #44 no Shima (pagamento via Pix).',
            });
            await whatsappMod.handleIncomingMessage({
                from: '120363000000000000@g.us',
                fromMe: false,
                isStatus: false,
                body: 'Olá! Gostaria de confirmar meu pedido #45 no Shima (pagamento via Pix).',
            });
            assert.equal(mockWhatsAppState.sendMessageCalls.length, 2);
        });
    });
});
