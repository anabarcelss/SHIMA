const Controller = require('./Controller.js');
const OrderServices = require("../services/OrderServices.js");
const BaseError = require("../errors/BaseError.js");
const NotFound = require("../errors/NotFound.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const { loadAuthenticatedUser } = require("../middlewares/authorize.js");
const { normalizePaymentMethod, ALLOWED_PAYMENT_METHODS } = require("../middlewares/inputValidator.js");
const { createBotClient } = require("../cfg/botClient.js");
const dataSource = require("../models");

const orderServices = new OrderServices();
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
    }

    // Admin visualiza todos os pedidos; cliente comum visualiza apenas os próprios pedidos
    async getAll(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            if (authUser.role === 'admin') {
                return super.getAll(req, res, next);
            }
            const orders = await this.entityService.getOrdersByCustomerId(authUser.id, {
                pagination: req.pagination || null,
            });
            return this.sendListResponse(res, orders);
        } catch (erro) {
            return next(erro);
        }
    }

    // Vincula o pedido ao JWT, calcula total_amount no servidor, cria order_items e baixa estoque atomicamente (LOCK.UPDATE)
    async createData(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            const hasMultiItems = Array.isArray(req.body?.order_items) && req.body.order_items.length > 0;
            if (!req.body || (!req.body.order_items_id && !hasMultiItems)) {
                return next(new RequisicaoIncorreta("Dados para criação não fornecidos"));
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

            const targetCustomerId =
                authUser.role === 'admin' && req.body.customer_id !== undefined
                    ? Number(req.body.customer_id)
                    : Number(authUser.id);

            const requestedItems = hasMultiItems
                ? req.body.order_items.map((item) => ({
                    menu_item_id: Number(item.menu_item_id),
                    quantity: Number(item.quantity ?? 1),
                }))
                : [
                    {
                        menu_item_id: Number(req.body.order_items_id),
                        quantity: Number(req.body.quantity ?? 1),
                    },
                ];

            const qtyByMenuId = new Map();
            for (const item of requestedItems) {
                qtyByMenuId.set(
                    item.menu_item_id,
                    (qtyByMenuId.get(item.menu_item_id) || 0) + item.quantity
                );
            }
            // Ordena IDs em ordem crescente ao aplicar LOCK.UPDATE para evitar deadlocks entre requisições concorrentes
            const uniqueMenuItemIds = Array.from(qtyByMenuId.keys()).sort((a, b) => a - b);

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
                const customer = await dataSource.Customer.findByPk(targetCustomerId, {
                    attributes: ['id'],
                    transaction,
                });
                const lockedMenuItems = await dataSource.Menu_item.findAll({
                    where: { id: uniqueMenuItemIds },
                    order: [['id', 'ASC']],
                    lock: transaction.LOCK.UPDATE,
                    transaction,
                });

                if (!customer || lockedMenuItems.length !== uniqueMenuItemIds.length) {
                    throw new RequisicaoIncorreta("Cliente ou item do cardápio não encontrado");
                }

                const menuItemById = new Map(lockedMenuItems.map((item) => [Number(item.id), item]));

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
                    });
                }

                let initialStatus = AUTO_ACCEPTED_PAYMENT_METHODS.has(resolvedPaymentMethod)
                    ? 'Confirmado'
                    : 'Pendente';
                if (authUser.role === 'admin' && req.body.status) {
                    initialStatus = req.body.status;
                }

                const newOrder = await this.entityService.createRegistry(
                    {
                        customer_id: targetCustomerId,
                        order_date: new Date(),
                        order_items_id: Number(requestedItems[0].menu_item_id),
                        total_amount: serverTotalAmount,
                        status: initialStatus,
                        payment_method: resolvedPaymentMethod,
                        notes: req.body.notes ?? null,
                    },
                    { transaction }
                );

                const createdItems = await dataSource.Order_item.bulkCreate(
                    orderItemPayloads.map((row) => ({ ...row, order_id: newOrder.id })),
                    { transaction }
                );

                return {
                    ...newOrder.toJSON(),
                    order_items: createdItems.map((oi) => {
                        const menu = menuItemById.get(Number(oi.menu_item_id));
                        return {
                            ...oi.toJSON(),
                            menuItem: menu
                                ? { id: menu.id, name: menu.name, category: menu.category, price: menu.price }
                                : null,
                        };
                    }),
                };
            });

            return res.status(201).json(createdOrderPayload);
        } catch (erro) {
            return next(erro);
        }
    }

    // Atualiza pedido sob transação com LOCK.UPDATE, restaurando estoque ao cancelar e bloqueando reabertura
    async updateData(req, res, next) {
        const id = Number(req.params.id);
        const updatePayload = req.body;
        if (!updatePayload || Object.keys(updatePayload).length === 0) {
            return next(new RequisicaoIncorreta());
        }

        try {
            let previousStatus = null;
            await dataSource.sequelize.transaction(async (transaction) => {
                const existing = await dataSource.Order.findByPk(id, {
                    lock: transaction.LOCK.UPDATE,
                    transaction,
                });
                if (!existing) {
                    throw new NotFound("Registro não encontrado");
                }
                previousStatus = existing.status;

                if (
                    existing.status === 'Cancelado' &&
                    updatePayload.status &&
                    updatePayload.status !== 'Cancelado'
                ) {
                    throw new RequisicaoIncorreta('Pedidos cancelados não podem ser reabertos');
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

                await this.entityService.updateRegistry(updatePayload, id, { transaction });
            });

            const nextStatus = updatePayload.status;
            const shouldNotifyConfirmed = nextStatus === 'Confirmado' && previousStatus !== 'Confirmado';
            const shouldNotifyDispatched =
                nextStatus === 'Saiu para entrega' &&
                previousStatus !== 'Saiu para entrega' &&
                previousStatus !== 'Entregue';

            if (shouldNotifyConfirmed || shouldNotifyDispatched) {
                try {
                    const defaultWait = process.env.BOT_INTERNAL_URL ? undefined : 300;
                    const botClient = this.botClient || createBotClient({ waitReadyMs: defaultWait });
                    if (shouldNotifyConfirmed) {
                        await botClient.sendCustomerOrder(id, {});
                    } else {
                        await botClient.dispatchOrderForDelivery(id, {
                            adminRole: 'admin',
                            forceResend: true,
                        });
                    }
                    return res.status(200).json({
                        msg: "Alterado com sucesso",
                        update: true,
                        whatsappNotified: true,
                    });
                } catch (_botErro) {
                    return res.status(200).json({
                        msg: "Alterado com sucesso",
                        update: true,
                        whatsappNotified: false,
                        whatsappWarning:
                            "Status atualizado, mas não foi possível notificar o cliente no WhatsApp no momento.",
                    });
                }
            }

            return res.status(200).json({ msg: "Alterado com sucesso", update: true });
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
        try {
            await this._ensureAdmin(req);
            const botClient = this.botClient || createBotClient();
            const result = await dispatchFn(botClient);
            return res.status(200).json({
                msg: `Pedido #${result.orderId} liberado para entrega e cliente notificado.`,
                orderId: result.orderId,
                status: result.status,
                chatId: result.chatId,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    // Aciona o bot do WhatsApp para enviar os detalhes não-sensíveis do pedido ao cliente dono
    async trackOrderViaWhatsApp(req, res, next) {
        try {
            const orderId = Number(req.params.id);
            const existing = await this.entityService.getOrderWithDetailsById(orderId);
            if (!existing) {
                return next(new NotFound("Registro não encontrado"));
            }
            if (existing.status === 'Cancelado') {
                return next(new RequisicaoIncorreta(`O pedido #${orderId} está cancelado.`));
            }
            const defaultWait = process.env.BOT_INTERNAL_URL ? undefined : 1500;
            const botClient = this.botClient || createBotClient({ waitReadyMs: defaultWait });
            const result = await botClient.sendCustomerOrder(orderId, {});
            return res.status(200).json({
                msg: `Resumo do pedido #${result.orderId} enviado para o seu WhatsApp!`,
                orderId: result.orderId,
                chatId: result.chatId,
            });
        } catch (erro) {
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
