#!/usr/bin/env node
// Script de inicialização do container `migrate`: aguarda o MySQL, aplica migrations e seeders sob demanda

require('dotenv/config');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const dataSource = require('../src/models');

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

async function main() {
    try {
        await waitForDatabase();

        console.log('[migrate] Executando migrations (npx sequelize-cli db:migrate)...');
        runSequelizeCli(['db:migrate']);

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
                    `[migrate] Banco já possui ${customerCount} cliente(s); aplicando apenas o seeder idempotente do cardápio oficial...`
                );
                runSequelizeCli([
                    'db:seed',
                    '--seed',
                    '20261116223000-demo-menu-items.js',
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
