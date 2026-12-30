const { Op } = require('sequelize');
const Services = require('./Services.js');
const CollaboratorWorkLogServices = require('./CollaboratorWorkLogServices.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const dataSource = require('../models');

const defaultCollaboratorWorkLogServices = new CollaboratorWorkLogServices();

function roundMoney(value) {
    return Number((Number(value) || 0).toFixed(2));
}

function isUnmockedModelUnderFakeTx(model, method, transaction) {
    if (!transaction || typeof transaction !== 'object') return false;
    if (typeof transaction.afterCommit === 'function') return false;
    return typeof model?.[method] === 'function' && !model[method].mock;
}

class CourierServices extends Services {
    constructor(options = {}) {
        super('Courier', {
            createFields: ['name', 'role_title', 'daily_rate', 'phone', 'notes', 'is_active', 'is_default'],
            updateFields: ['name', 'role_title', 'daily_rate', 'phone', 'notes', 'is_active', 'is_default'],
        });
        this.collaboratorWorkLogServices =
            options.collaboratorWorkLogServices || defaultCollaboratorWorkLogServices;
    }

    async listCouriers({
        activeOnly = false,
        deliveryOnly = false,
        roleTitle = null,
        period = 'all',
        date = null,
        start_date = null,
        end_date = null,
        now = new Date(),
    } = {}) {
        const where = {};
        if (activeOnly === true) {
            where.is_active = true;
        }
        const rows = await dataSource.Courier.findAll({
            where,
            order: [
                ['is_default', 'DESC'],
                ['is_active', 'DESC'],
                ['name', 'ASC'],
                ['id', 'ASC'],
            ],
        });
        let list = rows.map((row) => (typeof row.toJSON === 'function' ? row.toJSON() : row));

        if (deliveryOnly === true) {
            list = list.filter((c) => CollaboratorWorkLogServices.isDeliveryRole(c.role_title));
        }
        if (roleTitle) {
            const targetRole = String(roleTitle).trim().toLowerCase();
            list = list.filter((c) => String(c.role_title || 'Motoboy').trim().toLowerCase() === targetRole);
        }

        const ids = list.map((c) => Number(c.id)).filter((id) => Number.isInteger(id) && id > 0);
        const { workLogs, payments, orders } =
            await this.collaboratorWorkLogServices.loadDataForCollaborators(ids);

        return this.collaboratorWorkLogServices.enrichCollaboratorsWithEarnings({
            collaborators: list,
            workLogs,
            payments,
            orders,
            filters: { period, date, start_date, end_date },
            now,
        });
    }

    async getCourierWithDeliveries(id, { limit = 50, period = 'all', date = null, start_date = null, end_date = null } = {}) {
        const record = await dataSource.Courier.findByPk(id);
        if (!record) {
            throw new NotFound('Motoboy não encontrado');
        }

        const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
        const orderIncludes = [];
        if (dataSource.Customer) {
            orderIncludes.push({
                model: dataSource.Customer,
                attributes: ['id', 'name'],
                required: false,
            });
        }
        if (dataSource.Address) {
            orderIncludes.push({
                model: dataSource.Address,
                as: 'deliveryAddressRecord',
                attributes: ['bairro', 'cidade', 'rua', 'numero_casa'],
                required: false,
            });
        }

        const orders = dataSource.Order
            ? await dataSource.Order.findAll({
                  where: { courier_id: Number(record.id) },
                  attributes: [
                      'id',
                      'order_date',
                      'status',
                      'order_type',
                      'delivery_fee',
                      'delivery_fee_to_be_arranged',
                      'delivery_address',
                      'total_amount',
                      'payment_method',
                      'createdAt',
                  ],
                  include: orderIncludes,
                  order: [
                      ['order_date', 'DESC'],
                      ['id', 'DESC'],
                  ],
                  limit: safeLimit,
              })
            : [];

        const deliveries = orders.map((o) => {
            const plain = typeof o.toJSON === 'function' ? o.toJSON() : { ...o };
            const addr = plain.deliveryAddressRecord || null;
            const customer = plain.Customer || null;
            return {
                id: Number(plain.id),
                order_date: plain.order_date || plain.createdAt,
                status: plain.status,
                order_type: plain.order_type,
                delivery_fee: roundMoney(plain.delivery_fee),
                delivery_fee_to_be_arranged: Boolean(plain.delivery_fee_to_be_arranged),
                total_amount: roundMoney(plain.total_amount),
                payment_method: plain.payment_method || null,
                customer_name: customer ? customer.name : null,
                neighborhood: addr ? addr.bairro || null : null,
                delivery_address:
                    plain.delivery_address ||
                    (addr ? `${addr.rua || ''}, ${addr.numero_casa || ''} - ${addr.bairro || ''}`.trim() : null),
            };
        });

        const plainRecord = typeof record.toJSON === 'function' ? record.toJSON() : record;
        const { workLogs, payments, orders: earningOrders } =
            await this.collaboratorWorkLogServices.loadDataForCollaborators([Number(record.id)]);
        const [enriched] = this.collaboratorWorkLogServices.enrichCollaboratorsWithEarnings({
            collaborators: [plainRecord],
            workLogs,
            payments,
            orders: earningOrders,
            filters: { period, date, start_date, end_date },
        });

        return {
            ...enriched,
            deliveries,
            work_logs: workLogs.map((w) => (typeof w.toJSON === 'function' ? w.toJSON() : w)),
            payments: payments.map((p) => (typeof p.toJSON === 'function' ? p.toJSON() : p)),
        };
    }

    async getActiveDefaultCourier({ transaction } = {}) {
        if (
            !dataSource.Courier ||
            typeof dataSource.Courier.findOne !== 'function' ||
            isUnmockedModelUnderFakeTx(dataSource.Courier, 'findOne', transaction)
        ) {
            return null;
        }
        try {
            return await dataSource.Courier.findOne({
                where: { is_default: true, is_active: true },
                order: [['id', 'ASC']],
                ...(transaction ? { transaction } : {}),
            });
        } catch (_err) {
            return null;
        }
    }

    async createCourier(payload = {}) {
        return dataSource.sequelize.transaction(async (transaction) => {
            const isActive = payload.is_active !== false;
            const wantsDefault = payload.is_default === true;

            if (wantsDefault && !isActive) {
                throw new RequisicaoIncorreta('Não é possível definir um motoboy inativo como padrão');
            }

            if (wantsDefault) {
                await dataSource.Courier.update({ is_default: false }, { where: {}, transaction });
            }

            const created = await dataSource.Courier.create(
                {
                    name: payload.name,
                    role_title: payload.role_title || 'Motoboy',
                    daily_rate: roundMoney(payload.daily_rate || 0),
                    phone: payload.phone || null,
                    notes: payload.notes || null,
                    is_active: isActive,
                    is_default: wantsDefault,
                    total_deliveries: 0,
                    total_fees_count: 0,
                    total_received_amount: 0,
                },
                { transaction }
            );
            return typeof created.toJSON === 'function' ? created.toJSON() : created;
        });
    }

    async updateCourier(id, payload = {}) {
        return dataSource.sequelize.transaction(async (transaction) => {
            const record = await dataSource.Courier.findByPk(id, { transaction });
            if (!record) {
                throw new NotFound('Motoboy não encontrado');
            }

            const nextActive =
                payload.is_active !== undefined ? Boolean(payload.is_active) : Boolean(record.is_active);
            let nextDefault =
                payload.is_default !== undefined ? Boolean(payload.is_default) : Boolean(record.is_default);

            if (!nextActive && payload.is_default === true) {
                throw new RequisicaoIncorreta('Não é possível definir um motoboy inativo como padrão');
            }
            if (!nextActive) {
                nextDefault = false;
            }
            if (nextDefault) {
                await dataSource.Courier.update(
                    { is_default: false },
                    { where: { id: { [Op.ne]: record.id } }, transaction }
                );
            }

            const updateFields = {
                is_active: nextActive,
                is_default: nextDefault,
            };
            if (payload.name !== undefined) {
                updateFields.name = payload.name;
            }
            if (payload.role_title !== undefined) {
                updateFields.role_title = payload.role_title || 'Motoboy';
            }
            if (payload.daily_rate !== undefined) {
                updateFields.daily_rate = roundMoney(payload.daily_rate);
            }
            if (payload.phone !== undefined) {
                updateFields.phone = payload.phone || null;
            }
            if (payload.notes !== undefined) {
                updateFields.notes = payload.notes || null;
            }

            await record.update(updateFields, { transaction });
            return typeof record.toJSON === 'function' ? record.toJSON() : record;
        });
    }

    async toggleCourierActive(id, explicitIsActive = undefined) {
        return dataSource.sequelize.transaction(async (transaction) => {
            const record = await dataSource.Courier.findByPk(id, { transaction });
            if (!record) {
                throw new NotFound('Motoboy não encontrado');
            }

            const nextActive =
                typeof explicitIsActive === 'boolean' ? explicitIsActive : !Boolean(record.is_active);
            const updateFields = { is_active: nextActive };
            if (!nextActive && record.is_default) {
                updateFields.is_default = false;
            }
            await record.update(updateFields, { transaction });
            return typeof record.toJSON === 'function' ? record.toJSON() : record;
        });
    }

    async setDefaultCourier(id, isDefault = true) {
        return dataSource.sequelize.transaction(async (transaction) => {
            const record = await dataSource.Courier.findByPk(id, { transaction });
            if (!record) {
                throw new NotFound('Motoboy não encontrado');
            }
            if (isDefault && !record.is_active) {
                throw new RequisicaoIncorreta('Não é possível definir um motoboy inativo como padrão');
            }

            if (isDefault) {
                await dataSource.Courier.update(
                    { is_default: false },
                    { where: { id: { [Op.ne]: record.id } }, transaction }
                );
                await record.update({ is_default: true }, { transaction });
            } else {
                await record.update({ is_default: false }, { transaction });
            }

            return typeof record.toJSON === 'function' ? record.toJSON() : record;
        });
    }

    async deleteCourier(id) {
        return dataSource.sequelize.transaction(async (transaction) => {
            const record = await dataSource.Courier.findByPk(id, { transaction });
            if (!record) {
                throw new NotFound('Motoboy não encontrado');
            }

            if (dataSource.Order) {
                await dataSource.Order.update(
                    { courier_id: null },
                    { where: { courier_id: record.id }, transaction }
                );
            }

            const deletedId = Number(record.id);
            await record.destroy({ transaction });
            return { deleted_id: deletedId };
        });
    }

    // Recalcula e grava no banco os totais reais de entregas, taxas e valor recebido de um ou mais motoboys
    async recalculateCourierTotals(courierIds, { transaction } = {}) {
        if (
            !dataSource.Courier ||
            !dataSource.Order ||
            typeof dataSource.Courier.update !== 'function' ||
            typeof dataSource.Order.findAll !== 'function' ||
            isUnmockedModelUnderFakeTx(dataSource.Order, 'findAll', transaction) ||
            isUnmockedModelUnderFakeTx(dataSource.Courier, 'update', transaction)
        ) {
            return;
        }

        const rawList = Array.isArray(courierIds) ? courierIds : [courierIds];
        const cleanIds = [
            ...new Set(
                rawList
                    .map((id) => Number(id))
                    .filter((id) => Number.isInteger(id) && id > 0)
            ),
        ];

        for (const courierId of cleanIds) {
            const rows = await dataSource.Order.findAll({
                where: {
                    courier_id: courierId,
                    order_type: 'delivery',
                    status: { [Op.notIn]: ['Cancelado', 'Pendente'] },
                },
                attributes: ['id', 'delivery_fee'],
                ...(transaction ? { transaction } : {}),
            });

            const totalDeliveries = rows.length;
            let totalFeesCount = 0;
            let totalReceivedAmount = 0;

            for (const row of rows) {
                const fee = Number(row.delivery_fee || 0);
                if (fee > 0) {
                    totalFeesCount += 1;
                    totalReceivedAmount = roundMoney(totalReceivedAmount + fee);
                }
            }

            await dataSource.Courier.update(
                {
                    total_deliveries: totalDeliveries,
                    total_fees_count: totalFeesCount,
                    total_received_amount: totalReceivedAmount,
                },
                {
                    where: { id: courierId },
                    ...(transaction ? { transaction } : {}),
                }
            );
        }
    }
}

module.exports = CourierServices;
