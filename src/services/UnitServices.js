const Services = require('./Services.js');
const CatalogOptionServices = require('./CatalogOptionServices.js');
const NotFound = require('../errors/NotFound.js');
const dataSource = require('../models');

const catalogOptionServices = new CatalogOptionServices();

function serializeUnitWithOptionState(unitInstance) {
    const plain = typeof unitInstance.toJSON === 'function' ? unitInstance.toJSON() : { ...unitInstance };
    const link = plain.optionLink || (unitInstance.optionLink ? unitInstance.optionLink.toJSON() : null);
    const linkedOpt = link && link.catalogOption ? link.catalogOption : null;
    const rawComboLinks = Array.isArray(plain.menuItemLinks) ? plain.menuItemLinks : [];
    delete plain.optionLink;
    delete plain.menuItemLinks;

    const linkedCombos = [];
    const seenComboIds = new Set();
    for (const cLink of rawComboLinks) {
        const combo = cLink && cLink.menuItem ? cLink.menuItem : null;
        if (!combo || !combo.id) continue;
        const cid = Number(combo.id);
        if (seenComboIds.has(cid)) continue;
        seenComboIds.add(cid);
        linkedCombos.push({
            id: cid,
            name: combo.name || `Item #${cid}`,
        });
    }
    linkedCombos.sort((a, b) => a.id - b.id);

    const isActive = plain.is_active !== false;
    const isPausedByOption = Boolean(linkedOpt && linkedOpt.is_active === false);

    return {
        ...plain,
        is_active: isActive,
        linked_option_id: linkedOpt ? Number(linkedOpt.id) : null,
        linked_option_name: linkedOpt ? linkedOpt.name : null,
        is_paused_by_option: isPausedByOption,
        is_paused: !isActive || isPausedByOption,
        linked_combos: linkedCombos,
    };
}

class UnitServices extends Services {
    constructor() {
        super('Unit', {
            createFields: ['category', 'name', 'price', 'is_active', 'image_url'],
            updateFields: ['category', 'name', 'price', 'is_active', 'image_url'],
        });
    }

    _getOptionLinkInclude() {
        const includes = [];
        if (dataSource.Unit_option_link && dataSource.Catalog_option) {
            includes.push({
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
            });
        }
        if (dataSource.Menu_item_unit && dataSource.Menu_item) {
            includes.push({
                model: dataSource.Menu_item_unit,
                as: 'menuItemLinks',
                required: false,
                include: [
                    {
                        model: dataSource.Menu_item,
                        as: 'menuItem',
                        attributes: ['id', 'name'],
                    },
                ],
            });
        }
        return includes;
    }

    // Lista peças unitárias ordenadas por ID, ocultando peças pausadas diretamente ou via complemento (exceto ?include_paused=true)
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
            serialized = serialized.filter((u) => !u.is_paused);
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

    async getAffectedCombosForUnit(unitId, options = {}) {
        if (!dataSource.Menu_item_unit || !dataSource.Menu_item || !dataSource.Unit) {
            return [];
        }
        const txOpt = options.transaction ? { transaction: options.transaction } : {};
        const directLinks = await dataSource.Menu_item_unit.findAll({
            where: { unit_id: Number(unitId) },
            attributes: ['menu_item_id'],
            ...txOpt,
        });
        const comboIds = [...new Set(directLinks.map((l) => Number(l.menu_item_id)).filter((id) => id > 0))];
        if (comboIds.length === 0) return [];

        const combos = await dataSource.Menu_item.findAll({
            where: { id: comboIds },
            attributes: ['id', 'name', 'stock'],
            include: [
                {
                    model: dataSource.Menu_item_unit,
                    as: 'unitLinks',
                    required: false,
                    include: [
                        {
                            model: dataSource.Unit,
                            as: 'unit',
                            attributes: ['id', 'name', 'is_active'],
                        },
                    ],
                },
            ],
            order: [['id', 'ASC']],
            ...txOpt,
        });

        return combos.map((combo) => {
            const plain = typeof combo.toJSON === 'function' ? combo.toJSON() : { ...combo };
            const pausedNames = [];
            for (const link of Array.isArray(plain.unitLinks) ? plain.unitLinks : []) {
                if (link && link.unit && link.unit.is_active === false) {
                    pausedNames.push(link.unit.name);
                }
            }
            return {
                id: Number(plain.id),
                name: plain.name,
                stock: plain.stock,
                is_paused_by_unit: pausedNames.length > 0,
                paused_unit_names: pausedNames,
            };
        });
    }

    async toggleUnitActive(id, explicitIsActive = undefined) {
        const record = await dataSource.Unit.findByPk(id);
        if (!record) {
            throw new NotFound('Peça unitária não encontrada');
        }
        const nextActive =
            typeof explicitIsActive === 'boolean' ? explicitIsActive : !Boolean(record.is_active);
        await record.update({ is_active: nextActive });

        const [serializedUnit, affectedCombos] = await Promise.all([
            this.getRegistryById(record.id),
            this.getAffectedCombosForUnit(record.id),
        ]);

        return {
            unit: serializedUnit,
            affected_combos: affectedCombos,
        };
    }

    async updateUnitImageUrl(id, imageUrl) {
        const record = await dataSource.Unit.findByPk(id);
        if (!record) {
            throw new NotFound('Peça unitária não encontrada');
        }
        const previousImageUrl = record.image_url || null;
        await record.update({ image_url: imageUrl || null });
        const serializedUnit = await this.getRegistryById(record.id);
        return {
            unit: serializedUnit,
            previousImageUrl,
        };
    }
}

module.exports = UnitServices;
