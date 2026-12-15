const Controller = require('./Controller.js');
const MenuItemServices = require("../services/MenuItemServices.js");
const MenuImageServices = require("../services/MenuImageServices.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const dataSource = require("../models");

const menuItemServices = new MenuItemServices();
const menuImageServices = new MenuImageServices();

class MenuItemController extends Controller {
    constructor() {
        super(menuItemServices);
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
            const { images, ...menuItemFields } = req.body;
            const createdPayload = await dataSource.sequelize.transaction(async (transaction) => {
                const newItem = await this.entityService.createRegistry(menuItemFields, {
                    transaction,
                });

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

            return res.status(201).json(createdPayload);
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
}

module.exports = MenuItemController;
