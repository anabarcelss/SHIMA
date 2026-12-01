'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('menu_items', 'is_featured', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addColumn('menu_items', 'featured_order', {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null,
    });
    await queryInterface.addIndex('menu_items', ['is_featured', 'featured_order'], {
      name: 'idx_menu_items_featured',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('menu_items', 'idx_menu_items_featured');
    await queryInterface.removeColumn('menu_items', 'featured_order');
    await queryInterface.removeColumn('menu_items', 'is_featured');
  },
};
