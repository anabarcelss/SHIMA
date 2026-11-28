'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]));

    if (!tableNames.includes('menu_images')) {
      await queryInterface.createTable('menu_images', {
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
        url: {
          allowNull: false,
          type: Sequelize.STRING(2048),
        },
        is_primary: {
          allowNull: false,
          defaultValue: false,
          type: Sequelize.BOOLEAN,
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

    const indexes = await queryInterface.showIndex('menu_images');
    const hasMenuItemIdx = indexes.some((idx) => idx.name === 'menu_images_menu_item_id_idx');
    if (!hasMenuItemIdx) {
      await queryInterface.addIndex('menu_images', ['menu_item_id', 'is_primary'], {
        name: 'menu_images_menu_item_id_idx',
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('menu_images');
  },
};
