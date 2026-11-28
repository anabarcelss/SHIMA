const Services = require("./Services.js");
const dataSource = require("../models");

class AddressServices extends Services {
    constructor() {
        super('Address', {
            createFields: [
                'customer_id',
                'CEP',
                'estado',
                'rua',
                'numero_casa',
                'bairro',
                'cidade',
                'referencia',
            ],
            updateFields: [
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

    async getAddressesByCustomerId(customerId) {
        return dataSource[this.model].findAll({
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
