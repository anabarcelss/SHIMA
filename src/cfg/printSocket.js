const crypto = require('node:crypto');
const { Server } = require('socket.io');

const PRINT_ROOM = 'impressora-loja';

let ioInstance = null;
const connectedAgents = new Map();
const pendingJobWaiters = new Map();

function timingSafeTokenMatch(received, expected) {
    if (typeof received !== 'string' || typeof expected !== 'string') {
        return false;
    }
    const a = Buffer.from(received.trim(), 'utf8');
    const b = Buffer.from(expected.trim(), 'utf8');
    if (a.length === 0 || b.length === 0 || a.length !== b.length) {
        return false;
    }
    return crypto.timingSafeEqual(a, b);
}

function resolvePendingJob(jobId, outcome) {
    if (!jobId) return;
    const waiter = pendingJobWaiters.get(jobId);
    if (!waiter) return;
    clearTimeout(waiter.timer);
    pendingJobWaiters.delete(jobId);
    waiter.resolve(outcome);
}

function initPrintSocket(httpServer, options = {}) {
    if (ioInstance) {
        return ioInstance;
    }

    const tokenResolver =
        typeof options.tokenResolver === 'function'
            ? options.tokenResolver
            : () => String(process.env.PRINT_AGENT_TOKEN || '').trim();
    const onPrintAck = typeof options.onPrintAck === 'function' ? options.onPrintAck : null;
    const onPrintError = typeof options.onPrintError === 'function' ? options.onPrintError : null;
    const onAgentStatusChange =
        typeof options.onAgentStatusChange === 'function' ? options.onAgentStatusChange : null;
    const logger = options.logger || console;

    const notifyAgentStatusChange = () => {
        if (!onAgentStatusChange) return;
        try {
            onAgentStatusChange(getPrintAgentStatus());
        } catch (err) {
            if (logger && typeof logger.error === 'function') {
                logger.error(`[PrintSocket] Erro ao notificar status do agente: ${err.message}`);
            }
        }
    };

    ioInstance = new Server(httpServer, {
        cors: { origin: false },
    });

    ioInstance.use((socket, next) => {
        const expectedToken = String(tokenResolver() || '').trim();
        const providedToken = socket.handshake && socket.handshake.auth
            ? socket.handshake.auth.token
            : '';

        if (!expectedToken || !timingSafeTokenMatch(String(providedToken || ''), expectedToken)) {
            return next(new Error('Acesso negado ao canal de impressão'));
        }
        return next();
    });

    ioInstance.on('connection', (socket) => {
        socket.join(PRINT_ROOM);
        const connectedAt = new Date().toISOString();
        connectedAgents.set(socket.id, {
            socketId: socket.id,
            mode: 'mock',
            interface: 'mock',
            paperSizeMm: '80',
            columns: 48,
            version: '1.0.0',
            connectedAt,
            lastSeenAt: connectedAt,
        });
        notifyAgentStatusChange();

        socket.on('agent:hello', (helloPayload = {}) => {
            const current = connectedAgents.get(socket.id) || { socketId: socket.id, connectedAt };
            connectedAgents.set(socket.id, {
                ...current,
                mode: helloPayload.mode || current.mode || 'mock',
                interface: helloPayload.interface || current.interface || 'mock',
                paperSizeMm: helloPayload.paperSizeMm ? String(helloPayload.paperSizeMm) : current.paperSizeMm,
                columns: Number.isInteger(Number(helloPayload.columns))
                    ? Number(helloPayload.columns)
                    : current.columns,
                version: helloPayload.version ? String(helloPayload.version) : current.version,
                lastSeenAt: new Date().toISOString(),
            });
            notifyAgentStatusChange();
        });

        socket.on('print:ack', async (ackPayload = {}) => {
            const current = connectedAgents.get(socket.id);
            if (current) {
                current.lastSeenAt = new Date().toISOString();
            }

            if (onPrintAck) {
                try {
                    await onPrintAck(ackPayload);
                } catch (err) {
                    if (logger && typeof logger.error === 'function') {
                        logger.error(`[PrintSocket] Erro ao processar print:ack: ${err.message}`);
                    }
                }
            }

            resolvePendingJob(ackPayload.jobId, {
                ok: true,
                ack: ackPayload,
            });
        });

        socket.on('print:error', async (errorPayload = {}) => {
            const current = connectedAgents.get(socket.id);
            if (current) {
                current.lastSeenAt = new Date().toISOString();
            }

            if (onPrintError) {
                try {
                    await onPrintError(errorPayload);
                } catch (err) {
                    if (logger && typeof logger.error === 'function') {
                        logger.error(`[PrintSocket] Erro ao processar print:error: ${err.message}`);
                    }
                }
            }

            resolvePendingJob(errorPayload.jobId, {
                ok: false,
                error: errorPayload,
            });
        });

        socket.on('disconnect', () => {
            connectedAgents.delete(socket.id);
            notifyAgentStatusChange();
        });
    });

    return ioInstance;
}

function getPrintIO() {
    return ioInstance;
}

function getPrintAgentStatus() {
    const agents = Array.from(connectedAgents.values());
    const latest = agents.length > 0 ? agents[agents.length - 1] : null;
    return {
        online: agents.length > 0,
        connectedCount: agents.length,
        mode: latest ? latest.mode : null,
        interface: latest ? latest.interface : null,
        paperSizeMm: latest ? latest.paperSizeMm : null,
        columns: latest ? latest.columns : null,
        version: latest ? latest.version : null,
        connectedAt: latest ? latest.connectedAt : null,
        lastSeenAt: latest ? latest.lastSeenAt : null,
    };
}

function getPrimaryPrintSocketId() {
    const ids = Array.from(connectedAgents.keys());
    return ids.length > 0 ? ids[ids.length - 1] : null;
}

function emitPrintJob(job) {
    const targetSocketId = getPrimaryPrintSocketId();
    if (!ioInstance || !targetSocketId) {
        return false;
    }
    ioInstance.to(targetSocketId).emit('print:job', job);
    return true;
}

function emitPrintJobWithResult(job, { timeoutMs = 5000 } = {}) {
    const targetSocketId = getPrimaryPrintSocketId();
    if (!ioInstance || !targetSocketId) {
        return Promise.resolve({
            ok: false,
            offline: true,
            error: { errorMessage: 'Agente de impressão está offline no momento.' },
        });
    }

    const jobId = job && job.jobId;
    if (!jobId || timeoutMs <= 0) {
        emitPrintJob(job);
        return Promise.resolve({ ok: true, dispatched: true });
    }

    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            pendingJobWaiters.delete(jobId);
            resolve({
                ok: false,
                timeout: true,
                error: { errorMessage: 'Tempo limite aguardando confirmação da impressora.' },
            });
        }, timeoutMs);

        if (typeof timer.unref === 'function') {
            timer.unref();
        }

        pendingJobWaiters.set(jobId, { resolve, timer });
        ioInstance.to(targetSocketId).emit('print:job', job);
    });
}

function emitPrinterConfig(paperConfig) {
    if (!ioInstance || connectedAgents.size === 0) {
        return false;
    }
    ioInstance.to(PRINT_ROOM).emit('printer:config', paperConfig);
    return true;
}

async function closePrintSocket() {
    for (const [jobId, waiter] of pendingJobWaiters.entries()) {
        clearTimeout(waiter.timer);
        waiter.resolve({ ok: false, closed: true });
        pendingJobWaiters.delete(jobId);
    }
    connectedAgents.clear();
    if (!ioInstance) return;
    const current = ioInstance;
    ioInstance = null;
    await new Promise((resolve) => {
        current.close(() => resolve());
    });
}

module.exports = {
    PRINT_ROOM,
    timingSafeTokenMatch,
    initPrintSocket,
    getPrintIO,
    getPrintAgentStatus,
    emitPrintJob,
    emitPrintJobWithResult,
    emitPrinterConfig,
    closePrintSocket,
};
