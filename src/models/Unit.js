'use strict';
const { Model } = require('sequelize');
const { getUnitQuantityStep } = require('../cfg/unitRules.js');

module.exports = (sequelize, DataTypes) => {
  class Unit extends Model {
    /**
     * Modelo independente de peças unitárias ("Monte seu Combo").
     */
    static associate(models) {
      if (models.Unit_option_link) {
        Unit.hasOne(models.Unit_option_link, {
          foreignKey: 'unit_id',
          as: 'optionLink',
        });
      }
    }

    // Garante serialização de quantity_step mesmo em create() com fields restritos
    toJSON() {
      const values = super.toJSON();
      values.quantity_step = this.quantity_step;
      return values;
    }
  }

  Unit.init(
    {
      category: {
        type: DataTypes.STRING(80),
        allowNull: false,
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        get() {
          const raw = this.getDataValue('price');
          return raw === null || raw === undefined ? null : Number(raw);
        },
      },
      quantity_step: {
        type: DataTypes.VIRTUAL,
        get() {
          return getUnitQuantityStep({
            category: this.getDataValue('category'),
            name: this.getDataValue('name'),
          });
        },
      },
    },
    {
      sequelize,
      modelName: 'Unit',
      tableName: 'units',
    }
  );

  return Unit;
};
