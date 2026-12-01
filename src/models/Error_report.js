'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Error_report extends Model {
    static associate(models) {
      Error_report.belongsTo(models.Customer, {
        foreignKey: 'customer_id',
        as: 'customer',
      });
      Error_report.belongsTo(models.Customer_device_profile, {
        foreignKey: 'device_profile_id',
        as: 'deviceProfile',
      });
    }
  }

  Error_report.init(
    {
      customer_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      device_profile_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      error_type: {
        type: DataTypes.STRING(40),
        allowNull: false,
      },
      comment: {
        type: DataTypes.TEXT,
        allowNull: false,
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
      contact_info: {
        type: DataTypes.STRING(120),
        allowNull: true,
      },
      page_origin: {
        type: DataTypes.STRING(120),
        allowNull: true,
      },
      status: {
        type: DataTypes.STRING(30),
        allowNull: false,
        defaultValue: 'Aberto',
      },
    },
    {
      sequelize,
      modelName: 'Error_report',
      tableName: 'error_reports',
    }
  );

  return Error_report;
};
