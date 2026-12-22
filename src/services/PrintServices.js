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
const {
    buildCustomizationDiffLines,
    buildKitchenItemPresentation,
} = require('../cfg/customizationRules.js');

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

// Extrai apenas o nome do bairro de snapshots no formato "[Apelido] Rua X, 123 - Bairro, Cidade/UF - CEP ..."
function extractNeighborhoodFromAddressText(addressText) {
    if (typeof addressText !== 'string' || !addressText.trim()) {
        return null;
    }
    const withoutLabel = addressText.trim().replace(/^\s*\[[^\]]+\]\s*/, '');
    const withoutTail = withoutLabel
        .replace(/\s*\([^)]*\)\s*$/, '')
        .replace(/\s*-\s*CEP\s+[\d-]+\s*$/i, '')
        .trim();
    if (!withoutTail) {
        return null;
    }

    const matchWithNumber = withoutTail.match(
        /^.+?,\s*[^,]+?\s+-\s+(.+?)\s*,\s*[^,/]+?(?:\/|\s+-\s+)[A-Za-z]{2}\s*$/
    );
    const matchSimple =
        matchWithNumber ||
        withoutTail.match(/\s-\s*([^,-]+?)\s*,\s*[^,/]+?(?:\/|\s+-\s+)[A-Za-z]{2}\s*$/);
    if (!matchSimple || !matchSimple[1]) {
        return null;
    }

    const candidate = matchSimple[1].trim();
    if (candidate.length < 2 || candidate.length > 80 || candidate.includes(',')) {
        return null;
    }
    return candidate;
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

    const explicitBairro =
        addr && typeof addr.bairro === 'string' && addr.bairro.trim()
            ? addr.bairro.trim()
            : null;
    const resolvedBairro = explicitBairro || extractNeighborhoodFromAddressText(formatted);

    return {
        order_type: 'delivery',
        is_delivery: true,
        is_pickup: false,
        is_dine_in: false,
        table_number: null,
        formatted_address: formatted,
        rua: addr ? addr.rua || null : null,
        numero_casa: addr ? addr.numero_casa || null : null,
        bairro: resolvedBairro,
        cidade: addr ? addr.cidade || null : null,
        estado: addr ? addr.estado || null : null,
        CEP: addr ? addr.CEP || null : null,
        referencia: addr ? addr.referencia || null : null,
    };
}

function stripRedundantAddonsClauseFromNotes(notesRaw, hasStructuredAddons) {
    if (!hasStructuredAddons || typeof notesRaw !== 'string' || !notesRaw.trim()) {
        return notesRaw || null;
    }
    const separador = notesRaw.includes(' | ') ? ' | ' : '; ';
    const segmentos = notesRaw
        .split(separador)
        .map((s) => s.trim())
        .filter((s) => s && !/^Adicionais\s*:/i.test(s));
    return segmentos.length > 0 ? segmentos.join(separador) : null;
}

function mergeItemNotesAndCustomizations(baseNotes, customizations) {
    const diffLines = buildCustomizationDiffLines(customizations);
    const parts = [];
    const trimmedBase = baseNotes ? String(baseNotes).trim() : '';
    if (trimmedBase) {
        parts.push(trimmedBase);
    }
    for (const line of diffLines) {
        if (!trimmedBase || !trimmedBase.includes(line)) {
            parts.push(`• ${line}`);
        }
    }
    return parts.length > 0 ? parts.join('\n') : null;
}

function buildItemsSection(rawOrder, { ticketType = 'kitchen' } = {}) {
    const items = [];
    const isKitchen = ticketType === 'kitchen';
    const orderItems = Array.isArray(rawOrder.order_items) ? rawOrder.order_items : [];
    const unitItems = Array.isArray(rawOrder.unit_items) ? rawOrder.unit_items : [];
    const orderAddons =
        Array.isArray(rawOrder.order_addons) && rawOrder.order_addons.length > 0
            ? rawOrder.order_addons
            : Array.isArray(rawOrder.addons)
              ? rawOrder.addons
              : [];

    if (orderItems.length > 0) {
        for (const oi of orderItems) {
            const menu = oi.menuItem || oi.Menu_item || {};
            const quantity = Number(oi.quantity || 1);
            const unitPrice = Number(oi.unit_price !== undefined ? oi.unit_price : menu.price || 0);
            const subtotal =
                oi.subtotal !== undefined ? Number(oi.subtotal) : Number((unitPrice * quantity).toFixed(2));
            const rawIngredients = menu.ingredients || null;

            if (isKitchen) {
                const { kitchenPieces, remainingNotes } = buildKitchenItemPresentation(
                    rawIngredients,
                    oi.customizations,
                    oi.notes
                );
                items.push({
                    quantity,
                    name: menu.name || `Item #${oi.menu_item_id || ''}`.trim(),
                    category: menu.category || null,
                    ingredients:
                        kitchenPieces.length > 0
                            ? kitchenPieces.map((p) => p.text).join(', ')
                            : rawIngredients,
                    kitchen_pieces: kitchenPieces.length > 0 ? kitchenPieces : null,
                    unit_price: Number(unitPrice.toFixed(2)),
                    subtotal: Number(subtotal.toFixed(2)),
                    notes: remainingNotes,
                });
            } else {
                const mergedNotes = mergeItemNotesAndCustomizations(oi.notes, oi.customizations);
                items.push({
                    quantity,
                    name: menu.name || `Item #${oi.menu_item_id || ''}`.trim(),
                    category: menu.category || null,
                    ingredients: rawIngredients,
                    unit_price: Number(unitPrice.toFixed(2)),
                    subtotal: Number(subtotal.toFixed(2)),
                    notes: mergedNotes,
                });
            }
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

    for (const addon of orderAddons) {
        const quantity = Number(addon.quantity || 1);
        const unitPrice = Number(addon.unit_price !== undefined ? addon.unit_price : addon.price || 0);
        const subtotal =
            addon.subtotal !== undefined
                ? Number(addon.subtotal)
                : Number((unitPrice * quantity).toFixed(2));
        items.push({
            quantity,
            name: addon.name || 'Adicional',
            category: 'Adicionais',
            ingredients: null,
            unit_price: Number(unitPrice.toFixed(2)),
            subtotal: Number(subtotal.toFixed(2)),
            notes: null,
        });
    }

    return items;
}

function normalizeAddedPrintItems(addedItems = [], { ticketType = 'kitchen' } = {}) {
    const isKitchen = ticketType === 'kitchen';
    return addedItems.map((item) => {
        const quantity = Number(item.quantity || 1);
        const unitPrice = Number(item.unit_price || 0);
        const subtotal =
            item.subtotal !== undefined
                ? Number(item.subtotal)
                : Number((unitPrice * quantity).toFixed(2));

        // Se já veio normalizado com kitchen_pieces, preserva intacto
        if (isKitchen && Array.isArray(item.kitchen_pieces)) {
            return {
                quantity,
                name: String(item.name || 'Item').trim(),
                category: item.category || null,
                ingredients: item.ingredients || null,
                kitchen_pieces: item.kitchen_pieces,
                unit_price: Number(unitPrice.toFixed(2)),
                subtotal: Number(subtotal.toFixed(2)),
                notes: item.notes || null,
            };
        }

        if (isKitchen && Array.isArray(item.customizations) && item.customizations.length > 0) {
            const rawBaseNotes = item.raw_notes !== undefined ? item.raw_notes : item.notes;
            const { kitchenPieces, remainingNotes } = buildKitchenItemPresentation(
                item.ingredients || null,
                item.customizations,
                rawBaseNotes
            );
            return {
                quantity,
                name: String(item.name || 'Item').trim(),
                category: item.category || null,
                ingredients:
                    kitchenPieces.length > 0
                        ? kitchenPieces.map((p) => p.text).join(', ')
                        : item.ingredients || null,
                kitchen_pieces: kitchenPieces.length > 0 ? kitchenPieces : null,
                unit_price: Number(unitPrice.toFixed(2)),
                subtotal: Number(subtotal.toFixed(2)),
                notes: remainingNotes,
            };
        }

        return {
            quantity,
            name: String(item.name || 'Item').trim(),
            category: item.category || null,
            ingredients: item.ingredients || null,
            ...(isKitchen && item.kitchen_pieces ? { kitchen_pieces: item.kitchen_pieces } : {}),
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
    const items = isAdditionJob
        ? normalizeAddedPrintItems(addedItems, { ticketType })
        : buildItemsSection(rawOrder, { ticketType });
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
    const resolvedPaymentDisplayLabel = !isPaid || isUnconfirmedMethod ? 'Não pago' : rawPaymentMethodText;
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

    const hasStructuredAddons =
        (Array.isArray(rawOrder.order_addons) && rawOrder.order_addons.length > 0) ||
        (Array.isArray(rawOrder.addons) && rawOrder.addons.length > 0);
    let resolvedNotes = stripRedundantAddonsClauseFromNotes(rawOrder.notes || null, hasStructuredAddons);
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
            scheduled_for:
                rawOrder.scheduled_for && !Number.isNaN(new Date(rawOrder.scheduled_for).getTime())
                    ? new Date(rawOrder.scheduled_for).toISOString()
                    : null,
            preorder_note: rawOrder.preorder_note || null,
            paid: isPaid,
            paid_amount: resolvedPaidAmount,
            pending_amount: pendingAmount,
            payment_method: resolvedPrintPaymentMethod,
            payment_display_label: resolvedPaymentDisplayLabel,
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
        const normalizedAdded = normalizeAddedPrintItems(addedItems, { ticketType: 'kitchen' });
        const orderItemsCount = Array.isArray(rawOrder.order_items) ? rawOrder.order_items.length : 0;
        const unitItemsCount = Array.isArray(rawOrder.unit_items) ? rawOrder.unit_items.length : 0;
        const fingerprint = [
            String(rawOrder.id),
            String(orderItemsCount),
            String(unitItemsCount),
            Number(rawOrder.total_amount || 0).toFixed(2),
            String(additionToken || ''),
            normalizedAdded.map((i) => `${i.name}:${i.quantity}:${i.ingredients || ''}:${i.notes || ''}`).join('|'),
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
                                { status: 'Em preparo', is_preorder: true },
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
                            ...(this.db.Order_item_customization
                                ? [
                                    {
                                        model: this.db.Order_item_customization,
                                        as: 'customizations',
                                        separate: true,
                                        order: [['id', 'ASC']],
                                    },
                                ]
                                : []),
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
                    ...(this.db.Order_addon
                        ? [
                            {
                                model: this.db.Order_addon,
                                as: 'order_addons',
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
        const nowMs = Date.now();
        const preorderPrepWindowMs = 60 * 60 * 1000;
        const jobs = [];
        for (const order of orders) {
            if (order.is_preorder && order.status === 'Confirmado' && order.scheduled_for) {
                const schedMs = new Date(order.scheduled_for).getTime();
                if (Number.isFinite(schedMs) && schedMs - nowMs > preorderPrepWindowMs) {
                    continue;
                }
            }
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

    // Consolida todos os pedidos em aberto (ou fechados) de uma mesa em 1 única comanda com valores (Pré-conta / Fechamento)
    async dispatchTablePreBillPrintJob(
        tableNumber,
        { paid = false, paymentMethod = null, orderIds = null, waitAckMs = 5000 } = {}
    ) {
        const tableNumStr = String(tableNumber).trim();
        const [orders, settings] = await Promise.all([
            this._getOrderServices().getOpenOrdersForTable(tableNumStr, { orderIds }),
            this._getStoreSettingServices().getPrinterSettings(),
        ]);

        if (!Array.isArray(orders) || orders.length === 0) {
            return { found: false, dispatched: false, tableNumber: tableNumStr, orderIds: [] };
        }

        const plainOrders = orders.map(toPlainOrder).filter(Boolean);
        let totalPaidAmount = 0;
        if (!paid) {
            for (const o of plainOrders) {
                const paidAmt = await this._resolvePaidAmountForPrint(o);
                totalPaidAmount = Number((totalPaidAmount + Number(paidAmt || 0)).toFixed(2));
            }
        }

        const paperConfig = resolvePaperConfig(settings);
        const job = buildTablePreBillPayload(tableNumStr, plainOrders, {
            paid,
            paymentMethod,
            paidAmount: totalPaidAmount,
            paperConfig,
        });

        const sent = this.printSocket.emitPrintJob(job);
        if (!sent) {
            return {
                found: true,
                dispatched: false,
                offline: true,
                tableNumber: tableNumStr,
                orderIds: plainOrders.map((o) => Number(o.id)),
                job,
            };
        }

        if (waitAckMs > 0) {
            try {
                const ack = await this.printSocket.waitForJobAck(job.jobId, waitAckMs);
                return {
                    found: true,
                    dispatched: true,
                    ok: true,
                    tableNumber: tableNumStr,
                    orderIds: plainOrders.map((o) => Number(o.id)),
                    job,
                    ack,
                };
            } catch (err) {
                return {
                    found: true,
                    dispatched: true,
                    ok: false,
                    tableNumber: tableNumStr,
                    orderIds: plainOrders.map((o) => Number(o.id)),
                    job,
                    error: err,
                };
            }
        }

        return {
            found: true,
            dispatched: true,
            ok: true,
            tableNumber: tableNumStr,
            orderIds: plainOrders.map((o) => Number(o.id)),
            job,
        };
    }
}

function buildTablePreBillPayload(
    tableNumber,
    orders = [],
    { paid = false, paymentMethod = null, paidAmount = 0, paperConfig, jobId } = {}
) {
    const plainOrders = (orders || []).map(toPlainOrder).filter(Boolean);
    if (plainOrders.length === 0) {
        throw new Error('Nenhum pedido informado para gerar pré-conta da mesa.');
    }

    const mergedItems = [];
    let totalAmount = 0;
    let totalDiscount = 0;
    const orderIds = [];
    const customerNames = [];
    const extraNotes = [];

    for (const o of plainOrders) {
        orderIds.push(Number(o.id));
        const items = buildItemsSection(o, { ticketType: 'delivery' });
        mergedItems.push(...items);
        totalAmount = Number((totalAmount + Number(o.total_amount || 0)).toFixed(2));
        totalDiscount = Number((totalDiscount + Number(o.discount_amount || 0)).toFixed(2));
        const cname = o.Customer && o.Customer.name ? String(o.Customer.name).trim() : '';
        if (cname && !customerNames.includes(cname)) {
            customerNames.push(cname);
        }
        const hasAddons =
            (Array.isArray(o.order_addons) && o.order_addons.length > 0) ||
            (Array.isArray(o.addons) && o.addons.length > 0);
        const cleanedNote = stripRedundantAddonsClauseFromNotes(o.notes || null, hasAddons);
        if (cleanedNote && !extraNotes.includes(cleanedNote)) {
            extraNotes.push(cleanedNote);
        }
    }

    const itemsSum = mergedItems.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
    const subtotalItems =
        itemsSum > 0
            ? Number(itemsSum.toFixed(2))
            : Number((totalAmount + totalDiscount).toFixed(2));

    const isPaid = Boolean(paid);
    const resolvedMethod = isPaid ? String(paymentMethod || plainOrders[0].payment_method || 'Pix').trim() : 'Não confirmada';
    const resolvedDisplayLabel = isPaid ? resolvedMethod : 'Não pago';
    const resolvedPaidAmt = isPaid ? totalAmount : Number(Number(paidAmount || 0).toFixed(2));
    const pendingAmount = isPaid ? 0 : Math.max(0, Number((totalAmount - resolvedPaidAmt).toFixed(2)));

    const noteParts = [];
    if (orderIds.length > 1) {
        noteParts.push(`Pré-conta consolidada — Pedidos #${orderIds.join(', #')}`);
    }
    if (totalDiscount > 0) {
        noteParts.push(`Desconto: -R$ ${formatBrlAmount(totalDiscount)}`);
    }
    if (!isPaid && resolvedPaidAmt > 0 && pendingAmount > 0) {
        noteParts.push(
            `Pagamento pendente: falta R$ ${formatBrlAmount(pendingAmount)} (já pago R$ ${formatBrlAmount(resolvedPaidAmt)})`
        );
    }
    if (extraNotes.length > 0) {
        noteParts.push(extraNotes.join(' | '));
    }

    const firstOrder = plainOrders[0];
    const jobRand = crypto.randomBytes(3).toString('hex');
    return {
        jobId: jobId || `table-${tableNumber}-prebill-${Date.now()}-${jobRand}`,
        ticketType: 'delivery',
        reprint: true,
        isAddition: false,
        isPreBill: !isPaid,
        paperConfig: paperConfig || { paperSizeMm: '80', columns: 48 },
        order: {
            id: firstOrder.id,
            consolidated_order_ids: orderIds,
            order_date: firstOrder.order_date || firstOrder.createdAt || new Date().toISOString(),
            estimated_delivery_at: null,
            status: isPaid ? 'Entregue' : firstOrder.status || 'Em preparo',
            order_type: 'dine_in',
            table_number: String(tableNumber),
            is_preorder: false,
            preorder_note: null,
            paid: isPaid,
            paid_amount: resolvedPaidAmt,
            pending_amount: pendingAmount,
            payment_method: resolvedMethod,
            payment_display_label: resolvedDisplayLabel,
            subtotal_items: subtotalItems,
            delivery_fee: 0,
            delivery_fee_to_be_arranged: false,
            discount_amount: totalDiscount,
            total_amount: totalAmount,
            change_for: null,
            change_to_return: null,
            courier_name: null,
            notes: noteParts.length > 0 ? noteParts.join(' | ').slice(0, 1000) : null,
        },
        customer: {
            name: customerNames.length > 0 ? customerNames.join(' / ') : `Mesa ${tableNumber}`,
            phone: null,
        },
        delivery: {
            order_type: 'dine_in',
            table_number: String(tableNumber),
            address: null,
            address_name: null,
            bairro: null,
            cidade: null,
            estado: null,
            cep: null,
            referencia: null,
        },
        items: mergedItems,
    };
}

module.exports = {
    PAPER_PRESETS,
    resolvePaperConfig,
    extractNeighborhoodFromAddressText,
    buildPrintJobPayload,
    buildTablePreBillPayload,
    PrintServices,
};
