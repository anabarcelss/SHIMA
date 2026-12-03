#!/usr/bin/env node
'use strict';

// Regra de lint obrigatória do SHIMA: garante importações diretas com require() sem path.resolve/path.join estático ou node_modules externo.

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');

// Arquivos autorizados a carregar módulos dinamicamente em tempo de execução
const DYNAMIC_REQUIRE_ALLOWLIST = new Set([
    'src/models/index.js',
]);

const REGEX_REQUIRE_PATH_RESOLVE = new RegExp('require\\s*\\(\\s*path\\.resolve\\s*\\(');
const REGEX_REQUIRE_STATIC_JOIN = new RegExp('require\\s*\\(\\s*path\\.join\\s*\\(\\s*__dirname\\s*,\\s*[\'"`]');
const REGEX_REQUIRE_ANY_PATH_JOIN = new RegExp('require\\s*\\(\\s*path\\.join\\s*\\(');
const REGEX_REQUIRE_NODE_MODULES = new RegExp('require\\s*\\(\\s*[\'"`][^\\s\'"`]*node_modules[^\\s\'"`]*[\'"`]\\s*\\)');

function collectJsFiles(dirPath) {
    if (!fs.existsSync(dirPath)) return [];
    const collected = [];
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name.startsWith('.wwebjs')) {
            continue;
        }
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            collected.push(...collectJsFiles(fullPath));
        } else if (entry.name.endsWith('.js')) {
            collected.push(fullPath);
        }
    }
    return collected;
}

function lintSourceContent(content, relPath = '') {
    const normalizedRel = String(relPath || '').replace(/\\/g, '/');
    const violations = [];

    if (REGEX_REQUIRE_PATH_RESOLVE.test(content)) {
        violations.push(`${normalizedRel}: proibido usar path.resolve() dentro de require(); use caminho relativo direto ou nome do pacote.`);
    }
    if (REGEX_REQUIRE_STATIC_JOIN.test(content)) {
        violations.push(`${normalizedRel}: proibido usar path.join(__dirname, 'literal') dentro de require(); use require('./caminho').`);
    }
    if (!DYNAMIC_REQUIRE_ALLOWLIST.has(normalizedRel) && REGEX_REQUIRE_ANY_PATH_JOIN.test(content)) {
        violations.push(`${normalizedRel}: proibido usar path.join() dentro de require() fora da lista de exceções documentadas.`);
    }
    if (REGEX_REQUIRE_NODE_MODULES.test(content)) {
        violations.push(`${normalizedRel}: proibido importar apontando para node_modules; declare em package.json e use require('pacote').`);
    }

    return violations;
}

function lintRepository(targetRoot = ROOT_DIR) {
    const files = [];
    for (const rootFile of ['app.js', 'server.js']) {
        const full = path.join(targetRoot, rootFile);
        if (fs.existsSync(full)) files.push(full);
    }
    for (const subDir of ['src', 'tests', 'scripts']) {
        files.push(...collectJsFiles(path.join(targetRoot, subDir)));
    }

    const allViolations = [];
    for (const filePath of files) {
        const relPath = path.relative(targetRoot, filePath);
        const content = fs.readFileSync(filePath, 'utf8');
        allViolations.push(...lintSourceContent(content, relPath));
    }

    return { filesChecked: files.length, violations: allViolations };
}

if (require.main === module) {
    const result = lintRepository();
    if (result.violations.length > 0) {
        console.error('✖ Violações na regra de lint (require/path.resolve):');
        for (const v of result.violations) {
            console.error(`  - ${v}`);
        }
        process.exit(1);
    }
    console.log(`✔ Lint OK (${result.filesChecked} arquivos .js verificados sem violações).`);
}

module.exports = {
    lintSourceContent,
    lintRepository,
};
