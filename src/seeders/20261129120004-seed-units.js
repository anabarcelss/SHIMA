'use strict';

// Peças unitárias base para seleção individual e seção "Monte seu Combo" (31 itens base preservando IDs 1..3 e 5..32; complementadas por Doritos e Flambados/Camarão totalizando 39 peças em 7 categorias)
const UNIT_ITEMS = [
  { id: 1, category: 'Sushi', name: 'Sushi Salmão', price: 3.0 },
  { id: 2, category: 'Sushi', name: 'Sushi Peixe Branco', price: 3.0 },
  { id: 3, category: 'Sushi', name: 'Sushi Kani', price: 3.0 },

  { id: 5, category: 'Joy', name: 'Joy Cream Cheese', price: 4.2 },
  { id: 6, category: 'Joy', name: 'Joy Salmão', price: 4.2 },
  { id: 7, category: 'Joy', name: 'Joy Geleia de Morango', price: 4.2 },
  { id: 8, category: 'Joy', name: 'Joy Geleia de Pimenta', price: 4.2 },
  { id: 9, category: 'Joy', name: 'Joy Cream Cheese Flambado', price: 4.2 },
  { id: 10, category: 'Joy', name: 'Joy Gambei', price: 4.2 },
  { id: 11, category: 'Joy', name: 'Joy Alho-Poró', price: 4.2 },
  { id: 12, category: 'Joy', name: 'Joy Cenoura Frita', price: 4.2 },
  { id: 13, category: 'Joy', name: 'Joy Flambado com Açúcar Mascavo', price: 4.2 },

  { id: 14, category: 'Maki', name: 'Maki Salmão', price: 3.0 },
  { id: 15, category: 'Maki', name: 'Maki Skin', price: 3.0 },
  { id: 16, category: 'Maki', name: 'Maki Peixe Branco', price: 3.0 },
  { id: 17, category: 'Maki', name: 'Maki Kani', price: 3.0 },

  { id: 18, category: 'Uramaki', name: 'Uramaki Salmão', price: 3.0 },
  { id: 19, category: 'Uramaki', name: 'Uramaki Skin', price: 3.0 },
  { id: 20, category: 'Uramaki', name: 'Uramaki Peixe Branco', price: 3.0 },
  { id: 21, category: 'Uramaki', name: 'Uramaki Kani', price: 3.0 },

  { id: 22, category: 'Sashimi', name: 'Sashimi Peixe Branco', price: 4.2 },
  { id: 23, category: 'Sashimi', name: 'Sashimi Salmão', price: 4.2 },
  { id: 24, category: 'Sashimi', name: 'Sashimi Salmão Black', price: 4.2 },

  { id: 25, category: 'Hot', name: 'Hot Salmão', price: 3.1 },
  { id: 26, category: 'Hot', name: 'Hot Skin', price: 3.1 },
  { id: 27, category: 'Hot', name: 'Hot Peixe Branco', price: 3.1 },

  { id: 28, category: 'Hot Especial', name: 'Hot Salmão Alho-Poró', price: 4.1 },
  { id: 29, category: 'Hot Especial', name: 'Hot Salmão Cenoura Frita', price: 4.1 },
  { id: 30, category: 'Hot Especial', name: 'Hot Salmão Gambei', price: 4.1 },
  { id: 31, category: 'Hot Especial', name: 'Hot Salmão Geleia de Morango', price: 4.1 },
  { id: 32, category: 'Hot Especial', name: 'Hot Salmão Geleia de Pimenta', price: 4.1 },
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  UNIT_ITEMS,

  async up(queryInterface) {
    const now = new Date();
    const [existingRows] = await queryInterface.sequelize.query('SELECT id, name FROM units');

    if (existingRows.length === 0) {
      await queryInterface.sequelize.query('ALTER TABLE units AUTO_INCREMENT = 1');
    }

    const existingIds = new Set(existingRows.map((row) => Number(row.id)));
    const toInsert = [];

    for (const item of UNIT_ITEMS) {
      if (existingIds.has(item.id)) {
        await queryInterface.bulkUpdate(
          'units',
          {
            category: item.category,
            name: item.name,
            price: item.price,
            updatedAt: now,
          },
          { id: item.id }
        );
      } else {
        toInsert.push({
          id: item.id,
          category: item.category,
          name: item.name,
          price: item.price,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    if (toInsert.length > 0) {
      await queryInterface.bulkInsert('units', toInsert, {});
    }
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete(
      'units',
      { id: UNIT_ITEMS.map((item) => item.id) },
      {}
    );
  },
};
