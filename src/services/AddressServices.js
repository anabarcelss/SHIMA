const Services = require("./Services.js");
const dataSource = require("../models");

class AddressServices extends Services {
    constructor() {
        super('Address', {
            createFields: [
                'customer_id',
                'name',
                'CEP',
                'estado',
                'rua',
                'numero_casa',
                'bairro',
                'cidade',
                'referencia',
            ],
            updateFields: [
                'name',
                'CEP',
                'estado',
                'rua',
                'numero_casa',
                'bairro',
                'cidade',
                'referencia',
            ],
        });
    }

    async getAllRegistries({ pagination = null } = {}) {
        return this.findPaginatedOrBounded(pagination, {
            order: [['id', 'ASC']],
        });
    }

    async getAddressesByCustomerId(customerId, { pagination = null } = {}) {
        return this.findPaginatedOrBounded(pagination, {
            where: { customer_id: Number(customerId) },
            order: [['id', 'ASC']],
        });
    }

    async getPrimaryAddressByCustomerId(customerId, extraOptions = {}) {
        return dataSource[this.model].findOne({
            where: { customer_id: Number(customerId) },
            order: [['id', 'ASC']],
            ...extraOptions,
        });
    }
}

module.exports = AddressServices;
