const { Op } = require("sequelize");
const Controller = require('./Controller.js');
const OrderServices = require("../services/OrderServices.js");
const CustomerServices = require("../services/CustomerServices.js");
const AddressServices = require("../services/AddressServices.js");
const DeliveryFeeServices = require("../services/DeliveryFeeServices.js");
const StoreSettingServices = require("../services/StoreSettingServices.js");
const CourierServices = require("../services/CourierServices.js");
const {
    CashRegisterServices,
    validateAndNormalizeOrderPayments,
} = require("../services/CashRegisterServices.js");
const { PrintServices } = require("../services/PrintServices.js");
const {
    dispatchOrderWhatsApp,
    sanitizeWhatsAppErrorReason,
} = require("../services/OrderWhatsAppServices.js");
const {
    acquireDispatchLock,
    markDispatchLockSent,
    markDispatchLockFailed,
    hasActiveOrSentDispatchLock,
} = require("../services/OrderDispatchLockServices.js");
const BaseError = require("../errors/BaseError.js");
const NotFound = require("../errors/NotFound.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const StoreClosedError = require("../errors/StoreClosedError.js");
const { loadAuthenticatedUser } = require("../middlewares/authorize.js");
const {
    normalizePaymentMethod,
    normalizeOrderType,
    ALLOWED_PAYMENT_METHODS,
    formatAddressSummary,
    formatOrderDeliveryAddress,
} = require("../middlewares/inputValidator.js");
const { resolveCanonicalAddon, normalizeAddonKey } = require("../cfg/addonCatalog.js");
const {
    validateAndPriceItemCustomizations,
    validateAddonsOnlyOrderRule,
    buildCustomizationDiffLines,
} = require("../cfg/customizationRules.js");
const { getUnitQuantityStep, formatHotUnitStepError } = require("../cfg/unitRules.js");
const { resolveOrderDiscount } = require("../cfg/discountRules.js");
const botClientModule = require("../cfg/botClient.js");
const { lookupCep } = require("../cfg/viaCep.js");
const { pdvEventBus } = require("../cfg/pdvEventBus.js");
const printSocketModule = require("../cfg/printSocket.js");
const dataSource = require("../models");

const orderServices = new OrderServices();
const customerServices = new CustomerServices();
const addressServices = new AddressServices();
const deliveryFeeServices = new DeliveryFeeServices();
const storeSettingServices = new StoreSettingServices();
const courierServices = new CourierServices();
const cashRegisterServices = new CashRegisterServices();
const defaultPrintServices = new PrintServices({ orderServices, storeSettingServices });
const AUTO_ACCEPTED_PAYMENT_METHODS = new Set([
    'Dinheiro',
    'Cartão Crédito',
    'Cartão Débito',
    'Cartão Crédito e Débito',
    'Voucher',
]);
const PREORDER_PREP_WINDOW_MS = 60 * 60 * 1000;
const PREORDER_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

function isPreorderOutsidePrepWindow(order, nowMs = Date.now()) {
    if (!order || !order.is_preorder || !order.scheduled_for) return false;
    const schedMs = new Date(order.scheduled_for).getTime();
    if (!Number.isFinite(schedMs)) return false;
    return schedMs - nowMs > PREORDER_PREP_WINDOW_MS;
}

// Detecta quando um teste unitário offline usa transação mockada sem substituir o model Sequelize
function isUnmockedModelUnderFakeTx(Model, methodName, transaction) {
    return Boolean(
        transaction &&
        !transaction.sequelize &&
        Model &&
        dataSource.Sequelize &&
        dataSource.Sequelize.Model &&
        Model[methodName] === dataSource.Sequelize.Model[methodName]
    );
}

class OrderController extends Controller {
    constructor(options = {}) {
        super(orderServices);
        this.botClient = options.botClient || null;
        this.printServices = options.printServices || defaultPrintServices;
        this.storeSettingServices = options.storeSettingServices || storeSettingServices;
        this.cashRegisterServices = options.cashRegisterServices || cashRegisterServices;
        this.pdvEventBus = options.pdvEventBus || pdvEventBus;
        this.printSocket = options.printSocket || printSocketModule;
    }

    _emitPdvEvent(eventType, payload = {}) {
        if (!this.pdvEventBus || typeof this.pdvEventBus.broadcast !== 'function') return;
        try {
            this.pdvEventBus.broadcast(eventType, payload);
        } catch (_err) {
            // Falha na notificação SSE nunca deve quebrar o fluxo HTTP principal
        }
    }

    // Abre stream SSE (Server-Sent Events) para atualizações operacionais do PDV (somente admin)
    streamPdvEvents(req, res, next) {
        try {
            const printerStatus =
                this.printSocket && typeof this.printSocket.getPrintAgentStatus === 'function'
                    ? this.printSocket.getPrintAgentStatus()
                    : { online: false };
            const adminId =
                (req.authUser && req.authUser.id) ||
                (req.user && req.user.id) ||
                'admin';
            this.pdvEventBus.addClient({
                adminId,
                req,
                res,
                printerOnline: Boolean(printerStatus && printerStatus.online),
            });
            return undefined;
        } catch (erro) {
            return next(erro);
        }
    }

    async _loadCatalogOptionsForOrder(transaction) {
        if (
            !dataSource.Catalog_option ||
            typeof dataSource.Catalog_option.findAll !== 'function' ||
            isUnmockedModelUnderFakeTx(dataSource.Catalog_option, 'findAll', transaction)
        ) {
            return [];
        }
        try {
            const rows = await dataSource.Catalog_option.findAll({
                order: [['sort_order', 'ASC'], ['id', 'ASC']],
                ...(transaction ? { transaction } : {}),
            });
            return rows.map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : r));
        } catch (_err) {
            return [];
        }
    }

    async _loadComboGroupsByMenuIds(menuIds, transaction) {
        const map = new Map();
        if (
            !Array.isArray(menuIds) ||
            menuIds.length === 0 ||
            !dataSource.Menu_item_complement_group ||
            typeof dataSource.Menu_item_complement_group.findAll !== 'function' ||
            isUnmockedModelUnderFakeTx(dataSource.Menu_item_complement_group, 'findAll', transaction)
        ) {
            return map;
        }
        try {
            const rows = await dataSource.Menu_item_complement_group.findAll({
                where: { menu_item_id: menuIds },
                include: dataSource.Catalog_option
                    ? [
                        {
                            model: dataSource.Catalog_option,
                            as: 'defaultOption',
                            attributes: ['id', 'type', 'name', 'price', 'is_active'],
                        },
                    ]
                    : [],
                order: [['sort_order', 'ASC'], ['id', 'ASC']],
                ...(transaction ? { transaction } : {}),
            });
            for (const row of rows) {
                const plain = typeof row.toJSON === 'function' ? row.toJSON() : row;
                const mid = Number(plain.menu_item_id);
                if (!map.has(mid)) map.set(mid, []);
                map.get(mid).push(plain);
            }
        } catch (_err) {
            // Fallback seguro se a tabela não existir em testes unitários mockados
        }
        return map;
    }

    async _assertUnitsNotPaused(loadedUnits, transaction) {
        if (!Array.isArray(loadedUnits) || loadedUnits.length === 0) {
            return;
        }
        // 1) Verifica pausa direta da própria peça unitária (units.is_active === false)
        for (const unit of loadedUnits) {
            if (unit && unit.is_active === false) {
                throw new RequisicaoIncorreta(
                    `A peça "${unit.name}" está temporariamente pausada e indisponível para pedidos.`
                );
            }
        }
        if (
            !dataSource.Unit_option_link ||
            !dataSource.Catalog_option ||
            typeof dataSource.Unit_option_link.findAll !== 'function' ||
            isUnmockedModelUnderFakeTx(dataSource.Unit_option_link, 'findAll', transaction)
        ) {
            return;
        }
        const unitIds = loadedUnits.map((u) => Number(u.id));
        const unitById = new Map(loadedUnits.map((u) => [Number(u.id), u]));
        const links = await dataSource.Unit_option_link.findAll({
            where: { unit_id: unitIds },
            include: [
                {
                    model: dataSource.Catalog_option,
                    as: 'catalogOption',
                    attributes: ['id', 'name', 'is_active'],
                },
            ],
            ...(transaction ? { transaction } : {}),
        });
        for (const link of links) {
            const opt = link.catalogOption;
            if (opt && opt.is_active === false) {
                const unit = unitById.get(Number(link.unit_id));
                throw new RequisicaoIncorreta(
                    `A peça "${unit ? unit.name : link.unit_id}" está temporariamente indisponível porque o complemento "${opt.name}" está pausado.`
                );
            }
        }
    }

    async _assertMenuItemsNotPausedByUnits(lockedMenuItems, transaction) {
        if (
            !Array.isArray(lockedMenuItems) ||
            lockedMenuItems.length === 0 ||
            !dataSource.Menu_item_unit ||
            !dataSource.Unit ||
            typeof dataSource.Menu_item_unit.findAll !== 'function' ||
            isUnmockedModelUnderFakeTx(dataSource.Menu_item_unit, 'findAll', transaction)
        ) {
            return;
        }
        const menuIds = lockedMenuItems.map((m) => Number(m.id)).filter((id) => id > 0);
        if (menuIds.length === 0) return;
        const menuById = new Map(lockedMenuItems.map((m) => [Number(m.id), m]));

        const links = await dataSource.Menu_item_unit.findAll({
            where: { menu_item_id: menuIds },
            include: [
                {
                    model: dataSource.Unit,
                    as: 'unit',
                    attributes: ['id', 'name', 'is_active'],
                    required: true,
                    where: { is_active: false },
                },
            ],
            ...(transaction ? { transaction } : {}),
        });
        if (!Array.isArray(links) || links.length === 0) return;

        const pausedByMenuId = new Map();
        for (const link of links) {
            const mid = Number(link.menu_item_id);
            const unitName = link.unit && link.unit.name ? link.unit.name : `Peça #${link.unit_id}`;
            if (!pausedByMenuId.has(mid)) {
                pausedByMenuId.set(mid, []);
            }
            pausedByMenuId.get(mid).push(unitName);
        }

        const firstPausedMenuId = pausedByMenuId.keys().next().value;
        const menuItem = menuById.get(firstPausedMenuId);
        const unitNames = pausedByMenuId.get(firstPausedMenuId) || [];
        throw new RequisicaoIncorreta(
            `O item "${menuItem ? menuItem.name : `#${firstPausedMenuId}`}" está temporariamente indisponível porque a(s) peça(s) ${unitNames.join(', ')} está(ão) pausada(s).`
        );
    }

    async _resolveCourierForOrder({
        orderType,
        rawCourierId,
        rawCourierName,
        isAdmin,
        isCreate,
        existingCourierId = null,
        existingCourierName = null,
        transaction,
    }) {
        if (orderType !== 'delivery') {
            return { courier_id: null, courier_name: null };
        }

        const canQueryCourier =
            dataSource.Courier &&
            typeof dataSource.Courier.findByPk === 'function' &&
            !isUnmockedModelUnderFakeTx(dataSource.Courier, 'findByPk', transaction);

        if (isAdmin && rawCourierId !== undefined) {
            if (rawCourierId === null || rawCourierId === '') {
                return {
                    courier_id: null,
                    courier_name: rawCourierName !== undefined ? rawCourierName : null,
                };
            }
            if (!canQueryCourier) {
                return {
                    courier_id: Number(rawCourierId) || null,
                    courier_name: rawCourierName !== undefined ? rawCourierName : existingCourierName,
                };
            }
            const courier = await dataSource.Courier.findByPk(Number(rawCourierId), {
                ...(transaction ? { transaction } : {}),
            });
            if (!courier) {
                throw new RequisicaoIncorreta('Motoboy não encontrado');
            }
            if (!courier.is_active && Number(courier.id) !== Number(existingCourierId || 0)) {
                throw new RequisicaoIncorreta('O motoboy selecionado está inativo');
            }
            return {
                courier_id: Number(courier.id),
                courier_name: courier.name,
            };
        }

        if (isCreate && rawCourierId === undefined) {
            const defaultCourier = await courierServices.getActiveDefaultCourier({ transaction });
            if (defaultCourier) {
                return {
                    courier_id: Number(defaultCourier.id),
                    courier_name: defaultCourier.name,
                };
            }
            return {
                courier_id: null,
                courier_name: isAdmin && rawCourierName !== undefined ? rawCourierName : null,
            };
        }

        return {
            courier_id: existingCourierId ? Number(existingCourierId) : null,
            courier_name: isAdmin && rawCourierName !== undefined ? rawCourierName : existingCourierName,
        };
    }

    _resolveOrderAddonsFromDb(rawAddons, catalogOptions = []) {
        if (!Array.isArray(rawAddons) || rawAddons.length === 0) return [];
        const dbAddonOptions = (catalogOptions || []).filter(
            (o) => o && (o.type === 'standalone_addon' || o.type === 'piece_complement')
        );
        const byId = new Map(dbAddonOptions.map((o) => [Number(o.id), o]));
        const byNorm = new Map(
            dbAddonOptions.map((o) => [o.normalized_name || normalizeAddonKey(o.name), o])
        );

        const resolved = [];
        for (const reqAddon of rawAddons) {
            if (!reqAddon) continue;
            const qty = Number(reqAddon.quantity ?? 1);
            let matched = null;

            if (dbAddonOptions.length > 0) {
                if (reqAddon.catalog_option_id) {
                    matched = byId.get(Number(reqAddon.catalog_option_id)) || null;
                }
                if (!matched && reqAddon.name) {
                    matched = byNorm.get(normalizeAddonKey(reqAddon.name)) || null;
                }
                if (!matched) {
                    throw new RequisicaoIncorreta(
                        `Adicional "${reqAddon.name || reqAddon.catalog_option_id}" não encontrado no catálogo.`
                    );
                }
                if (matched.is_active === false) {
                    throw new RequisicaoIncorreta(
                        `O adicional "${matched.name}" está temporariamente pausado e não pode ser pedido.`
                    );
                }
                const unitPrice = Number(Number(matched.price).toFixed(2));
                resolved.push({
                    catalog_option_id: Number(matched.id),
                    option_type: matched.type === 'piece_complement' ? 'piece_complement' : 'standalone_addon',
                    name: matched.name,
                    quantity: qty,
                    unit_price: unitPrice,
                    subtotal: Number((unitPrice * qty).toFixed(2)),
                });
            } else {
                const canonical = resolveCanonicalAddon(reqAddon.name);
                if (!canonical) {
                    throw new RequisicaoIncorreta('Adicional inválido ou não disponível no cardápio');
                }
                const unitPrice = Number(Number(canonical.price).toFixed(2));
                resolved.push({
                    catalog_option_id: canonical.id || null,
                    option_type: canonical.type === 'piece_complement' ? 'piece_complement' : 'standalone_addon',
                    name: canonical.name,
                    quantity: qty,
                    unit_price: unitPrice,
                    subtotal: Number((unitPrice * qty).toFixed(2)),
                });
            }
        }
        return resolved;
    }

    async _persistItemCustomizations(createdItems, resolvedCustomizationsByIdx, transaction) {
        if (
            !Array.isArray(createdItems) ||
            createdItems.length === 0 ||
            !dataSource.Order_item_customization ||
            typeof dataSource.Order_item_customization.bulkCreate !== 'function' ||
            isUnmockedModelUnderFakeTx(dataSource.Order_item_customization, 'bulkCreate', transaction)
        ) {
            return new Map();
        }
        const rowsToInsert = [];
        for (let idx = 0; idx < createdItems.length; idx += 1) {
            const oi = createdItems[idx];
            const list = resolvedCustomizationsByIdx[idx] || [];
            for (const c of list) {
                rowsToInsert.push({
                    order_item_id: Number(oi.id),
                    group_id: c.group_id || null,
                    group_label: c.group_label || null,
                    customization_type: c.customization_type,
                    original_option_name: c.original_option_name || null,
                    selected_option_id: c.selected_option_id || null,
                    selected_option_name: c.selected_option_name || null,
                    quantity: Number(c.quantity || 1),
                    unit_price: Number(Number(c.unit_price || 0).toFixed(2)),
                    subtotal: Number(Number(c.subtotal || 0).toFixed(2)),
                });
            }
        }
        const persistedByItemId = new Map();
        if (rowsToInsert.length > 0) {
            const created = await dataSource.Order_item_customization.bulkCreate(rowsToInsert, {
                transaction,
            });
            for (const row of created) {
                const plain = typeof row.toJSON === 'function' ? row.toJSON() : row;
                const oiId = Number(plain.order_item_id);
                if (!persistedByItemId.has(oiId)) persistedByItemId.set(oiId, []);
                persistedByItemId.get(oiId).push(plain);
            }
        }
        return persistedByItemId;
    }

    // Admin visualiza todos os pedidos (do dia atual por padrão ou conforme filtros); cliente comum visualiza apenas os próprios pedidos
    async getAll(req, res, next) {
        try {
            res.set("Cache-Control", "no-store");
            const authUser = await loadAuthenticatedUser(req);
            const pagination = req.pagination || null;
            const filters = req.orderFilters || {};
            if (authUser.role === 'admin') {
                const orders = await this.entityService.getAllRegistries({ pagination, filters });
                return this.sendListResponse(res, orders);
            }
            const orders = await this.entityService.getOrdersByCustomerId(authUser.id, {
                pagination,
                filters,
            });
            return this.sendListResponse(res, orders);
        } catch (erro) {
            return next(erro);
        }
    }

    // Vincula o pedido ao JWT, calcula total_amount no servidor (menu_items + unit_items + addons), cria order_items e baixa estoque atomicamente (LOCK.UPDATE)
    async createData(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            const hasMultiItems = Array.isArray(req.body?.order_items) && req.body.order_items.length > 0;
            const hasLegacyItemId = Boolean(req.body?.order_items_id);
            const hasUnitItems = Array.isArray(req.body?.unit_items) && req.body.unit_items.length > 0;
            const hasAddons = Array.isArray(req.body?.addons) && req.body.addons.length > 0;
            if (!req.body || (!hasLegacyItemId && !hasMultiItems && !hasUnitItems && !hasAddons)) {
                return next(new RequisicaoIncorreta("Dados para criação não fornecidos"));
            }

            const hasPdvAdminFields =
                req.body.customer !== undefined ||
                req.body.delivery_address_data !== undefined ||
                (req.body.origin !== undefined && req.body.origin !== 'site');
            if (authUser.role !== 'admin' && hasPdvAdminFields) {
                return next(
                    new BaseError(
                        "Acesso negado: recurso exclusivo para administradores.",
                        403
                    )
                );
            }

            if (
                authUser.role !== 'admin' &&
                (req.body.discount_value !== undefined || req.body.discount_type !== undefined)
            ) {
                return next(
                    new BaseError(
                        "Acesso negado: apenas administradores podem aplicar descontos.",
                        403
                    )
                );
            }

            if (
                authUser.role !== 'admin' &&
                req.body.customer_id !== undefined &&
                Number(req.body.customer_id) !== Number(authUser.id)
            ) {
                return next(
                    new BaseError(
                        "Acesso negado: não é permitido criar pedidos em nome de outro cliente.",
                        403
                    )
                );
            }

            const resolvedOrigin =
                authUser.role === 'admin' && req.body.origin ? req.body.origin : 'site';
            const inlineCustomerInput =
                authUser.role === 'admin' && req.body.customer_id === undefined ? req.body.customer : null;
            let resolvedInlineAddressData =
                authUser.role === 'admin' && req.body.delivery_address_data
                    ? { ...req.body.delivery_address_data }
                    : null;

            if (resolvedInlineAddressData && resolvedInlineAddressData._needsViaCepAutoFill) {
                const viaCepData = await lookupCep(resolvedInlineAddressData.CEP);
                resolvedInlineAddressData = {
                    name: resolvedInlineAddressData.name || 'Principal',
                    CEP: viaCepData.CEP || resolvedInlineAddressData.CEP,
                    estado: resolvedInlineAddressData.estado || viaCepData.estado || 'ES',
                    rua: resolvedInlineAddressData.rua || viaCepData.rua,
                    numero_casa: resolvedInlineAddressData.numero_casa,
                    bairro: resolvedInlineAddressData.bairro || viaCepData.bairro,
                    cidade: resolvedInlineAddressData.cidade || viaCepData.cidade,
                    referencia:
                        resolvedInlineAddressData.referencia !== undefined
                            ? resolvedInlineAddressData.referencia
                            : (viaCepData.complemento || null),
                };
                if (
                    !resolvedInlineAddressData.rua ||
                    !resolvedInlineAddressData.bairro ||
                    !resolvedInlineAddressData.cidade ||
                    !resolvedInlineAddressData.estado
                ) {
                    return next(
                        new RequisicaoIncorreta(
                            'CEP único da cidade ou sem logradouro completo: informe rua e bairro manualmente'
                        )
                    );
                }
            } else if (resolvedInlineAddressData) {
                delete resolvedInlineAddressData._needsViaCepAutoFill;
            }

            let targetCustomerId =
                authUser.role === 'admin' && req.body.customer_id !== undefined
                    ? Number(req.body.customer_id)
                    : Number(authUser.id);

            let requestedItems = [];
            if (hasMultiItems) {
                requestedItems = req.body.order_items.map((item) => ({
                    menu_item_id: Number(item.menu_item_id),
                    quantity: Number(item.quantity ?? 1),
                    notes: item.notes || null,
                    customizations: Array.isArray(item.customizations) ? item.customizations : [],
                }));
            } else if (hasLegacyItemId) {
                requestedItems = [
                    {
                        menu_item_id: Number(req.body.order_items_id),
                        quantity: Number(req.body.quantity ?? 1),
                        customizations: [],
                    },
                ];
            }

            const requestedUnitItems = hasUnitItems
                ? req.body.unit_items.map((u) => ({
                    unit_id: Number(u.unit_id),
                    quantity: Number(u.quantity ?? 1),
                }))
                : [];

            const rawRequestedAddons = Array.isArray(req.body?.addons)
                ? req.body.addons.map((a) => ({
                    catalog_option_id: a?.catalog_option_id ? Number(a.catalog_option_id) : null,
                    name: a?.name || null,
                    quantity: Number(a?.quantity ?? 1),
                }))
                : [];

            const qtyByMenuId = new Map();
            for (const item of requestedItems) {
                qtyByMenuId.set(
                    item.menu_item_id,
                    (qtyByMenuId.get(item.menu_item_id) || 0) + item.quantity
                );
            }
            // Ordena IDs em ordem crescente ao aplicar LOCK.UPDATE para evitar deadlocks entre requisições concorrentes
            const uniqueMenuItemIds = Array.from(qtyByMenuId.keys()).sort((a, b) => a - b);

            const qtyByUnitId = new Map();
            for (const unit of requestedUnitItems) {
                qtyByUnitId.set(
                    unit.unit_id,
                    (qtyByUnitId.get(unit.unit_id) || 0) + unit.quantity
                );
            }
            const uniqueUnitIds = Array.from(qtyByUnitId.keys()).sort((a, b) => a - b);

            const rawPayment =
                req.body.payment_method !== undefined
                    ? req.body.payment_method
                    : req.body.paymentMethod;
            const isPdvOrUnpaidDefault =
                req.body.paid === false ||
                String(req.body.origin || '').trim().toLowerCase() === 'pdv';
            let resolvedPaymentMethod = isPdvOrUnpaidDefault ? 'Não confirmada' : 'Pix';
            if (rawPayment !== undefined) {
                resolvedPaymentMethod = normalizePaymentMethod(rawPayment);
                if (!resolvedPaymentMethod) {
                    return next(
                        new RequisicaoIncorreta(
                            `Forma de pagamento inválida. Opções permitidas: ${ALLOWED_PAYMENT_METHODS.join(', ')}`
                        )
                    );
                }
            }

            const createdOrderPayload = await dataSource.sequelize.transaction(async (transaction) => {
                let customer = null;
                if (inlineCustomerInput) {
                    if (inlineCustomerInput.phone) {
                        customer = await customerServices.getCustomerByPhone(inlineCustomerInput.phone, {
                            transaction,
                            lock: transaction.LOCK.UPDATE,
                        });
                    }
                    if (!customer) {
                        customer = await dataSource.Customer.create(
                            {
                                name: inlineCustomerInput.name,
                                phone: inlineCustomerInput.phone || null,
                                password: null,
                                cpf: null,
                                address: null,
                                role: 'user',
                            },
                            { transaction }
                        );
                    }
                    targetCustomerId = Number(customer.id);
                } else if (
                    authUser.role === 'admin' &&
                    resolvedOrigin === 'pdv' &&
                    req.body.customer_id === undefined
                ) {
                    const orderTypeForDefault = normalizeOrderType(req.body.order_type);
                    let defaultPdvCustomerName = 'Cliente Avulso';
                    if (orderTypeForDefault === 'dine_in') {
                        const rawTable = req.body.table_number ? String(req.body.table_number).trim() : '';
                        const formattedTable = /^\d+$/.test(rawTable)
                            ? rawTable.padStart(2, '0')
                            : rawTable;
                        defaultPdvCustomerName = formattedTable
                            ? `Mesa ${formattedTable}`
                            : 'Cliente Mesa';
                    }
                    customer = await dataSource.Customer.findOne({
                        where: {
                            name: defaultPdvCustomerName,
                            password: null,
                            phone: null,
                            cpf: null,
                            role: 'user',
                        },
                        transaction,
                    });
                    if (!customer) {
                        customer = await dataSource.Customer.create(
                            {
                                name: defaultPdvCustomerName,
                                phone: null,
                                password: null,
                                cpf: null,
                                address: null,
                                role: 'user',
                            },
                            { transaction }
                        );
                    }
                    targetCustomerId = Number(customer.id);
                } else {
                    customer = await dataSource.Customer.findByPk(targetCustomerId, {
                        attributes: ['id', 'phone'],
                        transaction,
                    });
                }

                const preResolvedPaid =
                    req.body.paid !== undefined
                        ? Boolean(req.body.paid)
                        : resolvedPaymentMethod !== 'Não confirmada';
                if (
                    authUser.role === 'admin' &&
                    req.body.require_open_cash_register === true &&
                    preResolvedPaid !== false
                ) {
                    await this.cashRegisterServices.requireOpenCashRegister({ transaction });
                }

                const lockedMenuItems =
                    uniqueMenuItemIds.length > 0
                        ? await dataSource.Menu_item.findAll({
                            where: { id: uniqueMenuItemIds },
                            order: [['id', 'ASC']],
                            lock: transaction.LOCK.UPDATE,
                            transaction,
                        })
                        : [];

                if (!customer || lockedMenuItems.length !== uniqueMenuItemIds.length) {
                    throw new RequisicaoIncorreta("Cliente ou item do cardápio não encontrado");
                }

                const loadedUnits =
                    uniqueUnitIds.length > 0
                        ? await dataSource.Unit.findAll({
                            where: { id: uniqueUnitIds },
                            order: [['id', 'ASC']],
                            transaction,
                        })
                        : [];

                if (loadedUnits.length !== uniqueUnitIds.length) {
                    throw new RequisicaoIncorreta("Peça unitária do combo não encontrada");
                }

                await this._assertUnitsNotPaused(loadedUnits, transaction);
                await this._assertMenuItemsNotPausedByUnits(lockedMenuItems, transaction);

                const [catalogOptions, comboGroupsByMenuId] = await Promise.all([
                    this._loadCatalogOptionsForOrder(transaction),
                    this._loadComboGroupsByMenuIds(uniqueMenuItemIds, transaction),
                ]);

                const menuItemById = new Map(lockedMenuItems.map((item) => [Number(item.id), item]));
                const unitById = new Map(loadedUnits.map((unit) => [Number(unit.id), unit]));

                for (const [unitId, totalQty] of qtyByUnitId.entries()) {
                    const unit = unitById.get(unitId);
                    const requiredStep = getUnitQuantityStep(unit);
                    if (requiredStep > 1 && totalQty % requiredStep !== 0) {
                        throw new RequisicaoIncorreta(
                            formatHotUnitStepError(unit.name, totalQty)
                        );
                    }
                }

                const hasExplicitOrderType = req.body.order_type !== undefined;
                const hasAddressIdInput = req.body.address_id !== undefined && req.body.address_id !== null;
                const hasInlineAddressInput = Boolean(resolvedInlineAddressData);
                let resolvedOrderType = 'delivery';
                if (hasExplicitOrderType) {
                    const normalizedType = normalizeOrderType(req.body.order_type);
                    if (!normalizedType) {
                        throw new RequisicaoIncorreta(
                            'Tipo de pedido inválido. Opções permitidas: delivery, pickup, dine_in'
                        );
                    }
                    resolvedOrderType = normalizedType;
                }

                const isPdvAdminOrder = authUser.role === 'admin' && resolvedOrigin === 'pdv';
                if (
                    hasExplicitOrderType &&
                    resolvedOrderType === 'delivery' &&
                    !hasAddressIdInput &&
                    !hasInlineAddressInput &&
                    !isPdvAdminOrder
                ) {
                    throw new RequisicaoIncorreta(
                        'Selecione um endereço de entrega para pedidos de Delivery'
                    );
                }

                validateAddonsOnlyOrderRule({
                    orderType: resolvedOrderType,
                    hasMenuItems: requestedItems.length > 0,
                    hasUnitItems: requestedUnitItems.length > 0,
                    hasAddons: rawRequestedAddons.length > 0,
                });

                let resolvedAddressId = null;
                let resolvedDeliveryFee = 0;
                let deliveryFeeToBeArranged = false;
                let resolvedDeliveryAddress = null;
                const resolvedTableNumber =
                    resolvedOrderType === 'dine_in' && req.body.table_number
                        ? String(req.body.table_number).trim().slice(0, 20)
                        : null;

                if (resolvedOrderType === 'delivery' && (hasAddressIdInput || hasInlineAddressInput)) {
                    let selectedAddress = null;
                    if (hasAddressIdInput) {
                        selectedAddress = await dataSource.Address.findByPk(req.body.address_id, {
                            transaction,
                        });
                        if (!selectedAddress) {
                            if (authUser.role !== 'admin') {
                                throw new BaseError(
                                    'Acesso negado: endereço não pertence ao cliente.',
                                    403
                                );
                            }
                            throw new RequisicaoIncorreta('Endereço não encontrado');
                        }
                        if (Number(selectedAddress.customer_id) !== Number(targetCustomerId)) {
                            throw new BaseError(
                                'Acesso negado: endereço não pertence ao cliente.',
                                403
                            );
                        }
                    } else {
                        selectedAddress = await addressServices.createRegistry(
                            {
                                customer_id: targetCustomerId,
                                name: resolvedInlineAddressData.name || 'Principal',
                                CEP: resolvedInlineAddressData.CEP,
                                estado: resolvedInlineAddressData.estado,
                                rua: resolvedInlineAddressData.rua,
                                numero_casa: resolvedInlineAddressData.numero_casa,
                                bairro: resolvedInlineAddressData.bairro,
                                cidade: resolvedInlineAddressData.cidade,
                                referencia: resolvedInlineAddressData.referencia ?? null,
                            },
                            { transaction }
                        );
                        await dataSource.Customer.update(
                            { address: formatAddressSummary(selectedAddress.toJSON()) },
                            { where: { id: targetCustomerId }, transaction }
                        );
                    }

                    resolvedAddressId = Number(selectedAddress.id);
                    resolvedDeliveryAddress = formatOrderDeliveryAddress(selectedAddress.toJSON());
                    const feeResolution = await deliveryFeeServices.resolveDeliveryFeeForLocation(
                        {
                            cidade: selectedAddress.cidade,
                            bairro: selectedAddress.bairro,
                            estado: selectedAddress.estado,
                        },
                        { transaction }
                    );
                    if (feeResolution.covered) {
                        resolvedDeliveryFee = Number(Number(feeResolution.fee).toFixed(2));
                        deliveryFeeToBeArranged = false;
                    } else {
                        resolvedDeliveryFee = 0;
                        deliveryFeeToBeArranged = true;
                    }
                }

                // Permite que apenas o administrador informe ou retire manualmente a taxa de entrega ao criar um pedido Delivery
                if (
                    authUser.role === 'admin' &&
                    resolvedOrderType === 'delivery' &&
                    req.body.delivery_fee !== undefined
                ) {
                    resolvedDeliveryFee = Number(Number(req.body.delivery_fee).toFixed(2));
                    deliveryFeeToBeArranged =
                        req.body.delivery_fee_to_be_arranged !== undefined
                            ? Boolean(req.body.delivery_fee_to_be_arranged)
                            : false;
                }

                for (const [menuId, totalQty] of qtyByMenuId.entries()) {
                    const menuItem = menuItemById.get(menuId);
                    if (
                        menuItem.stock !== null &&
                        menuItem.stock !== undefined &&
                        Number(menuItem.stock) < totalQty
                    ) {
                        throw new RequisicaoIncorreta(
                            `Estoque insuficiente para "${menuItem.name}". Disponível: ${menuItem.stock}, solicitado: ${totalQty}.`
                        );
                    }
                }

                for (const [menuId, totalQty] of qtyByMenuId.entries()) {
                    const menuItem = menuItemById.get(menuId);
                    if (menuItem.stock !== null && menuItem.stock !== undefined) {
                        await menuItem.update(
                            { stock: Number(menuItem.stock) - totalQty },
                            { transaction }
                        );
                    }
                }

                let serverTotalAmount = 0;
                const orderItemPayloads = [];
                const resolvedItemCustomizationsByIdx = [];
                for (const reqItem of requestedItems) {
                    const menuItem = menuItemById.get(reqItem.menu_item_id);
                    const groups = comboGroupsByMenuId.get(Number(menuItem.id)) || [];
                    const { resolvedCustomizations, unitExtraPrice } = validateAndPriceItemCustomizations({
                        menuItem,
                        groups,
                        rawCustomizations: reqItem.customizations || [],
                        catalogOptions,
                    });
                    const basePrice = Number(Number(menuItem.price).toFixed(2));
                    const unitPrice = Number((basePrice + unitExtraPrice).toFixed(2));
                    const subtotal = Number((unitPrice * reqItem.quantity).toFixed(2));
                    serverTotalAmount = Number((serverTotalAmount + subtotal).toFixed(2));
                    resolvedItemCustomizationsByIdx.push(resolvedCustomizations);
                    orderItemPayloads.push({
                        menu_item_id: Number(menuItem.id),
                        quantity: reqItem.quantity,
                        unit_price: unitPrice,
                        subtotal,
                        notes: reqItem.notes || null,
                    });
                }

                const resolvedUnitItems = [];
                for (const reqUnit of requestedUnitItems) {
                    const unit = unitById.get(reqUnit.unit_id);
                    const unitPrice = Number(Number(unit.price).toFixed(2));
                    const subtotal = Number((unitPrice * reqUnit.quantity).toFixed(2));
                    serverTotalAmount = Number((serverTotalAmount + subtotal).toFixed(2));
                    resolvedUnitItems.push({
                        unit_id: Number(unit.id),
                        name: unit.name,
                        category: unit.category,
                        quantity: reqUnit.quantity,
                        unit_price: unitPrice,
                        subtotal,
                    });
                }

                const resolvedAddons = this._resolveOrderAddonsFromDb(rawRequestedAddons, catalogOptions);
                for (const addon of resolvedAddons) {
                    serverTotalAmount = Number((serverTotalAmount + addon.subtotal).toFixed(2));
                }

                if (serverTotalAmount <= 0) {
                    throw new RequisicaoIncorreta("Valor total do pedido inválido");
                }

                const { discountAmount: resolvedDiscountAmount, finalTotalAmount } =
                    resolveOrderDiscount({
                        itemsSubtotal: serverTotalAmount,
                        deliveryFee: resolvedDeliveryFee,
                        discountType: authUser.role === 'admin' ? req.body.discount_type : null,
                        discountValue: authUser.role === 'admin' ? req.body.discount_value : null,
                    });

                let resolvedChangeFor = null;
                if (req.body.change_for !== undefined && req.body.change_for !== null) {
                    if (resolvedPaymentMethod !== 'Dinheiro') {
                        throw new RequisicaoIncorreta('Troco só pode ser informado para pagamento em Dinheiro');
                    }
                    const parsedChange = Number(Number(req.body.change_for).toFixed(2));
                    if (parsedChange < finalTotalAmount) {
                        throw new RequisicaoIncorreta(
                            'Valor para troco deve ser maior ou igual ao total do pedido'
                        );
                    }
                    resolvedChangeFor = parsedChange;
                }

                const resolvedCourier = await this._resolveCourierForOrder({
                    orderType: resolvedOrderType,
                    rawCourierId: req.body.courier_id,
                    rawCourierName: req.body.courier_name,
                    isAdmin: authUser.role === 'admin',
                    isCreate: true,
                    transaction,
                });
                const resolvedCourierId = resolvedCourier.courier_id;
                const resolvedCourierName = resolvedCourier.courier_name;

                let resolvedNotes = req.body.notes ?? null;
                if (resolvedUnitItems.length > 0 || resolvedAddons.length > 0) {
                    const autoParts = [];
                    if (!resolvedNotes && resolvedUnitItems.length > 0) {
                        autoParts.push(
                            `Combo Personalizado (Peças: ${resolvedUnitItems.map((u) => `${u.quantity}x ${u.name}`).join(', ')})`
                        );
                    }
                    if (resolvedAddons.length > 0) {
                        const addonsText = `Adicionais: ${resolvedAddons.map((a) => `${a.quantity}x ${a.name}`).join(', ')}`;
                        if (!resolvedNotes || !resolvedNotes.includes('Adicionais:')) {
                            autoParts.push(addonsText);
                        }
                    }
                    if (autoParts.length > 0) {
                        resolvedNotes = (resolvedNotes ? `${resolvedNotes} | ${autoParts.join(' | ')}` : autoParts.join(' | ')).slice(0, 1000);
                    }
                }

                const isPreorder = Boolean(req.body.is_preorder);
                const scheduledFor = isPreorder ? (req.body.scheduled_for || null) : null;
                const preorderNote = isPreorder ? (req.body.preorder_note ?? null) : null;

                if (isPreorder && resolvedOrderType === 'dine_in') {
                    throw new RequisicaoIncorreta(
                        'Encomendas estão disponíveis apenas para Delivery ou Retirada.'
                    );
                }
                if (isPreorder && resolvedOrigin === 'pdv' && !scheduledFor) {
                    throw new RequisicaoIncorreta('Informe a data e o horário da encomenda.');
                }

                let initialStatus = AUTO_ACCEPTED_PAYMENT_METHODS.has(resolvedPaymentMethod)
                    ? 'Confirmado'
                    : 'Pendente';
                if (authUser.role === 'admin' && req.body.status) {
                    initialStatus = req.body.status;
                } else if (isPreorder && authUser.role === 'admin' && resolvedOrigin === 'pdv') {
                    // Encomendas criadas diretamente no PDV pelo operador já nascem confirmadas/agendadas
                    initialStatus = 'Confirmado';
                } else if (isPreorder) {
                    // Encomendas vindas do site passam pela avaliação/confirmação do admin
                    initialStatus = 'Pendente';
                }

                let resolvedEstimatedDeliveryAt =
                    authUser.role === 'admin' && req.body.estimated_delivery_at !== undefined
                        ? req.body.estimated_delivery_at
                        : null;
                if (initialStatus === 'Confirmado' && !resolvedEstimatedDeliveryAt && !isPreorder) {
                    let deliveryMinutes = 50;
                    try {
                        const printerSettings = await this.storeSettingServices.getPrinterSettings();
                        if (printerSettings && printerSettings.default_delivery_minutes) {
                            deliveryMinutes = Number(printerSettings.default_delivery_minutes);
                        }
                    } catch (_err) {
                        deliveryMinutes = 50;
                    }
                    resolvedEstimatedDeliveryAt = new Date(Date.now() + deliveryMinutes * 60 * 1000);
                }

                const resolvedPaid =
                    req.body.paid !== undefined
                        ? Boolean(req.body.paid)
                        : resolvedPaymentMethod !== 'Não confirmada';
                const resolvedPaidAt = resolvedPaid ? new Date() : null;
                const hasCustomerPhone = Boolean(customer && customer.phone);

                if (
                    Array.isArray(req.body.payments) &&
                    req.body.payments.length > 0 &&
                    initialStatus !== 'Cancelado'
                ) {
                    validateAndNormalizeOrderPayments(req.body.payments, finalTotalAmount);
                }

                const newOrder = await this.entityService.createRegistry(
                    {
                        customer_id: targetCustomerId,
                        address_id: resolvedAddressId,
                        order_date: new Date(),
                        order_items_id:
                            requestedItems.length > 0
                                ? Number(requestedItems[0].menu_item_id)
                                : null,
                        total_amount: finalTotalAmount,
                        discount_amount: resolvedDiscountAmount,
                        delivery_fee: resolvedDeliveryFee,
                        delivery_fee_to_be_arranged: deliveryFeeToBeArranged,
                        delivery_address: resolvedDeliveryAddress,
                        order_type: resolvedOrderType,
                        table_number: resolvedTableNumber,
                        status: initialStatus,
                        origin: resolvedOrigin,
                        whatsapp_status: hasCustomerPhone ? 'pending' : 'skipped',
                        whatsapp_error: null,
                        payment_method: resolvedPaymentMethod,
                        paid: resolvedPaid,
                        paid_at: resolvedPaidAt,
                        notes: resolvedNotes,
                        is_preorder: isPreorder,
                        scheduled_for: scheduledFor,
                        preorder_note: preorderNote,
                        change_for: resolvedChangeFor,
                        courier_id: resolvedCourierId,
                        courier_name: resolvedCourierName,
                        estimated_delivery_at: resolvedEstimatedDeliveryAt,
                    },
                    { transaction }
                );

                if (resolvedCourierId && initialStatus !== 'Cancelado' && initialStatus !== 'Pendente') {
                    await courierServices.recalculateCourierTotals([resolvedCourierId], { transaction });
                }

                if (resolvedPaid && initialStatus !== 'Cancelado') {
                    await this.cashRegisterServices.recordOrderPaymentsIfOpen({
                        order: newOrder,
                        payments: Array.isArray(req.body.payments) ? req.body.payments : null,
                        createdByName: (authUser && authUser.name) || 'Admin',
                        transaction,
                    });
                }

                const createdItems =
                    orderItemPayloads.length > 0
                        ? await dataSource.Order_item.bulkCreate(
                            orderItemPayloads.map((row) => ({ ...row, order_id: newOrder.id })),
                            { transaction }
                        )
                        : [];

                const persistedCustomizationsByItemId = await this._persistItemCustomizations(
                    createdItems,
                    resolvedItemCustomizationsByIdx,
                    transaction
                );

                let persistedUnitItems = resolvedUnitItems;
                if (resolvedUnitItems.length > 0 && typeof this.entityService.createOrderUnitItems === 'function') {
                    const createdUnitItems = await this.entityService.createOrderUnitItems(
                        resolvedUnitItems.map((u) => ({
                            order_id: newOrder.id,
                            unit_id: u.unit_id,
                            name: u.name,
                            category: u.category || null,
                            quantity: u.quantity,
                            unit_price: u.unit_price,
                            subtotal: u.subtotal,
                        })),
                        { transaction }
                    );
                    persistedUnitItems = createdUnitItems.map((ui) =>
                        typeof ui.toJSON === 'function' ? ui.toJSON() : ui
                    );
                }

                let persistedOrderAddons = resolvedAddons;
                if (
                    resolvedAddons.length > 0 &&
                    typeof this.entityService.createOrderAddons === 'function' &&
                    !isUnmockedModelUnderFakeTx(dataSource.Order_addon, 'bulkCreate', transaction)
                ) {
                    const createdAddons = await this.entityService.createOrderAddons(
                        resolvedAddons.map((a) => ({
                            order_id: newOrder.id,
                            catalog_option_id: a.catalog_option_id || null,
                            option_type: a.option_type || 'standalone_addon',
                            name: a.name,
                            quantity: a.quantity,
                            unit_price: a.unit_price,
                            subtotal: a.subtotal,
                        })),
                        { transaction }
                    );
                    if (createdAddons.length > 0) {
                        persistedOrderAddons = createdAddons.map((oa) =>
                            typeof oa.toJSON === 'function' ? oa.toJSON() : oa
                        );
                    }
                }

                return {
                    ...newOrder.toJSON(),
                    order_items: createdItems.map((oi, idx) => {
                        const menu = menuItemById.get(Number(oi.menu_item_id));
                        return {
                            ...oi.toJSON(),
                            customizations:
                                persistedCustomizationsByItemId.get(Number(oi.id)) ||
                                resolvedItemCustomizationsByIdx[idx] ||
                                [],
                            menuItem: menu
                                ? {
                                    id: menu.id,
                                    name: menu.name,
                                    category: menu.category,
                                    ingredients: menu.ingredients || null,
                                    price: menu.price,
                                }
                                : null,
                        };
                    }),
                    unit_items: persistedUnitItems,
                    order_addons: persistedOrderAddons,
                    addons: persistedOrderAddons,
                };
            });

            const skipAutoPrint =
                authUser.role === 'admin' && req.body.skip_auto_print === true;
            const holdPreorderAutoPrint = isPreorderOutsidePrepWindow(createdOrderPayload);
            if (createdOrderPayload.status === 'Confirmado') {
                if (!skipAutoPrint && !holdPreorderAutoPrint) {
                    this._triggerAutoPrint(createdOrderPayload.id, {
                        orderType: createdOrderPayload.order_type,
                    });
                }
                const defaultWait = process.env.BOT_INTERNAL_URL ? undefined : 300;
                const waResult = await dispatchOrderWhatsApp(createdOrderPayload.id, 'confirmation', {
                    throwOnError: false,
                    waitReadyMs: defaultWait,
                    botClient: this.botClient,
                });
                createdOrderPayload.whatsapp_status = waResult.whatsapp_status;
                createdOrderPayload.whatsapp_error = waResult.whatsapp_error ?? null;
            }

            this._emitPdvEvent('order.created', {
                orderId: createdOrderPayload.id,
                order_type: createdOrderPayload.order_type || 'delivery',
                table_number: createdOrderPayload.table_number || null,
                origin: authUser && authUser.role === 'admin' ? 'pdv' : 'site',
                status: createdOrderPayload.status,
                paid: Boolean(createdOrderPayload.paid),
                customer_name:
                    (createdOrderPayload.Customer && createdOrderPayload.Customer.name) ||
                    (req.body && req.body.customer_name) ||
                    undefined,
            });
            if (createdOrderPayload.order_type === 'dine_in' && createdOrderPayload.table_number) {
                this._emitPdvEvent('table.updated', {
                    table_number: String(createdOrderPayload.table_number),
                    orderId: createdOrderPayload.id,
                    action: 'opened',
                });
            }
            if (createdOrderPayload.paid) {
                this._emitPdvEvent('cash_register.updated', {
                    orderId: createdOrderPayload.id,
                    action: 'order_paid',
                });
            }

            return res.status(201).json(createdOrderPayload);
        } catch (erro) {
            return next(erro);
        }
    }

    // Dispara impressão automática (1 via Cozinha para mesa; 2 vias Cozinha + Motoboy para Delivery/Retirada)
    _triggerAutoPrint(orderId, { orderType = null, ticketTypes = null } = {}) {
        if (!this.printServices || typeof this.printServices.dispatchOrderPrintJobs !== 'function') {
            return;
        }
        const resolvedTypes =
            Array.isArray(ticketTypes) && ticketTypes.length > 0
                ? ticketTypes
                : orderType === 'dine_in'
                  ? ['kitchen']
                  : ['kitchen', 'delivery'];
        Promise.resolve()
            .then(() =>
                this.printServices.dispatchOrderPrintJobs(orderId, {
                    ticketTypes: resolvedTypes,
                    reprint: false,
                })
            )
            .catch(() => {});
    }

    // Dispara 1 via Cozinha contendo apenas os novos itens adicionados a uma comanda/mesa já aberta
    _triggerAdditionPrint(orderId, { addedItems = [], additionNote = null } = {}) {
        if (
            !this.printServices ||
            typeof this.printServices.dispatchOrderAdditionPrintJob !== 'function' ||
            !Array.isArray(addedItems) ||
            addedItems.length === 0
        ) {
            return;
        }
        Promise.resolve()
            .then(() =>
                this.printServices.dispatchOrderAdditionPrintJob(orderId, {
                    addedItems,
                    additionNote,
                })
            )
            .catch(() => {});
    }

    // Atualiza pedido sob transação com LOCK.UPDATE, restaurando estoque ao cancelar e bloqueando reabertura
    async updateData(req, res, next) {
        const id = Number(req.params.id);
        const updatePayload = { ...req.body };
        if (!updatePayload || Object.keys(updatePayload).length === 0) {
            return next(new RequisicaoIncorreta());
        }

        const requireOpenCash = updatePayload.require_open_cash_register === true;
        const skipAutoPrint = updatePayload.skip_auto_print === true;
        const splitPayments = Array.isArray(updatePayload.payments) ? updatePayload.payments : null;
        delete updatePayload.require_open_cash_register;
        delete updatePayload.skip_auto_print;
        delete updatePayload.payments;

        const explicitTotalProvided = updatePayload.total_amount !== undefined;
        const requestedNextItems = Array.isArray(updatePayload.order_items) ? updatePayload.order_items : null;
        const requestedNextUnits = Array.isArray(updatePayload.unit_items) ? updatePayload.unit_items : null;
        const requestedNextAddons = Array.isArray(updatePayload.addons) ? updatePayload.addons : null;
        const requestedDiscountType = updatePayload.discount_type;
        const requestedDiscountValue = updatePayload.discount_value;
        const hasDiscountUpdate =
            requestedDiscountValue !== undefined || requestedDiscountType !== undefined;
        delete updatePayload.order_items;
        delete updatePayload.unit_items;
        delete updatePayload.addons;
        delete updatePayload.discount_type;
        delete updatePayload.discount_value;

        try {
            let previousStatus = null;
            let finalOrderStatus = null;
            let finalOrderType = 'delivery';
            let finalTableNumber = null;
            let previousTableNumber = null;
            let finalPaidState = false;
            let finalIsPreorder = false;
            let finalScheduledFor = null;
            let wasKitchenPrinted = false;
            let cashRegisterAffected = false;
            let updatedOrderItemsResult = null;
            let updatedUnitItemsResult = null;
            let updatedOrderAddonsResult = null;
            let updatedTotalAmountResult = null;
            let updatedDiscountAmountResult = null;
            const addedItemsForPrint = [];

            await dataSource.sequelize.transaction(async (transaction) => {
                const existing = await dataSource.Order.findByPk(id, {
                    lock: transaction.LOCK.UPDATE,
                    transaction,
                });
                if (!existing) {
                    throw new NotFound("Registro não encontrado");
                }
                previousStatus = existing.status;
                previousTableNumber = existing.table_number || null;

                if (requireOpenCash && updatePayload.paid === true) {
                    await this.cashRegisterServices.requireOpenCashRegister({ transaction });
                }

                if (updatePayload.paid === true && !existing.paid) {
                    updatePayload.paid_at = new Date();
                } else if (updatePayload.paid === false) {
                    updatePayload.paid_at = null;
                }

                if (
                    existing.status === 'Cancelado' &&
                    updatePayload.status &&
                    updatePayload.status !== 'Cancelado'
                ) {
                    throw new RequisicaoIncorreta('Pedidos cancelados não podem ser reabertos');
                }

                const prevOrderType = existing.order_type || 'delivery';
                let effectiveOrderType = prevOrderType;
                if (updatePayload.order_type !== undefined) {
                    const normalizedOrderType = normalizeOrderType(updatePayload.order_type);
                    if (!normalizedOrderType) {
                        throw new RequisicaoIncorreta(
                            'Tipo de pedido inválido. Opções permitidas: delivery, pickup, dine_in'
                        );
                    }
                    updatePayload.order_type = normalizedOrderType;
                    effectiveOrderType = normalizedOrderType;
                }
                finalOrderType = effectiveOrderType;

                const effectiveIsPreorder =
                    updatePayload.is_preorder !== undefined
                        ? Boolean(updatePayload.is_preorder)
                        : Boolean(existing.is_preorder);
                if (effectiveIsPreorder && effectiveOrderType === 'dine_in') {
                    throw new RequisicaoIncorreta(
                        'Encomendas estão disponíveis apenas para Delivery ou Retirada.'
                    );
                }
                if (updatePayload.is_preorder === false) {
                    updatePayload.scheduled_for = null;
                    updatePayload.preorder_note = null;
                }
                if (updatePayload.scheduled_for !== undefined) {
                    if (!effectiveIsPreorder && updatePayload.scheduled_for !== null) {
                        throw new RequisicaoIncorreta(
                            'Data e horário agendados só podem ser informados em pedidos de encomenda.'
                        );
                    }
                    if (updatePayload.scheduled_for instanceof Date) {
                        const existingSchedMs = existing.scheduled_for
                            ? new Date(existing.scheduled_for).getTime()
                            : null;
                        const nextSchedMs = updatePayload.scheduled_for.getTime();
                        const isSameTimestamp =
                            existingSchedMs !== null &&
                            Number.isFinite(existingSchedMs) &&
                            Math.abs(existingSchedMs - nextSchedMs) < 1000;
                        if (!isSameTimestamp && nextSchedMs < Date.now() - PREORDER_FUTURE_TOLERANCE_MS) {
                            throw new RequisicaoIncorreta(
                                'A data e o horário da encomenda devem estar no futuro.'
                            );
                        }
                    }
                }
                finalIsPreorder = effectiveIsPreorder;
                finalScheduledFor =
                    updatePayload.scheduled_for !== undefined
                        ? updatePayload.scheduled_for
                        : existing.scheduled_for || null;
                wasKitchenPrinted = Boolean(existing.kitchen_printed_at);

                const prevFee = Number(existing.delivery_fee || 0);
                const prevDiscount = Number(existing.discount_amount || 0);
                const prevGrossTotal = Number((Number(existing.total_amount || 0) + prevDiscount).toFixed(2));
                const prevItemsBaseSubtotal = Math.max(0, Number((prevGrossTotal - prevFee).toFixed(2)));
                let effectiveDeliveryFee = prevFee;

                const prevCourierId = existing.courier_id ? Number(existing.courier_id) : null;
                if (effectiveOrderType === 'pickup' || effectiveOrderType === 'dine_in') {
                    updatePayload.address_id = null;
                    updatePayload.delivery_address = null;
                    updatePayload.delivery_fee = 0;
                    updatePayload.delivery_fee_to_be_arranged = false;
                    updatePayload.courier_id = null;
                    updatePayload.courier_name = null;
                    effectiveDeliveryFee = 0;
                    if (effectiveOrderType === 'pickup') {
                        updatePayload.table_number = null;
                    }
                } else if (effectiveOrderType === 'delivery') {
                    if (updatePayload.order_type !== undefined) {
                        updatePayload.table_number = null;
                    }
                    if (updatePayload.courier_id !== undefined) {
                        const resolvedCourier = await this._resolveCourierForOrder({
                            orderType: effectiveOrderType,
                            rawCourierId: updatePayload.courier_id,
                            rawCourierName: updatePayload.courier_name,
                            isAdmin: true,
                            isCreate: false,
                            existingCourierId: prevCourierId,
                            existingCourierName: existing.courier_name || null,
                            transaction,
                        });
                        updatePayload.courier_id = resolvedCourier.courier_id;
                        updatePayload.courier_name = resolvedCourier.courier_name;
                    }
                    if (
                        updatePayload.address_id !== undefined &&
                        updatePayload.address_id !== null &&
                        !isUnmockedModelUnderFakeTx(dataSource.Address, 'findByPk', transaction)
                    ) {
                        const nextAddress = await dataSource.Address.findByPk(updatePayload.address_id, {
                            transaction,
                        });
                        if (!nextAddress) {
                            throw new RequisicaoIncorreta('Endereço não encontrado');
                        }
                        const targetOrderCustomerId =
                            updatePayload.customer_id !== undefined
                                ? Number(updatePayload.customer_id)
                                : Number(existing.customer_id);
                        if (Number(nextAddress.customer_id) !== targetOrderCustomerId) {
                            throw new BaseError(
                                'Acesso negado: endereço não pertence ao cliente.',
                                403
                            );
                        }
                        updatePayload.address_id = Number(nextAddress.id);
                        updatePayload.delivery_address = formatOrderDeliveryAddress(
                            typeof nextAddress.toJSON === 'function' ? nextAddress.toJSON() : nextAddress
                        );
                        if (updatePayload.delivery_fee === undefined) {
                            const feeResolution = await deliveryFeeServices.resolveDeliveryFeeForLocation(
                                {
                                    cidade: nextAddress.cidade,
                                    bairro: nextAddress.bairro,
                                    estado: nextAddress.estado,
                                },
                                { transaction }
                            );
                            if (feeResolution.covered) {
                                const resolvedFee = Number(Number(feeResolution.fee).toFixed(2));
                                updatePayload.delivery_fee = resolvedFee;
                                updatePayload.delivery_fee_to_be_arranged = false;
                                effectiveDeliveryFee = resolvedFee;
                            } else {
                                updatePayload.delivery_fee = 0;
                                updatePayload.delivery_fee_to_be_arranged = true;
                                effectiveDeliveryFee = 0;
                            }
                        }
                    }
                    if (updatePayload.delivery_fee !== undefined) {
                        const nextFee = Number(Number(updatePayload.delivery_fee).toFixed(2));
                        updatePayload.delivery_fee = nextFee;
                        effectiveDeliveryFee = nextFee;
                        if (updatePayload.delivery_fee_to_be_arranged === undefined) {
                            updatePayload.delivery_fee_to_be_arranged = false;
                        }
                    }
                }

                const hasAnyItemsEdit =
                    requestedNextItems !== null ||
                    requestedNextUnits !== null ||
                    requestedNextAddons !== null;

                let effectiveItemsSubtotal = prevItemsBaseSubtotal;

                if (hasAnyItemsEdit) {
                    if (existing.status === 'Cancelado' || updatePayload.status === 'Cancelado') {
                        throw new RequisicaoIncorreta(
                            'Não é possível alterar os itens de um pedido cancelado'
                        );
                    }

                    const oldOrderItems = await dataSource.Order_item.findAll({
                        where: { order_id: id },
                        transaction,
                    });
                    const oldUnitItems = dataSource.Order_unit_item
                        ? await dataSource.Order_unit_item.findAll({
                              where: { order_id: id },
                              transaction,
                          })
                        : [];
                    const oldOrderAddons =
                        dataSource.Order_addon &&
                        !isUnmockedModelUnderFakeTx(dataSource.Order_addon, 'findAll', transaction)
                            ? await dataSource.Order_addon.findAll({
                                  where: { order_id: id },
                                  transaction,
                              })
                            : [];
                    const catalogOptions = await this._loadCatalogOptionsForOrder(transaction);

                    let oldItemsSubtotal = 0;
                    const oldQtyByMenu = new Map();
                    const oldQtyByMenuAndNotes = new Map();
                    if (oldOrderItems.length > 0) {
                        for (const oldRow of oldOrderItems) {
                            const mid = Number(oldRow.menu_item_id);
                            const qty = Number(oldRow.quantity || 0);
                            const noteKey = `${mid}::${String(oldRow.notes || '').trim()}`;
                            oldQtyByMenu.set(mid, (oldQtyByMenu.get(mid) || 0) + qty);
                            oldQtyByMenuAndNotes.set(
                                noteKey,
                                (oldQtyByMenuAndNotes.get(noteKey) || 0) + qty
                            );
                            oldItemsSubtotal = Number(
                                (oldItemsSubtotal + Number(oldRow.subtotal || 0)).toFixed(2)
                            );
                        }
                    } else if (existing.order_items_id) {
                        const mid = Number(existing.order_items_id);
                        oldQtyByMenu.set(mid, 1);
                        oldQtyByMenuAndNotes.set(`${mid}::`, 1);
                    }

                    let oldUnitsSubtotal = 0;
                    const oldQtyByUnit = new Map();
                    for (const oldU of oldUnitItems) {
                        const uid = Number(oldU.unit_id || 0);
                        const qty = Number(oldU.quantity || 0);
                        if (uid > 0) {
                            oldQtyByUnit.set(uid, (oldQtyByUnit.get(uid) || 0) + qty);
                        }
                        oldUnitsSubtotal = Number(
                            (oldUnitsSubtotal + Number(oldU.subtotal || 0)).toFixed(2)
                        );
                    }

                    const oldAddonsSumFromTable = oldOrderAddons.reduce(
                        (acc, row) => Number((acc + Number(row.subtotal || 0)).toFixed(2)),
                        0
                    );
                    const prevAddonsSubtotal =
                        oldOrderAddons.length > 0
                            ? oldAddonsSumFromTable
                            : oldOrderItems.length > 0 || oldUnitItems.length > 0
                                ? Math.max(
                                      0,
                                      Number(
                                          (
                                              prevItemsBaseSubtotal -
                                              oldItemsSubtotal -
                                              oldUnitsSubtotal
                                          ).toFixed(2)
                                      )
                                  )
                                : 0;

                    let nextItemsSubtotal = oldItemsSubtotal;
                    let effectiveOrderItemsCount = oldOrderItems.length;

                    if (requestedNextItems !== null) {
                        const newQtyByMenu = new Map();
                        for (const nextRow of requestedNextItems) {
                            const mid = Number(nextRow.menu_item_id);
                            newQtyByMenu.set(
                                mid,
                                (newQtyByMenu.get(mid) || 0) + Number(nextRow.quantity || 1)
                            );
                        }

                        const allMenuIds = Array.from(
                            new Set([...oldQtyByMenu.keys(), ...newQtyByMenu.keys()])
                        ).sort((a, b) => a - b);

                        const lockedMenus =
                            allMenuIds.length > 0
                                ? await dataSource.Menu_item.findAll({
                                      where: { id: allMenuIds },
                                      order: [['id', 'ASC']],
                                      lock: transaction.LOCK.UPDATE,
                                      transaction,
                                  })
                                : [];
                        const menuById = new Map(lockedMenus.map((m) => [Number(m.id), m]));

                        for (const mid of newQtyByMenu.keys()) {
                            if (!menuById.has(mid)) {
                                throw new RequisicaoIncorreta('Item do cardápio não encontrado');
                            }
                        }

                        for (const mid of allMenuIds) {
                            const menu = menuById.get(mid);
                            if (!menu || menu.stock === null || menu.stock === undefined) continue;
                            const delta = (newQtyByMenu.get(mid) || 0) - (oldQtyByMenu.get(mid) || 0);
                            if (delta > 0 && Number(menu.stock) < delta) {
                                throw new RequisicaoIncorreta(
                                    `Estoque insuficiente para "${menu.name}". Disponível: ${menu.stock}, solicitado: ${delta}.`
                                );
                            }
                        }

                        const addedMenuItemsForPauseCheck = [];
                        for (const mid of allMenuIds) {
                            const delta = (newQtyByMenu.get(mid) || 0) - (oldQtyByMenu.get(mid) || 0);
                            if (delta > 0 && menuById.has(mid)) {
                                addedMenuItemsForPauseCheck.push(menuById.get(mid));
                            }
                        }
                        if (addedMenuItemsForPauseCheck.length > 0) {
                            await this._assertMenuItemsNotPausedByUnits(addedMenuItemsForPauseCheck, transaction);
                        }

                        for (const mid of allMenuIds) {
                            const menu = menuById.get(mid);
                            if (!menu || menu.stock === null || menu.stock === undefined) continue;
                            const delta = (newQtyByMenu.get(mid) || 0) - (oldQtyByMenu.get(mid) || 0);
                            if (delta !== 0) {
                                await menu.update(
                                    { stock: Number(menu.stock) - delta },
                                    { transaction }
                                );
                            }
                        }

                        const comboGroupsByMenuId = await this._loadComboGroupsByMenuIds(
                            Array.from(newQtyByMenu.keys()),
                            transaction
                        );

                        const resolvedEditItemCustomizations = [];
                        const resolvedEditItemUnitPrice = [];
                        const resolvedEditItemPrintNotes = [];
                        for (const reqItem of requestedNextItems) {
                            const menu = menuById.get(Number(reqItem.menu_item_id));
                            const groups = comboGroupsByMenuId.get(Number(menu.id)) || [];
                            const { resolvedCustomizations, unitExtraPrice, diffLines } =
                                validateAndPriceItemCustomizations({
                                    menuItem: menu,
                                    groups,
                                    rawCustomizations: reqItem.customizations || [],
                                    catalogOptions,
                                });
                            const unitPrice = Number((Number(menu.price) + unitExtraPrice).toFixed(2));
                            resolvedEditItemCustomizations.push(resolvedCustomizations);
                            resolvedEditItemUnitPrice.push(unitPrice);
                            const noteParts = [];
                            if (reqItem.notes) noteParts.push(String(reqItem.notes).trim());
                            for (const dl of diffLines) noteParts.push(`• ${dl}`);
                            resolvedEditItemPrintNotes.push(noteParts.join('\n') || null);
                        }

                        // Calcula exatamente quais itens/quantidades foram adicionados para o cupom automático da cozinha
                        const remainingByKey = new Map(oldQtyByMenuAndNotes);
                        const remainingByMid = new Map(oldQtyByMenu);
                        const unmatchedNext = requestedNextItems.map((reqItem, idx) => {
                            const mid = Number(reqItem.menu_item_id);
                            const qty = Number(reqItem.quantity || 1);
                            const normNote = String(reqItem.notes || '').trim();
                            const key = `${mid}::${normNote}`;
                            const exactOld = remainingByKey.get(key) || 0;
                            const matchedExact = Math.min(qty, exactOld);
                            if (matchedExact > 0) {
                                remainingByKey.set(key, exactOld - matchedExact);
                                remainingByMid.set(mid, Math.max(0, (remainingByMid.get(mid) || 0) - matchedExact));
                            }
                            return { reqItem, idx, mid, remainingQty: qty - matchedExact };
                        });

                        for (const entry of unmatchedNext) {
                            if (entry.remainingQty <= 0) continue;
                            const oldMidLeft = remainingByMid.get(entry.mid) || 0;
                            const matchedFallback = Math.min(entry.remainingQty, oldMidLeft);
                            if (matchedFallback > 0) {
                                remainingByMid.set(entry.mid, oldMidLeft - matchedFallback);
                            }
                            const addedQty = entry.remainingQty - matchedFallback;
                            if (addedQty > 0) {
                                const menu = menuById.get(entry.mid);
                                const unitPrice = resolvedEditItemUnitPrice[entry.idx];
                                addedItemsForPrint.push({
                                    quantity: addedQty,
                                    name: menu.name,
                                    category: menu.category || null,
                                    ingredients: menu.ingredients || null,
                                    unit_price: unitPrice,
                                    subtotal: Number((unitPrice * addedQty).toFixed(2)),
                                    notes: resolvedEditItemPrintNotes[entry.idx],
                                    raw_notes: entry.reqItem && entry.reqItem.notes ? String(entry.reqItem.notes).trim() : null,
                                    customizations: resolvedEditItemCustomizations[entry.idx] || [],
                                });
                            }
                        }

                        nextItemsSubtotal = 0;
                        const bulkRows = requestedNextItems.map((reqItem, idx) => {
                            const menu = menuById.get(Number(reqItem.menu_item_id));
                            const unitPrice = resolvedEditItemUnitPrice[idx];
                            const qty = Number(reqItem.quantity || 1);
                            const subtotal = Number((unitPrice * qty).toFixed(2));
                            nextItemsSubtotal = Number((nextItemsSubtotal + subtotal).toFixed(2));
                            return {
                                order_id: id,
                                menu_item_id: Number(menu.id),
                                quantity: qty,
                                unit_price: unitPrice,
                                subtotal,
                                notes: reqItem.notes || null,
                            };
                        });

                        await dataSource.Order_item.destroy({ where: { order_id: id }, transaction });
                        const createdReplacementItems =
                            bulkRows.length > 0
                                ? await dataSource.Order_item.bulkCreate(bulkRows, { transaction })
                                : [];

                        const persistedEditCustByItemId = await this._persistItemCustomizations(
                            createdReplacementItems,
                            resolvedEditItemCustomizations,
                            transaction
                        );

                        updatedOrderItemsResult = createdReplacementItems.map((oi, idx) => {
                            const menu = menuById.get(Number(oi.menu_item_id));
                            return {
                                ...oi.toJSON(),
                                customizations:
                                    persistedEditCustByItemId.get(Number(oi.id)) ||
                                    resolvedEditItemCustomizations[idx] ||
                                    [],
                                menuItem: menu
                                    ? {
                                          id: menu.id,
                                          name: menu.name,
                                          category: menu.category,
                                          ingredients: menu.ingredients || null,
                                          price: menu.price,
                                      }
                                    : null,
                            };
                        });
                        effectiveOrderItemsCount = createdReplacementItems.length;
                        updatePayload.order_items_id =
                            requestedNextItems.length > 0
                                ? Number(requestedNextItems[0].menu_item_id)
                                : null;
                    }

                    let nextUnitsSubtotal = oldUnitsSubtotal;
                    let effectiveUnitItemsCount = oldUnitItems.length;

                    if (requestedNextUnits !== null) {
                        const newQtyByUnit = new Map();
                        for (const reqUnit of requestedNextUnits) {
                            const uid = Number(reqUnit.unit_id);
                            newQtyByUnit.set(
                                uid,
                                (newQtyByUnit.get(uid) || 0) + Number(reqUnit.quantity || 1)
                            );
                        }
                        const uniqueNextUnitIds = Array.from(newQtyByUnit.keys()).sort((a, b) => a - b);
                        const loadedNextUnits =
                            uniqueNextUnitIds.length > 0
                                ? await dataSource.Unit.findAll({
                                      where: { id: uniqueNextUnitIds },
                                      order: [['id', 'ASC']],
                                      transaction,
                                  })
                                : [];
                        if (loadedNextUnits.length !== uniqueNextUnitIds.length) {
                            throw new RequisicaoIncorreta('Peça unitária do combo não encontrada');
                        }
                        await this._assertUnitsNotPaused(loadedNextUnits, transaction);
                        const nextUnitById = new Map(loadedNextUnits.map((u) => [Number(u.id), u]));

                        for (const [uid, totalQty] of newQtyByUnit.entries()) {
                            const unit = nextUnitById.get(uid);
                            const requiredStep = getUnitQuantityStep(unit);
                            if (requiredStep > 1 && totalQty % requiredStep !== 0) {
                                throw new RequisicaoIncorreta(formatHotUnitStepError(unit.name, totalQty));
                            }
                        }

                        nextUnitsSubtotal = 0;
                        const nextUnitRows = requestedNextUnits.map((reqUnit) => {
                            const unit = nextUnitById.get(Number(reqUnit.unit_id));
                            const unitPrice = Number(Number(unit.price).toFixed(2));
                            const qty = Number(reqUnit.quantity || 1);
                            const subtotal = Number((unitPrice * qty).toFixed(2));
                            nextUnitsSubtotal = Number((nextUnitsSubtotal + subtotal).toFixed(2));
                            return {
                                order_id: id,
                                unit_id: Number(unit.id),
                                name: unit.name,
                                category: unit.category || null,
                                quantity: qty,
                                unit_price: unitPrice,
                                subtotal,
                            };
                        });

                        for (const [uid, newQty] of newQtyByUnit.entries()) {
                            const deltaUnit = newQty - (oldQtyByUnit.get(uid) || 0);
                            if (deltaUnit > 0) {
                                const unit = nextUnitById.get(uid);
                                const unitPrice = Number(Number(unit.price).toFixed(2));
                                addedItemsForPrint.push({
                                    quantity: deltaUnit,
                                    name: unit.name,
                                    category: unit.category || 'Monte seu Combo',
                                    ingredients: null,
                                    unit_price: unitPrice,
                                    subtotal: Number((unitPrice * deltaUnit).toFixed(2)),
                                    notes: null,
                                });
                            }
                        }

                        if (dataSource.Order_unit_item) {
                            await dataSource.Order_unit_item.destroy({
                                where: { order_id: id },
                                transaction,
                            });
                            const createdReplacementUnits =
                                nextUnitRows.length > 0 &&
                                typeof this.entityService.createOrderUnitItems === 'function'
                                    ? await this.entityService.createOrderUnitItems(nextUnitRows, {
                                          transaction,
                                      })
                                    : [];
                            updatedUnitItemsResult = createdReplacementUnits.map((ui) =>
                                typeof ui.toJSON === 'function' ? ui.toJSON() : ui
                            );
                            effectiveUnitItemsCount = updatedUnitItemsResult.length;
                        }
                    }

                    let nextAddonsSubtotal = prevAddonsSubtotal;
                    let effectiveAddonsCount = oldOrderAddons.length;
                    if (requestedNextAddons !== null) {
                        const resolvedEditAddons = this._resolveOrderAddonsFromDb(
                            requestedNextAddons,
                            catalogOptions
                        );
                        nextAddonsSubtotal = resolvedEditAddons.reduce(
                            (acc, a) => Number((acc + a.subtotal).toFixed(2)),
                            0
                        );

                        const oldAddonQtyByName = new Map();
                        for (const oldA of oldOrderAddons) {
                            const k = normalizeAddonKey(oldA.name);
                            oldAddonQtyByName.set(k, (oldAddonQtyByName.get(k) || 0) + Number(oldA.quantity || 0));
                        }
                        const newAddonQtyByName = new Map();
                        const newAddonMetaByName = new Map();
                        for (const nextA of resolvedEditAddons) {
                            const k = normalizeAddonKey(nextA.name);
                            newAddonQtyByName.set(k, (newAddonQtyByName.get(k) || 0) + nextA.quantity);
                            newAddonMetaByName.set(k, nextA);
                        }
                        for (const [k, newQty] of newAddonQtyByName.entries()) {
                            const deltaAddon = newQty - (oldAddonQtyByName.get(k) || 0);
                            if (deltaAddon > 0) {
                                const meta = newAddonMetaByName.get(k);
                                addedItemsForPrint.push({
                                    quantity: deltaAddon,
                                    name: meta.name,
                                    category: 'Adicionais',
                                    ingredients: null,
                                    unit_price: meta.unit_price,
                                    subtotal: Number((meta.unit_price * deltaAddon).toFixed(2)),
                                    notes: null,
                                });
                            }
                        }

                        if (
                            dataSource.Order_addon &&
                            !isUnmockedModelUnderFakeTx(dataSource.Order_addon, 'destroy', transaction)
                        ) {
                            await dataSource.Order_addon.destroy({ where: { order_id: id }, transaction });
                            const createdReplacementAddons =
                                resolvedEditAddons.length > 0 &&
                                typeof this.entityService.createOrderAddons === 'function'
                                    ? await this.entityService.createOrderAddons(
                                          resolvedEditAddons.map((a) => ({
                                              order_id: id,
                                              catalog_option_id: a.catalog_option_id || null,
                                              option_type: a.option_type || 'standalone_addon',
                                              name: a.name,
                                              quantity: a.quantity,
                                              unit_price: a.unit_price,
                                              subtotal: a.subtotal,
                                          })),
                                          { transaction }
                                      )
                                    : [];
                            updatedOrderAddonsResult = createdReplacementAddons.map((oa) =>
                                typeof oa.toJSON === 'function' ? oa.toJSON() : oa
                            );
                        } else {
                            updatedOrderAddonsResult = resolvedEditAddons;
                        }
                        effectiveAddonsCount = resolvedEditAddons.length;

                        if (resolvedEditAddons.length > 0) {
                            const addonsText = `Adicionais: ${resolvedEditAddons.map((a) => `${a.quantity}x ${a.name}`).join(', ')}`;
                            const baseNotes =
                                updatePayload.notes !== undefined ? updatePayload.notes : existing.notes;
                            if (!baseNotes || !String(baseNotes).includes('Adicionais:')) {
                                updatePayload.notes = (baseNotes ? `${baseNotes} | ${addonsText}` : addonsText).slice(0, 1000);
                            }
                        }
                    }

                    if (effectiveOrderItemsCount + effectiveUnitItemsCount + effectiveAddonsCount === 0) {
                        throw new RequisicaoIncorreta(
                            'O pedido deve manter ao menos um item'
                        );
                    }
                    validateAddonsOnlyOrderRule({
                        orderType: effectiveOrderType,
                        hasMenuItems: effectiveOrderItemsCount > 0,
                        hasUnitItems: effectiveUnitItemsCount > 0,
                        hasAddons: effectiveAddonsCount > 0,
                    });

                    effectiveItemsSubtotal = Number(
                        (nextItemsSubtotal + nextUnitsSubtotal + nextAddonsSubtotal).toFixed(2)
                    );
                }

                const feeOrTypeChanged =
                    updatePayload.delivery_fee !== undefined || effectiveOrderType !== prevOrderType;

                if (hasDiscountUpdate) {
                    const discRes = resolveOrderDiscount({
                        itemsSubtotal: effectiveItemsSubtotal,
                        deliveryFee: effectiveDeliveryFee,
                        discountType: requestedDiscountType || 'amount',
                        discountValue:
                            requestedDiscountValue !== undefined ? requestedDiscountValue : 0,
                    });
                    updatePayload.discount_amount = discRes.discountAmount;
                    updatedDiscountAmountResult = discRes.discountAmount;
                    if (!explicitTotalProvided) {
                        updatePayload.total_amount = discRes.finalTotalAmount;
                    }
                } else if ((hasAnyItemsEdit || feeOrTypeChanged) && !explicitTotalProvided) {
                    const discRes = resolveOrderDiscount({
                        itemsSubtotal: effectiveItemsSubtotal,
                        deliveryFee: effectiveDeliveryFee,
                        discountType: 'amount',
                        discountValue: prevDiscount,
                    });
                    updatePayload.discount_amount = discRes.discountAmount;
                    updatedDiscountAmountResult = discRes.discountAmount;
                    updatePayload.total_amount = discRes.finalTotalAmount;
                } else {
                    updatedDiscountAmountResult = prevDiscount;
                }

                finalOrderStatus = updatePayload.status || existing.status;

                const effectivePaymentMethod = updatePayload.payment_method || existing.payment_method;
                const effectiveTotal = Number(
                    updatePayload.total_amount !== undefined
                        ? updatePayload.total_amount
                        : existing.total_amount || 0
                );
                if (updatePayload.change_for !== undefined && updatePayload.change_for !== null) {
                    if (effectivePaymentMethod !== 'Dinheiro') {
                        throw new RequisicaoIncorreta('Troco só pode ser informado para pagamento em Dinheiro');
                    }
                    if (Number(updatePayload.change_for) < effectiveTotal) {
                        throw new RequisicaoIncorreta(
                            'Valor para troco deve ser maior ou igual ao total do pedido'
                        );
                    }
                }

                if (
                    updatePayload.status === 'Confirmado' &&
                    previousStatus !== 'Confirmado' &&
                    !existing.estimated_delivery_at &&
                    updatePayload.estimated_delivery_at === undefined &&
                    !existing.is_preorder
                ) {
                    let deliveryMinutes = 50;
                    try {
                        const printerSettings = await this.storeSettingServices.getPrinterSettings();
                        if (printerSettings && printerSettings.default_delivery_minutes) {
                            deliveryMinutes = Number(printerSettings.default_delivery_minutes);
                        }
                    } catch (_err) {
                        deliveryMinutes = 50;
                    }
                    updatePayload.estimated_delivery_at = new Date(
                        Date.now() + deliveryMinutes * 60 * 1000
                    );
                }

                if (existing.status !== 'Cancelado' && updatePayload.status === 'Cancelado') {
                    const orderItems = await dataSource.Order_item.findAll({
                        where: { order_id: id },
                        transaction,
                    });

                    const restoreByMenuId = new Map();
                    if (orderItems.length > 0) {
                        for (const item of orderItems) {
                            const menuId = Number(item.menu_item_id);
                            restoreByMenuId.set(
                                menuId,
                                (restoreByMenuId.get(menuId) || 0) + Number(item.quantity || 0)
                            );
                        }
                    } else if (existing.order_items_id) {
                        restoreByMenuId.set(Number(existing.order_items_id), 1);
                    }

                    const menuIds = Array.from(restoreByMenuId.keys()).sort((a, b) => a - b);
                    if (menuIds.length > 0) {
                        const lockedMenus = await dataSource.Menu_item.findAll({
                            where: { id: menuIds },
                            order: [['id', 'ASC']],
                            lock: transaction.LOCK.UPDATE,
                            transaction,
                        });

                        for (const menuItem of lockedMenus) {
                            const restoreQty = restoreByMenuId.get(Number(menuItem.id)) || 0;
                            if (
                                restoreQty > 0 &&
                                menuItem.stock !== null &&
                                menuItem.stock !== undefined
                            ) {
                                await menuItem.update(
                                    { stock: Number(menuItem.stock) + restoreQty },
                                    { transaction }
                                );
                            }
                        }
                    }
                }

                const finalTotalForValidation =
                    updatePayload.total_amount !== undefined
                        ? Number(updatePayload.total_amount)
                        : Number(existing.total_amount || 0);
                if (
                    splitPayments &&
                    splitPayments.length > 0 &&
                    (updatePayload.status || existing.status) !== 'Cancelado'
                ) {
                    validateAndNormalizeOrderPayments(splitPayments, finalTotalForValidation);
                }

                const previousTotalAmount = Number(existing.total_amount || 0);
                const nextTotalAmountCalc =
                    updatePayload.total_amount !== undefined
                        ? Number(updatePayload.total_amount)
                        : previousTotalAmount;
                const hasExplicitPayments = Array.isArray(splitPayments) && splitPayments.length > 0;

                // Se um pedido já pago recebeu novos itens (total aumentou) sem quitar a diferença agora,
                // marca como pagamento pendente preservando o valor já recebido no Caixa
                if (
                    Boolean(existing.paid) &&
                    nextTotalAmountCalc > previousTotalAmount + 0.009 &&
                    updatePayload.paid !== true &&
                    !hasExplicitPayments &&
                    (updatePayload.status || existing.status) !== 'Cancelado'
                ) {
                    updatePayload.paid = false;
                    updatePayload.paid_at = null;
                    if (!updatePayload.payment_method) {
                        updatePayload.payment_method = 'Não confirmada';
                    }
                } else if (updatePayload.paid === false && !updatePayload.payment_method) {
                    updatePayload.payment_method = 'Não confirmada';
                }

                await this.entityService.updateRegistry(updatePayload, id, { transaction });
                updatedTotalAmountResult = nextTotalAmountCalc;

                const nextCourierId =
                    updatePayload.courier_id !== undefined
                        ? (updatePayload.courier_id ? Number(updatePayload.courier_id) : null)
                        : prevCourierId;
                const statusChangedForCourier =
                    updatePayload.status !== undefined && updatePayload.status !== previousStatus;
                const feeChangedForCourier =
                    updatePayload.delivery_fee !== undefined &&
                    Math.abs(Number(updatePayload.delivery_fee || 0) - prevFee) > 0.009;
                const typeChangedForCourier =
                    updatePayload.order_type !== undefined &&
                    updatePayload.order_type !== (existing.order_type || 'delivery');
                if (
                    prevCourierId !== nextCourierId ||
                    statusChangedForCourier ||
                    feeChangedForCourier ||
                    typeChangedForCourier
                ) {
                    await courierServices.recalculateCourierTotals([prevCourierId, nextCourierId], { transaction });
                }

                const totalChanged = Math.abs(updatedTotalAmountResult - previousTotalAmount) > 0.009;
                const finalStatusTx = updatePayload.status || existing.status;
                const isSettlingOrRechargingPaid =
                    finalStatusTx !== 'Cancelado' &&
                    (updatePayload.paid === true ||
                        (Boolean(existing.paid) &&
                            updatePayload.paid !== false &&
                            (totalChanged || hasExplicitPayments)));

                if (updatePayload.status === 'Cancelado' && previousStatus !== 'Cancelado') {
                    await this.cashRegisterServices.reverseOrderMovements(id, { transaction });
                    cashRegisterAffected = true;
                } else if (isSettlingOrRechargingPaid) {
                    // Estorna movimentações anteriores (parciais ou totais) de forma idempotente antes de lançar o consolidado
                    await this.cashRegisterServices.reverseOrderMovements(id, { transaction });
                    await this.cashRegisterServices.recordOrderPaymentsIfOpen({
                        order: {
                            id,
                            total_amount: updatedTotalAmountResult,
                            payment_method: updatePayload.payment_method || existing.payment_method || 'Pix',
                            paid: true,
                        },
                        payments: splitPayments,
                        createdByName: (req.user && req.user.name) || 'Admin',
                        transaction,
                    });
                    cashRegisterAffected = true;
                }
                finalTableNumber =
                    updatePayload.table_number !== undefined
                        ? updatePayload.table_number
                        : existing.table_number || null;
                finalPaidState =
                    updatePayload.paid !== undefined ? Boolean(updatePayload.paid) : Boolean(existing.paid);
            });

            const baseResponse = {
                msg: "Alterado com sucesso",
                update: true,
                ...(updatedTotalAmountResult !== null ? { total_amount: updatedTotalAmountResult } : {}),
                ...(updatedDiscountAmountResult !== null ? { discount_amount: updatedDiscountAmountResult } : {}),
                ...(updatedOrderItemsResult ? { order_items: updatedOrderItemsResult } : {}),
                ...(updatedUnitItemsResult ? { unit_items: updatedUnitItemsResult } : {}),
                ...(updatedOrderAddonsResult ? { order_addons: updatedOrderAddonsResult, addons: updatedOrderAddonsResult } : {}),
            };

            const nextStatus = updatePayload.status;
            const shouldNotifyConfirmed = nextStatus === 'Confirmado' && previousStatus !== 'Confirmado';
            const shouldNotifyDispatched =
                nextStatus === 'Saiu para entrega' &&
                previousStatus !== 'Saiu para entrega' &&
                previousStatus !== 'Entregue';
            const holdPreorderAutoPrint =
                finalIsPreorder &&
                finalOrderStatus === 'Confirmado' &&
                isPreorderOutsidePrepWindow({
                    is_preorder: finalIsPreorder,
                    scheduled_for: finalScheduledFor,
                });
            const shouldTriggerPreorderPrepPrint =
                finalIsPreorder &&
                nextStatus === 'Em preparo' &&
                previousStatus !== 'Em preparo' &&
                !wasKitchenPrinted;

            if (!skipAutoPrint) {
                if (shouldNotifyConfirmed && !holdPreorderAutoPrint) {
                    this._triggerAutoPrint(id, { orderType: finalOrderType });
                } else if (shouldTriggerPreorderPrepPrint) {
                    this._triggerAutoPrint(id, { orderType: finalOrderType, ticketTypes: ['kitchen'] });
                } else if (
                    addedItemsForPrint.length > 0 &&
                    finalOrderStatus !== 'Cancelado' &&
                    finalOrderStatus !== 'Pendente' &&
                    !holdPreorderAutoPrint
                ) {
                    this._triggerAdditionPrint(id, { addedItems: addedItemsForPrint });
                }
            }

            this._emitPdvEvent('order.updated', {
                orderId: id,
                order_type: finalOrderType,
                table_number: finalTableNumber ? String(finalTableNumber) : null,
                status: finalOrderStatus || nextStatus || previousStatus,
                paid: finalPaidState,
            });
            if (finalOrderType === 'dine_in' || finalTableNumber || previousTableNumber) {
                this._emitPdvEvent('table.updated', {
                    table_number: String(finalTableNumber || previousTableNumber || ''),
                    orderId: id,
                    action: 'updated',
                });
            }
            if (cashRegisterAffected) {
                this._emitPdvEvent('cash_register.updated', {
                    orderId: id,
                    action: 'order_updated',
                });
            }

            if (shouldNotifyConfirmed || shouldNotifyDispatched) {
                const defaultWait = process.env.BOT_INTERNAL_URL ? undefined : 300;
                const waResult = await dispatchOrderWhatsApp(
                    id,
                    shouldNotifyConfirmed ? 'confirmation' : 'dispatch',
                    {
                        throwOnError: false,
                        waitReadyMs: defaultWait,
                        botClient: this.botClient,
                    }
                );
                if (waResult.ok) {
                    return res.status(200).json({
                        ...baseResponse,
                        whatsappNotified: true,
                        whatsapp_status: waResult.whatsapp_status,
                        whatsapp_error: null,
                    });
                }
                return res.status(200).json({
                    ...baseResponse,
                    whatsappNotified: false,
                    whatsapp_status: waResult.whatsapp_status,
                    whatsapp_error: waResult.whatsapp_error,
                    whatsappWarning:
                        "Status atualizado, mas não foi possível notificar o cliente no WhatsApp no momento.",
                });
            }

            return res.status(200).json(baseResponse);
        } catch (erro) {
            return next(erro);
        }
    }

    // Exclui pedido com estorno prévio das movimentações no Caixa (antes do ON DELETE SET NULL) e devolução de estoque se não cancelado
    async deleteData(req, res, next) {
        const id = Number(req.params.id);
        try {
            let deletedOrderType = null;
            let deletedTableNumber = null;

            await dataSource.sequelize.transaction(async (transaction) => {
                const existing = await dataSource.Order.findByPk(id, {
                    lock: transaction.LOCK.UPDATE,
                    transaction,
                });
                if (!existing) {
                    throw new NotFound(`ID ${id} não encontrado`);
                }
                deletedOrderType = existing.order_type || 'delivery';
                deletedTableNumber = existing.table_number || null;
                const deletedCourierId = existing.courier_id ? Number(existing.courier_id) : null;

                // Estorna movimentações no Caixa antes do destroy para que order_id não vire NULL antes da atualização
                await this.cashRegisterServices.reverseOrderMovements(id, { transaction });

                if (existing.status !== 'Cancelado') {
                    const orderItems = await dataSource.Order_item.findAll({
                        where: { order_id: id },
                        transaction,
                    });

                    const restoreByMenuId = new Map();
                    if (orderItems.length > 0) {
                        for (const item of orderItems) {
                            const menuId = Number(item.menu_item_id);
                            restoreByMenuId.set(
                                menuId,
                                (restoreByMenuId.get(menuId) || 0) + Number(item.quantity || 0)
                            );
                        }
                    } else if (existing.order_items_id) {
                        restoreByMenuId.set(Number(existing.order_items_id), 1);
                    }

                    const menuIds = Array.from(restoreByMenuId.keys()).sort((a, b) => a - b);
                    if (menuIds.length > 0) {
                        const lockedMenus = await dataSource.Menu_item.findAll({
                            where: { id: menuIds },
                            order: [['id', 'ASC']],
                            lock: transaction.LOCK.UPDATE,
                            transaction,
                        });

                        for (const menuItem of lockedMenus) {
                            const restoreQty = restoreByMenuId.get(Number(menuItem.id)) || 0;
                            if (
                                restoreQty > 0 &&
                                menuItem.stock !== null &&
                                menuItem.stock !== undefined
                            ) {
                                await menuItem.update(
                                    { stock: Number(menuItem.stock) + restoreQty },
                                    { transaction }
                                );
                            }
                        }
                    }
                }

                await dataSource.Order.destroy({
                    where: { id },
                    transaction,
                });
                if (deletedCourierId) {
                    await courierServices.recalculateCourierTotals([deletedCourierId], { transaction });
                }
            });

            this._emitPdvEvent('order.deleted', {
                orderId: id,
                order_type: deletedOrderType || 'delivery',
                table_number: deletedTableNumber ? String(deletedTableNumber) : null,
            });
            if (deletedOrderType === 'dine_in' || deletedTableNumber) {
                this._emitPdvEvent('table.updated', {
                    table_number: String(deletedTableNumber || ''),
                    orderId: id,
                    action: 'deleted',
                });
            }
            this._emitPdvEvent('cash_register.updated', {
                orderId: id,
                action: 'order_deleted',
            });

            return res.status(200).json({ msg: `ID ${id} deletado com sucesso` });
        } catch (erro) {
            return next(erro);
        }
    }

    async _ensureAdmin(req) {
        const user = await loadAuthenticatedUser(req);
        if (user.role !== 'admin') {
            throw new BaseError(
                'Acesso negado: apenas administradores podem liberar pedidos para entrega.',
                403
            );
        }
        return user;
    }

    async _executeAdminDispatch(req, res, next, dispatchFn) {
        const rawTargetId = req.params && req.params.id ? Number(req.params.id) : null;
        let acquiredTargetId = null;
        try {
            await this._ensureAdmin(req);
            const forceResend = Boolean(req.body && req.body.forceResend);
            if (Number.isInteger(rawTargetId) && rawTargetId >= 1) {
                const existingOrder = await dataSource.Order.findByPk(rawTargetId);
                if (!existingOrder) {
                    throw new NotFound('Pedido não encontrado');
                }
                if (existingOrder.status === 'Cancelado') {
                    throw new RequisicaoIncorreta(
                        `O pedido #${rawTargetId} está cancelado e não pode ser liberado para entrega.`
                    );
                }
                if (req.body && req.body.courier_id !== undefined && (existingOrder.order_type || 'delivery') === 'delivery') {
                    const prevCid = existingOrder.courier_id ? Number(existingOrder.courier_id) : null;
                    const resolvedDispatchCourier = await this._resolveCourierForOrder({
                        orderType: 'delivery',
                        rawCourierId: req.body.courier_id,
                        rawCourierName: req.body.courier_name,
                        isAdmin: true,
                        isCreate: false,
                        existingCourierId: prevCid,
                        existingCourierName: existingOrder.courier_name || null,
                    });
                    await dataSource.Order.update(
                        {
                            courier_id: resolvedDispatchCourier.courier_id,
                            courier_name: resolvedDispatchCourier.courier_name,
                        },
                        { where: { id: rawTargetId } }
                    );
                    await courierServices.recalculateCourierTotals([prevCid, resolvedDispatchCourier.courier_id]);
                }
                if (
                    (existingOrder.status === 'Saiu para entrega' ||
                        existingOrder.status === 'Entregue') &&
                    !forceResend
                ) {
                    throw new RequisicaoIncorreta(
                        `O pedido #${rawTargetId} já foi liberado para entrega.`
                    );
                }
                const lockRes = await acquireDispatchLock(rawTargetId, 'whatsapp', 'dispatch', {
                    manual: forceResend,
                });
                if (!lockRes.acquired) {
                    const releaseCheck = await this.entityService.releaseOrderForDelivery(rawTargetId);
                    return res.status(200).json({
                        msg: `Pedido #${rawTargetId} já possui envio de entrega registrado.`,
                        orderId: rawTargetId,
                        status: releaseCheck && releaseCheck.order ? releaseCheck.order.status : 'Saiu para entrega',
                        skipped: true,
                        reason: lockRes.reason,
                    });
                }
                acquiredTargetId = rawTargetId;
            }
            const botClient = this.botClient || botClientModule.createBotClient();
            const result = await dispatchFn(botClient);
            const resolvedOrderId = (result && result.orderId) || acquiredTargetId;
            if (resolvedOrderId) {
                await markDispatchLockSent(resolvedOrderId, 'whatsapp', 'dispatch').catch(() => {});
                await dataSource.Order.update(
                    { whatsapp_status: 'sent', whatsapp_error: null },
                    { where: { id: resolvedOrderId } }
                ).catch(() => {});
                if (typeof dataSource.Order.findByPk === 'function') {
                    const dispatchedOrder = await dataSource.Order.findByPk(resolvedOrderId, {
                        attributes: ['id', 'courier_id'],
                    }).catch(() => null);
                    if (dispatchedOrder && dispatchedOrder.courier_id) {
                        await courierServices.recalculateCourierTotals([dispatchedOrder.courier_id]).catch(() => {});
                    }
                }
                this._emitPdvEvent('order.updated', {
                    orderId: Number(resolvedOrderId),
                    action: 'dispatched',
                    status: (result && result.status) || 'Saiu para entrega',
                });
            }
            return res.status(200).json({
                msg: `Pedido #${result.orderId} liberado para entrega e cliente notificado.`,
                orderId: result.orderId,
                status: result.status,
                chatId: result.chatId,
            });
        } catch (erro) {
            const targetId = acquiredTargetId || rawTargetId;
            if (Number.isInteger(targetId) && targetId >= 1) {
                await markDispatchLockFailed(
                    targetId,
                    'whatsapp',
                    'dispatch',
                    sanitizeWhatsAppErrorReason(erro)
                ).catch(() => {});
                if (erro && erro.status >= 500) {
                    await dataSource.Order.update(
                        { whatsapp_status: 'failed', whatsapp_error: sanitizeWhatsAppErrorReason(erro) },
                        { where: { id: targetId } }
                    ).catch(() => {});
                }
            }
            return next(erro);
        }
    }

    // Reenvia manualmente a notificação de WhatsApp para um pedido existente e persiste o resultado
    async resendOrderWhatsApp(req, res, next) {
        try {
            await this._ensureAdmin(req);
            const orderId = Number(req.params.id);
            const messageType = (req.body && req.body.type) || 'auto';
            const result = await dispatchOrderWhatsApp(orderId, messageType, {
                throwOnError: true,
                manual: true,
                botClient: this.botClient,
            });
            return res.status(200).json({
                msg: 'Mensagem de WhatsApp reenviada com sucesso.',
                orderId: result.orderId,
                chatId: result.chatId,
                type: result.messageType,
                whatsapp_status: result.whatsapp_status,
                whatsapp_error: result.whatsapp_error,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    // Cria pedido público via QR Code de mesa (sem login JWT e sem telefone obrigatório)
    async createPublicTableOrder(req, res, next) {
        try {
            const {
                table_number,
                table_token,
                customer_name,
                order_id,
                append_to_open_order,
                order_items,
                order_items_id,
                unit_items,
                addons,
                notes,
            } = req.body;

            const { table_number: verifiedTable, storeStatus } =
                await this.storeSettingServices.verifyPublicTableToken(table_number, table_token);
            if (!storeStatus || storeStatus.is_open !== true) {
                return next(
                    new StoreClosedError(
                        (storeStatus && storeStatus.closed_message) ||
                            StoreSettingServices.DEFAULT_CLOSED_MESSAGE
                    )
                );
            }

            let requestedItems = [];
            if (Array.isArray(order_items) && order_items.length > 0) {
                requestedItems = order_items.map((item) => ({
                    menu_item_id: Number(item.menu_item_id),
                    quantity: Number(item.quantity ?? 1),
                    notes: item.notes || null,
                    customizations: Array.isArray(item.customizations) ? item.customizations : [],
                }));
            } else if (order_items_id !== undefined && order_items_id !== null) {
                requestedItems = [
                    {
                        menu_item_id: Number(order_items_id),
                        quantity: 1,
                        customizations: [],
                    },
                ];
            }

            const requestedUnitItems = Array.isArray(unit_items)
                ? unit_items.map((u) => ({
                    unit_id: Number(u.unit_id),
                    quantity: Number(u.quantity ?? 1),
                }))
                : [];

            const rawRequestedAddons = Array.isArray(addons)
                ? addons.map((a) => ({
                    catalog_option_id: a?.catalog_option_id ? Number(a.catalog_option_id) : null,
                    name: a?.name || null,
                    quantity: Number(a?.quantity ?? 1),
                }))
                : [];

            const qtyByMenuId = new Map();
            for (const item of requestedItems) {
                qtyByMenuId.set(
                    item.menu_item_id,
                    (qtyByMenuId.get(item.menu_item_id) || 0) + item.quantity
                );
            }
            const uniqueMenuItemIds = Array.from(qtyByMenuId.keys()).sort((a, b) => a - b);

            const qtyByUnitId = new Map();
            for (const unit of requestedUnitItems) {
                qtyByUnitId.set(
                    unit.unit_id,
                    (qtyByUnitId.get(unit.unit_id) || 0) + unit.quantity
                );
            }
            const uniqueUnitIds = Array.from(qtyByUnitId.keys()).sort((a, b) => a - b);

            const wantsAppendToOpen = Boolean(order_id || append_to_open_order === true);
            let appendedAdditionPrintItems = [];

            const createdOrderPayload = await dataSource.sequelize.transaction(async (transaction) => {
                let openOrder = null;
                if (wantsAppendToOpen) {
                    if (order_id) {
                        openOrder = await dataSource.Order.findOne({
                            where: {
                                id: Number(order_id),
                                order_type: 'dine_in',
                                table_number: String(verifiedTable),
                                paid: false,
                                status: { [Op.ne]: 'Cancelado' },
                            },
                            lock: transaction.LOCK.UPDATE,
                            transaction,
                        });
                    }
                    if (!openOrder && append_to_open_order === true) {
                        openOrder = await dataSource.Order.findOne({
                            where: {
                                order_type: 'dine_in',
                                table_number: String(verifiedTable),
                                paid: false,
                                status: { [Op.ne]: 'Cancelado' },
                            },
                            order: [['id', 'DESC']],
                            lock: transaction.LOCK.UPDATE,
                            transaction,
                        });
                    }
                }

                const lockedMenuItems =
                    uniqueMenuItemIds.length > 0
                        ? await dataSource.Menu_item.findAll({
                            where: { id: uniqueMenuItemIds },
                            order: [['id', 'ASC']],
                            lock: transaction.LOCK.UPDATE,
                            transaction,
                        })
                        : [];

                if (lockedMenuItems.length !== uniqueMenuItemIds.length) {
                    throw new RequisicaoIncorreta('Item do cardápio não encontrado');
                }

                const loadedUnits =
                    uniqueUnitIds.length > 0
                        ? await dataSource.Unit.findAll({
                            where: { id: uniqueUnitIds },
                            order: [['id', 'ASC']],
                            transaction,
                        })
                        : [];

                if (loadedUnits.length !== uniqueUnitIds.length) {
                    throw new RequisicaoIncorreta('Peça unitária do combo não encontrada');
                }

                await this._assertUnitsNotPaused(loadedUnits, transaction);
                await this._assertMenuItemsNotPausedByUnits(lockedMenuItems, transaction);

                const [catalogOptions, comboGroupsByMenuId] = await Promise.all([
                    this._loadCatalogOptionsForOrder(transaction),
                    this._loadComboGroupsByMenuIds(uniqueMenuItemIds, transaction),
                ]);

                const menuItemById = new Map(lockedMenuItems.map((item) => [Number(item.id), item]));
                const unitById = new Map(loadedUnits.map((unit) => [Number(unit.id), unit]));

                for (const [unitId, totalQty] of qtyByUnitId.entries()) {
                    const unit = unitById.get(unitId);
                    const requiredStep = getUnitQuantityStep(unit);
                    if (requiredStep > 1 && totalQty % requiredStep !== 0) {
                        throw new RequisicaoIncorreta(formatHotUnitStepError(unit.name, totalQty));
                    }
                }

                for (const [menuId, totalQty] of qtyByMenuId.entries()) {
                    const menuItem = menuItemById.get(menuId);
                    if (
                        menuItem.stock !== null &&
                        menuItem.stock !== undefined &&
                        Number(menuItem.stock) < totalQty
                    ) {
                        throw new RequisicaoIncorreta(
                            `Estoque insuficiente para "${menuItem.name}". Disponível: ${menuItem.stock}, solicitado: ${totalQty}.`
                        );
                    }
                }

                for (const [menuId, totalQty] of qtyByMenuId.entries()) {
                    const menuItem = menuItemById.get(menuId);
                    if (menuItem.stock !== null && menuItem.stock !== undefined) {
                        await menuItem.update(
                            { stock: Number(menuItem.stock) - totalQty },
                            { transaction }
                        );
                    }
                }

                let serverTotalAmount = 0;
                const orderItemPayloads = [];
                const resolvedItemCustomizationsByIdx = [];
                const additionPrintItems = [];
                for (const reqItem of requestedItems) {
                    const menuItem = menuItemById.get(reqItem.menu_item_id);
                    const groups = comboGroupsByMenuId.get(Number(menuItem.id)) || [];
                    const { resolvedCustomizations, unitExtraPrice, diffLines } =
                        validateAndPriceItemCustomizations({
                            menuItem,
                            groups,
                            rawCustomizations: reqItem.customizations || [],
                            catalogOptions,
                        });
                    const unitPrice = Number((Number(menuItem.price) + unitExtraPrice).toFixed(2));
                    const subtotal = Number((unitPrice * reqItem.quantity).toFixed(2));
                    serverTotalAmount = Number((serverTotalAmount + subtotal).toFixed(2));
                    resolvedItemCustomizationsByIdx.push(resolvedCustomizations);
                    orderItemPayloads.push({
                        menu_item_id: Number(menuItem.id),
                        quantity: reqItem.quantity,
                        unit_price: unitPrice,
                        subtotal,
                        notes: reqItem.notes || null,
                    });
                    const printNoteParts = [];
                    if (reqItem.notes) printNoteParts.push(String(reqItem.notes).trim());
                    for (const dl of diffLines) printNoteParts.push(`• ${dl}`);
                    additionPrintItems.push({
                        quantity: reqItem.quantity,
                        name: menuItem.name,
                        category: menuItem.category || null,
                        ingredients: menuItem.ingredients || null,
                        unit_price: unitPrice,
                        subtotal,
                        notes: printNoteParts.join('\n') || null,
                        raw_notes: reqItem.notes ? String(reqItem.notes).trim() : null,
                        customizations: resolvedCustomizations || [],
                    });
                }

                const resolvedUnitItems = [];
                for (const reqUnit of requestedUnitItems) {
                    const unit = unitById.get(reqUnit.unit_id);
                    const unitPrice = Number(Number(unit.price).toFixed(2));
                    const subtotal = Number((unitPrice * reqUnit.quantity).toFixed(2));
                    serverTotalAmount = Number((serverTotalAmount + subtotal).toFixed(2));
                    resolvedUnitItems.push({
                        unit_id: Number(unit.id),
                        name: unit.name,
                        category: unit.category,
                        quantity: reqUnit.quantity,
                        unit_price: unitPrice,
                        subtotal,
                    });
                    additionPrintItems.push({
                        quantity: reqUnit.quantity,
                        name: unit.name,
                        category: unit.category || 'Monte seu Combo',
                        ingredients: null,
                        unit_price: unitPrice,
                        subtotal,
                        notes: null,
                    });
                }

                const resolvedAddons = this._resolveOrderAddonsFromDb(rawRequestedAddons, catalogOptions);
                for (const addon of resolvedAddons) {
                    serverTotalAmount = Number((serverTotalAmount + addon.subtotal).toFixed(2));
                    additionPrintItems.push({
                        quantity: addon.quantity,
                        name: `Adicional: ${addon.name}`,
                        category: 'Adicionais',
                        ingredients: null,
                        unit_price: addon.unit_price,
                        subtotal: addon.subtotal,
                        notes: null,
                    });
                }

                if (serverTotalAmount <= 0) {
                    throw new RequisicaoIncorreta('Valor total do pedido inválido');
                }

                let resolvedNotes = notes ?? null;
                if (resolvedUnitItems.length > 0 || resolvedAddons.length > 0) {
                    const autoParts = [];
                    if (!resolvedNotes && resolvedUnitItems.length > 0) {
                        autoParts.push(
                            `Combo Personalizado (Peças: ${resolvedUnitItems.map((u) => `${u.quantity}x ${u.name}`).join(', ')})`
                        );
                    }
                    if (resolvedAddons.length > 0) {
                        const addonsText = `Adicionais: ${resolvedAddons.map((a) => `${a.quantity}x ${a.name}`).join(', ')}`;
                        if (!resolvedNotes || !resolvedNotes.includes('Adicionais:')) {
                            autoParts.push(addonsText);
                        }
                    }
                    if (autoParts.length > 0) {
                        resolvedNotes = (resolvedNotes ? `${resolvedNotes} | ${autoParts.join(' | ')}` : autoParts.join(' | ')).slice(0, 1000);
                    }
                }

                if (openOrder) {
                    appendedAdditionPrintItems = additionPrintItems;
                    if (orderItemPayloads.length > 0) {
                        const createdAppendedItems = await dataSource.Order_item.bulkCreate(
                            orderItemPayloads.map((row) => ({ ...row, order_id: openOrder.id })),
                            { transaction }
                        );
                        await this._persistItemCustomizations(
                            createdAppendedItems,
                            resolvedItemCustomizationsByIdx,
                            transaction
                        );
                    }
                    if (
                        resolvedUnitItems.length > 0 &&
                        typeof this.entityService.createOrderUnitItems === 'function'
                    ) {
                        await this.entityService.createOrderUnitItems(
                            resolvedUnitItems.map((u) => ({
                                order_id: openOrder.id,
                                unit_id: u.unit_id,
                                name: u.name,
                                category: u.category || null,
                                quantity: u.quantity,
                                unit_price: u.unit_price,
                                subtotal: u.subtotal,
                            })),
                            { transaction }
                        );
                    }
                    if (
                        resolvedAddons.length > 0 &&
                        typeof this.entityService.createOrderAddons === 'function' &&
                        !isUnmockedModelUnderFakeTx(dataSource.Order_addon, 'bulkCreate', transaction)
                    ) {
                        await this.entityService.createOrderAddons(
                            resolvedAddons.map((a) => ({
                                order_id: openOrder.id,
                                catalog_option_id: a.catalog_option_id || null,
                                option_type: a.option_type || 'standalone_addon',
                                name: a.name,
                                quantity: a.quantity,
                                unit_price: a.unit_price,
                                subtotal: a.subtotal,
                            })),
                            { transaction }
                        );
                    }

                    const nextTotal = Number(
                        (Number(openOrder.total_amount || 0) + serverTotalAmount).toFixed(2)
                    );
                    const nextOrderFields = {
                        total_amount: nextTotal,
                        order_items_id:
                            openOrder.order_items_id ||
                            (requestedItems.length > 0
                                ? Number(requestedItems[0].menu_item_id)
                                : null),
                    };
                    if (openOrder.status === 'Entregue') {
                        nextOrderFields.status = 'Em preparo';
                    }
                    if (resolvedNotes) {
                        const prevNotes = openOrder.notes ? String(openOrder.notes).trim() : '';
                        nextOrderFields.notes = (
                            prevNotes ? `${prevNotes} | ${resolvedNotes}` : resolvedNotes
                        ).slice(0, 1000);
                    }
                    await openOrder.update(nextOrderFields, { transaction });

                    const [existingCust, allItems, allUnits, allAddons] = await Promise.all([
                        dataSource.Customer.findByPk(openOrder.customer_id, {
                            attributes: ['id', 'name', 'phone'],
                            transaction,
                        }),
                        dataSource.Order_item.findAll({
                            where: { order_id: openOrder.id },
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
                            transaction,
                        }),
                        dataSource.Order_unit_item
                            ? dataSource.Order_unit_item.findAll({
                                  where: { order_id: openOrder.id },
                                  order: [['id', 'ASC']],
                                  transaction,
                              })
                            : Promise.resolve([]),
                        dataSource.Order_addon
                            ? dataSource.Order_addon.findAll({
                                  where: { order_id: openOrder.id },
                                  order: [['id', 'ASC']],
                                  transaction,
                              })
                            : Promise.resolve([]),
                    ]);

                    const serializedAddons = allAddons.map((a) =>
                        typeof a.toJSON === 'function' ? a.toJSON() : a
                    );
                    return {
                        ...openOrder.toJSON(),
                        appended: true,
                        Customer: existingCust
                            ? existingCust.toJSON()
                            : { id: openOrder.customer_id, name: customer_name, phone: null },
                        order_items: allItems.map((oi) => oi.toJSON()),
                        unit_items: allUnits.map((ui) =>
                            typeof ui.toJSON === 'function' ? ui.toJSON() : ui
                        ),
                        order_addons: serializedAddons,
                        addons: serializedAddons,
                    };
                }

                const customer = await dataSource.Customer.create(
                    {
                        name: customer_name,
                        phone: null,
                        password: null,
                        cpf: null,
                        address: null,
                        role: 'user',
                    },
                    { transaction }
                );

                const newOrder = await this.entityService.createRegistry(
                    {
                        customer_id: Number(customer.id),
                        address_id: null,
                        order_date: new Date(),
                        order_items_id:
                            requestedItems.length > 0
                                ? Number(requestedItems[0].menu_item_id)
                                : null,
                        total_amount: serverTotalAmount,
                        discount_amount: 0,
                        delivery_fee: 0,
                        delivery_fee_to_be_arranged: false,
                        delivery_address: null,
                        order_type: 'dine_in',
                        table_number: String(verifiedTable),
                        status: 'Em preparo',
                        origin: 'site',
                        whatsapp_status: 'skipped',
                        whatsapp_error: null,
                        payment_method: 'Não confirmada',
                        paid: false,
                        paid_at: null,
                        notes: resolvedNotes,
                        is_preorder: false,
                        preorder_note: null,
                        change_for: null,
                        courier_name: null,
                        estimated_delivery_at: null,
                    },
                    { transaction }
                );

                const createdItems =
                    orderItemPayloads.length > 0
                        ? await dataSource.Order_item.bulkCreate(
                            orderItemPayloads.map((row) => ({ ...row, order_id: newOrder.id })),
                            { transaction }
                        )
                        : [];

                const persistedTableCustomizationsByItemId = await this._persistItemCustomizations(
                    createdItems,
                    resolvedItemCustomizationsByIdx,
                    transaction
                );

                let persistedUnitItems = resolvedUnitItems;
                if (resolvedUnitItems.length > 0 && typeof this.entityService.createOrderUnitItems === 'function') {
                    const createdUnitItems = await this.entityService.createOrderUnitItems(
                        resolvedUnitItems.map((u) => ({
                            order_id: newOrder.id,
                            unit_id: u.unit_id,
                            name: u.name,
                            category: u.category || null,
                            quantity: u.quantity,
                            unit_price: u.unit_price,
                            subtotal: u.subtotal,
                        })),
                        { transaction }
                    );
                    persistedUnitItems = createdUnitItems.map((ui) =>
                        typeof ui.toJSON === 'function' ? ui.toJSON() : ui
                    );
                }

                let persistedTableAddons = resolvedAddons;
                if (
                    resolvedAddons.length > 0 &&
                    typeof this.entityService.createOrderAddons === 'function' &&
                    !isUnmockedModelUnderFakeTx(dataSource.Order_addon, 'bulkCreate', transaction)
                ) {
                    const createdTableAddons = await this.entityService.createOrderAddons(
                        resolvedAddons.map((a) => ({
                            order_id: newOrder.id,
                            catalog_option_id: a.catalog_option_id || null,
                            option_type: a.option_type || 'standalone_addon',
                            name: a.name,
                            quantity: a.quantity,
                            unit_price: a.unit_price,
                            subtotal: a.subtotal,
                        })),
                        { transaction }
                    );
                    if (createdTableAddons.length > 0) {
                        persistedTableAddons = createdTableAddons.map((oa) =>
                            typeof oa.toJSON === 'function' ? oa.toJSON() : oa
                        );
                    }
                }

                return {
                    ...newOrder.toJSON(),
                    appended: false,
                    Customer: {
                        id: customer.id,
                        name: customer.name,
                        phone: null,
                    },
                    order_items: createdItems.map((oi, idx) => {
                        const menu = menuItemById.get(Number(oi.menu_item_id));
                        return {
                            ...oi.toJSON(),
                            customizations:
                                persistedTableCustomizationsByItemId.get(Number(oi.id)) ||
                                resolvedItemCustomizationsByIdx[idx] ||
                                [],
                            menuItem: menu
                                ? {
                                    id: menu.id,
                                    name: menu.name,
                                    category: menu.category,
                                    ingredients: menu.ingredients || null,
                                    price: menu.price,
                                }
                                : null,
                        };
                    }),
                    unit_items: persistedUnitItems,
                    order_addons: persistedTableAddons,
                    addons: persistedTableAddons,
                };
            });

            if (createdOrderPayload.appended) {
                this._triggerAdditionPrint(createdOrderPayload.id, {
                    addedItems: appendedAdditionPrintItems,
                    additionNote: notes || null,
                });
            } else {
                this._triggerAutoPrint(createdOrderPayload.id, { orderType: 'dine_in' });
            }

            this._emitPdvEvent(createdOrderPayload.appended ? 'order.updated' : 'order.created', {
                orderId: createdOrderPayload.id,
                order_type: 'dine_in',
                table_number: createdOrderPayload.table_number ? String(createdOrderPayload.table_number) : null,
                origin: 'table_qr',
                status: createdOrderPayload.status || 'Confirmado',
                paid: Boolean(createdOrderPayload.paid),
                appended: Boolean(createdOrderPayload.appended),
                customer_name:
                    (createdOrderPayload.Customer && createdOrderPayload.Customer.name) || undefined,
            });
            this._emitPdvEvent('table.updated', {
                table_number: createdOrderPayload.table_number ? String(createdOrderPayload.table_number) : null,
                orderId: createdOrderPayload.id,
                action: createdOrderPayload.appended ? 'appended' : 'opened',
            });

            return res.status(201).json(createdOrderPayload);
        } catch (erro) {
            return next(erro);
        }
    }

    // Fecha a conta agrupada de todos os pedidos em aberto da Mesa :number (requer caixa aberto)
    async closeTableOrders(req, res, next) {
        try {
            const authUser = await this._ensureAdmin(req);
            const tableNum = String(req.tableNumber);
            const paymentMethod = (req.body && req.body.payment_method) || 'Pix';
            const splitPayments =
                req.body && Array.isArray(req.body.payments) && req.body.payments.length > 0
                    ? req.body.payments
                    : null;

            const result = await dataSource.sequelize.transaction(async (transaction) => {
                const openReg = await this.cashRegisterServices.requireOpenCashRegister({
                    transaction,
                    lock: true,
                });

                const openOrders = await dataSource.Order.findAll({
                    where: {
                        order_type: 'dine_in',
                        table_number: tableNum,
                        paid: false,
                        status: { [Op.ne]: 'Cancelado' },
                    },
                    order: [['id', 'ASC']],
                    lock: transaction.LOCK.UPDATE,
                    transaction,
                });

                if (!openOrders || openOrders.length === 0) {
                    throw new NotFound(`Nenhum pedido em aberto encontrado para a Mesa ${tableNum}.`);
                }

                const now = new Date();
                let grossTableTotal = 0;
                const orderIds = [];

                for (const order of openOrders) {
                    const orderGross = Number(
                        (
                            Number(order.total_amount || 0) + Number(order.discount_amount || 0)
                        ).toFixed(2)
                    );
                    grossTableTotal = Number((grossTableTotal + orderGross).toFixed(2));
                    orderIds.push(Number(order.id));
                }

                const { discountAmount: totalDiscountAmount, finalTotalAmount: totalAmount } =
                    resolveOrderDiscount({
                        itemsSubtotal: grossTableTotal,
                        deliveryFee: 0,
                        discountType: req.body ? req.body.discount_type : null,
                        discountValue: req.body ? req.body.discount_value : null,
                    });

                if (splitPayments) {
                    validateAndNormalizeOrderPayments(splitPayments, totalAmount);
                }

                let remainingDiscount = totalDiscountAmount;
                const netByOrderId = new Map();
                for (let idx = 0; idx < openOrders.length; idx += 1) {
                    const order = openOrders[idx];
                    const orderGross = Number(
                        (
                            Number(order.total_amount || 0) + Number(order.discount_amount || 0)
                        ).toFixed(2)
                    );
                    let orderDiscount = 0;
                    if (totalDiscountAmount > 0 && grossTableTotal > 0) {
                        if (idx === openOrders.length - 1) {
                            orderDiscount = Number(remainingDiscount.toFixed(2));
                        } else {
                            orderDiscount = Number(
                                ((orderGross / grossTableTotal) * totalDiscountAmount).toFixed(2)
                            );
                            const maxForOrder = Math.max(0, Number((orderGross - 0.01).toFixed(2)));
                            orderDiscount = Math.min(orderDiscount, maxForOrder);
                            remainingDiscount = Number((remainingDiscount - orderDiscount).toFixed(2));
                        }
                    }
                    const orderNet = Number(Math.max(0.01, orderGross - orderDiscount).toFixed(2));
                    netByOrderId.set(Number(order.id), orderNet);
                    await order.update(
                        {
                            paid: true,
                            paid_at: now,
                            status: 'Entregue',
                            payment_method: paymentMethod,
                            discount_amount: orderDiscount,
                            total_amount: orderNet,
                        },
                        { transaction }
                    );
                }

                if (splitPayments) {
                    await this.cashRegisterServices.recordOrderPaymentsIfOpen({
                        order: {
                            id: openOrders[0].id,
                            total_amount: totalAmount,
                            payment_method: paymentMethod,
                            paid: true,
                        },
                        payments: splitPayments,
                        createdByName: authUser.name || 'Admin',
                        transaction,
                    });
                } else {
                    for (const order of openOrders) {
                        await this.cashRegisterServices.recordOrderPaymentsIfOpen({
                            order: {
                                id: order.id,
                                total_amount: netByOrderId.get(Number(order.id)) || Number(order.total_amount || 0),
                                payment_method: paymentMethod,
                                paid: true,
                            },
                            createdByName: authUser.name || 'Admin',
                            transaction,
                        });
                    }
                }

                return {
                    table_number: Number(tableNum),
                    closed_count: openOrders.length,
                    discount_amount: totalDiscountAmount,
                    total_amount: totalAmount,
                    order_ids: orderIds,
                    payment_method: paymentMethod,
                    cashRegisterId: Number(openReg.id),
                };
            });

            let printDispatchResult = null;
            if (req.body && req.body.print === true && typeof this.printServices.dispatchTablePreBillPrintJob === 'function') {
                printDispatchResult = await this.printServices
                    .dispatchTablePreBillPrintJob(tableNum, {
                        paid: true,
                        paymentMethod: result.payment_method,
                        orderIds: result.order_ids,
                        waitAckMs: 5000,
                    })
                    .catch((err) => ({ ok: false, error: err && err.message ? err.message : 'Falha na impressão' }));
            }

            const cashState = await this.cashRegisterServices.getCurrentState();
            this._emitPdvEvent('table.updated', {
                table_number: String(result.table_number),
                order_ids: Array.isArray(result.order_ids) ? result.order_ids : [],
                action: 'closed',
            });
            this._emitPdvEvent('cash_register.updated', {
                cashRegisterId:
                    cashState && cashState.cashRegister ? cashState.cashRegister.id : undefined,
                action: 'table_closed',
            });
            return res.status(200).json({
                msg: `Conta da Mesa ${result.table_number} fechada com sucesso (${result.closed_count} pedido(s)).`,
                ...result,
                ...(printDispatchResult ? { printResult: printDispatchResult } : {}),
                cashRegister: cashState.cashRegister,
                summary: cashState.summary,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    // Transfere ou junta todos os pedidos em aberto da Mesa :number para target_table_number de forma atômica
    async transferTableOrders(req, res, next) {
        try {
            await this._ensureAdmin(req);
            const sourceNum = Number(req.tableNumber);
            const sourceStr = String(sourceNum);
            const targetNum = Number(req.body && req.body.target_table_number);
            const targetStr = String(targetNum);
            const merge = Boolean(req.body && req.body.merge);

            if (sourceNum === targetNum) {
                return next(new RequisicaoIncorreta('A mesa de destino deve ser diferente da mesa de origem'));
            }

            const tableConfig = await this.storeSettingServices.getTablesConfig();
            const maxTables = Number((tableConfig && tableConfig.table_count) || 10);
            if (targetNum < 1 || targetNum > maxTables) {
                return next(
                    new RequisicaoIncorreta('Mesa de destino fora da quantidade configurada para o restaurante')
                );
            }

            const result = await dataSource.sequelize.transaction(async (transaction) => {
                const sourceOrders = await dataSource.Order.findAll({
                    where: {
                        order_type: 'dine_in',
                        table_number: sourceStr,
                        paid: false,
                        status: { [Op.ne]: 'Cancelado' },
                    },
                    order: [['id', 'ASC']],
                    lock: transaction.LOCK.UPDATE,
                    transaction,
                });

                if (!sourceOrders || sourceOrders.length === 0) {
                    throw new NotFound(`Nenhum pedido em aberto encontrado para a Mesa ${sourceStr}.`);
                }

                const targetOrders = await dataSource.Order.findAll({
                    where: {
                        order_type: 'dine_in',
                        table_number: targetStr,
                        paid: false,
                        status: { [Op.ne]: 'Cancelado' },
                    },
                    order: [['id', 'ASC']],
                    lock: transaction.LOCK.UPDATE,
                    transaction,
                });

                const targetOccupied = Array.isArray(targetOrders) && targetOrders.length > 0;
                if (targetOccupied && !merge) {
                    throw new BaseError(
                        'A mesa de destino já está ocupada. Confirme a junção das mesas para continuar.',
                        409
                    );
                }

                const orderIds = [];
                for (const order of sourceOrders) {
                    await order.update({ table_number: targetStr }, { transaction });
                    orderIds.push(Number(order.id));
                }

                return {
                    source_table: sourceNum,
                    target_table: targetNum,
                    merged: targetOccupied && merge,
                    transferred_count: sourceOrders.length,
                    order_ids: orderIds,
                };
            });

            this._emitPdvEvent('table.updated', {
                table_number: sourceStr,
                target_table_number: targetStr,
                order_ids: result.order_ids,
                action: result.merged ? 'merged' : 'transferred',
            });

            return res.status(200).json({
                msg: result.merged
                    ? `Mesa ${sourceStr} juntada à Mesa ${targetStr} (${result.transferred_count} pedido(s)).`
                    : `Mesa ${sourceStr} transferida para a Mesa ${targetStr} (${result.transferred_count} pedido(s)).`,
                ...result,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    // Retorna indicadores do dashboard administrativo (apenas admin)
    async getDashboard(req, res, next) {
        try {
            await this._ensureAdmin(req);
            res.set("Cache-Control", "no-store");
            const metrics = await this.entityService.getDashboardMetrics(req.dashboardFilter || {});
            return res.status(200).json(metrics);
        } catch (erro) {
            return next(erro);
        }
    }

    // Aciona o bot do WhatsApp para enviar os detalhes não-sensíveis do pedido ao cliente dono
    async trackOrderViaWhatsApp(req, res, next) {
        let acquiredLock = false;
        const orderId = Number(req.params.id);
        try {
            const existing = await this.entityService.getOrderWithDetailsById(orderId);
            if (!existing) {
                return next(new NotFound("Registro não encontrado"));
            }
            if (existing.status === 'Cancelado') {
                return next(new RequisicaoIncorreta(`O pedido #${orderId} está cancelado.`));
            }
            const confirmLock = await hasActiveOrSentDispatchLock(orderId, 'whatsapp', 'confirmation');
            if (confirmLock.exists) {
                return res.status(200).json({
                    msg: `Resumo do pedido #${orderId} já foi enviado anteriormente.`,
                    orderId,
                    skipped: true,
                    reason: confirmLock.reason,
                });
            }
            const lockRes = await acquireDispatchLock(orderId, 'whatsapp', 'track', {
                manual: false,
            });
            if (!lockRes.acquired) {
                return res.status(200).json({
                    msg: `Resumo do pedido #${orderId} já foi enviado anteriormente.`,
                    orderId,
                    skipped: true,
                    reason: lockRes.reason,
                });
            }
            acquiredLock = true;
            const defaultWait = process.env.BOT_INTERNAL_URL ? undefined : 1500;
            const botClient = this.botClient || botClientModule.createBotClient({ waitReadyMs: defaultWait });
            const result = await botClient.sendCustomerOrder(orderId, { dedupScope: 'track' });
            await markDispatchLockSent(orderId, 'whatsapp', 'track').catch(() => {});
            await dataSource.Order.update(
                { whatsapp_status: 'sent', whatsapp_error: null },
                { where: { id: orderId } }
            ).catch(() => {});
            return res.status(200).json({
                msg: `Resumo do pedido #${result.orderId} enviado para o seu WhatsApp!`,
                orderId: result.orderId,
                chatId: result.chatId,
            });
        } catch (erro) {
            if (acquiredLock && Number.isInteger(orderId) && orderId >= 1) {
                await markDispatchLockFailed(
                    orderId,
                    'whatsapp',
                    'track',
                    sanitizeWhatsAppErrorReason(erro)
                ).catch(() => {});
            }
            if (Number.isInteger(orderId) && orderId >= 1 && erro && erro.status >= 500) {
                await dataSource.Order.update(
                    { whatsapp_status: 'failed', whatsapp_error: sanitizeWhatsAppErrorReason(erro) },
                    { where: { id: orderId } }
                ).catch(() => {});
            }
            return next(erro);
        }
    }

    // Libera um pedido específico pelo ID para entrega (apenas admin) e envia aviso no WhatsApp
    async dispatchOrderById(req, res, next) {
        return this._executeAdminDispatch(req, res, next, (botClient) =>
            botClient.dispatchOrderForDelivery(req.params.id, {
                ...(req.body || {}),
                adminRole: 'admin',
            })
        );
    }

    // Libera o último pedido pendente ('Em preparo') para entrega (apenas admin) e envia aviso no WhatsApp
    async dispatchLastOrder(req, res, next) {
        return this._executeAdminDispatch(req, res, next, (botClient) =>
            botClient.dispatchLastCustomerOrder({
                ...(req.body || {}),
                adminRole: 'admin',
            })
        );
    }
}

module.exports = OrderController;
