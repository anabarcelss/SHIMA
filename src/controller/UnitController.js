const Controller = require('./Controller.js');
const UnitServices = require('../services/UnitServices.js');
const { pdvEventBus } = require('../cfg/pdvEventBus.js');
const {
    saveUploadedMenuImage,
    removeUploadedMenuImageIfLocal,
} = require('../cfg/imageUpload.js');
const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const dataSource = require('../models');

const unitServices = new UnitServices();

class UnitController extends Controller {
    constructor(options = {}) {
        super(unitServices);
        this.pdvEventBus = options.pdvEventBus || pdvEventBus;
    }

    _emitMenuEvent(payload) {
        if (!this.pdvEventBus || typeof this.pdvEventBus.broadcast !== 'function') return;
        try {
            this.pdvEventBus.broadcast('menu.updated', payload);
        } catch (_err) {
            // Falha na notificação SSE nunca deve quebrar o fluxo HTTP principal
        }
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

    async updateData(req, res, next) {
        const hadActiveChange = Boolean(req.body && req.body.is_active !== undefined);
        const hadImageChange = Boolean(req.body && req.body.image_url !== undefined);
        const unitId = Number(req.params.id);
        let previousImageUrl = null;
        if (hadImageChange && dataSource.Unit) {
            try {
                const existing = await dataSource.Unit.findByPk(unitId, { attributes: ['id', 'image_url'] });
                if (existing && existing.image_url) {
                    previousImageUrl = existing.image_url;
                }
            } catch (_err) {
                previousImageUrl = null;
            }
        }
        const originalJson = res.json.bind(res);
        res.json = (body) => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
                if (hadImageChange && previousImageUrl && previousImageUrl !== req.body.image_url) {
                    removeUploadedMenuImageIfLocal(previousImageUrl).catch(() => {});
                }
                if (hadActiveChange) {
                    this._emitMenuEvent({
                        unitId,
                        isActive: Boolean(req.body.is_active),
                        action: 'unit_toggled',
                    });
                } else if (hadImageChange) {
                    this._emitMenuEvent({
                        unitId,
                        action: 'unit_updated',
                    });
                }
            }
            return originalJson(body);
        };
        return super.updateData(req, res, next);
    }

    async deleteData(req, res, next) {
        const unitId = Number(req.params.id);
        let previousImageUrl = null;
        if (dataSource.Unit) {
            try {
                const existing = await dataSource.Unit.findByPk(unitId, { attributes: ['id', 'image_url'] });
                if (existing && existing.image_url) {
                    previousImageUrl = existing.image_url;
                }
            } catch (_err) {
                previousImageUrl = null;
            }
        }
        const originalJson = res.json.bind(res);
        res.json = (body) => {
            if (res.statusCode >= 200 && res.statusCode < 300 && previousImageUrl) {
                removeUploadedMenuImageIfLocal(previousImageUrl).catch(() => {});
            }
            return originalJson(body);
        };
        return super.deleteData(req, res, next);
    }

    async uploadImage(req, res, next) {
        let savedUploadUrl = null;
        try {
            const unitId = Number(req.params.id);
            const existing = await dataSource.Unit.findByPk(unitId, {
                attributes: ['id', 'image_url'],
            });
            if (!existing) {
                return next(new NotFound('Peça unitária não encontrada'));
            }

            if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
                return next(
                    new RequisicaoIncorreta(
                        'Arquivo de imagem inválido: envie JPG, PNG, WEBP ou AVIF de até 5MB'
                    )
                );
            }

            const uploadResult = await saveUploadedMenuImage(req.body);
            if (uploadResult.error) {
                if (uploadResult.status === 413) {
                    return next(new BaseError(uploadResult.error, 413));
                }
                return next(new RequisicaoIncorreta(uploadResult.error));
            }
            savedUploadUrl = uploadResult.url;

            const { unit, previousImageUrl } = await this.entityService.updateUnitImageUrl(
                unitId,
                savedUploadUrl
            );
            if (previousImageUrl && previousImageUrl !== savedUploadUrl) {
                await removeUploadedMenuImageIfLocal(previousImageUrl).catch(() => {});
            }

            this._emitMenuEvent({
                unitId,
                action: 'unit_updated',
            });

            return res.status(200).json({
                msg: 'Foto da peça atualizada com sucesso',
                unit,
            });
        } catch (erro) {
            if (savedUploadUrl) {
                await removeUploadedMenuImageIfLocal(savedUploadUrl).catch(() => {});
            }
            return next(erro);
        }
    }

    async toggleActive(req, res, next) {
        try {
            const unitId = Number(req.params.id);
            const explicitActive =
                req.body && typeof req.body.is_active === 'boolean' ? req.body.is_active : undefined;
            const result = await this.entityService.toggleUnitActive(unitId, explicitActive);
            this._emitMenuEvent({
                unitId,
                isActive: Boolean(result.unit && result.unit.is_active),
                affectedMenuItemIds: (result.affected_combos || []).map((c) => c.id),
                action: 'unit_toggled',
            });
            return res.status(200).json(result);
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = UnitController;
