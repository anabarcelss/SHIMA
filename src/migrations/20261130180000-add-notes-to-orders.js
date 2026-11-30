'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('orders');
    if (!tableDesc.notes) {
      await queryInterface.addColumn('orders', 'notes', {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('orders');
    if (tableDesc.notes) {
      await queryInterface.removeColumn('orders', 'notes');
    }
  },
};
