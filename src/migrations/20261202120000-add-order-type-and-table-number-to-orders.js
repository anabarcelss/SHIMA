'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('orders');

    if (!columns.order_type) {
      await queryInterface.addColumn('orders', 'order_type', {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'delivery',
      });

      await queryInterface.sequelize.query(`
        UPDATE orders
        SET order_type = CASE
          WHEN address_id IS NOT NULL OR (delivery_address IS NOT NULL AND TRIM(delivery_address) <> '') THEN 'delivery'
          ELSE 'pickup'
        END
      `);
    }

    if (!columns.table_number) {
      await queryInterface.addColumn('orders', 'table_number', {
        type: Sequelize.STRING(20),
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable('orders');

    if (columns.table_number) {
      await queryInterface.removeColumn('orders', 'table_number');
    }
    if (columns.order_type) {
      await queryInterface.removeColumn('orders', 'order_type');
    }
  },
};
