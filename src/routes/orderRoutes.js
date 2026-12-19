const express = require("express");
const OrderController = require('../controller/OrderController.js');
const { tokenValidate } = require("../middlewares/jwToken.js");
const { requireRole, requireOrderOwnerOrAdmin } = require("../middlewares/authorize.js");
const { checkStoreOpenForOrder } = require("../middlewares/storeStatus.js");
const {
    validateIdParam,
    validatePaginationQuery,
    validateOrderQuery,
    validateCreateOrderInput,
    validateUpdateOrderInput,
    validateDispatchOrderInput,
    validateResendWhatsAppInput,
    validateDashboardQuery,
    validatePublicTableOrderInput,
    validateTableNumberParam,
    validateCloseTableInput,
    validateTransferTableInput,
} = require("../middlewares/inputValidator.js");

const routes = express.Router();
const orderController = new OrderController();

routes.post("/pedidos/mesa", validatePublicTableOrderInput, (req, res, next) => orderController.createPublicTableOrder(req, res, next));
routes.post("/pedidos/mesa/:number/fechar", tokenValidate, requireRole('admin'), validateTableNumberParam, validateCloseTableInput, (req, res, next) => orderController.closeTableOrders(req, res, next));
routes.post("/pedidos/mesa/:number/transferir", tokenValidate, requireRole('admin'), validateTableNumberParam, validateTransferTableInput, (req, res, next) => orderController.transferTableOrders(req, res, next));
routes.post("/pedidos/", tokenValidate, validateCreateOrderInput, checkStoreOpenForOrder, (req, res, next) => orderController.createData(req, res, next));
routes.get("/pedidos/", tokenValidate, validatePaginationQuery, validateOrderQuery, (req, res, next) => orderController.getAll(req, res, next));
routes.get('/pedidos/dashboard', tokenValidate, requireRole('admin'), validateDashboardQuery, (req, res, next) => orderController.getDashboard(req, res, next));
routes.get('/pedidos/stream', tokenValidate, requireRole('admin'), (req, res, next) => orderController.streamPdvEvents(req, res, next));
routes.post('/admin/orders/:id/resend-whatsapp', tokenValidate, validateIdParam, requireRole('admin'), validateResendWhatsAppInput, (req, res, next) => orderController.resendOrderWhatsApp(req, res, next));
routes.patch('/pedidos/despachar-ultimo', tokenValidate, requireRole('admin'), validateDispatchOrderInput, (req, res, next) => orderController.dispatchLastOrder(req, res, next));
routes.patch('/pedidos/:id/despachar', tokenValidate, validateIdParam, requireRole('admin'), validateDispatchOrderInput, (req, res, next) => orderController.dispatchOrderById(req, res, next));
routes.post('/pedidos/:id/acompanhar-whatsapp', tokenValidate, validateIdParam, requireOrderOwnerOrAdmin, (req, res, next) => orderController.trackOrderViaWhatsApp(req, res, next));
routes.get("/pedidos/:id", tokenValidate, validateIdParam, requireOrderOwnerOrAdmin, (req, res, next) => orderController.getById(req, res, next));
routes.put('/pedidos/:id', tokenValidate, validateIdParam, requireRole('admin'), validateUpdateOrderInput, (req, res, next) => orderController.updateData(req, res, next));
routes.delete('/pedidos/:id', tokenValidate, validateIdParam, requireRole('admin'), (req, res, next) => orderController.deleteData(req, res, next));

module.exports = routes;
