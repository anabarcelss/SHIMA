const StoreSettingServices = require('../services/StoreSettingServices.js');
const { loadAuthenticatedUser } = require('./authorize.js');
const StoreClosedError = require('../errors/StoreClosedError.js');

const defaultStoreSettingServices = new StoreSettingServices();

// Middleware aplicado exclusivamente nas rotas de envio de pedido do usuário
function createCheckStoreOpenForOrder({
  getStatusFn = null,
  loadUserFn = loadAuthenticatedUser,
  nowProvider = null,
} = {}) {
  return async function checkStoreOpenForOrder(req, res, next) {
    try {
      const effectiveNow = typeof nowProvider === 'function' ? nowProvider() : undefined;
      const storeStatus =
        typeof getStatusFn === 'function'
          ? await getStatusFn({ now: effectiveNow })
          : await defaultStoreSettingServices.getStoreStatus({ now: effectiveNow });
      if (storeStatus && storeStatus.is_open === true) {
        return next();
      }

      const authUser = await loadUserFn(req);
      // Administradores podem registrar pedidos manualmente mesmo com o restaurante fechado
      if (authUser && authUser.role === 'admin') {
        return next();
      }

      // Encomendas enviadas pelo cliente com restaurante fechado passam para avaliação do admin
      if (req.body && req.body.is_preorder === true) {
        return next();
      }

      const msg =
        (storeStatus && storeStatus.closed_message) ||
        StoreSettingServices.DEFAULT_CLOSED_MESSAGE;
      return next(new StoreClosedError(msg));
    } catch (erro) {
      return next(erro);
    }
  };
}

const checkStoreOpenForOrder = createCheckStoreOpenForOrder();

module.exports = {
  createCheckStoreOpenForOrder,
  checkStoreOpenForOrder,
};
