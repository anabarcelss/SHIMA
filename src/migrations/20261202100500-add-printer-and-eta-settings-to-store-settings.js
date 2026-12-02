'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('store_settings');

    if (!columns.default_delivery_minutes) {
      await queryInterface.addColumn('store_settings', 'default_delivery_minutes', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 50,
      });
    }

    if (!columns.printer_paper_size_mm) {
      await queryInterface.addColumn('store_settings', 'printer_paper_size_mm', {
        type: Sequelize.STRING(16),
        allowNull: false,
        defaultValue: '80',
      });
    }

    if (!columns.printer_columns) {
      await queryInterface.addColumn('store_settings', 'printer_columns', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 48,
      });
    }
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable('store_settings');

    if (columns.printer_columns) {
      await queryInterface.removeColumn('store_settings', 'printer_columns');
    }
    if (columns.printer_paper_size_mm) {
      await queryInterface.removeColumn('store_settings', 'printer_paper_size_mm');
    }
    if (columns.default_delivery_minutes) {
      await queryInterface.removeColumn('store_settings', 'default_delivery_minutes');
    }
  },
};
