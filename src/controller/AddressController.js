const Controller = require('./Controller.js');
const AddressServices = require('../services/AddressServices.js');
const { loadAuthenticatedUser } = require('../middlewares/authorize.js');
const { formatAddressSummary } = require('../middlewares/inputValidator.js');
const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const dataSource = require('../models');

const addressServices = new AddressServices();

class AddressController extends Controller {
    constructor() {
        super(addressServices);
    }

    async _syncCustomerAddressSummary(customerId, transaction) {
        const primary = await this.entityService.getPrimaryAddressByCustomerId(customerId, {
            transaction,
        });
        const summary = primary ? formatAddressSummary(primary.toJSON()) : null;
        await dataSource.Customer.update(
            { address: summary },
            { where: { id: Number(customerId) }, transaction }
        );
    }

    // Admin visualiza todos os endereços; cliente comum visualiza apenas os próprios endereços
    async getAll(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            if (authUser.role === 'admin') {
                return super.getAll(req, res, next);
            }
            const addresses = await this.entityService.getAddressesByCustomerId(authUser.id, {
                pagination: req.pagination || null,
            });
            return this.sendListResponse(res, addresses);
        } catch (erro) {
            return next(erro);
        }
    }

    // Vincula o endereço ao cliente autenticado (admin pode especificar customer_id) e atualiza resumo em customers.address
    async createData(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            if (!req.body || Object.keys(req.body).length === 0) {
                return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
            }

            if (
                authUser.role !== 'admin' &&
                req.body.customer_id !== undefined &&
                Number(req.body.customer_id) !== Number(authUser.id)
            ) {
                return next(
                    new BaseError(
                        'Acesso negado: não é permitido cadastrar endereço para outro cliente.',
                        403
                    )
                );
            }

            const targetCustomerId =
                authUser.role === 'admin' && req.body.customer_id !== undefined
                    ? Number(req.body.customer_id)
                    : Number(authUser.id);

            const customer = await dataSource.Customer.findByPk(targetCustomerId, {
                attributes: ['id'],
            });
            if (!customer) {
                return next(new RequisicaoIncorreta('Cliente não encontrado'));
            }

            const createdAddress = await dataSource.sequelize.transaction(async (transaction) => {
                const record = await this.entityService.createRegistry(
                    {
                        customer_id: targetCustomerId,
                        CEP: req.body.CEP,
                        estado: req.body.estado,
                        rua: req.body.rua,
                        numero_casa: req.body.numero_casa,
                        bairro: req.body.bairro,
                        cidade: req.body.cidade,
                        referencia: req.body.referencia ?? null,
                    },
                    { transaction }
                );

                await this._syncCustomerAddressSummary(targetCustomerId, transaction);
                return record;
            });

            return res.status(201).json(createdAddress);
        } catch (erro) {
            return next(erro);
        }
    }

    async updateData(req, res, next) {
        const id = Number(req.params.id);
        const updatePayload = req.body;
        if (!updatePayload || Object.keys(updatePayload).length === 0) {
            return next(new RequisicaoIncorreta());
        }
        try {
            const authUser = await loadAuthenticatedUser(req);
            const existing = await this.entityService.getRegistryById(id);
            if (!existing) {
                return next(new NotFound('Registro não encontrado'));
            }
            const whereClause =
                authUser.role === 'admin'
                    ? { id }
                    : { id, customer_id: Number(authUser.id) };

            await dataSource.sequelize.transaction(async (transaction) => {
                const updated = await this.entityService.updateRegistry(updatePayload, id, {
                    where: whereClause,
                    transaction,
                });
                if (!updated && authUser.role !== 'admin') {
                    throw new BaseError('Acesso negado a endereço de outro cliente.', 403);
                }
                await this._syncCustomerAddressSummary(existing.customer_id, transaction);
            });
            return res.status(200).json({ msg: 'Alterado com sucesso', update: true });
        } catch (erro) {
            return next(erro);
        }
    }

    async deleteData(req, res, next) {
        const id = Number(req.params.id);
        try {
            const authUser = await loadAuthenticatedUser(req);
            const existing = await this.entityService.getRegistryById(id);
            if (!existing) {
                return next(new NotFound(`ID ${id} não encontrado`));
            }
            const whereClause =
                authUser.role === 'admin'
                    ? { id }
                    : { id, customer_id: Number(authUser.id) };

            await dataSource.sequelize.transaction(async (transaction) => {
                const deletedCount = await dataSource.Address.destroy({
                    where: whereClause,
                    transaction,
                });
                if (deletedCount === 0 && authUser.role !== 'admin') {
                    throw new BaseError('Acesso negado a endereço de outro cliente.', 403);
                }
                await this._syncCustomerAddressSummary(existing.customer_id, transaction);
            });
            return res.status(200).json({ msg: `ID ${id} deletado com sucesso` });
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = AddressController;
