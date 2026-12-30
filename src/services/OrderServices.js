const { Op } = require("sequelize");
const Services = require("./Services.js");
const StoreSettingServices = require("./StoreSettingServices.js");
const MarketingInsightsServices = require("./MarketingInsightsServices.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const { buildFullTextBooleanQuery } = require("../middlewares/inputValidator.js");
const {
    isComboMenuItem,
    isUnconfirmedPendingOrder,
    computeOrderQuantityWeight,
    computePopularityScore,
} = require("../cfg/customizationRules.js");
const dataSource = require("../models");

const storeSettingServices = new StoreSettingServices();
const defaultMarketingInsightsServices = new MarketingInsightsServices();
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

function formatBrDate(isoDateStr) {
    if (!isoDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoDateStr)) return isoDateStr || '';
    const [y, m, d] = isoDateStr.split('-');
    return `${d}/${m}/${y}`;
}

function getMonthRangeBrt(todayStr, monthOffset = 0) {
    const [year, month] = todayStr.split('-').map(Number);
    const firstUtc = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
    const lastUtc = new Date(Date.UTC(firstUtc.getUTCFullYear(), firstUtc.getUTCMonth() + 1, 0));
    return {
        start: firstUtc.toISOString().slice(0, 10),
        end: lastUtc.toISOString().slice(0, 10),
    };
}

function countInclusiveDays(startDateStr, endDateStr) {
    if (!startDateStr || !endDateStr) return null;
    const [sy, sm, sd] = startDateStr.split('-').map(Number);
    const [ey, em, ed] = endDateStr.split('-').map(Number);
    const sUtc = Date.UTC(sy, sm - 1, sd);
    const eUtc = Date.UTC(ey, em - 1, ed);
    if (eUtc < sUtc) return 0;
    return Math.round((eUtc - sUtc) / 86400000) + 1;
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
            attributes: ['id', 'name', 'category', 'ingredients', 'price', 'stock'],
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

const COURIER_PUBLIC_INCLUDE = dataSource.Courier
    ? {
        model: dataSource.Courier,
        as: 'courier',
        attributes: ['id', 'name', 'phone', 'is_active', 'is_default'],
        required: false,
    }
    : null;

function appendOptionalOrderIncludes(baseList) {
    const out = [...baseList];
    if (ORDER_ADDONS_INCLUDE) {
        out.push(ORDER_ADDONS_INCLUDE);
    }
    if (COURIER_PUBLIC_INCLUDE) {
        out.push(COURIER_PUBLIC_INCLUDE);
    }
    return out;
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

    const hasPreorderScope = Boolean(filters.preorderScope);
    if (typeof filters.isPreorder === 'boolean') {
        andConditions.push({ is_preorder: filters.isPreorder });
    } else if (hasPreorderScope) {
        andConditions.push({ is_preorder: true });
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

    const effectiveDateExpr = dataSource.Sequelize.fn(
        'COALESCE',
        dataSource.Sequelize.col('Order.order_date'),
        dataSource.Sequelize.col('Order.createdAt')
    );
    const operationalDateExpr = dataSource.Sequelize.fn(
        'COALESCE',
        dataSource.Sequelize.col('Order.scheduled_for'),
        dataSource.Sequelize.col('Order.order_date'),
        dataSource.Sequelize.col('Order.createdAt')
    );

    if (hasPreorderScope) {
        const effectiveNow =
            now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
        const todayStr = toBrtDateString(effectiveNow);
        const todayStart = new Date(`${todayStr}T00:00:00.000-03:00`);
        const tomorrowStart = new Date(`${addDaysToDateString(todayStr, 1)}T00:00:00.000-03:00`);

        if (filters.preorderScope === 'today') {
            andConditions.push({ status: { [Op.ne]: 'Cancelado' } });
            andConditions.push(
                dataSource.Sequelize.where(operationalDateExpr, {
                    [Op.gte]: todayStart,
                    [Op.lt]: tomorrowStart,
                })
            );
        } else if (filters.preorderScope === 'upcoming') {
            andConditions.push({ status: { [Op.notIn]: ['Entregue', 'Cancelado'] } });
            andConditions.push({
                scheduled_for: { [Op.gte]: tomorrowStart },
            });
        } else if (filters.preorderScope === 'active') {
            andConditions.push({ status: { [Op.notIn]: ['Entregue', 'Cancelado'] } });
        }
    } else {
        const timeFilter = resolveOrderTimeFilter(filters, now);
        if (timeFilter.mode === 'date' || timeFilter.mode === 'today') {
            andConditions.push(
                dataSource.Sequelize.where(operationalDateExpr, {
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
    }

    const orderClause =
        hasPreorderScope || filters.isPreorder === true
            ? [
                  [dataSource.Sequelize.literal('CASE WHEN `Order`.`scheduled_for` IS NULL THEN 1 ELSE 0 END'), 'ASC'],
                  ['scheduled_for', 'ASC'],
                  ['id', 'ASC'],
              ]
            : [['id', 'ASC']];

    return {
        ...(andConditions.length > 0 ? { where: { [Op.and]: andConditions } } : {}),
        include: appendOptionalOrderIncludes([CUSTOMER_PUBLIC_INCLUDE, ADDRESS_PUBLIC_INCLUDE, ORDER_ITEMS_INCLUDE, ORDER_UNIT_ITEMS_INCLUDE]),
        order: orderClause,
        subQuery: false,
    };
}

class OrderServices extends Services {
    constructor(options = {}) {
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
                'scheduled_for',
                'preorder_note',
                'change_for',
                'courier_id',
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
                'scheduled_for',
                'preorder_note',
                'change_for',
                'courier_id',
                'courier_name',
                'estimated_delivery_at',
                'kitchen_printed_at',
                'delivery_printed_at',
                'last_print_error',
            ],
        });
        // Injeção de dependências opcionais (DIP) mantendo compatibilidade com instanciação padrão
        this.storeSettingServices = options.storeSettingServices || storeSettingServices;
        this.marketingInsightsServices =
            options.marketingInsightsServices || defaultMarketingInsightsServices;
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
    async getDashboardMetrics({
        period = 'today',
        date = null,
        start_date = null,
        end_date = null,
        churn_days = MarketingInsightsServices.DEFAULT_CHURN_DAYS,
        now = new Date(),
    } = {}) {
        const effectiveNow = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
        const todayStr = toBrtDateString(effectiveNow);
        const todayBounds = getBrtRangeBounds(todayStr, todayStr);
        const recent7dBounds = getBrtRangeBounds(addDaysToDateString(todayStr, -6), todayStr);

        let startStr = todayStr;
        let endStr = todayStr;
        let filterLabel = 'Hoje';
        let effectivePeriod = period;

        if (start_date || end_date) {
            startStr = start_date || end_date;
            endStr = end_date || start_date;
            if (startStr === endStr) {
                effectivePeriod = 'date';
                filterLabel = `Data ${formatBrDate(startStr)}`;
            } else {
                effectivePeriod = 'custom';
                filterLabel = `${formatBrDate(startStr)} até ${formatBrDate(endStr)}`;
            }
        } else if (date) {
            startStr = date;
            endStr = date;
            filterLabel = `Data ${formatBrDate(date)}`;
            effectivePeriod = 'date';
        } else if (period === '7d') {
            startStr = addDaysToDateString(todayStr, -6);
            filterLabel = 'Últimos 7 dias';
        } else if (period === '30d') {
            startStr = addDaysToDateString(todayStr, -29);
            filterLabel = 'Últimos 30 dias';
        } else if (period === 'this_month') {
            const monthRange = getMonthRangeBrt(todayStr, 0);
            startStr = monthRange.start;
            endStr = todayStr;
            filterLabel = 'Este mês';
        } else if (period === 'last_month') {
            const prevRange = getMonthRangeBrt(todayStr, -1);
            startStr = prevRange.start;
            endStr = prevRange.end;
            filterLabel = 'Mês anterior';
        } else if (period === 'all') {
            startStr = null;
            endStr = null;
            filterLabel = 'Todo o período';
        }

        const periodBounds = getBrtRangeBounds(startStr, endStr);
        const dashboardOrderIncludes = [
            {
                model: dataSource.Customer,
                // Carrega password apenas para derivar booleano has_site_account internamente (nunca exposto no JSON)
                attributes: ['id', 'name', 'phone', 'password'],
            },
            ADDRESS_PUBLIC_INCLUDE,
            {
                model: dataSource.Menu_item,
                attributes: ['id', 'name', 'category', 'price', 'stock'],
            },
            ORDER_ITEMS_INCLUDE,
            ORDER_UNIT_ITEMS_INCLUDE,
            ...(ORDER_ADDONS_INCLUDE ? [ORDER_ADDONS_INCLUDE] : []),
            ...(COURIER_PUBLIC_INCLUDE ? [COURIER_PUBLIC_INCLUDE] : []),
        ];
        const [allOrders, storeStatus, closedIfoodMovements, deliveryFees] = await Promise.all([
            dataSource[this.model].findAll({
                include: dashboardOrderIncludes,
                order: [['id', 'ASC']],
            }),
            this.storeSettingServices.getStoreStatus(),
            dataSource.Cash_movement &&
            dataSource.Cash_register &&
            typeof dataSource.Cash_movement.findAll === 'function'
                ? dataSource.Cash_movement.findAll({
                      where: {
                          direction: 'in',
                          is_reversed: false,
                          payment_method: 'iFood',
                      },
                      include: [
                          {
                              model: dataSource.Cash_register,
                              as: 'cashRegister',
                              required: true,
                              where: { status: 'closed' },
                              attributes: ['id', 'opened_at', 'closed_at', 'opened_by_name', 'status'],
                          },
                      ],
                      order: [['id', 'ASC']],
                  })
                : Promise.resolve([]),
            typeof this.marketingInsightsServices.loadDeliveryFees === 'function'
                ? this.marketingInsightsServices.loadDeliveryFees()
                : Promise.resolve([]),
        ]);

        const buildBucketSummary = () => ({
            valid_orders: 0,
            confirmed_orders: 0,
            total_revenue: 0,
            confirmed_revenue: 0,
            ifood_revenue: 0,
            ifood_entries_count: 0,
            ifood_registers_count: 0,
            consolidated_revenue: 0,
            consolidated_confirmed_revenue: 0,
            total_delivery_fees: 0,
            confirmed_delivery_fees: 0,
            confirmed_delivery_fees_count: 0,
            confirmed_delivery_tba_count: 0,
            confirmed_delivery_orders: 0,
            total_discounts: 0,
            confirmed_discounts: 0,
            average_ticket: 0,
            confirmed_average_ticket: 0,
            pending_orders: 0,
            pending_revenue: 0,
            preorder_count: 0,
            canceled_orders: 0,
        });

        const todaySummary = buildBucketSummary();
        const periodSummary = buildBucketSummary();
        const paymentMap = new Map();
        const courierMap = new Map();
        const itemMap = new Map();
        const dailyMap = new Map();
        const periodOrders = [];
        const originSummary = {
            site: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
            pdv: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
            whatsapp: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
        };
        const orderTypeSummary = {
            delivery: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
            pickup: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
            dine_in: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
        };

        const accumulateSummary = (bucket, order) => {
            if (order.status === 'Cancelado') {
                bucket.canceled_orders += 1;
                return false;
            }
            const amount = Number(order.total_amount || 0);
            const fee = Number(order.delivery_fee || 0);
            const discount = Number(order.discount_amount || 0);
            bucket.valid_orders += 1;
            bucket.total_revenue = roundMoney(bucket.total_revenue + amount);
            bucket.total_delivery_fees = roundMoney(bucket.total_delivery_fees + fee);
            bucket.total_discounts = roundMoney(bucket.total_discounts + discount);
            if (order.status === 'Pendente') {
                bucket.pending_orders += 1;
                bucket.pending_revenue = roundMoney(bucket.pending_revenue + amount);
            } else {
                bucket.confirmed_orders += 1;
                bucket.confirmed_revenue = roundMoney(bucket.confirmed_revenue + amount);
                bucket.confirmed_discounts = roundMoney(bucket.confirmed_discounts + discount);
                const resolvedType = order.order_type || 'delivery';
                if (resolvedType === 'delivery') {
                    bucket.confirmed_delivery_orders += 1;
                    if (fee > 0) {
                        bucket.confirmed_delivery_fees_count += 1;
                        bucket.confirmed_delivery_fees = roundMoney(bucket.confirmed_delivery_fees + fee);
                    } else if (order.delivery_fee_to_be_arranged) {
                        bucket.confirmed_delivery_tba_count += 1;
                    }
                }
            }
            if (order.is_preorder) {
                bucket.preorder_count += 1;
            }
            return true;
        };

        const applyRecencyBonus = !['today', '7d', 'date', 'custom'].includes(effectivePeriod);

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
            periodOrders.push(order);

            const orderDateBrt = toBrtDateString(orderDate);
            if (orderDateBrt) {
                let dayBucket = dailyMap.get(orderDateBrt);
                if (!dayBucket) {
                    dayBucket = { date_brt: orderDateBrt, ...buildBucketSummary() };
                    dailyMap.set(orderDateBrt, dayBucket);
                }
                accumulateSummary(dayBucket, order);
            }

            const isValid = accumulateSummary(periodSummary, order);
            if (!isValid) continue;

            const isPending = order.status === 'Pendente';
            const isUnconfirmedForScore = isUnconfirmedPendingOrder(order);
            const orderAmount = Number(order.total_amount || 0);

            const method = order.payment_method || 'Não informado';
            const payEntry = paymentMap.get(method) || { method, count: 0, total: 0, confirmed_count: 0, confirmed_total: 0 };
            payEntry.count += 1;
            payEntry.total = roundMoney(payEntry.total + orderAmount);
            if (!isPending) {
                payEntry.confirmed_count += 1;
                payEntry.confirmed_total = roundMoney(payEntry.confirmed_total + orderAmount);
            }
            paymentMap.set(method, payEntry);

            const originKey = originSummary[order.origin] ? order.origin : 'site';
            originSummary[originKey].count += 1;
            originSummary[originKey].total = roundMoney(originSummary[originKey].total + orderAmount);
            if (!isPending) {
                originSummary[originKey].confirmed_count += 1;
                originSummary[originKey].confirmed_total = roundMoney(originSummary[originKey].confirmed_total + orderAmount);
            }

            const typeKey = orderTypeSummary[order.order_type] ? order.order_type : 'delivery';
            orderTypeSummary[typeKey].count += 1;
            orderTypeSummary[typeKey].total = roundMoney(orderTypeSummary[typeKey].total + orderAmount);
            if (!isPending) {
                orderTypeSummary[typeKey].confirmed_count += 1;
                orderTypeSummary[typeKey].confirmed_total = roundMoney(orderTypeSummary[typeKey].confirmed_total + orderAmount);
            }

            if (!isPending && typeKey === 'delivery') {
                const courierObj = order.courier || null;
                const courierId = order.courier_id ? Number(order.courier_id) : null;
                const courierKey = courierId ? `id:${courierId}` : 'unassigned';
                const courierDisplayName = courierObj && courierObj.name
                    ? courierObj.name
                    : (order.courier_name || 'Sem motoboy atribuído');
                const feeVal = Math.max(0, Number(order.delivery_fee || 0));
                const cEntry = courierMap.get(courierKey) || {
                    courier_id: courierId,
                    name: courierDisplayName,
                    is_default: Boolean(courierObj && courierObj.is_default),
                    deliveries_count: 0,
                    fees_count: 0,
                    total_fees: 0,
                    tba_count: 0,
                };
                cEntry.deliveries_count += 1;
                if (feeVal > 0) {
                    cEntry.fees_count += 1;
                    cEntry.total_fees = roundMoney(cEntry.total_fees + feeVal);
                } else if (order.delivery_fee_to_be_arranged) {
                    cEntry.tba_count += 1;
                }
                courierMap.set(courierKey, cEntry);
            }

            const isRecent7d =
                orderDate >= recent7dBounds.start && orderDate <= todayBounds.end;

            const orderItems = Array.isArray(order.order_items) ? order.order_items : [];
            const orderItemQtyMap = new Map();
            const orderItemRevMap = new Map();
            const orderItemMetaMap = new Map();

            if (orderItems.length > 0) {
                for (const oi of orderItems) {
                    const menuId = Number(oi.menu_item_id);
                    if (!menuId) continue;
                    const menu = oi.menuItem || {};
                    const qty = Math.max(0, Number(oi.quantity || 1));
                    if (qty <= 0) continue;
                    const sub = Number(oi.subtotal || Number(oi.unit_price || menu.price || 0) * qty);
                    orderItemQtyMap.set(menuId, (orderItemQtyMap.get(menuId) || 0) + qty);
                    orderItemRevMap.set(menuId, roundMoney((orderItemRevMap.get(menuId) || 0) + sub));
                    if (!orderItemMetaMap.has(menuId)) {
                        orderItemMetaMap.set(menuId, menu);
                    }
                }
            } else if (order.order_items_id) {
                const menuId = Number(order.order_items_id);
                const menu = order.Menu_item || {};
                const itemSubtotal = Math.max(0, orderAmount - Number(order.delivery_fee || 0));
                orderItemQtyMap.set(menuId, 1);
                orderItemRevMap.set(menuId, roundMoney(itemSubtotal));
                orderItemMetaMap.set(menuId, menu);
            }

            for (const [menuId, qtyInOrder] of orderItemQtyMap.entries()) {
                const menu = orderItemMetaMap.get(menuId) || {};
                const revInOrder = Number(orderItemRevMap.get(menuId) || 0);
                const inStock =
                    menu.stock === null || menu.stock === undefined ? true : Number(menu.stock) > 0;
                const current = itemMap.get(menuId) || {
                    menu_item_id: menuId,
                    name: menu.name || `Item #${menuId}`,
                    category: menu.category || 'Cardápio',
                    is_combo: isComboMenuItem(menu),
                    in_stock: inStock,
                    total_quantity: 0,
                    order_count: 0,
                    total_revenue: 0,
                    confirmed_quantity: 0,
                    confirmed_order_count: 0,
                    confirmed_revenue: 0,
                    pending_quantity: 0,
                    _damped_confirmed_qty: 0,
                    _recent_confirmed_orders: 0,
                    _recent_damped_confirmed_qty: 0,
                };

                current.total_quantity += qtyInOrder;
                current.order_count += 1;
                current.total_revenue = roundMoney(current.total_revenue + revInOrder);

                if (isUnconfirmedForScore) {
                    current.pending_quantity += qtyInOrder;
                } else {
                    const damped = computeOrderQuantityWeight(qtyInOrder);
                    current.confirmed_quantity += qtyInOrder;
                    current.confirmed_order_count += 1;
                    current.confirmed_revenue = roundMoney(current.confirmed_revenue + revInOrder);
                    current._damped_confirmed_qty = Number((current._damped_confirmed_qty + damped).toFixed(4));
                    if (isRecent7d) {
                        current._recent_confirmed_orders += 1;
                        current._recent_damped_confirmed_qty = Number(
                            (current._recent_damped_confirmed_qty + damped).toFixed(4)
                        );
                    }
                }
                itemMap.set(menuId, current);
            }
        }

        const finalizeAverages = (bucket) => {
            bucket.average_ticket =
                bucket.valid_orders > 0
                    ? roundMoney(bucket.total_revenue / bucket.valid_orders)
                    : 0;
            bucket.confirmed_average_ticket =
                bucket.confirmed_orders > 0
                    ? roundMoney(bucket.confirmed_revenue / bucket.confirmed_orders)
                    : 0;
            bucket.consolidated_revenue = roundMoney(
                Number(bucket.total_revenue || 0) + Number(bucket.ifood_revenue || 0)
            );
            bucket.consolidated_confirmed_revenue = roundMoney(
                Number(bucket.confirmed_revenue || 0) + Number(bucket.ifood_revenue || 0)
            );
        };

        // Consolida entradas iFood exclusivamente de caixas já fechados (atribuídas à data de fechamento em BRT)
        const todayIfoodRegisterIds = new Set();
        const periodIfoodRegisterIds = new Set();
        const dailyIfoodRegisterSets = new Map();
        const closedIfoodRegistersMap = new Map();

        for (const rawMov of Array.isArray(closedIfoodMovements) ? closedIfoodMovements : []) {
            const mov = typeof rawMov?.toJSON === 'function' ? rawMov.toJSON() : rawMov;
            if (!mov || mov.is_reversed || mov.direction !== 'in') continue;
            if (String(mov.payment_method || '').trim().toLowerCase() !== 'ifood') continue;
            const reg = mov.cashRegister || null;
            if (!reg || reg.status !== 'closed') continue;

            const amt = roundMoney(mov.amount);
            if (amt <= 0) continue;

            const rawClosedAt = reg.closed_at || mov.createdAt;
            const closedAtDate = rawClosedAt instanceof Date ? rawClosedAt : new Date(rawClosedAt);
            if (Number.isNaN(closedAtDate.getTime())) continue;

            const regId = Number(reg.id || mov.cash_register_id || 0);

            if (closedAtDate >= todayBounds.start && closedAtDate <= todayBounds.end) {
                todaySummary.ifood_revenue = roundMoney(todaySummary.ifood_revenue + amt);
                todaySummary.ifood_entries_count += 1;
                if (regId > 0) todayIfoodRegisterIds.add(regId);
            }

            const inSelectedPeriod =
                !periodBounds.start ||
                !periodBounds.end ||
                (closedAtDate >= periodBounds.start && closedAtDate <= periodBounds.end);

            if (!inSelectedPeriod) continue;

            periodSummary.ifood_revenue = roundMoney(periodSummary.ifood_revenue + amt);
            periodSummary.ifood_entries_count += 1;
            if (regId > 0) periodIfoodRegisterIds.add(regId);

            const closedDateBrt = toBrtDateString(closedAtDate);
            if (closedDateBrt) {
                let dayBucket = dailyMap.get(closedDateBrt);
                if (!dayBucket) {
                    dayBucket = { date_brt: closedDateBrt, ...buildBucketSummary() };
                    dailyMap.set(closedDateBrt, dayBucket);
                }
                dayBucket.ifood_revenue = roundMoney(dayBucket.ifood_revenue + amt);
                dayBucket.ifood_entries_count += 1;
                let dayRegSet = dailyIfoodRegisterSets.get(closedDateBrt);
                if (!dayRegSet) {
                    dayRegSet = new Set();
                    dailyIfoodRegisterSets.set(closedDateBrt, dayRegSet);
                }
                if (regId > 0) dayRegSet.add(regId);
                dayBucket.ifood_registers_count = dayRegSet.size;
            }

            let regSummary = closedIfoodRegistersMap.get(regId);
            if (!regSummary) {
                regSummary = {
                    cash_register_id: regId,
                    closed_at: closedAtDate.toISOString(),
                    closed_date_brt: closedDateBrt,
                    opened_by_name: String(reg.opened_by_name || 'Admin'),
                    entries_count: 0,
                    total: 0,
                    entries: [],
                };
                closedIfoodRegistersMap.set(regId, regSummary);
            }
            regSummary.entries_count += 1;
            regSummary.total = roundMoney(regSummary.total + amt);
            regSummary.entries.push({
                id: mov.id ? Number(mov.id) : null,
                description: String(mov.description || 'Repasse iFood'),
                amount: amt,
                created_at: mov.createdAt ? new Date(mov.createdAt).toISOString() : closedAtDate.toISOString(),
            });
        }

        todaySummary.ifood_registers_count = todayIfoodRegisterIds.size;
        periodSummary.ifood_registers_count = periodIfoodRegisterIds.size;

        finalizeAverages(todaySummary);
        finalizeAverages(periodSummary);

        const closedIfoodRegisters = Array.from(closedIfoodRegistersMap.values()).sort((a, b) =>
            b.closed_at > a.closed_at ? 1 : b.closed_at < a.closed_at ? -1 : b.cash_register_id - a.cash_register_id
        );

        for (const key of Object.keys(originSummary)) {
            originSummary[key].percentage =
                periodSummary.valid_orders > 0
                    ? Number(((originSummary[key].count / periodSummary.valid_orders) * 100).toFixed(1))
                    : 0;
        }
        originSummary.ifood = {
            count: periodSummary.ifood_entries_count,
            total: periodSummary.ifood_revenue,
            confirmed_count: periodSummary.ifood_entries_count,
            confirmed_total: periodSummary.ifood_revenue,
            registers_count: periodSummary.ifood_registers_count,
            percentage: 0,
            revenue_share:
                periodSummary.consolidated_revenue > 0
                    ? Number(((periodSummary.ifood_revenue / periodSummary.consolidated_revenue) * 100).toFixed(1))
                    : 0,
        };
        for (const key of Object.keys(orderTypeSummary)) {
            orderTypeSummary[key].percentage =
                periodSummary.valid_orders > 0
                    ? Number(((orderTypeSummary[key].count / periodSummary.valid_orders) * 100).toFixed(1))
                    : 0;
        }

        const paymentMethods = Array.from(paymentMap.values())
            .sort((a, b) => b.count - a.count || b.total - a.total)
            .map((entry) => ({
                ...entry,
                percentage:
                    periodSummary.valid_orders > 0
                        ? Number(((entry.count / periodSummary.valid_orders) * 100).toFixed(1))
                        : 0,
            }));

        const allRankedItemsRaw = Array.from(itemMap.values()).map((entry) => {
            const popularityScore = computePopularityScore({
                orderCount: entry.confirmed_order_count,
                dampedQty: entry._damped_confirmed_qty,
                recentOrderCount: entry._recent_confirmed_orders,
                recentDampedQty: entry._recent_damped_confirmed_qty,
                applyRecencyBonus,
            });
            const {
                _damped_confirmed_qty,
                _recent_confirmed_orders,
                _recent_damped_confirmed_qty,
                ...clean
            } = entry;
            return {
                ...clean,
                popularity_score: popularityScore,
            };
        });

        const sortRankedItems = (a, b) =>
            b.popularity_score - a.popularity_score ||
            b.confirmed_revenue - a.confirmed_revenue ||
            b.total_quantity - a.total_quantity ||
            b.total_revenue - a.total_revenue ||
            a.menu_item_id - b.menu_item_id;

        const attachSharePercent = (list) => {
            const totalConfirmedUnits = list.reduce((acc, it) => acc + Number(it.confirmed_quantity || 0), 0);
            const denom =
                totalConfirmedUnits > 0
                    ? totalConfirmedUnits
                    : list.reduce((acc, it) => acc + Number(it.total_quantity || 0), 0);
            return list.map((it) => {
                const numerator = totalConfirmedUnits > 0 ? Number(it.confirmed_quantity || 0) : Number(it.total_quantity || 0);
                return {
                    ...it,
                    share_percent: denom > 0 ? Number(((numerator / denom) * 100).toFixed(1)) : 0,
                };
            });
        };

        const comboCandidates = allRankedItemsRaw.filter((it) => it.is_combo).sort(sortRankedItems);
        const popularCombos = attachSharePercent(comboCandidates).slice(0, 20);
        const popularItems = attachSharePercent([...allRankedItemsRaw].sort(sortRankedItems)).slice(0, 50);

        const dailySales = Array.from(dailyMap.values())
            .map((dayBucket) => {
                finalizeAverages(dayBucket);
                return dayBucket;
            })
            .sort((a, b) => (b.date_brt > a.date_brt ? 1 : b.date_brt < a.date_brt ? -1 : 0));

        const daysCount =
            startStr && endStr ? countInclusiveDays(startStr, endStr) : dailySales.length;

        const byCourier = Array.from(courierMap.values()).sort((a, b) => {
            if (Boolean(a.courier_id) !== Boolean(b.courier_id)) {
                return a.courier_id ? -1 : 1;
            }
            return (
                b.total_fees - a.total_fees ||
                b.fees_count - a.fees_count ||
                b.deliveries_count - a.deliveries_count ||
                String(a.name).localeCompare(String(b.name), 'pt-BR')
            );
        });

        const marketingInsights =
            this.marketingInsightsServices && typeof this.marketingInsightsServices.computeInsights === 'function'
                ? this.marketingInsightsServices.computeInsights({
                      allOrders,
                      periodOrders,
                      deliveryFees,
                      now: effectiveNow,
                      churnDays: churn_days,
                  })
                : null;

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
                days_count: daysCount,
                apply_recency_bonus: applyRecencyBonus,
                ...periodSummary,
            },
            payment_methods: paymentMethods,
            popular_combos: popularCombos,
            popular_items: popularItems,
            origins: originSummary,
            order_types: orderTypeSummary,
            daily_sales: dailySales,
            ifood: {
                today_total: todaySummary.ifood_revenue,
                today_entries_count: todaySummary.ifood_entries_count,
                today_registers_count: todaySummary.ifood_registers_count,
                period_total: periodSummary.ifood_revenue,
                period_entries_count: periodSummary.ifood_entries_count,
                period_registers_count: periodSummary.ifood_registers_count,
                closed_registers: closedIfoodRegisters,
            },
            motoboy_fees: {
                today_fees_count: todaySummary.confirmed_delivery_fees_count,
                today_total_amount: todaySummary.confirmed_delivery_fees,
                today_tba_count: todaySummary.confirmed_delivery_tba_count,
                today_deliveries_count: todaySummary.confirmed_delivery_orders,
                period_fees_count: periodSummary.confirmed_delivery_fees_count,
                period_total_amount: periodSummary.confirmed_delivery_fees,
                period_tba_count: periodSummary.confirmed_delivery_tba_count,
                period_deliveries_count: periodSummary.confirmed_delivery_orders,
                by_courier: byCourier,
            },
            ...(marketingInsights ? { marketing_insights: marketingInsights } : {}),
        };
    }
}

OrderServices.resolveOrderTimeFilter = resolveOrderTimeFilter;
OrderServices.buildOrderListQueryOptions = buildOrderListQueryOptions;

module.exports = OrderServices;
