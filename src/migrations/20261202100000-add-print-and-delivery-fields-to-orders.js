'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('orders');
    let addedKitchenPrintedAt = false;

    if (!columns.kitchen_printed_at) {
      await queryInterface.addColumn('orders', 'kitchen_printed_at', {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
      addedKitchenPrintedAt = true;
    }

    if (!columns.delivery_printed_at) {
      await queryInterface.addColumn('orders', 'delivery_printed_at', {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
    }

    if (!columns.last_print_error) {
      await queryInterface.addColumn('orders', 'last_print_error', {
        type: Sequelize.TEXT,
        allowNull: true,
        defaultValue: null,
      });
    }

    if (!columns.change_for) {
      await queryInterface.addColumn('orders', 'change_for', {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: true,
        defaultValue: null,
      });
    }

    if (!columns.courier_name) {
      await queryInterface.addColumn('orders', 'courier_name', {
        type: Sequelize.STRING(100),
        allowNull: true,
        defaultValue: null,
      });
    }

    if (!columns.estimated_delivery_at) {
      await queryInterface.addColumn('orders', 'estimated_delivery_at', {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
    }

    // Marca pedidos históricos já existentes como impressos para evitar reimpressão em massa após o deploy
    if (addedKitchenPrintedAt) {
      await queryInterface.sequelize.query(
        'UPDATE orders SET kitchen_printed_at = COALESCE(updatedAt, createdAt, NOW()), delivery_printed_at = COALESCE(updatedAt, createdAt, NOW()) WHERE kitchen_printed_at IS NULL'
      );
    }
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable('orders');

    if (columns.estimated_delivery_at) {
      await queryInterface.removeColumn('orders', 'estimated_delivery_at');
    }
    if (columns.courier_name) {
      await queryInterface.removeColumn('orders', 'courier_name');
    }
    if (columns.change_for) {
      await queryInterface.removeColumn('orders', 'change_for');
    }
    if (columns.last_print_error) {
      await queryInterface.removeColumn('orders', 'last_print_error');
    }
    if (columns.delivery_printed_at) {
      await queryInterface.removeColumn('orders', 'delivery_printed_at');
    }
    if (columns.kitchen_printed_at) {
      await queryInterface.removeColumn('orders', 'kitchen_printed_at');
    }
  },
};
