const express = require('express');
const CourierController = require('../controller/CourierController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const {
    validateIdParam,
    validateCourierQuery,
    validateCreateCourierInput,
    validateUpdateCourierInput,
    validateToggleCourierInput,
    validateSetDefaultCourierInput,
} = require('../middlewares/inputValidator.js');

const routes = express.Router();
const courierController = new CourierController();

routes.get(
    '/couriers/',
    tokenValidate,
    requireRole('admin'),
    validateCourierQuery,
    (req, res, next) => courierController.getAll(req, res, next)
);
routes.get(
    '/couriers/:id',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    (req, res, next) => courierController.getById(req, res, next)
);
routes.post(
    '/couriers/',
    tokenValidate,
    requireRole('admin'),
    validateCreateCourierInput,
    (req, res, next) => courierController.createData(req, res, next)
);
routes.put(
    '/couriers/:id',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateUpdateCourierInput,
    (req, res, next) => courierController.updateData(req, res, next)
);
routes.patch(
    '/couriers/:id/toggle',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateToggleCourierInput,
    (req, res, next) => courierController.toggleActive(req, res, next)
);
routes.patch(
    '/couriers/:id/default',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateSetDefaultCourierInput,
    (req, res, next) => courierController.setDefault(req, res, next)
);
routes.delete(
    '/couriers/:id',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    (req, res, next) => courierController.deleteData(req, res, next)
);

module.exports = routes;
