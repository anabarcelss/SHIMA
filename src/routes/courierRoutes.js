const express = require('express');
const CourierController = require('../controller/CourierController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const {
    validateIdParam,
    validatePositiveIntParam,
    validateCourierQuery,
    validateCreateCourierInput,
    validateUpdateCourierInput,
    validateToggleCourierInput,
    validateSetDefaultCourierInput,
    validateCreateWorkLogInput,
    validateUpdateWorkLogInput,
    validateCreateCollaboratorPaymentInput,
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
    validateCourierQuery,
    (req, res, next) => courierController.getById(req, res, next)
);
routes.get(
    '/couriers/:id/work-logs',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateCourierQuery,
    (req, res, next) => courierController.listWorkLogs(req, res, next)
);
routes.post(
    '/couriers/:id/work-logs',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateCreateWorkLogInput,
    (req, res, next) => courierController.createWorkLog(req, res, next)
);
routes.put(
    '/couriers/:id/work-logs/:logId',
    tokenValidate,
    validateIdParam,
    validatePositiveIntParam('logId'),
    requireRole('admin'),
    validateUpdateWorkLogInput,
    (req, res, next) => courierController.updateWorkLog(req, res, next)
);
routes.delete(
    '/couriers/:id/work-logs/:logId',
    tokenValidate,
    validateIdParam,
    validatePositiveIntParam('logId'),
    requireRole('admin'),
    (req, res, next) => courierController.deleteWorkLog(req, res, next)
);
routes.get(
    '/couriers/:id/payments',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateCourierQuery,
    (req, res, next) => courierController.listPayments(req, res, next)
);
routes.post(
    '/couriers/:id/payments',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateCreateCollaboratorPaymentInput,
    (req, res, next) => courierController.createPayment(req, res, next)
);
routes.delete(
    '/couriers/:id/payments/:paymentId',
    tokenValidate,
    validateIdParam,
    validatePositiveIntParam('paymentId'),
    requireRole('admin'),
    (req, res, next) => courierController.deletePayment(req, res, next)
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
