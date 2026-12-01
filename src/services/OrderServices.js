const { Op } = require("sequelize");
const Services = require("./Services.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const dataSource = require("../models");

const CUSTOMER_PUBLIC_INCLUDE = {
    model: dataSource.Customer,
    attributes: ['id', 'name', 'phone', 'address'],
};

const ADDRESS_PUBLIC_INCLUDE = {
    model: dataSource.Address,
    as: 'deliveryAddressRecord',
    attributes: ['id', 'name', 'CEP', 'estado', 'rua', 'numero_casa', 'bairro', 'cidade', 'referencia'],
};

const ORDER_ITEMS_INCLUDE = {
    model: dataSource.Order_item,
    as: 'order_items',
    separate: true,
    order: [['id', 'ASC']],
    include: [
        {
            model: dataSource.Menu_item,
            as: 'menuItem',
            attributes: ['id', 'name', 'category', 'price'],
        },
    ],
};

class OrderServices extends Services {
    constructor() {
        super('Order', {
            createFields: [
                'customer_id',
                'address_id',
                'order_date',
                'order_items_id',
                'total_amount',
                'delivery_fee',
                'delivery_fee_to_be_arranged',
                'delivery_address',
                'status',
                'payment_method',
                'notes',
            ],
            updateFields: [
                'customer_id',
                'address_id',
                'order_date',
                'order_items_id',
                'total_amount',
                'delivery_fee',
                'delivery_fee_to_be_arranged',
                'delivery_address',
                'status',
                'payment_method',
                'notes',
            ],
        });
    }

    async getAllRegistries({ pagination = null } = {}) {
        return this.findPaginatedOrBounded(pagination, {
            include: [CUSTOMER_PUBLIC_INCLUDE, ADDRESS_PUBLIC_INCLUDE, ORDER_ITEMS_INCLUDE],
            order: [['id', 'ASC']],
        });
    }

    async getOrdersByCustomerId(customerId, { pagination = null } = {}) {
        return this.findPaginatedOrBounded(pagination, {
            where: { customer_id: Number(customerId) },
            include: [CUSTOMER_PUBLIC_INCLUDE, ADDRESS_PUBLIC_INCLUDE, ORDER_ITEMS_INCLUDE],
            order: [['id', 'ASC']],
        });
    }

    async getRegistryById(id) {
        return dataSource[this.model].findByPk(id, {
            include: [CUSTOMER_PUBLIC_INCLUDE, ADDRESS_PUBLIC_INCLUDE, ORDER_ITEMS_INCLUDE],
        });
    }

    // Busca o pedido pelo ID trazendo os dados do cliente (sem senha), endereço de entrega, item principal e order_items detalhados
    async getOrderWithDetailsById(orderId) {
        return dataSource[this.model].findByPk(orderId, {
            include: [
                {
                    model: dataSource.Customer,
                    attributes: { exclude: ['password', 'cpf'] },
                },
                ADDRESS_PUBLIC_INCLUDE,
                {
                    model: dataSource.Menu_item,
                },
                ORDER_ITEMS_INCLUDE,
            ],
        });
    }

    // Retorna todos os IDs de pedidos existentes no banco ordenados de forma crescente
    async getAllOrderIds() {
        const rows = await dataSource[this.model].findAll({
            attributes: ['id'],
            order: [['id', 'ASC']],
            raw: true,
        });
        return rows.map((row) => row.id);
    }

    // Retorna o ID do último pedido pendente aguardando liberação do admin para entrega
    async getLastPendingOrderId() {
        const pendingOrder = await dataSource[this.model].findOne({
            attributes: ['id'],
            where: {
                status: {
                    [Op.notIn]: ['Saiu para entrega', 'Entregue', 'Cancelado'],
                },
            },
            order: [['id', 'DESC']],
            raw: true,
        });
        return pendingOrder ? pendingOrder.id : null;
    }

    // Atualiza o status do pedido para 'Saiu para entrega' e retorna os detalhes completos
    async releaseOrderForDelivery(orderId) {
        const order = await this.getOrderWithDetailsById(orderId);
        if (!order) {
            return { order: null, alreadyDispatched: false };
        }
        if (order.status === 'Cancelado') {
            throw new RequisicaoIncorreta(
                `O pedido #${order.id} está cancelado e não pode ser liberado para entrega.`
            );
        }
        if (order.status === 'Saiu para entrega' || order.status === 'Entregue') {
            return { order, alreadyDispatched: true };
        }

        await order.update({ status: 'Saiu para entrega' });
        return { order, alreadyDispatched: false };
    }
}

module.exports = OrderServices;
