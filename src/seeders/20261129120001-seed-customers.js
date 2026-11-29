'use strict';

require('dotenv/config');
const crypto = require('crypto');
const { EncryptPassword } = require('../cfg/bcryptHash.js');
const { formatAddressSummary } = require('../middlewares/inputValidator.js');

const CUSTOMERS = [
  {
    name: 'Lucas Silva',
    email: 'lucas.silva@email.com',
    cpf: '10000000108',
    phone: '11987654321',
    role: 'user',
    structuredAddress: {
      CEP: '01001000',
      estado: 'SP',
      rua: 'Rua das Flores',
      numero_casa: '120',
      bairro: 'Centro',
      cidade: 'São Paulo',
      referencia: 'Próximo à praça central',
    },
  },
  {
    name: 'Mariana Oliveira',
    email: 'mariana.oliveira@email.com',
    cpf: '10000000280',
    phone: '11991234567',
    role: 'user',
    structuredAddress: {
      CEP: '01310200',
      estado: 'SP',
      rua: 'Avenida Paulista',
      numero_casa: '1500',
      bairro: 'Bela Vista',
      cidade: 'São Paulo',
      referencia: 'Apto 402',
    },
  },
  {
    name: 'Gabriel Santos',
    email: 'gabriel.santos@email.com',
    cpf: '10000000361',
    phone: '21988776655',
    role: 'user',
    structuredAddress: {
      CEP: '22050002',
      estado: 'RJ',
      rua: 'Rua Sete de Setembro',
      numero_casa: '45',
      bairro: 'Copacabana',
      cidade: 'Rio de Janeiro',
      referencia: null,
    },
  },
  {
    name: 'Beatriz Souza',
    email: 'beatriz.souza@email.com',
    cpf: '10000000442',
    phone: '11976543210',
    role: 'user',
    structuredAddress: {
      CEP: '05422001',
      estado: 'SP',
      rua: 'Alameda dos Pinheiros',
      numero_casa: '890',
      bairro: 'Pinheiros',
      cidade: 'São Paulo',
      referencia: 'Portão cinza',
    },
  },
  {
    name: 'Rafael Rodrigues',
    email: 'rafael.rodrigues@email.com',
    cpf: '10000000523',
    phone: '31984561230',
    role: 'user',
    structuredAddress: {
      CEP: '30140072',
      estado: 'MG',
      rua: 'Avenida Brasil',
      numero_casa: '2100',
      bairro: 'Savassi',
      cidade: 'Belo Horizonte',
      referencia: 'Bloco B',
    },
  },
  {
    name: 'Camila Ferreira',
    email: 'camila.ferreira@email.com',
    cpf: '10000000604',
    phone: '41992345678',
    role: 'user',
    structuredAddress: {
      CEP: '80020310',
      estado: 'PR',
      rua: 'Rua XV de Novembro',
      numero_casa: '310',
      bairro: 'Centro',
      cidade: 'Curitiba',
      referencia: 'Apto 12',
    },
  },
  {
    name: 'Guilherme',
    email: 'guilherme.m4ta@gmail.com',
    cpf: '10000000795',
    phone: '27998761234',
    role: 'admin',
    structuredAddress: {
      CEP: '29032000',
      estado: 'ES',
      rua: 'Rua São Sebastião',
      numero_casa: '450',
      bairro: 'Resistência',
      cidade: 'Vitória',
      referencia: 'Sede administrativa',
    },
  },
  {
    name: 'Juliana Pereira',
    email: 'juliana.pereira@email.com',
    cpf: '10000000876',
    phone: '21993456789',
    role: 'user',
    structuredAddress: {
      CEP: '22021001',
      estado: 'RJ',
      rua: 'Avenida Atlântica',
      numero_casa: '980',
      bairro: 'Copacabana',
      cidade: 'Rio de Janeiro',
      referencia: 'Cobertura',
    },
  },
  {
    name: 'Mateus Lima',
    email: 'mateus.lima@email.com',
    cpf: '10000000957',
    phone: '11981112233',
    role: 'user',
    structuredAddress: {
      CEP: '01415000',
      estado: 'SP',
      rua: 'Rua Bela Cintra',
      numero_casa: '555',
      bairro: 'Consolação',
      cidade: 'São Paulo',
      referencia: null,
    },
  },
  {
    name: 'Fernanda Gomes',
    email: 'fernanda.gomes@email.com',
    cpf: '10000001090',
    phone: '31995554433',
    role: 'user',
    structuredAddress: {
      CEP: '30140010',
      estado: 'MG',
      rua: 'Praça da Liberdade',
      numero_casa: '88',
      bairro: 'Funcionários',
      cidade: 'Belo Horizonte',
      referencia: 'Casa 2',
    },
  },
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  CUSTOMERS,

  async up(queryInterface) {
    const now = new Date();
    const [existingCustomers] = await queryInterface.sequelize.query(
      'SELECT id, cpf FROM customers'
    );

    if (existingCustomers.length === 0) {
      await queryInterface.sequelize.query('ALTER TABLE customers AUTO_INCREMENT = 1');
      const [addrCount] = await queryInterface.sequelize.query(
        'SELECT COUNT(*) AS total FROM addresses'
      );
      if (Number(addrCount[0]?.total || 0) === 0) {
        await queryInterface.sequelize.query('ALTER TABLE addresses AUTO_INCREMENT = 1');
      }
    }

    const existingCpfs = new Set(existingCustomers.map((row) => row.cpf));
    const missingCustomers = CUSTOMERS.filter((item) => !existingCpfs.has(item.cpf));

    if (missingCustomers.length > 0) {
      // Evita senhas hardcoded versionadas: lê do .env ou gera senha aleatória em runtime
      const userRawPassword =
        process.env.SEED_USER_PASSWORD || crypto.randomBytes(12).toString('base64url');
      const adminRawPassword =
        process.env.SEED_ADMIN_PASSWORD || crypto.randomBytes(16).toString('base64url');
      const hashedUserPassword = await EncryptPassword(userRawPassword);
      const hashedAdminPassword = await EncryptPassword(adminRawPassword);

      const rowsToInsert = missingCustomers.map((item) => ({
        name: item.name,
        password: item.role === 'admin' ? hashedAdminPassword : hashedUserPassword,
        email: item.email,
        cpf: item.cpf,
        address: formatAddressSummary(item.structuredAddress),
        phone: item.phone,
        role: item.role,
        createdAt: now,
        updatedAt: now,
      }));

      await queryInterface.bulkInsert('customers', rowsToInsert, {});
    }

    // Garante o endereço estruturado na tabela addresses para cada cliente seedado
    const targetCpfs = CUSTOMERS.map((item) => item.cpf);
    const [seededCustomers] = await queryInterface.sequelize.query(
      'SELECT id, cpf FROM customers WHERE cpf IN (:cpfs)',
      { replacements: { cpfs: targetCpfs } }
    );

    if (seededCustomers.length > 0) {
      const customerIds = seededCustomers.map((row) => row.id);
      const [existingAddresses] = await queryInterface.sequelize.query(
        'SELECT customer_id FROM addresses WHERE customer_id IN (:ids)',
        { replacements: { ids: customerIds } }
      );
      const customersWithAddress = new Set(existingAddresses.map((row) => row.customer_id));
      const customerByCpf = new Map(seededCustomers.map((row) => [row.cpf, row.id]));

      const addressesToInsert = [];
      for (const customer of CUSTOMERS) {
        const customerId = customerByCpf.get(customer.cpf);
        if (!customerId || customersWithAddress.has(customerId)) {
          continue;
        }
        addressesToInsert.push({
          customer_id: customerId,
          CEP: customer.structuredAddress.CEP,
          estado: customer.structuredAddress.estado,
          rua: customer.structuredAddress.rua,
          numero_casa: customer.structuredAddress.numero_casa,
          bairro: customer.structuredAddress.bairro,
          cidade: customer.structuredAddress.cidade,
          referencia: customer.structuredAddress.referencia ?? null,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (addressesToInsert.length > 0) {
        await queryInterface.bulkInsert('addresses', addressesToInsert, {});
      }
    }
  },

  async down(queryInterface) {
    const targetCpfs = CUSTOMERS.map((item) => item.cpf);
    const [rows] = await queryInterface.sequelize.query(
      'SELECT id FROM customers WHERE cpf IN (:cpfs)',
      { replacements: { cpfs: targetCpfs } }
    );
    const ids = rows.map((row) => row.id);
    if (ids.length === 0) return;

    await queryInterface.bulkDelete('orders', { customer_id: ids }, {});
    await queryInterface.bulkDelete('addresses', { customer_id: ids }, {});
    await queryInterface.bulkDelete('customers', { id: ids }, {});
  },
};
