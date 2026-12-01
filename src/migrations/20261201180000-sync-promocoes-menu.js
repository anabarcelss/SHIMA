'use strict';

const { MENU_ITEMS } = require('../seeders/20261129120002-seed-menu-items.js');

// Sincroniza os 4 novos combos diários e os 3 Yakisobas + 10 Hot Philadelphia na categoria Promoções
const TARGET_ITEMS = MENU_ITEMS.filter((item) => item.category === 'Promoções');

const YAKISOBA_PROMO_NAMES = [
  'Yakisoba Médio + 10 Hot Philadelphia',
  'Yakisoba Grande + 10 Hot Philadelphia',
  'Yakisoba Família + 10 Hot Philadelphia',
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  TARGET_ITEMS,

  async up(queryInterface) {
    const now = new Date();
    const [existingRows] = await queryInterface.sequelize.query(
      'SELECT id, name, category FROM menu_items'
    );

    const existingByName = new Map(existingRows.map((row) => [row.name, row]));
    const toInsert = [];

    for (const item of TARGET_ITEMS) {
      const existing = existingByName.get(item.name);
      if (existing) {
        // Preserva o stock atual em produção ao mover ou atualizar metadados de itens existentes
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
  },

  async down(queryInterface) {
    const now = new Date();
    await queryInterface.bulkUpdate(
      'menu_items',
      { category: 'Yakisoba', updatedAt: now },
      { name: YAKISOBA_PROMO_NAMES }
    );

    const addedNames = TARGET_ITEMS
      .map((item) => item.name)
      .filter((name) => !YAKISOBA_PROMO_NAMES.includes(name));

    if (addedNames.length === 0) return;

    const [removableRows] = await queryInterface.sequelize.query(
      `SELECT m.id
       FROM menu_items m
       LEFT JOIN orders o ON o.order_items_id = m.id
       LEFT JOIN order_items oi ON oi.menu_item_id = m.id
       WHERE m.name IN (:names)
         AND o.id IS NULL
         AND oi.id IS NULL`,
      { replacements: { names: addedNames } }
    );

    const removableIds = removableRows.map((row) => row.id);
    if (removableIds.length > 0) {
      await queryInterface.bulkDelete('menu_items', { id: removableIds }, {});
    }
  },
};
