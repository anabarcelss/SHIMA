const { Op } = require("sequelize");
const Services = require("./Services.js");
const NotFound = require("../errors/NotFound.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const { buildFullTextBooleanQuery } = require("../middlewares/inputValidator.js");
const { isEligibleHighlightCombo, rankHighlightCombos } = require("../cfg/customizationRules.js");
const dataSource = require("../models");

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

function getMenuIncludes() {
    return MENU_COMPLEMENT_GROUPS_INCLUDE
        ? [MENU_IMAGES_INCLUDE, MENU_COMPLEMENT_GROUPS_INCLUDE]
        : [MENU_IMAGES_INCLUDE];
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

        return this.findPaginatedOrBounded(pagination, queryOptions);
    }

    async getRegistryById(id) {
        return dataSource[this.model].findByPk(id, {
            include: getMenuIncludes(),
        });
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

    // Ranking automático dos Top N combos mais vendidos (30d -> histórico geral -> is_featured/featured_order -> id)
    async getBestSellingComboHighlights({ limit = 8, now = new Date() } = {}) {
        const allItems = await dataSource.Menu_item.findAll({
            include: getMenuIncludes(),
            order: [['id', 'ASC']],
        });

        const eligibleCombos = allItems.filter((item) => isEligibleHighlightCombo(item));
        if (eligibleCombos.length === 0) {
            return [];
        }

        const eligibleIds = eligibleCombos.map((item) => Number(item.id));
        const cutoff30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

        const sales30dMap = new Map();
        const salesAllTimeMap = new Map();

        const orders = await dataSource.Order.findAll({
            where: {
                status: { [Op.ne]: 'Cancelado' },
            },
            attributes: ['id', 'order_date', 'createdAt', 'order_items_id'],
            include: [
                {
                    model: dataSource.Order_item,
                    as: 'order_items',
                    attributes: ['menu_item_id', 'quantity'],
                    required: false,
                    where: {
                        menu_item_id: { [Op.in]: eligibleIds },
                    },
                },
            ],
        });

        const eligibleIdSet = new Set(eligibleIds);
        for (const order of orders) {
            const rawDate = order.order_date || order.createdAt;
            const dt = rawDate ? new Date(rawDate) : null;
            const isWithin30d = dt && !Number.isNaN(dt.getTime()) && dt.getTime() >= cutoff30d.getTime();

            const items = Array.isArray(order.order_items) ? order.order_items : [];
            if (items.length > 0) {
                for (const oi of items) {
                    const mid = Number(oi.menu_item_id);
                    const qty = Math.max(0, Number(oi.quantity || 0));
                    if (!eligibleIdSet.has(mid) || qty <= 0) continue;
                    salesAllTimeMap.set(mid, (salesAllTimeMap.get(mid) || 0) + qty);
                    if (isWithin30d) {
                        sales30dMap.set(mid, (sales30dMap.get(mid) || 0) + qty);
                    }
                }
            } else if (order.order_items_id && eligibleIdSet.has(Number(order.order_items_id))) {
                const mid = Number(order.order_items_id);
                salesAllTimeMap.set(mid, (salesAllTimeMap.get(mid) || 0) + 1);
                if (isWithin30d) {
                    sales30dMap.set(mid, (sales30dMap.get(mid) || 0) + 1);
                }
            }
        }

        return rankHighlightCombos({
            combos: eligibleCombos,
            sales30dMap,
            salesAllTimeMap,
            limit,
        });
    }
}

module.exports = MenuItemServices;
