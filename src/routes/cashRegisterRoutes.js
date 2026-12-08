const express = require('express');
const CashRegisterController = require('../controller/CashRegisterController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const {
  validateIdParam,
  validatePaginationQuery,
  validateOpenCashRegisterInput,
  validateCloseCashRegisterInput,
  validateCashMovementInput,
} = require('../middlewares/inputValidator.js');

const routes = express.Router();
const cashRegisterController = new CashRegisterController();

routes.get(
  '/cash-register/current',
  tokenValidate,
  requireRole('admin'),
  (req, res, next) => cashRegisterController.getCurrent(req, res, next)
);
routes.post(
  '/cash-register/open',
  tokenValidate,
  requireRole('admin'),
  validateOpenCashRegisterInput,
  (req, res, next) => cashRegisterController.open(req, res, next)
);
routes.post(
  '/cash-register/close',
  tokenValidate,
  requireRole('admin'),
  validateCloseCashRegisterInput,
  (req, res, next) => cashRegisterController.close(req, res, next)
);
routes.post(
  '/cash-register/movements',
  tokenValidate,
  requireRole('admin'),
  validateCashMovementInput,
  (req, res, next) => cashRegisterController.addMovement(req, res, next)
);
routes.delete(
  '/cash-register/movements/:id',
  tokenValidate,
  requireRole('admin'),
  validateIdParam,
  (req, res, next) => cashRegisterController.deleteMovement(req, res, next)
);
routes.get(
  '/cash-register/history',
  tokenValidate,
  requireRole('admin'),
  validatePaginationQuery,
  (req, res, next) => cashRegisterController.getHistory(req, res, next)
);

module.exports = routes;
