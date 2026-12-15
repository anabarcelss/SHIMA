'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('store_settings');
    if (!table.highlights_config) {
      await queryInterface.addColumn('store_settings', 'highlights_config', {
        type: Sequelize.JSON,
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable('store_settings');
    if (table.highlights_config) {
      await queryInterface.removeColumn('store_settings', 'highlights_config');
    }
  },
};
