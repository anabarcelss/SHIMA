'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('orders');

    if (!tableDesc.origin) {
      await queryInterface.addColumn('orders', 'origin', {
        type: Sequelize.ENUM('site', 'pdv', 'whatsapp'),
        allowNull: false,
        defaultValue: 'site',
      });
    }

    if (!tableDesc.whatsapp_status) {
      await queryInterface.addColumn('orders', 'whatsapp_status', {
        type: Sequelize.ENUM('pending', 'sent', 'failed'),
        allowNull: false,
        defaultValue: 'pending',
      });
    }

    if (!tableDesc.whatsapp_error) {
      await queryInterface.addColumn('orders', 'whatsapp_error', {
        type: Sequelize.STRING(255),
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('orders');

    if (tableDesc.whatsapp_error) {
      await queryInterface.removeColumn('orders', 'whatsapp_error');
    }
    if (tableDesc.whatsapp_status) {
      await queryInterface.removeColumn('orders', 'whatsapp_status');
    }
    if (tableDesc.origin) {
      await queryInterface.removeColumn('orders', 'origin');
    }
  },
};
