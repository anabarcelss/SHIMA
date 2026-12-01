'use strict';
const {
  Model
} = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Address extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Address.belongsTo(models.Customer, {
        foreignKey: 'customer_id',
        as: 'customer'
      });
      Address.hasMany(models.Order, {
        foreignKey: 'address_id',
        as: 'orders'
      });
    }
  }

  Address.init({
    customer_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    name: {
      type: DataTypes.STRING(80),
      allowNull: false,
      defaultValue: 'Principal'
    },
    CEP: {
      type: DataTypes.STRING(9),
      allowNull: false
    },
    estado: {
      type: DataTypes.STRING(60),
      allowNull: false
    },
    rua: {
      type: DataTypes.STRING(150),
      allowNull: false
    },
    numero_casa: {
      type: DataTypes.STRING(20),
      allowNull: false
    },
    bairro: {
      type: DataTypes.STRING(120),
      allowNull: false
    },
    cidade: {
      type: DataTypes.STRING(120),
      allowNull: false
    },
    referencia: {
      type: DataTypes.STRING(255),
      allowNull: true
    }
  }, {
    sequelize,
    modelName: 'Address',
    tableName: 'addresses'
  });

  return Address;
};
