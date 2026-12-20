const {
    DEFAULT_CATALOG_OPTIONS,
    DEFAULT_DORITOS_UNITS,
    DEFAULT_UNIT_OPTION_MAPPINGS,
    DEFAULT_COMBO_GROUPS_SPEC,
    normalizeAddonKey,
} = require('./addonCatalog.js');
const { seedDefaultComboUnitLinks } = require('./comboUnitCatalog.js');

// Popula de forma idempotente catalog_options, units de Doritos, unit_option_links e grupos padrão dos 5 combos
async function seedDefaultCatalogAndGroups(queryInterface) {
    const sequelize = queryInterface.sequelize;
    const now = new Date();

    // 1) catalog_options (18 opções padrão)
    const [existingOptions] = await sequelize.query(
        'SELECT id, type, name, normalized_name FROM catalog_options'
    );
    const optionKey = (type, norm) => `${type}::${norm}`;
    const optionMap = new Map(
        existingOptions.map((row) => [
            optionKey(row.type, row.normalized_name || normalizeAddonKey(row.name)),
            Number(row.id),
        ])
    );

    const optionsToInsert = [];
    for (const opt of DEFAULT_CATALOG_OPTIONS) {
        const norm = normalizeAddonKey(opt.name);
        const key = optionKey(opt.type, norm);
        if (!optionMap.has(key)) {
            optionsToInsert.push({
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

    if (optionsToInsert.length > 0) {
        await queryInterface.bulkInsert('catalog_options', optionsToInsert);
    }

    const [allOptions] = await sequelize.query(
        'SELECT id, type, name, normalized_name FROM catalog_options'
    );
    const refreshedOptionMap = new Map(
        allOptions.map((row) => [
            optionKey(row.type, row.normalized_name || normalizeAddonKey(row.name)),
            Number(row.id),
        ])
    );

    // 2) units de Doritos (Joy Doritos e Hot Salmão Doritos) — idempotente por nome
    // Só insere quando a tabela units já possui os registros base (evita roubar IDs 1..2 antes do seeder 20261129120004-seed-units.js em CI)
    const [existingUnits] = await sequelize.query('SELECT id, category, name FROM units');
    const unitByNormName = new Map(
        existingUnits.map((u) => [normalizeAddonKey(u.name), Number(u.id)])
    );

    const unitsToInsert = [];
    if (existingUnits.length > 0) {
        for (const unit of DEFAULT_DORITOS_UNITS) {
            const norm = normalizeAddonKey(unit.name);
            if (!unitByNormName.has(norm)) {
                unitsToInsert.push({
                    category: unit.category,
                    name: unit.name,
                    price: unit.price,
                    createdAt: now,
                    updatedAt: now,
                });
            }
        }
    }

    if (unitsToInsert.length > 0) {
        await queryInterface.bulkInsert('units', unitsToInsert);
    }

    const [allUnits] = await sequelize.query('SELECT id, category, name FROM units');
    const refreshedUnitByNorm = new Map(
        allUnits.map((u) => [normalizeAddonKey(u.name), Number(u.id)])
    );

    // 3) unit_option_links (vincula peças especiais do Monte seu Combo ao complemento correspondente)
    const [existingLinks] = await sequelize.query('SELECT unit_id FROM unit_option_links');
    const linkedUnitIds = new Set(existingLinks.map((row) => Number(row.unit_id)));

    const linksToInsert = [];
    for (const mapping of DEFAULT_UNIT_OPTION_MAPPINGS) {
        const unitId = refreshedUnitByNorm.get(normalizeAddonKey(mapping.unitName));
        const optId = refreshedOptionMap.get(
            optionKey('piece_complement', normalizeAddonKey(mapping.optionName))
        );
        if (unitId && optId && !linkedUnitIds.has(unitId)) {
            linkedUnitIds.add(unitId);
            linksToInsert.push({
                unit_id: unitId,
                catalog_option_id: optId,
                createdAt: now,
                updatedAt: now,
            });
        }
    }

    if (linksToInsert.length > 0) {
        await queryInterface.bulkInsert('unit_option_links', linksToInsert);
    }

    // 4) menu_item_complement_groups (pré-configura os 5 combos padrão se já existirem em menu_items)
    const [existingMenus] = await sequelize.query('SELECT id, name FROM menu_items');
    const menuByNormName = new Map(
        existingMenus.map((m) => [normalizeAddonKey(m.name), Number(m.id)])
    );

    const [existingGroups] = await sequelize.query(
        'SELECT DISTINCT menu_item_id FROM menu_item_complement_groups'
    );
    const menuIdsWithGroups = new Set(existingGroups.map((row) => Number(row.menu_item_id)));

    const groupsToInsert = [];
    for (const comboSpec of DEFAULT_COMBO_GROUPS_SPEC) {
        const menuId = menuByNormName.get(normalizeAddonKey(comboSpec.menuItemName));
        if (!menuId || menuIdsWithGroups.has(menuId)) continue;

        for (const group of comboSpec.groups) {
            const defaultOptionId = group.default_option_name
                ? refreshedOptionMap.get(
                    optionKey('piece_complement', normalizeAddonKey(group.default_option_name))
                ) || null
                : null;
            groupsToInsert.push({
                menu_item_id: menuId,
                label: group.label,
                piece_count: group.piece_count,
                group_mode: group.group_mode,
                default_option_id: defaultOptionId,
                allow_remove: group.allow_remove !== false,
                extra_unit_price: group.extra_unit_price ?? null,
                sort_order: group.sort_order || 0,
                createdAt: now,
                updatedAt: now,
            });
        }
    }

    if (groupsToInsert.length > 0) {
        await queryInterface.bulkInsert('menu_item_complement_groups', groupsToInsert);
    }

    // 5) menu_item_units (pré-vincula combos oficiais às peças unitárias para pausa automática em cascata)
    await seedDefaultComboUnitLinks(queryInterface);
}

module.exports = {
    seedDefaultCatalogAndGroups,
};
