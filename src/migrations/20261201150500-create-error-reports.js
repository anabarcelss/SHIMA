'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('error_reports', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'customers',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      device_profile_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'customer_device_profiles',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      error_type: {
        type: Sequelize.STRING(40),
        allowNull: false,
      },
      comment: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      device_type: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      connection_type: {
        type: Sequelize.STRING(40),
        allowNull: false,
      },
      carrier_or_provider: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      contact_info: {
        type: Sequelize.STRING(120),
        allowNull: true,
      },
      page_origin: {
        type: Sequelize.STRING(120),
        allowNull: true,
      },
      status: {
        type: Sequelize.STRING(30),
        allowNull: false,
        defaultValue: 'Aberto',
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

    await queryInterface.addIndex('error_reports', ['customer_id'], {
      name: 'idx_error_reports_customer_id',
    });
    await queryInterface.addIndex('error_reports', ['error_type'], {
      name: 'idx_error_reports_error_type',
    });
    await queryInterface.addIndex('error_reports', ['status'], {
      name: 'idx_error_reports_status',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('error_reports');
  },
};
