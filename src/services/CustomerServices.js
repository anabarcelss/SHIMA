const { Op } = require("sequelize");
const Services = require("./Services.js");
const {
    buildFullTextBooleanQuery,
    escapeSqlLike,
    sanitizePhone,
    sanitizeText,
} = require("../middlewares/inputValidator.js");
const dataSource = require("../models");

const CUSTOMER_SENSITIVE_FIELDS = [
    'password',
    'reset_code_hash',
    'reset_expires_at',
    'reset_attempts',
    'reset_requested_at',
];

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
            const orConds = [];
            const nameCond = buildCustomerFullTextCondition(filters.search);
            if (nameCond) {
                orConds.push(nameCond);
            }
            if (filters.searchOrderId) {
                const matchedOrder = await dataSource.Order.findByPk(Number(filters.searchOrderId), {
                    attributes: ['customer_id'],
                    raw: true,
                });
                if (matchedOrder && matchedOrder.customer_id) {
                    orConds.push({ id: Number(matchedOrder.customer_id) });
                }
            }
            const rawDigits = String(filters.search).replace(/\D/g, '');
            const normPhone = sanitizePhone(filters.search);
            if (rawDigits.length >= 4) {
                orConds.push({ phone: { [Op.like]: `%${escapeSqlLike(rawDigits)}%` } });
            }
            if (normPhone && normPhone.length >= 4 && normPhone !== rawDigits) {
                orConds.push({ phone: { [Op.like]: `%${escapeSqlLike(normPhone)}%` } });
            }

            if (orConds.length > 0) {
                andConditions.push(orConds.length === 1 ? orConds[0] : { [Op.or]: orConds });
            } else {
                andConditions.push({ id: -1 });
            }
        }

        return this.findPaginatedOrBounded(pagination, {
            ...(andConditions.length > 0 ? { where: { [Op.and]: andConditions } } : {}),
            attributes: { exclude: CUSTOMER_SENSITIVE_FIELDS },
            include: [{ model: dataSource.Address, as: 'addresses' }],
            order: [['id', 'ASC']],
        });
    }

    // Exclui campos sensíveis ao buscar cliente por ID e inclui endereços vinculados
    async getRegistryById(id) {
        return dataSource[this.model].findByPk(id, {
            attributes: { exclude: CUSTOMER_SENSITIVE_FIELDS },
            include: [{ model: dataSource.Address, as: 'addresses' }],
        });
    }

    // Busca rápida de clientes para o PDV por nome (curto ou completo) ou telefone sem expor password/cpf/reset_*
    async searchCustomersForAdmin(queryText, { limit = 20 } = {}) {
        const cleanText = sanitizeText(String(queryText || ''));
        const rawDigits = String(queryText || '').replace(/\D/g, '');
        const normPhone = sanitizePhone(queryText);
        const orConditions = [];

        if (rawDigits.length >= 3) {
            orConditions.push({ phone: { [Op.like]: `%${escapeSqlLike(rawDigits)}%` } });
        }
        if (normPhone && normPhone.length >= 3 && normPhone !== rawDigits) {
            orConditions.push({ phone: { [Op.like]: `%${escapeSqlLike(normPhone)}%` } });
        }
        if (cleanText && /[a-zA-ZÀ-ÿ]{2,}/.test(cleanText)) {
            const ftCond = buildCustomerFullTextCondition(cleanText);
            if (ftCond) {
                orConditions.push(ftCond);
            }
            orConditions.push({ name: { [Op.like]: `%${escapeSqlLike(cleanText)}%` } });
        }

        if (orConditions.length === 0) {
            return [];
        }

        const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 20);
        const rows = await dataSource[this.model].findAll({
            where: { [Op.or]: orConditions },
            attributes: ['id', 'name', 'phone', 'address', 'password'],
            include: [{ model: dataSource.Address, as: 'addresses' }],
            order: [['id', 'ASC']],
            limit: safeLimit,
        });

        return rows.map((row) => {
            const plain = row.toJSON();
            const hasPassword = Boolean(plain.password);
            return {
                id: plain.id,
                name: plain.name,
                phone: plain.phone,
                address: plain.address || null,
                has_password: hasPassword,
                addresses: Array.isArray(plain.addresses) ? plain.addresses : [],
            };
        });
    }

    // Busca cliente por CPF mantendo password para verificação de login e unicidade
    async getCustomerByCpf(cpf, options = {}) {
        return dataSource[this.model].findOne({
            where: { cpf },
            ...options,
        });
    }

    // Busca cliente por telefone normalizado de forma bidirecional (com e sem prefixo DDI 55)
    async getCustomerByPhone(phone, options = {}) {
        const rawDigits = String(phone || '').replace(/\D/g, '');
        const normalized = sanitizePhone(phone);
        const candidates = new Set();
        if (normalized) {
            candidates.add(normalized);
            if (normalized.length === 10 || normalized.length === 11) {
                candidates.add(`55${normalized}`);
            }
        }
        if (rawDigits) {
            candidates.add(rawDigits);
            if (rawDigits.startsWith('55') && (rawDigits.length === 12 || rawDigits.length === 13)) {
                candidates.add(rawDigits.slice(2));
            }
        }
        const candidateList = Array.from(candidates).filter(Boolean);
        if (candidateList.length === 0) return null;

        return dataSource[this.model].findOne({
            where: { phone: { [Op.in]: candidateList } },
            ...options,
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

CustomerServices.CUSTOMER_SENSITIVE_FIELDS = CUSTOMER_SENSITIVE_FIELDS;

module.exports = CustomerServices;
