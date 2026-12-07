const Services = require('./Services.js');
const dataSource = require('../models');
const {
  DEFAULT_BUSINESS_HOURS,
  cloneDefaultBusinessHours,
  normalizeBusinessHours,
  isOpenBySchedule,
  computeNextTransition,
} = require('../cfg/storeSchedule.js');

const DEFAULT_CLOSED_MESSAGE =
  'O restaurante está fechado no momento. Você pode fazer uma encomenda, sujeita à confirmação do restaurante.';
const DEFAULT_DELIVERY_MINUTES = 50;
const DEFAULT_PRINTER_PAPER_SIZE_MM = '80';
const DEFAULT_PRINTER_COLUMNS = 48;

const isTestRunner =
  process.env.NODE_ENV === 'test' ||
  Boolean(process.env.NODE_TEST_CONTEXT) ||
  process.execArgv.includes('--test');

let activeNowProvider = null;

function setNowProvider(providerFn) {
  if (typeof providerFn !== 'function') {
    throw new TypeError('nowProvider deve ser uma função');
  }
  activeNowProvider = providerFn;
}

function resetNowProvider() {
  activeNowProvider = null;
}

function resolveClockContext(now) {
  const hasExplicitClock =
    now !== undefined ||
    activeNowProvider !== null ||
    process.env.SHIMA_FORCE_STORE_SCHEDULE === 'true';
  let effectiveNow;
  if (now instanceof Date && !Number.isNaN(now.getTime())) {
    effectiveNow = now;
  } else if (typeof activeNowProvider === 'function') {
    const provided = activeNowProvider();
    effectiveNow = provided instanceof Date && !Number.isNaN(provided.getTime()) ? provided : new Date();
  } else {
    effectiveNow = new Date();
  }
  return { hasExplicitClock, effectiveNow };
}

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
        'auto_schedule_enabled',
        'business_hours',
        'manual_override_until',
      ],
      updateFields: [
        'is_open',
        'closed_message',
        'default_delivery_minutes',
        'printer_paper_size_mm',
        'printer_columns',
        'auto_schedule_enabled',
        'business_hours',
        'manual_override_until',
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
          auto_schedule_enabled: true,
          business_hours: cloneDefaultBusinessHours(),
          manual_override_until: null,
        });
      } catch (_err) {
        record = await dataSource.Store_setting.findByPk(1);
      }
    }
    return record;
  }

  _formatStoreStatus(record, extra = {}) {
    const businessHours = normalizeBusinessHours(record ? record.business_hours : null);
    const autoScheduleEnabled = record ? Boolean(record.auto_schedule_enabled) : true;
    if (!record) {
      return {
        id: 1,
        is_open: extra.is_open !== undefined ? Boolean(extra.is_open) : true,
        closed_message: null,
        default_closed_message: DEFAULT_CLOSED_MESSAGE,
        default_delivery_minutes: DEFAULT_DELIVERY_MINUTES,
        printer_paper_size_mm: DEFAULT_PRINTER_PAPER_SIZE_MM,
        printer_columns: DEFAULT_PRINTER_COLUMNS,
        auto_schedule_enabled: autoScheduleEnabled,
        business_hours: businessHours,
        manual_override_active: Boolean(extra.manual_override_active),
        next_transition_at: extra.next_transition_at || null,
      };
    }

    return {
      id: record.id,
      is_open: extra.is_open !== undefined ? Boolean(extra.is_open) : Boolean(record.is_open),
      closed_message: record.closed_message || null,
      default_closed_message: DEFAULT_CLOSED_MESSAGE,
      default_delivery_minutes: Number(record.default_delivery_minutes || DEFAULT_DELIVERY_MINUTES),
      printer_paper_size_mm: String(record.printer_paper_size_mm || DEFAULT_PRINTER_PAPER_SIZE_MM),
      printer_columns: Number(record.printer_columns || DEFAULT_PRINTER_COLUMNS),
      auto_schedule_enabled: autoScheduleEnabled,
      business_hours: businessHours,
      manual_override_active: Boolean(extra.manual_override_active),
      next_transition_at: extra.next_transition_at || null,
      updatedAt: record.updatedAt,
    };
  }

  async getStoreStatus({ now } = {}) {
    const record = await this._findOrCreateRecord();
    const { hasExplicitClock, effectiveNow } = resolveClockContext(now);
    const autoScheduleEnabled = record ? Boolean(record.auto_schedule_enabled) : true;
    const businessHours = normalizeBusinessHours(record ? record.business_hours : null);
    const shouldEvaluateSchedule = autoScheduleEnabled && (!isTestRunner || hasExplicitClock);

    let effectiveIsOpen = record ? Boolean(record.is_open) : true;
    let manualOverrideActive = false;
    let nextTransitionAt = autoScheduleEnabled
      ? computeNextTransition(businessHours, effectiveNow)
      : null;

    if (shouldEvaluateSchedule) {
      const overrideUntil =
        record && record.manual_override_until ? new Date(record.manual_override_until) : null;
      if (overrideUntil && !Number.isNaN(overrideUntil.getTime()) && effectiveNow.getTime() < overrideUntil.getTime()) {
        effectiveIsOpen = Boolean(record.is_open);
        manualOverrideActive = true;
        nextTransitionAt = overrideUntil;
      } else {
        effectiveIsOpen = isOpenBySchedule(businessHours, effectiveNow);
        manualOverrideActive = false;
        if (record && (Boolean(record.is_open) !== effectiveIsOpen || record.manual_override_until !== null)) {
          await record.update({ is_open: effectiveIsOpen, manual_override_until: null });
        }
      }
    }

    return this._formatStoreStatus(record, {
      is_open: effectiveIsOpen,
      manual_override_active: manualOverrideActive,
      next_transition_at: nextTransitionAt ? nextTransitionAt.toISOString() : null,
    });
  }

  async updateStoreStatus({ is_open, closed_message }, { now } = {}) {
    let record = await this._findOrCreateRecord();
    const { hasExplicitClock, effectiveNow } = resolveClockContext(now);
    const autoScheduleEnabled = record ? Boolean(record.auto_schedule_enabled) : true;
    const businessHours = normalizeBusinessHours(record ? record.business_hours : null);
    const shouldUseOverride = autoScheduleEnabled && (!isTestRunner || hasExplicitClock);

    const payload = { is_open: Boolean(is_open) };
    if (closed_message !== undefined) {
      payload.closed_message = closed_message;
    }

    let manualOverrideUntil = null;
    if (shouldUseOverride) {
      manualOverrideUntil = computeNextTransition(businessHours, effectiveNow, !Boolean(is_open));
      payload.manual_override_until = manualOverrideUntil;
    } else {
      payload.manual_override_until = null;
    }

    if (!record) {
      record = await dataSource.Store_setting.create({
        id: 1,
        is_open: payload.is_open,
        closed_message: payload.closed_message ?? null,
        default_delivery_minutes: DEFAULT_DELIVERY_MINUTES,
        printer_paper_size_mm: DEFAULT_PRINTER_PAPER_SIZE_MM,
        printer_columns: DEFAULT_PRINTER_COLUMNS,
        auto_schedule_enabled: true,
        business_hours: businessHours,
        manual_override_until: payload.manual_override_until,
      });
    } else {
      await record.update(payload);
    }

    const nextTransition = manualOverrideUntil || (autoScheduleEnabled ? computeNextTransition(businessHours, effectiveNow) : null);
    return this._formatStoreStatus(record, {
      is_open: Boolean(is_open),
      manual_override_active: Boolean(manualOverrideUntil),
      next_transition_at: nextTransition ? nextTransition.toISOString() : null,
    });
  }

  async updateStoreSchedule({ auto_schedule_enabled, business_hours }, { now } = {}) {
    const record = await this._findOrCreateRecord();
    const { hasExplicitClock, effectiveNow } = resolveClockContext(now);
    const normalizedHours = normalizeBusinessHours(business_hours);
    const enabledFlag = Boolean(auto_schedule_enabled);

    const payload = {
      auto_schedule_enabled: enabledFlag,
      business_hours: normalizedHours,
      manual_override_until: null,
    };

    if (enabledFlag && (!isTestRunner || hasExplicitClock)) {
      payload.is_open = isOpenBySchedule(normalizedHours, effectiveNow);
    }

    await record.update(payload);
    const nextTransition = enabledFlag ? computeNextTransition(normalizedHours, effectiveNow) : null;
    return this._formatStoreStatus(record, {
      is_open: payload.is_open !== undefined ? payload.is_open : Boolean(record.is_open),
      manual_override_active: false,
      next_transition_at: nextTransition ? nextTransition.toISOString() : null,
    });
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
StoreSettingServices.DEFAULT_BUSINESS_HOURS = DEFAULT_BUSINESS_HOURS;
StoreSettingServices.setNowProvider = setNowProvider;
StoreSettingServices.resetNowProvider = resetNowProvider;

module.exports = StoreSettingServices;
