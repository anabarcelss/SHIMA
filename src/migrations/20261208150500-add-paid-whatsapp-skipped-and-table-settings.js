'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const orderDesc = await queryInterface.describeTable('orders');
    if (!orderDesc.paid) {
      await queryInterface.addColumn('orders', 'paid', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      });
    }
    if (!orderDesc.paid_at) {
      await queryInterface.addColumn('orders', 'paid_at', {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
    }
    if (orderDesc.whatsapp_status) {
      await queryInterface.changeColumn('orders', 'whatsapp_status', {
        type: Sequelize.ENUM('pending', 'sent', 'failed', 'skipped'),
        allowNull: false,
        defaultValue: 'pending',
      });
    }

    const storeDesc = await queryInterface.describeTable('store_settings');
    if (!storeDesc.table_count) {
      await queryInterface.addColumn('store_settings', 'table_count', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 10,
      });
    }
    if (!storeDesc.table_tokens) {
      await queryInterface.addColumn('store_settings', 'table_tokens', {
        type: Sequelize.JSON,
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const storeDesc = await queryInterface.describeTable('store_settings');
    if (storeDesc.table_tokens) {
      await queryInterface.removeColumn('store_settings', 'table_tokens');
    }
    if (storeDesc.table_count) {
      await queryInterface.removeColumn('store_settings', 'table_count');
    }

    const orderDesc = await queryInterface.describeTable('orders');
    if (orderDesc.whatsapp_status) {
      await queryInterface.sequelize.query(
        "UPDATE orders SET whatsapp_status = 'pending' WHERE whatsapp_status = 'skipped'"
      );
      await queryInterface.changeColumn('orders', 'whatsapp_status', {
        type: Sequelize.ENUM('pending', 'sent', 'failed'),
        allowNull: false,
        defaultValue: 'pending',
      });
    }
    if (orderDesc.paid_at) {
      await queryInterface.removeColumn('orders', 'paid_at');
    }
    if (orderDesc.paid) {
      await queryInterface.removeColumn('orders', 'paid');
    }
  },
};
