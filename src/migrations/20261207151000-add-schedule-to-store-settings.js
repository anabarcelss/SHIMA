'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('store_settings');

    if (!tableDesc.auto_schedule_enabled) {
      await queryInterface.addColumn('store_settings', 'auto_schedule_enabled', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      });
    }

    if (!tableDesc.business_hours) {
      await queryInterface.addColumn('store_settings', 'business_hours', {
        type: Sequelize.JSON,
        allowNull: true,
        defaultValue: null,
      });
    }

    if (!tableDesc.manual_override_until) {
      await queryInterface.addColumn('store_settings', 'manual_override_until', {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('store_settings');

    if (tableDesc.manual_override_until) {
      await queryInterface.removeColumn('store_settings', 'manual_override_until');
    }
    if (tableDesc.business_hours) {
      await queryInterface.removeColumn('store_settings', 'business_hours');
    }
    if (tableDesc.auto_schedule_enabled) {
      await queryInterface.removeColumn('store_settings', 'auto_schedule_enabled');
    }
  },
};
