const Controller = require('./Controller.js');
const CustomerServices = require("../services/CustomerServices.js");
const AddressServices = require("../services/AddressServices.js");
const OrderServices = require("../services/OrderServices.js");
const RefreshTokenServices = require("../services/RefreshTokenServices.js");
const { EncryptPassword, ComparePassword } = require("../cfg/bcryptHash.js");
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

class CustomerController extends Controller {
    constructor() {
        super(customerServices);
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

    // Registra um novo cliente criptografando a senha com bcrypt, validando duplicidade de CPF e salvando endereço na tabela addresses
    async registerCustomer(req, res, next) {
        const { name, password, repeatPassword, /* email, */ cpf, address, phone } = req.body;

        if (!name || !password || !repeatPassword || /* !email || */ !cpf || !address || !phone) {
            return next(new RequisicaoIncorreta("Todos os campos obrigatórios (name, password, repeatPassword, cpf, address, phone) devem ser informados"));
        }
        if (password !== repeatPassword) {
            return next(new RequisicaoIncorreta('As senhas não coincidem'));
        }
        try {
            /* Comentado por hora: verificação de email substituída por CPF
            const existingByEmail = await this.entityService.getCustomerByEmail(email);
            if (existingByEmail) {
                return next(new RequisicaoIncorreta("Email já cadastrado"));
            }
            */
            const existingCustomer = await this.entityService.getCustomerByCpf(cpf);
            if (existingCustomer) {
                return next(new RequisicaoIncorreta("CPF já cadastrado"));
            }

            const existingByPhone = await this.entityService.getCustomerByPhone(phone);
            if (existingByPhone) {
                return next(new RequisicaoIncorreta("Telefone já cadastrado"));
            }

            const hashedPassword = await EncryptPassword(password);
            const addressSummary = typeof address === 'string' ? address : formatAddressSummary(address);

            const { newCustomer, createdAddress } = await dataSource.sequelize.transaction(async (transaction) => {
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

                return { newCustomer: createdCustomer, createdAddress: addrRecord };
            });

            const { password: _, ...userWithoutPassword } = newCustomer.toJSON();
            if (createdAddress) {
                userWithoutPassword.addresses = [createdAddress.toJSON()];
            }
            return res.status(201).json({
                msg: "Usuário criado com sucesso",
                user: userWithoutPassword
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
}

module.exports = CustomerController;
