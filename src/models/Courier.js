'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Courier extends Model {
    /**
     * Cadastro de motoboys com totais históricos de entregas, taxas e valor recebido do SHIMA.
     */
    static associate(models) {
      if (models.Order) {
        Courier.hasMany(models.Order, {
          foreignKey: 'courier_id',
          as: 'orders',
        });
      }
      if (models.Courier_work_log) {
        Courier.hasMany(models.Courier_work_log, {
          foreignKey: 'courier_id',
          as: 'workLogs',
        });
      }
      if (models.Courier_payment) {
        Courier.hasMany(models.Courier_payment, {
          foreignKey: 'courier_id',
          as: 'payments',
        });
      }
    }
  }

  Courier.init(
    {
      name: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      role_title: {
        type: DataTypes.STRING(60),
        allowNull: false,
        defaultValue: 'Motoboy',
      },
      daily_rate: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('daily_rate');
          return raw === null || raw === undefined ? 0 : Number(raw);
        },
      },
      phone: {
        type: DataTypes.STRING(20),
        allowNull: true,
        defaultValue: null,
      },
      notes: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        get() {
          const raw = this.getDataValue('is_active');
          return raw === undefined ? true : Boolean(raw);
        },
      },
      is_default: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        get() {
          const raw = this.getDataValue('is_default');
          return raw === undefined ? false : Boolean(raw);
        },
      },
      total_deliveries: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('total_deliveries');
          return raw === null || raw === undefined ? 0 : Number(raw);
        },
      },
      total_fees_count: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('total_fees_count');
          return raw === null || raw === undefined ? 0 : Number(raw);
        },
      },
      total_received_amount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('total_received_amount');
          return raw === null || raw === undefined ? 0 : Number(raw);
        },
      },
    },
    {
      sequelize,
      modelName: 'Courier',
      tableName: 'couriers',
    }
  );

  return Courier;
};
