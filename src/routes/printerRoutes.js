const express = require('express');
const PrinterController = require('../controller/PrinterController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const {
    validateIdParam,
    validateTableNumberParam,
    validateManualPrintInput,
    validatePrinterConfigInput,
} = require('../middlewares/inputValidator.js');

const routes = express.Router();
const printerController = new PrinterController();

routes.get('/impressora/status', tokenValidate, requireRole('admin'), (req, res, next) =>
    printerController.getStatus(req, res, next)
);
routes.put(
    '/impressora/config',
    tokenValidate,
    requireRole('admin'),
    validatePrinterConfigInput,
    (req, res, next) => printerController.updateConfig(req, res, next)
);
routes.get(
    '/pedidos/pendentes-impressao',
    PrinterController.requirePrintAgentToken,
    (req, res, next) => printerController.getPendingPrints(req, res, next)
);
routes.post(
    '/pedidos/mesa/:number/imprimir-pre-conta',
    tokenValidate,
    requireRole('admin'),
    validateTableNumberParam,
    (req, res, next) => printerController.printTablePreBill(req, res, next)
);
routes.post(
    '/pedidos/:id/imprimir',
    tokenValidate,
    validateIdParam,
    requireRole('admin'),
    validateManualPrintInput,
    (req, res, next) => printerController.printOrderManual(req, res, next)
);

module.exports = routes;
