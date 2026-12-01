require('dotenv/config');
const path = require('path');
const { validateEnv } = require('./cfg/validateEnv.js');
const {
    resolveBotInternalToken,
    resolveBotPort,
    cleanStaleChromiumLocks,
    cleanVolatileChromiumCaches,
} = require('./cfg/botInternalAuth.js');
const { createBotApp } = require('./botApp.js');

validateEnv();
resolveBotInternalToken();
const PORT = resolveBotPort();

// Remove locks órfãos do Chromium antes de subir o whatsapp-web.js (evita conflito de SingletonLock em containers)
if (process.env.BOT_SKIP_LOCK_CLEANUP !== 'true') {
    const authDir = path.resolve(__dirname, '../.wwebjs_auth');
    const removedLocks = cleanStaleChromiumLocks(authDir);
    if (removedLocks.length > 0) {
        console.log(
            `Locks órfãos do Chromium removidos no boot (${removedLocks.length}): ${removedLocks.map((item) => path.basename(item)).join(', ')}`
        );
    }
}

// Remove caches voláteis do Chromium no boot preservando IndexedDB/Local Storage/Cookies (evita pressão de cgroup/page cache)
if (process.env.BOT_SKIP_CACHE_CLEANUP !== 'true') {
    const authDir = path.resolve(__dirname, '../.wwebjs_auth');
    const removedCaches = cleanVolatileChromiumCaches(authDir);
    if (removedCaches.length > 0) {
        console.log(
            `Caches voláteis do Chromium removidos no boot (${removedCaches.length}): ${removedCaches.map((item) => path.relative(authDir, item)).join(', ')}`
        );
    }
}

const whatsapp = require('./cfg/whatsappWeb.js');
const app = createBotApp({ whatsapp });

const server = app.listen(PORT, '0.0.0.0', (err) => {
    if (err) {
        console.error(`[Erro ao iniciar servidor interno do Bot] ${err.message || err}`);
        process.exit(1);
    }
    console.log(`Servidor HTTP interno do Bot rodando na porta ${PORT}`);
});

let shuttingDown = false;
const shutdownServer = async () => {
    if (shuttingDown) return;
    shuttingDown = true;

    await new Promise((resolve) => {
        server.close(() => resolve());
    }).catch(() => {});

    try {
        await whatsapp.disconnectBot();
    } catch (_) {
        // Ignora erro caso o cliente ainda não tenha inicializado completamente
    }

    process.exit(0);
};

process.removeAllListeners('SIGINT');
process.removeAllListeners('SIGTERM');
process.once('SIGINT', shutdownServer);
process.once('SIGTERM', shutdownServer);
