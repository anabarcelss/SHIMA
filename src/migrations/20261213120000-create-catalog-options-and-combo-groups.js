'use strict';

const { CATALOG_OPTION_TYPES, DEFAULT_DORITOS_UNITS } = require('../cfg/addonCatalog.js');
const { seedDefaultCatalogAndGroups } = require('../cfg/catalogSeedHelper.js');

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

    if (!existingTableSet.has('catalog_options')) {
      await queryInterface.createTable('catalog_options', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        type: {
          allowNull: false,
          type: Sequelize.ENUM(...CATALOG_OPTION_TYPES),
        },
        name: {
          allowNull: false,
          type: Sequelize.STRING(120),
        },
        normalized_name: {
          allowNull: false,
          type: Sequelize.STRING(140),
        },
        price: {
          allowNull: false,
          type: Sequelize.DECIMAL(10, 2),
          defaultValue: 0.0,
        },
        is_active: {
          allowNull: false,
          type: Sequelize.BOOLEAN,
          defaultValue: true,
        },
        sort_order: {
          allowNull: false,
          type: Sequelize.INTEGER,
          defaultValue: 0,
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

      await queryInterface.addIndex('catalog_options', ['type', 'normalized_name'], {
        unique: true,
        name: 'catalog_options_type_norm_uniq',
      });

      await queryInterface.addIndex('catalog_options', ['type', 'is_active', 'sort_order'], {
        name: 'catalog_options_type_active_sort_idx',
      });
    }

    if (!existingTableSet.has('menu_item_complement_groups')) {
      await queryInterface.createTable('menu_item_complement_groups', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        menu_item_id: {
          allowNull: false,
          type: Sequelize.INTEGER,
          references: {
            model: 'menu_items',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        label: {
          allowNull: false,
          type: Sequelize.STRING(120),
        },
        piece_count: {
          allowNull: false,
          type: Sequelize.INTEGER,
          defaultValue: 1,
        },
        group_mode: {
          allowNull: false,
          type: Sequelize.ENUM('swap_free', 'base_paid_topping'),
          defaultValue: 'swap_free',
        },
        default_option_id: {
          allowNull: true,
          type: Sequelize.INTEGER,
          references: {
            model: 'catalog_options',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },
        allow_remove: {
          allowNull: false,
          type: Sequelize.BOOLEAN,
          defaultValue: true,
        },
        extra_unit_price: {
          allowNull: true,
          type: Sequelize.DECIMAL(10, 2),
          defaultValue: null,
        },
        sort_order: {
          allowNull: false,
          type: Sequelize.INTEGER,
          defaultValue: 0,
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

      await queryInterface.addIndex('menu_item_complement_groups', ['menu_item_id', 'sort_order'], {
        name: 'menu_item_complement_groups_menu_sort_idx',
      });
    }

    if (!existingTableSet.has('unit_option_links')) {
      await queryInterface.createTable('unit_option_links', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        unit_id: {
          allowNull: false,
          unique: true,
          type: Sequelize.INTEGER,
          references: {
            model: 'units',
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

    await seedDefaultCatalogAndGroups(queryInterface);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('unit_option_links').catch(() => {});
    await queryInterface.dropTable('menu_item_complement_groups').catch(() => {});
    await queryInterface.dropTable('catalog_options').catch(() => {});

    for (const unit of DEFAULT_DORITOS_UNITS) {
      await queryInterface.sequelize.query(
        'DELETE FROM units WHERE category = :category AND name = :name',
        { replacements: { category: unit.category, name: unit.name } }
      ).catch(() => {});
    }
  },
};
