const BaseError = require('../errors/BaseError.js');
const { resolveBotInternalToken, resolveBotInternalUrl } = require('./botInternalAuth.js');

/**
 * Cria o cliente de comunicação com o Bot do WhatsApp.
 * - Quando BOT_INTERNAL_URL está configurada (ex.: http://bot:3001), utiliza HTTP interno autenticado
 *   sem importar whatsappWeb.js/puppeteer no processo da API.
 * - Quando BOT_INTERNAL_URL não está configurada, delega localmente para src/cfg/whatsappWeb.js.
 * @param {object} [options]
 * @param {object} [options.env=process.env] Variáveis de ambiente
 * @param {Function} [options.fetchImpl=global.fetch] Implementação de fetch
 * @param {number} [options.timeoutMs] Timeout das chamadas HTTP em ms
 * @returns {object}
 */
function createBotClient({ env = process.env, fetchImpl = global.fetch, timeoutMs, waitReadyMs } = {}) {
    const baseUrl = resolveBotInternalUrl(env);
    const effectiveTimeoutMs = timeoutMs ?? (Number(env.BOT_HTTP_TIMEOUT_MS) || 45000);
    const isTestEnv =
        process.env.NODE_ENV === 'test' ||
        Boolean(process.env.NODE_TEST_CONTEXT) ||
        process.execArgv.includes('--test');

    if (baseUrl !== null) {
        const requestBot = async (method, routePath, body) => {
            const headers = {
                'x-bot-internal-token': resolveBotInternalToken(env),
            };
            if (body !== undefined) {
                headers['Content-Type'] = 'application/json';
            }

            const startedAt = Date.now();
            let response;
            try {
                response = await fetchImpl(`${baseUrl}${routePath}`, {
                    method,
                    headers,
                    body: body !== undefined ? JSON.stringify(body) : undefined,
                    signal: AbortSignal.timeout(effectiveTimeoutMs),
                });
            } catch (err) {
                const elapsedMs = Date.now() - startedAt;
                if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
                    if (!isTestEnv) {
                        console.error(
                            `[BotClient] Timeout (${elapsedMs}ms / limite ${effectiveTimeoutMs}ms) em ${method} ${routePath}`
                        );
                    }
                    throw new BaseError(
                        'Tempo esgotado aguardando resposta do serviço do Bot do WhatsApp.',
                        504
                    );
                }
                if (!isTestEnv) {
                    console.error(
                        `[BotClient] Falha de conexão em ${method} ${routePath} após ${elapsedMs}ms: ${err?.message || err}`
                    );
                }
                throw new BaseError(
                    'Serviço interno do Bot do WhatsApp indisponível no momento.',
                    503
                );
            }

            const rawText = await response.text();
            let parsed = null;
            if (rawText) {
                try {
                    parsed = JSON.parse(rawText);
                } catch (_) {
                    parsed = null;
                }
            }

            if (!response.ok) {
                const message =
                    (parsed && parsed.msg) ||
                    rawText ||
                    'Falha ao comunicar com o serviço interno do Bot.';
                const status = Number(parsed && parsed.status) || response.status || 502;
                throw new BaseError(message, status);
            }

            return parsed ?? {};
        };

        return {
            isRemote: true,
            getHealth: () => requestBot('GET', '/internal/health'),
            dispatchOrderForDelivery: (orderId, dispatchData = {}) =>
                requestBot(
                    'POST',
                    `/internal/dispatch/${encodeURIComponent(orderId)}`,
                    dispatchData
                ),
            dispatchLastCustomerOrder: (phoneOrOptions = {}, extraOptions = {}) => {
                const payload =
                    typeof phoneOrOptions === 'string'
                        ? { ...extraOptions, phone: phoneOrOptions }
                        : { ...(phoneOrOptions || {}), ...extraOptions };
                return requestBot('POST', '/internal/dispatch-last', payload);
            },
            sendCustomerOrder: (orderId, appOrderData = {}) =>
                requestBot(
                    'POST',
                    `/internal/send-order/${encodeURIComponent(orderId)}`,
                    appOrderData
                ),
            sendRandomCustomerOrder: (phone, appOrderData = {}) =>
                requestBot('POST', '/internal/send-random', { ...appOrderData, phone }),
            sendTextMessage: (phone, text) =>
                requestBot('POST', '/internal/send-text', { phone, text }),
            disconnect: async () => {},
        };
    }

    // Modo local em processo único: mantém compatibilidade com dublês em tests/ e scripts locais
    const getLocalWhatsapp = () => require('./whatsappWeb.js');
    const waitLocalReady = async (whatsapp, overrideMs, defaultMs) => {
        const effectiveMs = overrideMs ?? waitReadyMs ?? defaultMs;
        if (effectiveMs > 0) {
            await whatsapp.waitUntilBotReady(effectiveMs);
        } else if (!whatsapp.bot || !whatsapp.bot.info || !whatsapp.bot.pupPage) {
            throw new BaseError(
                'Cliente do WhatsApp ainda não está pronto para enviar mensagens.',
                503
            );
        }
    };

    return {
        isRemote: false,
        getHealth: async () => {
            const whatsapp = getLocalWhatsapp();
            if (typeof whatsapp.getBotDiagnostics === 'function') {
                return {
                    status: 'ok',
                    ...whatsapp.getBotDiagnostics(),
                };
            }
            const pageClosed =
                whatsapp.bot &&
                whatsapp.bot.pupPage &&
                typeof whatsapp.bot.pupPage.isClosed === 'function'
                    ? Boolean(whatsapp.bot.pupPage.isClosed())
                    : false;
            return {
                status: 'ok',
                botReady: Boolean(whatsapp.bot && whatsapp.bot.info && whatsapp.bot.pupPage && !pageClosed),
                authenticated: Boolean(whatsapp.bot && whatsapp.bot.info),
                qrPending:
                    typeof whatsapp.isWaitingQr === 'function'
                        ? Boolean(whatsapp.isWaitingQr())
                        : false,
            };
        },
        dispatchOrderForDelivery: async (orderId, dispatchData = {}) => {
            const whatsapp = getLocalWhatsapp();
            await waitLocalReady(whatsapp, dispatchData.waitReadyMs, 15000);
            return whatsapp.dispatchOrderForDelivery(orderId, dispatchData);
        },
        dispatchLastCustomerOrder: async (phoneOrOptions = {}, extraOptions = {}) => {
            const whatsapp = getLocalWhatsapp();
            const overrideMs =
                typeof phoneOrOptions === 'object' && phoneOrOptions !== null
                    ? phoneOrOptions.waitReadyMs
                    : extraOptions.waitReadyMs;
            await waitLocalReady(whatsapp, overrideMs, 15000);
            return whatsapp.dispatchLastCustomerOrder(phoneOrOptions, extraOptions);
        },
        sendCustomerOrder: async (orderId, appOrderData = {}) => {
            const whatsapp = getLocalWhatsapp();
            await waitLocalReady(whatsapp, appOrderData.waitReadyMs, 60000);
            return whatsapp.sendCustomerOrder(orderId, appOrderData);
        },
        sendRandomCustomerOrder: async (phone, appOrderData = {}) => {
            const whatsapp = getLocalWhatsapp();
            await waitLocalReady(whatsapp, appOrderData.waitReadyMs, 60000);
            return whatsapp.sendRandomCustomerOrder(phone, appOrderData);
        },
        sendTextMessage: async (phone, text) => {
            const whatsapp = getLocalWhatsapp();
            await waitLocalReady(whatsapp, undefined, 15000);
            return whatsapp.sendTextMessage(phone, text);
        },
        disconnect: async () => {
            const whatsapp = getLocalWhatsapp();
            if (typeof whatsapp.disconnectBot === 'function') {
                await whatsapp.disconnectBot();
            }
        },
    };
}

module.exports = { createBotClient };
