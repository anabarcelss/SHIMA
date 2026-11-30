'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const [existingCountRows] = await queryInterface.sequelize.query(
      'SELECT COUNT(*) AS total FROM orders'
    );
    if (Number(existingCountRows[0]?.total || 0) > 0) {
      return;
    }

    await queryInterface.sequelize.query('ALTER TABLE orders AUTO_INCREMENT = 1');

    const [customers] = await queryInterface.sequelize.query(
      'SELECT id, name FROM customers ORDER BY id ASC'
    );
    if (!customers || customers.length === 0) {
      throw new Error('Nenhum cliente encontrado. Execute o seeder de customers antes de orders.');
    }

    const [menuItems] = await queryInterface.sequelize.query(
      'SELECT id, name, price FROM menu_items ORDER BY id ASC'
    );
    if (!menuItems || menuItems.length === 0) {
      throw new Error('Nenhum item do cardápio encontrado. Execute o seeder de menu_items antes de orders.');
    }

    const paymentMethods = [
      'Pix',
      'Cartão Crédito',
      'Cartão Débito',
      'Cartão Crédito e Débito',
      'Voucher',
      'Dinheiro',
    ];

    // Gera pedidos cobrindo todos os itens do cardápio (combos, yakisobas, temakis, entradas e bebidas)
    const totalOrders = Math.max(menuItems.length, customers.length * 2);
    const baseDate = new Date();
    const orders = [];

    for (let i = 0; i < totalOrders; i++) {
      const customer = customers[i % customers.length];
      const menuItem = menuItems[i % menuItems.length];
      const qty = i % 5 === 0 ? 2 : 1;

      const daysAgo = totalOrders - 1 - i;
      const orderDate = new Date(baseDate.getTime() - daysAgo * 6 * 60 * 60 * 1000);

      let status = 'Entregue';
      if (i >= totalOrders - 5) {
        status = 'Em preparo';
      } else if (i >= totalOrders - 10) {
        status = 'Saiu para entrega';
      }

      orders.push({
        customer_id: customer.id,
        order_date: orderDate,
        order_items_id: menuItem.id,
        total_amount: Number((Number(menuItem.price) * qty).toFixed(2)),
        status,
        payment_method: paymentMethods[i % paymentMethods.length],
        createdAt: orderDate,
        updatedAt: orderDate,
      });
    }

    await queryInterface.bulkInsert('orders', orders, {});

    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]));
    if (tableNames.includes('order_items')) {
      await queryInterface.sequelize.query(`
        INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price, subtotal, createdAt, updatedAt)
        SELECT
          o.id,
          o.order_items_id,
          GREATEST(1, COALESCE(ROUND(o.total_amount / NULLIF(m.price, 0)), 1)),
          ROUND(m.price, 2),
          ROUND(o.total_amount, 2),
          o.createdAt,
          o.updatedAt
        FROM orders o
        INNER JOIN menu_items m ON m.id = o.order_items_id
        LEFT JOIN order_items oi ON oi.order_id = o.id
        WHERE o.order_items_id IS NOT NULL AND oi.id IS NULL
      `);
    }
  },

  async down(queryInterface) {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]));
    if (tableNames.includes('order_items')) {
      await queryInterface.bulkDelete('order_items', null, {});
    }
    await queryInterface.bulkDelete('orders', null, {});
  },
};
