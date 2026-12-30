'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');

const MarketingInsightsServices = require('../src/services/MarketingInsightsServices.js');
const OrderServices = require('../src/services/OrderServices.js');
const dataSource = require('../src/models');

function buildFixtureDataset() {
    const now = new Date('2026-12-30T21:00:00.000-03:00');

    const deliveryFees = [
        {
            neighborhood: 'JARDIM CAMBURI',
            normalized_neighborhood: 'jardim camburi',
            region: 'VIII - Jardim Camburi',
            fee: 14,
            city: { name: 'Vitória', normalized_name: 'vitoria', state: 'ES' },
        },
        {
            neighborhood: 'SÃO PEDRO',
            normalized_neighborhood: 'sao pedro',
            region: 'VII - São Pedro',
            fee: 2,
            city: { name: 'Vitória', normalized_name: 'vitoria', state: 'ES' },
        },
    ];

    const vipCustomer = {
        id: 101,
        name: 'Marina VIP',
        phone: '27999001122',
        cpf: '11122233344',
        password: '$2b$10$secretHashShouldNeverLeak1',
    };

    const churnCustomer = {
        id: 102,
        name: 'Carlos Recorrente Sumido',
        phone: '27998887766',
        cpf: '55566677788',
        password: '$2b$10$secretHashShouldNeverLeak2',
    };

    const oneShotOldCustomer = {
        id: 103,
        name: 'Pedro Pedido Unico Antigo',
        phone: '27997776655',
        cpf: '99988877766',
        password: '$2b$10$secretHashShouldNeverLeak3',
    };

    const silentCustomer = {
        id: 104,
        name: 'Juliana Balcao PDV',
        phone: '27996665544',
        cpf: null,
        password: null,
    };

    const silentNoPhoneCustomer = {
        id: 105,
        name: 'Mesa Sem Telefone',
        phone: null,
        cpf: null,
        password: null,
    };

    const addrJardimCamburi = {
        id: 201,
        cidade: 'Vitória',
        bairro: 'Jardim Camburi',
        CEP: '29090-000',
    };

    const addrSaoPedro = {
        id: 202,
        cidade: 'Vitória',
        bairro: 'São Pedro',
        CEP: '29030-000',
    };

    // Sexta-feira 2026-12-25 (dayOfWeek = 5) às 20:15 e 20:40 BRT
    // Quarta-feira 2026-12-23 (dayOfWeek = 3) às 19:10 BRT
    const periodOrders = [
        // 1) VIP entrega Jardim Camburi #1 (sexta 20:15 BRT) — com Combo + Unit Items + Addons + Big Hot Jelly
        {
            id: 1,
            customer_id: vipCustomer.id,
            Customer: vipCustomer,
            address_id: addrJardimCamburi.id,
            deliveryAddressRecord: addrJardimCamburi,
            order_date: new Date('2026-12-25T20:15:00.000-03:00'),
            total_amount: 110.0,
            delivery_fee: 14.0,
            order_type: 'delivery',
            origin: 'site',
            status: 'Entregue',
            payment_method: 'Pix',
            order_items: [
                {
                    menu_item_id: 10,
                    quantity: 1,
                    unit_price: 82.0,
                    subtotal: 82.0,
                    menuItem: { id: 10, name: 'Combo Shima Hot (30 peças)', category: 'Combos Premium' },
                    customizations: [
                        {
                            customization_type: 'swap',
                            selected_option_name: 'Doritos',
                            quantity: 5,
                            unit_price: 0,
                            subtotal: 0,
                        },
                    ],
                },
            ],
            unit_items: [
                { unit_id: 35, name: 'Joy Camarão', category: 'Joy', quantity: 2, unit_price: 4.5, subtotal: 9.0 },
                { unit_id: 25, name: 'Hot Salmão', category: 'Hot', quantity: 5, unit_price: 3.1, subtotal: 15.5 },
            ],
            order_addons: [
                { name: 'Molho tarê', quantity: 2, unit_price: 3.0, subtotal: 6.0 },
            ],
        },
        // 2) VIP entrega Jardim Camburi #2 (sexta 20:40 BRT) — Big Hot + Geleia + Joy Camarão
        {
            id: 2,
            customer_id: vipCustomer.id,
            Customer: vipCustomer,
            address_id: addrJardimCamburi.id,
            deliveryAddressRecord: addrJardimCamburi,
            order_date: new Date('2026-12-25T20:40:00.000-03:00'),
            total_amount: 130.0,
            delivery_fee: 14.0,
            order_type: 'delivery',
            origin: 'site',
            status: 'Entregue',
            payment_method: 'Cartão Crédito',
            order_items: [
                {
                    menu_item_id: 10,
                    quantity: 1,
                    unit_price: 82.0,
                    subtotal: 82.0,
                    menuItem: { id: 10, name: 'Combo Shima Hot (30 peças)', category: 'Combos Premium' },
                    customizations: [],
                },
                {
                    menu_item_id: 42,
                    quantity: 1,
                    unit_price: 47.0,
                    subtotal: 47.0,
                    menuItem: { id: 42, name: 'Big Hot', category: 'Temaki' },
                    customizations: [
                        {
                            customization_type: 'big_hot_jelly',
                            selected_option_name: 'Geleia de morango',
                            quantity: 1,
                            unit_price: 0,
                            subtotal: 0,
                        },
                    ],
                },
            ],
            unit_items: [
                { unit_id: 35, name: 'Joy Camarão', category: 'Joy', quantity: 4, unit_price: 4.5, subtotal: 18.0 },
            ],
            order_addons: [
                { name: 'Molho tarê', quantity: 1, unit_price: 3.0, subtotal: 3.0 },
            ],
        },
        // 3) VIP retirada (quarta 19:10 BRT) — NÃO entra em bairros de entrega, entra em VIP/horário/personalizações
        {
            id: 3,
            customer_id: vipCustomer.id,
            Customer: vipCustomer,
            address_id: null,
            deliveryAddressRecord: null,
            order_date: new Date('2026-12-23T19:10:00.000-03:00'),
            total_amount: 120.0,
            delivery_fee: 0,
            order_type: 'pickup',
            origin: 'pdv',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
            order_items: [
                {
                    menu_item_id: 15,
                    quantity: 1,
                    unit_price: 49.0,
                    subtotal: 49.0,
                    menuItem: { id: 15, name: 'Yakisoba Médio + 10 Hot Philadelphia', category: 'Promoções' },
                    customizations: [
                        {
                            customization_type: 'yakisoba_flavor',
                            selected_option_name: 'Misto',
                            quantity: 1,
                            unit_price: 0,
                            subtotal: 0,
                        },
                    ],
                },
            ],
            unit_items: [],
            order_addons: [],
        },
        // 4) Conta silenciosa entrega São Pedro (quinta 21:05 BRT)
        {
            id: 4,
            customer_id: silentCustomer.id,
            Customer: silentCustomer,
            address_id: addrSaoPedro.id,
            deliveryAddressRecord: addrSaoPedro,
            order_date: new Date('2026-12-24T21:05:00.000-03:00'),
            total_amount: 50.0,
            delivery_fee: 2.0,
            order_type: 'delivery',
            origin: 'pdv',
            status: 'Entregue',
            payment_method: 'Pix',
            order_items: [
                {
                    menu_item_id: 1,
                    quantity: 1,
                    unit_price: 48.0,
                    subtotal: 48.0,
                    menuItem: { id: 1, name: 'Combo Shima Uno (20 peças)', category: 'Combos Simples' },
                    customizations: [],
                },
            ],
            unit_items: [],
            order_addons: [],
        },
        // 5) Entrega confirmada sem address_id (fallback "Não informado") — conta silenciosa #2
        {
            id: 5,
            customer_id: silentCustomer.id,
            Customer: silentCustomer,
            address_id: null,
            deliveryAddressRecord: null,
            delivery_address: 'Rua Sem Bairro Estruturado, 99',
            order_date: new Date('2026-12-26T19:30:00.000-03:00'),
            total_amount: 76.0,
            delivery_fee: 6.0,
            order_type: 'delivery',
            origin: 'pdv',
            status: 'Entregue',
            payment_method: 'Dinheiro',
            order_items: [
                {
                    menu_item_id: 38,
                    quantity: 1,
                    unit_price: 70.0,
                    subtotal: 70.0,
                    menuItem: { id: 38, name: 'Combo Shima Classic (30 peças)', category: 'Combos Classic' },
                    customizations: [],
                },
            ],
            unit_items: [],
            order_addons: [],
        },
        // 6) Mesa sem telefone (dine_in — NÃO entra em bairros nem em silent_accounts com telefone)
        {
            id: 6,
            customer_id: silentNoPhoneCustomer.id,
            Customer: silentNoPhoneCustomer,
            address_id: null,
            deliveryAddressRecord: null,
            order_date: new Date('2026-12-27T20:20:00.000-03:00'),
            total_amount: 45.0,
            delivery_fee: 0,
            order_type: 'dine_in',
            origin: 'pdv',
            status: 'Pendente',
            payment_method: 'Não confirmada',
            order_items: [
                {
                    menu_item_id: 4,
                    quantity: 1,
                    unit_price: 45.0,
                    subtotal: 45.0,
                    menuItem: { id: 4, name: 'Combo Shima Start (20 peças)', category: 'Combos Simples' },
                    customizations: [],
                },
            ],
            unit_items: [],
            order_addons: [],
        },
        // 7) Pedido CANCELADO em Jardim Camburi — deve ser IGNORADO em todos os rankings
        {
            id: 7,
            customer_id: vipCustomer.id,
            Customer: vipCustomer,
            address_id: addrJardimCamburi.id,
            deliveryAddressRecord: addrJardimCamburi,
            order_date: new Date('2026-12-25T20:50:00.000-03:00'),
            total_amount: 500.0,
            delivery_fee: 14.0,
            order_type: 'delivery',
            origin: 'site',
            status: 'Cancelado',
            payment_method: 'Pix',
            order_items: [],
            unit_items: [
                { unit_id: 99, name: 'Peca Cancelada', category: 'Joy', quantity: 50, unit_price: 10.0, subtotal: 500.0 },
            ],
            order_addons: [{ name: 'Wasabi', quantity: 10, unit_price: 4.0, subtotal: 40.0 }],
        },
        // 8) Pedido PENDENTE Pix do site — deve ser IGNORADO (não efetivado)
        {
            id: 8,
            customer_id: vipCustomer.id,
            Customer: vipCustomer,
            address_id: addrJardimCamburi.id,
            deliveryAddressRecord: addrJardimCamburi,
            order_date: new Date('2026-12-25T20:55:00.000-03:00'),
            total_amount: 300.0,
            delivery_fee: 14.0,
            order_type: 'delivery',
            origin: 'site',
            status: 'Pendente',
            payment_method: 'Pix',
            order_items: [],
            unit_items: [
                { unit_id: 98, name: 'Peca Pendente', category: 'Hot', quantity: 25, unit_price: 5.0, subtotal: 125.0 },
            ],
            order_addons: [],
        },
    ];

    // Pedidos históricos (fora do período de 7d, mas usados no CRM all-time)
    const historicalOrders = [
        // Cliente recorrente em Risco de Churn (2 pedidos confirmados; último há 30 dias: 2026-11-30)
        {
            id: 9,
            customer_id: churnCustomer.id,
            Customer: churnCustomer,
            order_date: new Date('2026-11-10T20:00:00.000-03:00'),
            total_amount: 92.0,
            delivery_fee: 10.0,
            order_type: 'delivery',
            origin: 'site',
            status: 'Entregue',
            payment_method: 'Pix',
            order_items: [
                {
                    menu_item_id: 8,
                    quantity: 1,
                    unit_price: 92.0,
                    subtotal: 92.0,
                    menuItem: { id: 8, name: 'Combo Shima Black (40 peças)', category: 'Combos Classic' },
                    customizations: [],
                },
            ],
            unit_items: [],
            order_addons: [],
        },
        {
            id: 10,
            customer_id: churnCustomer.id,
            Customer: churnCustomer,
            order_date: new Date('2026-11-30T20:00:00.000-03:00'),
            total_amount: 92.0,
            delivery_fee: 10.0,
            order_type: 'delivery',
            origin: 'site',
            status: 'Entregue',
            payment_method: 'Pix',
            order_items: [
                {
                    menu_item_id: 8,
                    quantity: 2,
                    unit_price: 92.0,
                    subtotal: 184.0,
                    menuItem: { id: 8, name: 'Combo Shima Black (40 peças)', category: 'Combos Classic' },
                    customizations: [],
                },
            ],
            unit_items: [],
            order_addons: [],
        },
        // Cliente com apenas 1 pedido há 40 dias — NÃO é recorrente, portanto fora do churn_risk
        {
            id: 11,
            customer_id: oneShotOldCustomer.id,
            Customer: oneShotOldCustomer,
            order_date: new Date('2026-11-20T19:30:00.000-03:00'),
            total_amount: 70.0,
            delivery_fee: 8.0,
            order_type: 'delivery',
            origin: 'site',
            status: 'Entregue',
            payment_method: 'Pix',
            order_items: [
                {
                    menu_item_id: 5,
                    quantity: 1,
                    unit_price: 70.0,
                    subtotal: 70.0,
                    menuItem: { id: 5, name: 'Combo Shima Fusion (30 peças)', category: 'Combos Classic' },
                    customizations: [],
                },
            ],
            unit_items: [],
            order_addons: [],
        },
    ];

    return {
        now,
        deliveryFees,
        periodOrders,
        allOrders: [...historicalOrders, ...periodOrders],
    };
}

describe('MarketingInsightsServices — Inteligência de Marketing & CRM (Offline / SOLID + DI)', () => {
    it('MKT-01: ranqueia bairros/regionais apenas de entregas confirmadas, com fallback "Não informado" e ignorando Cancelado/Pendente/pickup/dine_in', () => {
        const service = new MarketingInsightsServices();
        const { now, deliveryFees, periodOrders, allOrders } = buildFixtureDataset();

        const insights = service.computeInsights({
            allOrders,
            periodOrders,
            deliveryFees,
            now,
            churnDays: 25,
        });

        assert.ok(Array.isArray(insights.neighborhoods));
        assert.equal(insights.neighborhoods.length, 3);

        const top1 = insights.neighborhoods[0];
        assert.equal(top1.city, 'Vitória');
        assert.equal(top1.neighborhood, 'Jardim Camburi');
        assert.equal(top1.region, 'VIII - Jardim Camburi');
        assert.equal(top1.orders_count, 2);
        assert.equal(top1.revenue, 240);
        assert.equal(top1.average_ticket, 120);
        assert.equal(top1.average_delivery_fee, 14);
        assert.equal(top1.share_percent, 50);

        const fallback = insights.neighborhoods.find((n) => n.neighborhood === 'Não informado');
        assert.ok(fallback, 'Entrega sem address_id deve agrupar em "Não informado"');
        assert.equal(fallback.orders_count, 1);
        assert.equal(fallback.revenue, 76);

        const saoPedro = insights.neighborhoods.find((n) => n.neighborhood === 'São Pedro');
        assert.ok(saoPedro);
        assert.equal(saoPedro.region, 'VII - São Pedro');
        assert.equal(saoPedro.orders_count, 1);
        assert.equal(saoPedro.average_delivery_fee, 2);
    });

    it('MKT-02: ranqueia peças do Monte seu Combo (popular_units) e personalizações/adicionais (popular_customizations) sem contar pedidos cancelados/pendentes', () => {
        const service = new MarketingInsightsServices();
        const { now, deliveryFees, periodOrders, allOrders } = buildFixtureDataset();

        const insights = service.computeInsights({
            allOrders,
            periodOrders,
            deliveryFees,
            now,
            churnDays: 25,
        });

        assert.equal(insights.popular_units.length, 2);
        assert.equal(insights.popular_units[0].name, 'Joy Camarão');
        assert.equal(insights.popular_units[0].category, 'Joy');
        assert.equal(insights.popular_units[0].order_count, 2);
        assert.equal(insights.popular_units[0].total_quantity, 6);
        assert.equal(insights.popular_units[0].revenue, 27);

        assert.equal(insights.popular_units[1].name, 'Hot Salmão');
        assert.equal(insights.popular_units[1].order_count, 1);
        assert.equal(insights.popular_units[1].total_quantity, 5);
        assert.equal(insights.popular_units[1].revenue, 15.5);

        assert.equal(
            insights.popular_units.some((u) => u.name === 'Peca Cancelada' || u.name === 'Peca Pendente'),
            false
        );

        const tare = insights.popular_customizations.find(
            (c) => c.type === 'standalone_addon' && c.name === 'Molho tarê'
        );
        assert.ok(tare, 'Molho tarê deve aparecer em popular_customizations');
        assert.equal(tare.order_count, 2);
        assert.equal(tare.total_quantity, 3);
        assert.equal(tare.revenue, 9);

        const jelly = insights.popular_customizations.find(
            (c) => c.type === 'big_hot_jelly' && c.name === 'Geleia de morango'
        );
        assert.ok(jelly, 'Geleia de morango do Big Hot deve aparecer');
        assert.equal(jelly.order_count, 1);

        const yakisobaFlavor = insights.popular_customizations.find(
            (c) => c.type === 'yakisoba_flavor' && c.name === 'Misto'
        );
        assert.ok(yakisobaFlavor, 'Sabor de Yakisoba deve aparecer');
        assert.equal(yakisobaFlavor.order_count, 1);

        assert.equal(
            insights.popular_customizations.some((c) => c.name === 'Wasabi'),
            false,
            'Adicional de pedido cancelado não deve pontuar'
        );
    });

    it('MKT-03: identifica corretamente horários de pico em BRT (peak_hours/peak_hour) e dias da semana (weekdays/peak_weekday)', () => {
        const service = new MarketingInsightsServices();
        const { now, deliveryFees, periodOrders, allOrders } = buildFixtureDataset();

        const insights = service.computeInsights({
            allOrders,
            periodOrders,
            deliveryFees,
            now,
            churnDays: 25,
        });

        assert.ok(insights.peak_hour);
        assert.equal(insights.peak_hour.hour, 20);
        assert.equal(insights.peak_hour.label, '20h–20h59');
        // Pedidos #1, #2 (sexta 20h) e #6 (domingo 20h mesa PDV ativa) = 3 pedidos na faixa das 20h
        assert.equal(insights.peak_hour.orders_count, 3);

        assert.ok(insights.peak_weekday);
        assert.equal(insights.peak_weekday.day_of_week, 5);
        assert.equal(insights.peak_weekday.label, 'Sexta-feira');
        assert.equal(insights.peak_weekday.orders_count, 2);
        assert.equal(insights.peak_weekday.revenue, 240);
        assert.equal(insights.peak_weekday.average_ticket, 120);

        assert.equal(insights.weekdays.length, 7);
        const quarta = insights.weekdays.find((w) => w.day_of_week === 3);
        assert.ok(quarta);
        assert.equal(quarta.orders_count, 1);
        assert.equal(quarta.revenue, 120);
    });

    it('MKT-04: gera CRM de clientes (VIPs, Churn configurável e Contas Silenciosas com telefone) sem jamais expor cpf ou password', () => {
        const service = new MarketingInsightsServices();
        const { now, deliveryFees, periodOrders, allOrders } = buildFixtureDataset();

        const insights25 = service.computeInsights({
            allOrders,
            periodOrders,
            deliveryFees,
            now,
            churnDays: 25,
        });

        const crm = insights25.customer_crm;
        assert.equal(crm.churn_days_threshold, 25);

        // VIP #1 deve ser Marina VIP (3 pedidos confirmados, LTV R$ 360, favorito Combo Shima Hot)
        assert.ok(crm.vip_customers.length >= 3);
        assert.equal(crm.vip_customers[0].customer_id, 101);
        assert.equal(crm.vip_customers[0].name, 'Marina VIP');
        assert.equal(crm.vip_customers[0].orders_count, 3);
        assert.equal(crm.vip_customers[0].total_spent, 360);
        assert.equal(crm.vip_customers[0].average_ticket, 120);
        assert.equal(crm.vip_customers[0].favorite_item, 'Combo Shima Hot (30 peças)');
        assert.equal(crm.vip_customers[0].has_site_account, true);

        // Risco de Churn: apenas Carlos (2 pedidos, 30 dias sem comprar); Pedro (1 pedido há 40 dias) fica fora
        assert.equal(crm.churn_risk_customers.length, 1);
        assert.equal(crm.churn_risk_customers[0].customer_id, 102);
        assert.equal(crm.churn_risk_customers[0].orders_count, 2);
        assert.equal(crm.churn_risk_customers[0].days_since_last_order, 30);
        assert.equal(crm.churn_risk_customers[0].favorite_item, 'Combo Shima Black (40 peças)');

        // Limiar mais alto (45 dias) zera o churn pois Carlos está há 30 dias sem pedir
        const insights45 = service.computeInsights({
            allOrders,
            periodOrders,
            deliveryFees,
            now,
            churnDays: 45,
        });
        assert.equal(insights45.customer_crm.churn_risk_customers.length, 0);

        // Contas silenciosas com telefone: apenas Juliana (id 104); Mesa sem telefone (id 105) não entra
        assert.equal(crm.silent_accounts.total_count, 1);
        assert.equal(crm.silent_accounts.customers.length, 1);
        assert.equal(crm.silent_accounts.customers[0].customer_id, 104);
        assert.equal(crm.silent_accounts.customers[0].phone, '27996665544');
        assert.equal(crm.silent_accounts.customers[0].orders_count, 2);
        assert.equal(crm.silent_accounts.customers[0].total_spent, 126);

        // Garantia anti-PII estrita: nenhum cpf nem password em toda a árvore retornada
        const serialized = JSON.stringify(insights25);
        assert.equal(serialized.includes('11122233344'), false);
        assert.equal(serialized.includes('55566677788'), false);
        assert.equal(serialized.includes('secretHashShouldNeverLeak'), false);
        assert.equal(serialized.includes('"cpf"'), false);
        assert.equal(serialized.includes('"password"'), false);
    });

    it('MKT-05: OrderServices aceita MarketingInsightsServices por injeção de dependência e preserva campos legados do dashboard', async () => {
        const { now, deliveryFees, allOrders } = buildFixtureDataset();
        let injectedCalled = false;

        const fakeInsightsService = {
            computeInsights(params) {
                injectedCalled = true;
                assert.equal(params.churnDays, 30);
                return new MarketingInsightsServices().computeInsights(params);
            },
        };

        const fakeStoreSettingServices = {
            async getStoreStatus() {
                return { is_open: true };
            },
        };

        const origOrderFindAll = dataSource.Order.findAll;
        const origCashMovFindAll = dataSource.Cash_movement.findAll;
        const origDeliveryFeeFindAll = dataSource.Delivery_fee.findAll;

        try {
            dataSource.Order.findAll = async () => allOrders;
            dataSource.Cash_movement.findAll = async () => [];
            dataSource.Delivery_fee.findAll = async () => deliveryFees;

            const orderServices = new OrderServices({
                marketingInsightsServices: fakeInsightsService,
                storeSettingServices: fakeStoreSettingServices,
            });

            const dash = await orderServices.getDashboardMetrics({
                period: '7d',
                churn_days: 30,
                now,
            });

            assert.equal(injectedCalled, true, 'OrderServices deve delegar o cálculo para a instância injetada');
            assert.equal(dash.restaurant_open, true);
            assert.ok(dash.today && dash.period && Array.isArray(dash.popular_combos));
            assert.ok(dash.marketing_insights, 'Dashboard deve expor bloco marketing_insights');
            assert.equal(dash.marketing_insights.neighborhoods[0].neighborhood, 'Jardim Camburi');
            assert.equal(dash.marketing_insights.customer_crm.churn_days_threshold, 30);
            assert.equal(dash.marketing_insights.customer_crm.churn_risk_customers.length, 1);
        } finally {
            dataSource.Order.findAll = origOrderFindAll;
            dataSource.Cash_movement.findAll = origCashMovFindAll;
            dataSource.Delivery_fee.findAll = origDeliveryFeeFindAll;
        }
    });

    it('MKT-06: loadDeliveryFees não dispara consulta real no Sequelize quando Order.findAll está mockado (evita abertura de pool MySQL em suítes offline como REG-093)', async () => {
        let realDbCalled = false;
        const fakeSeqModelFindAll = async () => {
            realDbCalled = true;
            return [];
        };

        const fakeModels = {
            Sequelize: { Model: { findAll: fakeSeqModelFindAll } },
            Order: { findAll: async () => [] }, // mockado (diferente de Sequelize.Model.findAll)
            Delivery_fee: { findAll: fakeSeqModelFindAll }, // original do Sequelize (não mockado)
            City: {},
        };

        const service = new MarketingInsightsServices({ models: fakeModels });
        const fees = await service.loadDeliveryFees();

        assert.deepEqual(fees, []);
        assert.equal(realDbCalled, false, 'loadDeliveryFees não deve abrir pool real no MySQL quando Order.findAll está mockado');

        // Fallback estático oficial continua resolvendo regionais de Vitória
        const { now, periodOrders, allOrders } = buildFixtureDataset();
        const insights = service.computeInsights({ allOrders, periodOrders, deliveryFees: fees, now });
        assert.equal(insights.neighborhoods[0].region, 'VIII - Jardim Camburi');
    });

    after(async () => {
        if (dataSource && dataSource.sequelize && typeof dataSource.sequelize.close === 'function') {
            await dataSource.sequelize.close().catch(() => {});
        }
    });
});
