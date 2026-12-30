"use strict"

const http = require('node:http')
const crypto = require('node:crypto')

const ALLOWED_CORS_ORIGINS = new Set([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5500',
    'http://127.0.0.1:5500',
])
const ALLOWED_HEADERS = new Set(['content-type', 'authorization'])
const EXPOSED_HEADERS = [
    'Authorization',
    'RateLimit-Limit',
    'RateLimit-Remaining',
    'RateLimit-Reset',
    'RateLimit-Policy',
    'X-Total-Count',
].join(', ')
const MAX_BODY_BYTES = 16 * 1024
const JWT_SECRET = 'segredo_teste_frontend_shima_32_caracteres_ok'
const REFRESH_COOKIE_NAME = 'shima_refresh_token'
const ACCESS_COOKIE_NAME = 'shima_access_token'
const RASTER_IMG_REGEX = /\.(jpe?g|png|webp|avif)$/i
const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const MENU_PADRAO = [
    {
        id: 1,
        name: 'Combo Salmão Individual',
        category: 'Combos Individuais',
        quantity: 12,
        stock: 50,
        price: 49.9,
        ingredients: '4 Sashimi Salmão, 4 Uramaki Filadélfia, 4 Hot Filadélfia',
        images: [],
    },
    {
        id: 2,
        name: 'Yakisoba Clássico',
        category: 'Yakisoba',
        quantity: 1,
        stock: 50,
        price: 38.0,
        ingredients: 'Macarrão oriental, carne, frango e legumes',
        images: [],
    },
    {
        id: 3,
        name: 'Temaki Salmão Completo',
        category: 'Temaki',
        quantity: 1,
        stock: 50,
        price: 29.5,
        ingredients: 'Salmão fresco com cream cheese e cebolinha',
        images: [],
    },
    {
        id: 4,
        name: 'Bolinhas de Salmão (10 unidades)',
        category: 'Entradas',
        quantity: 10,
        stock: 50,
        price: 33.0,
        ingredients: 'Salmão, cream cheese, cebolinha e empanamento crocante frito',
        images: [],
    },
    {
        id: 5,
        name: 'Coca-Cola Lata (350ml)',
        category: 'Bebidas',
        quantity: 1,
        stock: 50,
        price: 7.0,
        ingredients: 'Refrigerante sabor cola (lata 350ml)',
        images: [],
    },
    {
        id: 6,
        name: 'Água sem Gás',
        category: 'Bebidas',
        quantity: 1,
        stock: 50,
        price: 3.0,
        ingredients: 'Água mineral natural sem gás',
        images: [],
    },
]

const CEP_MOCK_CATALOG = {
    '29055200': {
        CEP: '29055200',
        cep: '29055-200',
        rua: 'Rua Aleixo Netto',
        bairro: 'Praia do Canto',
        cidade: 'Vitória',
        estado: 'ES',
        complemento: null,
    },
    '29045900': {
        CEP: '29045900',
        cep: '29045-900',
        rua: 'Av. Maruípe',
        bairro: 'Maruípe',
        cidade: 'Vitória',
        estado: 'ES',
        complemento: null,
    },
    '29010000': {
        CEP: '29010000',
        cep: '29010-000',
        rua: 'Rua Teste',
        bairro: 'Centro',
        cidade: 'Vitória',
        estado: 'ES',
        complemento: null,
    },
    '29010010': {
        CEP: '29010010',
        cep: '29010-010',
        rua: 'Rua Secundária',
        bairro: 'Praia do Canto',
        cidade: 'Vitória',
        estado: 'ES',
        complemento: null,
    },
}

const BRT_MOCK_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
})

function toBrtDateStr(val) {
    const dt = val instanceof Date ? val : new Date(val || Date.now())
    if (Number.isNaN(dt.getTime())) return BRT_MOCK_FORMATTER.format(new Date())
    return BRT_MOCK_FORMATTER.format(dt)
}

function addDaysMock(dateStr, delta) {
    const [y, m, d] = dateStr.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10)
}

function roundMoneyMock(val) {
    const num = Number(val || 0)
    return Number.isFinite(num) ? Number(num.toFixed(2)) : 0
}

const INNODB_STOPWORDS_MOCK = new Set([
    'a', 'about', 'an', 'are', 'as', 'at', 'be', 'by', 'com', 'de', 'en',
    'for', 'from', 'how', 'i', 'in', 'is', 'it', 'la', 'of', 'on', 'or',
    'that', 'the', 'this', 'to', 'und', 'was', 'what', 'when', 'where',
    'who', 'will', 'with', 'www',
])

function normalizarSemAcentoMock(texto) {
    return String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
}

function extrairIdBuscaMock(termo) {
    if (typeof termo !== 'string') return null
    const m = /^#?\s*(\d+)$/.exec(termo.trim())
    if (!m) return null
    const num = Number(m[1])
    return Number.isInteger(num) && num >= 1 && num <= 2147483647 ? num : null
}

function extrairTokensFullTextMock(termo) {
    if (typeof termo !== 'string') return []
    const limpo = normalizarSemAcentoMock(termo).replace(/[^0-9a-z_]+/g, ' ').trim()
    if (!limpo) return []
    const tokens = []
    const vistos = new Set()
    for (const parte of limpo.split(/\s+/)) {
        if (parte.length < 3 || !/[0-9a-z]/.test(parte)) continue
        if (vistos.has(parte)) continue
        vistos.add(parte)
        tokens.push(parte)
        if (tokens.length >= 10) break
    }
    if (tokens.length === 0) return []
    const semStopwords = tokens.filter((t) => !INNODB_STOPWORDS_MOCK.has(t))
    return semStopwords.length > 0 ? semStopwords : tokens
}

function textoCasaFullTextMock(textoAlvo, tokens) {
    if (!tokens || tokens.length === 0) return false
    const palavras = normalizarSemAcentoMock(textoAlvo)
        .replace(/[^0-9a-z_]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
    return tokens.every((tk) => palavras.some((palavra) => palavra.startsWith(tk)))
}

function resolveMockDeliveryFee({ cidade, bairro } = {}) {
    const cityNorm = String(cidade || '').trim().toLowerCase()
    const neighNorm = String(bairro || '').trim().toLowerCase()
    if (cityNorm === 'vitória' || cityNorm === 'vitoria') {
        if (neighNorm === 'centro' || neighNorm === 'praia do canto') {
            return { covered: true, to_be_arranged: false, fee: 10, region: 'Vitória', message: null }
        }
        if (neighNorm === 'maruípe' || neighNorm === 'maruipe') {
            return { covered: true, to_be_arranged: false, fee: 6, region: 'Maruípe', message: null }
        }
    }
    return {
        covered: false,
        to_be_arranged: true,
        fee: null,
        region: null,
        message: 'Taxa de entrega a combinar para esta localidade.',
    }
}

const UNITS_PADRAO = [
    { id: 1, name: 'Niguiri Salmão', category: 'Sushi', price: 7.5 },
    { id: 2, name: 'Hot Filadélfia', category: 'Hot', price: 5.0 },
]

function ehUnidadeHot(unit) {
    if (!unit || typeof unit !== 'object') return false
    const categoria = String(unit.category || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    const nome = String(unit.name || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    return /\bhot(s)?\b/i.test(categoria) || /\bhot(s)?\b/i.test(nome)
}

function enriquecerUnidade(unit) {
    return {
        ...unit,
        quantity_step: ehUnidadeHot(unit) ? 5 : 1,
    }
}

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
}

const DEFAULT_MOCK_CATALOG_OPTIONS = [
    { id: 1, type: 'piece_complement', name: 'Cream cheese', price: 1.0, is_active: true, sort_order: 1 },
    { id: 2, type: 'piece_complement', name: 'Açúcar mascavo', price: 1.0, is_active: true, sort_order: 2 },
    { id: 3, type: 'piece_complement', name: 'Alho-poró', price: 1.0, is_active: true, sort_order: 3 },
    { id: 4, type: 'piece_complement', name: 'Cenoura frita', price: 1.0, is_active: true, sort_order: 4 },
    { id: 5, type: 'piece_complement', name: 'Gambei', price: 1.0, is_active: true, sort_order: 5 },
    { id: 6, type: 'piece_complement', name: 'Geleia de morango', price: 1.0, is_active: true, sort_order: 6 },
    { id: 7, type: 'piece_complement', name: 'Geleia de pimenta', price: 1.0, is_active: true, sort_order: 7 },
    { id: 8, type: 'piece_complement', name: 'Doritos', price: 1.0, is_active: true, sort_order: 8 },
    { id: 9, type: 'standalone_addon', name: 'Molho tarê', price: 3.0, is_active: true, sort_order: 1 },
    { id: 10, type: 'standalone_addon', name: 'Molho shoyo', price: 3.0, is_active: true, sort_order: 2 },
    { id: 11, type: 'standalone_addon', name: 'Gengibre', price: 4.0, is_active: true, sort_order: 3 },
    { id: 12, type: 'standalone_addon', name: 'Wasabi', price: 4.0, is_active: true, sort_order: 4 },
    { id: 13, type: 'yakisoba_vegetable', name: 'Brócolis', price: 0.0, is_active: true, sort_order: 1 },
    { id: 14, type: 'yakisoba_vegetable', name: 'Couve-flor', price: 0.0, is_active: true, sort_order: 2 },
    { id: 15, type: 'yakisoba_vegetable', name: 'Repolho', price: 0.0, is_active: true, sort_order: 3 },
    { id: 16, type: 'yakisoba_vegetable', name: 'Cenoura', price: 0.0, is_active: true, sort_order: 4 },
    { id: 17, type: 'yakisoba_protein', name: 'Frango', price: 0.0, is_active: true, sort_order: 1 },
    { id: 18, type: 'yakisoba_protein', name: 'Carne', price: 0.0, is_active: true, sort_order: 2 },
    { id: 19, type: 'big_hot_jelly', name: 'Geleia de morango', price: 0.0, is_active: true, sort_order: 1 },
    { id: 20, type: 'big_hot_jelly', name: 'Geleia de pimenta', price: 0.0, is_active: true, sort_order: 2 },
    { id: 21, type: 'big_hot_jelly', name: 'Geleia de menta com hortelã', price: 0.0, is_active: true, sort_order: 3 },
]

function ehBigHotMock(menu) {
    if (!menu) return false
    const norm = normalizarSemAcentoMock(menu.name || '').replace(/-/g, ' ')
    return /\bbig\s+hot\b/.test(norm)
}

function ehSemGeleiaMock(valor) {
    const norm = normalizarSemAcentoMock(valor || '')
    return norm === 'sem geleia' || norm === 'none' || norm === '__none__' || norm === '__remove__'
}

function inferMockUnitOptionName(unitName, options) {
    const normUnit = normalizarSemAcentoMock(unitName).replace(/-/g, ' ').replace(/\s+/g, ' ').trim()
    if (!normUnit) return null
    const comps = (options || [])
        .filter((o) => o.type === 'piece_complement')
        .sort((a, b) => String(b.name).length - String(a.name).length)
    for (const opt of comps) {
        const normOpt = normalizarSemAcentoMock(opt.name).replace(/-/g, ' ').replace(/\s+/g, ' ').trim()
        if (normOpt && normUnit.includes(normOpt)) return opt
    }
    return null
}

function cleanDigits(val) {
    return String(val || '').replace(/\D/g, '')
}

function normalizePhone(val) {
    let digits = cleanDigits(val)
    if ((digits.length === 13 || digits.length === 14) && digits.startsWith('550')) {
        digits = digits.slice(3)
    } else if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        digits = digits.slice(2)
    }
    if (digits.length > 10 && digits.startsWith('0')) {
        digits = digits.replace(/^0+/, '')
    }
    return digits
}

function isValidCpf(cpf) {
    if (typeof cpf !== 'string' || !/^\d{11}$/.test(cpf)) return false
    if (/^(\d)\1{10}$/.test(cpf)) return false
    const digits = cpf.split('').map(Number)
    let sum1 = 0
    for (let i = 0; i < 9; i++) sum1 += digits[i] * (10 - i)
    let d1 = (sum1 * 10) % 11
    if (d1 === 10) d1 = 0
    if (d1 !== digits[9]) return false
    let sum2 = 0
    for (let i = 0; i < 10; i++) sum2 += digits[i] * (11 - i)
    let d2 = (sum2 * 10) % 11
    if (d2 === 10) d2 = 0
    return d2 === digits[10]
}

function isValidPhone(digits) {
    if (!/^\d{10,11}$/.test(digits)) return false
    const ddd = Number(digits.slice(0, 2))
    return ddd >= 11 && ddd <= 99
}

function hashRefreshToken(rawToken) {
    return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex')
}

function parseCookieHeader(header) {
    const out = {}
    if (typeof header !== 'string' || !header.trim()) return out
    for (const part of header.split(';')) {
        const idx = part.indexOf('=')
        if (idx <= 0) continue
        const name = part.slice(0, idx).trim()
        const val = part.slice(idx + 1).trim()
        if (name) out[name] = val
    }
    return out
}

function signJwt(payload, expiresInSeconds = 900) {
    const now = Math.floor(Date.now() / 1000)
    const claims = payload && payload.user ? payload : { user: payload }
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
    const body = Buffer.from(
        JSON.stringify({ ...claims, iss: 'shima-api', iat: now, exp: now + expiresInSeconds })
    ).toString('base64url')
    const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url')
    return `${header}.${body}.${sig}`
}

function verifyJwt(token) {
    if (!token || typeof token !== 'string') return null
    const raw = token.startsWith('Bearer ') ? token.slice(7) : token
    const parts = raw.split('.')
    if (parts.length !== 3) return null
    const expectedSig = crypto
        .createHmac('sha256', JWT_SECRET)
        .update(`${parts[0]}.${parts[1]}`)
        .digest('base64url')
    if (parts[2] !== expectedSig) return null
    try {
        const decoded = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
        if (decoded.iss !== 'shima-api') return null
        if (typeof decoded.exp === 'number' && Date.now() >= decoded.exp * 1000) return null
        return decoded
    } catch (_err) {
        return null
    }
}

async function createMockBackendServer(initialOptions = {}) {
    const state = {
        users: [],
        nextId: 1,
        requests: [],
        refreshTokens: [],
        menuItems: Array.isArray(initialOptions.menuItems)
            ? initialOptions.menuItems
            : MENU_PADRAO.map((item) => ({ ...item, images: [...(item.images || [])] })),
        units: Array.isArray(initialOptions.units)
            ? initialOptions.units.map((unit) => ({ is_active: true, ...unit }))
            : UNITS_PADRAO.map((unit) => ({ is_active: true, ...unit })),
        menuItemUnits: Array.isArray(initialOptions.menuItemUnits)
            ? initialOptions.menuItemUnits.map((l) => ({ ...l }))
            : [],
        couriers: Array.isArray(initialOptions.couriers)
            ? initialOptions.couriers.map((c) => ({ ...c }))
            : [],
        nextCourierId: 1,
        catalogOptions: Array.isArray(initialOptions.catalogOptions)
            ? initialOptions.catalogOptions.map((o) => ({ ...o }))
            : DEFAULT_MOCK_CATALOG_OPTIONS.map((o) => ({ ...o })),
        nextCatalogOptionId: 50,
        nextComplementGroupId: 50,
        menuImages: Array.isArray(initialOptions.menuImages) ? [...initialOptions.menuImages] : [],
        addresses: Array.isArray(initialOptions.addresses) ? [...initialOptions.addresses] : [],
        orders: [],
        sentOrders: [],
        sentWhatsApp: [],
        sentDispatches: [],
        sentTexts: [],
        sseClients: new Set(),
        sseSeq: 0,
        otpCooldowns: new Map(),
        lastOtpByPhone: {},
        deviceProfiles: [],
        errorReports: [],
        errorReportsEnabled:
            initialOptions.errorReportsEnabled !== undefined
                ? Boolean(initialOptions.errorReportsEnabled)
                : true,
        storeOpen: initialOptions.storeOpen !== undefined ? Boolean(initialOptions.storeOpen) : true,
        storeClosedMessage: initialOptions.storeClosedMessage || null,
        highlightsConfig: { mode: '30d', start_date: null, end_date: null, limit: 8 },
        autoScheduleEnabled: initialOptions.autoScheduleEnabled !== undefined ? Boolean(initialOptions.autoScheduleEnabled) : true,
        businessHours: initialOptions.businessHours || {
            '0': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
            '1': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
            '2': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
            '3': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
            '4': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
            '5': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
            '6': { enabled: true, shifts: [{ open: '18:30', close: '22:30' }] },
        },
        botReady: initialOptions.botReady !== undefined ? Boolean(initialOptions.botReady) : true,
        printerOnline: initialOptions.printerOnline !== undefined ? Boolean(initialOptions.printerOnline) : true,
        printerMode: initialOptions.printerMode || 'mock',
        printerConfig: {
            default_delivery_minutes: 50,
            printer_paper_size_mm: '80',
            printer_columns: 48,
        },
        sentPrints: [],
        dispatchLocks: new Set(),
        tableCount: initialOptions.tableCount ?? 10,
        tableTokens: initialOptions.tableTokens || {},
        cashRegisters: initialOptions.cashRegisters || [],
        cashMovements: initialOptions.cashMovements || [],
        nextCashRegisterId: 1,
        nextCashMovementId: 1,
        nextOrderId: 1,
        nextMenuId: 100,
        nextUnitId: 100,
        nextImageId: 1,
        nextAddressId: 1,
        nextDeviceProfileId: 1,
        nextErrorReportId: 1,
        forceRateLimitRemaining: initialOptions.forceRateLimitRemaining ?? null,
        rateLimitResetSeconds: initialOptions.rateLimitResetSeconds ?? 120,
        failNextLoginAfterRegister: Boolean(initialOptions.failNextLoginAfterRegister),
        responseDelayMs: initialOptions.responseDelayMs ?? 0,
        nowOverride: null,
        nowProvider: typeof initialOptions.nowProvider === 'function' ? initialOptions.nowProvider : null,
        menuDelayFn: typeof initialOptions.menuDelayFn === 'function' ? initialOptions.menuDelayFn : null,
        loginJwtExpiresInSeconds: initialOptions.loginJwtExpiresInSeconds ?? 900,
    }

    function sendJson(res, status, payload, extraHeaders = {}) {
        res.writeHead(status, {
            'Content-Type': 'application/json; charset=utf-8',
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'SAMEORIGIN',
            'Referrer-Policy': 'no-referrer',
            'Cross-Origin-Resource-Policy': 'cross-origin',
            'RateLimit-Limit': '15',
            'RateLimit-Remaining': '14',
            'RateLimit-Reset': String(state.rateLimitResetSeconds),
            ...extraHeaders,
        })
        res.end(JSON.stringify(payload))
    }

    function issueRefreshCookie(userId, rememberMe) {
        const rawRefresh = crypto.randomBytes(48).toString('base64url')
        const maxAgeSeconds = rememberMe ? 30 * 24 * 60 * 60 : 7 * 24 * 60 * 60
        state.refreshTokens.push({
            tokenHash: hashRefreshToken(rawRefresh),
            userId,
            rememberMe: Boolean(rememberMe),
            expiresAt: Date.now() + maxAgeSeconds * 1000,
            revokedAt: null,
        })
        return `${REFRESH_COOKIE_NAME}=${rawRefresh}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`
    }

    function issueAccessCookie(jwtToken, maxAgeSeconds = 900) {
        return `${ACCESS_COOKIE_NAME}=${jwtToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`
    }

    function clearAccessCookieHeader() {
        return `${ACCESS_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    }

    function clearAuthCookieHeaders() {
        return [clearAccessCookieHeader(), clearRefreshCookieHeader()]
    }

    function isValidMockImageUrl(url) {
        if (typeof url !== 'string' || !url.trim()) return false
        const clean = url.trim()
        if (/[\s<>"'`\\]/.test(clean) || clean.includes('..') || /%2e%2e|%5c/i.test(clean)) return false
        if (clean.startsWith('/') && !clean.startsWith('//')) {
            const pathOnly = clean.split(/[?#]/)[0]
            return RASTER_IMG_REGEX.test(pathOnly)
        }
        try {
            const parsed = new URL(clean)
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
            return RASTER_IMG_REGEX.test(parsed.pathname)
        } catch (_err) {
            return false
        }
    }

    function clearRefreshCookieHeader() {
        return `${REFRESH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    }

    function validarPagamentosMock(payments, totalAmount) {
        if (!Array.isArray(payments) || payments.length === 0 || payments.length > 20) {
            return { error: 'Lista de pagamentos dividida inválida' }
        }
        const totalAmt = Number(Number(totalAmount || 0).toFixed(2))
        let nonCashTotal = 0
        let cashTotal = 0
        const parsed = []
        for (const p of payments) {
            const val = Number(Number(p && p.amount !== undefined ? p.amount : 0).toFixed(2))
            if (!Number.isFinite(val) || val <= 0 || val > 100000) {
                return { error: 'Valor do pagamento inválido' }
            }
            const mtd = String((p && (p.payment_method || p.method)) || 'Dinheiro').trim() || 'Dinheiro'
            const isCash = mtd.toLowerCase() === 'dinheiro'
            if (isCash) cashTotal = Number((cashTotal + val).toFixed(2))
            else nonCashTotal = Number((nonCashTotal + val).toFixed(2))
            parsed.push({ payment_method: mtd, amount: val, isCash })
        }
        const grandTotal = Number((nonCashTotal + cashTotal).toFixed(2))
        if (grandTotal + 0.01 < totalAmt) {
            return { error: 'A soma dos pagamentos informados é inferior ao valor total do pedido.' }
        }
        if (nonCashTotal - 0.01 > totalAmt || (cashTotal === 0 && grandTotal - 0.01 > totalAmt)) {
            return { error: 'A soma dos pagamentos eletrônicos excede o valor total do pedido.' }
        }
        let remainingCashCap = Math.max(0, Number((totalAmt - nonCashTotal).toFixed(2)))
        const normalized = []
        for (const item of parsed) {
            if (!item.isCash) {
                normalized.push({ payment_method: item.payment_method, amount: item.amount })
                continue
            }
            const netCash = Number(Math.min(item.amount, remainingCashCap).toFixed(2))
            if (netCash <= 0) continue
            remainingCashCap = Number((remainingCashCap - netCash).toFixed(2))
            normalized.push({ payment_method: item.payment_method, amount: netCash })
        }
        return { normalized }
    }

    function registrarPagamentosCaixaMock(openReg, orderId, totalAmount, fallbackMethod, payments, createdByName) {
        if (!openReg) return
        const totalAmt = Number(Number(totalAmount || 0).toFixed(2))
        if (totalAmt <= 0) return
        const jaExiste = state.cashMovements.some(
            (m) => Number(m.cash_register_id) === Number(openReg.id) && Number(m.order_id) === Number(orderId) && m.type === 'order_payment' && !m.is_reversed
        )
        if (jaExiste) return
        const lista =
            Array.isArray(payments) && payments.length > 0
                ? validarPagamentosMock(payments, totalAmt).normalized || [{ payment_method: fallbackMethod, amount: totalAmt }]
                : [{ payment_method: fallbackMethod || 'Pix', amount: totalAmt }]
        for (const p of lista) {
            if (!p || Number(p.amount) <= 0) continue
            state.cashMovements.push({
                id: state.nextCashMovementId++,
                cash_register_id: openReg.id,
                order_id: orderId,
                type: 'order_payment',
                direction: 'in',
                amount: Number(Number(p.amount).toFixed(2)),
                payment_method: p.payment_method || fallbackMethod || 'Pix',
                description: `Pedido #${orderId}`,
                is_reversed: false,
                created_by_name: createdByName || 'Admin',
                createdAt: new Date().toISOString(),
            })
        }
    }

    const server = http.createServer((req, res) => {
        const origin = req.headers.origin
        if (origin) {
            const normalizedOrigin = origin.trim().replace(/\/+$/, '')
            if (!ALLOWED_CORS_ORIGINS.has(normalizedOrigin)) {
                sendJson(res, 403, { msg: 'Origem não permitida pela política de CORS.', status: 403 })
                return
            }
            res.setHeader('Access-Control-Allow-Origin', normalizedOrigin)
            res.setHeader('Access-Control-Allow-Credentials', 'true')
            res.setHeader('Access-Control-Expose-Headers', EXPOSED_HEADERS)
        }

        if (req.method === 'OPTIONS') {
            const reqHeadersRaw = String(req.headers['access-control-request-headers'] || '')
            const reqHeaders = reqHeadersRaw.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
            const invalidHeader = reqHeaders.find((h) => !ALLOWED_HEADERS.has(h))
            if (invalidHeader) {
                sendJson(res, 403, { msg: `Header não permitido pelo CORS: ${invalidHeader}`, status: 403 })
                return
            }
            res.writeHead(204, {
                'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type, Authorization',
                'Access-Control-Max-Age': '600',
            })
            res.end()
            return
        }

        const cleanPathEarly = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/'
        const isImageUploadReq =
            req.method === 'POST' &&
            (/^\/menu\/\d+\/images\/upload$/.test(cleanPathEarly) ||
                /^\/(?:units|menu\/pecas)\/\d+\/image\/upload$/.test(cleanPathEarly))
        const maxAllowedBytes = isImageUploadReq ? 5 * 1024 * 1024 : MAX_BODY_BYTES

        const chunks = []
        let totalBytes = 0
        let tooLarge = false

        req.on('data', (chunk) => {
            totalBytes += chunk.length
            if (totalBytes > maxAllowedBytes) {
                tooLarge = true
            } else {
                chunks.push(chunk)
            }
        })

        req.on('end', async () => {
            if (state.responseDelayMs > 0) {
                await new Promise((resolve) => setTimeout(resolve, state.responseDelayMs))
            }

            if (tooLarge) {
                sendJson(res, 413, { msg: 'Corpo da requisição excede o limite permitido (16kb).', status: 413 })
                return
            }

            const rawBuffer = Buffer.concat(chunks)
            const rawText = isImageUploadReq ? '' : rawBuffer.toString('utf8')
            let body = {}
            if (rawText) {
                try {
                    body = JSON.parse(rawText)
                } catch (_err) {
                    sendJson(res, 400, { msg: 'JSON inválido no corpo da requisição', status: 400 })
                    return
                }
            }

            const cleanPath = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/'
            state.requests.push({
                method: req.method,
                path: cleanPath,
                url: req.url || '/',
                headers: { ...req.headers },
                body,
            })

            if (state.forceRateLimitRemaining !== null) {
                if (state.forceRateLimitRemaining <= 0) {
                    sendJson(
                        res,
                        429,
                        { msg: 'Muitas tentativas de autenticação. Aguarde 15 minutos e tente novamente.', status: 429 },
                        { 'RateLimit-Remaining': '0', 'RateLimit-Reset': String(state.rateLimitResetSeconds) }
                    )
                    return
                }
                state.forceRateLimitRemaining -= 1
            }

            if (req.method === 'POST' && (cleanPath === '/register' || cleanPath === '/users')) {
                const { name, password, repeatPassword, cpf, phone, address } = body
                if (!name || !password || !repeatPassword || !cpf || !phone || !address || typeof address !== 'object') {
                    sendJson(res, 400, {
                        msg: 'Todos os campos obrigatórios (name, password, repeatPassword, cpf, address, phone) devem ser informados',
                        status: 400,
                    })
                    return
                }
                if (password !== repeatPassword) {
                    sendJson(res, 400, { msg: 'As senhas não coincidem', status: 400 })
                    return
                }
                if (typeof name !== 'string' || name.trim().length < 2 || !/[a-zA-ZÀ-ÿ]/.test(name)) {
                    sendJson(res, 400, { msg: 'Nome inválido: informe entre 2 e 120 caracteres com letras', status: 400 })
                    return
                }
                if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
                    sendJson(res, 400, { msg: 'A senha deve ter entre 8 e 72 bytes/caracteres', status: 400 })
                    return
                }
                const cleanCpf = cleanDigits(cpf)
                const cleanPhone = normalizePhone(phone)
                const cleanCep = cleanDigits(address.CEP ?? address.cep)
                if (!isValidCpf(cleanCpf)) {
                    sendJson(res, 400, { msg: 'CPF inválido', status: 400 })
                    return
                }
                if (!isValidPhone(cleanPhone)) {
                    sendJson(res, 400, { msg: 'Número de telefone inválido', status: 400 })
                    return
                }
                if (!/^\d{8}$/.test(cleanCep) || cleanCep === '00000000') {
                    sendJson(res, 400, { msg: 'CEP inválido: informe 8 dígitos válidos', status: 400 })
                    return
                }
                if (!address.estado || !address.rua || !address.numero_casa || !address.bairro || !address.cidade) {
                    sendJson(res, 400, {
                        msg: 'Todos os campos obrigatórios do endereço (CEP, estado, rua, numero_casa, bairro, cidade) devem ser informados',
                        status: 400,
                    })
                    return
                }
                const existingByCpf = state.users.find((u) => u.cpf && u.cpf === cleanCpf)
                const existingByPhone = state.users.find((u) => u.phone === cleanPhone)
                if (existingByPhone && existingByPhone.password !== null && existingByPhone.password !== undefined) {
                    sendJson(res, 400, { msg: 'Telefone já cadastrado', status: 400 })
                    return
                }
                if (existingByCpf && (!existingByPhone || existingByCpf.id !== existingByPhone.id)) {
                    sendJson(res, 400, { msg: 'CPF já cadastrado', status: 400 })
                    return
                }

                if (existingByPhone && (existingByPhone.password === null || existingByPhone.password === undefined)) {
                    const existAddr = state.addresses.find(
                        (a) =>
                            a.customer_id === existingByPhone.id &&
                            String(a.CEP || '') === cleanCep &&
                            String(a.numero_casa || '').trim().toLowerCase() === String(address.numero_casa || '').trim().toLowerCase() &&
                            String(a.rua || '').trim().toLowerCase() === String(address.rua || '').trim().toLowerCase() &&
                            String(a.cidade || '').trim().toLowerCase() === String(address.cidade || '').trim().toLowerCase()
                    )
                    let novoEndereco = existAddr
                    if (!novoEndereco) {
                        novoEndereco = {
                            id: state.nextAddressId++,
                            customer_id: existingByPhone.id,
                            name: address.name || 'Principal',
                            CEP: cleanCep,
                            estado: String(address.estado || '').trim().toUpperCase(),
                            rua: String(address.rua || '').trim(),
                            numero_casa: String(address.numero_casa || '').trim(),
                            bairro: String(address.bairro || '').trim(),
                            cidade: String(address.cidade || '').trim(),
                            referencia: address.referencia ?? null,
                        }
                        state.addresses.push(novoEndereco)
                    }
                    existingByPhone.name = String(name).trim()
                    existingByPhone.password = password
                    existingByPhone.cpf = cleanCpf
                    existingByPhone.address = `${novoEndereco.rua}, ${novoEndereco.numero_casa} - ${novoEndereco.bairro}, ${novoEndereco.cidade}/${novoEndereco.estado}`
                    existingByPhone.addresses = state.addresses.filter((a) => a.customer_id === existingByPhone.id)
                    const { password: _pwUp, reset_code_hash: _rc, reset_expires_at: _re, reset_attempts: _ra, reset_requested_at: _rr, ...publicUpgraded } = existingByPhone
                    sendJson(res, 201, { msg: 'Usuário criado com sucesso', user: publicUpgraded, upgraded: true })
                    return
                }

                const novoUserId = state.nextId++
                const novoEndereco = {
                    id: state.nextAddressId++,
                    customer_id: novoUserId,
                    name: address.name || 'Principal',
                    CEP: cleanCep,
                    estado: String(address.estado || '').trim().toUpperCase(),
                    rua: String(address.rua || '').trim(),
                    numero_casa: String(address.numero_casa || '').trim(),
                    bairro: String(address.bairro || '').trim(),
                    cidade: String(address.cidade || '').trim(),
                    referencia: address.referencia ?? null,
                }
                state.addresses.push(novoEndereco)

                const newUser = {
                    id: novoUserId,
                    name: String(name).trim(),
                    password,
                    cpf: cleanCpf,
                    phone: cleanPhone,
                    address: `${novoEndereco.rua}, ${novoEndereco.numero_casa} - ${novoEndereco.bairro}, ${novoEndereco.cidade}/${novoEndereco.estado}`,
                    role: 'user',
                    addresses: [novoEndereco],
                }
                state.users.push(newUser)

                const { password: _pw, ...publicUser } = newUser
                sendJson(res, 201, { msg: 'Usuário criado com sucesso', user: publicUser })
                return
            }

            if (req.method === 'POST' && cleanPath === '/login') {
                if (state.failNextLoginAfterRegister) {
                    state.failNextLoginAfterRegister = false
                    sendJson(res, 503, { msg: 'Serviço temporariamente indisponível', status: 503 })
                    return
                }
                const { cpf, phone, password, rememberMe } = body
                if ((cpf && phone) || (!cpf && !phone) || !password) {
                    sendJson(res, 400, { msg: 'CPF ou telefone e senha são obrigatórios', status: 400 })
                    return
                }
                if (rememberMe !== undefined && typeof rememberMe !== 'boolean') {
                    sendJson(res, 400, { msg: 'Formato de credenciais inválido', status: 400 })
                    return
                }

                let found = null
                if (cpf) {
                    const cleanCpf = cleanDigits(cpf)
                    if (!isValidCpf(cleanCpf)) {
                        sendJson(res, 400, { msg: 'CPF inválido', status: 400 })
                        return
                    }
                    found = state.users.find((u) => u.cpf === cleanCpf)
                } else {
                    const cleanPhone = normalizePhone(phone)
                    if (!isValidPhone(cleanPhone)) {
                        sendJson(res, 400, { msg: 'Número de telefone inválido', status: 400 })
                        return
                    }
                    found = state.users.find((u) => u.phone === cleanPhone)
                }

                const errMsg = phone ? 'Telefone ou senha inválidos' : 'CPF ou senha inválidos'
                if (!found || found.password !== password) {
                    sendJson(res, 401, { msg: errMsg, status: 401 })
                    return
                }

                const token = signJwt(
                    { id: found.id, cpf: found.cpf, role: found.role },
                    state.loginJwtExpiresInSeconds
                )
                const accessCookie = issueAccessCookie(token, state.loginJwtExpiresInSeconds)
                const refreshCookie = issueRefreshCookie(found.id, Boolean(rememberMe))
                sendJson(
                    res,
                    200,
                    {
                        msg: 'Tudo correto, Logando',
                        token,
                        user: {
                            id: found.id,
                            name: found.name,
                            cpf: found.cpf,
                            phone: found.phone,
                            role: found.role,
                        },
                    },
                    {
                        authorization: token,
                        'Set-Cookie': [accessCookie, refreshCookie],
                        'Cache-Control': 'no-store',
                    }
                )
                return
            }

            if (req.method === 'POST' && cleanPath === '/refresh') {
                const cookies = parseCookieHeader(req.headers.cookie)
                const rawRefresh = cookies[REFRESH_COOKIE_NAME]
                if (!rawRefresh) {
                    sendJson(
                        res,
                        401,
                        { msg: 'Refresh token ausente ou inválido.', status: 401 },
                        { 'Set-Cookie': clearAuthCookieHeaders() }
                    )
                    return
                }

                const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase()
                if (secFetchSite === 'cross-site') {
                    sendJson(res, 403, { msg: 'Requisição cross-site bloqueada pela proteção CSRF.', status: 403 })
                    return
                }

                const tokenHash = hashRefreshToken(rawRefresh)
                const record = state.refreshTokens.find((t) => t.tokenHash === tokenHash)
                if (!record) {
                    sendJson(
                        res,
                        401,
                        { msg: 'Sessão expirada. Faça login novamente.', status: 401 },
                        { 'Set-Cookie': clearAuthCookieHeaders() }
                    )
                    return
                }

                if (record.revokedAt !== null) {
                    for (const item of state.refreshTokens) {
                        if (item.userId === record.userId && item.revokedAt === null) {
                            item.revokedAt = Date.now()
                        }
                    }
                    sendJson(
                        res,
                        401,
                        { msg: 'Sessão expirada. Faça login novamente.', status: 401 },
                        { 'Set-Cookie': clearAuthCookieHeaders() }
                    )
                    return
                }

                if (Date.now() >= record.expiresAt) {
                    record.revokedAt = Date.now()
                    sendJson(
                        res,
                        401,
                        { msg: 'Sessão expirada. Faça login novamente.', status: 401 },
                        { 'Set-Cookie': clearAuthCookieHeaders() }
                    )
                    return
                }

                const found = state.users.find((u) => u.id === record.userId)
                if (!found) {
                    record.revokedAt = Date.now()
                    sendJson(
                        res,
                        401,
                        { msg: 'Sessão expirada. Faça login novamente.', status: 401 },
                        { 'Set-Cookie': clearAuthCookieHeaders() }
                    )
                    return
                }

                record.revokedAt = Date.now()
                const newCookie = issueRefreshCookie(found.id, record.rememberMe)
                const token = signJwt(
                    { id: found.id, cpf: found.cpf, role: found.role },
                    state.loginJwtExpiresInSeconds
                )
                const accessCookie = issueAccessCookie(token, state.loginJwtExpiresInSeconds)

                sendJson(
                    res,
                    200,
                    {
                        msg: 'Token renovado com sucesso',
                        token,
                        user: {
                            id: found.id,
                            name: found.name,
                            cpf: found.cpf,
                            phone: found.phone,
                            role: found.role,
                        },
                    },
                    {
                        authorization: token,
                        'Set-Cookie': [accessCookie, newCookie],
                        'Cache-Control': 'no-store',
                    }
                )
                return
            }

            if (req.method === 'POST' && cleanPath === '/logout') {
                const cookies = parseCookieHeader(req.headers.cookie)
                const rawRefresh = cookies[REFRESH_COOKIE_NAME]
                const rawAccess = cookies[ACCESS_COOKIE_NAME]
                if (rawRefresh || rawAccess) {
                    const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase()
                    if (secFetchSite === 'cross-site') {
                        sendJson(res, 403, { msg: 'Requisição cross-site bloqueada pela proteção CSRF.', status: 403 })
                        return
                    }
                }
                if (rawRefresh) {
                    const tokenHash = hashRefreshToken(rawRefresh)
                    const record = state.refreshTokens.find((t) => t.tokenHash === tokenHash)
                    if (record && record.revokedAt === null) {
                        record.revokedAt = Date.now()
                    }
                }
                sendJson(
                    res,
                    200,
                    { msg: 'Logout realizado com sucesso' },
                    { 'Set-Cookie': clearAuthCookieHeaders(), 'Cache-Control': 'no-store' }
                )
                return
            }

            function requireAuth() {
                let rawAuth = req.headers.authorization
                let fromCookie = false
                if (!rawAuth) {
                    const cookies = parseCookieHeader(req.headers.cookie)
                    rawAuth = cookies[ACCESS_COOKIE_NAME]
                    fromCookie = Boolean(rawAuth)
                }
                if (fromCookie && MUTATION_METHODS.has(req.method)) {
                    const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase()
                    if (secFetchSite === 'cross-site') {
                        sendJson(res, 403, { msg: 'Requisição cross-site bloqueada pela proteção CSRF.', status: 403 })
                        return null
                    }
                }
                const decoded = verifyJwt(rawAuth)
                if (!decoded || !decoded.user) {
                    sendJson(res, 401, { msg: 'Token inválido ou expirado.', status: 401 })
                    return null
                }
                return decoded.user
            }

            function requireAdmin() {
                const user = requireAuth()
                if (!user) return null
                if (user.role !== 'admin') {
                    sendJson(res, 403, { msg: 'Acesso negado.', status: 403 })
                    return null
                }
                return user
            }

            function enriquecerPedido(order) {
                const owner = state.users.find((u) => u.id === order.customer_id)
                const menu = state.menuItems.find((m) => m.id === order.order_items_id)
                const addrRecord = order.address_id
                    ? state.addresses.find((a) => a.id === Number(order.address_id)) || null
                    : null
                return {
                    ...order,
                    Customer: owner
                        ? {
                              id: owner.id,
                              name: owner.name,
                              phone: owner.phone,
                              address: owner.address || 'Endereço Teste',
                              addresses: state.addresses.filter((a) => a.customer_id === owner.id),
                          }
                        : null,
                    deliveryAddressRecord: addrRecord,
                    order_items: Array.isArray(order.order_items)
                        ? order.order_items.map((oi) => {
                            const m = state.menuItems.find((x) => x.id === oi.menu_item_id) || menu
                            return { ...oi, menuItem: m ? { id: m.id, name: m.name, category: m.category, price: m.price } : null }
                        })
                        : [],
                    unit_items: Array.isArray(order.unit_items) ? order.unit_items : [],
                    addons: Array.isArray(order.addons) ? order.addons : [],
                    order_addons: Array.isArray(order.order_addons)
                        ? order.order_addons
                        : Array.isArray(order.addons)
                          ? order.addons
                          : [],
                }
            }

            const recalculateMockCourierTotals = () => {
                for (const courier of state.couriers) {
                    const deliveries = state.orders.filter(
                        (o) =>
                            Number(o.courier_id) === Number(courier.id) &&
                            (o.order_type || 'delivery') === 'delivery' &&
                            !['Cancelado', 'Pendente'].includes(o.status)
                    )
                    courier.total_deliveries = deliveries.length
                    let feesCount = 0
                    let totalReceived = 0
                    for (const d of deliveries) {
                        const fee = Number(d.delivery_fee || 0)
                        if (fee > 0) {
                            feesCount += 1
                            totalReceived = Number((totalReceived + fee).toFixed(2))
                        }
                    }
                    courier.total_fees_count = feesCount
                    courier.total_received_amount = totalReceived
                }
            }

            const enrichMenuItemWithGroups = (item) => {
                const extras = state.menuImages
                    .filter((img) => img.menu_item_id === item.id)
                    .sort((a, b) => Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)) || a.id - b.id)
                const groups = Array.isArray(item.complement_groups)
                    ? item.complement_groups.map((g) => {
                          const defOpt = g.default_option_id
                              ? state.catalogOptions.find((o) => Number(o.id) === Number(g.default_option_id)) || null
                              : null
                          return {
                              ...g,
                              defaultOption: defOpt ? { ...defOpt } : null,
                          }
                      })
                    : []
                const linkedUnitRows = state.menuItemUnits
                    .filter((l) => Number(l.menu_item_id) === Number(item.id))
                    .map((l) => state.units.find((u) => Number(u.id) === Number(l.unit_id)))
                    .filter(Boolean)
                    .map((u) => ({
                        id: Number(u.id),
                        name: u.name,
                        category: u.category || '',
                        is_active: u.is_active !== false,
                    }))
                const pausedUnits = linkedUnitRows.filter((u) => u.is_active === false)
                const hasStock = item.stock === null || item.stock === undefined ? true : Number(item.stock) > 0
                return {
                    is_featured: false,
                    featured_order: null,
                    ...item,
                    complement_groups: groups,
                    linked_units: linkedUnitRows,
                    linked_unit_ids: linkedUnitRows.map((u) => u.id),
                    is_paused_by_unit: pausedUnits.length > 0,
                    paused_unit_names: pausedUnits.map((u) => u.name),
                    is_available: hasStock && pausedUnits.length === 0,
                    images: extras.length > 0 ? extras : [...(item.images || [])],
                }
            }

            // /catalog-options e /catalog-options/:id(/toggle)
            if (cleanPath === '/catalog-options') {
                if (req.method === 'GET') {
                    const parsedUrl = new URL(req.url || '/catalog-options', 'http://localhost')
                    const typeFilter = parsedUrl.searchParams.get('type')
                    const activeOnly = parsedUrl.searchParams.get('active_only') === 'true'
                    let list = state.catalogOptions.map((o) => ({ ...o }))
                    if (typeFilter) list = list.filter((o) => o.type === typeFilter)
                    if (activeOnly) list = list.filter((o) => o.is_active !== false)
                    list.sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0) || a.id - b.id)
                    sendJson(res, 200, list)
                    return
                }
                if (req.method === 'POST') {
                    if (!requireAdmin()) return
                    const validTypes = [
                        'piece_complement',
                        'standalone_addon',
                        'yakisoba_vegetable',
                        'yakisoba_protein',
                        'big_hot_jelly',
                    ]
                    if (!body || !validTypes.includes(body.type) || !String(body.name || '').trim()) {
                        sendJson(res, 400, { msg: 'Dados da opção de catálogo inválidos', status: 400 })
                        return
                    }
                    const nova = {
                        id: state.nextCatalogOptionId++,
                        type: body.type,
                        name: String(body.name).trim(),
                        price: Number(Number(body.price || 0).toFixed(2)),
                        is_active: body.is_active !== false,
                        sort_order: Number(body.sort_order || state.catalogOptions.length + 1),
                    }
                    state.catalogOptions.push(nova)
                    sendJson(res, 201, { ...nova })
                    return
                }
            }

            const catOptToggleMatch = cleanPath.match(/^\/catalog-options\/(\d+)\/toggle$/)
            if (catOptToggleMatch && req.method === 'PATCH') {
                if (!requireAdmin()) return
                const optId = Number(catOptToggleMatch[1])
                const opt = state.catalogOptions.find((o) => Number(o.id) === optId)
                if (!opt) {
                    sendJson(res, 404, { msg: 'Opção não encontrada', status: 404 })
                    return
                }
                opt.is_active = body && body.is_active !== undefined ? Boolean(body.is_active) : !opt.is_active
                sendJson(res, 200, { ...opt })
                return
            }

            const catOptMatch = cleanPath.match(/^\/catalog-options\/(\d+)$/)
            if (catOptMatch) {
                const optId = Number(catOptMatch[1])
                const idx = state.catalogOptions.findIndex((o) => Number(o.id) === optId)
                if (req.method === 'PUT') {
                    if (!requireAdmin()) return
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Opção não encontrada', status: 404 })
                        return
                    }
                    state.catalogOptions[idx] = {
                        ...state.catalogOptions[idx],
                        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
                        ...(body.price !== undefined ? { price: Number(Number(body.price).toFixed(2)) } : {}),
                        ...(body.is_active !== undefined ? { is_active: Boolean(body.is_active) } : {}),
                        ...(body.sort_order !== undefined ? { sort_order: Number(body.sort_order) } : {}),
                    }
                    sendJson(res, 200, { ...state.catalogOptions[idx] })
                    return
                }
                if (req.method === 'DELETE') {
                    if (!requireAdmin()) return
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Opção não encontrada', status: 404 })
                        return
                    }
                    const parsedUrl = new URL(req.url || cleanPath, 'http://localhost')
                    const forceDel = parsedUrl.searchParams.get('force') === 'true'
                    const affectedCombos = state.menuItems
                        .filter((m) =>
                            Array.isArray(m.complement_groups) &&
                            m.complement_groups.some((g) => Number(g.default_option_id) === optId)
                        )
                        .map((m) => ({ id: m.id, name: m.name }))
                    if (affectedCombos.length > 0 && !forceDel) {
                        sendJson(res, 409, {
                            msg: `Esta opção é padrão em ${affectedCombos.length} combo(s). Confirme com force=true para desvincular e excluir.`,
                            affected_combos: affectedCombos,
                            status: 409,
                        })
                        return
                    }
                    if (affectedCombos.length > 0) {
                        for (const m of state.menuItems) {
                            if (Array.isArray(m.complement_groups)) {
                                for (const g of m.complement_groups) {
                                    if (Number(g.default_option_id) === optId) g.default_option_id = null
                                }
                            }
                        }
                    }
                    state.catalogOptions.splice(idx, 1)
                    sendJson(res, 200, { msg: 'Opção excluída com sucesso', deleted: true, affected_combos: affectedCombos })
                    return
                }
            }

            const ALLOWED_HIGHLIGHTS_MODES_MOCK = ['7d', '14d', '30d', '60d', '90d', 'all', 'custom']
            const ELIGIBLE_COMBO_CATS_MOCK = new Set([
                'combos simples', 'combo simples', 'combos individuais', 'combo individual',
                'combos classic', 'combo classic', 'combos premium', 'combo premium',
            ])
            const isComboItemMock = (m) => {
                if (!m) return false
                const cNorm = normalizarSemAcentoMock(m.category).trim()
                if (ELIGIBLE_COMBO_CATS_MOCK.has(cNorm)) return true
                if ((cNorm === 'promocoes' || cNorm === 'promocao') && normalizarSemAcentoMock(m.name).includes('combo')) return true
                return false
            }
            const qtyWeightMock = (qty) => {
                const q = Math.max(0, Number(qty || 0))
                if (q <= 0) return 0
                if (q <= 3) return q
                return Number((3 + Math.log2(q - 2)).toFixed(4))
            }
            const scoreMock = (orders, damped, recentOrders, recentDamped, applyRecency) => {
                if (orders <= 0 && damped <= 0) return 0
                const base = orders * 2 + damped
                const bonus = applyRecency ? (recentOrders * 2 + recentDamped) * 0.35 : 0
                return Number((base + bonus).toFixed(2))
            }
            const fmtBrDateMock = (iso) => {
                if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || ''
                const [y, m, d] = iso.split('-')
                return `${d}/${m}/${y}`
            }
            const computeHighlightsMock = (cfgOverride = null, explicitLimit = null) => {
                const cfg = cfgOverride || state.highlightsConfig || { mode: '30d', start_date: null, end_date: null, limit: 8 }
                const todayStr = toBrtDateStr(new Date())
                let startStr = addDaysMock(todayStr, -29)
                let endStr = todayStr
                let applyRecency = true
                let label = 'Automático — Últimos 30 dias'
                if (cfg.mode === '7d') { startStr = addDaysMock(todayStr, -6); applyRecency = false; label = 'Automático — Últimos 7 dias' }
                else if (cfg.mode === '14d') { startStr = addDaysMock(todayStr, -13); applyRecency = true; label = 'Automático — Últimos 14 dias' }
                else if (cfg.mode === '60d') { startStr = addDaysMock(todayStr, -59); applyRecency = true; label = 'Automático — Últimos 60 dias' }
                else if (cfg.mode === '90d') { startStr = addDaysMock(todayStr, -89); applyRecency = true; label = 'Automático — Últimos 90 dias' }
                else if (cfg.mode === 'all') { startStr = null; endStr = null; applyRecency = true; label = 'Automático — Todo o histórico' }
                else if (cfg.mode === 'custom' && cfg.start_date) {
                    startStr = cfg.start_date
                    endStr = cfg.end_date || cfg.start_date
                    applyRecency = false
                    label = startStr === endStr ? `Personalizado — ${fmtBrDateMock(startStr)}` : `Personalizado — ${fmtBrDateMock(startStr)} até ${fmtBrDateMock(endStr)}`
                }

                const recentStart = addDaysMock(todayStr, -6)
                const winMap = new Map()
                const allMap = new Map()
                for (const ord of state.orders) {
                    if (ord.status === 'Cancelado' || ord.status === 'Pendente') continue
                    const ordDateStr = toBrtDateStr(ord.order_date || ord.createdAt || new Date())
                    const inWin = !startStr || !endStr || (ordDateStr >= startStr && ordDateStr <= endStr)
                    const inRecent = ordDateStr >= recentStart && ordDateStr <= todayStr
                    const qtyByMid = new Map()
                    const revByMid = new Map()
                    for (const oi of Array.isArray(ord.order_items) ? ord.order_items : []) {
                        const mid = Number(oi.menu_item_id)
                        const q = Number(oi.quantity || 1)
                        if (!mid || q <= 0) continue
                        const menu = state.menuItems.find((m) => Number(m.id) === mid) || {}
                        const sub = Number(oi.subtotal || Number(oi.unit_price || menu.price || 0) * q)
                        qtyByMid.set(mid, (qtyByMid.get(mid) || 0) + q)
                        revByMid.set(mid, roundMoneyMock((revByMid.get(mid) || 0) + sub))
                    }
                    for (const [mid, qInOrd] of qtyByMid.entries()) {
                        const damped = qtyWeightMock(qInOrd)
                        const rev = revByMid.get(mid) || 0
                        const a = allMap.get(mid) || { orders: 0, qty: 0, damped: 0, rev: 0 }
                        a.orders += 1; a.qty += qInOrd; a.damped += damped; a.rev = roundMoneyMock(a.rev + rev)
                        allMap.set(mid, a)
                        if (inWin) {
                            const w = winMap.get(mid) || { orders: 0, qty: 0, damped: 0, rev: 0, rOrders: 0, rDamped: 0 }
                            w.orders += 1; w.qty += qInOrd; w.damped += damped; w.rev = roundMoneyMock(w.rev + rev)
                            if (inRecent) { w.rOrders += 1; w.rDamped += damped }
                            winMap.set(mid, w)
                        }
                    }
                }

                const eligible = state.menuItems.filter((m) => {
                    if (m.stock !== undefined && m.stock !== null && Number(m.stock) <= 0) return false
                    return isComboItemMock(m)
                })
                const totalWinQty = eligible.reduce((acc, m) => acc + ((winMap.get(Number(m.id)) || {}).qty || 0), 0)
                const limit = explicitLimit !== null && explicitLimit !== undefined
                    ? Math.max(1, Math.min(20, Number(explicitLimit)))
                    : Number(cfg.limit || 8)

                const preview = eligible
                    .map((m) => {
                        const id = Number(m.id)
                        const w = winMap.get(id) || { orders: 0, qty: 0, damped: 0, rev: 0, rOrders: 0, rDamped: 0 }
                        const a = allMap.get(id) || { orders: 0, qty: 0, damped: 0, rev: 0 }
                        const popScore = scoreMock(w.orders, w.damped, w.rOrders, w.rDamped, applyRecency)
                        const allScore = scoreMock(a.orders, a.damped, 0, 0, false)
                        const source = popScore > 0
                            ? (cfg.mode === '30d' ? 'sales_30d' : 'sales_window')
                            : a.qty > 0 ? 'sales_all_time' : m.is_featured ? 'featured_fallback' : 'default_fallback'
                        return {
                            ...enrichMenuItemWithGroups(m),
                            sales_30d: w.qty,
                            sales_all_time: a.qty,
                            window_order_count: w.orders,
                            window_quantity: w.qty,
                            window_revenue: w.rev,
                            window_share_percent: totalWinQty > 0 ? Number(((w.qty / totalWinQty) * 100).toFixed(1)) : 0,
                            popularity_score: popScore,
                            highlight_source: source,
                            _allScore: allScore,
                        }
                    })
                    .sort((a, b) => {
                        if (b.popularity_score !== a.popularity_score) return b.popularity_score - a.popularity_score
                        if (b.window_revenue !== a.window_revenue) return b.window_revenue - a.window_revenue
                        if (b._allScore !== a._allScore) return b._allScore - a._allScore
                        if (b.sales_all_time !== a.sales_all_time) return b.sales_all_time - a.sales_all_time
                        const fa = a.is_featured ? 1 : 0
                        const fb = b.is_featured ? 1 : 0
                        if (fb !== fa) return fb - fa
                        const oa = a.featured_order != null ? Number(a.featured_order) : 9999
                        const ob = b.featured_order != null ? Number(b.featured_order) : 9999
                        if (oa !== ob) return oa - ob
                        return a.id - b.id
                    })
                    .slice(0, limit)
                    .map((item, idx) => {
                        const { _allScore, ...clean } = item
                        return { ...clean, highlight_rank: idx + 1 }
                    })

                return {
                    config: state.highlightsConfig,
                    preview_config: cfg,
                    label,
                    start_date_brt: startStr,
                    end_date_brt: endStr,
                    apply_recency_bonus: applyRecency,
                    preview,
                }
            }

            // GET /menu/destaques (antes de /menu/:id)
            if (req.method === 'GET' && cleanPath === '/menu/destaques') {
                const parsedUrl = new URL(req.url || '/menu/destaques', 'http://localhost')
                const rawLimit = parsedUrl.searchParams.get('limit')
                const explicitLimit = rawLimit !== null && rawLimit !== '' ? Number(rawLimit) : null
                const result = computeHighlightsMock(state.highlightsConfig, explicitLimit)
                sendJson(res, 200, result.preview)
                return
            }

            // GET / PUT /store/highlights-config
            if (cleanPath === '/store/highlights-config') {
                if (!requireAdmin()) return
                if (req.method === 'GET') {
                    const parsedUrl = new URL(req.url || '/store/highlights-config', 'http://localhost')
                    const pMode = parsedUrl.searchParams.get('preview_mode')
                    const pStart = parsedUrl.searchParams.get('preview_start_date')
                    const pEnd = parsedUrl.searchParams.get('preview_end_date')
                    const pLimit = parsedUrl.searchParams.get('preview_limit')
                    let previewCfg = null
                    if (pMode || pStart || pEnd || pLimit) {
                        const mode = pMode || state.highlightsConfig.mode
                        if (!ALLOWED_HIGHLIGHTS_MODES_MOCK.includes(mode)) {
                            sendJson(res, 400, { msg: 'Modo de base dos destaques inválido', status: 400 })
                            return
                        }
                        if (mode === 'custom' && pStart && pEnd && pStart > pEnd) {
                            sendJson(res, 400, { msg: 'Data inicial não pode ser maior que a data final', status: 400 })
                            return
                        }
                        previewCfg = {
                            mode,
                            start_date: mode === 'custom' ? (pStart || null) : null,
                            end_date: mode === 'custom' ? (pEnd || pStart || null) : null,
                            limit: pLimit ? Number(pLimit) : state.highlightsConfig.limit,
                        }
                    }
                    sendJson(res, 200, computeHighlightsMock(previewCfg || state.highlightsConfig))
                    return
                }
                if (req.method === 'PUT') {
                    const mode = String((body && body.mode) || '').trim().toLowerCase()
                    if (!ALLOWED_HIGHLIGHTS_MODES_MOCK.includes(mode)) {
                        sendJson(res, 400, { msg: 'Modo de base dos destaques inválido. Opções permitidas: 7d, 14d, 30d, 60d, 90d, all, custom', status: 400 })
                        return
                    }
                    const limit = body && body.limit !== undefined ? Number(body.limit) : state.highlightsConfig.limit
                    if (!Number.isInteger(limit) || limit < 4 || limit > 12) {
                        sendJson(res, 400, { msg: 'Limite de destaques inválido: informe um inteiro entre 4 e 12', status: 400 })
                        return
                    }
                    let startDate = null
                    let endDate = null
                    if (mode === 'custom') {
                        startDate = body && body.start_date ? String(body.start_date).trim() : ''
                        endDate = body && body.end_date ? String(body.end_date).trim() : startDate
                        if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
                            sendJson(res, 400, { msg: 'Informe uma data inicial válida (YYYY-MM-DD) para o período personalizado dos destaques', status: 400 })
                            return
                        }
                        if (startDate > endDate) {
                            sendJson(res, 400, { msg: 'Data inicial não pode ser maior que a data final', status: 400 })
                            return
                        }
                    }
                    state.highlightsConfig = { mode, start_date: startDate, end_date: endDate, limit }
                    const meta = computeHighlightsMock(state.highlightsConfig)
                    sendJson(res, 200, { msg: 'Configuração da aba Destaques atualizada com sucesso.', ...meta })
                    return
                }
            }

            // PUT /menu/:id/complement-groups
            const compGroupsMatch = cleanPath.match(/^\/menu\/(\d+)\/complement-groups$/)
            if (compGroupsMatch && req.method === 'PUT') {
                if (!requireAdmin()) return
                const menuId = Number(compGroupsMatch[1])
                const item = state.menuItems.find((m) => Number(m.id) === menuId)
                if (!item) {
                    sendJson(res, 404, { msg: 'Item do cardápio não encontrado', status: 404 })
                    return
                }
                const rawGroups = Array.isArray(body && body.groups) ? body.groups : []
                item.complement_groups = rawGroups.map((g, idx) => ({
                    id: g.id ? Number(g.id) : state.nextComplementGroupId++,
                    menu_item_id: menuId,
                    label: String(g.label || '').trim(),
                    piece_count: Number(g.piece_count || 1),
                    group_mode: g.group_mode || 'swap_free',
                    default_option_id: g.default_option_id ? Number(g.default_option_id) : null,
                    allow_remove: g.allow_remove !== false,
                    extra_unit_price: g.extra_unit_price !== undefined && g.extra_unit_price !== null ? Number(g.extra_unit_price) : null,
                    sort_order: g.sort_order !== undefined ? Number(g.sort_order) : idx + 1,
                }))
                sendJson(res, 200, enrichMenuItemWithGroups(item))
                return
            }

            // /menu e /menu/:id
            if (req.method === 'GET' && cleanPath === '/menu') {
                const parsedUrl = new URL(req.url || '/menu', 'http://localhost')
                const featuredParam = parsedUrl.searchParams.get('featured')
                const searchParam = parsedUrl.searchParams.get('search') ?? parsedUrl.searchParams.get('q')
                if (state.menuDelayFn && searchParam !== null) {
                    const extraMs = Number(state.menuDelayFn(searchParam) || 0)
                    if (extraMs > 0) {
                        await new Promise((resolve) => setTimeout(resolve, extraMs))
                    }
                }
                let comImagens = state.menuItems.map((item) => enrichMenuItemWithGroups(item))
                if (featuredParam === 'true' || featuredParam === '1') {
                    comImagens = comImagens
                        .filter((item) => item.is_featured === true)
                        .sort((a, b) => {
                            const ordA = a.featured_order != null ? Number(a.featured_order) : 9999
                            const ordB = b.featured_order != null ? Number(b.featured_order) : 9999
                            if (ordA !== ordB) return ordA - ordB
                            return a.id - b.id
                        })
                }
                if (searchParam !== null && String(searchParam).trim() !== '') {
                    const termo = String(searchParam).trim()
                    if (termo.length > 120) {
                        sendJson(res, 400, { msg: 'Filtro search inválido: informe entre 1 e 120 caracteres válidos', status: 400 })
                        return
                    }
                    const itemId = extrairIdBuscaMock(termo)
                    const tokens = extrairTokensFullTextMock(termo)
                    if (!itemId && tokens.length === 0) {
                        comImagens = []
                    } else {
                        comImagens = comImagens.filter((item) => {
                            if (itemId && Number(item.id) === itemId) return true
                            if (tokens.length === 0) return false
                            const alvo = `${item.name || ''} ${item.category || ''} ${item.ingredients || ''}`
                            return textoCasaFullTextMock(alvo, tokens)
                        })
                    }
                }
                sendJson(res, 200, comImagens)
                return
            }

            if (req.method === 'POST' && cleanPath === '/menu') {
                if (!requireAdmin()) return
                if (!body || !body.name || !body.price || Number(body.price) <= 0) {
                    sendJson(res, 400, { msg: 'Preço do item do cardápio inválido', status: 400 })
                    return
                }
                const novoItem = {
                    id: state.nextMenuId++,
                    name: String(body.name).trim(),
                    category: body.category || 'Combos Individuais',
                    price: Number(Number(body.price).toFixed(2)),
                    quantity: body.quantity !== undefined ? Number(body.quantity) : 1,
                    stock: body.stock !== undefined ? Number(body.stock) : 10,
                    ingredients: body.ingredients || '',
                    description: body.description || '',
                    images: [],
                }
                state.menuItems.push(novoItem)
                if (body.image_url) {
                    if (!isValidMockImageUrl(body.image_url)) {
                        sendJson(res, 400, {
                            msg: 'URL da imagem inválida: informe uma URL http(s) ou caminho relativo iniciado por /',
                            status: 400,
                        })
                        return
                    }
                    state.menuImages.push({
                        id: state.nextImageId++,
                        menu_item_id: novoItem.id,
                        url: String(body.image_url),
                        is_primary: true,
                    })
                }
                sendJson(res, 201, novoItem)
                return
            }

            const menuMatch = cleanPath.match(/^\/menu\/(\d+)$/)
            if (menuMatch) {
                const menuId = Number(menuMatch[1])
                const idx = state.menuItems.findIndex((m) => m.id === menuId)
                if (req.method === 'GET') {
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    sendJson(res, 200, enrichMenuItemWithGroups(state.menuItems[idx]))
                    return
                }
                if (req.method === 'PUT') {
                    if (!requireAdmin()) return
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    if (!body || Object.keys(body).length === 0) {
                        sendJson(res, 400, { msg: 'Nenhum dado válido informado para atualização do item', status: 400 })
                        return
                    }
                    state.menuItems[idx] = { ...state.menuItems[idx], ...body }
                    emitSseEvent('menu.updated', {
                        menuItemId: menuId,
                        stock: Number(state.menuItems[idx].stock || 0),
                        action: 'updated',
                    })
                    sendJson(res, 200, { msg: 'Alterado com sucesso', update: true })
                    return
                }
                if (req.method === 'DELETE') {
                    if (!requireAdmin()) return
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    state.menuItems.splice(idx, 1)
                    sendJson(res, 200, { msg: 'Item excluído' })
                    return
                }
            }

            // POST /menu/:id/images/upload (upload binário com validação de magic bytes)
            const uploadImgMatch = cleanPath.match(/^\/menu\/(\d+)\/images\/upload$/)
            if (uploadImgMatch && req.method === 'POST') {
                if (!requireAdmin()) return
                const menuItemId = Number(uploadImgMatch[1])
                if (!state.menuItems.some((m) => m.id === menuItemId)) {
                    sendJson(res, 404, { msg: 'Item do cardápio não encontrado', status: 404 })
                    return
                }
                let ext = null
                if (rawBuffer.length >= 12) {
                    if (rawBuffer[0] === 0xff && rawBuffer[1] === 0xd8 && rawBuffer[2] === 0xff) ext = 'jpg'
                    else if (rawBuffer[0] === 0x89 && rawBuffer[1] === 0x50 && rawBuffer[2] === 0x4e && rawBuffer[3] === 0x47) ext = 'png'
                    else if (rawBuffer.toString('ascii', 0, 4) === 'RIFF' && rawBuffer.toString('ascii', 8, 12) === 'WEBP') ext = 'webp'
                }
                if (!ext) {
                    sendJson(res, 400, {
                        msg: 'Arquivo de imagem inválido: envie JPG, PNG, WEBP ou AVIF de até 5MB',
                        status: 400,
                    })
                    return
                }
                const parsedUpUrl = new URL(req.url || '/', 'http://localhost')
                const isPrimary = parsedUpUrl.searchParams.get('is_primary') === 'true'
                if (isPrimary) {
                    for (const img of state.menuImages) {
                        if (img.menu_item_id === menuItemId) img.is_primary = false
                    }
                }
                const novaImg = {
                    id: state.nextImageId++,
                    menu_item_id: menuItemId,
                    url: `/uploads/menu/${crypto.randomUUID()}.${ext}`,
                    is_primary: isPrimary || !state.menuImages.some((i) => i.menu_item_id === menuItemId && i.is_primary),
                }
                state.menuImages.push(novaImg)
                sendJson(res, 201, novaImg)
                return
            }

            // /menu/:id/images e /menu-images
            const nestedImgMatch = cleanPath.match(/^\/menu\/(\d+)\/images$/)
            if (nestedImgMatch) {
                const menuItemId = Number(nestedImgMatch[1])
                if (req.method === 'GET') {
                    sendJson(res, 200, state.menuImages.filter((img) => img.menu_item_id === menuItemId))
                    return
                }
                if (req.method === 'POST') {
                    if (!requireAdmin()) return
                    if (!body || !body.url) {
                        sendJson(res, 400, { msg: 'URL da imagem é obrigatória', status: 400 })
                        return
                    }
                    if (!isValidMockImageUrl(body.url)) {
                        sendJson(res, 400, {
                            msg: 'URL da imagem inválida: informe uma URL http(s) ou caminho relativo iniciado por /',
                            status: 400,
                        })
                        return
                    }
                    const novaImg = {
                        id: state.nextImageId++,
                        menu_item_id: menuItemId,
                        url: String(body.url),
                        is_primary: Boolean(body.is_primary),
                    }
                    if (novaImg.is_primary) {
                        for (const img of state.menuImages) {
                            if (img.menu_item_id === menuItemId) img.is_primary = false
                        }
                    }
                    state.menuImages.push(novaImg)
                    sendJson(res, 201, novaImg)
                    return
                }
            }

            if (cleanPath === '/menu-images') {
                if (req.method === 'GET') {
                    sendJson(res, 200, state.menuImages)
                    return
                }
                if (req.method === 'POST') {
                    if (!requireAdmin()) return
                    if (!body || !body.url || !body.menu_item_id) {
                        sendJson(res, 400, { msg: 'URL da imagem é obrigatória', status: 400 })
                        return
                    }
                    if (!isValidMockImageUrl(body.url)) {
                        sendJson(res, 400, {
                            msg: 'URL da imagem inválida: informe uma URL http(s) ou caminho relativo iniciado por /',
                            status: 400,
                        })
                        return
                    }
                    const novaImg = {
                        id: state.nextImageId++,
                        menu_item_id: Number(body.menu_item_id),
                        url: String(body.url),
                        is_primary: Boolean(body.is_primary),
                    }
                    state.menuImages.push(novaImg)
                    sendJson(res, 201, novaImg)
                    return
                }
            }

            const imgMatch = cleanPath.match(/^\/menu-images\/(\d+)$/)
            if (imgMatch) {
                const imgId = Number(imgMatch[1])
                const idx = state.menuImages.findIndex((i) => i.id === imgId)
                if (req.method === 'PUT') {
                    if (!requireAdmin()) return
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    if (body.url !== undefined && !isValidMockImageUrl(body.url)) {
                        sendJson(res, 400, {
                            msg: 'URL da imagem inválida: informe uma URL http(s) ou caminho relativo iniciado por /',
                            status: 400,
                        })
                        return
                    }
                    if (body.is_primary) {
                        const targetMenuId = body.menu_item_id || state.menuImages[idx].menu_item_id
                        for (const item of state.menuImages) {
                            if (item.menu_item_id === targetMenuId) item.is_primary = false
                        }
                    }
                    state.menuImages[idx] = { ...state.menuImages[idx], ...body }
                    sendJson(res, 200, { msg: 'Alterado com sucesso', update: true })
                    return
                }
                if (req.method === 'DELETE') {
                    if (!requireAdmin()) return
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    state.menuImages.splice(idx, 1)
                    sendJson(res, 200, { msg: 'Excluído' })
                    return
                }
            }

            // /units, /menu/pecas e /units/:id
            if (cleanPath === '/units' || cleanPath === '/menu/pecas') {
                if (req.method === 'GET') {
                    if (cleanPath === '/units' && Number(state.failUnitsCount || 0) > 0) {
                        state.failUnitsCount = Number(state.failUnitsCount) - 1
                        sendJson(res, 503, { msg: 'Serviço de peças temporariamente indisponível', status: 503 })
                        return
                    }
                    if (cleanPath === '/menu/pecas' && state.failMenuPecas) {
                        sendJson(res, 503, { msg: 'Fallback de peças temporariamente indisponível', status: 503 })
                        return
                    }
                    const parsedUrl = new URL(req.url || cleanPath, 'http://localhost')
                    const includePaused = parsedUrl.searchParams.get('include_paused') === 'true'
                    const listUnits = []
                    for (const unit of state.units) {
                        const linkedOpt = inferMockUnitOptionName(unit.name, state.catalogOptions)
                        const isActive = unit.is_active !== false
                        const isPausedByOption = Boolean(linkedOpt && linkedOpt.is_active === false)
                        const isPaused = !isActive || isPausedByOption
                        if (isPaused && !includePaused) continue
                        const linkedCombos = state.menuItemUnits
                            .filter((l) => Number(l.unit_id) === Number(unit.id))
                            .map((l) => state.menuItems.find((m) => Number(m.id) === Number(l.menu_item_id)))
                            .filter(Boolean)
                            .map((m) => ({ id: Number(m.id), name: m.name }))
                        listUnits.push({
                            ...enriquecerUnidade(unit),
                            is_active: isActive,
                            is_paused_by_option: isPausedByOption,
                            is_paused: isPaused,
                            paused_option_name: isPausedByOption ? linkedOpt.name : null,
                            linked_option_name: linkedOpt ? linkedOpt.name : null,
                            linked_combos: linkedCombos,
                        })
                    }
                    sendJson(res, 200, listUnits)
                    return
                }
                if (req.method === 'POST' && cleanPath === '/units') {
                    if (!requireAdmin()) return
                    if (!body || !body.name || !body.category || !body.price) {
                        sendJson(res, 400, { msg: 'Todos os campos obrigatórios (category, name, price) devem ser informados', status: 400 })
                        return
                    }
                    const novaUnit = {
                        id: state.nextUnitId++,
                        name: String(body.name).trim(),
                        category: String(body.category).trim(),
                        price: Number(Number(body.price).toFixed(2)),
                        is_active: body.is_active !== false,
                        image_url: body.image_url ? String(body.image_url).trim() : null,
                    }
                    state.units.push(novaUnit)
                    sendJson(res, 201, enriquecerUnidade(novaUnit))
                    return
                }
            }

            const unitUploadImgMatch = cleanPath.match(/^\/(?:units|menu\/pecas)\/(\d+)\/image\/upload$/)
            if (req.method === 'POST' && unitUploadImgMatch) {
                if (!requireAdmin()) return
                const unitId = Number(unitUploadImgMatch[1])
                const unit = state.units.find((u) => Number(u.id) === unitId)
                if (!unit) {
                    sendJson(res, 404, { msg: 'Peça unitária não encontrada', status: 404 })
                    return
                }
                const rawBuf = Buffer.concat(chunks)
                if (rawBuf.length === 0) {
                    sendJson(res, 400, { msg: 'Arquivo de imagem inválido: envie JPG, PNG, WEBP ou AVIF de até 5MB', status: 400 })
                    return
                }
                unit.image_url = `/uploads/menu/mock-unit-${unitId}.jpg`
                emitSseEvent('menu.updated', { unitId, action: 'unit_updated' })
                sendJson(res, 200, {
                    msg: 'Foto da peça atualizada com sucesso',
                    unit: enriquecerUnidade(unit),
                })
                return
            }

            const unitToggleMatch = cleanPath.match(/^\/(?:units|menu\/pecas)\/(\d+)\/toggle$/)
            if (req.method === 'PATCH' && unitToggleMatch) {
                if (!requireAdmin()) return
                const unitId = Number(unitToggleMatch[1])
                const unit = state.units.find((u) => Number(u.id) === unitId)
                if (!unit) {
                    sendJson(res, 404, { msg: 'Peça unitária não encontrada', status: 404 })
                    return
                }
                const nextActive = typeof body?.is_active === 'boolean' ? body.is_active : !(unit.is_active !== false)
                unit.is_active = nextActive
                const affectedCombos = state.menuItemUnits
                    .filter((l) => Number(l.unit_id) === unitId)
                    .map((l) => state.menuItems.find((m) => Number(m.id) === Number(l.menu_item_id)))
                    .filter(Boolean)
                    .map((m) => {
                        const enriched = enrichMenuItemWithGroups(m)
                        return {
                            id: Number(enriched.id),
                            name: enriched.name,
                            stock: enriched.stock,
                            is_paused_by_unit: enriched.is_paused_by_unit,
                            paused_unit_names: enriched.paused_unit_names,
                        }
                    })
                emitSseEvent('menu.updated', {
                    unitId,
                    isActive: nextActive,
                    affectedMenuItemIds: affectedCombos.map((c) => c.id),
                    action: 'unit_toggled',
                })
                sendJson(res, 200, {
                    unit: { ...enriquecerUnidade(unit), is_active: nextActive, is_paused: !nextActive },
                    affected_combos: affectedCombos,
                })
                return
            }

            const menuUnitsMatch = cleanPath.match(/^\/menu\/(\d+)\/units$/)
            if (req.method === 'PUT' && menuUnitsMatch) {
                if (!requireAdmin()) return
                const menuId = Number(menuUnitsMatch[1])
                const menuItem = state.menuItems.find((m) => Number(m.id) === menuId)
                if (!menuItem) {
                    sendJson(res, 404, { msg: 'Item do cardápio não encontrado', status: 404 })
                    return
                }
                const rawUnitIds = Array.isArray(body?.unit_ids) ? body.unit_ids : []
                state.menuItemUnits = state.menuItemUnits.filter((l) => Number(l.menu_item_id) !== menuId)
                for (const uid of [...new Set(rawUnitIds.map(Number).filter((n) => n > 0))]) {
                    state.menuItemUnits.push({ menu_item_id: menuId, unit_id: uid })
                }
                emitSseEvent('menu.updated', { menuItemId: menuId, action: 'units_updated' })
                sendJson(res, 200, enrichMenuItemWithGroups(menuItem))
                return
            }

            // /couriers (Colaboradores) CRUD + toggle + default + work-logs + payments
            const enrichMockCollaborator = (c, parsedUrl) => {
                const todayIso = toBrtDateStr(new Date())
                const period = (parsedUrl && parsedUrl.searchParams.get('period')) || 'all'
                const startParam = parsedUrl && parsedUrl.searchParams.get('start_date')
                const endParam = parsedUrl && parsedUrl.searchParams.get('end_date')
                let startStr = null
                let endStr = null
                if (startParam || endParam) {
                    startStr = startParam || endParam
                    endStr = endParam || startParam
                } else if (period === 'today') {
                    startStr = todayIso
                    endStr = todayIso
                } else if (period === '7d') {
                    startStr = addDaysMock(todayIso, -6)
                    endStr = todayIso
                } else if (period === '30d') {
                    startStr = addDaysMock(todayIso, -29)
                    endStr = todayIso
                } else if (period === 'this_month') {
                    startStr = `${todayIso.slice(0, 8)}01`
                    endStr = todayIso
                } else if (period === 'last_month') {
                    const [y, m] = todayIso.split('-').map(Number)
                    const firstPrev = new Date(Date.UTC(y, m - 2, 1))
                    const lastPrev = new Date(Date.UTC(firstPrev.getUTCFullYear(), firstPrev.getUTCMonth() + 1, 0))
                    startStr = firstPrev.toISOString().slice(0, 10)
                    endStr = lastPrev.toISOString().slice(0, 10)
                }
                const inPer = (d) => !startStr || !endStr || (d >= startStr && d <= endStr)

                if (!Array.isArray(state.courierWorkLogs)) state.courierWorkLogs = []
                if (!Array.isArray(state.courierPayments)) state.courierPayments = []

                const cid = Number(c.id)
                let workedDays = 0
                let dailyPer = 0
                let bonusPer = 0
                let dailyAll = 0
                let bonusAll = 0
                let workedToday = false
                for (const wl of state.courierWorkLogs) {
                    if (Number(wl.courier_id) !== cid) continue
                    const wd = String(wl.work_date).slice(0, 10)
                    const dr = Number(wl.daily_rate || 0)
                    const bn = Number(wl.bonus_amount || 0)
                    dailyAll = roundMoneyMock(dailyAll + dr)
                    bonusAll = roundMoneyMock(bonusAll + bn)
                    if (wd === todayIso) workedToday = true
                    if (inPer(wd)) {
                        workedDays += 1
                        dailyPer = roundMoneyMock(dailyPer + dr)
                        bonusPer = roundMoneyMock(bonusPer + bn)
                    }
                }

                let feesCountPer = 0
                let feesPer = 0
                let feesAll = 0
                for (const o of state.orders) {
                    if (Number(o.courier_id) !== cid) continue
                    if ((o.order_type || 'delivery') !== 'delivery') continue
                    if (o.status === 'Cancelado' || o.status === 'Pendente') continue
                    const fee = Number(o.delivery_fee || 0)
                    if (fee <= 0) continue
                    feesAll = roundMoneyMock(feesAll + fee)
                    const od = toBrtDateStr(o.order_date || o.createdAt || new Date())
                    if (inPer(od)) {
                        feesCountPer += 1
                        feesPer = roundMoneyMock(feesPer + fee)
                    }
                }

                let paidPer = 0
                let paidAll = 0
                for (const p of state.courierPayments) {
                    if (Number(p.courier_id) !== cid) continue
                    const amt = Number(p.amount || 0)
                    paidAll = roundMoneyMock(paidAll + amt)
                    const pd = String(p.payment_date || todayIso).slice(0, 10)
                    if (inPer(pd)) paidPer = roundMoneyMock(paidPer + amt)
                }

                const totalEarnedAll = roundMoneyMock(dailyAll + feesAll + bonusAll)
                const pendingAll = roundMoneyMock(totalEarnedAll - paidAll)

                return {
                    ...c,
                    role_title: c.role_title || 'Motoboy',
                    daily_rate: roundMoneyMock(c.daily_rate || 0),
                    period_summary: {
                        worked_days: workedDays,
                        daily_total: dailyPer,
                        delivery_fees_count: feesCountPer,
                        delivery_fees_total: feesPer,
                        bonus_total: bonusPer,
                        total_earnings: roundMoneyMock(dailyPer + feesPer + bonusPer),
                        paid_in_period: paidPer,
                        worked_today: workedToday,
                    },
                    payable_summary: {
                        daily_earned_all_time: dailyAll,
                        delivery_fees_all_time: feesAll,
                        bonus_earned_all_time: bonusAll,
                        total_earned: totalEarnedAll,
                        paid_amount: paidAll,
                        pending_amount: pendingAll,
                    },
                }
            }

            if (cleanPath === '/couriers') {
                if (!requireAdmin()) return
                if (req.method === 'GET') {
                    const parsedUrl = new URL(req.url || '/couriers', 'http://localhost')
                    const activeOnly =
                        parsedUrl.searchParams.get('active_only') === 'true' ||
                        parsedUrl.searchParams.get('active') === 'true'
                    const deliveryOnly = parsedUrl.searchParams.get('delivery_only') === 'true'
                    const roleFilter = (parsedUrl.searchParams.get('role_title') || '').trim().toLowerCase()
                    recalculateMockCourierTotals()
                    let list = state.couriers.map((c) => enrichMockCollaborator(c, parsedUrl))
                    if (activeOnly) list = list.filter((c) => c.is_active !== false)
                    if (deliveryOnly) {
                        list = list.filter((c) => {
                            const r = String(c.role_title || 'Motoboy').toLowerCase()
                            return r.includes('motoboy') || r.includes('entregador') || r.includes('delivery')
                        })
                    }
                    if (roleFilter) {
                        list = list.filter((c) => String(c.role_title || 'Motoboy').toLowerCase() === roleFilter)
                    }
                    list.sort((a, b) => Number(Boolean(b.is_default)) - Number(Boolean(a.is_default)) || a.id - b.id)
                    sendJson(res, 200, list)
                    return
                }
                if (req.method === 'POST') {
                    const name = body && typeof body.name === 'string' ? body.name.trim() : ''
                    if (name.length < 2) {
                        sendJson(res, 400, { msg: 'Nome do colaborador é obrigatório', status: 400 })
                        return
                    }
                    const isActive = body.is_active !== false
                    const wantsDefault = body.is_default === true
                    if (wantsDefault && !isActive) {
                        sendJson(res, 400, { msg: 'Não é possível definir um motoboy inativo como padrão', status: 400 })
                        return
                    }
                    if (wantsDefault) {
                        for (const c of state.couriers) c.is_default = false
                    }
                    const created = {
                        id: state.nextCourierId++,
                        name,
                        role_title: (body.role_title && String(body.role_title).trim()) || 'Motoboy',
                        daily_rate: roundMoneyMock(body.daily_rate || 0),
                        phone: body.phone || null,
                        notes: body.notes || null,
                        is_active: isActive,
                        is_default: wantsDefault,
                        total_deliveries: 0,
                        total_fees_count: 0,
                        total_received_amount: 0,
                    }
                    state.couriers.push(created)
                    sendJson(res, 201, enrichMockCollaborator(created, null))
                    return
                }
            }

            const courierWorkLogIdMatch = cleanPath.match(/^\/couriers\/(\d+)\/work-logs\/(\d+)$/)
            if (courierWorkLogIdMatch) {
                if (!requireAdmin()) return
                if (!Array.isArray(state.courierWorkLogs)) state.courierWorkLogs = []
                const cid = Number(courierWorkLogIdMatch[1])
                const lid = Number(courierWorkLogIdMatch[2])
                const idx = state.courierWorkLogs.findIndex((w) => Number(w.id) === lid && Number(w.courier_id) === cid)
                if (idx === -1) {
                    sendJson(res, 404, { msg: 'Lançamento de diária não encontrado', status: 404 })
                    return
                }
                if (req.method === 'PUT') {
                    const row = state.courierWorkLogs[idx]
                    if (body.work_date !== undefined) row.work_date = String(body.work_date).slice(0, 10)
                    if (body.daily_rate !== undefined) row.daily_rate = roundMoneyMock(body.daily_rate)
                    if (body.bonus_amount !== undefined) row.bonus_amount = roundMoneyMock(body.bonus_amount)
                    if (body.notes !== undefined) row.notes = body.notes || null
                    sendJson(res, 200, row)
                    return
                }
                if (req.method === 'DELETE') {
                    state.courierWorkLogs.splice(idx, 1)
                    sendJson(res, 200, { msg: 'Lançamento de diária removido com sucesso', deleted_id: lid })
                    return
                }
            }

            const courierWorkLogsMatch = cleanPath.match(/^\/couriers\/(\d+)\/work-logs$/)
            if (courierWorkLogsMatch) {
                if (!requireAdmin()) return
                if (!Array.isArray(state.courierWorkLogs)) state.courierWorkLogs = []
                if (!state.nextWorkLogId) state.nextWorkLogId = 1
                const cid = Number(courierWorkLogsMatch[1])
                const colab = state.couriers.find((x) => Number(x.id) === cid)
                if (!colab) {
                    sendJson(res, 404, { msg: 'Colaborador não encontrado', status: 404 })
                    return
                }
                if (req.method === 'GET') {
                    sendJson(res, 200, state.courierWorkLogs.filter((w) => Number(w.courier_id) === cid))
                    return
                }
                if (req.method === 'POST') {
                    const wd = String((body && body.work_date) || toBrtDateStr(new Date())).slice(0, 10)
                    if (state.courierWorkLogs.some((w) => Number(w.courier_id) === cid && String(w.work_date) === wd)) {
                        sendJson(res, 409, { msg: 'Este colaborador já possui presença registrada nessa data.', status: 409 })
                        return
                    }
                    const created = {
                        id: state.nextWorkLogId++,
                        courier_id: cid,
                        work_date: wd,
                        daily_rate:
                            body && body.daily_rate !== undefined && body.daily_rate !== ''
                                ? roundMoneyMock(body.daily_rate)
                                : roundMoneyMock(colab.daily_rate || 0),
                        bonus_amount: roundMoneyMock((body && body.bonus_amount) || 0),
                        notes: (body && body.notes) || null,
                    }
                    state.courierWorkLogs.push(created)
                    sendJson(res, 201, created)
                    return
                }
            }

            const courierPaymentIdMatch = cleanPath.match(/^\/couriers\/(\d+)\/payments\/(\d+)$/)
            if (req.method === 'DELETE' && courierPaymentIdMatch) {
                if (!requireAdmin()) return
                if (!Array.isArray(state.courierPayments)) state.courierPayments = []
                const cid = Number(courierPaymentIdMatch[1])
                const pid = Number(courierPaymentIdMatch[2])
                const idx = state.courierPayments.findIndex((p) => Number(p.id) === pid && Number(p.courier_id) === cid)
                if (idx === -1) {
                    sendJson(res, 404, { msg: 'Pagamento de colaborador não encontrado', status: 404 })
                    return
                }
                state.courierPayments.splice(idx, 1)
                sendJson(res, 200, { msg: 'Pagamento removido com sucesso', deleted_id: pid })
                return
            }

            const courierPaymentsMatch = cleanPath.match(/^\/couriers\/(\d+)\/payments$/)
            if (courierPaymentsMatch) {
                if (!requireAdmin()) return
                if (!Array.isArray(state.courierPayments)) state.courierPayments = []
                if (!state.nextCourierPaymentId) state.nextCourierPaymentId = 1
                const cid = Number(courierPaymentsMatch[1])
                const colab = state.couriers.find((x) => Number(x.id) === cid)
                if (!colab) {
                    sendJson(res, 404, { msg: 'Colaborador não encontrado', status: 404 })
                    return
                }
                if (req.method === 'GET') {
                    sendJson(res, 200, state.courierPayments.filter((p) => Number(p.courier_id) === cid))
                    return
                }
                if (req.method === 'POST') {
                    const amount = roundMoneyMock(body && body.amount)
                    if (amount <= 0) {
                        sendJson(res, 400, { msg: 'Valor do pagamento inválido', status: 400 })
                        return
                    }
                    const created = {
                        id: state.nextCourierPaymentId++,
                        courier_id: cid,
                        payment_date: String((body && body.payment_date) || toBrtDateStr(new Date())).slice(0, 10),
                        amount,
                        payment_method: (body && body.payment_method) || 'Dinheiro',
                        notes: (body && body.notes) || null,
                    }
                    state.courierPayments.push(created)
                    sendJson(res, 201, created)
                    return
                }
            }

            const courierToggleMatch = cleanPath.match(/^\/couriers\/(\d+)\/toggle$/)
            if (req.method === 'PATCH' && courierToggleMatch) {
                if (!requireAdmin()) return
                const cid = Number(courierToggleMatch[1])
                const c = state.couriers.find((x) => Number(x.id) === cid)
                if (!c) {
                    sendJson(res, 404, { msg: 'Motoboy não encontrado', status: 404 })
                    return
                }
                const nextActive = typeof body?.is_active === 'boolean' ? body.is_active : !(c.is_active !== false)
                c.is_active = nextActive
                if (!nextActive) c.is_default = false
                sendJson(res, 200, c)
                return
            }

            const courierDefaultMatch = cleanPath.match(/^\/couriers\/(\d+)\/default$/)
            if (req.method === 'PATCH' && courierDefaultMatch) {
                if (!requireAdmin()) return
                const cid = Number(courierDefaultMatch[1])
                const c = state.couriers.find((x) => Number(x.id) === cid)
                if (!c) {
                    sendJson(res, 404, { msg: 'Motoboy não encontrado', status: 404 })
                    return
                }
                const wantsDefault = typeof body?.is_default === 'boolean' ? body.is_default : true
                if (wantsDefault && c.is_active === false) {
                    sendJson(res, 400, { msg: 'Não é possível definir um motoboy inativo como padrão', status: 400 })
                    return
                }
                if (wantsDefault) {
                    for (const item of state.couriers) item.is_default = false
                }
                c.is_default = wantsDefault
                sendJson(res, 200, c)
                return
            }

            const courierMatch = cleanPath.match(/^\/couriers\/(\d+)$/)
            if (courierMatch) {
                if (!requireAdmin()) return
                const cid = Number(courierMatch[1])
                const idx = state.couriers.findIndex((x) => Number(x.id) === cid)
                if (idx === -1) {
                    sendJson(res, 404, { msg: 'Motoboy não encontrado', status: 404 })
                    return
                }
                if (req.method === 'GET') {
                    const parsedUrl = new URL(req.url || cleanPath, 'http://localhost')
                    recalculateMockCourierTotals()
                    const deliveries = state.orders
                        .filter((o) => Number(o.courier_id) === cid)
                        .map((o) => ({
                            id: o.id,
                            order_date: o.order_date,
                            status: o.status,
                            order_type: o.order_type,
                            delivery_fee: Number(o.delivery_fee || 0),
                            delivery_fee_to_be_arranged: Boolean(o.delivery_fee_to_be_arranged),
                            total_amount: Number(o.total_amount || 0),
                            delivery_address: o.delivery_address || null,
                            neighborhood: o.deliveryAddressRecord ? o.deliveryAddressRecord.bairro : null,
                        }))
                    const workLogs = (state.courierWorkLogs || []).filter((w) => Number(w.courier_id) === cid)
                    const payments = (state.courierPayments || []).filter((p) => Number(p.courier_id) === cid)
                    sendJson(res, 200, {
                        ...enrichMockCollaborator(state.couriers[idx], parsedUrl),
                        deliveries,
                        work_logs: workLogs,
                        payments,
                    })
                    return
                }
                if (req.method === 'PUT') {
                    const c = state.couriers[idx]
                    const nextActive = body.is_active !== undefined ? Boolean(body.is_active) : c.is_active !== false
                    let nextDefault = body.is_default !== undefined ? Boolean(body.is_default) : Boolean(c.is_default)
                    if (!nextActive && body.is_default === true) {
                        sendJson(res, 400, { msg: 'Não é possível definir um motoboy inativo como padrão', status: 400 })
                        return
                    }
                    if (!nextActive) nextDefault = false
                    if (nextDefault) {
                        for (const item of state.couriers) {
                            if (Number(item.id) !== cid) item.is_default = false
                        }
                    }
                    if (body.name !== undefined) c.name = String(body.name).trim()
                    if (body.role_title !== undefined) c.role_title = String(body.role_title).trim() || 'Motoboy'
                    if (body.daily_rate !== undefined) c.daily_rate = roundMoneyMock(body.daily_rate)
                    if (body.phone !== undefined) c.phone = body.phone || null
                    if (body.notes !== undefined) c.notes = body.notes || null
                    c.is_active = nextActive
                    c.is_default = nextDefault
                    sendJson(res, 200, enrichMockCollaborator(c, null))
                    return
                }
                if (req.method === 'DELETE') {
                    for (const o of state.orders) {
                        if (Number(o.courier_id) === cid) o.courier_id = null
                    }
                    state.couriers.splice(idx, 1)
                    sendJson(res, 200, { msg: 'Colaborador removido com sucesso', deleted_id: cid })
                    return
                }
            }

            const unitMatch = cleanPath.match(/^\/units\/(\d+)$/)
            if (unitMatch) {
                const unitId = Number(unitMatch[1])
                const idx = state.units.findIndex((u) => u.id === unitId)
                if (req.method === 'PUT') {
                    if (!requireAdmin()) return
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    state.units[idx] = { ...state.units[idx], ...body }
                    sendJson(res, 200, { msg: 'Alterado com sucesso', update: true })
                    return
                }
                if (req.method === 'DELETE') {
                    if (!requireAdmin()) return
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    state.units.splice(idx, 1)
                    sendJson(res, 200, { msg: 'Excluído' })
                    return
                }
            }

            // /pedidos e entregas WhatsApp
            if (req.method === 'GET' && cleanPath === '/pedidos') {
                const authUser = requireAuth()
                if (!authUser) return
                const parsedUrl = new URL(req.url || '/pedidos', 'http://localhost')
                const searchParam = (parsedUrl.searchParams.get('search') ?? parsedUrl.searchParams.get('q') ?? '').trim()
                const orderIdParam = (parsedUrl.searchParams.get('order_id') ?? parsedUrl.searchParams.get('id') ?? '').trim()
                const customerNameParam = (parsedUrl.searchParams.get('customer_name') ?? parsedUrl.searchParams.get('cliente') ?? '').trim()
                const dateParam = (parsedUrl.searchParams.get('date') ?? parsedUrl.searchParams.get('dia') ?? '').trim()
                const hoursParam = (parsedUrl.searchParams.get('hours') ?? parsedUrl.searchParams.get('horas') ?? '').trim()
                const historyParam = (parsedUrl.searchParams.get('include_history') ?? parsedUrl.searchParams.get('history') ?? '').trim().toLowerCase()
                const scopeParam = (parsedUrl.searchParams.get('scope') ?? '').trim().toLowerCase()

                if (dateParam && !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
                    sendJson(res, 400, { msg: 'Parâmetro date inválido: use o formato YYYY-MM-DD', status: 400 })
                    return
                }
                let parsedHours = null
                if (hoursParam) {
                    const numH = Number(hoursParam)
                    if (!/^\d+(?:\.\d+)?$/.test(hoursParam) || !Number.isFinite(numH) || numH <= 0 || numH > 8760) {
                        sendJson(res, 400, { msg: 'Parâmetro hours inválido: informe um número positivo até 8760', status: 400 })
                        return
                    }
                    parsedHours = numH
                }
                if (dateParam && parsedHours !== null) {
                    sendJson(res, 400, { msg: 'Informe apenas date ou hours, não ambos', status: 400 })
                    return
                }
                let parsedOrderId = null
                if (orderIdParam) {
                    parsedOrderId = extrairIdBuscaMock(orderIdParam)
                    if (!parsedOrderId) {
                        sendJson(res, 400, { msg: 'Parâmetro order_id inválido: informe um número inteiro positivo', status: 400 })
                        return
                    }
                }
                let includeHistory = null
                if (historyParam === 'true' || historyParam === '1') includeHistory = true
                else if (historyParam === 'false' || historyParam === '0') includeHistory = false
                else if (historyParam) {
                    sendJson(res, 400, { msg: 'Parâmetro include_history inválido: informe true ou false', status: 400 })
                    return
                }
                if (scopeParam && scopeParam !== 'today' && scopeParam !== 'all' && scopeParam !== 'history') {
                    sendJson(res, 400, { msg: 'Parâmetro scope inválido. Opções permitidas: today, all', status: 400 })
                    return
                }
                const normScope = scopeParam === 'history' ? 'all' : scopeParam
                if ((includeHistory === true && normScope === 'today') || (includeHistory === false && normScope === 'all')) {
                    sendJson(res, 400, { msg: 'Conflito entre os parâmetros include_history e scope', status: 400 })
                    return
                }

                const searchOrderId = searchParam ? extrairIdBuscaMock(searchParam) : null
                const nowRef = state.nowOverride instanceof Date
                    ? state.nowOverride
                    : (state.nowProvider ? state.nowProvider() : new Date())
                const todayBrt = toBrtDateStr(nowRef)

                let timeMode = 'today'
                if (dateParam) timeMode = 'date'
                else if (parsedHours !== null) timeMode = 'hours'
                else if (includeHistory === true || normScope === 'all') timeMode = 'all'
                else if (includeHistory === false || normScope === 'today') timeMode = 'today'
                else if (parsedOrderId || searchOrderId) timeMode = 'all'

                const tableFilterParam = (parsedUrl.searchParams.get('table_number') ?? parsedUrl.searchParams.get('mesa') ?? '').trim()
                const orderTypeParam = (parsedUrl.searchParams.get('order_type') ?? '').trim().toLowerCase()
                const paidParam = (parsedUrl.searchParams.get('paid') ?? parsedUrl.searchParams.get('pago') ?? '').trim().toLowerCase()
                const isPreorderParam = (parsedUrl.searchParams.get('is_preorder') ?? parsedUrl.searchParams.get('encomenda') ?? '').trim().toLowerCase()
                const preorderScopeParam = (parsedUrl.searchParams.get('preorder_scope') ?? '').trim().toLowerCase()

                const ALLOWED_PREORDER_SCOPES_MOCK = ['today', 'upcoming', 'active', 'all']
                if (preorderScopeParam && !ALLOWED_PREORDER_SCOPES_MOCK.includes(preorderScopeParam)) {
                    sendJson(res, 400, {
                        msg: `Parâmetro preorder_scope inválido. Opções permitidas: ${ALLOWED_PREORDER_SCOPES_MOCK.join(', ')}`,
                        status: 400,
                    })
                    return
                }
                if (isPreorderParam && !['true', 'false', '1', '0'].includes(isPreorderParam)) {
                    sendJson(res, 400, { msg: 'Parâmetro is_preorder inválido: informe true ou false', status: 400 })
                    return
                }

                let list =
                    authUser.role === 'admin'
                        ? [...state.orders]
                        : state.orders.filter((o) => o.customer_id === authUser.id)

                if (isPreorderParam === 'true' || isPreorderParam === '1' || preorderScopeParam) {
                    list = list.filter((o) => o.is_preorder === true)
                } else if (isPreorderParam === 'false' || isPreorderParam === '0') {
                    list = list.filter((o) => o.is_preorder !== true)
                }

                if (preorderScopeParam) {
                    const tomorrowBrt = addDaysMock(todayBrt, 1)
                    if (preorderScopeParam === 'today') {
                        list = list.filter((o) => {
                            if (o.status === 'Cancelado') return false
                            const opDay = toBrtDateStr(o.scheduled_for || o.order_date || o.createdAt || nowRef)
                            return opDay === todayBrt
                        })
                    } else if (preorderScopeParam === 'upcoming') {
                        list = list.filter((o) => {
                            if (o.status === 'Cancelado' || o.status === 'Entregue') return false
                            if (!o.scheduled_for) return false
                            return toBrtDateStr(o.scheduled_for) >= tomorrowBrt
                        })
                    } else if (preorderScopeParam === 'active') {
                        list = list.filter((o) => o.status !== 'Cancelado' && o.status !== 'Entregue')
                    }
                    list.sort((a, b) => {
                        const hasA = Boolean(a.scheduled_for)
                        const hasB = Boolean(b.scheduled_for)
                        if (hasA !== hasB) return hasA ? -1 : 1
                        if (hasA && hasB) {
                            const ta = new Date(a.scheduled_for).getTime()
                            const tb = new Date(b.scheduled_for).getTime()
                            if (ta !== tb) return ta - tb
                        }
                        return Number(a.id || 0) - Number(b.id || 0)
                    })
                } else if (timeMode === 'today' || timeMode === 'date') {
                    const targetBrt = timeMode === 'date' ? dateParam : todayBrt
                    list = list.filter(
                        (o) => toBrtDateStr(o.scheduled_for || o.order_date || o.createdAt || nowRef) === targetBrt
                    )
                } else if (timeMode === 'hours') {
                    const startMs = nowRef.getTime() - parsedHours * 60 * 60 * 1000
                    const endMs = nowRef.getTime() + 5000
                    list = list.filter((o) => {
                        const t = new Date(o.order_date || o.createdAt || nowRef).getTime()
                        return t >= startMs && t <= endMs
                    })
                }

                if (parsedOrderId) {
                    list = list.filter((o) => Number(o.id) === parsedOrderId)
                }
                if (customerNameParam) {
                    const tokens = extrairTokensFullTextMock(customerNameParam)
                    list = tokens.length === 0
                        ? []
                        : list.filter((o) => {
                            const owner = state.users.find((u) => u.id === o.customer_id)
                            return owner && textoCasaFullTextMock(owner.name, tokens)
                        })
                }
                if (searchParam) {
                    const tokens = extrairTokensFullTextMock(searchParam)
                    if (!searchOrderId && tokens.length === 0) {
                        list = []
                    } else {
                        list = list.filter((o) => {
                            if (searchOrderId && Number(o.id) === searchOrderId) return true
                            if (tokens.length === 0) return false
                            const owner = state.users.find((u) => u.id === o.customer_id)
                            return Boolean(owner && textoCasaFullTextMock(owner.name, tokens))
                        })
                    }
                }

                if (tableFilterParam) {
                    list = list.filter((o) => String(o.table_number || '') === tableFilterParam)
                }
                if (orderTypeParam) {
                    list = list.filter((o) => String(o.order_type || '') === orderTypeParam)
                }
                if (paidParam === 'true' || paidParam === '1') {
                    list = list.filter((o) => o.paid !== false)
                } else if (paidParam === 'false' || paidParam === '0') {
                    list = list.filter((o) => o.paid === false)
                }

                sendJson(res, 200, list.map(enriquecerPedido))
                return
            }

                if (req.method === 'POST' && cleanPath === '/pedidos') {
                const authUser = requireAuth()
                if (!authUser) return
                const hasPdvOnlyFields =
                    Boolean(body.customer) ||
                    Boolean(body.delivery_address_data) ||
                    (body.origin !== undefined && String(body.origin).toLowerCase() !== 'site')
                if (authUser.role !== 'admin' && hasPdvOnlyFields) {
                    sendJson(res, 403, { msg: 'Acesso negado: recurso exclusivo para administradores.', status: 403 })
                    return
                }
                if (authUser.role !== 'admin' && body.customer_id !== undefined && Number(body.customer_id) !== authUser.id) {
                    sendJson(res, 403, { msg: 'Acesso negado.', status: 403 })
                    return
                }

                let targetCustomerId =
                    authUser.role === 'admin' && body.customer_id !== undefined
                        ? Number(body.customer_id)
                        : authUser.id

                if (authUser.role === 'admin' && body.customer && body.customer_id === undefined) {
                    const custName = String(body.customer.name || '').trim()
                    const hasPhone =
                        body.customer.phone !== undefined &&
                        body.customer.phone !== null &&
                        String(body.customer.phone).trim() !== ''
                    const custPhone = hasPhone ? normalizePhone(body.customer.phone) : null
                    if (!custName || custName.length < 2 || (hasPhone && !isValidPhone(custPhone))) {
                        sendJson(res, 400, { msg: 'Dados do cliente inválidos para o pedido.', status: 400 })
                        return
                    }
                    let existingSilent = hasPhone ? state.users.find((u) => u.phone === custPhone) : null
                    if (!existingSilent) {
                        existingSilent = {
                            id: state.nextId++,
                            name: custName,
                            password: null,
                            cpf: null,
                            phone: custPhone,
                            address: null,
                            role: 'user',
                            addresses: [],
                        }
                        state.users.push(existingSilent)
                    }
                    targetCustomerId = existingSilent.id
                } else if (
                    authUser.role === 'admin' &&
                    body.origin === 'pdv' &&
                    body.customer_id === undefined
                ) {
                    const orderTypeForDefault = String(body.order_type || '').toLowerCase()
                    let defaultPdvName = 'Cliente Avulso'
                    if (orderTypeForDefault === 'dine_in') {
                        const rawTable = body.table_number ? String(body.table_number).trim() : ''
                        const formattedTable = /^\d+$/.test(rawTable) ? rawTable.padStart(2, '0') : rawTable
                        defaultPdvName = formattedTable ? `Mesa ${formattedTable}` : 'Cliente Mesa'
                    }
                    let defaultCustomer = state.users.find(
                        (u) => u.name === defaultPdvName && u.password === null && u.phone === null && u.role === 'user'
                    )
                    if (!defaultCustomer) {
                        defaultCustomer = {
                            id: state.nextId++,
                            name: defaultPdvName,
                            password: null,
                            cpf: null,
                            phone: null,
                            address: null,
                            role: 'user',
                            addresses: [],
                        }
                        state.users.push(defaultCustomer)
                    }
                    targetCustomerId = defaultCustomer.id
                }
                const preResolvedPaid =
                    body.paid !== undefined
                        ? Boolean(body.paid)
                        : (body.payment_method || body.paymentMethod) !== 'Não confirmada'
                if (authUser.role === 'admin' && body.require_open_cash_register === true && preResolvedPaid !== false) {
                    if (!state.cashRegisters.some((r) => r.status === 'open')) {
                        sendJson(res, 409, {
                            msg: 'Caixa fechado. Abra o caixa antes de registrar recebimentos ou movimentações no PDV.',
                            status: 409,
                        })
                        return
                    }
                }
                const isPreorder = body.is_preorder === true
                if (!state.storeOpen && authUser.role !== 'admin' && !isPreorder) {
                    sendJson(res, 403, {
                        msg:
                            state.storeClosedMessage ||
                            'O restaurante está fechado no momento. Você pode fazer uma encomenda, sujeita à confirmação do restaurante.',
                        code: 'RESTAURANT_CLOSED',
                        restaurant_open: false,
                        can_preorder: true,
                        status: 403,
                    })
                    return
                }
                const preorderNote =
                    typeof body.preorder_note === 'string' && body.preorder_note.trim()
                        ? body.preorder_note.trim().slice(0, 255)
                        : null
                let scheduledForIso = null
                if (body.scheduled_for !== undefined && body.scheduled_for !== null && body.scheduled_for !== '') {
                    let rawSched = String(body.scheduled_for).trim()
                    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(rawSched)) {
                        rawSched = `${rawSched.replace(' ', 'T')}-03:00`
                    }
                    const dtSched = new Date(rawSched)
                    if (Number.isNaN(dtSched.getTime())) {
                        sendJson(res, 400, { msg: 'Data e horário da encomenda inválidos', status: 400 })
                        return
                    }
                    if (!isPreorder) {
                        sendJson(res, 400, { msg: 'Data e horário agendados só podem ser informados em pedidos de encomenda.', status: 400 })
                        return
                    }
                    if (dtSched.getTime() < Date.now() - 5 * 60 * 1000) {
                        sendJson(res, 400, { msg: 'A data e o horário da encomenda devem estar no futuro.', status: 400 })
                        return
                    }
                    if (dtSched.getTime() > Date.now() + 366 * 24 * 60 * 60 * 1000) {
                        sendJson(res, 400, { msg: 'Data da encomenda muito distante: máximo de 365 dias à frente', status: 400 })
                        return
                    }
                    scheduledForIso = rawSched
                }
                const resolvedTypePreCheck = String(body.order_type ?? body.orderType ?? 'delivery').trim().toLowerCase()
                if (isPreorder && resolvedTypePreCheck === 'dine_in') {
                    sendJson(res, 400, { msg: 'Encomendas estão disponíveis apenas para Delivery ou Retirada.', status: 400 })
                    return
                }
                const isPdvOriginCreate = String(body.origin || '').trim().toLowerCase() === 'pdv'
                if (isPreorder && isPdvOriginCreate && !scheduledForIso) {
                    sendJson(res, 400, { msg: 'Informe a data e o horário da encomenda.', status: 400 })
                    return
                }
                const defaultMethodUnpaid =
                    body.paid === false || isPdvOriginCreate
                const metodo = body.payment_method || body.paymentMethod || (defaultMethodUnpaid ? 'Não confirmada' : 'Pix')
                const metodosAuto = new Set(['Dinheiro', 'Cartão Crédito', 'Cartão Débito', 'Cartão Crédito e Débito', 'Voucher'])
                let statusInicial = isPreorder
                    ? (authUser.role === 'admin' && isPdvOriginCreate ? 'Confirmado' : 'Pendente')
                    : (metodosAuto.has(metodo) ? 'Confirmado' : 'Pendente')
                if (authUser.role === 'admin' && body.status) {
                    statusInicial = body.status
                }

                const hasMultiItems = Array.isArray(body.order_items) && body.order_items.length > 0
                const hasLegacyItem = Boolean(body.order_items_id)
                const hasUnitItems = Array.isArray(body.unit_items) && body.unit_items.length > 0
                const hasAddonsReq = Array.isArray(body.addons) && body.addons.length > 0
                const resolvedTypePre = String(body.order_type ?? body.orderType ?? 'delivery').trim().toLowerCase()
                if (!hasMultiItems && !hasLegacyItem && !hasUnitItems && !hasAddonsReq) {
                    sendJson(res, 400, { msg: 'Dados para criação não fornecidos', status: 400 })
                    return
                }
                if (!hasMultiItems && !hasLegacyItem && !hasUnitItems && hasAddonsReq && resolvedTypePre === 'delivery') {
                    sendJson(res, 400, {
                        msg: 'Pedidos para entrega (delivery) exigem ao menos um combo, prato ou peça do cardápio além dos adicionais.',
                        status: 400,
                    })
                    return
                }

                const itensReq = hasMultiItems
                    ? body.order_items
                    : (hasLegacyItem
                        ? [{ menu_item_id: Number(body.order_items_id), quantity: Number(body.quantity || 1) }]
                        : [])

                let totalCalculado = 0
                const itensSalvos = []
                const deducoesEstoque = []
                for (const item of itensReq) {
                    const menu = state.menuItems.find((m) => m.id === Number(item.menu_item_id))
                    if (!menu) {
                        sendJson(res, 400, { msg: 'Cliente ou item do cardápio não encontrado', status: 400 })
                        return
                    }
                    const precoUnit = Number(menu.price)
                    const qtd = Number(item.quantity || 1)
                    if (menu.stock !== undefined && menu.stock !== null && Number(menu.stock) < qtd) {
                        sendJson(res, 400, {
                            msg: `Estoque insuficiente para "${menu.name}". Disponível: ${Number(menu.stock)}, solicitado: ${qtd}.`,
                            status: 400,
                        })
                        return
                    }
                    deducoesEstoque.push({ menu, qtd })
                    let extraUnitCust = 0
                    const custsSalvas = []
                    const isBigHot = ehBigHotMock(menu)
                    let handledBigHot = false
                    if (Array.isArray(item.customizations)) {
                        const groups = Array.isArray(menu.complement_groups) ? menu.complement_groups : []
                        for (const c of item.customizations) {
                            const ctype = String(c.customization_type || '')
                            if (isBigHot && ctype !== 'big_hot_jelly') {
                                sendJson(res, 400, { msg: 'O item "Big Hot" aceita apenas opções de geleia.', status: 400 })
                                return
                            }
                            if (ctype === 'big_hot_jelly') {
                                if (!isBigHot) {
                                    sendJson(res, 400, { msg: `O item "${menu.name}" não aceita seleção de geleia exclusiva do Big Hot`, status: 400 })
                                    return
                                }
                                if (handledBigHot) {
                                    sendJson(res, 400, { msg: 'Selecione apenas uma opção de geleia para o Big Hot', status: 400 })
                                    return
                                }
                                const rawOptId = c.selected_option_id ?? c.option_id ?? null
                                const rawOptVal = c.selected_option_name ?? c.option_name ?? c.value ?? ''
                                if (!rawOptId && ehSemGeleiaMock(rawOptVal)) {
                                    handledBigHot = true
                                    custsSalvas.push({
                                        group_id: null,
                                        group_label: 'Geleia',
                                        customization_type: 'big_hot_jelly',
                                        original_option_name: null,
                                        selected_option_id: null,
                                        selected_option_name: 'Sem geleia',
                                        quantity: 1,
                                        unit_price: 0,
                                        subtotal: 0,
                                    })
                                    continue
                                }
                                const jellyOpt = rawOptId
                                    ? state.catalogOptions.find((o) => Number(o.id) === Number(rawOptId) && o.type === 'big_hot_jelly')
                                    : state.catalogOptions.find(
                                          (o) => o.type === 'big_hot_jelly' && normalizarSemAcentoMock(o.name) === normalizarSemAcentoMock(rawOptVal)
                                      )
                                if (!jellyOpt) {
                                    sendJson(res, 400, { msg: 'Opção de geleia inválida para o Big Hot', status: 400 })
                                    return
                                }
                                if (jellyOpt.is_active === false) {
                                    sendJson(res, 400, { msg: `A opção "${jellyOpt.name}" está temporariamente pausada e não pode ser selecionada`, status: 400 })
                                    return
                                }
                                handledBigHot = true
                                const jPrice = Number(Number(jellyOpt.price || 0).toFixed(2))
                                extraUnitCust = Number((extraUnitCust + jPrice).toFixed(2))
                                custsSalvas.push({
                                    group_id: null,
                                    group_label: 'Geleia',
                                    customization_type: 'big_hot_jelly',
                                    original_option_name: null,
                                    selected_option_id: jellyOpt.id,
                                    selected_option_name: jellyOpt.name,
                                    quantity: 1,
                                    unit_price: jPrice,
                                    subtotal: jPrice,
                                })
                                continue
                            }
                            const grp = c.group_id ? groups.find((g) => Number(g.id) === Number(c.group_id)) : null
                            const optId = c.selected_option_id ?? c.option_id ?? null
                            const optObj = optId
                                ? state.catalogOptions.find((o) => Number(o.id) === Number(optId))
                                : (c.selected_option_name || c.option_name)
                                  ? state.catalogOptions.find(
                                        (o) => normalizarSemAcentoMock(o.name) === normalizarSemAcentoMock(c.selected_option_name || c.option_name)
                                    )
                                  : null
                            let cSub = 0
                            let cUnit = 0
                            let cQty = Number(c.quantity || (grp ? grp.piece_count : 1) || 1)
                            if (ctype === 'paid_group_topping' && grp) {
                                cUnit = grp.extra_unit_price != null ? Number(grp.extra_unit_price) : Number((optObj && optObj.price) || 1)
                                cQty = Number(grp.piece_count || 1)
                                cSub = Number((cUnit * cQty).toFixed(2))
                                extraUnitCust = Number((extraUnitCust + cSub).toFixed(2))
                            } else if (ctype === 'extra_piece' && optObj) {
                                cUnit = Number(optObj.price || 1)
                                cSub = Number((cUnit * cQty).toFixed(2))
                                extraUnitCust = Number((extraUnitCust + cSub).toFixed(2))
                            } else if (ctype === 'yakisoba_flavor') {
                                const normCat = normalizarSemAcentoMock(menu.category || '')
                                const normName = normalizarSemAcentoMock(menu.name || '')
                                const rawFlav = String(c.value || c.selected_option_name || c.option_name || '').replace(/^\s*sabor\s*:\s*/i, '')
                                const normFlav = normalizarSemAcentoMock(rawFlav)
                                if ((normCat === 'yakisoba' || normCat === 'yakisobas') && !normName.includes('familia')) {
                                    if (normName.includes('pequeno') && (normFlav === 'carne' || normFlav === 'misto')) {
                                        cUnit = 2.0
                                    } else if ((normName.includes('medio') || normName.includes('grande')) && normFlav === 'carne') {
                                        cUnit = 2.0
                                    } else if ((normName.includes('medio') || normName.includes('grande')) && normFlav === 'misto') {
                                        cUnit = 4.0
                                    }
                                    cSub = Number(cUnit.toFixed(2))
                                    extraUnitCust = Number((extraUnitCust + cSub).toFixed(2))
                                }
                            }
                            custsSalvas.push({
                                group_id: grp ? grp.id : null,
                                group_label: grp ? grp.label : null,
                                customization_type: ctype,
                                original_option_name: grp && grp.default_option_id ? (state.catalogOptions.find((o) => o.id === grp.default_option_id)?.name || null) : null,
                                selected_option_id: optObj ? optObj.id : null,
                                selected_option_name: ctype === 'yakisoba_flavor' ? (String(c.value || c.selected_option_name || c.option_name || '').replace(/^\s*sabor\s*:\s*/i, '').trim() || null) : (optObj ? optObj.name : (c.selected_option_name || c.option_name || null)),
                                quantity: cQty,
                                unit_price: cUnit,
                                subtotal: cSub,
                            })
                        }
                    }
                    if (isBigHot && !handledBigHot) {
                        const activeJellies = state.catalogOptions.filter(
                            (o) => o.type === 'big_hot_jelly' && o.is_active !== false
                        )
                        if (activeJellies.length > 0) {
                            sendJson(res, 400, {
                                msg: 'Selecione uma opção de geleia ou "Sem geleia" para o Big Hot',
                                status: 400,
                            })
                            return
                        }
                        custsSalvas.push({
                            group_id: null,
                            group_label: 'Geleia',
                            customization_type: 'big_hot_jelly',
                            original_option_name: null,
                            selected_option_id: null,
                            selected_option_name: 'Sem geleia',
                            quantity: 1,
                            unit_price: 0,
                            subtotal: 0,
                        })
                    }
                    const precoFinalUnit = Number((precoUnit + extraUnitCust).toFixed(2))
                    const subtotal = Number((precoFinalUnit * qtd).toFixed(2))
                    totalCalculado = Number((totalCalculado + subtotal).toFixed(2))
                    itensSalvos.push({
                        id: itensSalvos.length + 1,
                        menu_item_id: Number(menu.id),
                        quantity: qtd,
                        unit_price: precoFinalUnit,
                        subtotal,
                        notes: typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim().slice(0, 255) : null,
                        customizations: custsSalvas,
                        menuItem: {
                            id: menu.id,
                            name: menu.name,
                            category: menu.category,
                            ingredients: menu.ingredients || null,
                            price: precoUnit,
                        },
                    })
                }

                const unitItensSalvos = []
                if (hasUnitItems) {
                    const qtdPorUnitId = new Map()
                    const mapaUnitPorId = new Map()
                    for (const unitReq of body.unit_items) {
                        const unit = state.units.find((u) => u.id === Number(unitReq.unit_id))
                        if (!unit) {
                            sendJson(res, 400, { msg: 'Peça unitária do combo não encontrada', status: 400 })
                            return
                        }
                        if (unit.is_active === false) {
                            sendJson(res, 400, {
                                msg: `A peça "${unit.name}" está temporariamente pausada e indisponível para pedidos.`,
                                status: 400,
                            })
                            return
                        }
                        const qtd = Number(unitReq.quantity || 1)
                        qtdPorUnitId.set(unit.id, (qtdPorUnitId.get(unit.id) || 0) + qtd)
                        mapaUnitPorId.set(unit.id, unit)
                        const precoUnit = Number(unit.price)
                        const subtotal = Number((precoUnit * qtd).toFixed(2))
                        totalCalculado = Number((totalCalculado + subtotal).toFixed(2))
                        unitItensSalvos.push({
                            unit_id: Number(unit.id),
                            name: unit.name,
                            category: unit.category,
                            quantity: qtd,
                            unit_price: precoUnit,
                            subtotal,
                        })
                    }
                    for (const [unitId, totalQtd] of qtdPorUnitId.entries()) {
                        const unit = mapaUnitPorId.get(unitId)
                        if (ehUnidadeHot(unit) && totalQtd % 5 !== 0) {
                            sendJson(res, 400, {
                                msg: `Peças Hot devem ser pedidas de 5 em 5 unidades. "${unit.name}" recebeu ${totalQtd} unidade(s).`,
                                status: 400,
                            })
                            return
                        }
                    }
                }

                const addonsSalvos = []
                if (Array.isArray(body.addons) && body.addons.length > 0) {
                    for (const addonReq of body.addons) {
                        const nomeRaw = String(addonReq && addonReq.name ? addonReq.name : '').trim()
                        const optById = addonReq && addonReq.catalog_option_id
                            ? state.catalogOptions.find((o) => Number(o.id) === Number(addonReq.catalog_option_id))
                            : null
                        const optByName = state.catalogOptions.find(
                            (o) => normalizarSemAcentoMock(o.name) === normalizarSemAcentoMock(nomeRaw)
                        )
                        const resolvedOpt = optById || optByName
                        const precoAddon = resolvedOpt ? Number(resolvedOpt.price) : ADDON_CATALOG[nomeRaw]
                        if (precoAddon === undefined || (resolvedOpt && resolvedOpt.is_active === false)) {
                            sendJson(res, 400, { msg: 'Adicional inválido ou não disponível no cardápio', status: 400 })
                            return
                        }
                        const qtd = Number(addonReq.quantity || 1)
                        const subtotal = Number((precoAddon * qtd).toFixed(2))
                        totalCalculado = Number((totalCalculado + subtotal).toFixed(2))
                        addonsSalvos.push({
                            catalog_option_id: resolvedOpt ? resolvedOpt.id : null,
                            name: resolvedOpt ? resolvedOpt.name : nomeRaw,
                            quantity: qtd,
                            unit_price: precoAddon,
                            subtotal,
                        })
                    }
                }

                let resolvedOrderType = 'delivery'
                const hasExplicitType = body.order_type !== undefined || body.orderType !== undefined
                if (hasExplicitType) {
                    const rawType = String(body.order_type ?? body.orderType ?? '').trim().toLowerCase()
                    if (!['delivery', 'pickup', 'dine_in'].includes(rawType)) {
                        sendJson(res, 400, { msg: 'Tipo de pedido inválido. Opções permitidas: delivery, pickup, dine_in', status: 400 })
                        return
                    }
                    resolvedOrderType = rawType
                }

                const hasAddressIdInput = body.address_id !== undefined && body.address_id !== null
                const hasInlineAddressInput = authUser.role === 'admin' && body.delivery_address_data && typeof body.delivery_address_data === 'object'
                const isPdvAdminOrder = authUser.role === 'admin' && body.origin === 'pdv'
                if (hasExplicitType && resolvedOrderType === 'delivery' && !hasAddressIdInput && !hasInlineAddressInput && !isPdvAdminOrder) {
                    sendJson(res, 400, { msg: 'Selecione um endereço de entrega para pedidos de Delivery', status: 400 })
                    return
                }

                let resolvedAddressId = null
                let resolvedDeliveryFee = 0
                let deliveryFeeToBeArranged = false
                let resolvedDeliveryAddress = null
                const resolvedTableNumber =
                    resolvedOrderType === 'dine_in' && body.table_number
                        ? String(body.table_number).trim().slice(0, 20)
                        : null

                if (resolvedOrderType === 'delivery' && (hasAddressIdInput || hasInlineAddressInput)) {
                    let selectedAddress = null
                    if (hasAddressIdInput) {
                        selectedAddress = state.addresses.find((a) => a.id === Number(body.address_id))
                        if (!selectedAddress || Number(selectedAddress.customer_id) !== Number(targetCustomerId)) {
                            sendJson(res, 403, { msg: 'Acesso negado: endereço não pertence ao cliente.', status: 403 })
                            return
                        }
                    } else {
                        const inline = body.delivery_address_data
                        const cleanCep = cleanDigits(inline.CEP ?? inline.cep)
                        const viaMock = CEP_MOCK_CATALOG[cleanCep] || null
                        selectedAddress = {
                            id: state.nextAddressId++,
                            customer_id: targetCustomerId,
                            name: inline.name || 'Principal',
                            CEP: cleanCep,
                            estado: String(inline.estado || (viaMock ? viaMock.estado : 'ES')).trim().toUpperCase(),
                            rua: String(inline.rua || (viaMock ? viaMock.rua : '')).trim(),
                            numero_casa: String(inline.numero_casa || '').trim(),
                            bairro: String(inline.bairro || (viaMock ? viaMock.bairro : '')).trim(),
                            cidade: String(inline.cidade || (viaMock ? viaMock.cidade : '')).trim(),
                            referencia: inline.referencia || null,
                        }
                        if (!cleanCep || !selectedAddress.rua || !selectedAddress.numero_casa || !selectedAddress.bairro || !selectedAddress.cidade) {
                            sendJson(res, 400, { msg: 'Todos os campos obrigatórios do endereço (CEP, estado, rua, numero_casa, bairro, cidade) devem ser informados', status: 400 })
                            return
                        }
                        state.addresses.push(selectedAddress)
                        const ownerUser = state.users.find((u) => u.id === targetCustomerId)
                        if (ownerUser) {
                            ownerUser.address = `${selectedAddress.rua}, ${selectedAddress.numero_casa} - ${selectedAddress.bairro}, ${selectedAddress.cidade}/${selectedAddress.estado}`
                        }
                    }
                    resolvedAddressId = Number(selectedAddress.id)
                    const refPart = selectedAddress.referencia ? ` (${selectedAddress.referencia})` : ''
                    resolvedDeliveryAddress = `[${selectedAddress.name || 'Principal'}] ${selectedAddress.rua}, ${selectedAddress.numero_casa} - ${selectedAddress.bairro}, ${selectedAddress.cidade}/${selectedAddress.estado} - CEP ${selectedAddress.CEP}${refPart}`
                    const feeRes = resolveMockDeliveryFee({
                        cidade: selectedAddress.cidade,
                        bairro: selectedAddress.bairro,
                    })
                    if (feeRes.covered) {
                        resolvedDeliveryFee = Number(Number(feeRes.fee).toFixed(2))
                        deliveryFeeToBeArranged = false
                    } else {
                        resolvedDeliveryFee = 0
                        deliveryFeeToBeArranged = true
                    }
                }

                if (authUser.role === 'admin' && resolvedOrderType === 'delivery' && body.delivery_fee !== undefined) {
                    const parsedFee = body.delivery_fee === null || body.delivery_fee === '' ? 0 : Number(body.delivery_fee)
                    if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 10000) {
                        sendJson(res, 400, { msg: 'Taxa de entrega inválida: informe um valor entre 0 e 10000', status: 400 })
                        return
                    }
                    resolvedDeliveryFee = Number(parsedFee.toFixed(2))
                    deliveryFeeToBeArranged =
                        body.delivery_fee_to_be_arranged !== undefined ? Boolean(body.delivery_fee_to_be_arranged) : false
                }

                const resolveMockDiscount = ({ itemsSubtotal, deliveryFee = 0, discountType, discountValue }) => {
                    if (discountValue === undefined || discountValue === null || discountValue === '') {
                        return { discountAmount: 0, finalTotalAmount: Number((itemsSubtotal + deliveryFee).toFixed(2)) }
                    }
                    let rawVal = discountValue
                    if (typeof rawVal === 'string') {
                        rawVal = rawVal.replace(/R\$|%/gi, '').replace(/\s+/g, '').replace(',', '.')
                    }
                    const numVal = Number(rawVal)
                    if (!Number.isFinite(numVal) || numVal < 0 || numVal > 100000) {
                        return { error: 'Valor de desconto inválido.' }
                    }
                    if (numVal === 0) {
                        return { discountAmount: 0, finalTotalAmount: Number((itemsSubtotal + deliveryFee).toFixed(2)) }
                    }
                    const rawType = String(discountType || 'amount').trim().toLowerCase()
                    let normType = null
                    if (['amount', 'fixed', 'valor', 'reais', 'r$'].includes(rawType)) normType = 'amount'
                    if (['percent', 'percentage', 'porcentagem', '%'].includes(rawType)) normType = 'percent'
                    if (!normType) {
                        return { error: 'Tipo de desconto inválido. Use valor (amount) ou porcentagem (percent).' }
                    }
                    let discountAmount = 0
                    if (normType === 'percent') {
                        if (numVal > 100) {
                            return { error: 'Porcentagem de desconto inválida: informe entre 0% e 100%.' }
                        }
                        discountAmount = Number(((itemsSubtotal * numVal) / 100).toFixed(2))
                    } else {
                        discountAmount = Number(numVal.toFixed(2))
                    }
                    const grossTotal = Number((itemsSubtotal + deliveryFee).toFixed(2))
                    const finalTotalAmount = Number((grossTotal - discountAmount).toFixed(2))
                    if (discountAmount > grossTotal || finalTotalAmount < 0.01) {
                        return { error: 'O desconto não pode zerar ou superar o valor do pedido (mínimo R$ 0,01).' }
                    }
                    return { discountAmount, finalTotalAmount }
                }

                if (authUser.role !== 'admin' && (body.discount_value !== undefined || body.discount_type !== undefined)) {
                    sendJson(res, 403, { msg: 'Acesso negado: apenas administradores podem aplicar descontos.', status: 403 })
                    return
                }
                const discRes = resolveMockDiscount({
                    itemsSubtotal: totalCalculado,
                    deliveryFee: resolvedDeliveryFee,
                    discountType: body.discount_type,
                    discountValue: body.discount_value,
                })
                if (discRes.error) {
                    sendJson(res, 400, { msg: discRes.error, status: 400 })
                    return
                }
                const resolvedDiscountAmount = discRes.discountAmount
                const finalTotalAmount = discRes.finalTotalAmount

                if (body.payments !== undefined && statusInicial !== 'Cancelado') {
                    const valRes = validarPagamentosMock(body.payments, finalTotalAmount)
                    if (valRes.error) {
                        sendJson(res, 400, { msg: valRes.error, status: 400 })
                        return
                    }
                }

                for (const d of deducoesEstoque) {
                    if (d.menu.stock !== undefined && d.menu.stock !== null) {
                        d.menu.stock = Math.max(0, Number(d.menu.stock) - d.qtd)
                    }
                }

                let resolvedChangeFor = null
                if (body.change_for !== undefined && body.change_for !== null && body.change_for !== '') {
                    const numChange = Number(body.change_for)
                    if (!Number.isFinite(numChange) || numChange <= 0) {
                        sendJson(res, 400, { msg: 'Valor para troco inválido', status: 400 })
                        return
                    }
                    if (metodo !== 'Dinheiro') {
                        sendJson(res, 400, { msg: 'Troco só pode ser informado para pagamento em Dinheiro', status: 400 })
                        return
                    }
                    if (numChange < finalTotalAmount) {
                        sendJson(res, 400, { msg: 'Valor para troco deve ser maior ou igual ao total do pedido', status: 400 })
                        return
                    }
                    resolvedChangeFor = Number(numChange.toFixed(2))
                }

                const estimatedDeliveryAt =
                    statusInicial === 'Confirmado' && !isPreorder
                        ? new Date(Date.now() + state.printerConfig.default_delivery_minutes * 60 * 1000).toISOString()
                        : null

                const targetUser = state.users.find((u) => u.id === targetCustomerId)
                const hasTargetPhone = Boolean(targetUser && targetUser.phone)
                const resolvedPaid = body.paid !== undefined ? Boolean(body.paid) : true
                const resolvedOrigin = authUser.role === 'admin' && body.origin ? String(body.origin).toLowerCase() : 'site'
                let whatsappStatus = hasTargetPhone ? 'pending' : 'skipped'
                let whatsappError = null
                if (hasTargetPhone && statusInicial === 'Confirmado') {
                    if (state.botReady) {
                        whatsappStatus = 'sent'
                    } else {
                        whatsappStatus = 'failed'
                        whatsappError = 'Bot desconectado. Verifique a leitura do QR Code no container bot.'
                    }
                }

                const skipAutoPrintCreate = authUser.role === 'admin' && body.skip_auto_print === true
                const preorderOutsideWindowCreate =
                    isPreorder &&
                    Boolean(scheduledForIso) &&
                    new Date(scheduledForIso).getTime() - Date.now() > 60 * 60 * 1000
                const willAutoPrintCreate =
                    statusInicial === 'Confirmado' &&
                    state.printerOnline &&
                    !skipAutoPrintCreate &&
                    !preorderOutsideWindowCreate
                let resolvedCourierId = null
                let resolvedCourierName = authUser.role === 'admin' && body.courier_name ? String(body.courier_name).trim() : null
                if (resolvedOrderType === 'delivery') {
                    if (authUser.role === 'admin' && body.courier_id !== undefined) {
                        if (body.courier_id !== null && body.courier_id !== '') {
                            const cObj = state.couriers.find((c) => Number(c.id) === Number(body.courier_id))
                            if (!cObj) {
                                sendJson(res, 400, { msg: 'Motoboy não encontrado', status: 400 })
                                return
                            }
                            resolvedCourierId = Number(cObj.id)
                            resolvedCourierName = cObj.name
                        } else {
                            resolvedCourierId = null
                        }
                    } else if (body.courier_id === undefined) {
                        const defCourier = state.couriers.find((c) => c.is_default === true && c.is_active !== false)
                        if (defCourier) {
                            resolvedCourierId = Number(defCourier.id)
                            resolvedCourierName = defCourier.name
                        }
                    }
                } else {
                    resolvedCourierId = null
                    resolvedCourierName = null
                }

                const novoPedido = {
                    id: state.nextOrderId++,
                    customer_id: targetCustomerId,
                    address_id: resolvedAddressId,
                    order_items_id: itensSalvos.length > 0 ? itensSalvos[0].menu_item_id : null,
                    total_amount: finalTotalAmount,
                    discount_amount: resolvedDiscountAmount,
                    delivery_fee: resolvedDeliveryFee,
                    delivery_fee_to_be_arranged: deliveryFeeToBeArranged,
                    delivery_address: resolvedDeliveryAddress,
                    order_type: resolvedOrderType,
                    table_number: resolvedTableNumber,
                    status: statusInicial,
                    origin: resolvedOrigin,
                    whatsapp_status: whatsappStatus,
                    whatsapp_error: whatsappError,
                    payment_method: metodo,
                    paid: resolvedPaid,
                    paid_at: resolvedPaid ? new Date().toISOString() : null,
                    notes: body.notes ?? null,
                    is_preorder: isPreorder,
                    scheduled_for: scheduledForIso,
                    preorder_note: preorderNote,
                    change_for: resolvedChangeFor,
                    courier_id: resolvedCourierId,
                    courier_name: resolvedCourierName,
                    estimated_delivery_at: estimatedDeliveryAt,
                    kitchen_printed_at: willAutoPrintCreate ? new Date().toISOString() : null,
                    delivery_printed_at: willAutoPrintCreate && resolvedOrderType !== 'dine_in' ? new Date().toISOString() : null,
                    last_print_error: null,
                    order_date: new Date().toISOString(),
                    order_items: itensSalvos,
                    unit_items: unitItensSalvos,
                    addons: addonsSalvos,
                    order_addons: addonsSalvos,
                }
                state.orders.push(novoPedido)
                recalculateMockCourierTotals()
                if (resolvedPaid && statusInicial !== 'Cancelado') {
                    const openReg = state.cashRegisters.find((r) => r.status === 'open')
                    registrarPagamentosCaixaMock(openReg, novoPedido.id, finalTotalAmount, metodo, body.payments, authUser.name)
                }
                if (hasTargetPhone && statusInicial === 'Confirmado' && state.botReady) {
                    const waConfirmKey = `${novoPedido.id}:whatsapp:confirmation`
                    if (!state.dispatchLocks.has(waConfirmKey)) {
                        state.dispatchLocks.add(waConfirmKey)
                        state.sentWhatsApp.push({
                            orderId: novoPedido.id,
                            type: 'confirmation',
                            phone: targetUser.phone,
                        })
                    }
                }
                if (willAutoPrintCreate) {
                    const autoTypes = resolvedOrderType === 'dine_in' ? ['kitchen'] : ['kitchen', 'delivery']
                    for (const t of autoTypes) {
                        state.dispatchLocks.add(`${novoPedido.id}:print:${t}`)
                        state.sentPrints.push({
                            orderId: novoPedido.id,
                            ticketType: t,
                            reprint: false,
                            isAddition: false,
                            paid: resolvedPaid,
                            payment_method: resolvedPaid ? metodo : 'Não confirmada',
                        })
                    }
                }
                sendJson(res, 201, enriquecerPedido(novoPedido))
                return
            }

            if (req.method === 'GET' && cleanPath === '/pedidos/stream') {
                const authUser = requireAdmin()
                if (!authUser) return
                res.writeHead(200, {
                    'Content-Type': 'text/event-stream; charset=utf-8',
                    'Cache-Control': 'no-cache, no-transform',
                    Connection: 'keep-alive',
                    'X-Accel-Buffering': 'no',
                })
                if (typeof res.flushHeaders === 'function') res.flushHeaders()
                const clientObj = { adminId: authUser.id, res }
                state.sseClients.add(clientObj)
                state.sseSeq += 1
                res.write(`retry: 3000\n\n`)
                res.write(
                    `id: ${state.sseSeq}\nevent: connected\ndata: ${JSON.stringify({
                        type: 'connected',
                        printerOnline: Boolean(state.printerOnline),
                        connectedCount: state.sseClients.size,
                        timestamp: new Date().toISOString(),
                    })}\n\n`
                )
                res.on('close', () => {
                    state.sseClients.delete(clientObj)
                })
                return
            }

            if (req.method === 'GET' && cleanPath === '/pedidos/dashboard') {
                if (!requireAdmin()) return
                const parsedDashUrl = new URL(req.url || '/pedidos/dashboard', 'http://localhost')
                const periodParam = parsedDashUrl.searchParams.get('period') || 'today'
                const dateParam = parsedDashUrl.searchParams.get('date') || null
                let startParam = parsedDashUrl.searchParams.get('start_date') || null
                let endParam = parsedDashUrl.searchParams.get('end_date') || null
                const rawChurnParam = parsedDashUrl.searchParams.get('churn_days')
                let churnDays = 25
                if (rawChurnParam !== null && String(rawChurnParam).trim() !== '') {
                    const parsedChurn = Number(String(rawChurnParam).trim())
                    if (!/^\d+$/.test(String(rawChurnParam).trim()) || parsedChurn < 7 || parsedChurn > 180) {
                        sendJson(res, 400, { msg: 'Parâmetro churn_days inválido: informe um inteiro entre 7 e 180', status: 400 })
                        return
                    }
                    churnDays = parsedChurn
                }
                const todayStr = toBrtDateStr(new Date())

                if (startParam && endParam && startParam > endParam) {
                    sendJson(res, 400, { msg: 'Data inicial não pode ser maior que a data final', status: 400 })
                    return
                }
                if (startParam && !endParam) endParam = startParam
                if (!startParam && endParam) startParam = endParam
                if (periodParam === 'custom' && !startParam && !endParam && !dateParam) {
                    sendJson(res, 400, { msg: 'Informe start_date e/ou end_date para o período personalizado', status: 400 })
                    return
                }

                let startStr = todayStr
                let endStr = todayStr
                let filterLabel = 'Hoje'
                let effectivePeriod = periodParam

                if (startParam && endParam) {
                    startStr = startParam
                    endStr = endParam
                    if (startStr === endStr) {
                        effectivePeriod = 'date'
                        filterLabel = `Data ${fmtBrDateMock(startStr)}`
                    } else {
                        effectivePeriod = 'custom'
                        filterLabel = `${fmtBrDateMock(startStr)} até ${fmtBrDateMock(endStr)}`
                    }
                } else if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
                    startStr = dateParam
                    endStr = dateParam
                    filterLabel = `Data ${fmtBrDateMock(dateParam)}`
                    effectivePeriod = 'date'
                } else if (periodParam === '7d') {
                    startStr = addDaysMock(todayStr, -6)
                    filterLabel = 'Últimos 7 dias'
                } else if (periodParam === '30d') {
                    startStr = addDaysMock(todayStr, -29)
                    filterLabel = 'Últimos 30 dias'
                } else if (periodParam === 'this_month') {
                    startStr = `${todayStr.slice(0, 8)}01`
                    endStr = todayStr
                    filterLabel = 'Este mês'
                } else if (periodParam === 'last_month') {
                    const [y, m] = todayStr.split('-').map(Number)
                    const firstPrev = new Date(Date.UTC(y, m - 2, 1))
                    const lastPrev = new Date(Date.UTC(firstPrev.getUTCFullYear(), firstPrev.getUTCMonth() + 1, 0))
                    startStr = firstPrev.toISOString().slice(0, 10)
                    endStr = lastPrev.toISOString().slice(0, 10)
                    filterLabel = 'Mês anterior'
                } else if (periodParam === 'all') {
                    startStr = null
                    endStr = null
                    filterLabel = 'Todo o período'
                }

                const mkBucket = () => ({
                    valid_orders: 0,
                    confirmed_orders: 0,
                    total_revenue: 0,
                    confirmed_revenue: 0,
                    ifood_revenue: 0,
                    ifood_entries_count: 0,
                    ifood_registers_count: 0,
                    consolidated_revenue: 0,
                    consolidated_confirmed_revenue: 0,
                    total_delivery_fees: 0,
                    confirmed_delivery_fees: 0,
                    confirmed_delivery_fees_count: 0,
                    confirmed_delivery_tba_count: 0,
                    confirmed_delivery_orders: 0,
                    total_discounts: 0,
                    confirmed_discounts: 0,
                    average_ticket: 0,
                    confirmed_average_ticket: 0,
                    pending_orders: 0,
                    pending_revenue: 0,
                    preorder_count: 0,
                    canceled_orders: 0,
                })
                const todaySum = mkBucket()
                const periodSum = mkBucket()
                const payMap = new Map()
                const courierMapDash = new Map()
                const itemMap = new Map()
                const dailyMap = new Map()
                const originSummary = {
                    site: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
                    pdv: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
                    whatsapp: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
                }
                const orderTypeSummary = {
                    delivery: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
                    pickup: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
                    dine_in: { count: 0, total: 0, confirmed_count: 0, confirmed_total: 0, percentage: 0 },
                }

                const accBucket = (b, order) => {
                    if (order.status === 'Cancelado') {
                        b.canceled_orders += 1
                        return false
                    }
                    const amt = Number(order.total_amount || 0)
                    const fee = Number(order.delivery_fee || 0)
                    const disc = Number(order.discount_amount || 0)
                    b.valid_orders += 1
                    b.total_revenue = roundMoneyMock(b.total_revenue + amt)
                    b.total_delivery_fees = roundMoneyMock(b.total_delivery_fees + fee)
                    b.total_discounts = roundMoneyMock(b.total_discounts + disc)
                    if (order.status === 'Pendente') {
                        b.pending_orders += 1
                        b.pending_revenue = roundMoneyMock(b.pending_revenue + amt)
                    } else {
                        b.confirmed_orders += 1
                        b.confirmed_revenue = roundMoneyMock(b.confirmed_revenue + amt)
                        b.confirmed_discounts = roundMoneyMock(b.confirmed_discounts + disc)
                        if ((order.order_type || 'delivery') === 'delivery') {
                            b.confirmed_delivery_orders += 1
                            if (fee > 0) {
                                b.confirmed_delivery_fees_count += 1
                                b.confirmed_delivery_fees = roundMoneyMock(b.confirmed_delivery_fees + fee)
                            } else if (order.delivery_fee_to_be_arranged) {
                                b.confirmed_delivery_tba_count += 1
                            }
                        }
                    }
                    if (order.is_preorder) b.preorder_count += 1
                    return true
                }

                const recentStartStr = addDaysMock(todayStr, -6)
                const applyRecency = !['today', '7d', 'date', 'custom'].includes(effectivePeriod)

                for (const order of state.orders) {
                    const ordDateStr = toBrtDateStr(order.order_date || order.createdAt || new Date())
                    if (ordDateStr === todayStr) {
                        accBucket(todaySum, order)
                    }
                    const inPeriod = !startStr || !endStr || (ordDateStr >= startStr && ordDateStr <= endStr)
                    if (!inPeriod) continue

                    let dBucket = dailyMap.get(ordDateStr)
                    if (!dBucket) {
                        dBucket = { date_brt: ordDateStr, ...mkBucket() }
                        dailyMap.set(ordDateStr, dBucket)
                    }
                    accBucket(dBucket, order)

                    if (!accBucket(periodSum, order)) continue

                    const isPending = order.status === 'Pendente'
                    const amt = Number(order.total_amount || 0)

                    const metodo = order.payment_method || 'Não informado'
                    const pEntry = payMap.get(metodo) || { method: metodo, count: 0, total: 0 }
                    pEntry.count += 1
                    pEntry.total = roundMoneyMock(pEntry.total + amt)
                    payMap.set(metodo, pEntry)

                    const origKey = originSummary[order.origin] ? order.origin : 'site'
                    originSummary[origKey].count += 1
                    originSummary[origKey].total = roundMoneyMock(originSummary[origKey].total + amt)
                    if (!isPending) {
                        originSummary[origKey].confirmed_count += 1
                        originSummary[origKey].confirmed_total = roundMoneyMock(originSummary[origKey].confirmed_total + amt)
                    }

                    const typeKey = orderTypeSummary[order.order_type] ? order.order_type : 'delivery'
                    orderTypeSummary[typeKey].count += 1
                    orderTypeSummary[typeKey].total = roundMoneyMock(orderTypeSummary[typeKey].total + amt)
                    if (!isPending) {
                        orderTypeSummary[typeKey].confirmed_count += 1
                        orderTypeSummary[typeKey].confirmed_total = roundMoneyMock(orderTypeSummary[typeKey].confirmed_total + amt)
                    }

                    if (!isPending && typeKey === 'delivery') {
                        const cid = order.courier_id ? Number(order.courier_id) : null
                        const cObj = cid ? state.couriers.find((c) => Number(c.id) === cid) : null
                        const cKey = cid ? `id:${cid}` : 'unassigned'
                        const cEntry = courierMapDash.get(cKey) || {
                            courier_id: cid,
                            name: (cObj && cObj.name) || order.courier_name || 'Sem motoboy atribuído',
                            is_default: Boolean(cObj && cObj.is_default),
                            deliveries_count: 0,
                            fees_count: 0,
                            total_fees: 0,
                            tba_count: 0,
                        }
                        cEntry.deliveries_count += 1
                        const feeVal = Math.max(0, Number(order.delivery_fee || 0))
                        if (feeVal > 0) {
                            cEntry.fees_count += 1
                            cEntry.total_fees = roundMoneyMock(cEntry.total_fees + feeVal)
                        } else if (order.delivery_fee_to_be_arranged) {
                            cEntry.tba_count += 1
                        }
                        courierMapDash.set(cKey, cEntry)
                    }

                    const isRecent = ordDateStr >= recentStartStr && ordDateStr <= todayStr
                    const orderItems = Array.isArray(order.order_items) ? order.order_items : []
                    const qtyByMid = new Map()
                    const revByMid = new Map()
                    for (const oi of orderItems) {
                        const menuId = Number(oi.menu_item_id)
                        if (!menuId) continue
                        const menu = state.menuItems.find((m) => Number(m.id) === menuId) || {}
                        const qty = Number(oi.quantity || 1)
                        const sub = Number(oi.subtotal || Number(oi.unit_price || menu.price || 0) * qty)
                        qtyByMid.set(menuId, (qtyByMid.get(menuId) || 0) + qty)
                        revByMid.set(menuId, roundMoneyMock((revByMid.get(menuId) || 0) + sub))
                    }
                    for (const [menuId, qtyInOrd] of qtyByMid.entries()) {
                        const menu = state.menuItems.find((m) => Number(m.id) === menuId) || {}
                        const cur = itemMap.get(menuId) || {
                            menu_item_id: menuId,
                            name: menu.name || `Item #${menuId}`,
                            category: menu.category || 'Cardápio',
                            is_combo: isComboItemMock(menu),
                            in_stock: menu.stock === undefined || menu.stock === null ? true : Number(menu.stock) > 0,
                            total_quantity: 0,
                            order_count: 0,
                            total_revenue: 0,
                            confirmed_quantity: 0,
                            confirmed_order_count: 0,
                            confirmed_revenue: 0,
                            pending_quantity: 0,
                            _damped: 0,
                            _rOrders: 0,
                            _rDamped: 0,
                        }
                        const rev = revByMid.get(menuId) || 0
                        cur.total_quantity += qtyInOrd
                        cur.order_count += 1
                        cur.total_revenue = roundMoneyMock(cur.total_revenue + rev)
                        if (isPending) {
                            cur.pending_quantity += qtyInOrd
                        } else {
                            const damped = qtyWeightMock(qtyInOrd)
                            cur.confirmed_quantity += qtyInOrd
                            cur.confirmed_order_count += 1
                            cur.confirmed_revenue = roundMoneyMock(cur.confirmed_revenue + rev)
                            cur._damped += damped
                            if (isRecent) { cur._rOrders += 1; cur._rDamped += damped }
                        }
                        itemMap.set(menuId, cur)
                    }
                }

                const finAvg = (b) => {
                    b.average_ticket = b.valid_orders > 0 ? roundMoneyMock(b.total_revenue / b.valid_orders) : 0
                    b.confirmed_average_ticket = b.confirmed_orders > 0 ? roundMoneyMock(b.confirmed_revenue / b.confirmed_orders) : 0
                    b.consolidated_revenue = roundMoneyMock(Number(b.total_revenue || 0) + Number(b.ifood_revenue || 0))
                    b.consolidated_confirmed_revenue = roundMoneyMock(Number(b.confirmed_revenue || 0) + Number(b.ifood_revenue || 0))
                }

                // Consolida entradas iFood exclusivamente de caixas já fechados
                const todayIfoodRegs = new Set()
                const periodIfoodRegs = new Set()
                const dailyIfoodRegs = new Map()
                const closedIfoodMap = new Map()
                for (const mov of state.cashMovements) {
                    if (!mov || mov.is_reversed || mov.direction !== 'in') continue
                    if (String(mov.payment_method || '').trim().toLowerCase() !== 'ifood') continue
                    const reg = state.cashRegisters.find((r) => Number(r.id) === Number(mov.cash_register_id))
                    if (!reg || reg.status !== 'closed') continue
                    const amt = roundMoneyMock(Number(mov.amount || 0))
                    if (amt <= 0) continue
                    const closedAtIso = reg.closed_at || mov.createdAt || new Date().toISOString()
                    const closedDateStr = toBrtDateStr(closedAtIso)
                    if (closedDateStr === todayStr) {
                        todaySum.ifood_revenue = roundMoneyMock(todaySum.ifood_revenue + amt)
                        todaySum.ifood_entries_count += 1
                        todayIfoodRegs.add(Number(reg.id))
                    }
                    const inPeriod = !startStr || !endStr || (closedDateStr >= startStr && closedDateStr <= endStr)
                    if (!inPeriod) continue
                    periodSum.ifood_revenue = roundMoneyMock(periodSum.ifood_revenue + amt)
                    periodSum.ifood_entries_count += 1
                    periodIfoodRegs.add(Number(reg.id))

                    let dBucket = dailyMap.get(closedDateStr)
                    if (!dBucket) {
                        dBucket = { date_brt: closedDateStr, ...mkBucket() }
                        dailyMap.set(closedDateStr, dBucket)
                    }
                    dBucket.ifood_revenue = roundMoneyMock(dBucket.ifood_revenue + amt)
                    dBucket.ifood_entries_count += 1
                    if (!dailyIfoodRegs.has(closedDateStr)) dailyIfoodRegs.set(closedDateStr, new Set())
                    dailyIfoodRegs.get(closedDateStr).add(Number(reg.id))
                    dBucket.ifood_registers_count = dailyIfoodRegs.get(closedDateStr).size

                    let regEntry = closedIfoodMap.get(Number(reg.id))
                    if (!regEntry) {
                        regEntry = {
                            cash_register_id: Number(reg.id),
                            closed_at: closedAtIso,
                            closed_date_brt: closedDateStr,
                            opened_by_name: String(reg.opened_by_name || 'Admin'),
                            entries_count: 0,
                            total: 0,
                            entries: [],
                        }
                        closedIfoodMap.set(Number(reg.id), regEntry)
                    }
                    regEntry.entries_count += 1
                    regEntry.total = roundMoneyMock(regEntry.total + amt)
                    regEntry.entries.push({
                        id: Number(mov.id),
                        description: String(mov.description || 'Repasse iFood'),
                        amount: amt,
                        created_at: mov.createdAt || closedAtIso,
                    })
                }
                todaySum.ifood_registers_count = todayIfoodRegs.size
                periodSum.ifood_registers_count = periodIfoodRegs.size
                finAvg(todaySum)
                finAvg(periodSum)

                const closedIfoodRegisters = Array.from(closedIfoodMap.values()).sort((a, b) =>
                    b.closed_at > a.closed_at ? 1 : b.closed_at < a.closed_at ? -1 : b.cash_register_id - a.cash_register_id
                )

                for (const k of Object.keys(originSummary)) {
                    originSummary[k].percentage = periodSum.valid_orders > 0 ? Number(((originSummary[k].count / periodSum.valid_orders) * 100).toFixed(1)) : 0
                }
                originSummary.ifood = {
                    count: periodSum.ifood_entries_count,
                    total: periodSum.ifood_revenue,
                    confirmed_count: periodSum.ifood_entries_count,
                    confirmed_total: periodSum.ifood_revenue,
                    registers_count: periodSum.ifood_registers_count,
                    percentage: 0,
                    revenue_share: periodSum.consolidated_revenue > 0 ? Number(((periodSum.ifood_revenue / periodSum.consolidated_revenue) * 100).toFixed(1)) : 0,
                }
                for (const k of Object.keys(orderTypeSummary)) {
                    orderTypeSummary[k].percentage = periodSum.valid_orders > 0 ? Number(((orderTypeSummary[k].count / periodSum.valid_orders) * 100).toFixed(1)) : 0
                }

                const paymentMethods = Array.from(payMap.values())
                    .sort((a, b) => b.count - a.count || b.total - a.total)
                    .map((entry) => ({
                        ...entry,
                        percentage: periodSum.valid_orders > 0 ? Number(((entry.count / periodSum.valid_orders) * 100).toFixed(1)) : 0,
                    }))

                const allItems = Array.from(itemMap.values()).map((it) => {
                    const popScore = scoreMock(it.confirmed_order_count, it._damped, it._rOrders, it._rDamped, applyRecency)
                    const { _damped, _rOrders, _rDamped, ...clean } = it
                    return { ...clean, popularity_score: popScore }
                })
                const sortItems = (a, b) => b.popularity_score - a.popularity_score || b.confirmed_revenue - a.confirmed_revenue || b.total_quantity - a.total_quantity
                const attachShare = (list) => {
                    const sumConf = list.reduce((acc, i) => acc + i.confirmed_quantity, 0)
                    const denom = sumConf > 0 ? sumConf : list.reduce((acc, i) => acc + i.total_quantity, 0)
                    return list.map((i) => ({
                        ...i,
                        share_percent: denom > 0 ? Number((((sumConf > 0 ? i.confirmed_quantity : i.total_quantity) / denom) * 100).toFixed(1)) : 0,
                    }))
                }

                const popularCombos = attachShare(allItems.filter((i) => i.is_combo).sort(sortItems)).slice(0, 20)
                const popularItems = attachShare([...allItems].sort(sortItems)).slice(0, 50)
                const dailySales = Array.from(dailyMap.values())
                    .map((d) => { finAvg(d); return d })
                    .sort((a, b) => (b.date_brt > a.date_brt ? 1 : b.date_brt < a.date_brt ? -1 : 0))
                let daysCount = dailySales.length
                if (startStr && endStr) {
                    const sMs = Date.parse(`${startStr}T00:00:00Z`)
                    const eMs = Date.parse(`${endStr}T00:00:00Z`)
                    daysCount = Math.max(1, Math.round((eMs - sMs) / 86400000) + 1)
                }

                sendJson(res, 200, {
                    restaurant_open: Boolean(state.storeOpen),
                    today: { date_brt: todayStr, ...todaySum },
                    period: { filter: effectivePeriod, label: filterLabel, start_date_brt: startStr, end_date_brt: endStr, days_count: daysCount, apply_recency_bonus: applyRecency, ...periodSum },
                    payment_methods: paymentMethods,
                    popular_combos: popularCombos,
                    popular_items: popularItems,
                    origins: originSummary,
                    order_types: orderTypeSummary,
                    daily_sales: dailySales,
                    ifood: {
                        today_total: todaySum.ifood_revenue,
                        today_entries_count: todaySum.ifood_entries_count,
                        today_registers_count: todaySum.ifood_registers_count,
                        period_total: periodSum.ifood_revenue,
                        period_entries_count: periodSum.ifood_entries_count,
                        period_registers_count: periodSum.ifood_registers_count,
                        closed_registers: closedIfoodRegisters,
                    },
                    motoboy_fees: {
                        today_fees_count: todaySum.confirmed_delivery_fees_count,
                        today_total_amount: todaySum.confirmed_delivery_fees,
                        today_tba_count: todaySum.confirmed_delivery_tba_count,
                        today_deliveries_count: todaySum.confirmed_delivery_orders,
                        period_fees_count: periodSum.confirmed_delivery_fees_count,
                        period_total_amount: periodSum.confirmed_delivery_fees,
                        period_tba_count: periodSum.confirmed_delivery_tba_count,
                        period_deliveries_count: periodSum.confirmed_delivery_orders,
                        by_courier: Array.from(courierMapDash.values()),
                    },
                    marketing_insights: state.marketingInsightsOverride
                        ? (typeof state.marketingInsightsOverride === 'function'
                            ? state.marketingInsightsOverride({ period: effectivePeriod, churnDays })
                            : state.marketingInsightsOverride)
                        : {
                            neighborhoods: [],
                            popular_units: [],
                            popular_customizations: [],
                            peak_hours: [],
                            peak_hour: null,
                            weekdays: [],
                            peak_weekday: null,
                            customer_crm: {
                                churn_days_threshold: churnDays,
                                vip_customers: [],
                                churn_risk_customers: [],
                                silent_accounts: { total_count: 0, customers: [] },
                            },
                        },
                })
                return
            }

            if (req.method === 'PATCH' && cleanPath === '/pedidos/despachar-ultimo') {
                if (!requireAdmin()) return
                if (!state.botReady) {
                    sendJson(res, 503, { msg: 'Cliente do WhatsApp ainda não está pronto para enviar mensagens.', status: 503 })
                    return
                }
                const pendente = [...state.orders]
                    .reverse()
                    .find((o) => !['Saiu para entrega', 'Entregue', 'Cancelado'].includes(o.status))
                if (!pendente) {
                    sendJson(res, 404, { msg: 'Não há pedidos pendentes.', status: 404 })
                    return
                }
                pendente.status = 'Saiu para entrega'
                const owner = state.users.find((u) => u.id === pendente.customer_id)
                state.sentDispatches.push({ orderId: pendente.id, phone: owner ? owner.phone : null })
                sendJson(res, 200, { msg: `Pedido #${pendente.id} liberado.`, orderId: pendente.id, status: pendente.status })
                return
            }

            const trackMatch = cleanPath.match(/^\/pedidos\/(\d+)\/acompanhar-whatsapp$/)
            if (req.method === 'POST' && trackMatch) {
                const authUser = requireAuth()
                if (!authUser) return
                const orderId = Number(trackMatch[1])
                const order = state.orders.find((o) => o.id === orderId)
                if (!order) {
                    sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                    return
                }
                if (order.customer_id !== authUser.id && authUser.role !== 'admin') {
                    sendJson(res, 403, { msg: 'Acesso negado.', status: 403 })
                    return
                }
                if (order.status === 'Cancelado') {
                    sendJson(res, 400, { msg: `O pedido #${orderId} está cancelado.`, status: 400 })
                    return
                }
                if (!state.botReady) {
                    sendJson(res, 503, { msg: 'Cliente do WhatsApp ainda não está pronto para enviar mensagens.', status: 503 })
                    return
                }
                const owner = state.users.find((u) => u.id === order.customer_id)
                state.sentOrders.push({
                    orderId: order.id,
                    phone: owner ? owner.phone : null,
                    status: order.status,
                    notes: order.notes || '',
                })
                sendJson(res, 200, { msg: `Resumo do pedido #${order.id} enviado!`, orderId: order.id })
                return
            }

            const dispatchMatch = cleanPath.match(/^\/pedidos\/(\d+)\/despachar$/)
            if (req.method === 'PATCH' && dispatchMatch) {
                if (!requireAdmin()) return
                const orderId = Number(dispatchMatch[1])
                const order = state.orders.find((o) => o.id === orderId)
                if (!order) {
                    sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                    return
                }
                if (order.status === 'Cancelado') {
                    sendJson(res, 400, { msg: `O pedido #${orderId} está cancelado.`, status: 400 })
                    return
                }
                if (order.status === 'Saiu para entrega' || order.status === 'Entregue') {
                    sendJson(res, 400, { msg: `O pedido #${orderId} já foi liberado para entrega.`, status: 400 })
                    return
                }
                if (!state.botReady) {
                    sendJson(res, 503, { msg: 'Cliente do WhatsApp ainda não está pronto para enviar mensagens.', status: 503 })
                    return
                }
                order.status = 'Saiu para entrega'
                const owner = state.users.find((u) => u.id === order.customer_id)
                state.sentDispatches.push({ orderId: order.id, phone: owner ? owner.phone : null })
                sendJson(res, 200, { msg: `Pedido #${order.id} liberado.`, orderId: order.id, status: order.status })
                return
            }

            const orderMatch = cleanPath.match(/^\/pedidos\/(\d+)$/)
            if (orderMatch) {
                const authUser = requireAuth()
                if (!authUser) return
                const orderId = Number(orderMatch[1])
                const idx = state.orders.findIndex((o) => o.id === orderId)
                if (req.method === 'GET') {
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    if (state.orders[idx].customer_id !== authUser.id && authUser.role !== 'admin') {
                        sendJson(res, 403, { msg: 'Acesso negado.', status: 403 })
                        return
                    }
                    sendJson(res, 200, enriquecerPedido(state.orders[idx]))
                    return
                }
                if (req.method === 'PUT') {
                    if (authUser.role !== 'admin') {
                        sendJson(res, 403, { msg: 'Acesso negado.', status: 403 })
                        return
                    }
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    const prevStatus = state.orders[idx].status
                    if (prevStatus === 'Cancelado' && body.status && body.status !== 'Cancelado') {
                        sendJson(res, 400, { msg: 'Pedidos cancelados não podem ser reabertos', status: 400 })
                        return
                    }
                    const nextPayload = { ...body }
                    const prevOrder = state.orders[idx]
                    const effectiveType = nextPayload.order_type !== undefined
                        ? String(nextPayload.order_type).trim().toLowerCase()
                        : (prevOrder.order_type || 'delivery')
                    if (!['delivery', 'pickup', 'dine_in'].includes(effectiveType)) {
                        sendJson(res, 400, { msg: 'Tipo de pedido inválido. Opções permitidas: delivery, pickup, dine_in', status: 400 })
                        return
                    }
                    const effectiveIsPreorderPut =
                        nextPayload.is_preorder !== undefined ? Boolean(nextPayload.is_preorder) : Boolean(prevOrder.is_preorder)
                    if (effectiveIsPreorderPut && effectiveType === 'dine_in') {
                        sendJson(res, 400, { msg: 'Encomendas estão disponíveis apenas para Delivery ou Retirada.', status: 400 })
                        return
                    }
                    if (nextPayload.is_preorder === false) {
                        nextPayload.scheduled_for = null
                        nextPayload.preorder_note = null
                    } else if (nextPayload.scheduled_for !== undefined && nextPayload.scheduled_for !== null && nextPayload.scheduled_for !== '') {
                        let rawPutSched = String(nextPayload.scheduled_for).trim()
                        if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(rawPutSched)) {
                            rawPutSched = `${rawPutSched.replace(' ', 'T')}-03:00`
                        }
                        const dtPutSched = new Date(rawPutSched)
                        if (Number.isNaN(dtPutSched.getTime())) {
                            sendJson(res, 400, { msg: 'Data e horário da encomenda inválidos', status: 400 })
                            return
                        }
                        const prevSchedMs = prevOrder.scheduled_for ? new Date(prevOrder.scheduled_for).getTime() : null
                        const sameTs = prevSchedMs !== null && Math.abs(prevSchedMs - dtPutSched.getTime()) < 1000
                        if (!sameTs && dtPutSched.getTime() < Date.now() - 5 * 60 * 1000) {
                            sendJson(res, 400, { msg: 'A data e o horário da encomenda devem estar no futuro.', status: 400 })
                            return
                        }
                        nextPayload.scheduled_for = rawPutSched
                    }
                    if (effectiveType === 'pickup' || effectiveType === 'dine_in') {
                        nextPayload.delivery_fee = 0
                        nextPayload.delivery_fee_to_be_arranged = false
                        if (nextPayload.total_amount === undefined && Number(prevOrder.delivery_fee || 0) > 0) {
                            nextPayload.total_amount = Number(Math.max(0.01, Number(prevOrder.total_amount || 0) - Number(prevOrder.delivery_fee || 0)).toFixed(2))
                        }
                    } else if (nextPayload.delivery_fee !== undefined) {
                        const rawFee = nextPayload.delivery_fee === null || nextPayload.delivery_fee === '' ? 0 : Number(nextPayload.delivery_fee)
                        if (!Number.isFinite(rawFee) || rawFee < 0 || rawFee > 10000) {
                            sendJson(res, 400, { msg: 'Taxa de entrega inválida: informe um valor entre 0 e 10000', status: 400 })
                            return
                        }
                        const nextFee = Number(rawFee.toFixed(2))
                        nextPayload.delivery_fee = nextFee
                        if (nextPayload.delivery_fee_to_be_arranged === undefined) {
                            nextPayload.delivery_fee_to_be_arranged = false
                        }
                        if (nextPayload.total_amount === undefined) {
                            const prevFee = Number(prevOrder.delivery_fee || 0)
                            nextPayload.total_amount = Number(Math.max(0.01, Number(prevOrder.total_amount || 0) - prevFee + nextFee).toFixed(2))
                        }
                    }
                    if (Array.isArray(nextPayload.order_items) && nextPayload.order_items.length > 0) {
                        const nextItemsReq = nextPayload.order_items
                        delete nextPayload.order_items
                        const oldItems = Array.isArray(prevOrder.order_items) ? prevOrder.order_items : []
                        const oldSubtotal = oldItems.reduce((s, r) => s + Number(r.subtotal || 0), 0)
                        let newSubtotal = 0
                        const nextItemsBuilt = []
                        for (const reqIt of nextItemsReq) {
                            const menu = state.menuItems.find((m) => m.id === Number(reqIt.menu_item_id))
                            if (!menu) {
                                sendJson(res, 400, { msg: 'Item do cardápio não encontrado', status: 400 })
                                return
                            }
                            const qty = Number(reqIt.quantity || 1)
                            const unitPrice = Number(menu.price || 0)
                            let extraCustPut = 0
                            const custsPut = []
                            if (Array.isArray(reqIt.customizations)) {
                                const groups = Array.isArray(menu.complement_groups) ? menu.complement_groups : []
                                for (const c of reqIt.customizations) {
                                    const ctype = String(c.customization_type || '')
                                    const grp = c.group_id ? groups.find((g) => Number(g.id) === Number(c.group_id)) : null
                                    const optId = c.selected_option_id ?? c.option_id ?? null
                                    const optObj = optId
                                        ? state.catalogOptions.find((o) => Number(o.id) === Number(optId))
                                        : null
                                    let cSub = 0
                                    let cUnit = 0
                                    let cQty = Number(c.quantity || (grp ? grp.piece_count : 1) || 1)
                                    if (ctype === 'paid_group_topping' && grp) {
                                        cUnit = grp.extra_unit_price != null ? Number(grp.extra_unit_price) : Number((optObj && optObj.price) || 1)
                                        cQty = Number(grp.piece_count || 1)
                                        cSub = Number((cUnit * cQty).toFixed(2))
                                        extraCustPut = Number((extraCustPut + cSub).toFixed(2))
                                    } else if (ctype === 'extra_piece' && optObj) {
                                        cUnit = Number(optObj.price || 1)
                                        cSub = Number((cUnit * cQty).toFixed(2))
                                        extraCustPut = Number((extraCustPut + cSub).toFixed(2))
                                    } else if (ctype === 'yakisoba_flavor') {
                                        const normCat = normalizarSemAcentoMock(menu.category || '')
                                        const normName = normalizarSemAcentoMock(menu.name || '')
                                        const rawFlav = String(c.value || c.selected_option_name || c.option_name || '').replace(/^\s*sabor\s*:\s*/i, '')
                                        const normFlav = normalizarSemAcentoMock(rawFlav)
                                        if ((normCat === 'yakisoba' || normCat === 'yakisobas') && !normName.includes('familia')) {
                                            if (normName.includes('pequeno') && (normFlav === 'carne' || normFlav === 'misto')) {
                                                cUnit = 2.0
                                            } else if ((normName.includes('medio') || normName.includes('grande')) && normFlav === 'carne') {
                                                cUnit = 2.0
                                            } else if ((normName.includes('medio') || normName.includes('grande')) && normFlav === 'misto') {
                                                cUnit = 4.0
                                            }
                                            cSub = Number(cUnit.toFixed(2))
                                            extraCustPut = Number((extraCustPut + cSub).toFixed(2))
                                        }
                                    }
                                    custsPut.push({
                                        group_id: grp ? grp.id : null,
                                        group_label: grp ? grp.label : null,
                                        customization_type: ctype,
                                        selected_option_id: optObj ? optObj.id : null,
                                        selected_option_name: ctype === 'yakisoba_flavor'
                                            ? String(c.value || c.selected_option_name || c.option_name || '').replace(/^\s*sabor\s*:\s*/i, '').trim() || null
                                            : (optObj ? optObj.name : (c.selected_option_name || c.option_name || null)),
                                        quantity: cQty,
                                        unit_price: cUnit,
                                        subtotal: cSub,
                                    })
                                }
                            }
                            const finalUnitPrice = Number((unitPrice + extraCustPut).toFixed(2))
                            const sub = Number((finalUnitPrice * qty).toFixed(2))
                            newSubtotal = Number((newSubtotal + sub).toFixed(2))
                            nextItemsBuilt.push({
                                id: nextItemsBuilt.length + 1,
                                menu_item_id: Number(menu.id),
                                quantity: qty,
                                unit_price: finalUnitPrice,
                                subtotal: sub,
                                notes: typeof reqIt.notes === 'string' && reqIt.notes.trim() ? reqIt.notes.trim().slice(0, 255) : null,
                                customizations: custsPut,
                                menuItem: {
                                    id: menu.id,
                                    name: menu.name,
                                    category: menu.category,
                                    ingredients: menu.ingredients || null,
                                    price: unitPrice,
                                },
                            })
                        }
                        nextPayload.order_items = nextItemsBuilt
                        nextPayload.order_items_id = nextItemsBuilt[0].menu_item_id
                        if (body.total_amount === undefined) {
                            const baseTotal =
                                nextPayload.total_amount !== undefined
                                    ? Number(nextPayload.total_amount)
                                    : Number(prevOrder.total_amount || 0) + Number(prevOrder.discount_amount || 0)
                            nextPayload.total_amount = oldItems.length > 0
                                ? Number(Math.max(0.01, baseTotal - oldSubtotal + newSubtotal).toFixed(2))
                                : Number(Math.max(0.01, newSubtotal + Number(nextPayload.delivery_fee !== undefined ? nextPayload.delivery_fee : (prevOrder.delivery_fee || 0))).toFixed(2))
                        }
                    }
                    if (Array.isArray(body.addons)) {
                        const oldAddonsSub = (Array.isArray(prevOrder.addons) ? prevOrder.addons : []).reduce(
                            (s, a) => s + Number(a.subtotal || 0),
                            0
                        )
                        const nextAddonsBuilt = []
                        let newAddonsSub = 0
                        for (const a of body.addons) {
                            const optObj = a.catalog_option_id
                                ? state.catalogOptions.find((o) => Number(o.id) === Number(a.catalog_option_id))
                                : state.catalogOptions.find((o) => normalizarSemAcentoMock(o.name) === normalizarSemAcentoMock(a.name))
                            const uPrice = optObj ? Number(optObj.price) : Number(ADDON_CATALOG[a.name] || 0)
                            const qty = Number(a.quantity || 1)
                            const sub = Number((uPrice * qty).toFixed(2))
                            newAddonsSub = Number((newAddonsSub + sub).toFixed(2))
                            nextAddonsBuilt.push({
                                catalog_option_id: optObj ? optObj.id : null,
                                name: optObj ? optObj.name : a.name,
                                quantity: qty,
                                unit_price: uPrice,
                                subtotal: sub,
                            })
                        }
                        nextPayload.addons = nextAddonsBuilt
                        nextPayload.order_addons = nextAddonsBuilt
                        if (body.total_amount === undefined) {
                            const curBase =
                                nextPayload.total_amount !== undefined
                                    ? Number(nextPayload.total_amount)
                                    : Number(prevOrder.total_amount || 0) + Number(prevOrder.discount_amount || 0)
                            nextPayload.total_amount = Number(Math.max(0.01, curBase - oldAddonsSub + newAddonsSub).toFixed(2))
                        }
                    }
                    if (nextPayload.discount_value !== undefined || nextPayload.discount_type !== undefined) {
                        const effFee = Number(nextPayload.delivery_fee !== undefined ? nextPayload.delivery_fee : (prevOrder.delivery_fee || 0))
                        const itemsJaRecalculados = Array.isArray(nextPayload.order_items)
                        const curTotalBeforeDisc = itemsJaRecalculados
                            ? Number(nextPayload.total_amount)
                            : Number(nextPayload.total_amount !== undefined ? nextPayload.total_amount : Number(prevOrder.total_amount || 0)) + Number(prevOrder.discount_amount || 0)
                        const itemsSubForDisc = Math.max(0, Number((curTotalBeforeDisc - effFee).toFixed(2)))
                        let rawDVal = nextPayload.discount_value
                        if (typeof rawDVal === 'string') rawDVal = rawDVal.replace(/R\$|%/gi, '').replace(/\s+/g, '').replace(',', '.')
                        const numDVal = rawDVal === '' || rawDVal === null || rawDVal === undefined ? 0 : Number(rawDVal)
                        const rawDType = String(nextPayload.discount_type || 'amount').trim().toLowerCase()
                        const isPct = ['percent', 'percentage', 'porcentagem', '%'].includes(rawDType)
                        if (!Number.isFinite(numDVal) || numDVal < 0 || numDVal > 100000) {
                            sendJson(res, 400, { msg: 'Valor de desconto inválido.', status: 400 })
                            return
                        }
                        if (isPct && numDVal > 100) {
                            sendJson(res, 400, { msg: 'Porcentagem de desconto inválida: informe entre 0% e 100%.', status: 400 })
                            return
                        }
                        const dAmt = isPct ? Number(((itemsSubForDisc * numDVal) / 100).toFixed(2)) : Number(numDVal.toFixed(2))
                        const gross = Number((itemsSubForDisc + effFee).toFixed(2))
                        const net = Number((gross - dAmt).toFixed(2))
                        if (dAmt > gross || net < 0.01) {
                            sendJson(res, 400, { msg: 'O desconto não pode zerar ou superar o valor do pedido (mínimo R$ 0,01).', status: 400 })
                            return
                        }
                        nextPayload.discount_amount = dAmt
                        if (body.total_amount === undefined) {
                            nextPayload.total_amount = net
                        }
                        delete nextPayload.discount_type
                        delete nextPayload.discount_value
                    }
                    const nextTotalForVal =
                        nextPayload.total_amount !== undefined ? Number(nextPayload.total_amount) : Number(prevOrder.total_amount || 0)
                    const splitPayments = Array.isArray(nextPayload.payments) ? nextPayload.payments : null
                    const skipAutoPrintUpdate = nextPayload.skip_auto_print === true
                    delete nextPayload.skip_auto_print
                    delete nextPayload.payments
                    delete nextPayload.require_open_cash_register
                    if (body.require_open_cash_register === true && nextPayload.paid === true) {
                        const openRegCheck = state.cashRegisters.find((r) => r.status === 'open')
                        if (!openRegCheck) {
                            sendJson(res, 409, {
                                msg: 'Caixa fechado. Abra o caixa antes de registrar recebimentos ou movimentações no PDV.',
                                status: 409,
                            })
                            return
                        }
                    }
                    if (splitPayments && (nextPayload.status || prevOrder.status) !== 'Cancelado') {
                        const valRes = validarPagamentosMock(splitPayments, nextTotalForVal)
                        if (valRes.error) {
                            sendJson(res, 400, { msg: valRes.error, status: 400 })
                            return
                        }
                    }

                    const nextTotalFinal =
                        nextPayload.total_amount !== undefined ? Number(nextPayload.total_amount) : Number(prevOrder.total_amount || 0)
                    const totalAumentouSemPagar =
                        Boolean(prevOrder.paid) &&
                        nextTotalFinal > Number(prevOrder.total_amount || 0) + 0.009 &&
                        nextPayload.paid !== true &&
                        !(Array.isArray(splitPayments) && splitPayments.length > 0) &&
                        (nextPayload.status || prevOrder.status) !== 'Cancelado'
                    if (totalAumentouSemPagar) {
                        nextPayload.paid = false
                        nextPayload.paid_at = null
                        if (!nextPayload.payment_method) {
                            nextPayload.payment_method = 'Não confirmada'
                        }
                    } else if (nextPayload.paid === false && !nextPayload.payment_method) {
                        nextPayload.payment_method = 'Não confirmada'
                    }

                    state.orders[idx] = { ...prevOrder, ...nextPayload }
                    const totalMudou = Math.abs(Number(state.orders[idx].total_amount || 0) - Number(prevOrder.total_amount || 0)) > 0.009
                    const quitandoOuRecobrando =
                        state.orders[idx].status !== 'Cancelado' &&
                        (nextPayload.paid === true ||
                            (Boolean(prevOrder.paid) &&
                                nextPayload.paid !== false &&
                                (totalMudou || (Array.isArray(splitPayments) && splitPayments.length > 0))))
                    if (body.status === 'Cancelado' && prevStatus !== 'Cancelado') {
                        for (const mov of state.cashMovements) {
                            if (Number(mov.order_id) === Number(orderId) && !mov.is_reversed) {
                                mov.is_reversed = true
                            }
                        }
                        const itensPedido = Array.isArray(state.orders[idx].order_items) ? state.orders[idx].order_items : []
                        for (const oi of itensPedido) {
                            const menu = state.menuItems.find((m) => m.id === Number(oi.menu_item_id))
                            if (menu && typeof menu.stock === 'number') {
                                menu.stock += Number(oi.quantity || 1)
                            }
                        }
                    } else if (quitandoOuRecobrando) {
                        if (!prevOrder.paid) {
                            state.orders[idx].paid_at = new Date().toISOString()
                        }
                        for (const mov of state.cashMovements) {
                            if (Number(mov.order_id) === Number(orderId) && !mov.is_reversed) {
                                mov.is_reversed = true
                            }
                        }
                        const openReg = state.cashRegisters.find((r) => r.status === 'open')
                        registrarPagamentosCaixaMock(
                            openReg,
                            orderId,
                            state.orders[idx].total_amount,
                            state.orders[idx].payment_method || 'Pix',
                            splitPayments,
                            authUser.name
                        )
                    }
                    const owner = state.users.find((u) => u.id === state.orders[idx].customer_id)
                    const nextStatus = body.status
                    const finalStatusAfterPut = state.orders[idx].status
                    const finalOrderTypeAfterPut = state.orders[idx].order_type || 'delivery'
                    let addedItemsCountPut = 0
                    if (Array.isArray(body.order_items)) {
                        const prevQtyMap = new Map()
                        for (const oldIt of Array.isArray(prevOrder.order_items) ? prevOrder.order_items : []) {
                            const mid = Number(oldIt.menu_item_id)
                            prevQtyMap.set(mid, (prevQtyMap.get(mid) || 0) + Number(oldIt.quantity || 1))
                        }
                        const nextQtyMap = new Map()
                        for (const newIt of body.order_items) {
                            const mid = Number(newIt.menu_item_id)
                            nextQtyMap.set(mid, (nextQtyMap.get(mid) || 0) + Number(newIt.quantity || 1))
                        }
                        for (const [mid, qty] of nextQtyMap.entries()) {
                            if (qty > (prevQtyMap.get(mid) || 0)) {
                                addedItemsCountPut += qty - (prevQtyMap.get(mid) || 0)
                            }
                        }
                    }
                    if (!skipAutoPrintUpdate && state.printerOnline) {
                        const nowIsoPut = new Date().toISOString()
                        const paidAfterPut = state.orders[idx].paid !== false
                        const payMethodPrintPut = paidAfterPut
                            ? (state.orders[idx].payment_method || 'Não confirmada')
                            : 'Não confirmada'
                        const holdPreorderAutoPrintPut =
                            Boolean(state.orders[idx].is_preorder) &&
                            finalStatusAfterPut === 'Confirmado' &&
                            Boolean(state.orders[idx].scheduled_for) &&
                            new Date(state.orders[idx].scheduled_for).getTime() - Date.now() > 60 * 60 * 1000
                        const triggerPreorderPrepPrintPut =
                            Boolean(state.orders[idx].is_preorder) &&
                            nextStatus === 'Em preparo' &&
                            prevStatus !== 'Em preparo' &&
                            !prevOrder.kitchen_printed_at
                        if (nextStatus === 'Confirmado' && prevStatus !== 'Confirmado' && !holdPreorderAutoPrintPut) {
                            const autoTypesPut = finalOrderTypeAfterPut === 'dine_in' ? ['kitchen'] : ['kitchen', 'delivery']
                            for (const t of autoTypesPut) {
                                const lockKey = `${orderId}:print:${t}`
                                if (state.dispatchLocks.has(lockKey)) continue
                                state.dispatchLocks.add(lockKey)
                                if (t === 'kitchen') state.orders[idx].kitchen_printed_at = nowIsoPut
                                if (t === 'delivery') state.orders[idx].delivery_printed_at = nowIsoPut
                                state.sentPrints.push({
                                    orderId,
                                    ticketType: t,
                                    reprint: false,
                                    isAddition: false,
                                    paid: paidAfterPut,
                                    payment_method: payMethodPrintPut,
                                })
                            }
                        } else if (triggerPreorderPrepPrintPut) {
                            const lockKey = `${orderId}:print:kitchen`
                            if (!state.dispatchLocks.has(lockKey)) {
                                state.dispatchLocks.add(lockKey)
                                state.orders[idx].kitchen_printed_at = nowIsoPut
                                state.sentPrints.push({
                                    orderId,
                                    ticketType: 'kitchen',
                                    reprint: false,
                                    isAddition: false,
                                    paid: paidAfterPut,
                                    payment_method: payMethodPrintPut,
                                })
                            }
                        } else if (
                            addedItemsCountPut > 0 &&
                            finalStatusAfterPut !== 'Cancelado' &&
                            finalStatusAfterPut !== 'Pendente' &&
                            !holdPreorderAutoPrintPut
                        ) {
                            state.sentPrints.push({
                                orderId,
                                ticketType: 'kitchen',
                                reprint: false,
                                isAddition: true,
                                paid: paidAfterPut,
                                payment_method: payMethodPrintPut,
                            })
                        }
                    }
                    if (nextStatus === 'Confirmado' && prevStatus !== 'Confirmado') {
                        if (!state.botReady) {
                            sendJson(res, 200, {
                                msg: 'Alterado com sucesso',
                                update: true,
                                whatsappNotified: false,
                                whatsappWarning: 'Status atualizado, mas não foi possível notificar o cliente no WhatsApp no momento.',
                            })
                            return
                        }
                        const waConfirmKey = `${orderId}:whatsapp:confirmation`
                        if (!state.dispatchLocks.has(waConfirmKey)) {
                            state.dispatchLocks.add(waConfirmKey)
                            state.sentOrders.push({ orderId, phone: owner ? owner.phone : null, status: 'Confirmado' })
                            state.sentWhatsApp.push({ orderId, type: 'confirmation', phone: owner ? owner.phone : null })
                        }
                        sendJson(res, 200, { msg: 'Alterado com sucesso', update: true, whatsappNotified: true })
                        return
                    }
                    if (nextStatus === 'Saiu para entrega' && prevStatus !== 'Saiu para entrega' && prevStatus !== 'Entregue') {
                        if (!state.botReady) {
                            sendJson(res, 200, {
                                msg: 'Alterado com sucesso',
                                update: true,
                                whatsappNotified: false,
                                whatsappWarning: 'Status atualizado, mas não foi possível notificar o cliente no WhatsApp no momento.',
                            })
                            return
                        }
                        state.sentDispatches.push({ orderId, phone: owner ? owner.phone : null })
                        sendJson(res, 200, { msg: 'Alterado com sucesso', update: true, whatsappNotified: true })
                        return
                    }
                    sendJson(res, 200, { msg: 'Alterado com sucesso', update: true })
                    return
                }
                if (req.method === 'DELETE') {
                    if (authUser.role !== 'admin') {
                        sendJson(res, 403, { msg: 'Acesso negado.', status: 403 })
                        return
                    }
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    const deletedOrder = state.orders[idx]
                    for (const mov of state.cashMovements) {
                        if (Number(mov.order_id) === Number(orderId) && !mov.is_reversed) {
                            mov.is_reversed = true
                        }
                    }
                    if (deletedOrder.status !== 'Cancelado') {
                        const itensPedido = Array.isArray(deletedOrder.order_items) ? deletedOrder.order_items : []
                        for (const oi of itensPedido) {
                            const menu = state.menuItems.find((m) => m.id === Number(oi.menu_item_id))
                            if (menu && typeof menu.stock === 'number') {
                                menu.stock += Number(oi.quantity || 1)
                            }
                        }
                    }
                    state.orders.splice(idx, 1)
                    sendJson(res, 200, { msg: 'Pedido excluído' })
                    return
                }
            }

            // /users/:id/profile-summary
            const userProfileMatch = cleanPath.match(/^\/users\/(\d+)\/profile-summary$/)
            if (userProfileMatch && req.method === 'GET') {
                const authUser = requireAuth()
                if (!authUser) return
                const targetId = Number(userProfileMatch[1])
                if (authUser.id !== targetId && authUser.role !== 'admin') {
                    sendJson(res, 403, { msg: 'Acesso negado.', status: 403 })
                    return
                }
                const targetUser = state.users.find((u) => u.id === targetId)
                if (!targetUser) {
                    sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                    return
                }
                const { password: _pw, ...publicUser } = targetUser
                const userAddresses = state.addresses.filter((a) => a.customer_id === targetId)
                const userOrders = state.orders
                    .filter((o) => o.customer_id === targetId)
                    .sort((a, b) => b.id - a.id)
                    .map(enriquecerPedido)

                const comboStats = new Map()
                for (const ord of userOrders) {
                    if (ord.status === 'Cancelado') continue
                    const ois = Array.isArray(ord.order_items) ? ord.order_items : []
                    const seen = new Set()
                    for (const oi of ois) {
                        const menuId = Number(oi.menu_item_id)
                        if (!menuId) continue
                        const cur = comboStats.get(menuId) || { menu_item_id: menuId, total_quantity: 0, order_count: 0 }
                        cur.total_quantity += Number(oi.quantity || 1)
                        if (!seen.has(menuId)) {
                            cur.order_count += 1
                            seen.add(menuId)
                        }
                        comboStats.set(menuId, cur)
                    }
                }
                const favoriteCombos = Array.from(comboStats.values())
                    .sort((a, b) => b.total_quantity - a.total_quantity || b.order_count - a.order_count || a.menu_item_id - b.menu_item_id)
                    .slice(0, 5)
                    .map((entry) => {
                        const menu = state.menuItems.find((m) => m.id === entry.menu_item_id)
                        if (!menu) return null
                        return {
                            menu_item_id: entry.menu_item_id,
                            name: menu.name,
                            category: menu.category,
                            price: menu.price,
                            stock: menu.stock,
                            quantity: menu.quantity,
                            images: menu.images || [],
                            total_quantity: entry.total_quantity,
                            order_count: entry.order_count,
                        }
                    })
                    .filter(Boolean)

                sendJson(res, 200, {
                    user: { ...publicUser, addresses: userAddresses },
                    addresses: userAddresses,
                    orders: userOrders,
                    favorite_combos: favoriteCombos,
                })
                return
            }

            // /users e /users/:id
            if (req.method === 'GET' && cleanPath === '/users') {
                if (!requireAdmin()) return
                const parsedUrl = new URL(req.url || '/users', 'http://localhost')
                const searchParam = (parsedUrl.searchParams.get('search') ?? parsedUrl.searchParams.get('q') ?? '').trim()
                const nameParam = (parsedUrl.searchParams.get('name') ?? parsedUrl.searchParams.get('nome') ?? '').trim()
                const orderIdParam = (parsedUrl.searchParams.get('order_id') ?? parsedUrl.searchParams.get('pedido_id') ?? '').trim()

                let parsedOrderId = null
                if (orderIdParam) {
                    parsedOrderId = extrairIdBuscaMock(orderIdParam)
                    if (!parsedOrderId) {
                        sendJson(res, 400, { msg: 'Parâmetro order_id inválido: informe um número inteiro positivo', status: 400 })
                        return
                    }
                }

                let list = state.users.map(({ password: _pw, ...u }) => u)
                if (nameParam) {
                    const tokens = extrairTokensFullTextMock(nameParam)
                    list = tokens.length === 0 ? [] : list.filter((u) => textoCasaFullTextMock(u.name, tokens))
                }
                if (parsedOrderId) {
                    const ord = state.orders.find((o) => Number(o.id) === parsedOrderId)
                    list = ord ? list.filter((u) => u.id === ord.customer_id) : []
                }
                if (searchParam) {
                    const searchOrderId = extrairIdBuscaMock(searchParam)
                    const tokens = extrairTokensFullTextMock(searchParam)
                    const ord = searchOrderId ? state.orders.find((o) => Number(o.id) === searchOrderId) : null
                    if (!searchOrderId && tokens.length === 0) {
                        list = []
                    } else {
                        list = list.filter((u) => {
                            if (ord && u.id === ord.customer_id) return true
                            if (tokens.length === 0) return false
                            return textoCasaFullTextMock(u.name, tokens)
                        })
                    }
                }

                sendJson(res, 200, list)
                return
            }

            const userMatch = cleanPath.match(/^\/users\/(\d+)$/)
            if (userMatch) {
                const authUser = requireAuth()
                if (!authUser) return
                const targetId = Number(userMatch[1])
                if (authUser.id !== targetId && authUser.role !== 'admin') {
                    sendJson(res, 403, { msg: 'Acesso negado.', status: 403 })
                    return
                }
                const idx = state.users.findIndex((u) => u.id === targetId)
                if (idx === -1) {
                    sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                    return
                }
                if (req.method === 'GET') {
                    const { password: _pw, ...publicUser } = state.users[idx]
                    sendJson(res, 200, {
                        ...publicUser,
                        addresses: state.addresses.filter((a) => a.customer_id === targetId),
                    })
                    return
                }
                if (req.method === 'PUT') {
                    if (body.name !== undefined && String(body.name).trim().length < 2) {
                        sendJson(res, 400, { msg: 'Nome inválido: informe entre 2 e 120 caracteres com letras', status: 400 })
                        return
                    }
                    state.users[idx] = { ...state.users[idx], ...body, id: targetId }
                    sendJson(res, 200, { msg: 'Alterado com sucesso', update: true })
                    return
                }
                if (req.method === 'DELETE') {
                    if (authUser.role !== 'admin') {
                        if (!body || !body.currentPassword) {
                            sendJson(res, 400, {
                                msg: 'A senha atual (currentPassword) é obrigatória para excluir a conta',
                                status: 400,
                            })
                            return
                        }
                        if (body.currentPassword !== state.users[idx].password) {
                            sendJson(res, 401, { msg: 'Senha atual incorreta', status: 401 })
                            return
                        }
                    }
                    for (const rt of state.refreshTokens) {
                        if (rt.userId === targetId && rt.revokedAt === null) {
                            rt.revokedAt = Date.now()
                        }
                    }
                    state.users.splice(idx, 1)
                    const extraHeaders = authUser.id === targetId ? { 'Set-Cookie': clearAuthCookieHeaders() } : {}
                    sendJson(res, 200, { msg: `ID ${targetId} deletado com sucesso` }, extraHeaders)
                    return
                }
            }

            // /addresses e /addresses/:id
            if (cleanPath === '/addresses') {
                const authUser = requireAuth()
                if (!authUser) return
                if (req.method === 'GET') {
                    const parsedAddrUrl = new URL(req.url || '/addresses', 'http://localhost')
                    const includeFee = String(parsedAddrUrl.searchParams.get('include_delivery_fee') || '').toLowerCase() === 'true'
                    const onlyMine = String(parsedAddrUrl.searchParams.get('mine') || '').toLowerCase() === 'true'
                    const list =
                        authUser.role === 'admin' && !onlyMine
                            ? state.addresses
                            : state.addresses.filter((a) => a.customer_id === authUser.id)
                    const result = includeFee
                        ? list.map((a) => ({
                            ...a,
                            delivery: resolveMockDeliveryFee({ cidade: a.cidade, bairro: a.bairro }),
                        }))
                        : list
                    sendJson(res, 200, result)
                    return
                }
                if (req.method === 'POST') {
                    const parsedPostAddrUrl = new URL(req.url || '/addresses', 'http://localhost')
                    const includeFeePost = String(parsedPostAddrUrl.searchParams.get('include_delivery_fee') || '').toLowerCase() === 'true'
                    const targetCustomerId =
                        authUser.role === 'admin' && body.customer_id !== undefined
                            ? Number(body.customer_id)
                            : authUser.id
                    const cepDigits = cleanDigits(body.CEP || '')
                    const cepLookup = CEP_MOCK_CATALOG[cepDigits] || null
                    const resolvedEstado = body.estado || (cepLookup && cepLookup.estado) || ''
                    const resolvedRua = body.rua || (cepLookup && cepLookup.rua) || ''
                    const resolvedBairro = body.bairro || (cepLookup && cepLookup.bairro) || ''
                    const resolvedCidade = body.cidade || (cepLookup && cepLookup.cidade) || ''
                    if (!cepDigits || !resolvedEstado || !resolvedRua || !body.numero_casa || !resolvedBairro || !resolvedCidade) {
                        sendJson(res, 400, {
                            msg: 'Todos os campos obrigatórios do endereço (CEP, estado, rua, numero_casa, bairro, cidade) devem ser informados',
                            status: 400,
                        })
                        return
                    }
                    const novoEnd = {
                        id: state.nextAddressId++,
                        customer_id: targetCustomerId,
                        name: body.name ? String(body.name) : 'Principal',
                        CEP: cepDigits,
                        estado: String(resolvedEstado).toUpperCase(),
                        rua: String(resolvedRua),
                        numero_casa: String(body.numero_casa),
                        bairro: String(resolvedBairro),
                        cidade: String(resolvedCidade),
                        referencia: body.referencia ?? null,
                    }
                    state.addresses.push(novoEnd)
                    const createdPayload = includeFeePost
                        ? {
                            ...novoEnd,
                            delivery: resolveMockDeliveryFee({ cidade: novoEnd.cidade, bairro: novoEnd.bairro }),
                        }
                        : novoEnd
                    sendJson(res, 201, createdPayload)
                    return
                }
            }

            const addrMatch = cleanPath.match(/^\/addresses\/(\d+)$/)
            if (addrMatch) {
                const authUser = requireAuth()
                if (!authUser) return
                const addrId = Number(addrMatch[1])
                const idx = state.addresses.findIndex((a) => a.id === addrId)
                if (idx === -1) {
                    sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                    return
                }
                if (state.addresses[idx].customer_id !== authUser.id && authUser.role !== 'admin') {
                    sendJson(res, 403, { msg: 'Acesso negado.', status: 403 })
                    return
                }
                if (req.method === 'PUT') {
                    if (body.CEP !== undefined && cleanDigits(body.CEP).length !== 8) {
                        sendJson(res, 400, { msg: 'CEP inválido: informe 8 dígitos válidos', status: 400 })
                        return
                    }
                    state.addresses[idx] = { ...state.addresses[idx], ...body, id: addrId }
                    sendJson(res, 200, { msg: 'Alterado com sucesso', update: true })
                    return
                }
                if (req.method === 'DELETE') {
                    state.addresses.splice(idx, 1)
                    sendJson(res, 200, { msg: 'Endereço excluído' })
                    return
                }
            }

            // GET /cep/:cep
            const cepMatch = cleanPath.match(/^\/cep\/([^/]+)$/)
            if (cepMatch && req.method === 'GET') {
                const digits = cleanDigits(cepMatch[1])
                if (!/^\d{8}$/.test(digits) || digits === '00000000') {
                    sendJson(res, 400, { msg: 'CEP inválido: informe 8 dígitos válidos', status: 400 })
                    return
                }
                const achado = CEP_MOCK_CATALOG[digits]
                if (!achado) {
                    sendJson(res, 404, { msg: 'CEP não encontrado na base do ViaCEP', status: 404 })
                    return
                }
                sendJson(res, 200, { ...achado, delivery: resolveMockDeliveryFee(achado) })
                return
            }

            if (cleanPath === '/impressora/status' && req.method === 'GET') {
                if (!requireAdmin()) return
                sendJson(res, 200, {
                    agent: {
                        online: Boolean(state.printerOnline),
                        mode: state.printerMode,
                        paperSizeMm: state.printerConfig.printer_paper_size_mm,
                        columns: state.printerConfig.printer_columns,
                    },
                    config: state.printerConfig,
                })
                return
            }

            if (cleanPath === '/impressora/config' && req.method === 'PUT') {
                if (!requireAdmin()) return
                const paperPresets = { '80': 48, '72': 42, '58': 32 }
                if (body.printer_paper_size_mm !== undefined) {
                    const size = String(body.printer_paper_size_mm).trim().toLowerCase()
                    if (!['80', '72', '58', 'custom'].includes(size)) {
                        sendJson(res, 400, { msg: 'Tamanho de papel inválido', status: 400 })
                        return
                    }
                    state.printerConfig.printer_paper_size_mm = size
                    if (body.printer_columns === undefined && paperPresets[size]) {
                        state.printerConfig.printer_columns = paperPresets[size]
                    }
                }
                if (body.printer_columns !== undefined) {
                    const cols = Number(body.printer_columns)
                    if (!Number.isInteger(cols) || cols < 24 || cols > 64) {
                        sendJson(res, 400, { msg: 'Largura de colunas inválida: informe um inteiro entre 24 e 64', status: 400 })
                        return
                    }
                    state.printerConfig.printer_columns = cols
                }
                if (body.default_delivery_minutes !== undefined) {
                    const mins = Number(body.default_delivery_minutes)
                    if (!Number.isInteger(mins) || mins < 5 || mins > 300) {
                        sendJson(res, 400, { msg: 'Tempo estimado padrão inválido: informe entre 5 e 300 minutos', status: 400 })
                        return
                    }
                    state.printerConfig.default_delivery_minutes = mins
                }
                sendJson(res, 200, {
                    msg: 'Configuração da impressora atualizada com sucesso.',
                    config: state.printerConfig,
                    agentNotified: Boolean(state.printerOnline),
                    agent: {
                        online: Boolean(state.printerOnline),
                        mode: state.printerMode,
                        paperSizeMm: state.printerConfig.printer_paper_size_mm,
                        columns: state.printerConfig.printer_columns,
                    },
                })
                return
            }

            const printMatch = cleanPath.match(/^\/pedidos\/(\d+)\/imprimir$/)
            if (req.method === 'POST' && printMatch) {
                if (!requireAdmin()) return
                const orderId = Number(printMatch[1])
                const order = state.orders.find((o) => o.id === orderId)
                if (!order) {
                    sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                    return
                }
                if (order.status === 'Cancelado') {
                    sendJson(res, 400, { msg: `O pedido #${orderId} está cancelado e não pode ser impresso.`, status: 400 })
                    return
                }
                if (body.courier_name !== undefined) {
                    order.courier_name = body.courier_name ? String(body.courier_name).trim() : null
                }
                if (!state.printerOnline) {
                    sendJson(res, 503, { msg: 'Agente de impressão está offline no momento.', status: 503 })
                    return
                }
                const ticketType = body.ticketType || 'both'
                const types = ticketType === 'both' ? ['kitchen', 'delivery'] : [ticketType]
                const isManualReprint = body.reprint !== false
                const nowIso = new Date().toISOString()
                for (const t of types) {
                    const lockKey = `${orderId}:print:${t}`
                    if (!isManualReprint && state.dispatchLocks.has(lockKey)) {
                        continue
                    }
                    state.dispatchLocks.add(lockKey)
                    if (t === 'kitchen') order.kitchen_printed_at = nowIso
                    if (t === 'delivery') order.delivery_printed_at = nowIso
                    state.sentPrints.push({
                        orderId,
                        ticketType: t,
                        reprint: isManualReprint,
                        courier_name: order.courier_name || null,
                        paid: order.paid !== false,
                        payment_method: order.paid === false ? 'Não confirmada' : (order.payment_method || 'Não confirmada'),
                    })
                }
                sendJson(res, 200, { msg: `Impressão enviada para pedido #${orderId}.`, orderId, ticketTypes: types })
                return
            }

            // Mesas QR Code e Rotas Públicas de Mesa
            const ensureMockTableTokens = () => {
                const count = Math.min(Math.max(Number(state.tableCount || 10), 1), 50)
                for (let i = 1; i <= count; i += 1) {
                    const key = String(i)
                    if (!state.tableTokens[key]) {
                        state.tableTokens[key] = crypto.randomBytes(6).toString('hex')
                    }
                }
                const tables = []
                for (let i = 1; i <= count; i += 1) {
                    const token = state.tableTokens[String(i)]
                    tables.push({
                        table_number: i,
                        token,
                        url: `https://shimaoriental.tech/html/cardapio.html?mesa=${i}&token=${token}`,
                    })
                }
                return { table_count: count, tables }
            }

            if (cleanPath === '/store/tables') {
                if (!requireAdmin()) return
                if (req.method === 'GET') {
                    sendJson(res, 200, ensureMockTableTokens())
                    return
                }
                if (req.method === 'PUT') {
                    const count = Number(body && body.table_count)
                    if (!Number.isInteger(count) || count < 1 || count > 50) {
                        sendJson(res, 400, { msg: 'table_count deve estar entre 1 e 50', status: 400 })
                        return
                    }
                    state.tableCount = count
                    const payload = ensureMockTableTokens()
                    sendJson(res, 200, { msg: `Quantidade de mesas atualizada para ${count}.`, ...payload })
                    return
                }
            }

            const tableQrMatch = cleanPath.match(/^\/store\/tables\/(\d+)\/qr$/)
            if (tableQrMatch && req.method === 'GET') {
                if (!requireAdmin()) return
                const num = Number(tableQrMatch[1])
                const info = ensureMockTableTokens()
                if (num < 1 || num > info.table_count) {
                    sendJson(res, 404, { msg: `Mesa ${num} não encontrada.`, status: 404 })
                    return
                }
                res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' })
                res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21" width="240" height="240"><rect width="100%" height="100%" fill="#ffffff"/><rect x="2" y="2" width="5" height="5" fill="#111827"/></svg>`)
                return
            }

            const tableRegenMatch = cleanPath.match(/^\/store\/tables\/(\d+)\/regenerate-token$/)
            if (tableRegenMatch && req.method === 'POST') {
                if (!requireAdmin()) return
                const num = Number(tableRegenMatch[1])
                const info = ensureMockTableTokens()
                if (num < 1 || num > info.table_count) {
                    sendJson(res, 404, { msg: `Mesa ${num} não encontrada.`, status: 404 })
                    return
                }
                const nextTok = crypto.randomBytes(6).toString('hex')
                state.tableTokens[String(num)] = nextTok
                sendJson(res, 200, {
                    msg: `QR Code da Mesa ${num} regenerado com sucesso.`,
                    table_number: num,
                    token: nextTok,
                    url: `https://shimaoriental.tech/html/cardapio.html?mesa=${num}&token=${nextTok}`,
                })
                return
            }

            const pubMesaMatch = cleanPath.match(/^\/public\/mesa\/(\d+)$/)
            if (pubMesaMatch && req.method === 'GET') {
                const num = Number(pubMesaMatch[1])
                const parsedMesaUrl = new URL(req.url || '/', 'http://localhost')
                const tok = parsedMesaUrl.searchParams.get('token') || ''
                const info = ensureMockTableTokens()
                if (num < 1 || num > info.table_count) {
                    sendJson(res, 404, { msg: `Mesa ${num} não encontrada.`, status: 404 })
                    return
                }
                if (!tok || tok !== state.tableTokens[String(num)]) {
                    sendJson(res, 403, { msg: 'QR Code ou token da mesa inválido ou expirado.', status: 403 })
                    return
                }
                sendJson(res, 200, {
                    table_number: num,
                    restaurant_open: Boolean(state.storeOpen),
                    closed_message: state.storeClosedMessage || null,
                })
                return
            }

            if (cleanPath === '/pedidos/mesa' && req.method === 'POST') {
                const tableNum = Number(body && body.table_number)
                const tok = String((body && body.table_token) || '').trim()
                const custName = String((body && (body.customer_name || body.name)) || '').trim()
                const info = ensureMockTableTokens()
                if (!Number.isInteger(tableNum) || tableNum < 1 || tableNum > info.table_count) {
                    sendJson(res, 404, { msg: `Mesa ${tableNum} não encontrada.`, status: 404 })
                    return
                }
                if (!tok || tok !== state.tableTokens[String(tableNum)]) {
                    sendJson(res, 403, { msg: 'QR Code ou token da mesa inválido ou expirado.', status: 403 })
                    return
                }
                if (!state.storeOpen) {
                    sendJson(res, 403, {
                        msg: state.storeClosedMessage || 'O restaurante está fechado no momento.',
                        code: 'RESTAURANT_CLOSED',
                        restaurant_open: false,
                        status: 403,
                    })
                    return
                }
                if (custName.length < 2) {
                    sendJson(res, 400, { msg: 'Informe seu nome para o pedido na mesa', status: 400 })
                    return
                }
                const itensReq = Array.isArray(body.order_items) ? body.order_items : []
                const itensSalvos = []
                let totalCalc = 0
                for (const item of itensReq) {
                    const menu = state.menuItems.find((m) => m.id === Number(item.menu_item_id))
                    if (!menu) {
                        sendJson(res, 400, { msg: 'Item do cardápio não encontrado', status: 400 })
                        return
                    }
                    const qtd = Number(item.quantity || 1)
                    const unitPrice = Number(menu.price)
                    const sub = Number((unitPrice * qtd).toFixed(2))
                    totalCalc = Number((totalCalc + sub).toFixed(2))
                    itensSalvos.push({
                        id: itensSalvos.length + 1,
                        menu_item_id: menu.id,
                        quantity: qtd,
                        unit_price: unitPrice,
                        subtotal: sub,
                        notes: item.notes || null,
                        menuItem: { id: menu.id, name: menu.name, category: menu.category, price: unitPrice },
                    })
                }
                const addonsMesaSalvos = []
                if (Array.isArray(body.addons) && body.addons.length > 0) {
                    for (const addonReq of body.addons) {
                        const nomeRaw = String(addonReq && addonReq.name ? addonReq.name : '').trim()
                        const optObj = addonReq && addonReq.catalog_option_id
                            ? state.catalogOptions.find((o) => Number(o.id) === Number(addonReq.catalog_option_id))
                            : state.catalogOptions.find((o) => normalizarSemAcentoMock(o.name) === normalizarSemAcentoMock(nomeRaw))
                        const precoAddon = optObj ? Number(optObj.price) : ADDON_CATALOG[nomeRaw]
                        if (precoAddon === undefined) {
                            sendJson(res, 400, { msg: 'Adicional inválido', status: 400 })
                            return
                        }
                        const qtd = Number(addonReq.quantity || 1)
                        const sub = Number((precoAddon * qtd).toFixed(2))
                        totalCalc = Number((totalCalc + sub).toFixed(2))
                        addonsMesaSalvos.push({
                            catalog_option_id: optObj ? optObj.id : null,
                            name: optObj ? optObj.name : nomeRaw,
                            quantity: qtd,
                            unit_price: precoAddon,
                            subtotal: sub,
                        })
                    }
                }
                if (totalCalc <= 0) {
                    sendJson(res, 400, { msg: 'Informe ao menos um item para o pedido na mesa', status: 400 })
                    return
                }
                const wantsAppend = Boolean(body && (body.append_to_open_order === true || body.order_id))
                let openMesaOrder = null
                if (wantsAppend) {
                    if (body.order_id) {
                        openMesaOrder = state.orders.find(
                            (o) =>
                                Number(o.id) === Number(body.order_id) &&
                                o.order_type === 'dine_in' &&
                                String(o.table_number || '') === String(tableNum) &&
                                o.paid === false &&
                                o.status !== 'Cancelado'
                        )
                    }
                    if (!openMesaOrder && body.append_to_open_order === true) {
                        const candidates = state.orders.filter(
                            (o) =>
                                o.order_type === 'dine_in' &&
                                String(o.table_number || '') === String(tableNum) &&
                                o.paid === false &&
                                o.status !== 'Cancelado'
                        )
                        if (candidates.length > 0) {
                            openMesaOrder = candidates[candidates.length - 1]
                        }
                    }
                }
                if (openMesaOrder) {
                    const prevCount = Array.isArray(openMesaOrder.order_items) ? openMesaOrder.order_items.length : 0
                    const appendedItems = itensSalvos.map((it, idxIt) => ({ ...it, id: prevCount + idxIt + 1 }))
                    openMesaOrder.order_items = [...(openMesaOrder.order_items || []), ...appendedItems]
                    openMesaOrder.total_amount = Number((Number(openMesaOrder.total_amount || 0) + totalCalc).toFixed(2))
                    if (openMesaOrder.status === 'Entregue') openMesaOrder.status = 'Em preparo'
                    if (body.notes) {
                        openMesaOrder.notes = openMesaOrder.notes ? `${openMesaOrder.notes} | ${body.notes}` : body.notes
                    }
                    if (state.printerOnline) {
                        state.sentPrints.push({
                            orderId: openMesaOrder.id,
                            ticketType: 'kitchen',
                            reprint: false,
                            isAddition: true,
                            items: appendedItems,
                        })
                    }
                    sendJson(res, 201, { ...enriquecerPedido(openMesaOrder), appended: true })
                    return
                }
                const softCust = {
                    id: state.nextId++,
                    name: custName,
                    password: null,
                    cpf: null,
                    phone: null,
                    address: null,
                    role: 'user',
                    addresses: [],
                }
                state.users.push(softCust)
                const novoPedidoMesa = {
                    id: state.nextOrderId++,
                    customer_id: softCust.id,
                    address_id: null,
                    order_items_id: itensSalvos.length > 0 ? itensSalvos[0].menu_item_id : null,
                    total_amount: totalCalc,
                    discount_amount: 0,
                    delivery_fee: 0,
                    delivery_fee_to_be_arranged: false,
                    delivery_address: null,
                    order_type: 'dine_in',
                    table_number: String(tableNum),
                    status: 'Em preparo',
                    origin: 'site',
                    whatsapp_status: 'skipped',
                    whatsapp_error: null,
                    payment_method: 'Não confirmada',
                    paid: false,
                    paid_at: null,
                    notes: body.notes ?? null,
                    is_preorder: false,
                    order_date: new Date().toISOString(),
                    order_items: itensSalvos,
                    unit_items: [],
                    addons: addonsMesaSalvos,
                    order_addons: addonsMesaSalvos,
                }
                state.orders.push(novoPedidoMesa)
                if (state.printerOnline) {
                    state.dispatchLocks.add(`${novoPedidoMesa.id}:print:kitchen`)
                    state.sentPrints.push({ orderId: novoPedidoMesa.id, ticketType: 'kitchen', reprint: false, isAddition: false })
                }
                sendJson(res, 201, enriquecerPedido(novoPedidoMesa))
                return
            }

            const transferMesaMatch = cleanPath.match(/^\/pedidos\/mesa\/(\d+)\/transferir$/)
            if (transferMesaMatch && req.method === 'POST') {
                const authUser = requireAdmin()
                if (!authUser) return
                const sourceNum = Number(transferMesaMatch[1])
                const sourceStr = String(sourceNum)
                const targetNum = Number(body && body.target_table_number)
                const merge = Boolean(body && body.merge)
                if (!Number.isInteger(targetNum) || targetNum < 1) {
                    sendJson(res, 400, { msg: 'Mesa de destino inválida', status: 400 })
                    return
                }
                if (body && body.merge !== undefined && typeof body.merge !== 'boolean') {
                    sendJson(res, 400, { msg: 'Campo merge deve ser booleano (true ou false)', status: 400 })
                    return
                }
                if (sourceNum === targetNum) {
                    sendJson(res, 400, { msg: 'A mesa de destino deve ser diferente da mesa de origem', status: 400 })
                    return
                }
                const maxTables = Number(state.tableCount || 10)
                if (targetNum > maxTables) {
                    sendJson(res, 400, { msg: 'Mesa de destino fora da quantidade configurada para o restaurante', status: 400 })
                    return
                }
                const sourceOrders = state.orders.filter(
                    (o) =>
                        o.order_type === 'dine_in' &&
                        String(o.table_number || '') === sourceStr &&
                        o.paid === false &&
                        o.status !== 'Cancelado'
                )
                if (sourceOrders.length === 0) {
                    sendJson(res, 404, { msg: `Nenhum pedido em aberto encontrado para a Mesa ${sourceStr}.`, status: 404 })
                    return
                }
                const targetStr = String(targetNum)
                const targetOrders = state.orders.filter(
                    (o) =>
                        o.order_type === 'dine_in' &&
                        String(o.table_number || '') === targetStr &&
                        o.paid === false &&
                        o.status !== 'Cancelado'
                )
                const targetOccupied = targetOrders.length > 0
                if (targetOccupied && !merge) {
                    sendJson(res, 409, {
                        msg: 'A mesa de destino já está ocupada. Confirme a junção das mesas para continuar.',
                        status: 409,
                    })
                    return
                }
                const orderIds = []
                for (const ord of sourceOrders) {
                    ord.table_number = targetStr
                    orderIds.push(ord.id)
                }
                const merged = targetOccupied && merge
                emitSseEvent('table.updated', {
                    table_number: sourceStr,
                    target_table_number: targetStr,
                    order_ids: orderIds,
                    action: merged ? 'merged' : 'transferred',
                })
                sendJson(res, 200, {
                    msg: merged
                        ? `Mesa ${sourceStr} juntada à Mesa ${targetStr} (${sourceOrders.length} pedido(s)).`
                        : `Mesa ${sourceStr} transferida para a Mesa ${targetStr} (${sourceOrders.length} pedido(s)).`,
                    source_table: sourceNum,
                    target_table: targetNum,
                    merged,
                    transferred_count: sourceOrders.length,
                    order_ids: orderIds,
                })
                return
            }

            const closeMesaMatch = cleanPath.match(/^\/pedidos\/mesa\/(\d+)\/fechar$/)
            if (closeMesaMatch && req.method === 'POST') {
                const authUser = requireAdmin()
                if (!authUser) return
                const tableNumStr = String(Number(closeMesaMatch[1]))
                const openReg = state.cashRegisters.find((r) => r.status === 'open')
                if (!openReg) {
                    sendJson(res, 409, {
                        msg: 'Caixa fechado. Abra o caixa antes de registrar recebimentos ou movimentações no PDV.',
                        status: 409,
                    })
                    return
                }
                const openOrders = state.orders.filter(
                    (o) =>
                        o.order_type === 'dine_in' &&
                        String(o.table_number || '') === tableNumStr &&
                        o.paid === false &&
                        o.status !== 'Cancelado'
                )
                if (openOrders.length === 0) {
                    sendJson(res, 404, { msg: `Nenhum pedido em aberto encontrado para a Mesa ${tableNumStr}.`, status: 404 })
                    return
                }
                const payMethod = (body && body.payment_method) || 'Pix'
                const splitPayments = body && Array.isArray(body.payments) ? body.payments : null
                const nowIso = new Date().toISOString()
                let grossClosed = 0
                const orderIds = []
                for (const ord of openOrders) {
                    grossClosed = Number((grossClosed + Number(ord.total_amount || 0) + Number(ord.discount_amount || 0)).toFixed(2))
                    orderIds.push(ord.id)
                }
                let mesaDiscountAmount = 0
                if (body && (body.discount_value !== undefined || body.discount_type !== undefined)) {
                    let rawVal = body.discount_value
                    if (typeof rawVal === 'string') rawVal = rawVal.replace(/R\$|%/gi, '').replace(/\s+/g, '').replace(',', '.')
                    const numVal = rawVal === '' || rawVal === null || rawVal === undefined ? 0 : Number(rawVal)
                    const isPct = ['percent', 'percentage', 'porcentagem', '%'].includes(String(body.discount_type || 'amount').trim().toLowerCase())
                    if (!Number.isFinite(numVal) || numVal < 0 || numVal > 100000) {
                        sendJson(res, 400, { msg: 'Valor de desconto inválido.', status: 400 })
                        return
                    }
                    if (isPct && numVal > 100) {
                        sendJson(res, 400, { msg: 'Porcentagem de desconto inválida: informe entre 0% e 100%.', status: 400 })
                        return
                    }
                    mesaDiscountAmount = isPct ? Number(((grossClosed * numVal) / 100).toFixed(2)) : Number(numVal.toFixed(2))
                }
                const sumClosed = Number((grossClosed - mesaDiscountAmount).toFixed(2))
                if (mesaDiscountAmount > grossClosed || sumClosed < 0.01) {
                    sendJson(res, 400, { msg: 'O desconto não pode zerar ou superar o valor do pedido (mínimo R$ 0,01).', status: 400 })
                    return
                }
                if (splitPayments) {
                    const valRes = validarPagamentosMock(splitPayments, sumClosed)
                    if (valRes.error) {
                        sendJson(res, 400, { msg: valRes.error, status: 400 })
                        return
                    }
                }
                let remainingDisc = mesaDiscountAmount
                for (let idxOrd = 0; idxOrd < openOrders.length; idxOrd += 1) {
                    const ord = openOrders[idxOrd]
                    const ordGross = Number((Number(ord.total_amount || 0) + Number(ord.discount_amount || 0)).toFixed(2))
                    let ordDisc = 0
                    if (mesaDiscountAmount > 0) {
                        if (idxOrd === openOrders.length - 1) {
                            ordDisc = Number(remainingDisc.toFixed(2))
                        } else {
                            ordDisc = Number(((ordGross / grossClosed) * mesaDiscountAmount).toFixed(2))
                            remainingDisc = Number((remainingDisc - ordDisc).toFixed(2))
                        }
                    }
                    ord.discount_amount = ordDisc
                    ord.total_amount = Number(Math.max(0.01, ordGross - ordDisc).toFixed(2))
                    ord.paid = true
                    ord.paid_at = nowIso
                    ord.status = 'Entregue'
                    ord.payment_method = payMethod
                }
                if (splitPayments) {
                    registrarPagamentosCaixaMock(openReg, openOrders[0].id, sumClosed, payMethod, splitPayments, authUser.name)
                } else {
                    for (const ord of openOrders) {
                        registrarPagamentosCaixaMock(openReg, ord.id, ord.total_amount, payMethod, null, authUser.name)
                    }
                }
                if (body && body.print === true && state.printerOnline) {
                    state.sentPrints.push({
                        orderId: openOrders[0].id,
                        orderIds,
                        tableNumber: tableNumStr,
                        ticketType: 'delivery',
                        isPreBill: false,
                        reprint: true,
                        paid: true,
                        payment_method: payMethod,
                        payment_display_label: payMethod,
                        total_amount: sumClosed,
                    })
                }
                sendJson(res, 200, {
                    msg: `Conta da Mesa ${tableNumStr} fechada com sucesso (${openOrders.length} pedido(s)).`,
                    table_number: Number(tableNumStr),
                    closed_count: openOrders.length,
                    discount_amount: mesaDiscountAmount,
                    total_amount: sumClosed,
                    order_ids: orderIds,
                    payment_method: payMethod,
                })
                return
            }

            // POST /pedidos/mesa/:number/imprimir-pre-conta (não exige caixa aberto)
            const preBillMesaMatch = cleanPath.match(/^\/pedidos\/mesa\/(\d+)\/imprimir-pre-conta$/)
            if (preBillMesaMatch && req.method === 'POST') {
                if (!requireAdmin()) return
                const tableNumStr = String(Number(preBillMesaMatch[1]))
                const openOrders = state.orders.filter(
                    (o) =>
                        o.order_type === 'dine_in' &&
                        String(o.table_number || '') === tableNumStr &&
                        o.paid === false &&
                        o.status !== 'Cancelado'
                )
                if (openOrders.length === 0) {
                    sendJson(res, 404, { msg: `Nenhum pedido em aberto encontrado para a Mesa ${tableNumStr}.`, status: 404 })
                    return
                }
                const orderIds = openOrders.map((o) => o.id)
                const sumTotal = Number(openOrders.reduce((acc, o) => acc + Number(o.total_amount || 0), 0).toFixed(2))
                const job = {
                    orderId: openOrders[0].id,
                    orderIds,
                    tableNumber: tableNumStr,
                    ticketType: 'delivery',
                    isPreBill: true,
                    reprint: true,
                    paid: false,
                    payment_method: 'Não confirmada',
                    payment_display_label: 'Não pago',
                    total_amount: sumTotal,
                }
                state.sentPrints.push(job)
                sendJson(res, 200, {
                    msg: `Pré-conta da Mesa ${tableNumStr} enviada para impressão.`,
                    table_number: Number(tableNumStr),
                    order_ids: orderIds,
                    job: {
                        isPreBill: true,
                        ticketType: 'delivery',
                        order: {
                            id: openOrders[0].id,
                            table_number: tableNumStr,
                            paid: false,
                            payment_method: 'Não confirmada',
                            payment_display_label: 'Não pago',
                            total_amount: sumTotal,
                        },
                    },
                })
                return
            }

            // Caixa do PDV (/cash-register/*)
            const computeMockCashSummary = (reg) => {
                const movs = state.cashMovements.filter((m) => Number(m.cash_register_id) === Number(reg.id))
                const initBal = Number(Number(reg.initial_balance || 0).toFixed(2))
                let cashIn = 0
                let cashOut = 0
                let allIn = 0
                let allOut = 0
                const entriesByMethod = {}
                for (const m of movs) {
                    if (m.is_reversed || m.type === 'initial') continue
                    const amt = Number(m.amount || 0)
                    const mtd = String(m.payment_method || 'Dinheiro').trim() || 'Dinheiro'
                    const isCash = mtd.toLowerCase() === 'dinheiro'
                    if (m.direction === 'in') {
                        allIn = Number((allIn + amt).toFixed(2))
                        entriesByMethod[mtd] = Number((Number(entriesByMethod[mtd] || 0) + amt).toFixed(2))
                        if (isCash) cashIn = Number((cashIn + amt).toFixed(2))
                    } else if (m.direction === 'out') {
                        allOut = Number((allOut + amt).toFixed(2))
                        if (isCash) cashOut = Number((cashOut + amt).toFixed(2))
                    }
                }
                return {
                    initial_balance: initBal,
                    total_cash_in: cashIn,
                    total_cash_out: cashOut,
                    total_all_in: allIn,
                    total_all_out: allOut,
                    entries_by_method: entriesByMethod,
                    ifood_total: Number(Number(entriesByMethod.iFood || 0).toFixed(2)),
                    cash_balance: Number((initBal + cashIn - cashOut).toFixed(2)),
                    total_balance: Number((initBal + allIn - allOut).toFixed(2)),
                }
            }

            if (cleanPath === '/cash-register/current' && req.method === 'GET') {
                if (!requireAdmin()) return
                const parsedCashUrl = new URL(req.url || '/', 'http://localhost')
                const includeReversed = parsedCashUrl.searchParams.get('include_reversed') === 'true'
                const openReg = state.cashRegisters.find((r) => r.status === 'open') || null
                if (!openReg) {
                    sendJson(res, 200, {
                        is_open: false,
                        isOpen: false,
                        cashRegister: null,
                        movements: [],
                        summary: {
                            initial_balance: 0,
                            total_cash_in: 0,
                            total_cash_out: 0,
                            total_all_in: 0,
                            total_all_out: 0,
                            entries_by_method: {},
                            ifood_total: 0,
                            cash_balance: 0,
                            total_balance: 0,
                        },
                    })
                    return
                }
                const movs = state.cashMovements.filter(
                    (m) => Number(m.cash_register_id) === Number(openReg.id) && (includeReversed || !m.is_reversed)
                )
                sendJson(res, 200, {
                    is_open: true,
                    isOpen: true,
                    cashRegister: openReg,
                    movements: movs,
                    summary: computeMockCashSummary(openReg),
                })
                return
            }

            if (cleanPath === '/cash-register/open' && req.method === 'POST') {
                const authUser = requireAdmin()
                if (!authUser) return
                if (state.cashRegisters.some((r) => r.status === 'open')) {
                    sendJson(res, 409, { msg: 'Já existe um caixa aberto no momento.', status: 409 })
                    return
                }
                const initBal = Number(Number(body.initial_balance || 0).toFixed(2))
                const nowIso = new Date().toISOString()
                const reg = {
                    id: state.nextCashRegisterId++,
                    opened_by_id: authUser.id,
                    opened_by_name: authUser.name || 'Admin',
                    status: 'open',
                    initial_balance: initBal,
                    closing_cash_balance: null,
                    closing_total_balance: null,
                    notes: body.notes || null,
                    opened_at: nowIso,
                    closed_at: null,
                }
                state.cashRegisters.push(reg)
                const initMov = {
                    id: state.nextCashMovementId++,
                    cash_register_id: reg.id,
                    order_id: null,
                    type: 'initial',
                    direction: 'in',
                    amount: initBal,
                    payment_method: 'Dinheiro',
                    description: 'SALDO INICIAL',
                    is_reversed: false,
                    created_by_name: authUser.name || 'Admin',
                    createdAt: nowIso,
                }
                state.cashMovements.push(initMov)
                sendJson(res, 201, {
                    msg: 'Caixa aberto com sucesso.',
                    is_open: true,
                    isOpen: true,
                    cashRegister: reg,
                    movements: [initMov],
                    summary: computeMockCashSummary(reg),
                })
                return
            }

            if (cleanPath === '/cash-register/close' && req.method === 'POST') {
                if (!requireAdmin()) return
                const openReg = state.cashRegisters.find((r) => r.status === 'open')
                if (!openReg) {
                    sendJson(res, 409, { msg: 'Não há nenhum caixa aberto para fechar.', status: 409 })
                    return
                }
                let countedCash = undefined
                if (body && body.counted_cash !== undefined && body.counted_cash !== null && String(body.counted_cash).trim() !== '') {
                    const normalized =
                        typeof body.counted_cash === 'string'
                            ? body.counted_cash.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.')
                            : body.counted_cash
                    const parsed = Number(normalized)
                    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000) {
                        sendJson(res, 400, { msg: 'Valor contado em dinheiro inválido', status: 400 })
                        return
                    }
                    countedCash = Number(parsed.toFixed(2))
                }
                const summary = computeMockCashSummary(openReg)
                let conference = null
                let confText = ''
                if (countedCash !== undefined) {
                    const expectedCash = Number(Number(summary.cash_balance || 0).toFixed(2))
                    const diff = Number((countedCash - expectedCash).toFixed(2))
                    const status = Math.abs(diff) < 0.005 ? 'exact' : diff > 0 ? 'surplus' : 'shortage'
                    conference = {
                        expected_cash: expectedCash,
                        counted_cash: countedCash,
                        cash_difference: diff,
                        status,
                    }
                    const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                    const sinal = diff > 0 ? '+' : diff < 0 ? '-' : ''
                    confText = `Conferência: contado R$ ${fmt(countedCash)} | esperado R$ ${fmt(expectedCash)} | dif. ${sinal}R$ ${fmt(Math.abs(diff))}`
                }
                const baseNote = body && typeof body.notes === 'string' ? body.notes.trim() : ''
                if (confText) {
                    openReg.notes = (baseNote ? `${baseNote} · ${confText}` : confText).slice(0, 255)
                } else if (baseNote) {
                    openReg.notes = baseNote.slice(0, 255)
                }
                openReg.status = 'closed'
                openReg.closed_at = new Date().toISOString()
                openReg.closing_cash_balance = summary.cash_balance
                openReg.closing_total_balance = summary.total_balance
                sendJson(res, 200, { msg: 'Caixa fechado com sucesso.', cashRegister: openReg, summary, conference })
                return
            }

            if (cleanPath === '/cash-register/movements' && req.method === 'POST') {
                const authUser = requireAdmin()
                if (!authUser) return
                const openReg = state.cashRegisters.find((r) => r.status === 'open')
                if (!openReg) {
                    sendJson(res, 409, { msg: 'Caixa fechado.', status: 409 })
                    return
                }
                const dir = body.direction === 'out' ? 'out' : 'in'
                const amt = Number(Number(body.amount || 0).toFixed(2))
                if (amt <= 0) {
                    sendJson(res, 400, { msg: 'Valor da movimentação inválido', status: 400 })
                    return
                }
                const rawMtd = String(body.payment_method || 'Dinheiro').trim() || 'Dinheiro'
                const isIfoodMtd = rawMtd.toLowerCase() === 'ifood'
                if (isIfoodMtd && dir === 'out') {
                    sendJson(res, 400, { msg: 'Valores do iFood só podem ser lançados como entrada no caixa.', status: 400 })
                    return
                }
                const mov = {
                    id: state.nextCashMovementId++,
                    cash_register_id: openReg.id,
                    order_id: null,
                    type: dir === 'out' ? 'withdrawal' : 'supply',
                    direction: dir,
                    amount: amt,
                    payment_method: isIfoodMtd ? 'iFood' : rawMtd,
                    description: String(body.description || '').trim() || (dir === 'out' ? 'Sangria' : isIfoodMtd ? 'Repasse iFood' : 'Suprimento'),
                    is_reversed: false,
                    created_by_name: authUser.name || 'Admin',
                    createdAt: new Date().toISOString(),
                }
                state.cashMovements.push(mov)
                sendJson(res, 201, {
                    msg: dir === 'in' ? 'Suprimento lançado no caixa.' : 'Sangria lançada no caixa.',
                    movement: mov,
                    summary: computeMockCashSummary(openReg),
                    cashRegister: openReg,
                })
                return
            }

            const cashDelMatch = cleanPath.match(/^\/cash-register\/movements\/(\d+)$/)
            if (cashDelMatch && req.method === 'DELETE') {
                if (!requireAdmin()) return
                const movId = Number(cashDelMatch[1])
                const openReg = state.cashRegisters.find((r) => r.status === 'open')
                if (!openReg) {
                    sendJson(res, 409, { msg: 'Caixa fechado.', status: 409 })
                    return
                }
                const idx = state.cashMovements.findIndex(
                    (m) => Number(m.id) === movId && Number(m.cash_register_id) === Number(openReg.id)
                )
                if (idx === -1) {
                    sendJson(res, 404, { msg: 'Lançamento não encontrado.', status: 404 })
                    return
                }
                if (state.cashMovements[idx].type === 'initial') {
                    sendJson(res, 400, { msg: 'Não é possível excluir o saldo inicial.', status: 400 })
                    return
                }
                state.cashMovements.splice(idx, 1)
                const movs = state.cashMovements.filter(
                    (m) => Number(m.cash_register_id) === Number(openReg.id) && !m.is_reversed
                )
                sendJson(res, 200, {
                    msg: 'Lançamento excluído.',
                    is_open: true,
                    isOpen: true,
                    cashRegister: openReg,
                    movements: movs,
                    summary: computeMockCashSummary(openReg),
                })
                return
            }

            if (cleanPath === '/cash-register/history' && req.method === 'GET') {
                if (!requireAdmin()) return
                sendJson(res, 200, {
                    data: [...state.cashRegisters].reverse(),
                    total: state.cashRegisters.length,
                    page: 1,
                    limit: 20,
                })
                return
            }

            // GET /store/status, PUT /store/status e PUT /store/schedule
            if (cleanPath === '/store/status') {
                if (req.method === 'GET') {
                    sendJson(res, 200, {
                        is_open: Boolean(state.storeOpen),
                        closed_message: state.storeClosedMessage || null,
                        auto_schedule_enabled: Boolean(state.autoScheduleEnabled),
                        business_hours: state.businessHours,
                        manual_override_active: false,
                        next_transition_at: null,
                    })
                    return
                }
                if (req.method === 'PUT') {
                    if (!requireAdmin()) return
                    if (!body || typeof body.is_open !== 'boolean') {
                        sendJson(res, 400, { msg: 'Campo is_open deve ser booleano (true ou false)', status: 400 })
                        return
                    }
                    state.storeOpen = body.is_open
                    if (body.closed_message !== undefined) {
                        state.storeClosedMessage = body.closed_message
                    }
                    sendJson(res, 200, {
                        is_open: Boolean(state.storeOpen),
                        closed_message: state.storeClosedMessage || null,
                        auto_schedule_enabled: Boolean(state.autoScheduleEnabled),
                        business_hours: state.businessHours,
                        manual_override_active: Boolean(state.autoScheduleEnabled),
                        next_transition_at: null,
                    })
                    return
                }
            }

            if (cleanPath === '/store/schedule' && req.method === 'PUT') {
                if (!requireAdmin()) return
                if (!body || typeof body.auto_schedule_enabled !== 'boolean' || !body.business_hours || typeof body.business_hours !== 'object') {
                    sendJson(res, 400, { msg: 'Dados da grade de horários inválidos', status: 400 })
                    return
                }
                for (let d = 0; d < 7; d += 1) {
                    const dia = body.business_hours[String(d)]
                    if (!dia || typeof dia.enabled !== 'boolean' || !Array.isArray(dia.shifts)) {
                        sendJson(res, 400, { msg: 'Informe todos os dias da semana corretamente na grade de horários', status: 400 })
                        return
                    }
                    if (dia.enabled && dia.shifts.length === 0) {
                        sendJson(res, 400, { msg: 'Adicione ao menos um turno para cada dia marcado como aberto', status: 400 })
                        return
                    }
                }
                state.autoScheduleEnabled = body.auto_schedule_enabled
                state.businessHours = body.business_hours
                sendJson(res, 200, {
                    msg: 'Horários de funcionamento atualizados com sucesso.',
                    is_open: Boolean(state.storeOpen),
                    closed_message: state.storeClosedMessage || null,
                    auto_schedule_enabled: Boolean(state.autoScheduleEnabled),
                    business_hours: state.businessHours,
                    manual_override_active: false,
                    next_transition_at: null,
                })
                return
            }

            // GET /app-config
            if (cleanPath === '/app-config' && req.method === 'GET') {
                const devAtivo = Boolean(state.errorReportsEnabled)
                sendJson(res, 200, {
                    environment: devAtivo ? 'development' : 'production',
                    isDevelopment: devAtivo,
                    errorReportsEnabled: devAtivo,
                    swaggerEnabled: devAtivo,
                    restaurantOpen: Boolean(state.storeOpen),
                })
                return
            }

            // /error-reports* (ativo apenas quando state.errorReportsEnabled === true)
            if (cleanPath === '/error-reports/my-device' || cleanPath === '/error-reports' || /^\/error-reports\/\d+$/.test(cleanPath)) {
                if (!state.errorReportsEnabled) {
                    sendJson(res, 404, { msg: 'Recurso não disponível neste ambiente.', status: 404 })
                    return
                }

                const TIPOS_ERRO = ['WhatsApp', 'Pedido', 'Cadastro', 'Login']
                const TIPOS_CONEXAO = ['Wi-Fi', 'Dados móveis', 'Outro']
                const STATUS_RELATO = ['Aberto', 'Em análise', 'Resolvido']

                if (cleanPath === '/error-reports/my-device') {
                    const authUser = requireAuth()
                    if (!authUser) return

                    if (req.method === 'GET') {
                        const perfil = state.deviceProfiles.find((p) => p.customer_id === authUser.id) || null
                        sendJson(res, 200, { deviceProfile: perfil })
                        return
                    }
                    if (req.method === 'PUT') {
                        const devType = String(body.device_type || '').trim()
                        const connType = String(body.connection_type || '').trim()
                        const carrier = String(body.carrier_or_provider || '').trim()
                        if (!devType || !connType || !carrier) {
                            sendJson(res, 400, {
                                msg: 'Informe o tipo do dispositivo, o tipo de conexão e a operadora ou provedor de internet',
                                status: 400,
                            })
                            return
                        }
                        if (!TIPOS_CONEXAO.includes(connType)) {
                            sendJson(res, 400, {
                                msg: `Tipo de conexão inválido. Opções permitidas: ${TIPOS_CONEXAO.join(', ')}`,
                                status: 400,
                            })
                            return
                        }
                        let perfil = state.deviceProfiles.find((p) => p.customer_id === authUser.id)
                        if (perfil) {
                            perfil.device_type = devType
                            perfil.connection_type = connType
                            perfil.carrier_or_provider = carrier
                        } else {
                            perfil = {
                                id: state.nextDeviceProfileId++,
                                customer_id: authUser.id,
                                device_type: devType,
                                connection_type: connType,
                                carrier_or_provider: carrier,
                            }
                            state.deviceProfiles.push(perfil)
                        }
                        sendJson(res, 200, { msg: 'Dados do dispositivo salvos com sucesso', deviceProfile: perfil })
                        return
                    }
                }

                if (cleanPath === '/error-reports') {
                    if (req.method === 'POST') {
                        const authHeader = req.headers.authorization || ''
                        const cookies = parseCookieHeader(req.headers.cookie)
                        let authUser = null
                        if (authHeader || cookies[ACCESS_COOKIE_NAME]) {
                            const rawToken = authHeader
                                ? (authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader)
                                : cookies[ACCESS_COOKIE_NAME]
                            const payload = verifyJwt(rawToken)
                            if (payload && payload.user) {
                                authUser = state.users.find((u) => u.id === Number(payload.user.id)) || null
                            }
                        }

                        const errorType = String(body.error_type || '').trim()
                        const comment = String(body.comment || '').trim()
                        if (!TIPOS_ERRO.includes(errorType)) {
                            sendJson(res, 400, {
                                msg: `Tipo de erro inválido. Opções permitidas: ${TIPOS_ERRO.join(', ')}`,
                                status: 400,
                            })
                            return
                        }
                        if (comment.length < 5 || comment.length > 2000) {
                            sendJson(res, 400, {
                                msg: 'Descreva o erro ocorrido (entre 5 e 2000 caracteres)',
                                status: 400,
                            })
                            return
                        }

                        const hasDeviceFields =
                            body.device_type !== undefined ||
                            body.connection_type !== undefined ||
                            body.carrier_or_provider !== undefined

                        let deviceProfile = null
                        let deviceType = String(body.device_type || '').trim()
                        let connectionType = String(body.connection_type || '').trim()
                        let carrierOrProvider = String(body.carrier_or_provider || '').trim()

                        if (authUser) {
                            if (hasDeviceFields) {
                                if (!deviceType || !connectionType || !carrierOrProvider) {
                                    sendJson(res, 400, {
                                        msg: 'Informe o tipo do dispositivo, o tipo de conexão e a operadora ou provedor de internet',
                                        status: 400,
                                    })
                                    return
                                }
                                if (!TIPOS_CONEXAO.includes(connectionType)) {
                                    sendJson(res, 400, {
                                        msg: `Tipo de conexão inválido. Opções permitidas: ${TIPOS_CONEXAO.join(', ')}`,
                                        status: 400,
                                    })
                                    return
                                }
                                deviceProfile = state.deviceProfiles.find((p) => p.customer_id === authUser.id)
                                if (deviceProfile) {
                                    deviceProfile.device_type = deviceType
                                    deviceProfile.connection_type = connectionType
                                    deviceProfile.carrier_or_provider = carrierOrProvider
                                } else {
                                    deviceProfile = {
                                        id: state.nextDeviceProfileId++,
                                        customer_id: authUser.id,
                                        device_type: deviceType,
                                        connection_type: connectionType,
                                        carrier_or_provider: carrierOrProvider,
                                    }
                                    state.deviceProfiles.push(deviceProfile)
                                }
                            } else {
                                deviceProfile = state.deviceProfiles.find((p) => p.customer_id === authUser.id) || null
                                if (!deviceProfile) {
                                    sendJson(res, 400, {
                                        msg: 'Informe o tipo do dispositivo, o tipo de conexão e a operadora ou provedor de internet',
                                        status: 400,
                                    })
                                    return
                                }
                                deviceType = deviceProfile.device_type
                                connectionType = deviceProfile.connection_type
                                carrierOrProvider = deviceProfile.carrier_or_provider
                            }
                        } else {
                            if (!deviceType || !connectionType || !carrierOrProvider) {
                                sendJson(res, 400, {
                                    msg: 'Informe o tipo do dispositivo, o tipo de conexão e a operadora ou provedor de internet',
                                    status: 400,
                                })
                                return
                            }
                            if (!TIPOS_CONEXAO.includes(connectionType)) {
                                sendJson(res, 400, {
                                    msg: `Tipo de conexão inválido. Opções permitidas: ${TIPOS_CONEXAO.join(', ')}`,
                                    status: 400,
                                })
                                return
                            }
                        }

                        const novoRelato = {
                            id: state.nextErrorReportId++,
                            customer_id: authUser ? authUser.id : null,
                            device_profile_id: deviceProfile ? deviceProfile.id : null,
                            error_type: errorType,
                            comment,
                            device_type: deviceType,
                            connection_type: connectionType,
                            carrier_or_provider: carrierOrProvider,
                            contact_info: authUser ? null : (String(body.contact_info || '').trim() || null),
                            page_origin: String(body.page_origin || '').trim() || null,
                            status: 'Aberto',
                            customer: authUser
                                ? { id: authUser.id, name: authUser.name, phone: authUser.phone }
                                : null,
                        }
                        state.errorReports.unshift(novoRelato)
                        sendJson(res, 201, {
                            msg: 'Relato de erro enviado com sucesso',
                            report: novoRelato,
                            deviceProfile,
                        })
                        return
                    }

                    if (req.method === 'GET') {
                        if (!requireAdmin()) return
                        sendJson(res, 200, state.errorReports)
                        return
                    }
                }

                const repMatch = cleanPath.match(/^\/error-reports\/(\d+)$/)
                if (repMatch) {
                    if (!requireAdmin()) return
                    const repId = Number(repMatch[1])
                    const idx = state.errorReports.findIndex((r) => r.id === repId)
                    if (idx === -1) {
                        sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                        return
                    }
                    if (req.method === 'PUT') {
                        const novoStatus = String(body.status || '').trim()
                        if (!STATUS_RELATO.includes(novoStatus)) {
                            sendJson(res, 400, {
                                msg: `Status inválido. Opções permitidas: ${STATUS_RELATO.join(', ')}`,
                                status: 400,
                            })
                            return
                        }
                        state.errorReports[idx] = { ...state.errorReports[idx], status: novoStatus }
                        sendJson(res, 200, { msg: 'Alterado com sucesso', update: true })
                        return
                    }
                    if (req.method === 'DELETE') {
                        state.errorReports.splice(idx, 1)
                        sendJson(res, 200, { msg: `ID ${repId} deletado com sucesso` })
                        return
                    }
                }
            }

            if (req.method === 'GET' && cleanPath === '/admin/customers/search') {
                if (!requireAdmin()) return
                const parsedSearchUrl = new URL(req.url || '/admin/customers/search', 'http://localhost')
                const q = String(parsedSearchUrl.searchParams.get('q') ?? parsedSearchUrl.searchParams.get('search') ?? '').trim()
                if (!q || q.length > 120) {
                    sendJson(res, 400, { msg: 'Filtro search inválido: informe entre 1 e 120 caracteres válidos', status: 400 })
                    return
                }
                const qDigits = cleanDigits(q)
                const qNormPhone = normalizePhone(q)
                const qLower = q.toLowerCase()
                const matches = state.users
                    .filter((u) => {
                        const nameLower = String(u.name || '').toLowerCase()
                        const phoneStr = String(u.phone || '')
                        if (qLower.length >= 2 && nameLower.includes(qLower)) return true
                        if (qDigits.length >= 3 && (phoneStr.includes(qDigits) || (qNormPhone && phoneStr.includes(qNormPhone)))) return true
                        return false
                    })
                    .slice(0, 20)
                    .map((u) => ({
                        id: u.id,
                        name: u.name,
                        phone: u.phone,
                        address: u.address || null,
                        has_password: Boolean(u.password),
                        addresses: state.addresses.filter((a) => a.customer_id === u.id),
                    }))
                sendJson(res, 200, matches)
                return
            }

            const resendWaMatch = cleanPath.match(/^\/admin\/orders\/(\d+)\/resend-whatsapp$/)
            if (req.method === 'POST' && resendWaMatch) {
                if (!requireAdmin()) return
                const orderId = Number(resendWaMatch[1])
                const order = state.orders.find((o) => o.id === orderId)
                if (!order) {
                    sendJson(res, 404, { msg: 'Registro não encontrado', status: 404 })
                    return
                }
                if (order.status === 'Cancelado') {
                    sendJson(res, 400, { msg: 'Não é possível reenviar WhatsApp para um pedido cancelado.', status: 400 })
                    return
                }
                if (!state.botReady) {
                    const msgOff = 'Bot desconectado. Verifique a leitura do QR Code no container bot.'
                    order.whatsapp_status = 'failed'
                    order.whatsapp_error = msgOff
                    sendJson(res, 503, {
                        msg: msgOff,
                        status: 503,
                        whatsapp_status: 'failed',
                        whatsapp_error: msgOff,
                    })
                    return
                }
                order.whatsapp_status = 'sent'
                order.whatsapp_error = null
                const owner = state.users.find((u) => u.id === order.customer_id)
                const typeChosen = (body && body.type) || ((order.status === 'Saiu para entrega' || order.status === 'Entregue') ? 'dispatch' : 'confirmation')
                if (typeChosen === 'dispatch') {
                    state.sentDispatches.push({ orderId: order.id, phone: owner ? owner.phone : null })
                } else {
                    state.sentOrders.push({ orderId: order.id, phone: owner ? owner.phone : null, status: order.status })
                }
                sendJson(res, 200, {
                    msg: 'Mensagem de WhatsApp reenviada com sucesso.',
                    orderId: order.id,
                    type: typeChosen,
                    whatsapp_status: 'sent',
                    whatsapp_error: null,
                })
                return
            }

            if (req.method === 'POST' && cleanPath === '/auth/forgot-password') {
                const phoneClean = normalizePhone(body.phone)
                if (!isValidPhone(phoneClean)) {
                    sendJson(res, 400, { msg: 'Número de telefone inválido', status: 400 })
                    return
                }
                const lastReq = state.otpCooldowns.get(phoneClean) || 0
                if (Date.now() - lastReq < 60000) {
                    sendJson(res, 429, { msg: 'Aguarde 60 segundos antes de solicitar um novo código.', status: 429 })
                    return
                }
                if (!state.botReady) {
                    sendJson(res, 503, {
                        msg: 'Serviço de envio de código via WhatsApp indisponível no momento. Tente novamente em instantes.',
                        status: 503,
                    })
                    return
                }
                state.otpCooldowns.set(phoneClean, Date.now())
                const found = state.users.find((u) => u.phone === phoneClean)
                if (found) {
                    const code = String(crypto.randomInt(100000, 1000000))
                    found.reset_code_hash = hashRefreshToken(code)
                    found.reset_expires_at = Date.now() + 10 * 60 * 1000
                    found.reset_attempts = 0
                    found.reset_requested_at = Date.now()
                    state.lastOtpByPhone[phoneClean] = code
                    state.sentTexts.push({
                        phone: phoneClean,
                        text: `Seu código de verificação Shimã Sushi é: ${code}. Válido por 10 minutos.`,
                    })
                }
                sendJson(res, 200, {
                    msg: 'Se o número estiver cadastrado, você receberá um código no WhatsApp.',
                })
                return
            }

            if (req.method === 'POST' && cleanPath === '/auth/reset-password') {
                const phoneClean = normalizePhone(body.phone)
                const code = String(body.code || '').trim()
                const newPassword = String(body.newPassword || '')
                const repeatPassword = body.repeatPassword
                if (!isValidPhone(phoneClean)) {
                    sendJson(res, 400, { msg: 'Número de telefone inválido', status: 400 })
                    return
                }
                if (!/^\d{6}$/.test(code)) {
                    sendJson(res, 400, { msg: 'Informe o código de 6 dígitos enviado no WhatsApp', status: 400 })
                    return
                }
                if (newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
                    sendJson(res, 400, { msg: 'A senha deve ter entre 8 e 72 bytes/caracteres', status: 400 })
                    return
                }
                if (repeatPassword !== undefined && repeatPassword !== newPassword) {
                    sendJson(res, 400, { msg: 'As senhas não coincidem', status: 400 })
                    return
                }
                const found = state.users.find((u) => u.phone === phoneClean)
                if (!found || !found.reset_code_hash || !found.reset_expires_at || Date.now() > found.reset_expires_at || (found.reset_attempts || 0) >= 5) {
                    sendJson(res, 400, { msg: 'Código inválido ou expirado. Solicite um novo código.', status: 400 })
                    return
                }
                if (hashRefreshToken(code) !== found.reset_code_hash) {
                    found.reset_attempts = (found.reset_attempts || 0) + 1
                    if (found.reset_attempts >= 5) {
                        found.reset_code_hash = null
                        found.reset_expires_at = null
                    }
                    sendJson(res, 400, { msg: 'Código inválido ou expirado. Solicite um novo código.', status: 400 })
                    return
                }
                found.password = newPassword
                found.reset_code_hash = null
                found.reset_expires_at = null
                found.reset_attempts = 0
                found.reset_requested_at = null
                for (const rt of state.refreshTokens) {
                    if (rt.userId === found.id && rt.revokedAt === null) {
                        rt.revokedAt = Date.now()
                    }
                }
                sendJson(res, 200, { msg: 'Senha redefinida com sucesso! Faça login com sua nova senha.' })
                return
            }

            if (req.method === 'POST' && cleanPath === '/admin/customers/soft') {
                if (!requireAdmin()) return
                const nameClean = String(body && body.name ? body.name : '').trim()
                const hasPhone =
                    body &&
                    body.phone !== undefined &&
                    body.phone !== null &&
                    String(body.phone).trim() !== ''
                const phoneClean = hasPhone ? normalizePhone(body.phone) : null
                if (nameClean.length < 2) {
                    sendJson(res, 400, { msg: 'Nome inválido: informe entre 2 e 120 caracteres com letras', status: 400 })
                    return
                }
                if (hasPhone && !isValidPhone(phoneClean)) {
                    sendJson(res, 400, { msg: 'Número de telefone inválido', status: 400 })
                    return
                }
                if (hasPhone && state.users.some((u) => u.phone === phoneClean)) {
                    sendJson(res, 400, { msg: 'Telefone já cadastrado', status: 400 })
                    return
                }
                let cpfClean = null
                if (body && body.cpf) {
                    cpfClean = cleanDigits(body.cpf)
                    if (!isValidCpf(cpfClean)) {
                        sendJson(res, 400, { msg: 'CPF inválido', status: 400 })
                        return
                    }
                    if (state.users.some((u) => u.cpf && u.cpf === cpfClean)) {
                        sendJson(res, 400, { msg: 'CPF já cadastrado', status: 400 })
                        return
                    }
                }
                let savedAddr = null
                const newCustId = state.nextId++
                if (body && body.address && typeof body.address === 'object') {
                    const rawAddr = body.address
                    const cleanCep = cleanDigits(rawAddr.CEP ?? rawAddr.cep)
                    const viaMock = CEP_MOCK_CATALOG[cleanCep] || null
                    savedAddr = {
                        id: state.nextAddressId++,
                        customer_id: newCustId,
                        name: rawAddr.name ? String(rawAddr.name) : 'Principal',
                        CEP: cleanCep,
                        estado: String(rawAddr.estado || (viaMock ? viaMock.estado : 'ES')).toUpperCase(),
                        rua: String(rawAddr.rua || (viaMock ? viaMock.rua : '')),
                        numero_casa: String(rawAddr.numero_casa || 'S/N'),
                        bairro: String(rawAddr.bairro || (viaMock ? viaMock.bairro : '')),
                        cidade: String(rawAddr.cidade || (viaMock ? viaMock.cidade : '')),
                        referencia: rawAddr.referencia || null,
                    }
                    state.addresses.push(savedAddr)
                }
                const novoCliente = {
                    id: newCustId,
                    name: nameClean,
                    password: null,
                    cpf: cpfClean,
                    phone: phoneClean,
                    address: savedAddr ? `${savedAddr.rua}, ${savedAddr.numero_casa} - ${savedAddr.bairro}, ${savedAddr.cidade}/${savedAddr.estado}` : null,
                    role: 'user',
                    addresses: savedAddr ? [savedAddr] : [],
                }
                state.users.push(novoCliente)
                const { password: _pw, reset_code_hash: _rc, ...pubCust } = novoCliente
                sendJson(res, 201, {
                    msg: 'Cliente cadastrado com sucesso no PDV.',
                    customer: pubCust,
                    addresses: savedAddr ? [savedAddr] : [],
                })
                return
            }

            if (req.method === 'POST' && cleanPath === '/auth/soft-account/check') {
                const phoneClean = normalizePhone(body && body.phone)
                if (!isValidPhone(phoneClean)) {
                    sendJson(res, 400, { msg: 'Número de telefone inválido', status: 400 })
                    return
                }
                const found = state.users.find((u) => u.phone === phoneClean)
                const hasSoftAccount = Boolean(found && (found.password === null || found.password === undefined))
                sendJson(res, 200, { hasSoftAccount })
                return
            }

            if (req.method === 'POST' && cleanPath === '/auth/soft-account/request-otp') {
                const phoneClean = normalizePhone(body && body.phone)
                if (!isValidPhone(phoneClean)) {
                    sendJson(res, 400, { msg: 'Número de telefone inválido', status: 400 })
                    return
                }
                const lastReq = state.otpCooldowns.get(phoneClean) || 0
                if (Date.now() - lastReq < 60000) {
                    sendJson(res, 429, { msg: 'Aguarde 60 segundos antes de solicitar um novo código.', status: 429 })
                    return
                }
                if (!state.botReady) {
                    sendJson(res, 503, {
                        msg: 'Serviço de envio de código via WhatsApp indisponível no momento. Tente novamente em instantes.',
                        status: 503,
                    })
                    return
                }
                state.otpCooldowns.set(phoneClean, Date.now())
                const found = state.users.find((u) => u.phone === phoneClean && (u.password === null || u.password === undefined))
                if (found) {
                    const code = String(crypto.randomInt(100000, 1000000))
                    found.reset_code_hash = hashRefreshToken(code)
                    found.reset_expires_at = Date.now() + 10 * 60 * 1000
                    found.reset_attempts = 0
                    found.reset_requested_at = Date.now()
                    state.lastOtpByPhone[phoneClean] = code
                    state.sentTexts.push({
                        phone: phoneClean,
                        text: `Seu código para ativar sua conta Shimã Sushi é: ${code}.`,
                    })
                }
                sendJson(res, 200, {
                    msg: 'Se existir um cadastro rápido para este número, você receberá um código no WhatsApp.',
                })
                return
            }

            if (req.method === 'POST' && cleanPath === '/auth/soft-account/verify-otp') {
                const phoneClean = normalizePhone(body && body.phone)
                const code = String(body && body.code ? body.code : '').trim()
                if (!isValidPhone(phoneClean)) {
                    sendJson(res, 400, { msg: 'Número de telefone inválido', status: 400 })
                    return
                }
                if (!/^\d{6}$/.test(code)) {
                    sendJson(res, 400, { msg: 'Informe o código de 6 dígitos enviado no WhatsApp', status: 400 })
                    return
                }
                const found = state.users.find((u) => u.phone === phoneClean && (u.password === null || u.password === undefined))
                if (!found || !found.reset_code_hash || !found.reset_expires_at || Date.now() > found.reset_expires_at || (found.reset_attempts || 0) >= 5) {
                    sendJson(res, 400, { msg: 'Código inválido ou expirado. Solicite um novo código.', status: 400 })
                    return
                }
                if (hashRefreshToken(code) !== found.reset_code_hash) {
                    found.reset_attempts = (found.reset_attempts || 0) + 1
                    if (found.reset_attempts >= 5) {
                        found.reset_code_hash = null
                        found.reset_expires_at = null
                    }
                    sendJson(res, 400, { msg: 'Código inválido ou expirado. Solicite um novo código.', status: 400 })
                    return
                }
                found.reset_code_hash = null
                found.reset_expires_at = null
                found.reset_attempts = 0
                found.reset_requested_at = null
                const userAddrs = state.addresses.filter((a) => a.customer_id === found.id)
                const latestAddr = userAddrs.length > 0 ? userAddrs[userAddrs.length - 1] : null
                sendJson(res, 200, {
                    msg: 'Código confirmado.',
                    prefill: {
                        name: found.name,
                        phone: found.phone,
                        address: latestAddr
                            ? {
                                  name: latestAddr.name,
                                  CEP: latestAddr.CEP,
                                  estado: latestAddr.estado,
                                  rua: latestAddr.rua,
                                  numero_casa: latestAddr.numero_casa,
                                  bairro: latestAddr.bairro,
                                  cidade: latestAddr.cidade,
                                  referencia: latestAddr.referencia,
                              }
                            : null,
                    },
                })
                return
            }

            sendJson(res, 404, { msg: 'Página não encontrada', status: 404 })
        })
    })

    server.on('connection', (socket) => {
        if (typeof socket.setNoDelay === 'function') {
            socket.setNoDelay(true)
        }
    })
    server.keepAliveTimeout = 60000
    server.headersTimeout = 65000

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()

    const emitSseEvent = (eventType, payload = {}) => {
        state.sseSeq += 1
        const safeData = {
            type: eventType,
            ...payload,
            timestamp: payload.timestamp || new Date().toISOString(),
        }
        const frame = `id: ${state.sseSeq}\nevent: ${eventType}\ndata: ${JSON.stringify(safeData)}\n\n`
        for (const client of Array.from(state.sseClients)) {
            if (client.res.writableEnded) {
                state.sseClients.delete(client)
                continue
            }
            try {
                client.res.write(frame)
            } catch (_e) {
                state.sseClients.delete(client)
            }
        }
    }

    const dropSseClients = () => {
        for (const client of Array.from(state.sseClients)) {
            try {
                client.res.end()
            } catch (_e) {
                // noop
            }
            state.sseClients.delete(client)
        }
    }

    return {
        url: `http://127.0.0.1:${port}`,
        state,
        signJwt,
        emitSseEvent,
        dropSseClients,
        close: () =>
            new Promise((resolve) => {
                dropSseClients()
                if (typeof server.closeAllConnections === 'function') {
                    server.closeAllConnections()
                }
                server.close(resolve)
            }),
    }
}

module.exports = {
    createMockBackendServer,
    signJwt,
}
