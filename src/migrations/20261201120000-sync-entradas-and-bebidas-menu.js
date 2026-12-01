'use strict';

const { MENU_ITEMS } = require('../seeders/20261129120002-seed-menu-items.js');

// Sincroniza Entradas e as 15 Bebidas oficiais sem depender de RUN_SEEDERS=true em produção
const TARGET_ITEMS = MENU_ITEMS.filter(
  (item) => item.category === 'Entradas' || item.category === 'Bebidas'
);

const LEGACY_BOLINHA_NAMES = new Set(['Bolinha de Salmão', 'Bolinhas de Salmão']);
const LEGACY_BOLINHA_CATEGORIES = new Set(['Bolinha de Salmão', 'Bolinhas de Salmão']);

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  TARGET_ITEMS,

  async up(queryInterface) {
    const now = new Date();
    const [existingRows] = await queryInterface.sequelize.query(
      'SELECT id, name, category FROM menu_items'
    );

    const existingByName = new Map(existingRows.map((row) => [row.name, row]));

    // Migra eventuais registros legados de categoria "Bolinha(s) de Salmão" para "Entradas" sem alterar id nem stock
    if (!existingByName.has('Bolinhas de Salmão (10 unidades)')) {
      for (const row of existingRows) {
        if (LEGACY_BOLINHA_NAMES.has(row.name) && LEGACY_BOLINHA_CATEGORIES.has(row.category)) {
          await queryInterface.bulkUpdate(
            'menu_items',
            {
              category: 'Entradas',
              updatedAt: now,
            },
            { id: row.id }
          );
        }
      }
    }

    const toInsert = [];

    for (const item of TARGET_ITEMS) {
      const existing = existingByName.get(item.name);
      if (existing) {
        // Preserva o stock atual em produção ao atualizar metadados de itens já existentes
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
    const targetNames = TARGET_ITEMS.map((item) => item.name);
    if (targetNames.length === 0) return;

    const [removableRows] = await queryInterface.sequelize.query(
      `SELECT m.id
       FROM menu_items m
       LEFT JOIN orders o ON o.order_items_id = m.id
       LEFT JOIN order_items oi ON oi.menu_item_id = m.id
       WHERE m.name IN (:names)
         AND o.id IS NULL
         AND oi.id IS NULL`,
      { replacements: { names: targetNames } }
    );

    const removableIds = removableRows.map((row) => row.id);
    if (removableIds.length > 0) {
      await queryInterface.bulkDelete('menu_items', { id: removableIds }, {});
    }
  },
};
