'use strict';

// Normaliza telefone brasileiro removendo máscara, DDI 55 e zero à esquerda do DDD
function normalizePhoneDigits(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if ((digits.length === 13 || digits.length === 14) && digits.startsWith('550')) {
    digits = digits.slice(3);
  } else if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    digits = digits.slice(2);
  }
  if (digits.length > 10 && digits.startsWith('0')) {
    digits = digits.replace(/^0+/, '');
  }
  return digits;
}

// Gera telefone fallback determinístico caso exista registro vazio ou duplicado antes da criação do índice UNIQUE
function buildFallbackPhone(seedId, usedPhones) {
  let offset = Number(seedId) || 1;
  while (true) {
    const candidate = String(27900000000 + offset).slice(-11);
    if (!usedPhones.has(candidate)) {
      return candidate;
    }
    offset += 1;
  }
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const [rows] = await queryInterface.sequelize.query(
      'SELECT id, phone FROM customers ORDER BY id ASC'
    );

    const usedPhones = new Set();
    for (const row of rows) {
      let normalized = normalizePhoneDigits(row.phone);
      const isValidLen = normalized.length === 10 || normalized.length === 11;
      if (!isValidLen || usedPhones.has(normalized)) {
        normalized = buildFallbackPhone(row.id, usedPhones);
      }
      usedPhones.add(normalized);

      if (normalized !== row.phone) {
        await queryInterface.sequelize.query(
          'UPDATE customers SET phone = ? WHERE id = ?',
          { replacements: [normalized, row.id] }
        );
      }
    }

    await queryInterface.changeColumn('customers', 'phone', {
      type: Sequelize.STRING(20),
      allowNull: false,
    });

    const indexes = await queryInterface.showIndex('customers');
    const hasPhoneUnique = indexes.some(
      (idx) =>
        idx.name === 'customers_phone_unique' ||
        (idx.unique && idx.fields?.some((f) => f.attribute === 'phone'))
    );
    if (!hasPhoneUnique) {
      await queryInterface.addIndex('customers', ['phone'], {
        unique: true,
        name: 'customers_phone_unique',
      });
    }
  },

  async down(queryInterface) {
    const indexes = await queryInterface.showIndex('customers');
    const hasPhoneUnique = indexes.some((idx) => idx.name === 'customers_phone_unique');
    if (hasPhoneUnique) {
      await queryInterface.removeIndex('customers', 'customers_phone_unique');
    }
  },
};
