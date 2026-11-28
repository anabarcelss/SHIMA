const express = require("express");
const CustomerController = require('../controller/CustomerController.js');
const { tokenValidate } = require("../middlewares/jwToken.js");
const { requireRole, requireSelfOrAdmin } = require("../middlewares/authorize.js");
const {
    validateIdParam,
    validateRegisterInput,
    validateLoginInput,
    validateCustomerUpdateInput,
} = require("../middlewares/inputValidator.js");

const routes = express.Router();
const customerController = new CustomerController();

// Rotas de autenticação e cadastro de clientes com sanitização, validação, RBAC, anti-IDOR, bcrypt e JWT
routes.post("/register", validateRegisterInput, (req, res, next) => customerController.registerCustomer(req, res, next));
routes.post('/login', validateLoginInput, (req, res, next) => customerController.customerLogin(req, res, next));
routes.post("/users/", validateRegisterInput, (req, res, next) => customerController.registerCustomer(req, res, next));
routes.get("/users/", tokenValidate, requireRole('admin'), (req, res, next) => customerController.getAll(req, res, next));
routes.get("/users/:id", tokenValidate, validateIdParam, requireSelfOrAdmin, (req, res, next) => customerController.getById(req, res, next));
routes.put('/users/:id', tokenValidate, validateIdParam, requireSelfOrAdmin, validateCustomerUpdateInput, (req, res, next) => customerController.updateData(req, res, next));
routes.delete('/users/:id', tokenValidate, validateIdParam, requireSelfOrAdmin, (req, res, next) => customerController.deleteData(req, res, next));

module.exports = routes;
