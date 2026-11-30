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
    async getAllRegistries({ pagination = null } = {}) {
        return this.findPaginatedOrBounded(pagination, {
            attributes: { exclude: ['password'] },
            include: [{ model: dataSource.Address, as: 'addresses' }],
            order: [['id', 'ASC']],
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

    // Busca cliente por telefone normalizado (contempla também eventual registro com prefixo DDI 55)
    async getCustomerByPhone(phone) {
        const { Op } = dataSource.Sequelize;
        const candidates = [phone];
        if (typeof phone === 'string' && (phone.length === 10 || phone.length === 11)) {
            candidates.push(`55${phone}`);
        }
        return dataSource[this.model].findOne({
            where: { phone: { [Op.in]: candidates } }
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
