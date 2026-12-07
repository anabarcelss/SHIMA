const express = require('express');
const StoreSettingController = require('../controller/StoreSettingController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const { validateStoreStatusInput, validateStoreScheduleInput } = require('../middlewares/inputValidator.js');

const routes = express.Router();
const storeSettingController = new StoreSettingController();

routes.get('/store/status', (req, res, next) => storeSettingController.getStatus(req, res, next));
routes.put(
  '/store/status',
  tokenValidate,
  requireRole('admin'),
  validateStoreStatusInput,
  (req, res, next) => storeSettingController.updateStatus(req, res, next)
);
routes.put(
  '/store/schedule',
  tokenValidate,
  requireRole('admin'),
  validateStoreScheduleInput,
  (req, res, next) => storeSettingController.updateSchedule(req, res, next)
);

module.exports = routes;
