const express = require('express');
const BaseError = require('./errors/BaseError.js');
const RequisicaoIncorreta = require('./errors/RequisicaoIncorreta.js');
const errorHandler = require('./middlewares/errorHandler.js');
const handler404 = require('./middlewares/handler404.js');
const { stripDangerousKeys, validateIdParam } = require('./middlewares/inputValidator.js');
const {
    resolveBotInternalToken,
    verifyBotInternalToken,
} = require('./cfg/botInternalAuth.js');

function sanitizeOptionalBody(rawBody) {
    if (rawBody === undefined) {
        return {};
    }
    if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
        throw new RequisicaoIncorreta('Corpo da requisição inválido.');
    }
    return stripDangerousKeys(rawBody);
}

function hasPhoneOverride(body) {
    return (
        body.phone !== undefined ||
        body.customerPhone !== undefined ||
        body.customer_phone !== undefined
    );
}

function assertNoPhoneOverrideInProduction(body, env) {
    const appEnv = String((env && env.APP_ENV) || '').trim().toLowerCase();
    if (appEnv === 'production' && hasPhoneOverride(body)) {
        throw new RequisicaoIncorreta('Não é permitido sobrescrever o telefone do cliente em produção.');
    }
}

/**
 * Monta a aplicação Express interna do container do Bot WhatsApp (/internal/*).
 * @param {object} [options]
 * @param {object} [options.whatsapp] Módulo whatsappWeb (ou dublê em testes)
 * @param {object} [options.env=process.env] Variáveis de ambiente
 * @param {number} [options.waitReadyMs=15000] Tempo máximo aguardando cliente ficar pronto
 * @returns {import('express').Express}
 */
function createBotApp({ whatsapp, env = process.env, waitReadyMs = 15000 } = {}) {
    const resolvedWhatsapp = whatsapp || require('./cfg/whatsappWeb.js');
    const app = express();

    app.disable('x-powered-by');
    app.use(express.json({ limit: '16kb' }));

    const requireInternalToken = (req, res, next) => {
        try {
            const expectedToken = resolveBotInternalToken(env);
            const providedToken = req.get('x-bot-internal-token');
            if (typeof providedToken !== 'string' || providedToken.trim() === '') {
                return next(new BaseError('Token interno do bot não informado.', 401));
            }
            if (!verifyBotInternalToken(providedToken.trim(), expectedToken)) {
                return next(new BaseError('Token interno do bot inválido.', 403));
            }
            return next();
        } catch (err) {
            return next(err);
        }
    };

    const ensureBotReady = async () => {
        if (resolvedWhatsapp.bot && resolvedWhatsapp.bot.info && resolvedWhatsapp.bot.pupPage) {
            return;
        }
        if (typeof resolvedWhatsapp.isWaitingQr === 'function' && resolvedWhatsapp.isWaitingQr()) {
            throw new BaseError(
                'Cliente do WhatsApp ainda não está pronto para enviar mensagens (aguardando leitura do QR Code).',
                503
            );
        }
        if (typeof resolvedWhatsapp.waitUntilBotReady === 'function' && waitReadyMs > 0) {
            try {
                await resolvedWhatsapp.waitUntilBotReady(waitReadyMs);
            } catch (err) {
                if (
                    err &&
                    err.status === 504 &&
                    (!resolvedWhatsapp.bot ||
                        !resolvedWhatsapp.bot.info ||
                        !resolvedWhatsapp.bot.pupPage)
                ) {
                    throw new BaseError(
                        'Cliente do WhatsApp ainda não está pronto para enviar mensagens.',
                        503
                    );
                }
                throw err;
            }
        }
        if (!resolvedWhatsapp.bot || !resolvedWhatsapp.bot.info || !resolvedWhatsapp.bot.pupPage) {
            throw new BaseError(
                'Cliente do WhatsApp ainda não está pronto para enviar mensagens.',
                503
            );
        }
    };

    app.get('/internal/health', requireInternalToken, (req, res) => {
        const botReady = Boolean(
            resolvedWhatsapp.bot && resolvedWhatsapp.bot.info && resolvedWhatsapp.bot.pupPage
        );
        const authenticated = Boolean(resolvedWhatsapp.bot && resolvedWhatsapp.bot.info);
        const qrPending =
            typeof resolvedWhatsapp.isWaitingQr === 'function'
                ? Boolean(resolvedWhatsapp.isWaitingQr())
                : false;

        return res.status(200).json({
            status: 'ok',
            botReady,
            authenticated,
            qrPending,
        });
    });

    app.post('/internal/dispatch/:id', requireInternalToken, validateIdParam, async (req, res, next) => {
        try {
            const body = sanitizeOptionalBody(req.body);
            assertNoPhoneOverrideInProduction(body, env);
            await ensureBotReady();
            const result = await resolvedWhatsapp.dispatchOrderForDelivery(req.params.id, {
                ...body,
                adminRole: 'admin',
            });
            return res.status(200).json({
                orderId: result.orderId,
                status: result.status,
                chatId: result.chatId,
                message: result.message,
            });
        } catch (err) {
            return next(err);
        }
    });

    app.post('/internal/dispatch-last', requireInternalToken, async (req, res, next) => {
        try {
            const body = sanitizeOptionalBody(req.body);
            assertNoPhoneOverrideInProduction(body, env);
            await ensureBotReady();
            const hasPhone = typeof body.phone === 'string' && body.phone.trim() !== '';
            const result = hasPhone
                ? await resolvedWhatsapp.dispatchLastCustomerOrder(body.phone.trim(), {
                      ...body,
                      adminRole: 'admin',
                  })
                : await resolvedWhatsapp.dispatchLastCustomerOrder({
                      ...body,
                      adminRole: 'admin',
                  });
            return res.status(200).json({
                orderId: result.orderId,
                status: result.status,
                chatId: result.chatId,
                message: result.message,
            });
        } catch (err) {
            return next(err);
        }
    });

    app.post('/internal/send-order/:id', requireInternalToken, validateIdParam, async (req, res, next) => {
        try {
            const body = sanitizeOptionalBody(req.body);
            assertNoPhoneOverrideInProduction(body, env);
            await ensureBotReady();
            const result = await resolvedWhatsapp.sendCustomerOrder(req.params.id, body);
            return res.status(200).json({
                orderId: result.orderId,
                chatId: result.chatId,
                message: result.message,
            });
        } catch (err) {
            return next(err);
        }
    });

    app.post('/internal/send-random', requireInternalToken, async (req, res, next) => {
        try {
            const appEnv = String(env.APP_ENV || '').trim().toLowerCase();
            if (appEnv === 'production') {
                return next(
                    new BaseError(
                        'Endpoint de teste /internal/send-random desativado em produção.',
                        403
                    )
                );
            }
            const body = sanitizeOptionalBody(req.body);
            if (typeof body.phone !== 'string' || body.phone.trim() === '') {
                return next(new RequisicaoIncorreta('Telefone do destinatário não informado.'));
            }
            await ensureBotReady();
            const result = await resolvedWhatsapp.sendRandomCustomerOrder(body.phone.trim(), body);
            return res.status(200).json({
                orderId: result.orderId,
                chatId: result.chatId,
                message: result.message,
            });
        } catch (err) {
            return next(err);
        }
    });

    app.post('/internal/send-text', requireInternalToken, async (req, res, next) => {
        try {
            const body = sanitizeOptionalBody(req.body);
            await ensureBotReady();
            const result = await resolvedWhatsapp.sendTextMessage(body.phone, body.text);
            return res.status(200).json({
                chatId: result.chatId,
                message: result.message,
            });
        } catch (err) {
            return next(err);
        }
    });

    app.use(handler404);
    app.use(errorHandler);

    return app;
}

module.exports = { createBotApp };
