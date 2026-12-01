const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const dataSource = require('../models');

// Carrega o usuário autenticado direto do banco para garantir papel (role) atualizado
async function loadAuthenticatedUser(req) {
    if (req.authUser) {
        return req.authUser;
    }
    const tokenPayload = req.user?.user || req.user;
    if (!tokenPayload?.id) {
        throw new BaseError('Acesso negado.', 401);
    }
    const currentUser = await dataSource.Customer.findByPk(Number(tokenPayload.id), {
        attributes: ['id', /* 'email', */ 'cpf', 'role'],
    });
    if (!currentUser) {
        throw new BaseError('Usuário autenticado não encontrado.', 401);
    }
    req.authUser = currentUser;
    return currentUser;
}

// Restringe a rota aos papéis informados (ex.: requireRole('admin'))
function requireRole(...allowedRoles) {
    return async (req, res, next) => {
        try {
            const user = await loadAuthenticatedUser(req);
            if (!allowedRoles.includes(user.role)) {
                return next(new BaseError('Acesso negado: permissão insuficiente.', 403));
            }
            return next();
        } catch (err) {
            return next(err);
        }
    };
}

// Permite acesso apenas ao próprio dono do :id ou a um administrador
async function requireSelfOrAdmin(req, res, next) {
    try {
        const user = await loadAuthenticatedUser(req);
        if (user.role === 'admin' || Number(req.params.id) === Number(user.id)) {
            return next();
        }
        return next(new BaseError('Acesso negado a recurso de outro usuário.', 403));
    } catch (err) {
        return next(err);
    }
}

// Permite acesso apenas ao dono do pedido (customer_id) ou a um administrador
async function requireOrderOwnerOrAdmin(req, res, next) {
    try {
        const user = await loadAuthenticatedUser(req);
        const order = await dataSource.Order.findByPk(Number(req.params.id), {
            attributes: ['id', 'customer_id'],
        });
        if (!order) {
            if (user.role === 'admin') {
                return next(new NotFound('Registro não encontrado'));
            }
            return next(new BaseError('Acesso negado a pedido de outro cliente.', 403));
        }
        if (user.role === 'admin' || Number(order.customer_id) === Number(user.id)) {
            req.authorizedOrder = order;
            return next();
        }
        return next(new BaseError('Acesso negado a pedido de outro cliente.', 403));
    } catch (err) {
        return next(err);
    }
}

// Permite acesso apenas ao dono do endereço (customer_id) ou a um administrador
async function requireAddressOwnerOrAdmin(req, res, next) {
    try {
        const user = await loadAuthenticatedUser(req);
        const address = await dataSource.Address.findByPk(Number(req.params.id), {
            attributes: ['id', 'customer_id'],
        });
        if (!address) {
            if (user.role === 'admin') {
                return next(new NotFound('Registro não encontrado'));
            }
            return next(new BaseError('Acesso negado a endereço de outro cliente.', 403));
        }
        if (user.role === 'admin' || Number(address.customer_id) === Number(user.id)) {
            req.authorizedAddress = address;
            return next();
        }
        return next(new BaseError('Acesso negado a endereço de outro cliente.', 403));
    } catch (err) {
        return next(err);
    }
}

module.exports = {
    loadAuthenticatedUser,
    requireRole,
    requireSelfOrAdmin,
    requireOrderOwnerOrAdmin,
    requireAddressOwnerOrAdmin,
};
