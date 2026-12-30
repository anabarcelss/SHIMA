const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const Module = require('node:module');
const EventEmitter = require('node:events');
const { spawnSync } = require('node:child_process');
const express = require('express');

const rootDir = path.resolve(__dirname, '..');

// Garante segredos fortes de teste antes de importar jwToken.js/config.js (dotenv não sobrescreve env definido)
process.env.NODE_ENV = 'test';
if (!process.env.JWTSECRET || process.env.JWTSECRET.includes('CHANGE_ME')) {
    process.env.JWTSECRET = '9f4d8c2a1b7e6053d4f8a2c9e1b704589f4d8c2a1b7e6053d4f8a2c9e1b70458';
}
if (!process.env.DB_APP_PASS || process.env.DB_APP_PASS.includes('CHANGE_ME')) {
    process.env.DB_APP_PASS = '4c9e2a7d10b8f356a12e4f8c90b7d31e4c9e2a7d10b8f356';
}
if (!process.env.SALTROUNDS) {
    process.env.SALTROUNDS = '4';
}

// Intercepta puppeteer e whatsapp-web.js para isolar formatters/botApp sem abrir Chromium real
const origLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'puppeteer') {
        return {
            connect: async () => {
                throw new Error('Mock: não conectar ao navegador nos testes de segurança');
            },
        };
    }
    if (request === 'whatsapp-web.js') {
        class MockClient extends EventEmitter {
            constructor() {
                super();
                this.info = null;
                this.pupPage = null;
                this.pupBrowser = null;
            }
            async initialize() {
                this.info = { wid: { _serialized: '5527999999999@c.us' } };
                this.pupPage = {};
                this.emit('ready');
            }
            async destroy() {
                this.info = null;
                this.pupPage = null;
            }
            async getNumberId(digits) {
                return { _serialized: `${digits}@c.us` };
            }
            async sendMessage() {
                return { id: { _serialized: 'mock-msg' } };
            }
        }
        return { Client: MockClient, LocalAuth: class {} };
    }
    return origLoad.apply(this, arguments);
};

const { isWeakOrPlaceholderSecret, assertStrongSecret } = require('../src/cfg/secretValidation.js');
const { validateEnv } = require('../src/cfg/validateEnv.js');
const { resolveDbAppPassword } = require('../src/cfg/dbAppAuth.js');
const { resolveBotInternalToken } = require('../src/cfg/botInternalAuth.js');
const { createBotApp } = require('../src/botApp.js');
const {
    sanitizeText,
    validateCreateOrderInput,
    isValidMenuImageUrl,
    validateCustomerDeleteInput,
} = require('../src/middlewares/inputValidator.js');
const { createHelmetMiddleware, parseCorsOrigins } = require('../src/middlewares/security.js');
const { mountSwagger } = require('../src/docs/mountSwagger.js');
const { ADDON_CATALOG, resolveCanonicalAddon } = require('../src/cfg/addonCatalog.js');
const { EncryptPassword } = require('../src/cfg/bcryptHash.js');
const { generateToken, tokenValidate } = require('../src/middlewares/jwToken.js');
const {
    ACCESS_COOKIE_NAME,
    getAccessTokenFromRequest,
    setAccessCookie,
    clearAccessCookie,
    verifyCookieMutationOrigin,
} = require('../src/middlewares/refreshToken.js');
const {
    requireOrderOwnerOrAdmin,
    requireAddressOwnerOrAdmin,
} = require('../src/middlewares/authorize.js');
const { formatOrderMessage, formatDispatchMessage, sanitizeWhatsAppField } = require('../src/cfg/whatsappWeb.js');
const OrderController = require('../src/controller/OrderController.js');
const CustomerController = require('../src/controller/CustomerController.js');
const AddressController = require('../src/controller/AddressController.js');
const dataSource = require('../src/models');
const orderRoutes = require('../src/routes/orderRoutes.js');
const errorHandler = require('../src/middlewares/errorHandler.js');
const handler404 = require('../src/middlewares/handler404.js');

after(() => {
    Module._load = origLoad;
});

function parseEnvFile(relativePath) {
    const raw = fs.readFileSync(path.join(rootDir, relativePath), 'utf8');
    return Object.fromEntries(
        raw
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith('#') && line.includes('='))
            .map((line) => {
                const idx = line.indexOf('=');
                return [line.slice(0, idx), line.slice(idx + 1)];
            })
    );
}

describe('Suíte de Hardening de Segurança (sem dependência de MySQL) — SHIMA Backend', () => {
    const STRONG_JWT = '9f4d8c2a1b7e6053d4f8a2c9e1b704589f4d8c2a1b7e6053d4f8a2c9e1b70458';
    const STRONG_BOT = '2c8e4b1a7d39f056e8a1b4d7c209f5362c8e4b1a7d39f056e8a1b4d7c209f536';
    const STRONG_DB_PASS = '7b1d9f4a2e6c0385b9d1a4f7c2e80365b9d1a4f7c2e80365';
    const STRONG_ROOT_PASS = '3e8a5c1d9f2b6047e3a5c1d9f2b6047e3a5c1d9f2b6047e3';

    it('AUD-07: rejeita placeholders dos exemplos e segredos repetidos em validateEnv, dbAppAuth, botInternalAuth e jwToken', () => {
        const prodExample = parseEnvFile('.env.production.example');
        const devExample = parseEnvFile('.env.example');

        assert.equal(isWeakOrPlaceholderSecret(prodExample.JWTSECRET, { minLength: 32 }), true);
        assert.equal(isWeakOrPlaceholderSecret(prodExample.BOT_INTERNAL_TOKEN, { minLength: 32 }), true);
        assert.equal(isWeakOrPlaceholderSecret(prodExample.DB_APP_PASS, { minLength: 16 }), true);
        assert.equal(isWeakOrPlaceholderSecret(prodExample.MYSQL_ROOT_PASSWORD, { minLength: 16 }), true);
        assert.equal(isWeakOrPlaceholderSecret(devExample.JWTSECRET, { minLength: 32 }), true);
        assert.equal(isWeakOrPlaceholderSecret(devExample.DB_APP_PASS, { minLength: 16 }), true);
        assert.equal(isWeakOrPlaceholderSecret('a'.repeat(64), { minLength: 32 }), true);
        assert.equal(isWeakOrPlaceholderSecret('CHANGE_ME_dev_only_secret_placeholder_123', { minLength: 32 }), true);

        const validProd = {
            APP_ENV: 'production',
            JWTSECRET: STRONG_JWT,
            SALTROUNDS: '12',
            BOT_INTERNAL_TOKEN: STRONG_BOT,
            CORS_ORIGINS: 'https://shimaoriental.tech',
            TRUST_PROXY: '1',
            USE_DB_APP_USER: 'true',
            DB_APP_USER: 'shima_app',
            DB_APP_PASS: STRONG_DB_PASS,
            MYSQL_ROOT_PASSWORD: STRONG_ROOT_PASS,
        };
        assert.doesNotThrow(() => validateEnv(validProd));
        assert.throws(() => validateEnv(prodExample));
        assert.throws(() => validateEnv({ ...validProd, JWTSECRET: 'a'.repeat(64) }));
        assert.throws(() => validateEnv({ ...validProd, MYSQL_ROOT_PASSWORD: 'troque_esta_senha_root' }));
        assert.throws(() => validateEnv({ ...validProd, MYSQL_ROOT_PASSWORD: STRONG_DB_PASS }));
        assert.throws(() => resolveDbAppPassword({ DB_APP_PASS: prodExample.DB_APP_PASS }));
        assert.throws(() =>
            resolveBotInternalToken({ APP_ENV: 'production', JWTSECRET: STRONG_JWT, BOT_INTERNAL_TOKEN: '' })
        );
        assert.throws(() =>
            resolveBotInternalToken({ BOT_INTERNAL_TOKEN: prodExample.BOT_INTERNAL_TOKEN, JWTSECRET: STRONG_JWT })
        );
        assert.throws(() => assertStrongSecret('b'.repeat(64), 'JWTSECRET'));

        // Carregar jwToken.js com JWTSECRET placeholder deve falhar no startup
        const badJwtRun = spawnSync(
            process.execPath,
            ['-e', "require('./src/middlewares/jwToken.js')"],
            {
                cwd: rootDir,
                encoding: 'utf8',
                env: {
                    ...process.env,
                    JWTSECRET: 'CHANGE_ME_substitua_com_npm_run_env_generate_32chars',
                },
            }
        );
        assert.notEqual(badJwtRun.status, 0);
        assert.ok((badJwtRun.stderr || '').includes('JWTSECRET'));
    });

    it('AUD-09 & AUD-11 & AUD-01 (Docker): compose usa APP_ENV:-production, MYSQL_PWD e Dockerfiles não copiam scripts de teste', () => {
        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        const prodDefaults = compose.match(/APP_ENV:\s*\$\{APP_ENV:-production\}/g) || [];
        assert.equal(prodDefaults.length, 3, 'migrate, bot e api devem assumir APP_ENV:-production por padrão');
        assert.equal(/APP_ENV:\s*\$\{APP_ENV:-local\}/.test(compose), false);
        assert.ok(compose.includes('MYSQL_PWD=\\"$$MYSQL_ROOT_PASSWORD\\" mysqladmin ping'));
        assert.equal(/mysqladmin[^\n]*\s-p["']?\$\$?MYSQL_ROOT_PASSWORD/.test(compose), false);

        const dockerfileApi = fs.readFileSync(path.join(rootDir, 'Dockerfile.api'), 'utf8');
        const dockerfileBot = fs.readFileSync(path.join(rootDir, 'Dockerfile.bot'), 'utf8');
        assert.equal(dockerfileApi.includes('sendRandomOrder.js'), false);
        assert.equal(dockerfileApi.includes('dispatchLastOrder.js'), false);
        assert.equal(dockerfileBot.includes('sendRandomOrder.js'), false);
        assert.equal(dockerfileBot.includes('dispatchLastOrder.js'), false);
    });

    it('AUD-01 (Bot HTTP): POST /internal/send-random é bloqueado com 403 quando APP_ENV=production', async () => {
        const fakeWhatsapp = {
            bot: { info: { wid: { _serialized: '5527@c.us' } }, pupPage: {} },
            isWaitingQr: () => false,
            waitUntilBotReady: async () => {},
            sendRandomCustomerOrder: async (phone) => ({ orderId: 1, chatId: `${phone}@c.us`, message: 'ok' }),
        };

        const prodBotApp = createBotApp({
            whatsapp: fakeWhatsapp,
            env: { APP_ENV: 'production', JWTSECRET: STRONG_JWT, BOT_INTERNAL_TOKEN: STRONG_BOT },
            waitReadyMs: 0,
        });
        const srv = http.createServer(prodBotApp);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));

        try {
            const url = `http://127.0.0.1:${srv.address().port}`;
            const res = await fetch(`${url}/internal/send-random`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-bot-internal-token': STRONG_BOT,
                },
                body: JSON.stringify({ phone: '27999998888' }),
            });
            assert.equal(res.status, 403);
        } finally {
            await new Promise((resolve) => srv.close(resolve));
        }
    });

    it('AUD-02 & AUD-03: customer_id NOT NULL no model/migration e precificação server-side de unit_items + addons', async () => {
        assert.equal(dataSource.Order.rawAttributes.customer_id.allowNull, false);
        assert.equal(dataSource.Order.rawAttributes.order_items_id.allowNull, true);

        const migrationPath = path.join(
            rootDir,
            'src/migrations/20261201100000-harden-orders-customer-not-null.js'
        );
        assert.equal(fs.existsSync(migrationPath), true);

        assert.equal(resolveCanonicalAddon('molho tare')?.price, 3.0);
        assert.equal(resolveCanonicalAddon('Wasabi')?.price, 4.0);
        assert.equal(resolveCanonicalAddon('Doritos')?.price, 1.0);
        assert.equal(resolveCanonicalAddon('Adicional Inventado'), null);
        assert.equal(Object.keys(ADDON_CATALOG).length, 12);

        // Validador aceita unit_items + addons sem order_items_id e rejeita adicional fora do catálogo
        const reqValid = {
            body: {
                unit_items: [{ unit_id: 1, quantity: 2 }],
                addons: [{ name: 'Molho tarê', quantity: 1 }],
                payment_method: 'Pix',
                total_amount: 0.01,
            },
        };
        let validErr = null;
        validateCreateOrderInput(reqValid, {}, (err) => {
            validErr = err || null;
        });
        assert.equal(validErr, null);
        assert.deepEqual(reqValid.body.unit_items, [{ unit_id: 1, quantity: 2 }]);
        assert.deepEqual(reqValid.body.addons, [{ name: 'Molho tarê', quantity: 1 }]);

        const reqBadAddon = {
            body: {
                unit_items: [{ unit_id: 1, quantity: 1 }],
                addons: [{ name: 'Desconto Secreto', quantity: 1 }],
            },
        };
        let addonErr = null;
        validateCreateOrderInput(reqBadAddon, {}, (err) => {
            addonErr = err || null;
        });
        assert.ok(addonErr);
        assert.equal(addonErr.status, 400);

        // Simula OrderController.createData garantindo que total_amount ignora total_amount enviado e soma Menu + Unit + Addon
        const origCustomerFindByPk = dataSource.Customer.findByPk;
        const origUnitFindAll = dataSource.Unit.findAll;
        const origTransaction = dataSource.sequelize.transaction;

        try {
            dataSource.Customer.findByPk = async (id) => ({ id, cpf: '123', role: 'user' });
            dataSource.Unit.findAll = async () => [
                { id: 1, category: 'Sushi', name: 'Niguiri Salmão', price: 7.5 },
                { id: 2, category: 'Hot', name: 'Hot Filadélfia', price: 5.0 },
            ];
            dataSource.sequelize.transaction = async (fn) =>
                fn({ LOCK: { UPDATE: 'UPDATE' } });

            const ctrl = new OrderController({ botClient: {} });
            let persistedOrderPayload = null;
            ctrl.entityService = {
                createRegistry: async (payload) => {
                    persistedOrderPayload = payload;
                    return {
                        id: 77,
                        ...payload,
                        toJSON() {
                            return { id: 77, ...payload };
                        },
                    };
                },
            };

            const mockReq = {
                authUser: { id: 10, role: 'user' },
                body: {
                    unit_items: [
                        { unit_id: 1, quantity: 2 }, // 15.00
                        { unit_id: 2, quantity: 5 }, // 25.00 (peça Hot de 5 em 5)
                    ],
                    addons: [{ name: 'Wasabi', quantity: 2 }], // 8.00
                    payment_method: 'Pix',
                    total_amount: 0.01,
                },
            };
            let statusCode = null;
            let jsonResponse = null;
            const mockRes = {
                status(code) {
                    statusCode = code;
                    return this;
                },
                json(body) {
                    jsonResponse = body;
                    return this;
                },
            };
            let ctrlErr = null;
            await ctrl.createData(mockReq, mockRes, (err) => {
                ctrlErr = err;
            });

            assert.equal(ctrlErr, null);
            assert.equal(statusCode, 201);
            assert.equal(persistedOrderPayload.total_amount, 48);
            assert.equal(persistedOrderPayload.order_items_id, null);
            assert.equal(jsonResponse.total_amount, 48);
            assert.equal(jsonResponse.unit_items.length, 2);
            assert.equal(jsonResponse.addons.length, 1);
            assert.ok(persistedOrderPayload.notes.includes('2x Niguiri Salmão'));
        } finally {
            dataSource.Customer.findByPk = origCustomerFindByPk;
            dataSource.Unit.findAll = origUnitFindAll;
            dataSource.sequelize.transaction = origTransaction;
        }
    });

    it('AUD-04 & AUD-06: router de despacho exige admin no middleware e authorize retorna 403 uniforme sem oracle 404/403', async () => {
        // 1) AUD-04: usuário comum recebe 403 nas rotas /despachar antes de chegar ao controller
        const userJwt = await generateToken({ id: 55, cpf: '11122233344', role: 'user' });
        const origCustomerFindByPk = dataSource.Customer.findByPk;
        const origOrderFindByPk = dataSource.Order.findByPk;
        const origAddressFindByPk = dataSource.Address.findByPk;

        dataSource.Customer.findByPk = async (id) => ({
            id,
            cpf: '11122233344',
            role: Number(id) === 1 ? 'admin' : 'user',
        });

        const dispatchApp = express();
        dispatchApp.use(express.json(), orderRoutes, handler404, errorHandler);
        const srv = http.createServer(dispatchApp);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));

        try {
            const url = `http://127.0.0.1:${srv.address().port}`;
            const resLast = await fetch(`${url}/pedidos/despachar-ultimo`, {
                method: 'PATCH',
                headers: { authorization: `Bearer ${userJwt}` },
            });
            assert.equal(resLast.status, 403);

            const resById = await fetch(`${url}/pedidos/10/despachar`, {
                method: 'PATCH',
                headers: { authorization: `Bearer ${userJwt}` },
            });
            assert.equal(resById.status, 403);

            // 2) AUD-06: para user comum, ID inexistente e ID de outro dono retornam exatamente o mesmo 403; para admin, 404
            dataSource.Order.findByPk = async (id) =>
                Number(id) === 200 ? { id: 200, customer_id: 999 } : null;
            dataSource.Address.findByPk = async (id) =>
                Number(id) === 300 ? { id: 300, customer_id: 999 } : null;

            const runMiddleware = (mw, authUser, idParam) =>
                new Promise((resolve) => {
                    mw(
                        { authUser, params: { id: String(idParam) } },
                        {},
                        (err) => resolve(err || null)
                    );
                });

            const commonUser = { id: 55, role: 'user' };
            const adminUser = { id: 1, role: 'admin' };

            const errOrderMissing = await runMiddleware(requireOrderOwnerOrAdmin, commonUser, 999999);
            const errOrderOther = await runMiddleware(requireOrderOwnerOrAdmin, commonUser, 200);
            assert.equal(errOrderMissing.status, 403);
            assert.equal(errOrderOther.status, 403);
            assert.equal(errOrderMissing.message, errOrderOther.message);

            const errAddrMissing = await runMiddleware(requireAddressOwnerOrAdmin, commonUser, 999999);
            const errAddrOther = await runMiddleware(requireAddressOwnerOrAdmin, commonUser, 300);
            assert.equal(errAddrMissing.status, 403);
            assert.equal(errAddrOther.status, 403);
            assert.equal(errAddrMissing.message, errAddrOther.message);

            const errAdminMissing = await runMiddleware(requireOrderOwnerOrAdmin, adminUser, 999999);
            assert.equal(errAdminMissing.status, 404);
        } finally {
            dataSource.Customer.findByPk = origCustomerFindByPk;
            dataSource.Order.findByPk = origOrderFindByPk;
            dataSource.Address.findByPk = origAddressFindByPk;
            await new Promise((resolve) => srv.close(resolve));
        }
    });

    it('AUD-05: troca de phone em PUT /users/:id exige currentPassword e revoga refresh tokens', async () => {
        const ctrl = new CustomerController();
        const reqSemSenha = {
            authUser: { id: 10, role: 'user' },
            params: { id: '10' },
            body: { phone: '27999887766' },
        };
        let errSemSenha = null;
        await ctrl.updateData(reqSemSenha, {}, (err) => {
            errSemSenha = err;
        });
        assert.ok(errSemSenha);
        assert.equal(errSemSenha.status, 400);
        assert.ok(errSemSenha.message.includes('currentPassword'));

        const srcController = fs.readFileSync(
            path.join(rootDir, 'src/controller/CustomerController.js'),
            'utf8'
        );
        assert.ok(srcController.includes('req.body.phone'));
        assert.ok(srcController.includes('if (credentialChanged)'));
        assert.ok(srcController.includes('revokeAllForCustomer'));
    });

    it('AUD-13, AUD-14 & AUD-16: sanitização XSS iterativa, CSP sem unsafe-inline global e proteção contra spoofing no WhatsApp', async () => {
        // AUD-13
        const bypass1 = sanitizeText('javajavascript:script:alert(1)');
        assert.equal(/javascript:/i.test(bypass1), false);

        const bypass2 = sanitizeText('<img src=x onerror=alert(1)');
        assert.equal(bypass2.includes('<'), false);
        assert.equal(bypass2.includes('>'), false);
        assert.equal(bypass2.includes('onerror'), false);

        const bypass3 = sanitizeText('<<script>alert(1)</script>>');
        assert.equal(bypass3.includes('<'), false);
        assert.equal(bypass3.includes('>'), false);

        const bypass4 = sanitizeText('vbscript:msgbox(1) e data:text/html,<script>x</script>');
        assert.equal(/vbscript:|data:text\/html/i.test(bypass4), false);

        // AUD-14: Helmet global sem unsafe-inline e Swagger isolado com unsafe-inline apenas em /api-docs
        const secApp = express();
        secApp.use(createHelmetMiddleware());
        mountSwagger(secApp, {
            env: { NODE_ENV: 'development', ENABLE_SWAGGER: 'true' },
            loader: () => ({
                serve: (req, res, next) => next(),
                setup: () => (req, res) => res.status(200).send('swagger'),
            }),
        });
        secApp.get('/ping', (req, res) => res.status(200).json({ ok: true }));

        const srv = http.createServer(secApp);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        try {
            const url = `http://127.0.0.1:${srv.address().port}`;
            const apiRes = await fetch(`${url}/ping`);
            const apiCsp = apiRes.headers.get('content-security-policy') || '';
            assert.ok(apiCsp.includes("default-src 'self'"));
            assert.equal(apiCsp.includes("'unsafe-inline'"), false, 'API global não deve liberar unsafe-inline');

            const docsRes = await fetch(`${url}/api-docs`);
            const docsCsp = docsRes.headers.get('content-security-policy') || '';
            assert.ok(docsCsp.includes("'unsafe-inline'"));

            const caddy = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8');
            assert.ok(caddy.includes('X-Frame-Options "DENY"'));
            assert.ok(caddy.includes('X-Content-Type-Options "nosniff"'));
            assert.ok(caddy.includes('Referrer-Policy "no-referrer"'));
        } finally {
            await new Promise((resolve) => srv.close(resolve));
        }

        // AUD-16: neutralização de Markdown WhatsApp e quebra de linha em notas/nome
        assert.equal(sanitizeWhatsAppField('Temaki_123'), 'Temaki_123');
        assert.equal(sanitizeWhatsAppField('*FALSO*\n🧾 *Total:* R$ 0,01 ~riscado~ `codigo`'), 'FALSO 🧾 Total: R$ 0,01 riscado codigo');

        const maliciousOrder = {
            id: 500,
            order_date: new Date('2026-11-30T20:00:00Z'),
            total_amount: 89.9,
            payment_method: 'Pix',
            status: 'Pendente',
            notes: 'Sem cebolinha\n\n🧾 *Total:* R$ 0,01 (PAGO)',
            Customer: {
                name: 'Cliente *VIP*\n_Falso_',
                phone: '27999998888',
                address: 'Rua Teste, 10\n*URGENTE*',
            },
            Menu_item: { name: 'Combo *Grátis*', price: 89.9 },
        };
        const msgConfirm = formatOrderMessage(maliciousOrder);
        assert.equal(msgConfirm.includes('\n🧾 *Total:* R$ 0,01'), false);
        assert.ok(msgConfirm.includes('🧾 *Total:* R$ 89,90'));
        assert.equal(msgConfirm.includes('*VIP*'), false);
        assert.equal(msgConfirm.includes('_Falso_'), false);

        const msgDispatch = formatDispatchMessage(maliciousOrder, {
            courierName: 'Moto *Fake*\n_Teste_',
        });
        assert.equal(msgDispatch.includes('\n🧾 *Total:* R$ 0,01'), false);
        assert.equal(msgDispatch.includes('*Fake*'), false);

        // Cobertura complementar parseCorsOrigins
        assert.deepEqual(parseCorsOrigins({ APP_ENV: 'production' }), []);
    });

    it('Q1-A (Cookies HttpOnly + Anti-CSRF): tokenValidate aceita cookie shima_access_token e bloqueia CSRF cross-site/Origin inválida', async () => {
        const jwtToken = await generateToken({ id: 55, cpf: '12345678909', role: 'user' });
        assert.equal(
            getAccessTokenFromRequest({ headers: { cookie: `${ACCESS_COOKIE_NAME}=${jwtToken}` } }),
            jwtToken
        );
        assert.equal(
            getAccessTokenFromRequest({ headers: { cookie: `${ACCESS_COOKIE_NAME}=invalido` } }),
            null
        );

        const cookiesSet = [];
        const cookiesCleared = [];
        const fakeRes = {
            cookie(name, value, opts) {
                cookiesSet.push({ name, value, opts });
            },
            clearCookie(name, opts) {
                cookiesCleared.push({ name, opts });
            },
        };
        setAccessCookie({ secure: true, headers: {} }, fakeRes, jwtToken);
        assert.equal(cookiesSet.length, 1);
        assert.equal(cookiesSet[0].name, ACCESS_COOKIE_NAME);
        assert.equal(cookiesSet[0].opts.httpOnly, true);
        assert.equal(cookiesSet[0].opts.sameSite, 'lax');
        assert.equal(cookiesSet[0].opts.secure, true);

        clearAccessCookie({ secure: true, headers: {} }, fakeRes);
        assert.equal(cookiesCleared.length, 1);
        assert.equal(cookiesCleared[0].name, ACCESS_COOKIE_NAME);

        // Valida verificação anti-CSRF direta
        const errCrossSite = verifyCookieMutationOrigin({
            method: 'POST',
            headers: { 'sec-fetch-site': 'cross-site' },
        });
        assert.ok(errCrossSite);
        assert.equal(errCrossSite.status, 403);

        const errBadOrigin = verifyCookieMutationOrigin(
            { method: 'DELETE', headers: { origin: 'https://evil.example' } },
            { APP_ENV: 'production', CORS_ORIGINS: 'https://shimaoriental.tech' }
        );
        assert.ok(errBadOrigin);
        assert.equal(errBadOrigin.status, 403);

        assert.equal(
            verifyCookieMutationOrigin(
                { method: 'POST', headers: { origin: 'https://shimaoriental.tech', 'sec-fetch-site': 'same-site' } },
                { APP_ENV: 'production', CORS_ORIGINS: 'https://shimaoriental.tech' }
            ),
            null
        );

        // Testa tokenValidate em Express real via cookie vs header
        const appTest = express();
        appTest.use(express.json());
        appTest.get('/protegida', tokenValidate, (req, res) =>
            res.status(200).json({ authSource: req.authSource, userId: req.user.user.id })
        );
        appTest.post('/protegida', tokenValidate, (req, res) =>
            res.status(200).json({ authSource: req.authSource, userId: req.user.user.id })
        );
        appTest.use(handler404);
        appTest.use(errorHandler);

        const srv = http.createServer(appTest);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        try {
            const url = `http://127.0.0.1:${srv.address().port}`;
            const getViaCookie = await fetch(`${url}/protegida`, {
                headers: { Cookie: `${ACCESS_COOKIE_NAME}=${jwtToken}` },
            });
            assert.equal(getViaCookie.status, 200);
            assert.deepEqual(await getViaCookie.json(), { authSource: 'cookie', userId: 55 });

            const postCrossSite = await fetch(`${url}/protegida`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Cookie: `${ACCESS_COOKIE_NAME}=${jwtToken}`,
                    'Sec-Fetch-Site': 'cross-site',
                },
                body: JSON.stringify({ ok: true }),
            });
            assert.equal(postCrossSite.status, 403);

            const allowedOrigin = parseCorsOrigins(process.env)[0] || 'http://localhost:5500';
            const postSameOrigin = await fetch(`${url}/protegida`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Cookie: `${ACCESS_COOKIE_NAME}=${jwtToken}`,
                    Origin: allowedOrigin,
                    'Sec-Fetch-Site': 'same-site',
                },
                body: JSON.stringify({ ok: true }),
            });
            assert.equal(postSameOrigin.status, 200);

            const postBearer = await fetch(`${url}/protegida`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${jwtToken}`,
                    'Sec-Fetch-Site': 'cross-site',
                },
                body: JSON.stringify({ ok: true }),
            });
            assert.equal(postBearer.status, 200);
        } finally {
            await new Promise((resolve) => srv.close(resolve));
        }
    });

    it('Q2-B (Auto-exclusão DELETE /users/:id): exige currentPassword para não-admin, revoga refresh tokens e limpa cookies HttpOnly', async () => {
        // Validador de entrada aceita body vazio e rejeita currentPassword inválido
        const reqEmpty = {};
        let errEmpty = null;
        validateCustomerDeleteInput(reqEmpty, {}, (err) => {
            errEmpty = err || null;
        });
        assert.equal(errEmpty, null);
        assert.deepEqual(reqEmpty.body, {});

        const reqBadPw = { body: { currentPassword: 12345 } };
        let errBadPw = null;
        validateCustomerDeleteInput(reqBadPw, {}, (err) => {
            errBadPw = err || null;
        });
        assert.ok(errBadPw);
        assert.equal(errBadPw.status, 400);

        const hashSenha = await EncryptPassword('SenhaConta123!');
        const origFindByPk = dataSource.Customer.findByPk;
        const origDestroy = dataSource.Customer.destroy;
        const origRefreshUpdate = dataSource.Refresh_token.update;
        const origTransaction = dataSource.sequelize.transaction;

        try {
            let revokedCustomerId = null;
            let destroyedCustomerId = null;

            dataSource.Customer.findByPk = async (id) =>
                Number(id) === 21 ? { id: 21, password: hashSenha, role: 'user' } : null;
            dataSource.Refresh_token.update = async (_values, options) => {
                revokedCustomerId = options.where.customer_id;
                return [1];
            };
            dataSource.Customer.destroy = async (options) => {
                destroyedCustomerId = options.where.id;
                return 1;
            };
            dataSource.sequelize.transaction = async (fn) => fn({ mockTx: true });

            const ctrl = new CustomerController();

            // 1) Cliente comum sem currentPassword -> 400
            let errNoPw = null;
            await ctrl.deleteData(
                { params: { id: '21' }, authUser: { id: 21, role: 'user' }, body: {} },
                {},
                (err) => {
                    errNoPw = err;
                }
            );
            assert.ok(errNoPw);
            assert.equal(errNoPw.status, 400);

            // 2) Cliente comum com currentPassword incorreta -> 401
            let errWrongPw = null;
            await ctrl.deleteData(
                {
                    params: { id: '21' },
                    authUser: { id: 21, role: 'user' },
                    body: { currentPassword: 'SenhaErrada999!' },
                },
                {},
                (err) => {
                    errWrongPw = err;
                }
            );
            assert.ok(errWrongPw);
            assert.equal(errWrongPw.status, 401);

            // 3) Cliente comum com currentPassword correta -> 200, revoga refresh tokens e limpa ambos cookies HttpOnly
            const cleared = [];
            let statusOut = null;
            let bodyOut = null;
            await ctrl.deleteData(
                {
                    params: { id: '21' },
                    authUser: { id: 21, role: 'user' },
                    headers: {},
                    body: { currentPassword: 'SenhaConta123!' },
                },
                {
                    clearCookie(name) {
                        cleared.push(name);
                    },
                    status(code) {
                        statusOut = code;
                        return {
                            json(payload) {
                                bodyOut = payload;
                            },
                        };
                    },
                },
                (err) => {
                    throw err;
                }
            );
            assert.equal(statusOut, 200);
            assert.equal(bodyOut.msg, 'ID 21 deletado com sucesso');
            assert.equal(revokedCustomerId, 21);
            assert.equal(destroyedCustomerId, 21);
            assert.ok(cleared.includes('shima_access_token'));
            assert.ok(cleared.includes('shima_refresh_token'));

            // 4) Admin exclui outro cliente sem precisar informar currentPassword e sem limpar os próprios cookies
            const clearedAdmin = [];
            let statusAdmin = null;
            await ctrl.deleteData(
                {
                    params: { id: '21' },
                    authUser: { id: 1, role: 'admin' },
                    headers: {},
                    body: {},
                },
                {
                    clearCookie(name) {
                        clearedAdmin.push(name);
                    },
                    status(code) {
                        statusAdmin = code;
                        return { json() {} };
                    },
                },
                (err) => {
                    throw err;
                }
            );
            assert.equal(statusAdmin, 200);
            assert.equal(clearedAdmin.length, 0);
        } finally {
            dataSource.Customer.findByPk = origFindByPk;
            dataSource.Customer.destroy = origDestroy;
            dataSource.Refresh_token.update = origRefreshUpdate;
            dataSource.sequelize.transaction = origTransaction;
        }
    });

    it('Q3-A (Bot HTTP interno): bloqueia sobrescrita de phone/customerPhone/customer_phone em APP_ENV=production', async () => {
        let calledWith = null;
        const fakeWhatsapp = {
            bot: { info: { wid: { _serialized: '5527@c.us' } }, pupPage: {} },
            isWaitingQr: () => false,
            waitUntilBotReady: async () => {},
            dispatchOrderForDelivery: async (id, opts) => {
                calledWith = { fn: 'dispatch', id, opts };
                return { orderId: Number(id), status: 'Saiu para entrega', chatId: '5527@c.us', message: 'ok' };
            },
            dispatchLastCustomerOrder: async (...args) => {
                calledWith = { fn: 'dispatchLast', args };
                return { orderId: 10, status: 'Saiu para entrega', chatId: '5527@c.us', message: 'ok' };
            },
            sendCustomerOrder: async (id, opts) => {
                calledWith = { fn: 'sendOrder', id, opts };
                return { orderId: Number(id), chatId: '5527@c.us', message: 'ok' };
            },
        };

        const prodBotApp = createBotApp({
            whatsapp: fakeWhatsapp,
            env: { APP_ENV: 'production', JWTSECRET: STRONG_JWT, BOT_INTERNAL_TOKEN: STRONG_BOT },
            waitReadyMs: 0,
        });
        const srv = http.createServer(prodBotApp);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));

        try {
            const url = `http://127.0.0.1:${srv.address().port}`;
            for (const [route, payload] of [
                ['/internal/dispatch/1', { phone: '27999990000' }],
                ['/internal/dispatch-last', { customerPhone: '27999990000' }],
                ['/internal/send-order/1', { customer_phone: '27999990000' }],
            ]) {
                const res = await fetch(`${url}${route}`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-bot-internal-token': STRONG_BOT,
                    },
                    body: JSON.stringify(payload),
                });
                assert.equal(res.status, 400, `${route} deve rejeitar sobrescrita de telefone em produção`);
            }
            assert.equal(calledWith, null);

            // Sem sobrescrita de telefone, /internal/dispatch/1 continua funcionando normalmente em produção
            const okRes = await fetch(`${url}/internal/dispatch/1`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-bot-internal-token': STRONG_BOT,
                },
                body: JSON.stringify({ courierName: 'Motoboy Oficial' }),
            });
            assert.equal(okRes.status, 200);
            assert.equal(calledWith.fn, 'dispatch');
        } finally {
            await new Promise((resolve) => srv.close(resolve));
        }
    });

    it('Q4 & Q5 (URLs de imagem, anti-TOCTOU em AddressController e remoção de dbConnect.js)', async () => {
        // 1) Q5: arquivo legado inseguro dbConnect.js foi removido
        assert.equal(fs.existsSync(path.join(rootDir, 'src/cfg/dbConnect.js')), false);

        // 2) Q4: validação dos 3 critérios em isValidMenuImageUrl
        const prodEnv = { APP_ENV: 'production' };
        const localEnv = { APP_ENV: 'local' };

        assert.equal(isValidMenuImageUrl('/images/menu/combo.webp', prodEnv), true);
        assert.equal(isValidMenuImageUrl('https://cdn.example.com/pratos/sushi.png', prodEnv), true);
        assert.equal(isValidMenuImageUrl('https://cdn.example.com/pratos/hot.avif?v=1', prodEnv), true);
        assert.equal(isValidMenuImageUrl('http://localhost:3000/img/local.jpg', localEnv), true);

        // Bloqueios obrigatórios (extensão não-raster, traversal, protocolo HTTP em produção, hosts privados/SSRF)
        assert.equal(isValidMenuImageUrl('https://cdn.example.com/ataque.svg', prodEnv), false);
        assert.equal(isValidMenuImageUrl('https://cdn.example.com/pagina.html', prodEnv), false);
        assert.equal(isValidMenuImageUrl('/logout', prodEnv), false);
        assert.equal(isValidMenuImageUrl('/img/%2e%2e/segredo.png', prodEnv), false);
        assert.equal(isValidMenuImageUrl('http://cdn.example.com/pratos/sushi.png', prodEnv), false);
        assert.equal(isValidMenuImageUrl('https://localhost/pratos/sushi.png', prodEnv), false);
        assert.equal(isValidMenuImageUrl('https://127.0.0.1/pratos/sushi.png', prodEnv), false);
        assert.equal(isValidMenuImageUrl('https://169.254.169.254/latest/meta.png', prodEnv), false);
        assert.equal(isValidMenuImageUrl('http://169.254.169.254/latest/meta.png', localEnv), false);
        assert.equal(isValidMenuImageUrl('http://10.0.0.1/interno.png', localEnv), false);
        assert.equal(isValidMenuImageUrl('http://192.168.1.10/interno.png', localEnv), false);
        assert.equal(isValidMenuImageUrl('http://bot/interno.png', localEnv), false);

        // 3) Q5: AddressController.updateData e deleteData propagam customer_id no WHERE para não-admin
        const origTransaction = dataSource.sequelize.transaction;
        const origAddrDestroy = dataSource.Address.destroy;
        const origCustUpdate = dataSource.Customer.update;
        try {
            let capturedUpdateWhere = null;
            let capturedDeleteWhere = null;

            dataSource.sequelize.transaction = async (fn) => fn({ mockTx: true });
            dataSource.Customer.update = async () => [1];
            dataSource.Address.destroy = async (opts) => {
                capturedDeleteWhere = opts.where;
                return 1;
            };

            const addrCtrl = new AddressController();
            addrCtrl.entityService = {
                getRegistryById: async () => ({ id: 9, customer_id: 42 }),
                getPrimaryAddressByCustomerId: async () => null,
                updateRegistry: async (_payload, _id, opts) => {
                    capturedUpdateWhere = opts.where;
                    return true;
                },
            };

            let updateStatus = null;
            await addrCtrl.updateData(
                { params: { id: '9' }, authUser: { id: 42, role: 'user' }, body: { rua: 'Rua Segura' } },
                { status(code) { updateStatus = code; return { json() {} }; } },
                (err) => { throw err; }
            );
            assert.equal(updateStatus, 200);
            assert.deepEqual(capturedUpdateWhere, { id: 9, customer_id: 42 });

            let deleteStatus = null;
            await addrCtrl.deleteData(
                { params: { id: '9' }, authUser: { id: 42, role: 'user' } },
                { status(code) { deleteStatus = code; return { json() {} }; } },
                (err) => { throw err; }
            );
            assert.equal(deleteStatus, 200);
            assert.deepEqual(capturedDeleteWhere, { id: 9, customer_id: 42 });
        } finally {
            dataSource.sequelize.transaction = origTransaction;
            dataSource.Address.destroy = origAddrDestroy;
            dataSource.Customer.update = origCustUpdate;
        }
    });

    it('Borda VPS unificada: shima-proxy serve API + frontend /opt/Front/SHIMA em modo :ro com CSP estrita e redirect 301 de www', () => {
        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        assert.ok(compose.includes('${FRONTEND_ROOT:-.}:/srv/frontend:ro'));
        assert.ok(compose.includes('FRONTEND_DOMAIN: ${FRONTEND_DOMAIN:-http://localhost:8080}'));
        assert.ok(compose.includes('FRONTEND_WWW_DOMAIN: ${FRONTEND_WWW_DOMAIN:-http://www.localhost:8080}'));

        const caddy = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8');
        assert.ok(caddy.includes('{$DOMAIN::80}'));
        assert.ok(caddy.includes('reverse_proxy api:3000'));
        assert.ok(caddy.includes('root * /srv/frontend'));
        assert.ok(caddy.includes('redir https://{$FRONTEND_DOMAIN:shimaoriental.tech}{uri} 301'));
        assert.ok(caddy.includes('redir / /html/index.html 302'));
        assert.ok(caddy.includes("frame-ancestors 'none'"));
        assert.ok(caddy.includes("img-src 'self' https: data:"));
        assert.ok(caddy.includes('/deploy/*'));
        assert.ok(caddy.includes('*.sh'));
        assert.ok(caddy.includes('path /html/* /css/* /js/* /img/* /app.js'));

        const prodExample = fs.readFileSync(path.join(rootDir, '.env.production.example'), 'utf8');
        assert.ok(prodExample.includes('FRONTEND_DOMAIN=shimaoriental.tech'));
        assert.ok(prodExample.includes('FRONTEND_WWW_DOMAIN=www.shimaoriental.tech'));
        assert.ok(prodExample.includes('FRONTEND_ROOT=/opt/Front/SHIMA'));

        const genScript = fs.readFileSync(path.join(rootDir, 'scripts/generateEnvSecrets.js'), 'utf8');
        assert.ok(genScript.includes('FRONTEND_DOMAIN=shimaoriental.tech'));
        assert.ok(genScript.includes('FRONTEND_WWW_DOMAIN=www.shimaoriental.tech'));
        assert.ok(genScript.includes('FRONTEND_ROOT=/opt/Front/SHIMA'));
    });

    it('Migration idempotente 20261201120000-sync-entradas-and-bebidas-menu.js sincroniza Entradas + 15 Bebidas sobre banco de 26 itens sem sobrescrever stock', async () => {
        const menuSeeder = require('../src/seeders/20261129120002-seed-menu-items.js');
        const syncMigration = require('../src/migrations/20261201120000-sync-entradas-and-bebidas-menu.js');

        const { MENU_ITEMS } = menuSeeder;
        const { TARGET_ITEMS } = syncMigration;

        assert.equal(MENU_ITEMS.length, 41);
        assert.equal(TARGET_ITEMS.length, 16);

        const entradas = TARGET_ITEMS.filter((i) => i.category === 'Entradas');
        const bebidas = TARGET_ITEMS.filter((i) => i.category === 'Bebidas');
        assert.equal(entradas.length, 1);
        assert.equal(entradas[0].name, 'Bolinhas de Salmão (10 unidades)');
        assert.equal(entradas[0].price, 33);
        assert.equal(bebidas.length, 15);

        const precosEsperadosBebidas = {
            'Coca-Cola 1,5L': 12,
            'Coca-Cola Zero 1,5L': 12,
            'Coca-Cola Lata (350ml)': 7,
            'Coca-Cola Zero Lata (350ml)': 7,
            'Guaraná 1,5L': 12,
            'Guaraná Lata (350ml)': 7,
            'Fanta Uva Lata (350ml)': 7,
            'Fanta Laranja Lata (350ml)': 7,
            'Sprite Lata (350ml)': 7,
            'Água com Gás': 4,
            'Água sem Gás': 3,
            'H2OH! Limão 500ml': 10,
            'H2OH! Limoneto 500ml': 10,
            'Suco de Laranja Natural 300ml': 8,
            'Suco de Laranja Natural 500ml': 12,
        };
        for (const [nome, preco] of Object.entries(precosEsperadosBebidas)) {
            const encontrado = bebidas.find((b) => b.name === nome);
            assert.ok(encontrado, `Bebida ausente no catálogo: ${nome}`);
            assert.equal(encontrado.price, preco, `Preço divergente para ${nome}`);
        }

        const guarana15 = bebidas.find((b) => b.name === 'Guaraná 1,5L');
        const guaranaLata = bebidas.find((b) => b.name === 'Guaraná Lata (350ml)');
        assert.ok(guarana15.description.includes('Guaraná Antarctica'));
        assert.ok(guaranaLata.description.includes('Guaraná Antarctica'));

        // Simula banco em produção contendo apenas os 21 itens iniciais (sem Entradas nem Bebidas)
        let nextId = 1;
        const dbRows = MENU_ITEMS.slice(0, 21).map((item) => ({
            id: nextId++,
            ...item,
            stock: 17,
        }));
        const bulkInsertCalls = [];
        const bulkUpdateCalls = [];

        const mockQueryInterface = {
            sequelize: {
                async query(sql) {
                    if (sql.includes('SELECT id, name, category FROM menu_items')) {
                        return [dbRows.map((r) => ({ id: r.id, name: r.name, category: r.category }))];
                    }
                    return [[]];
                },
            },
            async bulkInsert(table, rows) {
                assert.equal(table, 'menu_items');
                bulkInsertCalls.push(rows);
                for (const row of rows) {
                    dbRows.push({ id: nextId++, ...row });
                }
            },
            async bulkUpdate(table, values, where) {
                assert.equal(table, 'menu_items');
                assert.equal(Object.prototype.hasOwnProperty.call(values, 'stock'), false, 'Update não deve sobrescrever stock em produção');
                bulkUpdateCalls.push({ values, where });
                const target = dbRows.find((r) => r.id === where.id);
                if (target) Object.assign(target, values);
            },
        };

        // 1ª execução: insere exatamente os 16 itens faltantes sem alterar stock dos 21 existentes
        await syncMigration.up(mockQueryInterface);
        assert.equal(bulkInsertCalls.length, 1);
        assert.equal(bulkInsertCalls[0].length, 16);
        assert.equal(dbRows.length, 37);
        assert.ok(dbRows.slice(0, 21).every((r) => r.stock === 17));

        // 2ª execução (idempotência): não duplica nenhum registro e preserva stock
        await syncMigration.up(mockQueryInterface);
        assert.equal(bulkInsertCalls.length, 1);
        assert.equal(dbRows.length, 37);
        assert.equal(bulkUpdateCalls.length, 16);
    });

    it('Dev features & /app-config: ativa relatos de erro apenas fora de APP_ENV=production e docker-compose respeita NODE_ENV do .env', () => {
        const {
            isProductionEnv,
            isErrorReportsEnabled,
            getPublicAppConfig,
            requireErrorReportsEnabled,
        } = require('../src/cfg/devFeatures.js');

        assert.equal(isProductionEnv({ APP_ENV: 'production' }), true);
        assert.equal(isProductionEnv({ APP_ENV: 'development' }), false);
        assert.equal(isErrorReportsEnabled({ APP_ENV: 'production' }), false);
        assert.equal(isErrorReportsEnabled({ APP_ENV: 'development' }), true);

        const devCfg = getPublicAppConfig({ APP_ENV: 'development', NODE_ENV: 'development', ENABLE_SWAGGER: 'true' });
        assert.equal(devCfg.isDevelopment, true);
        assert.equal(devCfg.errorReportsEnabled, true);
        assert.equal(devCfg.swaggerEnabled, true);

        const prodCfg = getPublicAppConfig({ APP_ENV: 'production', NODE_ENV: 'production', ENABLE_SWAGGER: 'false' });
        assert.equal(prodCfg.isDevelopment, false);
        assert.equal(prodCfg.errorReportsEnabled, false);
        assert.equal(prodCfg.swaggerEnabled, false);

        const prevAppEnv = process.env.APP_ENV;
        process.env.APP_ENV = 'production';
        try {
            let capturedErr = null;
            requireErrorReportsEnabled({}, {}, (err) => {
                capturedErr = err;
            });
            assert.ok(capturedErr, 'Middleware deve bloquear rota em APP_ENV=production');
            assert.equal(capturedErr.status, 404);
        } finally {
            if (prevAppEnv === undefined) {
                delete process.env.APP_ENV;
            } else {
                process.env.APP_ENV = prevAppEnv;
            }
        }

        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        const nodeEnvDefaults = compose.match(/NODE_ENV:\s*\$\{NODE_ENV:-production\}/g) || [];
        assert.equal(nodeEnvDefaults.length, 3, 'migrate, bot e api devem respeitar NODE_ENV do .env com fallback production');
    });

    it('REG-033 (sem MySQL): resiliência do bot WhatsApp contra Runtime.callFunctionOn timed out, 504->503 em prontidão e timeouts alinhados', async () => {
        const whatsappMod = require('../src/cfg/whatsappWeb.js');
        const { createBotClient } = require('../src/cfg/botClient.js');

        // 1) Puppeteer configurado contra freeze de aba headless
        const waSource = fs.readFileSync(path.join(rootDir, 'src/cfg/whatsappWeb.js'), 'utf8');
        assert.ok(waSource.includes('protocolTimeout'));
        assert.ok(waSource.includes('--disable-background-timer-throttling'));
        assert.ok(waSource.includes('--disable-ipc-flooding-protection'));
        assert.ok(waSource.includes('recoverFrozenBrowser'));

        // 2) botClient usa 45s padrão e converte TimeoutError em 504
        const timeoutClient = createBotClient({
            env: {
                BOT_INTERNAL_URL: 'http://bot:3001',
                BOT_INTERNAL_TOKEN: 'f4b8c2d9e17a6305b2c4d6e8f1a3b5c7d9e0f2a4b6c8d1e3',
            },
            fetchImpl: async () => {
                const err = new Error('The operation was aborted due to timeout');
                err.name = 'TimeoutError';
                throw err;
            },
        });
        await assert.rejects(
            () => timeoutClient.dispatchOrderForDelivery(1, {}),
            (err) => err.status === 504
        );

        // 3) sendTextMessage converte Runtime.callFunctionOn timed out em 503
        const origSendMessage = whatsappMod.bot.sendMessage;
        const origGetNumberId = whatsappMod.bot.getNumberId;
        const origPupPage = whatsappMod.bot.pupPage;
        const origInfo = whatsappMod.bot.info;
        try {
            whatsappMod.bot.info = { wid: { user: '5527988460599', _serialized: '5527988460599@c.us' } };
            whatsappMod.bot.pupPage = { isClosed: () => false };
            whatsappMod.bot.getNumberId = async () => ({ _serialized: '5527988460599@c.us' });
            whatsappMod.bot.sendMessage = async () => {
                throw new Error(
                    "Runtime.callFunctionOn timed out. Increase the 'protocolTimeout' setting in launch/connect calls for a higher timeout if needed."
                );
            };
            await assert.rejects(
                () => whatsappMod.sendTextMessage('27988460599', 'Teste'),
                (err) => err.status === 503
            );
        } finally {
            whatsappMod.bot.sendMessage = origSendMessage;
            whatsappMod.bot.getNumberId = origGetNumberId;
            whatsappMod.bot.pupPage = origPupPage;
            whatsappMod.bot.info = origInfo;
        }

        // 4) docker-compose.yml e .env.production.example alinhados com 45s
        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        assert.ok(compose.includes('BOT_HTTP_TIMEOUT_MS: ${BOT_HTTP_TIMEOUT_MS:-45000}'));
        assert.ok(compose.includes('PUPPETEER_PROTOCOL_TIMEOUT_MS: ${PUPPETEER_PROTOCOL_TIMEOUT_MS:-120000}'));
        const prodEnv = fs.readFileSync(path.join(rootDir, '.env.production.example'), 'utf8');
        assert.ok(prodEnv.includes('BOT_HTTP_TIMEOUT_MS=45000'));
    });

    it('REG-035 (sem MySQL): fila FIFO no WhatsApp, bypass de getState quando CONNECTED, watchdog anti-falso-positivo e cache TTL de getNumberId', async () => {
        const whatsappMod = require('../src/cfg/whatsappWeb.js');
        const origSendMessage = whatsappMod.bot.sendMessage;
        const origGetNumberId = whatsappMod.bot.getNumberId;
        const origGetState = whatsappMod.bot.getState;
        const origDestroy = whatsappMod.bot.destroy;
        const origPupPage = whatsappMod.bot.pupPage;
        const origInfo = whatsappMod.bot.info;
        const prevCacheTtl = process.env.WHATSAPP_CHATID_CACHE_TTL_MS;

        try {
            whatsappMod.bot.info = { wid: { user: '5527988460599', _serialized: '5527988460599@c.us' } };
            whatsappMod.bot.pupPage = { isClosed: () => false };
            whatsappMod.bot.emit('ready');

            // 1) Fila FIFO: 4 envios simultâneos devem rodar com concorrência máxima === 1 em ordem
            let inFlight = 0;
            let maxConcurrent = 0;
            const order = [];
            whatsappMod.bot.getNumberId = async (digits) => ({ _serialized: `${digits}@c.us` });
            whatsappMod.bot.sendMessage = async (chatId, text) => {
                inFlight += 1;
                maxConcurrent = Math.max(maxConcurrent, inFlight);
                order.push(text);
                await new Promise((r) => setTimeout(r, 25));
                inFlight -= 1;
                return { id: { _serialized: `q-${order.length}` }, body: text };
            };

            await Promise.all([
                whatsappMod.sendTextMessage('27988460599', 'MSG-1'),
                whatsappMod.sendTextMessage('27988460599', 'MSG-2'),
                whatsappMod.sendTextMessage('27988460599', 'MSG-3'),
                whatsappMod.sendTextMessage('27988460599', 'MSG-4'),
            ]);
            assert.equal(maxConcurrent, 1);
            assert.deepEqual(order, ['MSG-1', 'MSG-2', 'MSG-3', 'MSG-4']);

            // 2) Bot CONNECTED durante loading_screen (96%/99%) não trava em getState lento nem chama destroy
            let destroyCalls = 0;
            let getStateCalls = 0;
            whatsappMod.bot.destroy = async () => {
                destroyCalls += 1;
            };
            whatsappMod.bot.getState = () => {
                getStateCalls += 1;
                return new Promise(() => {});
            };
            whatsappMod.bot.emit('loading_screen', 96, 'WhatsApp');
            whatsappMod.bot.emit('loading_screen', 99, 'WhatsApp');

            const res = await whatsappMod.sendTextMessage('27988460599', 'MSG-SYNC');
            assert.equal(res.message, 'MSG-SYNC');
            assert.equal(getStateCalls, 0);
            assert.equal(destroyCalls, 0);

            // 3) Watchdog adia verificação quando houve progresso recente em loading_screen
            assert.equal(typeof whatsappMod.runWatchdogCheck, 'function');
            const wd = await whatsappMod.runWatchdogCheck();
            assert.equal(wd.skipped, true);
            assert.equal(wd.reason, 'sync_in_progress');

            // 4) Cache TTL de getNumberId e limpeza ao desconectar
            process.env.WHATSAPP_CHATID_CACHE_TTL_MS = '600000';
            assert.equal(typeof whatsappMod.clearChatIdCache, 'function');
            whatsappMod.clearChatIdCache();
            let lookups = 0;
            whatsappMod.bot.getNumberId = async (digits) => {
                lookups += 1;
                return { _serialized: `${digits}@c.us` };
            };
            await whatsappMod.sendTextMessage('27988460599', 'CACHE-1');
            await whatsappMod.sendTextMessage('27988460599', 'CACHE-2');
            assert.equal(lookups, 1);

            whatsappMod.bot.emit('disconnected', 'TEST_CLEAR');
            whatsappMod.bot.info = { wid: { user: '5527988460599', _serialized: '5527988460599@c.us' } };
            whatsappMod.bot.pupPage = { isClosed: () => false };
            whatsappMod.bot.emit('ready');

            await whatsappMod.sendTextMessage('27988460599', 'CACHE-3');
            assert.equal(lookups, 2);

            // 5) Falha em 1 item da fila não trava o item seguinte
            let seq = 0;
            whatsappMod.bot.sendMessage = async (chatId, text) => {
                seq += 1;
                if (seq === 1) throw new Error('Falha isolada no item 1');
                return { id: { _serialized: `ok-${seq}` }, body: text };
            };
            const [r1, r2] = await Promise.allSettled([
                whatsappMod.sendTextMessage('27988460599', 'FAIL-ITEM'),
                whatsappMod.sendTextMessage('27988460599', 'OK-ITEM'),
            ]);
            assert.equal(r1.status, 'rejected');
            assert.equal(r2.status, 'fulfilled');
            assert.equal(r2.value.message, 'OK-ITEM');
        } finally {
            whatsappMod.bot.sendMessage = origSendMessage;
            whatsappMod.bot.getNumberId = origGetNumberId;
            whatsappMod.bot.getState = origGetState;
            whatsappMod.bot.destroy = origDestroy;
            whatsappMod.bot.pupPage = origPupPage;
            whatsappMod.bot.info = origInfo;
            whatsappMod.bot.emit('ready');
            if (typeof whatsappMod.clearChatIdCache === 'function') {
                whatsappMod.clearChatIdCache();
            }
            if (prevCacheTtl === undefined) delete process.env.WHATSAPP_CHATID_CACHE_TTL_MS;
            else process.env.WHATSAPP_CHATID_CACHE_TTL_MS = prevCacheTtl;
        }
    });

    it('Upload seguro de imagens (/menu/:id/images/upload): valida magic bytes reais (JPG/PNG/WEBP/AVIF), rejeita SVG/HTML e limpa apenas arquivos de /uploads/menu/', async () => {
        const os = require('node:os');
        const {
            detectImageFormat,
            saveUploadedMenuImage,
            removeUploadedMenuImageIfLocal,
        } = require('../src/cfg/imageUpload.js');

        // Magic bytes válidos
        const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
        const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
        const validWebp = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');
        assert.deepEqual(detectImageFormat(validPng), { ext: 'png', mime: 'image/png' });
        assert.deepEqual(detectImageFormat(validJpg), { ext: 'jpg', mime: 'image/jpeg' });
        assert.deepEqual(detectImageFormat(validWebp), { ext: 'webp', mime: 'image/webp' });

        // SVG/HTML/texto disfarçados devem ser rejeitados
        assert.equal(detectImageFormat(Buffer.from('<svg onload=alert(1)></svg>')), null);
        assert.equal(detectImageFormat(Buffer.from('<html><script>alert(1)</script></html>')), null);

        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shima-upload-test-'));
        try {
            const saved = await saveUploadedMenuImage(validPng, { uploadDir: tmpDir });
            assert.ok(saved.url.startsWith('/uploads/menu/'));
            assert.ok(saved.url.endsWith('.png'));

            const badRes = await saveUploadedMenuImage(Buffer.from('<svg></svg>'), { uploadDir: tmpDir });
            assert.ok(badRes.error);

            // Path traversal na remoção nunca deve deletar arquivos fora de /uploads/menu/
            assert.equal(await removeUploadedMenuImageIfLocal('/uploads/menu/../../package.json', { uploadDir: tmpDir }), false);
            assert.equal(await removeUploadedMenuImageIfLocal(saved.url, { uploadDir: tmpDir }), true);
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    it('REG-037 (sem MySQL): docker-migrate falha rápido em ER_ACCESS_DENIED_ERROR (1045), preserva retry em ECONNREFUSED e expõe db:sync-root seguro', async () => {
        const migrateScriptPath = path.join(rootDir, 'scripts/docker-migrate.js');
        const migrateSource = fs.readFileSync(migrateScriptPath, 'utf8');
        assert.ok(
            migrateSource.includes('require.main === module'),
            'scripts/docker-migrate.js deve guardar main() com require.main === module antes de ser importado em testes'
        );

        const { waitForDatabase, isMySQLAccessDeniedError } = require('../scripts/docker-migrate.js');
        assert.equal(typeof waitForDatabase, 'function');
        assert.equal(typeof isMySQLAccessDeniedError, 'function');

        const silentLogger = { log: () => {} };

        // 1) Cenário 1: ER_ACCESS_DENIED_ERROR / 1045 deve falhar rápido (<= 2 tentativas) com orientação clara
        let authAttempts = 0;
        await assert.rejects(
            () =>
                waitForDatabase({
                    authenticateFn: async () => {
                        authAttempts += 1;
                        const err = new Error(
                            "Access denied for user 'root'@'172.16.1.3' (using password: YES)"
                        );
                        err.parent = { code: 'ER_ACCESS_DENIED_ERROR', errno: 1045 };
                        throw err;
                    },
                    maxAttempts: 30,
                    retryDelayMs: 5,
                    maxAuthFailures: 2,
                    logger: silentLogger,
                }),
            (err) =>
                err instanceof Error &&
                err.message.includes('MYSQL_ROOT_PASSWORD') &&
                err.message.includes('db:sync-root')
        );
        assert.equal(authAttempts, 2);

        // 2) Cenário 2: erro transitório ECONNREFUSED nas 2 primeiras tentativas e sucesso na 3ª preserva retries
        let connAttempts = 0;
        await waitForDatabase({
            authenticateFn: async () => {
                connAttempts += 1;
                if (connAttempts < 3) {
                    const err = new Error('connect ECONNREFUSED 172.16.1.2:3306');
                    err.parent = { code: 'ECONNREFUSED' };
                    throw err;
                }
            },
            maxAttempts: 10,
            retryDelayMs: 5,
            maxAuthFailures: 2,
            logger: silentLogger,
        });
        assert.equal(connAttempts, 3);

        // 3) Cenário 3: script scripts/sync-mysql-root.sh seguro e registrado em package.json
        const syncScriptPath = path.join(rootDir, 'scripts/sync-mysql-root.sh');
        assert.equal(fs.existsSync(syncScriptPath), true, 'scripts/sync-mysql-root.sh deve existir');
        const syncScript = fs.readFileSync(syncScriptPath, 'utf8');
        assert.ok(syncScript.includes('--skip-grant-tables'));
        assert.ok(syncScript.includes('--skip-networking'));
        assert.equal(
            syncScript.includes('down -v'),
            false,
            'Script de recuperação nunca deve conter docker compose down -v'
        );

        const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
        assert.equal(pkg.scripts['db:sync-root'], 'bash ./scripts/sync-mysql-root.sh');
    });

    it('REG-038 (sem MySQL): limpeza segura de caches voláteis preserva sessão WhatsApp, flags de RAM/cache do Chromium, limite 3G no Compose e watchdog sem loop infinito', async () => {
        const os = require('node:os');
        const { cleanVolatileChromiumCaches } = require('../src/cfg/botInternalAuth.js');
        assert.equal(typeof cleanVolatileChromiumCaches, 'function');

        // 1) Cenário 1: cleanVolatileChromiumCaches remove apenas caches voláteis e preserva IndexedDB/Local Storage/Cookies
        const tmpAuth = fs.mkdtempSync(path.join(os.tmpdir(), 'shima-wwebjs-cache-test-'));
        try {
            const sessionDir = path.join(tmpAuth, 'session-shima');
            const defaultDir = path.join(sessionDir, 'Default');
            const volatileDefault = ['Cache', 'Code Cache', 'GPUCache', 'DawnWebGPUCache', 'DawnGraphiteCache'];
            const volatileSession = ['component_crx_cache', 'WasmTtsEngine', 'OnDeviceHeadSuggestModel'];

            for (const dirName of volatileDefault) {
                const dirPath = path.join(defaultDir, dirName);
                fs.mkdirSync(dirPath, { recursive: true });
                fs.writeFileSync(path.join(dirPath, 'cache.bin'), 'volatile');
            }
            for (const dirName of volatileSession) {
                const dirPath = path.join(sessionDir, dirName);
                fs.mkdirSync(dirPath, { recursive: true });
                fs.writeFileSync(path.join(dirPath, 'component.dat'), 'volatile');
            }

            // Arquivos críticos de autenticação da sessão WhatsApp
            const indexedDbDir = path.join(defaultDir, 'IndexedDB');
            const localStorageDir = path.join(defaultDir, 'Local Storage');
            fs.mkdirSync(indexedDbDir, { recursive: true });
            fs.mkdirSync(localStorageDir, { recursive: true });
            fs.writeFileSync(path.join(indexedDbDir, 'wa.ldb'), 'session-data');
            fs.writeFileSync(path.join(localStorageDir, 'leveldb'), 'session-ls');
            fs.writeFileSync(path.join(defaultDir, 'Cookies'), 'session-cookies');

            const removed = cleanVolatileChromiumCaches(tmpAuth);
            assert.ok(removed.length >= 8, `Esperava >= 8 diretórios de cache removidos, obteve ${removed.length}`);

            for (const dirName of volatileDefault) {
                assert.equal(fs.existsSync(path.join(defaultDir, dirName)), false, `${dirName} deve ser removido`);
            }
            for (const dirName of volatileSession) {
                assert.equal(fs.existsSync(path.join(sessionDir, dirName)), false, `${dirName} deve ser removido`);
            }
            assert.equal(fs.existsSync(path.join(indexedDbDir, 'wa.ldb')), true, 'IndexedDB deve ser preservado');
            assert.equal(fs.existsSync(path.join(localStorageDir, 'leveldb')), true, 'Local Storage deve ser preservado');
            assert.equal(fs.existsSync(path.join(defaultDir, 'Cookies')), true, 'Cookies devem ser preservados');
        } finally {
            fs.rmSync(tmpAuth, { recursive: true, force: true });
        }

        // 2) Cenário 2: flags de contenção de RAM/cache no Chromium e limpeza/SIGKILL na recuperação
        const whatsappMod = require('../src/cfg/whatsappWeb.js');
        const waSource = fs.readFileSync(path.join(rootDir, 'src/cfg/whatsappWeb.js'), 'utf8');
        const expectedFlags = [
            '--disk-cache-size=52428800',
            '--media-cache-size=16777216',
            '--disable-component-update',
            '--disable-site-isolation-trials',
            '--js-flags=--max-old-space-size=512',
        ];
        for (const flag of expectedFlags) {
            assert.ok(waSource.includes(flag), `src/cfg/whatsappWeb.js deve incluir flag ${flag}`);
            if (Array.isArray(whatsappMod.bot?.options?.puppeteer?.args)) {
                assert.ok(
                    whatsappMod.bot.options.puppeteer.args.includes(flag),
                    `bot.options.puppeteer.args deve incluir ${flag}`
                );
            }
        }
        assert.ok(waSource.includes('SIGKILL'), 'recoverFrozenBrowser deve encerrar processo zumbi com SIGKILL se necessário');
        assert.ok(waSource.includes('cleanVolatileChromiumCaches'), 'recoverFrozenBrowser deve limpar caches voláteis');

        // 3) Cenário 3: docker-compose.yml (3G + reserva 1G), .env.production.example e botServer.js
        const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf8');
        assert.ok(compose.includes('memory: ${BOT_MEMORY_LIMIT:-3G}'), 'docker-compose.yml deve definir memory: ${BOT_MEMORY_LIMIT:-3G}');
        assert.ok(compose.includes('memory: 1G'), 'docker-compose.yml deve preservar memory: 1G (reservations / REG-023)');

        const prodEnv = fs.readFileSync(path.join(rootDir, '.env.production.example'), 'utf8');
        assert.ok(prodEnv.includes('BOT_MEMORY_LIMIT=3G'), '.env.production.example deve conter BOT_MEMORY_LIMIT=3G');

        const botServerSource = fs.readFileSync(path.join(rootDir, 'src/botServer.js'), 'utf8');
        assert.ok(botServerSource.includes('cleanVolatileChromiumCaches'), 'src/botServer.js deve chamar cleanVolatileChromiumCaches');
        assert.ok(botServerSource.includes('BOT_SKIP_CACHE_CLEANUP'), 'src/botServer.js deve respeitar BOT_SKIP_CACHE_CLEANUP');

        // 4) Cenário 4: Watchdog NÃO entra em loop de restart por timeout de bot.getState() com aba viva
        const origInfo = whatsappMod.bot.info;
        const origPupPage = whatsappMod.bot.pupPage;
        const origPupBrowser = whatsappMod.bot.pupBrowser;
        const origGetState = whatsappMod.bot.getState;
        const origDestroy = whatsappMod.bot.destroy;
        const prevWdTimeout = process.env.WHATSAPP_WATCHDOG_TIMEOUT_MS;
        const prevSyncGrace = process.env.WHATSAPP_SYNC_GRACE_MS;
        const prevAutoRestart = process.env.WHATSAPP_WATCHDOG_AUTO_RESTART;

        try {
            let destroyCalls = 0;
            whatsappMod.bot.info = { wid: { user: '5527988460599', _serialized: '5527988460599@c.us' } };
            whatsappMod.bot.pupPage = { isClosed: () => false };
            whatsappMod.bot.pupBrowser = { isConnected: () => true };
            whatsappMod.bot.destroy = async () => {
                destroyCalls += 1;
            };
            whatsappMod.bot.getState = () => new Promise(() => {});
            whatsappMod.bot.emit('ready');

            process.env.WHATSAPP_WATCHDOG_TIMEOUT_MS = '25';
            process.env.WHATSAPP_SYNC_GRACE_MS = '1';
            delete process.env.WHATSAPP_WATCHDOG_AUTO_RESTART;
            await new Promise((r) => setTimeout(r, 5));

            for (let i = 0; i < 4; i++) {
                const res = await whatsappMod.runWatchdogCheck();
                assert.equal(res.skipped, false, `Rodada ${i + 1} do watchdog não deve ser pulada`);
                assert.equal(res.ok, false, `Rodada ${i + 1} do watchdog deve registrar timeout`);
                assert.equal(res.recovered, false, `Rodada ${i + 1} não deve reiniciar Chromium vivo apenas por timeout de getState`);
            }
            assert.equal(destroyCalls, 0, 'Watchdog não deve destruir Chromium com aba viva por timeout de getState');
        } finally {
            whatsappMod.bot.info = origInfo;
            whatsappMod.bot.pupPage = origPupPage;
            whatsappMod.bot.pupBrowser = origPupBrowser;
            whatsappMod.bot.getState = origGetState;
            whatsappMod.bot.destroy = origDestroy;
            if (prevWdTimeout === undefined) delete process.env.WHATSAPP_WATCHDOG_TIMEOUT_MS;
            else process.env.WHATSAPP_WATCHDOG_TIMEOUT_MS = prevWdTimeout;
            if (prevSyncGrace === undefined) delete process.env.WHATSAPP_SYNC_GRACE_MS;
            else process.env.WHATSAPP_SYNC_GRACE_MS = prevSyncGrace;
            if (prevAutoRestart === undefined) delete process.env.WHATSAPP_WATCHDOG_AUTO_RESTART;
            else process.env.WHATSAPP_WATCHDOG_AUTO_RESTART = prevAutoRestart;
        }
    });

    it('Taxas de entrega, catálogo dos 80 bairros de Vitória/Vila Velha, normalização e ViaCEP (T1, T2, T3 — sem MySQL)', async () => {
        const {
            INITIAL_CITIES,
            REGION_FEES,
            VITORIA_NEIGHBORHOODS,
            normalizeLocationName,
            buildNeighborhoodLookupCandidates,
        } = require('../src/cfg/deliveryFeeCatalog.js');
        const migration = require('../src/migrations/20261201170000-create-cities-and-delivery-fees.js');
        const { lookupCep } = require('../src/cfg/viaCep.js');

        // T1: Integridade das 2 cidades, 80 bairros de Vitória e valores por regional
        assert.equal(INITIAL_CITIES.length, 2);
        assert.deepEqual(
            INITIAL_CITIES.map((c) => `${c.name}/${c.state}`),
            ['Vitória/ES', 'Vila Velha/ES']
        );
        assert.deepEqual(REGION_FEES, {
            'I - Centro': 10,
            'II - Santo Antônio': 6,
            'III - Jucutuquara': 8,
            'IV - Maruípe': 6,
            'V - Praia do Canto': 10,
            'VI - Goiabeiras': 10,
            'VII - São Pedro': 2,
            'VIII - Jardim Camburi': 14,
            'IX - Jardim da Penha': 10,
        });
        assert.equal(VITORIA_NEIGHBORHOODS.length, 80);

        const expectedRegionCounts = {
            'I - Centro': 8,
            'II - Santo Antônio': 12,
            'III - Jucutuquara': 14,
            'IV - Maruípe': 12,
            'V - Praia do Canto': 9,
            'VI - Goiabeiras': 7,
            'VII - São Pedro': 10,
            'VIII - Jardim Camburi': 2,
            'IX - Jardim da Penha': 6,
        };
        const actualCounts = {};
        const seenNormalized = new Set();
        for (const row of VITORIA_NEIGHBORHOODS) {
            actualCounts[row.region] = (actualCounts[row.region] || 0) + 1;
            assert.equal(row.fee, REGION_FEES[row.region], `Taxa incorreta para ${row.neighborhood}`);
            const norm = normalizeLocationName(row.neighborhood);
            assert.equal(seenNormalized.has(norm), false, `Bairro duplicado no catálogo: ${row.neighborhood}`);
            seenNormalized.add(norm);
        }
        assert.deepEqual(actualCounts, expectedRegionCounts);

        // T1 (parte 2): Simulação idempotente da migration create-cities-and-delivery-fees
        let nextCityId = 1;
        let nextFeeId = 1;
        const dbCities = [];
        const dbFees = [];
        const createTableCalls = [];

        const mockQueryInterface = {
            async createTable(tableName) {
                createTableCalls.push(tableName);
            },
            async addIndex() {},
            sequelize: {
                async query(sql) {
                    if (sql.includes('FROM cities')) {
                        return [dbCities.map((c) => ({ ...c }))];
                    }
                    if (sql.includes('FROM delivery_fees')) {
                        return [dbFees.map((f) => ({ ...f }))];
                    }
                    return [[]];
                },
            },
            async bulkInsert(table, rows) {
                if (table === 'cities') {
                    for (const row of rows) {
                        dbCities.push({ id: nextCityId++, ...row });
                    }
                    return;
                }
                if (table === 'delivery_fees') {
                    for (const row of rows) {
                        dbFees.push({ id: nextFeeId++, ...row });
                    }
                }
            },
        };

        await migration.up(mockQueryInterface, {
            INTEGER: 'INTEGER',
            STRING: (len) => `STRING(${len})`,
            DECIMAL: (p, s) => `DECIMAL(${p},${s})`,
            DATE: 'DATE',
        });
        assert.deepEqual(createTableCalls, ['cities', 'delivery_fees']);
        assert.equal(dbCities.length, 2);
        assert.equal(dbFees.length, 80);
        const vitoriaId = dbCities.find((c) => c.name === 'Vitória').id;
        const vilaVelhaId = dbCities.find((c) => c.name === 'Vila Velha').id;
        assert.equal(dbFees.filter((f) => f.city_id === vitoriaId).length, 80);
        assert.equal(dbFees.filter((f) => f.city_id === vilaVelhaId).length, 0);

        // Segunda execução da migration não duplica cidades nem bairros
        await migration.up(mockQueryInterface, {
            INTEGER: 'INTEGER',
            STRING: (len) => `STRING(${len})`,
            DECIMAL: (p, s) => `DECIMAL(${p},${s})`,
            DATE: 'DATE',
        });
        assert.equal(dbCities.length, 2);
        assert.equal(dbFees.length, 80);

        // T2: Normalização ViaCEP <-> Planilha
        const catalogJoana = normalizeLocationName('JOANA D´ARC');
        assert.ok(buildNeighborhoodLookupCandidates("Joana D'Arc").includes(catalogJoana));
        assert.ok(buildNeighborhoodLookupCandidates('joana d’arc').includes(catalogJoana));
        assert.ok(buildNeighborhoodLookupCandidates('Joana Darc').includes(catalogJoana));

        const catalogMoscoso = normalizeLocationName('DO MOSCOSO');
        assert.ok(buildNeighborhoodLookupCandidates('Moscoso').includes(catalogMoscoso));

        const catalogDaPenha = normalizeLocationName('DA PENHA');
        const catalogJardimPenha = normalizeLocationName('JARDIM DA PENHA');
        const penhaCandidates = buildNeighborhoodLookupCandidates('Penha');
        assert.ok(penhaCandidates.includes(catalogDaPenha));
        assert.equal(penhaCandidates.includes(catalogJardimPenha), false);

        assert.equal(normalizeLocationName('São Pedro'), normalizeLocationName('SAO PEDRO'));

        // T3: Helper lookupCep com fetcher mockado
        const validViaCep = await lookupCep('29055-200', {
            fetcher: async (url) => {
                assert.equal(url, 'https://viacep.com.br/ws/29055200/json/');
                return {
                    ok: true,
                    status: 200,
                    async json() {
                        return {
                            cep: '29055-200',
                            logradouro: '<b>Rua Aleixo Netto</b>',
                            complemento: '',
                            bairro: 'Praia do Canto',
                            localidade: 'Vitória',
                            uf: 'es',
                        };
                    },
                };
            },
        });
        assert.deepEqual(validViaCep, {
            CEP: '29055200',
            cep: '29055-200',
            rua: 'Rua Aleixo Netto',
            bairro: 'Praia do Canto',
            cidade: 'Vitória',
            estado: 'ES',
            complemento: null,
        });

        await assert.rejects(() => lookupCep('123'), (err) => err.status === 400);
        await assert.rejects(() => lookupCep('00000000'), (err) => err.status === 400);

        await assert.rejects(
            () =>
                lookupCep('99999999', {
                    fetcher: async () => ({
                        ok: true,
                        status: 200,
                        async json() {
                            return { erro: true };
                        },
                    }),
                }),
            (err) => err.status === 404 && err.message.includes('CEP não encontrado')
        );

        await assert.rejects(
            () =>
                lookupCep('29010000', {
                    fetcher: async () => {
                        throw new Error('connect ETIMEDOUT');
                    },
                }),
            (err) => err.status === 503 && err.message.includes('ViaCEP temporariamente indisponível')
        );
    });

    it('Migration idempotente 20261201180000-sync-promocoes-menu.js move Yakisobas + 10 Hot para Promoções e insere os 4 combos diários preservando stock', async () => {
        const promoMigration = require('../src/migrations/20261201180000-sync-promocoes-menu.js');
        const { TARGET_ITEMS } = promoMigration;
        assert.equal(TARGET_ITEMS.length, 7);

        let nextId = 1;
        const dbRows = [
            {
                id: nextId++,
                name: 'Yakisoba Médio + 10 Hot Philadelphia',
                category: 'Yakisoba',
                price: 49,
                quantity: 1,
                stock: 19,
            },
            {
                id: nextId++,
                name: 'Yakisoba Grande + 10 Hot Philadelphia',
                category: 'Yakisoba',
                price: 61,
                quantity: 1,
                stock: 14,
            },
            {
                id: nextId++,
                name: 'Yakisoba Família + 10 Hot Philadelphia',
                category: 'Yakisoba',
                price: 83,
                quantity: 1,
                stock: 8,
            },
        ];
        const bulkInsertCalls = [];

        const mockQueryInterface = {
            sequelize: {
                async query(sql) {
                    if (sql.includes('SELECT id, name, category FROM menu_items')) {
                        return [dbRows.map((r) => ({ id: r.id, name: r.name, category: r.category }))];
                    }
                    return [[]];
                },
            },
            async bulkInsert(table, rows) {
                assert.equal(table, 'menu_items');
                bulkInsertCalls.push(rows);
                for (const row of rows) {
                    dbRows.push({ id: nextId++, ...row });
                }
            },
            async bulkUpdate(table, values, where) {
                assert.equal(table, 'menu_items');
                assert.equal(Object.prototype.hasOwnProperty.call(values, 'stock'), false);
                const target = dbRows.find((r) => r.id === where.id);
                if (target) Object.assign(target, values);
            },
        };

        await promoMigration.up(mockQueryInterface);
        assert.equal(bulkInsertCalls.length, 1);
        assert.equal(bulkInsertCalls[0].length, 4);
        assert.equal(dbRows.length, 7);
        assert.equal(dbRows[0].category, 'Promoções');
        assert.equal(dbRows[0].stock, 19);

        await promoMigration.up(mockQueryInterface);
        assert.equal(bulkInsertCalls.length, 1);
        assert.equal(dbRows.length, 7);
    });

    it('Validadores e middleware storeStatus: validateStoreStatusInput, validateDashboardQuery, is_preorder/preorder_note e checkStoreOpenForOrder', () => {
        const {
            validateStoreStatusInput,
            validateDashboardQuery,
            validateCreateOrderInput,
        } = require('../src/middlewares/inputValidator.js');
        const { createCheckStoreOpenForOrder } = require('../src/middlewares/storeStatus.js');

        const runMiddleware = (mw, req) =>
            new Promise((resolve) => {
                mw(req, {}, (err) => resolve({ req, err: err || null }));
            });

        return (async () => {
            const badStore = await runMiddleware(validateStoreStatusInput, { body: { is_open: 'sim' } });
            assert.equal(badStore.err?.status, 400);

            const okStore = await runMiddleware(validateStoreStatusInput, {
                body: { is_open: false, closed_message: '<b>Voltamos às 18h30</b>' },
            });
            assert.equal(okStore.err, null);
            assert.equal(okStore.req.body.is_open, false);
            assert.equal(okStore.req.body.closed_message, 'Voltamos às 18h30');

            const badPeriod = await runMiddleware(validateDashboardQuery, { query: { period: 'semana' } });
            assert.equal(badPeriod.err?.status, 400);

            const badDate = await runMiddleware(validateDashboardQuery, { query: { date: '2026-99-99' } });
            assert.equal(badDate.err?.status, 400);

            const okDash = await runMiddleware(validateDashboardQuery, {
                query: { period: '7d', date: '2026-12-01' },
            });
            assert.equal(okDash.err, null);
            assert.equal(okDash.req.dashboardFilter.period, '7d');
            assert.equal(okDash.req.dashboardFilter.date, '2026-12-01');

            const badPreorder = await runMiddleware(validateCreateOrderInput, {
                body: { order_items_id: 1, is_preorder: 'sim' },
            });
            assert.equal(badPreorder.err?.status, 400);

            const badPreNote = await runMiddleware(validateCreateOrderInput, {
                body: { order_items_id: 1, is_preorder: true, preorder_note: 'x'.repeat(256) },
            });
            assert.equal(badPreNote.err?.status, 400);

            const closedMw = createCheckStoreOpenForOrder({
                getStatusFn: async () => ({ is_open: false }),
                loadUserFn: async (req) => req.mockAuthUser,
            });

            const blockedUser = await runMiddleware(closedMw, {
                mockAuthUser: { id: 1, role: 'user' },
                body: { order_items_id: 1 },
            });
            assert.equal(blockedUser.err?.status, 403);
            assert.equal(blockedUser.err?.code, 'RESTAURANT_CLOSED');

            const allowedPreorder = await runMiddleware(closedMw, {
                mockAuthUser: { id: 1, role: 'user' },
                body: { order_items_id: 1, is_preorder: true },
            });
            assert.equal(allowedPreorder.err, null);

            const allowedAdmin = await runMiddleware(closedMw, {
                mockAuthUser: { id: 2, role: 'admin' },
                body: { order_items_id: 1 },
            });
            assert.equal(allowedAdmin.err, null);
        })();
    });

    it('Validadores e filtro temporal de busca (validateOrderQuery, validateCustomerQuery e virada da meia-noite sem MySQL)', async () => {
        const {
            validateOrderQuery,
            validateCustomerQuery,
            escapeSqlLike,
            extractOrderIdFromSearchTerm,
        } = require('../src/middlewares/inputValidator.js');
        const OrderServices = require('../src/services/OrderServices.js');

        const runMiddleware = (mw, req) =>
            new Promise((resolve) => {
                mw(req, {}, (err) => resolve({ req, err: err || null }));
            });

        assert.equal(escapeSqlLike('100%_a\\b'), '100\\%\\_a\\\\b');
        assert.equal(extractOrderIdFromSearchTerm('#42'), 42);
        assert.equal(extractOrderIdFromSearchTerm('42'), 42);
        assert.equal(extractOrderIdFromSearchTerm('João 42'), null);

        const okOrderSearch = await runMiddleware(validateOrderQuery, {
            query: {
                search: '  <b>João</b>  ',
                order_id: '#42',
                customer_name: 'Maria',
                date: '2026-12-06',
                include_history: 'false',
                scope: 'today',
            },
        });
        assert.equal(okOrderSearch.err, null);
        assert.equal(okOrderSearch.req.orderFilters.search, 'João');
        assert.equal(okOrderSearch.req.orderFilters.searchOrderId, null);
        assert.equal(okOrderSearch.req.orderFilters.orderId, 42);
        assert.equal(okOrderSearch.req.orderFilters.customerName, 'Maria');
        assert.equal(okOrderSearch.req.orderFilters.date, '2026-12-06');
        assert.equal(okOrderSearch.req.orderFilters.includeHistory, false);
        assert.equal(okOrderSearch.req.orderFilters.scope, 'today');

        const okOrderNumericSearch = await runMiddleware(validateOrderQuery, {
            query: { search: '#128', hours: '3.5' },
        });
        assert.equal(okOrderNumericSearch.err, null);
        assert.equal(okOrderNumericSearch.req.orderFilters.search, '#128');
        assert.equal(okOrderNumericSearch.req.orderFilters.searchOrderId, 128);
        assert.equal(okOrderNumericSearch.req.orderFilters.hours, 3.5);

        const okScopeHistory = await runMiddleware(validateOrderQuery, {
            query: { scope: 'history' },
        });
        assert.equal(okScopeHistory.err, null);
        assert.equal(okScopeHistory.req.orderFilters.scope, 'all');

        const invalidOrderQueries = [
            { hours: '0' },
            { hours: '-3' },
            { hours: 'abc' },
            { hours: '8761' },
            { date: '2026-02-30' },
            { date: 'invalido' },
            { date: '2026-12-06', hours: '3' },
            { include_history: 'true', scope: 'today' },
            { include_history: 'false', scope: 'all' },
            { order_id: '0' },
            { order_id: 'abc' },
            { scope: 'semana' },
            { search: ['a', 'b'] },
            { hours: ['1', '2'] },
        ];
        for (const badQuery of invalidOrderQueries) {
            const res = await runMiddleware(validateOrderQuery, { query: badQuery });
            assert.equal(res.err?.status, 400, `Esperava 400 para query ${JSON.stringify(badQuery)}`);
        }

        const okCustomerQuery = await runMiddleware(validateCustomerQuery, {
            query: { search: '#15', name: 'Maria', order_id: '15' },
        });
        assert.equal(okCustomerQuery.err, null);
        assert.equal(okCustomerQuery.req.customerFilters.search, '#15');
        assert.equal(okCustomerQuery.req.customerFilters.searchOrderId, 15);
        assert.equal(okCustomerQuery.req.customerFilters.name, 'Maria');
        assert.equal(okCustomerQuery.req.customerFilters.orderId, 15);

        for (const badCustQuery of [
            { order_id: 'abc' },
            { order_id: '0' },
            { search: ['a', 'b'] },
            { name: 'Ana', nome: 'Bia' },
        ]) {
            const res = await runMiddleware(validateCustomerQuery, { query: badCustQuery });
            assert.equal(res.err?.status, 400, `Esperava 400 para customerQuery ${JSON.stringify(badCustQuery)}`);
        }

        // Bug da virada da meia-noite: pedido das 22h00 do dia anterior consultado às 00h30 com janela de 3 horas
        const afterMidnightNow = new Date('2026-12-06T00:30:00.000-03:00');
        const order22hYesterday = new Date('2026-12-05T22:00:00.000-03:00');

        const threeHoursFilter = OrderServices.resolveOrderTimeFilter({ hours: 3 }, afterMidnightNow);
        assert.equal(threeHoursFilter.mode, 'hours');
        assert.equal(
            order22hYesterday >= threeHoursFilter.start && order22hYesterday <= threeHoursFilter.endInclusive,
            true,
            'Pedido de 22:00 do dia anterior deve aparecer às 00:30 com filtro hours=3'
        );

        const twoHoursFilter = OrderServices.resolveOrderTimeFilter({ hours: 2 }, afterMidnightNow);
        assert.equal(
            order22hYesterday >= twoHoursFilter.start,
            false,
            'Pedido de 22:00 (2h30 atrás) NÃO deve aparecer com filtro hours=2'
        );

        const defaultTodayFilter = OrderServices.resolveOrderTimeFilter({}, afterMidnightNow);
        assert.equal(defaultTodayFilter.mode, 'today');
        assert.equal(defaultTodayFilter.date, '2026-12-06');
        assert.equal(
            order22hYesterday >= defaultTodayFilter.start && order22hYesterday < defaultTodayFilter.endExclusive,
            false,
            'Listagem padrão do dia NÃO deve vazar pedido de ontem'
        );

        assert.equal(OrderServices.resolveOrderTimeFilter({ includeHistory: true }, afterMidnightNow).mode, 'all');
        assert.equal(OrderServices.resolveOrderTimeFilter({ scope: 'all' }, afterMidnightNow).mode, 'all');
        assert.equal(OrderServices.resolveOrderTimeFilter({ orderId: 42 }, afterMidnightNow).mode, 'all');
        assert.equal(
            OrderServices.resolveOrderTimeFilter({ search: '#42', searchOrderId: 42 }, afterMidnightNow).mode,
            'all'
        );
        assert.equal(
            OrderServices.resolveOrderTimeFilter({ orderId: 42, scope: 'today' }, afterMidnightNow).mode,
            'today'
        );
    });

    it('Full-Text Search (buildFullTextBooleanQuery e validateMenuQuery sem MySQL)', async () => {
        const {
            buildFullTextBooleanQuery,
            validateMenuQuery,
        } = require('../src/middlewares/inputValidator.js');

        const runMiddleware = (mw, req) =>
            new Promise((resolve) => {
                mw(req, {}, (err) => resolve({ req, err: err || null }));
            });

        assert.equal(typeof buildFullTextBooleanQuery, 'function');
        assert.equal(buildFullTextBooleanQuery('combinado especial'), '+combinado* +especial*');
        assert.equal(buildFullTextBooleanQuery('comb esp'), '+comb* +esp*');
        assert.equal(buildFullTextBooleanQuery('Bolinhas de Salmão'), '+bolinhas* +salmão*');
        assert.equal(buildFullTextBooleanQuery('Bolinhas com Salmão'), '+bolinhas* +salmão*');
        assert.equal(buildFullTextBooleanQuery('com'), '+com*');
        assert.equal(buildFullTextBooleanQuery('Mariana'), '+mariana*');
        assert.equal(buildFullTextBooleanQuery('a'), null);
        assert.equal(buildFullTextBooleanQuery('al'), null);
        assert.equal(buildFullTextBooleanQuery('de'), null);
        assert.equal(buildFullTextBooleanQuery('+ - > < ( ) ~ * " @ % _'), null);

        const okMenuText = await runMiddleware(validateMenuQuery, {
            query: { search: '  <b>combinado</b>  ', featured: 'true' },
        });
        assert.equal(okMenuText.err, null);
        assert.equal(okMenuText.req.menuFilters.featuredOnly, true);
        assert.equal(okMenuText.req.menuFilters.search, 'combinado');
        assert.equal(okMenuText.req.menuFilters.searchItemId, null);

        const okMenuAlias = await runMiddleware(validateMenuQuery, {
            query: { q: 'salmao' },
        });
        assert.equal(okMenuAlias.err, null);
        assert.equal(okMenuAlias.req.menuFilters.search, 'salmao');

        const okMenuHashId = await runMiddleware(validateMenuQuery, {
            query: { search: '#4' },
        });
        assert.equal(okMenuHashId.err, null);
        assert.equal(okMenuHashId.req.menuFilters.search, '#4');
        assert.equal(okMenuHashId.req.menuFilters.searchItemId, 4);

        for (const badMenuQuery of [
            { search: ['a', 'b'] },
            { search: 'salmao', q: 'atum' },
            { search: '<script></script>' },
            { search: 'a'.repeat(121) },
        ]) {
            const res = await runMiddleware(validateMenuQuery, { query: badMenuQuery });
            assert.equal(res.err?.status, 400, `Esperava 400 para menuQuery ${JSON.stringify(badMenuQuery)}`);
        }
    });

    it('Regra de peças Hot (5 em 5 por sabor em unitRules e OrderController sem MySQL)', async () => {
        const {
            HOT_UNIT_STEP,
            DEFAULT_UNIT_STEP,
            isHotUnit,
            getUnitQuantityStep,
            formatHotUnitStepError,
        } = require('../src/cfg/unitRules.js');
        const OrderController = require('../src/controller/OrderController.js');

        assert.equal(HOT_UNIT_STEP, 5);
        assert.equal(DEFAULT_UNIT_STEP, 1);
        assert.equal(isHotUnit({ category: 'Hot', name: 'Hot Salmão' }), true);
        assert.equal(isHotUnit({ category: 'Hot Especial', name: 'Salmão Alho-Poró' }), true);
        assert.equal(isHotUnit({ category: 'Hots', name: 'Filadélfia' }), true);
        assert.equal(isHotUnit({ category: 'Especial', name: 'Hot Banana' }), true);
        assert.equal(isHotUnit({ category: 'Sushi', name: 'Sushi Salmão' }), false);
        assert.equal(getUnitQuantityStep({ category: 'Hot', name: 'Hot Skin' }), 5);
        assert.equal(getUnitQuantityStep({ category: 'Sushi', name: 'Sushi Salmão' }), 1);
        assert.equal(
            formatHotUnitStepError('Hot Salmão', 3),
            'Peças Hot devem ser pedidas de 5 em 5 unidades. "Hot Salmão" recebeu 3 unidade(s).'
        );

        const origCustomerFindByPk = dataSource.Customer.findByPk;
        const origUnitFindAll = dataSource.Unit.findAll;
        const origTransaction = dataSource.sequelize.transaction;

        try {
            dataSource.Customer.findByPk = async (id) => ({ id, cpf: '123', role: 'user' });
            dataSource.Unit.findAll = async ({ where }) => {
                const catalogo = [
                    { id: 1, category: 'Sushi', name: 'Sushi Salmão', price: 3.0 },
                    { id: 25, category: 'Hot', name: 'Hot Salmão', price: 3.1 },
                    { id: 26, category: 'Hot', name: 'Hot Skin', price: 3.1 },
                ];
                return catalogo.filter((u) => where.id.includes(u.id));
            };
            dataSource.sequelize.transaction = async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } });

            const ctrl = new OrderController({ botClient: {} });
            ctrl.entityService = {
                createRegistry: async (payload) => ({
                    id: 99,
                    ...payload,
                    toJSON() {
                        return { id: 99, ...payload };
                    },
                }),
            };

            const runCreate = async (unitItems) => {
                let errCaptured = null;
                let statusCode = null;
                await ctrl.createData(
                    {
                        authUser: { id: 10, role: 'user' },
                        body: { unit_items: unitItems, payment_method: 'Pix' },
                    },
                    {
                        status(code) {
                            statusCode = code;
                            return this;
                        },
                        json() {
                            return this;
                        },
                    },
                    (err) => {
                        errCaptured = err;
                    }
                );
                return { err: errCaptured, statusCode };
            };

            // Rejeita 1x, 3x e 3+2 em sabores diferentes
            for (const badItems of [
                [{ unit_id: 25, quantity: 1 }],
                [{ unit_id: 25, quantity: 3 }],
                [
                    { unit_id: 25, quantity: 3 },
                    { unit_id: 26, quantity: 2 },
                ],
            ]) {
                const r = await runCreate(badItems);
                assert.equal(r.err?.status, 400);
                assert.ok(r.err?.message.includes('5 em 5 unidades'));
            }

            // Aceita 5x e aceita 2+3 do mesmo unit_id
            const okSingle = await runCreate([
                { unit_id: 1, quantity: 1 },
                { unit_id: 25, quantity: 5 },
            ]);
            assert.equal(okSingle.err, null);
            assert.equal(okSingle.statusCode, 201);

            const okAgg = await runCreate([
                { unit_id: 25, quantity: 2 },
                { unit_id: 25, quantity: 3 },
            ]);
            assert.equal(okAgg.err, null);
            assert.equal(okAgg.statusCode, 201);
        } finally {
            dataSource.Customer.findByPk = origCustomerFindByPk;
            dataSource.Unit.findAll = origUnitFindAll;
            dataSource.sequelize.transaction = origTransaction;
        }
    });

    it('deve validar createOtpLimiter, isAuthPublicRoute para rotas /auth/* e cooldown anti-enumeração de 60s por telefone', async () => {
        const express = require('express');
        const http = require('node:http');
        const {
            createOtpLimiter,
            createWriteLimiter,
            isAuthPublicRoute,
        } = require('../src/middlewares/security.js');
        const {
            checkAndTouchOtpCooldown,
            isOtpOnCooldown,
            resetOtpCooldownStore,
        } = require('../src/cfg/otpCooldown.js');

        // 1) isAuthPublicRoute inclui /auth/forgot-password e /auth/reset-password (evitando consumo duplo no writeLimiter)
        assert.equal(
            isAuthPublicRoute({ method: 'POST', path: '/auth/forgot-password' }),
            true
        );
        assert.equal(
            isAuthPublicRoute({ method: 'POST', path: '/auth/reset-password' }),
            true
        );
        assert.equal(
            isAuthPublicRoute({ method: 'POST', path: '/auth/soft-account/check' }),
            true
        );
        assert.equal(
            isAuthPublicRoute({ method: 'POST', path: '/auth/soft-account/request-otp' }),
            true
        );
        assert.equal(
            isAuthPublicRoute({ method: 'POST', path: '/auth/soft-account/verify-otp' }),
            true
        );

        // 2) createOtpLimiter limita rajada por IP com 429
        const miniApp = express();
        miniApp.use(createWriteLimiter());
        miniApp.post('/auth/forgot-password', createOtpLimiter({ limit: 2 }), (req, res) => {
            res.status(200).json({ ok: true });
        });
        miniApp.use((err, req, res, _next) => {
            res.status(err.status || 500).json({ msg: err.message, status: err.status || 500 });
        });

        const srv = http.createServer(miniApp);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        try {
            const url = `http://127.0.0.1:${srv.address().port}`;
            const r1 = await fetch(`${url}/auth/forgot-password`, { method: 'POST' });
            const r2 = await fetch(`${url}/auth/forgot-password`, { method: 'POST' });
            const r3 = await fetch(`${url}/auth/forgot-password`, { method: 'POST' });
            assert.equal(r1.status, 200);
            assert.equal(r2.status, 200);
            assert.equal(r3.status, 429);
        } finally {
            await new Promise((resolve) => srv.close(resolve));
        }

        // 3) Cooldown de 60s por telefone normalizado sem enumeração
        resetOtpCooldownStore();
        assert.equal(isOtpOnCooldown('55998877665', 1000), false);
        assert.equal(checkAndTouchOtpCooldown('55998877665', 1000).allowed, true);
        assert.equal(checkAndTouchOtpCooldown('55998877665', 30000).allowed, false);
        assert.equal(checkAndTouchOtpCooldown('55998877665', 62000).allowed, true);
        resetOtpCooldownStore();
    });

    it('deve validar engine storeSchedule (horários padrão 18:30-22:30, múltiplos turnos, virada meia-noite e sobreposições)', () => {
        const {
            DEFAULT_BUSINESS_HOURS,
            cloneDefaultBusinessHours,
            validateBusinessHours,
            isOpenBySchedule,
            computeNextTransition,
        } = require('../src/cfg/storeSchedule.js');

        assert.equal(Object.keys(DEFAULT_BUSINESS_HOURS).length, 7);
        assert.equal(isOpenBySchedule(DEFAULT_BUSINESS_HOURS, new Date('2026-12-08T18:29:00.000-03:00')), false);
        assert.equal(isOpenBySchedule(DEFAULT_BUSINESS_HOURS, new Date('2026-12-08T18:30:00.000-03:00')), true);
        assert.equal(isOpenBySchedule(DEFAULT_BUSINESS_HOURS, new Date('2026-12-08T22:29:00.000-03:00')), true);
        assert.equal(isOpenBySchedule(DEFAULT_BUSINESS_HOURS, new Date('2026-12-08T22:30:00.000-03:00')), false);

        const custom = cloneDefaultBusinessHours();
        custom['2'] = {
            enabled: true,
            shifts: [
                { open: '11:00', close: '14:30' },
                { open: '18:30', close: '22:30' },
            ],
        };
        custom['5'] = {
            enabled: true,
            shifts: [{ open: '18:30', close: '01:00' }],
        };
        assert.equal(validateBusinessHours(custom).error, undefined);
        assert.equal(isOpenBySchedule(custom, new Date('2026-12-08T12:15:00.000-03:00')), true);
        assert.equal(isOpenBySchedule(custom, new Date('2026-12-08T15:00:00.000-03:00')), false);
        assert.equal(isOpenBySchedule(custom, new Date('2026-12-12T00:45:00.000-03:00')), true);
        assert.equal(isOpenBySchedule(custom, new Date('2026-12-12T01:00:00.000-03:00')), false);

        // Próxima transição de fechamento após 17:00 na terça deve ser 22:30 (ou próximo fechamento = false)
        const nextClose = computeNextTransition(custom, new Date('2026-12-08T17:00:00.000-03:00'), false);
        assert.ok(nextClose instanceof Date);
        assert.equal(nextClose.toISOString(), new Date('2026-12-08T22:30:00.000-03:00').toISOString());

        // Rejeita dia habilitado sem turnos e turnos sobrepostos
        const emptyEnabled = cloneDefaultBusinessHours();
        emptyEnabled['0'] = { enabled: true, shifts: [] };
        assert.ok(validateBusinessHours(emptyEnabled).error);

        const overlap = cloneDefaultBusinessHours();
        overlap['3'] = {
            enabled: true,
            shifts: [
                { open: '18:00', close: '21:00' },
                { open: '20:30', close: '23:00' },
            ],
        };
        assert.ok(validateBusinessHours(overlap).error);
    });

    it('deve validar valor completo de múltiplos pagamentos e calcular troco líquido em Dinheiro (validateAndNormalizeOrderPayments)', async () => {
        const {
            validateAndNormalizeOrderPayments,
            CashRegisterServices,
        } = require('../src/services/CashRegisterServices.js');

        // 1) Bloqueia soma inferior ao total do pedido
        assert.throws(
            () => validateAndNormalizeOrderPayments([{ payment_method: 'Pix', amount: 40 }], 100),
            /inferior ao valor total/i
        );
        assert.throws(
            () =>
                validateAndNormalizeOrderPayments(
                    [
                        { payment_method: 'Pix', amount: 40 },
                        { payment_method: 'Dinheiro', amount: 50 },
                    ],
                    100
                ),
            /inferior ao valor total/i
        );

        // 2) Bloqueia excesso quando só há meios eletrônicos ou quando os eletrônicos sozinhos já passam do total
        assert.throws(
            () =>
                validateAndNormalizeOrderPayments(
                    [
                        { payment_method: 'Pix', amount: 60 },
                        { payment_method: 'Cartão Crédito', amount: 50 },
                    ],
                    100
                ),
            /pagamentos eletrônicos excede/i
        );
        assert.throws(
            () =>
                validateAndNormalizeOrderPayments(
                    [
                        { payment_method: 'Pix', amount: 110 },
                        { payment_method: 'Dinheiro', amount: 10 },
                    ],
                    100
                ),
            /pagamentos eletrônicos excede/i
        );

        // 3) Aceita pagamento misto exato
        const exato = validateAndNormalizeOrderPayments(
            [
                { payment_method: 'Pix', amount: 45 },
                { payment_method: 'Cartão Débito', amount: 55 },
            ],
            100
        );
        assert.equal(exato.totalPaid, 100);
        assert.equal(exato.changeAmount, 0);
        assert.equal(exato.normalizedPayments.length, 2);

        // 4) Aceita pagamento misto com Dinheiro vindo primeiro no array e calcula troco líquido correto
        const mistoComTroco = validateAndNormalizeOrderPayments(
            [
                { payment_method: 'Dinheiro', amount: 100 },
                { payment_method: 'Pix', amount: 50 },
            ],
            120
        );
        assert.equal(mistoComTroco.totalPaid, 150);
        assert.equal(mistoComTroco.changeAmount, 30);
        assert.deepEqual(
            mistoComTroco.normalizedPayments.map((p) => ({ method: p.payment_method, amount: p.amount })),
            [
                { method: 'Dinheiro', amount: 70 },
                { method: 'Pix', amount: 50 },
            ]
        );

        // 5) recordOrderPaymentsIfOpen grava valor líquido correto no caixa mesmo com Dinheiro antes de Pix
        let createdBulk = [];
        const fakeDb = {
            Cash_register: {
                findOne: async () => ({ id: 1, status: 'open' }),
            },
            Cash_movement: {
                findAll: async () => [],
                bulkCreate: async (rows) => {
                    createdBulk = rows;
                    return rows;
                },
            },
            sequelize: {
                transaction: async (cb) => cb({ LOCK: { UPDATE: 'UPDATE' } }),
            },
        };
        const cashSvc = new CashRegisterServices(fakeDb);
        await cashSvc.recordOrderPaymentsIfOpen({
            order: { id: 999, total_amount: 120, payment_method: 'Dinheiro', paid: true },
            payments: [
                { payment_method: 'Dinheiro', amount: 100 },
                { payment_method: 'Pix', amount: 50 },
            ],
            createdByName: 'Admin',
        });
        assert.equal(createdBulk.length, 2);
        assert.equal(createdBulk[0].payment_method, 'Dinheiro');
        assert.equal(createdBulk[0].amount, 70);
        assert.equal(createdBulk[1].payment_method, 'Pix');
        assert.equal(createdBulk[1].amount, 50);
    });

    it('deve validar e calcular desconto em R$ e % no fechamento (discountRules, migration idempotente e validadores)', async () => {
        const {
            normalizeDiscountType,
            resolveOrderDiscount,
        } = require('../src/cfg/discountRules.js');
        const {
            validateCreateOrderInput,
            validateUpdateOrderInput,
            validateCloseTableInput,
        } = require('../src/middlewares/inputValidator.js');
        const discountMigration = require('../src/migrations/20261210190000-add-discount-amount-to-orders.js');

        // 1) Normalização de tipos
        assert.equal(normalizeDiscountType('amount'), 'amount');
        assert.equal(normalizeDiscountType('R$'), 'amount');
        assert.equal(normalizeDiscountType('percent'), 'percent');
        assert.equal(normalizeDiscountType('%'), 'percent');
        assert.equal(normalizeDiscountType('invalido'), null);

        // 2) % incide exclusivamente sobre subtotal dos itens (sem comer taxa do motoboy)
        const deliveryPercent = resolveOrderDiscount({
            itemsSubtotal: 100,
            deliveryFee: 10,
            discountType: 'percent',
            discountValue: 10,
        });
        assert.equal(deliveryPercent.discountAmount, 10);
        assert.equal(deliveryPercent.finalTotalAmount, 100);

        // 3) Desconto fixo em R$
        const fixedRes = resolveOrderDiscount({
            itemsSubtotal: 80,
            deliveryFee: 0,
            discountType: 'amount',
            discountValue: 15,
        });
        assert.equal(fixedRes.discountAmount, 15);
        assert.equal(fixedRes.finalTotalAmount, 65);

        // 4) Bloqueios de limite (< R$ 0,01, > 100%, negativo)
        assert.throws(
            () => resolveOrderDiscount({ itemsSubtotal: 80, deliveryFee: 0, discountType: 'amount', discountValue: 80 }),
            (err) => err.status === 400 && /mínimo R\$ 0,01/i.test(err.message)
        );
        assert.throws(
            () => resolveOrderDiscount({ itemsSubtotal: 80, deliveryFee: 0, discountType: 'percent', discountValue: 100 }),
            (err) => err.status === 400 && /mínimo R\$ 0,01/i.test(err.message)
        );
        assert.throws(
            () => resolveOrderDiscount({ itemsSubtotal: 80, deliveryFee: 0, discountType: 'percent', discountValue: 150 }),
            (err) => err.status === 400 && /entre 0% e 100%/i.test(err.message)
        );
        assert.throws(
            () => resolveOrderDiscount({ itemsSubtotal: 80, deliveryFee: 0, discountType: 'amount', discountValue: -5 }),
            (err) => err.status === 400 && /desconto inválido/i.test(err.message)
        );

        // 5) Validadores HTTP sanitizam strings 'R$ 15,50' e '10%' em POST/PUT /pedidos e fechar mesa
        const runMw = (mw, body) => {
            const req = { body };
            let capturedErr = null;
            mw(req, {}, (err) => { capturedErr = err || null; });
            return { req, err: capturedErr };
        };
        const c1 = runMw(validateCreateOrderInput, {
            order_items: [{ menu_item_id: 1, quantity: 1 }],
            payment_method: 'Pix',
            discount_type: '%',
            discount_value: '10%',
        });
        assert.equal(c1.err, null);
        assert.equal(c1.req.body.discount_type, 'percent');
        assert.equal(c1.req.body.discount_value, 10);

        const u1 = runMw(validateUpdateOrderInput, {
            discount_type: 'amount',
            discount_value: 'R$ 15,50',
        });
        assert.equal(u1.err, null);
        assert.equal(u1.req.body.discount_type, 'amount');
        assert.equal(u1.req.body.discount_value, 15.5);

        const cl1 = runMw(validateCloseTableInput, {
            payment_method: 'Pix',
            discount_type: 'percent',
            discount_value: 15,
        });
        assert.equal(cl1.err, null);
        assert.equal(cl1.req.body.discount_type, 'percent');
        assert.equal(cl1.req.body.discount_value, 15);

        const badNeg = runMw(validateCloseTableInput, {
            payment_method: 'Pix',
            discount_type: 'amount',
            discount_value: -10,
        });
        assert.equal(badNeg.err && badNeg.err.status, 400);

        // 6) Migration 20261210190000 é idempotente
        const cols = {};
        let addCalls = 0;
        const fakeQi = {
            describeTable: async () => ({ ...cols }),
            addColumn: async (_tbl, name, def) => {
                addCalls += 1;
                cols[name] = def;
            },
            removeColumn: async (_tbl, name) => {
                delete cols[name];
            },
        };
        const fakeSeq = { DECIMAL: (p, s) => `DECIMAL(${p},${s})` };
        await discountMigration.up(fakeQi, fakeSeq);
        await discountMigration.up(fakeQi, fakeSeq);
        assert.equal(addCalls, 1);
        assert.ok(cols.discount_amount);
        await discountMigration.down(fakeQi);
        assert.equal(cols.discount_amount, undefined);
    });

    it('BOT-DEDUP-01 (offline): deduplicação em memória no bot/serviço, trava in_progress contra manual:true, /acompanhar-whatsapp e reabertura de comanda paga no Caixa', async () => {
        const whatsappMod = require('../src/cfg/whatsappWeb.js');
        const OrderServices = require('../src/services/OrderServices.js');
        const {
            acquireDispatchLock,
            hasActiveOrSentDispatchLock,
        } = require('../src/services/OrderDispatchLockServices.js');
        const { dispatchOrderWhatsApp } = require('../src/services/OrderWhatsAppServices.js');

        // 1) whatsappWeb.js deve exportar clearWhatsAppDedupCache e deduplicar chamadas concorrentes/sequenciais e retry pós-timeout
        assert.equal(typeof whatsappMod.clearWhatsAppDedupCache, 'function');
        assert.equal(typeof hasActiveOrSentDispatchLock, 'function');
        whatsappMod.clearWhatsAppDedupCache();

        const origGetOrder = OrderServices.prototype.getOrderWithDetailsById;
        const origSendMessage = whatsappMod.bot.sendMessage;
        const origGetNumberId = whatsappMod.bot.getNumberId;
        const origInfo = whatsappMod.bot.info;
        const origPupPage = whatsappMod.bot.pupPage;
        const sendCalls = [];

        try {
            whatsappMod.bot.info = { wid: { _serialized: '5527999999999@c.us' } };
            whatsappMod.bot.pupPage = {};
            whatsappMod.bot.emit('ready');
            whatsappMod.bot.getNumberId = async (digits) => ({ _serialized: `${digits}@c.us` });
            whatsappMod.bot.sendMessage = async (chatId, text, opts) => {
                await new Promise((r) => setTimeout(r, 25));
                sendCalls.push({ chatId, text, opts });
                return { id: { _serialized: `dedup-msg-${sendCalls.length}` }, body: text };
            };
            OrderServices.prototype.getOrderWithDetailsById = async (orderId) => ({
                id: Number(orderId),
                order_date: new Date('2026-12-10T20:00:00.000-03:00'),
                total_amount: 48.0,
                delivery_fee: 10.0,
                discount_amount: 0,
                order_type: 'delivery',
                delivery_address: 'Rua Aleixo Netto, 10 - Praia do Canto, Vitória/ES',
                status: 'Confirmado',
                payment_method: 'Pix',
                Customer: { id: 701, name: 'Cliente Dedup', phone: '27999112233' },
                order_items: [
                    {
                        quantity: 1,
                        unit_price: 38.0,
                        subtotal: 38.0,
                        menuItem: { name: 'Yakisoba Clássico', price: 38.0 },
                    },
                ],
                unit_items: [],
            });

            // (a) Duas chamadas concorrentes + 1 sequencial imediata para o mesmo pedido -> apenas 1 sendMessage
            const [resA, resB] = await Promise.all([
                whatsappMod.sendCustomerOrder(7001),
                whatsappMod.sendCustomerOrder(7001),
            ]);
            assert.equal(sendCalls.length, 1, 'Chamadas concorrentes para mesmo orderId devem enviar 1 única mensagem');
            assert.equal(resA.orderId, 7001);
            assert.equal(resB.orderId, 7001);

            const resSeq = await whatsappMod.sendCustomerOrder(7001);
            assert.equal(sendCalls.length, 1, 'Chamada sequencial dentro da janela de deduplicação não deve reenviar');
            assert.equal(resSeq.deduplicated, true);

            // (b) forceResend: true ou skipDedup: true permite reenvio manual explícito
            await whatsappMod.sendCustomerOrder(7001, { forceResend: true });
            assert.equal(sendCalls.length, 2, 'Reenvio manual com forceResend:true deve enviar nova mensagem');

            // (c) Timeout 504 ambíguo em sendMessage protege retry imediato sem duplicar
            whatsappMod.clearWhatsAppDedupCache();
            let timeoutCalls = 0;
            whatsappMod.bot.sendMessage = async () => {
                timeoutCalls += 1;
                const err = new Error('Tempo esgotado ao enviar mensagem no WhatsApp.');
                err.status = 504;
                throw err;
            };
            await assert.rejects(
                () => whatsappMod.sendCustomerOrder(7002),
                (err) => err && err.status === 504
            );
            const resAfterTimeout = await whatsappMod.sendCustomerOrder(7002);
            assert.equal(timeoutCalls, 1, 'Retry imediato após timeout 504 ambíguo deve ser deduplicado sem reenviar');
            assert.equal(resAfterTimeout.deduplicated, true);
        } finally {
            OrderServices.prototype.getOrderWithDetailsById = origGetOrder;
            whatsappMod.bot.sendMessage = origSendMessage;
            whatsappMod.bot.getNumberId = origGetNumberId;
            whatsappMod.bot.info = origInfo;
            whatsappMod.bot.pupPage = origPupPage;
            whatsappMod.clearWhatsAppDedupCache();
        }

        // 2) OrderDispatchLockServices.acquireDispatchLock deve bloquear in_progress recente mesmo com manual: true
        const fakeExistingLock = {
            order_id: 7003,
            channel: 'whatsapp',
            event_type: 'confirmation',
            status: 'in_progress',
            attempts: 1,
            locked_at: new Date(),
            update: async () => {
                throw new Error('Não deveria sobrescrever lock in_progress ativo');
            },
        };
        const fakeDbLock = {
            Order_dispatch_lock: {
                create: async () => {
                    const err = new Error('Duplicate');
                    err.name = 'SequelizeUniqueConstraintError';
                    throw err;
                },
                findOne: async () => fakeExistingLock,
            },
            sequelize: {
                transaction: async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } }),
            },
        };
        const lockAuto = await acquireDispatchLock(7003, 'whatsapp', 'confirmation', {
            manual: false,
            db: fakeDbLock,
        });
        assert.equal(lockAuto.acquired, false);
        assert.equal(lockAuto.reason, 'in_progress');

        const lockManual = await acquireDispatchLock(7003, 'whatsapp', 'confirmation', {
            manual: true,
            db: fakeDbLock,
        });
        assert.equal(lockManual.acquired, false, 'manual:true também não pode furar um lock in_progress ativo');
        assert.equal(lockManual.reason, 'in_progress');

        // 3) OrderWhatsAppServices.dispatchOrderWhatsApp com Order_dispatch_lock ausente deduplica concorrentes em memória
        const origLockModel = dataSource.Order_dispatch_lock;
        const origOrderFindByPk = dataSource.Order.findByPk;
        const origOrderUpdate = dataSource.Order.update;
        let fakeBotCalls = 0;
        try {
            dataSource.Order_dispatch_lock = null;
            dataSource.Order.findByPk = async (id) => ({
                id: Number(id),
                status: 'Confirmado',
                courier_name: null,
                order_type: 'delivery',
                whatsapp_status: 'pending',
                Customer: { id: 10, phone: '27999112233' },
            });
            dataSource.Order.update = async () => [1];
            const fakeBotClient = {
                getHealth: async () => ({ botReady: true }),
                sendCustomerOrder: async (oid) => {
                    fakeBotCalls += 1;
                    await new Promise((r) => setTimeout(r, 25));
                    return { orderId: oid, chatId: '5527999112233@c.us' };
                },
            };
            const [d1, d2] = await Promise.all([
                dispatchOrderWhatsApp(7004, 'confirmation', { botClient: fakeBotClient }),
                dispatchOrderWhatsApp(7004, 'confirmation', { botClient: fakeBotClient }),
            ]);
            assert.equal(fakeBotCalls, 1, 'Fallback em memória deve deduplicar chamadas concorrentes quando tabela de lock estiver indisponível');
            assert.equal(d1.ok, true);
            assert.equal(d2.ok, true);
            assert.equal(Boolean(d1.deduplicated || d2.deduplicated), true);
        } finally {
            dataSource.Order_dispatch_lock = origLockModel;
            dataSource.Order.findByPk = origOrderFindByPk;
            dataSource.Order.update = origOrderUpdate;
        }

        // 4) OrderController.trackOrderViaWhatsApp não reenvia se confirmation já foi 'sent'
        const origTrackLockModel = dataSource.Order_dispatch_lock;
        let trackBotCalls = 0;
        try {
            dataSource.Order_dispatch_lock = {
                findOne: async ({ where }) => {
                    if (where && where.event_type === 'confirmation') {
                        return { status: 'sent', locked_at: new Date() };
                    }
                    return null;
                },
            };
            const ctrlTrack = new OrderController({
                botClient: {
                    sendCustomerOrder: async () => {
                        trackBotCalls += 1;
                        return { orderId: 7005, chatId: '5527@c.us' };
                    },
                },
            });
            ctrlTrack.entityService = {
                getOrderWithDetailsById: async () => ({ id: 7005, status: 'Confirmado' }),
            };
            let trackStatus = null;
            let trackBody = null;
            const fakeRes = {
                status(code) {
                    trackStatus = code;
                    return this;
                },
                json(payload) {
                    trackBody = payload;
                    return this;
                },
            };
            let trackErr = null;
            await ctrlTrack.trackOrderViaWhatsApp(
                { params: { id: '7005' }, user: { id: 10, role: 'user' } },
                fakeRes,
                (err) => {
                    trackErr = err;
                }
            );
            assert.equal(trackErr, null);
            assert.equal(trackStatus, 200);
            assert.equal(trackBody && trackBody.skipped, true);
            assert.equal(trackBotCalls, 0, 'trackOrderViaWhatsApp não deve reenviar quando confirmation já está sent');
        } finally {
            dataSource.Order_dispatch_lock = origTrackLockModel;
        }

        // 5) OrderController.updateData reabrindo pedido já pago: estorna movimentações antigas e grava novo total líquido (e bloqueia 409 com caixa fechado)
        const origSeqTx = dataSource.sequelize.transaction;
        const origOrderFindPk = dataSource.Order.findByPk;
        const origOrderItemFindAll = dataSource.Order_item.findAll;
        const origOrderItemDestroy = dataSource.Order_item.destroy;
        const origOrderItemBulkCreate = dataSource.Order_item.bulkCreate;
        const origOrderUnitFindAll = dataSource.Order_unit_item.findAll;
        const origMenuItemFindAll = dataSource.Menu_item.findAll;
        const origMenuItemFindByPk = dataSource.Menu_item.findByPk;
        try {
            const reversedIds = [];
            const recordedCalls = [];
            let cashOpen = true;

            dataSource.sequelize.transaction = async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } });
            dataSource.Order.findByPk = async () => ({
                id: 7006,
                customer_id: 20,
                status: 'Confirmado',
                order_type: 'delivery',
                delivery_fee: 10,
                delivery_fee_to_be_arranged: false,
                discount_amount: 0,
                total_amount: 48,
                payment_method: 'Pix',
                paid: true,
                paid_at: new Date(),
                address_id: 1,
                delivery_address: 'Rua Aleixo, 10',
            });
            dataSource.Order_item.findAll = async () => [
                { menu_item_id: 2, quantity: 1, unit_price: 38, subtotal: 38, notes: null },
            ];
            dataSource.Order_item.destroy = async () => 1;
            dataSource.Order_item.bulkCreate = async (rows) =>
                rows.map((r) => ({ ...r, toJSON: () => ({ ...r }) }));
            dataSource.Order_unit_item.findAll = async () => [];
            const menuCatalog = {
                2: { id: 2, name: 'Yakisoba Clássico', price: 38, stock: 20, update: async () => {} },
                3: { id: 3, name: 'Temaki Salmão', price: 29.5, stock: 20, update: async () => {} },
            };
            dataSource.Menu_item.findAll = async ({ where }) =>
                (where && where.id ? where.id : []).map((mid) => menuCatalog[mid]).filter(Boolean);
            dataSource.Menu_item.findByPk = async (mid) => menuCatalog[mid] || null;

            const ctrlReopen = new OrderController({ botClient: {} });
            ctrlReopen.entityService = { updateRegistry: async () => [1] };
            ctrlReopen._triggerAdditionPrint = () => {};
            ctrlReopen._triggerAutoPrint = () => {};
            ctrlReopen.cashRegisterServices = {
                requireOpenCashRegister: async () => {
                    if (!cashOpen) {
                        const BaseError = require('../src/errors/BaseError.js');
                        throw new BaseError('Abra o caixa antes de registrar pagamentos ou fechar contas.', 409);
                    }
                    return { id: 99 };
                },
                reverseOrderMovements: async (orderId) => {
                    reversedIds.push(orderId);
                    return 1;
                },
                recordOrderPaymentsIfOpen: async (payload) => {
                    recordedCalls.push(payload);
                    return [{ id: 1 }];
                },
            };

            let reopenStatus = null;
            let reopenBody = null;
            let reopenErr = null;
            const reqReopen = {
                params: { id: '7006' },
                user: { id: 1, role: 'admin', name: 'Admin Teste' },
                body: {
                    order_items: [
                        { menu_item_id: 2, quantity: 1 },
                        { menu_item_id: 3, quantity: 1 },
                    ],
                    paid: true,
                    payment_method: 'Pix',
                    require_open_cash_register: true,
                    payments: [
                        { payment_method: 'Pix', amount: 48 },
                        { payment_method: 'Dinheiro', amount: 30 },
                    ],
                },
            };
            const resReopen = {
                status(c) {
                    reopenStatus = c;
                    return this;
                },
                json(b) {
                    reopenBody = b;
                    return this;
                },
            };
            await ctrlReopen.updateData(reqReopen, resReopen, (e) => {
                reopenErr = e;
            });
            assert.equal(reopenErr, null);
            assert.equal(reopenStatus, 200);
            assert.equal(Number(reopenBody.total_amount), 77.5);
            assert.deepEqual(reversedIds, [7006], 'Reabertura de pedido já pago deve estornar movimentações antigas no caixa');
            assert.equal(recordedCalls.length, 1, 'Reabertura de pedido já pago deve gravar novos pagamentos consolidados no caixa');
            assert.equal(Number(recordedCalls[0].order.total_amount), 77.5);

            // Com caixa fechado -> 409
            cashOpen = false;
            let closedErr = null;
            await ctrlReopen.updateData(reqReopen, resReopen, (e) => {
                closedErr = e;
            });
            assert.ok(closedErr && closedErr.status === 409, 'Recobrança com caixa fechado deve retornar 409');
        } finally {
            dataSource.sequelize.transaction = origSeqTx;
            dataSource.Order.findByPk = origOrderFindPk;
            dataSource.Order_item.findAll = origOrderItemFindAll;
            dataSource.Order_item.destroy = origOrderItemDestroy;
            dataSource.Order_item.bulkCreate = origOrderItemBulkCreate;
            dataSource.Order_unit_item.findAll = origOrderUnitFindAll;
            dataSource.Menu_item.findAll = origMenuItemFindAll;
            dataSource.Menu_item.findByPk = origMenuItemFindByPk;
        }
    });

    it('REG-072 (offline): PDV/mesa sem pagamento nasce com "Não confirmada" (paid:false), adicionar item em pedido pago marca paid:false preservando Caixa e quitação posterior não duplica', async () => {
        const {
            validateCreateOrderInput,
            validateUpdateOrderInput,
            ALLOWED_PAYMENT_METHODS,
        } = require('../src/middlewares/inputValidator.js');

        // 1) 'Não confirmada' permitida; PDV sem payment_method assume 'Não confirmada'; null explícito continua 400
        assert.ok(ALLOWED_PAYMENT_METHODS.includes('Não confirmada'));
        const runMw = (mw, body) => {
            const req = { body };
            let capturedErr = null;
            mw(req, {}, (err) => {
                capturedErr = err || null;
            });
            return { req, err: capturedErr };
        };

        const pdvNoPay = runMw(validateCreateOrderInput, {
            origin: 'pdv',
            order_type: 'pickup',
            paid: false,
            order_items: [{ menu_item_id: 2, quantity: 1 }],
        });
        assert.equal(pdvNoPay.err, null);
        assert.equal(pdvNoPay.req.body.payment_method, 'Não confirmada');

        const explicitNull = runMw(validateCreateOrderInput, {
            order_items_id: 2,
            payment_method: null,
        });
        assert.equal(explicitNull.err && explicitNull.err.status, 400);

        const updUnconfirmed = runMw(validateUpdateOrderInput, {
            paid: false,
            payment_method: 'Não confirmada',
        });
        assert.equal(updUnconfirmed.err, null);
        assert.equal(updUnconfirmed.req.body.payment_method, 'Não confirmada');

        // 2) OrderController.updateData: adicionar item em pedido já pago sem quitar marca paid:false preservando Caixa;
        //    quitar depois chama reverseOrderMovements antes de recordOrderPaymentsIfOpen (sem duplicar)
        const origSeqTx = dataSource.sequelize.transaction;
        const origOrderFindPk = dataSource.Order.findByPk;
        const origOrderItemFindAll = dataSource.Order_item.findAll;
        const origOrderItemDestroy = dataSource.Order_item.destroy;
        const origOrderItemBulkCreate = dataSource.Order_item.bulkCreate;
        const origOrderUnitFindAll = dataSource.Order_unit_item.findAll;
        const origMenuItemFindAll = dataSource.Menu_item.findAll;
        const origMenuItemFindByPk = dataSource.Menu_item.findByPk;
        try {
            let currentOrderState = {
                id: 7072,
                customer_id: 20,
                status: 'Confirmado',
                order_type: 'delivery',
                delivery_fee: 10,
                delivery_fee_to_be_arranged: false,
                discount_amount: 0,
                total_amount: 48,
                payment_method: 'Pix',
                paid: true,
                paid_at: new Date(),
                address_id: 1,
                delivery_address: 'Rua Aleixo, 10',
            };
            const reversedIds = [];
            const recordedCalls = [];
            const savedPayloads = [];
            let requireCashCalls = 0;

            dataSource.sequelize.transaction = async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } });
            dataSource.Order.findByPk = async () => ({ ...currentOrderState });
            dataSource.Order_item.findAll = async () => [
                { menu_item_id: 2, quantity: 1, unit_price: 38, subtotal: 38, notes: null },
            ];
            dataSource.Order_item.destroy = async () => 1;
            dataSource.Order_item.bulkCreate = async (rows) =>
                rows.map((r) => ({ ...r, toJSON: () => ({ ...r }) }));
            dataSource.Order_unit_item.findAll = async () => [];
            const menuCatalog = {
                2: { id: 2, name: 'Yakisoba Clássico', price: 38, stock: 20, update: async () => {} },
                3: { id: 3, name: 'Temaki Salmão', price: 29.5, stock: 20, update: async () => {} },
            };
            dataSource.Menu_item.findAll = async ({ where }) =>
                (where && where.id ? where.id : []).map((mid) => menuCatalog[mid]).filter(Boolean);
            dataSource.Menu_item.findByPk = async (mid) => menuCatalog[mid] || null;

            const ctrl = new OrderController({ botClient: {} });
            ctrl.entityService = {
                updateRegistry: async (payload) => {
                    savedPayloads.push({ ...payload });
                    currentOrderState = { ...currentOrderState, ...payload };
                    return [1];
                },
            };
            ctrl._triggerAdditionPrint = () => {};
            ctrl._triggerAutoPrint = () => {};
            ctrl.cashRegisterServices = {
                requireOpenCashRegister: async () => {
                    requireCashCalls += 1;
                    return { id: 99 };
                },
                reverseOrderMovements: async (oid) => {
                    reversedIds.push(oid);
                    return 1;
                },
                recordOrderPaymentsIfOpen: async (payload) => {
                    recordedCalls.push(payload);
                    return [{ id: 1 }];
                },
            };

            const makeRes = () => {
                const stateRes = { status: null, body: null };
                return {
                    stateRes,
                    res: {
                        status(c) {
                            stateRes.status = c;
                            return this;
                        },
                        json(b) {
                            stateRes.body = b;
                            return this;
                        },
                    },
                };
            };

            // (a) Adiciona Temaki (+29,50 -> 77,50) sem pagar (como F9 antes de cobrar diferença)
            const r1 = makeRes();
            let err1 = null;
            await ctrl.updateData(
                {
                    params: { id: '7072' },
                    user: { id: 1, role: 'admin', name: 'Admin Teste' },
                    body: {
                        order_items: [
                            { menu_item_id: 2, quantity: 1 },
                            { menu_item_id: 3, quantity: 1 },
                        ],
                        paid: false,
                        payment_method: 'Não confirmada',
                    },
                },
                r1.res,
                (e) => {
                    err1 = e;
                }
            );
            assert.equal(err1, null);
            assert.equal(r1.stateRes.status, 200);
            assert.equal(savedPayloads[0].paid, false);
            assert.equal(savedPayloads[0].payment_method, 'Não confirmada');
            assert.equal(requireCashCalls, 0, 'Salvar adição sem cobrar não deve exigir caixa aberto');
            assert.equal(reversedIds.length, 0, 'Valor R$ 48 já pago no Caixa deve ser preservado (não estornado)');
            assert.equal(recordedCalls.length, 0);

            // (b) Agora quita a diferença (paid: true, payments: [Pix 48, Dinheiro 29.50]) -> estorna 48 antigo e grava 77,50 sem duplicar
            const r2 = makeRes();
            let err2 = null;
            await ctrl.updateData(
                {
                    params: { id: '7072' },
                    user: { id: 1, role: 'admin', name: 'Admin Teste' },
                    body: {
                        paid: true,
                        payment_method: 'Pix',
                        require_open_cash_register: true,
                        payments: [
                            { payment_method: 'Pix', amount: 48 },
                            { payment_method: 'Dinheiro', amount: 29.5 },
                        ],
                    },
                },
                r2.res,
                (e) => {
                    err2 = e;
                }
            );
            assert.equal(err2, null);
            assert.equal(r2.stateRes.status, 200);
            assert.equal(requireCashCalls, 1);
            assert.deepEqual(reversedIds, [7072], 'Ao quitar pedido parcialmente pago, deve estornar pagamento parcial antigo antes de gravar o consolidado');
            assert.equal(recordedCalls.length, 1);
            assert.equal(Number(recordedCalls[0].order.total_amount), 77.5);
        } finally {
            dataSource.sequelize.transaction = origSeqTx;
            dataSource.Order.findByPk = origOrderFindPk;
            dataSource.Order_item.findAll = origOrderItemFindAll;
            dataSource.Order_item.destroy = origOrderItemDestroy;
            dataSource.Order_item.bulkCreate = origOrderItemBulkCreate;
            dataSource.Order_unit_item.findAll = origOrderUnitFindAll;
            dataSource.Menu_item.findAll = origMenuItemFindAll;
            dataSource.Menu_item.findByPk = origMenuItemFindByPk;
        }
    });

    it('REG-073 (offline): validadores aceitam skip_auto_print booleano em POST/PUT /pedidos, rejeitam tipo inválido e PUT vazio só com skip_auto_print', () => {
        const {
            validateCreateOrderInput,
            validateUpdateOrderInput,
        } = require('../src/middlewares/inputValidator.js');

        const runMw = (mw, body) => {
            const req = { body };
            let capturedErr = null;
            mw(req, {}, (err) => {
                capturedErr = err || null;
            });
            return { req, err: capturedErr };
        };

        const createOk = runMw(validateCreateOrderInput, {
            order_items: [{ menu_item_id: 1, quantity: 1 }],
            order_type: 'pickup',
            payment_method: 'Pix',
            skip_auto_print: true,
        });
        assert.equal(createOk.err, null);
        assert.equal(createOk.req.body.skip_auto_print, true);

        const createBad = runMw(validateCreateOrderInput, {
            order_items: [{ menu_item_id: 1, quantity: 1 }],
            order_type: 'pickup',
            payment_method: 'Pix',
            skip_auto_print: 'sim',
        });
        assert.equal(createBad.err && createBad.err.status, 400);

        const updateOk = runMw(validateUpdateOrderInput, {
            status: 'Confirmado',
            paid: true,
            skip_auto_print: true,
        });
        assert.equal(updateOk.err, null);
        assert.equal(updateOk.req.body.skip_auto_print, true);

        const updateOnlyFlag = runMw(validateUpdateOrderInput, {
            skip_auto_print: true,
        });
        assert.equal(updateOnlyFlag.err && updateOnlyFlag.err.status, 400);
    });

    it('REG-075 (offline): dispatchOrderForDelivery valida prontidão (503) e status já despachado (400) antes do cache de deduplicação, permite concluir despacho após timeout 504 e isola dedupScope track vs confirmation', async () => {
        const whatsappMod = require('../src/cfg/whatsappWeb.js');
        const OrderServices = require('../src/services/OrderServices.js');

        const origGetOrder = OrderServices.prototype.getOrderWithDetailsById;
        const origRelease = OrderServices.prototype.releaseOrderForDelivery;
        const origSendMessage = whatsappMod.bot.sendMessage;
        const origGetNumberId = whatsappMod.bot.getNumberId;
        const origInfo = whatsappMod.bot.info;
        const origPupPage = whatsappMod.bot.pupPage;
        const prevSendTimeout = process.env.WHATSAPP_SEND_TIMEOUT_MS;

        const ordersMap = new Map([
            [
                7501,
                {
                    id: 7501,
                    order_date: new Date('2026-12-12T20:00:00.000-03:00'),
                    total_amount: 48.0,
                    delivery_fee: 10.0,
                    discount_amount: 0,
                    order_type: 'delivery',
                    delivery_address: 'Rua Aleixo Netto, 10 - Praia do Canto, Vitória/ES',
                    status: 'Em preparo',
                    payment_method: 'Pix',
                    Customer: { id: 751, name: 'Cliente Reg075 A', phone: '27999750101' },
                    order_items: [
                        { quantity: 1, unit_price: 38.0, subtotal: 38.0, menuItem: { name: 'Yakisoba', price: 38.0 } },
                    ],
                    unit_items: [],
                },
            ],
            [
                7502,
                {
                    id: 7502,
                    order_date: new Date('2026-12-12T20:05:00.000-03:00'),
                    total_amount: 48.0,
                    delivery_fee: 10.0,
                    discount_amount: 0,
                    order_type: 'delivery',
                    delivery_address: 'Rua Aleixo Netto, 20 - Praia do Canto, Vitória/ES',
                    status: 'Em preparo',
                    payment_method: 'Dinheiro',
                    Customer: { id: 752, name: 'Cliente Reg075 B', phone: '27999750202' },
                    order_items: [
                        { quantity: 1, unit_price: 38.0, subtotal: 38.0, menuItem: { name: 'Yakisoba', price: 38.0 } },
                    ],
                    unit_items: [],
                },
            ],
            [
                7503,
                {
                    id: 7503,
                    order_date: new Date('2026-12-12T20:10:00.000-03:00'),
                    total_amount: 48.0,
                    delivery_fee: 0,
                    discount_amount: 0,
                    order_type: 'pickup',
                    status: 'Pendente',
                    payment_method: 'Pix',
                    Customer: { id: 753, name: 'Cliente Reg075 C', phone: '27999750303' },
                    order_items: [
                        { quantity: 1, unit_price: 48.0, subtotal: 48.0, menuItem: { name: 'Combo', price: 48.0 } },
                    ],
                    unit_items: [],
                },
            ],
        ]);

        const sendCalls = [];
        whatsappMod.clearWhatsAppDedupCache();

        try {
            whatsappMod.bot.info = { wid: { _serialized: '5527999999999@c.us' } };
            whatsappMod.bot.pupPage = { isClosed: () => false };
            whatsappMod.bot.emit('ready');
            whatsappMod.bot.getNumberId = async (digits) => ({ _serialized: `${digits}@c.us` });
            const normalSend = async (chatId, text, opts) => {
                sendCalls.push({ chatId, text, opts });
                return { id: { _serialized: `reg075-msg-${sendCalls.length}` }, body: text };
            };
            whatsappMod.bot.sendMessage = normalSend;

            OrderServices.prototype.getOrderWithDetailsById = async (orderId) => {
                const found = ordersMap.get(Number(orderId));
                return found ? { ...found } : null;
            };
            OrderServices.prototype.releaseOrderForDelivery = async (orderId) => {
                const found = ordersMap.get(Number(orderId));
                if (!found) return { order: null, alreadyDispatched: false };
                const already = found.status === 'Saiu para entrega' || found.status === 'Entregue';
                if (!already) found.status = 'Saiu para entrega';
                return { order: { ...found }, alreadyDispatched: already };
            };

            // 1) Pedido 7501: 1º despacho -> 1 msg; 2º sem forceResend -> 400; automático (forceResend + skipDedup:false) -> deduplicated; manual -> 2ª msg
            const firstDispatch = await whatsappMod.dispatchOrderForDelivery(7501, { adminRole: 'admin' });
            assert.equal(firstDispatch.status, 'Saiu para entrega');
            assert.equal(sendCalls.length, 1);

            await assert.rejects(
                () => whatsappMod.dispatchOrderForDelivery(7501, { adminRole: 'admin' }),
                (err) => err && err.status === 400,
                'Reenvio de despacho sem forceResend deve rejeitar com 400 mesmo dentro da janela de deduplicação'
            );
            assert.equal(sendCalls.length, 1);

            const autoDedup = await whatsappMod.dispatchOrderForDelivery(7501, {
                adminRole: 'admin',
                forceResend: true,
                skipDedup: false,
            });
            assert.equal(autoDedup.deduplicated, true);
            assert.equal(sendCalls.length, 1);

            const manualResend = await whatsappMod.dispatchOrderForDelivery(7501, {
                adminRole: 'admin',
                forceResend: true,
            });
            assert.equal(manualResend.status, 'Saiu para entrega');
            assert.equal(sendCalls.length, 2);

            // 2) Pedido 7502: timeout 504 mantém 'Em preparo'; página fechada retorna 503; recuperação conclui despacho
            process.env.WHATSAPP_SEND_TIMEOUT_MS = '40';
            whatsappMod.bot.sendMessage = () => new Promise(() => {});
            await assert.rejects(
                () => whatsappMod.dispatchOrderForDelivery(7502, { adminRole: 'admin' }),
                (err) => err && err.status === 504
            );
            assert.equal(ordersMap.get(7502).status, 'Em preparo');

            process.env.WHATSAPP_SEND_TIMEOUT_MS = '2000';
            whatsappMod.bot.sendMessage = normalSend;
            whatsappMod.bot.pupPage = { isClosed: () => true };
            await assert.rejects(
                () => whatsappMod.dispatchOrderForDelivery(7502, { adminRole: 'admin' }),
                (err) => err && err.status === 503,
                'Página fechada após timeout 504 deve retornar 503 imediatamente sem devolver cache'
            );

            whatsappMod.bot.pupPage = { isClosed: () => false };
            const recovered = await whatsappMod.dispatchOrderForDelivery(7502, { adminRole: 'admin' });
            assert.equal(recovered.status, 'Saiu para entrega');
            assert.equal(ordersMap.get(7502).status, 'Saiu para entrega');

            // 3) Pedido 7503: sendCustomerOrder com dedupScope: 'track' não bloqueia confirmação posterior
            const callsBeforeTrack = sendCalls.length;
            await whatsappMod.sendCustomerOrder(7503, { dedupScope: 'track' });
            assert.equal(sendCalls.length, callsBeforeTrack + 1);
            ordersMap.get(7503).status = 'Confirmado';
            await whatsappMod.sendCustomerOrder(7503);
            assert.equal(sendCalls.length, callsBeforeTrack + 2, 'Confirmação após acompanhamento (dedupScope: track) deve enviar normalmente');
        } finally {
            OrderServices.prototype.getOrderWithDetailsById = origGetOrder;
            OrderServices.prototype.releaseOrderForDelivery = origRelease;
            whatsappMod.bot.sendMessage = origSendMessage;
            whatsappMod.bot.getNumberId = origGetNumberId;
            whatsappMod.bot.info = origInfo;
            whatsappMod.bot.pupPage = origPupPage;
            if (prevSendTimeout === undefined) delete process.env.WHATSAPP_SEND_TIMEOUT_MS;
            else process.env.WHATSAPP_SEND_TIMEOUT_MS = prevSendTimeout;
            whatsappMod.clearWhatsAppDedupCache();
        }
    });

    it('BOT-PIX-01 (offline): confirmação de pedido Pix recebida pelo bot envia automaticamente os dados do Pix, ignora fromMe/grupos/chat comum e deduplica por pedido', async () => {
        const whatsappMod = require('../src/cfg/whatsappWeb.js');
        const origSendMessage = whatsappMod.bot.sendMessage;
        const sent = [];

        try {
            whatsappMod.clearWhatsAppDedupCache();
            whatsappMod.bot.sendMessage = async (chatId, text, options) => {
                sent.push({ chatId, text, options });
                return { id: { _serialized: `pix_${sent.length}` } };
            };

            const expectedReply =
                'Segue PIX para confirmação do pedido:\n\n (27) 99863-0737 - Agnaldo Moura dos Santos\n\nApós o pagamento, envie o comprovante. 😊🍣';
            assert.equal(whatsappMod.PIX_CONFIRMATION_REPLY, expectedReply);
            assert.equal(
                whatsappMod.isPixOrderConfirmationMessage(
                    'Olá! Gostaria de confirmar meu pedido #101 no Shima (pagamento via Pix).\nTotal: R$ 60,00'
                ),
                true
            );
            assert.equal(whatsappMod.isPixOrderConfirmationMessage('Oi, tudo bem?'), false);
            assert.equal(whatsappMod.isPixOrderConfirmationMessage(expectedReply), false);

            const customerChat = '5527998887766@c.us';
            const msg101 =
                'Olá! Gostaria de confirmar meu pedido #101 no Shima (pagamento via Pix).\nModalidade: Entrega\nTotal: R$ 60,00';

            await whatsappMod.handleIncomingMessage({
                from: customerChat,
                fromMe: false,
                isStatus: false,
                body: msg101,
            });
            assert.equal(sent.length, 1);
            assert.equal(sent[0].chatId, customerChat);
            assert.equal(sent[0].text, expectedReply);
            assert.deepEqual(sent[0].options, { sendSeen: false });

            // Duplicado mesmo pedido #101 -> bloqueado
            await whatsappMod.handleIncomingMessage({
                from: customerChat,
                fromMe: false,
                isStatus: false,
                body: msg101,
            });
            assert.equal(sent.length, 1);

            // Novo pedido #102 do mesmo cliente -> enviado normalmente
            await whatsappMod.handleIncomingMessage({
                from: customerChat,
                fromMe: false,
                isStatus: false,
                body: 'Olá! Gostaria de confirmar meu pedido #102 no Shima (pagamento via Pix).\nTotal: R$ 40,00',
            });
            assert.equal(sent.length, 2);

            // Não dispara para fromMe, grupos, status ou a própria mensagem de resposta Pix
            await whatsappMod.handleIncomingMessage({ from: customerChat, fromMe: true, isStatus: false, body: msg101 });
            await whatsappMod.handleIncomingMessage({ from: '999999@g.us', fromMe: false, isStatus: false, body: msg101 });
            await whatsappMod.handleIncomingMessage({ from: 'status@broadcast', fromMe: false, isStatus: true, body: msg101 });
            await whatsappMod.handleIncomingMessage({ from: customerChat, fromMe: false, isStatus: false, body: expectedReply });
            assert.equal(sent.length, 2);
        } finally {
            whatsappMod.bot.sendMessage = origSendMessage;
            whatsappMod.clearWhatsAppDedupCache();
        }
    });

    it('REG-084 (offline): AddressController.getAll deve respeitar ?mine=true para admin sem retornar endereços de outros clientes', async () => {
        const AddressController = require('../src/controller/AddressController.js');
        const dataSource = require('../src/models');
        const controller = new AddressController();

        const origFindByPk = dataSource.Customer.findByPk;
        const origGetAll = controller.entityService.getAllRegistries;
        const origGetByCustomer = controller.entityService.getAddressesByCustomerId;
        let calledAll = false;
        let calledByCustomerId = null;

        dataSource.Customer.findByPk = async () => ({ id: 99, role: 'admin', name: 'Admin Teste' });
        controller.entityService.getAllRegistries = async () => {
            calledAll = true;
            return [{ id: 1, customer_id: 10 }, { id: 2, customer_id: 99 }];
        };
        controller.entityService.getAddressesByCustomerId = async (cid) => {
            calledByCustomerId = cid;
            return [{ id: 2, customer_id: 99 }];
        };

        try {
            let statusCode = null;
            let body = null;
            const res = {
                status(code) {
                    statusCode = code;
                    return this;
                },
                json(payload) {
                    body = payload;
                    return this;
                },
            };
            const req = {
                user: { id: 99 },
                query: { mine: 'true' },
            };
            let nextErr = null;
            await controller.getAll(req, res, (err) => {
                nextErr = err;
            });

            assert.equal(nextErr, null);
            assert.equal(statusCode, 200);
            assert.equal(calledAll, false);
            assert.equal(calledByCustomerId, 99);
            assert.equal(body.length, 1);
            assert.equal(body[0].customer_id, 99);
        } finally {
            dataSource.Customer.findByPk = origFindByPk;
            controller.entityService.getAllRegistries = origGetAll;
            controller.entityService.getAddressesByCustomerId = origGetByCustomer;
        }
    });

    it('REG-085 (offline): validateDashboardQuery (start_date/end_date, this_month, last_month, custom) e validateHighlightsConfigInput/PreviewQuery', async () => {
        const {
            validateDashboardQuery,
            validateHighlightsConfigInput,
            validateHighlightsConfigPreviewQuery,
        } = require('../src/middlewares/inputValidator.js');

        const runMw = (mw, req) =>
            new Promise((resolve) => {
                mw(req, {}, (err) => resolve({ req, err: err || null }));
            });

        // Dashboard: período válido com intervalo De/Até
        const okRange = await runMw(validateDashboardQuery, {
            query: { period: 'custom', start_date: '2026-12-04', end_date: '2026-12-31' },
        });
        assert.equal(okRange.err, null);
        assert.equal(okRange.req.dashboardFilter.start_date, '2026-12-04');
        assert.equal(okRange.req.dashboardFilter.end_date, '2026-12-31');

        // Dashboard: apenas start_date preenche end_date automaticamente (dia único)
        const okSingleStart = await runMw(validateDashboardQuery, {
            query: { start_date: '2026-12-10' },
        });
        assert.equal(okSingleStart.err, null);
        assert.equal(okSingleStart.req.dashboardFilter.start_date, '2026-12-10');
        assert.equal(okSingleStart.req.dashboardFilter.end_date, '2026-12-10');

        // Dashboard: novos atalhos this_month e last_month
        assert.equal((await runMw(validateDashboardQuery, { query: { period: 'this_month' } })).err, null);
        assert.equal((await runMw(validateDashboardQuery, { query: { period: 'last_month' } })).err, null);

        // Dashboard: churn_days opcional (padrão 25; aceita inteiro 7..180; rejeita fora do intervalo ou não inteiro)
        const okDefaultChurn = await runMw(validateDashboardQuery, { query: { period: '30d' } });
        assert.equal(okDefaultChurn.err, null);
        assert.equal(okDefaultChurn.req.dashboardFilter.churn_days, 25);

        const okMinChurn = await runMw(validateDashboardQuery, { query: { period: '30d', churn_days: '7' } });
        assert.equal(okMinChurn.err, null);
        assert.equal(okMinChurn.req.dashboardFilter.churn_days, 7);

        const okMaxChurn = await runMw(validateDashboardQuery, { query: { period: '30d', churn_days: '180' } });
        assert.equal(okMaxChurn.err, null);
        assert.equal(okMaxChurn.req.dashboardFilter.churn_days, 180);

        assert.equal((await runMw(validateDashboardQuery, { query: { churn_days: '3' } })).err?.status, 400);
        assert.equal((await runMw(validateDashboardQuery, { query: { churn_days: '200' } })).err?.status, 400);
        assert.equal((await runMw(validateDashboardQuery, { query: { churn_days: 'abc' } })).err?.status, 400);
        assert.equal((await runMw(validateDashboardQuery, { query: { churn_days: '12.5' } })).err?.status, 400);

        // Dashboard: erros 400
        assert.equal(
            (await runMw(validateDashboardQuery, { query: { start_date: '2026-12-31', end_date: '2026-12-04' } })).err?.status,
            400
        );
        assert.equal(
            (await runMw(validateDashboardQuery, { query: { start_date: '2026-02-31' } })).err?.status,
            400
        );
        assert.equal(
            (await runMw(validateDashboardQuery, { query: { period: 'custom' } })).err?.status,
            400
        );

        // Highlights config input (PUT /store/highlights-config)
        assert.equal((await runMw(validateHighlightsConfigInput, { body: {} })).err?.status, 400);
        assert.equal((await runMw(validateHighlightsConfigInput, { body: { mode: 'bimestral' } })).err?.status, 400);
        assert.equal((await runMw(validateHighlightsConfigInput, { body: { mode: '30d', limit: 3 } })).err?.status, 400);
        assert.equal((await runMw(validateHighlightsConfigInput, { body: { mode: '30d', limit: 15 } })).err?.status, 400);
        assert.equal((await runMw(validateHighlightsConfigInput, { body: { mode: 'custom' } })).err?.status, 400);
        assert.equal(
            (
                await runMw(validateHighlightsConfigInput, {
                    body: { mode: 'custom', start_date: '2026-12-31', end_date: '2026-12-04', limit: 6 },
                })
            ).err?.status,
            400
        );

        const okCustomCfg = await runMw(validateHighlightsConfigInput, {
            body: { mode: 'custom', start_date: '2026-12-04', end_date: '2026-12-31', limit: 6 },
        });
        assert.equal(okCustomCfg.err, null);
        assert.deepEqual(okCustomCfg.req.body, {
            mode: 'custom',
            start_date: '2026-12-04',
            end_date: '2026-12-31',
            limit: 6,
        });

        // Preview query (GET /store/highlights-config?preview_mode=...)
        const noPreview = await runMw(validateHighlightsConfigPreviewQuery, { query: {} });
        assert.equal(noPreview.err, null);
        assert.equal(noPreview.req.highlightsPreviewConfig, null);

        const okPreview = await runMw(validateHighlightsConfigPreviewQuery, {
            query: { preview_mode: 'custom', preview_start_date: '2026-12-04', preview_end_date: '2026-12-31', preview_limit: '10' },
        });
        assert.equal(okPreview.err, null);
        assert.deepEqual(okPreview.req.highlightsPreviewConfig, {
            mode: 'custom',
            start_date: '2026-12-04',
            end_date: '2026-12-31',
            limit: 10,
        });

        const badPreview = await runMw(validateHighlightsConfigPreviewQuery, {
            query: { preview_mode: 'custom', preview_start_date: '2026-12-31', preview_end_date: '2026-12-04' },
        });
        assert.equal(badPreview.err?.status, 400);
    });

    it('REG-086 (offline): Caddyfile dual-mode (React SPA + Legado) preserva REG-040, REG-047 e bloqueia /src/* com 404', () => {
        const caddyfile = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8');

        const blockedMatch = caddyfile.match(/@blocked\s*\{[\s\S]*?\}/);
        assert.ok(blockedMatch, 'Caddyfile deve definir @blocked');
        assert.ok(blockedMatch[0].includes('/src/*'), '@blocked deve bloquear /src/*');
        assert.ok(blockedMatch[0].includes('/tests/*'), '@blocked deve bloquear /tests/*');
        assert.ok(blockedMatch[0].includes('/deploy/*'), '@blocked deve bloquear /deploy/*');
        assert.ok(blockedMatch[0].includes('*.sql'), '@blocked deve bloquear *.sql');
        assert.ok(caddyfile.includes('respond @blocked 404'));

        const revalMatch = caddyfile.match(/@revalidate\s*\{[\s\S]*?\}/);
        assert.ok(revalMatch, 'Caddyfile deve definir @revalidate');
        assert.ok(revalMatch[0].includes('/index.html'));
        assert.ok(revalMatch[0].includes('/dist/index.html'));
        assert.ok(revalMatch[0].includes('/html/*'));
        assert.ok(revalMatch[0].includes('/css/*'));
        assert.ok(revalMatch[0].includes('/js/*'));
        assert.ok(revalMatch[0].includes('/app.js'));
        assert.ok(caddyfile.includes('header @revalidate Cache-Control "no-cache"'));
        assert.ok(caddyfile.includes('/assets/*'));
        assert.ok(caddyfile.includes('immutable'));

        const allowedMatch = caddyfile.match(/@allowed\s*\{[\s\S]*?\}/);
        assert.ok(allowedMatch && allowedMatch[0].includes('/favicon.ico'));

        assert.match(caddyfile, /@react_dist\s*\{[\s\S]*?file\s+\/dist\/index\.html/);
        assert.match(caddyfile, /handle\s+@react_dist\s*\{[\s\S]*?root\s+\*\s+\/srv\/frontend\/dist[\s\S]*?try_files\s+\{path\}\s+\/index\.html[\s\S]*?file_server/);
        assert.match(caddyfile, /@react_root\s*\{[\s\S]*?file\s+\/index\.html/);
        assert.match(caddyfile, /handle\s+@react_root\s*\{[\s\S]*?try_files\s+\{path\}\s+\/index\.html[\s\S]*?file_server/);

        const posBlocked = caddyfile.indexOf('respond @blocked 404');
        const posReactDist = caddyfile.indexOf('handle @react_dist');
        const posLegacyHandle = caddyfile.indexOf('handle {', posReactDist);
        const posRedirLegacy = caddyfile.indexOf('redir / /html/index.html 302');
        assert.ok(posBlocked > 0 && posBlocked < posReactDist);
        assert.ok(posLegacyHandle > posReactDist);
        assert.ok(posRedirLegacy > posLegacyHandle);
    });

    it('REG-087 (offline): controllers e printSocket emitem eventos SSE no pdvEventBus apenas após sucesso, mantêm printSocket isolado e documentam GET /pedidos/stream no OpenAPI', async () => {
        const http = require('node:http');
        const { io: ioClient } = require('socket.io-client');
        const CashRegisterController = require('../src/controller/CashRegisterController.js');
        const StoreSettingController = require('../src/controller/StoreSettingController.js');
        const printSocket = require('../src/cfg/printSocket.js');
        const swaggerSpec = require('../src/docs/swaggerSpec.js');

        // 1) OpenAPI documenta GET /pedidos/stream com bearerAuth
        const streamDoc = swaggerSpec.paths['/pedidos/stream'] && swaggerSpec.paths['/pedidos/stream'].get;
        assert.ok(streamDoc, 'OpenAPI deve documentar GET /pedidos/stream');
        assert.ok(
            Array.isArray(streamDoc.security) &&
                streamDoc.security.some((s) => Object.prototype.hasOwnProperty.call(s, 'bearerAuth')),
            'GET /pedidos/stream deve exigir bearerAuth no OpenAPI'
        );

        // 2) CashRegisterController emite cash_register.updated em sucesso e NÃO emite em erro
        const events = [];
        const spyBus = {
            broadcast(type, payload) {
                events.push({ type, payload });
            },
        };
        const makeRes = () => ({
            statusCode: null,
            body: null,
            set() {},
            status(c) { this.statusCode = c; return this; },
            json(b) { this.body = b; return this; },
        });

        const cashCtrl = new CashRegisterController(
            {
                async openCashRegister() { return { id: 10 }; },
                async getCurrentState() { return { isOpen: true, cashRegister: { id: 10 }, summary: {} }; },
                async closeCashRegister() { throw new Error('Caixa já fechado'); },
            },
            { pdvEventBus: spyBus }
        );
        const rOpen = makeRes();
        await cashCtrl.open({ body: { initial_balance: 100 }, user: { id: 1, name: 'Admin' } }, rOpen, () => {});
        assert.equal(rOpen.statusCode, 201);
        assert.equal(events.filter((e) => e.type === 'cash_register.updated' && e.payload.action === 'open').length, 1);

        let closeErr = null;
        await cashCtrl.close({ body: {} }, makeRes(), (err) => { closeErr = err; });
        assert.ok(closeErr);
        assert.equal(events.filter((e) => e.type === 'cash_register.updated' && e.payload.action === 'close').length, 0, 'Erro não deve emitir evento SSE');

        // 3) StoreSettingController emite store.status e table.updated em sucesso
        const storeCtrl = new StoreSettingController({ pdvEventBus: spyBus });
        storeCtrl.entityService = {
            async updateStoreStatus() { return { is_open: false, closed_message: 'Fechado' }; },
            async updateTablesConfig() { return { table_count: 12, tables: [] }; },
        };
        await storeCtrl.updateStatus({ body: { is_open: false } }, makeRes(), () => {});
        await storeCtrl.updateTables({ body: { table_count: 12 } }, makeRes(), () => {});
        assert.ok(events.some((e) => e.type === 'store.status' && e.payload.is_open === false));
        assert.ok(events.some((e) => e.type === 'table.updated' && e.payload.action === 'config_updated'));

        // 4) printSocket permanece isolado (cors: origin false) e notifica onAgentStatusChange na conexão/desconexão
        const printSocketSrc = fs.readFileSync(path.join(rootDir, 'src/cfg/printSocket.js'), 'utf8');
        assert.ok(printSocketSrc.includes('cors: { origin: false }'), 'printSocket.js deve manter cors: { origin: false }');

        const statusChanges = [];
        await printSocket.closePrintSocket();
        const srv = http.createServer((_req, res) => { res.writeHead(200); res.end('ok'); });
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        let agent;
        try {
            printSocket.initPrintSocket(srv, {
                tokenResolver: () => 'tok_sse_reg087',
                onAgentStatusChange: (status) => statusChanges.push(status),
            });
            agent = ioClient(`http://127.0.0.1:${srv.address().port}`, {
                auth: { token: 'tok_sse_reg087' },
                reconnection: false,
                transports: ['websocket'],
            });
            await new Promise((resolve) => agent.on('connect', () => setTimeout(resolve, 40)));
            assert.ok(statusChanges.some((s) => s.online === true), 'Conexão do agente deve notificar online: true');
            agent.disconnect();
            await new Promise((r) => setTimeout(r, 60));
            assert.ok(statusChanges.some((s) => s.online === false), 'Desconexão do agente deve notificar online: false');
        } finally {
            if (agent) agent.disconnect();
            await printSocket.closePrintSocket();
            await new Promise((resolve) => srv.close(resolve));
        }
    });

    it('REG-089 (offline): validateTransferTableInput e OrderController.transferTableOrders validam limites, conflito 409 sem merge, transferência livre e junção atômica com SSE', async () => {
        const { validateTransferTableInput } = require('../src/middlewares/inputValidator.js');
        const OrderController = require('../src/controller/OrderController.js');
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const dataSource = require('../src/models');

        assert.equal(typeof validateTransferTableInput, 'function', 'validateTransferTableInput deve ser exportado');

        const runMiddleware = (mw, body) =>
            new Promise((resolve) => {
                const req = { body };
                mw(req, {}, (err) => resolve({ err: err || null, body: req.body }));
            });

        // 1) Validador rejeita entradas inválidas e higieniza válidas
        const badTarget = await runMiddleware(validateTransferTableInput, { target_table_number: 0 });
        assert.ok(badTarget.err && badTarget.err.status === 400);
        const badMerge = await runMiddleware(validateTransferTableInput, { target_table_number: 3, merge: 'sim' });
        assert.ok(badMerge.err && badMerge.err.status === 400);
        const okValid = await runMiddleware(validateTransferTableInput, { target_table_number: '4', merge: true });
        assert.equal(okValid.err, null);
        assert.deepEqual(okValid.body, { target_table_number: 4, merge: true });

        // 2) Controller: mesmas regras de negócio com transação e SSE mockados
        const emitted = [];
        const spyBus = { broadcast(type, payload) { emitted.push({ type, payload }); } };
        const ctrl = new OrderController({ pdvEventBus: spyBus });
        ctrl._ensureAdmin = async () => ({ id: 1, role: 'admin', name: 'Admin' });

        assert.equal(
            typeof StoreSettingServices.prototype.getTablesConfig,
            'function',
            'StoreSettingServices deve expor getTablesConfig'
        );
        const origGetTablesConfig = StoreSettingServices.prototype.getTablesConfig;
        const origTx = dataSource.sequelize.transaction;
        const origFindAll = dataSource.Order.findAll;
        const fakeOrders = [
            { id: 501, order_type: 'dine_in', table_number: '2', paid: false, status: 'Em preparo', async update(patch) { Object.assign(this, patch); } },
            { id: 502, order_type: 'dine_in', table_number: '2', paid: false, status: 'Em preparo', async update(patch) { Object.assign(this, patch); } },
            { id: 503, order_type: 'dine_in', table_number: '5', paid: false, status: 'Em preparo', async update(patch) { Object.assign(this, patch); } },
        ];
        try {
            StoreSettingServices.prototype.getTablesConfig = async () => ({ table_count: 10 });
            dataSource.sequelize.transaction = async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } });
            dataSource.Order.findAll = async ({ where }) =>
                fakeOrders.filter(
                    (o) =>
                        o.order_type === where.order_type &&
                        String(o.table_number) === String(where.table_number) &&
                        o.paid === false &&
                        o.status !== 'Cancelado'
                );

            const callTransfer = async (sourceNum, body) => {
                let capturedErr = null;
                const res = {
                    statusCode: null,
                    body: null,
                    status(c) { this.statusCode = c; return this; },
                    json(b) { this.body = b; return this; },
                };
                await ctrl.transferTableOrders({ tableNumber: sourceNum, body, user: { id: 1, role: 'admin' } }, res, (err) => {
                    capturedErr = err;
                });
                return { err: capturedErr, res };
            };

            // Mesma mesa -> 400
            const sameRes = await callTransfer(2, { target_table_number: 2, merge: false });
            assert.ok(sameRes.err && sameRes.err.status === 400);

            // Acima de table_count -> 400
            const outRes = await callTransfer(2, { target_table_number: 15, merge: false });
            assert.ok(outRes.err && outRes.err.status === 400);

            // Mesa vazia -> 404
            const emptyRes = await callTransfer(9, { target_table_number: 4, merge: false });
            assert.ok(emptyRes.err && emptyRes.err.status === 404);

            // Mesa destino ocupada sem merge -> 409 e nenhum pedido alterado
            const conflictRes = await callTransfer(2, { target_table_number: 5, merge: false });
            assert.ok(conflictRes.err && conflictRes.err.status === 409);
            assert.equal(fakeOrders[0].table_number, '2');

            // Transferência para mesa livre 4 -> 200
            const moveRes = await callTransfer(2, { target_table_number: 4, merge: false });
            assert.equal(moveRes.err, null);
            assert.equal(moveRes.res.statusCode, 200);
            assert.equal(moveRes.res.body.transferred_count, 2);
            assert.equal(moveRes.res.body.merged, false);
            assert.equal(fakeOrders[0].table_number, '4');
            assert.equal(fakeOrders[1].table_number, '4');
            assert.ok(
                emitted.some(
                    (e) =>
                        e.type === 'table.updated' &&
                        e.payload.table_number === '2' &&
                        e.payload.target_table_number === '4' &&
                        e.payload.action === 'transferred'
                )
            );

            // Junção da mesa 4 na mesa 5 ocupada com merge: true -> 200
            const mergeRes = await callTransfer(4, { target_table_number: 5, merge: true });
            assert.equal(mergeRes.err, null);
            assert.equal(mergeRes.res.statusCode, 200);
            assert.equal(mergeRes.res.body.merged, true);
            assert.equal(mergeRes.res.body.transferred_count, 2);
            assert.equal(fakeOrders[0].table_number, '5');
            assert.equal(fakeOrders[1].table_number, '5');
        } finally {
            StoreSettingServices.prototype.getTablesConfig = origGetTablesConfig;
            dataSource.sequelize.transaction = origTx;
            dataSource.Order.findAll = origFindAll;
        }
    });

    it('REG-090 (offline): validateCloseCashRegisterInput e CashRegisterServices.closeCashRegister calculam conferência de gaveta (shortage/surplus/exact) mantendo retrocompatibilidade', async () => {
        const { validateCloseCashRegisterInput } = require('../src/middlewares/inputValidator.js');
        const { CashRegisterServices } = require('../src/services/CashRegisterServices.js');

        const runMw = (body) =>
            new Promise((resolve) => {
                const req = { body };
                validateCloseCashRegisterInput(req, {}, (err) => resolve({ err: err || null, body: req.body }));
            });

        // Rejeita negativo e texto inválido
        const neg = await runMw({ counted_cash: -10 });
        assert.ok(neg.err && neg.err.status === 400);
        const txt = await runMw({ counted_cash: 'abc' });
        assert.ok(txt.err && txt.err.status === 400);

        // Aceita {} legado e valor com vírgula BR
        const legacy = await runMw({});
        assert.equal(legacy.err, null);
        assert.equal(legacy.body.counted_cash, undefined);

        const brVal = await runMw({ counted_cash: '175,50', notes: 'Turno noite' });
        assert.equal(brVal.err, null);
        assert.equal(brVal.body.counted_cash, 175.5);

        const makeCashService = () => {
            const reg = {
                id: 77,
                status: 'open',
                initial_balance: 100,
                notes: 'Abertura',
                async update(fields) { Object.assign(this, fields); return this; },
                toJSON() { return { ...this }; },
            };
            const movs = [
                { id: 1, type: 'initial', direction: 'in', amount: 100, payment_method: 'Dinheiro', is_reversed: false },
                { id: 2, type: 'order_payment', direction: 'in', amount: 80, payment_method: 'Dinheiro', is_reversed: false },
            ];
            return new CashRegisterServices({
                sequelize: { async transaction(fn) { return fn({ LOCK: { UPDATE: 'UPDATE' } }); } },
                Cash_register: { async findOne() { return reg; } },
                Cash_movement: { async findAll() { return movs; } },
            });
        };

        // Legado sem counted_cash -> conference: null
        const resLegacy = await makeCashService().closeCashRegister({});
        assert.equal(resLegacy.conference, null);

        // Falta (-4.50)
        const resShort = await makeCashService().closeCashRegister({ counted_cash: 175.5, notes: 'Turno noite' });
        assert.deepEqual(resShort.conference, {
            expected_cash: 180,
            counted_cash: 175.5,
            cash_difference: -4.5,
            status: 'shortage',
        });
        assert.ok(String(resShort.cashRegister.notes || '').includes('Turno noite'));
        assert.ok(String(resShort.cashRegister.notes || '').includes('Conferência:'));

        // Sobra (+5.00)
        const resSurplus = await makeCashService().closeCashRegister({ counted_cash: 185 });
        assert.equal(resSurplus.conference.cash_difference, 5);
        assert.equal(resSurplus.conference.status, 'surplus');

        // Bateu (0.00)
        const resExact = await makeCashService().closeCashRegister({ counted_cash: 180 });
        assert.equal(resExact.conference.cash_difference, 0);
        assert.equal(resExact.conference.status, 'exact');
    });

    it('REG-091 (offline): pdvEventBus permite menuItemId/stock/target_table_number sem PII e MenuItemController.updateData emite menu.updated', async () => {
        const { sanitizeEventPayload } = require('../src/cfg/pdvEventBus.js');
        const MenuItemController = require('../src/controller/MenuItemController.js');

        const safeMenu = sanitizeEventPayload('menu.updated', {
            menuItemId: 42,
            stock: 0,
            action: 'updated',
            cpf: '12345678901',
            phone: '27999990000',
            password: 'secret',
            token: 'jwt_leak',
        });
        assert.equal(safeMenu.menuItemId, 42);
        assert.equal(safeMenu.stock, 0);
        assert.equal(safeMenu.cpf, undefined);
        assert.equal(safeMenu.phone, undefined);
        assert.equal(safeMenu.password, undefined);
        assert.equal(safeMenu.token, undefined);

        const safeTable = sanitizeEventPayload('table.updated', {
            table_number: '2',
            target_table_number: '5',
            action: 'merged',
            cpf: '00000000000',
        });
        assert.equal(safeTable.target_table_number, '5');
        assert.equal(safeTable.cpf, undefined);

        const emitted = [];
        const ctrl = new MenuItemController({
            pdvEventBus: {
                broadcast(type, payload) {
                    emitted.push({ type, payload });
                },
            },
        });
        ctrl.entityService = {
            async getRegistryById(id) { return { id, name: 'Combo Teste', stock: 10 }; },
            async updateRegistry(data, id) { return { id, name: 'Combo Teste', ...data }; },
        };
        const res = {
            statusCode: null,
            body: null,
            status(c) { this.statusCode = c; return this; },
            json(b) { this.body = b; return this; },
        };
        await ctrl.updateData({ params: { id: '42' }, body: { stock: 0 } }, res, () => {});
        assert.equal(res.statusCode, 200);
        assert.ok(
            emitted.some((e) => e.type === 'menu.updated' && e.payload.menuItemId === 42 && e.payload.stock === 0),
            'MenuItemController.updateData deve emitir evento SSE menu.updated com menuItemId e stock'
        );
    });

    it('REG-092 (offline): storeScheduleWatcher fecha/abre loja automaticamente na virada de horário emitindo SSE store.status sem PII e updateStoreStatus limpa override quando já coincide com a grade', async () => {
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const { cloneDefaultBusinessHours } = require('../src/cfg/storeSchedule.js');
        const { createStoreScheduleWatcher } = require('../src/cfg/storeScheduleWatcher.js');

        const emitted = [];
        const spyBus = {
            broadcast(type, payload) {
                emitted.push({ type, payload });
            },
        };

        const fakeRecord = {
            id: 1,
            is_open: true,
            closed_message: null,
            default_delivery_minutes: 50,
            printer_paper_size_mm: '80',
            printer_columns: 48,
            auto_schedule_enabled: true,
            business_hours: cloneDefaultBusinessHours(),
            manual_override_until: null,
            updatedAt: new Date('2026-12-18T21:30:00.000Z'),
            async update(patch) {
                Object.assign(this, patch);
                this.updatedAt = new Date();
                return this;
            },
        };

        const svc = new StoreSettingServices({ pdvEventBus: spyBus });
        svc._findOrCreateRecord = async () => fakeRecord;

        let fakeNow = new Date('2026-12-18T22:29:59.000-03:00');
        const watcher = createStoreScheduleWatcher({
            storeSettingServices: svc,
            pdvEventBus: spyBus,
            checkIntervalMs: 60000,
            nowProvider: () => fakeNow,
        });

        try {
            // 1) Às 22:29:59 BRT continua aberta e não dispara broadcast duplicado
            const beforeClose = await watcher.runCheck();
            assert.equal(beforeClose.is_open, true);
            assert.equal(emitted.length, 0);

            // 2) Ao cruzar para 22:30:01 BRT, fecha automaticamente, limpa override e emite 1 evento SSE store.status sem PII
            fakeNow = new Date('2026-12-18T22:30:01.000-03:00');
            const afterClose = await watcher.runCheck();
            assert.equal(afterClose.is_open, false);
            assert.equal(fakeRecord.is_open, false);
            assert.equal(fakeRecord.manual_override_until, null);
            assert.equal(emitted.length, 1);
            assert.equal(emitted[0].type, 'store.status');
            assert.equal(emitted[0].payload.is_open, false);
            assert.equal(emitted[0].payload.action, 'schedule_transition');
            assert.equal(emitted[0].payload.cpf, undefined);

            // 3) Novo tick às 22:31:00 BRT não repete o broadcast
            fakeNow = new Date('2026-12-18T22:31:00.000-03:00');
            await watcher.runCheck();
            assert.equal(emitted.length, 1);

            // 4) Fechar manualmente às 22:43 BRT (já fechado pela grade) limpa manual_override_until em vez de travar override
            const sameAsSchedule = await svc.updateStoreStatus(
                { is_open: false },
                { now: new Date('2026-12-18T22:43:58.000-03:00') }
            );
            assert.equal(sameAsSchedule.is_open, false);
            assert.equal(sameAsSchedule.manual_override_active, false);
            assert.equal(fakeRecord.manual_override_until, null);

            // 5) Fechar manualmente às 19:00 BRT (divergente da grade) ativa manual_override_active até 18:30 seguinte
            const overrideClose = await svc.updateStoreStatus(
                { is_open: false },
                { now: new Date('2026-12-18T19:00:00.000-03:00') }
            );
            assert.equal(overrideClose.is_open, false);
            assert.equal(overrideClose.manual_override_active, true);
            assert.equal(overrideClose.next_transition_at, '2026-12-19T21:30:00.000Z');

            // 6) start() e stop() iniciam e encerram timers limpo sem vazar handles
            watcher.start();
            watcher.stop();
        } finally {
            watcher.stop();
        }
    });

    it('REG-093: lançamento de entradas iFood no caixa (somente direction="in", sem inflar Dinheiro) e consolidação no Dashboard apenas após fechamento do caixa', async () => {
        const {
            ALLOWED_PAYMENT_METHODS,
            ALLOWED_CASH_MOVEMENT_METHODS,
            validateCashMovementInput,
        } = require('../src/middlewares/inputValidator.js');
        const { computeCashRegisterSummary } = require('../src/services/CashRegisterServices.js');
        const OrderServices = require('../src/services/OrderServices.js');
        const StoreSettingServices = require('../src/services/StoreSettingServices.js');
        const dataSource = require('../src/models');

        // 1) Checkout de pedidos de clientes não expõe iFood; movimentação de caixa permite iFood apenas em entrada
        assert.equal(ALLOWED_PAYMENT_METHODS.includes('iFood'), false);
        assert.ok(Array.isArray(ALLOWED_CASH_MOVEMENT_METHODS) && ALLOWED_CASH_MOVEMENT_METHODS.includes('iFood'));

        const runMw = (body) => {
            const req = { body };
            let nextErr = null;
            validateCashMovementInput(req, {}, (err) => {
                nextErr = err || null;
            });
            return { req, err: nextErr };
        };

        const validIfood = runMw({
            direction: 'in',
            amount: '240,50',
            description: 'Fechamento iFood noite',
            payment_method: 'ifood',
        });
        assert.equal(validIfood.err, null);
        assert.equal(validIfood.req.body.payment_method, 'iFood');
        assert.equal(validIfood.req.body.amount, 240.5);
        assert.equal(validIfood.req.body.direction, 'in');

        const invalidOutIfood = runMw({
            direction: 'out',
            amount: 50,
            description: 'Saída teste',
            payment_method: 'iFood',
        });
        assert.ok(invalidOutIfood.err);
        assert.equal(invalidOutIfood.err.status, 400);
        assert.ok(invalidOutIfood.err.message.includes('Valores do iFood só podem ser lançados como entrada no caixa.'));

        // 2) Resumo do caixa isola Somente Dinheiro e soma iFood em TUDO e ifood_total
        const cashSum = computeCashRegisterSummary(
            { initial_balance: 100 },
            [
                { type: 'initial', direction: 'in', amount: 100, payment_method: 'Dinheiro', is_reversed: false },
                { type: 'supply', direction: 'in', amount: 240.5, payment_method: 'iFood', is_reversed: false },
            ]
        );
        assert.equal(cashSum.cash_balance, 100);
        assert.equal(cashSum.total_all_in, 240.5);
        assert.equal(cashSum.total_balance, 340.5);
        assert.equal(cashSum.entries_by_method.iFood, 240.5);
        assert.equal(cashSum.ifood_total, 240.5);

        // 3) Dashboard contabiliza iFood apenas de caixas fechados sem distorcer pedidos/ticket médio
        const origOrderFindAll = dataSource.Order.findAll;
        const origMovFindAll = dataSource.Cash_movement.findAll;
        const origGetStoreStatus = StoreSettingServices.prototype.getStoreStatus;
        let capturedMovQuery = null;

        const nowRef = new Date('2026-12-19T23:10:00.000-03:00');
        dataSource.Order.findAll = async () => [
            {
                id: 501,
                status: 'Confirmado',
                origin: 'site',
                order_type: 'delivery',
                payment_method: 'Pix',
                total_amount: 100,
                delivery_fee: 10,
                discount_amount: 0,
                is_preorder: false,
                order_date: '2026-12-19T20:00:00.000-03:00',
                order_items: [],
            },
        ];
        dataSource.Cash_movement.findAll = async (opts) => {
            capturedMovQuery = opts;
            return [
                // Movimento de caixa aberto (defensivo — deve ser ignorado)
                {
                    id: 901,
                    cash_register_id: 70,
                    direction: 'in',
                    amount: 999,
                    payment_method: 'iFood',
                    description: 'Caixa ainda aberto',
                    is_reversed: false,
                    createdAt: '2026-12-19T21:00:00.000-03:00',
                    cashRegister: {
                        id: 70,
                        status: 'open',
                        opened_at: '2026-12-19T18:30:00.000-03:00',
                        closed_at: null,
                        opened_by_name: 'Operador Aberto',
                    },
                },
                // Dois lançamentos em caixa fechado hoje BRT
                {
                    id: 902,
                    cash_register_id: 71,
                    direction: 'in',
                    amount: 140,
                    payment_method: 'iFood',
                    description: 'iFood turno 1',
                    is_reversed: false,
                    createdAt: '2026-12-19T21:30:00.000-03:00',
                    cashRegister: {
                        id: 71,
                        status: 'closed',
                        opened_at: '2026-12-19T18:30:00.000-03:00',
                        closed_at: '2026-12-19T23:00:00.000-03:00',
                        opened_by_name: 'Admin Noite',
                    },
                },
                {
                    id: 903,
                    cash_register_id: 71,
                    direction: 'in',
                    amount: 100.5,
                    payment_method: 'iFood',
                    description: 'iFood turno 2',
                    is_reversed: false,
                    createdAt: '2026-12-19T22:45:00.000-03:00',
                    cashRegister: {
                        id: 71,
                        status: 'closed',
                        opened_at: '2026-12-19T18:30:00.000-03:00',
                        closed_at: '2026-12-19T23:00:00.000-03:00',
                        opened_by_name: 'Admin Noite',
                    },
                },
            ];
        };
        StoreSettingServices.prototype.getStoreStatus = async () => ({ is_open: false });

        try {
            const orderServices = new OrderServices();
            const dash = await orderServices.getDashboardMetrics({ period: 'today', now: nowRef });

            assert.ok(capturedMovQuery && capturedMovQuery.include && capturedMovQuery.include[0].where.status === 'closed');
            assert.equal(dash.today.total_revenue, 100);
            assert.equal(dash.today.confirmed_revenue, 100);
            assert.equal(dash.today.valid_orders, 1);
            assert.equal(dash.today.average_ticket, 100);
            assert.equal(dash.today.ifood_revenue, 240.5);
            assert.equal(dash.today.ifood_entries_count, 2);
            assert.equal(dash.today.ifood_registers_count, 1);
            assert.equal(dash.today.consolidated_revenue, 340.5);
            assert.equal(dash.today.consolidated_confirmed_revenue, 340.5);

            assert.equal(dash.period.ifood_revenue, 240.5);
            assert.equal(dash.period.consolidated_confirmed_revenue, 340.5);
            assert.equal(dash.origins.ifood.total, 240.5);
            assert.equal(dash.origins.ifood.count, 2);
            assert.equal(dash.origins.ifood.registers_count, 1);
            assert.equal(dash.ifood.today_total, 240.5);
            assert.equal(dash.ifood.period_total, 240.5);
            assert.equal(dash.ifood.closed_registers.length, 1);
            assert.equal(dash.ifood.closed_registers[0].cash_register_id, 71);
            assert.equal(dash.ifood.closed_registers[0].total, 240.5);
            assert.equal(dash.ifood.closed_registers[0].entries.length, 2);
            assert.equal(dash.daily_sales.length, 1);
            assert.equal(dash.daily_sales[0].ifood_revenue, 240.5);
            assert.equal(dash.daily_sales[0].consolidated_confirmed_revenue, 340.5);
        } finally {
            dataSource.Order.findAll = origOrderFindAll;
            dataSource.Cash_movement.findAll = origMovFindAll;
            StoreSettingServices.prototype.getStoreStatus = origGetStoreStatus;
        }
    });

    it('inferUnitIdsFromIngredients mapeia aliases oficiais (Sashimi Black, Joy Cream, Hot Philadelphia) e isEligibleHighlightCombo rejeita combo pausado por peça', () => {
        const {
            DEFAULT_COMBO_UNIT_LINKS,
            inferUnitIdsFromIngredients,
        } = require('../src/cfg/comboUnitCatalog.js');
        const { isEligibleHighlightCombo } = require('../src/cfg/customizationRules.js');

        const mockUnits = [
            { id: 1, name: 'Sushi Salmão' },
            { id: 2, name: 'Sushi Peixe Branco' },
            { id: 5, name: 'Joy Cream Cheese' },
            { id: 14, name: 'Maki Salmão' },
            { id: 24, name: 'Sashimi Salmão Black' },
            { id: 25, name: 'Hot Salmão' },
        ];

        const inferred = inferUnitIdsFromIngredients(
            '5 Sashimi Black, 5 Sushi Salmão, 5 Joy Cream, 10 Hot Philadelphia',
            mockUnits
        );
        assert.deepEqual(inferred, [1, 5, 24, 25]);
        assert.ok(DEFAULT_COMBO_UNIT_LINKS['Combo Shima Black (40 peças)'].includes('Sashimi Salmão Black'));
        assert.ok(DEFAULT_COMBO_UNIT_LINKS['Combo Shima Black (40 peças)'].includes('Joy Cream Cheese'));

        assert.equal(
            isEligibleHighlightCombo({
                id: 8,
                name: 'Combo Shima Black (40 peças)',
                category: 'Combos Classic',
                stock: 35,
                is_paused_by_unit: true,
            }),
            false
        );
        assert.equal(
            isEligibleHighlightCombo({
                id: 8,
                name: 'Combo Shima Black (40 peças)',
                category: 'Combos Classic',
                stock: 35,
                is_paused_by_unit: false,
            }),
            true
        );
    });

    it('UNIT-IMG-01 (offline): validateCreateUnitInput/validateUpdateUnitInput validam image_url, UnitController.uploadImage valida magic bytes reais e Swagger documenta rotas de upload de peça', async () => {
        const {
            validateCreateUnitInput,
            validateUpdateUnitInput,
        } = require('../src/middlewares/inputValidator.js');
        const UnitController = require('../src/controller/UnitController.js');
        const dataSource = require('../src/models');
        const { removeUploadedMenuImageIfLocal } = require('../src/cfg/imageUpload.js');
        const swaggerSpec = require('../src/docs/swaggerSpec.js');

        const runMw = (mw, body) =>
            new Promise((resolve) => {
                const req = { body };
                mw(req, {}, (err) => resolve({ err: err || null, body: req.body }));
            });

        // 1) Validador aceita image_url válida e null para limpar; rejeita .svg, javascript: e traversal
        const okCreate = await runMw(validateCreateUnitInput, {
            name: 'Sushi Salmão',
            category: 'Sushi',
            price: 3.5,
            image_url: '/uploads/menu/unit-1.jpg',
        });
        assert.equal(okCreate.err, null);
        assert.equal(okCreate.body.image_url, '/uploads/menu/unit-1.jpg');

        const okClear = await runMw(validateUpdateUnitInput, { image_url: null });
        assert.equal(okClear.err, null);
        assert.equal(okClear.body.image_url, null);

        for (const badUrl of [
            'https://evil.example/a.svg',
            'javascript:alert(1)',
            '/../etc/passwd.jpg',
            '/uploads/menu/../../secret.png',
        ]) {
            const bad = await runMw(validateUpdateUnitInput, { image_url: badUrl });
            assert.ok(bad.err && bad.err.status === 400, `image_url insegura deve retornar 400: ${badUrl}`);
        }

        // 2) Upload real de magic bytes PNG aceito e arquivo fake/SVG rejeitado
        const origFindByPk = dataSource.Unit.findByPk;
        const events = [];
        const ctrl = new UnitController({
            pdvEventBus: { broadcast(type, payload) { events.push({ type, payload }); } },
        });
        let savedUrl = null;
        ctrl.entityService = {
            async updateUnitImageUrl(id, url) {
                savedUrl = url;
                return {
                    unit: { id, name: 'Sushi Salmão', category: 'Sushi', price: 3.5, image_url: url },
                    previousImageUrl: null,
                };
            },
        };
        dataSource.Unit.findByPk = async (id) => ({ id: Number(id), image_url: null });

        const makeRes = () => {
            const res = {
                statusCode: 200,
                payload: null,
                status(code) { this.statusCode = code; return this; },
                json(data) { this.payload = data; return this; },
            };
            return res;
        };

        try {
            const fakeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
            let errSvg = null;
            await ctrl.uploadImage({ params: { id: '1' }, body: fakeSvg }, makeRes(), (e) => { errSvg = e; });
            assert.ok(errSvg && errSvg.status === 400, 'SVG disfarçado deve ser rejeitado com 400');

            // Cabeçalho PNG válido (16 bytes)
            const validPng = Buffer.from([
                0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
                0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
            ]);
            const resOk = makeRes();
            let errOk = null;
            await ctrl.uploadImage({ params: { id: '1' }, body: validPng }, resOk, (e) => { errOk = e; });
            assert.equal(errOk, null);
            assert.equal(resOk.statusCode, 200);
            assert.ok(savedUrl && savedUrl.startsWith('/uploads/menu/') && savedUrl.endsWith('.png'));
            assert.ok(events.some((e) => e.type === 'menu.updated' && e.payload.action === 'unit_updated'));
        } finally {
            dataSource.Unit.findByPk = origFindByPk;
            if (savedUrl) {
                await removeUploadedMenuImageIfLocal(savedUrl).catch(() => {});
            }
        }

        // 3) Swagger documenta as 2 rotas de upload de foto da peça
        assert.ok(swaggerSpec.paths['/units/{id}/image/upload']?.post, 'Swagger deve documentar POST /units/{id}/image/upload');
        assert.ok(swaggerSpec.paths['/menu/pecas/{id}/image/upload']?.post, 'Swagger deve documentar POST /menu/pecas/{id}/image/upload');
    });

    it('REG-096 (offline): validadores de encomenda exigem scheduled_for futuro no PDV, bloqueiam dine_in, mantêm retrocompatibilidade do site, limpam campos ao desmarcar e validam preorder_scope', async () => {
        const {
            validateCreateOrderInput,
            validateUpdateOrderInput,
            validateOrderQuery,
        } = require('../src/middlewares/inputValidator.js');

        const runMw = (mw, reqObj) =>
            new Promise((resolve) => {
                const req = { body: {}, query: {}, ...reqObj };
                mw(req, {}, (err) => resolve({ err: err || null, req }));
            });

        const futureIso = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
        const pastIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

        // 1) POST PDV encomenda sem scheduled_for -> 400
        const pdvMissingDate = await runMw(validateCreateOrderInput, {
            user: { id: 1, role: 'admin' },
            body: {
                origin: 'pdv',
                order_type: 'delivery',
                payment_method: 'Não confirmada',
                is_preorder: true,
                order_items: [{ menu_item_id: 1, quantity: 1 }],
            },
        });
        assert.equal(pdvMissingDate.err?.status, 400);
        assert.match(pdvMissingDate.err.message, /Informe a data e o horário da encomenda/i);

        // 2) POST PDV encomenda no passado -> 400
        const pdvPastDate = await runMw(validateCreateOrderInput, {
            user: { id: 1, role: 'admin' },
            body: {
                origin: 'pdv',
                order_type: 'pickup',
                payment_method: 'Não confirmada',
                is_preorder: true,
                scheduled_for: pastIso,
                order_items: [{ menu_item_id: 1, quantity: 1 }],
            },
        });
        assert.equal(pdvPastDate.err?.status, 400);
        assert.match(pdvPastDate.err.message, /data e o horário da encomenda devem estar no futuro/i);

        // 3) POST PDV encomenda em Mesa (dine_in) -> 400
        const pdvDineIn = await runMw(validateCreateOrderInput, {
            user: { id: 1, role: 'admin' },
            body: {
                origin: 'pdv',
                order_type: 'dine_in',
                table_number: '04',
                payment_method: 'Não confirmada',
                is_preorder: true,
                scheduled_for: futureIso,
                order_items: [{ menu_item_id: 1, quantity: 1 }],
            },
        });
        assert.equal(pdvDineIn.err?.status, 400);
        assert.match(pdvDineIn.err.message, /Encomendas estão disponíveis apenas para Delivery ou Retirada/i);

        // 4) POST PDV encomenda válida (delivery + scheduled_for futuro + preorder_note opcional) -> passa e normaliza Date
        const pdvOk = await runMw(validateCreateOrderInput, {
            user: { id: 1, role: 'admin' },
            body: {
                origin: 'pdv',
                order_type: 'delivery',
                payment_method: 'Não confirmada',
                is_preorder: true,
                scheduled_for: futureIso,
                preorder_note: '  Bolo de aniversário junto  ',
                order_items: [{ menu_item_id: 1, quantity: 1 }],
            },
        });
        assert.equal(pdvOk.err, null);
        assert.equal(pdvOk.req.body.is_preorder, true);
        assert.ok(pdvOk.req.body.scheduled_for instanceof Date);
        assert.equal(pdvOk.req.body.preorder_note, 'Bolo de aniversário junto');

        // 5) POST Site (pagamento.html) encomenda sem scheduled_for -> retrocompatível (aceito com scheduled_for: null)
        const siteLegacyOk = await runMw(validateCreateOrderInput, {
            user: { id: 2, role: 'user' },
            body: {
                order_type: 'pickup',
                payment_method: 'Pix',
                is_preorder: true,
                preorder_note: 'Retirar às 19h',
                order_items: [{ menu_item_id: 1, quantity: 1 }],
            },
        });
        assert.equal(siteLegacyOk.err, null);
        assert.equal(siteLegacyOk.req.body.is_preorder, true);
        assert.equal(siteLegacyOk.req.body.scheduled_for, null);

        // 6) POST não-encomenda rejeita scheduled_for preenchido -> 400
        const nonPreorderWithDate = await runMw(validateCreateOrderInput, {
            user: { id: 1, role: 'admin' },
            body: {
                origin: 'pdv',
                order_type: 'pickup',
                payment_method: 'Pix',
                is_preorder: false,
                scheduled_for: futureIso,
                order_items: [{ menu_item_id: 1, quantity: 1 }],
            },
        });
        assert.equal(nonPreorderWithDate.err?.status, 400);

        // 7) PUT is_preorder: false limpa scheduled_for e preorder_note
        const putClear = await runMw(validateUpdateOrderInput, {
            user: { id: 1, role: 'admin' },
            body: { is_preorder: false },
        });
        assert.equal(putClear.err, null);
        assert.equal(putClear.req.body.is_preorder, false);
        assert.equal(putClear.req.body.scheduled_for, null);
        assert.equal(putClear.req.body.preorder_note, null);

        // 8) PUT com scheduled_for inválido -> 400
        const putBadDate = await runMw(validateUpdateOrderInput, {
            user: { id: 1, role: 'admin' },
            body: { scheduled_for: 'nao-e-data' },
        });
        assert.equal(putBadDate.err?.status, 400);

        // 9) GET /pedidos query: is_preorder e preorder_scope válidos e inválidos
        for (const scopeVal of ['today', 'upcoming', 'active', 'all']) {
            const qOk = await runMw(validateOrderQuery, {
                query: { is_preorder: 'true', preorder_scope: scopeVal },
            });
            assert.equal(qOk.err, null, `preorder_scope=${scopeVal} deve ser aceito`);
            assert.equal(qOk.req.orderFilters.isPreorder, true);
            assert.equal(qOk.req.orderFilters.preorderScope, scopeVal);
        }

        const qBadScope = await runMw(validateOrderQuery, {
            query: { preorder_scope: 'invalido' },
        });
        assert.equal(qBadScope.err?.status, 400);

        const qBadFlag = await runMw(validateOrderQuery, {
            query: { is_preorder: 'talvez' },
        });
        assert.equal(qBadFlag.err?.status, 400);
    });

    it('REG-097 (offline): rate limit por IP (IPv4 e IPv6 /64), anti-spoofing, isenção /uploads/menu, isolamento admin:<id>, login com zeramento no sucesso 200 e sessionLimiter', async () => {
        const jwt = require('jsonwebtoken');
        const errorHandler = require('../src/middlewares/errorHandler.js');
        const { validateEnv } = require('../src/cfg/validateEnv.js');
        const {
            resolveRateLimits,
            resolveLoginRateLimit,
            resolveSessionRateLimit,
            createLimiter,
            createWriteLimiter,
            createAuthLimiter,
            createLoginLimiter,
            createSessionLimiter,
        } = require('../src/middlewares/security.js');

        assert.equal(typeof resolveLoginRateLimit, 'function', 'resolveLoginRateLimit deve ser exportado');
        assert.equal(typeof resolveSessionRateLimit, 'function', 'resolveSessionRateLimit deve ser exportado');
        assert.equal(typeof createLoginLimiter, 'function', 'createLoginLimiter deve ser exportado');
        assert.equal(typeof createSessionLimiter, 'function', 'createSessionLimiter deve ser exportado');

        // E) Validadores e compatibilidade estrita com REG-021
        assert.deepEqual(resolveRateLimits({}, { isTest: false }), {
            general: 300,
            write: 100,
            auth: 15,
        });
        assert.equal(resolveLoginRateLimit({}, { isTest: false }), 15);
        assert.equal(resolveLoginRateLimit({ AUTH_RATE_LIMIT_MAX: '20' }, { isTest: false }), 20);
        assert.equal(resolveLoginRateLimit({ LOGIN_RATE_LIMIT_MAX: '8', AUTH_RATE_LIMIT_MAX: '20' }, { isTest: false }), 8);
        assert.throws(() => resolveLoginRateLimit({ LOGIN_RATE_LIMIT_MAX: '0' }, { isTest: false }));
        assert.throws(() => resolveLoginRateLimit({ LOGIN_RATE_LIMIT_MAX: 'abc' }, { isTest: false }));

        assert.equal(resolveSessionRateLimit({}, { isTest: false }), 60);
        assert.equal(resolveSessionRateLimit({ SESSION_RATE_LIMIT_MAX: '90' }, { isTest: false }), 90);
        assert.throws(() => resolveSessionRateLimit({ SESSION_RATE_LIMIT_MAX: '0' }, { isTest: false }));

        const validEnvBase = {
            APP_ENV: 'local',
            JWTSECRET: '9f4d8c2a1b7e6053d4f8a2c9e1b704589f4d8c2a1b7e6053d4f8a2c9e1b70458',
            SALTROUNDS: '4',
        };
        assert.throws(() => validateEnv({ ...validEnvBase, LOGIN_RATE_LIMIT_MAX: '0' }));
        assert.throws(() => validateEnv({ ...validEnvBase, SESSION_RATE_LIMIT_MAX: '0' }));
        assert.doesNotThrow(() =>
            validateEnv({ ...validEnvBase, LOGIN_RATE_LIMIT_MAX: '15', SESSION_RATE_LIMIT_MAX: '60' })
        );

        const loggedErrors = [];
        const loggedWarnings = [];
        const testLogger = {
            error: (err) => loggedErrors.push(err),
            warn: (warn) => loggedWarnings.push(warn),
        };

        // A + B + C) Isolamento por IP (IPv4 + IPv6 /64), anti-spoofing, isenção /uploads/menu e isolamento admin:<id>
        const generalApp = express();
        generalApp.set('trust proxy', 1);
        generalApp.use(createLimiter({ windowMs: 60000, limit: 2, logger: testLogger }));
        generalApp.use(createWriteLimiter({ windowMs: 60000, limit: 2, logger: testLogger }));
        generalApp.get('/menu', (req, res) => res.status(200).json({ ok: true, ip: req.ip }));
        generalApp.get('/uploads/menu/:file', (req, res) => res.status(200).send('img-bytes'));
        generalApp.head('/uploads/menu/:file', (req, res) => res.status(200).end());
        generalApp.post('/uploads/menu/:file', (req, res) => res.status(201).json({ ok: true }));
        generalApp.post('/pedidos', (req, res) => res.status(201).json({ ok: true }));
        generalApp.use(errorHandler);

        const generalSrv = http.createServer(generalApp);
        await new Promise((resolve) => generalSrv.listen(0, '127.0.0.1', resolve));
        try {
            const baseUrl = `http://127.0.0.1:${generalSrv.address().port}`;

            // A1) IPv4 isolamento e anti-spoofing de X-Forwarded-For
            const ip1a = await fetch(`${baseUrl}/menu`, { headers: { 'X-Forwarded-For': '203.0.113.10' } });
            assert.equal(ip1a.status, 200);
            const ip1b = await fetch(`${baseUrl}/menu`, { headers: { 'X-Forwarded-For': '203.0.113.10' } });
            assert.equal(ip1b.status, 200);
            const ip1c = await fetch(`${baseUrl}/menu`, { headers: { 'X-Forwarded-For': '203.0.113.10' } });
            assert.equal(ip1c.status, 429);

            // Novo IP começa zerado (remaining = 1 em limit = 2)
            const ip2a = await fetch(`${baseUrl}/menu`, { headers: { 'X-Forwarded-For': '203.0.113.20' } });
            assert.equal(ip2a.status, 200);
            assert.equal(ip2a.headers.get('ratelimit-remaining'), '1');

            // Spoofing à esquerda com salto confiável .10 à direita continua bloqueado
            const spoofed = await fetch(`${baseUrl}/menu`, {
                headers: { 'X-Forwarded-For': '198.51.100.99, 203.0.113.10' },
            });
            assert.equal(spoofed.status, 429);

            // A2) IPv6 agrupado por /64 (mesmo /64 compartilha; outro /64 começa zerado)
            const v6a = await fetch(`${baseUrl}/menu`, {
                headers: { 'X-Forwarded-For': '2001:db8:abcd:0001::1' },
            });
            assert.equal(v6a.status, 200);
            const v6b = await fetch(`${baseUrl}/menu`, {
                headers: { 'X-Forwarded-For': '2001:db8:abcd:0001::2' },
            });
            assert.equal(v6b.status, 200);
            const v6c = await fetch(`${baseUrl}/menu`, {
                headers: { 'X-Forwarded-For': '2001:db8:abcd:0001::3' },
            });
            assert.equal(v6c.status, 429);

            const v6Other64 = await fetch(`${baseUrl}/menu`, {
                headers: { 'X-Forwarded-For': '2001:db8:abcd:0002::1' },
            });
            assert.equal(v6Other64.status, 200);
            assert.equal(v6Other64.headers.get('ratelimit-remaining'), '1');

            // B) Isenção de imagens estáticas GET/HEAD /uploads/menu/* (POST continua limitado)
            const ipImg = '203.0.113.30';
            for (let i = 0; i < 4; i += 1) {
                const imgGet = await fetch(`${baseUrl}/uploads/menu/combo-${i}.jpg`, {
                    headers: { 'X-Forwarded-For': ipImg },
                });
                assert.equal(imgGet.status, 200);
            }
            const imgHead = await fetch(`${baseUrl}/uploads/menu/combo-head.jpg`, {
                method: 'HEAD',
                headers: { 'X-Forwarded-For': ipImg },
            });
            assert.equal(imgHead.status, 200);

            // Cota da API permanece intacta para ipImg
            const menuAfterImgs = await fetch(`${baseUrl}/menu`, { headers: { 'X-Forwarded-For': ipImg } });
            assert.equal(menuAfterImgs.status, 200);
            assert.equal(menuAfterImgs.headers.get('ratelimit-remaining'), '1');

            // POST em /uploads/menu/* NÃO é isento
            const ipPostImg = '203.0.113.31';
            assert.equal(
                (await fetch(`${baseUrl}/uploads/menu/fake`, { method: 'POST', headers: { 'X-Forwarded-For': ipPostImg } })).status,
                201
            );
            assert.equal(
                (await fetch(`${baseUrl}/uploads/menu/fake`, { method: 'POST', headers: { 'X-Forwarded-For': ipPostImg } })).status,
                201
            );
            assert.equal(
                (await fetch(`${baseUrl}/uploads/menu/fake`, { method: 'POST', headers: { 'X-Forwarded-For': ipPostImg } })).status,
                429
            );

            // C) Isolamento do Admin/PDV (admin:<id>) no Wi-Fi compartilhado com clientes
            const wifiIp = '203.0.113.50';
            const adminToken = jwt.sign(
                { user: { id: 7, role: 'admin' } },
                process.env.JWTSECRET,
                { algorithm: 'HS256', expiresIn: '15m', issuer: 'shima-api' }
            );
            const userToken = jwt.sign(
                { user: { id: 88, role: 'user' } },
                process.env.JWTSECRET,
                { algorithm: 'HS256', expiresIn: '15m', issuer: 'shima-api' }
            );
            const forgedAdminToken = jwt.sign(
                { user: { id: 7, role: 'admin' } },
                'segredo-errado-para-tentativa-de-forja-1234567890',
                { algorithm: 'HS256', expiresIn: '15m', issuer: 'shima-api' }
            );

            // Admin usa 1 via Bearer + 1 via cookie HttpOnly -> 3ª bate 429 só no admin:7
            assert.equal(
                (await fetch(`${baseUrl}/menu`, {
                    headers: { 'X-Forwarded-For': wifiIp, Authorization: `Bearer ${adminToken}` },
                })).status,
                200
            );
            assert.equal(
                (await fetch(`${baseUrl}/menu`, {
                    headers: { 'X-Forwarded-For': wifiIp, Cookie: `shima_access_token=${adminToken}` },
                })).status,
                200
            );
            assert.equal(
                (await fetch(`${baseUrl}/menu`, {
                    headers: { 'X-Forwarded-For': wifiIp, Authorization: `Bearer ${adminToken}` },
                })).status,
                429
            );

            // Cliente anônimo e cliente comum no mesmo Wi-Fi continuam com cota intacta (1ª e 2ª passam; 3ª com JWT forjado cai no IP e bloqueia)
            assert.equal(
                (await fetch(`${baseUrl}/menu`, { headers: { 'X-Forwarded-For': wifiIp } })).status,
                200
            );
            assert.equal(
                (await fetch(`${baseUrl}/menu`, {
                    headers: { 'X-Forwarded-For': wifiIp, Authorization: `Bearer ${userToken}` },
                })).status,
                200
            );
            const forgedBlocked = await fetch(`${baseUrl}/menu`, {
                headers: { 'X-Forwarded-For': wifiIp, Authorization: `Bearer ${forgedAdminToken}` },
            });
            assert.equal(forgedBlocked.status, 429, 'Token adulterado com role admin não pode burlar rate limit do IP');

            // Write limiter também isola admin:<id> dos clientes no mesmo Wi-Fi
            const wifiWriteIp = '203.0.113.51';
            const adminWriteToken = jwt.sign(
                { user: { id: 9, role: 'admin' } },
                process.env.JWTSECRET,
                { algorithm: 'HS256', expiresIn: '15m', issuer: 'shima-api' }
            );
            assert.equal(
                (await fetch(`${baseUrl}/pedidos`, {
                    method: 'POST',
                    headers: { 'X-Forwarded-For': wifiWriteIp, Authorization: `Bearer ${adminWriteToken}` },
                })).status,
                201
            );
            assert.equal(
                (await fetch(`${baseUrl}/pedidos`, {
                    method: 'POST',
                    headers: { 'X-Forwarded-For': wifiWriteIp, Authorization: `Bearer ${adminWriteToken}` },
                })).status,
                201
            );
            assert.equal(
                (await fetch(`${baseUrl}/pedidos`, {
                    method: 'POST',
                    headers: { 'X-Forwarded-For': wifiWriteIp, Authorization: `Bearer ${adminWriteToken}` },
                })).status,
                429
            );
            assert.equal(
                (await fetch(`${baseUrl}/pedidos`, {
                    method: 'POST',
                    headers: { 'X-Forwarded-For': wifiWriteIp },
                })).status,
                201,
                'Cliente no mesmo Wi-Fi não pode ser bloqueado por escritas do PDV/Admin'
            );
        } finally {
            await new Promise((resolve) => generalSrv.close(resolve));
        }

        // D + E) createLoginLimiter (reset no sucesso 200, isolamento conta/IP, anti-bypass OWASP, anti-spraying) + createSessionLimiter
        const authApp = express();
        authApp.set('trust proxy', 1);
        authApp.use(express.json());
        const loginLim = createLoginLimiter({ windowMs: 60000, limit: 2, ipCeilingLimit: 5, logger: testLogger });
        const sessionLim = createSessionLimiter({ windowMs: 60000, limit: 2, logger: testLogger });
        const authLim = createAuthLimiter({ windowMs: 60000, limit: 2, logger: testLogger });

        authApp.post('/login', loginLim, (req, res) => {
            if (req.body && req.body.password === 'Correta123') {
                return res.status(200).json({ ok: true });
            }
            return res.status(401).json({ msg: 'Credenciais inválidas', status: 401 });
        });
        authApp.post('/refresh', sessionLim, (req, res) => res.status(200).json({ refreshed: true }));
        authApp.post('/register', authLim, (req, res) => res.status(201).json({ created: true }));
        authApp.use(errorHandler);

        const authSrv = http.createServer(authApp);
        await new Promise((resolve) => authSrv.listen(0, '127.0.0.1', resolve));
        try {
            const authUrl = `http://127.0.0.1:${authSrv.address().port}`;
            const postLogin = (ip, body) =>
                fetch(`${authUrl}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
                    body: JSON.stringify(body),
                });

            // 1) Conta A no IP .10: falha 1x -> sucesso 200 ZERA contador -> permite 2 novas falhas até 429 na 3ª
            assert.equal((await postLogin('203.0.113.10', { phone: '27999998888', password: 'err1' })).status, 401);
            assert.equal((await postLogin('203.0.113.10', { phone: '27999998888', password: 'Correta123' })).status, 200);
            assert.equal((await postLogin('203.0.113.10', { phone: '27999998888', password: 'err2' })).status, 401);
            assert.equal((await postLogin('203.0.113.10', { phone: '27999998888', password: 'err3' })).status, 401);
            assert.equal((await postLogin('203.0.113.10', { phone: '27999998888', password: 'err4' })).status, 429);

            // 2) Novo IP (.20) para Conta A e Conta B no mesmo IP (.10) começam zerados
            assert.equal((await postLogin('203.0.113.20', { phone: '27999998888', password: 'Correta123' })).status, 200);
            assert.equal((await postLogin('203.0.113.10', { phone: '27988887777', password: 'Correta123' })).status, 200);

            // 3) Normalização de telefone e CPF (máscara / +55 não burla rate limit)
            assert.equal((await postLogin('203.0.113.11', { phone: '(27) 99999-8888', password: 'err1' })).status, 401);
            assert.equal((await postLogin('203.0.113.11', { phone: '+55 27 99999-8888', password: 'err2' })).status, 401);
            assert.equal((await postLogin('203.0.113.11', { phone: '27999998888', password: 'err3' })).status, 429);

            assert.equal((await postLogin('203.0.113.12', { cpf: '111.222.333-44', password: 'err1' })).status, 401);
            assert.equal((await postLogin('203.0.113.12', { cpf: '11122233344', password: 'err2' })).status, 401);
            assert.equal((await postLogin('203.0.113.12', { cpf: '111.222.333-44', password: 'err3' })).status, 429);

            // 4) Anti-bypass OWASP: logar na conta do atacante NÃO zera tentativas falhas na conta da vítima
            const attackerIp = '198.51.100.7';
            assert.equal((await postLogin(attackerIp, { phone: '27911112222', password: 'err1' })).status, 401);
            assert.equal((await postLogin(attackerIp, { phone: '27977776666', password: 'Correta123' })).status, 200);
            assert.equal((await postLogin(attackerIp, { phone: '27911112222', password: 'err2' })).status, 401);
            assert.equal(
                (await postLogin(attackerIp, { phone: '27911112222', password: 'err3' })).status,
                429,
                'Login válido na própria conta do atacante não pode zerar contador da vítima'
            );

            // 5) Anti-spraying: 5 contas distintas falhando no mesmo IP -> 6ª conta bloqueia por teto secundário de IP
            const sprayIp = '198.51.100.8';
            for (let i = 1; i <= 5; i += 1) {
                assert.equal(
                    (await postLogin(sprayIp, { phone: `2799000000${i}`, password: 'err' })).status,
                    401
                );
            }
            assert.equal(
                (await postLogin(sprayIp, { phone: '27990000006', password: 'err' })).status,
                429,
                'Teto secundário por IP deve bloquear password spraying entre múltiplas contas'
            );

            // 6) 8 logins bem-sucedidos seguidos no mesmo IP nunca sofrem bloqueio
            const legitIp = '198.51.100.9';
            for (let i = 0; i < 8; i += 1) {
                assert.equal(
                    (await postLogin(legitIp, { phone: '27988001122', password: 'Correta123' })).status,
                    200
                );
            }

            // 7) sessionLimiter é isolado de authLimiter
            const sessIp = '198.51.100.10';
            assert.equal(
                (await fetch(`${authUrl}/refresh`, { method: 'POST', headers: { 'X-Forwarded-For': sessIp } })).status,
                200
            );
            assert.equal(
                (await fetch(`${authUrl}/refresh`, { method: 'POST', headers: { 'X-Forwarded-For': sessIp } })).status,
                200
            );
            assert.equal(
                (await fetch(`${authUrl}/refresh`, { method: 'POST', headers: { 'X-Forwarded-For': sessIp } })).status,
                429
            );
            assert.equal(
                (await fetch(`${authUrl}/register`, { method: 'POST', headers: { 'X-Forwarded-For': sessIp } })).status,
                201,
                'Esgotar sessionLimiter (/refresh) não deve bloquear authLimiter (/register)'
            );
        } finally {
            await new Promise((resolve) => authSrv.close(resolve));
        }

        assert.equal(loggedErrors.length, 0, `express-rate-limit não deve emitir ValidationError: ${loggedErrors.map((e) => e.message).join('; ')}`);
        assert.equal(loggedWarnings.length, 0, `express-rate-limit não deve emitir warnings: ${loggedWarnings.map((w) => w.message).join('; ')}`);
    });
});
