'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]));

    if (!tableNames.includes('order_unit_items')) {
      await queryInterface.createTable('order_unit_items', {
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
        unit_id: {
          allowNull: true,
          type: Sequelize.INTEGER,
          references: {
            model: 'units',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },
        name: {
          allowNull: false,
          type: Sequelize.STRING(150),
        },
        category: {
          allowNull: true,
          type: Sequelize.STRING(100),
        },
        quantity: {
          allowNull: false,
          defaultValue: 1,
          type: Sequelize.INTEGER,
        },
        unit_price: {
          allowNull: false,
          defaultValue: 0,
          type: Sequelize.DECIMAL(10, 2),
        },
        subtotal: {
          allowNull: false,
          defaultValue: 0,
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

    const indexes = await queryInterface.showIndex('order_unit_items');
    if (!indexes.some((idx) => idx.name === 'order_unit_items_order_id_idx')) {
      await queryInterface.addIndex('order_unit_items', ['order_id'], {
        name: 'order_unit_items_order_id_idx',
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('order_unit_items');
  },
};
