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

async function waitForDatabase() {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            await dataSource.sequelize.authenticate();
            console.log(`[migrate] Conexão com MySQL estabelecida (tentativa ${attempt}/${MAX_ATTEMPTS}).`);
            return;
        } catch (err) {
            if (attempt === MAX_ATTEMPTS) {
                throw new Error(
                    `Não foi possível conectar ao MySQL após ${MAX_ATTEMPTS} tentativas: ${err.message}`
                );
            }
            console.log(
                `[migrate] Aguardando MySQL ficar disponível (${attempt}/${MAX_ATTEMPTS})...`
            );
            await sleep(RETRY_DELAY_MS);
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

main().catch((err) => {
    console.error('[migrate] Falha na inicialização do banco:', err.message || err);
    process.exit(1);
});
