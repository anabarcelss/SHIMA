const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');
const qrcode = require('qrcode-terminal');
const { Client, LocalAuth } = require('whatsapp-web.js');
const OrderServices = require('../services/OrderServices.js');
const {
    cleanStaleChromiumLocks,
    cleanVolatileChromiumCaches,
} = require('./botInternalAuth.js');
const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');

const orderServices = new OrderServices();

const BOT_SIGNATURE_PREFIX = '🍣 *Shimã Sushi';
const isTestRunner =
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.NODE_TEST_CONTEXT) ||
    process.execArgv.includes('--test');

const DISCONNECTED_WA_STATES = new Set([
    'CONFLICT',
    'UNPAIRED',
    'UNPAIRED_IDLE',
    'UNLAUNCHED',
    'PROXYBLOCK',
    'SMB_TOS_BLOCK',
    'TOS_BLOCK',
]);

function parsePositiveIntEnv(name, fallback) {
    const raw = process.env[name];
    if (raw === undefined || raw === null || String(raw).trim() === '') {
        return fallback;
    }
    const parsed = Number.parseInt(String(raw), 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

let isBotReady = false;
let isQrPending = false;
let isAttachedBrowser = false;
let isShuttingDown = false;
let isRecovering = false;
let consecutiveTimeouts = 0;
let watchdogMissedChecks = 0;
let lastLoadingScreenAt = 0;
let initPromise = null;
let reconnectTimer = null;
let watchdogTimer = null;
let lastState = 'INITIALIZING';
let lastError = null;
let readyAt = null;

// Fila serializada FIFO para evitar chamadas concorrentes no Chromium single-threaded
let operationQueue = Promise.resolve();
let activeOperations = 0;
let queuedOperations = 0;

// Cache em memória com TTL para lookup de número (getNumberId), limpo ao desconectar
const chatIdCache = new Map();
const MAX_CHATID_CACHE_ENTRIES = 500;

// Deduplicação em memória contra disparos duplicados do mesmo pedido/conteúdo no bot
const inFlightOrderSends = new Map();
const recentOrderSends = new Map();
const recentMessageContentSends = new Map();
const recentPixReplySends = new Map();
const MAX_DEDUP_CACHE_ENTRIES = 1000;

const PIX_CONFIRMATION_HEADER = 'Segue PIX para confirmação do pedido:';
const PIX_CONFIRMATION_REPLY =
    'Segue PIX para confirmação do pedido:\n\n (27) 99863-0737 - Agnaldo Moura dos Santos\n\nApós o pagamento, envie o comprovante. 😊🍣';

function clearChatIdCache() {
    chatIdCache.clear();
}

function clearWhatsAppDedupCache() {
    inFlightOrderSends.clear();
    recentOrderSends.clear();
    recentMessageContentSends.clear();
    recentPixReplySends.clear();
}

function resolveDedupWindowMs() {
    return parsePositiveIntEnv('WHATSAPP_DEDUP_WINDOW_MS', 120000);
}

function resolveTimeoutDedupWindowMs() {
    return parsePositiveIntEnv('WHATSAPP_TIMEOUT_DEDUP_MS', 60000);
}

function pruneExpiredCacheEntries(cacheMap, maxSize = MAX_DEDUP_CACHE_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of cacheMap.entries()) {
        if (!v || v.expiresAt <= now) {
            cacheMap.delete(k);
        }
    }
    while (cacheMap.size >= maxSize) {
        const oldestKey = cacheMap.keys().next().value;
        if (oldestKey === undefined) break;
        cacheMap.delete(oldestKey);
    }
}

function computeMessageContentKey(chatId, messageText) {
    return crypto
        .createHash('sha256')
        .update(`${String(chatId || '')}|${String(messageText || '')}`)
        .digest('hex');
}

function resolveChatIdCacheTtlMs() {
    const raw = process.env.WHATSAPP_CHATID_CACHE_TTL_MS;
    if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
        const parsed = Number.parseInt(String(raw), 10);
        return Number.isInteger(parsed) && parsed >= 0 ? parsed : 600000;
    }
    // Em produção/dev usa 10 min por padrão; em suítes legadas sem flag explícita mantém 0 para não interferir em mocks dinâmicos
    return isTestRunner ? 0 : 600000;
}

function isSyncInProgress(now = Date.now()) {
    const syncGraceMs = parsePositiveIntEnv('WHATSAPP_SYNC_GRACE_MS', 45000);
    return Boolean(lastLoadingScreenAt > 0 && now - lastLoadingScreenAt < syncGraceMs);
}

// Serializa operações que tocam o Puppeteer/WhatsApp Web em ordem FIFO isolando falhas entre itens
function enqueueWhatsAppOperation(taskFn) {
    queuedOperations += 1;
    const execute = async () => {
        activeOperations += 1;
        try {
            return await taskFn();
        } finally {
            activeOperations -= 1;
            queuedOperations -= 1;
        }
    };

    const resultPromise = operationQueue.then(execute, execute);
    // Garante que uma falha em um item nunca trave os itens seguintes da fila
    operationQueue = resultPromise.catch(() => {});
    return resultPromise;
}

// Usa o Chrome/Chromium do sistema quando disponível ou delega para o Chromium do Puppeteer
const chromeExecutablePath =
    process.env.CHROME_EXECUTABLE_PATH ||
    ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((candidate) =>
        fs.existsSync(candidate)
    );

// Armazena sessão e cache na raiz do projeto (fora de src/ e ignorados pelo git)
const authDataPath = path.resolve(__dirname, '../../.wwebjs_auth');
const webCachePath = path.resolve(__dirname, '../../.wwebjs_cache');

const bot = new Client({
    authStrategy: new LocalAuth({
        clientId: 'shima',
        dataPath: authDataPath,
    }),
    webVersionCache: {
        type: 'local',
        path: webCachePath,
    },
    // Evita expor HeadlessChrome no modo headless e substitui o Chrome/101 defasado padrão
    userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
    puppeteer: {
        headless: true,
        executablePath: chromeExecutablePath,
        protocolTimeout: parsePositiveIntEnv('PUPPETEER_PROTOCOL_TIMEOUT_MS', 120000),
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--disable-software-rasterizer',
            '--disable-extensions',
            '--disable-background-timer-throttling',
            '--disable-renderer-backgrounding',
            '--disable-backgrounding-occluded-windows',
            '--disable-ipc-flooding-protection',
            '--disk-cache-size=52428800',
            '--media-cache-size=16777216',
            '--disable-component-update',
            '--disable-site-isolation-trials',
            '--js-flags=--max-old-space-size=512',
            '--no-first-run',
        ],
    },
});

function clearReconnectTimer() {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
}

function stopSessionWatchdog() {
    if (watchdogTimer) {
        clearInterval(watchdogTimer);
        watchdogTimer = null;
    }
}

function isPupPageAlive() {
    if (!bot || !bot.pupPage) return false;
    if (typeof bot.pupPage.isClosed === 'function') {
        try {
            if (bot.pupPage.isClosed()) return false;
        } catch (_) {
            return false;
        }
    }
    return true;
}

// Reinicia o Chromium congelado (ex.: Runtime.callFunctionOn timed out) preservando a sessão LocalAuth
function recoverFrozenBrowser(reason) {
    if (isTestRunner || isShuttingDown || isAttachedBrowser || isRecovering) {
        return;
    }
    isRecovering = true;
    isBotReady = false;
    isQrPending = false;
    consecutiveTimeouts = 0;
    watchdogMissedChecks = 0;
    lastLoadingScreenAt = 0;
    lastState = 'RECOVERING';
    lastError = String(reason || 'Chromium sem resposta');
    clearReconnectTimer();
    clearChatIdCache();

    console.warn(`[WhatsApp] Navegador congelado detectado (${lastError}). Reiniciando Chromium...`);

    initPromise = (async () => {
        const browserProc =
            bot && bot.pupBrowser && typeof bot.pupBrowser.process === 'function'
                ? bot.pupBrowser.process()
                : null;
        try {
            bot.info = null;
            await withOperationTimeout(
                bot.destroy(),
                5000,
                'Timeout ao encerrar instância travada do Chromium.',
                503
            ).catch(() => {});
        } catch (_) {
            // Ignora erro de encerramento do processo congelado
        }

        // Garante que nenhum processo Chromium zumbi permaneça segurando o perfil e RAM
        if (browserProc && !browserProc.killed && browserProc.exitCode === null) {
            try {
                browserProc.kill('SIGKILL');
            } catch (_) {
                // Ignora caso o processo já tenha saído
            }
            await new Promise((r) => setTimeout(r, 500));
        }

        try {
            cleanStaleChromiumLocks(authDataPath);
            cleanVolatileChromiumCaches(authDataPath);
        } catch (_) {
            // Ignora erro de limpeza de locks/caches
        }

        await bot.initialize();
    })()
        .catch((err) => {
            lastError = String((err && err.message) || err || 'Erro ao recuperar navegador WhatsApp');
            console.error('[WhatsApp] Falha na recuperação automática do Chromium:', err);
            scheduleReconnect('RECOVERY_RETRY');
        })
        .finally(() => {
            isRecovering = false;
        });
}

// Executa uma rodada segura do watchdog sem competir com envios ativos ou sincronização offline do WhatsApp Web
async function runWatchdogCheck() {
    if (isShuttingDown || isRecovering || isQrPending || !bot || !bot.info) {
        watchdogMissedChecks = 0;
        return { skipped: true, reason: 'inactive' };
    }
    if (activeOperations > 0 || queuedOperations > 0) {
        watchdogMissedChecks = 0;
        return { skipped: true, reason: 'queue_busy' };
    }
    if (isSyncInProgress()) {
        watchdogMissedChecks = 0;
        return { skipped: true, reason: 'sync_in_progress' };
    }
    if (!isPupPageAlive()) {
        watchdogMissedChecks = 0;
        recoverFrozenBrowser('Página do Chromium fechada inesperadamente');
        return { skipped: false, ok: false, recovered: true, reason: 'page_closed' };
    }
    if (
        bot.pupBrowser &&
        typeof bot.pupBrowser.isConnected === 'function' &&
        !bot.pupBrowser.isConnected()
    ) {
        watchdogMissedChecks = 0;
        recoverFrozenBrowser('Processo do Chromium desconectado');
        return { skipped: false, ok: false, recovered: true, reason: 'browser_disconnected' };
    }
    if (typeof bot.getState !== 'function') {
        return { skipped: true, reason: 'no_get_state' };
    }

    const watchdogTimeoutMs = parsePositiveIntEnv('WHATSAPP_WATCHDOG_TIMEOUT_MS', 15000);
    const maxFailures = parsePositiveIntEnv('WHATSAPP_WATCHDOG_MAX_FAILURES', 3);
    const autoRestartOnTimeout =
        String(process.env.WHATSAPP_WATCHDOG_AUTO_RESTART || '').trim().toLowerCase() === 'true';

    try {
        const state = await withOperationTimeout(
            bot.getState(),
            watchdogTimeoutMs,
            'Watchdog timeout em bot.getState()',
            503
        );
        watchdogMissedChecks = 0;
        lastState = String(state || 'UNKNOWN');
        if (lastState === 'CONNECTED') {
            isBotReady = true;
        }
        return { skipped: false, ok: true, state: lastState };
    } catch (err) {
        const errMsg = String((err && err.message) || err || 'Watchdog falhou');
        const fatalCrash = isFatalBrowserError(err);
        watchdogMissedChecks += 1;
        if (fatalCrash || (autoRestartOnTimeout && watchdogMissedChecks >= maxFailures)) {
            if (!isTestRunner) {
                console.warn(
                    `[WhatsApp] Watchdog falhou (${watchdogMissedChecks}/${maxFailures}): ${errMsg}`
                );
            }
            watchdogMissedChecks = 0;
            recoverFrozenBrowser(errMsg);
            return { skipped: false, ok: false, recovered: true, error: errMsg };
        }
        if (!isTestRunner) {
            console.warn(
                `[WhatsApp] Watchdog: bot.getState() demorou >${watchdogTimeoutMs}ms (aba viva; mantendo sessão sem reiniciar)`
            );
        }
        return {
            skipped: false,
            ok: false,
            recovered: false,
            missedChecks: watchdogMissedChecks,
            error: errMsg,
        };
    }
}

function startSessionWatchdog() {
    if (isTestRunner || isShuttingDown || isAttachedBrowser || watchdogTimer) {
        return;
    }
    const intervalMs = parsePositiveIntEnv('WHATSAPP_WATCHDOG_INTERVAL_MS', 60000);
    watchdogTimer = setInterval(() => {
        runWatchdogCheck().catch(() => {});
    }, intervalMs);
    if (typeof watchdogTimer.unref === 'function') {
        watchdogTimer.unref();
    }
}

function scheduleReconnect(reason) {
    if (isTestRunner || isShuttingDown || isAttachedBrowser || reconnectTimer || isRecovering) {
        return;
    }
    const delayMs = parsePositiveIntEnv('WHATSAPP_RECONNECT_DELAY_MS', 5000);
    console.warn(`[WhatsApp] Agendando reconexão automática em ${delayMs}ms (motivo: ${reason})...`);
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (isShuttingDown || isBotReady || isRecovering) return;
        console.log('[WhatsApp] Tentando reinicializar cliente após desconexão...');
        try {
            cleanStaleChromiumLocks(authDataPath);
        } catch (_) {
            // Ignora erro de limpeza de locks
        }
        initPromise = bot.initialize().catch((err) => {
            lastError = String((err && err.message) || err || 'Erro ao reinicializar WhatsApp');
            console.error('[WhatsApp] Falha ao reinicializar cliente:', err);
            scheduleReconnect('INIT_RETRY');
        });
    }, delayMs);
    if (typeof reconnectTimer.unref === 'function') {
        reconnectTimer.unref();
    }
}

console.log('Iniciando cliente do WhatsApp...');

bot.on('loading_screen', (percent, message) => {
    lastLoadingScreenAt = Date.now();
    if (!isTestRunner) {
        console.log(`Carregando WhatsApp Web: ${percent}% - ${message}`);
    }
});

bot.on('qr', (qr) => {
    isQrPending = true;
    isBotReady = false;
    consecutiveTimeouts = 0;
    lastLoadingScreenAt = 0;
    lastState = 'QR_PENDING';
    clearChatIdCache();
    console.log('Escaneie este QR Code com o WhatsApp no celular:');
    qrcode.generate(qr, { small: true });
});

bot.on('authenticated', () => {
    isQrPending = false;
    lastState = 'AUTHENTICATED';
    lastError = null;
    startSessionWatchdog();
    console.log('Cliente do WhatsApp autenticado.');
});

bot.on('ready', () => {
    isQrPending = false;
    isBotReady = true;
    consecutiveTimeouts = 0;
    watchdogMissedChecks = 0;
    lastState = 'CONNECTED';
    lastError = null;
    readyAt = new Date().toISOString();
    clearReconnectTimer();
    startSessionWatchdog();
    console.log('Cliente do WhatsApp está pronto!');
});

bot.on('change_state', (state) => {
    const normalizedState = String(state || 'UNKNOWN');
    lastState = normalizedState;
    if (!isTestRunner) {
        console.log(`[WhatsApp] Estado da sessão alterado: ${normalizedState}`);
    }
    if (normalizedState === 'CONNECTED' && bot.info && isPupPageAlive()) {
        isBotReady = true;
        isQrPending = false;
        lastError = null;
    } else if (DISCONNECTED_WA_STATES.has(normalizedState)) {
        isBotReady = false;
        lastError = `Sessão em estado ${normalizedState}`;
    }
});

bot.on('auth_failure', (error) => {
    isBotReady = false;
    isQrPending = false;
    lastLoadingScreenAt = 0;
    lastState = 'AUTH_FAILURE';
    lastError = String(error || 'Falha na autenticação');
    clearChatIdCache();
    console.error('Falha na autenticação do WhatsApp:', error);
});

bot.on('disconnected', (reason) => {
    isQrPending = false;
    isBotReady = false;
    lastLoadingScreenAt = 0;
    lastState = String(reason || 'DISCONNECTED');
    lastError = `Desconectado: ${lastState}`;
    clearChatIdCache();
    console.error('Cliente do WhatsApp desconectado:', reason);
    if (!isTestRunner) {
        bot.info = null;
        scheduleReconnect(lastState);
    }
});

const TEST_REPLY = '🍣 Olá! Bot do Shimã Sushi online e funcionando!';
const ORDER_HEADER = '🍣 *Shimã Sushi — Confirmação de Pedido*';
const DISPATCH_HEADER = '🛵 *Shimã Sushi — Pedido Saiu para Entrega!*';
const DISPATCH_PICKUP_HEADER = '🛍️ *Shimã Sushi — Pedido Pronto para Retirada!*';
const DISPATCH_DINE_IN_HEADER = '🍽️ *Shimã Sushi — Pedido Pronto!*';

// Formata valor numérico para moeda brasileira (R$ 0,00)
const { buildCustomizationDiffLines } = require('./customizationRules.js');

function formatCurrency(value) {
    const numeric = Number(value);
    const safeValue = Number.isFinite(numeric) ? numeric : 0;
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
    })
        .format(safeValue)
        .replace(/\u00a0/g, ' ');
}

// Formata data/hora do pedido no fuso de Brasília
function formatOrderDate(dateValue) {
    const parsedDate = dateValue ? new Date(dateValue) : new Date();
    const validDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
    return validDate
        .toLocaleString('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        })
        .replace(',', ' às');
}

// Normaliza dígitos brasileiros removendo prefixos 0055/055/550 e DDI +55 sem cortar o DDD 55
function normalizeNationalPhoneDigits(rawPhone) {
    let digits = String(rawPhone || '').replace(/\D/g, '');
    if (digits.length > 11 && digits.startsWith('0')) {
        digits = digits.replace(/^0+/, '');
    }
    if ((digits.length === 13 || digits.length === 14) && digits.startsWith('550')) {
        digits = digits.slice(3);
    } else if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        digits = digits.slice(2);
    }
    if (digits.length > 10 && digits.startsWith('0')) {
        digits = digits.replace(/^0+/, '');
    }
    return digits;
}

// Formata número de telefone brasileiro para exibição legível
function formatPhoneDisplay(rawPhone) {
    if (!rawPhone) return 'Não informado';
    const clean = String(rawPhone).split('@')[0];
    const digits = normalizeNationalPhoneDigits(clean);
    if (digits.length === 11) {
        return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
    }
    if (digits.length === 10) {
        return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    }
    return clean || 'Não informado';
}

// Executa operação assíncrona do Puppeteer/WhatsApp com timeout explícito (evita travamentos indefinidos)
async function withOperationTimeout(operationPromise, timeoutMs, message, statusCode = 504) {
    let timer = null;
    try {
        return await Promise.race([
            Promise.resolve(operationPromise),
            new Promise((_, reject) => {
                timer = setTimeout(() => {
                    reject(new BaseError(message, statusCode));
                }, timeoutMs);
            }),
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

function isFatalBrowserError(err) {
    const msg = String((err && err.message) || err || '');
    return /target closed|session closed|execution context was destroyed|detached frame|browser has disconnected|runtime\.callfunctionon/i.test(
        msg
    );
}

function isPuppeteerSessionError(err) {
    const msg = String((err && err.message) || err || '');
    return /target closed|session closed|execution context was destroyed|detached frame|protocol error|protocoltimeout|runtime\.callfunctionon|browser has disconnected|timed out/i.test(
        msg
    );
}

// Valida se o cliente e a aba do Chromium realmente estão conectados antes de consultar/enviar
async function ensureBotSessionReady() {
    if (!bot || !bot.info || !isPupPageAlive()) {
        throw new BaseError(
            'Cliente do WhatsApp ainda não está pronto para enviar mensagens.',
            503
        );
    }

    // Evita chamar bot.getState() (pupPage.evaluate extra) a cada envio quando a sessão já está pronta e conectada
    if (isBotReady && lastState === 'CONNECTED') {
        return;
    }

    if (typeof bot.getState === 'function') {
        const stateTimeoutMs = parsePositiveIntEnv('WHATSAPP_STATE_TIMEOUT_MS', 10000);
        let state;
        try {
            state = await withOperationTimeout(
                bot.getState(),
                stateTimeoutMs,
                'Sessão do WhatsApp não respondeu à verificação de estado.',
                503
            );
        } catch (err) {
            isBotReady = false;
            lastError = String((err && err.message) || err || 'Falha ao consultar estado do WhatsApp');
            if (!isTestRunner) {
                console.error('[WhatsApp] Falha na verificação de estado da sessão:', lastError);
            }
            if (isFatalBrowserError(err)) {
                recoverFrozenBrowser(`Falha fatal em getState: ${lastError}`);
            } else if (!isSyncInProgress()) {
                consecutiveTimeouts += 1;
                if (consecutiveTimeouts >= 2) {
                    recoverFrozenBrowser(`Timeouts consecutivos em getState: ${lastError}`);
                }
            }
            if (err instanceof BaseError) {
                throw err;
            }
            throw new BaseError(
                'Sessão do WhatsApp indisponível ou navegador congelado; reiniciando conexão automaticamente.',
                503
            );
        }

        const normalizedState = state ? String(state) : 'UNKNOWN';
        lastState = normalizedState;
        if (normalizedState !== 'CONNECTED') {
            isBotReady = false;
            lastError = `Sessão não conectada (${normalizedState})`;
            if (!isTestRunner) {
                console.warn(`[WhatsApp] Bloqueando envio: sessão em estado ${normalizedState}`);
            }
            throw new BaseError(
                `Cliente do WhatsApp não está conectado no momento (estado: ${normalizedState}).`,
                503
            );
        }
        isBotReady = true;
        isQrPending = false;
        consecutiveTimeouts = 0;
        lastError = null;
    }
}

function getBotDiagnostics() {
    const pageAlive = isPupPageAlive();
    const authenticated = Boolean(bot && bot.info);
    return {
        botReady: Boolean(authenticated && pageAlive && (isBotReady || lastState === 'CONNECTED')),
        authenticated,
        qrPending: Boolean(isQrPending),
        pageClosed: Boolean(bot && bot.pupPage && !pageAlive),
        waState: lastState,
        syncInProgress: isSyncInProgress(),
        queueLength: queuedOperations,
        activeOperations,
        cacheSize: chatIdCache.size,
        readyAt,
        lastError,
    };
}

function getConnectedOwnJidIfMatching(digits) {
    const ownWid = (bot && bot.info && (bot.info.wid || bot.info.me)) || null;
    if (!ownWid) return null;
    const ownUser = String(ownWid.user || '').replace(/\D/g, '');
    if (ownUser && ownUser === digits) {
        return ownWid._serialized || `${digits}@c.us`;
    }
    return null;
}

// Normaliza o telefone do cliente e valida se existe conta ativa no WhatsApp com cache TTL, timeout e fallback seguro
async function resolveWhatsAppChatId(rawPhone, { lookupTimeoutMs } = {}) {
    const phoneText = String(rawPhone || '').trim();
    if (!phoneText) {
        throw new RequisicaoIncorreta('Telefone do cliente não informado.');
    }
    if (/@(c\.us|lid|g\.us)$/.test(phoneText)) {
        return phoneText;
    }

    let digits = normalizeNationalPhoneDigits(phoneText);
    if (digits.length < 10) {
        throw new RequisicaoIncorreta(`Número de telefone inválido para WhatsApp: ${rawPhone}`);
    }
    if (digits.length === 10 || digits.length === 11) {
        digits = `55${digits}`;
    }

    const cacheTtlMs = resolveChatIdCacheTtlMs();
    if (cacheTtlMs > 0) {
        const cached = chatIdCache.get(digits);
        if (cached && cached.expiresAt > Date.now()) {
            return cached.chatId;
        }
        if (cached) {
            chatIdCache.delete(digits);
        }
    }

    const effectiveLookupTimeoutMs =
        lookupTimeoutMs ?? parsePositiveIntEnv('WHATSAPP_LOOKUP_TIMEOUT_MS', 12000);
    const startedAt = Date.now();
    let numberId;
    try {
        numberId = await withOperationTimeout(
            bot.getNumberId(digits),
            effectiveLookupTimeoutMs,
            'Tempo esgotado ao validar o número no WhatsApp. Tente novamente em instantes.',
            504
        );
    } catch (err) {
        const elapsedMs = Date.now() - startedAt;
        const ownJid = getConnectedOwnJidIfMatching(digits);
        if (err instanceof BaseError && err.status === 504 && ownJid) {
            if (!isTestRunner) {
                console.warn(
                    `[WhatsApp] Timeout em getNumberId após ${elapsedMs}ms; usando JID próprio conectado (${ownJid}).`
                );
            }
            return ownJid;
        }
        lastError = String((err && err.message) || err || 'Erro em getNumberId');
        if (!isTestRunner) {
            console.error(`[WhatsApp] Falha em getNumberId após ${elapsedMs}ms:`, lastError);
        }
        if (err instanceof BaseError && err.status === 504) {
            if (!isSyncInProgress()) {
                consecutiveTimeouts += 1;
                if (consecutiveTimeouts >= 4) {
                    recoverFrozenBrowser(`Timeouts consecutivos em getNumberId (${elapsedMs}ms)`);
                }
            }
            throw err;
        }
        if (err instanceof BaseError) {
            throw err;
        }
        if (isPuppeteerSessionError(err)) {
            isBotReady = false;
            recoverFrozenBrowser(lastError);
            throw new BaseError(
                'Sessão do WhatsApp ficou sem resposta ao validar o número e está sendo reiniciada. Tente novamente em alguns segundos.',
                503
            );
        }
        throw err;
    }

    consecutiveTimeouts = 0;
    if (!numberId) {
        throw new NotFound(`O número ${rawPhone} não possui conta ativa no WhatsApp.`);
    }
    const resolvedChatId =
        typeof numberId === 'string'
            ? numberId
            : numberId._serialized || numberId.$1 || `${digits}@c.us`;

    if (cacheTtlMs > 0) {
        if (chatIdCache.size >= MAX_CHATID_CACHE_ENTRIES) {
            const oldestKey = chatIdCache.keys().next().value;
            if (oldestKey !== undefined) {
                chatIdCache.delete(oldestKey);
            }
        }
        chatIdCache.set(digits, {
            chatId: resolvedChatId,
            expiresAt: Date.now() + cacheTtlMs,
        });
    }

    return resolvedChatId;
}

// Envia mensagem no WhatsApp com timeout explícito, deduplicação por conteúdo e tratamento de falhas Puppeteer
async function sendWhatsAppMessage(chatId, messageText, { sendTimeoutMs, skipDedup = false } = {}) {
    const contentKey = computeMessageContentKey(chatId, messageText);
    if (!skipDedup) {
        const cached = recentMessageContentSends.get(contentKey);
        if (cached && cached.expiresAt > Date.now()) {
            return {
                ...(cached.sentMessage || {}),
                deduplicated: true,
            };
        }
        if (cached) {
            recentMessageContentSends.delete(contentKey);
        }
    }

    const effectiveSendTimeoutMs =
        sendTimeoutMs ?? parsePositiveIntEnv('WHATSAPP_SEND_TIMEOUT_MS', 15000);
    const startedAt = Date.now();
    try {
        const sent = await withOperationTimeout(
            bot.sendMessage(chatId, messageText, { sendSeen: false }),
            effectiveSendTimeoutMs,
            'Tempo esgotado ao enviar mensagem pelo WhatsApp. Tente novamente em instantes.',
            504
        );
        consecutiveTimeouts = 0;
        pruneExpiredCacheEntries(recentMessageContentSends);
        recentMessageContentSends.set(contentKey, {
            expiresAt: Date.now() + resolveDedupWindowMs(),
            sentMessage: sent,
        });
        return sent;
    } catch (err) {
        const elapsedMs = Date.now() - startedAt;
        lastError = String((err && err.message) || err || 'Erro em sendMessage');
        if (!isTestRunner) {
            console.error(`[WhatsApp] Falha em sendMessage após ${elapsedMs}ms:`, lastError);
        }
        if (err && err.status === 504) {
            // Timeout 504 é ambíguo: o WhatsApp Web pode já ter entregue a mensagem; bloqueia retry imediato
            pruneExpiredCacheEntries(recentMessageContentSends);
            recentMessageContentSends.set(contentKey, {
                expiresAt: Date.now() + resolveTimeoutDedupWindowMs(),
                sentMessage: { ambiguousTimeout: true },
            });
            if (!isSyncInProgress()) {
                consecutiveTimeouts += 1;
                if (consecutiveTimeouts >= 4) {
                    recoverFrozenBrowser(`Timeouts consecutivos em sendMessage (${elapsedMs}ms)`);
                }
            }
            throw err;
        }
        if (err instanceof BaseError) {
            throw err;
        }
        if (isPuppeteerSessionError(err)) {
            isBotReady = false;
            recoverFrozenBrowser(lastError);
            throw new BaseError(
                'Sessão do WhatsApp ficou sem resposta durante o envio e está sendo reiniciada. Tente novamente em alguns segundos.',
                503
            );
        }
        throw err;
    }
}

function sanitizeWhatsAppField(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
        .replace(/[\r\n]+/g, ' ')
        .replace(/[*~`]+/g, '')
        .replace(/(?:^|(?<=[\s(\[{"'.,;:!?]))_+|_+(?=$|[\s)\]}"'.,;:!?])/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

// Monta a lista de itens combinando dados detalhados do app e o Menu_item associado ao Order
function formatOrderItems(order, appOrderData = {}) {
    if (Array.isArray(appOrderData.items) && appOrderData.items.length > 0) {
        return appOrderData.items
            .map((item) => {
                if (typeof item === 'string') {
                    return `• ${sanitizeWhatsAppField(item)}`;
                }
                const qty = item.quantity ?? item.qty ?? 1;
                const name = sanitizeWhatsAppField(item.name || item.title || 'Item') || 'Item';
                const unitPrice = item.price ?? item.unitPrice;
                const priceSuffix = unitPrice != null ? ` (${formatCurrency(unitPrice)})` : '';
                return `• ${qty}x ${name}${priceSuffix}`;
            })
            .join('\n');
    }

    if (typeof appOrderData.items === 'string' && appOrderData.items.trim()) {
        return `• ${sanitizeWhatsAppField(appOrderData.items)}`;
    }

    const hasOrderItems = Array.isArray(order.order_items) && order.order_items.length > 0;
    const hasUnitItems = Array.isArray(order.unit_items) && order.unit_items.length > 0;
    const orderAddons =
        Array.isArray(order.order_addons) && order.order_addons.length > 0
            ? order.order_addons
            : [];
    const hasOrderAddons = orderAddons.length > 0;

    if (hasOrderItems || hasUnitItems || hasOrderAddons) {
        const lines = [];
        if (hasOrderItems) {
            for (const item of order.order_items) {
                const menu = item.menuItem || item.Menu_item || {};
                const qty =
                    order.order_items.length === 1 && !hasUnitItems && !hasOrderAddons && appOrderData.quantity !== undefined
                        ? appOrderData.quantity
                        : (item.quantity ?? 1);
                const name = sanitizeWhatsAppField(item.name || menu.name || 'Item') || 'Item';
                const unitPrice = item.unit_price ?? menu.price;
                const priceSuffix = unitPrice != null ? ` (${formatCurrency(unitPrice)})` : '';
                const itemNotes = item.notes ? sanitizeWhatsAppField(item.notes) : '';
                const notesSuffix = itemNotes ? ` — Obs: ${itemNotes}` : '';
                lines.push(`• ${qty}x ${name}${priceSuffix}${notesSuffix}`);
                const diffLines = buildCustomizationDiffLines(item.customizations);
                for (const dl of diffLines) {
                    lines.push(`   ◦ ${sanitizeWhatsAppField(dl)}`);
                }
            }
        }
        if (hasUnitItems) {
            for (const ui of order.unit_items) {
                const qty = ui.quantity ?? 1;
                const name = sanitizeWhatsAppField(ui.name || `Peça #${ui.unit_id || ''}`) || 'Peça';
                const priceSuffix = ui.unit_price != null ? ` (${formatCurrency(ui.unit_price)})` : '';
                lines.push(`• ${qty}x ${name}${priceSuffix}`);
            }
        }
        if (hasOrderAddons) {
            for (const addon of orderAddons) {
                const qty = addon.quantity ?? 1;
                const name = sanitizeWhatsAppField(addon.name || 'Adicional') || 'Adicional';
                const priceSuffix = addon.unit_price != null ? ` (${formatCurrency(addon.unit_price)})` : '';
                lines.push(`• ${qty}x ${name}${priceSuffix}`);
            }
        }
        return lines.join('\n');
    }

    if (order.Menu_item) {
        const unitPrice = Number(order.Menu_item.price);
        const storedFee = Number(order.delivery_fee ?? 0);
        const rawTotal = Number(order.total_amount);
        const total =
            Number.isFinite(storedFee) && storedFee > 0 && rawTotal > storedFee
                ? Number((rawTotal - storedFee).toFixed(2))
                : rawTotal;
        let inferredQty = 1;
        if (unitPrice > 0 && total > 0) {
            const ratio = Math.round(total / unitPrice);
            if (ratio >= 1 && Math.abs(ratio * unitPrice - total) < 0.05) {
                inferredQty = ratio;
            }
        }
        const qty = appOrderData.quantity ?? inferredQty;
        const itemName = sanitizeWhatsAppField(order.Menu_item.name || 'Item') || 'Item';
        const itemPrice =
            order.Menu_item.price != null ? ` (${formatCurrency(order.Menu_item.price)})` : '';
        return `• ${qty}x ${itemName}${itemPrice}`;
    }

    return '• Itens conforme pedido';
}

function buildOrderAddressFallback(addr) {
    if (!addr || typeof addr !== 'object') return '';
    const base = `${addr.rua || ''}, ${addr.numero_casa || ''} - ${addr.bairro || ''}, ${addr.cidade || ''}/${addr.estado || ''} - CEP ${addr.CEP || ''}`.trim();
    const withRef = addr.referencia ? `${base} (${addr.referencia})` : base;
    return addr.name ? `[${addr.name}] ${withRef}` : withRef;
}

function resolveWhatsAppOrderType(order, extraData = {}) {
    const raw = extraData.order_type ?? extraData.orderType ?? (order && order.order_type);
    if (typeof raw === 'string') {
        const norm = raw.trim().toLowerCase();
        if (norm === 'pickup') return 'pickup';
        if (norm === 'dine_in') return 'dine_in';
        if (norm === 'delivery') return 'delivery';
    }
    return 'delivery';
}

// Extrai e normaliza os campos compartilhados entre confirmação e saída para entrega
function extractOrderSummary(order, extraData = {}, defaultEstimatedTime = '50 a 60 minutos') {
    const customer = order.Customer || {};
    const customerName =
        sanitizeWhatsAppField(extraData.customerName || extraData.customer_name || customer.name) ||
        'Cliente';
    const rawPhone =
        extraData.phone ||
        extraData.customerPhone ||
        extraData.customer_phone ||
        customer.phone;
    const formattedPhone = formatPhoneDisplay(rawPhone);

    const resolvedAddressSource =
        extraData.address ||
        order.delivery_address ||
        buildOrderAddressFallback(order.deliveryAddressRecord) ||
        customer.address;
    const baseAddress = sanitizeWhatsAppField(resolvedAddressSource) || 'Não informado';
    const addressNumber = extraData.addressNumber ?? extraData.numero;
    const numberText = addressNumber != null ? sanitizeWhatsAppField(addressNumber) : '';
    const fullAddress =
        numberText && !baseAddress.includes(numberText)
            ? `${baseAddress}, Nº ${numberText}`
            : baseAddress;

    const itemsText = formatOrderItems(order, extraData);

    const rawEstimated = extraData.estimatedTime ?? extraData.estimated_time;
    let estimatedTime = defaultEstimatedTime;
    if (typeof rawEstimated === 'number' && Number.isFinite(rawEstimated)) {
        estimatedTime = `${rawEstimated} minutos`;
    } else if (typeof rawEstimated === 'string' && rawEstimated.trim()) {
        estimatedTime = sanitizeWhatsAppField(rawEstimated) || defaultEstimatedTime;
    }

    const storedDeliveryFee = Number(order.delivery_fee ?? 0);
    const validStoredFee =
        Number.isFinite(storedDeliveryFee) && storedDeliveryFee > 0 ? storedDeliveryFee : 0;

    const deliveryFeeToBeArranged = Boolean(
        extraData.deliveryFeeToBeArranged ??
            extraData.delivery_fee_to_be_arranged ??
            (order.delivery_fee_to_be_arranged && validStoredFee === 0)
    );

    const hasExtraFee =
        extraData.deliveryFee !== undefined || extraData.delivery_fee !== undefined;
    const rawDeliveryFee = hasExtraFee
        ? Number(extraData.deliveryFee ?? extraData.delivery_fee ?? 0)
        : validStoredFee;
    const deliveryFee =
        deliveryFeeToBeArranged || !Number.isFinite(rawDeliveryFee) ? 0 : rawDeliveryFee;

    const rawDiscount = extraData.discount_amount ?? extraData.discountAmount ?? order.discount_amount ?? 0;
    const parsedDiscount = Number(rawDiscount);
    const discountAmount =
        Number.isFinite(parsedDiscount) && parsedDiscount > 0
            ? Number(parsedDiscount.toFixed(2))
            : 0;

    const orderTotalAmount = Number(order.total_amount ?? 0);
    const baseOrderItemsPrice = Number.isFinite(orderTotalAmount)
        ? Math.max(0, Number((orderTotalAmount - validStoredFee + discountAmount).toFixed(2)))
        : 0;

    const rawItemsPrice =
        extraData.subtotal != null || extraData.price != null
            ? Number(extraData.subtotal ?? extraData.price)
            : baseOrderItemsPrice;
    const itemsPrice = Number.isFinite(rawItemsPrice) ? rawItemsPrice : 0;

    const rawTotal =
        extraData.totalWithDelivery != null
            ? Number(extraData.totalWithDelivery)
            : Math.max(0, Number((itemsPrice + deliveryFee - discountAmount).toFixed(2)));
    const totalAmount = Number.isFinite(rawTotal)
        ? rawTotal
        : Math.max(0, Number((itemsPrice + deliveryFee - discountAmount).toFixed(2)));

    const rawPaymentMethod =
        extraData.payment_method ?? extraData.paymentMethod ?? order.payment_method;
    const paymentMethod =
        typeof rawPaymentMethod === 'string' && rawPaymentMethod.trim()
            ? sanitizeWhatsAppField(rawPaymentMethod)
            : null;
    const orderStatus =
        sanitizeWhatsAppField(extraData.status || order.status || 'Confirmado') || 'Confirmado';
    const hasUnitItems = Array.isArray(order.unit_items) && order.unit_items.length > 0;
    const hasOrderAddons = Array.isArray(order.order_addons) && order.order_addons.length > 0;
    const rawNotes = extraData.notes ?? order.notes ?? '';
    const cleanedNotes = stripRedundantUnitItemsFromNotes(rawNotes, hasUnitItems, hasOrderAddons);
    const notes = sanitizeWhatsAppField(cleanedNotes);
    const isPreorder = Boolean(extraData.is_preorder ?? order.is_preorder);
    const scheduledFor = extraData.scheduled_for ?? extraData.scheduledFor ?? order.scheduled_for ?? null;
    const preorderNote = sanitizeWhatsAppField(
        extraData.preorder_note ?? order.preorder_note ?? ''
    );
    const orderType = resolveWhatsAppOrderType(order, extraData);
    const tableNumber = sanitizeWhatsAppField(
        extraData.table_number ?? extraData.tableNumber ?? order.table_number ?? ''
    );

    return {
        customerName,
        formattedPhone,
        fullAddress,
        itemsText,
        estimatedTime,
        itemsPrice,
        deliveryFee,
        deliveryFeeToBeArranged,
        discountAmount,
        totalAmount,
        paymentMethod,
        orderStatus,
        notes,
        isPreorder,
        scheduledFor,
        preorderNote,
        orderType,
        tableNumber,
    };
}

function stripRedundantUnitItemsFromNotes(notesRaw, hasUnitItems, hasOrderAddons = false) {
    if ((!hasUnitItems && !hasOrderAddons) || typeof notesRaw !== 'string' || !notesRaw.trim()) {
        return notesRaw || '';
    }
    const separador = notesRaw.includes('; ') ? '; ' : ' | ';
    const segmentos = notesRaw
        .split(separador)
        .map((s) => s.trim())
        .filter((s) => {
            if (!s) return false;
            if (hasUnitItems && /^(?:\d+x\s+)?Combo Personalizado\s*\(Peças:\s*.+\)$/i.test(s)) {
                return false;
            }
            if (hasOrderAddons && /^Adicionais\s*:/i.test(s)) {
                return false;
            }
            return true;
        });
    return segmentos.join(separador);
}

function formatDeliveryFeeLine(deliveryFee, deliveryFeeToBeArranged) {
    if (deliveryFeeToBeArranged) {
        return 'A combinar';
    }
    return deliveryFee === 0 ? 'Grátis (R$ 0,00)' : formatCurrency(deliveryFee);
}

/**
 * Monta a mensagem padronizada de confirmação do pedido para envio ao cliente.
 * @param {object} order Registro retornado pelo model Order (com Customer e Menu_item)
 * @param {object} [appOrderData] Dados complementares enviados pelo app (tempo estimado, taxa, etc.)
 * @returns {string}
 */
function formatOrderMessage(order, appOrderData = {}) {
    const {
        customerName,
        formattedPhone,
        fullAddress,
        itemsText,
        estimatedTime,
        itemsPrice,
        deliveryFee,
        deliveryFeeToBeArranged,
        discountAmount,
        totalAmount,
        paymentMethod,
        orderStatus,
        notes,
        isPreorder,
        scheduledFor,
        preorderNote,
        orderType,
        tableNumber,
    } = extractOrderSummary(order, appOrderData, '40 a 50 minutos');
    const orderTime = formatOrderDate(
        appOrderData.orderDate || appOrderData.order_date || order.order_date || order.createdAt
    );
    const paymentLine = paymentMethod ? `\n💳 *Forma de pagamento:* ${paymentMethod}` : '';
    const scheduledForDate = scheduledFor ? new Date(scheduledFor) : null;
    const scheduledForLine =
        isPreorder && scheduledForDate && !Number.isNaN(scheduledForDate.getTime())
            ? `\n📅 *Agendado para:* ${formatOrderDate(scheduledForDate)}`
            : '';
    const preorderLine = isPreorder
        ? `\n🗓️ *Modalidade:* Encomenda${preorderNote ? ` (${preorderNote})` : ''}${scheduledForLine}`
        : '';
    const notesSection = notes ? `\n\n📝 *Observações / Detalhes:*\n${notes}` : '';

    let locationLine = `📍 *Endereço:* ${fullAddress}`;
    let deliveryFeeLine = `🛵 *Taxa de entrega:* ${formatDeliveryFeeLine(deliveryFee, deliveryFeeToBeArranged)}\n`;
    let closingLine = 'Obrigado pela preferência! Em breve seu pedido sairá para entrega. 🥢';

    if (orderType === 'pickup') {
        locationLine = '🛍️ *Modalidade:* Retirada no balcão';
        deliveryFeeLine = '';
        closingLine = 'Obrigado pela preferência! Avisaremos assim que seu pedido estiver pronto para retirada no balcão. 🥢';
    } else if (orderType === 'dine_in') {
        locationLine = `🍽️ *Modalidade:* Consumo local${tableNumber ? ` (Mesa ${tableNumber})` : ''}`;
        deliveryFeeLine = '';
        closingLine = 'Obrigado pela preferência! Em breve seu pedido será servido. 🥢';
    }

    const discountLine = discountAmount > 0 ? `🏷️ *Desconto:* -${formatCurrency(discountAmount)}\n` : '';

    return [
        ORDER_HEADER,
        '',
        `📋 *Número do pedido:* #${order.id}`,
        `📌 *Status:* ${orderStatus}${preorderLine}`,
        `👤 *Cliente:* ${customerName}`,
        `📞 *Número do cliente:* ${formattedPhone}`,
        locationLine,
        '',
        '🍱 *Itens do pedido:*',
        itemsText + notesSection,
        '',
        `🕒 *Hora do pedido:* ${orderTime}`,
        `⏱️ *Tempo estimado:* ${estimatedTime}`,
        '',
        `💰 *Preço:* ${formatCurrency(itemsPrice)}`,
        `${deliveryFeeLine}${discountLine}🧾 *Total:* ${formatCurrency(totalAmount)}${paymentLine}`,
        '',
        closingLine,
    ].join('\n');
}

/**
 * Monta a mensagem padronizada de saída para entrega quando o admin libera o pedido.
 * @param {object} order Registro retornado pelo model Order (com Customer e Menu_item)
 * @param {object} [dispatchData] Dados complementares da liberação (entregador, previsão, etc.)
 * @returns {string}
 */
function formatDispatchMessage(order, dispatchData = {}) {
    const {
        customerName,
        formattedPhone,
        fullAddress,
        itemsText,
        estimatedTime: estimatedArrival,
        itemsPrice,
        deliveryFee,
        deliveryFeeToBeArranged,
        discountAmount,
        totalAmount,
        paymentMethod,
        notes,
        orderType,
        tableNumber,
    } = extractOrderSummary(order, dispatchData, '20 a 30 minutos');
    const dispatchTime = formatOrderDate(dispatchData.dispatchedAt || new Date());
    const courierName = sanitizeWhatsAppField(
        dispatchData.courierName || dispatchData.delivererName || ''
    );
    const courierLine = orderType === 'delivery' && courierName ? `\n🏍️ *Entregador:* ${courierName}` : '';
    const paymentLine = paymentMethod ? `\n💳 *Forma de pagamento:* ${paymentMethod}` : '';
    const discountLine = discountAmount > 0 ? `🏷️ *Desconto:* -${formatCurrency(discountAmount)}\n` : '';
    const notesSection = notes ? `\n\n📝 *Observações / Detalhes:*\n${notes}` : '';

    if (orderType === 'pickup') {
        return [
            DISPATCH_PICKUP_HEADER,
            '',
            `Olá, *${customerName}*! Seu pedido está pronto para retirada no balcão! 🍣`,
            '',
            `📋 *Número do pedido:* #${order.id}`,
            `📌 *Status:* ${order.status || 'Pronto para retirada'}`,
            '🛍️ *Modalidade:* Retirada no balcão',
            `📞 *Número do cliente:* ${formattedPhone}`,
            '',
            '🍱 *Itens prontos:*',
            itemsText + notesSection,
            '',
            `🕒 *Liberado às:* ${dispatchTime}`,
            '',
            `💰 *Preço:* ${formatCurrency(itemsPrice)}`,
            `${discountLine}🧾 *Total:* ${formatCurrency(totalAmount)}${paymentLine}`,
            '',
            'Pode vir retirar no balcão. Bom apetite! 🥢',
        ].join('\n');
    }

    if (orderType === 'dine_in') {
        return [
            DISPATCH_DINE_IN_HEADER,
            '',
            `Olá, *${customerName}*! Seu pedido está pronto para ser servido! 🍣`,
            '',
            `📋 *Número do pedido:* #${order.id}`,
            `📌 *Status:* ${order.status || 'Pronto'}`,
            `🍽️ *Modalidade:* Consumo local${tableNumber ? ` (Mesa ${tableNumber})` : ''}`,
            `📞 *Número do cliente:* ${formattedPhone}`,
            '',
            '🍱 *Itens prontos:*',
            itemsText + notesSection,
            '',
            `🕒 *Liberado às:* ${dispatchTime}`,
            '',
            `💰 *Preço:* ${formatCurrency(itemsPrice)}`,
            `${discountLine}🧾 *Total:* ${formatCurrency(totalAmount)}${paymentLine}`,
            '',
            'Bom apetite! 🥢',
        ].join('\n');
    }

    return [
        DISPATCH_HEADER,
        '',
        `Olá, *${customerName}*! Seu pedido foi liberado pelo restaurante e já está a caminho! 🍣`,
        '',
        `📋 *Número do pedido:* #${order.id}`,
        `📌 *Status:* ${order.status || 'Saiu para entrega'}${courierLine}`,
        `📍 *Endereço de entrega:* ${fullAddress}`,
        `📞 *Número do cliente:* ${formattedPhone}`,
        '',
        '🍱 *Itens enviados:*',
        itemsText + notesSection,
        '',
        `🕒 *Saída para entrega:* ${dispatchTime}`,
        `⏱️ *Previsão de chegada:* ${estimatedArrival}`,
        '',
        `💰 *Preço:* ${formatCurrency(itemsPrice)}`,
        `🛵 *Taxa de entrega:* ${formatDeliveryFeeLine(deliveryFee, deliveryFeeToBeArranged)}`,
        `${discountLine}🧾 *Total:* ${formatCurrency(totalAmount)}${paymentLine}`,
        '',
        'Fique atento(a) ao interfone ou celular para receber o entregador. Bom apetite! 🥢',
    ].join('\n');
}

/**
 * Busca o pedido e os dados do cliente pelo ID informado e envia a mensagem padronizada no WhatsApp.
 * @param {number|string|object} orderInput ID do pedido ou objeto do pedido contendo id/orderId
 * @param {object} [appOrderData] Dados complementares do pedido vindos do app
 * @returns {Promise<{orderId: number, chatId: string, message: string, sentMessage: object}>}
 */
async function sendCustomerOrder(orderInput, appOrderData = {}) {
    const isObjectInput = typeof orderInput === 'object' && orderInput !== null;
    const mergedAppData = isObjectInput
        ? { ...orderInput, ...appOrderData }
        : { ...appOrderData };
    const orderId = isObjectInput
        ? orderInput.orderId ?? orderInput.order_id ?? orderInput.id
        : orderInput;

    if (orderId === undefined || orderId === null || orderId === '') {
        throw new RequisicaoIncorreta('ID do pedido não informado.');
    }

    const skipDedup = Boolean(mergedAppData.skipDedup || mergedAppData.forceResend);
    const dedupScope = mergedAppData.dedupScope === 'track' ? 'track' : 'confirmation';
    const numericOrderId = Number(orderId);
    const dedupKey =
        Number.isInteger(numericOrderId) && numericOrderId >= 1
            ? `${dedupScope}:${numericOrderId}`
            : null;

    if (!skipDedup && dedupKey) {
        const inFlight = inFlightOrderSends.get(dedupKey);
        if (inFlight) {
            const firstRes = await inFlight;
            return {
                ...firstRes,
                deduplicated: true,
            };
        }
        const recent = recentOrderSends.get(dedupKey);
        if (recent && recent.expiresAt > Date.now()) {
            return {
                ...recent.result,
                deduplicated: true,
            };
        }
        if (recent) {
            recentOrderSends.delete(dedupKey);
        }
    }

    const runSend = async () => {
        const order = await orderServices.getOrderWithDetailsById(orderId);
        if (!order) {
            throw new NotFound(`Pedido #${orderId} não encontrado.`);
        }

        const isProdEnv = String(process.env.APP_ENV || '').trim().toLowerCase() === 'production';
        const rawPhone = isProdEnv
            ? order.Customer?.phone
            : (
                  mergedAppData.phone ||
                  mergedAppData.customerPhone ||
                  mergedAppData.customer_phone ||
                  order.Customer?.phone
              );
        if (!rawPhone) {
            throw new RequisicaoIncorreta(
                'Telefone do cliente não encontrado para envio no WhatsApp.'
            );
        }

        return enqueueWhatsAppOperation(async () => {
            await ensureBotSessionReady();

            const lookupStart = Date.now();
            const chatId = await resolveWhatsAppChatId(rawPhone);
            const lookupMs = Date.now() - lookupStart;

            const messageText = formatOrderMessage(order, mergedAppData);
            const sendStart = Date.now();
            let sentMessage;
            try {
                sentMessage = await sendWhatsAppMessage(chatId, messageText, { skipDedup });
            } catch (err) {
                if (err && err.status === 504 && dedupKey) {
                    pruneExpiredCacheEntries(recentOrderSends);
                    recentOrderSends.set(dedupKey, {
                        expiresAt: Date.now() + resolveTimeoutDedupWindowMs(),
                        result: {
                            orderId: order.id,
                            chatId,
                            message: messageText,
                            sentMessage: null,
                            ambiguousTimeout: true,
                        },
                    });
                }
                throw err;
            }
            const sendMs = Date.now() - sendStart;

            if (!isTestRunner) {
                console.log(
                    `[WhatsApp] Confirmação do pedido #${order.id} enviada (lookup=${lookupMs}ms, send=${sendMs}ms).`
                );
            }

            const result = {
                orderId: order.id,
                chatId,
                message: messageText,
                sentMessage,
            };
            if (dedupKey) {
                pruneExpiredCacheEntries(recentOrderSends);
                recentOrderSends.set(dedupKey, {
                    expiresAt: Date.now() + resolveDedupWindowMs(),
                    result,
                });
            }
            return result;
        });
    };

    if (!skipDedup && dedupKey) {
        const promise = runSend();
        inFlightOrderSends.set(dedupKey, promise);
        try {
            return await promise;
        } finally {
            if (inFlightOrderSends.get(dedupKey) === promise) {
                inFlightOrderSends.delete(dedupKey);
            }
        }
    }

    return runSend();
}

/**
 * Sorteia um ID real existente na tabela orders e envia o pedido correspondente do banco.
 * @param {string} phone Número ou JID de destino no WhatsApp
 * @param {object} [appOrderData] Dados complementares opcionais
 * @returns {Promise<{orderId: number, chatId: string, message: string, sentMessage: object}>}
 */
async function sendRandomCustomerOrder(phone, appOrderData = {}) {
    if (String(process.env.APP_ENV || '').trim().toLowerCase() === 'production') {
        throw new BaseError(
            'Envio aleatório de pedidos de clientes reais é proibido em produção.',
            403
        );
    }
    const orderIds = await orderServices.getAllOrderIds();
    if (!orderIds || orderIds.length === 0) {
        throw new NotFound('Nenhum pedido encontrado na tabela orders.');
    }

    const selectedOrderId = orderIds[crypto.randomInt(0, orderIds.length)];
    return sendCustomerOrder(selectedOrderId, {
        ...appOrderData,
        phone,
        forceResend: true,
    });
}

/**
 * Libera um pedido específico para entrega (atualiza o status para 'Saiu para entrega')
 * e notifica o cliente no WhatsApp.
 * @param {number|string|object} orderInput ID do pedido ou objeto contendo id/orderId
 * @param {object} [dispatchData] Opções de liberação (adminRole, phone, courierName, estimatedTime, forceResend)
 * @returns {Promise<{orderId: number, status: string, chatId: string, message: string, sentMessage: object}>}
 */
async function dispatchOrderForDelivery(orderInput, dispatchData = {}) {
    const isObjectInput = typeof orderInput === 'object' && orderInput !== null;
    const mergedData = isObjectInput
        ? { ...orderInput, ...dispatchData }
        : { ...dispatchData };
    const orderId = isObjectInput
        ? orderInput.orderId ?? orderInput.order_id ?? orderInput.id
        : orderInput;

    if (mergedData.adminRole !== undefined && mergedData.adminRole !== 'admin') {
        throw new BaseError(
            'Acesso negado: apenas administradores podem liberar pedidos para entrega.',
            403
        );
    }

    if (orderId === undefined || orderId === null || orderId === '') {
        throw new RequisicaoIncorreta('ID do pedido não informado.');
    }

    const skipDedup =
        mergedData.skipDedup !== undefined
            ? Boolean(mergedData.skipDedup)
            : Boolean(mergedData.forceResend);
    const numericOrderId = Number(orderId);
    const dedupKey =
        Number.isInteger(numericOrderId) && numericOrderId >= 1
            ? `dispatch:${numericOrderId}`
            : null;

    if (!skipDedup && dedupKey) {
        const inFlight = inFlightOrderSends.get(dedupKey);
        if (inFlight) {
            const firstRes = await inFlight;
            return {
                ...firstRes,
                deduplicated: true,
            };
        }
    }

    const runDispatch = () => enqueueWhatsAppOperation(async () => {
        await ensureBotSessionReady();

        const existingOrder = await orderServices.getOrderWithDetailsById(orderId);
        if (!existingOrder) {
            throw new NotFound(`Pedido #${orderId} não encontrado.`);
        }

        if (existingOrder.status === 'Cancelado') {
            throw new RequisicaoIncorreta(
                `O pedido #${existingOrder.id} está cancelado e não pode ser liberado para entrega.`
            );
        }

        if (
            (existingOrder.status === 'Saiu para entrega' || existingOrder.status === 'Entregue') &&
            !mergedData.forceResend
        ) {
            throw new RequisicaoIncorreta(
                `O pedido #${existingOrder.id} já foi liberado para entrega (status: ${existingOrder.status}).`
            );
        }

        if (!skipDedup && dedupKey) {
            const recent = recentOrderSends.get(dedupKey);
            if (recent && recent.expiresAt > Date.now() && !(recent.result && recent.result.ambiguousTimeout)) {
                return {
                    ...recent.result,
                    deduplicated: true,
                };
            }
            if (recent && recent.expiresAt <= Date.now()) {
                recentOrderSends.delete(dedupKey);
            }
        }

        const isProdEnv = String(process.env.APP_ENV || '').trim().toLowerCase() === 'production';
        const rawPhone = isProdEnv
            ? existingOrder.Customer?.phone
            : (
                  mergedData.phone ||
                  mergedData.customerPhone ||
                  mergedData.customer_phone ||
                  existingOrder.Customer?.phone
              );
        if (!rawPhone) {
            throw new RequisicaoIncorreta(
                'Telefone do cliente não encontrado para envio no WhatsApp.'
            );
        }

        // Valida o número e envia no WhatsApp ANTES de alterar o status no banco (evita travar pedido em caso de erro/timeout)
        const lookupStart = Date.now();
        const chatId = await resolveWhatsAppChatId(rawPhone);
        const lookupMs = Date.now() - lookupStart;

        const targetStatus = existingOrder.status === 'Entregue' ? 'Entregue' : 'Saiu para entrega';
        const plainOrder =
            typeof existingOrder.toJSON === 'function' ? existingOrder.toJSON() : { ...existingOrder };
        const orderForMessage = {
            ...plainOrder,
            Customer: existingOrder.Customer || plainOrder.Customer,
            Menu_item: existingOrder.Menu_item || plainOrder.Menu_item,
            order_items: existingOrder.order_items || plainOrder.order_items,
            unit_items: existingOrder.unit_items || plainOrder.unit_items,
            status: targetStatus,
        };
        const messageText = formatDispatchMessage(orderForMessage, {
            ...mergedData,
            dispatchedAt: mergedData.dispatchedAt || new Date(),
        });

        const sendStart = Date.now();
        const sentMessage = await sendWhatsAppMessage(chatId, messageText, { skipDedup });
        const sendMs = Date.now() - sendStart;

        const dbStart = Date.now();
        const { order } = await orderServices.releaseOrderForDelivery(orderId);
        const dbMs = Date.now() - dbStart;

        if (!isTestRunner) {
            console.log(
                `[WhatsApp] Pedido #${order.id} despachado (lookup=${lookupMs}ms, send=${sendMs}ms, db=${dbMs}ms).`
            );
        }

        const result = {
            orderId: order.id,
            status: order.status,
            chatId,
            message: messageText,
            sentMessage,
        };
        if (dedupKey) {
            pruneExpiredCacheEntries(recentOrderSends);
            recentOrderSends.set(dedupKey, {
                expiresAt: Date.now() + resolveDedupWindowMs(),
                result,
            });
        }
        return result;
    });

    if (!skipDedup && dedupKey) {
        const promise = runDispatch();
        inFlightOrderSends.set(dedupKey, promise);
        try {
            return await promise;
        } finally {
            if (inFlightOrderSends.get(dedupKey) === promise) {
                inFlightOrderSends.delete(dedupKey);
            }
        }
    }

    return runDispatch();
}

/**
 * Busca o último pedido pendente ('Em preparo') aguardando liberação do admin,
 * altera o status para 'Saiu para entrega' e envia o aviso de entrega no WhatsApp.
 * @param {string|object} [phoneOrOptions={}] Número de destino ou objeto de opções da liberação
 * @param {object} [extraOptions={}] Opções extras quando o primeiro argumento for o telefone
 * @returns {Promise<{orderId: number, status: string, chatId: string, message: string, sentMessage: object}>}
 */
async function dispatchLastCustomerOrder(phoneOrOptions = {}, extraOptions = {}) {
    const mergedOptions =
        typeof phoneOrOptions === 'string'
            ? { ...extraOptions, phone: phoneOrOptions }
            : { ...(phoneOrOptions || {}), ...extraOptions };

    if (mergedOptions.adminRole !== undefined && mergedOptions.adminRole !== 'admin') {
        throw new BaseError(
            'Acesso negado: apenas administradores podem liberar pedidos para entrega.',
            403
        );
    }

    const pendingOrderId = await orderServices.getLastPendingOrderId();
    if (!pendingOrderId) {
        throw new NotFound(
            'Não há pedidos pendentes ("Em preparo") aguardando liberação para entrega.'
        );
    }

    return dispatchOrderForDelivery(pendingOrderId, mergedOptions);
}

/**
 * Envia uma mensagem de texto simples para o número informado no WhatsApp.
 * @param {string} phone Número de telefone ou JID de destino
 * @param {string} text Conteúdo textual da mensagem
 * @returns {Promise<{chatId: string, message: string, sentMessage: object}>}
 */
async function sendTextMessage(phone, text) {
    const messageText = String(text || '').trim();
    if (!messageText) {
        throw new RequisicaoIncorreta('O texto da mensagem não pode ser vazio.');
    }
    return enqueueWhatsAppOperation(async () => {
        await ensureBotSessionReady();

        const chatId = await resolveWhatsAppChatId(phone);
        const sentMessage = await sendWhatsAppMessage(chatId, messageText);

        return {
            chatId,
            message: messageText,
            sentMessage,
        };
    });
}

function isPixOrderConfirmationMessage(body) {
    if (typeof body !== 'string' || !body.trim()) return false;
    const normalized = body
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    const hasConfirmIntent =
        normalized.includes('gostaria de confirmar meu pedido') ||
        normalized.includes('confirmar meu pedido');
    const hasPixMarker =
        normalized.includes('pagamento via pix') ||
        normalized.includes('via pix');
    return hasConfirmIntent && hasPixMarker;
}

function extractPixOrderIdFromMessage(body) {
    if (typeof body !== 'string') return null;
    const match = body.match(/pedido\s*#(\d+)/i);
    return match ? match[1] : null;
}

// Processa mensagens de teste e resposta automática com chave Pix após confirmação do cliente
const handleIncomingMessage = async (message) => {
    if (
        !message ||
        message.isStatus ||
        message.from === 'status@broadcast' ||
        message.to === 'status@broadcast'
    ) {
        return;
    }

    const body = (message.body || '').trim();
    // Ignora mensagens vazias e respostas automáticas do próprio bot (evita loop em message_create)
    if (
        !body ||
        body === TEST_REPLY ||
        body.startsWith(PIX_CONFIRMATION_HEADER) ||
        body.startsWith(BOT_SIGNATURE_PREFIX) ||
        body.startsWith(DISPATCH_HEADER) ||
        body.startsWith(DISPATCH_PICKUP_HEADER) ||
        body.startsWith(DISPATCH_DINE_IN_HEADER)
    ) {
        return;
    }

    const normalizedBody = body.toLowerCase();
    if (['!ping', 'ping', '!teste', 'teste'].includes(normalizedBody)) {
        const contact = message.fromMe ? message.to : message.from;
        console.log(
            `Comando de teste recebido (${message.fromMe ? 'enviado por você para' : 'de'} ${contact})`
        );
        try {
            await message.reply(
                TEST_REPLY,
                undefined,
                message.fromMe ? { sendSeen: false } : {}
            );
        } catch (error) {
            console.error('Erro ao enviar mensagem de teste:', error);
        }
        return;
    }

    // Resposta automática com dados do Pix quando o cliente envia a mensagem de confirmação do pedido via Pix
    const contact = String(message.from || '').trim();
    const isGroupChat = contact.endsWith('@g.us');
    if (!message.fromMe && contact && !isGroupChat && isPixOrderConfirmationMessage(body)) {
        const orderRef = extractPixOrderIdFromMessage(body) || 'generic';
        const dedupKey = `${contact}::${orderRef}`;
        const existing = recentPixReplySends.get(dedupKey);
        if (existing && existing.expiresAt > Date.now()) {
            return;
        }

        pruneExpiredCacheEntries(recentPixReplySends);
        recentPixReplySends.set(dedupKey, {
            expiresAt: Date.now() + resolveDedupWindowMs(),
        });

        try {
            await enqueueWhatsAppOperation(() =>
                sendWhatsAppMessage(contact, PIX_CONFIRMATION_REPLY, { skipDedup: true })
            );
        } catch (error) {
            // Libera chave de deduplicação apenas em erro não-504 (504 é ambíguo)
            if (!error || error.status !== 504) {
                recentPixReplySends.delete(dedupKey);
            }
            console.error('Erro ao enviar chave Pix automática no WhatsApp:', error);
        }
    }
};

// Mensagens recebidas de outros contatos (fromMe === false)
bot.on('message', handleIncomingMessage);

// Mensagens enviadas pelo próprio número conectado (ex.: chat consigo mesmo, fromMe === true)
bot.on('message_create', async (message) => {
    if (!message.fromMe) return;
    await handleIncomingMessage(message);
});

// Reutiliza o navegador já ativo via DevToolsActivePort para permitir scripts CLI simultâneos
async function tryAttachExistingBrowser() {
    const portFile = path.join(authDataPath, 'session-shima', 'DevToolsActivePort');
    if (!fs.existsSync(portFile)) return false;

    let browser = null;
    try {
        const [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
        if (!port || !wsPath) return false;

        browser = await puppeteer.connect({
            browserWSEndpoint: `ws://127.0.0.1:${port}${wsPath}`,
            defaultViewport: null,
        });

        let waPage = null;
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline) {
            const pages = await browser.pages();
            waPage = pages.find((page) => page.url().includes('web.whatsapp.com'));
            if (waPage) break;
            await new Promise((resolve) => setTimeout(resolve, 500));
        }

        if (!waPage) {
            browser.disconnect();
            return false;
        }

        await waPage.waitForFunction(() => typeof window.WWebJS !== 'undefined', {
            timeout: 45000,
        });

        bot.pupBrowser = browser;
        bot.pupPage = waPage;
        bot.info = bot.info || { attached: true };
        isAttachedBrowser = true;
        isBotReady = true;
        console.log('Conectado à instância ativa do WhatsApp já em execução.');
        bot.emit('ready');
        return true;
    } catch (_) {
        if (browser) {
            try {
                browser.disconnect();
            } catch (_) {
                // Ignora erro ao desconectar instância inválida
            }
        }
        return false;
    }
}

/**
 * Aguarda até que o cliente do WhatsApp esteja pronto para enviar mensagens.
 * @param {number} [timeoutMs=60000] Tempo máximo de espera em milissegundos
 * @returns {Promise<void>}
 */
async function waitUntilBotReady(timeoutMs = 60000) {
    if (isBotReady && bot.info && isPupPageAlive()) return;

    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            cleanup();
            reject(new BaseError('Tempo esgotado aguardando o WhatsApp ficar pronto.', 504));
        }, timeoutMs);

        const onReady = () => {
            cleanup();
            resolve();
        };
        const onAuthFailure = (err) => {
            cleanup();
            reject(new BaseError(`Falha na autenticação do WhatsApp: ${err}`, 401));
        };
        const cleanup = () => {
            clearTimeout(timer);
            bot.off('ready', onReady);
            bot.off('auth_failure', onAuthFailure);
        };

        bot.once('ready', onReady);
        bot.once('auth_failure', onAuthFailure);

        if (initPromise) {
            initPromise.catch((err) => {
                cleanup();
                reject(err);
            });
        }
    });
}

/**
 * Encerra a conexão do cliente sem derrubar o navegador principal caso esteja anexado.
 * @returns {Promise<void>}
 */
async function disconnectBot() {
    isShuttingDown = true;
    isBotReady = false;
    clearReconnectTimer();
    stopSessionWatchdog();
    clearChatIdCache();
    if (isAttachedBrowser && bot.pupBrowser) {
        bot.pupBrowser.disconnect();
        return;
    }
    await bot.destroy();
}

// Encerra o navegador limpo ao parar o processo para não deixar SingletonLock preso
const gracefulShutdown = async () => {
    try {
        await disconnectBot();
    } catch (_) {
        // Ignora erros caso o navegador já tenha sido fechado
    }
    process.exit(0);
};

process.once('SIGINT', gracefulShutdown);
process.once('SIGTERM', gracefulShutdown);

async function startBot() {
    const attached = await tryAttachExistingBrowser();
    if (!attached) {
        await bot.initialize();
    }
}

initPromise = startBot().catch((error) => {
    lastError = String((error && error.message) || error || 'Erro ao iniciar WhatsApp');
    console.error('Não foi possível iniciar o cliente do WhatsApp:', error);
    throw error;
});

module.exports = {
    bot,
    sendCustomerOrder,
    sendRandomCustomerOrder,
    dispatchOrderForDelivery,
    dispatchLastCustomerOrder,
    sendTextMessage,
    formatOrderMessage,
    formatDispatchMessage,
    sanitizeWhatsAppField,
    waitUntilBotReady,
    ensureBotSessionReady,
    getBotDiagnostics,
    runWatchdogCheck,
    clearChatIdCache,
    clearWhatsAppDedupCache,
    disconnectBot,
    resolveWhatsAppChatId,
    formatPhoneDisplay,
    PIX_CONFIRMATION_REPLY,
    isPixOrderConfirmationMessage,
    handleIncomingMessage,
    isWaitingQr: () => isQrPending,
};
