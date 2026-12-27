'use strict';

const { syncMonteSeuComboCatalogUnits } = require('../cfg/unitCatalogUpdates.js');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await syncMonteSeuComboCatalogUnits(queryInterface);
  },

  async down() {
    // Mantém peças de catálogo intactas no undo de seeders para não impactar pedidos existentes
  },
};
