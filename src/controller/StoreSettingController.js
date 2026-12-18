const Controller = require('./Controller.js');
const StoreSettingServices = require('../services/StoreSettingServices.js');
const MenuItemServices = require('../services/MenuItemServices.js');
const { pdvEventBus } = require('../cfg/pdvEventBus.js');

const storeSettingServices = new StoreSettingServices();
const menuItemServices = new MenuItemServices();

class StoreSettingController extends Controller {
  constructor(options = {}) {
    super(storeSettingServices);
    this.pdvEventBus = options.pdvEventBus || pdvEventBus;
  }

  _emitStoreEvent(eventType, payload) {
    if (!this.pdvEventBus || typeof this.pdvEventBus.broadcast !== 'function') return;
    try {
      this.pdvEventBus.broadcast(eventType, payload);
    } catch (_err) {
      // Falha na notificação SSE nunca deve quebrar o fluxo HTTP principal
    }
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
      this._emitStoreEvent('store.status', {
        is_open: Boolean(updated && updated.is_open),
        action: 'status_updated',
      });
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
      this._emitStoreEvent('store.status', {
        is_open: Boolean(updated && updated.is_open),
        action: 'schedule_updated',
      });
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
      this._emitStoreEvent('table.updated', {
        action: 'config_updated',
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

  async getHighlightsConfig(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const savedConfig = await this.entityService.getHighlightsConfig();
      const effectivePreviewConfig = req.highlightsPreviewConfig
        ? StoreSettingServices.normalizeHighlightsConfig({
            mode: req.highlightsPreviewConfig.mode || savedConfig.mode,
            start_date:
              req.highlightsPreviewConfig.mode === 'custom'
                ? req.highlightsPreviewConfig.start_date
                : null,
            end_date:
              req.highlightsPreviewConfig.mode === 'custom'
                ? (req.highlightsPreviewConfig.end_date || req.highlightsPreviewConfig.start_date)
                : null,
            limit:
              req.highlightsPreviewConfig.limit !== undefined
                ? req.highlightsPreviewConfig.limit
                : savedConfig.limit,
          })
        : savedConfig;

      const meta = await menuItemServices.getBestSellingComboHighlights({
        config: effectivePreviewConfig,
        includeMeta: true,
      });

      return res.status(200).json({
        config: savedConfig,
        preview_config: effectivePreviewConfig,
        label: meta.label,
        start_date_brt: meta.start_date_brt,
        end_date_brt: meta.end_date_brt,
        apply_recency_bonus: meta.apply_recency_bonus,
        preview: meta.preview,
      });
    } catch (erro) {
      return next(erro);
    }
  }

  async updateHighlightsConfig(req, res, next) {
    try {
      res.set('Cache-Control', 'no-store');
      const updatedConfig = await this.entityService.updateHighlightsConfig(req.body);
      const meta = await menuItemServices.getBestSellingComboHighlights({
        config: updatedConfig,
        includeMeta: true,
      });
      return res.status(200).json({
        msg: 'Configuração da aba Destaques atualizada com sucesso.',
        config: updatedConfig,
        preview_config: updatedConfig,
        label: meta.label,
        start_date_brt: meta.start_date_brt,
        end_date_brt: meta.end_date_brt,
        apply_recency_bonus: meta.apply_recency_bonus,
        preview: meta.preview,
      });
    } catch (erro) {
      return next(erro);
    }
  }
}

module.exports = StoreSettingController;
