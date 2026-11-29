'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]));

    if (!tableNames.includes('units')) {
      await queryInterface.createTable('units', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        category: {
          allowNull: false,
          type: Sequelize.STRING(80),
        },
        name: {
          allowNull: false,
          type: Sequelize.STRING(120),
        },
        price: {
          allowNull: false,
          type: Sequelize.DECIMAL(10, 2),
        },
        createdAt: {
          allowNull: false,
          type: Sequelize.DATE,
        },
        updatedAt: {
          allowNull: false,
          type: Sequelize.DATE,
        },
      });
    }

    const indexes = await queryInterface.showIndex('units');
    const hasCategoryIdx = indexes.some((idx) => idx.name === 'units_category_idx');
    if (!hasCategoryIdx) {
      await queryInterface.addIndex('units', ['category'], {
        name: 'units_category_idx',
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('units');
  },
};
