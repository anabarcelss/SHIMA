'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('units');
    if (!tableDesc.image_url) {
      await queryInterface.addColumn('units', 'image_url', {
        type: Sequelize.STRING(500),
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('units');
    if (tableDesc.image_url) {
      await queryInterface.removeColumn('units', 'image_url');
    }
  },
};
