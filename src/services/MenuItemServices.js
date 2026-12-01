const Services = require("./Services.js");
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

    // Inclui as imagens vinculadas ao cardápio ordenadas por imagem principal e id (com filtro opcional ?featured=true)
    async getAllRegistries({ pagination = null, featuredOnly = null } = {}) {
        const queryOptions = {
            include: [MENU_IMAGES_INCLUDE],
            order: [['id', 'ASC']],
        };

        if (featuredOnly === true) {
            queryOptions.where = { is_featured: true };
            // Itens com ordem explícita aparecem primeiro; sem ordem vão depois por id
            queryOptions.order = [
                [dataSource.sequelize.literal('CASE WHEN featured_order IS NULL THEN 1 ELSE 0 END'), 'ASC'],
                ['featured_order', 'ASC'],
                ['id', 'ASC'],
            ];
        } else if (featuredOnly === false) {
            queryOptions.where = { is_featured: false };
        }

        return this.findPaginatedOrBounded(pagination, queryOptions);
    }

    async getRegistryById(id) {
        return dataSource[this.model].findByPk(id, {
            include: [MENU_IMAGES_INCLUDE],
        });
    }
}

module.exports = MenuItemServices;
