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
}

module.exports = StoreSettingController;
