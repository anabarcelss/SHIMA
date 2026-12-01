'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Delivery_fee extends Model {
    static associate(models) {
      Delivery_fee.belongsTo(models.City, {
        foreignKey: 'city_id',
        as: 'city',
      });
    }
  }

  Delivery_fee.init(
    {
      city_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      neighborhood: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      normalized_neighborhood: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      region: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      fee: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        get() {
          const val = this.getDataValue('fee');
          return val === null || val === undefined ? null : Number(val);
        },
      },
    },
    {
      sequelize,
      modelName: 'Delivery_fee',
      tableName: 'delivery_fees',
    }
  );

  return Delivery_fee;
};
