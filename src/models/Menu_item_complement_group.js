'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Menu_item_complement_group extends Model {
    static associate(models) {
      Menu_item_complement_group.belongsTo(models.Menu_item, {
        foreignKey: 'menu_item_id',
        as: 'menuItem',
      });
      Menu_item_complement_group.belongsTo(models.Catalog_option, {
        foreignKey: 'default_option_id',
        as: 'defaultOption',
      });
      Menu_item_complement_group.hasMany(models.Order_item_customization, {
        foreignKey: 'group_id',
        as: 'orderItemCustomizations',
      });
    }
  }

  Menu_item_complement_group.init(
    {
      menu_item_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      label: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      piece_count: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      group_mode: {
        type: DataTypes.ENUM('swap_free', 'base_paid_topping'),
        allowNull: false,
        defaultValue: 'swap_free',
      },
      default_option_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: null,
      },
      allow_remove: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        get() {
          const raw = this.getDataValue('allow_remove');
          return raw === undefined ? true : Boolean(raw);
        },
      },
      extra_unit_price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        defaultValue: null,
        get() {
          const raw = this.getDataValue('extra_unit_price');
          return raw === null || raw === undefined ? null : Number(raw);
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
      modelName: 'Menu_item_complement_group',
      tableName: 'menu_item_complement_groups',
    }
  );

  return Menu_item_complement_group;
};
