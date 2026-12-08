'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('order_dispatch_locks', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      order_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'orders',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      channel: {
        type: Sequelize.ENUM('whatsapp', 'print'),
        allowNull: false,
      },
      event_type: {
        type: Sequelize.STRING(40),
        allowNull: false,
      },
      signature_hash: {
        type: Sequelize.STRING(64),
        allowNull: false,
        unique: true,
      },
      status: {
        type: Sequelize.ENUM('in_progress', 'sent', 'failed'),
        allowNull: false,
        defaultValue: 'in_progress',
      },
      attempts: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      last_error: {
        type: Sequelize.STRING(255),
        allowNull: true,
        defaultValue: null,
      },
      sent_at: {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      },
      locked_at: {
        allowNull: false,
        type: Sequelize.DATE,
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

    await queryInterface.addIndex('order_dispatch_locks', ['order_id', 'channel', 'event_type'], {
      name: 'idx_order_dispatch_locks_lookup',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('order_dispatch_locks');
  },
};
