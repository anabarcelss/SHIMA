const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const deployScriptPath = path.join(rootDir, 'scripts', 'deploy-backend-vps.sh');
const workflowPath = path.join(rootDir, '.github', 'workflows', 'deploy-backend.yml');
const cicdDocPath = path.join(rootDir, 'CICD.md');

function resolveBashExecutable() {
    if (process.platform !== 'win32') return 'bash';
    const candidates = [
        process.env.GIT_BASH_PATH,
        'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
        'C:\\Program Files (x86)\\Git\\usr\\bin\\bash.exe',
    ].filter(Boolean);
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
    }
    return 'bash';
}

const tempDirs = [];

function createTempDir(prefix) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
}

after(() => {
    for (const dir of tempDirs) {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

function git(cwd, args, extraEnv = {}) {
    const res = spawnSync('git', args, {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, ...extraEnv },
    });
    if (res.status !== 0) {
        throw new Error(`git ${args.join(' ')} falhou (${res.status}): ${res.stderr || res.stdout}`);
    }
    return (res.stdout || '').trim();
}

function writeExecutable(filePath, content) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, { mode: 0o755 });
    fs.chmodSync(filePath, 0o755);
}

function createTempGitRepos() {
    const tmpDir = createTempDir('shima-cicd-backend-');
    const originDir = path.join(tmpDir, 'origin.git');
    const seedDir = path.join(tmpDir, 'seed');
    const vpsDir = path.join(tmpDir, 'vps');
    const binDir = path.join(tmpDir, 'bin');
    const logFile = path.join(tmpDir, 'stubs.log');
    const smokeScript = path.join(tmpDir, 'smoke.sh');

    fs.mkdirSync(originDir, { recursive: true });
    fs.mkdirSync(seedDir, { recursive: true });
    fs.mkdirSync(binDir, { recursive: true });
    fs.writeFileSync(logFile, '');

    git(originDir, ['init', '--bare', '-b', 'backend-dev']);
    git(seedDir, ['init', '-b', 'backend-dev']);
    git(seedDir, ['config', 'user.name', 'CI Test']);
    git(seedDir, ['config', 'user.email', 'ci@shima.local']);

    const files = {
        'docker-compose.yml': 'services:\n  api:\n    image: shima-api\n',
        Caddyfile: ':80 {\n  reverse_proxy api:3000\n}\n',
        'package.json': '{"name":"shima","version":"1.0.0"}\n',
        'package-lock.json': '{"name":"shima","lockfileVersion":3}\n',
        'Dockerfile.bot': 'FROM node:22-bookworm-slim\n',
        'src/routes/orderRoutes.js': '// v1\nmodule.exports = {};\n',
        'src/cfg/whatsappWeb.js': '// bot v1\nmodule.exports = {};\n',
        'src/migrations/.gitkeep': '',
        'scripts/backup-mysql.sh': `#!/usr/bin/env bash
set -euo pipefail
echo "BACKUP_CALLED" >> "\${STUB_LOG:?}"
if [ "\${STUB_BACKUP_FAIL:-0}" = "1" ]; then
    echo "Backup falhou simulado" >&2
    exit 1
fi
exit 0
`,
    };

    for (const [relPath, content] of Object.entries(files)) {
        const fullPath = path.join(seedDir, relPath);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(fullPath, content);
        if (relPath.endsWith('.sh')) {
            fs.chmodSync(fullPath, 0o755);
        }
    }

    git(seedDir, ['add', '.']);
    git(seedDir, ['commit', '-m', 'chore: initial backend-dev']);
    git(seedDir, ['remote', 'add', 'origin', originDir]);
    git(seedDir, ['push', '-u', 'origin', 'backend-dev']);

    // Cria branch de produção `backend` com um commit próprio
    git(seedDir, ['checkout', '-b', 'backend']);
    fs.writeFileSync(path.join(seedDir, 'PROD_MARKER.txt'), 'production branch\n');
    git(seedDir, ['add', 'PROD_MARKER.txt']);
    git(seedDir, ['commit', '-m', 'chore: prod branch baseline']);
    git(seedDir, ['push', '-u', 'origin', 'backend']);
    const backendProdSha = git(seedDir, ['rev-parse', 'HEAD']);

    // Retorna seedDir para backend-dev
    git(seedDir, ['checkout', 'backend-dev']);
    const initialDevSha = git(seedDir, ['rev-parse', 'HEAD']);

    // Clona para vpsDir na branch backend-dev e cria .env não versionado
    git(tmpDir, ['clone', '--branch', 'backend-dev', originDir, vpsDir]);
    git(vpsDir, ['config', 'user.name', 'VPS Deploy']);
    git(vpsDir, ['config', 'user.email', 'vps@shima.local']);
    const envContent = 'APP_ENV=production\nJWTSECRET=segredo_local_preservado_1234567890\n';
    fs.writeFileSync(path.join(vpsDir, '.env'), envContent);

    // Stubs de docker, curl e smoke test
    writeExecutable(
        path.join(binDir, 'docker'),
        `#!/usr/bin/env bash
set -euo pipefail
echo "DOCKER: $*" >> "\${STUB_LOG:?}"
if [ "\${STUB_DRAIN_STDIN:-0}" = "1" ] && [ "\${1:-}" = "compose" ] && [ "\${2:-}" = "run" ]; then
    cat >/dev/null
fi
if [ "\${1:-}" = "inspect" ]; then
    container="\${@: -1}"
    current_sha="$(git -C "\${BACKEND_DIR}" rev-parse HEAD 2>/dev/null || echo "")"
    if [ "$container" = "shima-api" ] && [ -n "\${STUB_FAIL_API_SHA:-}" ] && [ "$current_sha" = "\${STUB_FAIL_API_SHA}" ]; then
        echo "unhealthy"
        exit 0
    fi
    echo "healthy"
    exit 0
fi
exit 0
`
    );

    writeExecutable(
        path.join(binDir, 'curl'),
        `#!/usr/bin/env bash
set -euo pipefail
echo "CURL: $*" >> "\${STUB_LOG:?}"
current_sha="$(git -C "\${BACKEND_DIR}" rev-parse HEAD 2>/dev/null || echo "")"
if [ -n "\${STUB_FAIL_API_SHA:-}" ] && [ "$current_sha" = "\${STUB_FAIL_API_SHA}" ]; then
    exit 22
fi
exit 0
`
    );

    writeExecutable(
        smokeScript,
        `#!/usr/bin/env bash
set -euo pipefail
echo "SMOKE_CALLED" >> "\${STUB_LOG:?}"
if [ "\${STUB_SMOKE_FAIL:-0}" = "1" ]; then
    echo "Smoke test falhou simulado" >&2
    exit 1
fi
exit 0
`
    );

    function commitToOrigin(branch, updates, message) {
        git(seedDir, ['checkout', branch]);
        for (const [relPath, content] of Object.entries(updates)) {
            const fullPath = path.join(seedDir, relPath);
            fs.mkdirSync(path.dirname(fullPath), { recursive: true });
            fs.writeFileSync(fullPath, content);
        }
        git(seedDir, ['add', '.']);
        git(seedDir, ['commit', '-m', message]);
        git(seedDir, ['push', 'origin', branch]);
        return git(seedDir, ['rev-parse', 'HEAD']);
    }

    function runDeploy({ deployBranch = 'backend-dev', viaStdin = false, extraEnv = {} } = {}) {
        fs.writeFileSync(logFile, '');
        const bashExe = resolveBashExecutable();
        const extraPathParts = [binDir];
        if (path.isAbsolute(bashExe)) {
            extraPathParts.push(path.dirname(bashExe));
        }
        const env = {
            ...process.env,
            PATH: `${extraPathParts.join(path.delimiter)}${path.delimiter}${process.env.PATH || ''}`,
            BACKEND_DIR: vpsDir,
            FRONTEND_DIR: tmpDir,
            DEPLOY_BRANCH: deployBranch,
            BACKUP_SCRIPT: path.join(vpsDir, 'scripts', 'backup-mysql.sh'),
            SMOKE_TEST_SCRIPT: smokeScript,
            STUB_LOG: logFile,
            HEALTHCHECK_RETRIES: '2',
            HEALTHCHECK_INTERVAL_SEC: '0',
            ...extraEnv,
        };

        if (viaStdin) {
            const scriptBody = fs.readFileSync(deployScriptPath, 'utf8');
            return spawnSync(bashExe, ['-s'], {
                cwd: tmpDir,
                input: scriptBody,
                encoding: 'utf8',
                env,
            });
        }

        return spawnSync(bashExe, [deployScriptPath], {
            cwd: tmpDir,
            encoding: 'utf8',
            env,
        });
    }

    function readLogLines() {
        return fs
            .readFileSync(logFile, 'utf8')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean);
    }

    return {
        tmpDir,
        originDir,
        seedDir,
        vpsDir,
        envContent,
        initialDevSha,
        backendProdSha,
        commitToOrigin,
        runDeploy,
        readLogLines,
    };
}

describe('Esteira CI/CD — Backend SHIMA (tests/cicd.test.js)', () => {
    it('CICD-01: script de deploy valida DEPLOY_BRANCH estritamente (anti-injection) e suporta --help', () => {
        assert.equal(
            fs.existsSync(deployScriptPath),
            true,
            'scripts/deploy-backend-vps.sh deve existir'
        );

        const helpBash = resolveBashExecutable();
        const helpEnv = path.isAbsolute(helpBash)
            ? { ...process.env, PATH: `${path.dirname(helpBash)}${path.delimiter}${process.env.PATH || ''}` }
            : process.env;
        const helpRes = spawnSync(helpBash, [deployScriptPath, '--help'], { encoding: 'utf8', env: helpEnv });
        assert.equal(helpRes.status, 0, '--help deve retornar código 0');
        assert.match(helpRes.stdout, /DEPLOY_BRANCH/);

        const ctx = createTempGitRepos();
        const invalidBranches = ['', 'feature/x', 'backend-dev; rm -rf /', '$(whoami)', 'main'];

        for (const branch of invalidBranches) {
            const res = ctx.runDeploy({ deployBranch: branch });
            assert.notEqual(
                res.status,
                0,
                `Branch inválida "${branch}" deve encerrar com erro`
            );
            assert.equal(
                ctx.readLogLines().length,
                0,
                `Branch inválida "${branch}" não deve executar comandos docker/curl/smoke`
            );
            assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), ctx.initialDevSha);
        }
    });

    it('CICD-02: deploy inteligente do backend preserva .env, atualiza api/migrate sem reiniciar bot nem caddy', () => {
        const ctx = createTempGitRepos();
        const sha1 = ctx.commitToOrigin(
            'backend-dev',
            { 'src/routes/orderRoutes.js': '// v2 rota atualizada\nmodule.exports = { v: 2 };\n' },
            'feat: atualiza rota de pedidos'
        );

        const res1 = ctx.runDeploy({ deployBranch: 'backend-dev', viaStdin: false });
        assert.equal(res1.status, 0, `Deploy falhou: ${res1.stderr}\n${res1.stdout}`);
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), sha1);
        assert.equal(fs.readFileSync(path.join(ctx.vpsDir, '.env'), 'utf8'), ctx.envContent);

        const logs1 = ctx.readLogLines();
        assert.ok(logs1.some((l) => l.includes('compose up -d mysql')));
        assert.ok(logs1.some((l) => l.includes('compose build migrate api')));
        assert.ok(logs1.some((l) => l.includes('compose run --rm migrate')));
        assert.ok(logs1.some((l) => l.includes('compose up -d --no-deps api')));
        assert.ok(logs1.some((l) => l.startsWith('DOCKER: inspect') && l.includes('shima-api')));
        assert.ok(logs1.some((l) => l.startsWith('CURL:') && l.includes('/health')));
        assert.ok(logs1.includes('SMOKE_CALLED'));
        assert.equal(logs1.includes('BACKUP_CALLED'), false, 'Sem migration não deve exigir backup extra');
        assert.equal(
            logs1.some((l) => l.includes(' bot') || l.includes('shima-bot')),
            false,
            'Não deve reiniciar bot WhatsApp quando apenas rota da API mudou'
        );
        assert.equal(
            logs1.some((l) => l.includes(' caddy') || l.includes('shima-proxy')),
            false,
            'Não deve reiniciar Caddy quando Caddyfile não mudou'
        );

        // Também valida execução via stdin (bash -s < scripts/deploy-backend-vps.sh)
        const sha2 = ctx.commitToOrigin(
            'backend-dev',
            { 'src/routes/orderRoutes.js': '// v3\nmodule.exports = { v: 3 };\n' },
            'feat: v3 via stdin'
        );
        const res2 = ctx.runDeploy({ deployBranch: 'backend-dev', viaStdin: true });
        assert.equal(res2.status, 0, `Deploy via stdin falhou: ${res2.stderr}\n${res2.stdout}`);
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), sha2);
    });

    it('CICD-03: executa backup automático do MySQL antes de novas migrations e faz rollback se o backup falhar', () => {
        const ctx = createTempGitRepos();
        const shaMig = ctx.commitToOrigin(
            'backend-dev',
            { 'src/migrations/20261202000000-nova.js': 'module.exports = { up: async () => {} };\n' },
            'feat: adiciona migration'
        );

        const okRes = ctx.runDeploy({ deployBranch: 'backend-dev' });
        assert.equal(okRes.status, 0, `Deploy com migration falhou: ${okRes.stderr}`);
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), shaMig);

        const okLogs = ctx.readLogLines();
        const backupIdx = okLogs.indexOf('BACKUP_CALLED');
        const migrateIdx = okLogs.findIndex((l) => l.includes('compose run --rm migrate'));
        assert.ok(backupIdx >= 0, 'Backup automático deve ser executado quando há nova migration');
        assert.ok(migrateIdx > backupIdx, 'Backup deve ocorrer ANTES do migrate');

        // Agora simula falha do backup em uma segunda migration
        ctx.commitToOrigin(
            'backend-dev',
            { 'src/migrations/20261202010000-outra.js': 'module.exports = { up: async () => {} };\n' },
            'feat: migration com falha de backup'
        );
        const failRes = ctx.runDeploy({
            deployBranch: 'backend-dev',
            extraEnv: { STUB_BACKUP_FAIL: '1' },
        });
        assert.notEqual(failRes.status, 0, 'Falha no backup deve abortar o deploy');

        const failLogs = ctx.readLogLines();
        assert.equal(
            failLogs.some((l) => l.includes('compose run --rm migrate')),
            false,
            'Migrate não pode executar quando o backup pré-migration falha'
        );
        assert.equal(
            git(ctx.vpsDir, ['rev-parse', 'HEAD']),
            shaMig,
            'HEAD deve sofrer rollback para o commit estável anterior'
        );
    });

    it('CICD-04: reconstrói e reinicia o bot WhatsApp somente quando arquivos do bot mudam', () => {
        const ctx = createTempGitRepos();
        const shaBot = ctx.commitToOrigin(
            'backend-dev',
            { 'src/cfg/whatsappWeb.js': '// bot v2\nmodule.exports = { v: 2 };\n' },
            'fix: ajuste no bot whatsapp'
        );

        const res = ctx.runDeploy({ deployBranch: 'backend-dev' });
        assert.equal(res.status, 0, `Deploy com mudança no bot falhou: ${res.stderr}`);
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), shaBot);

        const logs = ctx.readLogLines();
        assert.ok(logs.some((l) => l.includes('compose up -d --build --no-deps bot')));
        assert.ok(logs.some((l) => l.startsWith('DOCKER: inspect') && l.includes('shima-bot')));
        assert.ok(logs.some((l) => l.includes('compose up -d --no-deps api')));
    });

    it('CICD-05: atualiza/recarrega o proxy Caddy quando Caddyfile é alterado', () => {
        const ctx = createTempGitRepos();
        const shaCaddy = ctx.commitToOrigin(
            'backend-dev',
            { Caddyfile: ':80 {\n  encode gzip\n  reverse_proxy api:3000\n}\n' },
            'chore: ajusta Caddyfile'
        );

        const res = ctx.runDeploy({ deployBranch: 'backend-dev' });
        assert.equal(res.status, 0, `Deploy com mudança no Caddyfile falhou: ${res.stderr}`);
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), shaCaddy);

        const logs = ctx.readLogLines();
        assert.ok(logs.some((l) => l.includes('compose up -d --no-deps caddy')));
        assert.ok(logs.some((l) => l.includes('caddy reload')));
        assert.ok(logs.some((l) => l.startsWith('DOCKER: inspect') && l.includes('shima-proxy')));
    });

    it('CICD-06: faz rollback automático do backend quando healthcheck da API ou smoke test falham', () => {
        const ctx = createTempGitRepos();

        // Variável A: healthcheck da shima-api falha para o novo commit
        const badHealthSha = ctx.commitToOrigin(
            'backend-dev',
            { 'src/routes/orderRoutes.js': '// broken health\n' },
            'fix: commit com healthcheck quebrado'
        );
        const failHealthRes = ctx.runDeploy({
            deployBranch: 'backend-dev',
            extraEnv: { STUB_FAIL_API_SHA: badHealthSha },
        });
        assert.notEqual(failHealthRes.status, 0, 'Deploy com healthcheck falho deve falhar no CI');
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), ctx.initialDevSha);
        assert.equal(git(ctx.vpsDir, ['rev-parse', '--abbrev-ref', 'HEAD']), 'backend-dev');
        assert.equal(fs.readFileSync(path.join(ctx.vpsDir, '.env'), 'utf8'), ctx.envContent);

        const logsA = ctx.readLogLines();
        const apiUpCountA = logsA.filter(
            (l) => l.includes('compose up -d') && l.includes(' api')
        ).length;
        assert.ok(apiUpCountA >= 2, 'Rollback deve re-subir o container api do commit anterior');

        // Variável B: smoke test pós-deploy falha após a API subir (HEAD estável continua sendo initialDevSha)
        ctx.commitToOrigin(
            'backend-dev',
            { 'src/routes/orderRoutes.js': '// broken smoke\n' },
            'fix: commit com smoke test falhando'
        );
        const failSmokeRes = ctx.runDeploy({
            deployBranch: 'backend-dev',
            extraEnv: { STUB_SMOKE_FAIL: '1' },
        });
        assert.notEqual(failSmokeRes.status, 0, 'Deploy com falha no smoke test deve falhar no CI');
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), ctx.initialDevSha);
        assert.equal(fs.readFileSync(path.join(ctx.vpsDir, '.env'), 'utf8'), ctx.envContent);
        const logsB = ctx.readLogLines();
        assert.ok(logsB.includes('SMOKE_CALLED'));
        assert.ok(
            logsB.filter((l) => l.includes('compose up -d') && l.includes(' api')).length >= 2,
            'Rollback após smoke test deve restaurar e re-subir a versão anterior'
        );
    });

    it('CICD-07: troca de branch dev (backend-dev) para produção (backend) preserva .env', () => {
        const ctx = createTempGitRepos();
        assert.equal(git(ctx.vpsDir, ['rev-parse', '--abbrev-ref', 'HEAD']), 'backend-dev');

        const res = ctx.runDeploy({ deployBranch: 'backend' });
        assert.equal(res.status, 0, `Troca de branch falhou: ${res.stderr}`);
        assert.equal(git(ctx.vpsDir, ['rev-parse', '--abbrev-ref', 'HEAD']), 'backend');
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), ctx.backendProdSha);
        assert.equal(fs.readFileSync(path.join(ctx.vpsDir, '.env'), 'utf8'), ctx.envContent);
    });

    it('CICD-09: workflow .github/workflows/deploy-backend.yml cumpre contrato de gatilhos, testes e hardening SSH', () => {
        assert.equal(fs.existsSync(workflowPath), true, '.github/workflows/deploy-backend.yml deve existir');
        const yml = fs.readFileSync(workflowPath, 'utf8');

        // Gatilho atual em backend-dev + dispatch manual
        assert.match(yml, /branches:\s*[\r\n]+\s*-\s*backend-dev\b/);
        assert.match(yml, /\bworkflow_dispatch\s*:/);

        // Permissões mínimas e concorrência sem cancelar deploy em andamento
        assert.match(yml, /permissions:\s*[\r\n]+\s*contents:\s*read\b/);
        assert.match(yml, /concurrency:\s*[\r\n]+[\s\S]*?cancel-in-progress:\s*false/);

        // Job de testes com MySQL antes do deploy (e CORS_ORIGINS vazio para usar DEFAULT_LOCAL_CORS_ORIGINS exigido por REG-021)
        assert.match(yml, /services:\s*[\r\n]+\s*mysql:/);
        assert.match(yml, /CORS_ORIGINS:\s*""/);
        assert.match(yml, /npx sequelize-cli db:migrate/);
        assert.match(yml, /npx sequelize-cli db:seed:all/);
        assert.match(yml, /npm run test/);
        assert.match(yml, /needs:\s*(\[\s*test\s*\]|test)/);

        // Hardening SSH: usa secrets, known_hosts, StrictHostKeyChecking=yes, sem =no, sem shell injection
        for (const secretName of ['VPS_HOST', 'VPS_USER', 'VPS_SSH_KEY', 'VPS_HOST_KEY']) {
            assert.ok(yml.includes(`secrets.${secretName}`), `Workflow deve usar secrets.${secretName}`);
        }
        assert.ok(yml.includes('StrictHostKeyChecking=yes'), 'SSH deve exigir StrictHostKeyChecking=yes');
        assert.ok(yml.includes('UserKnownHostsFile='), 'SSH deve usar known_hosts explícito');
        assert.equal(
            /StrictHostKeyChecking=no/i.test(yml),
            false,
            'Nunca usar StrictHostKeyChecking=no'
        );
        assert.ok(
            yml.includes('scripts/deploy-backend-vps.sh'),
            'Deploy deve usar scripts/deploy-backend-vps.sh'
        );
        assert.equal(
            /\$\{\{\s*github\.event\./.test(yml),
            false,
            'Evitar interpolação direta de github.event.* em scripts shell'
        );
    });

    it('CICD-10: CICD.md traz tutorial de troca dev->prod nas primeiras linhas e documentação está referenciada', () => {
        assert.equal(fs.existsSync(cicdDocPath), true, 'CICD.md deve existir na raiz');
        const doc = fs.readFileSync(cicdDocPath, 'utf8');
        const primeirasLinhas = doc.split('\n').slice(0, 45).join('\n');

        assert.match(primeirasLinhas, /frontend-dev/i);
        assert.match(primeirasLinhas, /backend-dev/i);
        assert.match(primeirasLinhas, /\bmain\b/);
        assert.match(primeirasLinhas, /\bbackend\b/);
        assert.match(primeirasLinhas, /prod|produ[çc][ãa]o/i);

        // Conteúdo essencial no documento completo
        assert.match(doc, /VPS_HOST/);
        assert.match(doc, /VPS_SSH_KEY/);
        assert.match(doc, /VPS_HOST_KEY/);
        assert.match(doc, /rollback/i);
        assert.match(doc, /backup/i);
        assert.match(doc, /deploy-backend\.yml/);
        assert.match(doc, /deploy-frontend\.yml/);

        const readme = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
        assert.ok(readme.includes('CICD.md'), 'README.md deve linkar CICD.md');

        const agents = fs.readFileSync(path.join(rootDir, 'AGENTS.md'), 'utf8');
        assert.ok(agents.includes('CICD.md'), 'AGENTS.md deve referenciar CICD.md');
        assert.ok(agents.includes('test:cicd'), 'AGENTS.md deve listar npm run test:cicd');
        assert.ok(
            agents.includes('deploy-backend-vps.sh'),
            'AGENTS.md deve listar scripts/deploy-backend-vps.sh'
        );

        const testsMd = fs.readFileSync(path.join(rootDir, 'tests.md'), 'utf8');
        assert.ok(testsMd.includes('tests/cicd.test.js'), 'tests.md deve documentar tests/cicd.test.js');
        assert.ok(testsMd.includes('test:cicd'), 'tests.md deve documentar npm run test:cicd');
        assert.ok(testsMd.includes('CICD-01'), 'tests.md deve descrever os casos CICD-01..CICD-10');
    });

    it('CICD-11: workflow SSH sanitiza CRLF/espaços, pré-valida known_hosts com ssh-keygen -F e diagnostica VPS_HOST_KEY inválido', () => {
        const yml = fs.readFileSync(workflowPath, 'utf8');
        const doc = fs.readFileSync(cicdDocPath, 'utf8');

        assert.ok(yml.includes("tr -d '\\r'"), 'Workflow deve remover \\r (CRLF) de segredos SSH');
        assert.ok(yml.includes('ssh-keygen -F'), 'Workflow deve pré-validar known_hosts com ssh-keygen -F');
        assert.ok(
            /\[.*?\]:\$\{EFFECTIVE_PORT\}/.test(yml),
            'Pré-validação known_hosts deve tratar formato [host]:porta para porta != 22'
        );
        assert.ok(
            yml.includes('ssh-ed25519|ssh-rsa|ecdsa-sha2-'),
            'Workflow deve detectar chave pública .pub de usuário colada por engano em VPS_HOST_KEY'
        );
        assert.ok(yml.includes('StrictHostKeyChecking=yes'), 'StrictHostKeyChecking=yes deve permanecer ativo');

        assert.ok(
            doc.includes('-t ed25519,ecdsa,rsa'),
            'CICD.md deve documentar ssh-keyscan com -t ed25519,ecdsa,rsa'
        );
        assert.ok(
            doc.includes('shima_cicd.pub'),
            'CICD.md deve alertar explicitamente para não colar shima_cicd.pub em VPS_HOST_KEY'
        );
    });

    it('CICD-12: execução via bash -s sobrevive a docker compose run que consome stdin e workflow valida marcador final', () => {
        const ctx = createTempGitRepos();
        const sha = ctx.commitToOrigin(
            'backend-dev',
            { 'src/routes/orderRoutes.js': '// v4\nmodule.exports = { v: 4 };\n' },
            'fix: protege deploy via stdin contra docker compose run'
        );

        const res = ctx.runDeploy({
            deployBranch: 'backend-dev',
            viaStdin: true,
            extraEnv: { STUB_DRAIN_STDIN: '1' },
        });
        assert.equal(res.status, 0, `Deploy via stdin falhou: ${res.stderr}\n${res.stdout}`);
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), sha);

        const logs = ctx.readLogLines();
        assert.ok(logs.some((l) => l.includes('compose run --rm migrate')), 'Deve rodar migrate');
        assert.ok(logs.some((l) => l.includes('compose up -d --no-deps api')), 'Deve atualizar container api após migrate');
        assert.ok(logs.some((l) => l.startsWith('DOCKER: inspect') && l.includes('shima-api')), 'Deve aguardar shima-api healthy');
        assert.ok(logs.some((l) => l.startsWith('CURL:') && l.includes('/health')), 'Deve testar /health local');
        assert.ok(logs.includes('SMOKE_CALLED'), 'Deve rodar smoke test pós-deploy');
        assert.ok(
            res.stdout.includes('[Deploy Backend] Concluído com sucesso!'),
            'Deve emitir marcador final de conclusão do deploy'
        );

        const deployScript = fs.readFileSync(deployScriptPath, 'utf8');
        assert.match(deployScript, /main\(\)\s*\{/, 'Script deve encapsular o fluxo em main()');
        assert.match(deployScript, /docker compose run --rm migrate[^\n]*<\/dev\/null/, 'docker compose run deve fechar stdin com </dev/null');

        const yml = fs.readFileSync(workflowPath, 'utf8');
        assert.ok(
            yml.includes('[Deploy Backend] Concluído com sucesso!'),
            'Workflow deve exigir marcador final de conclusão para evitar falso positivo por EOF em stdin'
        );
    });

    it('CICD-13: workflow SSH força IPv4 (-4) para hostnames/IPv4 (evitando timeout IPv6 em runners GitHub), aplica retry 3x e diagnóstico claro em erro 255', () => {
        const yml = fs.readFileSync(workflowPath, 'utf8');
        assert.ok(yml.includes('SSH_ADDR_FAMILY'), 'Workflow deve calcular flag de família IP (IPv4 vs IPv6 literal)');
        assert.match(yml, /SSH_ADDR_FAMILY="-4"/, 'Workflow deve forçar -4 quando VPS_HOST não for IPv6 literal');
        assert.ok(yml.includes('SSH_MAX_ATTEMPTS=3'), 'Workflow deve tentar 3 vezes em falha transitória 255');
        assert.ok(yml.includes('ConnectTimeout=30'), 'ConnectTimeout deve ser 30s');
        assert.ok(yml.includes('ServerAliveInterval=15'), 'ServerAliveInterval deve ser 15s');
        assert.ok(yml.includes('ServerAliveCountMax=4'), 'ServerAliveCountMax deve ser 4');
        assert.ok(yml.includes('StrictHostKeyChecking=yes'), 'StrictHostKeyChecking=yes deve permanecer ativo');
        assert.match(yml, /ufw|fail2ban|firewall/i, 'Workflow deve exibir diagnóstico útil em timeout SSH 255');
    });
});
