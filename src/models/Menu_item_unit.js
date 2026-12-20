'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Menu_item_unit extends Model {
    /**
     * Vínculo entre um combo/item do cardápio e as peças unitárias que o compõem.
     * Pausar uma peça unitária diretamente pausa automaticamente os combos vinculados.
     */
    static associate(models) {
      Menu_item_unit.belongsTo(models.Menu_item, {
        foreignKey: 'menu_item_id',
        as: 'menuItem',
      });
      Menu_item_unit.belongsTo(models.Unit, {
        foreignKey: 'unit_id',
        as: 'unit',
      });
    }
  }

  Menu_item_unit.init(
    {
      menu_item_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      unit_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'Menu_item_unit',
      tableName: 'menu_item_units',
    }
  );

  return Menu_item_unit;
};
