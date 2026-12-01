const { Op } = require('sequelize');
const Services = require('./Services.js');
const dataSource = require('../models');
const {
    normalizeLocationName,
    buildNeighborhoodLookupCandidates,
    normalizeRegionFilter,
} = require('../cfg/deliveryFeeCatalog.js');

const CITY_PUBLIC_INCLUDE = {
    model: dataSource.City,
    as: 'city',
    attributes: ['id', 'name', 'state'],
};

class DeliveryFeeServices extends Services {
    constructor() {
        super('Delivery_fee', {
            createFields: ['city_id', 'neighborhood', 'normalized_neighborhood', 'region', 'fee'],
            updateFields: ['city_id', 'neighborhood', 'normalized_neighborhood', 'region', 'fee'],
        });
    }

    async getAllCities(extraOptions = {}) {
        return dataSource.City.findAll({
            attributes: ['id', 'name', 'normalized_name', 'state', 'createdAt', 'updatedAt'],
            order: [['id', 'ASC']],
            ...extraOptions,
        });
    }

    async findCityByIdOrName({ cityId, cityName, state } = {}, extraOptions = {}) {
        if (cityId !== undefined && cityId !== null) {
            return dataSource.City.findByPk(Number(cityId), extraOptions);
        }
        if (typeof cityName === 'string' && cityName.trim()) {
            const normalizedName = normalizeLocationName(cityName);
            const where = { normalized_name: normalizedName };
            if (typeof state === 'string' && state.trim().length === 2) {
                where.state = state.trim().toUpperCase();
            }
            return dataSource.City.findOne({ where, ...extraOptions });
        }
        return null;
    }

    async getAllWithFilters({ city, bairro, regiao, pagination = null } = {}) {
        const where = {};
        const cityInclude = { ...CITY_PUBLIC_INCLUDE };

        if (city !== undefined && city !== null && String(city).trim() !== '') {
            const rawCity = String(city).trim();
            if (/^\d+$/.test(rawCity)) {
                where.city_id = Number(rawCity);
            } else {
                cityInclude.where = { normalized_name: normalizeLocationName(rawCity) };
                cityInclude.required = true;
            }
        }

        if (bairro !== undefined && bairro !== null && String(bairro).trim() !== '') {
            const candidates = buildNeighborhoodLookupCandidates(String(bairro));
            if (candidates.length > 0) {
                where.normalized_neighborhood = { [Op.in]: candidates };
            } else {
                where.normalized_neighborhood = '__NO_MATCH__';
            }
        }

        if (regiao !== undefined && regiao !== null && String(regiao).trim() !== '') {
            const normFilter = normalizeRegionFilter(String(regiao));
            const rawFilter = normalizeLocationName(String(regiao));
            const distinctRegions = await dataSource.Delivery_fee.findAll({
                attributes: ['region'],
                group: ['region'],
                raw: true,
            });
            const matchedRegions = distinctRegions
                .map((row) => row.region)
                .filter((regionName) => {
                    const normRegionFull = normalizeLocationName(regionName);
                    const normRegionShort = normalizeRegionFilter(regionName);
                    return normRegionFull === rawFilter || normRegionShort === normFilter;
                });

            where.region =
                matchedRegions.length > 0 ? { [Op.in]: matchedRegions } : '__NO_MATCH__';
        }

        const queryOptions = {
            where,
            include: [cityInclude],
            order: [
                ['city_id', 'ASC'],
                ['region', 'ASC'],
                ['neighborhood', 'ASC'],
            ],
            ...(pagination ? {} : { limit: 500 }),
        };

        return this.findPaginatedOrBounded(pagination, queryOptions);
    }

    async getRegistryById(id, extraOptions = {}) {
        return dataSource[this.model].findByPk(id, {
            include: [CITY_PUBLIC_INCLUDE],
            ...extraOptions,
        });
    }

    async findByCityAndNormalizedNeighborhood(cityId, normalizedNeighborhood, extraOptions = {}) {
        return dataSource[this.model].findOne({
            where: {
                city_id: Number(cityId),
                normalized_neighborhood: normalizedNeighborhood,
            },
            ...extraOptions,
        });
    }

    // Resolve a taxa de entrega pelo par exato (cidade, bairro), isolando cidades homônimas e tratando não cadastrados como "a combinar"
    async resolveDeliveryFeeForLocation({ cidade, bairro, estado } = {}, extraOptions = {}) {
        const cityRecord = await this.findCityByIdOrName(
            { cityName: cidade, state: estado },
            extraOptions
        );

        const cityDisplay = cityRecord ? cityRecord.name : (cidade ? String(cidade).trim() : null);
        const neighborhoodDisplay = bairro ? String(bairro).trim() : null;

        if (!cityRecord || !neighborhoodDisplay) {
            return {
                covered: false,
                to_be_arranged: true,
                city_id: cityRecord ? cityRecord.id : null,
                city: cityDisplay,
                neighborhood: neighborhoodDisplay,
                region: null,
                fee: null,
                message: 'Taxa de entrega a combinar para esta localidade.',
            };
        }

        const candidates = buildNeighborhoodLookupCandidates(neighborhoodDisplay);
        if (candidates.length === 0) {
            return {
                covered: false,
                to_be_arranged: true,
                city_id: cityRecord.id,
                city: cityRecord.name,
                neighborhood: neighborhoodDisplay,
                region: null,
                fee: null,
                message: 'Taxa de entrega a combinar para esta localidade.',
            };
        }

        const matches = await dataSource[this.model].findAll({
            where: {
                city_id: cityRecord.id,
                normalized_neighborhood: { [Op.in]: candidates },
            },
            ...extraOptions,
        });

        let bestMatch = null;
        for (const candidate of candidates) {
            const found = matches.find((row) => row.normalized_neighborhood === candidate);
            if (found) {
                bestMatch = found;
                break;
            }
        }

        if (!bestMatch) {
            return {
                covered: false,
                to_be_arranged: true,
                city_id: cityRecord.id,
                city: cityRecord.name,
                neighborhood: neighborhoodDisplay,
                region: null,
                fee: null,
                message: 'Taxa de entrega a combinar para esta localidade.',
            };
        }

        return {
            covered: true,
            to_be_arranged: false,
            city_id: cityRecord.id,
            city: cityRecord.name,
            neighborhood: bestMatch.neighborhood,
            region: bestMatch.region,
            fee: Number(bestMatch.fee),
        };
    }
}

module.exports = DeliveryFeeServices;
