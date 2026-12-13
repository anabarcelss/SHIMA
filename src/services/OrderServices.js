const { Op } = require("sequelize");
const Services = require("./Services.js");
const StoreSettingServices = require("./StoreSettingServices.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const { buildFullTextBooleanQuery } = require("../middlewares/inputValidator.js");
const dataSource = require("../models");

const storeSettingServices = new StoreSettingServices();
const CLOCK_SKEW_BUFFER_MS = 5000;

const BRT_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

function toBrtDateString(value) {
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return null;
    return BRT_FORMATTER.format(dt);
}

function addDaysToDateString(dateStr, deltaDays) {
    const [year, month, day] = dateStr.split('-').map(Number);
    const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
    return utc.toISOString().slice(0, 10);
}

function getBrtRangeBounds(startDateStr, endDateStr) {
    return {
        start: startDateStr ? new Date(`${startDateStr}T00:00:00.000-03:00`) : null,
        end: endDateStr ? new Date(`${endDateStr}T23:59:59.999-03:00`) : null,
    };
}

function roundMoney(value) {
    const num = Number(value || 0);
    return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
}

const CUSTOMER_PUBLIC_INCLUDE = {
    model: dataSource.Customer,
    attributes: ['id', 'name', 'phone', 'address'],
};

const CUSTOMER_WITH_ADDRESSES_INCLUDE = {
    model: dataSource.Customer,
    attributes: ['id', 'name', 'phone', 'address'],
    include: [
        {
            model: dataSource.Address,
            as: 'addresses',
            separate: true,
            order: [['id', 'ASC']],
        },
    ],
};

const ADDRESS_PUBLIC_INCLUDE = {
    model: dataSource.Address,
    as: 'deliveryAddressRecord',
    attributes: ['id', 'name', 'CEP', 'estado', 'rua', 'numero_casa', 'bairro', 'cidade', 'referencia'],
};

const ORDER_ITEMS_INCLUDE = {
    model: dataSource.Order_item,
    as: 'order_items',
    separate: true,
    order: [['id', 'ASC']],
    include: [
        {
            model: dataSource.Menu_item,
            as: 'menuItem',
            attributes: ['id', 'name', 'category', 'ingredients', 'price'],
        },
        ...(dataSource.Order_item_customization
            ? [
                {
                    model: dataSource.Order_item_customization,
                    as: 'customizations',
                    separate: true,
                    order: [['id', 'ASC']],
                },
            ]
            : []),
    ],
};

const ORDER_UNIT_ITEMS_INCLUDE = {
    model: dataSource.Order_unit_item,
    as: 'unit_items',
    separate: true,
    order: [['id', 'ASC']],
};

const ORDER_ADDONS_INCLUDE = dataSource.Order_addon
    ? {
        model: dataSource.Order_addon,
        as: 'order_addons',
        separate: true,
        order: [['id', 'ASC']],
    }
    : null;

function appendOptionalOrderIncludes(baseList) {
    return ORDER_ADDONS_INCLUDE ? [...baseList, ORDER_ADDONS_INCLUDE] : baseList;
}

// Resolve a janela temporal efetiva de listagem de pedidos (padrão: dia atual em BRT; janela móvel por horas atravessa meia-noite)
function resolveOrderTimeFilter(filters = {}, now = new Date()) {
    const effectiveNow =
        now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const todayStr = toBrtDateString(effectiveNow);

    if (filters.date) {
        return {
            mode: 'date',
            date: filters.date,
            start: new Date(`${filters.date}T00:00:00.000-03:00`),
            endExclusive: new Date(`${addDaysToDateString(filters.date, 1)}T00:00:00.000-03:00`),
        };
    }

    if (filters.hours !== undefined && filters.hours !== null) {
        const hours = Number(filters.hours);
        return {
            mode: 'hours',
            hours,
            start: new Date(effectiveNow.getTime() - hours * 60 * 60 * 1000),
            endInclusive: new Date(effectiveNow.getTime() + CLOCK_SKEW_BUFFER_MS),
        };
    }

    if (filters.includeHistory === true || filters.scope === 'all') {
        return { mode: 'all' };
    }

    if (filters.includeHistory === false || filters.scope === 'today') {
        return {
            mode: 'today',
            date: todayStr,
            start: new Date(`${todayStr}T00:00:00.000-03:00`),
            endExclusive: new Date(`${addDaysToDateString(todayStr, 1)}T00:00:00.000-03:00`),
        };
    }

    // Busca direta pelo ID da comanda encontra o pedido em todo o histórico quando nenhum filtro temporal explícito é informado
    if (filters.orderId || filters.searchOrderId) {
        return { mode: 'all' };
    }

    return {
        mode: 'today',
        date: todayStr,
        start: new Date(`${todayStr}T00:00:00.000-03:00`),
        endExclusive: new Date(`${addDaysToDateString(todayStr, 1)}T00:00:00.000-03:00`),
    };
}

function buildCustomerFullTextCondition(term) {
    const booleanQuery = buildFullTextBooleanQuery(term);
    if (!booleanQuery) return null;
    const escapedQuery = dataSource.sequelize.escape(booleanQuery);
    return dataSource.sequelize.literal(
        `MATCH(\`Customer\`.\`name\`) AGAINST (${escapedQuery} IN BOOLEAN MODE)`
    );
}

// Monta as opções de consulta Sequelize para GET /pedidos/ respeitando anti-IDOR, busca FULLTEXT e filtro temporal
function buildOrderListQueryOptions({ customerId = null, filters = {}, now = new Date() } = {}) {
    const andConditions = [];

    if (customerId !== null && customerId !== undefined) {
        andConditions.push({ customer_id: Number(customerId) });
    }

    if (filters.orderId) {
        andConditions.push({ id: Number(filters.orderId) });
    }

    if (filters.tableNumber !== undefined && filters.tableNumber !== null && filters.tableNumber !== '') {
        andConditions.push({ table_number: String(filters.tableNumber) });
    }

    if (filters.orderType) {
        andConditions.push({ order_type: filters.orderType });
    }

    if (typeof filters.paid === 'boolean') {
        andConditions.push({ paid: filters.paid });
    }

    if (filters.customerName) {
        const nameCond = buildCustomerFullTextCondition(filters.customerName);
        andConditions.push(nameCond || { id: -1 });
    }

    if (filters.search) {
        const nameCond = buildCustomerFullTextCondition(filters.search);
        if (filters.searchOrderId && nameCond) {
            andConditions.push({
                [Op.or]: [{ id: Number(filters.searchOrderId) }, nameCond],
            });
        } else if (filters.searchOrderId) {
            andConditions.push({ id: Number(filters.searchOrderId) });
        } else if (nameCond) {
            andConditions.push(nameCond);
        } else {
            andConditions.push({ id: -1 });
        }
    }

    const timeFilter = resolveOrderTimeFilter(filters, now);
    const effectiveDateExpr = dataSource.Sequelize.fn(
        'COALESCE',
        dataSource.Sequelize.col('Order.order_date'),
        dataSource.Sequelize.col('Order.createdAt')
    );

    if (timeFilter.mode === 'date' || timeFilter.mode === 'today') {
        andConditions.push(
            dataSource.Sequelize.where(effectiveDateExpr, {
                [Op.gte]: timeFilter.start,
                [Op.lt]: timeFilter.endExclusive,
            })
        );
    } else if (timeFilter.mode === 'hours') {
        andConditions.push(
            dataSource.Sequelize.where(effectiveDateExpr, {
                [Op.gte]: timeFilter.start,
                [Op.lte]: timeFilter.endInclusive,
            })
        );
    }

    return {
        ...(andConditions.length > 0 ? { where: { [Op.and]: andConditions } } : {}),
        include: appendOptionalOrderIncludes([CUSTOMER_PUBLIC_INCLUDE, ADDRESS_PUBLIC_INCLUDE, ORDER_ITEMS_INCLUDE, ORDER_UNIT_ITEMS_INCLUDE]),
        order: [['id', 'ASC']],
        subQuery: false,
    };
}

class OrderServices extends Services {
    constructor() {
        super('Order', {
            createFields: [
                'customer_id',
                'address_id',
                'order_date',
                'order_items_id',
                'total_amount',
                'discount_amount',
                'delivery_fee',
                'delivery_fee_to_be_arranged',
                'delivery_address',
                'order_type',
                'table_number',
                'status',
                'origin',
                'whatsapp_status',
                'whatsapp_error',
                'payment_method',
                'paid',
                'paid_at',
                'notes',
                'is_preorder',
                'preorder_note',
                'change_for',
                'courier_name',
                'estimated_delivery_at',
                'kitchen_printed_at',
                'delivery_printed_at',
                'last_print_error',
            ],
            updateFields: [
                'customer_id',
                'address_id',
                'order_date',
                'order_items_id',
                'total_amount',
                'discount_amount',
                'delivery_fee',
                'delivery_fee_to_be_arranged',
                'delivery_address',
                'order_type',
                'table_number',
                'status',
                'origin',
                'whatsapp_status',
                'whatsapp_error',
                'payment_method',
                'paid',
                'paid_at',
                'notes',
                'is_preorder',
                'preorder_note',
                'change_for',
                'courier_name',
                'estimated_delivery_at',
                'kitchen_printed_at',
                'delivery_printed_at',
                'last_print_error',
            ],
        });
    }

    async createOrderUnitItems(rows, options = {}) {
        if (!Array.isArray(rows) || rows.length === 0) return [];
        return dataSource.Order_unit_item.bulkCreate(rows, options);
    }

    async createOrderAddons(rows, options = {}) {
        if (!Array.isArray(rows) || rows.length === 0 || !dataSource.Order_addon) return [];
        return dataSource.Order_addon.bulkCreate(rows, options);
    }

    async getOpenOrdersForTable(tableNumber, { orderIds = null } = {}) {
        const where = {
            order_type: 'dine_in',
            table_number: String(tableNumber),
            status: { [Op.ne]: 'Cancelado' },
        };
        if (Array.isArray(orderIds) && orderIds.length > 0) {
            where.id = { [Op.in]: orderIds.map(Number) };
        } else {
            where.paid = false;
        }
        return dataSource[this.model].findAll({
            where,
            include: appendOptionalOrderIncludes([
                {
                    model: dataSource.Customer,
                    attributes: {
                        exclude: [
                            'password',
                            'cpf',
                            'reset_code_hash',
                            'reset_expires_at',
                            'reset_attempts',
                            'reset_requested_at',
                        ],
                    },
                },
                ADDRESS_PUBLIC_INCLUDE,
                { model: dataSource.Menu_item },
                ORDER_ITEMS_INCLUDE,
                ORDER_UNIT_ITEMS_INCLUDE,
            ]),
            order: [['id', 'ASC']],
        });
    }

    async getAllRegistries({ pagination = null, filters = {}, now = new Date() } = {}) {
        return this.findPaginatedOrBounded(
            pagination,
            buildOrderListQueryOptions({ filters, now })
        );
    }

    async getOrdersByCustomerId(customerId, { pagination = null, filters = {}, now = new Date() } = {}) {
        return this.findPaginatedOrBounded(
            pagination,
            buildOrderListQueryOptions({ customerId, filters, now })
        );
    }

    async getRegistryById(id) {
        return dataSource[this.model].findByPk(id, {
            include: appendOptionalOrderIncludes([CUSTOMER_WITH_ADDRESSES_INCLUDE, ADDRESS_PUBLIC_INCLUDE, ORDER_ITEMS_INCLUDE, ORDER_UNIT_ITEMS_INCLUDE]),
        });
    }

    // Busca o pedido pelo ID trazendo os dados do cliente (sem senha), endereço de entrega, item principal, order_items, unit_items e order_addons detalhados
    async getOrderWithDetailsById(orderId) {
        return dataSource[this.model].findByPk(orderId, {
            include: appendOptionalOrderIncludes([
                {
                    model: dataSource.Customer,
                    attributes: {
                        exclude: [
                            'password',
                            'cpf',
                            'reset_code_hash',
                            'reset_expires_at',
                            'reset_attempts',
                            'reset_requested_at',
                        ],
                    },
                },
                ADDRESS_PUBLIC_INCLUDE,
                {
                    model: dataSource.Menu_item,
                },
                ORDER_ITEMS_INCLUDE,
                ORDER_UNIT_ITEMS_INCLUDE,
            ]),
        });
    }

    // Retorna todos os IDs de pedidos existentes no banco ordenados de forma crescente
    async getAllOrderIds() {
        const rows = await dataSource[this.model].findAll({
            attributes: ['id'],
            order: [['id', 'ASC']],
            raw: true,
        });
        return rows.map((row) => row.id);
    }

    // Retorna o ID do último pedido pendente aguardando liberação do admin para entrega
    async getLastPendingOrderId() {
        const pendingOrder = await dataSource[this.model].findOne({
            attributes: ['id'],
            where: {
                status: {
                    [Op.notIn]: ['Saiu para entrega', 'Entregue', 'Cancelado'],
                },
            },
            order: [['id', 'DESC']],
            raw: true,
        });
        return pendingOrder ? pendingOrder.id : null;
    }

    // Atualiza o status do pedido para 'Saiu para entrega' e retorna os detalhes completos
    async releaseOrderForDelivery(orderId) {
        const order = await this.getOrderWithDetailsById(orderId);
        if (!order) {
            return { order: null, alreadyDispatched: false };
        }
        if (order.status === 'Cancelado') {
            throw new RequisicaoIncorreta(
                `O pedido #${order.id} está cancelado e não pode ser liberado para entrega.`
            );
        }
        if (order.status === 'Saiu para entrega' || order.status === 'Entregue') {
            return { order, alreadyDispatched: true };
        }

        await order.update({ status: 'Saiu para entrega' });
        return { order, alreadyDispatched: false };
    }

    // Lista pedidos do cliente do mais recente ao mais antigo com itens detalhados, peças unitárias e endereço para a tela de Perfil
    async getOrdersForProfile(customerId) {
        return dataSource[this.model].findAll({
            where: { customer_id: Number(customerId) },
            include: [
                ADDRESS_PUBLIC_INCLUDE,
                {
                    model: dataSource.Menu_item,
                    attributes: ['id', 'name', 'category', 'price', 'stock', 'quantity'],
                },
                ORDER_ITEMS_INCLUDE,
                ORDER_UNIT_ITEMS_INCLUDE,
            ],
            order: [['id', 'DESC']],
        });
    }

    // Calcula os indicadores operacionais e financeiros do restaurante (Horário de Brasília)
    async getDashboardMetrics({ period = 'today', date = null } = {}) {
        const todayStr = toBrtDateString(new Date());
        const todayBounds = getBrtRangeBounds(todayStr, todayStr);

        let startStr = todayStr;
        let endStr = todayStr;
        let filterLabel = 'Hoje';
        let effectivePeriod = period;

        if (date) {
            startStr = date;
            endStr = date;
            filterLabel = `Data ${date}`;
            effectivePeriod = 'date';
        } else if (period === '7d') {
            startStr = addDaysToDateString(todayStr, -6);
            filterLabel = 'Últimos 7 dias';
        } else if (period === '30d') {
            startStr = addDaysToDateString(todayStr, -29);
            filterLabel = 'Últimos 30 dias';
        } else if (period === 'all') {
            startStr = null;
            endStr = null;
            filterLabel = 'Todo o período';
        }

        const periodBounds = getBrtRangeBounds(startStr, endStr);
        const [allOrders, storeStatus] = await Promise.all([
            dataSource[this.model].findAll({
                include: [
                    {
                        model: dataSource.Menu_item,
                        attributes: ['id', 'name', 'category', 'price'],
                    },
                    ORDER_ITEMS_INCLUDE,
                ],
                order: [['id', 'ASC']],
            }),
            storeSettingServices.getStoreStatus(),
        ]);

        const buildBucketSummary = () => ({
            valid_orders: 0,
            total_revenue: 0,
            total_delivery_fees: 0,
            average_ticket: 0,
            pending_orders: 0,
            pending_revenue: 0,
            preorder_count: 0,
            canceled_orders: 0,
        });

        const todaySummary = buildBucketSummary();
        const periodSummary = buildBucketSummary();
        const paymentMap = new Map();
        const comboMap = new Map();
        const originSummary = {
            site: { count: 0, total: 0 },
            pdv: { count: 0, total: 0 },
            whatsapp: { count: 0, total: 0 },
        };

        const accumulateSummary = (bucket, order) => {
            if (order.status === 'Cancelado') {
                bucket.canceled_orders += 1;
                return false;
            }
            const amount = Number(order.total_amount || 0);
            const fee = Number(order.delivery_fee || 0);
            bucket.valid_orders += 1;
            bucket.total_revenue = roundMoney(bucket.total_revenue + amount);
            bucket.total_delivery_fees = roundMoney(bucket.total_delivery_fees + fee);
            if (order.status === 'Pendente') {
                bucket.pending_orders += 1;
                bucket.pending_revenue = roundMoney(bucket.pending_revenue + amount);
            }
            if (order.is_preorder) {
                bucket.preorder_count += 1;
            }
            return true;
        };

        for (const order of allOrders) {
            const rawDate = order.order_date || order.createdAt;
            const orderDate = rawDate instanceof Date ? rawDate : new Date(rawDate);
            if (Number.isNaN(orderDate.getTime())) continue;

            if (orderDate >= todayBounds.start && orderDate <= todayBounds.end) {
                accumulateSummary(todaySummary, order);
            }

            const inSelectedPeriod =
                !periodBounds.start ||
                !periodBounds.end ||
                (orderDate >= periodBounds.start && orderDate <= periodBounds.end);

            if (!inSelectedPeriod) continue;

            const isValid = accumulateSummary(periodSummary, order);
            if (!isValid) continue;

            const method = order.payment_method || 'Não informado';
            const payEntry = paymentMap.get(method) || { method, count: 0, total: 0 };
            payEntry.count += 1;
            payEntry.total = roundMoney(payEntry.total + Number(order.total_amount || 0));
            paymentMap.set(method, payEntry);

            const originKey = originSummary[order.origin] ? order.origin : 'site';
            originSummary[originKey].count += 1;
            originSummary[originKey].total = roundMoney(
                originSummary[originKey].total + Number(order.total_amount || 0)
            );

            const orderItems = Array.isArray(order.order_items) ? order.order_items : [];
            const seenMenuInOrder = new Set();

            if (orderItems.length > 0) {
                for (const oi of orderItems) {
                    const menuId = Number(oi.menu_item_id);
                    if (!menuId) continue;
                    const menu = oi.menuItem || {};
                    const current = comboMap.get(menuId) || {
                        menu_item_id: menuId,
                        name: menu.name || `Item #${menuId}`,
                        category: menu.category || 'Cardápio',
                        total_quantity: 0,
                        order_count: 0,
                        total_revenue: 0,
                    };
                    const qty = Number(oi.quantity || 1);
                    const sub = Number(oi.subtotal || Number(oi.unit_price || 0) * qty);
                    current.total_quantity += qty;
                    current.total_revenue = roundMoney(current.total_revenue + sub);
                    if (!seenMenuInOrder.has(menuId)) {
                        current.order_count += 1;
                        seenMenuInOrder.add(menuId);
                    }
                    comboMap.set(menuId, current);
                }
            } else if (order.order_items_id) {
                const menuId = Number(order.order_items_id);
                const menu = order.Menu_item || {};
                const current = comboMap.get(menuId) || {
                    menu_item_id: menuId,
                    name: menu.name || `Item #${menuId}`,
                    category: menu.category || 'Cardápio',
                    total_quantity: 0,
                    order_count: 0,
                    total_revenue: 0,
                };
                const itemSubtotal = Math.max(0, Number(order.total_amount || 0) - Number(order.delivery_fee || 0));
                current.total_quantity += 1;
                current.order_count += 1;
                current.total_revenue = roundMoney(current.total_revenue + itemSubtotal);
                comboMap.set(menuId, current);
            }
        }

        todaySummary.average_ticket =
            todaySummary.valid_orders > 0
                ? roundMoney(todaySummary.total_revenue / todaySummary.valid_orders)
                : 0;
        periodSummary.average_ticket =
            periodSummary.valid_orders > 0
                ? roundMoney(periodSummary.total_revenue / periodSummary.valid_orders)
                : 0;

        const paymentMethods = Array.from(paymentMap.values())
            .sort((a, b) => b.count - a.count || b.total - a.total)
            .map((entry) => ({
                ...entry,
                percentage:
                    periodSummary.valid_orders > 0
                        ? Number(((entry.count / periodSummary.valid_orders) * 100).toFixed(1))
                        : 0,
            }));

        const popularCombos = Array.from(comboMap.values())
            .sort((a, b) => b.total_quantity - a.total_quantity || b.total_revenue - a.total_revenue)
            .slice(0, 10);

        return {
            restaurant_open: Boolean(storeStatus.is_open),
            today: {
                date_brt: todayStr,
                ...todaySummary,
            },
            period: {
                filter: effectivePeriod,
                label: filterLabel,
                start_date_brt: startStr,
                end_date_brt: endStr,
                ...periodSummary,
            },
            payment_methods: paymentMethods,
            popular_combos: popularCombos,
            origins: originSummary,
        };
    }
}

OrderServices.resolveOrderTimeFilter = resolveOrderTimeFilter;
OrderServices.buildOrderListQueryOptions = buildOrderListQueryOptions;

module.exports = OrderServices;
