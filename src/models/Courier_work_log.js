'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
    class Courier_work_log extends Model {
        static associate(models) {
            if (models.Courier) {
                Courier_work_log.belongsTo(models.Courier, {
                    foreignKey: 'courier_id',
                    as: 'collaborator',
                });
            }
        }
    }

    Courier_work_log.init(
        {
            courier_id: {
                type: DataTypes.INTEGER,
                allowNull: false,
            },
            work_date: {
                type: DataTypes.DATEONLY,
                allowNull: false,
            },
            daily_rate: {
                type: DataTypes.DECIMAL(10, 2),
                allowNull: false,
                defaultValue: 0,
                get() {
                    const raw = this.getDataValue('daily_rate');
                    return raw === null || raw === undefined ? 0 : Number(raw);
                },
            },
            bonus_amount: {
                type: DataTypes.DECIMAL(10, 2),
                allowNull: false,
                defaultValue: 0,
                get() {
                    const raw = this.getDataValue('bonus_amount');
                    return raw === null || raw === undefined ? 0 : Number(raw);
                },
            },
            notes: {
                type: DataTypes.STRING(255),
                allowNull: true,
                defaultValue: null,
            },
        },
        {
            sequelize,
            modelName: 'Courier_work_log',
            tableName: 'courier_work_logs',
        }
    );

    return Courier_work_log;
};
