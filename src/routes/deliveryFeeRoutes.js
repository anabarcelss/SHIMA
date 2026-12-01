const express = require('express');
const DeliveryFeeController = require('../controller/DeliveryFeeController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const {
    validateIdParam,
    validateCepParam,
    validatePaginationQuery,
    validateDeliveryFeeQuery,
    validateCreateDeliveryFeeInput,
    validateUpdateDeliveryFeeInput,
} = require('../middlewares/inputValidator.js');

const routes = express.Router();
const deliveryFeeController = new DeliveryFeeController();

routes.get('/cep/:cep', validateCepParam, (req, res, next) =>
    deliveryFeeController.lookupCepWithDelivery(req, res, next)
);
routes.get('/delivery-fees/cities', (req, res, next) =>
    deliveryFeeController.listCities(req, res, next)
);
routes.get(
    '/delivery-fees/',
    validatePaginationQuery,
    validateDeliveryFeeQuery,
    (req, res, next) => deliveryFeeController.getAll(req, res, next)
);
routes.get('/delivery-fees/:id', validateIdParam, (req, res, next) =>
    deliveryFeeController.getById(req, res, next)
);
routes.post(
    '/delivery-fees/',
    tokenValidate,
    requireRole('admin'),
    validateCreateDeliveryFeeInput,
    (req, res, next) => deliveryFeeController.createData(req, res, next)
);
routes.put(
    '/delivery-fees/:id',
    tokenValidate,
    requireRole('admin'),
    validateIdParam,
    validateUpdateDeliveryFeeInput,
    (req, res, next) => deliveryFeeController.updateData(req, res, next)
);
routes.delete(
    '/delivery-fees/:id',
    tokenValidate,
    requireRole('admin'),
    validateIdParam,
    (req, res, next) => deliveryFeeController.deleteData(req, res, next)
);

module.exports = routes;
