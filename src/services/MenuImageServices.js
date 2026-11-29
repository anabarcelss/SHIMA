const { Op } = require("sequelize");
const Services = require("./Services.js");
const dataSource = require("../models");

class MenuImageServices extends Services {
    constructor() {
        super('Menu_image', {
            createFields: ['menu_item_id', 'url', 'is_primary'],
            updateFields: ['menu_item_id', 'url', 'is_primary'],
        });
    }

    // Lista todas as imagens ordenadas por item do cardápio, imagem principal e ordem de criação
    async getAllRegistries({ pagination = null } = {}) {
        return this.findPaginatedOrBounded(pagination, {
            order: [['menu_item_id', 'ASC'], ['is_primary', 'DESC'], ['id', 'ASC']],
        });
    }

    async getImagesByMenuItemId(menuItemId, { pagination = null, ...extraOptions } = {}) {
        const queryOptions = {
            where: { menu_item_id: Number(menuItemId) },
            order: [['is_primary', 'DESC'], ['id', 'ASC']],
            ...extraOptions,
        };
        if (pagination) {
            return this.findPaginatedOrBounded(pagination, queryOptions);
        }
        return dataSource[this.model].findAll(queryOptions);
    }

    async hasPrimaryImage(menuItemId, extraOptions = {}) {
        const count = await dataSource[this.model].count({
            where: {
                menu_item_id: Number(menuItemId),
                is_primary: true,
            },
            ...extraOptions,
        });
        return count > 0;
    }

    // Garante exclusividade de imagem principal por item do cardápio antes de definir uma nova
    async clearPrimaryForMenuItem(menuItemId, excludeImageId = null, extraOptions = {}) {
        const where = {
            menu_item_id: Number(menuItemId),
            is_primary: true,
        };
        if (excludeImageId !== null && excludeImageId !== undefined) {
            where.id = { [Op.ne]: Number(excludeImageId) };
        }
        return dataSource[this.model].update(
            { is_primary: false },
            { where, ...extraOptions }
        );
    }

    // Promove a imagem mais antiga restante quando o item fica sem imagem principal
    async promoteOldestImageIfNeeded(menuItemId, { preferExcludeId = null, ...extraOptions } = {}) {
        if (await this.hasPrimaryImage(menuItemId, extraOptions)) {
            return null;
        }

        let candidate = null;
        if (preferExcludeId !== null && preferExcludeId !== undefined) {
            candidate = await dataSource[this.model].findOne({
                where: {
                    menu_item_id: Number(menuItemId),
                    id: { [Op.ne]: Number(preferExcludeId) },
                },
                order: [['id', 'ASC']],
                ...extraOptions,
            });
        }

        if (!candidate) {
            candidate = await dataSource[this.model].findOne({
                where: { menu_item_id: Number(menuItemId) },
                order: [['id', 'ASC']],
                ...extraOptions,
            });
        }

        if (!candidate) {
            return null;
        }

        return candidate.update({ is_primary: true }, extraOptions);
    }
}

module.exports = MenuImageServices;
