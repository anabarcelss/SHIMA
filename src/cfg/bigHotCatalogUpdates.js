'use strict';

const { normalizeAddonKey } = require('./addonCatalog.js');

const DEFAULT_BIG_HOT_MENU_ITEM = Object.freeze({
    name: 'Big Hot',
    category: 'Temaki',
    ingredients:
        'Alga nori, arroz japonês, salmão, cream cheese, cebolinha e empanamento crocante frito (acompanha opção de geleia à escolha)',
    price: 47.0,
    description:
        'Big Hot empanado e frito recheado com salmão, cream cheese e cebolinha, acompanhado de opção de geleia à escolha.',
    quantity: 1,
    stock: 50,
});

const DEFAULT_BIG_HOT_JELLY_OPTIONS = Object.freeze([
    { type: 'big_hot_jelly', name: 'Geleia de morango', price: 0.0, sort_order: 1 },
    { type: 'big_hot_jelly', name: 'Geleia de pimenta', price: 0.0, sort_order: 2 },
    { type: 'big_hot_jelly', name: 'Geleia de menta com hortelã', price: 0.0, sort_order: 3 },
]);

// Sincroniza de forma idempotente as geleias exclusivas do Big Hot e o item Big Hot sem sobrescrever preço/estoque existentes
async function syncBigHotAndJellies(queryInterface, { allowEmptyMenuTable = false } = {}) {
    const sequelize = queryInterface.sequelize;
    const now = new Date();

    const [existingOptions] = await sequelize.query(
        'SELECT id, type, name, normalized_name FROM catalog_options'
    );
    const existingJellyNorms = new Set(
        (Array.isArray(existingOptions) ? existingOptions : [])
            .filter((row) => row.type === 'big_hot_jelly')
            .map((row) => row.normalized_name || normalizeAddonKey(row.name))
    );

    const jelliesToInsert = [];
    for (const opt of DEFAULT_BIG_HOT_JELLY_OPTIONS) {
        const norm = normalizeAddonKey(opt.name);
        if (!existingJellyNorms.has(norm)) {
            existingJellyNorms.add(norm);
            jelliesToInsert.push({
                type: opt.type,
                name: opt.name,
                normalized_name: norm,
                price: opt.price,
                is_active: true,
                sort_order: opt.sort_order,
                createdAt: now,
                updatedAt: now,
            });
        }
    }

    if (jelliesToInsert.length > 0) {
        await queryInterface.bulkInsert('catalog_options', jelliesToInsert, {});
    }

    const [existingMenus] = await sequelize.query(
        'SELECT id, name, category, price, stock FROM menu_items'
    );
    const menuList = Array.isArray(existingMenus) ? existingMenus : [];

    // Em banco vazio durante db:migrate no CI, evita roubar o ID 1 antes do seeder oficial 20261129120002-seed-menu-items.js
    if (menuList.length === 0 && !allowEmptyMenuTable) {
        return {
            insertedJelliesCount: jelliesToInsert.length,
            insertedBigHot: false,
            skippedEmptyMenuTable: true,
        };
    }

    const hasBigHot = menuList.some((row) => normalizeAddonKey(row.name) === 'big hot');
    let insertedBigHot = false;
    if (!hasBigHot) {
        await queryInterface.bulkInsert(
            'menu_items',
            [
                {
                    ...DEFAULT_BIG_HOT_MENU_ITEM,
                    createdAt: now,
                    updatedAt: now,
                },
            ],
            {}
        );
        insertedBigHot = true;
    }

    return {
        insertedJelliesCount: jelliesToInsert.length,
        insertedBigHot,
        skippedEmptyMenuTable: false,
    };
}

module.exports = {
    DEFAULT_BIG_HOT_MENU_ITEM,
    DEFAULT_BIG_HOT_JELLY_OPTIONS,
    syncBigHotAndJellies,
};
