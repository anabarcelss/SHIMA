'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Order_dispatch_lock extends Model {
    static associate(models) {
      Order_dispatch_lock.belongsTo(models.Order, {
        foreignKey: 'order_id',
        as: 'order',
      });
    }
  }

  Order_dispatch_lock.init(
    {
      order_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      channel: {
        type: DataTypes.ENUM('whatsapp', 'print'),
        allowNull: false,
      },
      event_type: {
        type: DataTypes.STRING(40),
        allowNull: false,
      },
      signature_hash: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true,
      },
      status: {
        type: DataTypes.ENUM('in_progress', 'sent', 'failed'),
        allowNull: false,
        defaultValue: 'in_progress',
      },
      attempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      last_error: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
      },
      sent_at: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
      },
      locked_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'Order_dispatch_lock',
      tableName: 'order_dispatch_locks',
    }
  );

  return Order_dispatch_lock;
};
