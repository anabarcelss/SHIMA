'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('customers');

    // Permite cadastro silencioso no PDV sem senha (password: null) e garante suporte ao hash bcrypt (VARCHAR 255)
    await queryInterface.changeColumn('customers', 'password', {
      type: Sequelize.STRING(255),
      allowNull: true,
    });

    // Permite cadastro silencioso no PDV apenas com nome e telefone (mantendo índice UNIQUE de CPF quando informado)
    if (tableDesc.cpf) {
      await queryInterface.changeColumn('customers', 'cpf', {
        type: Sequelize.STRING(14),
        allowNull: true,
      });
    }

    if (!tableDesc.reset_code_hash) {
      await queryInterface.addColumn('customers', 'reset_code_hash', {
        type: Sequelize.STRING(64),
        allowNull: true,
        defaultValue: null,
      });
    }

    if (!tableDesc.reset_expires_at) {
      await queryInterface.addColumn('customers', 'reset_expires_at', {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
    }

    if (!tableDesc.reset_attempts) {
      await queryInterface.addColumn('customers', 'reset_attempts', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }

    if (!tableDesc.reset_requested_at) {
      await queryInterface.addColumn('customers', 'reset_requested_at', {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('customers');

    if (tableDesc.reset_requested_at) {
      await queryInterface.removeColumn('customers', 'reset_requested_at');
    }
    if (tableDesc.reset_attempts) {
      await queryInterface.removeColumn('customers', 'reset_attempts');
    }
    if (tableDesc.reset_expires_at) {
      await queryInterface.removeColumn('customers', 'reset_expires_at');
    }
    if (tableDesc.reset_code_hash) {
      await queryInterface.removeColumn('customers', 'reset_code_hash');
    }
  },
};
