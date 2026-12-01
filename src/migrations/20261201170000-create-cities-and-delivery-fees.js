'use strict';

const {
  INITIAL_CITIES,
  VITORIA_NEIGHBORHOODS,
  normalizeLocationName,
} = require('../cfg/deliveryFeeCatalog.js');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    let existingTableSet = new Set();
    if (typeof queryInterface.showAllTables === 'function') {
      const tables = await queryInterface.showAllTables();
      existingTableSet = new Set(
        tables.map((t) => (typeof t === 'string' ? t : Object.values(t)[0]).toLowerCase())
      );
    }

    if (!existingTableSet.has('cities')) {
      await queryInterface.createTable('cities', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        name: {
          allowNull: false,
          type: Sequelize.STRING(120),
        },
        normalized_name: {
          allowNull: false,
          type: Sequelize.STRING(120),
        },
        state: {
          allowNull: false,
          type: Sequelize.STRING(2),
          defaultValue: 'ES',
        },
        createdAt: {
          allowNull: false,
          type: Sequelize.DATE,
        },
        updatedAt: {
          allowNull: false,
          type: Sequelize.DATE,
        },
      });

      await queryInterface.addIndex('cities', ['normalized_name', 'state'], {
        unique: true,
        name: 'cities_normalized_name_state_uq',
      });
    }

    if (!existingTableSet.has('delivery_fees')) {
      await queryInterface.createTable('delivery_fees', {
        id: {
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
          type: Sequelize.INTEGER,
        },
        city_id: {
          allowNull: false,
          type: Sequelize.INTEGER,
          references: {
            model: 'cities',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'RESTRICT',
        },
        neighborhood: {
          allowNull: false,
          type: Sequelize.STRING(120),
        },
        normalized_neighborhood: {
          allowNull: false,
          type: Sequelize.STRING(120),
        },
        region: {
          allowNull: false,
          type: Sequelize.STRING(120),
        },
        fee: {
          allowNull: false,
          type: Sequelize.DECIMAL(10, 2),
        },
        createdAt: {
          allowNull: false,
          type: Sequelize.DATE,
        },
        updatedAt: {
          allowNull: false,
          type: Sequelize.DATE,
        },
      });

      await queryInterface.addIndex('delivery_fees', ['city_id', 'normalized_neighborhood'], {
        unique: true,
        name: 'delivery_fees_city_neighborhood_uq',
      });

      await queryInterface.addIndex('delivery_fees', ['city_id', 'region'], {
        name: 'delivery_fees_city_region_idx',
      });
    }

    const now = new Date();

    // Insere cidades iniciais de forma idempotente (Vitória e Vila Velha)
    const [existingCities] = await queryInterface.sequelize.query(
      'SELECT id, name, normalized_name, state FROM cities'
    );
    const cityKey = (norm, uf) => `${norm}::${String(uf || 'ES').toUpperCase()}`;
    const cityMap = new Map(
      existingCities.map((row) => [
        cityKey(row.normalized_name || normalizeLocationName(row.name), row.state),
        row,
      ])
    );

    const citiesToInsert = INITIAL_CITIES
      .map((city) => ({
        name: city.name,
        normalized_name: normalizeLocationName(city.name),
        state: city.state.toUpperCase(),
        createdAt: now,
        updatedAt: now,
      }))
      .filter((city) => !cityMap.has(cityKey(city.normalized_name, city.state)));

    if (citiesToInsert.length > 0) {
      await queryInterface.bulkInsert('cities', citiesToInsert);
    }

    // Recarrega IDs das cidades para vincular exatamente os 80 bairros de Vitória
    const [allCities] = await queryInterface.sequelize.query(
      'SELECT id, name, normalized_name, state FROM cities'
    );
    const vitoriaRow = allCities.find(
      (c) =>
        (c.normalized_name || normalizeLocationName(c.name)) === normalizeLocationName('Vitória') &&
        String(c.state || 'ES').toUpperCase() === 'ES'
    );
    if (!vitoriaRow) {
      throw new Error('Cidade Vitória/ES não encontrada após criação da tabela cities');
    }

    const [existingFees] = await queryInterface.sequelize.query(
      'SELECT id, city_id, normalized_neighborhood FROM delivery_fees'
    );
    const existingFeeKeys = new Set(
      existingFees.map((f) => `${Number(f.city_id)}::${f.normalized_neighborhood}`)
    );

    const feesToInsert = VITORIA_NEIGHBORHOODS
      .map((item) => {
        const normalized = normalizeLocationName(item.neighborhood);
        return {
          city_id: vitoriaRow.id,
          neighborhood: item.neighborhood,
          normalized_neighborhood: normalized,
          region: item.region,
          fee: Number(item.fee.toFixed(2)),
          createdAt: now,
          updatedAt: now,
        };
      })
      .filter((row) => !existingFeeKeys.has(`${Number(row.city_id)}::${row.normalized_neighborhood}`));

    if (feesToInsert.length > 0) {
      await queryInterface.bulkInsert('delivery_fees', feesToInsert);
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('delivery_fees');
    await queryInterface.dropTable('cities');
  },
};
