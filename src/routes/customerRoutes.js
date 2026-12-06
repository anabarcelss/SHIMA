const express = require("express");
const CustomerController = require('../controller/CustomerController.js');
const { tokenValidate } = require("../middlewares/jwToken.js");
const { requireRole, requireSelfOrAdmin } = require("../middlewares/authorize.js");
const { createAuthLimiter } = require("../middlewares/security.js");
const {
    validateIdParam,
    validatePaginationQuery,
    validateCustomerQuery,
    validateRegisterInput,
    validateLoginInput,
    validateCustomerUpdateInput,
    validateCustomerDeleteInput,
} = require("../middlewares/inputValidator.js");

const routes = express.Router();
const customerController = new CustomerController();
const authLimiter = createAuthLimiter();

// Rotas de autenticação e cadastro de clientes com rate limit estrito, sanitização, validação, RBAC, anti-IDOR, bcrypt e JWT
routes.post("/register", authLimiter, validateRegisterInput, (req, res, next) => customerController.registerCustomer(req, res, next));
routes.post('/login', authLimiter, validateLoginInput, (req, res, next) => customerController.customerLogin(req, res, next));
routes.post('/refresh', authLimiter, (req, res, next) => customerController.refreshSession(req, res, next));
routes.post('/logout', authLimiter, (req, res, next) => customerController.customerLogout(req, res, next));
routes.post("/users/", authLimiter, validateRegisterInput, (req, res, next) => customerController.registerCustomer(req, res, next));
routes.get("/users/", tokenValidate, requireRole('admin'), validatePaginationQuery, validateCustomerQuery, (req, res, next) => customerController.getAll(req, res, next));
routes.get("/users/:id/profile-summary", tokenValidate, validateIdParam, requireSelfOrAdmin, (req, res, next) => customerController.getProfileSummary(req, res, next));
routes.get("/users/:id", tokenValidate, validateIdParam, requireSelfOrAdmin, (req, res, next) => customerController.getById(req, res, next));
routes.put('/users/:id', tokenValidate, validateIdParam, requireSelfOrAdmin, validateCustomerUpdateInput, (req, res, next) => customerController.updateData(req, res, next));
routes.delete('/users/:id', tokenValidate, validateIdParam, requireSelfOrAdmin, validateCustomerDeleteInput, (req, res, next) => customerController.deleteData(req, res, next));

module.exports = routes;
