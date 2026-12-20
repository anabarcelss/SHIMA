const express = require("express");
const MenuItemController = require('../controller/MenuItemController.js');
const MenuImageController = require('../controller/MenuImageController.js');
const UnitController = require('../controller/UnitController.js');
const { tokenValidate } = require("../middlewares/jwToken.js");
const { requireRole } = require("../middlewares/authorize.js");
const {
    validateIdParam,
    validatePaginationQuery,
    validateMenuQuery,
    validateMenuHighlightsQuery,
    validateComboComplementGroupsInput,
    validateMenuItemUnitsInput,
    validateCreateMenuItemInput,
    validateUpdateMenuItemInput,
    validateCreateNestedMenuImageInput,
    validateUnitQuery,
    validateCreateUnitInput,
    validateUpdateUnitInput,
    validateToggleUnitInput,
} = require("../middlewares/inputValidator.js");
const { MAX_MENU_IMAGE_BYTES } = require("../cfg/imageUpload.js");
const routes = express.Router();
const menuItemController = new MenuItemController();
const menuImageController = new MenuImageController();
const unitController = new UnitController();

const rawImageUploadMiddleware = express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'application/octet-stream'],
    limit: MAX_MENU_IMAGE_BYTES,
});

routes.post("/menu/", tokenValidate, requireRole('admin'), validateCreateMenuItemInput, (req, res, next) => menuItemController.createData(req, res, next));
routes.get("/menu/", validatePaginationQuery, validateMenuQuery, (req, res, next) => menuItemController.getAll(req, res, next));
// Registradas antes de /menu/:id para evitar que "destaques" e "pecas" sejam interpretados como :id numérico
routes.get("/menu/destaques", validateMenuHighlightsQuery, (req, res, next) => menuItemController.getHighlights(req, res, next));
routes.get("/menu/pecas", validatePaginationQuery, validateUnitQuery, (req, res, next) => unitController.getAll(req, res, next));
routes.get("/menu/pecas/:id", validateIdParam, (req, res, next) => unitController.getById(req, res, next));
routes.post("/menu/pecas", tokenValidate, requireRole('admin'), validateCreateUnitInput, (req, res, next) => unitController.createData(req, res, next));
routes.post("/menu/pecas/:id/image/upload", tokenValidate, validateIdParam, requireRole('admin'), rawImageUploadMiddleware, (req, res, next) => unitController.uploadImage(req, res, next));
routes.patch("/menu/pecas/:id/toggle", tokenValidate, validateIdParam, requireRole('admin'), validateToggleUnitInput, (req, res, next) => unitController.toggleActive(req, res, next));
routes.put("/menu/pecas/:id", tokenValidate, validateIdParam, requireRole('admin'), validateUpdateUnitInput, (req, res, next) => unitController.updateData(req, res, next));
routes.delete("/menu/pecas/:id", tokenValidate, validateIdParam, requireRole('admin'), (req, res, next) => unitController.deleteData(req, res, next));
routes.put("/menu/:id/units", tokenValidate, validateIdParam, requireRole('admin'), validateMenuItemUnitsInput, (req, res, next) => menuItemController.updateLinkedUnits(req, res, next));
routes.put("/menu/:id/complement-groups", tokenValidate, validateIdParam, requireRole('admin'), validateComboComplementGroupsInput, (req, res, next) => menuItemController.updateComplementGroups(req, res, next));
routes.get("/menu/:id/images", validateIdParam, (req, res, next) => menuImageController.getByMenuItem(req, res, next));
routes.post("/menu/:id/images/upload", tokenValidate, validateIdParam, requireRole('admin'), rawImageUploadMiddleware, (req, res, next) => menuImageController.uploadForMenuItem(req, res, next));
routes.post("/menu/:id/images", tokenValidate, validateIdParam, requireRole('admin'), validateCreateNestedMenuImageInput, (req, res, next) => menuImageController.createForMenuItem(req, res, next));
routes.get("/menu/:id", validateIdParam, (req, res, next) => menuItemController.getById(req, res, next));
routes.put('/menu/:id', tokenValidate, validateIdParam, requireRole('admin'), validateUpdateMenuItemInput, (req, res, next) => menuItemController.updateData(req, res, next));
routes.delete('/menu/:id', tokenValidate, validateIdParam, requireRole('admin'), (req, res, next) => menuItemController.deleteData(req, res, next));

module.exports = routes;
