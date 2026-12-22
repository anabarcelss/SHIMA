const crypto = require("crypto");
const Controller = require('./Controller.js');
const CustomerServices = require("../services/CustomerServices.js");
const AddressServices = require("../services/AddressServices.js");
const OrderServices = require("../services/OrderServices.js");
const RefreshTokenServices = require("../services/RefreshTokenServices.js");
const { EncryptPassword, ComparePassword } = require("../cfg/bcryptHash.js");
const { createBotClient } = require("../cfg/botClient.js");
const { checkAndTouchOtpCooldown, isOtpOnCooldown } = require("../cfg/otpCooldown.js");
const { lookupCep } = require("../cfg/viaCep.js");
const { generateToken } = require("../middlewares/jwToken.js");
const { loadAuthenticatedUser } = require("../middlewares/authorize.js");
const {
    getRefreshTokenFromRequest,
    getAccessTokenFromRequest,
    setRefreshCookie,
    clearRefreshCookie,
    setAccessCookie,
    clearAccessCookie,
    verifyCookieMutationOrigin,
} = require("../middlewares/refreshToken.js");
const { formatAddressSummary } = require("../middlewares/inputValidator.js");
const BaseError = require("../errors/BaseError.js");
const NotFound = require("../errors/NotFound.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const dataSource = require("../models");

const customerServices = new CustomerServices();
const addressServices = new AddressServices();
const orderServices = new OrderServices();
const refreshTokenServices = new RefreshTokenServices();
let dummyHashPromise = null;

function getDummyHash() {
    if (!dummyHashPromise) {
        dummyHashPromise = EncryptPassword('dummy_timing_protection_shima');
    }
    return dummyHashPromise;
}

function stripSensitiveCustomerFields(customerObj) {
    if (!customerObj || typeof customerObj !== 'object') return customerObj;
    const {
        password: _pw,
        reset_code_hash: _rc,
        reset_expires_at: _re,
        reset_attempts: _ra,
        reset_requested_at: _rr,
        ...safeFields
    } = customerObj;
    return safeFields;
}

class CustomerController extends Controller {
    constructor(options = {}) {
        super(customerServices);
        this.botClient = options.botClient || null;
    }

    // Lista clientes para o painel admin com busca opcional por nome ou ID do pedido da comanda
    async getAll(req, res, next) {
        try {
            res.set("Cache-Control", "no-store");
            const customers = await this.entityService.getAllRegistries({
                pagination: req.pagination || null,
                filters: req.customerFilters || {},
            });
            return this.sendListResponse(res, customers);
        } catch (erro) {
            return next(erro);
        }
    }

    // Registra um novo cliente ou promove conta silenciosa criada no PDV (password === null) preservando histórico de pedidos
    async registerCustomer(req, res, next) {
        const { name, password, repeatPassword, /* email, */ cpf, address, phone } = req.body;

        if (!name || !password || !repeatPassword || /* !email || */ !cpf || !address || !phone) {
            return next(new RequisicaoIncorreta("Todos os campos obrigatórios (name, password, repeatPassword, cpf, address, phone) devem ser informados"));
        }
        if (password !== repeatPassword) {
            return next(new RequisicaoIncorreta('As senhas não coincidem'));
        }
        try {
            const hashedPassword = await EncryptPassword(password);
            const addressSummary = typeof address === 'string' ? address : formatAddressSummary(address);

            const { customerRecord, addressesList, upgraded } = await dataSource.sequelize.transaction(async (transaction) => {
                const existingByPhone = await this.entityService.getCustomerByPhone(phone, {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                });
                if (existingByPhone && existingByPhone.password !== null && existingByPhone.password !== undefined) {
                    throw new RequisicaoIncorreta("Telefone já cadastrado");
                }

                const existingByCpf = await this.entityService.getCustomerByCpf(cpf, {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                });
                if (existingByCpf && (!existingByPhone || existingByCpf.id !== existingByPhone.id)) {
                    throw new RequisicaoIncorreta("CPF já cadastrado");
                }

                if (existingByPhone && (existingByPhone.password === null || existingByPhone.password === undefined)) {
                    await existingByPhone.update(
                        {
                            name,
                            cpf,
                            password: hashedPassword,
                            address: addressSummary,
                        },
                        { transaction }
                    );

                    if (address && typeof address === 'object') {
                        const existingAddrs = await dataSource.Address.findAll({
                            where: { customer_id: existingByPhone.id },
                            transaction,
                        });
                        const cleanCep = String(address.CEP || '').replace(/\D/g, '');
                        const cleanNum = String(address.numero_casa || '').trim().toLowerCase();
                        const cleanRua = String(address.rua || '').trim().toLowerCase();
                        const cleanCidade = String(address.cidade || '').trim().toLowerCase();
                        const hasMatchingAddress = existingAddrs.some(
                            (addr) =>
                                String(addr.CEP || '').replace(/\D/g, '') === cleanCep &&
                                String(addr.numero_casa || '').trim().toLowerCase() === cleanNum &&
                                String(addr.rua || '').trim().toLowerCase() === cleanRua &&
                                String(addr.cidade || '').trim().toLowerCase() === cleanCidade
                        );
                        if (!hasMatchingAddress) {
                            await addressServices.createRegistry(
                                {
                                    customer_id: existingByPhone.id,
                                    name: address.name || 'Principal',
                                    CEP: address.CEP,
                                    estado: address.estado,
                                    rua: address.rua,
                                    numero_casa: address.numero_casa,
                                    bairro: address.bairro,
                                    cidade: address.cidade,
                                    referencia: address.referencia ?? null,
                                },
                                { transaction }
                            );
                        }
                    }

                    const allAddrs = await dataSource.Address.findAll({
                        where: { customer_id: existingByPhone.id },
                        order: [['id', 'ASC']],
                        transaction,
                    });

                    return {
                        customerRecord: existingByPhone,
                        addressesList: allAddrs.map((a) => a.toJSON()),
                        upgraded: true,
                    };
                }

                // Todos os usuários cadastrados recebem role padrão 'user'
                const createdCustomer = await this.entityService.createRegistry({
                    name,
                    password: hashedPassword,
                    // email,
                    cpf,
                    address: addressSummary,
                    phone,
                    role: 'user'
                }, { transaction });

                let addrRecord = null;
                if (address && typeof address === 'object') {
                    addrRecord = await addressServices.createRegistry({
                        customer_id: createdCustomer.id,
                        name: address.name || 'Principal',
                        CEP: address.CEP,
                        estado: address.estado,
                        rua: address.rua,
                        numero_casa: address.numero_casa,
                        bairro: address.bairro,
                        cidade: address.cidade,
                        referencia: address.referencia ?? null,
                    }, { transaction });
                }

                return {
                    customerRecord: createdCustomer,
                    addressesList: addrRecord ? [addrRecord.toJSON()] : [],
                    upgraded: false,
                };
            });

            const userWithoutSensitive = stripSensitiveCustomerFields(customerRecord.toJSON());
            if (addressesList.length > 0) {
                userWithoutSensitive.addresses = addressesList;
            }
            return res.status(201).json({
                msg: "Usuário criado com sucesso",
                user: userWithoutSensitive,
                ...(upgraded ? { upgraded: true } : {}),
            });
        } catch (erro) {
            next(erro);
        }
    }

    // Autentica o cliente comparando CPF ou telefone/WhatsApp e senha com bcrypt e retornando JWT + cookie HttpOnly de refresh
    async customerLogin(req, res, next) {
        const { /* email, */ cpf, phone, password, rememberMe } = req.body || {};

        if ((!cpf && !phone) || !password) {
            return next(new RequisicaoIncorreta("CPF ou telefone e senha são obrigatórios"));
        }

        const invalidCredentialsMsg = phone ? "Telefone ou senha inválidos" : "CPF ou senha inválidos";

        try {
            const customer = cpf
                ? await this.entityService.getCustomerByCpf(cpf)
                : await this.entityService.getCustomerByPhone(phone);
            if (!customer || !customer.password) {
                // Executa comparação dummy para equalizar tempo de resposta e evitar enumeração de contas
                await ComparePassword(password, await getDummyHash());
                return next(new BaseError(invalidCredentialsMsg, 401));
            }

            const isMatchPassword = await ComparePassword(password, customer.password);
            if (!isMatchPassword) {
                return next(new BaseError(invalidCredentialsMsg, 401));
            }

            const token = await generateToken({
                id: customer.id,
                // email: customer.email,
                cpf: customer.cpf,
                role: customer.role,
            });
            const refreshCreated = await refreshTokenServices.createToken({
                customerId: customer.id,
                rememberMe: Boolean(rememberMe),
            });

            setAccessCookie(req, res, token);
            setRefreshCookie(req, res, refreshCreated.rawToken, refreshCreated.ttlMs);
            res.set("Cache-Control", "no-store");
            res.set("authorization", token);
            // Zera o rate limit de login do par (IP, conta) imediatamente antes de responder 200
            if (typeof req.resetLoginRateLimit === 'function') {
                await req.resetLoginRateLimit();
            }
            return res.status(200).json({
                msg: "Tudo correto, Logando",
                token,
                user: {
                    id: customer.id,
                    name: customer.name,
                    cpf: customer.cpf,
                    phone: customer.phone,
                    role: customer.role,
                },
            });
        } catch (erro) {
            next(erro);
        }
    }

    // Renova o access token JWT (15 min) rotacionando os cookies HttpOnly de acesso e refresh com detecção de reuso
    async refreshSession(req, res, next) {
        res.set("Cache-Control", "no-store");
        const rawToken = getRefreshTokenFromRequest(req);
        if (!rawToken) {
            clearAccessCookie(req, res);
            clearRefreshCookie(req, res);
            return next(new BaseError("Refresh token ausente ou inválido.", 401));
        }

        const csrfErr = verifyCookieMutationOrigin(req);
        if (csrfErr) {
            return next(csrfErr);
        }

        try {
            const rotated = await refreshTokenServices.rotateToken(rawToken);
            if (!rotated.ok) {
                clearAccessCookie(req, res);
                clearRefreshCookie(req, res);
                return next(new BaseError("Sessão expirada. Faça login novamente.", 401));
            }

            const customer = await this.entityService.getRegistryById(rotated.customerId);
            if (!customer) {
                await refreshTokenServices.revokeAllForCustomer(rotated.customerId);
                clearAccessCookie(req, res);
                clearRefreshCookie(req, res);
                return next(new BaseError("Sessão expirada. Faça login novamente.", 401));
            }

            const token = await generateToken({
                id: customer.id,
                cpf: customer.cpf,
                role: customer.role,
            });

            setAccessCookie(req, res, token);
            setRefreshCookie(req, res, rotated.rawToken, rotated.ttlMs);
            res.set("authorization", token);
            return res.status(200).json({
                msg: "Token renovado com sucesso",
                token,
                user: {
                    id: customer.id,
                    name: customer.name,
                    cpf: customer.cpf,
                    phone: customer.phone,
                    role: customer.role,
                },
            });
        } catch (erro) {
            next(erro);
        }
    }

    // Revoga o refresh token do cliente no banco e remove os cookies HttpOnly de acesso e refresh
    async customerLogout(req, res, next) {
        res.set("Cache-Control", "no-store");
        try {
            const rawToken = getRefreshTokenFromRequest(req);
            const rawAccess = getAccessTokenFromRequest(req);
            if (rawToken || rawAccess) {
                const csrfErr = verifyCookieMutationOrigin(req);
                if (csrfErr) {
                    return next(csrfErr);
                }
            }
            if (rawToken) {
                await refreshTokenServices.revokeByRawToken(rawToken);
            }
            clearAccessCookie(req, res);
            clearRefreshCookie(req, res);
            return res.status(200).json({ msg: "Logout realizado com sucesso" });
        } catch (erro) {
            next(erro);
        }
    }

    // Retorna resumo completo do perfil do cliente (dados públicos, endereços, pedidos e combos favoritos)
    async getProfileSummary(req, res, next) {
        try {
            const targetId = Number(req.params.id);
            const customer = await this.entityService.getRegistryById(targetId);
            if (!customer) {
                return next(new NotFound('Registro não encontrado'));
            }

            const orders = await orderServices.getOrdersForProfile(targetId);
            const comboStats = new Map();

            for (const order of orders) {
                if (order.status === 'Cancelado') continue;

                const orderItems = Array.isArray(order.order_items) ? order.order_items : [];
                const seenInOrder = new Set();

                if (orderItems.length > 0) {
                    for (const oi of orderItems) {
                        const menuId = Number(oi.menu_item_id);
                        if (!menuId) continue;
                        const existing = comboStats.get(menuId) || {
                            menu_item_id: menuId,
                            total_quantity: 0,
                            order_count: 0,
                        };
                        existing.total_quantity += Number(oi.quantity || 1);
                        if (!seenInOrder.has(menuId)) {
                            existing.order_count += 1;
                            seenInOrder.add(menuId);
                        }
                        comboStats.set(menuId, existing);
                    }
                } else if (order.order_items_id) {
                    const menuId = Number(order.order_items_id);
                    const existing = comboStats.get(menuId) || {
                        menu_item_id: menuId,
                        total_quantity: 0,
                        order_count: 0,
                    };
                    existing.total_quantity += 1;
                    existing.order_count += 1;
                    comboStats.set(menuId, existing);
                }
            }

            const topEntries = Array.from(comboStats.values())
                .sort(
                    (a, b) =>
                        b.total_quantity - a.total_quantity ||
                        b.order_count - a.order_count ||
                        a.menu_item_id - b.menu_item_id
                )
                .slice(0, 5);

            const menuIds = topEntries.map((entry) => entry.menu_item_id);
            const menuRows =
                menuIds.length > 0
                    ? await dataSource.Menu_item.findAll({
                        where: { id: menuIds },
                        include: [
                            {
                                model: dataSource.Menu_image,
                                as: 'images',
                                separate: true,
                                order: [['is_primary', 'DESC'], ['id', 'ASC']],
                            },
                        ],
                    })
                    : [];
            const menuById = new Map(menuRows.map((m) => [Number(m.id), m.toJSON()]));

            const favoriteCombos = topEntries
                .map((entry) => {
                    const menu = menuById.get(entry.menu_item_id);
                    if (!menu) return null;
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
                    };
                })
                .filter(Boolean);

            const userJson = customer.toJSON();
            const addresses = Array.isArray(userJson.addresses) ? userJson.addresses : [];
            const ordersJson = orders.map((o) => o.toJSON());

            res.set('Cache-Control', 'no-store');
            return res.status(200).json({
                user: userJson,
                addresses,
                orders: ordersJson,
                favorite_combos: favoriteCombos,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    // Garante confirmação da senha atual, unicidade de CPF/telefone, hash de senha, revogação de refresh tokens e sincronia da tabela addresses
    async updateData(req, res, next) {
        try {
            if (
                req.body &&
                (req.body.password || req.body.cpf || req.body.phone /* || req.body.email */) &&
                req.authUser?.role !== 'admin'
            ) {
                if (!req.body.currentPassword) {
                    return next(
                        new RequisicaoIncorreta(
                            "A senha atual (currentPassword) é obrigatória para alterar CPF, telefone ou senha"
                        )
                    );
                }
                const targetCustomer = await dataSource.Customer.findByPk(Number(req.params.id));

                if (!targetCustomer) {
                    return next(new NotFound("Registro não encontrado"));
                }
                if (!targetCustomer.password) {
                    return next(new BaseError("Senha atual incorreta", 401));
                }
                const validCurrent = await ComparePassword(
                    req.body.currentPassword,
                    targetCustomer.password
                );
                if (!validCurrent) {
                    return next(new BaseError("Senha atual incorreta", 401));
                }
            }
            if (req.body) {
                delete req.body.currentPassword;
            }
            /* Comentado por hora: verificação de duplicidade de email
            if (req.body && req.body.email) {
                const existingCustomer = await this.entityService.getCustomerByEmail(req.body.email);
                if (existingCustomer && existingCustomer.id !== Number(req.params.id)) {
                    return next(new RequisicaoIncorreta("Email já cadastrado"));
                }
            }
            */
            if (req.body && req.body.cpf) {
                const existingCustomer = await this.entityService.getCustomerByCpf(req.body.cpf);
                if (existingCustomer && existingCustomer.id !== Number(req.params.id)) {
                    return next(new RequisicaoIncorreta("CPF já cadastrado"));
                }
            }
            if (req.body && req.body.phone) {
                const existingByPhone = await this.entityService.getCustomerByPhone(req.body.phone);
                if (existingByPhone && existingByPhone.id !== Number(req.params.id)) {
                    return next(new RequisicaoIncorreta("Telefone já cadastrado"));
                }
            }
            const passwordChanged = Boolean(req.body && req.body.password);
            const credentialChanged = Boolean(
                req.body && (req.body.password || req.body.cpf || req.body.phone)
            );
            if (passwordChanged) {
                req.body.password = await EncryptPassword(req.body.password);
            }

            if (req.body && req.body.address && typeof req.body.address === 'object') {
                const customerId = Number(req.params.id);
                const existingUser = await this.entityService.getRegistryById(customerId);
                if (!existingUser) {
                    return next(new NotFound("Registro não encontrado"));
                }

                const addressPayload = req.body.address;
                const primaryAddress = await addressServices.getPrimaryAddressByCustomerId(customerId);

                if (!primaryAddress) {
                    const requiredCols = ['CEP', 'estado', 'rua', 'numero_casa', 'bairro', 'cidade'];
                    const missing = requiredCols.filter((k) => !addressPayload[k]);
                    if (missing.length > 0) {
                        return next(
                            new RequisicaoIncorreta(
                                'Para cadastrar um novo endereço completo informe CEP, estado, rua, numero_casa, bairro e cidade'
                            )
                        );
                    }
                }

                const mergedAddress = {
                    CEP: addressPayload.CEP ?? primaryAddress?.CEP,
                    estado: addressPayload.estado ?? primaryAddress?.estado,
                    rua: addressPayload.rua ?? primaryAddress?.rua,
                    numero_casa: addressPayload.numero_casa ?? primaryAddress?.numero_casa,
                    bairro: addressPayload.bairro ?? primaryAddress?.bairro,
                    cidade: addressPayload.cidade ?? primaryAddress?.cidade,
                    referencia:
                        addressPayload.referencia !== undefined
                            ? addressPayload.referencia
                            : (primaryAddress?.referencia ?? null),
                };

                const summary = formatAddressSummary(mergedAddress);
                const updateCustomerPayload = { ...req.body, address: summary };

                await dataSource.sequelize.transaction(async (transaction) => {
                    if (primaryAddress) {
                        await addressServices.updateRegistry(addressPayload, primaryAddress.id, { transaction });
                    } else {
                        await addressServices.createRegistry(
                            { customer_id: customerId, ...mergedAddress },
                            { transaction }
                        );
                    }
                    await this.entityService.updateRegistry(updateCustomerPayload, customerId, { transaction });
                    if (credentialChanged) {
                        await refreshTokenServices.revokeAllForCustomer(customerId, { transaction });
                    }
                });

                return res.status(200).json({ msg: "Alterado com sucesso", update: true });
            }

            if (credentialChanged) {
                const customerId = Number(req.params.id);
                const existing = await this.entityService.getRegistryById(customerId);
                if (!existing) {
                    return next(new NotFound("Registro não encontrado"));
                }
                const updated = await dataSource.sequelize.transaction(async (transaction) => {
                    const ok = await this.entityService.updateRegistry(req.body, customerId, { transaction });
                    await refreshTokenServices.revokeAllForCustomer(customerId, { transaction });
                    return ok;
                });
                return res.status(200).json({ msg: "Alterado com sucesso", update: updated });
            }

            return super.updateData(req, res, next);
        } catch (erro) {
            next(erro);
        }
    }

    // Exige currentPassword na auto-exclusão por cliente não-admin, revoga refresh tokens e limpa cookies HttpOnly
    async deleteData(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            const targetId = Number(req.params.id);
            const targetCustomer = await dataSource.Customer.findByPk(targetId);
            if (!targetCustomer) {
                return next(new NotFound(`ID ${targetId} não encontrado`));
            }

            if (authUser.role !== 'admin') {
                if (!req.body || !req.body.currentPassword) {
                    return next(
                        new RequisicaoIncorreta(
                            'A senha atual (currentPassword) é obrigatória para excluir a conta'
                        )
                    );
                }
                if (!targetCustomer.password) {
                    return next(new BaseError('Senha atual incorreta', 401));
                }
                const validCurrent = await ComparePassword(
                    req.body.currentPassword,
                    targetCustomer.password
                );
                if (!validCurrent) {
                    return next(new BaseError('Senha atual incorreta', 401));
                }
            }

            await dataSource.sequelize.transaction(async (transaction) => {
                await refreshTokenServices.revokeAllForCustomer(targetId, { transaction });
                await dataSource.Customer.destroy({ where: { id: targetId }, transaction });
            });

            if (Number(authUser.id) === targetId) {
                clearAccessCookie(req, res);
                clearRefreshCookie(req, res);
            }

            return res.status(200).json({ msg: `ID ${targetId} deletado com sucesso` });
        } catch (erro) {
            return next(erro);
        }
    }

    // Busca rápida de clientes para o PDV administrativo (sem expor password, cpf ou dados de reset)
    async searchAdminCustomers(req, res, next) {
        try {
            res.set("Cache-Control", "no-store");
            const matches = await this.entityService.searchCustomersForAdmin(req.adminCustomerSearchQuery, {
                limit: 20,
            });
            return res.status(200).json(matches);
        } catch (erro) {
            return next(erro);
        }
    }

    async _dispatchOtpViaWhatsApp(phone, customerResolver, { genericOkMsg, actionLabel }) {
        const botUnavailableMsg =
            'Serviço de envio de código via WhatsApp indisponível no momento. Tente novamente em instantes.';

        if (isOtpOnCooldown(phone)) {
            throw new BaseError('Aguarde 60 segundos antes de solicitar um novo código.', 429);
        }

        const defaultWait = process.env.BOT_INTERNAL_URL ? undefined : 300;
        const botClient = this.botClient || createBotClient({ waitReadyMs: defaultWait });

        let health = null;
        try {
            if (typeof botClient.getHealth === 'function') {
                health = await botClient.getHealth();
            }
        } catch (_healthErr) {
            throw new BaseError(botUnavailableMsg, 503);
        }

        if (!health || health.botReady === false) {
            throw new BaseError(botUnavailableMsg, 503);
        }

        checkAndTouchOtpCooldown(phone);

        const rawCustomer = await this.entityService.getCustomerByPhone(phone);
        const customer = typeof customerResolver === 'function' ? customerResolver(rawCustomer) : rawCustomer;
        if (!customer) {
            return { sent: false, msg: genericOkMsg };
        }

        if (
            customer.reset_requested_at &&
            Date.now() - new Date(customer.reset_requested_at).getTime() < 60 * 1000
        ) {
            throw new BaseError('Aguarde 60 segundos antes de solicitar um novo código.', 429);
        }

        const otpCode = String(crypto.randomInt(100000, 1000000));
        const otpHash = crypto.createHash('sha256').update(otpCode).digest('hex');
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
        const requestedAt = new Date();

        await dataSource.Customer.update(
            {
                reset_code_hash: otpHash,
                reset_expires_at: expiresAt,
                reset_attempts: 0,
                reset_requested_at: requestedAt,
            },
            { where: { id: customer.id } }
        );

        const otpText = [
            '🍣 *Shimã Sushi — Código de Verificação*',
            '',
            `Seu código ${actionLabel} é: *${otpCode}*`,
            '',
            '⏱️ Este código expira em *10 minutos*.',
            'Se você não solicitou este código, ignore esta mensagem.',
        ].join('\n');

        try {
            await botClient.sendTextMessage(customer.phone, otpText);
        } catch (_sendErr) {
            await dataSource.Customer.update(
                {
                    reset_code_hash: null,
                    reset_expires_at: null,
                    reset_attempts: 0,
                },
                { where: { id: customer.id } }
            ).catch(() => {});
            throw new BaseError(botUnavailableMsg, 503);
        }

        return { sent: true, msg: genericOkMsg };
    }

    async _verifyOtpCodeInTransaction({ phone, code, customerFilter, onSuccess }) {
        const providedHashHex = crypto.createHash('sha256').update(String(code)).digest('hex');

        return dataSource.sequelize.transaction(async (transaction) => {
            const customer = await this.entityService.getCustomerByPhone(phone, {
                transaction,
                lock: transaction.LOCK.UPDATE,
            });

            if (
                !customer ||
                (typeof customerFilter === 'function' && !customerFilter(customer)) ||
                !customer.reset_code_hash ||
                !customer.reset_expires_at ||
                new Date(customer.reset_expires_at).getTime() <= Date.now() ||
                Number(customer.reset_attempts || 0) >= 5
            ) {
                return { ok: false };
            }

            const storedBuf = Buffer.from(String(customer.reset_code_hash), 'utf8');
            const providedBuf = Buffer.from(providedHashHex, 'utf8');
            const isMatch =
                storedBuf.length === providedBuf.length &&
                crypto.timingSafeEqual(storedBuf, providedBuf);

            if (!isMatch) {
                const nextAttempts = Number(customer.reset_attempts || 0) + 1;
                const invalidateFields =
                    nextAttempts >= 5
                        ? {
                              reset_code_hash: null,
                              reset_expires_at: null,
                              reset_attempts: nextAttempts,
                          }
                        : {
                              reset_attempts: nextAttempts,
                          };
                await customer.update(invalidateFields, { transaction });
                return { ok: false };
            }

            const data = await onSuccess(customer, transaction);
            return { ok: true, data };
        });
    }

    // Cria cliente soft (sem senha) imediatamente a partir do PDV administrativo
    async createSoftCustomer(req, res, next) {
        res.set("Cache-Control", "no-store");
        const { name, phone, cpf } = req.body;
        let { address } = req.body;

        try {
            if (
                address &&
                address.CEP &&
                (!address.rua || !address.bairro || !address.cidade || !address.estado)
            ) {
                const viaCepData = await lookupCep(address.CEP);
                address = {
                    ...address,
                    CEP: viaCepData.CEP || address.CEP,
                    estado: address.estado || viaCepData.estado,
                    rua: address.rua || viaCepData.rua,
                    bairro: address.bairro || viaCepData.bairro,
                    cidade: address.cidade || viaCepData.cidade,
                };
                if (!address.rua || !address.bairro || !address.cidade || !address.estado) {
                    throw new RequisicaoIncorreta(
                        'CEP sem logradouro ou bairro completo; preencha rua, bairro, cidade e estado'
                    );
                }
            }

            const addressSummary = address ? formatAddressSummary(address) : null;

            const result = await dataSource.sequelize.transaction(async (transaction) => {
                if (phone) {
                    const existingPhone = await this.entityService.getCustomerByPhone(phone, {
                        transaction,
                        lock: transaction.LOCK.UPDATE,
                    });
                    if (existingPhone) {
                        throw new RequisicaoIncorreta('Telefone já cadastrado');
                    }
                }

                if (cpf) {
                    const existingCpf = await this.entityService.getCustomerByCpf(cpf, {
                        transaction,
                        lock: transaction.LOCK.UPDATE,
                    });
                    if (existingCpf) {
                        throw new RequisicaoIncorreta('CPF já cadastrado');
                    }
                }

                const createdCustomer = await this.entityService.createRegistry(
                    {
                        name,
                        phone: phone || null,
                        cpf: cpf || null,
                        password: null,
                        role: 'user',
                        address: addressSummary,
                    },
                    { transaction }
                );

                const addresses = [];
                if (address) {
                    const createdAddr = await addressServices.createRegistry(
                        {
                            customer_id: createdCustomer.id,
                            name: address.name || 'Principal',
                            CEP: address.CEP,
                            estado: address.estado,
                            rua: address.rua,
                            numero_casa: address.numero_casa,
                            bairro: address.bairro,
                            cidade: address.cidade,
                            referencia: address.referencia ?? null,
                        },
                        { transaction }
                    );
                    addresses.push(createdAddr.toJSON());
                }

                return {
                    customer: stripSensitiveCustomerFields(createdCustomer.toJSON()),
                    addresses,
                };
            });

            return res.status(201).json({
                msg: 'Cliente cadastrado com sucesso no PDV.',
                ...result,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    // Verifica se um telefone pertence a um cadastro soft (password === null) sem expor dados pessoais
    async checkSoftAccount(req, res, next) {
        res.set("Cache-Control", "no-store");
        try {
            const customer = await this.entityService.getCustomerByPhone(req.body.phone);
            const hasSoftAccount = Boolean(
                customer && (customer.password === null || customer.password === undefined)
            );
            return res.status(200).json({ hasSoftAccount });
        } catch (erro) {
            return next(erro);
        }
    }

    // Envia código OTP no WhatsApp apenas para contas soft confirmarem posse antes do pré-preenchimento no cadastro
    async requestSoftAccountOtp(req, res, next) {
        res.set("Cache-Control", "no-store");
        try {
            const result = await this._dispatchOtpViaWhatsApp(
                req.body.phone,
                (c) => (c && (c.password === null || c.password === undefined) ? c : null),
                {
                    genericOkMsg:
                        'Se existir um cadastro rápido para este número, você receberá um código no WhatsApp.',
                    actionLabel: 'para carregar seus dados e ativar sua conta',
                }
            );
            return res.status(200).json({ msg: result.msg });
        } catch (erro) {
            return next(erro);
        }
    }

    // Valida código OTP e devolve somente nome, telefone e endereço salvo no PDV para pré-preencher o cadastro
    async verifySoftAccountOtp(req, res, next) {
        res.set("Cache-Control", "no-store");
        const { phone, code } = req.body;
        const invalidOtpMsg = 'Código inválido ou expirado. Solicite um novo código.';

        try {
            const outcome = await this._verifyOtpCodeInTransaction({
                phone,
                code,
                customerFilter: (c) => c.password === null || c.password === undefined,
                onSuccess: async (customer, transaction) => {
                    await customer.update(
                        {
                            reset_code_hash: null,
                            reset_expires_at: null,
                            reset_attempts: 0,
                            reset_requested_at: null,
                        },
                        { transaction }
                    );

                    const latestAddr = await dataSource.Address.findOne({
                        where: { customer_id: customer.id },
                        order: [['id', 'DESC']],
                        transaction,
                    });

                    return {
                        name: customer.name,
                        phone: customer.phone,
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
                    };
                },
            });

            if (!outcome.ok) {
                return next(new RequisicaoIncorreta(invalidOtpMsg));
            }

            return res.status(200).json({
                msg: 'Código confirmado.',
                prefill: outcome.data,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    // Gera e envia código OTP de 6 dígitos no WhatsApp para recuperação de senha ou ativação de conta silenciosa
    async forgotPassword(req, res, next) {
        res.set("Cache-Control", "no-store");
        try {
            const result = await this._dispatchOtpViaWhatsApp(
                req.body.phone,
                (c) => c,
                {
                    genericOkMsg: 'Se o número estiver cadastrado, você receberá um código no WhatsApp.',
                    actionLabel: 'para redefinir a senha ou ativar sua conta',
                }
            );
            return res.status(200).json({ msg: result.msg });
        } catch (erro) {
            return next(erro);
        }
    }

    // Valida o código OTP (máx. 5 tentativas / 10 min), define nova senha com hash único e revoga todos os refresh tokens
    async resetPassword(req, res, next) {
        res.set("Cache-Control", "no-store");
        const { phone, code, newPassword } = req.body;
        const invalidOtpMsg = 'Código inválido ou expirado. Solicite um novo código.';

        try {
            const hashedPassword = await EncryptPassword(newPassword);

            const outcome = await this._verifyOtpCodeInTransaction({
                phone,
                code,
                onSuccess: async (customer, transaction) => {
                    await customer.update(
                        {
                            password: hashedPassword,
                            reset_code_hash: null,
                            reset_expires_at: null,
                            reset_attempts: 0,
                            reset_requested_at: null,
                        },
                        { transaction }
                    );
                    await refreshTokenServices.revokeAllForCustomer(customer.id, { transaction });
                    return true;
                },
            });

            if (!outcome.ok) {
                return next(new RequisicaoIncorreta(invalidOtpMsg));
            }

            return res.status(200).json({
                msg: 'Senha redefinida com sucesso! Faça login com sua nova senha.',
            });
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = CustomerController;
