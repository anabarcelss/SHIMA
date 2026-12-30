'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');

const CollaboratorWorkLogServices = require('../src/services/CollaboratorWorkLogServices.js');
const CourierServices = require('../src/services/CourierServices.js');
const migration = require('../src/migrations/20261230180000-add-collaborator-fields-work-logs-and-payments.js');
const {
    validateCourierQuery,
    validateCreateCourierInput,
    validateUpdateCourierInput,
    validateCreateWorkLogInput,
    validateUpdateWorkLogInput,
    validateCreateCollaboratorPaymentInput,
} = require('../src/middlewares/inputValidator.js');
const dataSource = require('../src/models');

function runMiddleware(mw, { body = {}, query = {}, params = {} } = {}) {
    return new Promise((resolve) => {
        const req = { body, query, params };
        mw(req, {}, (err) => resolve({ err: err || null, req }));
    });
}

describe('Colaboradores — Diárias, Bônus, Taxas e Tabela "A Pagar" (Offline / SOLID + DI)', () => {
    it('COLAB-01: validadores de colaborador (role_title/daily_rate), work_logs, payments e filtros de período rejeitam entradas inválidas com 400', async () => {
        // Criação com valores válidos (vírgula decimal aceita) e padrão role_title='Motoboy'
        const okDefault = await runMiddleware(validateCreateCourierInput, {
            body: { name: 'Carlos Moto' },
        });
        assert.equal(okDefault.err, null);
        assert.equal(okDefault.req.body.role_title, 'Motoboy');
        assert.equal(okDefault.req.body.daily_rate, 0);

        const okGerente = await runMiddleware(validateCreateCourierInput, {
            body: { name: 'Guilherme', role_title: 'Gerente', daily_rate: '100,00' },
        });
        assert.equal(okGerente.err, null);
        assert.equal(okGerente.req.body.role_title, 'Gerente');
        assert.equal(okGerente.req.body.daily_rate, 100);

        // Diária negativa ou inválida -> 400
        assert.equal(
            (await runMiddleware(validateCreateCourierInput, { body: { name: 'Teste', daily_rate: -10 } })).err?.status,
            400
        );
        assert.equal(
            (await runMiddleware(validateUpdateCourierInput, { body: { daily_rate: 'abc' } })).err?.status,
            400
        );

        // Work log válido e inválidos
        const okLog = await runMiddleware(validateCreateWorkLogInput, {
            body: { work_date: '2026-12-30', daily_rate: '100,00', bonus_amount: '20,50', notes: 'Turno cheio' },
        });
        assert.equal(okLog.err, null);
        assert.equal(okLog.req.body.work_date, '2026-12-30');
        assert.equal(okLog.req.body.daily_rate, 100);
        assert.equal(okLog.req.body.bonus_amount, 20.5);

        assert.equal(
            (await runMiddleware(validateCreateWorkLogInput, { body: { work_date: '2026-02-31' } })).err?.status,
            400
        );
        assert.equal(
            (await runMiddleware(validateCreateWorkLogInput, { body: { work_date: '2026-12-30', bonus_amount: -5 } })).err?.status,
            400
        );
        assert.equal(
            (await runMiddleware(validateUpdateWorkLogInput, { body: {} })).err?.status,
            400
        );

        // Pagamento (A Pagar) válido e inválidos
        const okPay = await runMiddleware(validateCreateCollaboratorPaymentInput, {
            body: { amount: '150,00', payment_date: '2026-12-30', payment_method: 'Pix', notes: 'Acerto domingo' },
        });
        assert.equal(okPay.err, null);
        assert.equal(okPay.req.body.amount, 150);
        assert.equal(okPay.req.body.payment_method, 'Pix');

        assert.equal(
            (await runMiddleware(validateCreateCollaboratorPaymentInput, { body: { amount: 0 } })).err?.status,
            400
        );
        assert.equal(
            (await runMiddleware(validateCreateCollaboratorPaymentInput, { body: { amount: -50 } })).err?.status,
            400
        );

        // Query filters em GET /couriers/
        const okQ = await runMiddleware(validateCourierQuery, {
            query: { active_only: 'true', delivery_only: 'true', period: '30d', role_title: 'Motoboy' },
        });
        assert.equal(okQ.err, null);
        assert.equal(okQ.req.courierFilters.activeOnly, true);
        assert.equal(okQ.req.courierFilters.deliveryOnly, true);
        assert.equal(okQ.req.courierFilters.period, '30d');
        assert.equal(okQ.req.courierFilters.roleTitle, 'Motoboy');

        assert.equal(
            (await runMiddleware(validateCourierQuery, { query: { start_date: '2026-12-31', end_date: '2026-12-01' } })).err?.status,
            400
        );
    });

    it('COLAB-02: calcula ganhos no período (Diárias + Taxas de Entrega + Bônus), preserva snapshot histórico após reajuste de diária e filtra delivery_only', () => {
        const svc = new CollaboratorWorkLogServices();
        const now = new Date('2026-12-30T20:00:00.000-03:00');

        const motoboy = { id: 1, name: 'Carlos Moto', role_title: 'Motoboy', daily_rate: 100, is_active: true };
        const sushiman = { id: 2, name: 'Kenji Sushi', role_title: 'Sushiman', daily_rate: 120, is_active: true };

        // Motoboy trabalhou 2 dias no período (antes do reajuste para 100 -> snapshot 80) + 1 dia fora do período
        const workLogs = [
            { id: 1, courier_id: 1, work_date: '2026-12-28', daily_rate: 80, bonus_amount: 20 },
            { id: 2, courier_id: 1, work_date: '2026-12-29', daily_rate: 80, bonus_amount: 0 },
            { id: 3, courier_id: 1, work_date: '2026-11-01', daily_rate: 80, bonus_amount: 10 }, // fora de 7d
            { id: 4, courier_id: 2, work_date: '2026-12-28', daily_rate: 120, bonus_amount: 30 },
            { id: 5, courier_id: 2, work_date: '2026-12-30', daily_rate: 120, bonus_amount: 0 },
        ];

        const orders = [
            { id: 10, courier_id: 1, order_type: 'delivery', status: 'Entregue', delivery_fee: 10, order_date: '2026-12-28T20:00:00-03:00' },
            { id: 11, courier_id: 1, order_type: 'delivery', status: 'Entregue', delivery_fee: 14, order_date: '2026-12-29T20:30:00-03:00' },
            { id: 12, courier_id: 1, order_type: 'delivery', status: 'Confirmado', delivery_fee: 10, order_date: '2026-12-29T21:00:00-03:00' },
            { id: 13, courier_id: 1, order_type: 'delivery', status: 'Cancelado', delivery_fee: 50, order_date: '2026-12-29T21:10:00-03:00' },
        ];

        const enriched = svc.enrichCollaboratorsWithEarnings({
            collaborators: [motoboy, sushiman],
            workLogs,
            payments: [],
            orders,
            filters: { period: '7d' },
            now,
        });

        const cMoto = enriched.find((c) => c.id === 1);
        assert.equal(cMoto.period_summary.worked_days, 2);
        assert.equal(cMoto.period_summary.daily_total, 160); // snapshot 80+80 preservado mesmo após reajuste para 100
        assert.equal(cMoto.period_summary.delivery_fees_count, 3);
        assert.equal(cMoto.period_summary.delivery_fees_total, 34);
        assert.equal(cMoto.period_summary.bonus_total, 20);
        assert.equal(cMoto.period_summary.total_earnings, 214);
        assert.equal(cMoto.period_summary.worked_today, false);

        const cSushi = enriched.find((c) => c.id === 2);
        assert.equal(cSushi.period_summary.worked_days, 2);
        assert.equal(cSushi.period_summary.daily_total, 240);
        assert.equal(cSushi.period_summary.delivery_fees_total, 0);
        assert.equal(cSushi.period_summary.bonus_total, 30);
        assert.equal(cSushi.period_summary.total_earnings, 270);
        assert.equal(cSushi.period_summary.worked_today, true);

        // isDeliveryRole reconhece Motoboy/Entregador e exclui Sushiman/Gerente
        assert.equal(CollaboratorWorkLogServices.isDeliveryRole('Motoboy'), true);
        assert.equal(CollaboratorWorkLogServices.isDeliveryRole('Entregador'), true);
        assert.equal(CollaboratorWorkLogServices.isDeliveryRole('Sushiman'), false);
        assert.equal(CollaboratorWorkLogServices.isDeliveryRole('Gerente'), false);
    });

    it('COLAB-03: bloqueia presença duplicada na mesma data com 409 e executa migration 20261230180000 de forma idempotente', async () => {
        // Simula work log já existente na mesma data -> 409 Conflict
        const fakeModels = {
            Courier: {
                findByPk: async (id) => ({ id, name: 'Guilherme', role_title: 'Gerente', daily_rate: 100 }),
            },
            Courier_work_log: {
                findOne: async () => ({ id: 99, courier_id: 1, work_date: '2026-12-30' }),
                create: async () => {
                    throw new Error('Não deveria criar duplicata');
                },
            },
        };
        const svc = new CollaboratorWorkLogServices({ models: fakeModels });
        await assert.rejects(
            () => svc.createWorkLog(1, { work_date: '2026-12-30' }),
            (err) => err && err.status === 409
        );

        // Migration idempotente: 1ª vez cria colunas e tabelas; 2ª vez não repete nem falha
        const tables = new Set(['couriers']);
        const courierCols = { id: {}, name: {} };
        const addedColumns = [];
        const createdTables = [];

        const fakeQi = {
            showAllTables: async () => Array.from(tables),
            describeTable: async () => ({ ...courierCols }),
            addColumn: async (tbl, col) => {
                addedColumns.push(`${tbl}.${col}`);
                courierCols[col] = {};
            },
            createTable: async (tbl) => {
                createdTables.push(tbl);
                tables.add(tbl);
            },
            addIndex: async () => {},
        };

        await migration.up(fakeQi, dataSource.Sequelize);
        assert.ok(addedColumns.includes('couriers.role_title'));
        assert.ok(addedColumns.includes('couriers.daily_rate'));
        assert.ok(createdTables.includes('courier_work_logs'));
        assert.ok(createdTables.includes('courier_payments'));

        addedColumns.length = 0;
        createdTables.length = 0;
        await migration.up(fakeQi, dataSource.Sequelize);
        assert.equal(addedColumns.length, 0, '2ª execução não deve recriar colunas');
        assert.equal(createdTables.length, 0, '2ª execução não deve recriar tabelas');
    });

    it('COLAB-04 (Tabela A Pagar — cenário gerente Guilherme R$ 100/dia): acumula diárias não pegas, abate retiradas parciais e zera pendência no acerto de domingo', () => {
        const svc = new CollaboratorWorkLogServices();
        const now = new Date('2026-12-30T21:00:00.000-03:00');
        const guilherme = { id: 7, name: 'Guilherme', role_title: 'Gerente', daily_rate: 100, is_active: true };

        // Fase 1: trabalhou 4 dias (seg..qui) com R$ 20 de bônus na quarta e ainda não pegou nada
        const logs4Dias = [
            { id: 1, courier_id: 7, work_date: '2026-12-21', daily_rate: 100, bonus_amount: 0 },
            { id: 2, courier_id: 7, work_date: '2026-12-22', daily_rate: 100, bonus_amount: 0 },
            { id: 3, courier_id: 7, work_date: '2026-12-23', daily_rate: 100, bonus_amount: 20 },
            { id: 4, courier_id: 7, work_date: '2026-12-24', daily_rate: 100, bonus_amount: 0 },
        ];
        const [f1] = svc.enrichCollaboratorsWithEarnings({
            collaborators: [guilherme],
            workLogs: logs4Dias,
            payments: [],
            orders: [],
            filters: { period: '30d' },
            now,
        });
        assert.equal(f1.payable_summary.total_earned, 420);
        assert.equal(f1.payable_summary.paid_amount, 0);
        assert.equal(f1.payable_summary.pending_amount, 420);

        // Fase 2: quinta pegou vale/adiantamento parcial de R$ 100 -> pendente cai para R$ 320, já pago R$ 100
        const pagParcial = [
            { id: 10, courier_id: 7, payment_date: '2026-12-24', amount: 100, payment_method: 'Dinheiro' },
        ];
        const [f2] = svc.enrichCollaboratorsWithEarnings({
            collaborators: [guilherme],
            workLogs: logs4Dias,
            payments: pagParcial,
            orders: [],
            filters: { period: '30d' },
            now,
        });
        assert.equal(f2.payable_summary.total_earned, 420);
        assert.equal(f2.payable_summary.paid_amount, 100);
        assert.equal(f2.payable_summary.pending_amount, 320);

        // Fase 3: trabalhou sex, sáb e dom (+R$ 300) e no domingo pegou o acerto de R$ 620 -> pendente R$ 0, já pago R$ 720
        const logs7Dias = [
            ...logs4Dias,
            { id: 5, courier_id: 7, work_date: '2026-12-25', daily_rate: 100, bonus_amount: 0 },
            { id: 6, courier_id: 7, work_date: '2026-12-26', daily_rate: 100, bonus_amount: 0 },
            { id: 7, courier_id: 7, work_date: '2026-12-27', daily_rate: 100, bonus_amount: 0 },
        ];
        const pagDomingo = [
            ...pagParcial,
            { id: 11, courier_id: 7, payment_date: '2026-12-27', amount: 620, payment_method: 'Pix' },
        ];
        const [f3] = svc.enrichCollaboratorsWithEarnings({
            collaborators: [guilherme],
            workLogs: logs7Dias,
            payments: pagDomingo,
            orders: [],
            filters: { period: '30d' },
            now,
        });
        assert.equal(f3.payable_summary.total_earned, 720);
        assert.equal(f3.payable_summary.paid_amount, 720);
        assert.equal(f3.payable_summary.pending_amount, 0);

        // Garante DI no CourierServices (aceita collaboratorWorkLogServices injetado)
        const courierSvc = new CourierServices({ collaboratorWorkLogServices: svc });
        assert.equal(courierSvc.collaboratorWorkLogServices, svc);
    });

    after(async () => {
        if (dataSource && dataSource.sequelize && typeof dataSource.sequelize.close === 'function') {
            await dataSource.sequelize.close().catch(() => {});
        }
    });
});
