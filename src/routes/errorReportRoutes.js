const express = require('express');
const ErrorReportController = require('../controller/ErrorReportController.js');
const { tokenValidate, optionalTokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const { requireErrorReportsEnabled } = require('../cfg/devFeatures.js');
const {
    validateIdParam,
    validatePaginationQuery,
    validateDeviceProfileInput,
    validateCreateErrorReportInput,
    validateUpdateErrorReportInput,
    validateErrorReportQuery,
} = require('../middlewares/inputValidator.js');

const routes = express.Router();
const errorReportController = new ErrorReportController();

// Todas as rotas de relato de erro só funcionam fora de produção (APP_ENV !== 'production')
routes.get(
    '/error-reports/my-device',
    requireErrorReportsEnabled,
    tokenValidate,
    (req, res, next) => errorReportController.getMyDeviceProfile(req, res, next)
);
routes.put(
    '/error-reports/my-device',
    requireErrorReportsEnabled,
    tokenValidate,
    validateDeviceProfileInput,
    (req, res, next) => errorReportController.upsertMyDeviceProfile(req, res, next)
);

routes.post(
    '/error-reports/',
    requireErrorReportsEnabled,
    optionalTokenValidate,
    validateCreateErrorReportInput,
    (req, res, next) => errorReportController.createReport(req, res, next)
);
routes.get(
    '/error-reports/',
    requireErrorReportsEnabled,
    tokenValidate,
    requireRole('admin'),
    validatePaginationQuery,
    validateErrorReportQuery,
    (req, res, next) => errorReportController.getAll(req, res, next)
);
routes.get(
    '/error-reports/:id',
    requireErrorReportsEnabled,
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    (req, res, next) => errorReportController.getById(req, res, next)
);
routes.put(
    '/error-reports/:id',
    requireErrorReportsEnabled,
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateUpdateErrorReportInput,
    (req, res, next) => errorReportController.updateData(req, res, next)
);
routes.delete(
    '/error-reports/:id',
    requireErrorReportsEnabled,
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    (req, res, next) => errorReportController.deleteData(req, res, next)
);

module.exports = routes;
