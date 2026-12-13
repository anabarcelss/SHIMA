'use strict';

const { ALLOWED_CUSTOMIZATION_TYPES } = require('../cfg/customizationRules.js');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    let existingTableSet = new Set();
    if (typeof queryInterface.showAllTables === 'function') {
      const tables = await queryInterface.showAllTables();
      existingTableSet = new Set(
        tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]).toLowerCase())
      );
    }

    if (!existingTableSet.has('order_addons')) {
      await queryInterface.createTable('order_addons', {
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
        catalog_option_id: {
          allowNull: true,
          type: Sequelize.INTEGER,
          references: {
            model: 'catalog_options',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },
        option_type: {
          allowNull: false,
          type: Sequelize.ENUM('standalone_addon', 'piece_complement'),
          defaultValue: 'standalone_addon',
        },
        name: {
          allowNull: false,
          type: Sequelize.STRING(120),
        },
        quantity: {
          allowNull: false,
          type: Sequelize.INTEGER,
          defaultValue: 1,
        },
        unit_price: {
          allowNull: false,
          type: Sequelize.DECIMAL(10, 2),
          defaultValue: 0.0,
        },
        subtotal: {
          allowNull: false,
          type: Sequelize.DECIMAL(10, 2),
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

      await queryInterface.addIndex('order_addons', ['order_id'], {
        name: 'order_addons_order_id_idx',
      });
    }

    if (!existingTableSet.has('order_item_customizations')) {
      await queryInterface.createTable('order_item_customizations', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        order_item_id: {
          allowNull: false,
          type: Sequelize.INTEGER,
          references: {
            model: 'order_items',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        group_id: {
          allowNull: true,
          type: Sequelize.INTEGER,
          references: {
            model: 'menu_item_complement_groups',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },
        group_label: {
          allowNull: true,
          type: Sequelize.STRING(120),
          defaultValue: null,
        },
        customization_type: {
          allowNull: false,
          type: Sequelize.ENUM(...ALLOWED_CUSTOMIZATION_TYPES),
        },
        original_option_name: {
          allowNull: true,
          type: Sequelize.STRING(120),
          defaultValue: null,
        },
        selected_option_id: {
          allowNull: true,
          type: Sequelize.INTEGER,
          references: {
            model: 'catalog_options',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },
        selected_option_name: {
          allowNull: true,
          type: Sequelize.STRING(120),
          defaultValue: null,
        },
        quantity: {
          allowNull: false,
          type: Sequelize.INTEGER,
          defaultValue: 1,
        },
        unit_price: {
          allowNull: false,
          type: Sequelize.DECIMAL(10, 2),
          defaultValue: 0.0,
        },
        subtotal: {
          allowNull: false,
          type: Sequelize.DECIMAL(10, 2),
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

      await queryInterface.addIndex('order_item_customizations', ['order_item_id'], {
        name: 'order_item_customizations_item_id_idx',
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('order_item_customizations').catch(() => {});
    await queryInterface.dropTable('order_addons').catch(() => {});
  },
};
