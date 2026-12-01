const INITIAL_CITIES = [
    { name: 'Vitória', state: 'ES' },
    { name: 'Vila Velha', state: 'ES' },
];

const REGION_FEES = {
    'I - Centro': 10,
    'II - Santo Antônio': 6,
    'III - Jucutuquara': 8,
    'IV - Maruípe': 6,
    'V - Praia do Canto': 10,
    'VI - Goiabeiras': 10,
    'VII - São Pedro': 2,
    'VIII - Jardim Camburi': 14,
    'IX - Jardim da Penha': 10,
};

const RAW_VITORIA_CSV_ROWS = [
    ['CENTRO', 'I - Centro'],
    ['DO MOSCOSO', 'I - Centro'],
    ['FONTE GRANDE', 'I - Centro'],
    ['ILHA DO PRÍNCIPE', 'I - Centro'],
    ['PARQUE MOSCOSO', 'I - Centro'],
    ['PIEDADE', 'I - Centro'],
    ['SANTA CLARA', 'I - Centro'],
    ['VILA RUBIM', 'I - Centro'],
    ['ARIOVALDO FAVALESSA', 'II - Santo Antônio'],
    ['BELA VISTA', 'II - Santo Antônio'],
    ['CARATOÍRA', 'II - Santo Antônio'],
    ['DO CABRAL', 'II - Santo Antônio'],
    ['DO QUADRO', 'II - Santo Antônio'],
    ['ESTRELINHA', 'II - Santo Antônio'],
    ['GRANDE VITÓRIA', 'II - Santo Antônio'],
    ['INHANGUETÁ', 'II - Santo Antônio'],
    ['MÁRIO CYPRESTE', 'II - Santo Antônio'],
    ['SANTA TEREZA', 'II - Santo Antônio'],
    ['SANTO ANTÔNIO', 'II - Santo Antônio'],
    ['UNIVERSITÁRIO', 'II - Santo Antônio'],
    ['BENTO FERREIRA', 'III - Jucutuquara'],
    ['CONSOLAÇÃO', 'III - Jucutuquara'],
    ['CRUZAMENTO', 'III - Jucutuquara'],
    ['DE LOURDES', 'III - Jucutuquara'],
    ['FORTE SÃO JOÃO', 'III - Jucutuquara'],
    ['FRADINHOS', 'III - Jucutuquara'],
    ['GURIGICA', 'III - Jucutuquara'],
    ['HORTO', 'III - Jucutuquara'],
    ['ILHA DE SANTA MARIA', 'III - Jucutuquara'],
    ['JESUS DE NAZARETH', 'III - Jucutuquara'],
    ['JUCUTUQUARA', 'III - Jucutuquara'],
    ['MONTE BELO', 'III - Jucutuquara'],
    ['NAZARETH', 'III - Jucutuquara'],
    ['ROMÃO', 'III - Jucutuquara'],
    ['ANDORINHAS', 'IV - Maruípe'],
    ['BONFIM', 'IV - Maruípe'],
    ['DA PENHA', 'IV - Maruípe'],
    ['ITARARÉ', 'IV - Maruípe'],
    ['JOANA D´ARC', 'IV - Maruípe'],
    ['MARUÍPE', 'IV - Maruípe'],
    ['SANTA CECÍLIA', 'IV - Maruípe'],
    ['SANTA MARTHA', 'IV - Maruípe'],
    ['SANTOS DUMONT', 'IV - Maruípe'],
    ['SÃO BENEDITO', 'IV - Maruípe'],
    ['SÃO CRISTÓVÃO', 'IV - Maruípe'],
    ['TABUAZEIRO', 'IV - Maruípe'],
    ['BARRO VERMELHO', 'V - Praia do Canto'],
    ['ENSEADA DO SUÁ', 'V - Praia do Canto'],
    ['ILHA DO BOI', 'V - Praia do Canto'],
    ['ILHA DO FRADE', 'V - Praia do Canto'],
    ['PRAIA DO CANTO', 'V - Praia do Canto'],
    ['PRAIA DO SUÁ', 'V - Praia do Canto'],
    ['SANTA HELENA', 'V - Praia do Canto'],
    ['SANTA LÚCIA', 'V - Praia do Canto'],
    ['SANTA LUÍZA', 'V - Praia do Canto'],
    ['AEROPORTO', 'VI - Goiabeiras'],
    ['ANTÔNIO HONÓRIO', 'VI - Goiabeiras'],
    ['GOIABEIRAS', 'VI - Goiabeiras'],
    ['JABOUR', 'VI - Goiabeiras'],
    ['MARIA ORTIZ', 'VI - Goiabeiras'],
    ['SEGURANÇA DO LAR', 'VI - Goiabeiras'],
    ['SOLON BORGES', 'VI - Goiabeiras'],
    ['COMDUSA', 'VII - São Pedro'],
    ['CONQUISTA', 'VII - São Pedro'],
    ['ILHA DAS CAIEIRAS', 'VII - São Pedro'],
    ['NOVA PALESTINA', 'VII - São Pedro'],
    ['REDENÇÃO', 'VII - São Pedro'],
    ['RESISTÊNCIA', 'VII - São Pedro'],
    ['SANTO ANDRÉ', 'VII - São Pedro'],
    ['SANTOS REIS', 'VII - São Pedro'],
    ['SÃO JOSÉ', 'VII - São Pedro'],
    ['SÃO PEDRO', 'VII - São Pedro'],
    ['JARDIM CAMBURI', 'VIII - Jardim Camburi'],
    ['PARQUE INDUSTRIAL', 'VIII - Jardim Camburi'],
    ['BOA VISTA', 'IX - Jardim da Penha'],
    ['JARDIM DA PENHA', 'IX - Jardim da Penha'],
    ['MATA DA PRAIA', 'IX - Jardim da Penha'],
    ['MORADA DE CAMBURI', 'IX - Jardim da Penha'],
    ['PONTAL DE CAMBURI', 'IX - Jardim da Penha'],
    ['REPÚBLICA', 'IX - Jardim da Penha'],
];

const VITORIA_NEIGHBORHOODS = RAW_VITORIA_CSV_ROWS.map(([neighborhood, region]) => ({
    neighborhood,
    region,
    fee: REGION_FEES[region],
}));

/**
 * Normaliza nomes de bairros, cidades e regiões removendo acentos, apóstrofos e pontuação.
 * @param {string} value Texto original
 * @returns {string}
 */
function normalizeLocationName(value) {
    if (typeof value !== 'string') return '';
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/['´`’‘\-_/.,]/g, ' ')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Gera variações normalizadas de busca entre grafia do ViaCEP e grafia oficial da planilha.
 * @param {string} value Nome do bairro
 * @returns {string[]}
 */
function buildNeighborhoodLookupCandidates(value) {
    const primary = normalizeLocationName(value);
    if (!primary) return [];

    const candidates = new Set([primary]);

    // Trata variações de "d'arc" / "d arc" / "darc"
    const spacedD = primary.replace(/\b(d)([a-z]{3,})\b/g, '$1 $2');
    const compactD = primary.replace(/\b([a-z]+)\s+d\s+([a-z]+)\b/g, '$1 d$2');
    candidates.add(spacedD);
    candidates.add(compactD);

    // Trata prefixos comuns omitidos ou adicionados pelo ViaCEP (ex.: "Moscoso" <-> "DO MOSCOSO", "Penha" <-> "DA PENHA")
    const baseList = Array.from(candidates);
    for (const item of baseList) {
        if (/^(do|da|de|dos|das)\s+/.test(item)) {
            candidates.add(item.replace(/^(do|da|de|dos|das)\s+/, ''));
        } else {
            candidates.add(`do ${item}`);
            candidates.add(`da ${item}`);
            candidates.add(`de ${item}`);
        }
    }

    return Array.from(candidates).filter(Boolean);
}

/**
 * Normaliza filtro de regional aceitando com ou sem numeração romana ("VII - São Pedro" ou "São Pedro").
 * @param {string} value Regional informada
 * @returns {string}
 */
function normalizeRegionFilter(value) {
    const normalized = normalizeLocationName(value);
    if (!normalized) return '';
    return normalized.replace(/^[ivxlcdm]+\s+/, '').trim();
}

module.exports = {
    INITIAL_CITIES,
    REGION_FEES,
    VITORIA_NEIGHBORHOODS,
    normalizeLocationName,
    buildNeighborhoodLookupCandidates,
    normalizeRegionFilter,
};
