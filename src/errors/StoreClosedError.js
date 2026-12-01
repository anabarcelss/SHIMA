const BaseError = require('./BaseError.js');

class StoreClosedError extends BaseError {
  constructor(
    message = 'O restaurante está fechado no momento. Você pode fazer uma encomenda, sujeita à confirmação do restaurante.'
  ) {
    super(message, 403);
    this.code = 'RESTAURANT_CLOSED';
  }

  sendResponse(res) {
    res.status(this.status).send({
      msg: this.message,
      status: this.status,
      code: this.code,
      restaurant_open: false,
      can_preorder: true,
    });
  }
}

module.exports = StoreClosedError;
