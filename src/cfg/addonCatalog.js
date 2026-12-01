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
};

const ALLOWED_ADDON_NAMES = Object.keys(ADDON_CATALOG);

function normalizeAddonKey(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

const ADDON_LOOKUP = new Map(
    ALLOWED_ADDON_NAMES.map((name) => [normalizeAddonKey(name), { name, price: ADDON_CATALOG[name] }])
);

// Resolve um nome de adicional para o registro canônico com preço oficial do servidor
function resolveCanonicalAddon(rawName) {
    if (typeof rawName !== 'string') return null;
    const key = normalizeAddonKey(rawName);
    if (!key) return null;
    return ADDON_LOOKUP.get(key) || null;
}

module.exports = {
    ADDON_CATALOG,
    ALLOWED_ADDON_NAMES,
    resolveCanonicalAddon,
};
