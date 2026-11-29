'use strict';

const INDEX_SPECS = [
  { table: 'orders', fields: ['status', 'id'], name: 'orders_status_id_idx' },
  { table: 'orders', fields: ['customer_id', 'id'], name: 'orders_customer_id_id_idx' },
  { table: 'menu_items', fields: ['category'], name: 'menu_items_category_idx' },
  { table: 'addresses', fields: ['customer_id', 'id'], name: 'addresses_customer_id_id_idx' },
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  INDEX_SPECS,

  async up(queryInterface) {
    for (const spec of INDEX_SPECS) {
      const existing = await queryInterface.showIndex(spec.table);
      const hasIndex = existing.some((idx) => idx.name === spec.name);
      if (!hasIndex) {
        await queryInterface.addIndex(spec.table, spec.fields, { name: spec.name });
      }
    }
  },

  async down(queryInterface) {
    for (const spec of INDEX_SPECS) {
      const existing = await queryInterface.showIndex(spec.table);
      const hasIndex = existing.some((idx) => idx.name === spec.name);
      if (hasIndex) {
        await queryInterface.removeIndex(spec.table, spec.name);
      }
    }
  },
};
