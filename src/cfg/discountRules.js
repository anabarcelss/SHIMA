const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');

const AMOUNT_ALIASES = new Set(['amount', 'fixed', 'valor', 'reais', 'r$']);
const PERCENT_ALIASES = new Set(['percent', 'percentage', 'porcentagem', '%']);

function normalizeDiscountType(rawType) {
    if (typeof rawType !== 'string') return null;
    const normalized = rawType.trim().toLowerCase();
    if (AMOUNT_ALIASES.has(normalized)) return 'amount';
    if (PERCENT_ALIASES.has(normalized)) return 'percent';
    return null;
}

// Calcula e valida desconto no fechamento (porcentagem incide apenas sobre os itens; valor mínimo líquido R$ 0,01)
function resolveOrderDiscount({
    itemsSubtotal = 0,
    deliveryFee = 0,
    discountType = null,
    discountValue = null,
} = {}) {
    const safeItemsSubtotal = Number.isFinite(Number(itemsSubtotal))
        ? Number(Number(itemsSubtotal).toFixed(2))
        : 0;
    const safeDeliveryFee = Number.isFinite(Number(deliveryFee))
        ? Number(Number(deliveryFee).toFixed(2))
        : 0;
    const grossTotal = Number((safeItemsSubtotal + safeDeliveryFee).toFixed(2));

    if (discountValue === null || discountValue === undefined || discountValue === '') {
        return {
            discountAmount: 0,
            finalTotalAmount: grossTotal,
            grossTotal,
        };
    }

    const parsedValue = Number(discountValue);
    if (!Number.isFinite(parsedValue) || parsedValue < 0 || parsedValue > 100000) {
        throw new RequisicaoIncorreta('Valor de desconto inválido.');
    }

    if (parsedValue === 0) {
        return {
            discountAmount: 0,
            finalTotalAmount: grossTotal,
            grossTotal,
        };
    }

    const normalizedType = normalizeDiscountType(discountType || 'amount');
    if (!normalizedType) {
        throw new RequisicaoIncorreta(
            'Tipo de desconto inválido. Use valor (amount) ou porcentagem (percent).'
        );
    }

    let discountAmount = 0;
    if (normalizedType === 'percent') {
        if (parsedValue > 100) {
            throw new RequisicaoIncorreta(
                'Porcentagem de desconto inválida: informe entre 0% e 100%.'
            );
        }
        discountAmount = Number(((safeItemsSubtotal * parsedValue) / 100).toFixed(2));
    } else {
        discountAmount = Number(parsedValue.toFixed(2));
    }

    const finalTotalAmount = Number((grossTotal - discountAmount).toFixed(2));
    if (discountAmount > grossTotal || finalTotalAmount < 0.01) {
        throw new RequisicaoIncorreta(
            'O desconto não pode zerar ou superar o valor do pedido (mínimo R$ 0,01).'
        );
    }

    return {
        discountAmount,
        finalTotalAmount,
        grossTotal,
    };
}

module.exports = {
    normalizeDiscountType,
    resolveOrderDiscount,
};
