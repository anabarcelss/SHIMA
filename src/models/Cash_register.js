'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Cash_register extends Model {
    static associate(models) {
      Cash_register.belongsTo(models.Customer, {
        foreignKey: 'opened_by_id',
        as: 'openedBy',
      });
      Cash_register.hasMany(models.Cash_movement, {
        foreignKey: 'cash_register_id',
        as: 'movements',
      });
    }
  }

  Cash_register.init(
    {
      opened_by_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: null,
      },
      opened_by_name: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: 'Admin',
      },
      status: {
        type: DataTypes.ENUM('open', 'closed'),
        allowNull: false,
        defaultValue: 'open',
      },
      initial_balance: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const val = this.getDataValue('initial_balance');
          return val === null || val === undefined ? 0 : Number(val);
        },
      },
      notes: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
      },
      opened_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      closed_at: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
      },
      closing_cash_balance: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        defaultValue: null,
        get() {
          const val = this.getDataValue('closing_cash_balance');
          return val === null || val === undefined ? null : Number(val);
        },
      },
      closing_total_balance: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        defaultValue: null,
        get() {
          const val = this.getDataValue('closing_total_balance');
          return val === null || val === undefined ? null : Number(val);
        },
      },
    },
    {
      sequelize,
      modelName: 'Cash_register',
      tableName: 'cash_registers',
    }
  );

  return Cash_register;
};
