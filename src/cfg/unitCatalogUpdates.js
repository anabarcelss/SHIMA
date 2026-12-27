'use strict';

const { normalizeAddonKey } = require('./addonCatalog.js');

// Novas peças oficiais da seção "Monte seu Combo" (Sushi/Sashimi Flambados, Joy Camarão e Hot Camarão)
const MONTE_SEU_COMBO_EXTRA_UNITS = [
    { category: 'Sushi', name: 'Sushi Salmão Flambado', price: 3.0 },
    { category: 'Sushi', name: 'Sushi Peixe Branco Flambado', price: 3.0 },
    { category: 'Sashimi', name: 'Sashimi Salmão Flambado', price: 4.2 },
    { category: 'Sashimi', name: 'Sashimi Peixe Branco Flambado', price: 4.2 },
    { category: 'Joy', name: 'Joy Camarão', price: 4.5 },
    { category: 'Hot', name: 'Hot Camarão', price: 4.0 },
];

// Peça legada removida do cardápio (Salmão Black existe apenas em Sashimi e não é flambado)
const REMOVED_LEGACY_UNIT_NAMES = ['Sushi Salmão Black'];

// Sincroniza de forma idempotente as adições e remoções em `units` sem roubar IDs 1..32 em bancos vazios de CI
async function syncMonteSeuComboCatalogUnits(queryInterface) {
    const sequelize = queryInterface.sequelize;
    const now = new Date();

    const [existingUnits] = await sequelize.query('SELECT id, category, name, price FROM units');
    if (!Array.isArray(existingUnits) || existingUnits.length === 0) {
        return {
            removedCount: 0,
            insertedCount: 0,
            skippedEmptyTable: true,
        };
    }

    const removedNormSet = new Set(REMOVED_LEGACY_UNIT_NAMES.map((name) => normalizeAddonKey(name)));
    const idsToRemove = [];
    const remainingUnits = [];

    for (const row of existingUnits) {
        const normName = normalizeAddonKey(row.name);
        if (removedNormSet.has(normName)) {
            idsToRemove.push(Number(row.id));
        } else {
            remainingUnits.push(row);
        }
    }

    if (idsToRemove.length > 0) {
        await queryInterface.bulkDelete('units', { id: idsToRemove }, {});
    }

    const existingByNorm = new Set(remainingUnits.map((u) => normalizeAddonKey(u.name)));
    const rowsToInsert = [];

    for (const item of MONTE_SEU_COMBO_EXTRA_UNITS) {
        const normName = normalizeAddonKey(item.name);
        if (!existingByNorm.has(normName)) {
            existingByNorm.add(normName);
            rowsToInsert.push({
                category: item.category,
                name: item.name,
                price: item.price,
                createdAt: now,
                updatedAt: now,
            });
        }
    }

    if (rowsToInsert.length > 0) {
        await queryInterface.bulkInsert('units', rowsToInsert, {});
    }

    return {
        removedCount: idsToRemove.length,
        insertedCount: rowsToInsert.length,
        skippedEmptyTable: false,
    };
}

module.exports = {
    MONTE_SEU_COMBO_EXTRA_UNITS,
    REMOVED_LEGACY_UNIT_NAMES,
    syncMonteSeuComboCatalogUnits,
};
