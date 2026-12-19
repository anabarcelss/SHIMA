require('dotenv/config');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

process.env.JWTSECRET = process.env.JWTSECRET || 'test_jwt_secret_sse_shima_2026_abcdefghijklmnopqrstuvwxyz';

const dataSource = require('../src/models');
const { generateToken, tokenValidate } = require('../src/middlewares/jwToken.js');
const { requireRole } = require('../src/middlewares/authorize.js');
const { validateIdParam } = require('../src/middlewares/inputValidator.js');
const {
    createLimiter,
    createCorsMiddleware,
    createHelmetMiddleware,
} = require('../src/middlewares/security.js');
const errorHandler = require('../src/middlewares/errorHandler.js');
const handler404 = require('../src/middlewares/handler404.js');
const OrderController = require('../src/controller/OrderController.js');

const rootDir = path.resolve(__dirname, '..');

function openSseConnection(urlStr, headers = {}) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(urlStr);
        const req = http.request(
            parsed,
            {
                method: 'GET',
                headers,
            },
            (res) => {
                const chunks = [];
                const frames = [];
                let buffer = '';
                const waiters = [];

                const notifyWaiters = () => {
                    for (let i = waiters.length - 1; i >= 0; i -= 1) {
                        const w = waiters[i];
                        if (w.predicate()) {
                            clearTimeout(w.timer);
                            waiters.splice(i, 1);
                            w.resolve(true);
                        }
                    }
                };

                res.setEncoding('utf8');
                res.on('data', (chunk) => {
                    chunks.push(chunk);
                    buffer += chunk.replace(/\r\n/g, '\n');
                    let sepIdx = buffer.indexOf('\n\n');
                    while (sepIdx !== -1) {
                        const rawBlock = buffer.slice(0, sepIdx);
                        buffer = buffer.slice(sepIdx + 2);
                        if (rawBlock.startsWith(':')) {
                            frames.push({ comment: rawBlock.slice(1).trim() });
                        } else if (rawBlock.trim()) {
                            let id = null;
                            let event = 'message';
                            const dataLines = [];
                            for (const line of rawBlock.split('\n')) {
                                if (line.startsWith('id:')) id = line.slice(3).trim();
                                else if (line.startsWith('event:')) event = line.slice(6).trim();
                                else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
                            }
                            if (dataLines.length > 0) {
                                const rawData = dataLines.join('\n');
                                let parsedData = rawData;
                                try {
                                    parsedData = JSON.parse(rawData);
                                } catch (_e) {
                                    parsedData = rawData;
                                }
                                frames.push({ id, event, data: parsedData, raw: rawBlock });
                            }
                        }
                        sepIdx = buffer.indexOf('\n\n');
                    }
                    notifyWaiters();
                });

                let ended = false;
                res.on('end', () => {
                    ended = true;
                    notifyWaiters();
                });
                res.on('close', () => {
                    ended = true;
                    notifyWaiters();
                });

                resolve({
                    statusCode: res.statusCode,
                    headers: res.headers,
                    chunks,
                    frames,
                    isEnded: () => ended,
                    waitFor(predicate, timeoutMs = 1500) {
                        if (predicate()) return Promise.resolve(true);
                        return new Promise((resWait, rejWait) => {
                            const timer = setTimeout(() => {
                                rejWait(new Error('Timeout aguardando evento SSE'));
                            }, timeoutMs);
                            if (typeof timer.unref === 'function') timer.unref();
                            waiters.push({ predicate, resolve: resWait, timer });
                        });
                    },
                    close() {
                        try {
                            req.destroy();
                        } catch (_e) {
                            // noop
                        }
                        try {
                            res.destroy();
                        } catch (_e) {
                            // noop
                        }
                    },
                });
            }
        );
        req.on('error', reject);
        req.end();
    });
}

describe('SSE em Tempo Real no PDV (sem dependência de MySQL) — SHIMA', () => {
    let origCustomerFindByPk;
    let adminToken;
    let userToken;

    before(async () => {
        origCustomerFindByPk = dataSource.Customer.findByPk;
        dataSource.Customer.findByPk = async (id) => {
            if (Number(id) === 1) return { id: 1, role: 'user', name: 'Cliente SSE' };
            if (Number(id) === 99) return { id: 99, role: 'admin', name: 'Admin SSE' };
            if (Number(id) === 100) return { id: 100, role: 'admin', name: 'Admin SSE 2' };
            return null;
        };
        adminToken = await generateToken({ id: 99, role: 'admin', cpf: '99999999999' });
        userToken = await generateToken({ id: 1, role: 'user', cpf: '11111111111' });
    });

    after(() => {
        dataSource.Customer.findByPk = origCustomerFindByPk;
    });

    it('SSE-01: GET /pedidos/stream exige admin (401/403), aceita cookie HttpOnly e Bearer, emite eventos leves sem PII, envia heartbeat, aplica limites 10/30, ignora rate limit geral, configura Caddyfile e encerra limpo no shutdown', async () => {
        const { PdvEventBus } = require('../src/cfg/pdvEventBus.js');
        assert.equal(typeof PdvEventBus, 'function', 'src/cfg/pdvEventBus.js deve exportar a classe PdvEventBus');

        const localBus = new PdvEventBus({ maxPerAdmin: 10, maxTotal: 30, heartbeatMs: 45 });
        const fakePrintSocket = {
            getPrintAgentStatus: () => ({ online: true, connectedCount: 1 }),
        };
        const orderCtrl = new OrderController({
            pdvEventBus: localBus,
            printSocket: fakePrintSocket,
        });

        const app = express();
        app.use(createLimiter({ limit: 1 }));
        app.get('/pedidos/stream', tokenValidate, requireRole('admin'), (req, res, next) =>
            orderCtrl.streamPdvEvents(req, res, next)
        );
        app.get('/pedidos/:id', tokenValidate, validateIdParam, (req, res) =>
            res.status(200).json({ shadowedId: req.params.id })
        );
        app.use(handler404);
        app.use(errorHandler);

        const server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const openClients = [];

        try {
            // 1) Sem token -> 401; usuário comum -> 403
            const noAuth = await openSseConnection(`${baseUrl}/pedidos/stream`);
            assert.equal(noAuth.statusCode, 401);
            noAuth.close();

            const userRes = await openSseConnection(`${baseUrl}/pedidos/stream`, {
                Authorization: `Bearer ${userToken}`,
            });
            assert.equal(userRes.statusCode, 403);
            userRes.close();

            // 2) Admin via cookie HttpOnly -> 200 com cabeçalhos SSE obrigatórios e evento inicial connected
            const cookieClient = await openSseConnection(`${baseUrl}/pedidos/stream`, {
                Cookie: `shima_access_token=${adminToken}`,
            });
            openClients.push(cookieClient);
            assert.equal(cookieClient.statusCode, 200);
            assert.ok(String(cookieClient.headers['content-type'] || '').includes('text/event-stream'));
            assert.ok(String(cookieClient.headers['cache-control'] || '').includes('no-cache'));
            assert.ok(String(cookieClient.headers['cache-control'] || '').includes('no-transform'));
            assert.equal(cookieClient.headers['x-accel-buffering'], 'no');

            await cookieClient.waitFor(() => cookieClient.frames.some((f) => f.event === 'connected'));
            const connectedFrame = cookieClient.frames.find((f) => f.event === 'connected');
            assert.equal(connectedFrame.data.printerOnline, true);
            assert.ok(connectedFrame.data.timestamp);

            // 3) Admin via Authorization: Bearer também conecta (e createLimiter limit:1 não devolve 429!)
            const bearerClient = await openSseConnection(`${baseUrl}/pedidos/stream`, {
                Authorization: `Bearer ${adminToken}`,
            });
            openClients.push(bearerClient);
            assert.equal(bearerClient.statusCode, 200);
            await bearerClient.waitFor(() => bearerClient.frames.some((f) => f.event === 'connected'));

            // 4) Broadcast de eventos operacionais com sanitização anti-PII
            localBus.broadcast('order.created', {
                orderId: 501,
                order_type: 'delivery',
                origin: 'site',
                status: 'Pendente',
                paid: false,
                customer_name: 'Maria',
                cpf: '12345678901',
                phone: '27999887766',
                password: 'segredo',
                address: 'Rua Secreta, 10',
                token: 'jwt_vazado',
            });
            localBus.broadcast('table.updated', { table_number: '03', orderId: 502, action: 'opened' });
            localBus.broadcast('cash_register.updated', { cashRegisterId: 7, action: 'open' });
            localBus.broadcast('store.status', { is_open: false });
            localBus.broadcast('printer.status', { printerOnline: false, connectedCount: 0 });

            await cookieClient.waitFor(
                () =>
                    cookieClient.frames.some((f) => f.event === 'order.created') &&
                    cookieClient.frames.some((f) => f.event === 'printer.status') &&
                    cookieClient.frames.some((f) => f.comment === 'ping')
            );

            const orderEvt = cookieClient.frames.find((f) => f.event === 'order.created');
            assert.ok(orderEvt && orderEvt.id, 'Evento SSE deve incluir id sequencial');
            assert.equal(orderEvt.data.orderId, 501);
            assert.equal(orderEvt.data.origin, 'site');
            assert.equal(orderEvt.data.cpf, undefined, 'CPF nunca deve vazar em evento SSE');
            assert.equal(orderEvt.data.phone, undefined, 'Telefone nunca deve vazar em evento SSE');
            assert.equal(orderEvt.data.password, undefined, 'Senha nunca deve vazar em evento SSE');
            assert.equal(orderEvt.data.address, undefined, 'Endereço nunca deve vazar em evento SSE');
            assert.equal(orderEvt.data.token, undefined, 'Token nunca deve vazar em evento SSE');

            assert.ok(cookieClient.frames.some((f) => f.event === 'table.updated' && f.data.table_number === '03'));
            assert.ok(cookieClient.frames.some((f) => f.event === 'cash_register.updated' && f.data.action === 'open'));
            assert.ok(cookieClient.frames.some((f) => f.event === 'store.status' && f.data.is_open === false));
            assert.ok(cookieClient.frames.some((f) => f.event === 'printer.status' && f.data.printerOnline === false));
            assert.ok(cookieClient.frames.some((f) => f.comment === 'ping'), 'Heartbeat : ping deve ser emitido');

            // 5) Limite de 10 conexões por admin: ao abrir mais 9 (total 11), a mais antiga (cookieClient) é encerrada
            for (let i = 0; i < 9; i += 1) {
                const c = await openSseConnection(`${baseUrl}/pedidos/stream`, {
                    Authorization: `Bearer ${adminToken}`,
                });
                openClients.push(c);
                assert.equal(c.statusCode, 200);
                await c.waitFor(() => c.frames.some((f) => f.event === 'connected'));
            }
            await cookieClient.waitFor(() => cookieClient.isEnded(), 1500);
            assert.equal(cookieClient.isEnded(), true, 'Conexão mais antiga do mesmo admin deve ser encerrada ao passar de 10');
            assert.equal(localBus.getStats().total, 10);

            // 6) Limite global (instância dedicada com maxTotal: 3)
            const smallBus = new PdvEventBus({ maxPerAdmin: 10, maxTotal: 3, heartbeatMs: 60000 });
            const fakeResList = [];
            for (let i = 0; i < 4; i += 1) {
                let endedFlag = false;
                const listeners = {};
                const fakeRes = {
                    writableEnded: false,
                    setHeader() {},
                    flushHeaders() {},
                    write() { return true; },
                    end() {
                        this.writableEnded = true;
                        endedFlag = true;
                        if (listeners.close) listeners.close();
                    },
                    on(ev, fn) { listeners[ev] = fn; },
                    wasEnded: () => endedFlag,
                };
                fakeResList.push(fakeRes);
                smallBus.addClient({ adminId: 100 + i, res: fakeRes, printerOnline: true });
            }
            assert.equal(fakeResList[0].wasEnded(), true, 'Ao exceder maxTotal, conexão mais antiga global deve ser encerrada');
            assert.equal(smallBus.getStats().total, 3);
            smallBus.closeAll();
            assert.equal(smallBus.getStats().total, 0);

            // 7) closeAll() encerra todos os streams sem travar server.close()
            localBus.closeAll();
            await bearerClient.waitFor(() => bearerClient.isEnded(), 1500);
            assert.equal(localBus.getStats().total, 0);

            // 8) Caddyfile trata /pedidos/stream com flush_interval -1 sem compressão
            const caddyfile = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8');
            assert.ok(caddyfile.includes('/pedidos/stream'), 'Caddyfile deve conter matcher dedicado para /pedidos/stream');
            assert.ok(caddyfile.includes('flush_interval -1'), 'Caddyfile deve configurar flush_interval -1 para SSE');
        } finally {
            localBus.closeAll();
            for (const c of openClients) {
                c.close();
            }
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it('REG-088: GET /pedidos/stream preserva CORS/Helmet cross-origin com cookie HttpOnly e REG-087 usa helpers válidos de tests/regression.test.js', async () => {
        const { PdvEventBus } = require('../src/cfg/pdvEventBus.js');
        const localBus = new PdvEventBus({ maxPerAdmin: 10, maxTotal: 30, heartbeatMs: 60000 });
        const orderCtrl = new OrderController({
            pdvEventBus: localBus,
            printSocket: { getPrintAgentStatus: () => ({ online: true, connectedCount: 1 }) },
        });

        const app = express();
        app.use(createHelmetMiddleware());
        app.use(createCorsMiddleware());
        app.get('/pedidos/stream', tokenValidate, requireRole('admin'), (req, res, next) =>
            orderCtrl.streamPdvEvents(req, res, next)
        );
        app.use(handler404);
        app.use(errorHandler);

        const server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        let client;
        try {
            client = await openSseConnection(`${baseUrl}/pedidos/stream`, {
                Origin: 'http://127.0.0.1:5500',
                Cookie: `shima_access_token=${adminToken}`,
            });
            assert.equal(client.statusCode, 200);
            assert.equal(client.headers['access-control-allow-origin'], 'http://127.0.0.1:5500');
            assert.equal(client.headers['access-control-allow-credentials'], 'true');
            assert.equal(client.headers['cross-origin-resource-policy'], 'cross-origin');
            assert.ok(String(client.headers['content-type'] || '').includes('text/event-stream'));
            await client.waitFor(() => client.frames.some((f) => f.event === 'connected'));
        } finally {
            localBus.closeAll();
            if (client) client.close();
            await new Promise((resolve) => server.close(resolve));
        }

        // Guarda estática contra símbolos inexistentes que quebraram a CI do backend em REG-087
        const regSrc = fs.readFileSync(path.join(rootDir, 'tests/regression.test.js'), 'utf8');
        const reg087Idx = regSrc.indexOf("it('REG-087:");
        assert.ok(reg087Idx > 0, 'REG-087 deve existir em tests/regression.test.js');
        const reg087Slice = regSrc.slice(reg087Idx);
        assert.equal(reg087Slice.includes('generateCpf('), false, 'REG-087 não pode chamar generateCpf inexistente');
        assert.equal(reg087Slice.includes('bcryptHash('), false, 'REG-087 não pode chamar bcryptHash inexistente');
        assert.equal(reg087Slice.includes('withServer('), false, 'REG-087 não pode chamar withServer inexistente');
        assert.ok(reg087Slice.includes('buildValidCpf('), 'REG-087 deve usar buildValidCpf');
        assert.ok(reg087Slice.includes('EncryptPassword('), 'REG-087 deve usar EncryptPassword');
        assert.ok(reg087Slice.includes('withEphemeralServer('), 'REG-087 deve usar withEphemeralServer');
    });

    it('REG-091: evento SSE menu.updated (Modo 86) e table.updated com target_table_number respeitam whitelist anti-PII no stream GET /pedidos/stream', async () => {
        const { PdvEventBus } = require('../src/cfg/pdvEventBus.js');
        const localBus = new PdvEventBus({ maxPerAdmin: 10, maxTotal: 30, heartbeatMs: 60000 });
        const orderCtrl = new OrderController({
            pdvEventBus: localBus,
            printSocket: { getPrintAgentStatus: () => ({ online: true, connectedCount: 1 }) },
        });

        const app = express();
        app.get('/pedidos/stream', tokenValidate, requireRole('admin'), (req, res, next) =>
            orderCtrl.streamPdvEvents(req, res, next)
        );
        app.use(handler404);
        app.use(errorHandler);

        const server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        let client;
        try {
            client = await openSseConnection(`${baseUrl}/pedidos/stream`, {
                Authorization: `Bearer ${adminToken}`,
            });
            await client.waitFor(() => client.frames.some((f) => f.event === 'connected'));

            localBus.broadcast('menu.updated', {
                menuItemId: 15,
                stock: 0,
                action: 'updated',
                cpf: '11122233344',
                phone: '27999998888',
                password: 'nao-pode-vazar',
                token: 'jwt-secreto',
            });
            localBus.broadcast('table.updated', {
                table_number: '2',
                target_table_number: '7',
                action: 'transferred',
                order_ids: [10, 11],
                cpf: '99988877766',
            });

            await client.waitFor(
                () =>
                    client.frames.some((f) => f.event === 'menu.updated') &&
                    client.frames.some((f) => f.event === 'table.updated')
            );

            const menuEv = client.frames.find((f) => f.event === 'menu.updated');
            assert.equal(menuEv.data.menuItemId, 15);
            assert.equal(menuEv.data.stock, 0);
            assert.equal(menuEv.data.cpf, undefined);
            assert.equal(menuEv.data.phone, undefined);
            assert.equal(menuEv.data.password, undefined);
            assert.equal(menuEv.data.token, undefined);

            const tableEv = client.frames.find((f) => f.event === 'table.updated');
            assert.equal(tableEv.data.table_number, '2');
            assert.equal(tableEv.data.target_table_number, '7');
            assert.deepEqual(tableEv.data.order_ids, [10, 11]);
            assert.equal(tableEv.data.cpf, undefined);
        } finally {
            localBus.closeAll();
            if (client) client.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it('REG-092: transição automática de horário emite evento SSE store.status em tempo real sem PII e server.js inicializa/encerra storeScheduleWatcher', async () => {
        const fs = require('node:fs');
        const path = require('node:path');
        const { PdvEventBus } = require('../src/cfg/pdvEventBus.js');
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const { cloneDefaultBusinessHours } = require('../src/cfg/storeSchedule.js');
        const { createStoreScheduleWatcher } = require('../src/cfg/storeScheduleWatcher.js');

        const serverSrc = fs.readFileSync(path.join(rootDir, 'server.js'), 'utf8');
        assert.ok(
            serverSrc.includes('initStoreScheduleWatcher'),
            'server.js deve inicializar o storeScheduleWatcher no boot'
        );
        assert.ok(
            serverSrc.includes('storeScheduleWatcher.stop()'),
            'server.js deve encerrar storeScheduleWatcher no shutdown'
        );

        const localBus = new PdvEventBus({ maxPerAdmin: 10, maxTotal: 30, heartbeatMs: 60000 });
        const orderCtrl = new OrderController({
            pdvEventBus: localBus,
            printSocket: { getPrintAgentStatus: () => ({ online: true, connectedCount: 1 }) },
        });
        const app = express();
        app.get('/pedidos/stream', tokenValidate, requireRole('admin'), (req, res, next) =>
            orderCtrl.streamPdvEvents(req, res, next)
        );
        app.use(handler404);
        app.use(errorHandler);
        const server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        let client;
        let watcher;
        try {
            client = await openSseConnection(`${baseUrl}/pedidos/stream`, {
                Authorization: `Bearer ${adminToken}`,
            });
            await client.waitFor(() => client.frames.some((f) => f.event === 'connected'));

            const fakeRecord = {
                id: 1,
                is_open: true,
                closed_message: null,
                default_delivery_minutes: 50,
                printer_paper_size_mm: '80',
                printer_columns: 48,
                auto_schedule_enabled: true,
                business_hours: cloneDefaultBusinessHours(),
                manual_override_until: null,
                updatedAt: new Date('2026-12-18T21:30:00.000Z'),
                async update(patch) {
                    Object.assign(this, patch);
                    return this;
                },
            };
            const svc = new StoreSettingServices({ pdvEventBus: localBus });
            svc._findOrCreateRecord = async () => fakeRecord;
            watcher = createStoreScheduleWatcher({
                storeSettingServices: svc,
                pdvEventBus: localBus,
                nowProvider: () => new Date('2026-12-18T22:30:05.000-03:00'),
            });

            await watcher.runCheck();
            await client.waitFor(() => client.frames.some((f) => f.event === 'store.status'));

            const statusEv = client.frames.find((f) => f.event === 'store.status');
            assert.equal(statusEv.data.is_open, false);
            assert.equal(statusEv.data.action, 'schedule_transition');
            assert.equal(statusEv.data.cpf, undefined);
            assert.equal(statusEv.data.phone, undefined);
        } finally {
            if (watcher) watcher.stop();
            localBus.closeAll();
            if (client) client.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
