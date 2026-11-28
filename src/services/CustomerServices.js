const Services = require("./Services.js");
const dataSource = require("../models");

class CustomerServices extends Services {
    constructor() {
        super('Customer', {
            createFields: ['name', 'password', /* 'email', */ 'cpf', 'address', 'phone', 'role'],
            updateFields: ['name', 'password', /* 'email', */ 'cpf', 'address', 'phone'],
        });
    }

    // Exclui o campo password nas consultas públicas de clientes e inclui endereços vinculados
    async getAllRegistries() {
        return dataSource[this.model].findAll({
            attributes: { exclude: ['password'] },
            include: [{ model: dataSource.Address, as: 'addresses' }],
        });
    }

    // Exclui o campo password ao buscar cliente por ID e inclui endereços vinculados
    async getRegistryById(id) {
        return dataSource[this.model].findByPk(id, {
            attributes: { exclude: ['password'] },
            include: [{ model: dataSource.Address, as: 'addresses' }],
        });
    }

    // Busca cliente por CPF mantendo password para verificação de login e unicidade
    async getCustomerByCpf(cpf) {
        return dataSource[this.model].findOne({
            where: { cpf }
        });
    }

    /* Comentado por hora: busca por email substituída por CPF no fluxo de autenticação/cadastro
    async getCustomerByEmail(email) {
        return dataSource[this.model].findOne({
            where: { email }
        });
    }
    */
}

module.exports = CustomerServices;
