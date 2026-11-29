'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]));

    if (!tableNames.includes('order_items')) {
      await queryInterface.createTable('order_items', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        order_id: {
          allowNull: false,
          type: Sequelize.INTEGER,
          references: {
            model: 'orders',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        menu_item_id: {
          allowNull: false,
          type: Sequelize.INTEGER,
          references: {
            model: 'menu_items',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'RESTRICT',
        },
        quantity: {
          allowNull: false,
          defaultValue: 1,
          type: Sequelize.INTEGER,
        },
        unit_price: {
          allowNull: false,
          type: Sequelize.DECIMAL(10, 2),
        },
        subtotal: {
          allowNull: false,
          type: Sequelize.DECIMAL(10, 2),
        },
        createdAt: {
          allowNull: false,
          type: Sequelize.DATE,
        },
        updatedAt: {
          allowNull: false,
          type: Sequelize.DATE,
        },
      });
    }

    const indexes = await queryInterface.showIndex('order_items');
    if (!indexes.some((idx) => idx.name === 'order_items_order_id_idx')) {
      await queryInterface.addIndex('order_items', ['order_id'], {
        name: 'order_items_order_id_idx',
      });
    }
    if (!indexes.some((idx) => idx.name === 'order_items_menu_item_id_idx')) {
      await queryInterface.addIndex('order_items', ['menu_item_id'], {
        name: 'order_items_menu_item_id_idx',
      });
    }

    // Backfill idempotente para pedidos já existentes na tabela orders
    await queryInterface.sequelize.query(`
      INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price, subtotal, createdAt, updatedAt)
      SELECT
        o.id,
        o.order_items_id,
        GREATEST(1, COALESCE(ROUND(o.total_amount / NULLIF(m.price, 0)), 1)),
        ROUND(m.price, 2),
        ROUND(o.total_amount, 2),
        o.createdAt,
        o.updatedAt
      FROM orders o
      INNER JOIN menu_items m ON m.id = o.order_items_id
      LEFT JOIN order_items oi ON oi.order_id = o.id
      WHERE o.order_items_id IS NOT NULL AND oi.id IS NULL
    `);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('order_items');
  },
};
