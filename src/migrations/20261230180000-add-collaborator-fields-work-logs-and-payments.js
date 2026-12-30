'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        const rawTables = await queryInterface.showAllTables();
        const tableSet = new Set(
            (Array.isArray(rawTables) ? rawTables : []).map((t) =>
                typeof t === 'string' ? t : Object.values(t)[0]
            )
        );

        if (tableSet.has('couriers')) {
            const courierCols = await queryInterface.describeTable('couriers');
            if (!courierCols.role_title) {
                await queryInterface.addColumn('couriers', 'role_title', {
                    type: Sequelize.STRING(60),
                    allowNull: false,
                    defaultValue: 'Motoboy',
                });
            }
            if (!courierCols.daily_rate) {
                await queryInterface.addColumn('couriers', 'daily_rate', {
                    type: Sequelize.DECIMAL(10, 2),
                    allowNull: false,
                    defaultValue: 0,
                });
            }
        }

        if (!tableSet.has('courier_work_logs')) {
            await queryInterface.createTable('courier_work_logs', {
                id: {
                    allowNull: false,
                    autoIncrement: true,
                    primaryKey: true,
                    type: Sequelize.INTEGER,
                },
                courier_id: {
                    type: Sequelize.INTEGER,
                    allowNull: false,
                    references: { model: 'couriers', key: 'id' },
                    onUpdate: 'CASCADE',
                    onDelete: 'CASCADE',
                },
                work_date: {
                    type: Sequelize.DATEONLY,
                    allowNull: false,
                },
                daily_rate: {
                    type: Sequelize.DECIMAL(10, 2),
                    allowNull: false,
                    defaultValue: 0,
                },
                bonus_amount: {
                    type: Sequelize.DECIMAL(10, 2),
                    allowNull: false,
                    defaultValue: 0,
                },
                notes: {
                    type: Sequelize.STRING(255),
                    allowNull: true,
                    defaultValue: null,
                },
                createdAt: {
                    allowNull: false,
                    type: Sequelize.DATE,
                },
                updatedAt: {
                    allowNull: false,
                    type: Sequelize.DATE,
                },
            });

            await queryInterface.addIndex('courier_work_logs', ['courier_id', 'work_date'], {
                unique: true,
                name: 'uq_courier_work_logs_courier_date',
            });
            await queryInterface.addIndex('courier_work_logs', ['work_date'], {
                name: 'idx_courier_work_logs_date',
            });
        }

        if (!tableSet.has('courier_payments')) {
            await queryInterface.createTable('courier_payments', {
                id: {
                    allowNull: false,
                    autoIncrement: true,
                    primaryKey: true,
                    type: Sequelize.INTEGER,
                },
                courier_id: {
                    type: Sequelize.INTEGER,
                    allowNull: false,
                    references: { model: 'couriers', key: 'id' },
                    onUpdate: 'CASCADE',
                    onDelete: 'CASCADE',
                },
                payment_date: {
                    type: Sequelize.DATEONLY,
                    allowNull: false,
                },
                amount: {
                    type: Sequelize.DECIMAL(10, 2),
                    allowNull: false,
                    defaultValue: 0,
                },
                payment_method: {
                    type: Sequelize.STRING(40),
                    allowNull: false,
                    defaultValue: 'Dinheiro',
                },
                notes: {
                    type: Sequelize.STRING(255),
                    allowNull: true,
                    defaultValue: null,
                },
                created_by_name: {
                    type: Sequelize.STRING(100),
                    allowNull: true,
                    defaultValue: null,
                },
                createdAt: {
                    allowNull: false,
                    type: Sequelize.DATE,
                },
                updatedAt: {
                    allowNull: false,
                    type: Sequelize.DATE,
                },
            });

            await queryInterface.addIndex('courier_payments', ['courier_id', 'payment_date'], {
                name: 'idx_courier_payments_courier_date',
            });
        }
    },

    async down(queryInterface) {
        const rawTables = await queryInterface.showAllTables();
        const tableSet = new Set(
            (Array.isArray(rawTables) ? rawTables : []).map((t) =>
                typeof t === 'string' ? t : Object.values(t)[0]
            )
        );
        if (tableSet.has('courier_payments')) {
            await queryInterface.dropTable('courier_payments');
        }
        if (tableSet.has('courier_work_logs')) {
            await queryInterface.dropTable('courier_work_logs');
        }
        if (tableSet.has('couriers')) {
            const courierCols = await queryInterface.describeTable('couriers');
            if (courierCols.daily_rate) {
                await queryInterface.removeColumn('couriers', 'daily_rate');
            }
            if (courierCols.role_title) {
                await queryInterface.removeColumn('couriers', 'role_title');
            }
        }
    },
};
