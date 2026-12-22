'use strict';

module.exports = {
    async up(queryInterface, Sequelize) {
        const table = await queryInterface.describeTable('orders');
        if (!table.scheduled_for) {
            await queryInterface.addColumn('orders', 'scheduled_for', {
                type: Sequelize.DATE,
                allowNull: true,
                defaultValue: null,
                after: 'is_preorder',
            });
        }

        const indexes = await queryInterface.showIndex('orders');
        const hasIndex = Array.isArray(indexes) && indexes.some((idx) => idx.name === 'idx_orders_preorder_scheduled_for');
        if (!hasIndex) {
            await queryInterface.addIndex('orders', ['is_preorder', 'scheduled_for'], {
                name: 'idx_orders_preorder_scheduled_for',
            });
        }
    },

    async down(queryInterface) {
        const indexes = await queryInterface.showIndex('orders');
        const hasIndex = Array.isArray(indexes) && indexes.some((idx) => idx.name === 'idx_orders_preorder_scheduled_for');
        if (hasIndex) {
            await queryInterface.removeIndex('orders', 'idx_orders_preorder_scheduled_for');
        }

        const table = await queryInterface.describeTable('orders');
        if (table.scheduled_for) {
            await queryInterface.removeColumn('orders', 'scheduled_for');
        }
    },
};
