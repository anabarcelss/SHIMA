'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Menu_item extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Menu_item.hasMany(models.Order, {
        foreignKey: 'order_items_id'
      });
      Menu_item.hasMany(models.Menu_image, {
        foreignKey: 'menu_item_id',
        as: 'images'
      });
      Menu_item.hasMany(models.Order_item, {
        foreignKey: 'menu_item_id',
        as: 'orderItems'
      });
      if (models.Menu_item_complement_group) {
        Menu_item.hasMany(models.Menu_item_complement_group, {
          foreignKey: 'menu_item_id',
          as: 'complement_groups'
        });
      }
    }
  }
  Menu_item.init({
    name: DataTypes.STRING,
    category: DataTypes.STRING,
    ingredients: DataTypes.STRING,
    price: DataTypes.FLOAT,
    description: DataTypes.STRING,
    quantity: DataTypes.INTEGER,
    stock: DataTypes.INTEGER,
    is_featured: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    featured_order: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
    }
  }, {
    sequelize,
    modelName: 'Menu_item',
    tableName: 'menu_items'
  });
  return Menu_item;
};