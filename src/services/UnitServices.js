const Services = require('./Services.js');
const CatalogOptionServices = require('./CatalogOptionServices.js');
const dataSource = require('../models');

const catalogOptionServices = new CatalogOptionServices();

function serializeUnitWithOptionState(unitInstance) {
    const plain = typeof unitInstance.toJSON === 'function' ? unitInstance.toJSON() : { ...unitInstance };
    const link = plain.optionLink || (unitInstance.optionLink ? unitInstance.optionLink.toJSON() : null);
    const linkedOpt = link && link.catalogOption ? link.catalogOption : null;
    delete plain.optionLink;

    return {
        ...plain,
        linked_option_id: linkedOpt ? Number(linkedOpt.id) : null,
        linked_option_name: linkedOpt ? linkedOpt.name : null,
        is_paused_by_option: Boolean(linkedOpt && linkedOpt.is_active === false),
    };
}

class UnitServices extends Services {
    constructor() {
        super('Unit', {
            createFields: ['category', 'name', 'price'],
            updateFields: ['category', 'name', 'price'],
        });
    }

    _getOptionLinkInclude() {
        if (!dataSource.Unit_option_link || !dataSource.Catalog_option) {
            return [];
        }
        return [
            {
                model: dataSource.Unit_option_link,
                as: 'optionLink',
                required: false,
                include: [
                    {
                        model: dataSource.Catalog_option,
                        as: 'catalogOption',
                        attributes: ['id', 'type', 'name', 'is_active'],
                    },
                ],
            },
        ];
    }

    // Lista peças unitárias ordenadas por ID, ocultando peças cujo complemento vinculado está pausado (exceto ?include_paused=true)
    async getAllRegistries({ category, includePaused = false, pagination = null } = {}) {
        const where = {};
        if (category) {
            where.category = category;
        }
        const include = this._getOptionLinkInclude();

        const rows = await dataSource.Unit.findAll({
            where,
            include,
            order: [['id', 'ASC']],
        });

        let serialized = rows.map(serializeUnitWithOptionState);
        if (!includePaused) {
            serialized = serialized.filter((u) => !u.is_paused_by_option);
        }

        if (pagination && pagination.enabled) {
            const total = serialized.length;
            const totalPages = Math.max(1, Math.ceil(total / pagination.limit));
            const start = pagination.offset;
            const data = serialized.slice(start, start + pagination.limit);
            return {
                paginated: true,
                data,
                pagination: {
                    page: pagination.page,
                    limit: pagination.limit,
                    total,
                    totalPages,
                    hasNext: pagination.page < totalPages,
                    hasPrev: pagination.page > 1,
                },
            };
        }

        return serialized;
    }

    async getRegistryById(id) {
        const record = await dataSource.Unit.findByPk(id, {
            include: this._getOptionLinkInclude(),
        });
        if (!record) return null;
        return serializeUnitWithOptionState(record);
    }

    async createRegistry(data, options = {}) {
        const explicitOptionId = data ? data.catalog_option_id : undefined;
        const created = await super.createRegistry(data, options);
        await catalogOptionServices.syncUnitLinkForUnit(created, explicitOptionId, options.transaction || null);
        return created;
    }

    async updateRegistry(updatedData, id, options = {}) {
        const explicitOptionId = updatedData ? updatedData.catalog_option_id : undefined;
        const updated = await super.updateRegistry(updatedData, id, options);
        if (updated) {
            const record = await dataSource.Unit.findByPk(id, options.transaction ? { transaction: options.transaction } : {});
            if (record) {
                await catalogOptionServices.syncUnitLinkForUnit(record, explicitOptionId, options.transaction || null);
            }
        }
        return updated;
    }
}

module.exports = UnitServices;
