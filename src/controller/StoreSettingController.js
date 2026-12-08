const Controller = require('./Controller.js');
const StoreSettingServices = require('../services/StoreSettingServices.js');

const storeSettingServices = new StoreSettingServices();

class StoreSettingController extends Controller {
  constructor() {
    super(storeSettingServices);
  }

  async getStatus(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const status = await this.entityService.getStoreStatus();
      return res.status(200).json(status);
    } catch (erro) {
      return next(erro);
    }
  }

  async updateStatus(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const updated = await this.entityService.updateStoreStatus(req.body);
      return res.status(200).json({
        msg: updated.is_open
          ? 'Restaurante aberto para novos pedidos.'
          : 'Restaurante fechado para pedidos imediatos.',
        ...updated,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async updateSchedule(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const updated = await this.entityService.updateStoreSchedule(req.body);
      return res.status(200).json({
        msg: 'Horários de funcionamento atualizados com sucesso.',
        ...updated,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async getTables(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const result = await this.entityService.getTablesConfig();
      return res.status(200).json(result);
    } catch (erro) {
      return next(erro);
    }
  }

  async updateTables(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const result = await this.entityService.updateTablesConfig({
        table_count: req.body.table_count,
      });
      return res.status(200).json({
        msg: `Quantidade de mesas atualizada para ${result.table_count}.`,
        ...result,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async getTableQr(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const svg = await this.entityService.getTableQrSvg(req.tableNumber);
      res.set('Content-Type', 'image/svg+xml; charset=utf-8');
      return res.status(200).send(svg);
    } catch (erro) {
      return next(erro);
    }
  }

  async regenerateTableToken(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const result = await this.entityService.regenerateTableToken(req.tableNumber);
      return res.status(200).json({
        msg: `QR Code da Mesa ${result.table_number} regenerado com sucesso.`,
        ...result,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async getPublicTableStatus(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const token = req.query && typeof req.query.token === 'string' ? req.query.token : '';
      const result = await this.entityService.getPublicTableStatus(req.tableNumber, token);
      return res.status(200).json(result);
    } catch (erro) {
      return next(erro);
    }
  }
}

module.exports = StoreSettingController;
