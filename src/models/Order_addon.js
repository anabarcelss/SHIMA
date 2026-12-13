'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Order_addon extends Model {
    static associate(models) {
      Order_addon.belongsTo(models.Order, {
        foreignKey: 'order_id',
        as: 'order',
      });
      Order_addon.belongsTo(models.Catalog_option, {
        foreignKey: 'catalog_option_id',
        as: 'catalogOption',
      });
    }
  }

  Order_addon.init(
    {
      order_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      catalog_option_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: null,
      },
      option_type: {
        type: DataTypes.ENUM('standalone_addon', 'piece_complement'),
        allowNull: false,
        defaultValue: 'standalone_addon',
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false,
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
      modelName: 'Order_addon',
      tableName: 'order_addons',
    }
  );

  return Order_addon;
};
