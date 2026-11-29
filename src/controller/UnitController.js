const Controller = require('./Controller.js');
const UnitServices = require('../services/UnitServices.js');

const unitServices = new UnitServices();

class UnitController extends Controller {
    constructor() {
        super(unitServices);
    }

    // Lista peças unitárias aplicando o filtro ?category=/?categoria= e paginação opcional
    async getAll(req, res, next) {
        try {
            const filters = {
                pagination: req.pagination || null,
            };
            if (req.validatedUnitCategory) {
                filters.category = req.validatedUnitCategory;
            }
            const list = await this.entityService.getAllRegistries(filters);
            return this.sendListResponse(res, list);
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = UnitController;
