'use strict';
const { Model } = require('sequelize');
const { ALLOWED_CUSTOMIZATION_TYPES } = require('../cfg/customizationRules.js');

module.exports = (sequelize, DataTypes) => {
  class Order_item_customization extends Model {
    static associate(models) {
      Order_item_customization.belongsTo(models.Order_item, {
        foreignKey: 'order_item_id',
        as: 'orderItem',
      });
      Order_item_customization.belongsTo(models.Menu_item_complement_group, {
        foreignKey: 'group_id',
        as: 'group',
      });
      Order_item_customization.belongsTo(models.Catalog_option, {
        foreignKey: 'selected_option_id',
        as: 'selectedOption',
      });
    }
  }

  Order_item_customization.init(
    {
      order_item_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      group_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: null,
      },
      group_label: {
        type: DataTypes.STRING(120),
        allowNull: true,
        defaultValue: null,
      },
      customization_type: {
        type: DataTypes.ENUM(...ALLOWED_CUSTOMIZATION_TYPES),
        allowNull: false,
      },
      original_option_name: {
        type: DataTypes.STRING(120),
        allowNull: true,
        defaultValue: null,
      },
      selected_option_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: null,
      },
      selected_option_name: {
        type: DataTypes.STRING(120),
        allowNull: true,
        defaultValue: null,
      },
      quantity: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      unit_price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('unit_price');
          return raw === null || raw === undefined ? 0 : Number(raw);
        },
      },
      subtotal: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('subtotal');
          return raw === null || raw === undefined ? 0 : Number(raw);
        },
      },
    },
    {
      sequelize,
      modelName: 'Order_item_customization',
      tableName: 'order_item_customizations',
    }
  );

  return Order_item_customization;
};
