'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]));
    if (tableNames.includes('addresses')) {
      return;
    }

    await queryInterface.createTable('addresses', {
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
      CEP: {
        allowNull: false,
        type: Sequelize.STRING(9),
      },
      estado: {
        allowNull: false,
        type: Sequelize.STRING(60),
      },
      rua: {
        allowNull: false,
        type: Sequelize.STRING(150),
      },
      numero_casa: {
        allowNull: false,
        type: Sequelize.STRING(20),
      },
      bairro: {
        allowNull: false,
        type: Sequelize.STRING(120),
      },
      cidade: {
        allowNull: false,
        type: Sequelize.STRING(120),
      },
      referencia: {
        allowNull: true,
        type: Sequelize.STRING(255),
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
  },

  async down(queryInterface) {
    await queryInterface.dropTable('addresses');
  },
};
