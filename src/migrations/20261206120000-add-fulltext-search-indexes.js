'use strict';

module.exports = {
  async up(queryInterface) {
    const [customerIndexes] = await queryInterface.sequelize.query(
      "SHOW INDEX FROM customers WHERE Key_name = 'ft_customers_name'"
    );
    if (!Array.isArray(customerIndexes) || customerIndexes.length === 0) {
      await queryInterface.sequelize.query(
        'ALTER TABLE customers ADD FULLTEXT INDEX ft_customers_name (name)'
      );
    }

    const [menuIndexes] = await queryInterface.sequelize.query(
      "SHOW INDEX FROM menu_items WHERE Key_name = 'ft_menu_items_search'"
    );
    if (!Array.isArray(menuIndexes) || menuIndexes.length === 0) {
      await queryInterface.sequelize.query(
        'ALTER TABLE menu_items ADD FULLTEXT INDEX ft_menu_items_search (name, category, ingredients)'
      );
    }
  },

  async down(queryInterface) {
    const [customerIndexes] = await queryInterface.sequelize.query(
      "SHOW INDEX FROM customers WHERE Key_name = 'ft_customers_name'"
    );
    if (Array.isArray(customerIndexes) && customerIndexes.length > 0) {
      await queryInterface.sequelize.query(
        'ALTER TABLE customers DROP INDEX ft_customers_name'
      );
    }

    const [menuIndexes] = await queryInterface.sequelize.query(
      "SHOW INDEX FROM menu_items WHERE Key_name = 'ft_menu_items_search'"
    );
    if (Array.isArray(menuIndexes) && menuIndexes.length > 0) {
      await queryInterface.sequelize.query(
        'ALTER TABLE menu_items DROP INDEX ft_menu_items_search'
      );
    }
  },
};
