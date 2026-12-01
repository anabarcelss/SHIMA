const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const { sanitizeText, sanitizeCep, isValidCep } = require('../middlewares/inputValidator.js');

const VIACEP_BASE_URL = 'https://viacep.com.br/ws';
const DEFAULT_VIACEP_TIMEOUT_MS = 5000;

let activeViaCepFetcher = null;

/**
 * Substitui temporariamente a função de fetch do ViaCEP (uso em testes automatizados).
 * @param {Function} fetcherFn Função compatível com fetch(url, options)
 */
function setViaCepFetcher(fetcherFn) {
    if (typeof fetcherFn !== 'function') {
        throw new TypeError('fetcherFn deve ser uma função válida');
    }
    activeViaCepFetcher = fetcherFn;
}

/**
 * Restaura o fetcher padrão global de consultas ao ViaCEP.
 */
function resetViaCepFetcher() {
    activeViaCepFetcher = null;
}

/**
 * Consulta o endereço oficial nos Correios/ViaCEP para um CEP brasileiro de 8 dígitos.
 * Regra de negócio obrigatória em qualquer fluxo que utilize CEP.
 * @param {string|number} rawCep CEP com ou sem hífen
 * @param {object} [options]
 * @param {Function} [options.fetcher] Fetcher customizado opcional
 * @param {number} [options.timeoutMs] Tempo limite em ms
 * @returns {Promise<{CEP: string, cep: string, rua: string, bairro: string, cidade: string, estado: string, complemento: string|null}>}
 */
async function lookupCep(rawCep, { fetcher, timeoutMs } = {}) {
    const digits = sanitizeCep(rawCep);
    if (!isValidCep(digits)) {
        throw new RequisicaoIncorreta('CEP inválido: informe 8 dígitos válidos');
    }

    const resolveFetch = fetcher || activeViaCepFetcher || global.fetch;
    if (typeof resolveFetch !== 'function') {
        throw new BaseError('Serviço ViaCEP temporariamente indisponível', 503);
    }

    const effectiveTimeout =
        Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
            ? Number(timeoutMs)
            : Number(process.env.VIACEP_TIMEOUT_MS) || DEFAULT_VIACEP_TIMEOUT_MS;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), effectiveTimeout);
    if (typeof timer.unref === 'function') {
        timer.unref();
    }

    let response;
    let payload;
    try {
        response = await resolveFetch(`${VIACEP_BASE_URL}/${digits}/json/`, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
        });

        if (!response || !response.ok) {
            throw new BaseError('Serviço ViaCEP temporariamente indisponível', 503);
        }

        payload = await response.json();
    } catch (erro) {
        if (erro instanceof BaseError) {
            throw erro;
        }
        throw new BaseError('Serviço ViaCEP temporariamente indisponível', 503);
    } finally {
        clearTimeout(timer);
    }

    if (!payload || typeof payload !== 'object') {
        throw new BaseError('Serviço ViaCEP temporariamente indisponível', 503);
    }

    if (payload.erro === true || payload.erro === 'true') {
        throw new NotFound('CEP não encontrado na base do ViaCEP');
    }

    const rua = sanitizeText(String(payload.logradouro || ''));
    const bairro = sanitizeText(String(payload.bairro || ''));
    const cidade = sanitizeText(String(payload.localidade || ''));
    const rawUf = sanitizeText(String(payload.uf || ''));
    const estado = rawUf.length === 2 ? rawUf.toUpperCase() : rawUf;
    const complemento = sanitizeText(String(payload.complemento || '')) || null;
    const formattedCep = `${digits.slice(0, 5)}-${digits.slice(5)}`;

    return {
        CEP: digits,
        cep: formattedCep,
        rua,
        bairro,
        cidade,
        estado,
        complemento,
    };
}

module.exports = {
    VIACEP_BASE_URL,
    lookupCep,
    setViaCepFetcher,
    resetViaCepFetcher,
};
