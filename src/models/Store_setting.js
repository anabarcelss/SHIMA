'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Store_setting extends Model {
    static associate() {}
  }

  Store_setting.init(
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        allowNull: false,
      },
      is_open: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        get() {
          return Boolean(this.getDataValue('is_open'));
        },
      },
      closed_message: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
      },
      default_delivery_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 50,
      },
      printer_paper_size_mm: {
        type: DataTypes.STRING(16),
        allowNull: false,
        defaultValue: '80',
      },
      printer_columns: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 48,
      },
      auto_schedule_enabled: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        get() {
          const val = this.getDataValue('auto_schedule_enabled');
          return val === undefined ? true : Boolean(val);
        },
      },
      business_hours: {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: null,
      },
      manual_override_until: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
      },
      table_count: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 10,
      },
      table_tokens: {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: null,
      },
      highlights_config: {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: null,
      },
    },
    {
      sequelize,
      modelName: 'Store_setting',
      tableName: 'store_settings',
    }
  );

  return Store_setting;
};
