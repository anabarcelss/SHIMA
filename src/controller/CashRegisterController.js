const { CashRegisterServices } = require('../services/CashRegisterServices.js');

class CashRegisterController {
  constructor(cashRegisterServices = new CashRegisterServices()) {
    this.cashRegisterServices = cashRegisterServices;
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
      return res.status(201).json({
        msg: req.body.direction === 'in'
          ? 'Suprimento lançado no caixa com sucesso.'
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
