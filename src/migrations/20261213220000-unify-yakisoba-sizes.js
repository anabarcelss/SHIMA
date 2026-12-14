'use strict';

const UNIFIED_YAKISOBA_ITEMS = [
  {
    name: 'Yakisoba Pequeno',
    category: 'Yakisoba',
    ingredients:
      'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial da casa (sabor à escolha: frango, carne ou misto — contém molho de ostra)',
    price: 24.0,
    description:
      'Macarrão salteado com brócolis, couve-flor, repolho, cenoura e molho especial da casa. Escolha o sabor no pedido (Frango R$ 24,00, Carne R$ 26,00 ou Misto R$ 26,00). Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 45,
  },
  {
    name: 'Yakisoba Médio',
    category: 'Yakisoba',
    ingredients:
      'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial da casa (sabor à escolha: frango, carne ou misto — contém molho de ostra)',
    price: 31.0,
    description:
      'Macarrão salteado com brócolis, couve-flor, repolho, cenoura e molho especial da casa. Escolha o sabor no pedido (Frango R$ 31,00, Carne R$ 33,00 ou Misto R$ 35,00). Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 45,
  },
  {
    name: 'Yakisoba Grande',
    category: 'Yakisoba',
    ingredients:
      'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial da casa (sabor à escolha: frango, carne ou misto — contém molho de ostra)',
    price: 41.0,
    description:
      'Macarrão salteado com brócolis, couve-flor, repolho, cenoura e molho especial da casa. Escolha o sabor no pedido (Frango R$ 41,00, Carne R$ 43,00 ou Misto R$ 45,00). Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 40,
  },
  {
    name: 'Yakisoba Família',
    category: 'Yakisoba',
    ingredients:
      'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial da casa (sabor à escolha: frango, carne ou misto — contém molho de ostra)',
    price: 65.0,
    description:
      'Macarrão salteado com brócolis, couve-flor, repolho, cenoura e molho especial da casa. Escolha o sabor no pedido (Frango, Carne ou Misto — R$ 65,00). Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 30,
  },
];

const LEGACY_YAKISOBA_NAMES = [
  'Yakisoba de Frango (Médio)',
  'Yakisoba de Carne (Médio)',
  'Yakisoba Misto (Médio)',
  'Yakisoba de Frango (Grande)',
  'Yakisoba de Carne (Grande)',
  'Yakisoba Misto (Grande)',
  'Yakisoba de Frango (Família)',
  'Yakisoba de Carne (Família)',
  'Yakisoba Misto (Família)',
];

const ARCHIVED_YAKISOBA_CATEGORY = 'Yakisoba (Arquivo)';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  UNIFIED_YAKISOBA_ITEMS,
  LEGACY_YAKISOBA_NAMES,
  ARCHIVED_YAKISOBA_CATEGORY,

  async up(queryInterface) {
    const now = new Date();
    const [existingRows] = await queryInterface.sequelize.query(
      'SELECT id, name, category FROM menu_items'
    );
    const existingByName = new Map(existingRows.map((row) => [row.name, row]));

    // 1) Garante os 4 tamanhos unificados (preservando stock se já existirem)
    const toInsert = [];
    for (const item of UNIFIED_YAKISOBA_ITEMS) {
      const existing = existingByName.get(item.name);
      if (existing) {
        await queryInterface.bulkUpdate(
          'menu_items',
          {
            category: item.category,
            ingredients: item.ingredients,
            price: item.price,
            description: item.description,
            quantity: item.quantity,
            updatedAt: now,
          },
          { id: existing.id }
        );
      } else {
        toInsert.push({
          ...item,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    if (toInsert.length > 0) {
      await queryInterface.bulkInsert('menu_items', toInsert, {});
    }

    // 2) Remove os 9 Yakisobas legados sem pedidos vinculados; arquiva os que possuem histórico para preservar FK
    const legacyExisting = existingRows.filter((row) => LEGACY_YAKISOBA_NAMES.includes(row.name));
    if (legacyExisting.length === 0) return;

    const [removableRows] = await queryInterface.sequelize.query(
      `SELECT m.id
       FROM menu_items m
       LEFT JOIN orders o ON o.order_items_id = m.id
       LEFT JOIN order_items oi ON oi.menu_item_id = m.id
       WHERE m.name IN (:names)
         AND o.id IS NULL
         AND oi.id IS NULL`,
      { replacements: { names: LEGACY_YAKISOBA_NAMES } }
    );

    const removableIds = removableRows.map((r) => Number(r.id));
    const removableSet = new Set(removableIds);

    if (removableIds.length > 0) {
      await queryInterface.bulkDelete('menu_items', { id: removableIds }, {});
    }

    const archiveIds = legacyExisting
      .map((r) => Number(r.id))
      .filter((id) => !removableSet.has(id));

    if (archiveIds.length > 0) {
      await queryInterface.bulkUpdate(
        'menu_items',
        {
          category: ARCHIVED_YAKISOBA_CATEGORY,
          stock: 0,
          updatedAt: now,
        },
        { id: archiveIds }
      );
    }
  },

  async down(queryInterface) {
    const now = new Date();
    await queryInterface.bulkUpdate(
      'menu_items',
      { category: 'Yakisoba', updatedAt: now },
      { name: LEGACY_YAKISOBA_NAMES, category: ARCHIVED_YAKISOBA_CATEGORY }
    );

    const unifiedNames = UNIFIED_YAKISOBA_ITEMS.map((i) => i.name);
    const [removableRows] = await queryInterface.sequelize.query(
      `SELECT m.id
       FROM menu_items m
       LEFT JOIN orders o ON o.order_items_id = m.id
       LEFT JOIN order_items oi ON oi.menu_item_id = m.id
       WHERE m.name IN (:names)
         AND o.id IS NULL
         AND oi.id IS NULL`,
      { replacements: { names: unifiedNames } }
    );
    const removableIds = removableRows.map((r) => Number(r.id));
    if (removableIds.length > 0) {
      await queryInterface.bulkDelete('menu_items', { id: removableIds }, {});
    }
  },
};
