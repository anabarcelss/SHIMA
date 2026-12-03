'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Order_unit_item extends Model {
    /**
     * Associa cada peça unitária de "Monte seu Combo" ao pedido (`Order`) e à peça (`Unit`).
     */
    static associate(models) {
      Order_unit_item.belongsTo(models.Order, {
        foreignKey: 'order_id',
        as: 'order',
      });
      Order_unit_item.belongsTo(models.Unit, {
        foreignKey: 'unit_id',
        as: 'unit',
      });
    }
  }

  Order_unit_item.init(
    {
      order_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      unit_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      name: {
        type: DataTypes.STRING(150),
        allowNull: false,
      },
      category: {
        type: DataTypes.STRING(100),
        allowNull: true,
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
      modelName: 'Order_unit_item',
      tableName: 'order_unit_items',
    }
  );

  return Order_unit_item;
};
