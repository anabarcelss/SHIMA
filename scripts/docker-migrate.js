#!/usr/bin/env node
// Script de inicialização do container `migrate`: aguarda o MySQL, aplica migrations, provisiona usuário de menor privilégio e roda seeders sob demanda

require('dotenv/config');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const dataSource = require('../src/models');
const { resolveDbAppUser, resolveDbAppPassword } = require('../src/cfg/dbAppAuth.js');

const rootDir = path.resolve(__dirname, '..');
const MAX_ATTEMPTS = Number(process.env.DB_WAIT_MAX_ATTEMPTS) || 30;
const RETRY_DELAY_MS = Number(process.env.DB_WAIT_INTERVAL_MS) || 2000;

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMySQLAccessDeniedError(err) {
    if (!err) return false;
    const codes = [err.code, err.parent && err.parent.code, err.original && err.original.code];
    const errnos = [err.errno, err.parent && err.parent.errno, err.original && err.original.errno];
    if (codes.includes('ER_ACCESS_DENIED_ERROR') || errnos.includes(1045)) {
        return true;
    }
    return /Access denied for user/i.test(String(err.message || ''));
}

async function waitForDatabase(options = {}) {
    const {
        authenticateFn = () => dataSource.sequelize.authenticate(),
        maxAttempts = MAX_ATTEMPTS,
        retryDelayMs = RETRY_DELAY_MS,
        maxAuthFailures = 2,
        logger = console,
    } = options;

    let authFailures = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            await authenticateFn();
            logger.log(`[migrate] Conexão com MySQL estabelecida (tentativa ${attempt}/${maxAttempts}).`);
            return;
        } catch (err) {
            if (isMySQLAccessDeniedError(err)) {
                authFailures += 1;
                if (authFailures >= maxAuthFailures || attempt === maxAttempts) {
                    throw new Error(
                        `Credenciais MySQL recusadas (${err.message}). A senha em MYSQL_ROOT_PASSWORD/DB_PASS do .env diverge da senha gravada no volume mysql-data já existente. Execute "npm run db:sync-root" (scripts/sync-mysql-root.sh) na VPS para ressincronizar sem perder dados nem deslogar o WhatsApp.`
                    );
                }
            } else if (attempt === maxAttempts) {
                throw new Error(
                    `Não foi possível conectar ao MySQL após ${maxAttempts} tentativas: ${err.message}`
                );
            }
            logger.log(
                `[migrate] Aguardando MySQL ficar disponível (${attempt}/${maxAttempts})...`
            );
            await sleep(retryDelayMs);
        }
    }
}

function runSequelizeCli(args) {
    execFileSync('npx', ['sequelize-cli', ...args], {
        cwd: rootDir,
        stdio: 'inherit',
        env: process.env,
    });
}

async function ensureLeastPrivilegeAppUser() {
    const appUser = resolveDbAppUser(process.env);
    const appPassword = resolveDbAppPassword(process.env);

    const dbNames = Array.from(
        new Set(
            [process.env.DB_NAME, process.env.DB_NAME_PROD, process.env.DATABASE]
                .map((item) => (item !== undefined ? String(item).trim() : ''))
                .filter(Boolean)
        )
    );
    if (dbNames.length === 0) {
        dbNames.push('shima_database');
    }

    for (const dbName of dbNames) {
        if (!/^[A-Za-z0-9_]{1,64}$/.test(dbName)) {
            throw new Error(`Nome de banco inválido para concessão de privilégios: ${dbName}`);
        }
    }

    const escapedUser = dataSource.sequelize.escape(appUser);
    const escapedPass = dataSource.sequelize.escape(appPassword);

    await dataSource.sequelize.query(
        `CREATE USER IF NOT EXISTS ${escapedUser}@'%' IDENTIFIED BY ${escapedPass}`
    );
    await dataSource.sequelize.query(
        `ALTER USER ${escapedUser}@'%' IDENTIFIED BY ${escapedPass}`
    );

    for (const dbName of dbNames) {
        await dataSource.sequelize.query(
            `GRANT SELECT, INSERT, UPDATE, DELETE ON \`${dbName}\`.* TO ${escapedUser}@'%'`
        );
    }

    await dataSource.sequelize.query('FLUSH PRIVILEGES');
    console.log(
        `[migrate] Usuário dedicado '${appUser}' configurado com menor privilégio (SELECT, INSERT, UPDATE, DELETE).`
    );
}

async function main() {
    try {
        await waitForDatabase();

        console.log('[migrate] Executando migrations (npx sequelize-cli db:migrate)...');
        runSequelizeCli(['db:migrate']);

        if (process.env.SKIP_DB_USER_PROVISION !== 'true') {
            await ensureLeastPrivilegeAppUser();
        }

        const shouldRunSeeders = ['true', '1'].includes(
            String(process.env.RUN_SEEDERS || '').trim().toLowerCase()
        );

        if (shouldRunSeeders) {
            const [rows] = await dataSource.sequelize.query(
                'SELECT COUNT(*) AS total FROM customers'
            );
            const customerCount = Number(rows[0]?.total || 0);

            if (customerCount === 0) {
                console.log('[migrate] Tabela customers vazia; aplicando todos os seeders demo...');
                runSequelizeCli(['db:seed:all']);
            } else {
                console.log(
                    `[migrate] Banco já possui ${customerCount} cliente(s); aplicando apenas os seeders idempotentes do cardápio oficial e unidades...`
                );
                runSequelizeCli([
                    'db:seed',
                    '--seed',
                    '20261129120002-seed-menu-items.js',
                ]);
                runSequelizeCli([
                    'db:seed',
                    '--seed',
                    '20261129120004-seed-units.js',
                ]);
            }
        } else {
            console.log('[migrate] RUN_SEEDERS não habilitado; etapa de seeders ignorada.');
        }

        console.log('[migrate] Banco de dados pronto.');
    } finally {
        await dataSource.sequelize.close().catch(() => {});
    }
}

if (require.main === module) {
    main().catch((err) => {
        console.error('[migrate] Falha na inicialização do banco:', err.message || err);
        process.exit(1);
    });
}

module.exports = {
    waitForDatabase,
    isMySQLAccessDeniedError,
    ensureLeastPrivilegeAppUser,
    main,
};
