'use strict';

const {
  MONTE_SEU_COMBO_EXTRA_UNITS,
  syncMonteSeuComboCatalogUnits,
} = require('../cfg/unitCatalogUpdates.js');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await syncMonteSeuComboCatalogUnits(queryInterface);
  },

  async down(queryInterface) {
    const namesToRemove = MONTE_SEU_COMBO_EXTRA_UNITS.map((item) => item.name);
    if (namesToRemove.length > 0) {
      await queryInterface.bulkDelete('units', { name: namesToRemove }, {});
    }
  },
};
