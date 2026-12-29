'use strict';

const { CATALOG_OPTION_TYPES } = require('../cfg/addonCatalog.js');
const { ALLOWED_CUSTOMIZATION_TYPES } = require('../cfg/customizationRules.js');
const {
    DEFAULT_BIG_HOT_MENU_ITEM,
    syncBigHotAndJellies,
} = require('../cfg/bigHotCatalogUpdates.js');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        if (typeof queryInterface.changeColumn === 'function') {
            await queryInterface.changeColumn('catalog_options', 'type', {
                type: Sequelize.ENUM(...CATALOG_OPTION_TYPES),
                allowNull: false,
            });

            await queryInterface.changeColumn('order_item_customizations', 'customization_type', {
                type: Sequelize.ENUM(...ALLOWED_CUSTOMIZATION_TYPES),
                allowNull: false,
            });
        }

        await syncBigHotAndJellies(queryInterface, { allowEmptyMenuTable: false });
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.sequelize
            .query("DELETE FROM order_item_customizations WHERE customization_type = 'big_hot_jelly'")
            .catch(() => {});

        await queryInterface.sequelize
            .query("DELETE FROM catalog_options WHERE type = 'big_hot_jelly'")
            .catch(() => {});

        const [removableRows] = await queryInterface.sequelize
            .query(
                `SELECT m.id
                 FROM menu_items m
                 LEFT JOIN orders o ON o.order_items_id = m.id
                 LEFT JOIN order_items oi ON oi.menu_item_id = m.id
                 WHERE m.name = :name
                   AND o.id IS NULL
                   AND oi.id IS NULL`,
                { replacements: { name: DEFAULT_BIG_HOT_MENU_ITEM.name } }
            )
            .catch(() => [[]]);

        const removableIds = (removableRows || []).map((row) => row.id);
        if (removableIds.length > 0 && typeof queryInterface.bulkDelete === 'function') {
            await queryInterface.bulkDelete('menu_items', { id: removableIds }, {}).catch(() => {});
        }

        if (typeof queryInterface.changeColumn === 'function') {
            await queryInterface
                .changeColumn('order_item_customizations', 'customization_type', {
                    type: Sequelize.ENUM(
                        'swap',
                        'remove',
                        'paid_group_topping',
                        'extra_piece',
                        'yakisoba_flavor',
                        'yakisoba_remove_veg'
                    ),
                    allowNull: false,
                })
                .catch(() => {});

            await queryInterface
                .changeColumn('catalog_options', 'type', {
                    type: Sequelize.ENUM(
                        'piece_complement',
                        'standalone_addon',
                        'yakisoba_vegetable',
                        'yakisoba_protein'
                    ),
                    allowNull: false,
                })
                .catch(() => {});
        }
    },
};
