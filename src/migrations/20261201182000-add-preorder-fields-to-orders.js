'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('orders');

    if (!columns.is_preorder) {
      await queryInterface.addColumn('orders', 'is_preorder', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    if (!columns.preorder_note) {
      await queryInterface.addColumn('orders', 'preorder_note', {
        type: Sequelize.STRING(255),
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable('orders');

    if (columns.preorder_note) {
      await queryInterface.removeColumn('orders', 'preorder_note');
    }
    if (columns.is_preorder) {
      await queryInterface.removeColumn('orders', 'is_preorder');
    }
  },
};
