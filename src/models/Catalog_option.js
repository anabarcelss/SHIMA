'use strict';
const { Model } = require('sequelize');
const { CATALOG_OPTION_TYPES } = require('../cfg/addonCatalog.js');

module.exports = (sequelize, DataTypes) => {
  class Catalog_option extends Model {
    static associate(models) {
      Catalog_option.hasMany(models.Menu_item_complement_group, {
        foreignKey: 'default_option_id',
        as: 'defaultComboGroups',
      });
      Catalog_option.hasMany(models.Unit_option_link, {
        foreignKey: 'catalog_option_id',
        as: 'unitLinks',
      });
      Catalog_option.hasMany(models.Order_addon, {
        foreignKey: 'catalog_option_id',
        as: 'orderAddons',
      });
      Catalog_option.hasMany(models.Order_item_customization, {
        foreignKey: 'selected_option_id',
        as: 'itemCustomizations',
      });
    }
  }

  Catalog_option.init(
    {
      type: {
        type: DataTypes.ENUM(...CATALOG_OPTION_TYPES),
        allowNull: false,
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      normalized_name: {
        type: DataTypes.STRING(140),
        allowNull: false,
      },
      price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('price');
          return raw === null || raw === undefined ? 0 : Number(raw);
        },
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
      sort_order: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
    },
    {
      sequelize,
      modelName: 'Catalog_option',
      tableName: 'catalog_options',
    }
  );

  return Catalog_option;
};
