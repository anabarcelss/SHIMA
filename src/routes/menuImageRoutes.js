const express = require('express');
const MenuImageController = require('../controller/MenuImageController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const {
    validateIdParam,
    validatePaginationQuery,
    validateMenuImageQuery,
    validateCreateMenuImageInput,
    validateUpdateMenuImageInput,
} = require('../middlewares/inputValidator.js');

const routes = express.Router();
const menuImageController = new MenuImageController();

routes.get('/menu-images/', validatePaginationQuery, validateMenuImageQuery, (req, res, next) => menuImageController.getAll(req, res, next));
routes.get('/menu-images/:id', validateIdParam, (req, res, next) => menuImageController.getById(req, res, next));
routes.post('/menu-images/', tokenValidate, requireRole('admin'), validateCreateMenuImageInput, (req, res, next) => menuImageController.createData(req, res, next));
routes.put('/menu-images/:id', tokenValidate, validateIdParam, requireRole('admin'), validateUpdateMenuImageInput, (req, res, next) => menuImageController.updateData(req, res, next));
routes.delete('/menu-images/:id', tokenValidate, validateIdParam, requireRole('admin'), (req, res, next) => menuImageController.deleteData(req, res, next));

module.exports = routes;
