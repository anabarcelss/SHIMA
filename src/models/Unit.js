'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Unit extends Model {
    /**
     * Modelo independente de peças unitárias ("Monte seu Combo").
     */
    static associate(_models) {}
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
    },
    {
      sequelize,
      modelName: 'Unit',
      tableName: 'units',
    }
  );

  return Unit;
};
