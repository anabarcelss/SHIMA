const Controller = require('./Controller.js');
const DeliveryFeeServices = require('../services/DeliveryFeeServices.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const { normalizeLocationName } = require('../cfg/deliveryFeeCatalog.js');
const { lookupCep } = require('../cfg/viaCep.js');

const deliveryFeeServices = new DeliveryFeeServices();

class DeliveryFeeController extends Controller {
    constructor() {
        super(deliveryFeeServices);
    }

    async listCities(req, res, next) {
        try {
            const cities = await this.entityService.getAllCities();
            return res.status(200).json(cities);
        } catch (erro) {
            return next(erro);
        }
    }

    async getAll(req, res, next) {
        try {
            const filters = req.deliveryFeeFilters || {};
            const list = await this.entityService.getAllWithFilters({
                ...filters,
                pagination: req.pagination || null,
            });
            return this.sendListResponse(res, list);
        } catch (erro) {
            return next(erro);
        }
    }

    async getById(req, res, next) {
        try {
            const record = await this.entityService.getRegistryById(Number(req.params.id));
            if (!record) {
                return next(new NotFound('Registro não encontrado'));
            }
            return res.status(200).json(record);
        } catch (erro) {
            return next(erro);
        }
    }

    async createData(req, res, next) {
        try {
            const cityRecord = await this.entityService.findCityByIdOrName({
                cityId: req.body.city_id,
                cityName: req.body.cityName,
                state: req.body.state,
            });
            if (!cityRecord) {
                return next(new RequisicaoIncorreta('Cidade não encontrada no catálogo de entregas'));
            }

            const normalizedNeighborhood = normalizeLocationName(req.body.neighborhood);
            const duplicate = await this.entityService.findByCityAndNormalizedNeighborhood(
                cityRecord.id,
                normalizedNeighborhood
            );
            if (duplicate) {
                return next(new RequisicaoIncorreta('Bairro já cadastrado para esta cidade'));
            }

            const created = await this.entityService.createRegistry({
                city_id: cityRecord.id,
                neighborhood: req.body.neighborhood,
                normalized_neighborhood: normalizedNeighborhood,
                region: req.body.region,
                fee: req.body.fee,
            });

            const hydrated = await this.entityService.getRegistryById(created.id);
            return res.status(201).json(hydrated || created);
        } catch (erro) {
            return next(erro);
        }
    }

    async updateData(req, res, next) {
        const id = Number(req.params.id);
        try {
            const existing = await this.entityService.getRegistryById(id);
            if (!existing) {
                return next(new NotFound('Registro não encontrado'));
            }

            let targetCityId = Number(existing.city_id);
            if (req.body.city_id !== undefined || req.body.cityName !== undefined) {
                const cityRecord = await this.entityService.findCityByIdOrName({
                    cityId: req.body.city_id,
                    cityName: req.body.cityName,
                    state: req.body.state,
                });
                if (!cityRecord) {
                    return next(new RequisicaoIncorreta('Cidade não encontrada no catálogo de entregas'));
                }
                targetCityId = Number(cityRecord.id);
            }

            const targetNeighborhood = req.body.neighborhood ?? existing.neighborhood;
            const targetNormalized = normalizeLocationName(targetNeighborhood);

            if (
                targetCityId !== Number(existing.city_id) ||
                targetNormalized !== existing.normalized_neighborhood
            ) {
                const duplicate = await this.entityService.findByCityAndNormalizedNeighborhood(
                    targetCityId,
                    targetNormalized
                );
                if (duplicate && Number(duplicate.id) !== id) {
                    return next(new RequisicaoIncorreta('Bairro já cadastrado para esta cidade'));
                }
            }

            const updatePayload = {};
            if (targetCityId !== Number(existing.city_id)) {
                updatePayload.city_id = targetCityId;
            }
            if (req.body.neighborhood !== undefined) {
                updatePayload.neighborhood = req.body.neighborhood;
                updatePayload.normalized_neighborhood = targetNormalized;
            }
            if (req.body.region !== undefined) {
                updatePayload.region = req.body.region;
            }
            if (req.body.fee !== undefined) {
                updatePayload.fee = req.body.fee;
            }

            if (Object.keys(updatePayload).length === 0) {
                return res.status(200).json({ msg: 'Alterado com sucesso', update: true });
            }

            const updated = await this.entityService.updateRegistry(updatePayload, id);
            return res.status(200).json({ msg: 'Alterado com sucesso', update: updated });
        } catch (erro) {
            return next(erro);
        }
    }

    // Regra de negócio obrigatória: consulta ViaCEP e cruza com as taxas de entrega da cidade/bairro
    async lookupCepWithDelivery(req, res, next) {
        try {
            const cepData = await lookupCep(req.params.cep);
            const delivery = await this.entityService.resolveDeliveryFeeForLocation({
                cidade: cepData.cidade,
                bairro: cepData.bairro,
                estado: cepData.estado,
            });
            return res.status(200).json({
                ...cepData,
                delivery,
            });
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = DeliveryFeeController;
