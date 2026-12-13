const Controller = require('./Controller.js');
const UnitServices = require('../services/UnitServices.js');

const unitServices = new UnitServices();

class UnitController extends Controller {
    constructor() {
        super(unitServices);
    }

    // Lista peças unitárias aplicando ?category=/?categoria=, ?include_paused=true e paginação opcional
    async getAll(req, res, next) {
        try {
            const includePausedRaw = String(req.query?.include_paused ?? '').trim().toLowerCase();
            const includePaused = includePausedRaw === 'true' || includePausedRaw === '1';
            const filters = {
                pagination: req.pagination || null,
                includePaused,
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
