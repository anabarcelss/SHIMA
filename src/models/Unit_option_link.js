'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Unit_option_link extends Model {
    static associate(models) {
      Unit_option_link.belongsTo(models.Unit, {
        foreignKey: 'unit_id',
        as: 'unit',
      });
      Unit_option_link.belongsTo(models.Catalog_option, {
        foreignKey: 'catalog_option_id',
        as: 'catalogOption',
      });
    }
  }

  Unit_option_link.init(
    {
      unit_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
      },
      catalog_option_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: null,
      },
    },
    {
      sequelize,
      modelName: 'Unit_option_link',
      tableName: 'unit_option_links',
    }
  );

  return Unit_option_link;
};
