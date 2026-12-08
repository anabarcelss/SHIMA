'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Cash_movement extends Model {
    static associate(models) {
      Cash_movement.belongsTo(models.Cash_register, {
        foreignKey: 'cash_register_id',
        as: 'cashRegister',
      });
      Cash_movement.belongsTo(models.Order, {
        foreignKey: 'order_id',
        as: 'order',
      });
    }
  }

  Cash_movement.init(
    {
      cash_register_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      order_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: null,
      },
      type: {
        type: DataTypes.ENUM('initial', 'order_payment', 'supply', 'withdrawal', 'reversal'),
        allowNull: false,
      },
      direction: {
        type: DataTypes.ENUM('in', 'out'),
        allowNull: false,
      },
      amount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        get() {
          const val = this.getDataValue('amount');
          return val === null || val === undefined ? 0 : Number(val);
        },
      },
      payment_method: {
        type: DataTypes.STRING(50),
        allowNull: false,
        defaultValue: 'Dinheiro',
      },
      description: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      is_reversed: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        get() {
          return Boolean(this.getDataValue('is_reversed'));
        },
      },
      created_by_name: {
        type: DataTypes.STRING(120),
        allowNull: true,
        defaultValue: null,
      },
    },
    {
      sequelize,
      modelName: 'Cash_movement',
      tableName: 'cash_movements',
    }
  );

  return Cash_movement;
};
