'use strict';

const HOT_UNIT_STEP = 5;
const DEFAULT_UNIT_STEP = 1;

function normalizeText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

/**
 * Identifica peças unitárias do tipo Hot pela categoria ou nome.
 */
function isHotUnit(unit) {
    if (!unit || typeof unit !== 'object') {
        return false;
    }
    const category = normalizeText(unit.category);
    const name = normalizeText(unit.name);
    return /\bhot(s)?\b/i.test(category) || /\bhot(s)?\b/i.test(name);
}

/**
 * Retorna o passo obrigatório de quantidade por sabor (5 para Hot, 1 para demais peças).
 */
function getUnitQuantityStep(unit) {
    return isHotUnit(unit) ? HOT_UNIT_STEP : DEFAULT_UNIT_STEP;
}

/**
 * Formata a mensagem amigável de validação para quantidades fora do múltiplo de 5 em peças Hot.
 */
function formatHotUnitStepError(unitName, quantity) {
    const cleanName = String(unitName || 'Hot').trim() || 'Hot';
    return `Peças Hot devem ser pedidas de 5 em 5 unidades. "${cleanName}" recebeu ${Number(quantity)} unidade(s).`;
}

module.exports = {
    HOT_UNIT_STEP,
    DEFAULT_UNIT_STEP,
    isHotUnit,
    getUnitQuantityStep,
    formatHotUnitStepError,
};
