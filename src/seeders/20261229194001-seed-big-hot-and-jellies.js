'use strict';

const { syncBigHotAndJellies } = require('../cfg/bigHotCatalogUpdates.js');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface) {
        await syncBigHotAndJellies(queryInterface, { allowEmptyMenuTable: true });
    },

    async down() {
        // Mantém Big Hot e geleias intactos no undo de seeders para não impactar pedidos existentes
    },
};
