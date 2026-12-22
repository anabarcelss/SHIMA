'use strict';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

process.env.NODE_ENV = 'test';
if (!process.env.JWTSECRET || process.env.JWTSECRET.includes('CHANGE_ME')) {
    process.env.JWTSECRET = '9f4d8c2a1b7e6053d4f8a2c9e1b704589f4d8c2a1b7e6053d4f8a2c9e1b70458';
}
if (!process.env.SALTROUNDS) {
    process.env.SALTROUNDS = '4';
}

const PRINT_TOKEN = '8b4e9c1d2a7f6035c8e2a1b9d4f705368b4e9c1d2a7f6035c8e2a1b9d4f70536';
process.env.PRINT_AGENT_TOKEN = PRINT_TOKEN;

const { io: ioClient } = require('socket.io-client');

const printSocket = require('../src/cfg/printSocket.js');
const { PrintServices, buildPrintJobPayload, resolvePaperConfig } = require('../src/services/PrintServices.js');
const PrinterController = require('../src/controller/PrinterController.js');
const { generateToken } = require('../src/middlewares/jwToken.js');
const errorHandler = require('../src/middlewares/errorHandler.js');
const handler404 = require('../src/middlewares/handler404.js');
const {
    validateManualPrintInput,
    validatePrinterConfigInput,
    validateCreateOrderInput,
} = require('../src/middlewares/inputValidator.js');
const dataSource = require('../src/models');

function createInMemoryState() {
    const now = new Date();
    return {
        settings: {
            default_delivery_minutes: 50,
            printer_paper_size_mm: '80',
            printer_columns: 48,
            updatedAt: now.toISOString(),
        },
        orders: [
            {
                id: 101,
                customer_id: 1,
                address_id: 10,
                order_date: now,
                estimated_delivery_at: new Date(now.getTime() + 50 * 60000),
                total_amount: 65.0,
                delivery_fee: 8.0,
                delivery_fee_to_be_arranged: false,
                delivery_address: 'Rua das Flores, 123 - Centro, Vitória/ES',
                status: 'Confirmado',
                payment_method: 'Dinheiro',
                change_for: 100.0,
                courier_name: null,
                notes: 'Sem cebola',
                is_preorder: false,
                preorder_note: null,
                kitchen_printed_at: null,
                delivery_printed_at: null,
                last_print_error: null,
                createdAt: now,
                Customer: { id: 1, name: 'João Silva', phone: '27999998888', address: 'Rua das Flores, 123' },
                deliveryAddressRecord: {
                    id: 10,
                    name: 'Casa',
                    CEP: '29010000',
                    estado: 'ES',
                    rua: 'Rua das Flores',
                    numero_casa: '123',
                    bairro: 'Centro',
                    cidade: 'Vitória',
                    referencia: 'Portão azul',
                },
                order_items: [
                    {
                        id: 1,
                        menu_item_id: 1,
                        quantity: 1,
                        unit_price: 45.0,
                        subtotal: 45.0,
                        menuItem: {
                            id: 1,
                            name: 'Combo Shima Start (20 peças)',
                            category: 'Combos Simples',
                            ingredients: '5 Maki, 5 Califórnia, 10 Hot Philadelphia',
                            price: 45.0,
                        },
                    },
                    {
                        id: 2,
                        menu_item_id: 5,
                        quantity: 2,
                        unit_price: 6.0,
                        subtotal: 12.0,
                        menuItem: {
                            id: 5,
                            name: 'Coca-Cola Lata 350ml',
                            category: 'Bebidas',
                            ingredients: null,
                            price: 6.0,
                        },
                    },
                ],
            },
            {
                id: 102,
                customer_id: 1,
                address_id: null,
                order_date: now,
                estimated_delivery_at: null,
                total_amount: 45.0,
                delivery_fee: 0,
                delivery_fee_to_be_arranged: false,
                delivery_address: null,
                status: 'Cancelado',
                payment_method: 'Pix',
                change_for: null,
                courier_name: null,
                notes: null,
                is_preorder: false,
                preorder_note: null,
                kitchen_printed_at: null,
                delivery_printed_at: null,
                last_print_error: null,
                createdAt: now,
                Customer: { id: 1, name: 'João Silva', phone: '27999998888' },
                deliveryAddressRecord: null,
                order_items: [],
            },
        ],
    };
}

describe('Integração Impressão Térmica no Backend (sem dependência de MySQL) — SHIMA', () => {
    let server;
    let baseUrl;
    let state;
    let printServices;
    let origCustomerFindByPk;
    let adminToken;
    let userToken;

    before(async () => {
        state = createInMemoryState();
        origCustomerFindByPk = dataSource.Customer.findByPk;
        dataSource.Customer.findByPk = async (id) => {
            if (Number(id) === 1) return { id: 1, role: 'user', name: 'Cliente Comum' };
            if (Number(id) === 99) return { id: 99, role: 'admin', name: 'Admin Shima' };
            return null;
        };

        adminToken = await generateToken({ id: 99, role: 'admin', cpf: '99999999999' });
        userToken = await generateToken({ id: 1, role: 'user', cpf: '11111111111' });

        const orderServicesMock = {
            async getOrderWithDetailsById(orderId) {
                return state.orders.find((o) => o.id === Number(orderId)) || null;
            },
            async updateRegistry(fields, id) {
                const target = state.orders.find((o) => o.id === Number(id));
                if (!target) return false;
                Object.assign(target, fields);
                return true;
            },
        };

        const storeSettingServicesMock = {
            async getPrinterSettings() {
                return { ...state.settings };
            },
            async updatePrinterSettings(patch) {
                const presets = { '80': 48, '72': 42, '58': 32 };
                if (patch.default_delivery_minutes !== undefined) {
                    state.settings.default_delivery_minutes = Number(patch.default_delivery_minutes);
                }
                if (patch.printer_paper_size_mm !== undefined) {
                    state.settings.printer_paper_size_mm = patch.printer_paper_size_mm;
                    if (patch.printer_columns === undefined && presets[patch.printer_paper_size_mm]) {
                        state.settings.printer_columns = presets[patch.printer_paper_size_mm];
                    }
                }
                if (patch.printer_columns !== undefined) {
                    state.settings.printer_columns = Number(patch.printer_columns);
                }
                state.settings.updatedAt = new Date().toISOString();
                return { ...state.settings };
            },
        };

        const dbMock = {
            Order: {
                async update(fields, { where }) {
                    const target = state.orders.find((o) => o.id === Number(where.id));
                    if (!target) return [0];
                    Object.assign(target, fields);
                    return [1];
                },
                async findAll() {
                    return state.orders.filter(
                        (o) =>
                            o.status === 'Confirmado' &&
                            (!o.kitchen_printed_at || !o.delivery_printed_at)
                    );
                },
            },
        };

        printServices = new PrintServices({
            orderServices: orderServicesMock,
            storeSettingServices: storeSettingServicesMock,
            printSocket,
            db: dbMock,
        });

        const controller = new PrinterController({
            orderServices: orderServicesMock,
            storeSettingServices: storeSettingServicesMock,
            printServices,
            printSocket,
        });

        const { tokenValidate } = require('../src/middlewares/jwToken.js');
        const { requireRole } = require('../src/middlewares/authorize.js');
        const { validateIdParam } = require('../src/middlewares/inputValidator.js');

        const app = express();
        app.use(express.json({ limit: '16kb' }));
        app.get('/impressora/status', tokenValidate, requireRole('admin'), (req, res, next) =>
            controller.getStatus(req, res, next)
        );
        app.put(
            '/impressora/config',
            tokenValidate,
            requireRole('admin'),
            validatePrinterConfigInput,
            (req, res, next) => controller.updateConfig(req, res, next)
        );
        app.get('/pedidos/pendentes-impressao', PrinterController.requirePrintAgentToken, (req, res, next) =>
            controller.getPendingPrints(req, res, next)
        );
        app.post(
            '/pedidos/:id/imprimir',
            tokenValidate,
            validateIdParam,
            requireRole('admin'),
            validateManualPrintInput,
            (req, res, next) => controller.printOrderManual(req, res, next)
        );
        app.get('/pedidos/:id', (req, res) => res.status(200).json({ shadowed: req.params.id }));
        app.use(handler404);
        app.use(errorHandler);

        server = http.createServer(app);
        printSocket.initPrintSocket(server, {
            onPrintAck: async ({ orderId, ticketType, printedAt }) => {
                await printServices.markOrderTicketPrinted({ orderId, ticketType, printedAt });
            },
            onPrintError: async ({ orderId, ticketType, errorMessage }) => {
                await printServices.recordOrderPrintError({ orderId, ticketType, errorMessage });
            },
        });

        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    beforeEach(() => {
        state.orders[0].kitchen_printed_at = null;
        state.orders[0].delivery_printed_at = null;
        state.orders[0].last_print_error = null;
        state.orders[0].courier_name = null;
    });

    after(async () => {
        dataSource.Customer.findByPk = origCustomerFindByPk;
        await printSocket.closePrintSocket();
        if (server) {
            if (typeof server.closeAllConnections === 'function') {
                server.closeAllConnections();
            }
            await new Promise((resolve) => server.close(resolve));
        }
        await dataSource.sequelize.close().catch(() => {});
    });

    it('PRINT-01: buildPrintJobPayload e resolvePaperConfig geram payload completo com troco, ingredientes, ETA e retirada', () => {
        const paper = resolvePaperConfig({ printer_paper_size_mm: '72', printer_columns: 42 });
        assert.deepEqual(paper, { paperSizeMm: '72', columns: 42 });

        const kitchenJob = buildPrintJobPayload(
            {
                ...state.orders[0],
                order_items: [{ ...state.orders[0].order_items[0], notes: 'Sem cebolinha' }],
            },
            {
                ticketType: 'kitchen',
                reprint: false,
                paperConfig: paper,
            }
        );
        assert.equal(kitchenJob.ticketType, 'kitchen');
        assert.equal(kitchenJob.customer.name, 'João Silva');
        assert.equal(kitchenJob.items[0].notes, 'Sem cebolinha');
        assert.equal(kitchenJob.order.change_for, 100);
        assert.equal(kitchenJob.order.change_to_return, 35);
        assert.equal(kitchenJob.delivery.is_pickup, false);
        assert.equal(kitchenJob.items[0].ingredients, '5 Maki, 5 Califórnia, 10 Hot Philadelphia');

        const pickupJob = buildPrintJobPayload(state.orders[1], { ticketType: 'delivery', reprint: true });
        assert.equal(pickupJob.delivery.is_pickup, true);
        assert.equal(pickupJob.delivery.order_type, 'pickup');
        assert.equal(pickupJob.order.order_type, 'pickup');
        assert.equal(pickupJob.reprint, true);

        const explicitPickupJob = buildPrintJobPayload(
            { ...state.orders[0], order_type: 'pickup', table_number: '99' },
            { ticketType: 'delivery' }
        );
        assert.equal(explicitPickupJob.order.order_type, 'pickup');
        assert.equal(explicitPickupJob.delivery.order_type, 'pickup');
        assert.equal(explicitPickupJob.delivery.is_pickup, true);
        assert.equal(explicitPickupJob.delivery.formatted_address, null);
        assert.equal(explicitPickupJob.order.table_number, null);

        const dineInJob = buildPrintJobPayload(
            { ...state.orders[0], order_type: 'dine_in', table_number: '07' },
            { ticketType: 'kitchen' }
        );
        assert.equal(dineInJob.order.order_type, 'dine_in');
        assert.equal(dineInJob.order.table_number, '07');
        assert.equal(dineInJob.delivery.is_dine_in, true);
        assert.equal(dineInJob.delivery.is_pickup, false);
        assert.equal(dineInJob.delivery.table_number, '07');
        assert.equal(dineInJob.delivery.formatted_address, null);
    });

    it('PRINT-02: validadores sanitizam change_for, courier_name, estimated_delivery_at e config da impressora', () => {
        const calls = [];
        const nextFn = (err) => calls.push(err || null);

        const reqOrder = {
            body: {
                order_items_id: 1,
                payment_method: 'Dinheiro',
                change_for: 'R$ 100,00',
                courier_name: '<b>Carlos</b>',
                estimated_delivery_at: '2026-12-02T23:25:00.000Z',
            },
        };
        validateCreateOrderInput(reqOrder, {}, nextFn);
        assert.equal(calls[0], null);
        assert.equal(reqOrder.body.change_for, 100);
        assert.equal(reqOrder.body.courier_name, 'Carlos');
        assert.ok(reqOrder.body.estimated_delivery_at instanceof Date);

        const badConfigCalls = [];
        validatePrinterConfigInput(
            { body: { printer_paper_size_mm: 'custom' } },
            {},
            (err) => badConfigCalls.push(err)
        );
        assert.equal(badConfigCalls[0].status, 400);
    });

    it('PRINT-03: RBAC de status/config, precedência de /pedidos/pendentes-impressao e rejeição sem token', async () => {
        const noAuthRes = await fetch(`${baseUrl}/impressora/status`);
        assert.equal(noAuthRes.status, 401);

        const userRes = await fetch(`${baseUrl}/impressora/status`, {
            headers: { Authorization: `Bearer ${userToken}` },
        });
        assert.equal(userRes.status, 403);

        const pendingNoTok = await fetch(`${baseUrl}/pedidos/pendentes-impressao`);
        assert.equal(pendingNoTok.status, 401);

        const pendingOk = await fetch(`${baseUrl}/pedidos/pendentes-impressao`, {
            headers: { 'x-print-agent-token': PRINT_TOKEN },
        });
        assert.equal(pendingOk.status, 200);
        const pendingData = await pendingOk.json();
        assert.equal(pendingData.jobs.length, 2);
        assert.equal(pendingData.jobs[0].ticketType, 'kitchen');
        assert.equal(pendingData.jobs[1].ticketType, 'delivery');
    });

    it('PRINT-04: Socket.IO autentica agente, propaga printer:config, trata print:ack e print:error', async () => {
        // Token inválido deve ser rejeitado
        const badClient = ioClient(baseUrl, {
            auth: { token: 'token_invalido' },
            reconnection: false,
            transports: ['websocket'],
        });
        const badErr = await new Promise((resolve) => {
            badClient.on('connect_error', (err) => resolve(err));
        });
        assert.ok(badErr.message.includes('Acesso negado'));
        badClient.close();

        // Sem agente conectado -> impressão manual retorna 503
        const offlineRes = await fetch(`${baseUrl}/pedidos/101/imprimir`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ ticketType: 'kitchen' }),
        });
        assert.equal(offlineRes.status, 503);

        // Conecta agente válido
        const receivedConfigs = [];
        let failNextPrint = false;
        const client = ioClient(baseUrl, {
            auth: { token: PRINT_TOKEN },
            reconnection: false,
            transports: ['websocket'],
        });

        await new Promise((resolve) => {
            client.on('connect', () => {
                client.emit('agent:hello', {
                    mode: 'mock',
                    interface: 'mock',
                    paperSizeMm: '80',
                    columns: 48,
                    version: '1.0.0',
                });
                setTimeout(resolve, 40);
            });
        });

        client.on('printer:config', (cfg) => receivedConfigs.push(cfg));
        client.on('print:job', (job) => {
            if (failNextPrint) {
                client.emit('print:error', {
                    jobId: job.jobId,
                    orderId: job.order.id,
                    ticketType: job.ticketType,
                    errorMessage: 'Sem papel na bandeja',
                });
                return;
            }
            client.emit('print:ack', {
                jobId: job.jobId,
                orderId: job.order.id,
                ticketType: job.ticketType,
                printedAt: new Date().toISOString(),
                mode: 'mock',
            });
        });

        try {
            const statusRes = await fetch(`${baseUrl}/impressora/status`, {
                headers: { Authorization: `Bearer ${adminToken}` },
            });
            assert.equal(statusRes.status, 200);
            const statusBody = await statusRes.json();
            assert.equal(statusBody.agent.online, true);

            // Admin altera papel para 72mm e ETA para 35min -> propaga para agente
            const cfgRes = await fetch(`${baseUrl}/impressora/config`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${adminToken}`,
                },
                body: JSON.stringify({
                    printer_paper_size_mm: '72',
                    default_delivery_minutes: 35,
                }),
            });
            assert.equal(cfgRes.status, 200);
            const cfgData = await cfgRes.json();
            assert.equal(cfgData.config.printer_columns, 42);
            await new Promise((r) => setTimeout(r, 40));
            assert.equal(receivedConfigs[0].columns, 42);

            // Impressão manual Motoboy com nome do motoboy -> 200 e atualiza delivery_printed_at
            const printOk = await fetch(`${baseUrl}/pedidos/101/imprimir`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${adminToken}`,
                },
                body: JSON.stringify({ ticketType: 'delivery', courier_name: 'Lucas Motoboy' }),
            });
            assert.equal(printOk.status, 200);
            assert.equal(state.orders[0].courier_name, 'Lucas Motoboy');
            assert.ok(state.orders[0].delivery_printed_at);

            // Pedido cancelado -> 400
            const canceledRes = await fetch(`${baseUrl}/pedidos/102/imprimir`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${adminToken}`,
                },
                body: JSON.stringify({ ticketType: 'kitchen' }),
            });
            assert.equal(canceledRes.status, 400);

            // Erro da impressora -> 502 e grava last_print_error
            failNextPrint = true;
            const printErrRes = await fetch(`${baseUrl}/pedidos/101/imprimir`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${adminToken}`,
                },
                body: JSON.stringify({ ticketType: 'kitchen' }),
            });
            assert.equal(printErrRes.status, 502);
            assert.ok(String(state.orders[0].last_print_error).includes('Sem papel na bandeja'));
        } finally {
            client.disconnect();
            await new Promise((r) => setTimeout(r, 40));
        }
    });

    it('REG-065: trava atômica de impressão e unicidade de socket garantem apenas 1 Cozinha + 1 Motoboy (nunca 2+2), mesmo com F9 pós-auto-print ou 2 agentes na sala', async () => {
        const lockRows = new Map();
        const mockOrder = {
            id: 965,
            customer_id: 1,
            order_date: new Date(),
            order_items_id: 1,
            total_amount: 30.0,
            order_type: 'pickup',
            payment_method: 'Dinheiro',
            status: 'Confirmado',
            paid: true,
            kitchen_printed_at: null,
            delivery_printed_at: null,
            Customer: { id: 1, name: 'Cliente Reg065 Print', phone: null },
            order_items: [
                {
                    id: 1,
                    menu_item_id: 1,
                    quantity: 1,
                    unit_price: 30.0,
                    subtotal: 30.0,
                    menuItem: { id: 1, name: 'Item Reg065 Print', category: 'Temaki', price: 30.0 },
                },
            ],
        };

        const mockDb = {
            sequelize: {
                LOCK: { UPDATE: 'UPDATE' },
                async transaction(fn) {
                    return fn({ LOCK: { UPDATE: 'UPDATE' } });
                },
            },
            Order: {
                async findAll() {
                    return [mockOrder];
                },
                async update(fields) {
                    Object.assign(mockOrder, fields);
                    return [1];
                },
            },
            Order_dispatch_lock: {
                async create(data) {
                    if (lockRows.has(data.signature_hash)) {
                        const dupErr = new Error('Duplicate signature_hash');
                        dupErr.name = 'SequelizeUniqueConstraintError';
                        throw dupErr;
                    }
                    const row = {
                        ...data,
                        id: lockRows.size + 1,
                        async update(fields) {
                            Object.assign(row, fields);
                            return row;
                        },
                    };
                    lockRows.set(data.signature_hash, row);
                    return row;
                },
                async findOne({ where }) {
                    return lockRows.get(where.signature_hash) || null;
                },
                async findAll({ where }) {
                    return Array.from(lockRows.values()).filter(
                        (r) =>
                            Number(r.order_id) === Number(where.order_id) &&
                            r.channel === where.channel
                    );
                },
                async update(fields, { where }) {
                    const row = lockRows.get(where.signature_hash);
                    if (!row) return [0];
                    Object.assign(row, fields);
                    return [1];
                },
            },
        };

        await printSocket.closePrintSocket();
        const httpSrv = http.createServer((_req, res) => {
            res.writeHead(200);
            res.end('ok');
        });
        await new Promise((resolve) => httpSrv.listen(0, '127.0.0.1', resolve));
        const port = httpSrv.address().port;

        let c1;
        let c2;
        try {
            printSocket.initPrintSocket(httpSrv, { tokenResolver: () => 'tok_reg065' });
            const receivedC1 = [];
            const receivedC2 = [];
            c1 = ioClient(`http://127.0.0.1:${port}`, { auth: { token: 'tok_reg065' }, transports: ['websocket'] });
            c2 = ioClient(`http://127.0.0.1:${port}`, { auth: { token: 'tok_reg065' }, transports: ['websocket'] });
            c1.on('print:job', (j) => receivedC1.push(j));
            c2.on('print:job', (j) => receivedC2.push(j));
            await new Promise((r) => setTimeout(r, 120));

            const localPrintServices = new PrintServices({
                orderServices: {
                    async getOrderWithDetailsById(orderId) {
                        return Number(orderId) === 965 ? mockOrder : null;
                    },
                },
                storeSettingServices: {
                    async getPrinterSettings() {
                        return { default_delivery_minutes: 50, printer_paper_size_mm: '80', printer_columns: 48 };
                    },
                },
                db: mockDb,
            });
            // Simula dois disparos concorrentes (auto-print + PDV F9 com reprint: false) + getPendingPrintJobs
            await Promise.all([
                localPrintServices.dispatchOrderPrintJobs(965, { ticketTypes: ['kitchen', 'delivery'], reprint: false }),
                localPrintServices.dispatchOrderPrintJobs(965, { ticketTypes: ['kitchen', 'delivery'], reprint: false }),
            ]);
            await new Promise((r) => setTimeout(r, 120));

            const totalJobsEmitted = receivedC1.length + receivedC2.length;
            assert.equal(totalJobsEmitted, 2, `Esperava exatamente 2 jobs (1 kitchen + 1 delivery), recebeu ${totalJobsEmitted}`);
            const types = [...receivedC1, ...receivedC2].map((j) => j.ticketType).sort();
            assert.deepEqual(types, ['delivery', 'kitchen']);

            // getPendingPrintJobs não deve retornar vias que já têm lock ativo
            const pendingJobs = await localPrintServices.getPendingPrintJobs({ hoursWindow: 12 });
            const pendingForOrder = pendingJobs.filter((j) => Number(j.order && j.order.id) === 965);
            assert.equal(pendingForOrder.length, 0);

            // Somente reimpressão manual (reprint: true) libera nova impressão
            await localPrintServices.dispatchOrderPrintJobs(965, { ticketTypes: ['kitchen'], reprint: true });
            await new Promise((r) => setTimeout(r, 80));
            assert.equal(receivedC1.length + receivedC2.length, 3);
        } finally {
            if (c1) c1.disconnect();
            if (c2) c2.disconnect();
            await printSocket.closePrintSocket();
            if (typeof httpSrv.closeAllConnections === 'function') {
                httpSrv.closeAllConnections();
            }
            await new Promise((resolve) => httpSrv.close(resolve));
        }
    });

    it('PRINT-05: mesa (dine_in) imprime 1 via Cozinha, adição automática imprime apenas o novo item (sem duplicar) e reimpressão manual traz todos os itens', async () => {
        const lockRows = new Map();
        const now = new Date();
        const mesaOrder = {
            id: 970,
            customer_id: 1,
            address_id: null,
            order_date: now,
            order_items_id: 1,
            total_amount: 45.0,
            delivery_fee: 0,
            delivery_fee_to_be_arranged: false,
            delivery_address: null,
            order_type: 'dine_in',
            table_number: '04',
            status: 'Em preparo',
            payment_method: 'Pix',
            paid: false,
            notes: null,
            kitchen_printed_at: null,
            delivery_printed_at: null,
            last_print_error: null,
            createdAt: now,
            Customer: { id: 1, name: 'Lucas Mesa 04', phone: null },
            deliveryAddressRecord: null,
            order_items: [
                {
                    id: 1,
                    menu_item_id: 1,
                    quantity: 1,
                    unit_price: 45.0,
                    subtotal: 45.0,
                    notes: null,
                    menuItem: {
                        id: 1,
                        name: 'Combo Shima Start (20 peças)',
                        category: 'Combos Simples',
                        ingredients: '5 Maki, 5 Califórnia, 10 Hot Philadelphia',
                        price: 45.0,
                    },
                },
            ],
            unit_items: [],
        };

        const localOrderServices = {
            async getOrderWithDetailsById(orderId) {
                return Number(orderId) === 970 ? mesaOrder : null;
            },
            async updateRegistry(fields, id) {
                if (Number(id) !== 970) return false;
                Object.assign(mesaOrder, fields);
                return true;
            },
        };

        const localStoreSettingServices = {
            async getPrinterSettings() {
                return { default_delivery_minutes: 50, printer_paper_size_mm: '80', printer_columns: 48 };
            },
        };

        const mockDb = {
            sequelize: {
                LOCK: { UPDATE: 'UPDATE' },
                async transaction(fn) {
                    return fn({ LOCK: { UPDATE: 'UPDATE' } });
                },
            },
            Order: {
                async findAll() {
                    return [mesaOrder];
                },
                async update(fields, { where }) {
                    if (Number(where.id) !== 970) return [0];
                    Object.assign(mesaOrder, fields);
                    return [1];
                },
            },
            Order_dispatch_lock: {
                async create(data) {
                    if (lockRows.has(data.signature_hash)) {
                        const dupErr = new Error('Duplicate signature_hash');
                        dupErr.name = 'SequelizeUniqueConstraintError';
                        throw dupErr;
                    }
                    const row = {
                        ...data,
                        id: lockRows.size + 1,
                        async update(fields) {
                            Object.assign(row, fields);
                            return row;
                        },
                    };
                    lockRows.set(data.signature_hash, row);
                    return row;
                },
                async findOne({ where }) {
                    return lockRows.get(where.signature_hash) || null;
                },
                async findAll({ where }) {
                    return Array.from(lockRows.values()).filter(
                        (r) =>
                            Number(r.order_id) === Number(where.order_id) &&
                            r.channel === where.channel
                    );
                },
                async update(fields, { where }) {
                    const row = lockRows.get(where.signature_hash);
                    if (!row) return [0];
                    Object.assign(row, fields);
                    return [1];
                },
            },
        };

        const localPrintServices = new PrintServices({
            orderServices: localOrderServices,
            storeSettingServices: localStoreSettingServices,
            printSocket,
            db: mockDb,
        });

        const localController = new PrinterController({
            orderServices: localOrderServices,
            storeSettingServices: localStoreSettingServices,
            printServices: localPrintServices,
            printSocket,
        });

        const { tokenValidate } = require('../src/middlewares/jwToken.js');
        const { requireRole } = require('../src/middlewares/authorize.js');
        const { validateIdParam } = require('../src/middlewares/inputValidator.js');

        const localApp = express();
        localApp.use(express.json({ limit: '16kb' }));
        localApp.post(
            '/pedidos/:id/imprimir',
            tokenValidate,
            validateIdParam,
            requireRole('admin'),
            validateManualPrintInput,
            (req, res, next) => localController.printOrderManual(req, res, next)
        );
        localApp.use(handler404);
        localApp.use(errorHandler);

        await printSocket.closePrintSocket();
        const httpSrv = http.createServer(localApp);
        await new Promise((resolve) => httpSrv.listen(0, '127.0.0.1', resolve));
        const localUrl = `http://127.0.0.1:${httpSrv.address().port}`;

        let agentClient;
        const receivedJobs = [];
        try {
            printSocket.initPrintSocket(httpSrv, {
                tokenResolver: () => 'tok_print05',
                onPrintAck: async ({ orderId, ticketType, printedAt }) => {
                    await localPrintServices.markOrderTicketPrinted({ orderId, ticketType, printedAt });
                },
            });

            // 0) Pendentes de impressão para pedido dine_in (status Em preparo) gera APENAS 1 job kitchen (sem delivery)
            const pendingMesa = await localPrintServices.getPendingPrintJobs({ hoursWindow: 12 });
            assert.equal(pendingMesa.length, 1, `Pedido dine_in pendente deve gerar apenas 1 via (kitchen), gerou ${pendingMesa.length}`);
            assert.equal(pendingMesa[0].ticketType, 'kitchen');
            assert.equal(pendingMesa[0].isAddition, false);

            agentClient = ioClient(localUrl, {
                auth: { token: 'tok_print05' },
                reconnection: false,
                transports: ['websocket'],
            });
            await new Promise((resolve) => {
                agentClient.on('connect', () => {
                    agentClient.emit('agent:hello', { mode: 'mock', paperSizeMm: '80', columns: 48 });
                    setTimeout(resolve, 40);
                });
            });
            agentClient.on('print:job', (job) => {
                receivedJobs.push(job);
                agentClient.emit('print:ack', {
                    jobId: job.jobId,
                    orderId: job.order.id,
                    ticketType: job.ticketType,
                    printedAt: new Date().toISOString(),
                });
            });

            // 1) Abertura da mesa -> 1 via kitchen (isAddition: false, R$ 45,00)
            await localPrintServices.dispatchOrderPrintJobs(970, {
                ticketTypes: ['kitchen'],
                reprint: false,
            });
            await new Promise((r) => setTimeout(r, 80));
            assert.equal(receivedJobs.length, 1);
            assert.equal(receivedJobs[0].ticketType, 'kitchen');
            assert.equal(receivedJobs[0].isAddition, false);
            assert.equal(receivedJobs[0].items.length, 1);
            assert.equal(receivedJobs[0].order.total_amount, 45);

            // 2) Adição de 2x Coca-Cola na mesma comanda (2 disparos concorrentes devem emitir exatamente 1 cupom só do novo item)
            const addedCola = {
                quantity: 2,
                name: 'Coca-Cola Lata 350ml',
                category: 'Bebidas',
                ingredients: null,
                unit_price: 6.0,
                subtotal: 12.0,
                notes: 'Com gelo',
            };
            mesaOrder.order_items.push({
                id: 2,
                menu_item_id: 5,
                quantity: 2,
                unit_price: 6.0,
                subtotal: 12.0,
                notes: 'Com gelo',
                menuItem: { id: 5, name: 'Coca-Cola Lata 350ml', category: 'Bebidas', ingredients: null, price: 6.0 },
            });
            mesaOrder.total_amount = 57.0;

            assert.equal(
                typeof localPrintServices.dispatchOrderAdditionPrintJob,
                'function',
                'PrintServices deve expor dispatchOrderAdditionPrintJob'
            );
            await Promise.all([
                localPrintServices.dispatchOrderAdditionPrintJob(970, {
                    addedItems: [addedCola],
                    additionNote: 'Com gelo',
                }),
                localPrintServices.dispatchOrderAdditionPrintJob(970, {
                    addedItems: [addedCola],
                    additionNote: 'Com gelo',
                }),
            ]);
            await new Promise((r) => setTimeout(r, 80));

            assert.equal(receivedJobs.length, 2, 'Adição concorrente deve emitir exatamente 1 novo cupom');
            const additionJob = receivedJobs[1];
            assert.equal(additionJob.ticketType, 'kitchen');
            assert.equal(additionJob.isAddition, true);
            assert.equal(additionJob.items.length, 1);
            assert.equal(additionJob.items[0].name, 'Coca-Cola Lata 350ml');
            assert.equal(additionJob.items[0].quantity, 2);
            assert.equal(additionJob.items[0].notes, 'Com gelo');
            assert.equal(additionJob.order.total_amount, 12);
            assert.equal(additionJob.order.comanda_total_amount, 57);
            assert.ok(String(additionJob.order.notes || '').includes('[NOVO PEDIDO NA COMANDA #970]'));

            // 3) Reimpressão manual via POST /pedidos/970/imprimir -> 200 com comanda completa (todos os itens)
            const reprintRes = await fetch(`${localUrl}/pedidos/970/imprimir`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${adminToken}`,
                },
                body: JSON.stringify({ ticketType: 'kitchen', reprint: true }),
            });
            assert.equal(reprintRes.status, 200);
            assert.equal(receivedJobs.length, 3);
            const fullReprintJob = receivedJobs[2];
            assert.equal(fullReprintJob.ticketType, 'kitchen');
            assert.equal(fullReprintJob.reprint, true);
            assert.equal(fullReprintJob.isAddition, false);
            assert.equal(fullReprintJob.items.length, 2);
            assert.equal(fullReprintJob.order.total_amount, 57);
        } finally {
            if (agentClient) agentClient.disconnect();
            await printSocket.closePrintSocket();
            if (typeof httpSrv.closeAllConnections === 'function') {
                httpSrv.closeAllConnections();
            }
            await new Promise((resolve) => httpSrv.close(resolve));
        }
    });

    it('PRINT-06: buildPrintJobPayload preserva subtotal dos itens, exibe discount_amount, linha Desconto: -R$ X,XX e troco sobre total líquido', () => {
        const discountedOrder = {
            ...state.orders[0],
            id: 971,
            delivery_fee: 8.0,
            discount_amount: 10.0,
            total_amount: 55.0, // 57 itens + 8 frete - 10 desconto
            payment_method: 'Dinheiro',
            change_for: 100.0,
            notes: 'Sem cebola',
        };
        const job = buildPrintJobPayload(discountedOrder, { ticketType: 'delivery', reprint: false });
        assert.equal(job.order.subtotal_items, 57);
        assert.equal(job.order.delivery_fee, 8);
        assert.equal(job.order.discount_amount, 10);
        assert.equal(job.order.total_amount, 55);
        assert.equal(job.order.change_to_return, 45);
        assert.ok(String(job.order.notes || '').includes('Desconto: -R$ 10,00'));

        // Fallback sem order_items (Menu_item legado): subtotal recupera +discount_amount
        const legacyDiscountOrder = {
            ...discountedOrder,
            order_items: [],
            Menu_item: { id: 1, name: 'Combo Shima', category: 'Combos', price: 57.0 },
        };
        const legacyJob = buildPrintJobPayload(legacyDiscountOrder, { ticketType: 'kitchen' });
        assert.equal(legacyJob.order.subtotal_items, 57);
        assert.equal(legacyJob.order.discount_amount, 10);
        assert.equal(legacyJob.order.total_amount, 55);

        // Sem desconto -> discount_amount === 0 e notes inalterado
        const noDiscountJob = buildPrintJobPayload(
            { ...state.orders[0], discount_amount: 0, notes: 'Sem gergelim' },
            { ticketType: 'kitchen' }
        );
        assert.equal(noDiscountJob.order.discount_amount, 0);
        assert.equal(noDiscountJob.order.notes, 'Sem gergelim');
    });

    it('PRINT-07: comanda impressa antes do pagamento ou com saldo parcial pendente exibe forma de pagamento "Não confirmada" e destaca diferença pendente', () => {
        // 1) Comanda impressa antes do pagamento (paid: false) -> payment_method: 'Não confirmada'
        const unpaidOrder = {
            ...state.orders[0],
            id: 972,
            paid: false,
            payment_method: 'Não confirmada',
            total_amount: 38.0,
            delivery_fee: 0,
            discount_amount: 0,
            notes: null,
        };
        const unpaidJob = buildPrintJobPayload(unpaidOrder, { ticketType: 'kitchen', reprint: false });
        assert.equal(unpaidJob.order.paid, false);
        assert.equal(unpaidJob.order.payment_method, 'Não confirmada');
        assert.equal(unpaidJob.order.paid_amount, 0);
        assert.equal(unpaidJob.order.pending_amount, 38);

        // Mesmo que um pedido legado não pago tenha 'Pix' gravado no banco, com paid: false imprime 'Não confirmada'
        const legacyUnpaidJob = buildPrintJobPayload(
            { ...unpaidOrder, payment_method: 'Pix' },
            { ticketType: 'kitchen', reprint: false }
        );
        assert.equal(legacyUnpaidJob.order.payment_method, 'Não confirmada');
        assert.equal(legacyUnpaidJob.order.paid, false);

        // 2) Comanda já paga parcialmente (R$ 48,00) que recebeu novo item (+R$ 29,50 -> total R$ 77,50)
        const partialOrder = {
            ...state.orders[0],
            id: 973,
            paid: false,
            payment_method: 'Não confirmada',
            total_amount: 77.5,
            delivery_fee: 10.0,
            discount_amount: 0,
            notes: 'Sem cebolinha',
        };
        const partialJob = buildPrintJobPayload(partialOrder, {
            ticketType: 'kitchen',
            reprint: true,
            paidAmount: 48.0,
        });
        assert.equal(partialJob.order.paid, false);
        assert.equal(partialJob.order.payment_method, 'Não confirmada');
        assert.equal(partialJob.order.paid_amount, 48);
        assert.equal(partialJob.order.pending_amount, 29.5);
        assert.ok(
            String(partialJob.order.notes || '').includes('Pagamento pendente: falta R$ 29,50 (já pago R$ 48,00)'),
            `Notas deveriam destacar pagamento pendente, recebeu: ${partialJob.order.notes}`
        );

        // 3) Comanda totalmente quitada no fechamento -> exibe forma escolhida e paid: true
        const paidOrder = {
            ...state.orders[0],
            id: 974,
            paid: true,
            payment_method: 'Pix',
            total_amount: 77.5,
            delivery_fee: 10.0,
            discount_amount: 0,
            notes: 'Sem cebolinha',
        };
        const paidJob = buildPrintJobPayload(paidOrder, { ticketType: 'delivery', reprint: false });
        assert.equal(paidJob.order.paid, true);
        assert.equal(paidJob.order.payment_method, 'Pix');
        assert.equal(paidJob.order.pending_amount, 0);
        assert.equal(String(paidJob.order.notes || '').includes('Pagamento pendente'), false);
    });

    it('REG-073: skip_auto_print elimina dupla impressão na finalização/edição PDV (POST/PUT + /imprimir), ignora para não-admin e timeout de ack não libera duplicata', async () => {
        const OrderController = require('../src/controller/OrderController.js');
        const {
            validateCreateOrderInput,
            validateUpdateOrderInput,
        } = require('../src/middlewares/inputValidator.js');

        const lockRows = new Map();
        const ordersMap = new Map();
        let nextOrderId = 980;
        const menuItemsCatalog = new Map([
            [1, { id: 1, name: 'Yakisoba Clássico', category: 'Yakisobas', ingredients: 'Macarrão, legumes', price: 38.0, stock: 50 }],
            [2, { id: 2, name: 'Temaki Salmão', category: 'Temakis', ingredients: 'Salmão, arroz', price: 29.5, stock: 50 }],
        ]);
        const customersCatalog = new Map([
            [99, { id: 99, name: 'Admin Shima', phone: null, role: 'admin', toJSON() { return this; } }],
            [1, { id: 1, name: 'Cliente Comum', phone: null, role: 'user', toJSON() { return this; } }],
        ]);

        const makeMenuRow = (m) => ({
            ...m,
            async update(fields) {
                Object.assign(m, fields);
                return this;
            },
        });

        const makeOrderRow = (o) => ({
            ...o,
            toJSON() {
                return { ...o };
            },
            async update(fields) {
                Object.assign(o, fields);
                return this;
            },
        });

        const mockDb = {
            sequelize: {
                LOCK: { UPDATE: 'UPDATE' },
                async transaction(fn) {
                    return fn({ LOCK: { UPDATE: 'UPDATE' } });
                },
            },
            Customer: {
                async findByPk(cid) {
                    return customersCatalog.get(Number(cid)) || null;
                },
            },
            Menu_item: {
                async findAll({ where }) {
                    const ids = Array.isArray(where.id) ? where.id : [where.id];
                    return ids
                        .map((id) => menuItemsCatalog.get(Number(id)))
                        .filter(Boolean)
                        .map(makeMenuRow);
                },
            },
            Order: {
                async findByPk(oid) {
                    const found = ordersMap.get(Number(oid));
                    return found ? makeOrderRow(found) : null;
                },
                async findAll() {
                    return Array.from(ordersMap.values()).filter(
                        (o) =>
                            (o.status === 'Confirmado' || (o.status === 'Em preparo' && o.order_type === 'dine_in')) &&
                            (!o.kitchen_printed_at || !o.delivery_printed_at)
                    );
                },
                async update(fields, { where }) {
                    const found = ordersMap.get(Number(where.id));
                    if (!found) return [0];
                    Object.assign(found, fields);
                    return [1];
                },
            },
            Order_item: {
                async findAll({ where }) {
                    const found = ordersMap.get(Number(where.order_id));
                    return found ? found.order_items : [];
                },
                async destroy({ where }) {
                    const found = ordersMap.get(Number(where.order_id));
                    if (found) found.order_items = [];
                    return 1;
                },
                async bulkCreate(rows) {
                    const built = rows.map((r, i) => ({
                        id: i + 1,
                        ...r,
                        menuItem: menuItemsCatalog.get(Number(r.menu_item_id)) || null,
                        toJSON() {
                            return { id: this.id, ...r };
                        },
                    }));
                    if (rows[0]) {
                        const found = ordersMap.get(Number(rows[0].order_id));
                        if (found) found.order_items = built;
                    }
                    return built;
                },
            },
            Order_unit_item: {
                async findAll() {
                    return [];
                },
            },
            Order_dispatch_lock: {
                async create(data) {
                    if (lockRows.has(data.signature_hash)) {
                        const dupErr = new Error('Duplicate signature_hash');
                        dupErr.name = 'SequelizeUniqueConstraintError';
                        throw dupErr;
                    }
                    const row = {
                        ...data,
                        id: lockRows.size + 1,
                        async update(fields) {
                            Object.assign(row, fields);
                            return row;
                        },
                    };
                    lockRows.set(data.signature_hash, row);
                    return row;
                },
                async findOne({ where }) {
                    return lockRows.get(where.signature_hash) || null;
                },
                async findAll({ where }) {
                    return Array.from(lockRows.values()).filter(
                        (r) =>
                            Number(r.order_id) === Number(where.order_id) &&
                            r.channel === where.channel
                    );
                },
                async update(fields, { where }) {
                    const row = lockRows.get(where.signature_hash);
                    if (!row) return [0];
                    Object.assign(row, fields);
                    return [1];
                },
            },
        };

        const localOrderServices = {
            async getOrderWithDetailsById(orderId) {
                const found = ordersMap.get(Number(orderId));
                if (!found) return null;
                return {
                    ...found,
                    Customer: customersCatalog.get(Number(found.customer_id)) || { id: found.customer_id, name: 'Cliente', phone: null },
                    order_items: (found.order_items || []).map((oi) => ({
                        ...oi,
                        menuItem: menuItemsCatalog.get(Number(oi.menu_item_id)) || oi.menuItem || null,
                    })),
                    unit_items: [],
                };
            },
            async createRegistry(data) {
                const id = nextOrderId++;
                const record = {
                    id,
                    ...data,
                    kitchen_printed_at: null,
                    delivery_printed_at: null,
                    last_print_error: null,
                    createdAt: new Date(),
                    order_items: [],
                    unit_items: [],
                };
                ordersMap.set(id, record);
                return makeOrderRow(record);
            },
            async updateRegistry(fields, oid) {
                const found = ordersMap.get(Number(oid));
                if (!found) return false;
                Object.assign(found, fields);
                return true;
            },
        };

        const localStoreSettings = {
            async getPrinterSettings() {
                return { default_delivery_minutes: 50, printer_paper_size_mm: '80', printer_columns: 48 };
            },
        };

        const localCashRegister = {
            async requireOpenCashRegister() {
                return { id: 1, status: 'open' };
            },
            async reverseOrderMovements() {
                return 0;
            },
            async recordOrderPaymentsIfOpen() {
                return [];
            },
        };

        const origTx = dataSource.sequelize.transaction;
        const origCustFind = dataSource.Customer.findByPk;
        const origMenuFindAll = dataSource.Menu_item.findAll;
        const origOrderFindPk = dataSource.Order.findByPk;
        const origOrderUpdate = dataSource.Order.update;
        const origOrderItemFindAll = dataSource.Order_item.findAll;
        const origOrderItemDestroy = dataSource.Order_item.destroy;
        const origOrderItemBulk = dataSource.Order_item.bulkCreate;
        const origUnitFindAll = dataSource.Order_unit_item.findAll;

        await printSocket.closePrintSocket();
        const localPrintServices = new PrintServices({
            orderServices: localOrderServices,
            storeSettingServices: localStoreSettings,
            printSocket,
            db: mockDb,
        });
        const localPrinterCtrl = new PrinterController({
            orderServices: localOrderServices,
            storeSettingServices: localStoreSettings,
            printServices: localPrintServices,
            printSocket,
        });
        const localOrderCtrl = new OrderController({
            printServices: localPrintServices,
            storeSettingServices: localStoreSettings,
            cashRegisterServices: localCashRegister,
        });
        localOrderCtrl.entityService = localOrderServices;

        const { tokenValidate } = require('../src/middlewares/jwToken.js');
        const { requireRole } = require('../src/middlewares/authorize.js');
        const { validateIdParam } = require('../src/middlewares/inputValidator.js');

        const localApp = express();
        localApp.use(express.json({ limit: '16kb' }));
        localApp.post('/pedidos', tokenValidate, validateCreateOrderInput, (req, res, next) =>
            localOrderCtrl.createData(req, res, next)
        );
        localApp.put('/pedidos/:id', tokenValidate, validateIdParam, requireRole('admin'), validateUpdateOrderInput, (req, res, next) =>
            localOrderCtrl.updateData(req, res, next)
        );
        localApp.post('/pedidos/:id/imprimir', tokenValidate, validateIdParam, requireRole('admin'), validateManualPrintInput, (req, res, next) =>
            localPrinterCtrl.printOrderManual(req, res, next)
        );
        localApp.use(handler404);
        localApp.use(errorHandler);

        const httpSrv = http.createServer(localApp);
        let agentClient;
        let autoAckEnabled = true;

        try {
            dataSource.sequelize.transaction = mockDb.sequelize.transaction;
            dataSource.Customer.findByPk = mockDb.Customer.findByPk;
            dataSource.Menu_item.findAll = mockDb.Menu_item.findAll;
            dataSource.Order.findByPk = mockDb.Order.findByPk;
            dataSource.Order.update = mockDb.Order.update;
            dataSource.Order_item.findAll = mockDb.Order_item.findAll;
            dataSource.Order_item.destroy = mockDb.Order_item.destroy;
            dataSource.Order_item.bulkCreate = mockDb.Order_item.bulkCreate;
            dataSource.Order_unit_item.findAll = mockDb.Order_unit_item.findAll;

            printSocket.initPrintSocket(httpSrv, {
                tokenResolver: () => 'tok_reg073',
                onPrintAck: async ({ orderId, ticketType, printedAt }) => {
                    await localPrintServices.markOrderTicketPrinted({ orderId, ticketType, printedAt });
                },
                onPrintError: async ({ orderId, ticketType, errorMessage }) => {
                    await localPrintServices.recordOrderPrintError({ orderId, ticketType, errorMessage });
                },
            });
            await new Promise((resolve) => httpSrv.listen(0, '127.0.0.1', resolve));
            const localUrl = `http://127.0.0.1:${httpSrv.address().port}`;

            const receivedJobs = [];
            agentClient = ioClient(localUrl, {
                auth: { token: 'tok_reg073' },
                reconnection: false,
                transports: ['websocket'],
            });
            await new Promise((resolve) => {
                agentClient.on('connect', () => {
                    agentClient.emit('agent:hello', { mode: 'mock', paperSizeMm: '80', columns: 48 });
                    setTimeout(resolve, 40);
                });
            });
            agentClient.on('print:job', (job) => {
                receivedJobs.push(job);
                if (autoAckEnabled) {
                    agentClient.emit('print:ack', {
                        jobId: job.jobId,
                        orderId: job.order.id,
                        ticketType: job.ticketType,
                        printedAt: new Date().toISOString(),
                    });
                }
            });

            // (a) Novo pedido PDV Confirmado com skip_auto_print: true + POST /imprimir (reprint: false) -> exatamente 2 jobs (1 kitchen + 1 delivery)
            const createNewRes = await fetch(`${localUrl}/pedidos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                body: JSON.stringify({
                    origin: 'pdv',
                    customer_id: 1,
                    order_type: 'pickup',
                    payment_method: 'Pix',
                    status: 'Confirmado',
                    paid: true,
                    skip_auto_print: true,
                    order_items: [{ menu_item_id: 1, quantity: 1 }],
                }),
            });
            assert.equal(createNewRes.status, 201);
            const orderNew = await createNewRes.json();
            await new Promise((r) => setTimeout(r, 60));
            assert.equal(
                receivedJobs.filter((j) => j.order.id === orderNew.id).length,
                0,
                'POST /pedidos com skip_auto_print: true não deve disparar auto-print em paralelo'
            );

            const printNewRes = await fetch(`${localUrl}/pedidos/${orderNew.id}/imprimir`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                body: JSON.stringify({ ticketType: 'both', reprint: false }),
            });
            assert.equal(printNewRes.status, 200);
            const jobsOrderNew = receivedJobs.filter((j) => j.order.id === orderNew.id);
            assert.equal(jobsOrderNew.length, 2, 'Finalizar e Imprimir pedido novo deve emitir exatamente 2 vias (kitchen + delivery)');

            // (b) Pedido criado sem pagamento (Em preparo) -> finalizado via PUT (Confirmado, skip_auto_print: true) + POST /imprimir (reprint: true) -> exatamente 2 vias (nunca 4!)
            const createUnpaidRes = await fetch(`${localUrl}/pedidos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                body: JSON.stringify({
                    origin: 'pdv',
                    customer_id: 1,
                    order_type: 'pickup',
                    payment_method: 'Não confirmada',
                    status: 'Em preparo',
                    paid: false,
                    order_items: [{ menu_item_id: 1, quantity: 1 }],
                }),
            });
            assert.equal(createUnpaidRes.status, 201);
            const orderUnpaid = await createUnpaidRes.json();
            await new Promise((r) => setTimeout(r, 40));
            assert.equal(receivedJobs.filter((j) => j.order.id === orderUnpaid.id).length, 0);

            const finalizePutRes = await fetch(`${localUrl}/pedidos/${orderUnpaid.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                body: JSON.stringify({
                    order_type: 'pickup',
                    payment_method: 'Pix',
                    status: 'Confirmado',
                    paid: true,
                    require_open_cash_register: true,
                    skip_auto_print: true,
                    order_items: [{ menu_item_id: 1, quantity: 1 }],
                }),
            });
            assert.equal(finalizePutRes.status, 200);
            const finalizePrintRes = await fetch(`${localUrl}/pedidos/${orderUnpaid.id}/imprimir`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                body: JSON.stringify({ ticketType: 'both', reprint: true }),
            });
            assert.equal(finalizePrintRes.status, 200);
            await new Promise((r) => setTimeout(r, 60));
            const jobsOrderUnpaid = receivedJobs.filter((j) => j.order.id === orderUnpaid.id);
            assert.equal(
                jobsOrderUnpaid.length,
                2,
                `Finalizar pedido editado (Em preparo -> Confirmado) com F9 deve imprimir exatamente 2 vias (1 kitchen + 1 delivery), recebeu ${jobsOrderUnpaid.length}`
            );

            // (c) Edição adicionando novo item com skip_auto_print: true + POST /imprimir (reprint: true) -> 0 adições duplicadas + 1 conjunto completo (2 vias)
            const beforeAddCount = receivedJobs.filter((j) => j.order.id === orderUnpaid.id).length;
            const addWithSkipRes = await fetch(`${localUrl}/pedidos/${orderUnpaid.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                body: JSON.stringify({
                    order_type: 'pickup',
                    payment_method: 'Não confirmada',
                    status: 'Em preparo',
                    paid: false,
                    skip_auto_print: true,
                    order_items: [
                        { menu_item_id: 1, quantity: 1 },
                        { menu_item_id: 2, quantity: 1 },
                    ],
                }),
            });
            assert.equal(addWithSkipRes.status, 200);
            const reprintAfterAddRes = await fetch(`${localUrl}/pedidos/${orderUnpaid.id}/imprimir`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                body: JSON.stringify({ ticketType: 'both', reprint: true }),
            });
            assert.equal(reprintAfterAddRes.status, 200);
            await new Promise((r) => setTimeout(r, 60));
            const jobsAfterAddSkip = receivedJobs.filter((j) => j.order.id === orderUnpaid.id).slice(beforeAddCount);
            assert.equal(
                jobsAfterAddSkip.length,
                2,
                `Adicionar item + F9 deve imprimir apenas 1 comanda completa (2 vias), sem ticket de adição duplicado; recebeu ${jobsAfterAddSkip.length}`
            );
            assert.equal(jobsAfterAddSkip.some((j) => j.isAddition === true), false);

            // E sem skip_auto_print (ex.: Salvar na Mesa), PUT adicionando item continua disparando 1 via Cozinha de adição
            const beforeAutoAdd = receivedJobs.filter((j) => j.order.id === orderUnpaid.id).length;
            const addNoSkipRes = await fetch(`${localUrl}/pedidos/${orderUnpaid.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                body: JSON.stringify({
                    order_items: [
                        { menu_item_id: 1, quantity: 1 },
                        { menu_item_id: 2, quantity: 2 },
                    ],
                }),
            });
            assert.equal(addNoSkipRes.status, 200);
            await new Promise((r) => setTimeout(r, 60));
            const jobsAutoAdd = receivedJobs.filter((j) => j.order.id === orderUnpaid.id).slice(beforeAutoAdd);
            assert.equal(jobsAutoAdd.length, 1);
            assert.equal(jobsAutoAdd[0].ticketType, 'kitchen');
            assert.equal(jobsAutoAdd[0].isAddition, true);

            // (d) Cliente comum (não-admin) enviando skip_auto_print: true tem o campo ignorado -> auto-print continua disparando
            const userOrderRes = await fetch(`${localUrl}/pedidos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
                body: JSON.stringify({
                    order_type: 'pickup',
                    payment_method: 'Dinheiro',
                    skip_auto_print: true,
                    order_items: [{ menu_item_id: 1, quantity: 1 }],
                }),
            });
            assert.equal(userOrderRes.status, 201);
            const userOrder = await userOrderRes.json();
            await new Promise((r) => setTimeout(r, 80));
            assert.equal(
                receivedJobs.filter((j) => j.order.id === userOrder.id).length,
                2,
                'skip_auto_print deve ser ignorado para cliente não-admin (auto-print continua ativo)'
            );

            // (e) Timeout de waitAckMs mantém lock em in_progress (não marca failed nem reemite em getPendingPrintJobs)
            autoAckEnabled = false;
            const timeoutOrder = await localOrderServices.createRegistry({
                customer_id: 1,
                order_date: new Date(),
                order_items_id: 1,
                total_amount: 38.0,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'pickup',
                status: 'Confirmado',
                payment_method: 'Pix',
                paid: true,
            });
            const timeoutOut = await localPrintServices.dispatchOrderPrintJobs(timeoutOrder.id, {
                ticketTypes: ['kitchen'],
                reprint: false,
                waitAckMs: 60,
            });
            assert.equal(timeoutOut.results[0].ok, false);
            assert.equal(timeoutOut.results[0].timeout, true);

            const pendingAfterTimeout = await localPrintServices.getPendingPrintJobs({ hoursWindow: 12 });
            assert.equal(
                pendingAfterTimeout.some((j) => j.order.id === timeoutOrder.id && j.ticketType === 'kitchen'),
                false,
                'Timeout de ack de job já emitido não pode marcar lock como failed nem liberar duplicata em getPendingPrintJobs'
            );
        } finally {
            dataSource.sequelize.transaction = origTx;
            dataSource.Customer.findByPk = origCustFind;
            dataSource.Menu_item.findAll = origMenuFindAll;
            dataSource.Order.findByPk = origOrderFindPk;
            dataSource.Order.update = origOrderUpdate;
            dataSource.Order_item.findAll = origOrderItemFindAll;
            dataSource.Order_item.destroy = origOrderItemDestroy;
            dataSource.Order_item.bulkCreate = origOrderItemBulk;
            dataSource.Order_unit_item.findAll = origUnitFindAll;
            if (agentClient) agentClient.disconnect();
            await printSocket.closePrintSocket();
            if (typeof httpSrv.closeAllConnections === 'function') {
                httpSrv.closeAllConnections();
            }
            await new Promise((resolve) => httpSrv.close(resolve));
        }
    });

    it('PRINT-08: comanda não paga traz payment_display_label "Não pago", personalizações em bullets, adicionais itemizados e pré-conta consolidada de mesa', () => {
        const { buildTablePreBillPayload } = require('../src/services/PrintServices.js');

        // 1) Comanda individual não paga com personalizações + adicionais avulsos
        const customUnpaidOrder = {
            ...state.orders[0],
            id: 985,
            paid: false,
            payment_method: 'Não confirmada',
            total_amount: 100.9,
            delivery_fee: 0,
            discount_amount: 0,
            notes: 'Sem cebolinha | Adicionais: 2x Molho tarê (R$ 6,00)',
            order_items: [
                {
                    id: 1,
                    quantity: 1,
                    unit_price: 94.9,
                    subtotal: 94.9,
                    notes: 'doritos no hot',
                    menuItem: { id: 10, name: 'Combo Shima Hot (30 peças)', category: 'Combos Classic' },
                    customizations: [
                        {
                            group_label: '10 Hot Alho-Poró',
                            customization_type: 'swap',
                            selected_option_name: 'Doritos',
                            subtotal: 0,
                        },
                        {
                            group_label: '5 Hot Geleia',
                            customization_type: 'remove',
                            subtotal: 0,
                        },
                    ],
                },
            ],
            order_addons: [
                { name: 'Molho tarê', quantity: 2, unit_price: 3.0, subtotal: 6.0 },
            ],
        };

        const job = buildPrintJobPayload(customUnpaidOrder, { ticketType: 'delivery', reprint: true });
        assert.equal(job.order.paid, false);
        assert.equal(job.order.payment_method, 'Não confirmada');
        assert.equal(job.order.payment_display_label, 'Não pago');
        assert.equal(job.items.length, 2, 'Deve conter o combo + o adicional itemizado');
        assert.ok(
            String(job.items[0].notes || '').includes('doritos no hot'),
            `Item notes deve preservar observação livre do item, recebeu: ${job.items[0].notes}`
        );
        assert.ok(
            String(job.items[0].notes || '').includes('10 Hot Alho-Poró -> TROCAR p/ Doritos'),
            `Item notes deve incluir diff de personalização, recebeu: ${job.items[0].notes}`
        );
        assert.ok(
            String(job.items[0].notes || '').includes('5 Hot Geleia -> SEM complemento'),
            `Item notes deve incluir remoção de complemento, recebeu: ${job.items[0].notes}`
        );
        assert.equal(job.items[1].name, 'Molho tarê');
        assert.equal(job.items[1].quantity, 2);
        assert.equal(job.items[1].subtotal, 6.0);
        assert.equal(
            String(job.order.notes || '').includes('Adicionais: 2x Molho tarê'),
            false,
            'Cláusula redundante de Adicionais nas notas deve ser removida quando order_addons está itemizado'
        );
        assert.ok(String(job.order.notes || '').includes('Sem cebolinha'));

        // 2) Pré-conta consolidada de mesa com 2 pedidos em aberto (paid: false -> isPreBill: true, payment_display_label: 'Não pago')
        const tableOrder1 = {
            id: 986,
            order_type: 'dine_in',
            table_number: '7',
            paid: false,
            payment_method: 'Não confirmada',
            total_amount: 69.9,
            discount_amount: 0,
            Customer: { name: 'João Mesa 7' },
            order_items: [
                {
                    quantity: 1,
                    unit_price: 69.9,
                    subtotal: 69.9,
                    menuItem: { name: 'Combo Shima Mix' },
                },
            ],
        };
        const tableOrder2 = {
            id: 987,
            order_type: 'dine_in',
            table_number: '7',
            paid: false,
            payment_method: 'Não confirmada',
            total_amount: 10.0,
            discount_amount: 0,
            Customer: { name: 'Maria Mesa 7' },
            order_items: [],
            order_addons: [
                { name: 'Molho tarê', quantity: 2, unit_price: 3.0, subtotal: 6.0 },
                { name: 'Gengibre', quantity: 1, unit_price: 4.0, subtotal: 4.0 },
            ],
        };

        const preBillJob = buildTablePreBillPayload('7', [tableOrder1, tableOrder2], { paid: false });
        assert.equal(preBillJob.ticketType, 'delivery');
        assert.equal(preBillJob.isPreBill, true);
        assert.equal(preBillJob.order.paid, false);
        assert.equal(preBillJob.order.payment_method, 'Não confirmada');
        assert.equal(preBillJob.order.payment_display_label, 'Não pago');
        assert.deepEqual(preBillJob.order.consolidated_order_ids, [986, 987]);
        assert.equal(preBillJob.order.total_amount, 79.9);
        assert.equal(preBillJob.items.length, 3);
        assert.ok(String(preBillJob.order.notes || '').includes('Pré-conta consolidada — Pedidos #986, #987'));

        // 3) Comprovante consolidado de mesa após pagamento (paid: true -> isPreBill: false, payment_display_label: 'Pix')
        const paidBillJob = buildTablePreBillPayload('7', [tableOrder1, tableOrder2], {
            paid: true,
            paymentMethod: 'Pix',
        });
        assert.equal(paidBillJob.isPreBill, false);
        assert.equal(paidBillJob.order.paid, true);
        assert.equal(paidBillJob.order.payment_display_label, 'Pix');
        assert.equal(paidBillJob.order.pending_amount, 0);
    });

    it('PRINT-09: comanda da cozinha (novo, adição e reimpressão) reescreve itens do combo/Yakisoba inline via kitchen_pieces sem repetir bullets e mantém via delivery intacta', () => {
        const comboOrder = {
            ...state.orders[0],
            id: 990,
            paid: true,
            payment_method: 'Pix',
            total_amount: 141.0,
            delivery_fee: 0,
            discount_amount: 0,
            notes: null,
            order_items: [
                {
                    id: 1,
                    quantity: 1,
                    unit_price: 84.0,
                    subtotal: 84.0,
                    notes: 'doritos no hot',
                    menuItem: {
                        id: 10,
                        name: 'Combo Shima Hot (30 peças)',
                        category: 'Combos Premium',
                        ingredients:
                            '10 Hot Gambei Couve Frita, 10 Hot Alho-Poró, 5 Hot Cenoura Frita, 5 Hot Geleia (opcional)',
                    },
                    customizations: [
                        {
                            group_label: '10 Hot Gambei',
                            customization_type: 'swap',
                            original_option_name: 'Gambei',
                            selected_option_name: 'Doritos',
                            subtotal: 0,
                        },
                        {
                            group_label: '5 Hot Geleia',
                            customization_type: 'remove',
                            original_option_name: 'Geleia de morango',
                            subtotal: 0,
                        },
                        {
                            customization_type: 'extra_piece',
                            selected_option_name: 'Doritos',
                            quantity: 2,
                            subtotal: 2.0,
                        },
                    ],
                },
                {
                    id: 2,
                    quantity: 1,
                    unit_price: 57.0,
                    subtotal: 57.0,
                    notes: null,
                    menuItem: {
                        id: 11,
                        name: 'Combo Shima Mix (20 peças)',
                        category: 'Combos Simples',
                        ingredients: '5 Sushi, 5 Joy Cream, 5 Uramaki Skin, 5 Hot',
                    },
                    customizations: [
                        {
                            group_label: '5 Joy Cream Cheese',
                            customization_type: 'paid_group_topping',
                            original_option_name: 'Cream cheese',
                            selected_option_name: 'Doritos',
                            subtotal: 5.0,
                        },
                    ],
                },
            ],
        };

        // 1) Via Cozinha: peças reescritas inline com highlighted:true, sem bullets duplicados, preservando obs livre
        const kitchenJob = buildPrintJobPayload(comboOrder, { ticketType: 'kitchen', reprint: false });
        assert.equal(kitchenJob.items.length, 2);
        assert.deepEqual(kitchenJob.items[0].kitchen_pieces, [
            { text: '10 Hot Doritos [ALTERADO]', highlighted: true },
            { text: '10 Hot Alho-Poró', highlighted: false },
            { text: '5 Hot Cenoura Frita', highlighted: false },
            { text: '5 Hot (SEM complemento) [ALTERADO]', highlighted: true },
            { text: '+ 2x Doritos [EXTRA]', highlighted: true },
        ]);
        assert.equal(kitchenJob.items[0].notes, 'doritos no hot');
        assert.equal(String(kitchenJob.items[0].ingredients).includes('Gambei'), false);
        assert.deepEqual(kitchenJob.items[1].kitchen_pieces[1], {
            text: '5 Joy Cream Cheese + Doritos [ALTERADO]',
            highlighted: true,
        });
        assert.equal(kitchenJob.items[1].notes, null);

        // 2) Via Delivery: mantém ingredientes originais + bullets com valores (+R$ 5,00) intactos
        const deliveryJob = buildPrintJobPayload(comboOrder, { ticketType: 'delivery', reprint: false });
        assert.ok(String(deliveryJob.items[0].ingredients).includes('10 Hot Gambei Couve Frita'));
        assert.ok(String(deliveryJob.items[0].notes).includes('doritos no hot'));
        assert.ok(String(deliveryJob.items[0].notes).includes('• 10 Hot Gambei -> TROCAR p/ Doritos'));
        assert.ok(String(deliveryJob.items[1].notes).includes('5 Joy Cream Cheese -> + Doritos (+R$ 5,00)'));

        // 3) Cupom de adição na cozinha (isAddition: true) também reescreve peças inline via customizations
        const additionJob = buildPrintJobPayload(comboOrder, {
            ticketType: 'kitchen',
            isAddition: true,
            addedItems: [
                {
                    quantity: 1,
                    name: 'Combo Shima Mix (20 peças)',
                    category: 'Combos Simples',
                    ingredients: '5 Sushi, 5 Joy Cream, 5 Uramaki Skin, 5 Hot',
                    unit_price: 57.0,
                    subtotal: 57.0,
                    notes: 'obs mesa\n• 5 Joy Cream Cheese -> SEM Cream cheese',
                    raw_notes: 'obs mesa',
                    customizations: [
                        {
                            group_label: '5 Joy Cream Cheese',
                            customization_type: 'remove',
                            original_option_name: 'Cream cheese',
                        },
                        {
                            group_label: '5 Joy Cream Cheese',
                            customization_type: 'paid_group_topping',
                            original_option_name: 'Cream cheese',
                            selected_option_name: 'Doritos',
                            subtotal: 5.0,
                        },
                    ],
                },
            ],
        });
        assert.equal(additionJob.isAddition, true);
        assert.deepEqual(additionJob.items[0].kitchen_pieces[1], {
            text: '5 Joy (SEM Cream Cheese) + Doritos [ALTERADO]',
            highlighted: true,
        });
        assert.equal(additionJob.items[0].notes, 'obs mesa');
    });

    it('PRINT-10: buildPrintJobPayload inclui delivery.bairro na cozinha (novo, reimpressão e adição), extrai bairro por fallback do snapshot delivery_address quando address_id é nulo e omite em pickup/dine_in ou texto sem bairro', () => {
        // 1) Pedido delivery com deliveryAddressRecord completo -> inicial, reimpressão e adição
        const deliveryOrder = {
            ...state.orders[0],
            id: 991,
            order_type: 'delivery',
            delivery_address: '[Casa] Rua das Palmeiras, 450 - Jardim da Penha, Vitória/ES - CEP 29060000',
            deliveryAddressRecord: {
                id: 11,
                name: 'Casa',
                CEP: '29060000',
                estado: 'ES',
                rua: 'Rua das Palmeiras',
                numero_casa: '450',
                bairro: 'Jardim da Penha',
                cidade: 'Vitória',
                referencia: 'Bloco B',
            },
        };

        const initialKitchen = buildPrintJobPayload(deliveryOrder, { ticketType: 'kitchen', reprint: false });
        assert.equal(initialKitchen.delivery.is_delivery, true);
        assert.equal(initialKitchen.delivery.bairro, 'Jardim da Penha');

        const reprintKitchen = buildPrintJobPayload(deliveryOrder, { ticketType: 'kitchen', reprint: true });
        assert.equal(reprintKitchen.delivery.is_delivery, true);
        assert.equal(reprintKitchen.delivery.bairro, 'Jardim da Penha');

        const additionKitchen = buildPrintJobPayload(deliveryOrder, {
            ticketType: 'kitchen',
            isAddition: true,
            addedItems: [{ name: 'Temaki Salmão', quantity: 1, unit_price: 29.5 }],
        });
        assert.equal(additionKitchen.isAddition, true);
        assert.equal(additionKitchen.delivery.is_delivery, true);
        assert.equal(additionKitchen.delivery.bairro, 'Jardim da Penha');

        // 2) Fallback quando deliveryAddressRecord foi removido (address_id: null) e só restou o snapshot delivery_address
        const fallbackWithLabel = buildPrintJobPayload(
            {
                ...state.orders[0],
                id: 992,
                order_type: 'delivery',
                address_id: null,
                deliveryAddressRecord: null,
                delivery_address: '[Casa] Rua das Flores, 123 - Praia do Canto, Vitória/ES - CEP 29055-200 (Portão azul)',
            },
            { ticketType: 'kitchen', reprint: false }
        );
        assert.equal(fallbackWithLabel.delivery.is_delivery, true);
        assert.equal(fallbackWithLabel.delivery.bairro, 'Praia do Canto');

        const fallbackPlain = buildPrintJobPayload(
            {
                ...state.orders[0],
                id: 993,
                order_type: 'delivery',
                address_id: null,
                deliveryAddressRecord: null,
                delivery_address: 'Av. Dante Michelini, 1000 - Mata da Praia, Vitória/ES',
            },
            { ticketType: 'kitchen', reprint: false }
        );
        assert.equal(fallbackPlain.delivery.is_delivery, true);
        assert.equal(fallbackPlain.delivery.bairro, 'Mata da Praia');

        // 3) Delivery com texto livre sem padrão de bairro identificável ou nulo -> bairro null
        const unparseableDelivery = buildPrintJobPayload(
            {
                ...state.orders[0],
                id: 994,
                order_type: 'delivery',
                address_id: null,
                deliveryAddressRecord: null,
                delivery_address: 'Entregar na portaria principal',
            },
            { ticketType: 'kitchen', reprint: false }
        );
        assert.equal(unparseableDelivery.delivery.is_delivery, true);
        assert.equal(unparseableDelivery.delivery.bairro, null);

        const nullAddressDelivery = buildPrintJobPayload(
            {
                ...state.orders[0],
                id: 995,
                order_type: 'delivery',
                address_id: null,
                deliveryAddressRecord: null,
                delivery_address: null,
                Customer: { id: 1, name: 'João', address: 'Portaria central' },
            },
            { ticketType: 'kitchen', reprint: false }
        );
        assert.equal(nullAddressDelivery.delivery.is_delivery, true);
        assert.equal(nullAddressDelivery.delivery.bairro, null);

        // 4) Retirada (pickup) e Mesa (dine_in) sempre omitem bairro mesmo havendo resquício de endereço
        const pickupKitchen = buildPrintJobPayload(
            { ...state.orders[0], id: 996, order_type: 'pickup' },
            { ticketType: 'kitchen', reprint: false }
        );
        assert.equal(pickupKitchen.delivery.is_delivery, false);
        assert.equal(pickupKitchen.delivery.bairro, null);

        const dineInKitchen = buildPrintJobPayload(
            { ...state.orders[0], id: 997, order_type: 'dine_in', table_number: '05' },
            { ticketType: 'kitchen', reprint: false }
        );
        assert.equal(dineInKitchen.delivery.is_delivery, false);
        assert.equal(dineInKitchen.delivery.bairro, null);
    });

    it('PRINT-11: buildPrintJobPayload envia order.scheduled_for e getPendingPrintJobs retém encomendas Confirmado fora da janela de 60 min liberando dentro da janela ou em Em preparo', async () => {
        const nowMs = Date.now();
        const farFuture = new Date(nowMs + 3 * 60 * 60 * 1000); // +3h (fora da janela de 60 min)
        const nearFuture = new Date(nowMs + 35 * 60 * 1000); // +35 min (dentro da janela de 60 min)

        const basePreorder = {
            ...state.orders[0],
            is_preorder: true,
            preorder_note: 'Entregar na portaria',
            kitchen_printed_at: null,
            delivery_printed_at: null,
        };

        // 1) Payload de impressão expõe order.scheduled_for em ISO
        const farOrder = { ...basePreorder, id: 9981, status: 'Confirmado', scheduled_for: farFuture };
        const nearOrder = { ...basePreorder, id: 9982, status: 'Confirmado', scheduled_for: nearFuture };
        const prepOrder = { ...basePreorder, id: 9983, status: 'Em preparo', scheduled_for: farFuture };

        const payloadFar = buildPrintJobPayload(farOrder, { ticketType: 'kitchen', reprint: false });
        assert.equal(payloadFar.order.is_preorder, true);
        assert.equal(payloadFar.order.scheduled_for, farFuture.toISOString());
        assert.equal(payloadFar.order.preorder_note, 'Entregar na portaria');

        const payloadNoSchedule = buildPrintJobPayload(
            { ...basePreorder, id: 9984, scheduled_for: null },
            { ticketType: 'kitchen', reprint: false }
        );
        assert.equal(payloadNoSchedule.order.scheduled_for, null);

        // 2) getPendingPrintJobs pula Confirmado > 60 min e inclui Confirmado <= 60 min e Em preparo
        const mockDb = {
            Order: {
                async findAll() {
                    return [farOrder, nearOrder, prepOrder];
                },
            },
            Order_dispatch_lock: {
                async findAll() {
                    return [];
                },
            },
        };
        const localPrintServices = new PrintServices({
            orderServices: {
                async getOrderWithDetailsById(id) {
                    return [farOrder, nearOrder, prepOrder].find((o) => o.id === Number(id)) || null;
                },
            },
            storeSettingServices: {
                async getPrinterSettings() {
                    return { default_delivery_minutes: 50, printer_paper_size_mm: '80', printer_columns: 48 };
                },
            },
            db: mockDb,
        });

        const pendingJobs = await localPrintServices.getPendingPrintJobs({ hoursWindow: 12 });
        const pendingIds = [...new Set(pendingJobs.map((j) => Number(j.order.id)))].sort((a, b) => a - b);
        assert.equal(pendingIds.includes(9981), false, 'Encomenda Confirmado com > 60 min não deve entrar em getPendingPrintJobs');
        assert.equal(pendingIds.includes(9982), true, 'Encomenda Confirmado dentro da janela de 60 min deve entrar em getPendingPrintJobs');
        assert.equal(pendingIds.includes(9983), true, 'Encomenda antecipada em Em preparo deve entrar em getPendingPrintJobs');
    });
});
