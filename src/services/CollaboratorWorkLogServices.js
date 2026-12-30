'use strict';

const { Op } = require('sequelize');
const dataSource = require('../models');
const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');

const BRT_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

const DELIVERY_ROLE_KEYWORDS = ['motoboy', 'entregador', 'delivery', 'motoqueiro'];

function roundMoney(value) {
    const num = Number(value || 0);
    return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
}

function toPlain(record) {
    if (!record || typeof record !== 'object') return null;
    return typeof record.toJSON === 'function' ? record.toJSON() : { ...record };
}

function toBrtDateString(value) {
    if (!value) return null;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
        return value.trim();
    }
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return null;
    return BRT_DATE_FORMATTER.format(dt);
}

function addDaysToIso(isoDate, deltaDays) {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

function getMonthRangeIso(todayIso, monthOffset = 0) {
    const [y, m] = todayIso.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1 + monthOffset, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
    return {
        start: first.toISOString().slice(0, 10),
        end: last.toISOString().slice(0, 10),
    };
}

function normalizeRoleText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

// Serviço dedicado (SRP/DIP) para diárias trabalhadas, bônus, entregas e livro-razão "A Pagar" dos colaboradores
class CollaboratorWorkLogServices {
    constructor(options = {}) {
        this.models = options.models || dataSource;
    }

    static isDeliveryRole(roleTitle) {
        const norm = normalizeRoleText(roleTitle);
        if (!norm) return true;
        return DELIVERY_ROLE_KEYWORDS.some((kw) => norm.includes(kw));
    }

    static resolvePeriodBounds(filters = {}, now = new Date()) {
        const effectiveNow = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
        const todayStr = toBrtDateString(effectiveNow);
        const period = String(filters.period || 'all').trim().toLowerCase();
        const date = filters.date || null;
        const startDate = filters.start_date || null;
        const endDate = filters.end_date || null;

        let startStr = null;
        let endStr = null;

        if (startDate || endDate) {
            startStr = startDate || endDate;
            endStr = endDate || startDate;
        } else if (date) {
            startStr = date;
            endStr = date;
        } else if (period === 'today') {
            startStr = todayStr;
            endStr = todayStr;
        } else if (period === '7d') {
            startStr = addDaysToIso(todayStr, -6);
            endStr = todayStr;
        } else if (period === '30d') {
            startStr = addDaysToIso(todayStr, -29);
            endStr = todayStr;
        } else if (period === 'this_month') {
            const range = getMonthRangeIso(todayStr, 0);
            startStr = range.start;
            endStr = todayStr;
        } else if (period === 'last_month') {
            const range = getMonthRangeIso(todayStr, -1);
            startStr = range.start;
            endStr = range.end;
        }

        return { todayStr, startStr, endStr, period };
    }

    enrichCollaboratorsWithEarnings({
        collaborators = [],
        workLogs = [],
        payments = [],
        orders = [],
        filters = {},
        now = new Date(),
    } = {}) {
        const { todayStr, startStr, endStr } = CollaboratorWorkLogServices.resolvePeriodBounds(filters, now);
        const isInPeriod = (dateStr) => {
            if (!dateStr) return false;
            if (!startStr || !endStr) return true;
            return dateStr >= startStr && dateStr <= endStr;
        };

        const statsById = new Map();
        const ensureStats = (id) => {
            const cid = Number(id);
            let entry = statsById.get(cid);
            if (!entry) {
                entry = {
                    period: {
                        worked_days: 0,
                        daily_total: 0,
                        delivery_fees_count: 0,
                        delivery_fees_total: 0,
                        bonus_total: 0,
                        total_earnings: 0,
                        paid_in_period: 0,
                        worked_today: false,
                    },
                    payable: {
                        daily_earned_all_time: 0,
                        delivery_fees_all_time: 0,
                        bonus_earned_all_time: 0,
                        total_earned: 0,
                        paid_amount: 0,
                        pending_amount: 0,
                    },
                };
                statsById.set(cid, entry);
            }
            return entry;
        };

        for (const rawLog of Array.isArray(workLogs) ? workLogs : []) {
            const log = toPlain(rawLog);
            if (!log || !log.courier_id) continue;
            const st = ensureStats(log.courier_id);
            const workDate = toBrtDateString(log.work_date);
            const daily = Math.max(0, roundMoney(log.daily_rate));
            const bonus = Math.max(0, roundMoney(log.bonus_amount));

            st.payable.daily_earned_all_time = roundMoney(st.payable.daily_earned_all_time + daily);
            st.payable.bonus_earned_all_time = roundMoney(st.payable.bonus_earned_all_time + bonus);

            if (workDate === todayStr) {
                st.period.worked_today = true;
            }
            if (isInPeriod(workDate)) {
                st.period.worked_days += 1;
                st.period.daily_total = roundMoney(st.period.daily_total + daily);
                st.period.bonus_total = roundMoney(st.period.bonus_total + bonus);
            }
        }

        for (const rawOrder of Array.isArray(orders) ? orders : []) {
            const ord = toPlain(rawOrder);
            if (!ord || !ord.courier_id) continue;
            if ((ord.order_type || 'delivery') !== 'delivery') continue;
            if (ord.status === 'Cancelado' || ord.status === 'Pendente') continue;

            const fee = Math.max(0, roundMoney(ord.delivery_fee));
            if (fee <= 0) continue;

            const st = ensureStats(ord.courier_id);
            const ordDate = toBrtDateString(ord.order_date || ord.createdAt);
            st.payable.delivery_fees_all_time = roundMoney(st.payable.delivery_fees_all_time + fee);

            if (isInPeriod(ordDate)) {
                st.period.delivery_fees_count += 1;
                st.period.delivery_fees_total = roundMoney(st.period.delivery_fees_total + fee);
            }
        }

        for (const rawPay of Array.isArray(payments) ? payments : []) {
            const pay = toPlain(rawPay);
            if (!pay || !pay.courier_id) continue;
            const amount = Math.max(0, roundMoney(pay.amount));
            if (amount <= 0) continue;

            const st = ensureStats(pay.courier_id);
            const payDate = toBrtDateString(pay.payment_date || pay.createdAt);
            st.payable.paid_amount = roundMoney(st.payable.paid_amount + amount);

            if (isInPeriod(payDate)) {
                st.period.paid_in_period = roundMoney(st.period.paid_in_period + amount);
            }
        }

        return (Array.isArray(collaborators) ? collaborators : []).map((rawColab) => {
            const colab = toPlain(rawColab);
            const st = ensureStats(colab.id);

            st.period.total_earnings = roundMoney(
                st.period.daily_total + st.period.delivery_fees_total + st.period.bonus_total
            );
            st.payable.total_earned = roundMoney(
                st.payable.daily_earned_all_time +
                    st.payable.delivery_fees_all_time +
                    st.payable.bonus_earned_all_time
            );
            st.payable.pending_amount = roundMoney(st.payable.total_earned - st.payable.paid_amount);

            return {
                ...colab,
                role_title: colab.role_title || 'Motoboy',
                daily_rate: roundMoney(colab.daily_rate),
                period_summary: st.period,
                payable_summary: st.payable,
            };
        });
    }

    async loadDataForCollaborators(courierIds = []) {
        const cleanIds = [
            ...new Set(
                (Array.isArray(courierIds) ? courierIds : [])
                    .map((id) => Number(id))
                    .filter((id) => Number.isInteger(id) && id > 0)
            ),
        ];
        if (cleanIds.length === 0) {
            return { workLogs: [], payments: [], orders: [] };
        }

        const safeFind = async (Model, opts) => {
            if (!Model || typeof Model.findAll !== 'function') return [];
            try {
                return await Model.findAll(opts);
            } catch (_err) {
                return [];
            }
        };

        const [workLogs, payments, orders] = await Promise.all([
            safeFind(this.models.Courier_work_log, {
                where: { courier_id: { [Op.in]: cleanIds } },
                order: [
                    ['work_date', 'DESC'],
                    ['id', 'DESC'],
                ],
            }),
            safeFind(this.models.Courier_payment, {
                where: { courier_id: { [Op.in]: cleanIds } },
                order: [
                    ['payment_date', 'DESC'],
                    ['id', 'DESC'],
                ],
            }),
            safeFind(this.models.Order, {
                where: {
                    courier_id: { [Op.in]: cleanIds },
                    order_type: 'delivery',
                    status: { [Op.notIn]: ['Cancelado', 'Pendente'] },
                },
                attributes: ['id', 'courier_id', 'order_type', 'status', 'delivery_fee', 'order_date', 'createdAt'],
            }),
        ]);

        return { workLogs, payments, orders };
    }

    async listWorkLogs(courierId, filters = {}) {
        const colab = await this.models.Courier.findByPk(courierId);
        if (!colab) throw new NotFound('Colaborador não encontrado');

        const { startStr, endStr } = CollaboratorWorkLogServices.resolvePeriodBounds(filters);
        const where = { courier_id: Number(courierId) };
        if (startStr && endStr) {
            where.work_date = { [Op.between]: [startStr, endStr] };
        }

        const rows = await this.models.Courier_work_log.findAll({
            where,
            order: [
                ['work_date', 'DESC'],
                ['id', 'DESC'],
            ],
        });
        return rows.map(toPlain);
    }

    async createWorkLog(courierId, payload = {}) {
        const colab = await this.models.Courier.findByPk(courierId);
        if (!colab) throw new NotFound('Colaborador não encontrado');

        const workDate = toBrtDateString(payload.work_date || new Date());
        if (!workDate) {
            throw new RequisicaoIncorreta('Data do dia trabalhado inválida (use YYYY-MM-DD)');
        }

        const existing = await this.models.Courier_work_log.findOne({
            where: { courier_id: Number(courierId), work_date: workDate },
        });
        if (existing) {
            throw new BaseError(
                'Este colaborador já possui presença registrada nessa data. Edite o lançamento existente para alterar diária ou bônus.',
                409
            );
        }

        const effectiveDaily =
            payload.daily_rate !== undefined && payload.daily_rate !== null
                ? roundMoney(payload.daily_rate)
                : roundMoney(colab.daily_rate);
        const bonusAmount = roundMoney(payload.bonus_amount || 0);

        const created = await this.models.Courier_work_log.create({
            courier_id: Number(courierId),
            work_date: workDate,
            daily_rate: effectiveDaily,
            bonus_amount: bonusAmount,
            notes: payload.notes || null,
        });
        return toPlain(created);
    }

    async updateWorkLog(courierId, logId, payload = {}) {
        const record = await this.models.Courier_work_log.findOne({
            where: { id: Number(logId), courier_id: Number(courierId) },
        });
        if (!record) throw new NotFound('Lançamento de diária não encontrado');

        const updates = {};
        if (payload.work_date !== undefined) {
            const nextDate = toBrtDateString(payload.work_date);
            if (!nextDate) throw new RequisicaoIncorreta('Data inválida (use YYYY-MM-DD)');
            if (nextDate !== record.work_date) {
                const dup = await this.models.Courier_work_log.findOne({
                    where: {
                        courier_id: Number(courierId),
                        work_date: nextDate,
                        id: { [Op.ne]: Number(logId) },
                    },
                });
                if (dup) {
                    throw new BaseError('Já existe presença registrada para este colaborador nessa data.', 409);
                }
            }
            updates.work_date = nextDate;
        }
        if (payload.daily_rate !== undefined) updates.daily_rate = roundMoney(payload.daily_rate);
        if (payload.bonus_amount !== undefined) updates.bonus_amount = roundMoney(payload.bonus_amount);
        if (payload.notes !== undefined) updates.notes = payload.notes || null;

        await record.update(updates);
        return toPlain(record);
    }

    async deleteWorkLog(courierId, logId) {
        const record = await this.models.Courier_work_log.findOne({
            where: { id: Number(logId), courier_id: Number(courierId) },
        });
        if (!record) throw new NotFound('Lançamento de diária não encontrado');
        await record.destroy();
        return { deleted_id: Number(logId) };
    }

    async listPayments(courierId, filters = {}) {
        const colab = await this.models.Courier.findByPk(courierId);
        if (!colab) throw new NotFound('Colaborador não encontrado');

        const { startStr, endStr } = CollaboratorWorkLogServices.resolvePeriodBounds(filters);
        const where = { courier_id: Number(courierId) };
        if (startStr && endStr) {
            where.payment_date = { [Op.between]: [startStr, endStr] };
        }

        const rows = await this.models.Courier_payment.findAll({
            where,
            order: [
                ['payment_date', 'DESC'],
                ['id', 'DESC'],
            ],
        });
        return rows.map(toPlain);
    }

    async createPayment(courierId, payload = {}, createdByName = null) {
        const colab = await this.models.Courier.findByPk(courierId);
        if (!colab) throw new NotFound('Colaborador não encontrado');

        const paymentDate = toBrtDateString(payload.payment_date || new Date());
        if (!paymentDate) {
            throw new RequisicaoIncorreta('Data do pagamento inválida (use YYYY-MM-DD)');
        }
        const amount = roundMoney(payload.amount);
        if (amount <= 0) {
            throw new RequisicaoIncorreta('Valor do pagamento deve ser maior que zero');
        }

        const created = await this.models.Courier_payment.create({
            courier_id: Number(courierId),
            payment_date: paymentDate,
            amount,
            payment_method: payload.payment_method || 'Dinheiro',
            notes: payload.notes || null,
            created_by_name: createdByName || null,
        });
        return toPlain(created);
    }

    async deletePayment(courierId, paymentId) {
        const record = await this.models.Courier_payment.findOne({
            where: { id: Number(paymentId), courier_id: Number(courierId) },
        });
        if (!record) throw new NotFound('Pagamento de colaborador não encontrado');
        await record.destroy();
        return { deleted_id: Number(paymentId) };
    }
}

module.exports = CollaboratorWorkLogServices;
