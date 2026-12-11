const crypto = require('node:crypto');
const { Op } = require('sequelize');
const dataSource = require('../models');
const printSocketModule = require('../cfg/printSocket.js');
const { formatOrderDeliveryAddress } = require('../middlewares/inputValidator.js');
const {
    acquireDispatchLock,
    markDispatchLockSent,
    markDispatchLockFailed,
    getLockedPrintTicketTypes,
} = require('./OrderDispatchLockServices.js');

const PAPER_PRESETS = Object.freeze({
    '80': 48,
    '72': 42,
    '58': 32,
});

function resolvePaperConfig(settings = {}) {
    const rawSize = String(settings.printer_paper_size_mm || settings.paperSizeMm || '80')
        .trim()
        .toLowerCase();
    const paperSizeMm = ['80', '72', '58', 'custom'].includes(rawSize) ? rawSize : '80';

    const rawCols = Number(settings.printer_columns || settings.columns);
    let columns = PAPER_PRESETS[paperSizeMm] || 48;
    if (Number.isInteger(rawCols) && rawCols >= 24 && rawCols <= 64) {
        columns = paperSizeMm === 'custom' ? rawCols : PAPER_PRESETS[paperSizeMm] || rawCols;
        if (paperSizeMm !== 'custom' && settings.printer_columns !== undefined && rawCols !== PAPER_PRESETS[paperSizeMm]) {
            columns = rawCols;
        }
    }

    return { paperSizeMm, columns };
}

function toPlainOrder(order) {
    if (!order) return null;
    return typeof order.toJSON === 'function' ? order.toJSON() : order;
}

function resolveOrderTypeForPrint(rawOrder) {
    const explicitType = rawOrder && typeof rawOrder.order_type === 'string'
        ? rawOrder.order_type.trim().toLowerCase()
        : '';
    if (explicitType === 'delivery' || explicitType === 'pickup' || explicitType === 'dine_in') {
        return explicitType;
    }

    const addr = rawOrder && rawOrder.deliveryAddressRecord ? rawOrder.deliveryAddressRecord : null;
    const hasAddressId = rawOrder && rawOrder.address_id !== null && rawOrder.address_id !== undefined;
    const hasDeliveryAddressText =
        rawOrder && typeof rawOrder.delivery_address === 'string' && rawOrder.delivery_address.trim() !== '';

    return hasAddressId || addr || hasDeliveryAddressText ? 'delivery' : 'pickup';
}

function buildDeliverySection(rawOrder) {
    const orderType = resolveOrderTypeForPrint(rawOrder);
    const addr = rawOrder.deliveryAddressRecord || null;
    const hasDeliveryAddressText =
        typeof rawOrder.delivery_address === 'string' && rawOrder.delivery_address.trim() !== '';

    if (orderType !== 'delivery') {
        return {
            order_type: orderType,
            is_delivery: false,
            is_pickup: orderType === 'pickup',
            is_dine_in: orderType === 'dine_in',
            table_number: orderType === 'dine_in' ? (rawOrder.table_number || null) : null,
            formatted_address: null,
            rua: null,
            numero_casa: null,
            bairro: null,
            cidade: null,
            estado: null,
            CEP: null,
            referencia: null,
        };
    }

    const formatted =
        (hasDeliveryAddressText ? rawOrder.delivery_address.trim() : null) ||
        (addr ? formatOrderDeliveryAddress(addr) : null) ||
        (rawOrder.Customer && rawOrder.Customer.address ? String(rawOrder.Customer.address).trim() : null);

    return {
        order_type: 'delivery',
        is_delivery: true,
        is_pickup: false,
        is_dine_in: false,
        table_number: null,
        formatted_address: formatted,
        rua: addr ? addr.rua || null : null,
        numero_casa: addr ? addr.numero_casa || null : null,
        bairro: addr ? addr.bairro || null : null,
        cidade: addr ? addr.cidade || null : null,
        estado: addr ? addr.estado || null : null,
        CEP: addr ? addr.CEP || null : null,
        referencia: addr ? addr.referencia || null : null,
    };
}

function buildItemsSection(rawOrder) {
    const items = [];
    const orderItems = Array.isArray(rawOrder.order_items) ? rawOrder.order_items : [];
    const unitItems = Array.isArray(rawOrder.unit_items) ? rawOrder.unit_items : [];

    if (orderItems.length > 0) {
        for (const oi of orderItems) {
            const menu = oi.menuItem || oi.Menu_item || {};
            const quantity = Number(oi.quantity || 1);
            const unitPrice = Number(oi.unit_price !== undefined ? oi.unit_price : menu.price || 0);
            const subtotal =
                oi.subtotal !== undefined ? Number(oi.subtotal) : Number((unitPrice * quantity).toFixed(2));
            items.push({
                quantity,
                name: menu.name || `Item #${oi.menu_item_id || ''}`.trim(),
                category: menu.category || null,
                ingredients: menu.ingredients || null,
                unit_price: Number(unitPrice.toFixed(2)),
                subtotal: Number(subtotal.toFixed(2)),
                notes: oi.notes || null,
            });
        }
    } else if (rawOrder.Menu_item) {
        const menu = rawOrder.Menu_item;
        const unitPrice = Number(menu.price || 0);
        const subtotal = Math.max(
            0,
            Number(rawOrder.total_amount || unitPrice) -
                Number(rawOrder.delivery_fee || 0) +
                Number(rawOrder.discount_amount || 0)
        );
        items.push({
            quantity: 1,
            name: menu.name || `Item #${menu.id || rawOrder.order_items_id || ''}`.trim(),
            category: menu.category || null,
            ingredients: menu.ingredients || null,
            unit_price: Number(unitPrice.toFixed(2)),
            subtotal: Number(subtotal.toFixed(2)),
        });
    }

    for (const ui of unitItems) {
        const quantity = Number(ui.quantity || 1);
        const unitPrice = Number(ui.unit_price || 0);
        const subtotal =
            ui.subtotal !== undefined ? Number(ui.subtotal) : Number((unitPrice * quantity).toFixed(2));
        items.push({
            quantity,
            name: ui.name || `Peça #${ui.unit_id || ''}`.trim(),
            category: ui.category || 'Monte seu Combo',
            ingredients: null,
            unit_price: Number(unitPrice.toFixed(2)),
            subtotal: Number(subtotal.toFixed(2)),
        });
    }

    return items;
}

function normalizeAddedPrintItems(addedItems = []) {
    return addedItems.map((item) => {
        const quantity = Number(item.quantity || 1);
        const unitPrice = Number(item.unit_price || 0);
        const subtotal =
            item.subtotal !== undefined
                ? Number(item.subtotal)
                : Number((unitPrice * quantity).toFixed(2));
        return {
            quantity,
            name: String(item.name || 'Item').trim(),
            category: item.category || null,
            ingredients: item.ingredients || null,
            unit_price: Number(unitPrice.toFixed(2)),
            subtotal: Number(subtotal.toFixed(2)),
            notes: item.notes || null,
        };
    });
}

function formatBrlAmount(value) {
    return Number(value || 0).toFixed(2).replace('.', ',');
}

function buildPrintJobPayload(
    order,
    {
        ticketType = 'kitchen',
        reprint = false,
        isAddition = false,
        addedItems = null,
        additionNote = null,
        paidAmount = null,
        paperConfig,
        jobId,
    } = {}
) {
    const rawOrder = toPlainOrder(order);
    if (!rawOrder) {
        throw new Error('Pedido não encontrado para gerar payload de impressão.');
    }

    const customer = rawOrder.Customer || {};
    const isAdditionJob = Boolean(isAddition && Array.isArray(addedItems) && addedItems.length > 0);
    const items = isAdditionJob ? normalizeAddedPrintItems(addedItems) : buildItemsSection(rawOrder);
    const deliveryFee = isAdditionJob ? 0 : Number(rawOrder.delivery_fee || 0);
    const discountAmount = isAdditionJob
        ? 0
        : Math.max(0, Number(Number(rawOrder.discount_amount || 0).toFixed(2)));
    const fullComandaTotal = Number(rawOrder.total_amount || 0);
    const itemsSum = items.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
    const subtotalItems =
        itemsSum > 0
            ? Number(itemsSum.toFixed(2))
            : Number(Math.max(0, fullComandaTotal - deliveryFee + discountAmount).toFixed(2));
    const totalAmount = isAdditionJob ? subtotalItems : fullComandaTotal;

    const isPaid = rawOrder.paid !== false;
    const rawPaymentMethodText = String(rawOrder.payment_method || '').trim();
    const isUnconfirmedMethod =
        !rawPaymentMethodText ||
        rawPaymentMethodText.toLowerCase() === 'não confirmada' ||
        rawPaymentMethodText.toLowerCase() === 'nao confirmada' ||
        rawPaymentMethodText.toLowerCase() === 'não confirmado' ||
        rawPaymentMethodText.toLowerCase() === 'nao confirmado';
    const resolvedPrintPaymentMethod = !isPaid || isUnconfirmedMethod ? 'Não confirmada' : rawPaymentMethodText;
    const resolvedPaidAmount =
        paidAmount !== null && paidAmount !== undefined && Number.isFinite(Number(paidAmount))
            ? Number(Number(paidAmount).toFixed(2))
            : rawOrder.paid_amount !== null && rawOrder.paid_amount !== undefined && Number.isFinite(Number(rawOrder.paid_amount))
              ? Number(Number(rawOrder.paid_amount).toFixed(2))
              : isPaid
                ? Number(fullComandaTotal.toFixed(2))
                : 0;
    const pendingAmount = isPaid
        ? 0
        : Math.max(0, Number((fullComandaTotal - resolvedPaidAmount).toFixed(2)));

    const changeFor =
        !isAdditionJob && isPaid && rawOrder.change_for !== null && rawOrder.change_for !== undefined
            ? Number(Number(rawOrder.change_for).toFixed(2))
            : null;
    const isCash = resolvedPrintPaymentMethod.toLowerCase() === 'dinheiro';
    const changeToReturn =
        isCash && changeFor !== null && changeFor >= totalAmount
            ? Number((changeFor - totalAmount).toFixed(2))
            : null;

    const delivery = buildDeliverySection(rawOrder);

    let resolvedNotes = rawOrder.notes || null;
    if (isAdditionJob) {
        const noteParts = [`[NOVO PEDIDO NA COMANDA #${rawOrder.id}]`];
        if (typeof additionNote === 'string' && additionNote.trim()) {
            noteParts.push(additionNote.trim());
        }
        resolvedNotes = noteParts.join(' | ').slice(0, 1000);
    } else if (discountAmount > 0) {
        const discountLabel = `Desconto: -R$ ${formatBrlAmount(discountAmount)}`;
        if (!resolvedNotes || !String(resolvedNotes).includes('Desconto:')) {
            resolvedNotes = (resolvedNotes ? `${resolvedNotes} | ${discountLabel}` : discountLabel).slice(0, 1000);
        }
    }
    if (!isPaid && resolvedPaidAmount > 0 && pendingAmount > 0) {
        const pendingLabel = `Pagamento pendente: falta R$ ${formatBrlAmount(pendingAmount)} (já pago R$ ${formatBrlAmount(resolvedPaidAmount)})`;
        if (!resolvedNotes || !String(resolvedNotes).includes('Pagamento pendente:')) {
            resolvedNotes = (resolvedNotes ? `${resolvedNotes} | ${pendingLabel}` : pendingLabel).slice(0, 1000);
        }
    }

    const jobRand = crypto.randomBytes(3).toString('hex');
    const defaultJobId = isAdditionJob
        ? `order-${rawOrder.id}-${ticketType}-add-${Date.now()}-${jobRand}`
        : `order-${rawOrder.id}-${ticketType}-${Date.now()}-${jobRand}`;

    return {
        jobId: jobId || defaultJobId,
        ticketType,
        reprint: Boolean(reprint),
        isAddition: isAdditionJob,
        paperConfig: paperConfig || { paperSizeMm: '80', columns: 48 },
        order: {
            id: rawOrder.id,
            order_date: rawOrder.order_date || rawOrder.createdAt || new Date().toISOString(),
            estimated_delivery_at: rawOrder.estimated_delivery_at || null,
            status: rawOrder.status,
            order_type: delivery.order_type,
            table_number: delivery.table_number,
            is_preorder: Boolean(rawOrder.is_preorder),
            preorder_note: rawOrder.preorder_note || null,
            paid: isPaid,
            paid_amount: resolvedPaidAmount,
            pending_amount: pendingAmount,
            payment_method: resolvedPrintPaymentMethod,
            subtotal_items: subtotalItems,
            delivery_fee: Number(deliveryFee.toFixed(2)),
            delivery_fee_to_be_arranged: Boolean(rawOrder.delivery_fee_to_be_arranged),
            discount_amount: Number(discountAmount.toFixed(2)),
            total_amount: Number(totalAmount.toFixed(2)),
            ...(isAdditionJob
                ? { comanda_total_amount: Number(fullComandaTotal.toFixed(2)) }
                : {}),
            change_for: changeFor,
            change_to_return: changeToReturn,
            courier_name: rawOrder.courier_name || null,
            notes: resolvedNotes,
        },
        customer: {
            name: customer.name || `Cliente #${rawOrder.customer_id || ''}`.trim(),
            phone: customer.phone || null,
        },
        delivery,
        items,
    };
}

class PrintServices {
    constructor(options = {}) {
        this.orderServices = options.orderServices || null;
        this.storeSettingServices = options.storeSettingServices || null;
        this.printSocket = options.printSocket || printSocketModule;
        this.db = options.db || dataSource;
    }

    _getOrderServices() {
        if (!this.orderServices) {
            const OrderServices = require('./OrderServices.js');
            this.orderServices = new OrderServices();
        }
        return this.orderServices;
    }

    _getStoreSettingServices() {
        if (!this.storeSettingServices) {
            const StoreSettingServices = require('./StoreSettingServices.js');
            this.storeSettingServices = new StoreSettingServices();
        }
        return this.storeSettingServices;
    }

    async _resolvePaidAmountForPrint(order) {
        const raw = toPlainOrder(order);
        if (!raw || raw.paid !== false) {
            return null;
        }
        if (
            !this.db ||
            !this.db.Cash_movement ||
            typeof this.db.Cash_movement.findAll !== 'function'
        ) {
            return 0;
        }
        try {
            const movs = await this.db.Cash_movement.findAll({
                where: {
                    order_id: Number(raw.id),
                    type: 'order_payment',
                    direction: 'in',
                    is_reversed: false,
                },
                attributes: ['amount'],
            });
            const sum = (Array.isArray(movs) ? movs : []).reduce(
                (acc, m) => acc + Number(m.amount || 0),
                0
            );
            return Number(sum.toFixed(2));
        } catch (_err) {
            return 0;
        }
    }

    async dispatchOrderPrintJobs(
        orderId,
        { ticketTypes = ['kitchen', 'delivery'], reprint = false, waitAckMs = 0 } = {}
    ) {
        const order = await this._getOrderServices().getOrderWithDetailsById(orderId);
        if (!order) {
            return { dispatched: false, reason: 'not_found', results: [] };
        }

        const settings = await this._getStoreSettingServices().getPrinterSettings();
        const paperConfig = resolvePaperConfig(settings);
        const paidAmount = await this._resolvePaidAmountForPrint(order);
        const results = [];

        for (const ticketType of ticketTypes) {
            const lockRes = await acquireDispatchLock(order.id, 'print', ticketType, {
                manual: Boolean(reprint),
                db: this.db,
            });
            if (!lockRes.acquired) {
                results.push({
                    ticketType,
                    deduplicated: true,
                    ok: true,
                    sent: false,
                });
                continue;
            }

            const job = buildPrintJobPayload(order, {
                ticketType,
                reprint,
                paidAmount,
                paperConfig,
            });

            if (waitAckMs > 0) {
                const outcome = await this.printSocket.emitPrintJobWithResult(job, {
                    timeoutMs: waitAckMs,
                });
                if (!outcome.ok) {
                    if (!outcome.timeout) {
                        const reason =
                            (outcome.error && outcome.error.errorMessage) ||
                            'Falha na impressão';
                        await markDispatchLockFailed(order.id, 'print', ticketType, reason, { db: this.db }).catch(() => {});
                    }
                } else {
                    await markDispatchLockSent(order.id, 'print', ticketType, { db: this.db }).catch(() => {});
                }
                results.push({ ticketType, jobId: job.jobId, ...outcome });
            } else {
                const sent = this.printSocket.emitPrintJob(job);
                if (!sent) {
                    await markDispatchLockFailed(
                        order.id,
                        'print',
                        ticketType,
                        'Agente de impressão offline no momento.',
                        { db: this.db }
                    ).catch(() => {});
                }
                results.push({ ticketType, jobId: job.jobId, sent });
            }
        }

        return { dispatched: true, orderId: order.id, results };
    }

    // Dispara 1 via Cozinha contendo apenas os novos itens adicionados a uma comanda/mesa já aberta
    async dispatchOrderAdditionPrintJob(
        orderId,
        { addedItems = [], additionNote = null, additionToken = null, waitAckMs = 0 } = {}
    ) {
        if (!Array.isArray(addedItems) || addedItems.length === 0) {
            return { dispatched: false, reason: 'empty_addition', results: [] };
        }
        const order = await this._getOrderServices().getOrderWithDetailsById(orderId);
        if (!order) {
            return { dispatched: false, reason: 'not_found', results: [] };
        }

        const rawOrder = toPlainOrder(order);
        const normalizedAdded = normalizeAddedPrintItems(addedItems);
        const orderItemsCount = Array.isArray(rawOrder.order_items) ? rawOrder.order_items.length : 0;
        const unitItemsCount = Array.isArray(rawOrder.unit_items) ? rawOrder.unit_items.length : 0;
        const fingerprint = [
            String(rawOrder.id),
            String(orderItemsCount),
            String(unitItemsCount),
            Number(rawOrder.total_amount || 0).toFixed(2),
            String(additionToken || ''),
            normalizedAdded.map((i) => `${i.name}:${i.quantity}:${i.notes || ''}`).join('|'),
        ].join('::');
        const eventType = `add_${crypto.createHash('sha1').update(fingerprint).digest('hex').slice(0, 24)}`;

        const lockRes = await acquireDispatchLock(rawOrder.id, 'print', eventType, {
            manual: false,
            db: this.db,
        });
        if (!lockRes.acquired) {
            return {
                dispatched: true,
                orderId: rawOrder.id,
                results: [
                    {
                        ticketType: 'kitchen',
                        isAddition: true,
                        deduplicated: true,
                        ok: true,
                        sent: false,
                    },
                ],
            };
        }

        const settings = await this._getStoreSettingServices().getPrinterSettings();
        const paperConfig = resolvePaperConfig(settings);
        const paidAmount = await this._resolvePaidAmountForPrint(order);
        const job = buildPrintJobPayload(order, {
            ticketType: 'kitchen',
            reprint: false,
            isAddition: true,
            addedItems: normalizedAdded,
            additionNote,
            paidAmount,
            paperConfig,
        });

        if (waitAckMs > 0) {
            const outcome = await this.printSocket.emitPrintJobWithResult(job, {
                timeoutMs: waitAckMs,
            });
            if (!outcome.ok) {
                if (!outcome.timeout) {
                    const reason =
                        (outcome.error && outcome.error.errorMessage) ||
                        'Falha na impressão';
                    await markDispatchLockFailed(rawOrder.id, 'print', eventType, reason, { db: this.db }).catch(() => {});
                }
            } else {
                await markDispatchLockSent(rawOrder.id, 'print', eventType, { db: this.db }).catch(() => {});
            }
            return {
                dispatched: true,
                orderId: rawOrder.id,
                results: [{ ticketType: 'kitchen', isAddition: true, jobId: job.jobId, ...outcome }],
            };
        }

        const sent = this.printSocket.emitPrintJob(job);
        if (!sent) {
            await markDispatchLockFailed(
                rawOrder.id,
                'print',
                eventType,
                'Agente de impressão offline no momento.',
                { db: this.db }
            ).catch(() => {});
        } else {
            await markDispatchLockSent(rawOrder.id, 'print', eventType, { db: this.db }).catch(() => {});
        }
        return {
            dispatched: true,
            orderId: rawOrder.id,
            results: [{ ticketType: 'kitchen', isAddition: true, jobId: job.jobId, sent }],
        };
    }

    async markOrderTicketPrinted({ orderId, ticketType, printedAt } = {}) {
        if (!orderId) return false;
        const parsedAt = printedAt ? new Date(printedAt) : new Date();
        const validDate = Number.isNaN(parsedAt.getTime()) ? new Date() : parsedAt;

        const updateFields = { last_print_error: null };
        const normalizedType = ticketType === 'kitchen' ? 'kitchen' : 'delivery';
        if (normalizedType === 'kitchen') {
            updateFields.kitchen_printed_at = validDate;
        } else {
            updateFields.delivery_printed_at = validDate;
        }

        const [affected] = await this.db.Order.update(updateFields, {
            where: { id: Number(orderId) },
        });
        await markDispatchLockSent(Number(orderId), 'print', normalizedType, { db: this.db }).catch(() => {});
        return affected > 0;
    }

    async recordOrderPrintError({ orderId, ticketType, errorMessage } = {}) {
        if (!orderId) return false;
        const normalizedType = ticketType === 'kitchen' ? 'kitchen' : 'delivery';
        const prefix = normalizedType === 'kitchen' ? 'Cozinha' : 'Motoboy';
        const message = `[${prefix}] ${String(errorMessage || 'Erro desconhecido na impressão').slice(0, 500)}`;

        const [affected] = await this.db.Order.update(
            { last_print_error: message },
            { where: { id: Number(orderId) } }
        );
        await markDispatchLockFailed(Number(orderId), 'print', normalizedType, message, { db: this.db }).catch(() => {});
        return affected > 0;
    }

    async getPendingPrintJobs({ hoursWindow = 12 } = {}) {
        const since = new Date(Date.now() - hoursWindow * 60 * 60 * 1000);
        const [settings, orders] = await Promise.all([
            this._getStoreSettingServices().getPrinterSettings(),
            this.db.Order.findAll({
                where: {
                    [Op.and]: [
                        { createdAt: { [Op.gte]: since } },
                        {
                            [Op.or]: [
                                { status: 'Confirmado' },
                                { status: 'Em preparo', order_type: 'dine_in' },
                            ],
                        },
                        {
                            [Op.or]: [
                                { kitchen_printed_at: null },
                                { delivery_printed_at: null },
                            ],
                        },
                    ],
                },
                include: [
                    {
                        model: this.db.Customer,
                        attributes: ['id', 'name', 'phone', 'address'],
                    },
                    {
                        model: this.db.Address,
                        as: 'deliveryAddressRecord',
                        attributes: ['id', 'name', 'CEP', 'estado', 'rua', 'numero_casa', 'bairro', 'cidade', 'referencia'],
                    },
                    {
                        model: this.db.Menu_item,
                    },
                    {
                        model: this.db.Order_item,
                        as: 'order_items',
                        separate: true,
                        order: [['id', 'ASC']],
                        include: [
                            {
                                model: this.db.Menu_item,
                                as: 'menuItem',
                                attributes: ['id', 'name', 'category', 'ingredients', 'price'],
                            },
                        ],
                    },
                    ...(this.db.Order_unit_item
                        ? [
                            {
                                model: this.db.Order_unit_item,
                                as: 'unit_items',
                                separate: true,
                                order: [['id', 'ASC']],
                            },
                        ]
                        : []),
                ],
                order: [['id', 'ASC']],
            }),
        ]);

        const paperConfig = resolvePaperConfig(settings);
        const jobs = [];
        for (const order of orders) {
            const lockedTypes = await getLockedPrintTicketTypes(order.id, { db: this.db });
            const orderType = resolveOrderTypeForPrint(order);
            if (!order.kitchen_printed_at && !lockedTypes.has('kitchen')) {
                jobs.push(
                    buildPrintJobPayload(order, {
                        ticketType: 'kitchen',
                        reprint: false,
                        paperConfig,
                    })
                );
            }
            if (orderType !== 'dine_in' && !order.delivery_printed_at && !lockedTypes.has('delivery')) {
                jobs.push(
                    buildPrintJobPayload(order, {
                        ticketType: 'delivery',
                        reprint: false,
                        paperConfig,
                    })
                );
            }
        }

        return jobs;
    }
}

module.exports = {
    PAPER_PRESETS,
    resolvePaperConfig,
    buildPrintJobPayload,
    PrintServices,
};
