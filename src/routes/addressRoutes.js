const express = require('express');
const AddressController = require('../controller/AddressController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireAddressOwnerOrAdmin } = require('../middlewares/authorize.js');
const {
    validateIdParam,
    validatePaginationQuery,
    validateCreateAddressInput,
    validateUpdateAddressInput,
} = require('../middlewares/inputValidator.js');

const routes = express.Router();
const addressController = new AddressController();

routes.get('/addresses/', tokenValidate, validatePaginationQuery, (req, res, next) => addressController.getAll(req, res, next));
routes.get('/addresses/:id', tokenValidate, validateIdParam, requireAddressOwnerOrAdmin, (req, res, next) => addressController.getById(req, res, next));
routes.post('/addresses/', tokenValidate, validateCreateAddressInput, (req, res, next) => addressController.createData(req, res, next));
routes.put('/addresses/:id', tokenValidate, validateIdParam, requireAddressOwnerOrAdmin, validateUpdateAddressInput, (req, res, next) => addressController.updateData(req, res, next));
routes.delete('/addresses/:id', tokenValidate, validateIdParam, requireAddressOwnerOrAdmin, (req, res, next) => addressController.deleteData(req, res, next));

module.exports = routes;
