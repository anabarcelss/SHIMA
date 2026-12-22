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
  'Dinheiro',
  'Não confirmada'
];

const ALLOWED_ORDER_TYPES = [
  'delivery',
  'pickup',
  'dine_in'
];

const ALLOWED_ORDER_ORIGINS = [
  'site',
  'pdv',
  'whatsapp'
];

const ALLOWED_WHATSAPP_STATUSES = [
  'pending',
  'sent',
  'failed',
  'skipped'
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
      Order.hasMany(models.Order_unit_item, {
        foreignKey: 'order_id',
        as: 'unit_items'
      });
      if (models.Order_addon) {
        Order.hasMany(models.Order_addon, {
          foreignKey: 'order_id',
          as: 'order_addons'
        });
      }
      Order.belongsTo(models.Address, {
        foreignKey: 'address_id',
        as: 'deliveryAddressRecord'
      });
      if (models.Courier) {
        Order.belongsTo(models.Courier, {
          foreignKey: 'courier_id',
          as: 'courier'
        });
      }
    }
  }
  Order.init({
    customer_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    address_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null
    },
    order_date: DataTypes.DATE,
    order_items_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    total_amount: DataTypes.FLOAT,
    discount_amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0,
      get() {
        const val = this.getDataValue('discount_amount');
        return val === null || val === undefined ? 0 : Number(val);
      }
    },
    delivery_fee: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0,
      get() {
        const val = this.getDataValue('delivery_fee');
        return val === null || val === undefined ? 0 : Number(val);
      }
    },
    delivery_fee_to_be_arranged: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      get() {
        return Boolean(this.getDataValue('delivery_fee_to_be_arranged'));
      }
    },
    delivery_address: {
      type: DataTypes.STRING(300),
      allowNull: true,
      defaultValue: null
    },
    order_type: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'delivery',
      validate: {
        isIn: {
          args: [ALLOWED_ORDER_TYPES],
          msg: 'Tipo de pedido inválido'
        }
      }
    },
    table_number: {
      type: DataTypes.STRING(20),
      allowNull: true,
      defaultValue: null
    },
    status: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: 'Em preparo'
    },
    origin: {
      type: DataTypes.ENUM(...ALLOWED_ORDER_ORIGINS),
      allowNull: false,
      defaultValue: 'site'
    },
    whatsapp_status: {
      type: DataTypes.ENUM(...ALLOWED_WHATSAPP_STATUSES),
      allowNull: false,
      defaultValue: 'pending'
    },
    whatsapp_error: {
      type: DataTypes.STRING(255),
      allowNull: true,
      defaultValue: null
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
    },
    is_preorder: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      get() {
        return Boolean(this.getDataValue('is_preorder'));
      }
    },
    scheduled_for: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null
    },
    preorder_note: {
      type: DataTypes.STRING(255),
      allowNull: true,
      defaultValue: null
    },
    change_for: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
      defaultValue: null,
      get() {
        const val = this.getDataValue('change_for');
        return val === null || val === undefined ? null : Number(val);
      }
    },
    courier_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null
    },
    courier_name: {
      type: DataTypes.STRING(100),
      allowNull: true,
      defaultValue: null
    },
    estimated_delivery_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null
    },
    kitchen_printed_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null
    },
    delivery_printed_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null
    },
    last_print_error: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null
    },
    paid: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      get() {
        const val = this.getDataValue('paid');
        return val === undefined ? true : Boolean(val);
      }
    },
    paid_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null
    }
  }, {
    sequelize,
    modelName: 'Order',
    tableName: 'orders'
  });
  return Order;
};