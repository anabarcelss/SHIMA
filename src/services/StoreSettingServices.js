const Services = require('./Services.js');
const dataSource = require('../models');

const DEFAULT_CLOSED_MESSAGE =
  'O restaurante está fechado no momento. Você pode fazer uma encomenda, sujeita à confirmação do restaurante.';
const DEFAULT_DELIVERY_MINUTES = 50;
const DEFAULT_PRINTER_PAPER_SIZE_MM = '80';
const DEFAULT_PRINTER_COLUMNS = 48;

const PAPER_SIZE_TO_COLUMNS = {
  '80': 48,
  '72': 42,
  '58': 32,
};

class StoreSettingServices extends Services {
  constructor() {
    super('Store_setting', {
      createFields: [
        'id',
        'is_open',
        'closed_message',
        'default_delivery_minutes',
        'printer_paper_size_mm',
        'printer_columns',
      ],
      updateFields: [
        'is_open',
        'closed_message',
        'default_delivery_minutes',
        'printer_paper_size_mm',
        'printer_columns',
      ],
    });
  }

  async _findOrCreateRecord() {
    let record = await dataSource.Store_setting.findByPk(1);
    if (!record) {
      try {
        record = await dataSource.Store_setting.create({
          id: 1,
          is_open: true,
          closed_message: null,
          default_delivery_minutes: DEFAULT_DELIVERY_MINUTES,
          printer_paper_size_mm: DEFAULT_PRINTER_PAPER_SIZE_MM,
          printer_columns: DEFAULT_PRINTER_COLUMNS,
        });
      } catch (_err) {
        record = await dataSource.Store_setting.findByPk(1);
      }
    }
    return record;
  }

  _formatStoreStatus(record) {
    if (!record) {
      return {
        id: 1,
        is_open: true,
        closed_message: null,
        default_closed_message: DEFAULT_CLOSED_MESSAGE,
        default_delivery_minutes: DEFAULT_DELIVERY_MINUTES,
        printer_paper_size_mm: DEFAULT_PRINTER_PAPER_SIZE_MM,
        printer_columns: DEFAULT_PRINTER_COLUMNS,
      };
    }

    return {
      id: record.id,
      is_open: Boolean(record.is_open),
      closed_message: record.closed_message || null,
      default_closed_message: DEFAULT_CLOSED_MESSAGE,
      default_delivery_minutes: Number(record.default_delivery_minutes || DEFAULT_DELIVERY_MINUTES),
      printer_paper_size_mm: String(record.printer_paper_size_mm || DEFAULT_PRINTER_PAPER_SIZE_MM),
      printer_columns: Number(record.printer_columns || DEFAULT_PRINTER_COLUMNS),
      updatedAt: record.updatedAt,
    };
  }

  async getStoreStatus() {
    const record = await this._findOrCreateRecord();
    return this._formatStoreStatus(record);
  }

  async updateStoreStatus({ is_open, closed_message }) {
    let record = await dataSource.Store_setting.findByPk(1);
    const payload = { is_open: Boolean(is_open) };
    if (closed_message !== undefined) {
      payload.closed_message = closed_message;
    }

    if (!record) {
      record = await dataSource.Store_setting.create({
        id: 1,
        is_open: payload.is_open,
        closed_message: payload.closed_message ?? null,
        default_delivery_minutes: DEFAULT_DELIVERY_MINUTES,
        printer_paper_size_mm: DEFAULT_PRINTER_PAPER_SIZE_MM,
        printer_columns: DEFAULT_PRINTER_COLUMNS,
      });
    } else {
      await record.update(payload);
    }

    return this._formatStoreStatus(record);
  }

  async getPrinterSettings() {
    const status = await this.getStoreStatus();
    return {
      default_delivery_minutes: status.default_delivery_minutes,
      printer_paper_size_mm: status.printer_paper_size_mm,
      printer_columns: status.printer_columns,
      updatedAt: status.updatedAt || null,
    };
  }

  async updatePrinterSettings({
    default_delivery_minutes,
    printer_paper_size_mm,
    printer_columns,
  } = {}) {
    let record = await this._findOrCreateRecord();
    const payload = {};

    if (default_delivery_minutes !== undefined) {
      payload.default_delivery_minutes = Number(default_delivery_minutes);
    }
    if (printer_paper_size_mm !== undefined) {
      const normalizedPaper = String(printer_paper_size_mm).trim().toLowerCase();
      payload.printer_paper_size_mm = normalizedPaper;
      if (printer_columns === undefined && PAPER_SIZE_TO_COLUMNS[normalizedPaper]) {
        payload.printer_columns = PAPER_SIZE_TO_COLUMNS[normalizedPaper];
      }
    }
    if (printer_columns !== undefined) {
      payload.printer_columns = Number(printer_columns);
    }

    if (!record) {
      record = await dataSource.Store_setting.create({
        id: 1,
        is_open: true,
        closed_message: null,
        default_delivery_minutes: payload.default_delivery_minutes ?? DEFAULT_DELIVERY_MINUTES,
        printer_paper_size_mm: payload.printer_paper_size_mm ?? DEFAULT_PRINTER_PAPER_SIZE_MM,
        printer_columns: payload.printer_columns ?? DEFAULT_PRINTER_COLUMNS,
      });
    } else if (Object.keys(payload).length > 0) {
      await record.update(payload);
    }

    return {
      default_delivery_minutes: Number(record.default_delivery_minutes || DEFAULT_DELIVERY_MINUTES),
      printer_paper_size_mm: String(record.printer_paper_size_mm || DEFAULT_PRINTER_PAPER_SIZE_MM),
      printer_columns: Number(record.printer_columns || DEFAULT_PRINTER_COLUMNS),
      updatedAt: record.updatedAt || null,
    };
  }
}

StoreSettingServices.DEFAULT_CLOSED_MESSAGE = DEFAULT_CLOSED_MESSAGE;
StoreSettingServices.DEFAULT_DELIVERY_MINUTES = DEFAULT_DELIVERY_MINUTES;
StoreSettingServices.PAPER_SIZE_TO_COLUMNS = PAPER_SIZE_TO_COLUMNS;

module.exports = StoreSettingServices;
