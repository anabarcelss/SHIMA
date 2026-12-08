'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('customers');
    if (tableDesc.phone) {
      await queryInterface.changeColumn('customers', 'phone', {
        type: Sequelize.STRING(20),
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('customers');
    if (tableDesc.phone) {
      await queryInterface.sequelize.query(
        "UPDATE customers SET phone = CONCAT('00000000', id) WHERE phone IS NULL"
      );
      await queryInterface.changeColumn('customers', 'phone', {
        type: Sequelize.STRING(20),
        allowNull: false,
      });
    }
  },
};
