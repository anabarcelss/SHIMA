const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const { normalizeAddonKey } = require('./addonCatalog.js');

const ALLOWED_CUSTOMIZATION_TYPES = [
    'swap',
    'remove',
    'paid_group_topping',
    'extra_piece',
    'yakisoba_flavor',
    'yakisoba_remove_veg',
    'big_hot_jelly',
];

const ALLOWED_YAKISOBA_FLAVORS = ['Frango', 'Carne', 'Misto'];

const ALLOWED_HIGHLIGHTS_MODES = ['7d', '14d', '30d', '60d', '90d', 'all', 'custom'];

const DEFAULT_HIGHLIGHTS_CONFIG = Object.freeze({
    mode: '30d',
    start_date: null,
    end_date: null,
    limit: 8,
});

const HIGHLIGHT_COMBO_CATEGORIES = new Set([
    'combos simples',
    'combo simples',
    'combos individuais',
    'combo individual',
    'combos classic',
    'combo classic',
    'combos premium',
    'combo premium',
]);

function roundMoney(value) {
    const num = Number(value || 0);
    return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
}

function formatMoneyBr(value) {
    return roundMoney(value).toFixed(2).replace('.', ',');
}

function isPureYakisobaMenuItem(menuItem) {
    if (!menuItem) return false;
    const cat = normalizeAddonKey(menuItem.category);
    return cat === 'yakisoba' || cat === 'yakisobas';
}

function isPromoYakisobaMenuItem(menuItem) {
    if (!menuItem) return false;
    const cat = normalizeAddonKey(menuItem.category);
    const name = normalizeAddonKey(menuItem.name);
    return (cat === 'promocoes' || cat === 'promocao') && name.startsWith('yakisoba');
}

function isUnifiedYakisobaMenuItem(menuItem) {
    if (!isPureYakisobaMenuItem(menuItem)) return false;
    const normName = normalizeAddonKey(menuItem.name);
    if (normName.includes('frango') || normName.includes('carne') || normName.includes('misto')) {
        return false;
    }
    return (
        normName.includes('pequeno') ||
        normName.includes('medio') ||
        normName.includes('grande') ||
        normName.includes('familia')
    );
}

function yakisobaNeedsFlavorSelection(menuItem) {
    return isPromoYakisobaMenuItem(menuItem) || isUnifiedYakisobaMenuItem(menuItem);
}

function getYakisobaFlavorExtraPrice(menuItem, rawFlavor) {
    if (!isUnifiedYakisobaMenuItem(menuItem)) return 0;
    const flavor = normalizeYakisobaFlavor(rawFlavor);
    if (!flavor || flavor === 'Frango') return 0;
    const normName = normalizeAddonKey(menuItem.name);
    if (normName.includes('familia')) return 0;
    if (normName.includes('pequeno')) {
        return flavor === 'Carne' || flavor === 'Misto' ? 2.0 : 0;
    }
    if (normName.includes('medio') || normName.includes('grande')) {
        if (flavor === 'Carne') return 2.0;
        if (flavor === 'Misto') return 4.0;
    }
    return 0;
}

function isYakisobaMenuItem(menuItem) {
    return isPureYakisobaMenuItem(menuItem) || isPromoYakisobaMenuItem(menuItem);
}

function isBigHotMenuItem(menuItem) {
    if (!menuItem) return false;
    const normName = normalizeAddonKey(menuItem.name).replace(/-/g, ' ');
    return /\bbig\s+hot\b/.test(normName);
}

function isBigHotNoJellyChoice(rawValue) {
    const norm = normalizeAddonKey(rawValue);
    return norm === 'sem geleia' || norm === 'none' || norm === '__none__' || norm === '__remove__';
}

function normalizeYakisobaFlavor(rawFlavor) {
    const cleaned = String(rawFlavor || '').replace(/^\s*sabor\s*:\s*/i, '');
    const norm = normalizeAddonKey(cleaned);
    if (norm === 'frango') return 'Frango';
    if (norm === 'carne') return 'Carne';
    if (norm === 'misto') return 'Misto';
    return null;
}

// Retorna os nomes normalizados das proteínas obrigatórias para um Yakisoba
function getYakisobaRequiredProteins(menuItem, explicitFlavor = null) {
    if (yakisobaNeedsFlavorSelection(menuItem)) {
        const flavor = normalizeYakisobaFlavor(explicitFlavor);
        if (flavor === 'Misto') return ['frango', 'carne'];
        if (flavor === 'Frango') return ['frango'];
        if (flavor === 'Carne') return ['carne'];
        return [];
    }

    if (isPureYakisobaMenuItem(menuItem)) {
        const normName = normalizeAddonKey(menuItem.name);
        if (normName.includes('misto')) return ['frango', 'carne'];
        if (normName.includes('frango')) return ['frango'];
        if (normName.includes('carne')) return ['carne'];
        return [];
    }

    return [];
}

function formatCustomizationDiffLine(c) {
    if (!c || !c.customization_type) return null;
    const type = c.customization_type;
    const groupLabel = c.group_label ? String(c.group_label).trim() : '';

    if (type === 'swap') {
        const target = String(c.selected_option_name || '').trim();
        if (!target) return null;
        return groupLabel ? `${groupLabel} -> TROCAR p/ ${target}` : `TROCAR p/ ${target}`;
    }

    if (type === 'remove') {
        const orig = String(c.original_option_name || '').trim();
        const isCreamBase = normalizeAddonKey(orig) === 'cream cheese';
        if (isCreamBase) {
            return groupLabel ? `${groupLabel} -> SEM ${orig}` : `SEM ${orig}`;
        }
        return groupLabel ? `${groupLabel} -> SEM complemento` : 'SEM complemento';
    }

    if (type === 'paid_group_topping') {
        const target = String(c.selected_option_name || '').trim();
        if (!target) return null;
        const sub = roundMoney(c.subtotal);
        const priceSuffix = sub > 0 ? ` (+R$ ${formatMoneyBr(sub)})` : '';
        return groupLabel
            ? `${groupLabel} -> + ${target}${priceSuffix}`
            : `+ ${target}${priceSuffix}`;
    }

    if (type === 'extra_piece') {
        const target = String(c.selected_option_name || '').trim();
        const qty = Number(c.quantity || 1);
        if (!target || qty <= 0) return null;
        return `+ ${qty}x ${target} (extra)`;
    }

    if (type === 'yakisoba_flavor') {
        const flavor = String(c.selected_option_name || '').trim();
        if (!flavor) return null;
        const sub = roundMoney(c.subtotal);
        const priceSuffix = sub > 0 ? ` (+R$ ${formatMoneyBr(sub)})` : '';
        return `Sabor: ${flavor}${priceSuffix}`;
    }

    if (type === 'yakisoba_remove_veg') {
        const veg = String(c.selected_option_name || '').trim();
        return veg ? `Sem ${veg}` : null;
    }

    if (type === 'big_hot_jelly') {
        const target = String(c.selected_option_name || '').trim();
        if (!target) return null;
        if (normalizeAddonKey(target) === 'sem geleia') {
            return 'Sem geleia';
        }
        const sub = roundMoney(c.subtotal);
        const priceSuffix = sub > 0 ? ` (+R$ ${formatMoneyBr(sub)})` : '';
        return `Geleia: ${target}${priceSuffix}`;
    }

    return null;
}

function buildCustomizationDiffLines(customizations = []) {
    if (!Array.isArray(customizations) || customizations.length === 0) return [];
    const lines = [];
    const seen = new Set();
    for (const c of customizations) {
        const line = formatCustomizationDiffLine(c);
        if (line && !seen.has(line)) {
            seen.add(line);
            lines.push(line);
        }
    }
    return lines;
}

function buildOptionIndexes(catalogOptions = []) {
    const byId = new Map();
    const byTypeAndNorm = new Map();
    const byNorm = new Map();
    const byType = {
        piece_complement: [],
        standalone_addon: [],
        yakisoba_vegetable: [],
        yakisoba_protein: [],
        big_hot_jelly: [],
    };

    for (const raw of catalogOptions || []) {
        if (!raw) continue;
        const opt = {
            id: Number(raw.id),
            type: raw.type,
            name: String(raw.name || '').trim(),
            normalized_name: raw.normalized_name || normalizeAddonKey(raw.name),
            price: roundMoney(raw.price),
            is_active: raw.is_active !== false,
            sort_order: Number(raw.sort_order || 0),
        };
        if (Number.isInteger(opt.id) && opt.id > 0) {
            byId.set(opt.id, opt);
        }
        if (opt.type && opt.normalized_name) {
            byTypeAndNorm.set(`${opt.type}::${opt.normalized_name}`, opt);
        }
        if (opt.normalized_name && !byNorm.has(opt.normalized_name)) {
            byNorm.set(opt.normalized_name, opt);
        }
        if (byType[opt.type]) {
            byType[opt.type].push(opt);
        }
    }

    return { byId, byTypeAndNorm, byNorm, byType };
}

function lookupOption(indexes, expectedType, { optionId = null, optionName = null } = {}) {
    if (optionId !== null && optionId !== undefined && optionId !== '') {
        const opt = indexes.byId.get(Number(optionId));
        if (opt && (!expectedType || opt.type === expectedType)) {
            return opt;
        }
        return null;
    }

    if (optionName) {
        const norm = normalizeAddonKey(optionName);
        if (!norm) return null;
        if (expectedType) {
            return indexes.byTypeAndNorm.get(`${expectedType}::${norm}`) || null;
        }
        return indexes.byNorm.get(norm) || null;
    }

    return null;
}

/**
 * Valida e precifica todas as personalizações de um item do pedido no servidor.
 * Rejeita complementos pausados, proteínas pausadas de Yakisoba e padrão pausado sem escolha explícita.
 */
function validateAndPriceItemCustomizations({
    menuItem,
    groups = [],
    rawCustomizations = [],
    catalogOptions = [],
} = {}) {
    const indexes = buildOptionIndexes(catalogOptions);
    const groupById = new Map();
    for (const rawGroup of groups || []) {
        if (!rawGroup) continue;
        const defaultOpt =
            rawGroup.defaultOption ||
            (rawGroup.default_option_id ? indexes.byId.get(Number(rawGroup.default_option_id)) : null) ||
            null;
        groupById.set(Number(rawGroup.id), {
            id: Number(rawGroup.id),
            label: String(rawGroup.label || '').trim(),
            piece_count: Math.max(1, Number(rawGroup.piece_count || 1)),
            group_mode: rawGroup.group_mode || 'swap_free',
            default_option_id: rawGroup.default_option_id ? Number(rawGroup.default_option_id) : null,
            default_option: defaultOpt
                ? {
                    id: Number(defaultOpt.id),
                    name: String(defaultOpt.name || '').trim(),
                    price: roundMoney(defaultOpt.price),
                    is_active: defaultOpt.is_active !== false,
                }
                : null,
            allow_remove: rawGroup.allow_remove !== false,
            extra_unit_price:
                rawGroup.extra_unit_price !== null && rawGroup.extra_unit_price !== undefined
                    ? roundMoney(rawGroup.extra_unit_price)
                    : null,
        });
    }

    const resolvedCustomizations = [];
    let unitExtraPrice = 0;

    const handledSwapFreeGroups = new Set();
    const handledRemoveGroups = new Set();
    const handledPaidToppingGroups = new Set();
    const removedVegNorms = new Set();
    let chosenYakisobaFlavor = null;
    let handledBigHotJelly = false;
    const isBigHot = isBigHotMenuItem(menuItem);

    const list = Array.isArray(rawCustomizations) ? rawCustomizations : [];

    for (const entry of list) {
        if (!entry || typeof entry !== 'object') {
            throw new RequisicaoIncorreta('Personalização de item inválida');
        }

        const type = String(entry.customization_type || '').trim();
        if (!ALLOWED_CUSTOMIZATION_TYPES.includes(type)) {
            throw new RequisicaoIncorreta(`Tipo de personalização inválido: ${type || '(vazio)'}`);
        }

        if (isBigHot && type !== 'big_hot_jelly') {
            throw new RequisicaoIncorreta('O item "Big Hot" aceita apenas opções de geleia.');
        }

        if (type === 'big_hot_jelly') {
            if (!isBigHot) {
                throw new RequisicaoIncorreta(
                    `O item "${menuItem?.name || ''}" não aceita seleção de geleia exclusiva do Big Hot`
                );
            }
            if (handledBigHotJelly) {
                throw new RequisicaoIncorreta('Selecione apenas uma opção de geleia para o Big Hot');
            }

            const rawOptionId = entry.selected_option_id ?? entry.option_id;
            const rawOptionName = entry.selected_option_name ?? entry.option_name ?? entry.value;

            if (
                (rawOptionId === null || rawOptionId === undefined || rawOptionId === '') &&
                isBigHotNoJellyChoice(rawOptionName)
            ) {
                handledBigHotJelly = true;
                resolvedCustomizations.push({
                    group_id: null,
                    group_label: 'Geleia',
                    customization_type: 'big_hot_jelly',
                    original_option_name: null,
                    selected_option_id: null,
                    selected_option_name: 'Sem geleia',
                    quantity: 1,
                    unit_price: 0,
                    subtotal: 0,
                });
                continue;
            }

            const opt = lookupOption(indexes, 'big_hot_jelly', {
                optionId: rawOptionId,
                optionName: rawOptionName,
            });
            if (!opt) {
                throw new RequisicaoIncorreta('Opção de geleia inválida para o Big Hot');
            }
            if (!opt.is_active) {
                throw new RequisicaoIncorreta(
                    `A opção "${opt.name}" está temporariamente pausada e não pode ser selecionada`
                );
            }

            handledBigHotJelly = true;
            const jellyPrice = roundMoney(opt.price);
            unitExtraPrice = roundMoney(unitExtraPrice + jellyPrice);
            resolvedCustomizations.push({
                group_id: null,
                group_label: 'Geleia',
                customization_type: 'big_hot_jelly',
                original_option_name: null,
                selected_option_id: opt.id,
                selected_option_name: opt.name,
                quantity: 1,
                unit_price: jellyPrice,
                subtotal: jellyPrice,
            });
            continue;
        }

        if (type === 'swap' || type === 'remove' || type === 'paid_group_topping') {
            const gid = Number(entry.group_id);
            const group = groupById.get(gid);
            if (!group) {
                throw new RequisicaoIncorreta(
                    `Grupo de complemento (${entry.group_id}) não pertence ao item "${menuItem?.name || ''}"`
                );
            }

            if (type === 'swap') {
                if (group.group_mode !== 'swap_free') {
                    throw new RequisicaoIncorreta(
                        `O grupo "${group.label}" não permite troca gratuita; utilize cobertura paga ou remoção.`
                    );
                }
                if (handledSwapFreeGroups.has(gid)) {
                    throw new RequisicaoIncorreta(`Personalização duplicada para o grupo "${group.label}"`);
                }

                const opt = lookupOption(indexes, 'piece_complement', {
                    optionId: entry.selected_option_id ?? entry.option_id,
                    optionName: entry.selected_option_name ?? entry.option_name,
                });
                if (!opt) {
                    throw new RequisicaoIncorreta(
                        `Complemento inválido para troca em "${group.label}"`
                    );
                }
                if (!opt.is_active) {
                    throw new RequisicaoIncorreta(
                        `O complemento "${opt.name}" está temporariamente pausado e não pode ser selecionado`
                    );
                }

                handledSwapFreeGroups.add(gid);

                // Se escolheu o mesmo complemento padrão (e ele está ativo), não gera linha de diff desnecessária
                if (group.default_option && group.default_option.id === opt.id && group.default_option.is_active) {
                    continue;
                }

                resolvedCustomizations.push({
                    group_id: group.id,
                    group_label: group.label,
                    customization_type: 'swap',
                    original_option_name: group.default_option ? group.default_option.name : null,
                    selected_option_id: opt.id,
                    selected_option_name: opt.name,
                    quantity: group.piece_count,
                    unit_price: 0,
                    subtotal: 0,
                });
                continue;
            }

            if (type === 'remove') {
                if (!group.allow_remove) {
                    throw new RequisicaoIncorreta(`O grupo "${group.label}" não permite remoção de complemento`);
                }
                if (group.group_mode === 'swap_free' && handledSwapFreeGroups.has(gid)) {
                    throw new RequisicaoIncorreta(`Personalização duplicada para o grupo "${group.label}"`);
                }
                if (handledRemoveGroups.has(gid)) {
                    continue;
                }
                if (group.group_mode === 'swap_free') {
                    handledSwapFreeGroups.add(gid);
                }
                handledRemoveGroups.add(gid);

                resolvedCustomizations.push({
                    group_id: group.id,
                    group_label: group.label,
                    customization_type: 'remove',
                    original_option_name: group.default_option ? group.default_option.name : null,
                    selected_option_id: null,
                    selected_option_name: null,
                    quantity: group.piece_count,
                    unit_price: 0,
                    subtotal: 0,
                });
                continue;
            }

            if (type === 'paid_group_topping') {
                if (group.group_mode !== 'base_paid_topping') {
                    throw new RequisicaoIncorreta(
                        `O grupo "${group.label}" não usa cobertura paga por grupo`
                    );
                }
                if (handledPaidToppingGroups.has(gid)) {
                    throw new RequisicaoIncorreta(
                        `Cobertura paga duplicada para o grupo "${group.label}"`
                    );
                }

                const opt = lookupOption(indexes, 'piece_complement', {
                    optionId: entry.selected_option_id ?? entry.option_id,
                    optionName: entry.selected_option_name ?? entry.option_name,
                });
                if (!opt) {
                    throw new RequisicaoIncorreta(
                        `Complemento inválido para cobertura em "${group.label}"`
                    );
                }
                if (!opt.is_active) {
                    throw new RequisicaoIncorreta(
                        `O complemento "${opt.name}" está temporariamente pausado e não pode ser selecionado`
                    );
                }

                handledPaidToppingGroups.add(gid);

                const unitPrice = group.extra_unit_price !== null ? group.extra_unit_price : opt.price;
                const subtotal = roundMoney(unitPrice * group.piece_count);
                unitExtraPrice = roundMoney(unitExtraPrice + subtotal);

                resolvedCustomizations.push({
                    group_id: group.id,
                    group_label: group.label,
                    customization_type: 'paid_group_topping',
                    original_option_name: group.default_option ? group.default_option.name : null,
                    selected_option_id: opt.id,
                    selected_option_name: opt.name,
                    quantity: group.piece_count,
                    unit_price: unitPrice,
                    subtotal,
                });
                continue;
            }
        }

        if (type === 'extra_piece') {
            const opt = lookupOption(indexes, 'piece_complement', {
                optionId: entry.selected_option_id ?? entry.option_id,
                optionName: entry.selected_option_name ?? entry.option_name,
            });
            if (!opt) {
                throw new RequisicaoIncorreta('Complemento extra por peça inválido');
            }
            if (!opt.is_active) {
                throw new RequisicaoIncorreta(
                    `O complemento "${opt.name}" está temporariamente pausado e não pode ser adicionado`
                );
            }

            const qty = Number(entry.quantity ?? 1);
            if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
                throw new RequisicaoIncorreta('Quantidade do complemento extra por peça deve ser um inteiro entre 1 e 100');
            }

            const subtotal = roundMoney(opt.price * qty);
            unitExtraPrice = roundMoney(unitExtraPrice + subtotal);

            resolvedCustomizations.push({
                group_id: null,
                group_label: null,
                customization_type: 'extra_piece',
                original_option_name: null,
                selected_option_id: opt.id,
                selected_option_name: opt.name,
                quantity: qty,
                unit_price: opt.price,
                subtotal,
            });
            continue;
        }

        if (type === 'yakisoba_flavor') {
            if (!yakisobaNeedsFlavorSelection(menuItem)) {
                throw new RequisicaoIncorreta(
                    `O item "${menuItem?.name || ''}" não aceita seleção de sabor de Yakisoba`
                );
            }
            const flavor = normalizeYakisobaFlavor(entry.value ?? entry.selected_option_name ?? entry.option_name);
            if (!flavor) {
                throw new RequisicaoIncorreta('Sabor do Yakisoba inválido (use Frango, Carne ou Misto)');
            }
            chosenYakisobaFlavor = flavor;
            const flavorExtra = roundMoney(getYakisobaFlavorExtraPrice(menuItem, flavor));
            unitExtraPrice = roundMoney(unitExtraPrice + flavorExtra);
            resolvedCustomizations.push({
                group_id: null,
                group_label: 'Yakisoba',
                customization_type: 'yakisoba_flavor',
                original_option_name: null,
                selected_option_id: null,
                selected_option_name: flavor,
                quantity: 1,
                unit_price: flavorExtra,
                subtotal: flavorExtra,
            });
            continue;
        }

        if (type === 'yakisoba_remove_veg') {
            if (!isYakisobaMenuItem(menuItem)) {
                throw new RequisicaoIncorreta(
                    `O item "${menuItem?.name || ''}" não aceita remoção de legumes de Yakisoba`
                );
            }
            const opt = lookupOption(indexes, 'yakisoba_vegetable', {
                optionId: entry.selected_option_id ?? entry.option_id,
                optionName: entry.selected_option_name ?? entry.option_name,
            });
            if (!opt) {
                throw new RequisicaoIncorreta('Legume de Yakisoba inválido');
            }
            if (!removedVegNorms.has(opt.normalized_name)) {
                removedVegNorms.add(opt.normalized_name);
                resolvedCustomizations.push({
                    group_id: null,
                    group_label: 'Yakisoba',
                    customization_type: 'yakisoba_remove_veg',
                    original_option_name: opt.name,
                    selected_option_id: opt.id,
                    selected_option_name: opt.name,
                    quantity: 1,
                    unit_price: 0,
                    subtotal: 0,
                });
            }
            continue;
        }
    }

    // Regra Q9: Se o complemento padrão de um grupo swap_free estiver PAUSADO, exigir troca ou remoção explícita!
    for (const group of groupById.values()) {
        if (
            group.group_mode === 'swap_free' &&
            group.default_option &&
            group.default_option.is_active === false &&
            !handledSwapFreeGroups.has(group.id)
        ) {
            throw new RequisicaoIncorreta(
                `O complemento padrão "${group.default_option.name}" de "${group.label}" está indisponível no momento. Escolha outro complemento ou "Sem complemento".`
            );
        }
    }

    // Regra do Big Hot: exige escolha explícita quando há geleia ativa; se todas estiverem pausadas/removidas, sai "Sem geleia"
    if (isBigHot && !handledBigHotJelly) {
        const activeJellies = indexes.byType.big_hot_jelly.filter((j) => j.is_active);
        if (activeJellies.length > 0) {
            throw new RequisicaoIncorreta(
                'Selecione uma opção de geleia ou "Sem geleia" para o Big Hot'
            );
        }
        resolvedCustomizations.push({
            group_id: null,
            group_label: 'Geleia',
            customization_type: 'big_hot_jelly',
            original_option_name: null,
            selected_option_id: null,
            selected_option_name: 'Sem geleia',
            quantity: 1,
            unit_price: 0,
            subtotal: 0,
        });
    }

    // Regra Q18/Q19: Validação de proteínas pausadas e injeção automática de legumes pausados para Yakisoba
    if (isYakisobaMenuItem(menuItem)) {
        const pausedProteins = new Map(
            indexes.byType.yakisoba_protein
                .filter((p) => !p.is_active)
                .map((p) => [p.normalized_name, p])
        );

        if (yakisobaNeedsFlavorSelection(menuItem) && !chosenYakisobaFlavor) {
            // Se TODAS as proteínas estiverem pausadas, bloqueia mesmo sem sabor informado
            const activeProteins = indexes.byType.yakisoba_protein.filter((p) => p.is_active);
            if (indexes.byType.yakisoba_protein.length > 0 && activeProteins.length === 0) {
                throw new RequisicaoIncorreta(
                    `"${menuItem.name}" está temporariamente indisponível porque todas as proteínas do Yakisoba estão pausadas`
                );
            }
            if (isUnifiedYakisobaMenuItem(menuItem)) {
                throw new RequisicaoIncorreta('Selecione o sabor do Yakisoba (Frango, Carne ou Misto)');
            }
        }

        const requiredProteins = getYakisobaRequiredProteins(menuItem, chosenYakisobaFlavor);
        for (const reqProt of requiredProteins) {
            if (pausedProteins.has(reqProt)) {
                const protObj = pausedProteins.get(reqProt);
                throw new RequisicaoIncorreta(
                    `"${menuItem.name}"${chosenYakisobaFlavor ? ` (${chosenYakisobaFlavor})` : ''} está temporariamente indisponível porque o ingrediente "${protObj.name}" está pausado`
                );
            }
        }

        // Injeta automaticamente "Sem <legume>" para cada legume pausado do Yakisoba
        for (const veg of indexes.byType.yakisoba_vegetable) {
            if (!veg.is_active && !removedVegNorms.has(veg.normalized_name)) {
                removedVegNorms.add(veg.normalized_name);
                resolvedCustomizations.push({
                    group_id: null,
                    group_label: 'Yakisoba',
                    customization_type: 'yakisoba_remove_veg',
                    original_option_name: veg.name,
                    selected_option_id: veg.id,
                    selected_option_name: veg.name,
                    quantity: 1,
                    unit_price: 0,
                    subtotal: 0,
                });
            }
        }
    }

    return {
        resolvedCustomizations,
        unitExtraPrice: roundMoney(unitExtraPrice),
        diffLines: buildCustomizationDiffLines(resolvedCustomizations),
    };
}

// Regra Q15: Pedido contendo APENAS adicionais é proibido no Delivery e liberado em Retirada/Mesa
function validateAddonsOnlyOrderRule({
    orderType = 'delivery',
    hasMenuItems = false,
    hasUnitItems = false,
    hasAddons = false,
} = {}) {
    if (!hasMenuItems && !hasUnitItems && hasAddons) {
        if (String(orderType || 'delivery').toLowerCase() === 'delivery') {
            throw new RequisicaoIncorreta(
                'Pedidos para entrega (delivery) exigem ao menos um combo, prato ou peça do cardápio além dos adicionais.'
            );
        }
    }
}

// Verifica se o item pertence às categorias de combos (independente de estoque, usado no Dashboard)
function isComboMenuItem(menuItem) {
    if (!menuItem) return false;
    const normCat = normalizeAddonKey(menuItem.category);
    if (HIGHLIGHT_COMBO_CATEGORIES.has(normCat)) {
        return true;
    }

    if (normCat === 'promocoes' || normCat === 'promocao') {
        const normName = normalizeAddonKey(menuItem.name);
        return normName.includes('combo');
    }

    return false;
}

// Regra Q12: Apenas combos em estoque e sem peça unitária pausada são elegíveis para a aba Destaques
function isEligibleHighlightCombo(menuItem) {
    if (!menuItem) return false;
    if (menuItem.stock !== null && menuItem.stock !== undefined && Number(menuItem.stock) <= 0) {
        return false;
    }
    if (menuItem.is_paused_by_unit === true) {
        return false;
    }

    return isComboMenuItem(menuItem);
}

// Exclui pedidos Pendentes não efetivados (Pix/encomenda do site ou Pix pendente no PDV),
// mantendo pedidos ativos de balcão/mesa lançados pelo atendente no PDV (payment_method === 'Não confirmada')
function isUnconfirmedPendingOrder(order) {
    if (!order || order.status !== 'Pendente') return false;
    if (order.origin === 'pdv' && order.payment_method === 'Não confirmada') {
        return false;
    }
    return true;
}

// Peso suavizado da quantidade dentro de um único pedido (1..3 peso integral; >3 amortecimento por raiz quadrada)
function computeOrderQuantityWeight(quantity) {
    const qty = Math.max(0, Number(quantity || 0));
    if (qty <= 0) return 0;
    if (qty <= 3) return qty;
    return Number((3 + Math.sqrt(qty - 3)).toFixed(4));
}

// Score balanceado de popularidade: 2 pts/pedido + 1 pt/un. amortecida (+35% nos últimos 7 dias quando aplicável)
function computePopularityScore({
    orderCount = 0,
    dampedQty = 0,
    recentOrderCount = 0,
    recentDampedQty = 0,
    applyRecencyBonus = false,
} = {}) {
    const orders = Math.max(0, Number(orderCount || 0));
    const qtyWeight = Math.max(0, Number(dampedQty || 0));
    if (orders <= 0 && qtyWeight <= 0) return 0;

    const base = orders * 2 + qtyWeight;
    const recencyBonus = applyRecencyBonus
        ? (Math.max(0, Number(recentOrderCount || 0)) * 2 + Math.max(0, Number(recentDampedQty || 0))) * 0.35
        : 0;
    return Number((base + recencyBonus).toFixed(2));
}

function rankHighlightCombos({
    combos = [],
    sales30dMap = new Map(),
    salesAllTimeMap = new Map(),
    windowStatsMap = null,
    allTimeStatsMap = null,
    windowMode = '30d',
    applyRecencyBonus = false,
    limit = 8,
} = {}) {
    const safeLimit = Math.max(1, Math.min(20, Number(limit) || 8));
    const eligible = (combos || []).filter((item) => isEligibleHighlightCombo(item));

    // Caminho legado (usado diretamente por testes unitários que passam apenas sales30dMap/salesAllTimeMap)
    if (!(windowStatsMap instanceof Map)) {
        const enrichedLegacy = eligible.map((item) => {
            const plain = typeof item.toJSON === 'function' ? item.toJSON() : { ...item };
            const id = Number(plain.id);
            const sales30d = Number(sales30dMap.get(id) || 0);
            const salesAllTime = Number(salesAllTimeMap.get(id) || 0);
            const isFeatured = Boolean(plain.is_featured);
            const featuredOrder =
                plain.featured_order !== null && plain.featured_order !== undefined
                    ? Number(plain.featured_order)
                    : null;

            let highlightSource = 'default_fallback';
            if (sales30d > 0) {
                highlightSource = 'sales_30d';
            } else if (salesAllTime > 0) {
                highlightSource = 'sales_all_time';
            } else if (isFeatured) {
                highlightSource = 'featured_fallback';
            }

            return {
                ...plain,
                sales_30d: sales30d,
                sales_all_time: salesAllTime,
                highlight_source: highlightSource,
                _sort_is_featured: isFeatured ? 1 : 0,
                _sort_featured_order: featuredOrder === null ? Number.MAX_SAFE_INTEGER : featuredOrder,
            };
        });

        enrichedLegacy.sort((a, b) => {
            if (b.sales_30d !== a.sales_30d) return b.sales_30d - a.sales_30d;
            if (b.sales_all_time !== a.sales_all_time) return b.sales_all_time - a.sales_all_time;
            if (b._sort_is_featured !== a._sort_is_featured) return b._sort_is_featured - a._sort_is_featured;
            if (a._sort_featured_order !== b._sort_featured_order) return a._sort_featured_order - b._sort_featured_order;
            return Number(a.id) - Number(b.id);
        });

        return enrichedLegacy.slice(0, safeLimit).map((item, idx) => {
            const { _sort_is_featured, _sort_featured_order, ...clean } = item;
            return {
                ...clean,
                highlight_rank: idx + 1,
            };
        });
    }

    // Caminho preciso com score balanceado (pedidos distintos + unidades amortecidas + recência + desempate por receita)
    let totalWindowConfirmedQty = 0;
    for (const item of eligible) {
        const plainId = Number(item.id);
        const w = windowStatsMap.get(plainId);
        if (w && Number(w.totalQuantity || 0) > 0) {
            totalWindowConfirmedQty += Number(w.totalQuantity || 0);
        }
    }

    const enriched = eligible.map((item) => {
        const plain = typeof item.toJSON === 'function' ? item.toJSON() : { ...item };
        const id = Number(plain.id);
        const wStats = windowStatsMap.get(id) || {
            orderCount: 0,
            totalQuantity: 0,
            dampedQty: 0,
            revenue: 0,
            recentOrderCount: 0,
            recentDampedQty: 0,
        };
        const aStats = (allTimeStatsMap instanceof Map ? allTimeStatsMap.get(id) : null) || {
            orderCount: 0,
            totalQuantity: Number(salesAllTimeMap.get(id) || 0),
            dampedQty: Number(salesAllTimeMap.get(id) || 0),
            revenue: 0,
        };
        const sales30d = Number(sales30dMap.get(id) ?? wStats.totalQuantity ?? 0);
        const salesAllTime = Number(aStats.totalQuantity || salesAllTimeMap.get(id) || 0);
        const popularityScore = computePopularityScore({
            orderCount: wStats.orderCount,
            dampedQty: wStats.dampedQty,
            recentOrderCount: wStats.recentOrderCount,
            recentDampedQty: wStats.recentDampedQty,
            applyRecencyBonus,
        });
        const allTimeScore = computePopularityScore({
            orderCount: aStats.orderCount,
            dampedQty: aStats.dampedQty,
            applyRecencyBonus: false,
        });
        const windowSharePercent =
            totalWindowConfirmedQty > 0
                ? Number(((Number(wStats.totalQuantity || 0) / totalWindowConfirmedQty) * 100).toFixed(1))
                : 0;

        const isFeatured = Boolean(plain.is_featured);
        const featuredOrder =
            plain.featured_order !== null && plain.featured_order !== undefined
                ? Number(plain.featured_order)
                : null;

        let highlightSource = 'default_fallback';
        if (popularityScore > 0) {
            highlightSource = windowMode === '30d' ? 'sales_30d' : 'sales_window';
        } else if (salesAllTime > 0) {
            highlightSource = 'sales_all_time';
        } else if (isFeatured) {
            highlightSource = 'featured_fallback';
        }

        return {
            ...plain,
            sales_30d: sales30d,
            sales_all_time: salesAllTime,
            window_order_count: Number(wStats.orderCount || 0),
            window_quantity: Number(wStats.totalQuantity || 0),
            window_revenue: roundMoney(wStats.revenue || 0),
            window_share_percent: windowSharePercent,
            popularity_score: popularityScore,
            highlight_source: highlightSource,
            highlight_window_mode: windowMode,
            _sort_all_time_score: allTimeScore,
            _sort_is_featured: isFeatured ? 1 : 0,
            _sort_featured_order: featuredOrder === null ? Number.MAX_SAFE_INTEGER : featuredOrder,
        };
    });

    enriched.sort((a, b) => {
        if (b.popularity_score !== a.popularity_score) return b.popularity_score - a.popularity_score;
        if (b.window_revenue !== a.window_revenue) return b.window_revenue - a.window_revenue;
        if (b._sort_all_time_score !== a._sort_all_time_score) return b._sort_all_time_score - a._sort_all_time_score;
        if (b.sales_all_time !== a.sales_all_time) return b.sales_all_time - a.sales_all_time;
        if (b._sort_is_featured !== a._sort_is_featured) return b._sort_is_featured - a._sort_is_featured;
        if (a._sort_featured_order !== b._sort_featured_order) return a._sort_featured_order - b._sort_featured_order;
        return Number(a.id) - Number(b.id);
    });

    return enriched.slice(0, safeLimit).map((item, idx) => {
        const { _sort_all_time_score, _sort_is_featured, _sort_featured_order, ...clean } = item;
        return {
            ...clean,
            highlight_rank: idx + 1,
        };
    });
}

const KNOWN_COMPLEMENT_SUFFIXES = [
    'geleia de morango',
    'geleia de pimenta',
    'acucar mascavo',
    'cenoura frita',
    'cream cheese',
    'couve frita',
    'alho-poro',
    'alho poro',
    'doritos',
    'gambei',
    'geleia',
    'cream',
];

function normalizeForPieceMatch(value) {
    return normalizeAddonKey(value).replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractLeadingCount(value) {
    const match = String(value || '').trim().match(/^(\d+)\b/);
    return match ? Number(match[1]) : null;
}

function extractPieceBaseWithoutComplement(groupLabel, originalOptionName = null) {
    const cleanLabel = String(groupLabel || '').trim();
    if (!cleanLabel) return null;

    const candidates = [];
    if (originalOptionName) {
        const normOrig = normalizeForPieceMatch(originalOptionName);
        if (normOrig) {
            candidates.push(normOrig);
            const firstToken = normOrig.split(' ')[0];
            if (firstToken && firstToken.length >= 4 && firstToken !== normOrig) {
                candidates.push(firstToken);
            }
        }
    }
    for (const suf of KNOWN_COMPLEMENT_SUFFIXES) {
        candidates.push(normalizeForPieceMatch(suf));
    }
    const uniqueSuffixes = Array.from(new Set(candidates.filter(Boolean))).sort(
        (a, b) => b.length - a.length
    );

    const words = cleanLabel.split(/\s+/).filter(Boolean);
    const normWords = words.map((w) => normalizeForPieceMatch(w));

    for (const suf of uniqueSuffixes) {
        const sufTokens = suf.split(' ').filter(Boolean);
        if (sufTokens.length === 0 || sufTokens.length >= words.length) continue;
        const tailStr = normWords.slice(words.length - sufTokens.length).join(' ');
        if (tailStr === suf) {
            const prefixWords = words.slice(0, words.length - sufTokens.length);
            while (
                prefixWords.length > 1 &&
                ['com', 'de', 'do', 'da', '-'].includes(normalizeForPieceMatch(prefixWords[prefixWords.length - 1]))
            ) {
                prefixWords.pop();
            }
            const result = prefixWords.join(' ').trim();
            if (result) return result;
        }
    }

    return null;
}

function findMatchingPieceIndex(pieces, groupLabel, originalOptionName, usedIndices) {
    const normLabel = normalizeForPieceMatch(groupLabel);
    if (!normLabel || !Array.isArray(pieces) || pieces.length === 0) return -1;
    const labelCount = extractLeadingCount(groupLabel);

    // 1) Correspondência exata
    for (let i = 0; i < pieces.length; i++) {
        if (usedIndices.has(i)) continue;
        if (normalizeForPieceMatch(pieces[i].text) === normLabel) {
            return i;
        }
    }

    // 2) Prefixo mútuo (ex.: "10 Hot Gambei" <-> "10 Hot Gambei Couve Frita", "5 Joy Cream Cheese" <-> "5 Joy Cream")
    for (let i = 0; i < pieces.length; i++) {
        if (usedIndices.has(i)) continue;
        const normPiece = normalizeForPieceMatch(pieces[i].text);
        if (normPiece.length < 6) continue;
        const pieceCount = extractLeadingCount(pieces[i].text);
        if (labelCount !== null && pieceCount !== null && labelCount !== pieceCount) {
            continue;
        }
        if (normPiece.startsWith(normLabel) || normLabel.startsWith(normPiece)) {
            return i;
        }
    }

    // 3) Fallback por quantidade + palavra-base + complemento original
    const normOrig = normalizeForPieceMatch(originalOptionName || '');
    const origHead = normOrig ? normOrig.split(' ')[0] : '';
    const baseWords = normLabel
        .replace(/^\d+\s*/, '')
        .split(' ')
        .filter((w) => w.length >= 3);
    const primaryWord = baseWords[0] || '';

    if (primaryWord && origHead) {
        for (let i = 0; i < pieces.length; i++) {
            if (usedIndices.has(i)) continue;
            const normPiece = normalizeForPieceMatch(pieces[i].text);
            const pieceCount = extractLeadingCount(pieces[i].text);
            if (labelCount !== null && pieceCount !== null && labelCount !== pieceCount) {
                continue;
            }
            if (normPiece.includes(primaryWord) && normPiece.includes(origHead)) {
                return i;
            }
        }
    }

    return -1;
}

function stripPriceSuffixForKitchen(line) {
    return String(line || '')
        .replace(/\s*\(\+R\$\s*[\d.,]+\)/gi, '')
        .trim();
}

/**
 * Monta a representação de peças para a comanda da Cozinha aplicando customizações inline
 * nos itens do combo/Yakisoba (com `highlighted: true` para negrito) e removendo bullets
 * redundantes da observação do item (preservando observação livre + fallback seguro).
 */
function buildKitchenItemPresentation(ingredientsText, customizations = [], baseNotes = null) {
    const rawPieces =
        typeof ingredientsText === 'string' && ingredientsText.trim()
            ? ingredientsText
                  .split(',')
                  .map((part) => part.trim())
                  .filter(Boolean)
                  .map((text) => ({ text, highlighted: false }))
            : [];

    const list = Array.isArray(customizations) ? customizations.filter(Boolean) : [];
    const unmatchedKitchenBullets = [];
    const pushUnmatchedBullet = (text) => {
        const clean = stripPriceSuffixForKitchen(text);
        if (!clean) return;
        const bullet = clean.startsWith('•') ? clean : `• ${clean}`;
        if (!unmatchedKitchenBullets.includes(bullet)) {
            unmatchedKitchenBullets.push(bullet);
        }
    };

    // Agrupa customizações de combo (swap, remove, paid_group_topping) por group_label
    const groupBuckets = new Map();
    const extraPieces = [];
    const yakisobaFlavors = [];
    const yakisobaRemovedVeggies = [];
    const bigHotJellies = [];

    for (const c of list) {
        const type = c.customization_type;
        if (type === 'swap' || type === 'remove' || type === 'paid_group_topping') {
            const label = String(c.group_label || '').trim();
            const key = normalizeForPieceMatch(label) || `__unnamed_${groupBuckets.size}`;
            if (!groupBuckets.has(key)) {
                groupBuckets.set(key, {
                    label,
                    swap: null,
                    remove: null,
                    paidToppings: [],
                    raw: [],
                });
            }
            const bucket = groupBuckets.get(key);
            bucket.raw.push(c);
            if (type === 'swap') bucket.swap = c;
            else if (type === 'remove') bucket.remove = c;
            else if (type === 'paid_group_topping') bucket.paidToppings.push(c);
        } else if (type === 'extra_piece') {
            extraPieces.push(c);
        } else if (type === 'yakisoba_flavor') {
            yakisobaFlavors.push(c);
        } else if (type === 'yakisoba_remove_veg') {
            yakisobaRemovedVeggies.push(c);
        } else if (type === 'big_hot_jelly') {
            bigHotJellies.push(c);
        } else {
            const fallback = formatCustomizationDiffLine(c);
            if (fallback) pushUnmatchedBullet(fallback);
        }
    }

    const usedIndices = new Set();

    // 1) Aplica alterações de grupos de combo diretamente na linha da peça correspondente
    for (const bucket of groupBuckets.values()) {
        const origOptionName =
            (bucket.remove && bucket.remove.original_option_name) ||
            (bucket.swap && bucket.swap.original_option_name) ||
            (bucket.paidToppings[0] && bucket.paidToppings[0].original_option_name) ||
            null;

        const matchIdx = findMatchingPieceIndex(rawPieces, bucket.label, origOptionName, usedIndices);
        if (matchIdx < 0) {
            for (const c of bucket.raw) {
                const line = formatCustomizationDiffLine(c);
                if (line) pushUnmatchedBullet(line);
            }
            continue;
        }

        const base = extractPieceBaseWithoutComplement(bucket.label, origOptionName);
        const isCreamBase =
            Boolean(bucket.remove) &&
            (normalizeForPieceMatch(bucket.remove.original_option_name || '') === 'cream cheese' ||
                normalizeForPieceMatch(bucket.label).includes('cream'));

        let rewritten = null;
        if (bucket.swap) {
            const target = String(bucket.swap.selected_option_name || '').trim();
            rewritten = base
                ? `${base} ${target} [ALTERADO]`
                : `${bucket.label} -> ${target} [ALTERADO]`;
        } else if (bucket.remove && bucket.paidToppings.length > 0) {
            const semLabel = isCreamBase ? '(SEM Cream Cheese)' : '(SEM complemento)';
            const toppingsStr = bucket.paidToppings
                .map((t) => `+ ${String(t.selected_option_name || '').trim()}`)
                .filter((s) => s !== '+')
                .join(' ');
            rewritten = base
                ? `${base} ${semLabel} ${toppingsStr} [ALTERADO]`
                : `${bucket.label} ${semLabel} ${toppingsStr} [ALTERADO]`;
        } else if (bucket.remove) {
            const semLabel = isCreamBase ? '(SEM Cream Cheese)' : '(SEM complemento)';
            rewritten = base
                ? `${base} ${semLabel} [ALTERADO]`
                : `${bucket.label} ${semLabel} [ALTERADO]`;
        } else if (bucket.paidToppings.length > 0) {
            const toppingsStr = bucket.paidToppings
                .map((t) => `+ ${String(t.selected_option_name || '').trim()}`)
                .filter((s) => s !== '+')
                .join(' ');
            rewritten = `${bucket.label} ${toppingsStr} [ALTERADO]`;
        }

        if (rewritten) {
            rawPieces[matchIdx] = { text: rewritten.replace(/\s+/g, ' ').trim(), highlighted: true };
            usedIndices.add(matchIdx);
        }
    }

    // 2) Aplica legumes removidos/pausados do Yakisoba inline nos ingredientes
    for (const c of yakisobaRemovedVeggies) {
        const veg = String(c.selected_option_name || '').trim();
        const normVeg = normalizeForPieceMatch(veg);
        if (!normVeg) continue;

        let matched = false;
        for (let i = 0; i < rawPieces.length; i++) {
            const pieceText = rawPieces[i].text;
            const normPiece = normalizeForPieceMatch(pieceText);
            if (normPiece === normVeg) {
                rawPieces[i] = { text: `SEM ${veg} [ALTERADO]`, highlighted: true };
                matched = true;
                break;
            }
            // Ex.: "cenoura e molho especial da casa (contém molho de ostra)"
            const splitMatch = pieceText.match(/^(.+?)\s+e\s+(.+)$/i);
            if (splitMatch && normalizeForPieceMatch(splitMatch[1]) === normVeg) {
                rawPieces.splice(
                    i,
                    1,
                    { text: `SEM ${veg} [ALTERADO]`, highlighted: true },
                    { text: splitMatch[2].trim(), highlighted: false }
                );
                matched = true;
                break;
            }
        }
        if (!matched) {
            pushUnmatchedBullet(`Sem ${veg}`);
        }
    }

    // 3) Sabor do Yakisoba e geleia exclusiva do Big Hot destacados no topo dos ingredientes
    const flavorPieces = [];
    for (const c of yakisobaFlavors) {
        const flavor = String(c.selected_option_name || '').trim();
        if (flavor) {
            flavorPieces.push({ text: `Sabor: ${flavor} [ALTERADO]`, highlighted: true });
        }
    }
    for (const c of bigHotJellies) {
        const jelly = String(c.selected_option_name || '').trim();
        if (!jelly) continue;
        if (normalizeAddonKey(jelly) === 'sem geleia') {
            flavorPieces.push({ text: 'SEM geleia [ALTERADO]', highlighted: true });
        } else {
            flavorPieces.push({ text: `Geleia: ${jelly} [ALTERADO]`, highlighted: true });
        }
    }

    // 4) Peças extras vinculadas ao combo agrupadas ao final do bloco em negrito
    const extraKitchenPieces = [];
    for (const c of extraPieces) {
        const target = String(c.selected_option_name || '').trim();
        const qty = Number(c.quantity || 1);
        if (target && qty > 0) {
            extraKitchenPieces.push({ text: `+ ${qty}x ${target} [EXTRA]`, highlighted: true });
        }
    }

    const kitchenPieces = [...flavorPieces, ...rawPieces, ...extraKitchenPieces];

    // 5) Preserva observação livre do item + eventuais fallbacks não casados (sem duplicar bullets aplicados inline)
    const noteParts = [];
    const trimmedBase = baseNotes ? String(baseNotes).trim() : '';
    if (trimmedBase) {
        noteParts.push(trimmedBase);
    }
    for (const bullet of unmatchedKitchenBullets) {
        if (!trimmedBase || !trimmedBase.includes(bullet.replace(/^•\s*/, ''))) {
            noteParts.push(bullet);
        }
    }

    return {
        kitchenPieces,
        remainingNotes: noteParts.length > 0 ? noteParts.join('\n') : null,
    };
}

module.exports = {
    ALLOWED_CUSTOMIZATION_TYPES,
    ALLOWED_YAKISOBA_FLAVORS,
    ALLOWED_HIGHLIGHTS_MODES,
    DEFAULT_HIGHLIGHTS_CONFIG,
    roundMoney,
    formatMoneyBr,
    isPureYakisobaMenuItem,
    isPromoYakisobaMenuItem,
    isUnifiedYakisobaMenuItem,
    yakisobaNeedsFlavorSelection,
    getYakisobaFlavorExtraPrice,
    isYakisobaMenuItem,
    isBigHotMenuItem,
    isBigHotNoJellyChoice,
    normalizeYakisobaFlavor,
    getYakisobaRequiredProteins,
    formatCustomizationDiffLine,
    buildCustomizationDiffLines,
    buildKitchenItemPresentation,
    validateAndPriceItemCustomizations,
    validateAddonsOnlyOrderRule,
    isComboMenuItem,
    isEligibleHighlightCombo,
    isUnconfirmedPendingOrder,
    computeOrderQuantityWeight,
    computePopularityScore,
    rankHighlightCombos,
};
