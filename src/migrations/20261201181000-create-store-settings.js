'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : t.tableName || Object.values(t)[0]));

    if (!tableNames.includes('store_settings')) {
      await queryInterface.createTable('store_settings', {
        id: {
          allowNull: false,
          autoIncrement: false,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        is_open: {
          type: Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: true,
        },
        closed_message: {
          type: Sequelize.STRING(255),
          allowNull: true,
          defaultValue: null,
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

    const [existingRows] = await queryInterface.sequelize.query(
      'SELECT id FROM store_settings WHERE id = 1'
    );
    if (existingRows.length === 0) {
      const now = new Date();
      await queryInterface.bulkInsert(
        'store_settings',
        [
          {
            id: 1,
            is_open: true,
            closed_message: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
        {}
      );
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('store_settings');
  },
};
