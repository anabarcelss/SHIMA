const Controller = require('./Controller.js');
const OrderServices = require("../services/OrderServices.js");
const BaseError = require("../errors/BaseError.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const { loadAuthenticatedUser } = require("../middlewares/authorize.js");
const { normalizePaymentMethod, ALLOWED_PAYMENT_METHODS } = require("../middlewares/inputValidator.js");
const { createBotClient } = require("../cfg/botClient.js");
const dataSource = require("../models");

const orderServices = new OrderServices();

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
            const orders = await this.entityService.getOrdersByCustomerId(authUser.id);
            return res.status(200).json(orders);
        } catch (erro) {
            return next(erro);
        }
    }

    // Vincula o pedido ao usuário autenticado e calcula total_amount no servidor a partir do cardápio
    async createData(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            if (!req.body || !req.body.order_items_id) {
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

            const [customer, menuItem] = await Promise.all([
                dataSource.Customer.findByPk(targetCustomerId, { attributes: ['id'] }),
                dataSource.Menu_item.findByPk(req.body.order_items_id, {
                    attributes: ['id', 'price'],
                }),
            ]);

            if (!customer || !menuItem) {
                return next(
                    new RequisicaoIncorreta("Cliente ou item do cardápio não encontrado")
                );
            }

            const qty = req.body.quantity ?? 1;
            const serverTotalAmount = Number((Number(menuItem.price) * qty).toFixed(2));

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

            const newOrder = await this.entityService.createRegistry({
                customer_id: targetCustomerId,
                order_date: new Date(),
                order_items_id: Number(req.body.order_items_id),
                total_amount: serverTotalAmount,
                status: 'Em preparo',
                payment_method: resolvedPaymentMethod,
            });
            return res.status(201).json(newOrder);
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
