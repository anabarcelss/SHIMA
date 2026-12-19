const dataSource = require('../models');
const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');

const CASH_CLOSED_MSG = 'Caixa fechado. Abra o caixa antes de registrar recebimentos ou movimentações no PDV.';

function roundMoney(val) {
  const num = Number(val || 0);
  return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
}

function isCashPaymentMethod(method) {
  const normalized = String(method || '').trim().toLowerCase();
  return normalized === 'dinheiro';
}

function validateAndNormalizeOrderPayments(payments, totalAmount) {
  const totalAmt = roundMoney(totalAmount);
  if (!Array.isArray(payments) || payments.length === 0) {
    throw new RequisicaoIncorreta('Lista de pagamentos dividida inválida');
  }
  if (totalAmt <= 0) {
    throw new RequisicaoIncorreta('Valor total do pedido inválido para validar pagamentos.');
  }

  let nonCashTotal = 0;
  let cashTotal = 0;
  const parsed = [];

  for (const p of payments) {
    const val = roundMoney(p && p.amount !== undefined ? p.amount : p && p.valor);
    if (val <= 0) {
      throw new RequisicaoIncorreta('Valor do pagamento inválido');
    }
    const mtd = String((p && (p.payment_method || p.metodoApi)) || 'Dinheiro').trim() || 'Dinheiro';
    const isCash = isCashPaymentMethod(mtd);
    if (isCash) {
      cashTotal = roundMoney(cashTotal + val);
    } else {
      nonCashTotal = roundMoney(nonCashTotal + val);
    }
    parsed.push({
      payment_method: mtd.slice(0, 50),
      amount: val,
      isCash,
      label: p && p.label ? String(p.label) : '',
      notes: p && p.notes ? String(p.notes) : '',
    });
  }

  const grandTotal = roundMoney(nonCashTotal + cashTotal);
  const tolerance = 0.01;

  if (grandTotal + tolerance < totalAmt) {
    throw new RequisicaoIncorreta('A soma dos pagamentos informados é inferior ao valor total do pedido.');
  }
  if (nonCashTotal - tolerance > totalAmt || (cashTotal === 0 && grandTotal - tolerance > totalAmt)) {
    throw new RequisicaoIncorreta('A soma dos pagamentos eletrônicos excede o valor total do pedido.');
  }

  let remainingCashCap = Math.max(0, roundMoney(totalAmt - nonCashTotal));
  const normalizedPayments = [];

  for (const item of parsed) {
    if (!item.isCash) {
      normalizedPayments.push({
        payment_method: item.payment_method,
        amount: item.amount,
        ...(item.label ? { label: item.label } : {}),
        ...(item.notes ? { notes: item.notes } : {}),
      });
      continue;
    }
    const netCash = roundMoney(Math.min(item.amount, remainingCashCap));
    if (netCash <= 0) continue;
    remainingCashCap = roundMoney(remainingCashCap - netCash);
    normalizedPayments.push({
      payment_method: item.payment_method,
      amount: netCash,
      ...(item.label ? { label: item.label } : {}),
      ...(item.notes ? { notes: item.notes } : {}),
    });
  }

  return {
    normalizedPayments,
    totalPaid: grandTotal,
    nonCashTotal,
    cashTotal,
    changeAmount: Math.max(0, roundMoney(grandTotal - totalAmt)),
  };
}

function computeCashRegisterSummary(register, movements = []) {
  const initialBalance = roundMoney(register ? register.initial_balance : 0);
  let totalCashIn = 0;
  let totalCashOut = 0;
  let totalAllIn = 0;
  let totalAllOut = 0;
  const entriesByMethod = {};

  for (const mov of movements) {
    if (mov.is_reversed) continue;
    const amt = roundMoney(mov.amount);
    if (amt <= 0) continue;

    if (mov.type === 'initial') {
      continue;
    }

    const method = String(mov.payment_method || 'Dinheiro').trim() || 'Dinheiro';
    const isCash = isCashPaymentMethod(method);

    if (mov.direction === 'in') {
      totalAllIn = roundMoney(totalAllIn + amt);
      entriesByMethod[method] = roundMoney((entriesByMethod[method] || 0) + amt);
      if (isCash) {
        totalCashIn = roundMoney(totalCashIn + amt);
      }
    } else if (mov.direction === 'out') {
      totalAllOut = roundMoney(totalAllOut + amt);
      if (isCash) {
        totalCashOut = roundMoney(totalCashOut + amt);
      }
    }
  }

  return {
    initial_balance: initialBalance,
    total_cash_in: totalCashIn,
    total_cash_out: totalCashOut,
    total_all_in: totalAllIn,
    total_all_out: totalAllOut,
    entries_by_method: entriesByMethod,
    ifood_total: roundMoney(entriesByMethod.iFood || 0),
    cash_balance: roundMoney(initialBalance + totalCashIn - totalCashOut),
    total_balance: roundMoney(initialBalance + totalAllIn - totalAllOut),
  };
}

class CashRegisterServices {
  constructor(db = dataSource) {
    this.db = db;
  }

  async getOpenCashRegister({ transaction, lock = false } = {}) {
    const queryOptions = {
      where: { status: 'open' },
      order: [['id', 'DESC']],
    };
    if (transaction) {
      queryOptions.transaction = transaction;
      if (lock) queryOptions.lock = transaction.LOCK.UPDATE;
    }
    return this.db.Cash_register.findOne(queryOptions);
  }

  async requireOpenCashRegister({ transaction, lock = false } = {}) {
    const reg = await this.getOpenCashRegister({ transaction, lock });
    if (!reg) {
      throw new BaseError(CASH_CLOSED_MSG, 409);
    }
    return reg;
  }

  async getCurrentState({ includeReversed = false } = {}) {
    const openReg = await this.getOpenCashRegister();
    if (!openReg) {
      return {
        isOpen: false,
        cashRegister: null,
        movements: [],
        summary: {
          initial_balance: 0,
          total_cash_in: 0,
          total_cash_out: 0,
          total_all_in: 0,
          total_all_out: 0,
          entries_by_method: {},
          ifood_total: 0,
          cash_balance: 0,
          total_balance: 0,
        },
      };
    }

    const whereMov = { cash_register_id: openReg.id };
    if (!includeReversed) {
      whereMov.is_reversed = false;
    }
    const allMovements = await this.db.Cash_movement.findAll({
      where: { cash_register_id: openReg.id },
      order: [['id', 'ASC']],
    });
    const plainMovements = allMovements.map((m) => (typeof m.toJSON === 'function' ? m.toJSON() : m));
    const summary = computeCashRegisterSummary(openReg, plainMovements);
    const visibleMovements = includeReversed
      ? plainMovements
      : plainMovements.filter((m) => !m.is_reversed);

    return {
      isOpen: true,
      cashRegister: typeof openReg.toJSON === 'function' ? openReg.toJSON() : openReg,
      movements: visibleMovements,
      summary,
    };
  }

  async openCashRegister({ initial_balance = 0, notes = null, openedByUser = null } = {}) {
    return this.db.sequelize.transaction(async (transaction) => {
      const existingOpen = await this.getOpenCashRegister({ transaction, lock: true });
      if (existingOpen) {
        throw new BaseError('Já existe um caixa aberto no momento.', 409);
      }

      const initialAmt = roundMoney(initial_balance);
      const now = new Date();
      const openedByName =
        openedByUser && openedByUser.name ? String(openedByUser.name).slice(0, 120) : 'Admin';

      const created = await this.db.Cash_register.create(
        {
          opened_by_id: openedByUser && openedByUser.id ? Number(openedByUser.id) : null,
          opened_by_name: openedByName,
          status: 'open',
          initial_balance: initialAmt,
          notes: notes ? String(notes).trim().slice(0, 255) : null,
          opened_at: now,
        },
        { transaction }
      );

      await this.db.Cash_movement.create(
        {
          cash_register_id: created.id,
          order_id: null,
          type: 'initial',
          direction: 'in',
          amount: initialAmt,
          payment_method: 'Dinheiro',
          description: 'SALDO INICIAL',
          is_reversed: false,
          created_by_name: openedByName,
        },
        { transaction }
      );

      return created;
    });
  }

  async addManualMovement({ direction, amount, description, payment_method = 'Dinheiro', user = null } = {}) {
    return this.db.sequelize.transaction(async (transaction) => {
      const openReg = await this.requireOpenCashRegister({ transaction, lock: true });
      const val = roundMoney(amount);
      if (val <= 0) {
        throw new RequisicaoIncorreta('Informe um valor maior que zero para o movimento do caixa.');
      }
      const createdByName = user && user.name ? String(user.name).slice(0, 120) : 'Admin';
      const rawMethod = String(payment_method || 'Dinheiro').trim().slice(0, 50);
      const isIfood = rawMethod.toLowerCase() === 'ifood';
      if (isIfood && direction === 'out') {
        throw new RequisicaoIncorreta('Valores do iFood só podem ser lançados como entrada no caixa.');
      }
      const normalizedMethod = isIfood ? 'iFood' : rawMethod;
      const defaultDescription =
        direction === 'out' ? 'Sangria manual' : isIfood ? 'Repasse iFood' : 'Suprimento manual';
      const movement = await this.db.Cash_movement.create(
        {
          cash_register_id: openReg.id,
          order_id: null,
          type: direction === 'out' ? 'withdrawal' : 'supply',
          direction: direction === 'out' ? 'out' : 'in',
          amount: val,
          payment_method: normalizedMethod,
          description: String(description || defaultDescription)
            .trim()
            .slice(0, 255),
          is_reversed: false,
          created_by_name: createdByName,
        },
        { transaction }
      );
      return movement;
    });
  }

  async deleteMovement(movementId) {
    return this.db.sequelize.transaction(async (transaction) => {
      const openReg = await this.requireOpenCashRegister({ transaction, lock: true });
      const mov = await this.db.Cash_movement.findByPk(Number(movementId), {
        lock: transaction.LOCK.UPDATE,
        transaction,
      });
      if (!mov || Number(mov.cash_register_id) !== Number(openReg.id)) {
        throw new NotFound('Lançamento do caixa não encontrado.');
      }
      if (mov.type === 'initial') {
        throw new RequisicaoIncorreta('Não é possível excluir o saldo inicial de abertura do caixa.');
      }
      await mov.destroy({ transaction });
      return true;
    });
  }

  async recordOrderPaymentsIfOpen({
    order,
    payments = null,
    createdByName = 'Sistema',
    transaction = null,
  } = {}) {
    if (!order || !order.paid || (transaction && typeof transaction.commit !== 'function')) {
      return [];
    }
    const exec = async (tx) => {
      const openReg = await this.getOpenCashRegister({ transaction: tx, lock: false });
      if (!openReg) {
        return [];
      }

      const existingMovements = await this.db.Cash_movement.findAll({
        where: {
          cash_register_id: openReg.id,
          order_id: order.id,
          type: 'order_payment',
          is_reversed: false,
        },
        transaction: tx,
      });
      if (existingMovements.length > 0) {
        return existingMovements;
      }

      const totalAmt = roundMoney(order.total_amount);
      if (totalAmt <= 0) return [];

      const itemsToCreate = [];
      if (Array.isArray(payments) && payments.length > 0) {
        let nonCashTotal = 0;
        for (const p of payments) {
          const val = roundMoney(p && p.amount !== undefined ? p.amount : p && p.valor);
          if (val <= 0) continue;
          const mtd = String((p && (p.payment_method || p.metodoApi)) || order.payment_method || 'Dinheiro').trim();
          if (!isCashPaymentMethod(mtd)) {
            nonCashTotal = roundMoney(nonCashTotal + val);
          }
        }
        let remainingCashCap = Math.max(0, roundMoney(totalAmt - nonCashTotal));
        for (const p of payments) {
          const val = roundMoney(p && p.amount !== undefined ? p.amount : p && p.valor);
          if (val <= 0) continue;
          const mtd = String((p && (p.payment_method || p.metodoApi)) || order.payment_method || 'Dinheiro').trim();
          let recordedVal = val;
          if (isCashPaymentMethod(mtd)) {
            recordedVal = roundMoney(Math.min(val, remainingCashCap));
            if (recordedVal <= 0) continue;
            remainingCashCap = roundMoney(remainingCashCap - recordedVal);
          }
          itemsToCreate.push({
            cash_register_id: openReg.id,
            order_id: order.id,
            type: 'order_payment',
            direction: 'in',
            amount: recordedVal,
            payment_method: mtd.slice(0, 50),
            description: `Pedido #${order.id}${p && p.label ? ` (${p.label})` : ''}`.slice(0, 255),
            is_reversed: false,
            created_by_name: createdByName,
          });
        }
      }

      if (itemsToCreate.length === 0) {
        itemsToCreate.push({
          cash_register_id: openReg.id,
          order_id: order.id,
          type: 'order_payment',
          direction: 'in',
          amount: totalAmt,
          payment_method: String(order.payment_method || 'Pix').trim().slice(0, 50),
          description: `Pedido #${order.id}`,
          is_reversed: false,
          created_by_name: createdByName,
        });
      }

      return this.db.Cash_movement.bulkCreate(itemsToCreate, { transaction: tx });
    };

    if (transaction) {
      return exec(transaction);
    }
    return this.db.sequelize.transaction(exec);
  }

  async reverseOrderMovements(orderId, { transaction = null } = {}) {
    if (transaction && typeof transaction.commit !== 'function') {
      return 0;
    }
    const exec = async (tx) => {
      const [affected] = await this.db.Cash_movement.update(
        { is_reversed: true },
        {
          where: {
            order_id: Number(orderId),
            is_reversed: false,
          },
          transaction: tx,
        }
      );
      return affected;
    };
    if (transaction) {
      return exec(transaction);
    }
    return this.db.sequelize.transaction(exec);
  }

  async closeCashRegister({ notes = undefined, counted_cash = undefined } = {}) {
    return this.db.sequelize.transaction(async (transaction) => {
      const openReg = await this.requireOpenCashRegister({ transaction, lock: true });
      const movements = await this.db.Cash_movement.findAll({
        where: { cash_register_id: openReg.id },
        order: [['id', 'ASC']],
        transaction,
      });
      const summary = computeCashRegisterSummary(
        openReg,
        movements.map((m) => (typeof m.toJSON === 'function' ? m.toJSON() : m))
      );

      let conference = null;
      let conferenceSummaryText = null;
      if (counted_cash !== undefined && counted_cash !== null) {
        const expectedCash = roundMoney(summary.cash_balance);
        const countedCash = roundMoney(counted_cash);
        const diff = roundMoney(countedCash - expectedCash);
        const status = Math.abs(diff) < 0.005 ? 'exact' : diff > 0 ? 'surplus' : 'shortage';
        conference = {
          expected_cash: expectedCash,
          counted_cash: countedCash,
          cash_difference: diff,
          status,
        };
        const fmtBr = (n) =>
          Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const sinal = diff > 0 ? '+' : diff < 0 ? '-' : '';
        conferenceSummaryText = `Conferência: contado R$ ${fmtBr(countedCash)} | esperado R$ ${fmtBr(expectedCash)} | dif. ${sinal}R$ ${fmtBr(Math.abs(diff))}`;
      }

      const updateFields = {
        status: 'closed',
        closed_at: new Date(),
        closing_cash_balance: summary.cash_balance,
        closing_total_balance: summary.total_balance,
      };
      if (conferenceSummaryText) {
        const baseNote =
          notes !== undefined && notes !== null ? String(notes).trim() : '';
        const combined = baseNote ? `${baseNote} · ${conferenceSummaryText}` : conferenceSummaryText;
        updateFields.notes = combined.slice(0, 255);
      } else if (notes !== undefined) {
        updateFields.notes = notes ? String(notes).trim().slice(0, 255) : null;
      }

      await openReg.update(updateFields, { transaction });
      return {
        cashRegister: typeof openReg.toJSON === 'function' ? openReg.toJSON() : openReg,
        summary,
        conference,
      };
    });
  }

  async getHistory({ page = 1, limit = 20 } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const safePage = Math.max(Number(page) || 1, 1);
    const offset = (safePage - 1) * safeLimit;
    const result = await this.db.Cash_register.findAndCountAll({
      order: [['id', 'DESC']],
      limit: safeLimit,
      offset,
    });
    return {
      data: result.rows.map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : r)),
      total: result.count,
      page: safePage,
      limit: safeLimit,
    };
  }
}

module.exports = {
  CASH_CLOSED_MSG,
  computeCashRegisterSummary,
  validateAndNormalizeOrderPayments,
  CashRegisterServices,
};
