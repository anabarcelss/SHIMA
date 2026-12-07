const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MAX_SHIFTS_PER_DAY = 5;

const DAY_KEYS = ['0', '1', '2', '3', '4', '5', '6'];

const DEFAULT_BUSINESS_HOURS = Object.freeze({
    '0': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
    '1': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
    '2': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
    '3': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
    '4': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
    '5': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
    '6': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
});

function cloneDefaultBusinessHours() {
    const out = {};
    for (const dayKey of DAY_KEYS) {
        const src = DEFAULT_BUSINESS_HOURS[dayKey];
        out[dayKey] = {
            enabled: Boolean(src.enabled),
            shifts: src.shifts.map((s) => ({ open: s.open, close: s.close })),
        };
    }
    return out;
}

function parseTimeToMinutes(hhmm) {
    if (typeof hhmm !== 'string') return NaN;
    const trimmed = hhmm.trim();
    const match = TIME_PATTERN.exec(trimmed);
    if (!match) return NaN;
    return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Valida e normaliza a grade semanal de horários (7 dias: 0=Domingo..6=Sábado).
 * Suporta múltiplos turnos por dia e turno com virada de meia-noite (close < open).
 * @param {object} rawHours
 * @returns {{ value?: object, error?: string }}
 */
function validateBusinessHours(rawHours) {
    if (!rawHours || typeof rawHours !== 'object' || Array.isArray(rawHours)) {
        return { error: 'Dados da grade de horários inválidos' };
    }

    const normalized = {};
    for (const dayKey of DAY_KEYS) {
        const rawDay = rawHours[dayKey];
        if (!rawDay || typeof rawDay !== 'object' || Array.isArray(rawDay)) {
            return { error: 'Informe todos os dias da semana corretamente na grade de horários' };
        }
        if (typeof rawDay.enabled !== 'boolean') {
            return { error: 'Informe todos os dias da semana corretamente na grade de horários' };
        }
        if (!Array.isArray(rawDay.shifts)) {
            return { error: 'Informe todos os dias da semana corretamente na grade de horários' };
        }
        if (rawDay.shifts.length > MAX_SHIFTS_PER_DAY) {
            return { error: `Máximo de ${MAX_SHIFTS_PER_DAY} turnos por dia` };
        }
        if (rawDay.enabled && rawDay.shifts.length === 0) {
            return { error: 'Adicione ao menos um turno para cada dia marcado como aberto' };
        }

        const parsedShifts = [];
        for (const shift of rawDay.shifts) {
            if (!shift || typeof shift !== 'object' || Array.isArray(shift)) {
                return { error: 'Formato de turno inválido na grade de horários' };
            }
            const openStr = typeof shift.open === 'string' ? shift.open.trim() : '';
            const closeStr = typeof shift.close === 'string' ? shift.close.trim() : '';
            const openMin = parseTimeToMinutes(openStr);
            const closeMin = parseTimeToMinutes(closeStr);
            if (!Number.isFinite(openMin) || !Number.isFinite(closeMin)) {
                return { error: 'Horário inválido: informe no formato HH:MM' };
            }
            if (openMin === closeMin) {
                return { error: 'Horário de fechamento não pode ser igual ao de abertura' };
            }
            parsedShifts.push({
                open: openStr,
                close: closeStr,
                openMin,
                closeMin,
                overnight: closeMin < openMin,
            });
        }

        parsedShifts.sort((a, b) => a.openMin - b.openMin);

        let overnightCount = 0;
        for (let i = 0; i < parsedShifts.length; i += 1) {
            const cur = parsedShifts[i];
            if (cur.overnight) {
                overnightCount += 1;
                if (overnightCount > 1 || i !== parsedShifts.length - 1) {
                    return { error: 'Existem turnos com horários sobrepostos no mesmo dia' };
                }
            }
            if (i > 0) {
                const prev = parsedShifts[i - 1];
                if (prev.overnight || cur.openMin < prev.closeMin) {
                    return { error: 'Existem turnos com horários sobrepostos no mesmo dia' };
                }
            }
        }

        normalized[dayKey] = {
            enabled: rawDay.enabled,
            shifts: parsedShifts.map(({ open, close }) => ({ open, close })),
        };
    }

    return { value: normalized };
}

function normalizeBusinessHours(rawHours) {
    if (!rawHours) {
        return cloneDefaultBusinessHours();
    }
    let source = rawHours;
    if (typeof source === 'string') {
        try {
            source = JSON.parse(source);
        } catch (_err) {
            return cloneDefaultBusinessHours();
        }
    }
    const { value } = validateBusinessHours(source);
    return value || cloneDefaultBusinessHours();
}

const BRT_PARTS_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
});

/**
 * Extrai data/hora no fuso America/Sao_Paulo (sempre UTC-3) e o dia da semana (0=Dom..6=Sáb).
 * @param {Date} [date=new Date()]
 */
function getBrtClockParts(date = new Date()) {
    const dt = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const parts = BRT_PARTS_FORMATTER.formatToParts(dt);
    const map = {};
    for (const p of parts) {
        if (p.type !== 'literal') {
            map[p.type] = p.value;
        }
    }
    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    const hour = Number(map.hour);
    const minute = Number(map.minute);
    const second = Number(map.second);
    const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const dateStr = `${map.year}-${map.month}-${map.day}`;

    return {
        year,
        month,
        day,
        hour,
        minute,
        second,
        dayOfWeek,
        dateStr,
        minutesOfDay: hour * 60 + minute,
    };
}

/**
 * Avalia se a loja está aberta no instante informado considerando turnos do dia e virada de meia-noite da véspera.
 * A abertura é inclusiva (`>= open`) e o fechamento é exclusivo (`< close`).
 * @param {object} businessHours
 * @param {Date} [date=new Date()]
 * @returns {boolean}
 */
function isOpenBySchedule(businessHours, date = new Date()) {
    const schedule = normalizeBusinessHours(businessHours);
    const { dayOfWeek, minutesOfDay } = getBrtClockParts(date);

    const todayCfg = schedule[String(dayOfWeek)];
    if (todayCfg && todayCfg.enabled) {
        for (const shift of todayCfg.shifts) {
            const openMin = parseTimeToMinutes(shift.open);
            const closeMin = parseTimeToMinutes(shift.close);
            if (closeMin < openMin) {
                if (minutesOfDay >= openMin) return true;
            } else if (minutesOfDay >= openMin && minutesOfDay < closeMin) {
                return true;
            }
        }
    }

    const prevDayKey = String((dayOfWeek + 6) % 7);
    const prevCfg = schedule[prevDayKey];
    if (prevCfg && prevCfg.enabled) {
        for (const shift of prevCfg.shifts) {
            const openMin = parseTimeToMinutes(shift.open);
            const closeMin = parseTimeToMinutes(shift.close);
            if (closeMin < openMin && minutesOfDay < closeMin) {
                return true;
            }
        }
    }

    return false;
}

function buildBrtDate(baseYear, baseMonth, baseDay, deltaDays, hhmm) {
    const utcDay = new Date(Date.UTC(baseYear, baseMonth - 1, baseDay + deltaDays));
    const y = utcDay.getUTCFullYear();
    const m = String(utcDay.getUTCMonth() + 1).padStart(2, '0');
    const d = String(utcDay.getUTCDate()).padStart(2, '0');
    return new Date(`${y}-${m}-${d}T${hhmm}:00.000-03:00`);
}

/**
 * Calcula o próximo timestamp exato de transição de estado na grade (nos próximos 8 dias em BRT).
 * Quando `targetState` é informado (`true` ou `false`), busca a próxima transição para aquele estado específico.
 * @param {object} businessHours
 * @param {Date} [fromDate=new Date()]
 * @param {boolean|null} [targetState=null]
 * @returns {Date|null}
 */
function computeNextTransition(businessHours, fromDate = new Date(), targetState = null) {
    const schedule = normalizeBusinessHours(businessHours);
    const now = fromDate instanceof Date && !Number.isNaN(fromDate.getTime()) ? fromDate : new Date();
    const parts = getBrtClockParts(now);

    const candidatePoints = [];
    for (let delta = -1; delta <= 8; delta += 1) {
        const dow = (parts.dayOfWeek + delta + 7) % 7;
        const dayCfg = schedule[String(dow)];
        if (!dayCfg || !dayCfg.enabled) continue;
        for (const shift of dayCfg.shifts) {
            const openMin = parseTimeToMinutes(shift.open);
            const closeMin = parseTimeToMinutes(shift.close);
            const openDt = buildBrtDate(parts.year, parts.month, parts.day, delta, shift.open);
            const closeDt = buildBrtDate(
                parts.year,
                parts.month,
                parts.day,
                closeMin < openMin ? delta + 1 : delta,
                shift.close
            );
            candidatePoints.push(openDt, closeDt);
        }
    }

    const uniqueTimes = Array.from(
        new Set(candidatePoints.map((dt) => dt.getTime()).filter((ms) => ms > now.getTime()))
    ).sort((a, b) => a - b);

    for (const ms of uniqueTimes) {
        const atPoint = new Date(ms);
        const beforeState = isOpenBySchedule(schedule, new Date(ms - 1000));
        const afterState = isOpenBySchedule(schedule, atPoint);
        if (beforeState !== afterState) {
            if (targetState === null || afterState === Boolean(targetState)) {
                return atPoint;
            }
        }
    }

    return null;
}

module.exports = {
    DAY_KEYS,
    MAX_SHIFTS_PER_DAY,
    DEFAULT_BUSINESS_HOURS,
    cloneDefaultBusinessHours,
    validateBusinessHours,
    normalizeBusinessHours,
    getBrtClockParts,
    isOpenBySchedule,
    computeNextTransition,
};
