'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('orders');

    if (!columns.address_id) {
      await queryInterface.addColumn('orders', 'address_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        references: {
          model: 'addresses',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
    }

    if (!columns.delivery_fee) {
      await queryInterface.addColumn('orders', 'delivery_fee', {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0,
      });
    }

    if (!columns.delivery_fee_to_be_arranged) {
      await queryInterface.addColumn('orders', 'delivery_fee_to_be_arranged', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    if (!columns.delivery_address) {
      await queryInterface.addColumn('orders', 'delivery_address', {
        type: Sequelize.STRING(300),
        allowNull: true,
        defaultValue: null,
      });
    }

    const indexes = await queryInterface.showIndex('orders');
    if (!indexes.some((idx) => idx.name === 'orders_address_id_idx')) {
      await queryInterface.addIndex('orders', ['address_id'], {
        name: 'orders_address_id_idx',
      });
    }
  },

  async down(queryInterface) {
    const indexes = await queryInterface.showIndex('orders');
    if (indexes.some((idx) => idx.name === 'orders_address_id_idx')) {
      await queryInterface.removeIndex('orders', 'orders_address_id_idx');
    }

    const columns = await queryInterface.describeTable('orders');
    if (columns.delivery_address) {
      await queryInterface.removeColumn('orders', 'delivery_address');
    }
    if (columns.delivery_fee_to_be_arranged) {
      await queryInterface.removeColumn('orders', 'delivery_fee_to_be_arranged');
    }
    if (columns.delivery_fee) {
      await queryInterface.removeColumn('orders', 'delivery_fee');
    }
    if (columns.address_id) {
      await queryInterface.removeColumn('orders', 'address_id');
    }
  },
};
