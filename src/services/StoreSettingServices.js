const crypto = require('node:crypto');
const Services = require('./Services.js');
const dataSource = require('../models');
const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const { pdvEventBus: defaultPdvEventBus } = require('../cfg/pdvEventBus.js');
const {
  generateTableToken,
  buildTableQrSvg,
  buildPublicTableUrl,
} = require('../cfg/qrCodeSvg.js');
const {
  DEFAULT_BUSINESS_HOURS,
  cloneDefaultBusinessHours,
  normalizeBusinessHours,
  isOpenBySchedule,
  computeNextTransition,
} = require('../cfg/storeSchedule.js');
const {
  ALLOWED_HIGHLIGHTS_MODES,
  DEFAULT_HIGHLIGHTS_CONFIG,
} = require('../cfg/customizationRules.js');

const DEFAULT_TABLE_COUNT = 10;

function isValidIsoDateStr(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normalizeHighlightsConfig(raw) {
  let parsed = raw;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (_err) {
      parsed = null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...DEFAULT_HIGHLIGHTS_CONFIG };
  }

  const rawMode = typeof parsed.mode === 'string' ? parsed.mode.trim().toLowerCase() : '';
  let mode = ALLOWED_HIGHLIGHTS_MODES.includes(rawMode) ? rawMode : DEFAULT_HIGHLIGHTS_CONFIG.mode;

  const rawLimit = Number(parsed.limit);
  const limit =
    Number.isInteger(rawLimit) && rawLimit >= 4 && rawLimit <= 12
      ? rawLimit
      : DEFAULT_HIGHLIGHTS_CONFIG.limit;

  let startDate = null;
  let endDate = null;
  if (mode === 'custom') {
    const cleanStart = typeof parsed.start_date === 'string' ? parsed.start_date.trim() : '';
    const cleanEnd = typeof parsed.end_date === 'string' ? parsed.end_date.trim() : '';
    if (isValidIsoDateStr(cleanStart)) {
      startDate = cleanStart;
      endDate = isValidIsoDateStr(cleanEnd) && cleanEnd >= cleanStart ? cleanEnd : cleanStart;
    } else {
      mode = DEFAULT_HIGHLIGHTS_CONFIG.mode;
    }
  }

  return {
    mode,
    start_date: startDate,
    end_date: endDate,
    limit,
  };
}

function safeTokenEquals(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeTableTokensMap(rawTokens) {
  let parsed = rawTokens;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (_err) {
      parsed = {};
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }
  const clean = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'string' && v.trim()) {
      clean[String(k)] = v.trim();
    }
  }
  return clean;
}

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
  constructor(options = {}) {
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
        'table_count',
        'table_tokens',
        'highlights_config',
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
        'table_count',
        'table_tokens',
        'highlights_config',
      ],
    });
    this.pdvEventBus =
      options && options.pdvEventBus !== undefined
        ? options.pdvEventBus
        : defaultPdvEventBus;
  }

  _emitScheduleStatusEvent(isOpen) {
    if (!this.pdvEventBus || typeof this.pdvEventBus.broadcast !== 'function') {
      return;
    }
    try {
      this.pdvEventBus.broadcast('store.status', {
        is_open: Boolean(isOpen),
        action: 'schedule_transition',
      });
    } catch (_err) {
      // Falha no barramento SSE nunca deve interromper a consulta de status
    }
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
        const previousIsOpen = record ? Boolean(record.is_open) : null;
        effectiveIsOpen = isOpenBySchedule(businessHours, effectiveNow);
        manualOverrideActive = false;
        if (record && (Boolean(record.is_open) !== effectiveIsOpen || record.manual_override_until !== null)) {
          await record.update({ is_open: effectiveIsOpen, manual_override_until: null });
          if (previousIsOpen !== null && previousIsOpen !== effectiveIsOpen) {
            this._emitScheduleStatusEvent(effectiveIsOpen);
          }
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
      const scheduledStateNow = isOpenBySchedule(businessHours, effectiveNow);
      if (Boolean(is_open) === scheduledStateNow) {
        manualOverrideUntil = null;
      } else {
        manualOverrideUntil = computeNextTransition(businessHours, effectiveNow, !Boolean(is_open));
      }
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

  async _ensureTableTokens(record, count) {
    const tokens = normalizeTableTokensMap(record.table_tokens);
    let dirty = false;
    for (let i = 1; i <= count; i += 1) {
      const key = String(i);
      if (!tokens[key] || tokens[key].length < 8) {
        tokens[key] = generateTableToken();
        dirty = true;
      }
    }
    if (dirty) {
      await record.update({ table_tokens: tokens });
    }
    return tokens;
  }

  _formatTablesPayload(count, tokens, baseUrl) {
    const tables = [];
    for (let i = 1; i <= count; i += 1) {
      const token = tokens[String(i)];
      tables.push({
        table_number: i,
        token,
        url: buildPublicTableUrl(i, token, baseUrl),
      });
    }
    return {
      table_count: count,
      tables,
    };
  }

  async getTablesConfig({ baseUrl } = {}) {
    const record = await this._findOrCreateRecord();
    const count = Math.min(
      Math.max(Number(record.table_count || DEFAULT_TABLE_COUNT) || DEFAULT_TABLE_COUNT, 1),
      50
    );
    const tokens = await this._ensureTableTokens(record, count);
    return this._formatTablesPayload(count, tokens, baseUrl);
  }

  async updateTablesConfig({ table_count }, { baseUrl } = {}) {
    const count = Number(table_count);
    const record = await this._findOrCreateRecord();
    await record.update({ table_count: count });
    const tokens = await this._ensureTableTokens(record, count);
    return this._formatTablesPayload(count, tokens, baseUrl);
  }

  async regenerateTableToken(tableNumber, { baseUrl } = {}) {
    const num = Number(tableNumber);
    const record = await this._findOrCreateRecord();
    const count = Math.min(
      Math.max(Number(record.table_count || DEFAULT_TABLE_COUNT) || DEFAULT_TABLE_COUNT, 1),
      50
    );
    if (!Number.isInteger(num) || num < 1 || num > count) {
      throw new NotFound(`Mesa ${num} não encontrada (total configurado: ${count}).`);
    }
    const tokens = await this._ensureTableTokens(record, count);
    const nextToken = generateTableToken();
    const updatedTokens = {
      ...tokens,
      [String(num)]: nextToken,
    };
    await record.update({ table_tokens: updatedTokens });
    return {
      table_number: num,
      token: nextToken,
      url: buildPublicTableUrl(num, nextToken, baseUrl),
    };
  }

  async getTableQrSvg(tableNumber, { baseUrl } = {}) {
    const num = Number(tableNumber);
    const { table_count: count, tables } = await this.getTablesConfig({ baseUrl });
    if (!Number.isInteger(num) || num < 1 || num > count) {
      throw new NotFound(`Mesa ${num} não encontrada (total configurado: ${count}).`);
    }
    const target = tables.find((t) => Number(t.table_number) === num);
    return buildTableQrSvg(target.url);
  }

  async verifyPublicTableToken(tableNumber, token) {
    const num = Number(tableNumber);
    const record = await this._findOrCreateRecord();
    const count = Math.min(
      Math.max(Number(record.table_count || DEFAULT_TABLE_COUNT) || DEFAULT_TABLE_COUNT, 1),
      50
    );
    if (!Number.isInteger(num) || num < 1 || num > count) {
      throw new NotFound(`Mesa ${num} não encontrada.`);
    }
    const tokens = await this._ensureTableTokens(record, count);
    const expectedToken = tokens[String(num)];
    if (!safeTokenEquals(token, expectedToken)) {
      throw new BaseError('QR Code ou token da mesa inválido ou expirado.', 403);
    }
    const storeStatus = await this.getStoreStatus();
    return {
      table_number: num,
      storeStatus,
    };
  }

  async getPublicTableStatus(tableNumber, token) {
    const { table_number, storeStatus } = await this.verifyPublicTableToken(tableNumber, token);
    return {
      table_number,
      restaurant_open: Boolean(storeStatus.is_open),
      closed_message: storeStatus.closed_message || null,
    };
  }

  async getHighlightsConfig() {
    const record = await this._findOrCreateRecord();
    return normalizeHighlightsConfig(record ? record.highlights_config : null);
  }

  async updateHighlightsConfig({ mode, start_date = null, end_date = null, limit } = {}) {
    const record = await this._findOrCreateRecord();
    const current = normalizeHighlightsConfig(record ? record.highlights_config : null);
    const nextConfig = normalizeHighlightsConfig({
      mode: mode !== undefined ? mode : current.mode,
      start_date: mode === 'custom' ? start_date : null,
      end_date: mode === 'custom' ? (end_date || start_date) : null,
      limit: limit !== undefined ? limit : current.limit,
    });
    await record.update({ highlights_config: nextConfig });
    return nextConfig;
  }
}

StoreSettingServices.DEFAULT_CLOSED_MESSAGE = DEFAULT_CLOSED_MESSAGE;
StoreSettingServices.DEFAULT_DELIVERY_MINUTES = DEFAULT_DELIVERY_MINUTES;
StoreSettingServices.PAPER_SIZE_TO_COLUMNS = PAPER_SIZE_TO_COLUMNS;
StoreSettingServices.DEFAULT_BUSINESS_HOURS = DEFAULT_BUSINESS_HOURS;
StoreSettingServices.DEFAULT_HIGHLIGHTS_CONFIG = DEFAULT_HIGHLIGHTS_CONFIG;
StoreSettingServices.ALLOWED_HIGHLIGHTS_MODES = ALLOWED_HIGHLIGHTS_MODES;
StoreSettingServices.normalizeHighlightsConfig = normalizeHighlightsConfig;
StoreSettingServices.setNowProvider = setNowProvider;
StoreSettingServices.resetNowProvider = resetNowProvider;

module.exports = StoreSettingServices;
