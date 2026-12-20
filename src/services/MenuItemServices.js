const { Op } = require("sequelize");
const Services = require("./Services.js");
const StoreSettingServices = require("./StoreSettingServices.js");
const NotFound = require("../errors/NotFound.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const { buildFullTextBooleanQuery } = require("../middlewares/inputValidator.js");
const {
    isComboMenuItem,
    isEligibleHighlightCombo,
    isUnconfirmedPendingOrder,
    computeOrderQuantityWeight,
    rankHighlightCombos,
    roundMoney,
} = require("../cfg/customizationRules.js");
const { inferUnitIdsFromIngredients } = require("../cfg/comboUnitCatalog.js");
const dataSource = require("../models");

const storeSettingServices = new StoreSettingServices();

const BRT_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

function toBrtDateStr(value) {
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return null;
    return BRT_DATE_FORMATTER.format(dt);
}

function addDaysToBrtDate(dateStr, deltaDays) {
    const [year, month, day] = dateStr.split('-').map(Number);
    const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
    return utc.toISOString().slice(0, 10);
}

function formatBrDateStr(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
}

function resolveHighlightsWindow(config, now = new Date()) {
    const effectiveNow = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const todayStr = toBrtDateStr(effectiveNow);
    const normalized = StoreSettingServices.normalizeHighlightsConfig(config);
    const mode = normalized.mode;

    let startStr = addDaysToBrtDate(todayStr, -29);
    let endStr = todayStr;
    let applyRecencyBonus = true;
    let label = 'Automático — Últimos 30 dias';

    if (mode === '7d') {
        startStr = addDaysToBrtDate(todayStr, -6);
        endStr = todayStr;
        applyRecencyBonus = false;
        label = 'Automático — Últimos 7 dias';
    } else if (mode === '14d') {
        startStr = addDaysToBrtDate(todayStr, -13);
        endStr = todayStr;
        applyRecencyBonus = true;
        label = 'Automático — Últimos 14 dias';
    } else if (mode === '30d') {
        startStr = addDaysToBrtDate(todayStr, -29);
        endStr = todayStr;
        applyRecencyBonus = true;
        label = 'Automático — Últimos 30 dias';
    } else if (mode === '60d') {
        startStr = addDaysToBrtDate(todayStr, -59);
        endStr = todayStr;
        applyRecencyBonus = true;
        label = 'Automático — Últimos 60 dias';
    } else if (mode === '90d') {
        startStr = addDaysToBrtDate(todayStr, -89);
        endStr = todayStr;
        applyRecencyBonus = true;
        label = 'Automático — Últimos 90 dias';
    } else if (mode === 'all') {
        startStr = null;
        endStr = null;
        applyRecencyBonus = true;
        label = 'Automático — Todo o histórico';
    } else if (mode === 'custom' && normalized.start_date) {
        startStr = normalized.start_date;
        endStr = normalized.end_date || normalized.start_date;
        applyRecencyBonus = false;
        label =
            startStr === endStr
                ? `Personalizado — ${formatBrDateStr(startStr)}`
                : `Personalizado — ${formatBrDateStr(startStr)} até ${formatBrDateStr(endStr)}`;
    }

    const start = startStr ? new Date(`${startStr}T00:00:00.000-03:00`) : null;
    const end = endStr ? new Date(`${endStr}T23:59:59.999-03:00`) : null;
    const recentStartStr = addDaysToBrtDate(todayStr, -6);
    const recentStart = new Date(`${recentStartStr}T00:00:00.000-03:00`);
    const todayEnd = new Date(`${todayStr}T23:59:59.999-03:00`);
    const cutoff30dStart = new Date(`${addDaysToBrtDate(todayStr, -29)}T00:00:00.000-03:00`);

    return {
        config: normalized,
        mode,
        startStr,
        endStr,
        start,
        end,
        recentStart,
        todayEnd,
        cutoff30dStart,
        applyRecencyBonus,
        label,
    };
}

const MENU_IMAGES_INCLUDE = {
    model: dataSource.Menu_image,
    as: 'images',
    separate: true,
    order: [['is_primary', 'DESC'], ['id', 'ASC']],
};

const MENU_COMPLEMENT_GROUPS_INCLUDE = dataSource.Menu_item_complement_group
    ? {
        model: dataSource.Menu_item_complement_group,
        as: 'complement_groups',
        separate: true,
        order: [['sort_order', 'ASC'], ['id', 'ASC']],
        include: dataSource.Catalog_option
            ? [
                {
                    model: dataSource.Catalog_option,
                    as: 'defaultOption',
                    attributes: ['id', 'type', 'name', 'price', 'is_active'],
                },
            ]
            : [],
    }
    : null;

const MENU_UNITS_INCLUDE = dataSource.Menu_item_unit && dataSource.Unit
    ? {
        model: dataSource.Menu_item_unit,
        as: 'unitLinks',
        separate: true,
        order: [['unit_id', 'ASC']],
        include: [
            {
                model: dataSource.Unit,
                as: 'unit',
                attributes: ['id', 'name', 'category', 'is_active'],
            },
        ],
    }
    : null;

function getMenuIncludes() {
    const includes = [MENU_IMAGES_INCLUDE];
    if (MENU_COMPLEMENT_GROUPS_INCLUDE) {
        includes.push(MENU_COMPLEMENT_GROUPS_INCLUDE);
    }
    if (MENU_UNITS_INCLUDE) {
        includes.push(MENU_UNITS_INCLUDE);
    }
    return includes;
}

function serializeMenuItemWithUnitStatus(instance) {
    if (!instance) return instance;
    const plain = typeof instance.toJSON === 'function' ? instance.toJSON() : { ...instance };
    const rawLinks = Array.isArray(plain.unitLinks) ? plain.unitLinks : [];
    delete plain.unitLinks;

    const linkedUnits = [];
    const seenIds = new Set();
    for (const link of rawLinks) {
        const unit = link && link.unit ? link.unit : null;
        if (!unit || !unit.id) continue;
        const uid = Number(unit.id);
        if (seenIds.has(uid)) continue;
        seenIds.add(uid);
        linkedUnits.push({
            id: uid,
            name: unit.name || `Peça #${uid}`,
            category: unit.category || '',
            is_active: unit.is_active !== false,
        });
    }
    linkedUnits.sort((a, b) => a.id - b.id);

    // Conforme Q4/Q5: pausa em cascata apenas quando a peça unitária está diretamente pausada (is_active === false)
    const pausedUnits = linkedUnits.filter((u) => u.is_active === false);
    const hasStock =
        plain.stock === null || plain.stock === undefined ? true : Number(plain.stock) > 0;

    return {
        ...plain,
        linked_units: linkedUnits,
        linked_unit_ids: linkedUnits.map((u) => u.id),
        is_paused_by_unit: pausedUnits.length > 0,
        paused_unit_names: pausedUnits.map((u) => u.name),
        is_available: hasStock && pausedUnits.length === 0,
    };
}

class MenuItemServices extends Services {
    constructor() {
        super('Menu_item', {
            createFields: ['name', 'category', 'ingredients', 'price', 'description', 'quantity', 'stock', 'is_featured', 'featured_order'],
            updateFields: ['name', 'category', 'ingredients', 'price', 'description', 'quantity', 'stock', 'is_featured', 'featured_order'],
        });
    }

    // Inclui imagens, grupos de complementos e suporta filtro por destaque (?featured=) e busca FULLTEXT (?search=)
    async getAllRegistries({ pagination = null, featuredOnly = null, search = null, searchItemId = null } = {}) {
        const andConditions = [{ category: { [Op.ne]: 'Yakisoba (Arquivo)' } }];
        let order = [['id', 'ASC']];

        if (featuredOnly === true) {
            andConditions.push({ is_featured: true });
            // Itens com ordem explícita aparecem primeiro; sem ordem vão depois por id
            order = [
                [dataSource.sequelize.literal('CASE WHEN featured_order IS NULL THEN 1 ELSE 0 END'), 'ASC'],
                ['featured_order', 'ASC'],
                ['id', 'ASC'],
            ];
        } else if (featuredOnly === false) {
            andConditions.push({ is_featured: false });
        }

        if (search) {
            const booleanQuery = buildFullTextBooleanQuery(search);
            const matchExpr = booleanQuery
                ? dataSource.sequelize.literal(
                    `MATCH(\`Menu_item\`.\`name\`, \`Menu_item\`.\`category\`, \`Menu_item\`.\`ingredients\`) AGAINST (${dataSource.sequelize.escape(booleanQuery)} IN BOOLEAN MODE)`
                )
                : null;

            if (searchItemId && matchExpr) {
                andConditions.push({
                    [Op.or]: [{ id: Number(searchItemId) }, matchExpr],
                });
            } else if (searchItemId) {
                andConditions.push({ id: Number(searchItemId) });
            } else if (matchExpr) {
                andConditions.push(matchExpr);
            } else {
                andConditions.push({ id: -1 });
            }

            if (matchExpr && featuredOnly !== true) {
                order = [[matchExpr, 'DESC'], ['id', 'ASC']];
            }
        }

        const queryOptions = {
            ...(andConditions.length > 0 ? { where: { [Op.and]: andConditions } } : {}),
            include: getMenuIncludes(),
            order,
        };

        const result = await this.findPaginatedOrBounded(pagination, queryOptions);
        if (result && result.paginated && Array.isArray(result.data)) {
            return {
                ...result,
                data: result.data.map(serializeMenuItemWithUnitStatus),
            };
        }
        if (Array.isArray(result)) {
            return result.map(serializeMenuItemWithUnitStatus);
        }
        return result;
    }

    async getRegistryById(id) {
        const record = await dataSource[this.model].findByPk(id, {
            include: getMenuIncludes(),
        });
        return record ? serializeMenuItemWithUnitStatus(record) : null;
    }

    // Substitui atomicamente as peças unitárias vinculadas a um combo/item do cardápio
    async replaceLinkedUnits(menuItemId, unitIds = [], options = {}) {
        if (!dataSource.Menu_item_unit || !dataSource.Unit) {
            return this.getRegistryById(menuItemId);
        }
        const runInTx = async (transaction) => {
            const menuItem = await dataSource.Menu_item.findByPk(menuItemId, { transaction });
            if (!menuItem) {
                throw new NotFound('Item do cardápio não encontrado');
            }

            const cleanIds = [
                ...new Set(
                    (Array.isArray(unitIds) ? unitIds : [])
                        .map((id) => Number(id))
                        .filter((id) => Number.isInteger(id) && id > 0)
                ),
            ];

            if (cleanIds.length > 0) {
                const foundUnits = await dataSource.Unit.findAll({
                    where: { id: { [Op.in]: cleanIds } },
                    attributes: ['id'],
                    transaction,
                });
                const foundSet = new Set(foundUnits.map((u) => Number(u.id)));
                for (const reqId of cleanIds) {
                    if (!foundSet.has(reqId)) {
                        throw new RequisicaoIncorreta(
                            `Peça unitária (${reqId}) não encontrada para vínculo com o combo`
                        );
                    }
                }
            }

            await dataSource.Menu_item_unit.destroy({
                where: { menu_item_id: menuItem.id },
                transaction,
            });

            if (cleanIds.length > 0) {
                await dataSource.Menu_item_unit.bulkCreate(
                    cleanIds.map((unitId) => ({
                        menu_item_id: menuItem.id,
                        unit_id: unitId,
                    })),
                    { transaction }
                );
            }
        };

        if (options.transaction) {
            await runInTx(options.transaction);
            return null;
        }
        await dataSource.sequelize.transaction(runInTx);
        return this.getRegistryById(menuItemId);
    }

    async autoLinkUnitsForNewCombo(menuItem, transaction) {
        if (!menuItem || !menuItem.id || !dataSource.Menu_item_unit || !dataSource.Unit) {
            return [];
        }
        if (!isComboMenuItem(menuItem) || !menuItem.ingredients) {
            return [];
        }
        const allUnits = await dataSource.Unit.findAll({
            attributes: ['id', 'name'],
            transaction,
        });
        const suggestedIds = inferUnitIdsFromIngredients(menuItem.ingredients, allUnits);
        if (suggestedIds.length === 0) return [];
        await dataSource.Menu_item_unit.bulkCreate(
            suggestedIds.map((unitId) => ({
                menu_item_id: Number(menuItem.id),
                unit_id: unitId,
            })),
            { transaction }
        );
        return suggestedIds;
    }

    // Substitui atomicamente os grupos de complementos personalizáveis de um combo/item do cardápio
    async replaceComplementGroups(menuItemId, groupsPayload = []) {
        const menuItem = await dataSource.Menu_item.findByPk(menuItemId);
        if (!menuItem) {
            throw new NotFound('Item do cardápio não encontrado');
        }

        const optionIds = [
            ...new Set(
                (groupsPayload || [])
                    .map((g) => (g.default_option_id !== null && g.default_option_id !== undefined ? Number(g.default_option_id) : null))
                    .filter((id) => Number.isInteger(id) && id > 0)
            ),
        ];

        const validOptionIds = new Set();
        if (optionIds.length > 0 && dataSource.Catalog_option) {
            const foundOpts = await dataSource.Catalog_option.findAll({
                where: { id: { [Op.in]: optionIds }, type: 'piece_complement' },
                attributes: ['id'],
            });
            for (const o of foundOpts) {
                validOptionIds.add(Number(o.id));
            }
            for (const reqId of optionIds) {
                if (!validOptionIds.has(reqId)) {
                    throw new RequisicaoIncorreta(
                        `default_option_id (${reqId}) não corresponde a um complemento de peça válido`
                    );
                }
            }
        }

        await dataSource.sequelize.transaction(async (transaction) => {
            await dataSource.Menu_item_complement_group.destroy({
                where: { menu_item_id: menuItem.id },
                transaction,
            });

            if (Array.isArray(groupsPayload) && groupsPayload.length > 0) {
                const rowsToCreate = groupsPayload.map((g, idx) => ({
                    menu_item_id: menuItem.id,
                    label: g.label,
                    piece_count: Number(g.piece_count || 1),
                    group_mode: g.group_mode || 'swap_free',
                    default_option_id:
                        g.default_option_id !== null && g.default_option_id !== undefined
                            ? Number(g.default_option_id)
                            : null,
                    allow_remove: g.allow_remove !== false,
                    extra_unit_price:
                        g.extra_unit_price !== null && g.extra_unit_price !== undefined
                            ? Number(Number(g.extra_unit_price).toFixed(2))
                            : null,
                    sort_order: Number.isInteger(Number(g.sort_order)) ? Number(g.sort_order) : idx + 1,
                }));
                await dataSource.Menu_item_complement_group.bulkCreate(rowsToCreate, { transaction });
            }
        });

        return this.getRegistryById(menuItem.id);
    }

    // Ranking automático preciso dos Top N combos mais vendidos (base configurável em store_settings, exclui Cancelado e Pendente)
    async getBestSellingComboHighlights({ limit = null, config = null, now = new Date(), includeMeta = false } = {}) {
        const savedConfig = config
            ? StoreSettingServices.normalizeHighlightsConfig(config)
            : await storeSettingServices.getHighlightsConfig();
        const windowInfo = resolveHighlightsWindow(savedConfig, now);
        const effectiveLimit =
            limit !== null && limit !== undefined
                ? Math.max(1, Math.min(20, Number(limit) || savedConfig.limit || 8))
                : savedConfig.limit;

        const allItems = await dataSource.Menu_item.findAll({
            include: getMenuIncludes(),
            order: [['id', 'ASC']],
        });

        const serializedAll = allItems.map(serializeMenuItemWithUnitStatus);
        const eligibleCombos = serializedAll.filter((item) => isEligibleHighlightCombo(item));
        if (eligibleCombos.length === 0) {
            if (includeMeta) {
                return {
                    config: savedConfig,
                    label: windowInfo.label,
                    start_date_brt: windowInfo.startStr,
                    end_date_brt: windowInfo.endStr,
                    apply_recency_bonus: windowInfo.applyRecencyBonus,
                    preview: [],
                };
            }
            return [];
        }

        const eligibleIds = eligibleCombos.map((item) => Number(item.id));
        const priceById = new Map(eligibleCombos.map((item) => [Number(item.id), Number(item.price || 0)]));

        const sales30dMap = new Map();
        const salesAllTimeMap = new Map();
        const windowStatsMap = new Map();
        const allTimeStatsMap = new Map();

        const orders = await dataSource.Order.findAll({
            where: {
                status: { [Op.ne]: 'Cancelado' },
            },
            attributes: ['id', 'status', 'origin', 'payment_method', 'order_date', 'createdAt', 'order_items_id', 'total_amount', 'delivery_fee'],
            include: [
                {
                    model: dataSource.Order_item,
                    as: 'order_items',
                    attributes: ['menu_item_id', 'quantity', 'unit_price', 'subtotal'],
                    required: false,
                    where: {
                        menu_item_id: { [Op.in]: eligibleIds },
                    },
                },
            ],
        });

        const ensureStat = (map, mid) => {
            let entry = map.get(mid);
            if (!entry) {
                entry = {
                    orderCount: 0,
                    totalQuantity: 0,
                    dampedQty: 0,
                    revenue: 0,
                    recentOrderCount: 0,
                    recentDampedQty: 0,
                };
                map.set(mid, entry);
            }
            return entry;
        };

        const eligibleIdSet = new Set(eligibleIds);
        for (const order of orders) {
            if (isUnconfirmedPendingOrder(order)) continue;
            const rawDate = order.order_date || order.createdAt;
            const dt = rawDate ? new Date(rawDate) : null;
            const validDt = dt && !Number.isNaN(dt.getTime());

            const isWithinWindow =
                !windowInfo.start ||
                !windowInfo.end ||
                (validDt && dt.getTime() >= windowInfo.start.getTime() && dt.getTime() <= windowInfo.end.getTime());
            const isWithin30d =
                validDt && dt.getTime() >= windowInfo.cutoff30dStart.getTime() && dt.getTime() <= windowInfo.todayEnd.getTime();
            const isRecent7d =
                validDt && dt.getTime() >= windowInfo.recentStart.getTime() && dt.getTime() <= windowInfo.todayEnd.getTime();

            const orderQtyByMenu = new Map();
            const orderRevByMenu = new Map();

            const items = Array.isArray(order.order_items) ? order.order_items : [];
            if (items.length > 0) {
                for (const oi of items) {
                    const mid = Number(oi.menu_item_id);
                    const qty = Math.max(0, Number(oi.quantity || 0));
                    if (!eligibleIdSet.has(mid) || qty <= 0) continue;
                    const unitPrice = Number(oi.unit_price || priceById.get(mid) || 0);
                    const sub = Number(oi.subtotal || unitPrice * qty);
                    orderQtyByMenu.set(mid, (orderQtyByMenu.get(mid) || 0) + qty);
                    orderRevByMenu.set(mid, roundMoney((orderRevByMenu.get(mid) || 0) + sub));
                }
            } else if (order.order_items_id && eligibleIdSet.has(Number(order.order_items_id))) {
                const mid = Number(order.order_items_id);
                const fallbackRev = Math.max(
                    0,
                    Number(order.total_amount || 0) - Number(order.delivery_fee || 0)
                ) || Number(priceById.get(mid) || 0);
                orderQtyByMenu.set(mid, 1);
                orderRevByMenu.set(mid, roundMoney(fallbackRev));
            }

            for (const [mid, qtyInOrder] of orderQtyByMenu.entries()) {
                const revInOrder = Number(orderRevByMenu.get(mid) || 0);
                const damped = computeOrderQuantityWeight(qtyInOrder);

                salesAllTimeMap.set(mid, (salesAllTimeMap.get(mid) || 0) + qtyInOrder);
                const allEntry = ensureStat(allTimeStatsMap, mid);
                allEntry.orderCount += 1;
                allEntry.totalQuantity += qtyInOrder;
                allEntry.dampedQty = Number((allEntry.dampedQty + damped).toFixed(4));
                allEntry.revenue = roundMoney(allEntry.revenue + revInOrder);

                if (isWithin30d) {
                    sales30dMap.set(mid, (sales30dMap.get(mid) || 0) + qtyInOrder);
                }

                if (isWithinWindow) {
                    const winEntry = ensureStat(windowStatsMap, mid);
                    winEntry.orderCount += 1;
                    winEntry.totalQuantity += qtyInOrder;
                    winEntry.dampedQty = Number((winEntry.dampedQty + damped).toFixed(4));
                    winEntry.revenue = roundMoney(winEntry.revenue + revInOrder);
                    if (isRecent7d) {
                        winEntry.recentOrderCount += 1;
                        winEntry.recentDampedQty = Number((winEntry.recentDampedQty + damped).toFixed(4));
                    }
                }
            }
        }

        const ranked = rankHighlightCombos({
            combos: eligibleCombos,
            sales30dMap,
            salesAllTimeMap,
            windowStatsMap,
            allTimeStatsMap,
            windowMode: windowInfo.mode,
            applyRecencyBonus: windowInfo.applyRecencyBonus,
            limit: effectiveLimit,
        });

        if (includeMeta) {
            return {
                config: savedConfig,
                label: windowInfo.label,
                start_date_brt: windowInfo.startStr,
                end_date_brt: windowInfo.endStr,
                apply_recency_bonus: windowInfo.applyRecencyBonus,
                preview: ranked,
            };
        }

        return ranked;
    }
}

module.exports = MenuItemServices;
