const CATALOG_OPTION_TYPES = [
    'piece_complement',
    'standalone_addon',
    'yakisoba_vegetable',
    'yakisoba_protein',
    'big_hot_jelly',
];

const ADDON_CATALOG = {
    'Molho tarê': 3.0,
    'Molho shoyo': 3.0,
    Gengibre: 4.0,
    Wasabi: 4.0,
    'Cream cheese': 1.0,
    'Açúcar mascavo': 1.0,
    'Alho-poró': 1.0,
    'Cenoura frita': 1.0,
    Gambei: 1.0,
    'Geleia de morango': 1.0,
    'Geleia de pimenta': 1.0,
    Doritos: 1.0,
};

const DEFAULT_CATALOG_OPTIONS = [
    // Complementos de peças (R$ 1,00)
    { type: 'piece_complement', name: 'Cream cheese', price: 1.0, sort_order: 1 },
    { type: 'piece_complement', name: 'Açúcar mascavo', price: 1.0, sort_order: 2 },
    { type: 'piece_complement', name: 'Alho-poró', price: 1.0, sort_order: 3 },
    { type: 'piece_complement', name: 'Cenoura frita', price: 1.0, sort_order: 4 },
    { type: 'piece_complement', name: 'Gambei', price: 1.0, sort_order: 5 },
    { type: 'piece_complement', name: 'Geleia de morango', price: 1.0, sort_order: 6 },
    { type: 'piece_complement', name: 'Geleia de pimenta', price: 1.0, sort_order: 7 },
    { type: 'piece_complement', name: 'Doritos', price: 1.0, sort_order: 8 },
    // Adicionais avulsos / Molhos
    { type: 'standalone_addon', name: 'Molho tarê', price: 3.0, sort_order: 1 },
    { type: 'standalone_addon', name: 'Molho shoyo', price: 3.0, sort_order: 2 },
    { type: 'standalone_addon', name: 'Gengibre', price: 4.0, sort_order: 3 },
    { type: 'standalone_addon', name: 'Wasabi', price: 4.0, sort_order: 4 },
    // Ingredientes do Yakisoba — Legumes
    { type: 'yakisoba_vegetable', name: 'Brócolis', price: 0.0, sort_order: 1 },
    { type: 'yakisoba_vegetable', name: 'Couve-flor', price: 0.0, sort_order: 2 },
    { type: 'yakisoba_vegetable', name: 'Repolho', price: 0.0, sort_order: 3 },
    { type: 'yakisoba_vegetable', name: 'Cenoura', price: 0.0, sort_order: 4 },
    // Ingredientes do Yakisoba — Proteínas
    { type: 'yakisoba_protein', name: 'Frango', price: 0.0, sort_order: 1 },
    { type: 'yakisoba_protein', name: 'Carne', price: 0.0, sort_order: 2 },
];

const DEFAULT_DORITOS_UNITS = [
    { category: 'Joy', name: 'Joy Doritos', price: 4.2 },
    { category: 'Hot Especial', name: 'Hot Salmão Doritos', price: 4.1 },
];

const DEFAULT_UNIT_OPTION_MAPPINGS = [
    { unitName: 'Joy Cream Cheese', optionName: 'Cream cheese' },
    { unitName: 'Joy Cream Cheese Flambado', optionName: 'Cream cheese' },
    { unitName: 'Joy Geleia de Morango', optionName: 'Geleia de morango' },
    { unitName: 'Hot Salmão Geleia de Morango', optionName: 'Geleia de morango' },
    { unitName: 'Joy Geleia de Pimenta', optionName: 'Geleia de pimenta' },
    { unitName: 'Hot Salmão Geleia de Pimenta', optionName: 'Geleia de pimenta' },
    { unitName: 'Joy Gambei', optionName: 'Gambei' },
    { unitName: 'Hot Salmão Gambei', optionName: 'Gambei' },
    { unitName: 'Joy Alho-Poró', optionName: 'Alho-poró' },
    { unitName: 'Hot Salmão Alho-Poró', optionName: 'Alho-poró' },
    { unitName: 'Joy Cenoura Frita', optionName: 'Cenoura frita' },
    { unitName: 'Hot Salmão Cenoura Frita', optionName: 'Cenoura frita' },
    { unitName: 'Joy Flambado com Açúcar Mascavo', optionName: 'Açúcar mascavo' },
    { unitName: 'Joy Doritos', optionName: 'Doritos' },
    { unitName: 'Hot Salmão Doritos', optionName: 'Doritos' },
];

const DEFAULT_COMBO_GROUPS_SPEC = [
    {
        menuItemName: 'Combo Shima Hot (30 peças)',
        groups: [
            {
                label: '10 Hot Gambei',
                piece_count: 10,
                group_mode: 'swap_free',
                default_option_name: 'Gambei',
                allow_remove: true,
                extra_unit_price: null,
                sort_order: 1,
            },
            {
                label: '10 Hot Alho-Poró',
                piece_count: 10,
                group_mode: 'swap_free',
                default_option_name: 'Alho-poró',
                allow_remove: true,
                extra_unit_price: null,
                sort_order: 2,
            },
            {
                label: '5 Hot Cenoura Frita',
                piece_count: 5,
                group_mode: 'swap_free',
                default_option_name: 'Cenoura frita',
                allow_remove: true,
                extra_unit_price: null,
                sort_order: 3,
            },
            {
                label: '5 Hot Geleia',
                piece_count: 5,
                group_mode: 'swap_free',
                default_option_name: 'Geleia de morango',
                allow_remove: true,
                extra_unit_price: null,
                sort_order: 4,
            },
        ],
    },
    {
        menuItemName: 'Combo Shima Mix (20 peças)',
        groups: [
            {
                label: '5 Joy Cream Cheese',
                piece_count: 5,
                group_mode: 'base_paid_topping',
                default_option_name: 'Cream cheese',
                allow_remove: true,
                extra_unit_price: 1.0,
                sort_order: 1,
            },
        ],
    },
    {
        menuItemName: 'Combo Shima Fresh (20 peças)',
        groups: [
            {
                label: '5 Joy Cream Cheese',
                piece_count: 5,
                group_mode: 'base_paid_topping',
                default_option_name: 'Cream cheese',
                allow_remove: true,
                extra_unit_price: 1.0,
                sort_order: 1,
            },
        ],
    },
    {
        menuItemName: 'Combo Shima Black (40 peças)',
        groups: [
            {
                label: '5 Joy Cream Cheese',
                piece_count: 5,
                group_mode: 'base_paid_topping',
                default_option_name: 'Cream cheese',
                allow_remove: true,
                extra_unit_price: 1.0,
                sort_order: 1,
            },
        ],
    },
    {
        menuItemName: 'Combo Shima Família (70 peças)',
        groups: [
            {
                label: '6 Joy Cream Cheese',
                piece_count: 6,
                group_mode: 'base_paid_topping',
                default_option_name: 'Cream cheese',
                allow_remove: true,
                extra_unit_price: 1.0,
                sort_order: 1,
            },
        ],
    },
];

const ALLOWED_ADDON_NAMES = Object.keys(ADDON_CATALOG);

function normalizeAddonKey(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

const STATIC_ADDON_LOOKUP = new Map(
    ALLOWED_ADDON_NAMES.map((name) => [
        normalizeAddonKey(name),
        {
            name,
            price: ADDON_CATALOG[name],
            type: ['Molho tarê', 'Molho shoyo', 'Gengibre', 'Wasabi'].includes(name)
                ? 'standalone_addon'
                : 'piece_complement',
        },
    ])
);

// Cache em memória atualizado pelo CatalogOptionServices para permitir adicionais dinâmicos criados pelo Admin
let dynamicAddonLookup = new Map();

function setDynamicAddonCatalog(options = []) {
    const nextMap = new Map();
    if (Array.isArray(options)) {
        for (const opt of options) {
            if (!opt || !opt.name) continue;
            if (opt.type !== 'piece_complement' && opt.type !== 'standalone_addon') continue;
            const key = normalizeAddonKey(opt.name);
            if (!key) continue;
            nextMap.set(key, {
                id: opt.id ? Number(opt.id) : null,
                name: opt.name,
                price: Number(opt.price || 0),
                type: opt.type,
                is_active: opt.is_active !== false,
            });
        }
    }
    dynamicAddonLookup = nextMap;
}

function clearDynamicAddonCatalog() {
    dynamicAddonLookup = new Map();
}

// Resolve um nome de adicional para o registro canônico com preço oficial do servidor
function resolveCanonicalAddon(rawName) {
    if (typeof rawName !== 'string') return null;
    const key = normalizeAddonKey(rawName);
    if (!key) return null;
    if (dynamicAddonLookup.has(key)) {
        return dynamicAddonLookup.get(key);
    }
    return STATIC_ADDON_LOOKUP.get(key) || null;
}

// Infere o complemento vinculado a uma peça unitária pelo nome (ex.: "Hot Salmão Doritos" -> "Doritos")
function inferUnitComplementOptionName(unitName, pieceComplementNames = null) {
    const normUnit = normalizeAddonKey(unitName);
    if (!normUnit) return null;

    for (const mapping of DEFAULT_UNIT_OPTION_MAPPINGS) {
        if (normalizeAddonKey(mapping.unitName) === normUnit) {
            return mapping.optionName;
        }
    }

    const candidates = Array.isArray(pieceComplementNames) && pieceComplementNames.length > 0
        ? pieceComplementNames
        : DEFAULT_CATALOG_OPTIONS
            .filter((item) => item.type === 'piece_complement')
            .map((item) => item.name);

    // Ordena do maior nome para o menor para evitar match parcial incorreto (ex.: "geleia de morango" antes de "geleia")
    const normUnitSpaced = normUnit.replace(/-/g, ' ').replace(/\s+/g, ' ');
    const sorted = [...candidates].sort((a, b) => String(b).length - String(a).length);
    for (const optName of sorted) {
        const normOpt = normalizeAddonKey(optName);
        const normOptSpaced = normOpt.replace(/-/g, ' ').replace(/\s+/g, ' ');
        if (normOptSpaced && normUnitSpaced.includes(normOptSpaced)) {
            return optName;
        }
    }

    return null;
}

module.exports = {
    CATALOG_OPTION_TYPES,
    ADDON_CATALOG,
    ALLOWED_ADDON_NAMES,
    DEFAULT_CATALOG_OPTIONS,
    DEFAULT_DORITOS_UNITS,
    DEFAULT_UNIT_OPTION_MAPPINGS,
    DEFAULT_COMBO_GROUPS_SPEC,
    normalizeAddonKey,
    setDynamicAddonCatalog,
    clearDynamicAddonCatalog,
    resolveCanonicalAddon,
    inferUnitComplementOptionName,
};
