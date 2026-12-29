'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const Module = require('node:module');

// Evita inicialização real de Chromium/Puppeteer ao importar formatOrderMessage de whatsappWeb.js
const origModuleLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'puppeteer') {
        return {
            connect: async () => {
                throw new Error('Mock: puppeteer desabilitado em teste offline');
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
            async initialize() {}
            async destroy() {}
        }
        return { Client: MockClient, LocalAuth: class {} };
    }
    return origModuleLoad.call(this, request, parent, isMain);
};

const {
    validateAndPriceItemCustomizations,
    buildCustomizationDiffLines,
    validateAddonsOnlyOrderRule,
    isComboMenuItem,
    isEligibleHighlightCombo,
    isUnconfirmedPendingOrder,
    computeOrderQuantityWeight,
    computePopularityScore,
    rankHighlightCombos,
    isPureYakisobaMenuItem,
    isPromoYakisobaMenuItem,
    getYakisobaRequiredProteins,
} = require('../src/cfg/customizationRules.js');

const {
    DEFAULT_CATALOG_OPTIONS,
    DEFAULT_DORITOS_UNITS,
    DEFAULT_COMBO_GROUPS_SPEC,
    inferUnitComplementOptionName,
    resolveCanonicalAddon,
    setDynamicAddonCatalog,
    clearDynamicAddonCatalog,
} = require('../src/cfg/addonCatalog.js');

const {
    validateCreateOrderInput,
    validatePublicTableOrderInput,
    validateCreateCatalogOptionInput,
    validateComboComplementGroupsInput,
} = require('../src/middlewares/inputValidator.js');
const { buildPrintJobPayload } = require('../src/services/PrintServices.js');

const { formatOrderMessage } = require('../src/cfg/whatsappWeb.js');
Module._load = origModuleLoad;

function buildMockCatalog(overrides = {}) {
    return DEFAULT_CATALOG_OPTIONS.map((opt, idx) => {
        const id = idx + 1;
        const custom = overrides[opt.name] || {};
        return {
            id,
            type: opt.type,
            name: opt.name,
            price: opt.price,
            sort_order: opt.sort_order,
            is_active: true,
            ...custom,
        };
    });
}

function findOpt(catalog, name) {
    const found = catalog.find((o) => o.name === name);
    assert.ok(found, `Opção "${name}" deve existir no catálogo mock`);
    return found;
}

function runMiddleware(mw, body, extraReq = {}) {
    return new Promise((resolve) => {
        const req = { body, params: {}, query: {}, ...extraReq };
        const res = {};
        mw(req, res, (err) => resolve({ err: err || null, req }));
    });
}

describe('Catálogo Unificado, Complementos, Yakisoba, Adicionais Avulsos e Destaques (Offline)', () => {
    it('CAT-01: catálogo padrão contém 18 opções (8 piece_complement incl. Doritos, 4 standalone_addon, 4 yakisoba_vegetable, 2 yakisoba_protein) + 2 peças Doritos + 5 combos configurados', () => {
        assert.equal(DEFAULT_CATALOG_OPTIONS.length, 18);
        assert.equal(
            DEFAULT_CATALOG_OPTIONS.filter((o) => o.type === 'piece_complement').length,
            8
        );
        assert.equal(
            DEFAULT_CATALOG_OPTIONS.filter((o) => o.type === 'standalone_addon').length,
            4
        );
        assert.equal(
            DEFAULT_CATALOG_OPTIONS.filter((o) => o.type === 'yakisoba_vegetable').length,
            4
        );
        assert.equal(
            DEFAULT_CATALOG_OPTIONS.filter((o) => o.type === 'yakisoba_protein').length,
            2
        );

        const doritosOpt = DEFAULT_CATALOG_OPTIONS.find((o) => o.name === 'Doritos');
        assert.ok(doritosOpt, 'Doritos deve constar como piece_complement');
        assert.equal(doritosOpt.type, 'piece_complement');
        assert.equal(doritosOpt.price, 1.0);

        assert.equal(DEFAULT_DORITOS_UNITS.length, 2);
        assert.deepEqual(
            DEFAULT_DORITOS_UNITS.map((u) => [u.category, u.name, u.price]),
            [
                ['Joy', 'Joy Doritos', 4.2],
                ['Hot Especial', 'Hot Salmão Doritos', 4.1],
            ]
        );
        assert.equal(DEFAULT_COMBO_GROUPS_SPEC.length, 5);

        assert.equal(inferUnitComplementOptionName('Joy Doritos'), 'Doritos');
        assert.equal(inferUnitComplementOptionName('Hot Salmão Doritos'), 'Doritos');
        assert.equal(inferUnitComplementOptionName('Joy Geleia de Morango'), 'Geleia de morango');
        assert.equal(inferUnitComplementOptionName('Joy Alho Poró'), 'Alho-poró');
        assert.equal(inferUnitComplementOptionName('Uramaki Salmão'), null);
    });

    it('CAT-02: Combo Shima Hot (swap_free) troca complemento p/ Doritos por R$ 0, remove por R$ 0, omite padrão intocado e exige escolha quando padrão está pausado', () => {
        const catalog = buildMockCatalog();
        const optGambei = findOpt(catalog, 'Gambei');
        const optAlhoPoro = findOpt(catalog, 'Alho-poró');
        const optGeleia = findOpt(catalog, 'Geleia de morango');
        const optDoritos = findOpt(catalog, 'Doritos');

        const combo = { id: 20, name: 'Combo Shima Hot (30 peças)', category: 'Combos Classic', price: 89.9 };
        const groups = [
            {
                id: 101,
                label: '10 Hot Gambei',
                piece_count: 10,
                group_mode: 'swap_free',
                default_option_id: optGambei.id,
                allow_remove: true,
            },
            {
                id: 102,
                label: '10 Hot Alho-Poró',
                piece_count: 10,
                group_mode: 'swap_free',
                default_option_id: optAlhoPoro.id,
                allow_remove: true,
            },
            {
                id: 103,
                label: '5 Hot Geleia',
                piece_count: 5,
                group_mode: 'swap_free',
                default_option_id: optGeleia.id,
                allow_remove: true,
            },
        ];

        // 1) Trocar Alho-Poró por Doritos (R$ 0) + Remover Geleia (R$ 0) + Manter Gambei (omitido no diff)
        const result = validateAndPriceItemCustomizations({
            menuItem: combo,
            groups,
            catalogOptions: catalog,
            rawCustomizations: [
                { customization_type: 'swap', group_id: 101, selected_option_id: optGambei.id },
                { customization_type: 'swap', group_id: 102, selected_option_id: optDoritos.id },
                { customization_type: 'remove', group_id: 103 },
            ],
        });

        assert.equal(result.unitExtraPrice, 0);
        assert.equal(result.resolvedCustomizations.length, 2, 'Grupo mantido no padrão ativo não deve gerar diff');
        assert.deepEqual(result.diffLines, [
            '10 Hot Alho-Poró -> TROCAR p/ Doritos',
            '5 Hot Geleia -> SEM complemento',
        ]);

        // 2) Pausar Geleia de morango -> sem personalização no grupo 103 deve rejeitar (400)
        const pausedCatalog = buildMockCatalog({ 'Geleia de morango': { is_active: false } });
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: combo,
                    groups,
                    catalogOptions: pausedCatalog,
                    rawCustomizations: [],
                }),
            (err) => err && err.status === 400 && err.message.includes('Geleia de morango')
        );

        // 3) Com Geleia pausada, trocar para Doritos ou remover deve passar por R$ 0
        const recovered = validateAndPriceItemCustomizations({
            menuItem: combo,
            groups,
            catalogOptions: pausedCatalog,
            rawCustomizations: [
                { customization_type: 'swap', group_id: 103, selected_option_id: optDoritos.id },
            ],
        });
        assert.equal(recovered.unitExtraPrice, 0);
        assert.deepEqual(recovered.diffLines, ['5 Hot Geleia -> TROCAR p/ Doritos']);

        // 4) Tentar trocar para um complemento pausado deve falhar (400)
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: combo,
                    groups,
                    catalogOptions: pausedCatalog,
                    rawCustomizations: [
                        { customization_type: 'swap', group_id: 102, selected_option_id: optGeleia.id },
                        { customization_type: 'remove', group_id: 103 },
                    ],
                }),
            (err) => err && err.status === 400 && err.message.includes('pausado')
        );
    });

    it('CAT-03: Joy Cream Cheese (base_paid_topping) remove Cream Cheese por R$ 0, cobra R$ 1,00/peça na cobertura paga (5 peças = +R$ 5,00) mesmo sem Cream Cheese e soma extra_piece', () => {
        const catalog = buildMockCatalog();
        const optCream = findOpt(catalog, 'Cream cheese');
        const optDoritos = findOpt(catalog, 'Doritos');
        const optGeleia = findOpt(catalog, 'Geleia de morango');

        const combo = { id: 30, name: 'Combo Shima Mix (20 peças)', category: 'Combos Simples', price: 69.9 };
        const groups = [
            {
                id: 201,
                label: '5 Joy Cream Cheese',
                piece_count: 5,
                group_mode: 'base_paid_topping',
                default_option_id: optCream.id,
                allow_remove: true,
                extra_unit_price: 1.0,
            },
        ];

        // 1) Apenas remover Cream Cheese -> R$ 0
        const onlyRemove = validateAndPriceItemCustomizations({
            menuItem: combo,
            groups,
            catalogOptions: catalog,
            rawCustomizations: [{ customization_type: 'remove', group_id: 201 }],
        });
        assert.equal(onlyRemove.unitExtraPrice, 0);
        assert.deepEqual(onlyRemove.diffLines, ['5 Joy Cream Cheese -> SEM Cream cheese']);

        // 2) Remover Cream Cheese + adicionar Doritos nas 5 peças + 2x extra Geleia -> +R$ 5,00 + R$ 2,00 = +R$ 7,00
        const removeAndTop = validateAndPriceItemCustomizations({
            menuItem: combo,
            groups,
            catalogOptions: catalog,
            rawCustomizations: [
                { customization_type: 'remove', group_id: 201 },
                { customization_type: 'paid_group_topping', group_id: 201, selected_option_id: optDoritos.id },
                { customization_type: 'extra_piece', selected_option_id: optGeleia.id, quantity: 2 },
            ],
        });
        assert.equal(removeAndTop.unitExtraPrice, 7.0);
        assert.deepEqual(removeAndTop.diffLines, [
            '5 Joy Cream Cheese -> SEM Cream cheese',
            '5 Joy Cream Cheese -> + Doritos (+R$ 5,00)',
            '+ 2x Geleia de morango (extra)',
        ]);

        // 3) Tentar 'swap' em grupo base_paid_topping deve rejeitar (400)
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: combo,
                    groups,
                    catalogOptions: catalog,
                    rawCustomizations: [
                        { customization_type: 'swap', group_id: 201, selected_option_id: optDoritos.id },
                    ],
                }),
            (err) => err && err.status === 400
        );
    });

    it('CAT-04: Yakisoba injeta automaticamente legumes pausados, permite remover legumes grátis, e proteína pausada bloqueia Yakisoba puro/Misto e sabor da Promoção', () => {
        const yakiMisto = { id: 40, name: 'Yakisoba Misto P', category: 'Yakisobas', price: 32.0 };
        const yakiFrango = { id: 41, name: 'Yakisoba de Frango P', category: 'Yakisobas', price: 29.0 };
        const promoYaki = { id: 42, name: 'Yakisoba P + 10 Hot', category: 'Promoções', price: 54.9 };

        assert.equal(isPureYakisobaMenuItem(yakiMisto), true);
        assert.equal(isPromoYakisobaMenuItem(promoYaki), true);
        assert.deepEqual(getYakisobaRequiredProteins(yakiMisto), ['frango', 'carne']);
        assert.deepEqual(getYakisobaRequiredProteins(yakiFrango), ['frango']);
        assert.deepEqual(getYakisobaRequiredProteins(promoYaki, 'Carne'), ['carne']);

        // 1) Brócolis pausado + cliente remove Cenoura -> injeta Sem Brócolis automaticamente sem duplicar
        const catalogPausedVeg = buildMockCatalog({ Brócolis: { is_active: false } });
        const optCenoura = findOpt(catalogPausedVeg, 'Cenoura');
        const yakiRes = validateAndPriceItemCustomizations({
            menuItem: yakiFrango,
            groups: [],
            catalogOptions: catalogPausedVeg,
            rawCustomizations: [
                { customization_type: 'yakisoba_remove_veg', selected_option_id: optCenoura.id },
            ],
        });
        assert.equal(yakiRes.unitExtraPrice, 0);
        assert.deepEqual(yakiRes.diffLines, ['Sem Cenoura', 'Sem Brócolis']);

        // 2) Carne pausada -> Yakisoba Misto bloqueado (400), Yakisoba Frango liberado, Promoção sabor Carne bloqueada (400), Promoção sabor Frango liberada
        const catalogPausedCarne = buildMockCatalog({ Carne: { is_active: false } });
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: yakiMisto,
                    groups: [],
                    catalogOptions: catalogPausedCarne,
                    rawCustomizations: [],
                }),
            (err) => err && err.status === 400 && err.message.includes('Carne')
        );

        const frangoOk = validateAndPriceItemCustomizations({
            menuItem: yakiFrango,
            groups: [],
            catalogOptions: catalogPausedCarne,
            rawCustomizations: [],
        });
        assert.equal(frangoOk.unitExtraPrice, 0);

        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: promoYaki,
                    groups: [],
                    catalogOptions: catalogPausedCarne,
                    rawCustomizations: [{ customization_type: 'yakisoba_flavor', value: 'Carne' }],
                }),
            (err) => err && err.status === 400 && err.message.includes('Carne')
        );

        const promoFrangoOk = validateAndPriceItemCustomizations({
            menuItem: promoYaki,
            groups: [],
            catalogOptions: catalogPausedCarne,
            rawCustomizations: [{ customization_type: 'yakisoba_flavor', value: 'Frango' }],
        });
        assert.deepEqual(promoFrangoOk.diffLines, ['Sabor: Frango']);
    });

    it('CAT-05: Regra Q15 — pedido somente de adicionais é proibido no delivery (400) e liberado em pickup, dine_in e mesa QR', async () => {
        // 1) Função pura
        assert.throws(
            () =>
                validateAddonsOnlyOrderRule({
                    orderType: 'delivery',
                    hasMenuItems: false,
                    hasUnitItems: false,
                    hasAddons: true,
                }),
            (err) => err && err.status === 400
        );
        assert.doesNotThrow(() =>
            validateAddonsOnlyOrderRule({
                orderType: 'pickup',
                hasMenuItems: false,
                hasUnitItems: false,
                hasAddons: true,
            })
        );
        assert.doesNotThrow(() =>
            validateAddonsOnlyOrderRule({
                orderType: 'dine_in',
                hasMenuItems: false,
                hasUnitItems: false,
                hasAddons: true,
            })
        );

        // 2) Middleware validateCreateOrderInput
        const deliveryRes = await runMiddleware(validateCreateOrderInput, {
            order_type: 'delivery',
            payment_method: 'Pix',
            address_id: 1,
            addons: [{ name: 'Molho tarê', quantity: 2 }],
        });
        assert.ok(deliveryRes.err && deliveryRes.err.status === 400, 'Delivery somente adicionais deve retornar 400');

        const pickupRes = await runMiddleware(validateCreateOrderInput, {
            order_type: 'pickup',
            payment_method: 'Pix',
            addons: [{ name: 'Molho tarê', quantity: 2 }],
        });
        assert.equal(pickupRes.err, null, 'Retirada somente adicionais deve passar validação');
        assert.equal(pickupRes.req.body.addons.length, 1);

        // 3) Middleware validatePublicTableOrderInput (Mesa QR)
        const mesaRes = await runMiddleware(validatePublicTableOrderInput, {
            table_number: '5',
            table_token: 'tok-mesa-5',
            customer_name: 'Maria',
            addons: [{ name: 'Gengibre', quantity: 1 }],
        });
        assert.equal(mesaRes.err, null, 'Mesa QR somente adicionais deve passar validação');

        // 4) Validadores de catalog-options e complement-groups
        const optValid = await runMiddleware(validateCreateCatalogOptionInput, {
            type: 'piece_complement',
            name: 'Cebolinha Crispy',
            price: 1.5,
        });
        assert.equal(optValid.err, null);

        const optInvalid = await runMiddleware(validateCreateCatalogOptionInput, {
            type: 'tipo_invalido',
            name: 'X',
            price: -2,
        });
        assert.ok(optInvalid.err && optInvalid.err.status === 400);

        const groupsValid = await runMiddleware(validateComboComplementGroupsInput, {
            groups: [
                {
                    label: '5 Hot Geleia',
                    piece_count: 5,
                    group_mode: 'swap_free',
                    default_option_id: 1,
                    allow_remove: true,
                },
            ],
        });
        assert.equal(groupsValid.err, null);
    });

    it('CAT-06: rankHighlightCombos filtra apenas combos com stock > 0 e ordena por 30d -> all-time -> is_featured/featured_order -> id', () => {
        const items = [
            { id: 1, name: 'Yakisoba Frango P', category: 'Yakisobas', stock: 20, is_featured: true, featured_order: 1 },
            { id: 2, name: 'Combo Sem Estoque', category: 'Combos Classic', stock: 0, is_featured: true, featured_order: 1 },
            { id: 3, name: 'Combo Shima Mix', category: 'Combos Simples', stock: 10, is_featured: false },
            { id: 4, name: 'Combo Shima Hot', category: 'Combos Classic', stock: 10, is_featured: true, featured_order: 2 },
            { id: 5, name: 'Combo Shima Black', category: 'Combos Premium', stock: 10, is_featured: true, featured_order: 1 },
            { id: 6, name: 'Combo Promocional 20p', category: 'Promoções', stock: 10, is_featured: false },
            { id: 7, name: 'Yakisoba P + 10 Hot', category: 'Promoções', stock: 10, is_featured: false },
        ];

        assert.equal(isEligibleHighlightCombo(items[0]), false, 'Yakisoba não entra em Destaques');
        assert.equal(isEligibleHighlightCombo(items[1]), false, 'Combo sem estoque não entra em Destaques');
        assert.equal(isEligibleHighlightCombo(items[5]), true, 'Promoção com "Combo" no nome entra em Destaques');
        assert.equal(isEligibleHighlightCombo(items[6]), false, 'Promoção sem "Combo" no nome não entra');

        const ranked = rankHighlightCombos({
            combos: items,
            sales30dMap: new Map([[3, 12], [6, 5]]),
            salesAllTimeMap: new Map([[3, 12], [6, 5], [4, 20]]),
            limit: 8,
        });

        assert.deepEqual(
            ranked.map((r) => [r.id, r.highlight_rank, r.highlight_source]),
            [
                [3, 1, 'sales_30d'],
                [6, 2, 'sales_30d'],
                [4, 3, 'sales_all_time'],
                [5, 4, 'featured_fallback'],
            ]
        );
    });

    it('CAT-07: formatOrderMessage renderiza diff de personalizações, adicionais itemizados e remove cláusula redundante de observações', () => {
        const msg = formatOrderMessage({
            id: 555,
            order_type: 'pickup',
            payment_method: 'Pix',
            total_amount: 101.9,
            notes: 'Sem gergelim | Adicionais: 2x Molho tarê (R$ 6,00)',
            Customer: { name: 'Ana Teste' },
            order_items: [
                {
                    quantity: 1,
                    subtotal: 95.9,
                    menuItem: { name: 'Combo Shima Mix (20 peças)' },
                    customizations: [
                        {
                            group_label: '5 Joy Cream Cheese',
                            customization_type: 'paid_group_topping',
                            selected_option_name: 'Doritos',
                            subtotal: 5.0,
                        },
                        {
                            customization_type: 'extra_piece',
                            selected_option_name: 'Geleia de morango',
                            quantity: 1,
                            subtotal: 1.0,
                        },
                    ],
                },
            ],
            order_addons: [
                { name: 'Molho tarê', quantity: 2, unit_price: 3.0, subtotal: 6.0 },
            ],
        });

        assert.ok(msg.includes('5 Joy Cream Cheese -> + Doritos (+R$ 5,00)'), `Mensagem deveria conter diff: ${msg}`);
        assert.ok(msg.includes('+ 1x Geleia de morango (extra)'), `Mensagem deveria conter extra: ${msg}`);
        assert.ok(msg.includes('2x Molho tarê'), `Mensagem deveria conter adicional itemizado: ${msg}`);
        assert.ok(msg.includes('Sem gergelim'), 'Observação livre deve ser preservada');
        assert.equal(msg.includes('Adicionais: 2x Molho tarê'), false, 'Cláusula redundante de Adicionais nas notas deve ser limpa');
    });

    it('CAT-08: cache dinâmico de addonCatalog permite atualização em memória e restauração segura', () => {
        try {
            setDynamicAddonCatalog([
                { name: 'Molho Especial Teste', price: 4.5, type: 'standalone_addon', is_active: true },
                { name: 'Pausado Teste', price: 2.0, type: 'piece_complement', is_active: false },
            ]);
            const special = resolveCanonicalAddon('Molho Especial Teste');
            assert.ok(special);
            assert.equal(special.price, 4.5);
            assert.equal(special.is_active, true);

            const paused = resolveCanonicalAddon('Pausado Teste');
            assert.ok(paused);
            assert.equal(paused.is_active, false);
        } finally {
            clearDynamicAddonCatalog();
        }
        const doritos = resolveCanonicalAddon('Doritos');
        assert.ok(doritos);
        assert.equal(doritos.price, 1.0);
        assert.equal(resolveCanonicalAddon('Molho Especial Teste'), null);
    });

    it('CAT-09: seedDefaultCatalogAndGroups protege IDs 1..32 em banco zerado de CI e vincula Doritos/links/grupos quando units e menu_items existem', async () => {
        const { seedDefaultCatalogAndGroups } = require('../src/cfg/catalogSeedHelper.js');

        function createMockQueryInterface({ units = [], menuItems = [] } = {}) {
            const tables = {
                catalog_options: [],
                units: units.map((u) => ({ ...u })),
                unit_option_links: [],
                menu_items: menuItems.map((m) => ({ ...m })),
                menu_item_complement_groups: [],
            };
            const inserts = [];
            return {
                tables,
                inserts,
                sequelize: {
                    async query(sql) {
                        if (sql.includes('FROM catalog_options')) return [tables.catalog_options];
                        if (sql.includes('FROM units')) return [tables.units];
                        if (sql.includes('FROM unit_option_links')) return [tables.unit_option_links];
                        if (sql.includes('FROM menu_items')) return [tables.menu_items];
                        if (sql.includes('FROM menu_item_complement_groups')) {
                            return [tables.menu_item_complement_groups];
                        }
                        return [[]];
                    },
                },
                async bulkInsert(tableName, rows) {
                    inserts.push({ tableName, count: rows.length });
                    const arr = tables[tableName];
                    let nextId = arr.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
                    for (const row of rows) {
                        arr.push({ id: nextId++, ...row });
                    }
                },
            };
        }

        // 1) Banco zerado (antes de db:seed:all no CI): popula 18 catalog_options e NÃO insere em units
        const emptyQi = createMockQueryInterface({ units: [], menuItems: [] });
        await seedDefaultCatalogAndGroups(emptyQi);
        assert.equal(emptyQi.tables.catalog_options.length, 18);
        assert.equal(
            emptyQi.tables.units.length,
            0,
            'Não deve inserir Doritos em units vazia antes do seeder 20261129120004-seed-units.js'
        );

        // 2) Banco já com units base e combos: insere 2 Doritos units, vincula links e cria 4 grupos do Combo Shima Hot
        const seededQi = createMockQueryInterface({
            units: [
                { id: 1, category: 'Sushi', name: 'Sushi Salmão' },
                { id: 11, category: 'Joy', name: 'Joy Alho-Poró' },
            ],
            menuItems: [
                { id: 10, name: 'Combo Shima Hot (30 peças)' },
            ],
        });
        await seedDefaultCatalogAndGroups(seededQi);
        assert.equal(seededQi.tables.catalog_options.length, 18);
        assert.equal(seededQi.tables.units.length, 4, 'Deve adicionar Joy Doritos e Hot Salmão Doritos após units base');
        assert.ok(seededQi.tables.units.some((u) => u.name === 'Joy Doritos' && u.id >= 12));
        assert.ok(seededQi.tables.units.some((u) => u.name === 'Hot Salmão Doritos' && u.id >= 12));
        assert.equal(seededQi.tables.unit_option_links.length, 3, 'Deve vincular Joy Alho-Poró, Joy Doritos e Hot Salmão Doritos');
        assert.equal(seededQi.tables.menu_item_complement_groups.length, 4, 'Deve criar os 4 grupos de Combo Shima Hot (30 peças)');
    });

    it('CAT-10: buildKitchenItemPresentation reescreve peças alteradas inline (combo, Joy Cream Cheese, Yakisoba e extras), remove bullets redundantes e preserva obs livre + fallback', () => {
        const { buildKitchenItemPresentation } = require('../src/cfg/customizationRules.js');

        // 1) Combo Shima Hot: troca Gambei -> Doritos, remove Geleia, adiciona peça extra e preserva obs livre
        const hotRes = buildKitchenItemPresentation(
            '10 Hot Gambei Couve Frita, 10 Hot Alho-Poró, 5 Hot Cenoura Frita, 5 Hot Geleia (opcional)',
            [
                {
                    group_label: '10 Hot Gambei',
                    customization_type: 'swap',
                    original_option_name: 'Gambei',
                    selected_option_name: 'Doritos',
                },
                {
                    group_label: '5 Hot Geleia',
                    customization_type: 'remove',
                    original_option_name: 'Geleia de morango',
                },
                {
                    customization_type: 'extra_piece',
                    selected_option_name: 'Doritos',
                    quantity: 2,
                },
            ],
            'caprichar no gergelim'
        );
        assert.deepEqual(hotRes.kitchenPieces, [
            { text: '10 Hot Doritos [ALTERADO]', highlighted: true },
            { text: '10 Hot Alho-Poró', highlighted: false },
            { text: '5 Hot Cenoura Frita', highlighted: false },
            { text: '5 Hot (SEM complemento) [ALTERADO]', highlighted: true },
            { text: '+ 2x Doritos [EXTRA]', highlighted: true },
        ]);
        assert.equal(hotRes.remainingNotes, 'caprichar no gergelim');

        // 2) Combo Shima Mix (Joy Cream Cheese — 3 combinações sem exibir preço na cozinha)
        const mixIngredients = '5 Sushi, 5 Joy Cream, 5 Uramaki Skin, 5 Hot';
        const mixPaidOnly = buildKitchenItemPresentation(mixIngredients, [
            {
                group_label: '5 Joy Cream Cheese',
                customization_type: 'paid_group_topping',
                original_option_name: 'Cream cheese',
                selected_option_name: 'Doritos',
                subtotal: 5.0,
            },
        ]);
        assert.deepEqual(mixPaidOnly.kitchenPieces[1], {
            text: '5 Joy Cream Cheese + Doritos [ALTERADO]',
            highlighted: true,
        });
        assert.equal(mixPaidOnly.remainingNotes, null);

        const mixRemoveOnly = buildKitchenItemPresentation(mixIngredients, [
            {
                group_label: '5 Joy Cream Cheese',
                customization_type: 'remove',
                original_option_name: 'Cream cheese',
            },
        ]);
        assert.deepEqual(mixRemoveOnly.kitchenPieces[1], {
            text: '5 Joy (SEM Cream Cheese) [ALTERADO]',
            highlighted: true,
        });

        const mixRemoveAndPaid = buildKitchenItemPresentation(mixIngredients, [
            {
                group_label: '5 Joy Cream Cheese',
                customization_type: 'remove',
                original_option_name: 'Cream cheese',
            },
            {
                group_label: '5 Joy Cream Cheese',
                customization_type: 'paid_group_topping',
                original_option_name: 'Cream cheese',
                selected_option_name: 'Doritos',
                subtotal: 5.0,
            },
        ]);
        assert.deepEqual(mixRemoveAndPaid.kitchenPieces[1], {
            text: '5 Joy (SEM Cream Cheese) + Doritos [ALTERADO]',
            highlighted: true,
        });

        // 3) Yakisoba Promoção: sabor destacado no topo, brócolis substituído e cenoura dividida preservando molho especial
        const yakRes = buildKitchenItemPresentation(
            'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra), 10 Hot Philadelphia',
            [
                { customization_type: 'yakisoba_flavor', selected_option_name: 'Misto' },
                { customization_type: 'yakisoba_remove_veg', selected_option_name: 'Brócolis' },
                { customization_type: 'yakisoba_remove_veg', selected_option_name: 'Cenoura' },
            ],
            null
        );
        assert.deepEqual(yakRes.kitchenPieces, [
            { text: 'Sabor: Misto [ALTERADO]', highlighted: true },
            { text: 'Macarrão', highlighted: false },
            { text: 'SEM Brócolis [ALTERADO]', highlighted: true },
            { text: 'couve-flor', highlighted: false },
            { text: 'repolho', highlighted: false },
            { text: 'SEM Cenoura [ALTERADO]', highlighted: true },
            { text: 'molho especial da casa (contém molho de ostra)', highlighted: false },
            { text: '10 Hot Philadelphia', highlighted: false },
        ]);
        assert.equal(yakRes.remainingNotes, null);

        // 4) Fallback seguro quando ingredients é nulo (nenhuma personalização se perde e sem R$ na cozinha)
        const fallbackRes = buildKitchenItemPresentation(
            null,
            [
                {
                    group_label: '5 Joy Cream Cheese',
                    customization_type: 'paid_group_topping',
                    selected_option_name: 'Doritos',
                    subtotal: 5.0,
                },
            ],
            'bem embalado'
        );
        assert.deepEqual(fallbackRes.kitchenPieces, []);
        assert.ok(fallbackRes.remainingNotes.includes('bem embalado'));
        assert.ok(fallbackRes.remainingNotes.includes('• 5 Joy Cream Cheese -> + Doritos'));
        assert.equal(fallbackRes.remainingNotes.includes('R$'), false);
    });

    it('CAT-11: Yakisoba unificado (Pequeno/Médio/Grande/Família) calcula preço por sabor no servidor, exige sabor, respeita pausa de proteína e migration arquiva legados com histórico', async () => {
        const {
            getYakisobaFlavorExtraPrice,
            validateAndPriceItemCustomizations,
            buildKitchenItemPresentation,
        } = require('../src/cfg/customizationRules.js');
        const unifyMigration = require('../src/migrations/20261213220000-unify-yakisoba-sizes.js');

        const opts = buildMockCatalog();
        const yakPeq = { id: 101, name: 'Yakisoba Pequeno', category: 'Yakisoba', price: 24.0 };
        const yakMed = { id: 102, name: 'Yakisoba Médio', category: 'Yakisoba', price: 31.0 };
        const yakGra = { id: 103, name: 'Yakisoba Grande', category: 'Yakisoba', price: 41.0 };
        const yakFam = { id: 104, name: 'Yakisoba Família', category: 'Yakisoba', price: 65.0 };

        // 1) Tabela oficial de preços extras por tamanho e sabor
        assert.equal(getYakisobaFlavorExtraPrice(yakPeq, 'Frango'), 0);
        assert.equal(getYakisobaFlavorExtraPrice(yakPeq, 'Carne'), 2);
        assert.equal(getYakisobaFlavorExtraPrice(yakPeq, 'Misto'), 2);
        assert.equal(getYakisobaFlavorExtraPrice(yakMed, 'Frango'), 0);
        assert.equal(getYakisobaFlavorExtraPrice(yakMed, 'Carne'), 2);
        assert.equal(getYakisobaFlavorExtraPrice(yakMed, 'Misto'), 4);
        assert.equal(getYakisobaFlavorExtraPrice(yakGra, 'Frango'), 0);
        assert.equal(getYakisobaFlavorExtraPrice(yakGra, 'Carne'), 2);
        assert.equal(getYakisobaFlavorExtraPrice(yakGra, 'Misto'), 4);
        assert.equal(getYakisobaFlavorExtraPrice(yakFam, 'Misto'), 0);

        // 2) Exige sabor nos 4 tamanhos unificados
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: yakPeq,
                    groups: [],
                    rawCustomizations: [],
                    catalogOptions: opts,
                }),
            /Selecione o sabor do Yakisoba/i
        );

        // 3) Valida preço final + diffLine (com +R$ na entrega e sem R$ na cozinha)
        const resMedMisto = validateAndPriceItemCustomizations({
            menuItem: yakMed,
            groups: [],
            rawCustomizations: [
                { customization_type: 'yakisoba_flavor', value: 'Misto' },
                { customization_type: 'yakisoba_remove_veg', option_name: 'Brócolis' },
            ],
            catalogOptions: opts,
        });
        assert.equal(resMedMisto.unitExtraPrice, 4.0);
        assert.ok(resMedMisto.diffLines.includes('Sabor: Misto (+R$ 4,00)'));

        const kitchenView = buildKitchenItemPresentation(
            unifyMigration.UNIFIED_YAKISOBA_ITEMS[1].ingredients,
            resMedMisto.resolvedCustomizations,
            null
        );
        assert.deepEqual(kitchenView.kitchenPieces[0], { text: 'Sabor: Misto [ALTERADO]', highlighted: true });
        assert.ok(kitchenView.kitchenPieces.some((p) => p.text === 'SEM Brócolis [ALTERADO]' && p.highlighted));
        assert.equal(kitchenView.kitchenPieces.some((p) => p.text.includes('R$')), false);

        // 4) Migration idempotente: insere 4 tamanhos, remove legado sem pedido e arquiva legado com histórico
        const dbRows = [
            { id: 13, name: 'Yakisoba de Frango (Médio)', category: 'Yakisoba', stock: 10 },
            { id: 14, name: 'Yakisoba de Carne (Médio)', category: 'Yakisoba', stock: 10 },
        ];
        const referencedIds = new Set([13]); // id 13 tem pedido histórico -> deve arquivar; id 14 -> deve deletar
        let nextId = 50;
        const mockQi = {
            sequelize: {
                async query(sql) {
                    if (sql.includes('SELECT id, name, category FROM menu_items')) {
                        return [dbRows.map((r) => ({ id: r.id, name: r.name, category: r.category }))];
                    }
                    if (sql.includes('LEFT JOIN orders')) {
                        return [
                            dbRows
                                .filter((r) => unifyMigration.LEGACY_YAKISOBA_NAMES.includes(r.name) && !referencedIds.has(r.id))
                                .map((r) => ({ id: r.id })),
                        ];
                    }
                    return [[]];
                },
            },
            async bulkInsert(table, rows) {
                assert.equal(table, 'menu_items');
                for (const r of rows) dbRows.push({ id: nextId++, ...r });
            },
            async bulkUpdate(table, values, where) {
                assert.equal(table, 'menu_items');
                const ids = Array.isArray(where.id) ? where.id : [where.id];
                for (const r of dbRows) {
                    if (ids.includes(r.id)) Object.assign(r, values);
                }
            },
            async bulkDelete(table, where) {
                assert.equal(table, 'menu_items');
                const ids = new Set(Array.isArray(where.id) ? where.id : [where.id]);
                for (let i = dbRows.length - 1; i >= 0; i--) {
                    if (ids.has(dbRows[i].id)) dbRows.splice(i, 1);
                }
            },
        };

        await unifyMigration.up(mockQi);
        assert.equal(dbRows.filter((r) => r.category === 'Yakisoba').length, 4);
        assert.equal(dbRows.some((r) => r.id === 14), false, 'Legado sem histórico deve ser removido');
        const archived13 = dbRows.find((r) => r.id === 13);
        assert.ok(archived13 && archived13.category === 'Yakisoba (Arquivo)' && archived13.stock === 0);

        // 2ª execução idempotente não duplica
        await unifyMigration.up(mockQi);
        assert.equal(dbRows.filter((r) => r.category === 'Yakisoba').length, 4);
    });

    it('CAT-12: score balanceado de popularidade (amortecimento >3 un., recência 7d vs peso igual em custom, desempate receita e isComboMenuItem)', () => {
        assert.equal(isComboMenuItem({ name: 'Combo Mix', category: 'Combos Simples', stock: 0 }), true);
        assert.equal(isEligibleHighlightCombo({ name: 'Combo Mix', category: 'Combos Simples', stock: 0 }), false);
        assert.equal(isComboMenuItem({ name: 'Coca-Cola 350ml', category: 'Bebidas', stock: 50 }), false);

        // Pedidos Pendentes não efetivados (Pix/encomenda) são excluídos, mas pedido PDV ativo com "Não confirmada" conta
        assert.equal(isUnconfirmedPendingOrder({ status: 'Pendente', origin: 'site', payment_method: 'Pix' }), true);
        assert.equal(isUnconfirmedPendingOrder({ status: 'Pendente', origin: 'pdv', payment_method: 'Pix' }), true);
        assert.equal(isUnconfirmedPendingOrder({ status: 'Pendente', origin: 'pdv', payment_method: 'Não confirmada' }), false);
        assert.equal(isUnconfirmedPendingOrder({ status: 'Confirmado', origin: 'site', payment_method: 'Dinheiro' }), false);

        // Amortecimento logarítmico acima de 3 unidades por pedido
        assert.equal(computeOrderQuantityWeight(0), 0);
        assert.equal(computeOrderQuantityWeight(1), 1);
        assert.equal(computeOrderQuantityWeight(3), 3);
        const w20 = computeOrderQuantityWeight(20);
        assert.ok(w20 > 7 && w20 < 8, `Peso de 20 unidades em 1 pedido deveria ficar entre 7 e 8, obtido ${w20}`);

        // 6 pedidos distintos de 1 un. (score 18) devem superar 1 único pedido isolado de 20 un. (score ~9.17)
        const score6Distinct = computePopularityScore({ orderCount: 6, dampedQty: 6, applyRecencyBonus: false });
        const score1Outlier20 = computePopularityScore({ orderCount: 1, dampedQty: w20, applyRecencyBonus: false });
        assert.ok(
            score6Distinct > score1Outlier20,
            `6 pedidos distintos (${score6Distinct}) devem superar 1 pedido isolado de 20 un. (${score1Outlier20})`
        );

        // Bônus de recência (+35% nos últimos 7d) em janela móvel vs peso igual em período fixo custom
        const items = [
            { id: 10, name: 'Combo Recente', category: 'Combos Classic', stock: 10, is_featured: false },
            { id: 11, name: 'Combo Antigo Mesmo Volume', category: 'Combos Classic', stock: 10, is_featured: false },
            { id: 12, name: 'Combo Outlier 20un', category: 'Combos Premium', stock: 10, is_featured: false },
            { id: 13, name: 'Combo Fallback', category: 'Combos Simples', stock: 10, is_featured: true, featured_order: 1 },
            { id: 14, name: 'Combo Zerado', category: 'Combos Classic', stock: 0, is_featured: true, featured_order: 1 },
        ];

        const windowStatsMap = new Map([
            [10, { orderCount: 4, totalQuantity: 4, dampedQty: 4, revenue: 300, recentOrderCount: 4, recentDampedQty: 4 }],
            [11, { orderCount: 4, totalQuantity: 4, dampedQty: 4, revenue: 350, recentOrderCount: 0, recentDampedQty: 0 }],
            [12, { orderCount: 1, totalQuantity: 20, dampedQty: w20, revenue: 2000, recentOrderCount: 1, recentDampedQty: w20 }],
        ]);

        // Em janela móvel (30d, applyRecencyBonus=true): Combo Recente (score 16.2) supera Combo Outlier (~12.38) e Combo Antigo (12)
        const rankedRolling = rankHighlightCombos({
            combos: items,
            windowStatsMap,
            windowMode: '30d',
            applyRecencyBonus: true,
            limit: 4,
        });
        assert.deepEqual(
            rankedRolling.map((r) => r.id),
            [10, 12, 11, 13]
        );
        assert.equal(rankedRolling[0].highlight_source, 'sales_30d');
        assert.equal(rankedRolling[3].highlight_source, 'featured_fallback');
        assert.equal(rankedRolling.some((r) => r.id === 14), false, 'Combo sem estoque não entra');

        // Em período fixo custom (applyRecencyBonus=false): Combo 10 e 11 empatam no score (12) -> desempate por receita (350 > 300) favorece 11!
        const rankedCustom = rankHighlightCombos({
            combos: items,
            windowStatsMap,
            windowMode: 'custom',
            applyRecencyBonus: false,
            limit: 4,
        });
        assert.deepEqual(
            rankedCustom.map((r) => r.id),
            [11, 10, 12, 13]
        );
        assert.equal(rankedCustom[0].highlight_source, 'sales_window');
    });

    it('CAT-13: Yakisoba Médio Misto (incluindo prefixo "Sabor: Misto") sempre precifica R$ 35,00 e propaga sabor/valor nos cupons Cozinha e Motoboy', () => {
        const opts = buildMockCatalog();
        const yakMed = {
            id: 453,
            name: 'Yakisoba Médio',
            category: 'Yakisoba',
            price: 31.0,
            ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial da casa',
        };

        for (const rawFlavor of ['Misto', 'misto', 'Sabor: Misto', '  sabor : misto  ']) {
            const res = validateAndPriceItemCustomizations({
                menuItem: yakMed,
                groups: [],
                rawCustomizations: [{ customization_type: 'yakisoba_flavor', value: rawFlavor }],
                catalogOptions: opts,
            });
            assert.equal(res.unitExtraPrice, 4.0, `Sabor "${rawFlavor}" deve somar +4,00`);
            assert.equal(Number((yakMed.price + res.unitExtraPrice).toFixed(2)), 35.0);
            assert.equal(res.resolvedCustomizations[0].selected_option_name, 'Misto');
            assert.equal(res.resolvedCustomizations[0].subtotal, 4.0);
            assert.ok(res.diffLines.includes('Sabor: Misto (+R$ 4,00)'));

            const orderFake = {
                id: 999,
                customer_id: 1,
                status: 'Confirmado',
                order_type: 'delivery',
                paid: true,
                payment_method: 'Pix',
                total_amount: 35.0,
                delivery_fee: 0,
                discount_amount: 0,
                Customer: { name: 'Cliente Teste', phone: null },
                order_items: [
                    {
                        id: 1,
                        menu_item_id: yakMed.id,
                        quantity: 1,
                        unit_price: 35.0,
                        subtotal: 35.0,
                        notes: null,
                        menuItem: yakMed,
                        customizations: res.resolvedCustomizations,
                    },
                ],
                unit_items: [],
                order_addons: [],
            };

            const kitchenJob = buildPrintJobPayload(orderFake, { ticketType: 'kitchen' });
            assert.equal(kitchenJob.items[0].unit_price, 35.0);
            assert.ok(
                kitchenJob.items[0].kitchen_pieces.some((p) => p.text === 'Sabor: Misto [ALTERADO]'),
                'Cupom da cozinha deve destacar Sabor: Misto'
            );

            const deliveryJob = buildPrintJobPayload(orderFake, { ticketType: 'delivery' });
            assert.equal(deliveryJob.items[0].unit_price, 35.0);
            assert.equal(deliveryJob.order.total_amount, 35.0);
            assert.ok(String(deliveryJob.items[0].notes || '').includes('Sabor: Misto (+R$ 4,00)'));
        }
    });

    it('CAT-14: syncMonteSeuComboCatalogUnits remove Sushi Salmão Black, adiciona flambados + Joy/Hot Camarão de forma idempotente e protege banco zerado de CI', async () => {
        const {
            MONTE_SEU_COMBO_EXTRA_UNITS,
            REMOVED_LEGACY_UNIT_NAMES,
            syncMonteSeuComboCatalogUnits,
        } = require('../src/cfg/unitCatalogUpdates.js');
        const migration = require('../src/migrations/20261226213000-sync-monte-seu-combo-flambados-camarao-units.js');
        const { UNIT_ITEMS } = require('../src/seeders/20261129120004-seed-units.js');
        const { UNIT_INGREDIENT_ALIASES } = require('../src/cfg/comboUnitCatalog.js');
        const { getUnitQuantityStep } = require('../src/cfg/unitRules.js');

        // 1) Definição oficial das 6 novas peças e remoção de Sushi Salmão Black
        assert.deepEqual(REMOVED_LEGACY_UNIT_NAMES, ['Sushi Salmão Black']);
        assert.deepEqual(
            MONTE_SEU_COMBO_EXTRA_UNITS.map((u) => [u.category, u.name, u.price]),
            [
                ['Sushi', 'Sushi Salmão Flambado', 3.0],
                ['Sushi', 'Sushi Peixe Branco Flambado', 3.0],
                ['Sashimi', 'Sashimi Salmão Flambado', 4.2],
                ['Sashimi', 'Sashimi Peixe Branco Flambado', 4.2],
                ['Joy', 'Joy Camarão', 4.5],
                ['Hot', 'Hot Camarão', 4.0],
            ]
        );

        // Passo de quantidade por peça
        assert.equal(getUnitQuantityStep({ category: 'Hot', name: 'Hot Camarão' }), 5);
        assert.equal(getUnitQuantityStep({ category: 'Joy', name: 'Joy Camarão' }), 1);
        assert.equal(getUnitQuantityStep({ category: 'Sushi', name: 'Sushi Salmão Flambado' }), 1);
        assert.equal(getUnitQuantityStep({ category: 'Sashimi', name: 'Sashimi Peixe Branco Flambado' }), 1);

        // Seeder base não contém Sushi Salmão Black e preserva IDs 1..3 e 5..32
        assert.equal(UNIT_ITEMS.some((u) => u.name === 'Sushi Salmão Black'), false);
        assert.equal(UNIT_ITEMS.find((u) => u.id === 1)?.name, 'Sushi Salmão');
        assert.equal(UNIT_ITEMS.find((u) => u.id === 5)?.name, 'Joy Cream Cheese');
        assert.equal(UNIT_ITEMS.find((u) => u.id === 24)?.name, 'Sashimi Salmão Black');
        assert.equal(
            UNIT_INGREDIENT_ALIASES.some((a) => a.unitName === 'Sushi Salmão Black'),
            false,
            'Alias legado de Sushi Salmão Black deve ser removido'
        );

        function createMockQi(initialUnits = []) {
            const units = initialUnits.map((u) => ({ ...u }));
            let nextId = units.reduce((max, u) => Math.max(max, Number(u.id || 0)), 0) + 1;
            return {
                units,
                sequelize: {
                    async query(sql) {
                        if (sql.includes('FROM units')) {
                            return [units.map((u) => ({ ...u }))];
                        }
                        return [[]];
                    },
                },
                async bulkDelete(table, where) {
                    if (table !== 'units') return;
                    const ids = Array.isArray(where?.id) ? where.id.map(Number) : [Number(where?.id)];
                    for (let i = units.length - 1; i >= 0; i -= 1) {
                        if (ids.includes(Number(units[i].id))) {
                            units.splice(i, 1);
                        }
                    }
                },
                async bulkInsert(table, rows) {
                    if (table !== 'units') return;
                    for (const row of rows) {
                        units.push({ id: nextId++, ...row });
                    }
                },
            };
        }

        // 2) Banco vazio (antes do seeder no CI): não insere para não roubar IDs 1..32
        const emptyQi = createMockQi([]);
        const emptyResult = await syncMonteSeuComboCatalogUnits(emptyQi);
        assert.equal(emptyResult.skippedEmptyTable, true);
        assert.equal(emptyQi.units.length, 0);

        // 3) Banco já populado com peças legadas (incluindo Sushi Salmão Black id=4)
        const populatedQi = createMockQi([
            { id: 1, category: 'Sushi', name: 'Sushi Salmão', price: 3.0 },
            { id: 3, category: 'Sushi', name: 'Sushi Kani', price: 3.0 },
            { id: 4, category: 'Sushi', name: 'Sushi Salmão Black', price: 3.0 },
            { id: 5, category: 'Joy', name: 'Joy Cream Cheese', price: 4.2 },
            { id: 24, category: 'Sashimi', name: 'Sashimi Salmão Black', price: 4.2 },
            { id: 25, category: 'Hot', name: 'Hot Salmão', price: 3.1 },
        ]);

        await migration.up(populatedQi);
        assert.equal(populatedQi.units.some((u) => u.name === 'Sushi Salmão Black'), false);
        assert.equal(populatedQi.units.some((u) => u.name === 'Sushi Kani Flambado'), false);
        assert.equal(populatedQi.units.some((u) => u.name === 'Sashimi Salmão Black Flambado'), false);
        assert.equal(populatedQi.units.find((u) => u.id === 1)?.name, 'Sushi Salmão');
        assert.equal(populatedQi.units.find((u) => u.id === 5)?.name, 'Joy Cream Cheese');
        assert.equal(populatedQi.units.find((u) => u.id === 24)?.name, 'Sashimi Salmão Black');
        assert.equal(populatedQi.units.length, 11, '5 preservadas + 6 novas peças');

        for (const expected of MONTE_SEU_COMBO_EXTRA_UNITS) {
            const created = populatedQi.units.find((u) => u.name === expected.name);
            assert.ok(created, `Peça "${expected.name}" deve ser criada`);
            assert.equal(created.category, expected.category);
            assert.equal(Number(created.price), expected.price);
        }

        // 4) Idempotência: segunda execução não duplica nem remove nada
        const secondRes = await syncMonteSeuComboCatalogUnits(populatedQi);
        assert.equal(secondRes.removedCount, 0);
        assert.equal(secondRes.insertedCount, 0);
        assert.equal(populatedQi.units.length, 11);
    });

    it('CAT-15: syncBigHotAndJellies e migration/seeder criam Big Hot e 3 geleias exclusivas idempotentemente sem vazar para adicionais gerais', async () => {
        const {
            DEFAULT_BIG_HOT_MENU_ITEM,
            DEFAULT_BIG_HOT_JELLY_OPTIONS,
            syncBigHotAndJellies,
        } = require('../src/cfg/bigHotCatalogUpdates.js');
        const migration = require('../src/migrations/20261229194000-sync-big-hot-and-jelly-options.js');
        const seeder = require('../src/seeders/20261229194001-seed-big-hot-and-jellies.js');

        assert.equal(DEFAULT_BIG_HOT_MENU_ITEM.name, 'Big Hot');
        assert.equal(DEFAULT_BIG_HOT_MENU_ITEM.category, 'Temaki');
        assert.equal(DEFAULT_BIG_HOT_MENU_ITEM.price, 47.0);
        assert.equal(DEFAULT_BIG_HOT_MENU_ITEM.quantity, 1);
        assert.equal(DEFAULT_BIG_HOT_MENU_ITEM.stock, 50);
        assert.deepEqual(
            DEFAULT_BIG_HOT_JELLY_OPTIONS.map((o) => o.name),
            ['Geleia de morango', 'Geleia de pimenta', 'Geleia de menta com hortelã']
        );
        for (const opt of DEFAULT_BIG_HOT_JELLY_OPTIONS) {
            assert.equal(opt.type, 'big_hot_jelly');
            assert.equal(opt.price, 0.0);
        }

        function createMockQi({ menuItems = [], catalogOptions = [] } = {}) {
            const tables = {
                menu_items: menuItems.map((m) => ({ ...m })),
                catalog_options: catalogOptions.map((c) => ({ ...c })),
            };
            const enumChanges = [];
            return {
                tables,
                enumChanges,
                sequelize: {
                    async query(sql) {
                        if (sql.includes('FROM catalog_options')) {
                            return [tables.catalog_options.map((c) => ({ ...c }))];
                        }
                        if (sql.includes('FROM menu_items')) {
                            return [tables.menu_items.map((m) => ({ ...m }))];
                        }
                        return [[]];
                    },
                },
                async changeColumn(table, column, spec) {
                    enumChanges.push({ table, column, spec });
                },
                async bulkInsert(table, rows) {
                    const arr = tables[table];
                    let nextId = arr.reduce((max, r) => Math.max(max, Number(r.id || 0)), 0) + 1;
                    for (const row of rows) {
                        arr.push({ id: nextId++, ...row });
                    }
                },
            };
        }

        const mockSequelize = { ENUM: (...vals) => ({ type: 'ENUM', values: vals }) };

        // 1) Banco vazio de CI na migration (allowEmptyMenuTable=false): insere as 3 geleias e pula menu_items vazia
        const emptyQi = createMockQi({ menuItems: [], catalogOptions: [] });
        await migration.up(emptyQi, mockSequelize);
        assert.equal(emptyQi.tables.catalog_options.length, 3);
        assert.equal(emptyQi.tables.menu_items.length, 0, 'Migration não deve roubar id=1 em menu_items vazia');
        assert.ok(emptyQi.enumChanges.some((c) => c.table === 'catalog_options' && c.column === 'type'));
        assert.ok(
            emptyQi.enumChanges.some(
                (c) => c.table === 'order_item_customizations' && c.column === 'customization_type'
            )
        );

        // 2) Seeder em banco vazio/populado cria Big Hot e garante as 3 geleias sem duplicar
        await seeder.up(emptyQi);
        assert.equal(emptyQi.tables.catalog_options.length, 3);
        assert.equal(emptyQi.tables.menu_items.length, 1);
        assert.equal(emptyQi.tables.menu_items[0].name, 'Big Hot');
        assert.equal(emptyQi.tables.menu_items[0].category, 'Temaki');
        assert.equal(Number(emptyQi.tables.menu_items[0].price), 47.0);

        // 3) Banco onde Big Hot já foi personalizado pelo Admin (preço R$ 52,00 e estoque 12): preserva dados e não duplica
        const existingQi = createMockQi({
            menuItems: [
                { id: 1, name: 'Combo Shima Start (20 peças)', category: 'Combos Simples', price: 45, stock: 50 },
                { id: 42, name: 'Big Hot', category: 'Entradas', price: 52.0, stock: 12 },
            ],
            catalogOptions: [],
        });
        const firstRun = await syncBigHotAndJellies(existingQi, { allowEmptyMenuTable: false });
        assert.equal(firstRun.insertedJelliesCount, 3);
        assert.equal(firstRun.insertedBigHot, false);
        const bigHotAfter1 = existingQi.tables.menu_items.find((m) => m.name === 'Big Hot');
        assert.equal(Number(bigHotAfter1.price), 52.0);
        assert.equal(Number(bigHotAfter1.stock), 12);
        assert.equal(bigHotAfter1.category, 'Entradas');

        // 4) 2ª execução idempotente não duplica nada
        const secondRun = await syncBigHotAndJellies(existingQi, { allowEmptyMenuTable: false });
        assert.equal(secondRun.insertedJelliesCount, 0);
        assert.equal(secondRun.insertedBigHot, false);
        assert.equal(existingQi.tables.catalog_options.length, 3);
        assert.equal(existingQi.tables.menu_items.filter((m) => m.name === 'Big Hot').length, 1);

        // 5) Geleia de menta com hortelã (type: big_hot_jelly) não entra no cache de adicionais gerais
        try {
            setDynamicAddonCatalog([
                { id: 101, type: 'big_hot_jelly', name: 'Geleia de menta com hortelã', price: 0, is_active: true },
                { id: 102, type: 'piece_complement', name: 'Doritos', price: 1.0, is_active: true },
            ]);
            assert.equal(resolveCanonicalAddon('Geleia de menta com hortelã'), null);
            assert.ok(resolveCanonicalAddon('Doritos'));
        } finally {
            clearDynamicAddonCatalog();
        }
    });

    it('CAT-16: Big Hot valida escolha obrigatória de geleia (ou Sem geleia), respeita preço/pausa do Admin, bloqueia outros complementos e libera Sem geleia quando todas estiverem pausadas', async () => {
        const { isBigHotMenuItem } = require('../src/cfg/customizationRules.js');
        const { DEFAULT_BIG_HOT_JELLY_OPTIONS } = require('../src/cfg/bigHotCatalogUpdates.js');

        const bigHotItem = { id: 700, name: 'Big Hot', category: 'Temaki', price: 47.0 };
        const bigHotVariant = { id: 701, name: 'Big Hot Salmão', category: 'Temaki', price: 49.0 };
        const temakiCru = { id: 702, name: 'Temaki Salmão Cru', category: 'Temaki', price: 42.0 };
        const comboMix = { id: 703, name: 'Combo Shima Mix (20 peças)', category: 'Combos Simples', price: 52.0 };

        assert.equal(isBigHotMenuItem(bigHotItem), true);
        assert.equal(isBigHotMenuItem(bigHotVariant), true);
        assert.equal(isBigHotMenuItem(temakiCru), false);
        assert.equal(isBigHotMenuItem(comboMix), false);

        const baseCatalog = buildMockCatalog();
        const jellies = DEFAULT_BIG_HOT_JELLY_OPTIONS.map((opt, idx) => ({
            id: 500 + idx + 1,
            type: 'big_hot_jelly',
            name: opt.name,
            price: opt.price,
            sort_order: opt.sort_order,
            is_active: true,
        }));
        const fullCatalog = [...baseCatalog, ...jellies];
        const mentaOpt = jellies.find((j) => j.name === 'Geleia de menta com hortelã');
        const morangoOpt = jellies.find((j) => j.name === 'Geleia de morango');

        // Caso A1: geleia válida grátis (R$ 0,00)
        const resMentaGratis = validateAndPriceItemCustomizations({
            menuItem: bigHotItem,
            groups: [],
            rawCustomizations: [
                { customization_type: 'big_hot_jelly', option_name: 'Geleia de menta com hortelã' },
            ],
            catalogOptions: fullCatalog,
        });
        assert.equal(resMentaGratis.unitExtraPrice, 0);
        assert.deepEqual(resMentaGratis.diffLines, ['Geleia: Geleia de menta com hortelã']);
        assert.equal(resMentaGratis.resolvedCustomizations[0].selected_option_id, mentaOpt.id);

        // Caso A2: Admin alterou o preço da Geleia de menta com hortelã para R$ 2,50
        const pricedCatalog = fullCatalog.map((o) =>
            o.id === mentaOpt.id ? { ...o, price: 2.5 } : o
        );
        const resMentaPaga = validateAndPriceItemCustomizations({
            menuItem: bigHotItem,
            groups: [],
            rawCustomizations: [
                { customization_type: 'big_hot_jelly', option_id: mentaOpt.id },
            ],
            catalogOptions: pricedCatalog,
        });
        assert.equal(resMentaPaga.unitExtraPrice, 2.5);
        assert.deepEqual(resMentaPaga.diffLines, ['Geleia: Geleia de menta com hortelã (+R$ 2,50)']);

        // Caso B: escolha explícita "Sem geleia"
        const resSemGeleia = validateAndPriceItemCustomizations({
            menuItem: bigHotItem,
            groups: [],
            rawCustomizations: [{ customization_type: 'big_hot_jelly', value: 'Sem geleia' }],
            catalogOptions: fullCatalog,
        });
        assert.equal(resSemGeleia.unitExtraPrice, 0);
        assert.deepEqual(resSemGeleia.diffLines, ['Sem geleia']);
        assert.equal(resSemGeleia.resolvedCustomizations[0].selected_option_id, null);
        assert.equal(resSemGeleia.resolvedCustomizations[0].selected_option_name, 'Sem geleia');

        // Caso C: bloqueio quando nenhuma escolha é enviada havendo geleias ativas
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: bigHotItem,
                    groups: [],
                    rawCustomizations: [],
                    catalogOptions: fullCatalog,
                }),
            /Selecione uma opção de geleia ou "Sem geleia" para o Big Hot/i
        );

        // Caso D1: bloqueio de complementos comuns (extra_piece Cream cheese / Doritos) no Big Hot
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: bigHotItem,
                    groups: [],
                    rawCustomizations: [
                        { customization_type: 'big_hot_jelly', option_id: mentaOpt.id },
                        { customization_type: 'extra_piece', option_name: 'Cream cheese', quantity: 1 },
                    ],
                    catalogOptions: fullCatalog,
                }),
            /aceita apenas opções de geleia/i
        );

        // Caso D2: bloqueio de geleia pausada pelo Admin
        const pausedMorangoCatalog = fullCatalog.map((o) =>
            o.id === morangoOpt.id ? { ...o, is_active: false } : o
        );
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: bigHotItem,
                    groups: [],
                    rawCustomizations: [
                        { customization_type: 'big_hot_jelly', option_id: morangoOpt.id },
                    ],
                    catalogOptions: pausedMorangoCatalog,
                }),
            /pausada/i
        );

        // Caso D3: bloqueio de 2 geleias simultâneas no mesmo Big Hot
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: bigHotItem,
                    groups: [],
                    rawCustomizations: [
                        { customization_type: 'big_hot_jelly', option_id: morangoOpt.id },
                        { customization_type: 'big_hot_jelly', option_id: mentaOpt.id },
                    ],
                    catalogOptions: fullCatalog,
                }),
            /apenas uma opção de geleia/i
        );

        // Caso D4: bloqueio de big_hot_jelly em item que não é Big Hot
        assert.throws(
            () =>
                validateAndPriceItemCustomizations({
                    menuItem: temakiCru,
                    groups: [],
                    rawCustomizations: [
                        { customization_type: 'big_hot_jelly', option_id: mentaOpt.id },
                    ],
                    catalogOptions: fullCatalog,
                }),
            /não aceita seleção de geleia exclusiva do Big Hot/i
        );

        // Caso E: todas as geleias pausadas ou removidas -> Big Hot aceita customizations: [] saindo "Sem geleia"
        const allPausedCatalog = fullCatalog.map((o) =>
            o.type === 'big_hot_jelly' ? { ...o, is_active: false } : o
        );
        const resTodasPausadas = validateAndPriceItemCustomizations({
            menuItem: bigHotItem,
            groups: [],
            rawCustomizations: [],
            catalogOptions: allPausedCatalog,
        });
        assert.equal(resTodasPausadas.unitExtraPrice, 0);
        assert.deepEqual(resTodasPausadas.diffLines, ['Sem geleia']);
        assert.equal(resTodasPausadas.resolvedCustomizations.length, 1);
        assert.equal(resTodasPausadas.resolvedCustomizations[0].selected_option_name, 'Sem geleia');

        // Validador HTTP aceita big_hot_jelly em POST /pedidos/ e POST /pedidos/mesa
        const mwOrder = await runMiddleware(validateCreateOrderInput, {
            order_type: 'pickup',
            payment_method: 'Pix',
            order_items: [
                {
                    menu_item_id: 700,
                    quantity: 1,
                    customizations: [
                        { customization_type: 'big_hot_jelly', value: 'Geleia de menta com hortelã' },
                    ],
                },
            ],
        });
        assert.equal(mwOrder.err, null);
        assert.equal(mwOrder.req.body.order_items[0].customizations[0].customization_type, 'big_hot_jelly');
        assert.equal(mwOrder.req.body.order_items[0].customizations[0].value, 'Geleia de menta com hortelã');

        const mwMesa = await runMiddleware(validatePublicTableOrderInput, {
            table_number: 2,
            table_token: 'tok-mesa-2-valido',
            customer_name: 'Cliente Big Hot',
            order_items: [
                {
                    menu_item_id: 700,
                    quantity: 1,
                    customizations: [{ customization_type: 'big_hot_jelly', value: 'Sem geleia' }],
                },
            ],
        });
        assert.equal(mwMesa.err, null);
    });

    it('CAT-17: comanda da cozinha, comanda de entrega, WhatsApp e validador de catalog-options suportam big_hot_jelly corretamente', async () => {
        const { buildKitchenItemPresentation } = require('../src/cfg/customizationRules.js');

        // 1) Cozinha destaca geleia escolhida ou SEM geleia em negrito no topo sem exibir R$
        const kitchenComGeleia = buildKitchenItemPresentation(
            'Alga nori, arroz japonês, salmão, cream cheese',
            [
                {
                    customization_type: 'big_hot_jelly',
                    selected_option_name: 'Geleia de menta com hortelã',
                    subtotal: 2.5,
                },
            ],
            'sem cebolinha'
        );
        assert.deepEqual(kitchenComGeleia.kitchenPieces[0], {
            text: 'Geleia: Geleia de menta com hortelã [ALTERADO]',
            highlighted: true,
        });
        assert.equal(
            kitchenComGeleia.kitchenPieces.some((p) => p.text.includes('R$')),
            false,
            'Via da cozinha não deve imprimir valores em R$'
        );
        assert.equal(kitchenComGeleia.remainingNotes, 'sem cebolinha');

        const kitchenSemGeleia = buildKitchenItemPresentation(
            'Alga nori, arroz japonês, salmão',
            [{ customization_type: 'big_hot_jelly', selected_option_name: 'Sem geleia', subtotal: 0 }],
            null
        );
        assert.deepEqual(kitchenSemGeleia.kitchenPieces[0], {
            text: 'SEM geleia [ALTERADO]',
            highlighted: true,
        });

        // 2) buildPrintJobPayload (kitchen vs delivery) e formatOrderMessage (WhatsApp)
        const fakeOrder = {
            id: 9817,
            order_type: 'delivery',
            payment_method: 'Pix',
            paid: true,
            total_amount: 47.0,
            delivery_fee: 0,
            delivery_address: 'Rua Teste, 10 - Centro, Vitória - ES',
            Customer: { name: 'Cliente Big Hot', phone: '5527999990000' },
            order_items: [
                {
                    quantity: 1,
                    unit_price: 47.0,
                    subtotal: 47.0,
                    Menu_item: {
                        name: 'Big Hot',
                        ingredients: 'Alga nori, arroz japonês, salmão, cream cheese',
                    },
                    customizations: [
                        {
                            customization_type: 'big_hot_jelly',
                            selected_option_name: 'Geleia de menta com hortelã',
                            subtotal: 0,
                        },
                    ],
                },
                {
                    quantity: 1,
                    unit_price: 47.0,
                    subtotal: 47.0,
                    Menu_item: {
                        name: 'Big Hot',
                        ingredients: 'Alga nori, arroz japonês, salmão, cream cheese',
                    },
                    customizations: [
                        {
                            customization_type: 'big_hot_jelly',
                            selected_option_name: 'Sem geleia',
                            subtotal: 0,
                        },
                    ],
                },
            ],
        };

        const kitchenPayload = buildPrintJobPayload(fakeOrder, { ticketType: 'kitchen' });
        assert.equal(kitchenPayload.items[0].kitchen_pieces[0].text, 'Geleia: Geleia de menta com hortelã [ALTERADO]');
        assert.equal(kitchenPayload.items[0].kitchen_pieces[0].highlighted, true);
        assert.equal(kitchenPayload.items[1].kitchen_pieces[0].text, 'SEM geleia [ALTERADO]');
        assert.equal(kitchenPayload.items[1].kitchen_pieces[0].highlighted, true);

        const deliveryPayload = buildPrintJobPayload(fakeOrder, { ticketType: 'delivery' });
        assert.ok(
            deliveryPayload.items[0].notes &&
                deliveryPayload.items[0].notes.includes('Geleia: Geleia de menta com hortelã')
        );
        assert.ok(deliveryPayload.items[1].notes && deliveryPayload.items[1].notes.includes('Sem geleia'));

        const wppMsg = formatOrderMessage(fakeOrder);
        assert.ok(wppMsg.includes('Geleia: Geleia de menta com hortelã'), `WhatsApp deve conter geleia: ${wppMsg}`);
        assert.ok(wppMsg.includes('Sem geleia'), `WhatsApp deve conter Sem geleia: ${wppMsg}`);

        // 3) Validador de criação de Catalog_option aceita type: big_hot_jelly com preço padrão 0 ou customizado
        const mwCreateDefault = await runMiddleware(validateCreateCatalogOptionInput, {
            type: 'big_hot_jelly',
            name: 'Geleia de maracujá',
        });
        assert.equal(mwCreateDefault.err, null);
        assert.equal(mwCreateDefault.req.body.type, 'big_hot_jelly');
        assert.equal(mwCreateDefault.req.body.price, 0);

        const mwCreatePriced = await runMiddleware(validateCreateCatalogOptionInput, {
            type: 'big_hot_jelly',
            name: 'Geleia especial',
            price: '2,50',
        });
        assert.equal(mwCreatePriced.err, null);
        assert.equal(mwCreatePriced.req.body.price, 2.5);
    });
});
