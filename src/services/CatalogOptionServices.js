const { Op } = require('sequelize');
const Services = require('./Services.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const {
    CATALOG_OPTION_TYPES,
    normalizeAddonKey,
    setDynamicAddonCatalog,
    inferUnitComplementOptionName,
} = require('../cfg/addonCatalog.js');
const dataSource = require('../models');

class CatalogOptionServices extends Services {
    constructor() {
        super('Catalog_option', {
            createFields: ['type', 'name', 'normalized_name', 'price', 'is_active', 'sort_order'],
            updateFields: ['type', 'name', 'normalized_name', 'price', 'is_active', 'sort_order'],
        });
    }

    // Sincroniza cache em memória de adicionais dinâmicos (piece_complement + standalone_addon)
    async refreshDynamicAddonCache(options = {}) {
        if (!dataSource.Catalog_option) return [];
        try {
            const rows = await dataSource.Catalog_option.findAll({
                where: {
                    type: { [Op.in]: ['piece_complement', 'standalone_addon'] },
                },
                order: [['sort_order', 'ASC'], ['id', 'ASC']],
                ...(options.transaction ? { transaction: options.transaction } : {}),
            });
            setDynamicAddonCatalog(rows.map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : r)));
            return rows;
        } catch (_err) {
            return [];
        }
    }

    async listOptions({ type = null, activeOnly = false } = {}) {
        const where = {};
        if (type) {
            where.type = type;
        }
        if (activeOnly === true) {
            where.is_active = true;
        }
        const rows = await dataSource.Catalog_option.findAll({
            where,
            order: [['type', 'ASC'], ['sort_order', 'ASC'], ['id', 'ASC']],
        });
        if (!type && !activeOnly) {
            setDynamicAddonCatalog(rows.map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : r)));
        }
        return rows;
    }

    async createOption(payload) {
        const normalizedName = normalizeAddonKey(payload.name);
        if (!normalizedName) {
            throw new RequisicaoIncorreta('Nome da opção é obrigatório');
        }
        if (!CATALOG_OPTION_TYPES.includes(payload.type)) {
            throw new RequisicaoIncorreta('Tipo de opção de catálogo inválido');
        }

        const existing = await dataSource.Catalog_option.findOne({
            where: {
                type: payload.type,
                normalized_name: normalizedName,
            },
        });
        if (existing) {
            const err = new Error(`Já existe uma opção "${payload.name}" cadastrada nesta categoria.`);
            err.status = 409;
            throw err;
        }

        const isYakisobaIngredient =
            payload.type === 'yakisoba_vegetable' || payload.type === 'yakisoba_protein';
        const resolvedPrice = isYakisobaIngredient
            ? 0
            : Number(Number(payload.price ?? (payload.type === 'piece_complement' ? 1.0 : 0)).toFixed(2));

        const created = await this.createRegistry({
            type: payload.type,
            name: payload.name,
            normalized_name: normalizedName,
            price: resolvedPrice,
            is_active: payload.is_active !== false,
            sort_order: Number.isInteger(Number(payload.sort_order)) ? Number(payload.sort_order) : 0,
        });

        await this.refreshDynamicAddonCache();
        return created;
    }

    async updateOption(id, payload) {
        const record = await dataSource.Catalog_option.findByPk(id);
        if (!record) {
            throw new NotFound('Opção de catálogo não encontrada');
        }

        const nextType = payload.type || record.type;
        const nextName = payload.name !== undefined ? payload.name : record.name;
        const nextNorm = normalizeAddonKey(nextName);

        const duplicate = await dataSource.Catalog_option.findOne({
            where: {
                type: nextType,
                normalized_name: nextNorm,
                id: { [Op.ne]: record.id },
            },
        });
        if (duplicate) {
            const err = new Error(`Já existe uma opção "${nextName}" cadastrada nesta categoria.`);
            err.status = 409;
            throw err;
        }

        const isYakisobaIngredient =
            nextType === 'yakisoba_vegetable' || nextType === 'yakisoba_protein';
        const updateData = {
            type: nextType,
            name: nextName,
            normalized_name: nextNorm,
        };
        if (payload.price !== undefined) {
            updateData.price = isYakisobaIngredient ? 0 : Number(Number(payload.price).toFixed(2));
        } else if (isYakisobaIngredient) {
            updateData.price = 0;
        }
        if (payload.is_active !== undefined) {
            updateData.is_active = Boolean(payload.is_active);
        }
        if (payload.sort_order !== undefined) {
            updateData.sort_order = Number(payload.sort_order);
        }

        await record.update(updateData);
        await this.refreshDynamicAddonCache();
        return record;
    }

    async toggleOption(id, explicitIsActive = undefined) {
        const record = await dataSource.Catalog_option.findByPk(id);
        if (!record) {
            throw new NotFound('Opção de catálogo não encontrada');
        }

        const nextActive =
            typeof explicitIsActive === 'boolean' ? explicitIsActive : !Boolean(record.is_active);
        await record.update({ is_active: nextActive });

        const [affectedUnitsCount, affectedComboGroupsCount] = await Promise.all([
            dataSource.Unit_option_link
                ? dataSource.Unit_option_link.count({ where: { catalog_option_id: record.id } })
                : 0,
            dataSource.Menu_item_complement_group
                ? dataSource.Menu_item_complement_group.count({ where: { default_option_id: record.id } })
                : 0,
        ]);

        await this.refreshDynamicAddonCache();
        return {
            option: record.toJSON(),
            affected_units_count: affectedUnitsCount,
            affected_combo_groups_count: affectedComboGroupsCount,
        };
    }

    async deleteOption(id, { force = false } = {}) {
        const record = await dataSource.Catalog_option.findByPk(id);
        if (!record) {
            throw new NotFound('Opção de catálogo não encontrada');
        }

        const dependentGroups = dataSource.Menu_item_complement_group
            ? await dataSource.Menu_item_complement_group.findAll({
                where: { default_option_id: record.id },
                include: [
                    {
                        model: dataSource.Menu_item,
                        as: 'menuItem',
                        attributes: ['id', 'name'],
                    },
                ],
                order: [['id', 'ASC']],
            })
            : [];

        if (dependentGroups.length > 0 && !force) {
            return {
                conflict: true,
                affected_combos: dependentGroups.map((g) => ({
                    group_id: g.id,
                    group_label: g.label,
                    menu_item_id: g.menu_item_id,
                    menu_item_name: g.menuItem ? g.menuItem.name : null,
                })),
            };
        }

        await dataSource.sequelize.transaction(async (transaction) => {
            if (dependentGroups.length > 0 && dataSource.Menu_item_complement_group) {
                await dataSource.Menu_item_complement_group.update(
                    { default_option_id: null },
                    { where: { default_option_id: record.id }, transaction }
                );
            }
            if (dataSource.Unit_option_link) {
                await dataSource.Unit_option_link.destroy({
                    where: { catalog_option_id: record.id },
                    transaction,
                });
            }
            await record.destroy({ transaction });
        });

        await this.refreshDynamicAddonCache();
        return {
            conflict: false,
            deleted_id: record.id,
            unlinked_groups_count: dependentGroups.length,
        };
    }

    // Vincula automaticamente uma peça unitária ao Catalog_option correspondente (ex.: "Joy Doritos" -> "Doritos")
    async syncUnitLinkForUnit(unit, explicitOptionId = undefined, transaction = null) {
        if (!unit || !unit.id || !dataSource.Unit_option_link || !dataSource.Catalog_option) {
            return null;
        }

        const txOpt = transaction ? { transaction } : {};
        let targetOptionId = null;

        if (explicitOptionId === null) {
            await dataSource.Unit_option_link.destroy({ where: { unit_id: unit.id }, ...txOpt });
            return null;
        }

        if (explicitOptionId !== undefined && Number.isInteger(Number(explicitOptionId)) && Number(explicitOptionId) > 0) {
            const opt = await dataSource.Catalog_option.findByPk(Number(explicitOptionId), txOpt);
            if (opt && opt.type === 'piece_complement') {
                targetOptionId = opt.id;
            }
        } else {
            const pieceOptions = await dataSource.Catalog_option.findAll({
                where: { type: 'piece_complement' },
                ...txOpt,
            });
            const inferredName = inferUnitComplementOptionName(
                unit.name,
                pieceOptions.map((o) => o.name)
            );
            if (inferredName) {
                const normInferred = normalizeAddonKey(inferredName);
                const match = pieceOptions.find(
                    (o) => (o.normalized_name || normalizeAddonKey(o.name)) === normInferred
                );
                if (match) {
                    targetOptionId = match.id;
                }
            }
        }

        const existingLink = await dataSource.Unit_option_link.findOne({
            where: { unit_id: unit.id },
            ...txOpt,
        });

        if (!targetOptionId) {
            if (existingLink) {
                await existingLink.destroy(txOpt);
            }
            return null;
        }

        if (existingLink) {
            await existingLink.update({ catalog_option_id: targetOptionId }, txOpt);
            return existingLink;
        }

        return dataSource.Unit_option_link.create(
            { unit_id: unit.id, catalog_option_id: targetOptionId },
            txOpt
        );
    }
}

module.exports = CatalogOptionServices;
