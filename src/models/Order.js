'use strict';
const {
  Model
} = require('sequelize');

const ALLOWED_PAYMENT_METHODS = [
  'Cartão Crédito',
  'Cartão Débito',
  'Cartão Crédito e Débito',
  'Pix',
  'Voucher',
  'Dinheiro'
];

module.exports = (sequelize, DataTypes) => {
  class Order extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Order.belongsTo(models.Customer, {
        foreignKey: 'customer_id',
    
      });
      Order.belongsTo(models.Menu_item, {
        foreignKey: 'order_items_id'
      });
      Order.hasMany(models.Order_item, {
        foreignKey: 'order_id',
        as: 'order_items'
      });
    }
  }
  Order.init({
    customer_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    order_date: DataTypes.DATE,
    order_items_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    total_amount: DataTypes.FLOAT,
    status: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: 'Em preparo'
    },
    payment_method: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: 'Pix',
      validate: {
        isIn: {
          args: [ALLOWED_PAYMENT_METHODS],
          msg: 'Forma de pagamento inválida'
        }
      }
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true
    }
  }, {
    sequelize,
    modelName: 'Order',
    tableName: 'orders'
  });
  return Order;
};