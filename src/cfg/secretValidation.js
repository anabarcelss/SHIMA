const DEFAULT_PLACEHOLDER_MARKERS = [
    'substitua_',
    'troque_',
    'gere_um_segredo',
    'change_me',
    'changeme',
    'your_secret',
    'your-secret',
    'placeholder',
    'example',
    'sua_chave',
    'seu_segredo',
    'minimo_32',
    'minimo_16',
    'default_secret',
    'password123',
    '12345678',
    'qwerty',
];

/**
 * Verifica se um segredo/senha está ausente, é curto, usa placeholder de exemplo ou tem baixíssima entropia.
 * @param {string} value Valor a validar
 * @param {object} [options]
 * @param {number} [options.minLength=32] Comprimento mínimo exigido
 * @param {number} [options.minUniqueChars=8] Quantidade mínima de caracteres distintos
 * @returns {boolean}
 */
function isWeakOrPlaceholderSecret(value, { minLength = 32, minUniqueChars = 8 } = {}) {
    if (typeof value !== 'string') {
        return true;
    }

    const normalized = value.trim();
    if (normalized.length < minLength) {
        return true;
    }

    const lower = normalized.toLowerCase();
    for (const marker of DEFAULT_PLACEHOLDER_MARKERS) {
        if (lower.includes(marker)) {
            return true;
        }
    }

    if (new Set(normalized).size < minUniqueChars) {
        return true;
    }

    return false;
}

/**
 * Lança erro padronizado quando um segredo obrigatório é ausente, fraco ou placeholder.
 * @param {string} value Valor da variável de ambiente
 * @param {string} envName Nome da variável de ambiente
 * @param {object} [options]
 * @returns {string}
 */
function assertStrongSecret(value, envName, { minLength = 32, minUniqueChars = 8 } = {}) {
    if (isWeakOrPlaceholderSecret(value, { minLength, minUniqueChars })) {
        throw new Error(
            `Configuração inválida: ${envName} deve ter pelo menos ${minLength} caracteres aleatórios e não usar valor de exemplo/placeholder ou caracteres repetidos.`
        );
    }
    return value.trim();
}

module.exports = {
    DEFAULT_PLACEHOLDER_MARKERS,
    isWeakOrPlaceholderSecret,
    assertStrongSecret,
};
