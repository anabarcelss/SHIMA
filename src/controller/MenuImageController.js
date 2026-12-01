const Controller = require('./Controller.js');
const MenuImageServices = require('../services/MenuImageServices.js');
const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const {
    saveUploadedMenuImage,
    removeUploadedMenuImageIfLocal,
} = require('../cfg/imageUpload.js');
const dataSource = require('../models');

const menuImageServices = new MenuImageServices();

class MenuImageController extends Controller {
    constructor() {
        super(menuImageServices);
    }

    // Cria imagem definindo automaticamente a primeira do item como principal (is_primary: true)
    async _createImageTransaction(menuItemId, payload) {
        return dataSource.sequelize.transaction(async (transaction) => {
            let isPrimary;
            if (payload.is_primary === true) {
                await this.entityService.clearPrimaryForMenuItem(menuItemId, null, { transaction });
                isPrimary = true;
            } else {
                const alreadyHasPrimary = await this.entityService.hasPrimaryImage(menuItemId, {
                    transaction,
                });
                isPrimary = !alreadyHasPrimary;
            }

            return this.entityService.createRegistry(
                {
                    ...payload,
                    menu_item_id: Number(menuItemId),
                    is_primary: isPrimary,
                },
                { transaction }
            );
        });
    }

    // Lista todas as imagens ou filtra por ?menu_item_id=<id>
    async getAll(req, res, next) {
        try {
            if (req.query?.menu_item_id !== undefined) {
                const images = await this.entityService.getImagesByMenuItemId(req.query.menu_item_id, {
                    pagination: req.pagination || null,
                });
                return this.sendListResponse(res, images);
            }
            return super.getAll(req, res, next);
        } catch (erro) {
            return next(erro);
        }
    }

    // Lista imagens de um item específico do cardápio (GET /menu/:id/images)
    async getByMenuItem(req, res, next) {
        try {
            const menuItemId = Number(req.params.id);
            const menuItem = await dataSource.Menu_item.findByPk(menuItemId, {
                attributes: ['id'],
            });
            if (!menuItem) {
                return next(new NotFound('Item do cardápio não encontrado'));
            }
            const images = await this.entityService.getImagesByMenuItemId(menuItemId);
            return res.status(200).json(images);
        } catch (erro) {
            return next(erro);
        }
    }

    // Cria imagem vinculada a um item existente (POST /menu-images/)
    async createData(req, res, next) {
        if (!req.body || Object.keys(req.body).length === 0) {
            return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
        }
        try {
            const menuItemId = Number(req.body.menu_item_id);
            const menuItem = await dataSource.Menu_item.findByPk(menuItemId, {
                attributes: ['id'],
            });
            if (!menuItem) {
                return next(new RequisicaoIncorreta('Item do cardápio não encontrado'));
            }

            const createdImage = await this._createImageTransaction(menuItemId, req.body);
            return res.status(201).json(createdImage);
        } catch (erro) {
            return next(erro);
        }
    }

    // Cria imagem vinculada via rota aninhada (POST /menu/:id/images)
    async createForMenuItem(req, res, next) {
        if (!req.body || Object.keys(req.body).length === 0) {
            return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
        }
        try {
            const menuItemId = Number(req.params.id);
            const menuItem = await dataSource.Menu_item.findByPk(menuItemId, {
                attributes: ['id'],
            });
            if (!menuItem) {
                return next(new NotFound('Item do cardápio não encontrado'));
            }

            const createdImage = await this._createImageTransaction(menuItemId, req.body);
            return res.status(201).json(createdImage);
        } catch (erro) {
            return next(erro);
        }
    }

    // Recebe arquivo binário de imagem (desktop ou mobile), valida magic bytes e salva em /uploads/menu/
    async uploadForMenuItem(req, res, next) {
        let savedUploadUrl = null;
        try {
            const menuItemId = Number(req.params.id);
            const menuItem = await dataSource.Menu_item.findByPk(menuItemId, {
                attributes: ['id'],
            });
            if (!menuItem) {
                return next(new NotFound('Item do cardápio não encontrado'));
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

            const queryPrimary = String((req.query && req.query.is_primary) || '')
                .trim()
                .toLowerCase();
            const isPrimary = queryPrimary === 'true' || queryPrimary === '1';

            const createdImage = await this._createImageTransaction(menuItemId, {
                url: savedUploadUrl,
                is_primary: isPrimary,
            });
            return res.status(201).json(createdImage);
        } catch (erro) {
            if (savedUploadUrl) {
                await removeUploadedMenuImageIfLocal(savedUploadUrl).catch(() => {});
            }
            return next(erro);
        }
    }

    // Atualiza imagem, mantendo unicidade de is_primary e promovendo substituta quando necessário
    async updateData(req, res, next) {
        const id = Number(req.params.id);
        const updatePayload = req.body;
        if (!updatePayload || Object.keys(updatePayload).length === 0) {
            return next(new RequisicaoIncorreta());
        }
        try {
            const existing = await this.entityService.getRegistryById(id);
            if (!existing) {
                return next(new NotFound('Registro não encontrado'));
            }

            const oldMenuItemId = Number(existing.menu_item_id);
            const targetMenuItemId =
                updatePayload.menu_item_id !== undefined
                    ? Number(updatePayload.menu_item_id)
                    : oldMenuItemId;

            if (updatePayload.menu_item_id !== undefined) {
                const targetMenuItem = await dataSource.Menu_item.findByPk(targetMenuItemId, {
                    attributes: ['id'],
                });
                if (!targetMenuItem) {
                    return next(new RequisicaoIncorreta('Item do cardápio não encontrado'));
                }
            }

            await dataSource.sequelize.transaction(async (transaction) => {
                const dataToUpdate = { ...updatePayload };

                if (dataToUpdate.is_primary === true) {
                    await this.entityService.clearPrimaryForMenuItem(
                        targetMenuItemId,
                        existing.id,
                        { transaction }
                    );
                } else if (targetMenuItemId !== oldMenuItemId && dataToUpdate.is_primary === undefined) {
                    const targetHasPrimary = await this.entityService.hasPrimaryImage(
                        targetMenuItemId,
                        { transaction }
                    );
                    dataToUpdate.is_primary = !targetHasPrimary;
                }

                await this.entityService.updateRegistry(dataToUpdate, id, { transaction });

                await this.entityService.promoteOldestImageIfNeeded(targetMenuItemId, {
                    preferExcludeId: dataToUpdate.is_primary === false ? existing.id : null,
                    transaction,
                });

                if (targetMenuItemId !== oldMenuItemId) {
                    await this.entityService.promoteOldestImageIfNeeded(oldMenuItemId, {
                        transaction,
                    });
                }
            });

            return res.status(200).json({ msg: 'Alterado com sucesso', update: true });
        } catch (erro) {
            return next(erro);
        }
    }

    // Exclui imagem e promove automaticamente a mais antiga restante se a excluída era principal
    async deleteData(req, res, next) {
        const id = Number(req.params.id);
        try {
            const existing = await this.entityService.getRegistryById(id);
            if (!existing) {
                return next(new NotFound(`ID ${id} não encontrado`));
            }

            await dataSource.sequelize.transaction(async (transaction) => {
                await dataSource.Menu_image.destroy({ where: { id }, transaction });
                if (existing.is_primary) {
                    await this.entityService.promoteOldestImageIfNeeded(existing.menu_item_id, {
                        transaction,
                    });
                }
            });

            await removeUploadedMenuImageIfLocal(existing.url).catch(() => {});

            return res.status(200).json({ msg: `ID ${id} deletado com sucesso` });
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = MenuImageController;
