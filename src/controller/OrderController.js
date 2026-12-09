const { Op } = require("sequelize");
const Controller = require('./Controller.js');
const OrderServices = require("../services/OrderServices.js");
const CustomerServices = require("../services/CustomerServices.js");
const AddressServices = require("../services/AddressServices.js");
const DeliveryFeeServices = require("../services/DeliveryFeeServices.js");
const StoreSettingServices = require("../services/StoreSettingServices.js");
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
const { resolveCanonicalAddon } = require("../cfg/addonCatalog.js");
const { getUnitQuantityStep, formatHotUnitStepError } = require("../cfg/unitRules.js");
const { createBotClient } = require("../cfg/botClient.js");
const { lookupCep } = require("../cfg/viaCep.js");
const dataSource = require("../models");

const orderServices = new OrderServices();
const customerServices = new CustomerServices();
const addressServices = new AddressServices();
const deliveryFeeServices = new DeliveryFeeServices();
const storeSettingServices = new StoreSettingServices();
const cashRegisterServices = new CashRegisterServices();
const defaultPrintServices = new PrintServices({ orderServices, storeSettingServices });
const AUTO_ACCEPTED_PAYMENT_METHODS = new Set([
    'Dinheiro',
    'Cartão Crédito',
    'Cartão Débito',
    'Cartão Crédito e Débito',
    'Voucher',
]);

class OrderController extends Controller {
    constructor(options = {}) {
        super(orderServices);
        this.botClient = options.botClient || null;
        this.printServices = options.printServices || defaultPrintServices;
        this.storeSettingServices = options.storeSettingServices || storeSettingServices;
        this.cashRegisterServices = options.cashRegisterServices || cashRegisterServices;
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
            if (!req.body || (!hasLegacyItemId && !hasMultiItems && !hasUnitItems)) {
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
                }));
            } else if (hasLegacyItemId) {
                requestedItems = [
                    {
                        menu_item_id: Number(req.body.order_items_id),
                        quantity: Number(req.body.quantity ?? 1),
                    },
                ];
            }

            const requestedUnitItems = hasUnitItems
                ? req.body.unit_items.map((u) => ({
                    unit_id: Number(u.unit_id),
                    quantity: Number(u.quantity ?? 1),
                }))
                : [];

            const requestedAddons = Array.isArray(req.body?.addons)
                ? req.body.addons
                    .map((a) => {
                        const canonical = resolveCanonicalAddon(a?.name);
                        if (!canonical) return null;
                        return {
                            name: canonical.name,
                            price: canonical.price,
                            quantity: Number(a.quantity ?? 1),
                        };
                    })
                    .filter(Boolean)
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
            let resolvedPaymentMethod = 'Pix';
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
                } else {
                    customer = await dataSource.Customer.findByPk(targetCustomerId, {
                        attributes: ['id', 'phone'],
                        transaction,
                    });
                }

                if (authUser.role === 'admin' && req.body.require_open_cash_register === true) {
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

                if (hasExplicitOrderType && resolvedOrderType === 'delivery' && !hasAddressIdInput && !hasInlineAddressInput) {
                    throw new RequisicaoIncorreta(
                        'Selecione um endereço de entrega para pedidos de Delivery'
                    );
                }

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
                for (const reqItem of requestedItems) {
                    const menuItem = menuItemById.get(reqItem.menu_item_id);
                    const unitPrice = Number(Number(menuItem.price).toFixed(2));
                    const subtotal = Number((unitPrice * reqItem.quantity).toFixed(2));
                    serverTotalAmount = Number((serverTotalAmount + subtotal).toFixed(2));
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

                const resolvedAddons = [];
                for (const reqAddon of requestedAddons) {
                    const unitPrice = Number(Number(reqAddon.price).toFixed(2));
                    const subtotal = Number((unitPrice * reqAddon.quantity).toFixed(2));
                    serverTotalAmount = Number((serverTotalAmount + subtotal).toFixed(2));
                    resolvedAddons.push({
                        name: reqAddon.name,
                        quantity: reqAddon.quantity,
                        unit_price: unitPrice,
                        subtotal,
                    });
                }

                if (serverTotalAmount <= 0) {
                    throw new RequisicaoIncorreta("Valor total do pedido inválido");
                }

                const finalTotalAmount = Number((serverTotalAmount + resolvedDeliveryFee).toFixed(2));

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

                const resolvedCourierName =
                    authUser.role === 'admin' && req.body.courier_name !== undefined
                        ? req.body.courier_name
                        : null;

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
                const preorderNote = isPreorder ? (req.body.preorder_note ?? null) : null;

                let initialStatus = AUTO_ACCEPTED_PAYMENT_METHODS.has(resolvedPaymentMethod)
                    ? 'Confirmado'
                    : 'Pendente';
                if (authUser.role === 'admin' && req.body.status) {
                    initialStatus = req.body.status;
                } else if (isPreorder) {
                    // Encomendas passam obrigatoriamente pela avaliação/confirmação do admin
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
                    req.body.paid !== undefined ? Boolean(req.body.paid) : true;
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
                        preorder_note: preorderNote,
                        change_for: resolvedChangeFor,
                        courier_name: resolvedCourierName,
                        estimated_delivery_at: resolvedEstimatedDeliveryAt,
                    },
                    { transaction }
                );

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

                return {
                    ...newOrder.toJSON(),
                    order_items: createdItems.map((oi) => {
                        const menu = menuItemById.get(Number(oi.menu_item_id));
                        return {
                            ...oi.toJSON(),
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
                    addons: resolvedAddons,
                };
            });

            if (createdOrderPayload.status === 'Confirmado') {
                this._triggerAutoPrint(createdOrderPayload.id);
                const defaultWait = process.env.BOT_INTERNAL_URL ? undefined : 300;
                const waResult = await dispatchOrderWhatsApp(createdOrderPayload.id, 'confirmation', {
                    throwOnError: false,
                    waitReadyMs: defaultWait,
                    botClient: this.botClient,
                });
                createdOrderPayload.whatsapp_status = waResult.whatsapp_status;
                createdOrderPayload.whatsapp_error = waResult.whatsapp_error ?? null;
            }

            return res.status(201).json(createdOrderPayload);
        } catch (erro) {
            return next(erro);
        }
    }

    // Dispara impressão automática de Cozinha + Motoboy sem bloquear o fluxo HTTP principal
    _triggerAutoPrint(orderId) {
        if (!this.printServices || typeof this.printServices.dispatchOrderPrintJobs !== 'function') {
            return;
        }
        Promise.resolve()
            .then(() =>
                this.printServices.dispatchOrderPrintJobs(orderId, {
                    ticketTypes: ['kitchen', 'delivery'],
                    reprint: false,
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
        const splitPayments = Array.isArray(updatePayload.payments) ? updatePayload.payments : null;
        delete updatePayload.require_open_cash_register;
        delete updatePayload.payments;

        const explicitTotalProvided = updatePayload.total_amount !== undefined;
        const requestedNextItems = Array.isArray(updatePayload.order_items) ? updatePayload.order_items : null;
        delete updatePayload.order_items;

        try {
            let previousStatus = null;
            let updatedOrderItemsResult = null;
            let updatedTotalAmountResult = null;

            await dataSource.sequelize.transaction(async (transaction) => {
                const existing = await dataSource.Order.findByPk(id, {
                    lock: transaction.LOCK.UPDATE,
                    transaction,
                });
                if (!existing) {
                    throw new NotFound("Registro não encontrado");
                }
                previousStatus = existing.status;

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

                let effectiveOrderType = existing.order_type || 'delivery';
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

                if (effectiveOrderType === 'pickup' || effectiveOrderType === 'dine_in') {
                    updatePayload.address_id = null;
                    updatePayload.delivery_address = null;
                    updatePayload.delivery_fee = 0;
                    updatePayload.delivery_fee_to_be_arranged = false;
                    if (effectiveOrderType === 'pickup') {
                        updatePayload.table_number = null;
                    }
                    if (!explicitTotalProvided && Number(existing.delivery_fee || 0) > 0) {
                        updatePayload.total_amount = Number(
                            Math.max(
                                0.01,
                                Number(existing.total_amount || 0) - Number(existing.delivery_fee || 0)
                            ).toFixed(2)
                        );
                    }
                } else if (effectiveOrderType === 'delivery') {
                    if (updatePayload.order_type !== undefined) {
                        updatePayload.table_number = null;
                    }
                    if (updatePayload.delivery_fee !== undefined) {
                        const nextFee = Number(Number(updatePayload.delivery_fee).toFixed(2));
                        updatePayload.delivery_fee = nextFee;
                        if (updatePayload.delivery_fee_to_be_arranged === undefined) {
                            updatePayload.delivery_fee_to_be_arranged = false;
                        }
                        if (!explicitTotalProvided) {
                            const prevFee = Number(existing.delivery_fee || 0);
                            updatePayload.total_amount = Number(
                                Math.max(
                                    0.01,
                                    Number(existing.total_amount || 0) - prevFee + nextFee
                                ).toFixed(2)
                            );
                        }
                    }
                }

                if (requestedNextItems && requestedNextItems.length > 0) {
                    if (existing.status === 'Cancelado' || updatePayload.status === 'Cancelado') {
                        throw new RequisicaoIncorreta(
                            'Não é possível alterar os itens de um pedido cancelado'
                        );
                    }

                    const oldOrderItems = await dataSource.Order_item.findAll({
                        where: { order_id: id },
                        transaction,
                    });

                    const oldQtyByMenu = new Map();
                    let oldItemsSubtotal = 0;
                    if (oldOrderItems.length > 0) {
                        for (const oldRow of oldOrderItems) {
                            const mid = Number(oldRow.menu_item_id);
                            oldQtyByMenu.set(mid, (oldQtyByMenu.get(mid) || 0) + Number(oldRow.quantity || 0));
                            oldItemsSubtotal = Number(
                                (oldItemsSubtotal + Number(oldRow.subtotal || 0)).toFixed(2)
                            );
                        }
                    } else if (existing.order_items_id) {
                        oldQtyByMenu.set(Number(existing.order_items_id), 1);
                    }

                    const newQtyByMenu = new Map();
                    for (const nextRow of requestedNextItems) {
                        const mid = Number(nextRow.menu_item_id);
                        newQtyByMenu.set(mid, (newQtyByMenu.get(mid) || 0) + Number(nextRow.quantity || 1));
                    }

                    const allMenuIds = Array.from(
                        new Set([...oldQtyByMenu.keys(), ...newQtyByMenu.keys()])
                    ).sort((a, b) => a - b);

                    const lockedMenus = await dataSource.Menu_item.findAll({
                        where: { id: allMenuIds },
                        order: [['id', 'ASC']],
                        lock: transaction.LOCK.UPDATE,
                        transaction,
                    });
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

                    let newItemsSubtotal = 0;
                    const bulkRows = requestedNextItems.map((reqItem) => {
                        const menu = menuById.get(Number(reqItem.menu_item_id));
                        const unitPrice = Number(Number(menu.price).toFixed(2));
                        const qty = Number(reqItem.quantity || 1);
                        const subtotal = Number((unitPrice * qty).toFixed(2));
                        newItemsSubtotal = Number((newItemsSubtotal + subtotal).toFixed(2));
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
                    const createdReplacementItems = await dataSource.Order_item.bulkCreate(bulkRows, {
                        transaction,
                    });

                    updatedOrderItemsResult = createdReplacementItems.map((oi) => {
                        const menu = menuById.get(Number(oi.menu_item_id));
                        return {
                            ...oi.toJSON(),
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

                    updatePayload.order_items_id = Number(requestedNextItems[0].menu_item_id);
                    if (!explicitTotalProvided) {
                        const currentBaseTotal =
                            updatePayload.total_amount !== undefined
                                ? Number(updatePayload.total_amount)
                                : Number(existing.total_amount || 0);
                        if (oldOrderItems.length > 0) {
                            updatePayload.total_amount = Number(
                                Math.max(0.01, currentBaseTotal - oldItemsSubtotal + newItemsSubtotal).toFixed(2)
                            );
                        } else {
                            const currentFee =
                                updatePayload.delivery_fee !== undefined
                                    ? Number(updatePayload.delivery_fee)
                                    : Number(existing.delivery_fee || 0);
                            updatePayload.total_amount = Number(
                                Math.max(0.01, newItemsSubtotal + currentFee).toFixed(2)
                            );
                        }
                    }
                }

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

                await this.entityService.updateRegistry(updatePayload, id, { transaction });
                updatedTotalAmountResult =
                    updatePayload.total_amount !== undefined
                        ? Number(updatePayload.total_amount)
                        : Number(existing.total_amount || 0);

                if (updatePayload.status === 'Cancelado' && previousStatus !== 'Cancelado') {
                    await this.cashRegisterServices.reverseOrderMovements(id, { transaction });
                } else if (
                    updatePayload.paid === true &&
                    !existing.paid &&
                    (updatePayload.status || existing.status) !== 'Cancelado'
                ) {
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
                }
            });

            const baseResponse = {
                msg: "Alterado com sucesso",
                update: true,
                ...(updatedTotalAmountResult !== null ? { total_amount: updatedTotalAmountResult } : {}),
                ...(updatedOrderItemsResult ? { order_items: updatedOrderItemsResult } : {}),
            };

            const nextStatus = updatePayload.status;
            const shouldNotifyConfirmed = nextStatus === 'Confirmado' && previousStatus !== 'Confirmado';
            const shouldNotifyDispatched =
                nextStatus === 'Saiu para entrega' &&
                previousStatus !== 'Saiu para entrega' &&
                previousStatus !== 'Entregue';

            if (shouldNotifyConfirmed) {
                this._triggerAutoPrint(id);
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
            const botClient = this.botClient || createBotClient();
            const result = await dispatchFn(botClient);
            const resolvedOrderId = (result && result.orderId) || acquiredTargetId;
            if (resolvedOrderId) {
                await markDispatchLockSent(resolvedOrderId, 'whatsapp', 'dispatch').catch(() => {});
                await dataSource.Order.update(
                    { whatsapp_status: 'sent', whatsapp_error: null },
                    { where: { id: resolvedOrderId } }
                ).catch(() => {});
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
                }));
            } else if (order_items_id !== undefined && order_items_id !== null) {
                requestedItems = [
                    {
                        menu_item_id: Number(order_items_id),
                        quantity: 1,
                    },
                ];
            }

            const requestedUnitItems = Array.isArray(unit_items)
                ? unit_items.map((u) => ({
                    unit_id: Number(u.unit_id),
                    quantity: Number(u.quantity ?? 1),
                }))
                : [];

            const requestedAddons = Array.isArray(addons)
                ? addons
                    .map((a) => {
                        const canonical = resolveCanonicalAddon(a?.name);
                        if (!canonical) return null;
                        return {
                            name: canonical.name,
                            price: canonical.price,
                            quantity: Number(a.quantity ?? 1),
                        };
                    })
                    .filter(Boolean)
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

            const createdOrderPayload = await dataSource.sequelize.transaction(async (transaction) => {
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
                for (const reqItem of requestedItems) {
                    const menuItem = menuItemById.get(reqItem.menu_item_id);
                    const unitPrice = Number(Number(menuItem.price).toFixed(2));
                    const subtotal = Number((unitPrice * reqItem.quantity).toFixed(2));
                    serverTotalAmount = Number((serverTotalAmount + subtotal).toFixed(2));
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

                const resolvedAddons = [];
                for (const reqAddon of requestedAddons) {
                    const unitPrice = Number(Number(reqAddon.price).toFixed(2));
                    const subtotal = Number((unitPrice * reqAddon.quantity).toFixed(2));
                    serverTotalAmount = Number((serverTotalAmount + subtotal).toFixed(2));
                    resolvedAddons.push({
                        name: reqAddon.name,
                        quantity: reqAddon.quantity,
                        unit_price: unitPrice,
                        subtotal,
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
                        delivery_fee: 0,
                        delivery_fee_to_be_arranged: false,
                        delivery_address: null,
                        order_type: 'dine_in',
                        table_number: String(verifiedTable),
                        status: 'Em preparo',
                        origin: 'site',
                        whatsapp_status: 'skipped',
                        whatsapp_error: null,
                        payment_method: 'Pix',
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

                return {
                    ...newOrder.toJSON(),
                    Customer: {
                        id: customer.id,
                        name: customer.name,
                        phone: null,
                    },
                    order_items: createdItems.map((oi) => {
                        const menu = menuItemById.get(Number(oi.menu_item_id));
                        return {
                            ...oi.toJSON(),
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
                    addons: resolvedAddons,
                };
            });

            this._triggerAutoPrint(createdOrderPayload.id);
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
                let totalAmount = 0;
                const orderIds = [];

                for (const order of openOrders) {
                    totalAmount = Number((totalAmount + Number(order.total_amount || 0)).toFixed(2));
                    orderIds.push(Number(order.id));
                }

                if (splitPayments) {
                    validateAndNormalizeOrderPayments(splitPayments, totalAmount);
                }

                for (const order of openOrders) {
                    await order.update(
                        {
                            paid: true,
                            paid_at: now,
                            status: 'Entregue',
                            payment_method: paymentMethod,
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
                                total_amount: Number(order.total_amount || 0),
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
                    total_amount: totalAmount,
                    order_ids: orderIds,
                    payment_method: paymentMethod,
                    cashRegisterId: Number(openReg.id),
                };
            });

            const cashState = await this.cashRegisterServices.getCurrentState();
            return res.status(200).json({
                msg: `Conta da Mesa ${result.table_number} fechada com sucesso (${result.closed_count} pedido(s)).`,
                ...result,
                cashRegister: cashState.cashRegister,
                summary: cashState.summary,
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
            const botClient = this.botClient || createBotClient({ waitReadyMs: defaultWait });
            const result = await botClient.sendCustomerOrder(orderId, {});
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
