const express = require("express");
const MenuItemController = require('../controller/MenuItemController.js');
const MenuImageController = require('../controller/MenuImageController.js');
const UnitController = require('../controller/UnitController.js');
const { tokenValidate } = require("../middlewares/jwToken.js");
const { requireRole } = require("../middlewares/authorize.js");
const {
    validateIdParam,
    validatePaginationQuery,
    validateCreateMenuItemInput,
    validateUpdateMenuItemInput,
    validateCreateNestedMenuImageInput,
    validateUnitQuery,
    validateCreateUnitInput,
    validateUpdateUnitInput,
} = require("../middlewares/inputValidator.js");
const routes = express.Router();
const menuItemController = new MenuItemController();
const menuImageController = new MenuImageController();
const unitController = new UnitController();

routes.post("/menu/", tokenValidate, requireRole('admin'), validateCreateMenuItemInput, (req, res, next) => menuItemController.createData(req, res, next));
routes.get("/menu/", validatePaginationQuery, (req, res, next) => menuItemController.getAll(req, res, next));
// Registradas antes de /menu/:id para evitar que "pecas" seja interpretado como :id numérico
routes.get("/menu/pecas", validatePaginationQuery, validateUnitQuery, (req, res, next) => unitController.getAll(req, res, next));
routes.get("/menu/pecas/:id", validateIdParam, (req, res, next) => unitController.getById(req, res, next));
routes.post("/menu/pecas", tokenValidate, requireRole('admin'), validateCreateUnitInput, (req, res, next) => unitController.createData(req, res, next));
routes.put("/menu/pecas/:id", tokenValidate, validateIdParam, requireRole('admin'), validateUpdateUnitInput, (req, res, next) => unitController.updateData(req, res, next));
routes.delete("/menu/pecas/:id", tokenValidate, validateIdParam, requireRole('admin'), (req, res, next) => unitController.deleteData(req, res, next));
routes.get("/menu/:id/images", validateIdParam, (req, res, next) => menuImageController.getByMenuItem(req, res, next));
routes.post("/menu/:id/images", tokenValidate, validateIdParam, requireRole('admin'), validateCreateNestedMenuImageInput, (req, res, next) => menuImageController.createForMenuItem(req, res, next));
routes.get("/menu/:id", validateIdParam, (req, res, next) => menuItemController.getById(req, res, next));
routes.put('/menu/:id', tokenValidate, validateIdParam, requireRole('admin'), validateUpdateMenuItemInput, (req, res, next) => menuItemController.updateData(req, res, next));
routes.delete('/menu/:id', tokenValidate, validateIdParam, requireRole('admin'), (req, res, next) => menuItemController.deleteData(req, res, next));

module.exports = routes;
