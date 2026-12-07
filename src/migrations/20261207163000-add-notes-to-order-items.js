'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('order_items');

    if (!tableDesc.notes) {
      await queryInterface.addColumn('order_items', 'notes', {
        type: Sequelize.STRING(255),
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('order_items');

    if (tableDesc.notes) {
      await queryInterface.removeColumn('order_items', 'notes');
    }
  },
};
