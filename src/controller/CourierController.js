const Controller = require('./Controller.js');
const CourierServices = require('../services/CourierServices.js');

const courierServices = new CourierServices();

class CourierController extends Controller {
    constructor() {
        super(courierServices);
    }

    async getAll(req, res, next) {
        try {
            const activeOnly = Boolean(req.courierFilters && req.courierFilters.activeOnly === true);
            const list = await this.entityService.listCouriers({ activeOnly });
            return res.status(200).json(list);
        } catch (erro) {
            return next(erro);
        }
    }

    async getById(req, res, next) {
        try {
            const result = await this.entityService.getCourierWithDeliveries(Number(req.params.id));
            return res.status(200).json(result);
        } catch (erro) {
            return next(erro);
        }
    }

    async createData(req, res, next) {
        try {
            const created = await this.entityService.createCourier(req.body);
            return res.status(201).json(created);
        } catch (erro) {
            return next(erro);
        }
    }

    async updateData(req, res, next) {
        try {
            const updated = await this.entityService.updateCourier(Number(req.params.id), req.body);
            return res.status(200).json(updated);
        } catch (erro) {
            return next(erro);
        }
    }

    async toggleActive(req, res, next) {
        try {
            const explicitActive =
                req.body && typeof req.body.is_active === 'boolean' ? req.body.is_active : undefined;
            const updated = await this.entityService.toggleCourierActive(
                Number(req.params.id),
                explicitActive
            );
            return res.status(200).json(updated);
        } catch (erro) {
            return next(erro);
        }
    }

    async setDefault(req, res, next) {
        try {
            const isDefault =
                req.body && typeof req.body.is_default === 'boolean' ? req.body.is_default : true;
            const updated = await this.entityService.setDefaultCourier(
                Number(req.params.id),
                isDefault
            );
            return res.status(200).json(updated);
        } catch (erro) {
            return next(erro);
        }
    }

    async deleteData(req, res, next) {
        try {
            const result = await this.entityService.deleteCourier(Number(req.params.id));
            return res.status(200).json({
                msg: 'Motoboy removido com sucesso',
                deleted_id: result.deleted_id,
            });
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = CourierController;
