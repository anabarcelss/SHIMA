const Controller = require('./Controller.js');
const MenuItemServices = require("../services/MenuItemServices.js");
const MenuImageServices = require("../services/MenuImageServices.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const NotFound = require("../errors/NotFound.js");
const { pdvEventBus } = require("../cfg/pdvEventBus.js");
const dataSource = require("../models");

const menuItemServices = new MenuItemServices();
const menuImageServices = new MenuImageServices();

class MenuItemController extends Controller {
    constructor(options = {}) {
        super(menuItemServices);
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

    async getAll(req, res, next) {
        try {
            const list = await this.entityService.getAllRegistries({
                pagination: req.pagination || null,
                featuredOnly: req.menuFilters ? req.menuFilters.featuredOnly : null,
                search: req.menuFilters ? req.menuFilters.search : null,
                searchItemId: req.menuFilters ? req.menuFilters.searchItemId : null,
            });
            return this.sendListResponse(res, list);
        } catch (erro) {
            return next(erro);
        }
    }

    // Cria item do cardápio e persiste imagens aninhadas opcionais na mesma transação
    async createData(req, res, next) {
        if (!req.body || Object.keys(req.body).length === 0) {
            return next(new RequisicaoIncorreta("Dados para criação não fornecidos"));
        }

        try {
            const { images, unit_ids, ...menuItemFields } = req.body;
            const createdPayload = await dataSource.sequelize.transaction(async (transaction) => {
                const newItem = await this.entityService.createRegistry(menuItemFields, {
                    transaction,
                });

                if (Array.isArray(unit_ids)) {
                    await this.entityService.replaceLinkedUnits(newItem.id, unit_ids, { transaction });
                } else {
                    await this.entityService.autoLinkUnitsForNewCombo(newItem, transaction);
                }

                const createdImages = [];
                if (Array.isArray(images) && images.length > 0) {
                    for (const img of images) {
                        const imgRecord = await menuImageServices.createRegistry(
                            { ...img, menu_item_id: newItem.id },
                            { transaction }
                        );
                        createdImages.push(imgRecord.toJSON());
                    }
                    createdImages.sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.id - b.id);
                }

                return {
                    ...newItem.toJSON(),
                    images: createdImages,
                };
            });

            const hydrated = await this.entityService.getRegistryById(createdPayload.id);
            return res.status(201).json(hydrated || createdPayload);
        } catch (erro) {
            return next(erro);
        }
    }

    async getHighlights(req, res, next) {
        try {
            const limit = req.highlightLimit !== undefined ? req.highlightLimit : null;
            const list = await this.entityService.getBestSellingComboHighlights({ limit });
            return res.status(200).json(list);
        } catch (erro) {
            return next(erro);
        }
    }

    async updateData(req, res, next) {
        const { id } = req.params;
        const updateData = req.body;
        if (!updateData || Object.keys(updateData).length === 0) {
            return next(new RequisicaoIncorreta());
        }
        try {
            const numericId = Number(id);
            const existing = await this.entityService.getRegistryById(numericId);
            if (!existing) {
                return next(new NotFound("Registro não encontrado"));
            }
            const update = await this.entityService.updateRegistry(updateData, numericId);
            const resolvedStock =
                update && update.stock !== undefined
                    ? Number(update.stock)
                    : updateData.stock !== undefined
                      ? Number(updateData.stock)
                      : existing.stock !== undefined
                        ? Number(existing.stock)
                        : undefined;
            this._emitMenuEvent({
                menuItemId: numericId,
                stock: Number.isFinite(resolvedStock) ? resolvedStock : undefined,
                action: 'updated',
            });
            return res.status(200).json({ msg: "Alterado com sucesso", update });
        } catch (erro) {
            return next(erro);
        }
    }

    async updateComplementGroups(req, res, next) {
        try {
            const updated = await this.entityService.replaceComplementGroups(
                Number(req.params.id),
                req.body.groups || []
            );
            return res.status(200).json(updated);
        } catch (erro) {
            return next(erro);
        }
    }

    async updateLinkedUnits(req, res, next) {
        try {
            const menuItemId = Number(req.params.id);
            const updated = await this.entityService.replaceLinkedUnits(
                menuItemId,
                req.body.unit_ids || []
            );
            this._emitMenuEvent({
                menuItemId,
                action: 'units_updated',
            });
            return res.status(200).json(updated);
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = MenuItemController;
