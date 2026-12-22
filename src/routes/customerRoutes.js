const express = require("express");
const CustomerController = require('../controller/CustomerController.js');
const { tokenValidate } = require("../middlewares/jwToken.js");
const { requireRole, requireSelfOrAdmin } = require("../middlewares/authorize.js");
const {
    createAuthLimiter,
    createLoginLimiter,
    createSessionLimiter,
    createOtpLimiter,
} = require("../middlewares/security.js");
const {
    validateIdParam,
    validatePaginationQuery,
    validateCustomerQuery,
    validateAdminCustomerSearchQuery,
    validateCreateSoftCustomerInput,
    validateSoftAccountCheckInput,
    validateSoftAccountVerifyOtpInput,
    validateForgotPasswordInput,
    validateResetPasswordInput,
    validateRegisterInput,
    validateLoginInput,
    validateCustomerUpdateInput,
    validateCustomerDeleteInput,
} = require("../middlewares/inputValidator.js");

const routes = express.Router();
const customerController = new CustomerController();
const authLimiter = createAuthLimiter();
const loginLimiter = createLoginLimiter();
const sessionLimiter = createSessionLimiter();
const otpLimiter = createOtpLimiter();

// Rotas de autenticação e cadastro de clientes com rate limit por perfil, sanitização, validação, RBAC, anti-IDOR, bcrypt e JWT
routes.post("/register", authLimiter, validateRegisterInput, (req, res, next) => customerController.registerCustomer(req, res, next));
routes.post('/login', loginLimiter, validateLoginInput, (req, res, next) => customerController.customerLogin(req, res, next));
routes.post('/refresh', sessionLimiter, (req, res, next) => customerController.refreshSession(req, res, next));
routes.post('/logout', sessionLimiter, (req, res, next) => customerController.customerLogout(req, res, next));
routes.post('/auth/forgot-password', otpLimiter, validateForgotPasswordInput, (req, res, next) => customerController.forgotPassword(req, res, next));
routes.post('/auth/reset-password', authLimiter, validateResetPasswordInput, (req, res, next) => customerController.resetPassword(req, res, next));
routes.post('/auth/soft-account/check', authLimiter, validateSoftAccountCheckInput, (req, res, next) => customerController.checkSoftAccount(req, res, next));
routes.post('/auth/soft-account/request-otp', otpLimiter, validateSoftAccountCheckInput, (req, res, next) => customerController.requestSoftAccountOtp(req, res, next));
routes.post('/auth/soft-account/verify-otp', authLimiter, validateSoftAccountVerifyOtpInput, (req, res, next) => customerController.verifySoftAccountOtp(req, res, next));
routes.get('/admin/customers/search', tokenValidate, requireRole('admin'), validateAdminCustomerSearchQuery, (req, res, next) => customerController.searchAdminCustomers(req, res, next));
routes.post('/admin/customers/soft', tokenValidate, requireRole('admin'), validateCreateSoftCustomerInput, (req, res, next) => customerController.createSoftCustomer(req, res, next));
routes.post("/users/", authLimiter, validateRegisterInput, (req, res, next) => customerController.registerCustomer(req, res, next));
routes.get("/users/", tokenValidate, requireRole('admin'), validatePaginationQuery, validateCustomerQuery, (req, res, next) => customerController.getAll(req, res, next));
routes.get("/users/:id/profile-summary", tokenValidate, validateIdParam, requireSelfOrAdmin, (req, res, next) => customerController.getProfileSummary(req, res, next));
routes.get("/users/:id", tokenValidate, validateIdParam, requireSelfOrAdmin, (req, res, next) => customerController.getById(req, res, next));
routes.put('/users/:id', tokenValidate, validateIdParam, requireSelfOrAdmin, validateCustomerUpdateInput, (req, res, next) => customerController.updateData(req, res, next));
routes.delete('/users/:id', tokenValidate, validateIdParam, requireSelfOrAdmin, validateCustomerDeleteInput, (req, res, next) => customerController.deleteData(req, res, next));

module.exports = routes;
