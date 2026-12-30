'use strict';

const dataSource = require('../models');
const {
    VITORIA_NEIGHBORHOODS,
    normalizeLocationName,
    buildNeighborhoodLookupCandidates,
} = require('../cfg/deliveryFeeCatalog.js');
const { isUnconfirmedPendingOrder } = require('../cfg/customizationRules.js');

const DEFAULT_CHURN_DAYS = 25;
const MIN_CHURN_DAYS = 7;
const MAX_CHURN_DAYS = 180;
const CHURN_MIN_ORDERS = 2;

const DEFAULT_LIMITS = Object.freeze({
    neighborhoods: 15,
    popularUnits: 15,
    popularCustomizations: 20,
    vipCustomers: 10,
    churnRiskCustomers: 15,
    silentAccounts: 10,
});

const WEEKDAY_LABELS = Object.freeze([
    'Domingo',
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado',
]);

const CUSTOMIZATION_TYPE_LABELS = Object.freeze({
    standalone_addon: 'Adicional avulso',
    big_hot_jelly: 'Geleia Big Hot',
    yakisoba_flavor: 'Sabor Yakisoba',
    yakisoba_remove_veg: 'Remoção Yakisoba',
    paid_group_topping: 'Cobertura paga',
    extra_piece: 'Complemento extra',
    swap: 'Troca de complemento',
    remove: 'Remoção de complemento',
});

const BRT_PARTS_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
});

function roundMoney(value) {
    const num = Number(value || 0);
    return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
}

function toPlainObject(record) {
    if (!record || typeof record !== 'object') return null;
    return typeof record.toJSON === 'function' ? record.toJSON() : record;
}

function getBrtDateAndHour(value) {
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return null;
    const parts = BRT_PARTS_FORMATTER.formatToParts(dt);
    const map = {};
    for (const part of parts) {
        if (part.type !== 'literal') map[part.type] = part.value;
    }
    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    const hour = Number(map.hour);
    const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    return {
        date: dt,
        dayOfWeek,
        hour: Number.isInteger(hour) ? hour : 0,
        utcDayMs: Date.UTC(year, month - 1, day),
    };
}

function formatHourRangeLabel(hour) {
    const hh = String(hour).padStart(2, '0');
    return `${hh}h–${hh}h59`;
}

// Serviço dedicado (SRP/DIP) para agregar métricas de Inteligência de Marketing e CRM do Dashboard Admin
class MarketingInsightsServices {
    constructor(options = {}) {
        this.models = options.models || dataSource;
        this.deliveryFeeMatcher = options.deliveryFeeMatcher || {
            normalizeLocationName,
            buildNeighborhoodLookupCandidates,
            fallbackVitoriaNeighborhoods: VITORIA_NEIGHBORHOODS,
        };
        this.isUnconfirmedOrderFn =
            typeof options.isUnconfirmedOrderFn === 'function'
                ? options.isUnconfirmedOrderFn
                : isUnconfirmedPendingOrder;
        this.limits = { ...DEFAULT_LIMITS, ...(options.limits || {}) };
    }

    // Carrega tabela de taxas/regionais sem derrubar execuções offline nem abrir pool MySQL quando Order.findAll estiver mockado
    async loadDeliveryFees() {
        const DeliveryFeeModel = this.models && this.models.Delivery_fee;
        if (!DeliveryFeeModel || typeof DeliveryFeeModel.findAll !== 'function') {
            return [];
        }
        const seqBaseFindAll =
            this.models && this.models.Sequelize && this.models.Sequelize.Model
                ? this.models.Sequelize.Model.findAll
                : null;
        if (
            seqBaseFindAll &&
            this.models.Order &&
            typeof this.models.Order.findAll === 'function' &&
            this.models.Order.findAll !== seqBaseFindAll &&
            DeliveryFeeModel.findAll === seqBaseFindAll
        ) {
            return [];
        }
        try {
            const include =
                this.models && this.models.City
                    ? [
                          {
                              model: this.models.City,
                              as: 'city',
                              attributes: ['id', 'name', 'normalized_name', 'state'],
                          },
                      ]
                    : [];
            return await DeliveryFeeModel.findAll({
                attributes: ['id', 'neighborhood', 'normalized_neighborhood', 'region', 'fee'],
                include,
                order: [['id', 'ASC']],
            });
        } catch (_err) {
            return [];
        }
    }

    computeInsights({
        allOrders = [],
        periodOrders = [],
        deliveryFees = [],
        now = new Date(),
        churnDays = DEFAULT_CHURN_DAYS,
    } = {}) {
        const effectiveNow = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
        const thresholdDays = this._normalizeChurnDays(churnDays);

        const effectivePeriodOrders = (Array.isArray(periodOrders) ? periodOrders : [])
            .map(toPlainObject)
            .filter((order) => this._isEffectiveOrder(order));

        const effectiveAllOrders = (Array.isArray(allOrders) ? allOrders : [])
            .map(toPlainObject)
            .filter((order) => this._isEffectiveOrder(order));

        const regionLookup = this._buildRegionLookup(deliveryFees);
        const neighborhoods = this._buildNeighborhoodRanking(effectivePeriodOrders, regionLookup);
        const popularUnits = this._buildUnitItemsRanking(effectivePeriodOrders);
        const popularCustomizations = this._buildCustomizationsRanking(effectivePeriodOrders);
        const temporal = this._buildTemporalPatterns(effectivePeriodOrders);
        const customerCrm = this._buildCustomerCrm(effectiveAllOrders, effectiveNow, thresholdDays);

        return {
            neighborhoods,
            popular_units: popularUnits,
            popular_customizations: popularCustomizations,
            peak_hours: temporal.peak_hours,
            peak_hour: temporal.peak_hour,
            weekdays: temporal.weekdays,
            peak_weekday: temporal.peak_weekday,
            customer_crm: customerCrm,
        };
    }

    _normalizeChurnDays(rawValue) {
        const parsed = Number(rawValue);
        if (!Number.isInteger(parsed) || parsed < MIN_CHURN_DAYS || parsed > MAX_CHURN_DAYS) {
            return DEFAULT_CHURN_DAYS;
        }
        return parsed;
    }

    _isEffectiveOrder(order) {
        if (!order || order.status === 'Cancelado') return false;
        if (this.isUnconfirmedOrderFn(order)) return false;
        return true;
    }

    _buildRegionLookup(deliveryFees) {
        const map = new Map();
        const { normalizeLocationName: normLoc, buildNeighborhoodLookupCandidates: buildCandidates } =
            this.deliveryFeeMatcher;

        const register = (cityName, neighborhoodName, region) => {
            if (!region) return;
            const normCity = normLoc(cityName);
            const candidates = buildCandidates(neighborhoodName);
            if (!normCity || candidates.length === 0) return;
            for (const cand of candidates) {
                const key = `${normCity}::${cand}`;
                if (!map.has(key)) map.set(key, String(region));
            }
        };

        for (const rawFee of Array.isArray(deliveryFees) ? deliveryFees : []) {
            const fee = toPlainObject(rawFee);
            if (!fee) continue;
            const cityObj = toPlainObject(fee.city);
            const cityName = (cityObj && (cityObj.name || cityObj.normalized_name)) || 'Vitória';
            register(cityName, fee.neighborhood || fee.normalized_neighborhood || '', fee.region);
        }

        // Fallback estático oficial de Vitória/ES caso a tabela não tenha sido carregada em contexto offline
        if (map.size === 0 && Array.isArray(this.deliveryFeeMatcher.fallbackVitoriaNeighborhoods)) {
            for (const item of this.deliveryFeeMatcher.fallbackVitoriaNeighborhoods) {
                register('Vitória', item.neighborhood, item.region);
            }
        }

        return map;
    }

    _resolveRegion(cityName, neighborhoodName, regionLookup) {
        if (!cityName || !neighborhoodName) return null;
        const normCity = this.deliveryFeeMatcher.normalizeLocationName(cityName);
        if (!normCity) return null;
        const candidates = this.deliveryFeeMatcher.buildNeighborhoodLookupCandidates(neighborhoodName);
        for (const cand of candidates) {
            const region = regionLookup.get(`${normCity}::${cand}`);
            if (region) return region;
        }
        return null;
    }

    _buildNeighborhoodRanking(orders, regionLookup) {
        const bucketMap = new Map();
        let totalDeliveries = 0;

        for (const order of orders) {
            const orderType = order.order_type || 'delivery';
            if (orderType !== 'delivery') continue;

            totalDeliveries += 1;
            const addr = toPlainObject(order.deliveryAddressRecord);
            const rawCity = addr && addr.cidade ? String(addr.cidade).trim() : '';
            const rawNeighborhood = addr && addr.bairro ? String(addr.bairro).trim() : '';

            const city = rawCity || 'Não informada';
            const neighborhood = rawNeighborhood || 'Não informado';
            const normCity = this.deliveryFeeMatcher.normalizeLocationName(city) || 'nao informada';
            const normBairro = this.deliveryFeeMatcher.normalizeLocationName(neighborhood) || 'nao informado';
            const key = `${normCity}::${normBairro}`;

            const region =
                rawCity && rawNeighborhood
                    ? this._resolveRegion(rawCity, rawNeighborhood, regionLookup)
                    : null;

            const entry = bucketMap.get(key) || {
                city,
                neighborhood,
                region,
                orders_count: 0,
                revenue: 0,
                delivery_fee_total: 0,
            };

            entry.orders_count += 1;
            entry.revenue = roundMoney(entry.revenue + Number(order.total_amount || 0));
            entry.delivery_fee_total = roundMoney(entry.delivery_fee_total + Math.max(0, Number(order.delivery_fee || 0)));
            if (!entry.region && region) entry.region = region;
            bucketMap.set(key, entry);
        }

        return Array.from(bucketMap.values())
            .map((entry) => ({
                city: entry.city,
                neighborhood: entry.neighborhood,
                region: entry.region || null,
                orders_count: entry.orders_count,
                revenue: entry.revenue,
                average_ticket: entry.orders_count > 0 ? roundMoney(entry.revenue / entry.orders_count) : 0,
                average_delivery_fee:
                    entry.orders_count > 0 ? roundMoney(entry.delivery_fee_total / entry.orders_count) : 0,
                share_percent:
                    totalDeliveries > 0
                        ? Number(((entry.orders_count / totalDeliveries) * 100).toFixed(1))
                        : 0,
            }))
            .sort(
                (a, b) =>
                    b.revenue - a.revenue ||
                    b.orders_count - a.orders_count ||
                    a.neighborhood.localeCompare(b.neighborhood, 'pt-BR')
            )
            .slice(0, this.limits.neighborhoods);
    }

    _buildUnitItemsRanking(orders) {
        const unitMap = new Map();
        let totalUnitsSold = 0;

        for (const order of orders) {
            const unitItems = Array.isArray(order.unit_items) ? order.unit_items : [];
            const seenInOrder = new Set();

            for (const rawUi of unitItems) {
                const ui = toPlainObject(rawUi);
                if (!ui) continue;
                const qty = Math.max(0, Number(ui.quantity || 0));
                if (qty <= 0) continue;

                const name = String(ui.name || '').trim() || `Peça #${ui.unit_id || '?'}`;
                const category = String(ui.category || 'Peças').trim();
                const key = `${category.toLowerCase()}::${name.toLowerCase()}`;
                const sub = roundMoney(
                    ui.subtotal !== undefined && ui.subtotal !== null
                        ? ui.subtotal
                        : Number(ui.unit_price || 0) * qty
                );

                const entry = unitMap.get(key) || {
                    unit_id: ui.unit_id ? Number(ui.unit_id) : null,
                    name,
                    category,
                    order_count: 0,
                    total_quantity: 0,
                    revenue: 0,
                };

                entry.total_quantity += qty;
                entry.revenue = roundMoney(entry.revenue + sub);
                if (!seenInOrder.has(key)) {
                    entry.order_count += 1;
                    seenInOrder.add(key);
                }
                totalUnitsSold += qty;
                unitMap.set(key, entry);
            }
        }

        return Array.from(unitMap.values())
            .map((entry) => ({
                ...entry,
                share_percent:
                    totalUnitsSold > 0
                        ? Number(((entry.total_quantity / totalUnitsSold) * 100).toFixed(1))
                        : 0,
            }))
            .sort(
                (a, b) =>
                    b.order_count - a.order_count ||
                    b.revenue - a.revenue ||
                    b.total_quantity - a.total_quantity ||
                    a.name.localeCompare(b.name, 'pt-BR')
            )
            .slice(0, this.limits.popularUnits);
    }

    _buildCustomizationsRanking(orders) {
        const custMap = new Map();

        const accumulate = (seenInOrder, { type, name, quantity, revenue }) => {
            const cleanName = String(name || '').trim();
            if (!cleanName) return;
            const cleanType = String(type || 'other').trim();
            const qty = Math.max(1, Number(quantity || 1));
            const rev = roundMoney(revenue || 0);
            const key = `${cleanType}::${cleanName.toLowerCase()}`;

            const entry = custMap.get(key) || {
                type: cleanType,
                type_label: CUSTOMIZATION_TYPE_LABELS[cleanType] || cleanType,
                name: cleanName,
                order_count: 0,
                total_quantity: 0,
                revenue: 0,
            };

            entry.total_quantity += qty;
            entry.revenue = roundMoney(entry.revenue + rev);
            if (!seenInOrder.has(key)) {
                entry.order_count += 1;
                seenInOrder.add(key);
            }
            custMap.set(key, entry);
        };

        for (const order of orders) {
            const seenInOrder = new Set();

            const addons = Array.isArray(order.order_addons) ? order.order_addons : [];
            for (const rawAddon of addons) {
                const addon = toPlainObject(rawAddon);
                if (!addon) continue;
                const qty = Math.max(1, Number(addon.quantity || 1));
                const sub =
                    addon.subtotal !== undefined && addon.subtotal !== null
                        ? addon.subtotal
                        : Number(addon.unit_price || 0) * qty;
                accumulate(seenInOrder, {
                    type: 'standalone_addon',
                    name: addon.name,
                    quantity: qty,
                    revenue: sub,
                });
            }

            const items = Array.isArray(order.order_items) ? order.order_items : [];
            for (const rawItem of items) {
                const item = toPlainObject(rawItem);
                if (!item || !Array.isArray(item.customizations)) continue;
                const itemQty = Math.max(1, Number(item.quantity || 1));

                for (const rawCust of item.customizations) {
                    const cust = toPlainObject(rawCust);
                    if (!cust || !cust.customization_type) continue;
                    const displayName =
                        cust.selected_option_name ||
                        (cust.customization_type === 'remove' && cust.original_option_name
                            ? `Sem ${cust.original_option_name}`
                            : null);
                    if (!displayName) continue;

                    const custQty = Math.max(1, Number(cust.quantity || 1)) * itemQty;
                    const custRev = roundMoney(Number(cust.subtotal || 0) * itemQty);
                    accumulate(seenInOrder, {
                        type: cust.customization_type,
                        name: displayName,
                        quantity: custQty,
                        revenue: custRev,
                    });
                }
            }
        }

        return Array.from(custMap.values())
            .sort(
                (a, b) =>
                    b.order_count - a.order_count ||
                    b.revenue - a.revenue ||
                    b.total_quantity - a.total_quantity ||
                    a.name.localeCompare(b.name, 'pt-BR')
            )
            .slice(0, this.limits.popularCustomizations);
    }

    _buildTemporalPatterns(orders) {
        const hourMap = new Map();
        const weekdays = WEEKDAY_LABELS.map((label, idx) => ({
            day_of_week: idx,
            label,
            orders_count: 0,
            revenue: 0,
            average_ticket: 0,
        }));

        for (const order of orders) {
            const parts = getBrtDateAndHour(order.order_date || order.createdAt);
            if (!parts) continue;
            const amount = Number(order.total_amount || 0);

            const hEntry = hourMap.get(parts.hour) || {
                hour: parts.hour,
                label: formatHourRangeLabel(parts.hour),
                orders_count: 0,
                revenue: 0,
            };
            hEntry.orders_count += 1;
            hEntry.revenue = roundMoney(hEntry.revenue + amount);
            hourMap.set(parts.hour, hEntry);

            const wEntry = weekdays[parts.dayOfWeek];
            if (wEntry) {
                wEntry.orders_count += 1;
                wEntry.revenue = roundMoney(wEntry.revenue + amount);
            }
        }

        const totalValid = orders.length;
        const peakHours = Array.from(hourMap.values())
            .map((h) => ({
                ...h,
                average_ticket: h.orders_count > 0 ? roundMoney(h.revenue / h.orders_count) : 0,
                share_percent:
                    totalValid > 0 ? Number(((h.orders_count / totalValid) * 100).toFixed(1)) : 0,
            }))
            .sort((a, b) => a.hour - b.hour);

        let peakHour = null;
        for (const h of peakHours) {
            if (
                !peakHour ||
                h.orders_count > peakHour.orders_count ||
                (h.orders_count === peakHour.orders_count && h.revenue > peakHour.revenue)
            ) {
                peakHour = h;
            }
        }

        let peakWeekday = null;
        for (const w of weekdays) {
            w.average_ticket = w.orders_count > 0 ? roundMoney(w.revenue / w.orders_count) : 0;
            w.share_percent =
                totalValid > 0 ? Number(((w.orders_count / totalValid) * 100).toFixed(1)) : 0;
            if (
                w.orders_count > 0 &&
                (!peakWeekday ||
                    w.orders_count > peakWeekday.orders_count ||
                    (w.orders_count === peakWeekday.orders_count && w.revenue > peakWeekday.revenue))
            ) {
                peakWeekday = w;
            }
        }

        return {
            peak_hours: peakHours,
            peak_hour: peakHour,
            weekdays,
            peak_weekday: peakWeekday,
        };
    }

    _buildCustomerCrm(allOrders, now, churnDays) {
        const nowParts = getBrtDateAndHour(now) || getBrtDateAndHour(new Date());
        const customerMap = new Map();

        for (const order of allOrders) {
            const customer = toPlainObject(order.Customer);
            const customerId = Number((customer && customer.id) || order.customer_id || 0);
            if (!customerId) continue;

            const orderDt = new Date(order.order_date || order.createdAt);
            const orderTime = Number.isNaN(orderDt.getTime()) ? null : orderDt;

            let entry = customerMap.get(customerId);
            if (!entry) {
                const rawPhone = customer && customer.phone ? String(customer.phone).trim() : null;
                entry = {
                    customer_id: customerId,
                    name: (customer && customer.name ? String(customer.name).trim() : '') || `Cliente #${customerId}`,
                    phone: rawPhone || null,
                    has_site_account: Boolean(customer && customer.password),
                    orders_count: 0,
                    total_spent: 0,
                    last_order_date: null,
                    itemCounts: new Map(),
                };
                customerMap.set(customerId, entry);
            } else if (customer) {
                if (!entry.phone && customer.phone) entry.phone = String(customer.phone).trim();
                if (!entry.has_site_account && customer.password) entry.has_site_account = true;
            }

            entry.orders_count += 1;
            entry.total_spent = roundMoney(entry.total_spent + Number(order.total_amount || 0));
            if (orderTime && (!entry.last_order_date || orderTime.getTime() > entry.last_order_date.getTime())) {
                entry.last_order_date = orderTime;
            }

            this._accumulateFavoriteItems(entry.itemCounts, order);
        }

        const profiles = Array.from(customerMap.values()).map((entry) => {
            const lastParts = entry.last_order_date ? getBrtDateAndHour(entry.last_order_date) : null;
            const daysSinceLast =
                lastParts && nowParts
                    ? Math.max(0, Math.round((nowParts.utcDayMs - lastParts.utcDayMs) / 86400000))
                    : 0;

            return {
                customer_id: entry.customer_id,
                name: entry.name,
                phone: entry.phone,
                has_site_account: entry.has_site_account,
                orders_count: entry.orders_count,
                total_spent: entry.total_spent,
                average_ticket: entry.orders_count > 0 ? roundMoney(entry.total_spent / entry.orders_count) : 0,
                last_order_at: entry.last_order_date ? entry.last_order_date.toISOString() : null,
                days_since_last_order: daysSinceLast,
                favorite_item: this._pickFavoriteItem(entry.itemCounts),
            };
        });

        const sortByLtv = (a, b) =>
            b.total_spent - a.total_spent ||
            b.orders_count - a.orders_count ||
            a.customer_id - b.customer_id;

        const vipCustomers = [...profiles].sort(sortByLtv).slice(0, this.limits.vipCustomers);

        const churnRiskCustomers = profiles
            .filter((p) => p.orders_count >= CHURN_MIN_ORDERS && p.days_since_last_order >= churnDays)
            .sort(sortByLtv)
            .slice(0, this.limits.churnRiskCustomers);

        const silentAll = profiles
            .filter((p) => !p.has_site_account && Boolean(p.phone))
            .sort(sortByLtv);

        return {
            churn_days_threshold: churnDays,
            vip_customers: vipCustomers,
            churn_risk_customers: churnRiskCustomers,
            silent_accounts: {
                total_count: silentAll.length,
                customers: silentAll.slice(0, this.limits.silentAccounts),
            },
        };
    }

    _accumulateFavoriteItems(itemCounts, order) {
        const items = Array.isArray(order.order_items) ? order.order_items : [];
        if (items.length > 0) {
            for (const rawItem of items) {
                const oi = toPlainObject(rawItem);
                if (!oi) continue;
                const menu = toPlainObject(oi.menuItem);
                const name = menu && menu.name ? String(menu.name).trim() : null;
                if (!name) continue;
                const qty = Math.max(1, Number(oi.quantity || 1));
                itemCounts.set(name, (itemCounts.get(name) || 0) + qty);
            }
            return;
        }

        const legacyMenu = toPlainObject(order.Menu_item);
        if (legacyMenu && legacyMenu.name) {
            const name = String(legacyMenu.name).trim();
            itemCounts.set(name, (itemCounts.get(name) || 0) + 1);
            return;
        }

        const unitItems = Array.isArray(order.unit_items) ? order.unit_items : [];
        for (const rawUi of unitItems) {
            const ui = toPlainObject(rawUi);
            if (!ui || !ui.name) continue;
            const name = String(ui.name).trim();
            const qty = Math.max(1, Number(ui.quantity || 1));
            itemCounts.set(name, (itemCounts.get(name) || 0) + qty);
        }
    }

    _pickFavoriteItem(itemCounts) {
        let bestName = null;
        let bestQty = 0;
        for (const [name, qty] of itemCounts.entries()) {
            if (qty > bestQty || (qty === bestQty && bestName && name.localeCompare(bestName, 'pt-BR') < 0)) {
                bestName = name;
                bestQty = qty;
            }
        }
        return bestName;
    }
}

MarketingInsightsServices.DEFAULT_CHURN_DAYS = DEFAULT_CHURN_DAYS;
MarketingInsightsServices.MIN_CHURN_DAYS = MIN_CHURN_DAYS;
MarketingInsightsServices.MAX_CHURN_DAYS = MAX_CHURN_DAYS;

module.exports = MarketingInsightsServices;
