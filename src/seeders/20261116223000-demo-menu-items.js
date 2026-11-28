'use strict';

// Cardápio oficial SHIMA (#01 a #12): Combos Simples, Combos Classic e Combo Premium
const MENU_ITEMS = [
  // COMBOS SIMPLES 20 PEÇAS
  {
    name: '#01 Combo Simples (20 peças)',
    category: 'Combos Simples',
    ingredients: '5 Maki, 5 Califórnia, 10 Hot Philadelphia',
    price: 45.00,
    description: 'Combo Simples #01 com 20 peças: 5 Maki, 5 Califórnia e 10 Hot Philadelphia.',
    quantity: 20,
    stock: 50
  },
  {
    name: '#02 Combo Simples (20 peças)',
    category: 'Combos Simples',
    ingredients: '5 Sushi, 5 Maki, 10 Hot Philadelphia',
    price: 48.00,
    description: 'Combo Simples #02 com 20 peças: 5 Sushi, 5 Maki e 10 Hot Philadelphia.',
    quantity: 20,
    stock: 50
  },
  {
    name: '#03 Combo Simples (20 peças)',
    category: 'Combos Simples',
    ingredients: '5 Sushi, 5 Joy Cream, 5 Uramaki Skin, 5 Hot',
    price: 52.00,
    description: 'Combo Simples #03 com 20 peças: 5 Sushi, 5 Joy Cream, 5 Uramaki Skin e 5 Hot.',
    quantity: 20,
    stock: 50
  },
  {
    name: '#04 Combo Simples (20 peças)',
    category: 'Combos Simples',
    ingredients: '10 Maki Salmão, 5 Sushi, 5 Joy Cream',
    price: 52.00,
    description: 'Combo Simples #04 com 20 peças: 10 Maki Salmão, 5 Sushi e 5 Joy Cream.',
    quantity: 20,
    stock: 50
  },

  // COMBOS CLASSIC
  {
    name: '#05 Combo Classic (30 peças)',
    category: 'Combos Classic',
    ingredients: '5 Sashimi Peixe Branco, 5 Sushi Peixe Branco, 5 Maki Salmão, 5 Joy Flambado, 10 Hot Salmão',
    price: 70.00,
    description: 'Combo Classic #05 com 30 peças: 5 Sashimi Peixe Branco, 5 Sushi Peixe Branco, 5 Maki Salmão, 5 Joy Flambado e 10 Hot Salmão.',
    quantity: 30,
    stock: 40
  },
  {
    name: '#06 Combo Classic (30 peças)',
    category: 'Combos Classic',
    ingredients: '5 Sushi Salmão, 5 Joy Salmão, 10 Maki, 10 Hot Philadelphia',
    price: 70.00,
    description: 'Combo Classic #06 com 30 peças: 5 Sushi Salmão, 5 Joy Salmão, 10 Maki e 10 Hot Philadelphia.',
    quantity: 30,
    stock: 40
  },
  {
    name: '#07 Combo Classic (40 peças)',
    category: 'Combos Classic',
    ingredients: '5 Sushi Salmão, 5 Sushi Peixe Branco, 10 Maki Salmão, 10 Uramaki Skin, 10 Hot Skin',
    price: 75.00,
    description: 'Combo Classic #07 com 40 peças: 5 Sushi Salmão, 5 Sushi Peixe Branco, 10 Maki Salmão, 10 Uramaki Skin e 10 Hot Skin.',
    quantity: 40,
    stock: 40
  },
  {
    name: '#08 Combo Classic (40 peças)',
    category: 'Combos Classic',
    ingredients: '5 Sashimi Black, 5 Sushi Salmão, 5 Sushi Peixe Branco, 5 Joy Cream Cheese, 10 Maki Salmão, 10 Hot Philadelphia',
    price: 92.00,
    description: 'Combo Classic #08 com 40 peças: 5 Sashimi Black, 5 Sushi Salmão, 5 Sushi Peixe Branco, 5 Joy Cream Cheese, 10 Maki Salmão e 10 Hot Philadelphia.',
    quantity: 40,
    stock: 35
  },

  // COMBO PREMIUM
  {
    name: '#09 Hot Especial (30 peças)',
    category: 'Combo Premium',
    ingredients: '10 Hot Gambei couve frita, 10 Hot Alho-Poró, 5 Hot Cenoura Frita, 5 Hot Geleia opcional',
    price: 82.00,
    description: 'Combo Premium #09 30 Hot Especial: 10 Hot Gambei couve frita, 10 Hot Alho-Poró, 5 Hot Cenoura Frita e 5 Hot Geleia opcional.',
    quantity: 30,
    stock: 35
  },
  {
    name: '#10 Premium Salmão (50 peças)',
    category: 'Combo Premium',
    ingredients: '5 Sashimi Salmão, 5 Sushi Salmão, 5 Joy Salmão, 10 Uramaki Salmão, 10 Maki Salmão, 15 Hot Philadelphia',
    price: 110.00,
    description: 'Combo Premium #10 Salmão com 50 peças: 5 Sashimi Salmão, 5 Sushi Salmão, 5 Joy Salmão, 10 Uramaki Salmão, 10 Maki Salmão e 15 Hot Philadelphia.',
    quantity: 50,
    stock: 30
  },
  {
    name: '#11 Especial Família (70 peças)',
    category: 'Combo Premium',
    ingredients: '6 Sashimi, 8 Sushi Salmão, 6 Joy Cream Cheese, 10 Uramaki Skin, 10 Maki Salmão, 10 Maki Peixe Branco, 20 Hot Philadelphia',
    price: 130.00,
    description: 'Combo Premium #11 Especial Família com 70 peças: 6 Sashimi, 8 Sushi Salmão, 6 Joy Cream Cheese, 10 Uramaki Skin, 10 Maki Salmão, 10 Maki Peixe Branco e 20 Hot Philadelphia.',
    quantity: 70,
    stock: 25
  },
  {
    name: '#12 Combo Premium SHIMA (60 peças)',
    category: 'Combo Premium',
    ingredients: '10 Sashimi Salmão, 10 Sushi Salmão, 10 Joy Salmão, 10 Uramaki Skin, 10 Maki Salmão, 10 Maki Peixe Branco, 10 Hot Philadelphia',
    price: 150.00,
    description: 'Combo Premium SHIMA #12 (60 peças): 10 Sashimi Salmão, 10 Sushi Salmão, 10 Joy Salmão, 10 Uramaki Skin, 10 Maki Salmão, 10 Maki Peixe Branco e 10 Hot Philadelphia.',
    quantity: 60,
    stock: 25
  }
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  MENU_ITEMS,

  async up(queryInterface) {
    const now = new Date();
    const [existingRows] = await queryInterface.sequelize.query(
      'SELECT id, name FROM menu_items'
    );

    // Garante IDs sequenciais a partir de 1 quando a tabela estiver vazia
    if (existingRows.length === 0) {
      await queryInterface.sequelize.query('ALTER TABLE menu_items AUTO_INCREMENT = 1');
    }

    const existingByName = new Map(existingRows.map((row) => [row.name, row.id]));
    const toInsert = [];

    for (const item of MENU_ITEMS) {
      const existingId = existingByName.get(item.name);
      if (existingId !== undefined) {
        await queryInterface.bulkUpdate(
          'menu_items',
          {
            category: item.category,
            ingredients: item.ingredients,
            price: item.price,
            description: item.description,
            quantity: item.quantity,
            stock: item.stock,
            updatedAt: now
          },
          { id: existingId }
        );
      } else {
        toInsert.push({
          ...item,
          createdAt: now,
          updatedAt: now
        });
      }
    }

    if (toInsert.length > 0) {
      await queryInterface.bulkInsert('menu_items', toInsert, {});
    }
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete(
      'menu_items',
      { name: MENU_ITEMS.map((item) => item.name) },
      {}
    );
  }
};
