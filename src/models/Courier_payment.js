'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
    class Courier_payment extends Model {
        static associate(models) {
            if (models.Courier) {
                Courier_payment.belongsTo(models.Courier, {
                    foreignKey: 'courier_id',
                    as: 'collaborator',
                });
            }
        }
    }

    Courier_payment.init(
        {
            courier_id: {
                type: DataTypes.INTEGER,
                allowNull: false,
            },
            payment_date: {
                type: DataTypes.DATEONLY,
                allowNull: false,
            },
            amount: {
                type: DataTypes.DECIMAL(10, 2),
                allowNull: false,
                defaultValue: 0,
                get() {
                    const raw = this.getDataValue('amount');
                    return raw === null || raw === undefined ? 0 : Number(raw);
                },
            },
            payment_method: {
                type: DataTypes.STRING(40),
                allowNull: false,
                defaultValue: 'Dinheiro',
            },
            notes: {
                type: DataTypes.STRING(255),
                allowNull: true,
                defaultValue: null,
            },
            created_by_name: {
                type: DataTypes.STRING(100),
                allowNull: true,
                defaultValue: null,
            },
        },
        {
            sequelize,
            modelName: 'Courier_payment',
            tableName: 'courier_payments',
        }
    );

    return Courier_payment;
};
