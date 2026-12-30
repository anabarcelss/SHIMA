const Controller = require('./Controller.js');
const CourierServices = require('../services/CourierServices.js');

const courierServices = new CourierServices();

class CourierController extends Controller {
    constructor() {
        super(courierServices);
    }

    async getAll(req, res, next) {
        try {
            const filters = req.courierFilters || {};
            const list = await this.entityService.listCouriers({
                activeOnly: Boolean(filters.activeOnly === true),
                deliveryOnly: Boolean(filters.deliveryOnly === true),
                roleTitle: filters.roleTitle || null,
                period: filters.period || 'all',
                date: filters.date || null,
                start_date: filters.start_date || null,
                end_date: filters.end_date || null,
            });
            return res.status(200).json(list);
        } catch (erro) {
            return next(erro);
        }
    }

    async getById(req, res, next) {
        try {
            const filters = req.courierFilters || {};
            const result = await this.entityService.getCourierWithDeliveries(Number(req.params.id), {
                period: filters.period || 'all',
                date: filters.date || null,
                start_date: filters.start_date || null,
                end_date: filters.end_date || null,
            });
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
                msg: 'Colaborador removido com sucesso',
                deleted_id: result.deleted_id,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    async listWorkLogs(req, res, next) {
        try {
            const logs = await this.entityService.collaboratorWorkLogServices.listWorkLogs(
                Number(req.params.id),
                req.courierFilters || {}
            );
            return res.status(200).json(logs);
        } catch (erro) {
            return next(erro);
        }
    }

    async createWorkLog(req, res, next) {
        try {
            const created = await this.entityService.collaboratorWorkLogServices.createWorkLog(
                Number(req.params.id),
                req.body
            );
            return res.status(201).json(created);
        } catch (erro) {
            return next(erro);
        }
    }

    async updateWorkLog(req, res, next) {
        try {
            const updated = await this.entityService.collaboratorWorkLogServices.updateWorkLog(
                Number(req.params.id),
                Number(req.params.logId),
                req.body
            );
            return res.status(200).json(updated);
        } catch (erro) {
            return next(erro);
        }
    }

    async deleteWorkLog(req, res, next) {
        try {
            const result = await this.entityService.collaboratorWorkLogServices.deleteWorkLog(
                Number(req.params.id),
                Number(req.params.logId)
            );
            return res.status(200).json({
                msg: 'Lançamento de diária removido com sucesso',
                deleted_id: result.deleted_id,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    async listPayments(req, res, next) {
        try {
            const payments = await this.entityService.collaboratorWorkLogServices.listPayments(
                Number(req.params.id),
                req.courierFilters || {}
            );
            return res.status(200).json(payments);
        } catch (erro) {
            return next(erro);
        }
    }

    async createPayment(req, res, next) {
        try {
            const adminName = (req.authUser && req.authUser.name) || 'Admin';
            const created = await this.entityService.collaboratorWorkLogServices.createPayment(
                Number(req.params.id),
                req.body,
                adminName
            );
            return res.status(201).json(created);
        } catch (erro) {
            return next(erro);
        }
    }

    async deletePayment(req, res, next) {
        try {
            const result = await this.entityService.collaboratorWorkLogServices.deletePayment(
                Number(req.params.id),
                Number(req.params.paymentId)
            );
            return res.status(200).json({
                msg: 'Pagamento removido com sucesso',
                deleted_id: result.deleted_id,
            });
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = CourierController;
