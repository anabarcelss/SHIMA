const Services = require('./Services.js');
const dataSource = require('../models');

class UnitServices extends Services {
    constructor() {
        super('Unit', {
            createFields: ['category', 'name', 'price'],
            updateFields: ['category', 'name', 'price'],
        });
    }

    // Lista todas as peças unitárias ordenadas por ID, com filtro opcional por categoria e paginação
    async getAllRegistries({ category, pagination = null } = {}) {
        const where = {};
        if (category) {
            where.category = category;
        }
        return this.findPaginatedOrBounded(pagination, {
            where,
            order: [['id', 'ASC']],
        });
    }
}

module.exports = UnitServices;
