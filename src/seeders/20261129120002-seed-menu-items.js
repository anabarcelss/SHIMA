'use strict';

// Cardápio oficial SHIMA (46 itens): Combos Simples, Combos Classic, Combos Premium, Yakisoba, Promoções, Temaki, Entradas e Bebidas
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
    category: 'Promoções',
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
    category: 'Promoções',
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
    category: 'Promoções',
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

  // ENTRADAS
  {
    name: 'Bolinhas de Salmão (10 unidades)',
    category: 'Entradas',
    ingredients: 'Salmão, cream cheese, cebolinha e empanamento crocante frito',
    price: 33.0,
    description: 'Porção com 10 bolinhas de salmão empanadas e fritas, recheadas com salmão, cream cheese e cebolinha.',
    quantity: 10,
    stock: 50,
  },

  // BEBIDAS
  {
    name: 'Coca-Cola 1,5L',
    category: 'Bebidas',
    ingredients: 'Refrigerante sabor cola (garrafa 1,5L)',
    price: 12.0,
    description: 'Refrigerante Coca-Cola original gelado, garrafa 1,5L.',
    quantity: 1,
    stock: 60,
  },
  {
    name: 'Coca-Cola Zero 1,5L',
    category: 'Bebidas',
    ingredients: 'Refrigerante sabor cola sem açúcar (garrafa 1,5L)',
    price: 12.0,
    description: 'Refrigerante Coca-Cola Zero Açúcar gelado, garrafa 1,5L.',
    quantity: 1,
    stock: 60,
  },
  {
    name: 'Coca-Cola Lata (350ml)',
    category: 'Bebidas',
    ingredients: 'Refrigerante sabor cola (lata 350ml)',
    price: 7.0,
    description: 'Refrigerante Coca-Cola original gelado, lata 350ml.',
    quantity: 1,
    stock: 100,
  },
  {
    name: 'Coca-Cola Zero Lata (350ml)',
    category: 'Bebidas',
    ingredients: 'Refrigerante sabor cola sem açúcar (lata 350ml)',
    price: 7.0,
    description: 'Refrigerante Coca-Cola Zero Açúcar gelado, lata 350ml.',
    quantity: 1,
    stock: 100,
  },
  {
    name: 'Guaraná 1,5L',
    category: 'Bebidas',
    ingredients: 'Refrigerante sabor guaraná (garrafa 1,5L)',
    price: 12.0,
    description: 'Refrigerante Guaraná Antarctica gelado, garrafa 1,5L.',
    quantity: 1,
    stock: 60,
  },
  {
    name: 'Guaraná Lata (350ml)',
    category: 'Bebidas',
    ingredients: 'Refrigerante sabor guaraná (lata 350ml)',
    price: 7.0,
    description: 'Refrigerante Guaraná Antarctica gelado, lata 350ml.',
    quantity: 1,
    stock: 100,
  },
  {
    name: 'Fanta Uva Lata (350ml)',
    category: 'Bebidas',
    ingredients: 'Refrigerante sabor uva (lata 350ml)',
    price: 7.0,
    description: 'Refrigerante Fanta Uva gelado, lata 350ml.',
    quantity: 1,
    stock: 80,
  },
  {
    name: 'Fanta Laranja Lata (350ml)',
    category: 'Bebidas',
    ingredients: 'Refrigerante sabor laranja (lata 350ml)',
    price: 7.0,
    description: 'Refrigerante Fanta Laranja gelado, lata 350ml.',
    quantity: 1,
    stock: 80,
  },
  {
    name: 'Sprite Lata (350ml)',
    category: 'Bebidas',
    ingredients: 'Refrigerante sabor limão (lata 350ml)',
    price: 7.0,
    description: 'Refrigerante Sprite sabor limão gelado, lata 350ml.',
    quantity: 1,
    stock: 80,
  },
  {
    name: 'Água com Gás',
    category: 'Bebidas',
    ingredients: 'Água mineral gaseificada',
    price: 4.0,
    description: 'Água mineral com gás gelada.',
    quantity: 1,
    stock: 100,
  },
  {
    name: 'Água sem Gás',
    category: 'Bebidas',
    ingredients: 'Água mineral natural sem gás',
    price: 3.0,
    description: 'Água mineral sem gás gelada.',
    quantity: 1,
    stock: 100,
  },
  {
    name: 'H2OH! Limão 500ml',
    category: 'Bebidas',
    ingredients: 'Bebida levemente gaseificada sabor limão com suco natural de limão (garrafa 500ml)',
    price: 10.0,
    description: 'H2OH! sabor limão levemente gaseificada e gelada, garrafa 500ml.',
    quantity: 1,
    stock: 80,
  },
  {
    name: 'H2OH! Limoneto 500ml',
    category: 'Bebidas',
    ingredients: 'Bebida levemente gaseificada sabor limoneto com suco de limão (garrafa 500ml)',
    price: 10.0,
    description: 'H2OH! sabor limoneto levemente gaseificada e gelada, garrafa 500ml.',
    quantity: 1,
    stock: 80,
  },
  {
    name: 'Suco de Laranja Natural 300ml',
    category: 'Bebidas',
    ingredients: 'Suco natural de laranja espremido na hora (copo 300ml)',
    price: 8.0,
    description: 'Suco de laranja 100% natural preparado na hora, 300ml.',
    quantity: 1,
    stock: 50,
  },
  {
    name: 'Suco de Laranja Natural 500ml',
    category: 'Bebidas',
    ingredients: 'Suco natural de laranja espremido na hora (copo 500ml)',
    price: 12.0,
    description: 'Suco de laranja 100% natural preparado na hora, 500ml.',
    quantity: 1,
    stock: 50,
  },

  // PROMOÇÕES DIÁRIAS
  {
    name: 'Combo Diário de 40 Peças 1',
    category: 'Promoções',
    ingredients: '5 Sushi Salmão, 5 Sushi Kani, 10 Maki Salmão, 10 Uramaki Skin, 10 Hot Salmão',
    price: 76.0,
    description: 'Combo Diário de 40 Peças 1: 5 Sushi Salmão, 5 Sushi Kani, 10 Maki Salmão, 10 Uramaki Skin e 10 Hot Salmão.',
    quantity: 40,
    stock: 50,
  },
  {
    name: 'Combo Diário de 40 Peças 2',
    category: 'Promoções',
    ingredients: '10 Uramaki Califórnia, 10 Maki Salmão, 10 Hot Skin, 10 Hot Salmão',
    price: 76.0,
    description: 'Combo Diário de 40 Peças 2: 10 Uramaki Califórnia, 10 Maki Salmão, 10 Hot Skin e 10 Hot Salmão.',
    quantity: 40,
    stock: 50,
  },
  {
    name: 'Combo Diário de Hots (40 peças)',
    category: 'Promoções',
    ingredients: '40 Hot Philadelphia',
    price: 74.0,
    description: 'Combo Diário de Hots com 40 peças de Hot Philadelphia.',
    quantity: 40,
    stock: 50,
  },
  {
    name: 'Combo Diário de Hots Pequeno (20 peças)',
    category: 'Promoções',
    ingredients: '20 Hot Philadelphia',
    price: 45.0,
    description: 'Combo Diário de Hots Pequeno com 20 peças de Hot Philadelphia.',
    quantity: 20,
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
