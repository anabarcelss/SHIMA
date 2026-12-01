'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('addresses');
    if (!columns.name) {
      await queryInterface.addColumn('addresses', 'name', {
        type: Sequelize.STRING(80),
        allowNull: false,
        defaultValue: 'Principal',
      });
    }
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable('addresses');
    if (columns.name) {
      await queryInterface.removeColumn('addresses', 'name');
    }
  },
};
