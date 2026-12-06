const { Op } = require("sequelize");
const Services = require("./Services.js");
const { buildFullTextBooleanQuery } = require("../middlewares/inputValidator.js");
const dataSource = require("../models");

const MENU_IMAGES_INCLUDE = {
    model: dataSource.Menu_image,
    as: 'images',
    separate: true,
    order: [['is_primary', 'DESC'], ['id', 'ASC']],
};

class MenuItemServices extends Services {
    constructor() {
        super('Menu_item', {
            createFields: ['name', 'category', 'ingredients', 'price', 'description', 'quantity', 'stock', 'is_featured', 'featured_order'],
            updateFields: ['name', 'category', 'ingredients', 'price', 'description', 'quantity', 'stock', 'is_featured', 'featured_order'],
        });
    }

    // Inclui imagens ordenadas e suporta filtro por destaque (?featured=) e busca FULLTEXT (?search=)
    async getAllRegistries({ pagination = null, featuredOnly = null, search = null, searchItemId = null } = {}) {
        const andConditions = [];
        let order = [['id', 'ASC']];

        if (featuredOnly === true) {
            andConditions.push({ is_featured: true });
            // Itens com ordem explícita aparecem primeiro; sem ordem vão depois por id
            order = [
                [dataSource.sequelize.literal('CASE WHEN featured_order IS NULL THEN 1 ELSE 0 END'), 'ASC'],
                ['featured_order', 'ASC'],
                ['id', 'ASC'],
            ];
        } else if (featuredOnly === false) {
            andConditions.push({ is_featured: false });
        }

        if (search) {
            const booleanQuery = buildFullTextBooleanQuery(search);
            const matchExpr = booleanQuery
                ? dataSource.sequelize.literal(
                    `MATCH(\`Menu_item\`.\`name\`, \`Menu_item\`.\`category\`, \`Menu_item\`.\`ingredients\`) AGAINST (${dataSource.sequelize.escape(booleanQuery)} IN BOOLEAN MODE)`
                )
                : null;

            if (searchItemId && matchExpr) {
                andConditions.push({
                    [Op.or]: [{ id: Number(searchItemId) }, matchExpr],
                });
            } else if (searchItemId) {
                andConditions.push({ id: Number(searchItemId) });
            } else if (matchExpr) {
                andConditions.push(matchExpr);
            } else {
                andConditions.push({ id: -1 });
            }

            if (matchExpr && featuredOnly !== true) {
                order = [[matchExpr, 'DESC'], ['id', 'ASC']];
            }
        }

        const queryOptions = {
            ...(andConditions.length > 0 ? { where: { [Op.and]: andConditions } } : {}),
            include: [MENU_IMAGES_INCLUDE],
            order,
        };

        return this.findPaginatedOrBounded(pagination, queryOptions);
    }

    async getRegistryById(id) {
        return dataSource[this.model].findByPk(id, {
            include: [MENU_IMAGES_INCLUDE],
        });
    }
}

module.exports = MenuItemServices;
