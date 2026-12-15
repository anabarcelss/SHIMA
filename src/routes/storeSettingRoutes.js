const express = require('express');
const StoreSettingController = require('../controller/StoreSettingController.js');
const { tokenValidate } = require('../middlewares/jwToken.js');
const { requireRole } = require('../middlewares/authorize.js');
const {
  validateStoreStatusInput,
  validateStoreScheduleInput,
  validateStoreTablesInput,
  validateTableNumberParam,
  validateHighlightsConfigInput,
  validateHighlightsConfigPreviewQuery,
} = require('../middlewares/inputValidator.js');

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
routes.get(
  '/store/tables',
  tokenValidate,
  requireRole('admin'),
  (req, res, next) => storeSettingController.getTables(req, res, next)
);
routes.put(
  '/store/tables',
  tokenValidate,
  requireRole('admin'),
  validateStoreTablesInput,
  (req, res, next) => storeSettingController.updateTables(req, res, next)
);
routes.get(
  '/store/tables/:number/qr',
  tokenValidate,
  requireRole('admin'),
  validateTableNumberParam,
  (req, res, next) => storeSettingController.getTableQr(req, res, next)
);
routes.post(
  '/store/tables/:number/regenerate-token',
  tokenValidate,
  requireRole('admin'),
  validateTableNumberParam,
  (req, res, next) => storeSettingController.regenerateTableToken(req, res, next)
);
routes.get(
  '/public/mesa/:number',
  validateTableNumberParam,
  (req, res, next) => storeSettingController.getPublicTableStatus(req, res, next)
);
routes.get(
  '/store/highlights-config',
  tokenValidate,
  requireRole('admin'),
  validateHighlightsConfigPreviewQuery,
  (req, res, next) => storeSettingController.getHighlightsConfig(req, res, next)
);
routes.put(
  '/store/highlights-config',
  tokenValidate,
  requireRole('admin'),
  validateHighlightsConfigInput,
  (req, res, next) => storeSettingController.updateHighlightsConfig(req, res, next)
);

module.exports = routes;
