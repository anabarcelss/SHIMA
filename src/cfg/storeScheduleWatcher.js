const StoreSettingServices = require('../services/StoreSettingServices.js');
const { pdvEventBus: defaultPdvEventBus } = require('./pdvEventBus.js');

const DEFAULT_CHECK_INTERVAL_MS = 30000;
const MIN_TRANSITION_DELAY_MS = 1000;
const MAX_TRANSITION_DELAY_MS = 30000;

const isTestRunner =
  process.env.NODE_ENV === 'test' ||
  Boolean(process.env.NODE_TEST_CONTEXT) ||
  process.execArgv.includes('--test');

function createStoreScheduleWatcher({
  storeSettingServices = null,
  pdvEventBus = defaultPdvEventBus,
  checkIntervalMs = DEFAULT_CHECK_INTERVAL_MS,
  nowProvider = null,
  logger = console,
} = {}) {
  const service =
    storeSettingServices || new StoreSettingServices({ pdvEventBus });
  const intervalMs =
    Number.isInteger(Number(checkIntervalMs)) && Number(checkIntervalMs) >= 1000
      ? Number(checkIntervalMs)
      : DEFAULT_CHECK_INTERVAL_MS;

  let timer = null;
  let running = false;
  let inFlight = false;

  function resolveNow() {
    if (typeof nowProvider === 'function') {
      const provided = nowProvider();
      if (provided instanceof Date && !Number.isNaN(provided.getTime())) {
        return provided;
      }
    }
    return undefined;
  }

  function clearScheduledTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleNext(status) {
    if (!running) return;
    clearScheduledTimer();

    let delayMs = intervalMs;
    if (status && status.next_transition_at) {
      const nextMs = new Date(status.next_transition_at).getTime();
      const nowDate = resolveNow() || new Date();
      if (Number.isFinite(nextMs)) {
        const diff = nextMs - nowDate.getTime() + MIN_TRANSITION_DELAY_MS;
        if (diff >= MIN_TRANSITION_DELAY_MS && diff < delayMs) {
          delayMs = diff;
        }
      }
    }
    delayMs = Math.max(MIN_TRANSITION_DELAY_MS, Math.min(delayMs, Math.max(intervalMs, MAX_TRANSITION_DELAY_MS)));

    timer = setTimeout(() => {
      timer = null;
      runCheck().catch(() => {});
    }, delayMs);

    if (timer && typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  async function runCheck() {
    if (inFlight) return null;
    inFlight = true;
    let status = null;
    try {
      const effectiveNow = resolveNow();
      status = await service.getStoreStatus(
        effectiveNow ? { now: effectiveNow } : {}
      );
      return status;
    } catch (err) {
      if (logger && typeof logger.warn === 'function' && !isTestRunner) {
        logger.warn(
          `[storeScheduleWatcher] Falha ao verificar transição automática de horário: ${err && err.message ? err.message : err}`
        );
      }
      return null;
    } finally {
      inFlight = false;
      if (running) {
        scheduleNext(status);
      }
    }
  }

  function start() {
    if (running) return;
    running = true;
    runCheck().catch(() => {});
  }

  function stop() {
    running = false;
    clearScheduledTimer();
  }

  return {
    start,
    stop,
    runCheck,
  };
}

function initStoreScheduleWatcher(options = {}) {
  const watcher = createStoreScheduleWatcher(options);
  if (!isTestRunner || options.forceStart === true) {
    watcher.start();
  }
  return watcher;
}

module.exports = {
  DEFAULT_CHECK_INTERVAL_MS,
  createStoreScheduleWatcher,
  initStoreScheduleWatcher,
};
