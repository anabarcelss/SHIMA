const OTP_COOLDOWN_MS = 60 * 1000;
const MAX_COOLDOWN_ENTRIES = 10000;
const otpCooldownMap = new Map();

/**
 * Remove entradas antigas para evitar crescimento ilimitado em memória.
 * @param {number} now Timestamp atual em ms
 */
function pruneExpiredCooldowns(now = Date.now()) {
    for (const [phone, lastTimestamp] of otpCooldownMap.entries()) {
        if (now - lastTimestamp >= OTP_COOLDOWN_MS) {
            otpCooldownMap.delete(phone);
        }
    }
}

/**
 * Verifica se o telefone normalizado ainda está na janela de espera de 60s.
 * @param {string} normalizedPhone Telefone normalizado
 * @param {number} [now=Date.now()] Timestamp em ms
 * @returns {boolean}
 */
function isOtpOnCooldown(normalizedPhone, now = Date.now()) {
    if (!normalizedPhone) return false;
    const lastTimestamp = otpCooldownMap.get(normalizedPhone);
    if (!lastTimestamp) return false;
    if (now - lastTimestamp >= OTP_COOLDOWN_MS) {
        otpCooldownMap.delete(normalizedPhone);
        return false;
    }
    return true;
}

/**
 * Verifica cooldown e registra a solicitação para prevenir enumeração e spam no WhatsApp.
 * @param {string} normalizedPhone Telefone normalizado
 * @param {number} [now=Date.now()] Timestamp em ms
 * @returns {{allowed: boolean, retryAfterSeconds: number}}
 */
function checkAndTouchOtpCooldown(normalizedPhone, now = Date.now()) {
    if (!normalizedPhone) {
        return { allowed: true, retryAfterSeconds: 0 };
    }
    if (isOtpOnCooldown(normalizedPhone, now)) {
        const elapsed = now - otpCooldownMap.get(normalizedPhone);
        const retryAfterSeconds = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000));
        return { allowed: false, retryAfterSeconds };
    }

    if (otpCooldownMap.size >= MAX_COOLDOWN_ENTRIES) {
        pruneExpiredCooldowns(now);
    }
    otpCooldownMap.set(normalizedPhone, now);
    return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Limpa a tabela de cooldown em memória (uso exclusivo em testes automatizados).
 */
function resetOtpCooldownStore() {
    otpCooldownMap.clear();
}

module.exports = {
    OTP_COOLDOWN_MS,
    isOtpOnCooldown,
    checkAndTouchOtpCooldown,
    resetOtpCooldownStore,
};
