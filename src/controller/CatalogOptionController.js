const Controller = require('./Controller.js');
const CatalogOptionServices = require('../services/CatalogOptionServices.js');

const catalogOptionServices = new CatalogOptionServices();

class CatalogOptionController extends Controller {
    constructor() {
        super(catalogOptionServices);
    }

    async getAll(req, res, next) {
        try {
            const filters = req.catalogOptionFilters || {};
            const list = await this.entityService.listOptions({
                type: filters.type || null,
                activeOnly: filters.activeOnly === true,
            });
            return res.status(200).json(list);
        } catch (erro) {
            return next(erro);
        }
    }

    async createData(req, res, next) {
        try {
            const created = await this.entityService.createOption(req.body);
            return res.status(201).json(created);
        } catch (erro) {
            if (erro && erro.status === 409) {
                return res.status(409).json({ message: erro.message });
            }
            return next(erro);
        }
    }

    async updateData(req, res, next) {
        try {
            const updated = await this.entityService.updateOption(Number(req.params.id), req.body);
            return res.status(200).json(updated);
        } catch (erro) {
            if (erro && erro.status === 409) {
                return res.status(409).json({ message: erro.message });
            }
            return next(erro);
        }
    }

    async toggleActive(req, res, next) {
        try {
            const explicitActive =
                req.body && typeof req.body.is_active === 'boolean' ? req.body.is_active : undefined;
            const result = await this.entityService.toggleOption(Number(req.params.id), explicitActive);
            return res.status(200).json(result);
        } catch (erro) {
            return next(erro);
        }
    }

    async deleteData(req, res, next) {
        try {
            const forceRaw = String(req.query?.force ?? '').trim().toLowerCase();
            const force = forceRaw === 'true' || forceRaw === '1';
            const result = await this.entityService.deleteOption(Number(req.params.id), { force });

            if (result.conflict) {
                return res.status(409).json({
                    message:
                        'Este complemento é o padrão de um ou mais combos. Confirme a exclusão (force=true) para desvincular e remover.',
                    affected_combos: result.affected_combos,
                });
            }

            return res.status(200).json({
                message: 'Opção removida com sucesso',
                deleted_id: result.deleted_id,
                unlinked_groups_count: result.unlinked_groups_count,
            });
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = CatalogOptionController;
