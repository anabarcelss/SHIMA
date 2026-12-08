'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('cash_registers', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      opened_by_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'customers',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      opened_by_name: {
        type: Sequelize.STRING(120),
        allowNull: false,
        defaultValue: 'Admin',
      },
      status: {
        type: Sequelize.ENUM('open', 'closed'),
        allowNull: false,
        defaultValue: 'open',
      },
      initial_balance: {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0,
      },
      notes: {
        type: Sequelize.STRING(255),
        allowNull: true,
        defaultValue: null,
      },
      opened_at: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      closed_at: {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      },
      closing_cash_balance: {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: true,
        defaultValue: null,
      },
      closing_total_balance: {
        type: Sequelize.DECIMAL(10, 2),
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

    await queryInterface.createTable('cash_movements', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      cash_register_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'cash_registers',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      order_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'orders',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      type: {
        type: Sequelize.ENUM('initial', 'order_payment', 'supply', 'withdrawal', 'reversal'),
        allowNull: false,
      },
      direction: {
        type: Sequelize.ENUM('in', 'out'),
        allowNull: false,
      },
      amount: {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: false,
      },
      payment_method: {
        type: Sequelize.STRING(50),
        allowNull: false,
        defaultValue: 'Dinheiro',
      },
      description: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },
      is_reversed: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      created_by_name: {
        type: Sequelize.STRING(120),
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

    await queryInterface.addIndex('cash_registers', ['status', 'opened_at'], {
      name: 'idx_cash_registers_status_opened_at',
    });
    await queryInterface.addIndex('cash_movements', ['cash_register_id', 'is_reversed'], {
      name: 'idx_cash_movements_register_reversed',
    });
    await queryInterface.addIndex('cash_movements', ['order_id'], {
      name: 'idx_cash_movements_order_id',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('cash_movements');
    await queryInterface.dropTable('cash_registers');
  },
};
