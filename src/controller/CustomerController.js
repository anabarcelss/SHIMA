const Controller = require('./Controller.js');
const CustomerServices = require("../services/CustomerServices.js");
const AddressServices = require("../services/AddressServices.js");
const { EncryptPassword, ComparePassword } = require("../cfg/bcryptHash.js");
const { generateToken } = require("../middlewares/jwToken.js");
const { formatAddressSummary } = require("../middlewares/inputValidator.js");
const BaseError = require("../errors/BaseError.js");
const NotFound = require("../errors/NotFound.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");
const dataSource = require("../models");

const customerServices = new CustomerServices();
const addressServices = new AddressServices();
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

    // Autentica o cliente comparando CPF e senha com bcrypt e retornando o token JWT (email comentado por hora)
    async customerLogin(req, res, next) {
        const { /* email, */ cpf, password } = req.body || {};

        if (!cpf || !password) {
            return next(new RequisicaoIncorreta("CPF e senha são obrigatórios"));
        }

        try {
            const customer = await this.entityService.getCustomerByCpf(cpf);
            if (!customer || !customer.password) {
                // Executa comparação dummy para equalizar tempo de resposta e evitar enumeração de contas
                await ComparePassword(password, await getDummyHash());
                return next(new BaseError("CPF ou senha inválidos", 401));
            }

            const isMatchPassword = await ComparePassword(password, customer.password);
            if (!isMatchPassword) {
                return next(new BaseError("CPF ou senha inválidos", 401));
            }

            const token = await generateToken({
                id: customer.id,
                // email: customer.email,
                cpf: customer.cpf,
                role: customer.role,
            });
            res.set("authorization", token);
            return res.status(200).json({ msg: "Tudo correto, Logando", token });
        } catch (erro) {
            next(erro);
        }
    }

    // Garante confirmação da senha atual, unicidade de CPF, hash de senha e sincronia da tabela addresses ao atualizar cliente
    async updateData(req, res, next) {
        try {
            if (req.body && (req.body.password || req.body.cpf /* || req.body.email */) && req.authUser?.role !== 'admin') {
                if (!req.body.currentPassword) {
                    return next(
                        new RequisicaoIncorreta(
                            "A senha atual (currentPassword) é obrigatória para alterar CPF ou senha"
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
            if (req.body && req.body.password) {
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
                });

                return res.status(200).json({ msg: "Alterado com sucesso", update: true });
            }

            return super.updateData(req, res, next);
        } catch (erro) {
            next(erro);
        }
    }
}

module.exports = CustomerController;
