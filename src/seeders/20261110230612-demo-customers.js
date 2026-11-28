'use strict';

require('dotenv/config');
const crypto = require('crypto');
const { EncryptPassword } = require('../cfg/bcryptHash.js');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();
    // Evita senhas hardcoded versionadas: lê do .env ou gera senha aleatória em runtime
    const userRawPassword =
      process.env.SEED_USER_PASSWORD || crypto.randomBytes(12).toString('base64url');
    const adminRawPassword =
      process.env.SEED_ADMIN_PASSWORD || crypto.randomBytes(16).toString('base64url');
    const hashedPassword = await EncryptPassword(userRawPassword);
    const guilhermePassword = await EncryptPassword(adminRawPassword);
    await queryInterface.bulkInsert(
      'customers',
      [
        {
          name: 'Lucas Silva',
          password: hashedPassword,
          email: 'lucas.silva@email.com',
          cpf: '10000000119',
          address: 'Rua das Flores, 120 - Centro',
          phone: '11987654321',
          role: 'user',
          createdAt: now,
          updatedAt: now
        },
        {
          name: 'Mariana Oliveira',
          password: hashedPassword,
          email: 'mariana.oliveira@email.com',
          cpf: '10000000208',
          address: 'Avenida Paulista, 1500, Apto 402 - Bela Vista',
          phone: '11991234567',
          role: 'user',
          createdAt: now,
          updatedAt: now
        },
        {
          name: 'Gabriel Santos',
          password: hashedPassword,
          email: 'gabriel.santos@email.com',
          cpf: '10000000399',
          address: 'Rua Sete de Setembro, 45 - Copacabana',
          phone: '21988776655',
          role: 'user',
          createdAt: now,
          updatedAt: now
        },
        {
          name: 'Beatriz Souza',
          password: hashedPassword,
          email: 'beatriz.souza@email.com',
          cpf: '10000000470',
          address: 'Alameda dos Pinheiros, 890 - Pinheiros',
          phone: '11976543210',
          role: 'user',
          createdAt: now,
          updatedAt: now
        },
        {
          name: 'Rafael Rodrigues',
          password: hashedPassword,
          email: 'rafael.rodrigues@email.com',
          cpf: '10000000550',
          address: 'Avenida Brasil, 2100 - Savassi',
          phone: '31984561230',
          role: 'user',
          createdAt: now,
          updatedAt: now
        },
        {
          name: 'Camila Ferreira',
          password: hashedPassword,
          email: 'camila.ferreira@email.com',
          cpf: '10000000631',
          address: 'Rua XV de Novembro, 310, Apto 12 - Centro',
          phone: '41992345678',
          role: 'user',
          createdAt: now,
          updatedAt: now
        },
        {
          name: 'Guilherme',
          password: guilhermePassword,
          email: 'guilherme.m4ta@gmail.com',
          cpf: '10000000712',
          address: 'Rua São Sebastião, 450 - Resistência, Vitória',
          phone: '11998761234',
          role: 'admin',
          createdAt: now,
          updatedAt: now
        },
        {
          name: 'Juliana Pereira',
          password: hashedPassword,
          email: 'juliana.pereira@email.com',
          cpf: '10000000801',
          address: 'Avenida Atlântica, 980 - Copacabana',
          phone: '21993456789',
          role: 'user',
          createdAt: now,
          updatedAt: now
        },
        {
          name: 'Mateus Lima',
          password: hashedPassword,
          email: 'mateus.lima@email.com',
          cpf: '10000000984',
          address: 'Rua Bela Cintra, 555 - Consolação',
          phone: '11981112233',
          role: 'user',
          createdAt: now,
          updatedAt: now
        },
        {
          name: 'Fernanda Gomes',
          password: hashedPassword,
          email: 'fernanda.gomes@email.com',
          cpf: '10000001018',
          address: 'Praça da Liberdade, 88 - Funcionários',
          phone: '31995554433',
          role: 'user',
          createdAt: now,
          updatedAt: now
        }
      ],
      {}
    );
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete('customers', null, {});
  }
};
