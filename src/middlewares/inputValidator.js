const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const { resolveCanonicalAddon, CATALOG_OPTION_TYPES } = require('../cfg/addonCatalog.js');
const { ALLOWED_CUSTOMIZATION_TYPES, ALLOWED_HIGHLIGHTS_MODES } = require('../cfg/customizationRules.js');
const { validateBusinessHours } = require('../cfg/storeSchedule.js');
const { normalizeDiscountType } = require('../cfg/discountRules.js');

const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 100;
const MAX_ORDER_ITEMS_PER_ORDER = 50;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_ORDER_STATUSES = [
    'Em preparo',
    'Pendente',
    'Confirmado',
    'Saiu para entrega',
    'Entregue',
    'Cancelado',
];

const ALLOWED_PAYMENT_METHODS = [
    'Cartão Crédito',
    'Cartão Débito',
    'Cartão Crédito e Débito',
    'Pix',
    'Voucher',
    'Dinheiro',
    'Não confirmada',
];

const ALLOWED_CASH_MOVEMENT_METHODS = [
    ...ALLOWED_PAYMENT_METHODS,
    'iFood',
];

const ALLOWED_ORDER_TYPES = ['delivery', 'pickup', 'dine_in'];
const ALLOWED_ORDER_ORIGINS = ['site', 'pdv', 'whatsapp'];

const ORDER_TYPE_MAP = {
    delivery: 'delivery',
    entrega: 'delivery',
    teleentrega: 'delivery',
    'tele entrega': 'delivery',
    pickup: 'pickup',
    retirada: 'pickup',
    'retirada balcao': 'pickup',
    'retirada no balcao': 'pickup',
    balcao: 'pickup',
    dine_in: 'dine_in',
    'dine-in': 'dine_in',
    'dine in': 'dine_in',
    local: 'dine_in',
    'consumo local': 'dine_in',
    'consumo no local': 'dine_in',
    mesa: 'dine_in',
    restaurante: 'dine_in',
};

const PAYMENT_METHOD_MAP = {
    'cartao credito': 'Cartão Crédito',
    'cartao de credito': 'Cartão Crédito',
    credito: 'Cartão Crédito',
    'cartao debito': 'Cartão Débito',
    'cartao de debito': 'Cartão Débito',
    debito: 'Cartão Débito',
    'cartao credito e debito': 'Cartão Crédito e Débito',
    'cartao de credito e debito': 'Cartão Crédito e Débito',
    'cartao credito/debito': 'Cartão Crédito e Débito',
    'cartao de credito/debito': 'Cartão Crédito e Débito',
    pix: 'Pix',
    voucher: 'Voucher',
    dinheiro: 'Dinheiro',
    'nao confirmada': 'Não confirmada',
    'nao confirmado': 'Não confirmada',
};

function isPlainObject(value) {
    return (
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        !(value instanceof Date)
    );
}

// Remove propriedades perigosas para evitar prototype pollution
function stripDangerousKeys(obj) {
    if (!isPlainObject(obj)) return {};
    const clean = {};
    for (const key of Object.keys(obj)) {
        if (!DANGEROUS_KEYS.has(key)) {
            clean[key] = obj[key];
        }
    }
    return clean;
}

// Normaliza Unicode, remove bytes nulos, tags HTML/script (completas ou truncadas) e protocolos perigosos em loop até estabilizar
function sanitizeText(value) {
    if (typeof value !== 'string') return '';
    let current = value
        .normalize('NFC')
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

    for (let i = 0; i < 8; i++) {
        const next = current
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
            .replace(/<[^>]*>/g, ' ')
            .replace(/<[a-zA-Z!/][^>]*$/g, ' ')
            .replace(/(?:(?:javascript|vbscript)\s*:|data\s*:\s*text\/html)/gi, '');
        if (next === current) {
            break;
        }
        current = next;
    }

    return current
        .replace(/[<>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// Sanitiza e normaliza a forma de pagamento para um dos valores canônicos permitidos
function normalizePaymentMethod(rawValue) {
    if (typeof rawValue !== 'string') return null;
    const sanitized = sanitizeText(rawValue);
    if (!sanitized) return null;
    const key = sanitized
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    return PAYMENT_METHOD_MAP[key] || null;
}

// Sanitiza e normaliza a forma de pagamento para movimentações manuais de caixa (inclui iFood em entradas)
function normalizeCashMovementPaymentMethod(rawValue) {
    if (typeof rawValue !== 'string') return null;
    const sanitized = sanitizeText(rawValue);
    if (!sanitized) return null;
    const key = sanitized
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    if (key === 'ifood' || key === 'i-food' || key === 'i food') {
        return 'iFood';
    }
    return PAYMENT_METHOD_MAP[key] || null;
}

// Sanitiza e normaliza o tipo/modalidade do pedido para delivery, pickup ou dine_in
function normalizeOrderType(rawValue) {
    if (typeof rawValue !== 'string') return null;
    const sanitized = sanitizeText(rawValue);
    if (!sanitized) return null;
    const key = sanitized
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    return ORDER_TYPE_MAP[key] || null;
}

function sanitizeEmail(value) {
    if (typeof value !== 'string') return '';
    return value
        .replace(/[\x00-\x1F\x7F]/g, '')
        .trim()
        .toLowerCase();
}

function sanitizeCpf(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    return String(value).replace(/\D/g, '');
}

function sanitizeCep(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    return String(value).replace(/\D/g, '');
}

function sanitizePhone(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    let digits = String(value).replace(/\D/g, '');
    // Remove prefixos 00 / 0 de discagem internacional antes de avaliar o DDI 55 (ex.: 005527... -> 5527...)
    if (digits.length > 11 && digits.startsWith('0')) {
        digits = digits.replace(/^0+/, '');
    }
    if ((digits.length === 13 || digits.length === 14) && digits.startsWith('550')) {
        digits = digits.slice(3);
    } else if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        digits = digits.slice(2);
    }
    if (digits.length > 10 && digits.startsWith('0')) {
        digits = digits.replace(/^0+/, '');
    }
    return digits;
}

function isValidEmail(email) {
    return (
        typeof email === 'string' &&
        email.length <= 254 &&
        /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)
    );
}

// Valida dígitos verificadores e rejeita sequências repetidas no CPF
function isValidCpf(cpf) {
    if (typeof cpf !== 'string' || !/^\d{11}$/.test(cpf)) return false;
    if (/^(\d)\1{10}$/.test(cpf)) return false;

    const digits = cpf.split('').map(Number);

    let sum1 = 0;
    for (let i = 0; i < 9; i++) {
        sum1 += digits[i] * (10 - i);
    }
    let d1 = (sum1 * 10) % 11;
    if (d1 === 10) d1 = 0;
    if (d1 !== digits[9]) return false;

    let sum2 = 0;
    for (let i = 0; i < 10; i++) {
        sum2 += digits[i] * (11 - i);
    }
    let d2 = (sum2 * 10) % 11;
    if (d2 === 10) d2 = 0;
    return d2 === digits[10];
}

function isValidCep(cep) {
    return typeof cep === 'string' && /^\d{8}$/.test(cep) && cep !== '00000000';
}

function isValidBrazilPhone(digits) {
    if (typeof digits !== 'string' || !/^\d+$/.test(digits)) return false;
    let national = digits;
    if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
        national = digits.slice(2);
    } else if (digits.length !== 10 && digits.length !== 11) {
        return false;
    }
    const ddd = Number(national.slice(0, 2));
    return ddd >= 11 && ddd <= 99;
}

function isValidPositiveInt(value) {
    if (typeof value === 'number') {
        return Number.isInteger(value) && value >= 1 && value <= 2147483647;
    }
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
        const num = Number(value.trim());
        return Number.isSafeInteger(num) && num >= 1 && num <= 2147483647;
    }
    return false;
}

function parseValidNumber(value) {
    if (typeof value === 'boolean' || (typeof value === 'object' && value !== null)) {
        return NaN;
    }
    if (typeof value === 'string' && !value.trim()) {
        return NaN;
    }
    const num = Number(value);
    return Number.isFinite(num) ? num : NaN;
}

function parseOrderDate(value) {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }
    if (typeof value !== 'string' && typeof value !== 'number') {
        return null;
    }
    if (typeof value === 'string' && !value.trim()) {
        return null;
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isValidNonNegativeInt(value) {
    if (typeof value === 'number') {
        return Number.isInteger(value) && value >= 0 && value <= 100000;
    }
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
        const num = Number(value.trim());
        return Number.isSafeInteger(num) && num >= 0 && num <= 100000;
    }
    return false;
}

function validateNameField(name) {
    if (name.length < 2 || name.length > 120 || !/[a-zA-ZÀ-ÿ]/.test(name)) {
        return 'Nome inválido: informe entre 2 e 120 caracteres com letras';
    }
    return null;
}

function validatePasswordField(password) {
    // bcrypt trunca silenciosamente após 72 bytes UTF-8
    if (
        typeof password !== 'string' ||
        password.includes('\0') ||
        password.length < 8 ||
        password.trim().length < 8 ||
        Buffer.byteLength(password, 'utf8') > 72
    ) {
        return 'A senha deve ter entre 8 e 72 bytes/caracteres';
    }
    return null;
}

function validateAddressField(address) {
    if (address.length < 5 || address.length > 255) {
        return 'O endereço deve ter entre 5 e 255 caracteres';
    }
    return null;
}

const ADDRESS_FIELD_KEYS = ['CEP', 'cep', 'estado', 'rua', 'numero_casa', 'bairro', 'cidade', 'referencia'];
const ADDRESS_NAME_KEYS = ['name', 'address_name', 'apelido', 'label'];

// Formata os campos estruturados da tabela addresses em texto resumido para customers.address
function formatAddressSummary(addr) {
    if (!addr || typeof addr !== 'object') return '';
    const base = `${addr.rua}, ${addr.numero_casa} - ${addr.bairro}, ${addr.cidade}/${addr.estado} - CEP ${addr.CEP}`;
    const withRef = addr.referencia ? `${base} (${addr.referencia})` : base;
    return withRef.slice(0, 255);
}

// Formata o endereço escolhido no pedido incluindo seu nome/apelido para histórico e WhatsApp
function formatOrderDeliveryAddress(addr) {
    const summary = formatAddressSummary(addr);
    if (!summary) return '';
    const label = typeof addr.name === 'string' ? sanitizeText(addr.name) : '';
    if (!label) return summary.slice(0, 300);
    return `[${label}] ${summary}`.slice(0, 300);
}

function validateAddressLabelText(label) {
    if (!label || label.length < 2 || label.length > 80 || !/[a-zA-ZÀ-ÿ0-9]/.test(label)) {
        return 'Nome do endereço inválido: informe entre 2 e 80 caracteres válidos';
    }
    return null;
}

// Sanitiza e valida os campos da tabela addresses (name/apelido, CEP, estado, rua, numero_casa, bairro, cidade, referencia)
function extractValidatedAddressFields(
    rawSource,
    { requireAllCoreFields, allowViaCepAutoFill = false, ignorePlainNameKey = false }
) {
    const raw = stripDangerousKeys(rawSource);
    const cleaned = {};
    const missingViaCepFields = [];

    const allowedNameKeys = ignorePlainNameKey
        ? ['address_name', 'apelido', 'label']
        : ADDRESS_NAME_KEYS;
    const presentNameKeys = allowedNameKeys.filter((key) => raw[key] !== undefined);
    if (presentNameKeys.length > 0) {
        const sanitizedNames = [];
        for (const key of presentNameKeys) {
            if (typeof raw[key] !== 'string') {
                return { error: `Formato inválido para o campo ${key}` };
            }
            const sanitized = sanitizeText(raw[key]);
            const nameErr = validateAddressLabelText(sanitized);
            if (nameErr) {
                return { error: nameErr };
            }
            sanitizedNames.push(sanitized);
        }
        if (new Set(sanitizedNames).size > 1) {
            return {
                error: 'Conflito entre os campos de nome do endereço informados (name/apelido/label)',
            };
        }
        cleaned.name = sanitizedNames[0];
    } else if (requireAllCoreFields) {
        cleaned.name = 'Principal';
    }

    const cepKeys = ['CEP', 'cep'].filter((key) => raw[key] !== undefined);
    if (cepKeys.length > 0) {
        const sanitizedCeps = [];
        for (const key of cepKeys) {
            if (typeof raw[key] !== 'string') {
                return { error: `Formato inválido para o campo ${key}` };
            }
            const cep = sanitizeCep(raw[key]);
            if (!isValidCep(cep)) {
                return { error: 'CEP inválido: informe 8 dígitos válidos' };
            }
            sanitizedCeps.push(cep);
        }
        if (sanitizedCeps.length > 1 && sanitizedCeps[0] !== sanitizedCeps[1]) {
            return { error: 'Conflito entre campos CEP e cep informados' };
        }
        cleaned.CEP = sanitizedCeps[0];
    } else if (requireAllCoreFields) {
        return {
            error: 'Todos os campos obrigatórios do endereço (CEP, estado, rua, numero_casa, bairro, cidade) devem ser informados',
        };
    }

    const textRules = [
        { key: 'estado', min: 2, max: 60, msg: 'Estado inválido: informe entre 2 e 60 caracteres com letras' },
        { key: 'rua', min: 2, max: 150, msg: 'Rua inválida: informe entre 2 e 150 caracteres com letras' },
        { key: 'bairro', min: 2, max: 120, msg: 'Bairro inválido: informe entre 2 e 120 caracteres com letras' },
        { key: 'cidade', min: 2, max: 120, msg: 'Cidade inválida: informe entre 2 e 120 caracteres com letras' },
    ];

    for (const rule of textRules) {
        if (raw[rule.key] !== undefined) {
            if (typeof raw[rule.key] !== 'string') {
                return { error: `Formato inválido para o campo ${rule.key}` };
            }
            let sanitized = sanitizeText(raw[rule.key]);
            if (sanitized.length < rule.min || sanitized.length > rule.max || !/[a-zA-ZÀ-ÿ]/.test(sanitized)) {
                return { error: rule.msg };
            }
            if (rule.key === 'estado' && sanitized.length === 2) {
                sanitized = sanitized.toUpperCase();
            }
            cleaned[rule.key] = sanitized;
        } else if (requireAllCoreFields) {
            if (allowViaCepAutoFill) {
                missingViaCepFields.push(rule.key);
            } else {
                return {
                    error: 'Todos os campos obrigatórios do endereço (CEP, estado, rua, numero_casa, bairro, cidade) devem ser informados',
                };
            }
        }
    }

    if (raw.numero_casa !== undefined) {
        if (typeof raw.numero_casa !== 'string' && typeof raw.numero_casa !== 'number') {
            return { error: 'Formato inválido para o campo numero_casa' };
        }
        const numero = sanitizeText(String(raw.numero_casa));
        if (!numero || numero.length > 20 || !/[a-zA-Z0-9]/.test(numero)) {
            return { error: 'Número da casa inválido: informe entre 1 e 20 caracteres válidos' };
        }
        cleaned.numero_casa = numero;
    } else if (requireAllCoreFields) {
        return {
            error: 'Todos os campos obrigatórios do endereço (CEP, estado, rua, numero_casa, bairro, cidade) devem ser informados',
        };
    }

    if (raw.referencia !== undefined) {
        if (raw.referencia === null) {
            cleaned.referencia = null;
        } else if (typeof raw.referencia !== 'string') {
            return { error: 'Formato inválido para o campo referencia' };
        } else {
            const ref = sanitizeText(raw.referencia);
            if (ref.length > 255) {
                return { error: 'Referência inválida: máximo de 255 caracteres' };
            }
            cleaned.referencia = ref || null;
        }
    } else if (requireAllCoreFields) {
        cleaned.referencia = null;
    }

    return {
        cleaned,
        needsViaCepAutoFill: missingViaCepFields.length > 0,
    };
}

// Valida parâmetros numéricos positivos na URL (:id)
function validateIdParam(req, res, next) {
    if (!isValidPositiveInt(req.params.id)) {
        return next(new RequisicaoIncorreta('ID inválido: informe um número inteiro positivo'));
    }
    req.params.id = String(Number(String(req.params.id).trim()));
    return next();
}

// Sanitiza e valida os dados de cadastro (/register e POST /users/)
function validateRegisterInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados para cadastro inválidos'));
    }

    const raw = stripDangerousKeys(req.body);
    // Campo email comentado temporariamente no cadastro (mantido no DB e importações)
    const requiredTextFields = ['name', 'password', 'repeatPassword', /* 'email', */ 'cpf'];
    for (const field of requiredTextFields) {
        if (raw[field] !== undefined && typeof raw[field] !== 'string') {
            return next(new RequisicaoIncorreta(`Formato inválido para o campo ${field}`));
        }
    }
    if (raw.phone !== undefined && typeof raw.phone !== 'string' && typeof raw.phone !== 'number') {
        return next(new RequisicaoIncorreta('Formato inválido para o campo phone'));
    }

    const name = typeof raw.name === 'string' ? sanitizeText(raw.name) : '';
    // const email = typeof raw.email === 'string' ? sanitizeEmail(raw.email) : '';
    const cpf = typeof raw.cpf === 'string' ? sanitizeCpf(raw.cpf) : '';
    const phone = raw.phone !== undefined ? sanitizePhone(raw.phone) : '';
    const password = typeof raw.password === 'string' ? raw.password : '';
    const repeatPassword = typeof raw.repeatPassword === 'string' ? raw.repeatPassword : '';

    if (!name || !password || !repeatPassword || /* !email || */ !cpf || !phone) {
        return next(
            new RequisicaoIncorreta(
                'Todos os campos obrigatórios (name, password, repeatPassword, cpf, address, phone) devem ser informados'
            )
        );
    }

    if (password !== repeatPassword) {
        return next(new RequisicaoIncorreta('As senhas não coincidem'));
    }

    const fieldError =
        validateNameField(name) ||
        // (!isValidEmail(email) ? 'Formato de email inválido' : null) ||
        (!isValidCpf(cpf) ? 'CPF inválido' : null) ||
        validatePasswordField(password) ||
        (!isValidBrazilPhone(phone) ? 'Número de telefone inválido' : null);

    if (fieldError) {
        return next(new RequisicaoIncorreta(fieldError));
    }

    // Aceita endereço estruturado em `address: { ... }` ou diretamente na raiz do payload
    const hasFlatAddress = ADDRESS_FIELD_KEYS.some((key) => raw[key] !== undefined);
    let addressSource = null;
    if (raw.address !== undefined) {
        if (!isPlainObject(raw.address)) {
            return next(
                new RequisicaoIncorreta(
                    'Endereço inválido: informe um objeto com CEP, estado, rua, numero_casa, bairro e cidade'
                )
            );
        }
        addressSource = raw.address;
    } else if (hasFlatAddress) {
        addressSource = raw;
    } else {
        return next(
            new RequisicaoIncorreta(
                'Todos os campos obrigatórios (name, password, repeatPassword, cpf, address, phone) devem ser informados'
            )
        );
    }

    const { cleaned: cleanedAddress, error: addressError } = extractValidatedAddressFields(
        addressSource,
        {
            requireAllCoreFields: true,
            ignorePlainNameKey: addressSource === raw,
        }
    );
    if (addressError) {
        return next(new RequisicaoIncorreta(addressError));
    }

    // Repassa apenas os campos esperados (impede mass assignment de role/id)
    req.body = {
        name,
        password,
        repeatPassword,
        // email,
        cpf,
        address: cleanedAddress,
        phone,
    };
    return next();
}

// Sanitiza e valida credenciais de login (POST /login) usando CPF ou telefone/WhatsApp e senha (email comentado por hora)
function validateLoginInput(req, res, next) {
    if (req.body === undefined) {
        return next(new RequisicaoIncorreta('CPF ou telefone e senha são obrigatórios'));
    }
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Formato de credenciais inválido'));
    }

    const raw = stripDangerousKeys(req.body);
    if (
        /* (raw.email !== undefined && typeof raw.email !== 'string') || */
        (raw.cpf !== undefined && typeof raw.cpf !== 'string') ||
        (raw.phone !== undefined && typeof raw.phone !== 'string' && typeof raw.phone !== 'number') ||
        (raw.password !== undefined && typeof raw.password !== 'string') ||
        (raw.rememberMe !== undefined && typeof raw.rememberMe !== 'boolean')
    ) {
        return next(new RequisicaoIncorreta('Formato de credenciais inválido'));
    }

    const rememberMe = Boolean(raw.rememberMe);
    // const email = raw.email ? sanitizeEmail(raw.email) : '';
    const hasCpf = raw.cpf !== undefined && String(raw.cpf).trim() !== '';
    const hasPhone = raw.phone !== undefined && String(raw.phone).trim() !== '';
    if (hasCpf && hasPhone) {
        return next(new RequisicaoIncorreta('Informe apenas CPF ou telefone para login'));
    }

    const password = raw.password || '';
    if ((!hasCpf && !hasPhone) || !password) {
        return next(new RequisicaoIncorreta('CPF ou telefone e senha são obrigatórios'));
    }
    if (password.includes('\0') || Buffer.byteLength(password, 'utf8') > 72) {
        return next(new RequisicaoIncorreta('Senha inválida'));
    }

    if (hasCpf) {
        const cpf = sanitizeCpf(raw.cpf);
        /* if (!isValidEmail(email)) {
            return next(new RequisicaoIncorreta('Formato de email inválido'));
        } */
        if (!isValidCpf(cpf)) {
            return next(new RequisicaoIncorreta('CPF inválido'));
        }
        req.body = { /* email, */ cpf, password, rememberMe };
        return next();
    }

    const phone = sanitizePhone(raw.phone);
    if (!isValidBrazilPhone(phone)) {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }
    req.body = { /* email, */ phone, password, rememberMe };
    return next();
}

// Sanitiza e valida atualização de cliente (PUT /users/:id), bloqueando alterações de role/id
function validateCustomerUpdateInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta());
    }

    const raw = stripDangerousKeys(req.body);
    const cleaned = {};

    if (raw.name !== undefined) {
        if (typeof raw.name !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para o campo name'));
        }
        const name = sanitizeText(raw.name);
        const err = validateNameField(name);
        if (err) return next(new RequisicaoIncorreta(err));
        cleaned.name = name;
    }

    /* Comentado por hora: atualização de email substituída por CPF
    if (raw.email !== undefined) {
        if (typeof raw.email !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para o campo email'));
        }
        const email = sanitizeEmail(raw.email);
        if (!isValidEmail(email)) {
            return next(new RequisicaoIncorreta('Formato de email inválido'));
        }
        cleaned.email = email;
    }
    */

    if (raw.cpf !== undefined) {
        if (typeof raw.cpf !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para o campo cpf'));
        }
        const cpf = sanitizeCpf(raw.cpf);
        if (!isValidCpf(cpf)) {
            return next(new RequisicaoIncorreta('CPF inválido'));
        }
        cleaned.cpf = cpf;
    }

    const hasFlatAddress = ADDRESS_FIELD_KEYS.some((key) => raw[key] !== undefined);
    if (raw.address !== undefined) {
        if (!isPlainObject(raw.address)) {
            return next(new RequisicaoIncorreta('Formato inválido para o campo address'));
        }
        const { cleaned: cleanedAddress, error: addressError } = extractValidatedAddressFields(
            raw.address,
            { requireAllCoreFields: false }
        );
        if (addressError) return next(new RequisicaoIncorreta(addressError));
        if (Object.keys(cleanedAddress).length === 0) {
            return next(new RequisicaoIncorreta('Nenhum campo válido informado para atualização de endereço'));
        }
        cleaned.address = cleanedAddress;
    } else if (hasFlatAddress) {
        const { cleaned: cleanedAddress, error: addressError } = extractValidatedAddressFields(
            raw,
            { requireAllCoreFields: false, ignorePlainNameKey: true }
        );
        if (addressError) return next(new RequisicaoIncorreta(addressError));
        if (Object.keys(cleanedAddress).length > 0) {
            cleaned.address = cleanedAddress;
        }
    }

    if (raw.phone !== undefined) {
        if (typeof raw.phone !== 'string' && typeof raw.phone !== 'number') {
            return next(new RequisicaoIncorreta('Formato inválido para o campo phone'));
        }
        const phone = sanitizePhone(raw.phone);
        if (!isValidBrazilPhone(phone)) {
            return next(new RequisicaoIncorreta('Número de telefone inválido'));
        }
        cleaned.phone = phone;
    }

    if (raw.password !== undefined) {
        const err = validatePasswordField(raw.password);
        if (err) return next(new RequisicaoIncorreta(err));
        cleaned.password = raw.password;
    }

    if (Object.keys(cleaned).length === 0) {
        return next(new RequisicaoIncorreta('Nenhum dado válido informado para atualização'));
    }

    if (raw.currentPassword !== undefined) {
        if (
            typeof raw.currentPassword !== 'string' ||
            raw.currentPassword.includes('\0') ||
            Buffer.byteLength(raw.currentPassword, 'utf8') > 72
        ) {
            return next(new RequisicaoIncorreta('Senha atual inválida'));
        }
        cleaned.currentPassword = raw.currentPassword;
    }

    req.body = cleaned;
    return next();
}

// Valida e normaliza a lista de múltiplos itens do pedido (menu_item_id + quantity)
function extractValidatedOrderItemsList(rawItems) {
    if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > MAX_ORDER_ITEMS_PER_ORDER) {
        return { error: `order_items deve ser uma lista com 1 a ${MAX_ORDER_ITEMS_PER_ORDER} itens` };
    }

    const items = [];
    for (const entry of rawItems) {
        if (!isPlainObject(entry)) {
            return { error: 'Item de order_items inválido' };
        }
        const cleanEntry = stripDangerousKeys(entry);

        const idKeys = ['menu_item_id', 'order_items_id'].filter((key) => cleanEntry[key] !== undefined);
        if (idKeys.length === 0) {
            return { error: 'menu_item_id do item do pedido deve ser um inteiro positivo' };
        }
        const parsedIds = [];
        for (const key of idKeys) {
            if (!isValidPositiveInt(cleanEntry[key])) {
                return { error: 'menu_item_id do item do pedido deve ser um inteiro positivo' };
            }
            parsedIds.push(Number(String(cleanEntry[key]).trim()));
        }
        if (parsedIds.length > 1 && parsedIds[0] !== parsedIds[1]) {
            return { error: 'Conflito entre menu_item_id e order_items_id no item do pedido' };
        }

        const qtyKeys = ['quantity', 'qty'].filter((key) => cleanEntry[key] !== undefined);
        let parsedQty = 1;
        if (qtyKeys.length > 0) {
            const parsedQtys = [];
            for (const key of qtyKeys) {
                if (!isValidPositiveInt(cleanEntry[key]) || Number(String(cleanEntry[key]).trim()) > 10000) {
                    return { error: 'Quantidade do item do pedido inválida' };
                }
                parsedQtys.push(Number(String(cleanEntry[key]).trim()));
            }
            if (parsedQtys.length > 1 && parsedQtys[0] !== parsedQtys[1]) {
                return { error: 'Conflito entre quantity e qty no item do pedido' };
            }
            parsedQty = parsedQtys[0];
        }

        let cleanNotes = null;
        if (cleanEntry.notes !== undefined && cleanEntry.notes !== null) {
            if (typeof cleanEntry.notes !== 'string') {
                return { error: 'Observação do item inválida' };
            }
            const trimmedNotes = sanitizeText(cleanEntry.notes);
            if (trimmedNotes.length > 255) {
                return { error: 'Observação do item inválida: máximo de 255 caracteres' };
            }
            cleanNotes = trimmedNotes || null;
        }

        let cleanCustomizations = [];
        if (cleanEntry.customizations !== undefined) {
            const { customizations, error: custError } = extractValidatedItemCustomizations(
                cleanEntry.customizations
            );
            if (custError) {
                return { error: custError };
            }
            cleanCustomizations = customizations;
        }

        items.push({
            menu_item_id: parsedIds[0],
            quantity: parsedQty,
            notes: cleanNotes,
            ...(cleanCustomizations.length > 0 ? { customizations: cleanCustomizations } : {}),
        });
    }

    return { items };
}

// Valida e sanitiza as personalizações de um item de pedido (trocas, retiradas, cobertura paga, extras, yakisoba)
function extractValidatedItemCustomizations(rawCustomizations) {
    if (!Array.isArray(rawCustomizations)) {
        return { error: 'customizations do item deve ser uma lista' };
    }
    if (rawCustomizations.length > 30) {
        return { error: 'Máximo de 30 personalizações por item do pedido' };
    }

    const customizations = [];
    for (const entry of rawCustomizations) {
        if (!isPlainObject(entry)) {
            return { error: 'Personalização de item inválida' };
        }
        const clean = stripDangerousKeys(entry);
        const type = typeof clean.customization_type === 'string'
            ? sanitizeText(clean.customization_type)
            : '';
        if (!ALLOWED_CUSTOMIZATION_TYPES.includes(type)) {
            return { error: 'Tipo de personalização inválido' };
        }

        const out = { customization_type: type };

        if (clean.group_id !== undefined && clean.group_id !== null && clean.group_id !== '') {
            if (!isValidPositiveInt(clean.group_id)) {
                return { error: 'group_id da personalização deve ser um inteiro positivo' };
            }
            out.group_id = Number(String(clean.group_id).trim());
        }

        const rawOptId = clean.selected_option_id !== undefined ? clean.selected_option_id : clean.option_id;
        if (rawOptId !== undefined && rawOptId !== null && rawOptId !== '') {
            if (!isValidPositiveInt(rawOptId)) {
                return { error: 'option_id da personalização deve ser um inteiro positivo' };
            }
            out.option_id = Number(String(rawOptId).trim());
        }

        const rawOptName =
            clean.selected_option_name !== undefined
                ? clean.selected_option_name
                : (clean.option_name !== undefined ? clean.option_name : clean.value);
        if (rawOptName !== undefined && rawOptName !== null && rawOptName !== '') {
            if (typeof rawOptName !== 'string') {
                return { error: 'Nome da opção da personalização inválido' };
            }
            const sanitizedOptName = sanitizeText(rawOptName);
            if (!sanitizedOptName || sanitizedOptName.length > 120) {
                return { error: 'Nome da opção da personalização inválido' };
            }
            out.option_name = sanitizedOptName;
            if (type === 'yakisoba_flavor' || type === 'big_hot_jelly') {
                out.value = sanitizedOptName;
            }
        }

        if (clean.quantity !== undefined && clean.quantity !== null) {
            if (!isValidPositiveInt(clean.quantity) || Number(String(clean.quantity).trim()) > 100) {
                return { error: 'Quantidade da personalização inválida (1 a 100)' };
            }
            out.quantity = Number(String(clean.quantity).trim());
        }

        customizations.push(out);
    }

    return { customizations };
}

// Valida e normaliza a lista de peças unitárias do combo personalizado (unit_id + quantity)
function extractValidatedUnitItemsList(rawUnits) {
    if (!Array.isArray(rawUnits) || rawUnits.length === 0 || rawUnits.length > MAX_ORDER_ITEMS_PER_ORDER) {
        return { error: `unit_items deve ser uma lista com 1 a ${MAX_ORDER_ITEMS_PER_ORDER} itens` };
    }

    const items = [];
    for (const entry of rawUnits) {
        if (!isPlainObject(entry)) {
            return { error: 'Item de unit_items inválido' };
        }
        const cleanEntry = stripDangerousKeys(entry);
        if (!isValidPositiveInt(cleanEntry.unit_id)) {
            return { error: 'unit_id do item do combo deve ser um inteiro positivo' };
        }

        const qtyKeys = ['quantity', 'qty'].filter((key) => cleanEntry[key] !== undefined);
        let parsedQty = 1;
        if (qtyKeys.length > 0) {
            const parsedQtys = [];
            for (const key of qtyKeys) {
                if (!isValidPositiveInt(cleanEntry[key]) || Number(String(cleanEntry[key]).trim()) > 10000) {
                    return { error: 'Quantidade da peça unitária inválida' };
                }
                parsedQtys.push(Number(String(cleanEntry[key]).trim()));
            }
            if (parsedQtys.length > 1 && parsedQtys[0] !== parsedQtys[1]) {
                return { error: 'Conflito entre quantity e qty na peça unitária' };
            }
            parsedQty = parsedQtys[0];
        }

        items.push({
            unit_id: Number(String(cleanEntry.unit_id).trim()),
            quantity: parsedQty,
        });
    }

    return { items };
}

// Valida e normaliza a lista de adicionais contra o catálogo canônico do servidor
function extractValidatedAddonsList(rawAddons) {
    if (!Array.isArray(rawAddons) || rawAddons.length === 0 || rawAddons.length > MAX_ORDER_ITEMS_PER_ORDER) {
        return { error: `addons deve ser uma lista com 1 a ${MAX_ORDER_ITEMS_PER_ORDER} itens` };
    }

    const items = [];
    for (const entry of rawAddons) {
        if (!isPlainObject(entry)) {
            return { error: 'Item de addons inválido' };
        }
        const cleanEntry = stripDangerousKeys(entry);
        const sanitizedName = typeof cleanEntry.name === 'string' ? sanitizeText(cleanEntry.name) : '';
        const hasCatalogOptionId =
            cleanEntry.catalog_option_id !== undefined &&
            cleanEntry.catalog_option_id !== null &&
            cleanEntry.catalog_option_id !== '';
        let catalogOptionId = null;
        if (hasCatalogOptionId) {
            if (!isValidPositiveInt(cleanEntry.catalog_option_id)) {
                return { error: 'catalog_option_id do adicional deve ser um inteiro positivo' };
            }
            catalogOptionId = Number(String(cleanEntry.catalog_option_id).trim());
        }

        const canonical = sanitizedName ? resolveCanonicalAddon(sanitizedName) : null;
        if (!canonical && !catalogOptionId) {
            return { error: 'Adicional inválido ou não disponível no cardápio' };
        }

        const qtyKeys = ['quantity', 'qty'].filter((key) => cleanEntry[key] !== undefined);
        let parsedQty = 1;
        if (qtyKeys.length > 0) {
            const parsedQtys = [];
            for (const key of qtyKeys) {
                if (!isValidPositiveInt(cleanEntry[key]) || Number(String(cleanEntry[key]).trim()) > 10000) {
                    return { error: 'Quantidade do adicional inválida' };
                }
                parsedQtys.push(Number(String(cleanEntry[key]).trim()));
            }
            if (parsedQtys.length > 1 && parsedQtys[0] !== parsedQtys[1]) {
                return { error: 'Conflito entre quantity e qty no adicional' };
            }
            parsedQty = parsedQtys[0];
        }

        items.push({
            ...(catalogOptionId ? { catalog_option_id: catalogOptionId } : {}),
            ...(canonical ? { name: canonical.name } : (sanitizedName ? { name: sanitizedName } : {})),
            quantity: parsedQty,
        });
    }

    return { items };
}

// Sanitiza e valida campos opcionais de desconto (discount_type + discount_value / discount_amount / discount_percent)
function extractValidatedDiscountFields(raw, cleaned) {
    const rawTypeCandidate =
        raw.discount_type !== undefined ? raw.discount_type : raw.discountType;
    const rawValCandidate =
        raw.discount_value !== undefined ? raw.discount_value : raw.discountValue;
    const hasAmountShortcut = raw.discount_amount !== undefined;
    const hasPercentShortcut = raw.discount_percent !== undefined;

    if (
        rawTypeCandidate === undefined &&
        rawValCandidate === undefined &&
        !hasAmountShortcut &&
        !hasPercentShortcut
    ) {
        return null;
    }

    let resolvedType = 'amount';
    let candidateValue = rawValCandidate;

    if (hasPercentShortcut && hasAmountShortcut) {
        return 'Informe apenas discount_amount ou discount_percent, não ambos.';
    }
    if (hasPercentShortcut) {
        resolvedType = 'percent';
        if (candidateValue === undefined) candidateValue = raw.discount_percent;
    } else if (hasAmountShortcut) {
        resolvedType = 'amount';
        if (candidateValue === undefined) candidateValue = raw.discount_amount;
    }

    if (rawTypeCandidate !== undefined && rawTypeCandidate !== null && String(rawTypeCandidate).trim() !== '') {
        const normalized = normalizeDiscountType(String(rawTypeCandidate));
        if (!normalized) {
            return 'Tipo de desconto inválido. Use valor (amount) ou porcentagem (percent).';
        }
        resolvedType = normalized;
    }

    if (candidateValue === null || candidateValue === '' || candidateValue === undefined) {
        cleaned.discount_type = resolvedType;
        cleaned.discount_value = 0;
        return null;
    }

    if (typeof candidateValue === 'string') {
        candidateValue = candidateValue.replace(/R\$|%/gi, '').replace(/\s+/g, '').replace(',', '.');
    }
    const parsed = parseValidNumber(candidateValue);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > 100000) {
        return 'Valor de desconto inválido.';
    }
    if (resolvedType === 'percent' && parsed > 100) {
        return 'Porcentagem de desconto inválida: informe entre 0% e 100%.';
    }

    cleaned.discount_type = resolvedType;
    cleaned.discount_value = Number(parsed.toFixed(2));
    return null;
}

const PREORDER_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const PREORDER_MAX_HORIZON_MS = 366 * 24 * 60 * 60 * 1000;
const ALLOWED_PREORDER_SCOPES = ['today', 'upcoming', 'active', 'all'];

function parseScheduledForInput(rawValue) {
    let candidate = rawValue;
    if (typeof candidate === 'string') {
        const trimmed = candidate.trim();
        if (!trimmed) return { error: 'Data e horário da encomenda inválidos' };
        // Interpreta ISO sem offset (ex.: "2026-12-23T20:30") como Horário de Brasília (-03:00)
        if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(trimmed)) {
            candidate = `${trimmed.replace(' ', 'T')}-03:00`;
        } else {
            candidate = trimmed;
        }
    } else if (!(candidate instanceof Date)) {
        return { error: 'Data e horário da encomenda inválidos' };
    }

    const parsed = candidate instanceof Date ? new Date(candidate.getTime()) : new Date(candidate);
    if (Number.isNaN(parsed.getTime())) {
        return { error: 'Data e horário da encomenda inválidos' };
    }
    if (parsed.getTime() > Date.now() + PREORDER_MAX_HORIZON_MS) {
        return { error: 'Data da encomenda muito distante: máximo de 365 dias à frente' };
    }
    return { value: parsed };
}

// Sanitiza e valida os campos base do model Order (usado em criação e atualização)
function extractValidatedOrderFields(raw, { requireAllCoreFields }) {
    const cleaned = {};
    let usedItemsAsOrderItems = false;

    if (raw.customer_id !== undefined) {
        if (!isValidPositiveInt(raw.customer_id)) {
            return { error: 'customer_id deve ser um inteiro positivo' };
        }
        cleaned.customer_id = Number(String(raw.customer_id).trim());
    }

    if (raw.address_id !== undefined) {
        if (raw.address_id === null) {
            cleaned.address_id = null;
        } else if (!isValidPositiveInt(raw.address_id)) {
            return { error: 'address_id deve ser um inteiro positivo' };
        } else {
            cleaned.address_id = Number(String(raw.address_id).trim());
        }
    }

    const orderTypeKeys = ['order_type', 'orderType'].filter((key) => raw[key] !== undefined);
    if (orderTypeKeys.length > 0) {
        const normalizedTypes = [];
        for (const key of orderTypeKeys) {
            const normalized = normalizeOrderType(raw[key]);
            if (!normalized) {
                return {
                    error: `Tipo de pedido inválido. Opções permitidas: ${ALLOWED_ORDER_TYPES.join(', ')}`,
                };
            }
            normalizedTypes.push(normalized);
        }
        if (normalizedTypes.length > 1 && normalizedTypes[0] !== normalizedTypes[1]) {
            return { error: 'Conflito entre campos order_type e orderType informados' };
        }
        cleaned.order_type = normalizedTypes[0];
    }

    const tableKeys = ['table_number', 'tableNumber'].filter((key) => raw[key] !== undefined);
    if (tableKeys.length > 0) {
        const normalizedTables = [];
        for (const key of tableKeys) {
            const val = raw[key];
            if (val === null || val === '') {
                normalizedTables.push(null);
            } else if (typeof val !== 'string' && typeof val !== 'number') {
                return { error: 'Formato inválido para o número da mesa' };
            } else {
                const tableSanitized = sanitizeText(String(val));
                if (tableSanitized.length > 20) {
                    return { error: 'Número da mesa inválido: máximo de 20 caracteres' };
                }
                normalizedTables.push(tableSanitized || null);
            }
        }
        if (normalizedTables.length > 1 && normalizedTables[0] !== normalizedTables[1]) {
            return { error: 'Conflito entre campos table_number e tableNumber informados' };
        }
        cleaned.table_number = normalizedTables[0];
    }

    if (requireAllCoreFields) {
        if (raw.order_items !== undefined && raw.order_items_id !== undefined) {
            return { error: 'Informe apenas order_items ou order_items_id na criação do pedido' };
        }

        if (raw.unit_items !== undefined) {
            const { items: unitItems, error: unitError } = extractValidatedUnitItemsList(raw.unit_items);
            if (unitError) {
                return { error: unitError };
            }
            cleaned.unit_items = unitItems;
        }

        if (raw.addons !== undefined) {
            const { items: addonsList, error: addonsError } = extractValidatedAddonsList(raw.addons);
            if (addonsError) {
                return { error: addonsError };
            }
            cleaned.addons = addonsList;
        }

        if (raw.order_items !== undefined) {
            const { items, error } = extractValidatedOrderItemsList(raw.order_items);
            if (error) {
                return { error };
            }
            cleaned.order_items = items;
            cleaned.order_items_id = items[0].menu_item_id;
        } else if (
            raw.order_items_id === undefined &&
            Array.isArray(raw.items) &&
            raw.items.length > 0 &&
            raw.items.every(
                (entry) =>
                    isPlainObject(entry) &&
                    (entry.menu_item_id !== undefined || entry.order_items_id !== undefined)
            )
        ) {
            const { items, error } = extractValidatedOrderItemsList(raw.items);
            if (error) {
                return { error };
            }
            cleaned.order_items = items;
            cleaned.order_items_id = items[0].menu_item_id;
            usedItemsAsOrderItems = true;
        } else if (raw.order_items_id !== undefined) {
            if (!isValidPositiveInt(raw.order_items_id)) {
                return { error: 'order_items_id deve ser um inteiro positivo' };
            }
            cleaned.order_items_id = Number(String(raw.order_items_id).trim());
        } else if (cleaned.unit_items && cleaned.unit_items.length > 0) {
            cleaned.order_items = [];
            cleaned.order_items_id = null;
        } else if (cleaned.addons && cleaned.addons.length > 0) {
            const effectiveOrderType = cleaned.order_type || 'delivery';
            if (effectiveOrderType === 'delivery') {
                return {
                    error: 'Pedidos para entrega (delivery) exigem ao menos um combo, prato ou peça do cardápio além dos adicionais.',
                };
            }
            cleaned.order_items = [];
            cleaned.order_items_id = null;
        } else {
            return { error: 'order_items_id deve ser um inteiro positivo' };
        }
    } else {
        if (raw.unit_items !== undefined) {
            if (Array.isArray(raw.unit_items) && raw.unit_items.length === 0) {
                cleaned.unit_items = [];
            } else {
                const { items: unitItems, error: unitError } = extractValidatedUnitItemsList(raw.unit_items);
                if (unitError) {
                    return { error: unitError };
                }
                cleaned.unit_items = unitItems;
            }
        }

        if (raw.addons !== undefined) {
            if (Array.isArray(raw.addons) && raw.addons.length === 0) {
                cleaned.addons = [];
            } else {
                const { items: addonsList, error: addonsError } = extractValidatedAddonsList(raw.addons);
                if (addonsError) {
                    return { error: addonsError };
                }
                cleaned.addons = addonsList;
            }
        }

        if (raw.order_items !== undefined || raw.order_items_id !== undefined) {
            if (raw.order_items !== undefined) {
                if (Array.isArray(raw.order_items) && raw.order_items.length === 0) {
                    cleaned.order_items = [];
                    cleaned.order_items_id = null;
                } else {
                    const { items, error } = extractValidatedOrderItemsList(raw.order_items);
                    if (error) {
                        return { error };
                    }
                    cleaned.order_items = items;
                    cleaned.order_items_id = items[0].menu_item_id;
                }
            } else {
                if (!isValidPositiveInt(raw.order_items_id)) {
                    return { error: 'order_items_id deve ser um inteiro positivo' };
                }
                cleaned.order_items_id = Number(String(raw.order_items_id).trim());
            }
        }
    }

    if (raw.order_date !== undefined) {
        const parsedDate = parseOrderDate(raw.order_date);
        if (!parsedDate) {
            return { error: 'Data do pedido inválida' };
        }
        cleaned.order_date = parsedDate;
    } else if (requireAllCoreFields) {
        cleaned.order_date = new Date();
    }

    if (raw.total_amount !== undefined) {
        const total = parseValidNumber(raw.total_amount);
        if (Number.isNaN(total) || total <= 0 || total > 100000) {
            return { error: 'Valor total do pedido inválido' };
        }
        cleaned.total_amount = Number(total.toFixed(2));
    }

    if (raw.delivery_fee !== undefined) {
        if (raw.delivery_fee === null || raw.delivery_fee === '') {
            cleaned.delivery_fee = 0;
        } else {
            let feeCandidate = raw.delivery_fee;
            if (typeof feeCandidate === 'string') {
                feeCandidate = feeCandidate.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
            }
            const parsedFee = parseValidNumber(feeCandidate);
            if (Number.isNaN(parsedFee) || parsedFee < 0 || parsedFee > 10000) {
                return { error: 'Taxa de entrega inválida: informe um valor entre 0 e 10000' };
            }
            cleaned.delivery_fee = Number(parsedFee.toFixed(2));
        }
    }

    if (raw.delivery_fee_to_be_arranged !== undefined) {
        if (typeof raw.delivery_fee_to_be_arranged !== 'boolean') {
            return { error: 'Campo delivery_fee_to_be_arranged deve ser booleano (true ou false)' };
        }
        cleaned.delivery_fee_to_be_arranged = raw.delivery_fee_to_be_arranged;
    }

    if (raw.status !== undefined) {
        if (typeof raw.status !== 'string') {
            return { error: 'Status do pedido inválido' };
        }
        const status = sanitizeText(raw.status);
        if (!ALLOWED_ORDER_STATUSES.includes(status)) {
            return { error: 'Status do pedido inválido' };
        }
        cleaned.status = status;
    }

    if (raw.notes !== undefined) {
        if (raw.notes === null) {
            cleaned.notes = null;
        } else if (typeof raw.notes !== 'string') {
            return { error: 'Formato inválido para o campo notes' };
        } else {
            const notesSanitized = sanitizeText(raw.notes);
            if (notesSanitized.length > 1000) {
                return { error: 'Observações inválidas: máximo de 1000 caracteres' };
            }
            cleaned.notes = notesSanitized || null;
        }
    }

    if (raw.is_preorder !== undefined) {
        if (typeof raw.is_preorder !== 'boolean') {
            return { error: 'Campo is_preorder deve ser booleano (true ou false)' };
        }
        cleaned.is_preorder = raw.is_preorder;
    }

    if (raw.scheduled_for !== undefined) {
        if (raw.scheduled_for === null || raw.scheduled_for === '') {
            cleaned.scheduled_for = null;
        } else {
            const { value: parsedScheduled, error: schedErr } = parseScheduledForInput(raw.scheduled_for);
            if (schedErr) {
                return { error: schedErr };
            }
            cleaned.scheduled_for = parsedScheduled;
        }
    }

    if (raw.preorder_note !== undefined) {
        if (raw.preorder_note === null) {
            cleaned.preorder_note = null;
        } else if (typeof raw.preorder_note !== 'string') {
            return { error: 'Formato inválido para o campo preorder_note' };
        } else {
            const noteSanitized = sanitizeText(raw.preorder_note);
            if (noteSanitized.length > 255) {
                return { error: 'Observação da encomenda inválida: máximo de 255 caracteres' };
            }
            cleaned.preorder_note = noteSanitized || null;
        }
    }

    const paymentKeys = ['payment_method', 'paymentMethod'].filter((key) => raw[key] !== undefined);
    if (paymentKeys.length > 0) {
        const normalizedValues = [];
        for (const key of paymentKeys) {
            const normalized = normalizePaymentMethod(raw[key]);
            if (!normalized) {
                return {
                    error: `Forma de pagamento inválida. Opções permitidas: ${ALLOWED_PAYMENT_METHODS.join(', ')}`,
                };
            }
            normalizedValues.push(normalized);
        }
        if (normalizedValues.length > 1 && normalizedValues[0] !== normalizedValues[1]) {
            return { error: 'Conflito entre campos de forma de pagamento informados' };
        }
        cleaned.payment_method = normalizedValues[0];
    } else if (requireAllCoreFields) {
        const isUnpaidOrPdv =
            raw.paid === false ||
            String(raw.origin || '').trim().toLowerCase() === 'pdv';
        cleaned.payment_method = isUnpaidOrPdv ? 'Não confirmada' : 'Pix';
    }

    if (raw.change_for !== undefined) {
        if (raw.change_for === null || raw.change_for === '') {
            cleaned.change_for = null;
        } else {
            let candidate = raw.change_for;
            if (typeof candidate === 'string') {
                candidate = candidate.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
            }
            const parsedChange = parseValidNumber(candidate);
            if (Number.isNaN(parsedChange) || parsedChange <= 0 || parsedChange > 100000) {
                return { error: 'Valor para troco inválido' };
            }
            cleaned.change_for = Number(parsedChange.toFixed(2));
        }
    }

    if (raw.courier_id !== undefined) {
        if (raw.courier_id === null || raw.courier_id === '') {
            cleaned.courier_id = null;
        } else if (!isValidPositiveInt(raw.courier_id)) {
            return { error: 'ID do motoboy inválido' };
        } else {
            cleaned.courier_id = Number(raw.courier_id);
        }
    }

    if (raw.courier_name !== undefined) {
        if (raw.courier_name === null) {
            cleaned.courier_name = null;
        } else if (typeof raw.courier_name !== 'string') {
            return { error: 'Formato inválido para o nome do motoboy' };
        } else {
            const courierSanitized = sanitizeText(raw.courier_name);
            if (courierSanitized.length > 100) {
                return { error: 'Nome do motoboy inválido: máximo de 100 caracteres' };
            }
            cleaned.courier_name = courierSanitized || null;
        }
    }

    if (raw.estimated_delivery_at !== undefined) {
        if (raw.estimated_delivery_at === null || raw.estimated_delivery_at === '') {
            cleaned.estimated_delivery_at = null;
        } else {
            const parsedEta = parseOrderDate(raw.estimated_delivery_at);
            if (!parsedEta) {
                return { error: 'Horário estimado de entrega inválido' };
            }
            cleaned.estimated_delivery_at = parsedEta;
        }
    }

    if (raw.origin !== undefined) {
        if (typeof raw.origin !== 'string') {
            return { error: `Origem do pedido inválida. Opções permitidas: ${ALLOWED_ORDER_ORIGINS.join(', ')}` };
        }
        const originClean = sanitizeText(raw.origin).toLowerCase();
        if (!ALLOWED_ORDER_ORIGINS.includes(originClean)) {
            return { error: `Origem do pedido inválida. Opções permitidas: ${ALLOWED_ORDER_ORIGINS.join(', ')}` };
        }
        cleaned.origin = originClean;
    }

    if (raw.paid !== undefined) {
        if (typeof raw.paid !== 'boolean') {
            return { error: 'Campo paid deve ser booleano (true ou false)' };
        }
        cleaned.paid = raw.paid;
    }

    if (raw.require_open_cash_register !== undefined) {
        if (typeof raw.require_open_cash_register !== 'boolean') {
            return { error: 'Campo require_open_cash_register deve ser booleano' };
        }
        cleaned.require_open_cash_register = raw.require_open_cash_register;
    }

    if (raw.skip_auto_print !== undefined) {
        if (typeof raw.skip_auto_print !== 'boolean') {
            return { error: 'Campo skip_auto_print deve ser booleano' };
        }
        cleaned.skip_auto_print = raw.skip_auto_print;
    }

    if (raw.payments !== undefined) {
        if (!Array.isArray(raw.payments) || raw.payments.length === 0 || raw.payments.length > 20) {
            return { error: 'Lista de pagamentos dividida inválida' };
        }
        const sanitizedPayments = [];
        for (const p of raw.payments) {
            if (!isPlainObject(p)) {
                return { error: 'Item de pagamento inválido' };
            }
            const cleanP = stripDangerousKeys(p);
            const rawMethod = cleanP.payment_method ?? cleanP.method;
            const normMethod = normalizePaymentMethod(rawMethod);
            if (!normMethod) {
                return {
                    error: `Forma de pagamento inválida. Opções permitidas: ${ALLOWED_PAYMENT_METHODS.join(', ')}`,
                };
            }
            let amtCandidate = cleanP.amount;
            if (typeof amtCandidate === 'string') {
                amtCandidate = amtCandidate.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
            }
            const amt = parseValidNumber(amtCandidate);
            if (Number.isNaN(amt) || amt <= 0 || amt > 100000) {
                return { error: 'Valor do pagamento inválido' };
            }
            let pNotes = null;
            if (cleanP.notes !== undefined && cleanP.notes !== null) {
                if (typeof cleanP.notes !== 'string') {
                    return { error: 'Observação do pagamento inválida' };
                }
                pNotes = sanitizeText(cleanP.notes).slice(0, 255) || null;
            }
            sanitizedPayments.push({
                payment_method: normMethod,
                amount: Number(amt.toFixed(2)),
                ...(pNotes ? { notes: pNotes } : {}),
            });
        }
        cleaned.payments = sanitizedPayments;
    }

    if (requireAllCoreFields && raw.customer !== undefined) {
        if (!isPlainObject(raw.customer)) {
            return { error: 'Dados do cliente inválidos para o pedido.' };
        }
        const rawCust = stripDangerousKeys(raw.customer);
        if (typeof rawCust.name !== 'string') {
            return { error: 'Nome inválido: informe entre 2 e 120 caracteres com letras' };
        }
        const custName = sanitizeText(rawCust.name);
        const custNameErr = validateNameField(custName);
        if (custNameErr) {
            return { error: custNameErr };
        }
        let custPhone = null;
        if (rawCust.phone !== undefined && rawCust.phone !== null && String(rawCust.phone).trim() !== '') {
            if (typeof rawCust.phone !== 'string' && typeof rawCust.phone !== 'number') {
                return { error: 'Número de telefone inválido' };
            }
            custPhone = sanitizePhone(rawCust.phone);
            if (!isValidBrazilPhone(custPhone)) {
                return { error: 'Número de telefone inválido' };
            }
        }
        cleaned.customer = { name: custName, phone: custPhone };
    }

    if (requireAllCoreFields && raw.delivery_address_data !== undefined) {
        if (!isPlainObject(raw.delivery_address_data)) {
            return { error: 'Endereço de entrega inválido.' };
        }
        const { cleaned: cleanedDeliveryAddr, needsViaCepAutoFill, error: deliveryAddrErr } = extractValidatedAddressFields(
            raw.delivery_address_data,
            { requireAllCoreFields: true, allowViaCepAutoFill: true }
        );
        if (deliveryAddrErr) {
            return { error: deliveryAddrErr };
        }
        cleaned.delivery_address_data = {
            ...cleanedDeliveryAddr,
            _needsViaCepAutoFill: Boolean(needsViaCepAutoFill),
        };
    }

    const discountError = extractValidatedDiscountFields(raw, cleaned);
    if (discountError) {
        return { error: discountError };
    }

    return { cleaned, usedItemsAsOrderItems };
}

function validateAndCleanEstimatedTime(rawEstimatedTime) {
    if (typeof rawEstimatedTime === 'number') {
        if (!Number.isFinite(rawEstimatedTime) || rawEstimatedTime <= 0 || rawEstimatedTime > 600) {
            return { error: 'Tempo estimado inválido' };
        }
        return { value: Math.round(rawEstimatedTime) };
    }
    if (typeof rawEstimatedTime === 'string') {
        const sanitized = sanitizeText(rawEstimatedTime);
        if (!sanitized || sanitized.length > 60) {
            return { error: 'Tempo estimado inválido' };
        }
        return { value: sanitized };
    }
    return { error: 'Tempo estimado inválido' };
}

function sanitizeOptionalAppOrderFields(raw, cleaned) {
    const textKeys = ['address', 'addressNumber', 'numero', 'customerName'];
    for (const key of textKeys) {
        if (raw[key] !== undefined) {
            if (typeof raw[key] !== 'string' && typeof raw[key] !== 'number') {
                return `Formato inválido para o campo ${key}`;
            }
            const sanitized = sanitizeText(String(raw[key]));
            if (sanitized) {
                cleaned[key] = sanitized.slice(0, 255);
            }
        }
    }

    for (const phoneKey of ['phone', 'customerPhone', 'customer_phone']) {
        if (raw[phoneKey] !== undefined) {
            if (typeof raw[phoneKey] !== 'string' && typeof raw[phoneKey] !== 'number') {
                return `Formato inválido para o campo ${phoneKey}`;
            }
            const phone = sanitizePhone(raw[phoneKey]);
            if (!isValidBrazilPhone(phone)) {
                return 'Número de telefone inválido';
            }
            cleaned[phoneKey] = phone;
        }
    }

    if (raw.estimatedTime !== undefined) {
        const { value, error } = validateAndCleanEstimatedTime(raw.estimatedTime);
        if (error) return error;
        cleaned.estimatedTime = value;
    }

    if (raw.deliveryFee !== undefined) {
        const fee = parseValidNumber(raw.deliveryFee);
        if (Number.isNaN(fee) || fee < 0 || fee > 10000) {
            return 'Taxa de entrega inválida';
        }
        cleaned.deliveryFee = Number(fee.toFixed(2));
    }

    if (raw.quantity !== undefined) {
        if (!isValidPositiveInt(raw.quantity)) {
            return 'Quantidade inválida';
        }
        cleaned.quantity = Number(String(raw.quantity).trim());
    }

    if (raw.items !== undefined) {
        if (typeof raw.items === 'string') {
            const sanitizedItems = sanitizeText(raw.items);
            if (!sanitizedItems) return 'Itens do pedido inválidos';
            cleaned.items = sanitizedItems;
        } else if (Array.isArray(raw.items)) {
            const sanitizedList = [];
            for (const item of raw.items) {
                if (typeof item === 'string') {
                    const txt = sanitizeText(item);
                    if (!txt) return 'Item do pedido inválido';
                    sanitizedList.push(txt);
                } else if (isPlainObject(item)) {
                    const itemName = sanitizeText(String(item.name || item.title || ''));
                    if (!itemName) return 'Nome do item do pedido inválido';
                    const nextItem = { name: itemName };
                    if (item.quantity !== undefined || item.qty !== undefined) {
                        const qty = item.quantity ?? item.qty;
                        if (!isValidPositiveInt(qty)) return 'Quantidade do item inválida';
                        nextItem.quantity = Number(String(qty).trim());
                    }
                    if (item.price !== undefined || item.unitPrice !== undefined) {
                        const price = parseValidNumber(item.price ?? item.unitPrice);
                        if (Number.isNaN(price) || price < 0 || price > 100000) {
                            return 'Preço do item inválido';
                        }
                        nextItem.price = Number(price.toFixed(2));
                    }
                    sanitizedList.push(nextItem);
                } else {
                    return 'Item do pedido inválido';
                }
            }
            cleaned.items = sanitizedList;
        } else {
            return 'Formato inválido para items';
        }
    }

    return null;
}

// Sanitiza e valida criação de pedidos (POST /pedidos/)
function validateCreateOrderInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
    }

    const raw = stripDangerousKeys(req.body);
    const { cleaned, usedItemsAsOrderItems, error } = extractValidatedOrderFields(raw, {
        requireAllCoreFields: true,
    });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    const optionalSource = usedItemsAsOrderItems ? { ...raw, items: undefined } : raw;
    const optionalError = sanitizeOptionalAppOrderFields(optionalSource, cleaned);
    if (optionalError) {
        return next(new RequisicaoIncorreta(optionalError));
    }

    const isPreorder = cleaned.is_preorder === true;
    const inferredOrderType =
        cleaned.order_type ||
        (cleaned.address_id !== undefined && cleaned.address_id !== null ? 'delivery' : 'pickup');

    if (isPreorder && inferredOrderType === 'dine_in') {
        return next(
            new RequisicaoIncorreta('Encomendas estão disponíveis apenas para Delivery ou Retirada.')
        );
    }

    if (!isPreorder && cleaned.scheduled_for !== undefined && cleaned.scheduled_for !== null) {
        return next(
            new RequisicaoIncorreta('Data e horário agendados só podem ser informados em pedidos de encomenda.')
        );
    }

    if (isPreorder) {
        const isPdvOrigin = cleaned.origin === 'pdv';
        if (isPdvOrigin && !cleaned.scheduled_for) {
            return next(new RequisicaoIncorreta('Informe a data e o horário da encomenda.'));
        }
        if (!isPdvOrigin && cleaned.scheduled_for === undefined) {
            cleaned.scheduled_for = null;
        }
        if (
            cleaned.scheduled_for instanceof Date &&
            cleaned.scheduled_for.getTime() < Date.now() - PREORDER_FUTURE_TOLERANCE_MS
        ) {
            return next(
                new RequisicaoIncorreta('A data e o horário da encomenda devem estar no futuro.')
            );
        }
    }

    req.body = cleaned;
    return next();
}

// Sanitiza e valida atualização de pedidos (PUT /pedidos/:id)
function validateUpdateOrderInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta());
    }

    const raw = stripDangerousKeys(req.body);
    const { cleaned, error } = extractValidatedOrderFields(raw, { requireAllCoreFields: false });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    if (cleaned.is_preorder === false) {
        cleaned.scheduled_for = null;
        cleaned.preorder_note = null;
    }

    if (cleaned.is_preorder === true && cleaned.order_type === 'dine_in') {
        return next(
            new RequisicaoIncorreta('Encomendas estão disponíveis apenas para Delivery ou Retirada.')
        );
    }

    const meaningfulKeys = Object.keys(cleaned).filter((k) => k !== 'skip_auto_print');
    if (meaningfulKeys.length === 0) {
        return next(new RequisicaoIncorreta('Nenhum dado válido informado para atualização do pedido'));
    }

    req.body = cleaned;
    return next();
}

// Sanitiza e valida dados opcionais enviados na liberação de entrega (PATCH /pedidos/.../despachar)
function validateDispatchOrderInput(req, res, next) {
    if (req.body === undefined || (isPlainObject(req.body) && Object.keys(req.body).length === 0)) {
        req.body = {};
        return next();
    }
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados para despacho inválidos'));
    }

    const raw = stripDangerousKeys(req.body);
    if (
        raw.phone !== undefined ||
        raw.customerPhone !== undefined ||
        raw.customer_phone !== undefined
    ) {
        return next(
            new RequisicaoIncorreta(
                'Não é permitido sobrescrever o telefone do cliente no despacho via API'
            )
        );
    }

    const cleaned = {};

    if (raw.courier_id !== undefined) {
        if (raw.courier_id === null || raw.courier_id === '') {
            cleaned.courier_id = null;
        } else if (!isValidPositiveInt(raw.courier_id)) {
            return next(new RequisicaoIncorreta('ID do motoboy inválido'));
        } else {
            cleaned.courier_id = Number(raw.courier_id);
        }
    }

    for (const key of ['courierName', 'delivererName']) {
        if (raw[key] !== undefined) {
            if (typeof raw[key] !== 'string') {
                return next(new RequisicaoIncorreta(`Formato inválido para ${key}`));
            }
            const sanitized = sanitizeText(raw[key]);
            if (sanitized) cleaned[key] = sanitized.slice(0, 120);
        }
    }

    if (raw.forceResend !== undefined) {
        if (typeof raw.forceResend !== 'boolean') {
            return next(new RequisicaoIncorreta('forceResend deve ser booleano'));
        }
        cleaned.forceResend = raw.forceResend;
    }

    if (raw.estimatedTime !== undefined) {
        const { value, error } = validateAndCleanEstimatedTime(raw.estimatedTime);
        if (error) {
            return next(new RequisicaoIncorreta(error));
        }
        cleaned.estimatedTime = value;
    }

    req.body = cleaned;
    return next();
}

// Sanitiza URL/caminho de imagem preservando apenas caracteres válidos
function sanitizeImageUrl(value) {
    if (typeof value !== 'string') return '';
    return value
        .normalize('NFC')
        .replace(/[\x00-\x1F\x7F]/g, '')
        .trim();
}

const RASTER_IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|avif)$/i;

function isPrivateOrInternalHost(hostname, { allowLocalLoopback = false } = {}) {
    if (typeof hostname !== 'string' || !hostname.trim()) return true;
    const rawHost = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    if (!rawHost) return true;

    const isLoopback =
        rawHost === 'localhost' ||
        rawHost.endsWith('.localhost') ||
        rawHost === '::1' ||
        rawHost === '0:0:0:0:0:0:0:1' ||
        /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(rawHost);
    if (isLoopback) {
        return !allowLocalLoopback;
    }

    if (rawHost === '0.0.0.0' || rawHost === '::' || rawHost === '0:0:0:0:0:0:0:0') {
        return true;
    }
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(rawHost)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(rawHost)) return true;
    if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(rawHost)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(rawHost)) return true;
    if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(rawHost)) return true;
    if (/^fe[89ab][0-9a-f]:/i.test(rawHost)) return true;
    if (/^f[cd][0-9a-f]{2}:/i.test(rawHost)) return true;
    if (rawHost.startsWith('::ffff:')) {
        const mapped = rawHost.slice(7);
        return isPrivateOrInternalHost(mapped, { allowLocalLoopback });
    }
    // Bloqueia nomes internos sem domínio público (ex.: bot, mysql, api, redis)
    if (!rawHost.includes('.') && !rawHost.includes(':')) {
        return true;
    }
    return false;
}

// Aceita apenas imagens raster (.jpg/.jpeg/.png/.webp/.avif) em caminho / seguro ou URL externa válida
function isValidMenuImageUrl(url, env = process.env) {
    if (typeof url !== 'string' || url.length < 4 || url.length > 2048) return false;
    if (/[\s<>"'`\\]/.test(url)) return false;

    if (url.startsWith('/')) {
        if (url.startsWith('//')) return false;
        const pathOnly = url.split(/[?#]/, 1)[0];
        if (pathOnly.length <= 1) return false;
        const rawSegments = pathOnly.split('/');
        if (rawSegments.some((seg) => seg === '.' || seg === '..')) return false;
        try {
            const decodedPath = decodeURIComponent(pathOnly);
            if (/[\x00-\x1F\x7F\\]/.test(decodedPath)) return false;
            if (decodedPath.split('/').some((seg) => seg === '.' || seg === '..')) return false;
            return RASTER_IMAGE_EXT_REGEX.test(decodedPath);
        } catch (_) {
            return false;
        }
    }

    try {
        const parsed = new URL(url);
        if (parsed.username || parsed.password) return false;
        const isProd = String((env && env.APP_ENV) || '').trim().toLowerCase() === 'production';
        if (isProd) {
            if (parsed.protocol !== 'https:') return false;
            if (isPrivateOrInternalHost(parsed.hostname, { allowLocalLoopback: false })) return false;
        } else {
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
            if (isPrivateOrInternalHost(parsed.hostname, { allowLocalLoopback: true })) return false;
        }

        const decodedPathname = decodeURIComponent(parsed.pathname || '');
        if (/[\x00-\x1F\x7F\\]/.test(decodedPathname)) return false;
        if (decodedPathname.split('/').some((seg) => seg === '.' || seg === '..')) return false;
        return RASTER_IMAGE_EXT_REGEX.test(decodedPathname);
    } catch (_) {
        return false;
    }
}

// Sanitiza e valida campos permitidos de Menu_image (whitelist contra mass assignment)
function extractValidatedMenuImageFields(rawSource, { requireCoreFields, requireMenuItemId }) {
    const raw = stripDangerousKeys(rawSource);
    const cleaned = {};

    if (raw.menu_item_id !== undefined) {
        if (!isValidPositiveInt(raw.menu_item_id)) {
            return { error: 'menu_item_id deve ser um inteiro positivo' };
        }
        cleaned.menu_item_id = Number(String(raw.menu_item_id).trim());
    } else if (requireMenuItemId) {
        return { error: 'menu_item_id deve ser um inteiro positivo' };
    }

    const urlKeys = ['url', 'image_url'].filter((key) => raw[key] !== undefined);
    if (urlKeys.length > 0) {
        const sanitizedUrls = [];
        for (const key of urlKeys) {
            if (typeof raw[key] !== 'string') {
                return { error: 'Formato inválido para o campo url' };
            }
            const sanitizedUrl = sanitizeImageUrl(raw[key]);
            if (!isValidMenuImageUrl(sanitizedUrl)) {
                return {
                    error: 'URL da imagem inválida: informe uma URL http(s) ou caminho relativo iniciado por /',
                };
            }
            sanitizedUrls.push(sanitizedUrl);
        }
        if (sanitizedUrls.length > 1 && sanitizedUrls[0] !== sanitizedUrls[1]) {
            return { error: 'Conflito entre campos url e image_url informados' };
        }
        cleaned.url = sanitizedUrls[0];
    } else if (requireCoreFields) {
        return { error: 'URL da imagem é obrigatória' };
    }

    if (raw.is_primary !== undefined) {
        if (typeof raw.is_primary !== 'boolean') {
            return { error: 'is_primary deve ser booleano' };
        }
        cleaned.is_primary = raw.is_primary;
    }

    return { cleaned };
}

// Sanitiza e valida campos permitidos de Menu_item (whitelist contra mass assignment)
function extractValidatedMenuItemFields(raw, { requireCoreFields, allowNestedImages = false }) {
    const cleaned = {};

    if (raw.name !== undefined || requireCoreFields) {
        if (typeof raw.name !== 'string') {
            return { error: 'Formato inválido para o campo name' };
        }
        const name = sanitizeText(raw.name);
        const nameError = validateNameField(name);
        if (nameError) {
            return { error: nameError };
        }
        cleaned.name = name;
    }

    if (raw.price !== undefined || requireCoreFields) {
        const price = parseValidNumber(raw.price);
        if (Number.isNaN(price) || price <= 0 || price > 100000) {
            return { error: 'Preço do item do cardápio inválido' };
        }
        cleaned.price = Number(price.toFixed(2));
    }

    if (raw.category !== undefined) {
        if (typeof raw.category !== 'string') {
            return { error: 'Formato inválido para o campo category' };
        }
        const category = sanitizeText(raw.category);
        if (!category || category.length > 80) {
            return { error: 'Categoria inválida: informe entre 1 e 80 caracteres' };
        }
        cleaned.category = category;
    }

    for (const textKey of ['ingredients', 'description']) {
        if (raw[textKey] !== undefined) {
            if (typeof raw[textKey] !== 'string') {
                return { error: `Formato inválido para o campo ${textKey}` };
            }
            const sanitized = sanitizeText(raw[textKey]);
            if (!sanitized || sanitized.length > 255) {
                return { error: `Campo ${textKey} inválido: informe entre 1 e 255 caracteres` };
            }
            cleaned[textKey] = sanitized;
        }
    }

    for (const intKey of ['quantity', 'stock']) {
        if (raw[intKey] !== undefined) {
            if (!isValidNonNegativeInt(raw[intKey])) {
                return { error: `${intKey} deve ser um número inteiro não negativo` };
            }
            cleaned[intKey] = Number(String(raw[intKey]).trim());
        }
    }

    if (raw.is_featured !== undefined) {
        if (typeof raw.is_featured !== 'boolean') {
            return { error: 'Campo is_featured deve ser booleano (true ou false)' };
        }
        cleaned.is_featured = raw.is_featured;
    }

    if (raw.featured_order !== undefined) {
        if (raw.featured_order === null || raw.featured_order === '') {
            cleaned.featured_order = null;
        } else {
            const parsedOrder = Number(String(raw.featured_order).trim());
            if (!Number.isInteger(parsedOrder) || parsedOrder < 1 || parsedOrder > 999) {
                return { error: 'Ordem de destaque inválida: informe um número inteiro entre 1 e 999' };
            }
            cleaned.featured_order = parsedOrder;
        }
    }

    if (allowNestedImages) {
        if (raw.images !== undefined && raw.image_url !== undefined) {
            return { error: 'Informe apenas images ou image_url na criação do item' };
        }

        if (raw.image_url !== undefined) {
            const { cleaned: singleImage, error } = extractValidatedMenuImageFields(
                { url: raw.image_url, is_primary: true },
                { requireCoreFields: true, requireMenuItemId: false }
            );
            if (error) {
                return { error };
            }
            cleaned.images = [singleImage];
        } else if (raw.images !== undefined) {
            if (!Array.isArray(raw.images)) {
                return { error: 'Formato inválido para o campo images' };
            }
            if (raw.images.length > 20) {
                return { error: 'Máximo de 20 imagens por requisição' };
            }

            const validatedList = [];
            let primaryCount = 0;

            for (let idx = 0; idx < raw.images.length; idx++) {
                const entry = raw.images[idx];
                let source;
                if (typeof entry === 'string') {
                    source = { url: entry };
                } else if (isPlainObject(entry)) {
                    if (entry.menu_item_id !== undefined) {
                        return { error: 'Não informe menu_item_id em imagens aninhadas na criação do item' };
                    }
                    source = entry;
                } else {
                    return { error: 'Formato inválido para item em images' };
                }

                const { cleaned: validatedImage, error } = extractValidatedMenuImageFields(
                    source,
                    { requireCoreFields: true, requireMenuItemId: false }
                );
                if (error) {
                    return { error };
                }
                if (validatedImage.is_primary === true) {
                    primaryCount += 1;
                    if (primaryCount > 1) {
                        return { error: 'Apenas uma imagem pode ser marcada como principal (is_primary)' };
                    }
                }
                validatedImage.is_primary = Boolean(validatedImage.is_primary);
                validatedList.push(validatedImage);
            }

            if (validatedList.length > 0 && primaryCount === 0) {
                validatedList[0].is_primary = true;
            }

            cleaned.images = validatedList;
        }
    }

    if (raw.unit_ids !== undefined) {
        if (!Array.isArray(raw.unit_ids) || raw.unit_ids.length > 100) {
            return { error: 'Lista de peças vinculadas inválida' };
        }
        const uniqueUnitIds = [];
        const seenUnitIds = new Set();
        for (const rawUid of raw.unit_ids) {
            if (!isValidPositiveInt(rawUid)) {
                return { error: 'Cada peça vinculada deve possuir um ID inteiro positivo válido' };
            }
            const uid = Number(rawUid);
            if (!seenUnitIds.has(uid)) {
                seenUnitIds.add(uid);
                uniqueUnitIds.push(uid);
            }
        }
        cleaned.unit_ids = uniqueUnitIds;
    }

    return { cleaned };
}

// Sanitiza e valida criação de item do cardápio (POST /menu/)
function validateCreateMenuItemInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
    }

    const raw = stripDangerousKeys(req.body);
    const { cleaned, error } = extractValidatedMenuItemFields(raw, {
        requireCoreFields: true,
        allowNestedImages: true,
    });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    req.body = cleaned;
    return next();
}

// Sanitiza e valida atualização de item do cardápio (PUT /menu/:id)
function validateUpdateMenuItemInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta());
    }

    const raw = stripDangerousKeys(req.body);
    const { cleaned, error } = extractValidatedMenuItemFields(raw, {
        requireCoreFields: false,
        allowNestedImages: false,
    });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    if (Object.keys(cleaned).length === 0) {
        return next(new RequisicaoIncorreta('Nenhum dado válido informado para atualização do item'));
    }

    req.body = cleaned;
    return next();
}

// Valida filtro opcional menu_item_id na listagem de imagens (GET /menu-images/)
function validateMenuImageQuery(req, res, next) {
    if (req.query?.menu_item_id !== undefined && !isValidPositiveInt(req.query.menu_item_id)) {
        return next(new RequisicaoIncorreta('menu_item_id deve ser um inteiro positivo'));
    }
    return next();
}

// Sanitiza e valida criação de imagem de item do cardápio (POST /menu-images/)
function validateCreateMenuImageInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
    }

    const { cleaned, error } = extractValidatedMenuImageFields(req.body, {
        requireCoreFields: true,
        requireMenuItemId: true,
    });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    req.body = cleaned;
    return next();
}

// Sanitiza e valida criação de imagem vinculada via rota aninhada (POST /menu/:id/images)
function validateCreateNestedMenuImageInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
    }

    const { cleaned, error } = extractValidatedMenuImageFields(req.body, {
        requireCoreFields: true,
        requireMenuItemId: false,
    });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    const routeMenuItemId = Number(req.params.id);
    if (cleaned.menu_item_id !== undefined && cleaned.menu_item_id !== routeMenuItemId) {
        return next(
            new RequisicaoIncorreta('Conflito entre o ID da rota e menu_item_id no corpo da requisição')
        );
    }

    cleaned.menu_item_id = routeMenuItemId;
    req.body = cleaned;
    return next();
}

// Sanitiza e valida atualização de imagem de item do cardápio (PUT /menu-images/:id)
function validateUpdateMenuImageInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta());
    }

    const { cleaned, error } = extractValidatedMenuImageFields(req.body, {
        requireCoreFields: false,
        requireMenuItemId: false,
    });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    if (Object.keys(cleaned).length === 0) {
        return next(new RequisicaoIncorreta('Nenhum dado válido informado para atualização da imagem'));
    }

    req.body = cleaned;
    return next();
}

// Sanitiza e valida criação de endereço (/addresses), permitindo preenchimento posterior via ViaCEP
function validateCreateAddressInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
    }

    const raw = stripDangerousKeys(req.body);
    const { cleaned, needsViaCepAutoFill, error } = extractValidatedAddressFields(raw, {
        requireAllCoreFields: true,
        allowViaCepAutoFill: true,
    });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    if (raw.customer_id !== undefined) {
        if (!isValidPositiveInt(raw.customer_id)) {
            return next(new RequisicaoIncorreta('customer_id deve ser um inteiro positivo'));
        }
        cleaned.customer_id = Number(String(raw.customer_id).trim());
    }

    req.viaCepAutoFillNeeded = Boolean(needsViaCepAutoFill);
    req.body = cleaned;
    return next();
}

// Sanitiza e valida atualização de endereço (PUT /addresses/:id)
function validateUpdateAddressInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta());
    }

    const raw = stripDangerousKeys(req.body);
    const { cleaned, error } = extractValidatedAddressFields(raw, { requireAllCoreFields: false });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    if (Object.keys(cleaned).length === 0) {
        return next(new RequisicaoIncorreta('Nenhum dado válido informado para atualização do endereço'));
    }

    req.body = cleaned;
    return next();
}

function validateUnitCategoryText(category) {
    if (!category || category.length > 80 || !/[a-zA-ZÀ-ÿ]/.test(category)) {
        return 'Categoria inválida: informe entre 1 e 80 caracteres com letras';
    }
    return null;
}

// Resolve pares canônico/alias de texto (ex.: category/categoria, name/nome) rejeitando conflitos
function resolveAliasedTextField(raw, primaryKey, aliasKey, validateFn, formatMessage) {
    const presentKeys = [primaryKey, aliasKey].filter((key) => raw[key] !== undefined);
    if (presentKeys.length === 0) {
        return { present: false };
    }

    const sanitizedValues = [];
    for (const key of presentKeys) {
        if (typeof raw[key] !== 'string') {
            return { present: true, error: formatMessage(key) };
        }
        const sanitized = sanitizeText(raw[key]);
        const err = validateFn(sanitized);
        if (err) {
            return { present: true, error: err };
        }
        sanitizedValues.push(sanitized);
    }

    if (sanitizedValues.length > 1 && sanitizedValues[0] !== sanitizedValues[1]) {
        return {
            present: true,
            error: `Conflito entre campos ${primaryKey} e ${aliasKey} informados`,
        };
    }

    return { present: true, value: sanitizedValues[0] };
}

// Sanitiza e valida campos permitidos de Unit (aceita category/name/price e aliases categoria/nome/preco)
function extractValidatedUnitFields(rawSource, { requireCoreFields }) {
    const raw = stripDangerousKeys(rawSource);
    const cleaned = {};

    const categoryResult = resolveAliasedTextField(
        raw,
        'category',
        'categoria',
        validateUnitCategoryText,
        (key) => `Formato inválido para o campo ${key}`
    );
    if (categoryResult.error) return { error: categoryResult.error };
    if (categoryResult.present) cleaned.category = categoryResult.value;

    const nameResult = resolveAliasedTextField(
        raw,
        'name',
        'nome',
        validateNameField,
        (key) => `Formato inválido para o campo ${key}`
    );
    if (nameResult.error) return { error: nameResult.error };
    if (nameResult.present) cleaned.name = nameResult.value;

    const priceKeys = ['price', 'preco'].filter((key) => raw[key] !== undefined);
    if (priceKeys.length > 0) {
        const parsedPrices = [];
        for (const key of priceKeys) {
            const parsed = parseValidNumber(raw[key]);
            if (Number.isNaN(parsed) || parsed <= 0 || parsed > 100000) {
                return { error: 'Preço da unidade inválido' };
            }
            parsedPrices.push(Number(parsed.toFixed(2)));
        }
        if (parsedPrices.length > 1 && parsedPrices[0] !== parsedPrices[1]) {
            return { error: 'Conflito entre campos price e preco informados' };
        }
        cleaned.price = parsedPrices[0];
    }

    if (raw.is_active !== undefined) {
        if (typeof raw.is_active !== 'boolean') {
            return { error: 'O campo is_active deve ser booleano' };
        }
        cleaned.is_active = raw.is_active;
    }

    if (raw.image_url !== undefined) {
        if (raw.image_url === null || (typeof raw.image_url === 'string' && raw.image_url.trim() === '')) {
            cleaned.image_url = null;
        } else if (typeof raw.image_url !== 'string') {
            return { error: 'URL da imagem inválida: informe uma URL http(s) ou caminho relativo iniciado por /' };
        } else {
            const sanitizedUrl = sanitizeImageUrl(raw.image_url);
            if (!isValidMenuImageUrl(sanitizedUrl)) {
                return {
                    error: 'URL da imagem inválida: informe uma URL http(s) ou caminho relativo iniciado por /',
                };
            }
            cleaned.image_url = sanitizedUrl;
        }
    }

    if (requireCoreFields && (!cleaned.category || !cleaned.name || cleaned.price === undefined)) {
        return { error: 'Todos os campos obrigatórios (category, name, price) devem ser informados' };
    }

    return { cleaned };
}

// Valida filtro opcional ?category= ou ?categoria= na listagem de peças unitárias (GET /units/)
function validateUnitQuery(req, res, next) {
    const query = req.query || {};
    const keys = ['category', 'categoria'].filter((key) => query[key] !== undefined);
    if (keys.length === 0) {
        return next();
    }

    const sanitizedValues = [];
    for (const key of keys) {
        if (typeof query[key] !== 'string') {
            return next(new RequisicaoIncorreta(`Formato inválido para o filtro ${key}`));
        }
        const sanitized = sanitizeText(query[key]);
        const err = validateUnitCategoryText(sanitized);
        if (err) {
            return next(new RequisicaoIncorreta(err));
        }
        sanitizedValues.push(sanitized);
    }

    if (
        sanitizedValues.length > 1 &&
        sanitizedValues[0].toLowerCase() !== sanitizedValues[1].toLowerCase()
    ) {
        return next(new RequisicaoIncorreta('Conflito entre filtros category e categoria informados'));
    }

    req.validatedUnitCategory = sanitizedValues[0];
    return next();
}

// Sanitiza e valida criação de peça unitária (POST /units/)
function validateCreateUnitInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
    }

    const { cleaned, error } = extractValidatedUnitFields(req.body, { requireCoreFields: true });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    req.body = cleaned;
    return next();
}

// Sanitiza e valida atualização de peça unitária (PUT /units/:id)
function validateUpdateUnitInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta());
    }

    const { cleaned, error } = extractValidatedUnitFields(req.body, { requireCoreFields: false });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    if (Object.keys(cleaned).length === 0) {
        return next(new RequisicaoIncorreta('Nenhum dado válido informado para atualização da unidade'));
    }

    req.body = cleaned;
    return next();
}

// Valida e normaliza query de paginação (?page=1&limit=20); mantém req.pagination=null quando omitida
function validatePaginationQuery(req, res, next) {
    const query = req.query || {};
    if (query.page === undefined && query.limit === undefined) {
        req.pagination = null;
        return next();
    }

    let page = 1;
    if (query.page !== undefined) {
        if (typeof query.page !== 'string' || !/^\d+$/.test(query.page.trim())) {
            return next(new RequisicaoIncorreta('Parâmetro page inválido: informe um inteiro positivo'));
        }
        const parsedPage = Number(query.page.trim());
        if (!Number.isSafeInteger(parsedPage) || parsedPage < 1 || parsedPage > 100000) {
            return next(new RequisicaoIncorreta('Parâmetro page inválido: informe um inteiro positivo'));
        }
        page = parsedPage;
    }

    let limit = DEFAULT_PAGE_LIMIT;
    if (query.limit !== undefined) {
        if (typeof query.limit !== 'string' || !/^\d+$/.test(query.limit.trim())) {
            return next(
                new RequisicaoIncorreta(
                    `Parâmetro limit inválido: informe um inteiro entre 1 e ${MAX_PAGE_LIMIT}`
                )
            );
        }
        const parsedLimit = Number(query.limit.trim());
        if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > MAX_PAGE_LIMIT) {
            return next(
                new RequisicaoIncorreta(
                    `Parâmetro limit inválido: informe um inteiro entre 1 e ${MAX_PAGE_LIMIT}`
                )
            );
        }
        limit = parsedLimit;
    }

    req.pagination = {
        page,
        limit,
        offset: (page - 1) * limit,
    };
    return next();
}

// Valida e sanitiza o corpo opcional de DELETE /users/:id ({ currentPassword? })
function validateCustomerDeleteInput(req, res, next) {
    if (req.body === undefined || req.body === null) {
        req.body = {};
        return next();
    }
    if (typeof req.body !== 'object' || Array.isArray(req.body)) {
        return next(new RequisicaoIncorreta('Corpo da requisição deve ser um objeto JSON válido'));
    }

    const raw = stripDangerousKeys(req.body);
    if (raw.currentPassword !== undefined) {
        if (
            typeof raw.currentPassword !== 'string' ||
            raw.currentPassword.length === 0 ||
            raw.currentPassword.includes('\0') ||
            Buffer.byteLength(raw.currentPassword, 'utf8') > 72
        ) {
            return next(new RequisicaoIncorreta('A senha atual informada é inválida'));
        }
        req.body = { currentPassword: raw.currentPassword };
        return next();
    }

    req.body = {};
    return next();
}

const ALLOWED_ERROR_REPORT_TYPES = ['WhatsApp', 'Pedido', 'Cadastro', 'Login'];
const ALLOWED_CONNECTION_TYPES = ['Wi-Fi', 'Dados móveis', 'Outro'];
const ALLOWED_ERROR_REPORT_STATUSES = ['Aberto', 'Em análise', 'Resolvido'];

function normalizeTextLookup(value) {
    return String(value)
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ');
}

function normalizeErrorReportType(value) {
    if (typeof value !== 'string') return null;
    const key = normalizeTextLookup(value);
    const map = {
        whatsapp: 'WhatsApp',
        'erro no whatsapp': 'WhatsApp',
        pedido: 'Pedido',
        'erro com o pedido': 'Pedido',
        cadastro: 'Cadastro',
        'erro de cadastro': 'Cadastro',
        login: 'Login',
        'erro no login': 'Login',
    };
    return map[key] || null;
}

function normalizeConnectionType(value) {
    if (typeof value !== 'string') return null;
    const key = normalizeTextLookup(value);
    const map = {
        'wi-fi': 'Wi-Fi',
        wifi: 'Wi-Fi',
        'dados moveis': 'Dados móveis',
        'internet movel': 'Dados móveis',
        '4g/5g': 'Dados móveis',
        outro: 'Outro',
    };
    return map[key] || null;
}

function normalizeErrorReportStatus(value) {
    if (typeof value !== 'string') return null;
    const key = normalizeTextLookup(value);
    const map = {
        aberto: 'Aberto',
        'em analise': 'Em análise',
        resolvido: 'Resolvido',
    };
    return map[key] || null;
}

// Sanitiza e valida os campos de dispositivo/rede do cliente
function extractValidatedDeviceFields(raw, { required }) {
    const hasAny =
        raw.device_type !== undefined ||
        raw.connection_type !== undefined ||
        raw.carrier_or_provider !== undefined;

    if (!hasAny && !required) {
        return { cleaned: {} };
    }

    if (
        raw.device_type === undefined ||
        raw.connection_type === undefined ||
        raw.carrier_or_provider === undefined
    ) {
        return {
            error: 'Informe o tipo do dispositivo, o tipo de conexão e a operadora ou provedor de internet',
        };
    }

    if (typeof raw.device_type !== 'string') {
        return { error: 'Formato inválido para o campo device_type' };
    }
    const deviceType = sanitizeText(raw.device_type);
    if (deviceType.length < 2 || deviceType.length > 100) {
        return { error: 'Tipo de dispositivo inválido: informe entre 2 e 100 caracteres' };
    }

    const connectionType = normalizeConnectionType(raw.connection_type);
    if (!connectionType) {
        return {
            error: `Tipo de conexão inválido. Opções permitidas: ${ALLOWED_CONNECTION_TYPES.join(', ')}`,
        };
    }

    if (typeof raw.carrier_or_provider !== 'string') {
        return { error: 'Formato inválido para o campo carrier_or_provider' };
    }
    const carrierOrProvider = sanitizeText(raw.carrier_or_provider);
    if (carrierOrProvider.length < 2 || carrierOrProvider.length > 100) {
        return { error: 'Operadora ou provedor inválido: informe entre 2 e 100 caracteres' };
    }

    return {
        cleaned: {
            device_type: deviceType,
            connection_type: connectionType,
            carrier_or_provider: carrierOrProvider,
        },
    };
}

// Valida e sanitiza PUT /error-reports/my-device
function validateDeviceProfileInput(req, res, next) {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return next(new RequisicaoIncorreta('Corpo da requisição deve ser um objeto JSON válido'));
    }

    const raw = stripDangerousKeys(req.body);
    const { cleaned, error } = extractValidatedDeviceFields(raw, { required: true });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    req.body = cleaned;
    return next();
}

// Valida e sanitiza POST /error-reports
function validateCreateErrorReportInput(req, res, next) {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return next(new RequisicaoIncorreta('Corpo da requisição deve ser um objeto JSON válido'));
    }

    const raw = stripDangerousKeys(req.body);

    const errorType = normalizeErrorReportType(raw.error_type);
    if (!errorType) {
        return next(
            new RequisicaoIncorreta(
                `Tipo de erro inválido. Opções permitidas: ${ALLOWED_ERROR_REPORT_TYPES.join(', ')}`
            )
        );
    }

    if (typeof raw.comment !== 'string') {
        return next(new RequisicaoIncorreta('Descreva o erro ocorrido (entre 5 e 2000 caracteres)'));
    }
    const comment = sanitizeText(raw.comment);
    if (comment.length < 5 || comment.length > 2000) {
        return next(new RequisicaoIncorreta('Descreva o erro ocorrido (entre 5 e 2000 caracteres)'));
    }

    // Deslogado exige os dados do dispositivo; logado pode omitir para reusar o perfil salvo
    const requireDeviceNow = !req.user;
    const { cleaned: deviceCleaned, error: deviceError } = extractValidatedDeviceFields(raw, {
        required: requireDeviceNow,
    });
    if (deviceError) {
        return next(new RequisicaoIncorreta(deviceError));
    }

    const cleaned = {
        error_type: errorType,
        comment,
        ...deviceCleaned,
    };

    if (raw.contact_info !== undefined && raw.contact_info !== null && String(raw.contact_info).trim() !== '') {
        if (typeof raw.contact_info !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para o campo contact_info'));
        }
        const contactInfo = sanitizeText(raw.contact_info);
        if (contactInfo.length > 120) {
            return next(new RequisicaoIncorreta('Contato inválido: máximo de 120 caracteres'));
        }
        cleaned.contact_info = contactInfo;
    }

    if (raw.page_origin !== undefined && raw.page_origin !== null && String(raw.page_origin).trim() !== '') {
        if (typeof raw.page_origin !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para o campo page_origin'));
        }
        const pageOrigin = sanitizeText(raw.page_origin);
        if (pageOrigin.length > 80) {
            return next(new RequisicaoIncorreta('Origem da página inválida: máximo de 80 caracteres'));
        }
        cleaned.page_origin = pageOrigin;
    }

    req.body = cleaned;
    return next();
}

// Valida e sanitiza PUT /error-reports/:id (atualização de status por admin)
function validateUpdateErrorReportInput(req, res, next) {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return next(new RequisicaoIncorreta('Corpo da requisição deve ser um objeto JSON válido'));
    }

    const raw = stripDangerousKeys(req.body);
    const status = normalizeErrorReportStatus(raw.status);
    if (!status) {
        return next(
            new RequisicaoIncorreta(
                `Status inválido. Opções permitidas: ${ALLOWED_ERROR_REPORT_STATUSES.join(', ')}`
            )
        );
    }

    req.body = { status };
    return next();
}

// Valida filtros de consulta GET /error-reports?error_type=&status=
function validateErrorReportQuery(req, res, next) {
    const query = req.query || {};
    const filters = {};

    if (query.error_type !== undefined && String(query.error_type).trim() !== '') {
        const normalizedType = normalizeErrorReportType(query.error_type);
        if (!normalizedType) {
            return next(
                new RequisicaoIncorreta(
                    `Tipo de erro inválido. Opções permitidas: ${ALLOWED_ERROR_REPORT_TYPES.join(', ')}`
                )
            );
        }
        filters.error_type = normalizedType;
    }

    if (query.status !== undefined && String(query.status).trim() !== '') {
        const normalizedStatus = normalizeErrorReportStatus(query.status);
        if (!normalizedStatus) {
            return next(
                new RequisicaoIncorreta(
                    `Status inválido. Opções permitidas: ${ALLOWED_ERROR_REPORT_STATUSES.join(', ')}`
                )
            );
        }
        filters.status = normalizedStatus;
    }

    req.errorReportFilters = filters;
    return next();
}

// Valida filtros opcionais em GET /menu/?featured=true|false&search=...
function validateMenuQuery(req, res, next) {
    const query = req.query || {};
    const filters = { featuredOnly: null, search: null, searchItemId: null };

    if (query.featured !== undefined && String(query.featured).trim() !== '') {
        const val = String(query.featured).trim().toLowerCase();
        if (val === 'true' || val === '1') {
            filters.featuredOnly = true;
        } else if (val === 'false' || val === '0') {
            filters.featuredOnly = false;
        } else {
            return next(new RequisicaoIncorreta('Parâmetro featured inválido: informe true ou false'));
        }
    }

    const searchResult = resolveAliasedOptionalQueryText(query, ['search', 'q'], {
        maxLength: 120,
        fieldLabel: 'search',
    });
    if (searchResult.error) {
        return next(new RequisicaoIncorreta(searchResult.error));
    }
    if (searchResult.present) {
        filters.search = searchResult.value;
        filters.searchItemId = extractOrderIdFromSearchTerm(searchResult.value);
    }

    req.menuFilters = filters;
    return next();
}

// Valida parâmetro :cep na rota pública GET /cep/:cep
function validateCepParam(req, res, next) {
    const cep = sanitizeCep(req.params.cep);
    if (!isValidCep(cep)) {
        return next(new RequisicaoIncorreta('CEP inválido: informe 8 dígitos válidos'));
    }
    req.params.cep = cep;
    return next();
}

function validateFeeNeighborhoodText(value) {
    if (!value || value.length < 2 || value.length > 120 || !/[a-zA-ZÀ-ÿ]/.test(value)) {
        return 'Bairro inválido: informe entre 2 e 120 caracteres com letras';
    }
    return null;
}

function validateFeeRegionText(value) {
    if (!value || value.length < 2 || value.length > 120 || !/[a-zA-ZÀ-ÿ]/.test(value)) {
        return 'Região inválida: informe entre 2 e 120 caracteres com letras';
    }
    return null;
}

function validateFeeCityText(value) {
    if (!value || value.length < 2 || value.length > 120 || !/[a-zA-ZÀ-ÿ]/.test(value)) {
        return 'Cidade inválida: informe entre 2 e 120 caracteres com letras';
    }
    return null;
}

// Valida filtros opcionais em GET /delivery-fees/ (?cidade=, ?bairro=, ?regiao= e aliases em inglês)
function validateDeliveryFeeQuery(req, res, next) {
    const query = req.query || {};
    const filters = {};

    const cityResult = resolveAliasedTextField(
        query,
        'city',
        'cidade',
        (val) => {
            if (/^\d+$/.test(val)) {
                return isValidPositiveInt(val) ? null : 'Filtro de cidade inválido';
            }
            return validateFeeCityText(val);
        },
        (key) => `Formato inválido para o filtro ${key}`
    );
    if (cityResult.error) return next(new RequisicaoIncorreta(cityResult.error));
    if (cityResult.present) filters.city = cityResult.value;

    const bairroResult = resolveAliasedTextField(
        query,
        'neighborhood',
        'bairro',
        validateFeeNeighborhoodText,
        (key) => `Formato inválido para o filtro ${key}`
    );
    if (bairroResult.error) return next(new RequisicaoIncorreta(bairroResult.error));
    if (bairroResult.present) filters.bairro = bairroResult.value;

    const regiaoResult = resolveAliasedTextField(
        query,
        'region',
        'regiao',
        validateFeeRegionText,
        (key) => `Formato inválido para o filtro ${key}`
    );
    if (regiaoResult.error) return next(new RequisicaoIncorreta(regiaoResult.error));
    if (regiaoResult.present) filters.regiao = regiaoResult.value;

    req.deliveryFeeFilters = filters;
    return next();
}

// Sanitiza e valida campos permitidos de Delivery_fee (POST/PUT /delivery-fees/)
function extractValidatedDeliveryFeeFields(rawSource, { requireCoreFields }) {
    const raw = stripDangerousKeys(rawSource);
    const cleaned = {};

    if (raw.city_id !== undefined) {
        if (!isValidPositiveInt(raw.city_id)) {
            return { error: 'city_id deve ser um inteiro positivo' };
        }
        cleaned.city_id = Number(String(raw.city_id).trim());
    }

    const cityResult = resolveAliasedTextField(
        raw,
        'city',
        'cidade',
        validateFeeCityText,
        (key) => `Formato inválido para o campo ${key}`
    );
    if (cityResult.error) return { error: cityResult.error };
    if (cityResult.present) cleaned.cityName = cityResult.value;

    if (raw.city_id !== undefined && cityResult.present) {
        return { error: 'Informe apenas city_id ou cidade/city, não ambos' };
    }

    const stateKeys = ['state', 'estado', 'uf'].filter((key) => raw[key] !== undefined);
    if (stateKeys.length > 0) {
        const states = [];
        for (const key of stateKeys) {
            if (typeof raw[key] !== 'string') {
                return { error: `Formato inválido para o campo ${key}` };
            }
            const uf = sanitizeText(raw[key]).toUpperCase();
            if (!/^[A-Z]{2}$/.test(uf)) {
                return { error: 'UF inválida: informe 2 letras válidas (ex.: ES)' };
            }
            states.push(uf);
        }
        if (new Set(states).size > 1) {
            return { error: 'Conflito entre campos de estado/UF informados' };
        }
        cleaned.state = states[0];
    }

    const neighborhoodResult = resolveAliasedTextField(
        raw,
        'neighborhood',
        'bairro',
        validateFeeNeighborhoodText,
        (key) => `Formato inválido para o campo ${key}`
    );
    if (neighborhoodResult.error) return { error: neighborhoodResult.error };
    if (neighborhoodResult.present) cleaned.neighborhood = neighborhoodResult.value;

    const regionResult = resolveAliasedTextField(
        raw,
        'region',
        'regiao',
        validateFeeRegionText,
        (key) => `Formato inválido para o campo ${key}`
    );
    if (regionResult.error) return { error: regionResult.error };
    if (regionResult.present) cleaned.region = regionResult.value;

    const feeKeys = ['fee', 'taxa'].filter((key) => raw[key] !== undefined);
    if (feeKeys.length > 0) {
        const parsedFees = [];
        for (const key of feeKeys) {
            const parsed = parseValidNumber(raw[key]);
            if (Number.isNaN(parsed) || parsed < 0 || parsed > 10000) {
                return { error: 'Taxa de entrega inválida: informe um valor numérico entre 0 e 10000' };
            }
            parsedFees.push(Number(parsed.toFixed(2)));
        }
        if (parsedFees.length > 1 && parsedFees[0] !== parsedFees[1]) {
            return { error: 'Conflito entre campos fee e taxa informados' };
        }
        cleaned.fee = parsedFees[0];
    }

    if (requireCoreFields) {
        if (cleaned.city_id === undefined && !cleaned.cityName) {
            return { error: 'Informe city_id ou cidade para a taxa de entrega' };
        }
        if (!cleaned.neighborhood || !cleaned.region || cleaned.fee === undefined) {
            return {
                error: 'Todos os campos obrigatórios (cidade/city_id, bairro, regiao, taxa) devem ser informados',
            };
        }
    }

    return { cleaned };
}

function validateCreateDeliveryFeeInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
    }

    const { cleaned, error } = extractValidatedDeliveryFeeFields(req.body, {
        requireCoreFields: true,
    });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    req.body = cleaned;
    return next();
}

function validateUpdateDeliveryFeeInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta());
    }

    const { cleaned, error } = extractValidatedDeliveryFeeFields(req.body, {
        requireCoreFields: false,
    });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    if (Object.keys(cleaned).length === 0) {
        return next(
            new RequisicaoIncorreta('Nenhum dado válido informado para atualização da taxa de entrega')
        );
    }

    req.body = cleaned;
    return next();
}

const ALLOWED_DASHBOARD_PERIODS = ['today', '7d', '30d', 'this_month', 'last_month', 'all', 'custom'];

// Sanitiza e valida atualização de abertura/fechamento do restaurante (PUT /store/status)
function validateStoreStatusInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para atualização do status do restaurante não fornecidos'));
    }

    const raw = stripDangerousKeys(req.body);
    if (typeof raw.is_open !== 'boolean') {
        return next(new RequisicaoIncorreta('Campo is_open deve ser booleano (true ou false)'));
    }

    const cleaned = { is_open: raw.is_open };
    if (raw.closed_message !== undefined) {
        if (raw.closed_message === null) {
            cleaned.closed_message = null;
        } else if (typeof raw.closed_message !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para o campo closed_message'));
        } else {
            const msgSanitized = sanitizeText(raw.closed_message);
            if (msgSanitized.length > 255) {
                return next(new RequisicaoIncorreta('Mensagem de fechamento inválida: máximo de 255 caracteres'));
            }
            cleaned.closed_message = msgSanitized || null;
        }
    }

    req.body = cleaned;
    return next();
}

function isValidCalendarDateString(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const [year, month, day] = value.split('-').map(Number);
    if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
        return false;
    }
    const dt = new Date(Date.UTC(year, month - 1, day));
    return (
        dt.getUTCFullYear() === year &&
        dt.getUTCMonth() === month - 1 &&
        dt.getUTCDate() === day
    );
}

// Valida filtros do dashboard administrativo (GET /pedidos/dashboard?period=...&date=YYYY-MM-DD&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD)
function validateDashboardQuery(req, res, next) {
    const query = req.query || {};
    let period = 'today';

    if (query.period !== undefined && String(query.period).trim() !== '') {
        if (typeof query.period !== 'string') {
            return next(new RequisicaoIncorreta('Parâmetro period inválido'));
        }
        const normalizedPeriod = sanitizeText(query.period).toLowerCase();
        if (!ALLOWED_DASHBOARD_PERIODS.includes(normalizedPeriod)) {
            return next(
                new RequisicaoIncorreta(
                    `Parâmetro period inválido. Opções permitidas: ${ALLOWED_DASHBOARD_PERIODS.join(', ')}`
                )
            );
        }
        period = normalizedPeriod;
    }

    let date = null;
    if (query.date !== undefined && String(query.date).trim() !== '') {
        if (typeof query.date !== 'string') {
            return next(new RequisicaoIncorreta('Parâmetro date inválido: use o formato YYYY-MM-DD'));
        }
        const dateClean = sanitizeText(query.date);
        if (!isValidCalendarDateString(dateClean)) {
            return next(new RequisicaoIncorreta('Parâmetro date inválido: use o formato YYYY-MM-DD'));
        }
        date = dateClean;
    }

    let startDate = null;
    if (query.start_date !== undefined && String(query.start_date).trim() !== '') {
        if (typeof query.start_date !== 'string') {
            return next(new RequisicaoIncorreta('Parâmetro start_date inválido: use o formato YYYY-MM-DD'));
        }
        const cleanStart = sanitizeText(query.start_date);
        if (!isValidCalendarDateString(cleanStart)) {
            return next(new RequisicaoIncorreta('Parâmetro start_date inválido: use o formato YYYY-MM-DD'));
        }
        startDate = cleanStart;
    }

    let endDate = null;
    if (query.end_date !== undefined && String(query.end_date).trim() !== '') {
        if (typeof query.end_date !== 'string') {
            return next(new RequisicaoIncorreta('Parâmetro end_date inválido: use o formato YYYY-MM-DD'));
        }
        const cleanEnd = sanitizeText(query.end_date);
        if (!isValidCalendarDateString(cleanEnd)) {
            return next(new RequisicaoIncorreta('Parâmetro end_date inválido: use o formato YYYY-MM-DD'));
        }
        endDate = cleanEnd;
    }

    if (startDate && endDate && startDate > endDate) {
        return next(new RequisicaoIncorreta('Data inicial não pode ser maior que a data final'));
    }

    if (startDate && !endDate) {
        endDate = startDate;
    } else if (!startDate && endDate) {
        startDate = endDate;
    }

    if (period === 'custom' && !startDate && !endDate && !date) {
        return next(new RequisicaoIncorreta('Informe start_date e/ou end_date para o período personalizado'));
    }

    let churnDays = 25;
    if (query.churn_days !== undefined && String(query.churn_days).trim() !== '') {
        const rawChurn = String(query.churn_days).trim();
        if (!/^\d+$/.test(rawChurn)) {
            return next(new RequisicaoIncorreta('Parâmetro churn_days inválido: informe um inteiro entre 7 e 180'));
        }
        const parsedChurn = Number(rawChurn);
        if (!Number.isInteger(parsedChurn) || parsedChurn < 7 || parsedChurn > 180) {
            return next(new RequisicaoIncorreta('Parâmetro churn_days inválido: informe um inteiro entre 7 e 180'));
        }
        churnDays = parsedChurn;
    }

    req.dashboardFilter = { period, date, start_date: startDate, end_date: endDate, churn_days: churnDays };
    return next();
}

const ALLOWED_TICKET_TYPES = ['kitchen', 'delivery', 'both'];
const ALLOWED_PAPER_SIZES = ['80', '72', '58', 'custom'];
const PAPER_SIZE_COLUMNS_MAP = {
    '80': 48,
    '72': 42,
    '58': 32,
};

// Sanitiza e valida disparo manual de impressão no painel admin (POST /pedidos/:id/imprimir)
function validateManualPrintInput(req, res, next) {
    const rawBody = req.body === undefined ? {} : req.body;
    if (!isPlainObject(rawBody)) {
        return next(new RequisicaoIncorreta('Dados para impressão inválidos'));
    }

    const raw = stripDangerousKeys(rawBody);
    let ticketType = 'both';
    if (raw.ticketType !== undefined) {
        if (typeof raw.ticketType !== 'string') {
            return next(new RequisicaoIncorreta('Tipo de comanda inválido'));
        }
        const normalizedType = sanitizeText(raw.ticketType).toLowerCase();
        if (!ALLOWED_TICKET_TYPES.includes(normalizedType)) {
            return next(
                new RequisicaoIncorreta(
                    `Tipo de comanda inválido. Opções permitidas: ${ALLOWED_TICKET_TYPES.join(', ')}`
                )
            );
        }
        ticketType = normalizedType;
    }

    const cleaned = { ticketType };

    if (raw.courier_id !== undefined) {
        if (raw.courier_id === null || raw.courier_id === '') {
            cleaned.courier_id = null;
        } else if (!isValidPositiveInt(raw.courier_id)) {
            return next(new RequisicaoIncorreta('ID do motoboy inválido'));
        } else {
            cleaned.courier_id = Number(raw.courier_id);
        }
    }

    if (raw.courier_name !== undefined) {
        if (raw.courier_name === null) {
            cleaned.courier_name = null;
        } else if (typeof raw.courier_name !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para o nome do motoboy'));
        } else {
            const courierSanitized = sanitizeText(raw.courier_name);
            if (courierSanitized.length > 100) {
                return next(new RequisicaoIncorreta('Nome do motoboy inválido: máximo de 100 caracteres'));
            }
            cleaned.courier_name = courierSanitized || null;
        }
    }

    if (raw.estimated_delivery_at !== undefined) {
        if (raw.estimated_delivery_at === null || raw.estimated_delivery_at === '') {
            cleaned.estimated_delivery_at = null;
        } else {
            const parsedEta = parseOrderDate(raw.estimated_delivery_at);
            if (!parsedEta) {
                return next(new RequisicaoIncorreta('Horário estimado de entrega inválido'));
            }
            cleaned.estimated_delivery_at = parsedEta;
        }
    }

    if (raw.reprint !== undefined) {
        if (typeof raw.reprint !== 'boolean') {
            return next(new RequisicaoIncorreta('Campo reprint deve ser booleano'));
        }
        cleaned.reprint = raw.reprint;
    }

    req.body = cleaned;
    return next();
}

// Sanitiza e valida configuração de papel e tempo padrão de entrega (PUT /impressora/config)
function validatePrinterConfigInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados de configuração da impressora não fornecidos'));
    }

    const raw = stripDangerousKeys(req.body);
    const cleaned = {};

    if (raw.default_delivery_minutes !== undefined) {
        const mins = Number(raw.default_delivery_minutes);
        if (!Number.isInteger(mins) || mins < 5 || mins > 300) {
            return next(
                new RequisicaoIncorreta('Tempo estimado padrão inválido: informe entre 5 e 300 minutos')
            );
        }
        cleaned.default_delivery_minutes = mins;
    }

    if (raw.printer_paper_size_mm !== undefined) {
        if (typeof raw.printer_paper_size_mm !== 'string' && typeof raw.printer_paper_size_mm !== 'number') {
            return next(new RequisicaoIncorreta('Tamanho de papel inválido'));
        }
        const sizeStr = sanitizeText(String(raw.printer_paper_size_mm)).toLowerCase();
        if (!ALLOWED_PAPER_SIZES.includes(sizeStr)) {
            return next(
                new RequisicaoIncorreta(
                    `Tamanho de papel inválido. Opções permitidas: ${ALLOWED_PAPER_SIZES.join(', ')}`
                )
            );
        }
        cleaned.printer_paper_size_mm = sizeStr;
        if (raw.printer_columns === undefined && PAPER_SIZE_COLUMNS_MAP[sizeStr]) {
            cleaned.printer_columns = PAPER_SIZE_COLUMNS_MAP[sizeStr];
        }
    }

    if (raw.printer_columns !== undefined) {
        const cols = Number(raw.printer_columns);
        if (!Number.isInteger(cols) || cols < 24 || cols > 64) {
            return next(
                new RequisicaoIncorreta('Largura de colunas inválida: informe um inteiro entre 24 e 64')
            );
        }
        cleaned.printer_columns = cols;
    }

    if (cleaned.printer_paper_size_mm === 'custom' && cleaned.printer_columns === undefined) {
        return next(
            new RequisicaoIncorreta('Informe a largura em colunas (24 a 64) para o papel personalizado')
        );
    }

    if (Object.keys(cleaned).length === 0) {
        return next(new RequisicaoIncorreta('Nenhuma configuração válida de impressora informada'));
    }

    req.body = cleaned;
    return next();
}

const ALLOWED_ORDER_SCOPES = ['today', 'all'];
const MAX_ORDER_HOURS_FILTER = 8760;
const INNODB_DEFAULT_STOPWORDS = new Set([
    'a',
    'about',
    'an',
    'are',
    'as',
    'at',
    'be',
    'by',
    'com',
    'de',
    'en',
    'for',
    'from',
    'how',
    'i',
    'in',
    'is',
    'it',
    'la',
    'of',
    'on',
    'or',
    'that',
    'the',
    'this',
    'to',
    'und',
    'was',
    'what',
    'when',
    'where',
    'who',
    'will',
    'with',
    'www',
]);

// Escapa curingas SQL LIKE (\, %, _) para evitar correspondência indevida em buscas literais
function escapeSqlLike(value) {
    return String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

// Monta expressão booleana segura para InnoDB FULLTEXT padrão (+token* com mínimo 3 caracteres)
function buildFullTextBooleanQuery(rawTerm) {
    if (typeof rawTerm !== 'string') return null;
    const cleaned = rawTerm
        .normalize('NFC')
        .replace(/[^0-9A-Za-zÀ-ÿ_]+/g, ' ')
        .trim();
    if (!cleaned) return null;

    const rawTokens = cleaned.split(/\s+/);
    const seen = new Set();
    const minLenTokens = [];

    for (const rawToken of rawTokens) {
        const lower = rawToken.toLowerCase();
        if (lower.length < 3 || !/[0-9a-zà-ÿ]/.test(lower)) continue;
        if (seen.has(lower)) continue;
        seen.add(lower);
        minLenTokens.push(lower);
        if (minLenTokens.length >= 10) break;
    }

    if (minLenTokens.length === 0) return null;

    const nonStopwords = minLenTokens.filter((token) => {
        const asciiKey = token.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return !INNODB_DEFAULT_STOPWORDS.has(asciiKey);
    });
    const effectiveTokens = nonStopwords.length > 0 ? nonStopwords : minLenTokens;

    return effectiveTokens.map((token) => `+${token}*`).join(' ');
}

// Extrai ID numérico positivo de um termo de busca no formato "42" ou "#42"
function extractOrderIdFromSearchTerm(term) {
    if (typeof term !== 'string') return null;
    const match = /^#?\s*(\d+)$/.exec(term.trim());
    if (!match) return null;
    return isValidPositiveInt(match[1]) ? Number(match[1]) : null;
}

function resolveAliasedOptionalQueryText(query, keys, { maxLength = 120, fieldLabel }) {
    const presentKeys = keys.filter((key) => query[key] !== undefined);
    if (presentKeys.length === 0) {
        return { present: false };
    }

    const sanitizedValues = [];
    for (const key of presentKeys) {
        if (typeof query[key] !== 'string') {
            return { present: true, error: `Formato inválido para o filtro ${fieldLabel}` };
        }
        if (query[key].trim() === '') {
            continue;
        }
        const sanitized = sanitizeText(query[key]);
        if (!sanitized || sanitized.length > maxLength) {
            return {
                present: true,
                error: `Filtro ${fieldLabel} inválido: informe entre 1 e ${maxLength} caracteres válidos`,
            };
        }
        sanitizedValues.push(sanitized);
    }

    if (sanitizedValues.length === 0) {
        return { present: false };
    }

    if (new Set(sanitizedValues).size > 1) {
        return {
            present: true,
            error: `Conflito entre os parâmetros informados para ${fieldLabel}`,
        };
    }

    return { present: true, value: sanitizedValues[0] };
}

function resolveAliasedOptionalOrderId(query, keys, fieldLabel) {
    const presentKeys = keys.filter((key) => query[key] !== undefined);
    if (presentKeys.length === 0) {
        return { present: false };
    }

    const parsedValues = [];
    for (const key of presentKeys) {
        if (typeof query[key] !== 'string') {
            return {
                present: true,
                error: `Parâmetro ${fieldLabel} inválido: informe um número inteiro positivo`,
            };
        }
        const trimmed = query[key].trim();
        if (trimmed === '') {
            continue;
        }
        const match = /^#?\s*(\d+)$/.exec(trimmed);
        if (!match || !isValidPositiveInt(match[1])) {
            return {
                present: true,
                error: `Parâmetro ${fieldLabel} inválido: informe um número inteiro positivo`,
            };
        }
        parsedValues.push(Number(match[1]));
    }

    if (parsedValues.length === 0) {
        return { present: false };
    }

    if (new Set(parsedValues).size > 1) {
        return {
            present: true,
            error: `Conflito entre os parâmetros informados para ${fieldLabel}`,
        };
    }

    return { present: true, value: parsedValues[0] };
}

function resolveAliasedOptionalBoolean(query, keys, fieldLabel) {
    const presentKeys = keys.filter((key) => query[key] !== undefined);
    if (presentKeys.length === 0) {
        return { present: false };
    }

    const parsedValues = [];
    for (const key of presentKeys) {
        if (typeof query[key] !== 'string') {
            return {
                present: true,
                error: `Parâmetro ${fieldLabel} inválido: informe true ou false`,
            };
        }
        const trimmed = query[key].trim().toLowerCase();
        if (trimmed === '') {
            continue;
        }
        if (trimmed === 'true' || trimmed === '1') {
            parsedValues.push(true);
        } else if (trimmed === 'false' || trimmed === '0') {
            parsedValues.push(false);
        } else {
            return {
                present: true,
                error: `Parâmetro ${fieldLabel} inválido: informe true ou false`,
            };
        }
    }

    if (parsedValues.length === 0) {
        return { present: false };
    }

    if (new Set(parsedValues).size > 1) {
        return {
            present: true,
            error: `Conflito entre os parâmetros informados para ${fieldLabel}`,
        };
    }

    return { present: true, value: parsedValues[0] };
}

// Sanitiza e valida parâmetros de busca e janela temporal em GET /pedidos/
function validateOrderQuery(req, res, next) {
    const query = req.query || {};
    const filters = {};

    const searchResult = resolveAliasedOptionalQueryText(query, ['search', 'q'], {
        maxLength: 120,
        fieldLabel: 'search',
    });
    if (searchResult.error) return next(new RequisicaoIncorreta(searchResult.error));
    if (searchResult.present) {
        filters.search = searchResult.value;
        filters.searchOrderId = extractOrderIdFromSearchTerm(searchResult.value);
    }

    const orderIdResult = resolveAliasedOptionalOrderId(query, ['order_id', 'id'], 'order_id');
    if (orderIdResult.error) return next(new RequisicaoIncorreta(orderIdResult.error));
    if (orderIdResult.present) {
        filters.orderId = orderIdResult.value;
    }

    const customerNameResult = resolveAliasedOptionalQueryText(
        query,
        ['customer_name', 'cliente', 'customer'],
        { maxLength: 120, fieldLabel: 'customer_name' }
    );
    if (customerNameResult.error) return next(new RequisicaoIncorreta(customerNameResult.error));
    if (customerNameResult.present) {
        filters.customerName = customerNameResult.value;
    }

    const dateKeys = ['date', 'dia'].filter((key) => query[key] !== undefined);
    if (dateKeys.length > 0) {
        const parsedDates = [];
        for (const key of dateKeys) {
            if (typeof query[key] !== 'string') {
                return next(new RequisicaoIncorreta('Parâmetro date inválido: use o formato YYYY-MM-DD'));
            }
            if (query[key].trim() === '') {
                continue;
            }
            const dateClean = sanitizeText(query[key]);
            if (!isValidCalendarDateString(dateClean)) {
                return next(new RequisicaoIncorreta('Parâmetro date inválido: use o formato YYYY-MM-DD'));
            }
            parsedDates.push(dateClean);
        }
        if (new Set(parsedDates).size > 1) {
            return next(new RequisicaoIncorreta('Conflito entre os parâmetros informados para date'));
        }
        if (parsedDates.length > 0) {
            filters.date = parsedDates[0];
        }
    }

    const hoursKeys = ['hours', 'last_hours', 'horas'].filter((key) => query[key] !== undefined);
    if (hoursKeys.length > 0) {
        const parsedHours = [];
        for (const key of hoursKeys) {
            if (typeof query[key] !== 'string') {
                return next(
                    new RequisicaoIncorreta(
                        `Parâmetro hours inválido: informe um número positivo até ${MAX_ORDER_HOURS_FILTER}`
                    )
                );
            }
            const trimmed = query[key].trim();
            if (trimmed === '') {
                continue;
            }
            if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
                return next(
                    new RequisicaoIncorreta(
                        `Parâmetro hours inválido: informe um número positivo até ${MAX_ORDER_HOURS_FILTER}`
                    )
                );
            }
            const num = Number(trimmed);
            if (!Number.isFinite(num) || num <= 0 || num > MAX_ORDER_HOURS_FILTER) {
                return next(
                    new RequisicaoIncorreta(
                        `Parâmetro hours inválido: informe um número positivo até ${MAX_ORDER_HOURS_FILTER}`
                    )
                );
            }
            parsedHours.push(num);
        }
        if (new Set(parsedHours).size > 1) {
            return next(new RequisicaoIncorreta('Conflito entre os parâmetros informados para hours'));
        }
        if (parsedHours.length > 0) {
            filters.hours = parsedHours[0];
        }
    }

    const historyResult = resolveAliasedOptionalBoolean(
        query,
        ['include_history', 'history'],
        'include_history'
    );
    if (historyResult.error) return next(new RequisicaoIncorreta(historyResult.error));
    if (historyResult.present) {
        filters.includeHistory = historyResult.value;
    }

    if (query.scope !== undefined) {
        if (typeof query.scope !== 'string') {
            return next(
                new RequisicaoIncorreta(
                    `Parâmetro scope inválido. Opções permitidas: ${ALLOWED_ORDER_SCOPES.join(', ')}`
                )
            );
        }
        if (query.scope.trim() !== '') {
            const rawScope = sanitizeText(query.scope).toLowerCase();
            const scopeMap = {
                today: 'today',
                hoje: 'today',
                all: 'all',
                history: 'all',
                historico: 'all',
                'histórico': 'all',
            };
            const normalizedScope = scopeMap[rawScope] || null;
            if (!normalizedScope) {
                return next(
                    new RequisicaoIncorreta(
                        `Parâmetro scope inválido. Opções permitidas: ${ALLOWED_ORDER_SCOPES.join(', ')}`
                    )
                );
            }
            filters.scope = normalizedScope;
        }
    }

    if (filters.date && filters.hours !== undefined) {
        return next(new RequisicaoIncorreta('Informe apenas date ou hours, não ambos'));
    }

    if (
        (filters.includeHistory === true && filters.scope === 'today') ||
        (filters.includeHistory === false && filters.scope === 'all')
    ) {
        return next(new RequisicaoIncorreta('Conflito entre os parâmetros include_history e scope'));
    }

    const tableQueryResult = resolveAliasedOptionalQueryText(query, ['table_number', 'mesa'], {
        maxLength: 20,
        fieldLabel: 'table_number',
    });
    if (tableQueryResult.error) return next(new RequisicaoIncorreta(tableQueryResult.error));
    if (tableQueryResult.present) {
        filters.tableNumber = tableQueryResult.value;
    }

    if (query.order_type !== undefined && String(query.order_type).trim() !== '') {
        const normalizedOrderType = normalizeOrderType(String(query.order_type));
        if (!normalizedOrderType) {
            return next(new RequisicaoIncorreta('Parâmetro order_type inválido'));
        }
        filters.orderType = normalizedOrderType;
    }

    const paidFilterResult = resolveAliasedOptionalBoolean(query, ['paid', 'pago'], 'paid');
    if (paidFilterResult.error) return next(new RequisicaoIncorreta(paidFilterResult.error));
    if (paidFilterResult.present) {
        filters.paid = paidFilterResult.value;
    }

    const preorderFilterResult = resolveAliasedOptionalBoolean(
        query,
        ['is_preorder', 'encomenda'],
        'is_preorder'
    );
    if (preorderFilterResult.error) return next(new RequisicaoIncorreta(preorderFilterResult.error));
    if (preorderFilterResult.present) {
        filters.isPreorder = preorderFilterResult.value;
    }

    if (query.preorder_scope !== undefined) {
        if (typeof query.preorder_scope !== 'string') {
            return next(
                new RequisicaoIncorreta(
                    `Parâmetro preorder_scope inválido. Opções permitidas: ${ALLOWED_PREORDER_SCOPES.join(', ')}`
                )
            );
        }
        if (query.preorder_scope.trim() !== '') {
            const normScope = sanitizeText(query.preorder_scope).toLowerCase();
            if (!ALLOWED_PREORDER_SCOPES.includes(normScope)) {
                return next(
                    new RequisicaoIncorreta(
                        `Parâmetro preorder_scope inválido. Opções permitidas: ${ALLOWED_PREORDER_SCOPES.join(', ')}`
                    )
                );
            }
            filters.preorderScope = normScope;
        }
    }

    req.orderFilters = filters;
    return next();
}

// Sanitiza e valida parâmetros de busca de clientes em GET /users/ (nome ou ID do pedido da comanda)
function validateCustomerQuery(req, res, next) {
    const query = req.query || {};
    const filters = {};

    const searchResult = resolveAliasedOptionalQueryText(query, ['search', 'q'], {
        maxLength: 120,
        fieldLabel: 'search',
    });
    if (searchResult.error) return next(new RequisicaoIncorreta(searchResult.error));
    if (searchResult.present) {
        filters.search = searchResult.value;
        filters.searchOrderId = extractOrderIdFromSearchTerm(searchResult.value);
    }

    const nameResult = resolveAliasedOptionalQueryText(
        query,
        ['name', 'nome', 'customer_name', 'cliente'],
        { maxLength: 120, fieldLabel: 'name' }
    );
    if (nameResult.error) return next(new RequisicaoIncorreta(nameResult.error));
    if (nameResult.present) {
        filters.name = nameResult.value;
    }

    const orderIdResult = resolveAliasedOptionalOrderId(query, ['order_id', 'pedido_id'], 'order_id');
    if (orderIdResult.error) return next(new RequisicaoIncorreta(orderIdResult.error));
    if (orderIdResult.present) {
        filters.orderId = orderIdResult.value;
    }

    req.customerFilters = filters;
    return next();
}

// Sanitiza e valida o parâmetro de busca rápida de clientes no PDV (GET /admin/customers/search?q=...)
function validateAdminCustomerSearchQuery(req, res, next) {
    const query = req.query || {};
    const searchResult = resolveAliasedOptionalQueryText(query, ['q', 'search'], {
        maxLength: 120,
        fieldLabel: 'search',
    });
    if (searchResult.error) {
        return next(new RequisicaoIncorreta(searchResult.error));
    }
    if (!searchResult.present || !searchResult.value) {
        return next(new RequisicaoIncorreta('Filtro search inválido: informe entre 1 e 120 caracteres válidos'));
    }
    req.adminCustomerSearchQuery = searchResult.value;
    return next();
}

// Valida o tipo opcional do reenvio manual de WhatsApp (POST /admin/orders/:id/resend-whatsapp)
function validateResendWhatsAppInput(req, res, next) {
    if (req.body === undefined || (isPlainObject(req.body) && Object.keys(req.body).length === 0)) {
        req.body = { type: 'auto' };
        return next();
    }
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Corpo da requisição inválido.'));
    }
    const raw = stripDangerousKeys(req.body);
    if (raw.type === undefined) {
        req.body = { type: 'auto' };
        return next();
    }
    if (typeof raw.type !== 'string') {
        return next(new RequisicaoIncorreta('Tipo de mensagem inválido. Opções permitidas: confirmation, dispatch, auto'));
    }
    const cleanType = sanitizeText(raw.type).toLowerCase();
    if (!['confirmation', 'dispatch', 'auto'].includes(cleanType)) {
        return next(new RequisicaoIncorreta('Tipo de mensagem inválido. Opções permitidas: confirmation, dispatch, auto'));
    }
    req.body = { type: cleanType };
    return next();
}

// Sanitiza e valida a solicitação de código OTP no WhatsApp (POST /auth/forgot-password)
function validateForgotPasswordInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }
    const raw = stripDangerousKeys(req.body);
    if (typeof raw.phone !== 'string' && typeof raw.phone !== 'number') {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }
    const phone = sanitizePhone(raw.phone);
    if (!isValidBrazilPhone(phone)) {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }
    req.body = { phone };
    return next();
}

// Sanitiza e valida a redefinição de senha via código OTP (POST /auth/reset-password)
function validateResetPasswordInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados para redefinição de senha inválidos'));
    }
    const raw = stripDangerousKeys(req.body);
    if (typeof raw.phone !== 'string' && typeof raw.phone !== 'number') {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }
    const phone = sanitizePhone(raw.phone);
    if (!isValidBrazilPhone(phone)) {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }

    const code = typeof raw.code === 'string' || typeof raw.code === 'number'
        ? String(raw.code).trim()
        : '';
    if (!/^\d{6}$/.test(code)) {
        return next(new RequisicaoIncorreta('Informe o código de 6 dígitos enviado no WhatsApp'));
    }

    const newPassword = typeof raw.newPassword === 'string' ? raw.newPassword : '';
    const pwErr = validatePasswordField(newPassword);
    if (pwErr) {
        return next(new RequisicaoIncorreta(pwErr));
    }

    if (raw.repeatPassword !== undefined) {
        if (typeof raw.repeatPassword !== 'string' || raw.repeatPassword !== newPassword) {
            return next(new RequisicaoIncorreta('As senhas não coincidem'));
        }
    }

    req.body = {
        phone,
        code,
        newPassword,
        ...(raw.repeatPassword !== undefined ? { repeatPassword: raw.repeatPassword } : {}),
    };
    return next();
}

// Sanitiza e valida a grade semanal de horários automáticos (PUT /store/schedule)
function validateStoreScheduleInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados da grade de horários inválidos'));
    }
    const raw = stripDangerousKeys(req.body);
    if (typeof raw.auto_schedule_enabled !== 'boolean') {
        return next(new RequisicaoIncorreta('Campo auto_schedule_enabled deve ser booleano (true ou false)'));
    }
    const { value: cleanedHours, error } = validateBusinessHours(raw.business_hours);
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }
    req.body = {
        auto_schedule_enabled: raw.auto_schedule_enabled,
        business_hours: cleanedHours,
    };
    return next();
}

function validateCreateSoftCustomerInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados para cadastro de cliente no PDV inválidos'));
    }
    const raw = stripDangerousKeys(req.body);
    if (typeof raw.name !== 'string') {
        return next(new RequisicaoIncorreta('Formato inválido para o campo name'));
    }
    const name = sanitizeText(raw.name);
    const nameErr = validateNameField(name);
    if (nameErr) {
        return next(new RequisicaoIncorreta(nameErr));
    }

    let phone = null;
    if (raw.phone !== undefined && raw.phone !== null && String(raw.phone).trim() !== '') {
        if (typeof raw.phone !== 'string' && typeof raw.phone !== 'number') {
            return next(new RequisicaoIncorreta('Número de telefone inválido'));
        }
        phone = sanitizePhone(raw.phone);
        if (!isValidBrazilPhone(phone)) {
            return next(new RequisicaoIncorreta('Número de telefone inválido'));
        }
    }

    const cleaned = { name, phone };

    if (raw.cpf !== undefined && raw.cpf !== null && String(raw.cpf).trim() !== '') {
        if (typeof raw.cpf !== 'string' && typeof raw.cpf !== 'number') {
            return next(new RequisicaoIncorreta('CPF inválido'));
        }
        const cpf = sanitizeCpf(String(raw.cpf));
        if (!isValidCpf(cpf)) {
            return next(new RequisicaoIncorreta('CPF inválido'));
        }
        cleaned.cpf = cpf;
    }

    if (raw.address !== undefined && raw.address !== null) {
        if (!isPlainObject(raw.address)) {
            return next(new RequisicaoIncorreta('Formato inválido para o endereço do cliente'));
        }
        const { cleaned: cleanedAddr, error: addrErr } = extractValidatedAddressFields(raw.address, {
            requireAllCoreFields: true,
            allowCepOnlyAutofill: true,
        });
        if (addrErr) {
            return next(new RequisicaoIncorreta(addrErr));
        }
        cleaned.address = cleanedAddr;
    }

    req.body = cleaned;
    return next();
}

function validateSoftAccountCheckInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Informe um número de telefone válido com DDD'));
    }
    const raw = stripDangerousKeys(req.body);
    if (typeof raw.phone !== 'string' && typeof raw.phone !== 'number') {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }
    const phone = sanitizePhone(raw.phone);
    if (!isValidBrazilPhone(phone)) {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }
    req.body = { phone };
    return next();
}

function validateSoftAccountVerifyOtpInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados para confirmação de código inválidos'));
    }
    const raw = stripDangerousKeys(req.body);
    if (typeof raw.phone !== 'string' && typeof raw.phone !== 'number') {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }
    const phone = sanitizePhone(raw.phone);
    if (!isValidBrazilPhone(phone)) {
        return next(new RequisicaoIncorreta('Número de telefone inválido'));
    }
    const code =
        typeof raw.code === 'string' || typeof raw.code === 'number'
            ? String(raw.code).trim()
            : '';
    if (!/^\d{6}$/.test(code)) {
        return next(new RequisicaoIncorreta('Informe o código de 6 dígitos enviado no WhatsApp'));
    }
    req.body = { phone, code };
    return next();
}

const MAX_STORE_TABLE_COUNT = 50;

// Valida configuração de quantidade de mesas para QR Code (PUT /store/tables)
function validateStoreTablesInput(req, res, next) {
    if (!isPlainObject(req.body) || req.body.table_count === undefined) {
        return next(new RequisicaoIncorreta('Informe table_count entre 1 e 50'));
    }
    const raw = stripDangerousKeys(req.body);
    if (!isValidPositiveInt(raw.table_count)) {
        return next(new RequisicaoIncorreta('table_count deve ser um número inteiro positivo entre 1 e 50'));
    }
    const count = Number(String(raw.table_count).trim());
    if (count < 1 || count > MAX_STORE_TABLE_COUNT) {
        return next(new RequisicaoIncorreta(`table_count deve estar entre 1 e ${MAX_STORE_TABLE_COUNT}`));
    }
    req.body = { table_count: count };
    return next();
}

// Valida parâmetro :number de mesa na URL (inteiro positivo)
function validateTableNumberParam(req, res, next) {
    const raw = req.params && req.params.number;
    if (!isValidPositiveInt(raw) || Number(String(raw).trim()) > 999) {
        return next(new RequisicaoIncorreta('Número da mesa inválido'));
    }
    req.tableNumber = Number(String(raw).trim());
    return next();
}

// Valida criação de pedido público via QR Code de mesa (POST /pedidos/mesa — sem login e sem telefone)
function validatePublicTableOrderInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para pedido na mesa não fornecidos'));
    }
    const raw = stripDangerousKeys(req.body);

    if (!isValidPositiveInt(raw.table_number) || Number(String(raw.table_number).trim()) > 999) {
        return next(new RequisicaoIncorreta('Número da mesa inválido'));
    }
    const tableNumber = Number(String(raw.table_number).trim());

    if (typeof raw.table_token !== 'string') {
        return next(new RequisicaoIncorreta('Token da mesa obrigatório'));
    }
    const tableToken = sanitizeText(raw.table_token);
    if (!tableToken || tableToken.length < 4 || tableToken.length > 120) {
        return next(new RequisicaoIncorreta('Token da mesa inválido'));
    }

    const rawCustomerName = raw.customer_name !== undefined ? raw.customer_name : raw.name;
    if (typeof rawCustomerName !== 'string') {
        return next(new RequisicaoIncorreta('Informe seu nome para o pedido na mesa'));
    }
    const customerName = sanitizeText(rawCustomerName);
    const nameErr = validateNameField(customerName);
    if (nameErr) {
        return next(new RequisicaoIncorreta(nameErr));
    }

    const cleaned = {
        table_number: tableNumber,
        table_token: tableToken,
        customer_name: customerName,
    };

    if (raw.unit_items !== undefined) {
        const { items: unitItems, error: unitError } = extractValidatedUnitItemsList(raw.unit_items);
        if (unitError) return next(new RequisicaoIncorreta(unitError));
        cleaned.unit_items = unitItems;
    }

    if (raw.addons !== undefined) {
        const { items: addonsList, error: addonsError } = extractValidatedAddonsList(raw.addons);
        if (addonsError) return next(new RequisicaoIncorreta(addonsError));
        cleaned.addons = addonsList;
    }

    if (raw.order_items !== undefined) {
        const { items, error } = extractValidatedOrderItemsList(raw.order_items);
        if (error) return next(new RequisicaoIncorreta(error));
        cleaned.order_items = items;
        cleaned.order_items_id = items[0].menu_item_id;
    } else if (raw.order_items_id !== undefined) {
        if (!isValidPositiveInt(raw.order_items_id)) {
            return next(new RequisicaoIncorreta('order_items_id deve ser um inteiro positivo'));
        }
        cleaned.order_items_id = Number(String(raw.order_items_id).trim());
    } else if ((!cleaned.unit_items || cleaned.unit_items.length === 0) && (!cleaned.addons || cleaned.addons.length === 0)) {
        return next(new RequisicaoIncorreta('Informe ao menos um item para o pedido na mesa'));
    } else {
        cleaned.order_items = [];
        cleaned.order_items_id = null;
    }

    if (raw.order_id !== undefined && raw.order_id !== null) {
        if (!isValidPositiveInt(raw.order_id)) {
            return next(new RequisicaoIncorreta('order_id deve ser um inteiro positivo'));
        }
        cleaned.order_id = Number(String(raw.order_id).trim());
    }

    if (raw.append_to_open_order !== undefined) {
        if (typeof raw.append_to_open_order !== 'boolean') {
            return next(new RequisicaoIncorreta('Campo append_to_open_order deve ser booleano'));
        }
        cleaned.append_to_open_order = raw.append_to_open_order;
    }

    if (raw.notes !== undefined && raw.notes !== null) {
        if (typeof raw.notes !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para observações'));
        }
        const notesSanitized = sanitizeText(raw.notes);
        if (notesSanitized.length > 1000) {
            return next(new RequisicaoIncorreta('Observações inválidas: máximo de 1000 caracteres'));
        }
        cleaned.notes = notesSanitized || null;
    }

    req.body = cleaned;
    return next();
}

// Valida fechamento agrupado de mesa (POST /pedidos/mesa/:number/fechar)
function validateCloseTableInput(req, res, next) {
    const rawBody = req.body === undefined ? {} : req.body;
    if (!isPlainObject(rawBody)) {
        return next(new RequisicaoIncorreta('Dados para fechamento de mesa inválidos'));
    }
    const raw = stripDangerousKeys(rawBody);
    const cleaned = {};

    if (raw.payment_method !== undefined) {
        const normalized = normalizePaymentMethod(raw.payment_method);
        if (!normalized) {
            return next(
                new RequisicaoIncorreta(
                    `Forma de pagamento inválida. Opções permitidas: ${ALLOWED_PAYMENT_METHODS.join(', ')}`
                )
            );
        }
        cleaned.payment_method = normalized;
    } else {
        cleaned.payment_method = 'Pix';
    }

    if (raw.payments !== undefined) {
        if (!Array.isArray(raw.payments) || raw.payments.length === 0 || raw.payments.length > 20) {
            return next(new RequisicaoIncorreta('Lista de pagamentos dividida inválida'));
        }
        const sanitizedPayments = [];
        for (const p of raw.payments) {
            if (!isPlainObject(p)) {
                return next(new RequisicaoIncorreta('Item de pagamento inválido'));
            }
            const cleanP = stripDangerousKeys(p);
            const normMethod = normalizePaymentMethod(cleanP.payment_method ?? cleanP.method);
            if (!normMethod) {
                return next(
                    new RequisicaoIncorreta(
                        `Forma de pagamento inválida. Opções permitidas: ${ALLOWED_PAYMENT_METHODS.join(', ')}`
                    )
                );
            }
            let amtCandidate = cleanP.amount;
            if (typeof amtCandidate === 'string') {
                amtCandidate = amtCandidate.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
            }
            const amt = parseValidNumber(amtCandidate);
            if (Number.isNaN(amt) || amt <= 0 || amt > 100000) {
                return next(new RequisicaoIncorreta('Valor do pagamento inválido'));
            }
            sanitizedPayments.push({
                payment_method: normMethod,
                amount: Number(amt.toFixed(2)),
                ...(typeof cleanP.notes === 'string' && sanitizeText(cleanP.notes)
                    ? { notes: sanitizeText(cleanP.notes).slice(0, 255) }
                    : {}),
            });
        }
        cleaned.payments = sanitizedPayments;
        if (sanitizedPayments.length === 1) {
            cleaned.payment_method = sanitizedPayments[0].payment_method;
        }
    }

    const closeDiscountErr = extractValidatedDiscountFields(raw, cleaned);
    if (closeDiscountErr) {
        return next(new RequisicaoIncorreta(closeDiscountErr));
    }

    if (raw.print !== undefined) {
        if (typeof raw.print !== 'boolean') {
            return next(new RequisicaoIncorreta('Campo print deve ser booleano'));
        }
        cleaned.print = raw.print;
    }

    req.body = cleaned;
    return next();
}

// Valida abertura de caixa (POST /cash-register/open)
function validateOpenCashRegisterInput(req, res, next) {
    const rawBody = req.body === undefined ? {} : req.body;
    if (!isPlainObject(rawBody)) {
        return next(new RequisicaoIncorreta('Dados para abertura do caixa inválidos'));
    }
    const raw = stripDangerousKeys(rawBody);

    let initialCandidate = raw.initial_balance !== undefined ? raw.initial_balance : 0;
    if (typeof initialCandidate === 'string') {
        initialCandidate = initialCandidate.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
    }
    const parsedInitial = parseValidNumber(initialCandidate);
    if (Number.isNaN(parsedInitial) || parsedInitial < 0 || parsedInitial > 1000000) {
        return next(new RequisicaoIncorreta('Saldo inicial em dinheiro inválido (informe 0 ou mais)'));
    }

    const cleaned = {
        initial_balance: Number(parsedInitial.toFixed(2)),
    };

    if (raw.order_id !== undefined && raw.order_id !== null) {
        if (!isValidPositiveInt(raw.order_id)) {
            return next(new RequisicaoIncorreta('order_id deve ser um inteiro positivo'));
        }
        cleaned.order_id = Number(String(raw.order_id).trim());
    }

    if (raw.append_to_open_order !== undefined) {
        if (typeof raw.append_to_open_order !== 'boolean') {
            return next(new RequisicaoIncorreta('Campo append_to_open_order deve ser booleano'));
        }
        cleaned.append_to_open_order = raw.append_to_open_order;
    }

    if (raw.notes !== undefined && raw.notes !== null) {
        if (typeof raw.notes !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para observação'));
        }
        const sanitizedNotes = sanitizeText(raw.notes);
        if (sanitizedNotes.length > 255) {
            return next(new RequisicaoIncorreta('Observação inválida: máximo de 255 caracteres'));
        }
        cleaned.notes = sanitizedNotes || null;
    }

    req.body = cleaned;
    return next();
}

// Valida fechamento de caixa (POST /cash-register/close)
function validateCloseCashRegisterInput(req, res, next) {
    const rawBody = req.body === undefined ? {} : req.body;
    if (!isPlainObject(rawBody)) {
        return next(new RequisicaoIncorreta('Dados para fechamento do caixa inválidos'));
    }
    const raw = stripDangerousKeys(rawBody);
    const cleaned = {};

    if (raw.order_id !== undefined && raw.order_id !== null) {
        if (!isValidPositiveInt(raw.order_id)) {
            return next(new RequisicaoIncorreta('order_id deve ser um inteiro positivo'));
        }
        cleaned.order_id = Number(String(raw.order_id).trim());
    }

    if (raw.append_to_open_order !== undefined) {
        if (typeof raw.append_to_open_order !== 'boolean') {
            return next(new RequisicaoIncorreta('Campo append_to_open_order deve ser booleano'));
        }
        cleaned.append_to_open_order = raw.append_to_open_order;
    }

    if (raw.notes !== undefined && raw.notes !== null) {
        if (typeof raw.notes !== 'string') {
            return next(new RequisicaoIncorreta('Formato inválido para observação'));
        }
        const sanitizedNotes = sanitizeText(raw.notes);
        if (sanitizedNotes.length > 255) {
            return next(new RequisicaoIncorreta('Observação inválida: máximo de 255 caracteres'));
        }
        cleaned.notes = sanitizedNotes || null;
    }

    if (raw.counted_cash !== undefined && raw.counted_cash !== null && String(raw.counted_cash).trim() !== '') {
        let countedCandidate = raw.counted_cash;
        if (typeof countedCandidate === 'string') {
            countedCandidate = countedCandidate.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
        }
        const parsedCounted = parseValidNumber(countedCandidate);
        if (Number.isNaN(parsedCounted) || parsedCounted < 0 || parsedCounted > 1000000) {
            return next(new RequisicaoIncorreta('Valor contado em dinheiro inválido'));
        }
        cleaned.counted_cash = Number(parsedCounted.toFixed(2));
    }

    req.body = cleaned;
    return next();
}

// Valida transferência ou junção de mesas (POST /pedidos/mesa/:number/transferir)
function validateTransferTableInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Mesa de destino inválida'));
    }
    const raw = stripDangerousKeys(req.body);
    if (!isValidPositiveInt(raw.target_table_number)) {
        return next(new RequisicaoIncorreta('Mesa de destino inválida'));
    }
    let merge = false;
    if (raw.merge !== undefined) {
        if (typeof raw.merge !== 'boolean') {
            return next(new RequisicaoIncorreta('Campo merge deve ser booleano (true ou false)'));
        }
        merge = raw.merge;
    }
    req.body = {
        target_table_number: Number(String(raw.target_table_number).trim()),
        merge,
    };
    return next();
}

// Valida movimentação manual de caixa (POST /cash-register/movements: suprimento ou sangria)
function validateCashMovementInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados da movimentação de caixa inválidos'));
    }
    const raw = stripDangerousKeys(req.body);
    const dir = typeof raw.direction === 'string' ? sanitizeText(raw.direction).toLowerCase() : '';
    if (dir !== 'in' && dir !== 'out') {
        return next(new RequisicaoIncorreta('direction deve ser "in" (entrada/suprimento) ou "out" (saída/sangria)'));
    }

    let amtCandidate = raw.amount;
    if (typeof amtCandidate === 'string') {
        amtCandidate = amtCandidate.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
    }
    const parsedAmt = parseValidNumber(amtCandidate);
    if (Number.isNaN(parsedAmt) || parsedAmt <= 0 || parsedAmt > 1000000) {
        return next(new RequisicaoIncorreta('Valor da movimentação inválido: informe valor maior que zero'));
    }

    if (typeof raw.description !== 'string') {
        return next(new RequisicaoIncorreta('Informe uma descrição para a movimentação'));
    }
    const description = sanitizeText(raw.description);
    if (!description || description.length > 255) {
        return next(new RequisicaoIncorreta('Descrição inválida: informe entre 1 e 255 caracteres'));
    }

    let paymentMethod = 'Dinheiro';
    if (raw.payment_method !== undefined && raw.payment_method !== null && String(raw.payment_method).trim() !== '') {
        const normalized = normalizeCashMovementPaymentMethod(raw.payment_method);
        if (!normalized) {
            return next(
                new RequisicaoIncorreta(
                    `Forma de pagamento inválida. Opções permitidas: ${ALLOWED_CASH_MOVEMENT_METHODS.join(', ')}`
                )
            );
        }
        if (normalized === 'iFood' && dir === 'out') {
            return next(
                new RequisicaoIncorreta(
                    'Valores do iFood só podem ser lançados como entrada no caixa.'
                )
            );
        }
        paymentMethod = normalized;
    }

    req.body = {
        direction: dir,
        amount: Number(parsedAmt.toFixed(2)),
        description,
        payment_method: paymentMethod,
    };
    return next();
}

// Valida filtros de GET /catalog-options/ (?type=, ?active_only=)
function validateCatalogOptionQuery(req, res, next) {
    const query = req.query || {};
    const filters = {
        type: null,
        activeOnly: false,
    };

    if (query.type !== undefined && query.type !== '') {
        if (typeof query.type !== 'string') {
            return next(new RequisicaoIncorreta('Parâmetro type inválido'));
        }
        const cleanedType = sanitizeText(query.type);
        if (!CATALOG_OPTION_TYPES.includes(cleanedType)) {
            return next(
                new RequisicaoIncorreta(
                    `Tipo de opção inválido. Opções permitidas: ${CATALOG_OPTION_TYPES.join(', ')}`
                )
            );
        }
        filters.type = cleanedType;
    }

    if (query.active_only !== undefined && query.active_only !== '') {
        const rawActive = String(query.active_only).trim().toLowerCase();
        if (rawActive === 'true' || rawActive === '1') {
            filters.activeOnly = true;
        } else if (rawActive === 'false' || rawActive === '0') {
            filters.activeOnly = false;
        } else {
            return next(new RequisicaoIncorreta('Parâmetro active_only deve ser booleano'));
        }
    }

    req.catalogOptionFilters = filters;
    return next();
}

// Valida criação de opção de catálogo (POST /catalog-options/)
function validateCreateCatalogOptionInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados da opção de catálogo inválidos'));
    }
    const raw = stripDangerousKeys(req.body);
    const type = typeof raw.type === 'string' ? sanitizeText(raw.type) : '';
    if (!CATALOG_OPTION_TYPES.includes(type)) {
        return next(
            new RequisicaoIncorreta(
                `Tipo inválido. Opções permitidas: ${CATALOG_OPTION_TYPES.join(', ')}`
            )
        );
    }

    if (typeof raw.name !== 'string') {
        return next(new RequisicaoIncorreta('Nome da opção é obrigatório'));
    }
    const name = sanitizeText(raw.name);
    if (!name || name.length > 120) {
        return next(new RequisicaoIncorreta('Nome da opção inválido: informe entre 1 e 120 caracteres'));
    }

    let price = type === 'piece_complement' ? 1.0 : 0.0;
    if (raw.price !== undefined && raw.price !== null && raw.price !== '') {
        let priceCand = raw.price;
        if (typeof priceCand === 'string') {
            priceCand = priceCand.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
        }
        const parsed = parseValidNumber(priceCand);
        if (Number.isNaN(parsed) || parsed < 0 || parsed > 10000) {
            return next(new RequisicaoIncorreta('Preço da opção inválido'));
        }
        price = Number(parsed.toFixed(2));
    }

    let sortOrder = 0;
    if (raw.sort_order !== undefined && raw.sort_order !== null && raw.sort_order !== '') {
        const parsedSort = Number(String(raw.sort_order).trim());
        if (!Number.isInteger(parsedSort) || parsedSort < 0 || parsedSort > 9999) {
            return next(new RequisicaoIncorreta('sort_order deve ser um inteiro entre 0 e 9999'));
        }
        sortOrder = parsedSort;
    }

    let isActive = true;
    if (raw.is_active !== undefined) {
        if (typeof raw.is_active !== 'boolean') {
            return next(new RequisicaoIncorreta('is_active deve ser booleano'));
        }
        isActive = raw.is_active;
    }

    req.body = {
        type,
        name,
        price,
        is_active: isActive,
        sort_order: sortOrder,
    };
    return next();
}

// Valida edição de opção de catálogo (PUT /catalog-options/:id)
function validateUpdateCatalogOptionInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados para atualização da opção inválidos'));
    }
    const raw = stripDangerousKeys(req.body);
    const cleaned = {};

    if (raw.type !== undefined) {
        const type = typeof raw.type === 'string' ? sanitizeText(raw.type) : '';
        if (!CATALOG_OPTION_TYPES.includes(type)) {
            return next(
                new RequisicaoIncorreta(
                    `Tipo inválido. Opções permitidas: ${CATALOG_OPTION_TYPES.join(', ')}`
                )
            );
        }
        cleaned.type = type;
    }

    if (raw.name !== undefined) {
        if (typeof raw.name !== 'string') {
            return next(new RequisicaoIncorreta('Nome da opção inválido'));
        }
        const name = sanitizeText(raw.name);
        if (!name || name.length > 120) {
            return next(new RequisicaoIncorreta('Nome da opção inválido: informe entre 1 e 120 caracteres'));
        }
        cleaned.name = name;
    }

    if (raw.price !== undefined) {
        let priceCand = raw.price;
        if (typeof priceCand === 'string') {
            priceCand = priceCand.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
        }
        const parsed = parseValidNumber(priceCand);
        if (Number.isNaN(parsed) || parsed < 0 || parsed > 10000) {
            return next(new RequisicaoIncorreta('Preço da opção inválido'));
        }
        cleaned.price = Number(parsed.toFixed(2));
    }

    if (raw.is_active !== undefined) {
        if (typeof raw.is_active !== 'boolean') {
            return next(new RequisicaoIncorreta('is_active deve ser booleano'));
        }
        cleaned.is_active = raw.is_active;
    }

    if (raw.sort_order !== undefined) {
        const parsedSort = Number(String(raw.sort_order).trim());
        if (!Number.isInteger(parsedSort) || parsedSort < 0 || parsedSort > 9999) {
            return next(new RequisicaoIncorreta('sort_order deve ser um inteiro entre 0 e 9999'));
        }
        cleaned.sort_order = parsedSort;
    }

    if (Object.keys(cleaned).length === 0) {
        return next(new RequisicaoIncorreta('Informe ao menos um campo para atualizar a opção'));
    }

    req.body = cleaned;
    return next();
}

// Valida PATCH /catalog-options/:id/toggle
function validateToggleCatalogOptionInput(req, res, next) {
    const rawBody = req.body === undefined ? {} : req.body;
    if (!isPlainObject(rawBody)) {
        return next(new RequisicaoIncorreta('Corpo inválido para alternar status da opção'));
    }
    const raw = stripDangerousKeys(rawBody);
    const cleaned = {};
    if (raw.is_active !== undefined) {
        if (typeof raw.is_active !== 'boolean') {
            return next(new RequisicaoIncorreta('is_active deve ser booleano'));
        }
        cleaned.is_active = raw.is_active;
    }
    req.body = cleaned;
    return next();
}

// Valida PUT /menu/:id/complement-groups
function validateComboComplementGroupsInput(req, res, next) {
    if (!isPlainObject(req.body) || !Array.isArray(req.body.groups)) {
        return next(new RequisicaoIncorreta('Informe o array "groups" com os grupos de complementos do combo'));
    }
    const rawGroups = req.body.groups;
    if (rawGroups.length > 20) {
        return next(new RequisicaoIncorreta('Máximo de 20 grupos de complementos por combo'));
    }

    const cleanedGroups = [];
    for (let idx = 0; idx < rawGroups.length; idx += 1) {
        const entry = rawGroups[idx];
        if (!isPlainObject(entry)) {
            return next(new RequisicaoIncorreta(`Grupo de complemento na posição ${idx} inválido`));
        }
        const g = stripDangerousKeys(entry);
        const label = typeof g.label === 'string' ? sanitizeText(g.label) : '';
        if (!label || label.length > 120) {
            return next(new RequisicaoIncorreta('label do grupo de complemento deve ter entre 1 e 120 caracteres'));
        }

        const pieceCount = Number(String(g.piece_count ?? 1).trim());
        if (!Number.isInteger(pieceCount) || pieceCount < 1 || pieceCount > 200) {
            return next(new RequisicaoIncorreta('piece_count do grupo deve ser um inteiro entre 1 e 200'));
        }

        const groupMode = typeof g.group_mode === 'string' ? sanitizeText(g.group_mode) : 'swap_free';
        if (groupMode !== 'swap_free' && groupMode !== 'base_paid_topping') {
            return next(new RequisicaoIncorreta('group_mode deve ser "swap_free" ou "base_paid_topping"'));
        }

        let defaultOptionId = null;
        if (g.default_option_id !== undefined && g.default_option_id !== null && g.default_option_id !== '') {
            if (!isValidPositiveInt(g.default_option_id)) {
                return next(new RequisicaoIncorreta('default_option_id deve ser um inteiro positivo'));
            }
            defaultOptionId = Number(String(g.default_option_id).trim());
        }

        const allowRemove = g.allow_remove === undefined ? true : Boolean(g.allow_remove);

        let extraUnitPrice = null;
        if (g.extra_unit_price !== undefined && g.extra_unit_price !== null && g.extra_unit_price !== '') {
            let candidate = g.extra_unit_price;
            if (typeof candidate === 'string') {
                candidate = candidate.replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.');
            }
            const parsed = parseValidNumber(candidate);
            if (Number.isNaN(parsed) || parsed < 0 || parsed > 1000) {
                return next(new RequisicaoIncorreta('extra_unit_price inválido'));
            }
            extraUnitPrice = Number(parsed.toFixed(2));
        }

        const sortOrder =
            g.sort_order !== undefined && g.sort_order !== null && g.sort_order !== ''
                ? Number(String(g.sort_order).trim())
                : idx + 1;
        if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
            return next(new RequisicaoIncorreta('sort_order do grupo inválido'));
        }

        cleanedGroups.push({
            label,
            piece_count: pieceCount,
            group_mode: groupMode,
            default_option_id: defaultOptionId,
            allow_remove: allowRemove,
            extra_unit_price: extraUnitPrice,
            sort_order: sortOrder,
        });
    }

    req.body = { groups: cleanedGroups };
    return next();
}

// Valida GET /menu/destaques (?limit=1..20; quando omitido respeita highlights_config.limit)
function validateMenuHighlightsQuery(req, res, next) {
    const rawLimit = req.query?.limit;
    if (rawLimit === undefined || rawLimit === '') {
        req.highlightLimit = null;
        return next();
    }
    if (!isValidPositiveInt(rawLimit)) {
        return next(new RequisicaoIncorreta('Parâmetro limit deve ser um inteiro entre 1 e 20'));
    }
    const parsed = Number(String(rawLimit).trim());
    if (parsed < 1 || parsed > 20) {
        return next(new RequisicaoIncorreta('Parâmetro limit deve estar entre 1 e 20'));
    }
    req.highlightLimit = parsed;
    return next();
}

// Valida PUT /store/highlights-config (base temporal e limite da aba Destaques)
function validateHighlightsConfigInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para configuração dos destaques não fornecidos'));
    }

    const raw = stripDangerousKeys(req.body);
    if (typeof raw.mode !== 'string' || !raw.mode.trim()) {
        return next(
            new RequisicaoIncorreta(
                `Modo de base dos destaques inválido. Opções permitidas: ${ALLOWED_HIGHLIGHTS_MODES.join(', ')}`
            )
        );
    }

    const mode = sanitizeText(raw.mode).toLowerCase();
    if (!ALLOWED_HIGHLIGHTS_MODES.includes(mode)) {
        return next(
            new RequisicaoIncorreta(
                `Modo de base dos destaques inválido. Opções permitidas: ${ALLOWED_HIGHLIGHTS_MODES.join(', ')}`
            )
        );
    }

    const cleaned = { mode, start_date: null, end_date: null };

    if (raw.limit !== undefined && raw.limit !== null && raw.limit !== '') {
        if (!isValidPositiveInt(raw.limit)) {
            return next(new RequisicaoIncorreta('Limite de destaques inválido: informe um inteiro entre 4 e 12'));
        }
        const parsedLimit = Number(String(raw.limit).trim());
        if (parsedLimit < 4 || parsedLimit > 12) {
            return next(new RequisicaoIncorreta('Limite de destaques inválido: informe um inteiro entre 4 e 12'));
        }
        cleaned.limit = parsedLimit;
    }

    if (mode === 'custom') {
        if (typeof raw.start_date !== 'string' || !raw.start_date.trim()) {
            return next(
                new RequisicaoIncorreta(
                    'Informe uma data inicial válida (YYYY-MM-DD) para o período personalizado dos destaques'
                )
            );
        }
        const startClean = sanitizeText(raw.start_date);
        if (!isValidCalendarDateString(startClean)) {
            return next(
                new RequisicaoIncorreta(
                    'Informe uma data inicial válida (YYYY-MM-DD) para o período personalizado dos destaques'
                )
            );
        }

        let endClean = startClean;
        if (raw.end_date !== undefined && raw.end_date !== null && String(raw.end_date).trim() !== '') {
            if (typeof raw.end_date !== 'string') {
                return next(new RequisicaoIncorreta('Parâmetro end_date inválido: use o formato YYYY-MM-DD'));
            }
            const parsedEnd = sanitizeText(raw.end_date);
            if (!isValidCalendarDateString(parsedEnd)) {
                return next(new RequisicaoIncorreta('Parâmetro end_date inválido: use o formato YYYY-MM-DD'));
            }
            endClean = parsedEnd;
        }

        if (startClean > endClean) {
            return next(new RequisicaoIncorreta('Data inicial não pode ser maior que a data final'));
        }

        cleaned.start_date = startClean;
        cleaned.end_date = endClean;
    }

    req.body = cleaned;
    return next();
}

// Valida parâmetros opcionais de pré-visualização em GET /store/highlights-config
function validateHighlightsConfigPreviewQuery(req, res, next) {
    const query = req.query || {};
    const hasAnyPreview =
        (query.preview_mode !== undefined && String(query.preview_mode).trim() !== '') ||
        (query.preview_start_date !== undefined && String(query.preview_start_date).trim() !== '') ||
        (query.preview_end_date !== undefined && String(query.preview_end_date).trim() !== '') ||
        (query.preview_limit !== undefined && String(query.preview_limit).trim() !== '');

    if (!hasAnyPreview) {
        req.highlightsPreviewConfig = null;
        return next();
    }

    const preview = {};
    if (query.preview_mode !== undefined && String(query.preview_mode).trim() !== '') {
        if (typeof query.preview_mode !== 'string') {
            return next(
                new RequisicaoIncorreta(
                    `Modo de base dos destaques inválido. Opções permitidas: ${ALLOWED_HIGHLIGHTS_MODES.join(', ')}`
                )
            );
        }
        const mode = sanitizeText(query.preview_mode).toLowerCase();
        if (!ALLOWED_HIGHLIGHTS_MODES.includes(mode)) {
            return next(
                new RequisicaoIncorreta(
                    `Modo de base dos destaques inválido. Opções permitidas: ${ALLOWED_HIGHLIGHTS_MODES.join(', ')}`
                )
            );
        }
        preview.mode = mode;
    }

    if (query.preview_limit !== undefined && String(query.preview_limit).trim() !== '') {
        if (!isValidPositiveInt(query.preview_limit)) {
            return next(new RequisicaoIncorreta('Limite de destaques inválido: informe um inteiro entre 4 e 12'));
        }
        const parsedLimit = Number(String(query.preview_limit).trim());
        if (parsedLimit < 4 || parsedLimit > 12) {
            return next(new RequisicaoIncorreta('Limite de destaques inválido: informe um inteiro entre 4 e 12'));
        }
        preview.limit = parsedLimit;
    }

    if (preview.mode === 'custom') {
        if (typeof query.preview_start_date !== 'string' || !query.preview_start_date.trim()) {
            return next(
                new RequisicaoIncorreta(
                    'Informe uma data inicial válida (YYYY-MM-DD) para o período personalizado dos destaques'
                )
            );
        }
        const startClean = sanitizeText(query.preview_start_date);
        if (!isValidCalendarDateString(startClean)) {
            return next(
                new RequisicaoIncorreta(
                    'Informe uma data inicial válida (YYYY-MM-DD) para o período personalizado dos destaques'
                )
            );
        }

        let endClean = startClean;
        if (query.preview_end_date !== undefined && String(query.preview_end_date).trim() !== '') {
            if (typeof query.preview_end_date !== 'string') {
                return next(new RequisicaoIncorreta('Parâmetro end_date inválido: use o formato YYYY-MM-DD'));
            }
            const parsedEnd = sanitizeText(query.preview_end_date);
            if (!isValidCalendarDateString(parsedEnd)) {
                return next(new RequisicaoIncorreta('Parâmetro end_date inválido: use o formato YYYY-MM-DD'));
            }
            endClean = parsedEnd;
        }

        if (startClean > endClean) {
            return next(new RequisicaoIncorreta('Data inicial não pode ser maior que a data final'));
        }

        preview.start_date = startClean;
        preview.end_date = endClean;
    }

    req.highlightsPreviewConfig = preview;
    return next();
}

// Sanitiza e valida pausa/reativação de peça unitária (PATCH /units/:id/toggle e /menu/pecas/:id/toggle)
function validateToggleUnitInput(req, res, next) {
    if (req.body === undefined || (isPlainObject(req.body) && Object.keys(req.body).length === 0)) {
        req.body = {};
        return next();
    }
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados inválidos para alternar status da peça'));
    }
    const raw = stripDangerousKeys(req.body);
    const cleaned = {};
    if (raw.is_active !== undefined) {
        if (typeof raw.is_active !== 'boolean') {
            return next(new RequisicaoIncorreta('O campo is_active deve ser booleano'));
        }
        cleaned.is_active = raw.is_active;
    }
    req.body = cleaned;
    return next();
}

// Sanitiza e valida vínculo de peças unitárias a um combo (PUT /menu/:id/units)
function validateMenuItemUnitsInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados inválidos para vincular peças ao combo'));
    }
    const raw = stripDangerousKeys(req.body);
    if (!Array.isArray(raw.unit_ids) || raw.unit_ids.length > 100) {
        return next(new RequisicaoIncorreta('Informe unit_ids como uma lista válida de IDs de peças'));
    }
    const uniqueIds = [];
    const seen = new Set();
    for (const rawId of raw.unit_ids) {
        if (!isValidPositiveInt(rawId)) {
            return next(new RequisicaoIncorreta('Cada peça vinculada deve possuir um ID inteiro positivo válido'));
        }
        const idNum = Number(rawId);
        if (!seen.has(idNum)) {
            seen.add(idNum);
            uniqueIds.push(idNum);
        }
    }
    req.body = { unit_ids: uniqueIds };
    return next();
}

// Valida filtros opcionais em GET /couriers/ (active_only, delivery_only, role_title, period, date, start_date, end_date)
function validateCourierQuery(req, res, next) {
    const query = req.query || {};
    const activeRes = resolveAliasedOptionalBoolean(query, ['active_only', 'active'], 'active_only');
    if (activeRes.error) {
        return next(new RequisicaoIncorreta(activeRes.error));
    }
    const deliveryRes = resolveAliasedOptionalBoolean(query, ['delivery_only'], 'delivery_only');
    if (deliveryRes.error) {
        return next(new RequisicaoIncorreta(deliveryRes.error));
    }

    let roleTitle = null;
    if (query.role_title !== undefined && String(query.role_title).trim() !== '') {
        if (typeof query.role_title !== 'string') {
            return next(new RequisicaoIncorreta('Parâmetro role_title inválido'));
        }
        const cleanRole = sanitizeText(query.role_title);
        if (cleanRole.length > 60) {
            return next(new RequisicaoIncorreta('Cargo inválido: máximo de 60 caracteres'));
        }
        roleTitle = cleanRole || null;
    }

    let period = 'all';
    if (query.period !== undefined && String(query.period).trim() !== '') {
        if (typeof query.period !== 'string') {
            return next(new RequisicaoIncorreta('Parâmetro period inválido'));
        }
        const normPeriod = sanitizeText(query.period).toLowerCase();
        if (!ALLOWED_DASHBOARD_PERIODS.includes(normPeriod)) {
            return next(
                new RequisicaoIncorreta(
                    `Parâmetro period inválido. Opções permitidas: ${ALLOWED_DASHBOARD_PERIODS.join(', ')}`
                )
            );
        }
        period = normPeriod;
    }

    let date = null;
    if (query.date !== undefined && String(query.date).trim() !== '') {
        const cleanDate = sanitizeText(String(query.date));
        if (!isValidCalendarDateString(cleanDate)) {
            return next(new RequisicaoIncorreta('Parâmetro date inválido: use o formato YYYY-MM-DD'));
        }
        date = cleanDate;
    }

    let startDate = null;
    if (query.start_date !== undefined && String(query.start_date).trim() !== '') {
        const cleanStart = sanitizeText(String(query.start_date));
        if (!isValidCalendarDateString(cleanStart)) {
            return next(new RequisicaoIncorreta('Parâmetro start_date inválido: use o formato YYYY-MM-DD'));
        }
        startDate = cleanStart;
    }

    let endDate = null;
    if (query.end_date !== undefined && String(query.end_date).trim() !== '') {
        const cleanEnd = sanitizeText(String(query.end_date));
        if (!isValidCalendarDateString(cleanEnd)) {
            return next(new RequisicaoIncorreta('Parâmetro end_date inválido: use o formato YYYY-MM-DD'));
        }
        endDate = cleanEnd;
    }

    if (startDate && endDate && startDate > endDate) {
        return next(new RequisicaoIncorreta('Data inicial não pode ser maior que a data final'));
    }
    if (startDate && !endDate) endDate = startDate;
    if (!startDate && endDate) startDate = endDate;

    req.courierFilters = {
        activeOnly: activeRes.present ? activeRes.value === true : false,
        deliveryOnly: deliveryRes.present ? deliveryRes.value === true : false,
        roleTitle,
        period,
        date,
        start_date: startDate,
        end_date: endDate,
    };
    return next();
}

function parseNonNegativeMoneyField(rawVal, fieldLabel, { max = 100000 } = {}) {
    if (rawVal === '' || rawVal === null || rawVal === undefined) {
        return { value: 0 };
    }
    let normalized = rawVal;
    if (typeof normalized === 'string') {
        normalized = normalized.trim().replace(/^R\$\s*/i, '').replace(/\./g, '').replace(',', '.');
        if (normalized === '') return { value: 0 };
    }
    const num = Number(normalized);
    if (!Number.isFinite(num) || num < 0 || num > max) {
        return { error: `${fieldLabel} inválido: informe um valor numérico entre 0 e ${max}` };
    }
    return { value: Number(num.toFixed(2)) };
}

function validatePositiveIntParam(paramName) {
    return (req, res, next) => {
        const raw = req.params && req.params[paramName];
        if (!raw || !/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
            return next(new RequisicaoIncorreta(`Parâmetro ${paramName} inválido`));
        }
        return next();
    };
}

function extractValidatedCourierFields(rawBody, { requireName = false } = {}) {
    const raw = stripDangerousKeys(rawBody);
    const cleaned = {};

    if (raw.name !== undefined) {
        if (typeof raw.name !== 'string') {
            return { error: 'Formato inválido para o nome do colaborador' };
        }
        const cleanName = sanitizeText(raw.name);
        if (cleanName.length < 2 || cleanName.length > 100) {
            return { error: 'Nome do colaborador inválido: informe entre 2 e 100 caracteres' };
        }
        cleaned.name = cleanName;
    }

    if (raw.role_title !== undefined) {
        if (raw.role_title === null || raw.role_title === '') {
            cleaned.role_title = 'Motoboy';
        } else if (typeof raw.role_title !== 'string') {
            return { error: 'Formato inválido para cargo do colaborador' };
        } else {
            const cleanRole = sanitizeText(raw.role_title);
            if (cleanRole.length < 2 || cleanRole.length > 60) {
                return { error: 'Cargo do colaborador inválido: informe entre 2 e 60 caracteres' };
            }
            cleaned.role_title = cleanRole;
        }
    } else if (requireName) {
        cleaned.role_title = 'Motoboy';
    }

    if (raw.daily_rate !== undefined) {
        const parsedRate = parseNonNegativeMoneyField(raw.daily_rate, 'Valor da diária');
        if (parsedRate.error) return { error: parsedRate.error };
        cleaned.daily_rate = parsedRate.value;
    } else if (requireName) {
        cleaned.daily_rate = 0;
    }

    if (raw.phone !== undefined) {
        if (raw.phone === null || raw.phone === '') {
            cleaned.phone = null;
        } else if (typeof raw.phone !== 'string') {
            return { error: 'Formato inválido para telefone do motoboy' };
        } else {
            const rawTrimmed = raw.phone.trim();
            const phoneDigits = sanitizePhone(rawTrimmed);
            if (!phoneDigits || phoneDigits.length < 10 || phoneDigits.length > 13) {
                return { error: 'Telefone do motoboy inválido' };
            }
            cleaned.phone = phoneDigits;
        }
    }

    if (raw.notes !== undefined) {
        if (raw.notes === null || raw.notes === '') {
            cleaned.notes = null;
        } else if (typeof raw.notes !== 'string') {
            return { error: 'Formato inválido para observações do motoboy' };
        } else {
            const cleanNotes = sanitizeText(raw.notes);
            if (cleanNotes.length > 255) {
                return { error: 'Observações do motoboy inválidas: máximo de 255 caracteres' };
            }
            cleaned.notes = cleanNotes || null;
        }
    }

    if (raw.is_active !== undefined) {
        if (typeof raw.is_active !== 'boolean') {
            return { error: 'O campo is_active deve ser booleano' };
        }
        cleaned.is_active = raw.is_active;
    }

    if (raw.is_default !== undefined) {
        if (typeof raw.is_default !== 'boolean') {
            return { error: 'O campo is_default deve ser booleano' };
        }
        cleaned.is_default = raw.is_default;
    }

    if (requireName && !cleaned.name) {
        return { error: 'Nome do motoboy é obrigatório' };
    }

    return { cleaned };
}

function validateCreateCourierInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Nome do motoboy é obrigatório'));
    }
    const { cleaned, error } = extractValidatedCourierFields(req.body, { requireName: true });
    if (error) return next(new RequisicaoIncorreta(error));
    req.body = cleaned;
    return next();
}

function validateUpdateCourierInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Nenhum dado válido informado para atualização do motoboy'));
    }
    const { cleaned, error } = extractValidatedCourierFields(req.body, { requireName: false });
    if (error) return next(new RequisicaoIncorreta(error));
    if (Object.keys(cleaned).length === 0) {
        return next(new RequisicaoIncorreta('Nenhum dado válido informado para atualização do motoboy'));
    }
    req.body = cleaned;
    return next();
}

function validateToggleCourierInput(req, res, next) {
    if (req.body === undefined || (isPlainObject(req.body) && Object.keys(req.body).length === 0)) {
        req.body = {};
        return next();
    }
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados inválidos para alternar status do motoboy'));
    }
    const raw = stripDangerousKeys(req.body);
    const cleaned = {};
    if (raw.is_active !== undefined) {
        if (typeof raw.is_active !== 'boolean') {
            return next(new RequisicaoIncorreta('O campo is_active deve ser booleano'));
        }
        cleaned.is_active = raw.is_active;
    }
    req.body = cleaned;
    return next();
}

function validateSetDefaultCourierInput(req, res, next) {
    if (req.body === undefined || (isPlainObject(req.body) && Object.keys(req.body).length === 0)) {
        req.body = { is_default: true };
        return next();
    }
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados inválidos para definir motoboy padrão'));
    }
    const raw = stripDangerousKeys(req.body);
    if (raw.is_default !== undefined && typeof raw.is_default !== 'boolean') {
        return next(new RequisicaoIncorreta('O campo is_default deve ser booleano'));
    }
    req.body = { is_default: raw.is_default === undefined ? true : raw.is_default };
    return next();
}

const ALLOWED_COLLABORATOR_PAYMENT_METHODS = ['Dinheiro', 'Pix', 'Transferência', 'Cartão', 'Outro'];

function validateCreateWorkLogInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados inválidos para registro de diária'));
    }
    const raw = stripDangerousKeys(req.body);
    const cleaned = {};

    if (raw.work_date !== undefined && raw.work_date !== null && String(raw.work_date).trim() !== '') {
        const cleanDate = sanitizeText(String(raw.work_date));
        if (!isValidCalendarDateString(cleanDate)) {
            return next(new RequisicaoIncorreta('Data do dia trabalhado inválida: use o formato YYYY-MM-DD'));
        }
        cleaned.work_date = cleanDate;
    }

    if (raw.daily_rate !== undefined && raw.daily_rate !== null && raw.daily_rate !== '') {
        const parsedRate = parseNonNegativeMoneyField(raw.daily_rate, 'Valor da diária');
        if (parsedRate.error) return next(new RequisicaoIncorreta(parsedRate.error));
        cleaned.daily_rate = parsedRate.value;
    }

    if (raw.bonus_amount !== undefined && raw.bonus_amount !== null && raw.bonus_amount !== '') {
        const parsedBonus = parseNonNegativeMoneyField(raw.bonus_amount, 'Valor do bônus');
        if (parsedBonus.error) return next(new RequisicaoIncorreta(parsedBonus.error));
        cleaned.bonus_amount = parsedBonus.value;
    } else {
        cleaned.bonus_amount = 0;
    }

    if (raw.notes !== undefined && raw.notes !== null && raw.notes !== '') {
        if (typeof raw.notes !== 'string') {
            return next(new RequisicaoIncorreta('Observação inválida'));
        }
        const cleanNotes = sanitizeText(raw.notes);
        if (cleanNotes.length > 255) {
            return next(new RequisicaoIncorreta('Observação inválida: máximo de 255 caracteres'));
        }
        cleaned.notes = cleanNotes || null;
    } else {
        cleaned.notes = null;
    }

    req.body = cleaned;
    return next();
}

function validateUpdateWorkLogInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Informe ao menos um campo para atualizar a diária'));
    }
    const raw = stripDangerousKeys(req.body);
    const cleaned = {};

    if (raw.work_date !== undefined) {
        const cleanDate = sanitizeText(String(raw.work_date || ''));
        if (!isValidCalendarDateString(cleanDate)) {
            return next(new RequisicaoIncorreta('Data do dia trabalhado inválida: use o formato YYYY-MM-DD'));
        }
        cleaned.work_date = cleanDate;
    }
    if (raw.daily_rate !== undefined) {
        const parsedRate = parseNonNegativeMoneyField(raw.daily_rate, 'Valor da diária');
        if (parsedRate.error) return next(new RequisicaoIncorreta(parsedRate.error));
        cleaned.daily_rate = parsedRate.value;
    }
    if (raw.bonus_amount !== undefined) {
        const parsedBonus = parseNonNegativeMoneyField(raw.bonus_amount, 'Valor do bônus');
        if (parsedBonus.error) return next(new RequisicaoIncorreta(parsedBonus.error));
        cleaned.bonus_amount = parsedBonus.value;
    }
    if (raw.notes !== undefined) {
        if (raw.notes === null || raw.notes === '') {
            cleaned.notes = null;
        } else if (typeof raw.notes !== 'string') {
            return next(new RequisicaoIncorreta('Observação inválida'));
        } else {
            const cleanNotes = sanitizeText(raw.notes);
            if (cleanNotes.length > 255) {
                return next(new RequisicaoIncorreta('Observação inválida: máximo de 255 caracteres'));
            }
            cleaned.notes = cleanNotes || null;
        }
    }

    if (Object.keys(cleaned).length === 0) {
        return next(new RequisicaoIncorreta('Informe ao menos um campo válido para atualizar a diária'));
    }
    req.body = cleaned;
    return next();
}

function validateCreateCollaboratorPaymentInput(req, res, next) {
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Dados inválidos para registrar pagamento'));
    }
    const raw = stripDangerousKeys(req.body);
    const cleaned = {};

    const parsedAmount = parseNonNegativeMoneyField(raw.amount, 'Valor do pagamento', { max: 500000 });
    if (parsedAmount.error || parsedAmount.value <= 0) {
        return next(new RequisicaoIncorreta('Valor do pagamento inválido: informe um valor maior que zero'));
    }
    cleaned.amount = parsedAmount.value;

    if (raw.payment_date !== undefined && raw.payment_date !== null && String(raw.payment_date).trim() !== '') {
        const cleanDate = sanitizeText(String(raw.payment_date));
        if (!isValidCalendarDateString(cleanDate)) {
            return next(new RequisicaoIncorreta('Data do pagamento inválida: use o formato YYYY-MM-DD'));
        }
        cleaned.payment_date = cleanDate;
    }

    if (raw.payment_method !== undefined && raw.payment_method !== null && String(raw.payment_method).trim() !== '') {
        const cleanMethod = sanitizeText(String(raw.payment_method));
        const matched = ALLOWED_COLLABORATOR_PAYMENT_METHODS.find(
            (m) => m.toLowerCase() === cleanMethod.toLowerCase()
        );
        if (!matched) {
            return next(
                new RequisicaoIncorreta(
                    `Forma de pagamento inválida. Opções: ${ALLOWED_COLLABORATOR_PAYMENT_METHODS.join(', ')}`
                )
            );
        }
        cleaned.payment_method = matched;
    } else {
        cleaned.payment_method = 'Dinheiro';
    }

    if (raw.notes !== undefined && raw.notes !== null && raw.notes !== '') {
        if (typeof raw.notes !== 'string') {
            return next(new RequisicaoIncorreta('Observação inválida'));
        }
        const cleanNotes = sanitizeText(raw.notes);
        if (cleanNotes.length > 255) {
            return next(new RequisicaoIncorreta('Observação inválida: máximo de 255 caracteres'));
        }
        cleaned.notes = cleanNotes || null;
    } else {
        cleaned.notes = null;
    }

    req.body = cleaned;
    return next();
}

module.exports = {
    ALLOWED_PAYMENT_METHODS,
    ALLOWED_CASH_MOVEMENT_METHODS,
    ALLOWED_ORDER_TYPES,
    ALLOWED_ORDER_ORIGINS,
    ALLOWED_ERROR_REPORT_TYPES,
    ALLOWED_CONNECTION_TYPES,
    ALLOWED_ERROR_REPORT_STATUSES,
    ALLOWED_DASHBOARD_PERIODS,
    ALLOWED_HIGHLIGHTS_MODES,
    ALLOWED_ORDER_SCOPES,
    MAX_ORDER_HOURS_FILTER,
    DEFAULT_PAGE_LIMIT,
    MAX_PAGE_LIMIT,
    stripDangerousKeys,
    escapeSqlLike,
    buildFullTextBooleanQuery,
    extractOrderIdFromSearchTerm,
    sanitizeText,
    sanitizeEmail,
    sanitizeCpf,
    sanitizeCep,
    sanitizePhone,
    sanitizeImageUrl,
    isValidCpf,
    isValidCep,
    isValidMenuImageUrl,
    formatAddressSummary,
    formatOrderDeliveryAddress,
    normalizePaymentMethod,
    normalizeCashMovementPaymentMethod,
    normalizeOrderType,
    normalizeErrorReportType,
    normalizeConnectionType,
    normalizeErrorReportStatus,
    validateIdParam,
    validateCepParam,
    validatePaginationQuery,
    validateOrderQuery,
    validateCustomerQuery,
    validateAdminCustomerSearchQuery,
    validateCreateSoftCustomerInput,
    validateSoftAccountCheckInput,
    validateSoftAccountVerifyOtpInput,
    validateResendWhatsAppInput,
    validateForgotPasswordInput,
    validateResetPasswordInput,
    validateRegisterInput,
    validateLoginInput,
    validateCustomerUpdateInput,
    validateCustomerDeleteInput,
    validateCreateAddressInput,
    validateUpdateAddressInput,
    validateCreateOrderInput,
    validateUpdateOrderInput,
    validateDispatchOrderInput,
    validateMenuQuery,
    validateCreateMenuItemInput,
    validateUpdateMenuItemInput,
    validateMenuImageQuery,
    validateCreateMenuImageInput,
    validateCreateNestedMenuImageInput,
    validateUpdateMenuImageInput,
    validateUnitQuery,
    validateCreateUnitInput,
    validateUpdateUnitInput,
    validateDeliveryFeeQuery,
    validateCreateDeliveryFeeInput,
    validateUpdateDeliveryFeeInput,
    validateStoreStatusInput,
    validateStoreScheduleInput,
    validateDashboardQuery,
    validateManualPrintInput,
    validatePrinterConfigInput,
    validateDeviceProfileInput,
    validateCreateErrorReportInput,
    validateUpdateErrorReportInput,
    validateErrorReportQuery,
    validateStoreTablesInput,
    validateTableNumberParam,
    validatePublicTableOrderInput,
    validateCloseTableInput,
    validateTransferTableInput,
    validateOpenCashRegisterInput,
    validateCloseCashRegisterInput,
    validateCashMovementInput,
    validateCatalogOptionQuery,
    validateCreateCatalogOptionInput,
    validateUpdateCatalogOptionInput,
    validateToggleCatalogOptionInput,
    validateComboComplementGroupsInput,
    validateMenuHighlightsQuery,
    validateHighlightsConfigInput,
    validateHighlightsConfigPreviewQuery,
    validateToggleUnitInput,
    validateMenuItemUnitsInput,
    validateCourierQuery,
    validateCreateCourierInput,
    validateUpdateCourierInput,
    validateToggleCourierInput,
    validateSetDefaultCourierInput,
    validatePositiveIntParam,
    validateCreateWorkLogInput,
    validateUpdateWorkLogInput,
    validateCreateCollaboratorPaymentInput,
};
