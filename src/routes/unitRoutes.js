const express = require('express');
const UnitController = require('../controller/UnitController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const {
    validateIdParam,
    validatePaginationQuery,
    validateUnitQuery,
    validateCreateUnitInput,
    validateUpdateUnitInput,
    validateToggleUnitInput,
} = require('../middlewares/inputValidator.js');
const { MAX_MENU_IMAGE_BYTES } = require('../cfg/imageUpload.js');

const routes = express.Router();
const unitController = new UnitController();

const rawImageUploadMiddleware = express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'application/octet-stream'],
    limit: MAX_MENU_IMAGE_BYTES,
});

routes.get('/units/', validatePaginationQuery, validateUnitQuery, (req, res, next) => unitController.getAll(req, res, next));
routes.get('/units/:id', validateIdParam, (req, res, next) => unitController.getById(req, res, next));
routes.post('/units/', tokenValidate, requireRole('admin'), validateCreateUnitInput, (req, res, next) => unitController.createData(req, res, next));
routes.post('/units/:id/image/upload', tokenValidate, validateIdParam, requireRole('admin'), rawImageUploadMiddleware, (req, res, next) => unitController.uploadImage(req, res, next));
routes.patch('/units/:id/toggle', tokenValidate, validateIdParam, requireRole('admin'), validateToggleUnitInput, (req, res, next) => unitController.toggleActive(req, res, next));
routes.put('/units/:id', tokenValidate, validateIdParam, requireRole('admin'), validateUpdateUnitInput, (req, res, next) => unitController.updateData(req, res, next));
routes.delete('/units/:id', tokenValidate, validateIdParam, requireRole('admin'), (req, res, next) => unitController.deleteData(req, res, next));

module.exports = routes;
