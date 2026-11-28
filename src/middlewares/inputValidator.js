const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');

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
];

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

// Normaliza Unicode, remove bytes nulos, tags HTML/script e espaços excedentes
function sanitizeText(value) {
    if (typeof value !== 'string') return '';
    return value
        .normalize('NFC')
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/javascript:/gi, '')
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

// Formata os campos estruturados da tabela addresses em texto resumido para customers.address
function formatAddressSummary(addr) {
    if (!addr || typeof addr !== 'object') return '';
    const base = `${addr.rua}, ${addr.numero_casa} - ${addr.bairro}, ${addr.cidade}/${addr.estado} - CEP ${addr.CEP}`;
    const withRef = addr.referencia ? `${base} (${addr.referencia})` : base;
    return withRef.slice(0, 255);
}

// Sanitiza e valida os campos da tabela addresses (CEP, estado, rua, numero_casa, bairro, cidade, referencia)
function extractValidatedAddressFields(rawSource, { requireAllCoreFields }) {
    const raw = stripDangerousKeys(rawSource);
    const cleaned = {};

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
            return {
                error: 'Todos os campos obrigatórios do endereço (CEP, estado, rua, numero_casa, bairro, cidade) devem ser informados',
            };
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

    return { cleaned };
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
        { requireAllCoreFields: true }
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

// Sanitiza e valida credenciais de login (POST /login) usando CPF e senha (email comentado por hora)
function validateLoginInput(req, res, next) {
    if (req.body === undefined) {
        return next(new RequisicaoIncorreta('CPF e senha são obrigatórios'));
    }
    if (!isPlainObject(req.body)) {
        return next(new RequisicaoIncorreta('Formato de credenciais inválido'));
    }

    const raw = stripDangerousKeys(req.body);
    if (
        /* (raw.email !== undefined && typeof raw.email !== 'string') || */
        (raw.cpf !== undefined && typeof raw.cpf !== 'string') ||
        (raw.password !== undefined && typeof raw.password !== 'string')
    ) {
        return next(new RequisicaoIncorreta('Formato de credenciais inválido'));
    }

    // const email = raw.email ? sanitizeEmail(raw.email) : '';
    const cpf = raw.cpf ? sanitizeCpf(raw.cpf) : '';
    const password = raw.password || '';

    if (!cpf || !password) {
        return next(new RequisicaoIncorreta('CPF e senha são obrigatórios'));
    }
    /* if (!isValidEmail(email)) {
        return next(new RequisicaoIncorreta('Formato de email inválido'));
    } */
    if (!isValidCpf(cpf)) {
        return next(new RequisicaoIncorreta('CPF inválido'));
    }
    if (password.includes('\0') || Buffer.byteLength(password, 'utf8') > 72) {
        return next(new RequisicaoIncorreta('Senha inválida'));
    }

    req.body = { /* email, */ cpf, password };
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
            { requireAllCoreFields: false }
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

// Sanitiza e valida os campos base do model Order (usado em criação e atualização)
function extractValidatedOrderFields(raw, { requireAllCoreFields }) {
    const cleaned = {};

    if (raw.customer_id !== undefined) {
        if (!isValidPositiveInt(raw.customer_id)) {
            return { error: 'customer_id deve ser um inteiro positivo' };
        }
        cleaned.customer_id = Number(String(raw.customer_id).trim());
    }

    if (raw.order_items_id !== undefined || requireAllCoreFields) {
        if (!isValidPositiveInt(raw.order_items_id)) {
            return { error: 'order_items_id deve ser um inteiro positivo' };
        }
        cleaned.order_items_id = Number(String(raw.order_items_id).trim());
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

    if (raw.status !== undefined) {
        if (typeof raw.status !== 'string') {
            return { error: 'Status do pedido inválido' };
        }
        const status = sanitizeText(raw.status);
        if (!ALLOWED_ORDER_STATUSES.includes(status)) {
            return { error: 'Status do pedido inválido' };
        }
        cleaned.status = status;
    } else if (requireAllCoreFields) {
        cleaned.status = 'Em preparo';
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
        cleaned.payment_method = 'Pix';
    }

    return { cleaned };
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
    const { cleaned, error } = extractValidatedOrderFields(raw, { requireAllCoreFields: true });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    const optionalError = sanitizeOptionalAppOrderFields(raw, cleaned);
    if (optionalError) {
        return next(new RequisicaoIncorreta(optionalError));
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

    if (Object.keys(cleaned).length === 0) {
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

// Aceita apenas URLs http(s) ou caminhos relativos iniciados por / sem path traversal ou caracteres inseguros
function isValidMenuImageUrl(url) {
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
        } catch (_) {
            return false;
        }
        return true;
    }

    try {
        const parsed = new URL(url);
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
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

// Sanitiza e valida criação de endereço (/addresses)
function validateCreateAddressInput(req, res, next) {
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
        return next(new RequisicaoIncorreta('Dados para criação não fornecidos'));
    }

    const raw = stripDangerousKeys(req.body);
    const { cleaned, error } = extractValidatedAddressFields(raw, { requireAllCoreFields: true });
    if (error) {
        return next(new RequisicaoIncorreta(error));
    }

    if (raw.customer_id !== undefined) {
        if (!isValidPositiveInt(raw.customer_id)) {
            return next(new RequisicaoIncorreta('customer_id deve ser um inteiro positivo'));
        }
        cleaned.customer_id = Number(String(raw.customer_id).trim());
    }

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

module.exports = {
    ALLOWED_PAYMENT_METHODS,
    stripDangerousKeys,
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
    normalizePaymentMethod,
    validateIdParam,
    validateRegisterInput,
    validateLoginInput,
    validateCustomerUpdateInput,
    validateCreateAddressInput,
    validateUpdateAddressInput,
    validateCreateOrderInput,
    validateUpdateOrderInput,
    validateDispatchOrderInput,
    validateCreateMenuItemInput,
    validateUpdateMenuItemInput,
    validateMenuImageQuery,
    validateCreateMenuImageInput,
    validateCreateNestedMenuImageInput,
    validateUpdateMenuImageInput,
};
