'use strict';

const { seedDefaultCatalogAndGroups } = require('../cfg/catalogSeedHelper.js');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await seedDefaultCatalogAndGroups(queryInterface);
  },

  async down() {
    // Mantém dados de catálogo intactos no undo de seeders para não quebrar pedidos existentes
  },
};
