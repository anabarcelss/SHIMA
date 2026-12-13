'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Order_item extends Model {
    /**
     * Associa cada item detalhado ao seu pedido (`Order`) e item do cardápio (`Menu_item`).
     */
    static associate(models) {
      Order_item.belongsTo(models.Order, {
        foreignKey: 'order_id',
        as: 'order',
      });
      Order_item.belongsTo(models.Menu_item, {
        foreignKey: 'menu_item_id',
        as: 'menuItem',
      });
      if (models.Order_item_customization) {
        Order_item.hasMany(models.Order_item_customization, {
          foreignKey: 'order_item_id',
          as: 'customizations',
        });
      }
    }
  }

  Order_item.init(
    {
      order_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      menu_item_id: {
        type: DataTypes.INTEGER,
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
        get() {
          const raw = this.getDataValue('unit_price');
          return raw === null || raw === undefined ? null : Number(raw);
        },
      },
      subtotal: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        get() {
          const raw = this.getDataValue('subtotal');
          return raw === null || raw === undefined ? null : Number(raw);
        },
      },
      notes: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
      },
    },
    {
      sequelize,
      modelName: 'Order_item',
      tableName: 'order_items',
    }
  );

  return Order_item;
};
