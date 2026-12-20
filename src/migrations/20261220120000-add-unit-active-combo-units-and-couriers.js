'use strict';

const { seedDefaultComboUnitLinks } = require('../cfg/comboUnitCatalog.js');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : t.tableName));

    // 1) Coluna is_active na tabela units (pausa própria da peça unitária)
    const unitColumns = await queryInterface.describeTable('units');
    if (!unitColumns.is_active) {
      await queryInterface.addColumn('units', 'is_active', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      });
    }

    // 2) Tabela relacional menu_item_units (combos <-> peças unitárias)
    if (!tableNames.includes('menu_item_units')) {
      await queryInterface.createTable('menu_item_units', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        menu_item_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: {
            model: 'menu_items',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        unit_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: {
            model: 'units',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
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

      await queryInterface.addIndex('menu_item_units', ['menu_item_id', 'unit_id'], {
        name: 'uq_menu_item_units_pair',
        unique: true,
      });
      await queryInterface.addIndex('menu_item_units', ['unit_id'], {
        name: 'idx_menu_item_units_unit_id',
      });
    }

    // 3) Tabela couriers (motoboys com flag padrão e totais históricos gravados)
    if (!tableNames.includes('couriers')) {
      await queryInterface.createTable('couriers', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        name: {
          type: Sequelize.STRING(100),
          allowNull: false,
        },
        phone: {
          type: Sequelize.STRING(20),
          allowNull: true,
          defaultValue: null,
        },
        notes: {
          type: Sequelize.STRING(255),
          allowNull: true,
          defaultValue: null,
        },
        is_active: {
          type: Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: true,
        },
        is_default: {
          type: Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        },
        total_deliveries: {
          type: Sequelize.INTEGER,
          allowNull: false,
          defaultValue: 0,
        },
        total_fees_count: {
          type: Sequelize.INTEGER,
          allowNull: false,
          defaultValue: 0,
        },
        total_received_amount: {
          type: Sequelize.DECIMAL(10, 2),
          allowNull: false,
          defaultValue: 0.0,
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

      await queryInterface.addIndex('couriers', ['is_active', 'is_default'], {
        name: 'idx_couriers_active_default',
      });
    }

    // 4) Vínculo opcional orders.courier_id -> couriers.id (preserva pedidos ao excluir motoboy)
    const orderColumns = await queryInterface.describeTable('orders');
    if (!orderColumns.courier_id) {
      await queryInterface.addColumn('orders', 'courier_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        references: {
          model: 'couriers',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });

      await queryInterface.addIndex('orders', ['courier_id'], {
        name: 'idx_orders_courier_id',
      });
    }

    // 5) Pré-popula vínculos dos combos oficiais já existentes no banco
    await seedDefaultComboUnitLinks(queryInterface);
  },

  async down(queryInterface) {
    const orderColumns = await queryInterface.describeTable('orders');
    if (orderColumns.courier_id) {
      await queryInterface.removeIndex('orders', 'idx_orders_courier_id').catch(() => {});
      await queryInterface.removeColumn('orders', 'courier_id');
    }

    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : t.tableName));

    if (tableNames.includes('couriers')) {
      await queryInterface.dropTable('couriers');
    }

    if (tableNames.includes('menu_item_units')) {
      await queryInterface.dropTable('menu_item_units');
    }

    const unitColumns = await queryInterface.describeTable('units');
    if (unitColumns.is_active) {
      await queryInterface.removeColumn('units', 'is_active');
    }
  },
};
