const dataSource = require('../models');

const MAX_UNPAGINATED_LIMIT = 100;

class Services {
    constructor(modelName, { createFields = null, updateFields = null } = {}) {
        this.model = modelName;
        this.createFields = createFields;
        this.updateFields = updateFields;
    }

    /**
     * Retorna array limitado (até MAX_UNPAGINATED_LIMIT) quando sem paginação,
     * ou objeto paginado { data, meta } quando ?page= / ?limit= são fornecidos.
     */
    async findPaginatedOrBounded(pagination, queryOptions = {}) {
        const { order = [['id', 'ASC']], ...restOptions } = queryOptions;
        const baseOptions = {
            ...restOptions,
            order,
        };

        if (!pagination) {
            return dataSource[this.model].findAll({
                ...baseOptions,
                limit: baseOptions.limit ?? MAX_UNPAGINATED_LIMIT,
            });
        }

        const hasInclude = Array.isArray(baseOptions.include) && baseOptions.include.length > 0;
        const { rows, count } = await dataSource[this.model].findAndCountAll({
            ...baseOptions,
            limit: pagination.limit,
            offset: pagination.offset,
            ...(hasInclude ? { distinct: true } : {}),
        });

        const total = Array.isArray(count) ? count.length : Number(count);
        const totalPages = total === 0 ? 0 : Math.ceil(total / pagination.limit);

        return {
            data: rows,
            meta: {
                total,
                page: pagination.page,
                limit: pagination.limit,
                totalPages,
                hasNextPage: pagination.page < totalPages,
                hasPrevPage: pagination.page > 1 && totalPages > 0,
            },
        };
    }

    async getAllRegistries({ pagination = null } = {}) {
        return this.findPaginatedOrBounded(pagination);
    }

    async getRegistryById(id) {
        return dataSource[this.model].findByPk(id);
    }

    async createRegistry(registryData, extraOptions = {}) {
        const options = {
            ...(Array.isArray(this.createFields) ? { fields: this.createFields } : {}),
            ...extraOptions,
        };
        return dataSource[this.model].create(registryData, options);
    }

    async updateRegistry(updatedData, id, extraOptions = {}) {
        const options = {
            where: { id },
            ...(Array.isArray(this.updateFields) ? { fields: this.updateFields } : {}),
            ...extraOptions,
        };
        const updatedRegistryData = await dataSource[this.model].update(updatedData, options);
        if (updatedRegistryData[0] === 0) {
            return false;
        }
        return true;
    }

    async deleteRegistry(id) {
        return dataSource[this.model].destroy({ where: { id } });
    }
}

Services.MAX_UNPAGINATED_LIMIT = MAX_UNPAGINATED_LIMIT;

module.exports = Services;
