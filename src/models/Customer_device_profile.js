'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Customer_device_profile extends Model {
    static associate(models) {
      Customer_device_profile.belongsTo(models.Customer, {
        foreignKey: 'customer_id',
        as: 'customer',
      });
      Customer_device_profile.hasMany(models.Error_report, {
        foreignKey: 'device_profile_id',
        as: 'errorReports',
      });
    }
  }

  Customer_device_profile.init(
    {
      customer_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
      },
      device_type: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      connection_type: {
        type: DataTypes.STRING(40),
        allowNull: false,
      },
      carrier_or_provider: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'Customer_device_profile',
      tableName: 'customer_device_profiles',
    }
  );

  return Customer_device_profile;
};
