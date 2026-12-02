const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10000;

/**
 * Resolve o tempo máximo de espera (em ms) para o encerramento gracioso.
 */
function resolveShutdownTimeoutMs(explicitTimeoutMs) {
    if (Number.isInteger(explicitTimeoutMs) && explicitTimeoutMs > 0) {
        return explicitTimeoutMs;
    }

    const parsed = Number.parseInt(process.env.SHUTDOWN_TIMEOUT_MS, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
        return parsed;
    }

    return DEFAULT_SHUTDOWN_TIMEOUT_MS;
}

/**
 * Fecha o servidor HTTP aguardando requisições em voo e libera o pool do Sequelize.
 */
function setupGracefulShutdown({
    server,
    app,
    db,
    onBeforeClose,
    timeoutMs,
    logger = console,
    exit = process.exit,
} = {}) {
    const effectiveTimeoutMs = resolveShutdownTimeoutMs(timeoutMs);
    let shutdownPromise = null;

    const shutdown = (signal = "SIGTERM") => {
        if (shutdownPromise) {
            return shutdownPromise;
        }

        if (app && app.locals) {
            app.locals.isShuttingDown = true;
        }

        logger.log(`[Shutdown] Sinal ${signal} recebido. Iniciando encerramento gracioso...`);

        shutdownPromise = (async () => {
            const forceTimer = setTimeout(() => {
                logger.error(
                    `[Shutdown] Tempo limite de ${effectiveTimeoutMs}ms atingido. Forçando encerramento.`
                );
                if (server && typeof server.closeAllConnections === "function") {
                    server.closeAllConnections();
                }
                exit(1);
            }, effectiveTimeoutMs);

            if (typeof forceTimer.unref === "function") {
                forceTimer.unref();
            }

            try {
                if (typeof onBeforeClose === "function") {
                    await onBeforeClose();
                }

                if (server) {
                    // Fecha apenas sockets keep-alive ociosos para não interromper requisições em voo
                    if (typeof server.closeIdleConnections === "function") {
                        server.closeIdleConnections();
                    }

                    await new Promise((resolve, reject) => {
                        if (server.listening === false) {
                            resolve();
                            return;
                        }
                        server.close((err) => {
                            if (err && err.code !== "ERR_SERVER_NOT_RUNNING") {
                                reject(err);
                                return;
                            }
                            resolve();
                        });
                    });
                }

                if (db && db.sequelize && typeof db.sequelize.close === "function") {
                    await db.sequelize.close();
                }

                clearTimeout(forceTimer);
                logger.log("[Shutdown] Servidor HTTP e conexões com o banco encerrados com sucesso.");
                exit(0);
            } catch (err) {
                clearTimeout(forceTimer);
                logger.error(`[Shutdown] Erro durante encerramento gracioso: ${err.message || err}`);
                exit(1);
            }
        })();

        return shutdownPromise;
    };

    return shutdown;
}

module.exports = {
    DEFAULT_SHUTDOWN_TIMEOUT_MS,
    resolveShutdownTimeoutMs,
    setupGracefulShutdown,
};
