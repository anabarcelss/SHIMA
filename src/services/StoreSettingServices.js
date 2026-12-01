const Services = require('./Services.js');
const dataSource = require('../models');

const DEFAULT_CLOSED_MESSAGE =
  'O restaurante está fechado no momento. Você pode fazer uma encomenda, sujeita à confirmação do restaurante.';

class StoreSettingServices extends Services {
  constructor() {
    super('Store_setting', {
      createFields: ['id', 'is_open', 'closed_message'],
      updateFields: ['is_open', 'closed_message'],
    });
  }

  async getStoreStatus() {
    let record = await dataSource.Store_setting.findByPk(1);
    if (!record) {
      try {
        record = await dataSource.Store_setting.create({
          id: 1,
          is_open: true,
          closed_message: null,
        });
      } catch (_err) {
        record = await dataSource.Store_setting.findByPk(1);
      }
    }

    if (!record) {
      return {
        id: 1,
        is_open: true,
        closed_message: null,
        default_closed_message: DEFAULT_CLOSED_MESSAGE,
      };
    }

    return {
      id: record.id,
      is_open: Boolean(record.is_open),
      closed_message: record.closed_message || null,
      default_closed_message: DEFAULT_CLOSED_MESSAGE,
      updatedAt: record.updatedAt,
    };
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
      });
    } else {
      await record.update(payload);
    }

    return {
      id: record.id,
      is_open: Boolean(record.is_open),
      closed_message: record.closed_message || null,
      default_closed_message: DEFAULT_CLOSED_MESSAGE,
      updatedAt: record.updatedAt,
    };
  }
}

StoreSettingServices.DEFAULT_CLOSED_MESSAGE = DEFAULT_CLOSED_MESSAGE;

module.exports = StoreSettingServices;
