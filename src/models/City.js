'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class City extends Model {
    static associate(models) {
      City.hasMany(models.Delivery_fee, {
        foreignKey: 'city_id',
        as: 'deliveryFees',
      });
    }
  }

  City.init(
    {
      name: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      normalized_name: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      state: {
        type: DataTypes.STRING(2),
        allowNull: false,
        defaultValue: 'ES',
      },
    },
    {
      sequelize,
      modelName: 'City',
      tableName: 'cities',
    }
  );

  return City;
};
