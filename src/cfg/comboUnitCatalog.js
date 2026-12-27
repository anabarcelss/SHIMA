const { normalizeAddonKey } = require('./addonCatalog.js');

// Mapeamento oficial entre cada combo do cardápio e as peças unitárias que o compõem.
// Usado tanto na migration (bancos já populados) quanto no seeder (bancos novos em CI).
const DEFAULT_COMBO_UNIT_LINKS = {
    'Combo Shima Start (20 peças)': ['Maki Salmão', 'Hot Salmão'],
    'Combo Shima Uno (20 peças)': ['Sushi Salmão', 'Maki Salmão', 'Hot Salmão'],
    'Combo Shima Mix (20 peças)': ['Sushi Salmão', 'Joy Cream Cheese', 'Uramaki Skin', 'Hot Salmão'],
    'Combo Shima Fresh (20 peças)': ['Maki Salmão', 'Sushi Salmão', 'Joy Cream Cheese'],
    'Combo Shima Fusion (30 peças)': [
        'Sashimi Peixe Branco',
        'Sushi Peixe Branco',
        'Maki Salmão',
        'Joy Cream Cheese Flambado',
        'Hot Salmão',
    ],
    'Combo Shima Classic (30 peças)': ['Sushi Salmão', 'Joy Salmão', 'Maki Salmão', 'Hot Salmão'],
    'Combo Shima Crunch (40 peças)': [
        'Sushi Salmão',
        'Sushi Peixe Branco',
        'Maki Salmão',
        'Uramaki Skin',
        'Hot Skin',
    ],
    'Combo Shima Black (40 peças)': [
        'Sashimi Salmão Black',
        'Sushi Salmão',
        'Sushi Peixe Branco',
        'Joy Cream Cheese',
        'Maki Salmão',
        'Hot Salmão',
    ],
    'Combo Shima Hot (30 peças)': [
        'Hot Salmão Gambei',
        'Hot Salmão Alho-Poró',
        'Hot Salmão Cenoura Frita',
        'Hot Salmão Geleia de Morango',
    ],
    'Combo Shima Salmão (50 peças)': [
        'Sashimi Salmão',
        'Sushi Salmão',
        'Joy Salmão',
        'Uramaki Salmão',
        'Maki Salmão',
        'Hot Salmão',
    ],
    'Combo Shima Família (70 peças)': [
        'Sashimi Salmão',
        'Sushi Salmão',
        'Joy Cream Cheese',
        'Uramaki Skin',
        'Maki Salmão',
        'Maki Peixe Branco',
        'Hot Salmão',
    ],
    'Combo Shima Gold (70 peças)': [
        'Sashimi Salmão',
        'Sushi Salmão',
        'Joy Salmão',
        'Uramaki Skin',
        'Maki Salmão',
        'Maki Peixe Branco',
        'Hot Salmão',
    ],
    'Yakisoba Médio + 10 Hot Philadelphia': ['Hot Salmão'],
    'Yakisoba Grande + 10 Hot Philadelphia': ['Hot Salmão'],
    'Yakisoba Família + 10 Hot Philadelphia': ['Hot Salmão'],
    'Combo Diário de 40 Peças 1': ['Sushi Salmão', 'Sushi Kani', 'Maki Salmão', 'Uramaki Skin', 'Hot Salmão'],
    'Combo Diário de 40 Peças 2': ['Maki Salmão', 'Hot Skin', 'Hot Salmão'],
    'Combo Diário de Hots (40 peças)': ['Hot Salmão'],
    'Combo Diário de Hots Pequeno (20 peças)': ['Hot Salmão'],
};

// Apelidos frequentes escritos em `ingredients` dos combos -> nome exato da peça unitária
const UNIT_INGREDIENT_ALIASES = [
    { pattern: 'sashimi salmao flambado', unitName: 'Sashimi Salmão Flambado' },
    { pattern: 'sashimi peixe branco flambado', unitName: 'Sashimi Peixe Branco Flambado' },
    { pattern: 'sashimi salmao black', unitName: 'Sashimi Salmão Black' },
    { pattern: 'sashimi black', unitName: 'Sashimi Salmão Black' },
    { pattern: 'sashimi peixe branco', unitName: 'Sashimi Peixe Branco' },
    { pattern: 'sashimi salmao', unitName: 'Sashimi Salmão' },
    { pattern: 'sushi salmao flambado', unitName: 'Sushi Salmão Flambado' },
    { pattern: 'sushi peixe branco flambado', unitName: 'Sushi Peixe Branco Flambado' },
    { pattern: 'sushi peixe branco', unitName: 'Sushi Peixe Branco' },
    { pattern: 'sushi kani', unitName: 'Sushi Kani' },
    { pattern: 'sushi salmao', unitName: 'Sushi Salmão' },
    { pattern: 'joy camarao', unitName: 'Joy Camarão' },
    { pattern: 'joe camarao', unitName: 'Joy Camarão' },
    { pattern: 'joy cream cheese flambado', unitName: 'Joy Cream Cheese Flambado' },
    { pattern: 'joe cream cheese flambado', unitName: 'Joy Cream Cheese Flambado' },
    { pattern: 'joy cream cheese', unitName: 'Joy Cream Cheese' },
    { pattern: 'joe cream cheese', unitName: 'Joy Cream Cheese' },
    { pattern: 'joy cream', unitName: 'Joy Cream Cheese' },
    { pattern: 'joe cream', unitName: 'Joy Cream Cheese' },
    { pattern: 'joy flambado', unitName: 'Joy Cream Cheese Flambado' },
    { pattern: 'joe flambado', unitName: 'Joy Cream Cheese Flambado' },
    { pattern: 'joy salmao', unitName: 'Joy Salmão' },
    { pattern: 'joe salmao', unitName: 'Joy Salmão' },
    { pattern: 'hot philadelphia', unitName: 'Hot Salmão' },
    { pattern: 'hot gambei', unitName: 'Hot Salmão Gambei' },
    { pattern: 'hot alho-poro', unitName: 'Hot Salmão Alho-Poró' },
    { pattern: 'hot alho poro', unitName: 'Hot Salmão Alho-Poró' },
    { pattern: 'hot cenoura frita', unitName: 'Hot Salmão Cenoura Frita' },
    { pattern: 'hot geleia', unitName: 'Hot Salmão Geleia de Morango' },
    { pattern: 'hot camarao', unitName: 'Hot Camarão' },
    { pattern: 'hot skin', unitName: 'Hot Skin' },
    { pattern: 'hot peixe branco', unitName: 'Hot Peixe Branco' },
    { pattern: 'hot salmao', unitName: 'Hot Salmão' },
    { pattern: 'maki salmao', unitName: 'Maki Salmão' },
    { pattern: 'maki skin', unitName: 'Maki Skin' },
    { pattern: 'maki peixe branco', unitName: 'Maki Peixe Branco' },
    { pattern: 'maki kani', unitName: 'Maki Kani' },
    { pattern: 'uramaki salmao', unitName: 'Uramaki Salmão' },
    { pattern: 'uramaki skin', unitName: 'Uramaki Skin' },
    { pattern: 'uramaki peixe branco', unitName: 'Uramaki Peixe Branco' },
    { pattern: 'uramaki kani', unitName: 'Uramaki Kani' },
];

// Sugere automaticamente IDs de peças unitárias a partir do texto de `ingredients` de um combo novo
function inferUnitIdsFromIngredients(ingredientsText, allUnits = []) {
    if (!ingredientsText || !Array.isArray(allUnits) || allUnits.length === 0) {
        return [];
    }
    const normText = normalizeAddonKey(ingredientsText).replace(/-/g, ' ').replace(/\s+/g, ' ');
    if (!normText) return [];

    const unitByNorm = new Map();
    for (const unit of allUnits) {
        if (!unit || !unit.id || !unit.name) continue;
        unitByNorm.set(normalizeAddonKey(unit.name), Number(unit.id));
    }

    const matchedIds = new Set();

    // 1) Verifica aliases explícitos do mais longo para o mais curto
    const sortedAliases = [...UNIT_INGREDIENT_ALIASES].sort(
        (a, b) => b.pattern.length - a.pattern.length
    );
    for (const alias of sortedAliases) {
        const normPattern = normalizeAddonKey(alias.pattern).replace(/-/g, ' ').replace(/\s+/g, ' ');
        if (!normPattern || !normText.includes(normPattern)) continue;
        const unitId = unitByNorm.get(normalizeAddonKey(alias.unitName));
        if (unitId) {
            matchedIds.add(unitId);
        }
    }

    // 2) Match direto contra nomes reais das peças cadastradas em `units`
    for (const unit of allUnits) {
        if (!unit || !unit.id || !unit.name) continue;
        const normUnitName = normalizeAddonKey(unit.name).replace(/-/g, ' ').replace(/\s+/g, ' ');
        if (normUnitName && normUnitName.length >= 4 && normText.includes(normUnitName)) {
            matchedIds.add(Number(unit.id));
        }
    }

    // 3) Fallbacks genéricos quando aparecem sem sabor (ex.: "5 Sushi", "10 Maki", "6 Sashimi", "5 Hot")
    if (/\bsushi\b/.test(normText) && !/sushi\s+(salmao|peixe|kani)/.test(normText)) {
        const id = unitByNorm.get(normalizeAddonKey('Sushi Salmão'));
        if (id) matchedIds.add(id);
    }
    if (/\bmaki\b/.test(normText) && !/(ura)?maki\s+(salmao|skin|peixe|kani|california)/.test(normText)) {
        const id = unitByNorm.get(normalizeAddonKey('Maki Salmão'));
        if (id) matchedIds.add(id);
    }
    if (/\bsashimi\b/.test(normText) && !/sashimi\s+(salmao|black|peixe)/.test(normText)) {
        const id = unitByNorm.get(normalizeAddonKey('Sashimi Salmão'));
        if (id) matchedIds.add(id);
    }
    if (
        /\bhot\b/.test(normText) &&
        !/hot\s+(philadelphia|salmao|skin|peixe|gambei|alho|cenoura|geleia|doritos)/.test(normText)
    ) {
        const id = unitByNorm.get(normalizeAddonKey('Hot Salmão'));
        if (id) matchedIds.add(id);
    }

    return Array.from(matchedIds).sort((a, b) => a - b);
}

// Popula de forma idempotente `menu_item_units` para todos os combos que ainda não têm vínculos manuais
async function seedDefaultComboUnitLinks(queryInterface) {
    if (!queryInterface || typeof queryInterface.showAllTables !== 'function') {
        return 0;
    }
    const sequelize = queryInterface.sequelize;
    const now = new Date();

    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : t.tableName));
    if (
        !tableNames.includes('menu_item_units') ||
        !tableNames.includes('menu_items') ||
        !tableNames.includes('units')
    ) {
        return 0;
    }

    const [menus] = await sequelize.query('SELECT id, name FROM menu_items');
    const [units] = await sequelize.query('SELECT id, name FROM units');
    if (menus.length === 0 || units.length === 0) {
        return 0;
    }

    const [existingLinks] = await sequelize.query(
        'SELECT DISTINCT menu_item_id FROM menu_item_units'
    );
    const menusWithLinks = new Set(existingLinks.map((row) => Number(row.menu_item_id)));

    const menuByNorm = new Map(menus.map((m) => [normalizeAddonKey(m.name), Number(m.id)]));
    const unitByNorm = new Map(units.map((u) => [normalizeAddonKey(u.name), Number(u.id)]));

    const rowsToInsert = [];
    for (const [comboName, unitNames] of Object.entries(DEFAULT_COMBO_UNIT_LINKS)) {
        const menuItemId = menuByNorm.get(normalizeAddonKey(comboName));
        if (!menuItemId || menusWithLinks.has(menuItemId)) continue;

        const seenUnitIds = new Set();
        for (const unitName of unitNames) {
            const unitId = unitByNorm.get(normalizeAddonKey(unitName));
            if (!unitId || seenUnitIds.has(unitId)) continue;
            seenUnitIds.add(unitId);
            rowsToInsert.push({
                menu_item_id: menuItemId,
                unit_id: unitId,
                createdAt: now,
                updatedAt: now,
            });
        }
    }

    if (rowsToInsert.length > 0) {
        await queryInterface.bulkInsert('menu_item_units', rowsToInsert, {});
    }
    return rowsToInsert.length;
}

module.exports = {
    DEFAULT_COMBO_UNIT_LINKS,
    UNIT_INGREDIENT_ALIASES,
    inferUnitIdsFromIngredients,
    seedDefaultComboUnitLinks,
};
