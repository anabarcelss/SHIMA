const { Op } = require("sequelize");
const Services = require("./Services.js");
const { buildFullTextBooleanQuery } = require("../middlewares/inputValidator.js");
const dataSource = require("../models");

function buildCustomerFullTextCondition(term) {
    const booleanQuery = buildFullTextBooleanQuery(term);
    if (!booleanQuery) return null;
    const escapedQuery = dataSource.sequelize.escape(booleanQuery);
    return dataSource.sequelize.literal(
        `MATCH(\`Customer\`.\`name\`) AGAINST (${escapedQuery} IN BOOLEAN MODE)`
    );
}

class CustomerServices extends Services {
    constructor() {
        super('Customer', {
            createFields: ['name', 'password', /* 'email', */ 'cpf', 'address', 'phone', 'role'],
            updateFields: ['name', 'password', /* 'email', */ 'cpf', 'address', 'phone'],
        });
    }

    // Exclui o campo password nas consultas públicas de clientes, inclui endereços e suporta busca FULLTEXT por nome ou ID de pedido
    async getAllRegistries({ pagination = null, filters = {} } = {}) {
        const andConditions = [];

        if (filters.name) {
            const nameCond = buildCustomerFullTextCondition(filters.name);
            andConditions.push(nameCond || { id: -1 });
        }

        if (filters.orderId) {
            const matchedOrder = await dataSource.Order.findByPk(Number(filters.orderId), {
                attributes: ['customer_id'],
                raw: true,
            });
            if (matchedOrder && matchedOrder.customer_id) {
                andConditions.push({ id: Number(matchedOrder.customer_id) });
            } else {
                andConditions.push({ id: -1 });
            }
        }

        if (filters.search) {
            const nameCond = buildCustomerFullTextCondition(filters.search);
            let orderCustomerId = null;
            if (filters.searchOrderId) {
                const matchedOrder = await dataSource.Order.findByPk(Number(filters.searchOrderId), {
                    attributes: ['customer_id'],
                    raw: true,
                });
                if (matchedOrder && matchedOrder.customer_id) {
                    orderCustomerId = Number(matchedOrder.customer_id);
                }
            }

            if (orderCustomerId && nameCond) {
                andConditions.push({
                    [Op.or]: [nameCond, { id: orderCustomerId }],
                });
            } else if (orderCustomerId) {
                andConditions.push({ id: orderCustomerId });
            } else if (nameCond) {
                andConditions.push(nameCond);
            } else {
                andConditions.push({ id: -1 });
            }
        }

        return this.findPaginatedOrBounded(pagination, {
            ...(andConditions.length > 0 ? { where: { [Op.and]: andConditions } } : {}),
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
