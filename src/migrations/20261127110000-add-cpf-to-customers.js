'use strict';

// Gera um CPF válido determinístico a partir do ID para preencher registros pré-existentes na migração
function buildDeterministicCpf(seedId) {
  const baseDigits = String(100000000 + Number(seedId)).slice(-9).split('').map(Number);

  let sum1 = 0;
  for (let i = 0; i < 9; i++) {
    sum1 += baseDigits[i] * (10 - i);
  }
  let d1 = (sum1 * 10) % 11;
  if (d1 === 10) d1 = 0;

  const tenDigits = [...baseDigits, d1];
  let sum2 = 0;
  for (let i = 0; i < 10; i++) {
    sum2 += tenDigits[i] * (11 - i);
  }
  let d2 = (sum2 * 10) % 11;
  if (d2 === 10) d2 = 0;

  return `${baseDigits.join('')}${d1}${d2}`;
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('customers');

    if (!tableDesc.cpf) {
      await queryInterface.addColumn('customers', 'cpf', {
        type: Sequelize.STRING(14),
        allowNull: true,
      });
    }

    // Garante que todos os registros existentes recebam um CPF válido único antes de aplicar NOT NULL + UNIQUE
    const [rows] = await queryInterface.sequelize.query(
      'SELECT id, cpf FROM customers ORDER BY id ASC'
    );
    for (const row of rows) {
      if (!row.cpf) {
        const generatedCpf = buildDeterministicCpf(row.id);
        await queryInterface.sequelize.query(
          'UPDATE customers SET cpf = ? WHERE id = ?',
          { replacements: [generatedCpf, row.id] }
        );
      }
    }

    await queryInterface.changeColumn('customers', 'cpf', {
      type: Sequelize.STRING(14),
      allowNull: false,
    });

    // Mantém address anulável no customers para compatibilidade com cadastros ligados à tabela addresses
    await queryInterface.changeColumn('customers', 'address', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    const indexes = await queryInterface.showIndex('customers');
    const hasCpfUnique = indexes.some(
      (idx) => idx.name === 'customers_cpf_unique' || (idx.unique && idx.fields?.some((f) => f.attribute === 'cpf'))
    );
    if (!hasCpfUnique) {
      await queryInterface.addIndex('customers', ['cpf'], {
        unique: true,
        name: 'customers_cpf_unique',
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const indexes = await queryInterface.showIndex('customers');
    const hasCpfUnique = indexes.some((idx) => idx.name === 'customers_cpf_unique');
    if (hasCpfUnique) {
      await queryInterface.removeIndex('customers', 'customers_cpf_unique');
    }

    const tableDesc = await queryInterface.describeTable('customers');
    if (tableDesc.cpf) {
      await queryInterface.removeColumn('customers', 'cpf');
    }

    await queryInterface.changeColumn('customers', 'address', {
      type: Sequelize.STRING,
      allowNull: false,
    });
  },
};
