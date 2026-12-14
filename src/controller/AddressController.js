const Controller = require('./Controller.js');
const AddressServices = require('../services/AddressServices.js');
const DeliveryFeeServices = require('../services/DeliveryFeeServices.js');
const { loadAuthenticatedUser } = require('../middlewares/authorize.js');
const { formatAddressSummary } = require('../middlewares/inputValidator.js');
const { lookupCep } = require('../cfg/viaCep.js');
const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const dataSource = require('../models');

const addressServices = new AddressServices();
const deliveryFeeServices = new DeliveryFeeServices();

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

    async _attachDeliveryFees(result) {
        const attachList = async (items) => {
            return Promise.all(
                items.map(async (item) => {
                    const plain = typeof item.toJSON === 'function' ? item.toJSON() : { ...item };
                    const feeResolution = await deliveryFeeServices.resolveDeliveryFeeForLocation({
                        cidade: plain.cidade,
                        bairro: plain.bairro,
                        estado: plain.estado,
                    });
                    return {
                        ...plain,
                        delivery: {
                            covered: Boolean(feeResolution.covered),
                            to_be_arranged: Boolean(feeResolution.to_be_arranged),
                            fee: feeResolution.fee !== undefined ? feeResolution.fee : null,
                            region: feeResolution.region || null,
                            message: feeResolution.message || null,
                        },
                    };
                })
            );
        };

        if (Array.isArray(result)) {
            return attachList(result);
        }
        if (result && Array.isArray(result.data)) {
            return {
                ...result,
                data: await attachList(result.data),
            };
        }
        return result;
    }

    // Admin visualiza todos os endereços (exceto quando ?mine=true); cliente comum visualiza apenas os próprios endereços
    async getAll(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            const includeFee = String(req.query?.include_delivery_fee || '').toLowerCase() === 'true';
            const onlyMine = String(req.query?.mine || '').toLowerCase() === 'true';
            const list = authUser.role === 'admin' && !onlyMine
                ? await this.entityService.getAllRegistries({
                    pagination: req.pagination || null,
                })
                : await this.entityService.getAddressesByCustomerId(authUser.id, {
                    pagination: req.pagination || null,
                });

            const payload = includeFee ? await this._attachDeliveryFees(list) : list;
            return this.sendListResponse(res, payload);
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

            const addressPayload = {
                customer_id: targetCustomerId,
                name: req.body.name || 'Principal',
                CEP: req.body.CEP,
                estado: req.body.estado,
                rua: req.body.rua,
                numero_casa: req.body.numero_casa,
                bairro: req.body.bairro,
                cidade: req.body.cidade,
                referencia: req.body.referencia ?? null,
            };

            if (req.viaCepAutoFillNeeded) {
                const cepData = await lookupCep(req.body.CEP);
                addressPayload.rua = addressPayload.rua || cepData.rua;
                addressPayload.bairro = addressPayload.bairro || cepData.bairro;
                addressPayload.cidade = addressPayload.cidade || cepData.cidade;
                addressPayload.estado = addressPayload.estado || cepData.estado;
                if (addressPayload.referencia === null && cepData.complemento) {
                    addressPayload.referencia = cepData.complemento.slice(0, 255);
                }

                const missingFields = ['estado', 'rua', 'bairro', 'cidade'].filter(
                    (field) =>
                        !addressPayload[field] || !/[a-zA-ZÀ-ÿ]/.test(String(addressPayload[field]))
                );
                if (missingFields.length > 0) {
                    return next(
                        new RequisicaoIncorreta(
                            `CEP encontrado no ViaCEP sem os seguintes campos obrigatórios completos: ${missingFields.join(', ')}. Informe-os manualmente.`
                        )
                    );
                }
            }

            const createdAddress = await dataSource.sequelize.transaction(async (transaction) => {
                const record = await this.entityService.createRegistry(addressPayload, {
                    transaction,
                });

                await this._syncCustomerAddressSummary(targetCustomerId, transaction);
                return record;
            });

            const includeFee = String(req.query?.include_delivery_fee || '').toLowerCase() === 'true';
            if (includeFee) {
                const [enriched] = await this._attachDeliveryFees([createdAddress]);
                return res.status(201).json(enriched);
            }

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
