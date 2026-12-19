const { CashRegisterServices } = require('../services/CashRegisterServices.js');
const { pdvEventBus } = require('../cfg/pdvEventBus.js');

class CashRegisterController {
  constructor(cashRegisterServices = new CashRegisterServices(), options = {}) {
    this.cashRegisterServices = cashRegisterServices;
    this.pdvEventBus = options.pdvEventBus || pdvEventBus;
  }

  _emitCashEvent(payload) {
    if (!this.pdvEventBus || typeof this.pdvEventBus.broadcast !== 'function') return;
    try {
      this.pdvEventBus.broadcast('cash_register.updated', payload);
    } catch (_err) {
      // Falha na notificação SSE nunca deve quebrar o fluxo HTTP principal
    }
  }

  async getCurrent(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const rawFlag = req.query && (req.query.include_reversed ?? req.query.includeReversed);
      const includeReversed = rawFlag === 'true' || rawFlag === '1';
      const state = await this.cashRegisterServices.getCurrentState({ includeReversed });
      return res.status(200).json({
        is_open: Boolean(state.isOpen),
        ...state,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async open(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      await this.cashRegisterServices.openCashRegister({
        initial_balance: req.body.initial_balance,
        notes: req.body.notes || null,
        openedByUser: req.user || null,
      });
      const currentState = await this.cashRegisterServices.getCurrentState();
      this._emitCashEvent({
        cashRegisterId:
          currentState && currentState.cashRegister ? currentState.cashRegister.id : undefined,
        action: 'open',
      });
      return res.status(201).json({
        msg: 'Caixa aberto com sucesso.',
        is_open: true,
        ...currentState,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async close(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const result = await this.cashRegisterServices.closeCashRegister({
        notes: req.body ? req.body.notes : undefined,
        counted_cash: req.body ? req.body.counted_cash : undefined,
      });
      this._emitCashEvent({
        cashRegisterId:
          result && result.cashRegister ? result.cashRegister.id : undefined,
        action: 'close',
      });
      return res.status(200).json({
        msg: 'Caixa fechado com sucesso.',
        ...result,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async addMovement(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const movement = await this.cashRegisterServices.addManualMovement({
        direction: req.body.direction,
        amount: req.body.amount,
        description: req.body.description,
        payment_method: req.body.payment_method,
        user: req.user || null,
      });
      const currentState = await this.cashRegisterServices.getCurrentState();
      this._emitCashEvent({
        cashRegisterId:
          currentState && currentState.cashRegister ? currentState.cashRegister.id : undefined,
        action: 'movement_added',
        direction: req.body.direction,
      });
      return res.status(201).json({
        msg: req.body.direction === 'in'
          ? (req.body.payment_method === 'iFood'
            ? 'Entrada iFood lançada no caixa com sucesso.'
            : 'Suprimento lançado no caixa com sucesso.')
          : 'Sangria lançada no caixa com sucesso.',
        movement,
        summary: currentState.summary,
        cashRegister: currentState.cashRegister,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async deleteMovement(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      await this.cashRegisterServices.deleteMovement(req.params.id);
      const currentState = await this.cashRegisterServices.getCurrentState();
      this._emitCashEvent({
        cashRegisterId:
          currentState && currentState.cashRegister ? currentState.cashRegister.id : undefined,
        action: 'movement_deleted',
      });
      return res.status(200).json({
        msg: 'Lançamento excluído do caixa com sucesso.',
        ...currentState,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async getHistory(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const page = req.pagination ? req.pagination.page : 1;
      const limit = req.pagination ? req.pagination.limit : 20;
      const history = await this.cashRegisterServices.getHistory({ page, limit });
      return res.status(200).json(history);
    } catch (erro) {
      return next(erro);
    }
  }
}

module.exports = CashRegisterController;
