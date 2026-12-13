const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const botClientModule = require('../cfg/botClient.js');
const {
    acquireDispatchLock,
    markDispatchLockSent,
    markDispatchLockFailed,
} = require('./OrderDispatchLockServices.js');
const dataSource = require('../models');

const BOT_DISCONNECTED_MSG = 'Bot desconectado. Verifique a leitura do QR Code no container bot.';

// Trava local em memória por processo como fallback de deduplicação concorrente
const inFlightOrderDispatches = new Map();

class WhatsAppDispatchError extends BaseError {
    constructor(message, status = 503) {
        super(message, status);
        this.whatsapp_status = 'failed';
        this.whatsapp_error = message;
    }

    sendResponse(res) {
        res.status(this.status).send({
            msg: this.message,
            status: this.status,
            whatsapp_status: this.whatsapp_status,
            whatsapp_error: this.whatsapp_error,
        });
    }
}

/**
 * Converte erros técnicos do bot/rede em motivo seguro para persistência e exibição operacional.
 * @param {Error|any} err Erro capturado
 * @returns {string}
 */
function sanitizeWhatsAppErrorReason(err) {
    if (!err) return BOT_DISCONNECTED_MSG;
    const status = Number(err.status || 0);
    if (status === 503) {
        return BOT_DISCONNECTED_MSG;
    }
    if (status === 504) {
        return 'Tempo esgotado aguardando resposta do WhatsApp. Tente novamente em instantes.';
    }
    const rawMsg = typeof err.message === 'string' ? err.message.trim() : '';
    if (rawMsg && status >= 400 && status < 500) {
        return rawMsg.slice(0, 255);
    }
    return BOT_DISCONNECTED_MSG;
}

/**
 * Resolve o tipo efetivo da mensagem de WhatsApp para o pedido.
 * @param {object} order Registro do pedido
 * @param {'confirmation'|'dispatch'|'auto'} requestedType Tipo solicitado
 * @returns {'confirmation'|'dispatch'}
 */
function resolveWhatsAppMessageType(order, requestedType = 'auto') {
    if (requestedType === 'confirmation' || requestedType === 'dispatch') {
        return requestedType;
    }
    if (order && (order.status === 'Saiu para entrega' || order.status === 'Entregue')) {
        return 'dispatch';
    }
    return 'confirmation';
}

/**
 * Serviço desacoplado de envio de notificações de pedido via container/cliente Bot WhatsApp,
 * verificando prontidão antes do disparo e gravando whatsapp_status / whatsapp_error em orders.
 * @param {number|string|object} orderOrId Pedido ou ID do pedido
 * @param {'confirmation'|'dispatch'|'auto'} [messageType='auto'] Tipo de mensagem
 * @param {object} [options]
 * @param {object} [options.botClient] Cliente customizado (usado em testes)
 * @param {boolean} [options.throwOnError=false] Se true, propaga BaseError quando o bot falhar
 * @param {number} [options.waitReadyMs] Tempo máximo de espera local antes de considerar desconectado
 * @param {object} [options.extraData] Dados extras encaminhados ao bot
 * @returns {Promise<object>}
 */
async function dispatchOrderWhatsApp(orderOrId, messageType = 'auto', options = {}) {
    const {
        botClient: customBotClient = null,
        throwOnError = false,
        waitReadyMs,
        extraData = {},
        manual = false,
    } = options;

    const orderId =
        typeof orderOrId === 'object' && orderOrId !== null ? Number(orderOrId.id) : Number(orderOrId);
    if (!Number.isInteger(orderId) || orderId < 1) {
        throw new RequisicaoIncorreta('ID do pedido inválido.');
    }

    const order = await dataSource.Order.findByPk(orderId, {
        attributes: ['id', 'status', 'courier_name', 'order_type', 'whatsapp_status'],
        include: dataSource.Customer
            ? [{ model: dataSource.Customer, attributes: ['id', 'phone'] }]
            : [],
    });
    if (!order) {
        throw new NotFound('Registro não encontrado');
    }
    if (order.status === 'Cancelado') {
        throw new RequisicaoIncorreta('Não é possível reenviar WhatsApp para um pedido cancelado.');
    }

    const customerPhone =
        (order.Customer && order.Customer.phone ? String(order.Customer.phone).trim() : '') ||
        (extraData && (extraData.phone || extraData.customerPhone || extraData.customer_phone)
            ? String(extraData.phone || extraData.customerPhone || extraData.customer_phone).trim()
            : '');

    if (!customerPhone) {
        await dataSource.Order.update(
            { whatsapp_status: 'skipped', whatsapp_error: null },
            { where: { id: order.id } }
        ).catch(() => {});

        if (throwOnError) {
            throw new RequisicaoIncorreta('Cliente sem telefone cadastrado para envio no WhatsApp.');
        }

        return {
            ok: true,
            skipped: true,
            orderId: order.id,
            chatId: null,
            messageType: resolveWhatsAppMessageType(order, messageType),
            whatsapp_status: 'skipped',
            whatsapp_error: null,
        };
    }

    const effectiveType = resolveWhatsAppMessageType(order, messageType);
    const inFlightKey = `${order.id}:${effectiveType}`;
    if (inFlightOrderDispatches.has(inFlightKey)) {
        if (throwOnError) {
            throw new BaseError('Envio de WhatsApp já está em andamento para este pedido.', 409);
        }
        return {
            ok: true,
            deduplicated: true,
            lockReason: 'in_progress',
            orderId: order.id,
            chatId: null,
            messageType: effectiveType,
            whatsapp_status: order.whatsapp_status || 'sent',
            whatsapp_error: null,
        };
    }

    inFlightOrderDispatches.set(inFlightKey, Date.now());
    try {
        const lockRes = await acquireDispatchLock(order.id, 'whatsapp', effectiveType, {
            manual: Boolean(manual),
        });

        if (!lockRes.acquired) {
            if (throwOnError && lockRes.reason === 'in_progress') {
                throw new BaseError('Envio de WhatsApp já está em andamento para este pedido.', 409);
            }
            return {
                ok: true,
                deduplicated: true,
                lockReason: lockRes.reason,
                orderId: order.id,
                chatId: null,
                messageType: effectiveType,
                whatsapp_status: order.whatsapp_status || 'sent',
                whatsapp_error: null,
            };
        }

        const botClient = customBotClient || botClientModule.createBotClient({ waitReadyMs });

        try {
            if (typeof botClient.getHealth === 'function') {
                const health = await botClient.getHealth();
                if (!health || health.botReady === false) {
                    throw new BaseError(BOT_DISCONNECTED_MSG, 503);
                }
            }

            let result;
            if (effectiveType === 'dispatch') {
                result = await botClient.dispatchOrderForDelivery(order.id, {
                    adminRole: 'admin',
                    forceResend: true,
                    skipDedup: Boolean(manual),
                    ...(order.courier_name ? { courierName: order.courier_name } : {}),
                    ...extraData,
                });
            } else {
                result = await botClient.sendCustomerOrder(order.id, {
                    ...extraData,
                    ...(manual ? { forceResend: true, skipDedup: true } : {}),
                });
            }

            await markDispatchLockSent(order.id, 'whatsapp', effectiveType);
            await dataSource.Order.update(
                {
                    whatsapp_status: 'sent',
                    whatsapp_error: null,
                },
                { where: { id: order.id } }
            );

            return {
                ok: true,
                orderId: order.id,
                chatId: result && result.chatId ? result.chatId : null,
                messageType: effectiveType,
                whatsapp_status: 'sent',
                whatsapp_error: null,
            };
        } catch (err) {
            const safeReason = sanitizeWhatsAppErrorReason(err);
            await markDispatchLockFailed(order.id, 'whatsapp', effectiveType, safeReason).catch(() => {});
            await dataSource.Order.update(
                {
                    whatsapp_status: 'failed',
                    whatsapp_error: safeReason,
                },
                { where: { id: order.id } }
            ).catch(() => {});

            if (throwOnError) {
                const outStatus = err && err.status === 404 ? 404 : (err && err.status === 504 ? 504 : 503);
                throw new WhatsAppDispatchError(safeReason, outStatus);
            }

            return {
                ok: false,
                orderId: order.id,
                messageType: effectiveType,
                whatsapp_status: 'failed',
                whatsapp_error: safeReason,
            };
        }
    } finally {
        inFlightOrderDispatches.delete(inFlightKey);
    }
}

module.exports = {
    BOT_DISCONNECTED_MSG,
    sanitizeWhatsAppErrorReason,
    resolveWhatsAppMessageType,
    dispatchOrderWhatsApp,
};
