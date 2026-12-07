'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  // Evita redefinir o model Customer caso já tenha sido carregado por Admin.js
  if (sequelize.models.Customer) {
    return sequelize.models.Customer;
  }

  class Customer extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Customer.hasMany(models.Order, {
        foreignKey: 'customer_id',
        as: 'customerOrders'
      });
      Customer.hasMany(models.Address, {
        foreignKey: 'customer_id',
        as: 'addresses'
      });
      Customer.hasMany(models.Refresh_token, {
        foreignKey: 'customer_id',
        as: 'refreshTokens'
      });
      Customer.hasOne(models.Customer_device_profile, {
        foreignKey: 'customer_id',
        as: 'deviceProfile'
      });
      Customer.hasMany(models.Error_report, {
        foreignKey: 'customer_id',
        as: 'errorReports'
      });
    }
  }
  Customer.init({
    name: DataTypes.STRING,
    password: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    // Mantido no model para sincronia com a coluna existente no database
    email: DataTypes.STRING,
    cpf: {
      type: DataTypes.STRING(14),
      allowNull: true,
      unique: true
    },
    address: DataTypes.STRING,
    phone: {
      type: DataTypes.STRING(20),
      allowNull: false,
      unique: true
    },
    // Define o papel padrão 'user' para novos clientes
    role: {
      type: DataTypes.STRING,
      defaultValue: 'user'
    },
    reset_code_hash: {
      type: DataTypes.STRING(64),
      allowNull: true,
      defaultValue: null
    },
    reset_expires_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null
    },
    reset_attempts: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    reset_requested_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null
    }
  }, {
    sequelize,
    modelName: 'Customer',
    tableName: 'customers'
  });
  return Customer;
};
