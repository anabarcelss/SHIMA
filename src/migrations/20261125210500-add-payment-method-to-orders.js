'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('orders');
    if (!tableDesc.payment_method) {
      await queryInterface.addColumn('orders', 'payment_method', {
        type: Sequelize.STRING(50),
        allowNull: false,
        defaultValue: 'Pix',
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('orders');
    if (tableDesc.payment_method) {
      await queryInterface.removeColumn('orders', 'payment_method');
    }
  },
};
