#!/usr/bin/env node
"use strict"

const path = require('node:path')
const { spawnSync } = require('node:child_process')

const rootDir = path.resolve(__dirname, '..')

function printHelp() {
    console.log(`
Bateria de Testes — Frontend SHIMA

Uso:
  npm test                    Executa as suítes automatizadas (Integração + Não-Regressão + Segurança/XSS + CI/CD + Lint)
  npm run test:integration    Executa apenas tests/integration.test.js
  npm run test:regression     Executa apenas tests/regression.test.js
  npm run test:security       Executa apenas tests/security.test.js
  npm run test:cicd           Executa apenas tests/cicd.test.js
  npm run test:live           Executa integração ao vivo contra o backend shima + MySQL
  npm run lint                Executa verificação de lint de importações (scripts/lint-imports.js)
  node ./tests/runTests.js --help
`)
}

function runSuite(testFile) {
    return spawnSync(process.execPath, ['--test', path.join(__dirname, testFile)], {
        cwd: rootDir,
        encoding: 'utf8',
        stdio: 'inherit',
    })
}

function main() {
    const arg = process.argv[2] || ''

    if (arg === '--help' || arg === '-h') {
        printHelp()
        process.exit(0)
    }

    if (arg === '--integration') {
        process.exit(runSuite('integration.test.js').status ?? 1)
    }

    if (arg === '--regression') {
        process.exit(runSuite('regression.test.js').status ?? 1)
    }

    if (arg === '--security') {
        process.exit(runSuite('security.test.js').status ?? 1)
    }

    if (arg === '--cicd') {
        process.exit(runSuite('cicd.test.js').status ?? 1)
    }

    if (arg === '--live') {
        process.exit(runSuite('liveBackend.test.js').status ?? 1)
    }

    if (arg === '--lint') {
        const res = spawnSync(process.execPath, [path.join(rootDir, 'scripts/lint-imports.js')], {
            cwd: rootDir,
            encoding: 'utf8',
            stdio: 'inherit',
        })
        process.exit(res.status ?? 1)
    }

    if (arg !== '') {
        console.error(`Opção desconhecida: ${arg}`)
        printHelp()
        process.exit(1)
    }

    const resultados = []

    console.log('\n[1/5] Executando testes de integração (tests/integration.test.js)...')
    resultados.push({
        nome: 'Integração Frontend (tests/integration.test.js)',
        ok: runSuite('integration.test.js').status === 0,
    })

    console.log('\n[2/5] Executando suíte de não-regressão (tests/regression.test.js)...')
    resultados.push({
        nome: 'Não-Regressão (tests/regression.test.js)',
        ok: runSuite('regression.test.js').status === 0,
    })

    console.log('\n[3/5] Executando suíte de segurança e XSS (tests/security.test.js)...')
    resultados.push({
        nome: 'Segurança e Anti-XSS (tests/security.test.js)',
        ok: runSuite('security.test.js').status === 0,
    })

    console.log('\n[4/5] Executando suíte da esteira CI/CD (tests/cicd.test.js)...')
    resultados.push({
        nome: 'Esteira CI/CD (tests/cicd.test.js)',
        ok: runSuite('cicd.test.js').status === 0,
    })

    console.log('\n[5/5] Executando verificação de lint de importações (scripts/lint-imports.js)...')
    resultados.push({
        nome: 'Lint de Importações (scripts/lint-imports.js)',
        ok:
            spawnSync(process.execPath, [path.join(rootDir, 'scripts/lint-imports.js')], {
                cwd: rootDir,
                encoding: 'utf8',
                stdio: 'inherit',
            }).status === 0,
    })

    console.log('\n================ RESUMO DOS TESTES — SHIMA FRONTEND ================')
    for (const item of resultados) {
        console.log(`  ${item.ok ? '✔ PASSOU' : '✖ FALHOU'} — ${item.nome}`)
    }
    console.log('====================================================================\n')

    process.exit(resultados.every((r) => r.ok) ? 0 : 1)
}

main()
