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
            createFields: ['name', 'category', 'ingredients', 'price', 'description', 'quantity', 'stock'],
            updateFields: ['name', 'category', 'ingredients', 'price', 'description', 'quantity', 'stock'],
        });
    }

    // Inclui as imagens vinculadas ao cardápio ordenadas por imagem principal e id
    async getAllRegistries({ pagination = null } = {}) {
        return this.findPaginatedOrBounded(pagination, {
            include: [MENU_IMAGES_INCLUDE],
            order: [['id', 'ASC']],
        });
    }

    async getRegistryById(id) {
        return dataSource[this.model].findByPk(id, {
            include: [MENU_IMAGES_INCLUDE],
        });
    }
}

module.exports = MenuItemServices;
