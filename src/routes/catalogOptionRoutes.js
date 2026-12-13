const express = require('express');
const CatalogOptionController = require('../controller/CatalogOptionController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const {
    validateIdParam,
    validateCatalogOptionQuery,
    validateCreateCatalogOptionInput,
    validateUpdateCatalogOptionInput,
    validateToggleCatalogOptionInput,
} = require('../middlewares/inputValidator.js');

const routes = express.Router();
const catalogOptionController = new CatalogOptionController();

routes.get(
    '/catalog-options/',
    validateCatalogOptionQuery,
    (req, res, next) => catalogOptionController.getAll(req, res, next)
);
routes.post(
    '/catalog-options/',
    tokenValidate,
    requireRole('admin'),
    validateCreateCatalogOptionInput,
    (req, res, next) => catalogOptionController.createData(req, res, next)
);
routes.put(
    '/catalog-options/:id',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateUpdateCatalogOptionInput,
    (req, res, next) => catalogOptionController.updateData(req, res, next)
);
routes.patch(
    '/catalog-options/:id/toggle',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateToggleCatalogOptionInput,
    (req, res, next) => catalogOptionController.toggleActive(req, res, next)
);
routes.delete(
    '/catalog-options/:id',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    (req, res, next) => catalogOptionController.deleteData(req, res, next)
);

module.exports = routes;
