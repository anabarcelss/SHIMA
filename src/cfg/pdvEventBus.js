// Barramento SSE em memória para atualizações operacionais em tempo real do PDV

const DEFAULT_MAX_PER_ADMIN = 10;
const DEFAULT_MAX_TOTAL = 30;
const DEFAULT_HEARTBEAT_MS = 25000;
const DEFAULT_RETRY_MS = 3000;

const ALLOWED_PAYLOAD_FIELDS = new Set([
    'orderId',
    'order_ids',
    'order_type',
    'table_number',
    'target_table_number',
    'menuItemId',
    'stock',
    'origin',
    'status',
    'paid',
    'appended',
    'action',
    'is_open',
    'printerOnline',
    'connectedCount',
    'cashRegisterId',
    'direction',
    'customer_name',
    'timestamp',
]);

function parsePositiveInt(raw, fallback) {
    const num = Number(raw);
    if (!Number.isInteger(num) || num <= 0) {
        return fallback;
    }
    return num;
}

function resolveSseLimits(env = process.env) {
    return {
        maxPerAdmin: parsePositiveInt(env.SSE_MAX_PER_ADMIN, DEFAULT_MAX_PER_ADMIN),
        maxTotal: parsePositiveInt(env.SSE_MAX_TOTAL, DEFAULT_MAX_TOTAL),
        heartbeatMs: parsePositiveInt(env.SSE_HEARTBEAT_MS, DEFAULT_HEARTBEAT_MS),
    };
}

/**
 * Sanitiza payloads SSE por whitelist estrita (nunca inclui PII como CPF, telefone, senha, endereço ou token).
 * @param {string} eventType
 * @param {object} [payload={}]
 * @returns {object}
 */
function sanitizeEventPayload(eventType, payload = {}) {
    const safe = {};
    if (payload && typeof payload === 'object') {
        for (const key of ALLOWED_PAYLOAD_FIELDS) {
            if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
            const value = payload[key];
            if (value === undefined) continue;
            if (key === 'customer_name') {
                if (typeof value === 'string') {
                    const trimmed = value.trim().slice(0, 80);
                    if (trimmed) safe.customer_name = trimmed;
                }
                continue;
            }
            if (key === 'order_ids') {
                if (Array.isArray(value)) {
                    safe.order_ids = value
                        .map((id) => Number(id))
                        .filter((id) => Number.isInteger(id) && id > 0);
                }
                continue;
            }
            safe[key] = value;
        }
    }
    if (!safe.timestamp) {
        safe.timestamp = new Date().toISOString();
    }
    return safe;
}

class PdvEventBus {
    constructor(options = {}) {
        const defaults = resolveSseLimits();
        this.maxPerAdmin = parsePositiveInt(options.maxPerAdmin, defaults.maxPerAdmin);
        this.maxTotal = parsePositiveInt(options.maxTotal, defaults.maxTotal);
        this.heartbeatMs = parsePositiveInt(options.heartbeatMs, defaults.heartbeatMs);
        this.retryMs = parsePositiveInt(options.retryMs, DEFAULT_RETRY_MS);

        this.clients = new Set();
        this.clientsByAdmin = new Map();
        this.seq = 0;
        this.nextClientId = 1;
        this.heartbeatTimer = null;
    }

    _removeClient(client) {
        if (!client || !this.clients.has(client)) return;
        this.clients.delete(client);
        const adminSet = this.clientsByAdmin.get(client.adminKey);
        if (adminSet) {
            adminSet.delete(client);
            if (adminSet.size === 0) {
                this.clientsByAdmin.delete(client.adminKey);
            }
        }
        if (this.clients.size === 0) {
            this._stopHeartbeat();
        }
    }

    _endClient(client) {
        if (!client) return;
        this._removeClient(client);
        try {
            if (client.res && !client.res.writableEnded && typeof client.res.end === 'function') {
                client.res.end();
            }
        } catch (_err) {
            // Conexão já encerrada pelo peer
        }
    }

    _writeRaw(client, chunk) {
        if (!client || !client.res || client.res.writableEnded) {
            this._removeClient(client);
            return false;
        }
        try {
            client.res.write(chunk);
            return true;
        } catch (_err) {
            this._endClient(client);
            return false;
        }
    }

    _startHeartbeatIfNeeded() {
        if (this.heartbeatTimer || this.clients.size === 0) return;
        this.heartbeatTimer = setInterval(() => {
            for (const client of Array.from(this.clients)) {
                this._writeRaw(client, ': ping\n\n');
            }
        }, this.heartbeatMs);
        if (typeof this.heartbeatTimer.unref === 'function') {
            this.heartbeatTimer.unref();
        }
    }

    _stopHeartbeat() {
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = null;
        }
    }

    addClient({ adminId, req = null, res, printerOnline = false } = {}) {
        if (!res) {
            throw new Error('Resposta HTTP obrigatória para abrir stream SSE');
        }

        const adminKey = String(adminId ?? 'unknown');

        // Evicção por administrador (mantém as conexões mais recentes)
        let adminSet = this.clientsByAdmin.get(adminKey);
        if (adminSet) {
            while (adminSet.size >= this.maxPerAdmin) {
                const oldestForAdmin = adminSet.values().next().value;
                if (!oldestForAdmin) break;
                this._endClient(oldestForAdmin);
                adminSet = this.clientsByAdmin.get(adminKey);
                if (!adminSet) break;
            }
        }

        // Evicção global (protege memória do container de 256M)
        while (this.clients.size >= this.maxTotal) {
            const oldestGlobal = this.clients.values().next().value;
            if (!oldestGlobal) break;
            this._endClient(oldestGlobal);
        }

        if (typeof res.setHeader === 'function') {
            res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.setHeader('Connection', 'keep-alive');
            res.setHeader('X-Accel-Buffering', 'no');
        }
        if (typeof res.flushHeaders === 'function') {
            res.flushHeaders();
        }

        const client = {
            id: this.nextClientId++,
            adminKey,
            req,
            res,
            createdAt: Date.now(),
        };

        this.clients.add(client);
        if (!this.clientsByAdmin.has(adminKey)) {
            this.clientsByAdmin.set(adminKey, new Set());
        }
        this.clientsByAdmin.get(adminKey).add(client);

        const cleanup = () => this._removeClient(client);
        if (typeof res.on === 'function') {
            res.on('close', cleanup);
            res.on('error', cleanup);
        }

        this.seq += 1;
        const connectedPayload = sanitizeEventPayload('connected', {
            printerOnline: Boolean(printerOnline),
        });
        const initialFrame =
            `retry: ${this.retryMs}\n\n` +
            `id: ${this.seq}\n` +
            `event: connected\n` +
            `data: ${JSON.stringify(connectedPayload)}\n\n`;

        this._writeRaw(client, initialFrame);
        this._startHeartbeatIfNeeded();

        return client;
    }

    broadcast(eventType, payload = {}) {
        if (!eventType || typeof eventType !== 'string') return;
        const safePayload = sanitizeEventPayload(eventType, payload);
        this.seq += 1;
        if (this.clients.size === 0) return;

        const frame =
            `id: ${this.seq}\n` +
            `event: ${eventType}\n` +
            `data: ${JSON.stringify(safePayload)}\n\n`;

        for (const client of Array.from(this.clients)) {
            this._writeRaw(client, frame);
        }
    }

    closeAll() {
        this._stopHeartbeat();
        for (const client of Array.from(this.clients)) {
            this._endClient(client);
        }
    }

    getStats() {
        return {
            total: this.clients.size,
            admins: this.clientsByAdmin.size,
            maxPerAdmin: this.maxPerAdmin,
            maxTotal: this.maxTotal,
        };
    }
}

const pdvEventBus = new PdvEventBus();

module.exports = {
    PdvEventBus,
    pdvEventBus,
    sanitizeEventPayload,
    resolveSseLimits,
};
