'use strict';

// Cardápio oficial SHIMA (26 itens): Combos Simples, Combos Classic, Combos Premium, Yakisoba e Temaki
const MENU_ITEMS = [
  // COMBOS SIMPLES
  {
    name: 'Combo Shima Start (20 peças)',
    category: 'Combos Simples',
    ingredients: '5 Maki, 5 Califórnia, 10 Hot Philadelphia',
    price: 45.0,
    description: 'Combo Shima Start com 20 peças: 5 Maki, 5 Califórnia e 10 Hot Philadelphia.',
    quantity: 20,
    stock: 50,
  },
  {
    name: 'Combo Shima Uno (20 peças)',
    category: 'Combos Simples',
    ingredients: '5 Sushi, 5 Maki, 10 Hot Philadelphia',
    price: 48.0,
    description: 'Combo Shima Uno com 20 peças: 5 Sushi, 5 Maki e 10 Hot Philadelphia.',
    quantity: 20,
    stock: 50,
  },
  {
    name: 'Combo Shima Mix (20 peças)',
    category: 'Combos Simples',
    ingredients: '5 Sushi, 5 Joy Cream, 5 Uramaki Skin, 5 Hot',
    price: 52.0,
    description: 'Combo Shima Mix com 20 peças: 5 Sushi, 5 Joy Cream, 5 Uramaki Skin e 5 Hot.',
    quantity: 20,
    stock: 50,
  },
  {
    name: 'Combo Shima Fresh (20 peças)',
    category: 'Combos Simples',
    ingredients: '10 Maki Salmão, 5 Sushi, 5 Joy Cream',
    price: 52.0,
    description: 'Combo Shima Fresh com 20 peças: 10 Maki Salmão, 5 Sushi e 5 Joy Cream.',
    quantity: 20,
    stock: 50,
  },

  // COMBOS CLASSIC
  {
    name: 'Combo Shima Fusion (30 peças)',
    category: 'Combos Classic',
    ingredients: '5 Sashimi Peixe Branco, 5 Sushi Peixe Branco, 5 Maki Salmão, 5 Joy Flambado, 10 Hot Salmão',
    price: 70.0,
    description: 'Combo Shima Fusion com 30 peças: 5 Sashimi Peixe Branco, 5 Sushi Peixe Branco, 5 Maki Salmão, 5 Joy Flambado e 10 Hot Salmão.',
    quantity: 30,
    stock: 40,
  },
  {
    name: 'Combo Shima Classic (30 peças)',
    category: 'Combos Classic',
    ingredients: '5 Sushi Salmão, 5 Joy Salmão, 10 Maki, 10 Hot Philadelphia',
    price: 70.0,
    description: 'Combo Shima Classic com 30 peças: 5 Sushi Salmão, 5 Joy Salmão, 10 Maki e 10 Hot Philadelphia.',
    quantity: 30,
    stock: 40,
  },
  {
    name: 'Combo Shima Crunch (40 peças)',
    category: 'Combos Classic',
    ingredients: '5 Sushi Salmão, 5 Sushi Peixe Branco, 10 Maki Salmão, 10 Uramaki Skin, 10 Hot Skin',
    price: 75.0,
    description: 'Combo Shima Crunch com 40 peças: 5 Sushi Salmão, 5 Sushi Peixe Branco, 10 Maki Salmão, 10 Uramaki Skin e 10 Hot Skin.',
    quantity: 40,
    stock: 40,
  },
  {
    name: 'Combo Shima Black (40 peças)',
    category: 'Combos Classic',
    ingredients: '5 Sashimi Black, 5 Sushi Salmão, 5 Sushi Peixe Branco, 5 Joy Cream Cheese, 10 Maki Salmão, 10 Hot Philadelphia',
    price: 92.0,
    description: 'Combo Shima Black com 40 peças: 5 Sashimi Black, 5 Sushi Salmão, 5 Sushi Peixe Branco, 5 Joy Cream Cheese, 10 Maki Salmão e 10 Hot Philadelphia.',
    quantity: 40,
    stock: 35,
  },

  // COMBOS PREMIUM
  {
    name: 'Combo Shima Hot (30 peças)',
    category: 'Combos Premium',
    ingredients: '10 Hot Gambei Couve Frita, 10 Hot Alho-Poró, 5 Hot Cenoura Frita, 5 Hot Geleia (opcional)',
    price: 82.0,
    description: 'Combo Shima Hot com 30 peças: 10 Hot Gambei Couve Frita, 10 Hot Alho-Poró, 5 Hot Cenoura Frita e 5 Hot Geleia (opcional).',
    quantity: 30,
    stock: 35,
  },
  {
    name: 'Combo Shima Salmão (50 peças)',
    category: 'Combos Premium',
    ingredients: '5 Sashimi Salmão, 5 Sushi Salmão, 5 Joy Salmão, 10 Uramaki Salmão, 10 Maki Salmão, 15 Hot Philadelphia',
    price: 110.0,
    description: 'Combo Shima Salmão com 50 peças: 5 Sashimi Salmão, 5 Sushi Salmão, 5 Joy Salmão, 10 Uramaki Salmão, 10 Maki Salmão e 15 Hot Philadelphia.',
    quantity: 50,
    stock: 30,
  },
  {
    name: 'Combo Shima Família (70 peças)',
    category: 'Combos Premium',
    ingredients: '6 Sashimi, 8 Sushi Salmão, 6 Joy Cream Cheese, 10 Uramaki Skin, 10 Maki Salmão, 10 Maki Peixe Branco, 20 Hot Philadelphia',
    price: 130.0,
    description: 'Combo Shima Família com 70 peças: 6 Sashimi, 8 Sushi Salmão, 6 Joy Cream Cheese, 10 Uramaki Skin, 10 Maki Salmão, 10 Maki Peixe Branco e 20 Hot Philadelphia.',
    quantity: 70,
    stock: 25,
  },
  {
    name: 'Combo Shima Gold (70 peças)',
    category: 'Combos Premium',
    ingredients: '10 Sashimi Salmão, 10 Sushi Salmão, 10 Joy Salmão, 10 Uramaki Skin, 10 Maki Salmão, 10 Maki Peixe Branco, 10 Hot Philadelphia',
    price: 150.0,
    description: 'Combo Shima Gold com 70 peças: 10 Sashimi Salmão, 10 Sushi Salmão, 10 Joy Salmão, 10 Uramaki Skin, 10 Maki Salmão, 10 Maki Peixe Branco e 10 Hot Philadelphia.',
    quantity: 70,
    stock: 25,
  },

  // YAKISOBA — MÉDIO
  {
    name: 'Yakisoba de Frango (Médio)',
    category: 'Yakisoba',
    ingredients: 'Macarrão, frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra)',
    price: 31.0,
    description: 'Macarrão salteado com frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 45,
  },
  {
    name: 'Yakisoba de Carne (Médio)',
    category: 'Yakisoba',
    ingredients: 'Macarrão, carne, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra)',
    price: 33.0,
    description: 'Macarrão salteado com carne, brócolis, couve-flor, repolho, cenoura e molho especial da casa. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 45,
  },
  {
    name: 'Yakisoba Misto (Médio)',
    category: 'Yakisoba',
    ingredients: 'Macarrão, carne, frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra)',
    price: 35.0,
    description: 'Macarrão salteado com carne, frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 45,
  },
  {
    name: 'Yakisoba Médio + 10 Hot Philadelphia',
    category: 'Yakisoba',
    ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura, molho especial da casa (frango, carne ou misto) e 10 Hot Philadelphia (contém molho de ostra)',
    price: 49.0,
    description: 'Macarrão salteado com brócolis, couve-flor, repolho, cenoura e molho especial da casa, no sabor à sua escolha (frango, carne ou misto). Acompanha 10 unidades de Hot Philadelphia. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 40,
  },

  // YAKISOBA — GRANDE
  {
    name: 'Yakisoba de Frango (Grande)',
    category: 'Yakisoba',
    ingredients: 'Macarrão, frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra)',
    price: 41.0,
    description: 'Macarrão salteado com frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 40,
  },
  {
    name: 'Yakisoba de Carne (Grande)',
    category: 'Yakisoba',
    ingredients: 'Macarrão, carne, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra)',
    price: 43.0,
    description: 'Macarrão salteado com carne, brócolis, couve-flor, repolho, cenoura e molho especial da casa. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 40,
  },
  {
    name: 'Yakisoba Misto (Grande)',
    category: 'Yakisoba',
    ingredients: 'Macarrão, carne, frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra)',
    price: 45.0,
    description: 'Macarrão salteado com carne, frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 40,
  },
  {
    name: 'Yakisoba Grande + 10 Hot Philadelphia',
    category: 'Yakisoba',
    ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura, molho especial da casa (frango, carne ou misto) e 10 Hot Philadelphia (contém molho de ostra)',
    price: 61.0,
    description: 'Macarrão salteado com brócolis, couve-flor, repolho, cenoura e molho especial da casa, no sabor à sua escolha (frango, carne ou misto). Acompanha 10 unidades de Hot Philadelphia. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 35,
  },

  // YAKISOBA — FAMÍLIA
  {
    name: 'Yakisoba de Frango (Família)',
    category: 'Yakisoba',
    ingredients: 'Macarrão, frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra)',
    price: 65.0,
    description: 'Macarrão salteado com frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 30,
  },
  {
    name: 'Yakisoba de Carne (Família)',
    category: 'Yakisoba',
    ingredients: 'Macarrão, carne, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra)',
    price: 65.0,
    description: 'Macarrão salteado com carne, brócolis, couve-flor, repolho, cenoura e molho especial da casa. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 30,
  },
  {
    name: 'Yakisoba Misto (Família)',
    category: 'Yakisoba',
    ingredients: 'Macarrão, carne, frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa (contém molho de ostra)',
    price: 65.0,
    description: 'Macarrão salteado com carne, frango, brócolis, couve-flor, repolho, cenoura e molho especial da casa. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 30,
  },
  {
    name: 'Yakisoba Família + 10 Hot Philadelphia',
    category: 'Yakisoba',
    ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura, molho especial da casa (frango, carne ou misto) e 10 Hot Philadelphia (contém molho de ostra)',
    price: 83.0,
    description: 'Macarrão salteado com brócolis, couve-flor, repolho, cenoura e molho especial da casa, no sabor à sua escolha (frango, carne ou misto). Acompanha 10 unidades de Hot Philadelphia. Alérgicos: contém molho de ostra.',
    quantity: 1,
    stock: 25,
  },

  // TEMAKI
  {
    name: 'Temaki Hot',
    category: 'Temaki',
    ingredients: 'Alga nori, arroz japonês, salmão, cream cheese, cebolinha e empanamento crocante frito',
    price: 47.0,
    description: 'Temaki empanado e frito recheado com salmão, cream cheese e cebolinha.',
    quantity: 1,
    stock: 50,
  },
  {
    name: 'Temaki Salmão Cru',
    category: 'Temaki',
    ingredients: 'Alga nori, arroz japonês, salmão fresco em cubos e cebolinha',
    price: 42.0,
    description: 'Temaki tradicional com alga nori crocante, arroz japonês, salmão fresco em cubos e cebolinha.',
    quantity: 1,
    stock: 50,
  },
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
            updatedAt: now,
          },
          { id: existingId }
        );
      } else {
        toInsert.push({
          ...item,
          createdAt: now,
          updatedAt: now,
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
  },
};
