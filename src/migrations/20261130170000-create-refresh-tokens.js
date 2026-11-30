'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]));

    if (!tableNames.includes('refresh_tokens')) {
      await queryInterface.createTable('refresh_tokens', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        customer_id: {
          allowNull: false,
          type: Sequelize.INTEGER,
          references: {
            model: 'customers',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        token_hash: {
          allowNull: false,
          unique: true,
          type: Sequelize.STRING(64),
        },
        remember_me: {
          allowNull: false,
          defaultValue: false,
          type: Sequelize.BOOLEAN,
        },
        expires_at: {
          allowNull: false,
          type: Sequelize.DATE,
        },
        revoked_at: {
          allowNull: true,
          type: Sequelize.DATE,
        },
        replaced_by_hash: {
          allowNull: true,
          type: Sequelize.STRING(64),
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

    const existingIndexes = await queryInterface.showIndex('refresh_tokens');
    const indexSpecs = [
      { fields: ['customer_id'], name: 'idx_refresh_tokens_customer_id' },
      { fields: ['expires_at'], name: 'idx_refresh_tokens_expires_at' },
    ];
    for (const spec of indexSpecs) {
      const hasIndex = existingIndexes.some((idx) => idx.name === spec.name);
      if (!hasIndex) {
        await queryInterface.addIndex('refresh_tokens', spec.fields, { name: spec.name });
      }
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('refresh_tokens');
  },
};
