"use strict"

const { describe, it, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const rootDir = path.resolve(__dirname, '..')
const deployScriptPath = path.join(rootDir, 'deploy', 'deploy-frontend-vps.sh')
const workflowPath = path.join(rootDir, '.github', 'workflows', 'deploy-frontend.yml')
const cicdDocPath = path.join(rootDir, 'CICD.md')

function resolveBashExecutable() {
    if (process.platform !== 'win32') return 'bash'
    const candidates = [
        process.env.GIT_BASH_PATH,
        'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
        'C:\\Program Files (x86)\\Git\\usr\\bin\\bash.exe',
    ].filter(Boolean)
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate
    }
    return 'bash'
}

const tempDirs = []

function createTempDir(prefix) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
    tempDirs.push(dir)
    return dir
}

after(() => {
    for (const dir of tempDirs) {
        fs.rmSync(dir, { recursive: true, force: true })
    }
})

function git(cwd, args) {
    const res = spawnSync('git', args, { cwd, encoding: 'utf8' })
    if (res.status !== 0) {
        throw new Error(`git ${args.join(' ')} falhou (${res.status}): ${res.stderr || res.stdout}`)
    }
    return (res.stdout || '').trim()
}

function writeExecutable(filePath, content) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, content, { mode: 0o755 })
    fs.chmodSync(filePath, 0o755)
}

function createTempFrontendRepos() {
    const tmpDir = createTempDir('shima-cicd-frontend-')
    const originDir = path.join(tmpDir, 'origin.git')
    const seedDir = path.join(tmpDir, 'seed')
    const vpsDir = path.join(tmpDir, 'vps')
    const binDir = path.join(tmpDir, 'bin')
    const logFile = path.join(tmpDir, 'stubs.log')
    const smokeScript = path.join(tmpDir, 'smoke.sh')

    fs.mkdirSync(originDir, { recursive: true })
    fs.mkdirSync(seedDir, { recursive: true })
    fs.mkdirSync(binDir, { recursive: true })
    fs.writeFileSync(logFile, '')

    git(originDir, ['init', '--bare', '-b', 'frontend-dev'])
    git(seedDir, ['init', '-b', 'frontend-dev'])
    git(seedDir, ['config', 'user.name', 'CI Frontend Test'])
    git(seedDir, ['config', 'user.email', 'ci-front@shima.local'])

    const files = {
        'html/index.html': '<!doctype html><html><body>Shima v1</body></html>\n',
        'app.js': '"use strict";\n// app v1\n',
        'deploy/verificar-vps.sh': '#!/usr/bin/env bash\nexit 0\n',
    }

    for (const [relPath, content] of Object.entries(files)) {
        const fullPath = path.join(seedDir, relPath)
        fs.mkdirSync(path.dirname(fullPath), { recursive: true })
        fs.writeFileSync(fullPath, content)
    }

    git(seedDir, ['add', '.'])
    git(seedDir, ['commit', '-m', 'chore: initial frontend-dev'])
    git(seedDir, ['remote', 'add', 'origin', originDir])
    git(seedDir, ['push', '-u', 'origin', 'frontend-dev'])

    // Cria branch de produção `main` com commit distinto
    git(seedDir, ['checkout', '-b', 'main'])
    fs.writeFileSync(path.join(seedDir, 'html/index.html'), '<!doctype html><html><body>Shima Prod</body></html>\n')
    git(seedDir, ['add', 'html/index.html'])
    git(seedDir, ['commit', '-m', 'chore: prod main baseline'])
    git(seedDir, ['push', '-u', 'origin', 'main'])
    const mainProdSha = git(seedDir, ['rev-parse', 'HEAD'])

    // Retorna para frontend-dev
    git(seedDir, ['checkout', 'frontend-dev'])
    const initialDevSha = git(seedDir, ['rev-parse', 'HEAD'])

    // Clona para vpsDir na branch frontend-dev com arquivo não versionado local
    git(tmpDir, ['clone', '--branch', 'frontend-dev', originDir, vpsDir])
    git(vpsDir, ['config', 'user.name', 'VPS Frontend'])
    git(vpsDir, ['config', 'user.email', 'vps-front@shima.local'])
    const keepContent = 'local-untracked-state-must-survive\n'
    fs.writeFileSync(path.join(vpsDir, '.keep-local'), keepContent)

    // Stub docker para provar que deploy do frontend não reinicia containers
    writeExecutable(
        path.join(binDir, 'docker'),
        `#!/usr/bin/env bash
echo "DOCKER: $*" >> "\${STUB_LOG:?}"
exit 0
`
    )

    writeExecutable(
        smokeScript,
        `#!/usr/bin/env bash
set -euo pipefail
echo "SMOKE_CALLED" >> "\${STUB_LOG:?}"
if [ "\${STUB_DRAIN_STDIN:-0}" = "1" ]; then
    cat >/dev/null
fi
if [ "\${STUB_SMOKE_FAIL:-0}" = "1" ]; then
    echo "Smoke test frontend falhou simulado" >&2
    exit 1
fi
exit 0
`
    )

    function commitToOrigin(branch, updates, message) {
        git(seedDir, ['checkout', branch])
        for (const [relPath, content] of Object.entries(updates)) {
            const fullPath = path.join(seedDir, relPath)
            fs.mkdirSync(path.dirname(fullPath), { recursive: true })
            fs.writeFileSync(fullPath, content)
        }
        git(seedDir, ['add', '.'])
        git(seedDir, ['commit', '-m', message])
        git(seedDir, ['push', 'origin', branch])
        return git(seedDir, ['rev-parse', 'HEAD'])
    }

    function runDeploy({ deployBranch = 'frontend-dev', viaStdin = false, extraEnv = {} } = {}) {
        fs.writeFileSync(logFile, '')
        const bashExe = resolveBashExecutable()
        const extraPathParts = [binDir]
        if (path.isAbsolute(bashExe)) {
            extraPathParts.push(path.dirname(bashExe))
        }
        const env = {
            ...process.env,
            PATH: `${extraPathParts.join(path.delimiter)}${path.delimiter}${process.env.PATH || ''}`,
            FRONTEND_DIR: vpsDir,
            DEPLOY_BRANCH: deployBranch,
            SMOKE_TEST_SCRIPT: smokeScript,
            STUB_LOG: logFile,
            ...extraEnv,
        }

        if (viaStdin) {
            const scriptBody = fs.readFileSync(deployScriptPath, 'utf8')
            return spawnSync(bashExe, ['-s'], {
                cwd: tmpDir,
                input: scriptBody,
                encoding: 'utf8',
                env,
            })
        }

        return spawnSync(bashExe, [deployScriptPath], {
            cwd: tmpDir,
            encoding: 'utf8',
            env,
        })
    }

    function readLogLines() {
        return fs
            .readFileSync(logFile, 'utf8')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
    }

    return {
        tmpDir,
        vpsDir,
        keepContent,
        initialDevSha,
        mainProdSha,
        commitToOrigin,
        runDeploy,
        readLogLines,
    }
}

describe('Esteira CI/CD — Frontend SHIMA (tests/cicd.test.js)', () => {
    it('CICD-01: script de deploy do frontend valida DEPLOY_BRANCH estritamente (anti-injection) e suporta --help', () => {
        assert.equal(
            fs.existsSync(deployScriptPath),
            true,
            'deploy/deploy-frontend-vps.sh deve existir'
        )

        const helpBash = resolveBashExecutable()
        const helpEnv = path.isAbsolute(helpBash)
            ? { ...process.env, PATH: `${path.dirname(helpBash)}${path.delimiter}${process.env.PATH || ''}` }
            : process.env
        const helpRes = spawnSync(helpBash, [deployScriptPath, '--help'], { encoding: 'utf8', env: helpEnv })
        assert.equal(helpRes.status, 0, '--help deve retornar código 0')
        assert.match(helpRes.stdout, /DEPLOY_BRANCH/)

        const ctx = createTempFrontendRepos()
        const invalidBranches = ['', 'feature/x', 'frontend-dev; rm -rf /', '$(whoami)', 'backend-dev']

        for (const branch of invalidBranches) {
            const res = ctx.runDeploy({ deployBranch: branch })
            assert.notEqual(res.status, 0, `Branch inválida "${branch}" deve retornar erro`)
            assert.equal(ctx.readLogLines().length, 0, 'Não deve executar smoke/docker para branch inválida')
            assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), ctx.initialDevSha)
        }
    })

    it('CICD-07: troca automática de branch dev (frontend-dev) para produção (main) na VPS preserva arquivos locais', () => {
        const ctx = createTempFrontendRepos()
        assert.equal(git(ctx.vpsDir, ['rev-parse', '--abbrev-ref', 'HEAD']), 'frontend-dev')

        const res = ctx.runDeploy({ deployBranch: 'main' })
        assert.equal(res.status, 0, `Troca de branch falhou: ${res.stderr}`)
        assert.equal(git(ctx.vpsDir, ['rev-parse', '--abbrev-ref', 'HEAD']), 'main')
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), ctx.mainProdSha)
        assert.equal(fs.readFileSync(path.join(ctx.vpsDir, '.keep-local'), 'utf8'), ctx.keepContent)
    })

    it('CICD-08: deploy estático zero-downtime executa smoke test e faz rollback automático se a verificação falhar', () => {
        const ctx = createTempFrontendRepos()

        // (a) Deploy bem-sucedido (direto + via stdin bash -s)
        const sha1 = ctx.commitToOrigin(
            'frontend-dev',
            { 'html/index.html': '<!doctype html><html><body>Shima v2</body></html>\n' },
            'feat: atualiza index'
        )
        const okRes = ctx.runDeploy({ deployBranch: 'frontend-dev', viaStdin: false })
        assert.equal(okRes.status, 0, `Deploy frontend falhou: ${okRes.stderr}`)
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), sha1)
        assert.equal(fs.readFileSync(path.join(ctx.vpsDir, '.keep-local'), 'utf8'), ctx.keepContent)
        const logsOk = ctx.readLogLines()
        assert.ok(logsOk.includes('SMOKE_CALLED'))
        assert.equal(
            logsOk.some((l) => l.startsWith('DOCKER:')),
            false,
            'Deploy do frontend estático não deve reiniciar containers Docker'
        )

        const sha2 = ctx.commitToOrigin(
            'frontend-dev',
            { 'app.js': '"use strict";\n// app v2\n' },
            'feat: app v2 via stdin'
        )
        const okStdin = ctx.runDeploy({ deployBranch: 'frontend-dev', viaStdin: true })
        assert.equal(okStdin.status, 0, `Deploy via stdin falhou: ${okStdin.stderr}`)
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), sha2)

        // (b) Falha no smoke test deve executar rollback automático para sha2
        ctx.commitToOrigin(
            'frontend-dev',
            { 'html/index.html': '<!doctype html><html><body>Shima Quebrado</body></html>\n' },
            'fix: commit quebrando smoke test'
        )
        const failRes = ctx.runDeploy({
            deployBranch: 'frontend-dev',
            extraEnv: { STUB_SMOKE_FAIL: '1' },
        })
        assert.notEqual(failRes.status, 0, 'Falha no smoke test deve falhar o deploy')
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), sha2, 'Rollback deve restaurar sha2')
        assert.equal(fs.readFileSync(path.join(ctx.vpsDir, '.keep-local'), 'utf8'), ctx.keepContent)
        assert.ok(ctx.readLogLines().includes('SMOKE_CALLED'))
    })

    it('CICD-09: workflow .github/workflows/deploy-frontend.yml cumpre contrato de gatilhos, testes e hardening SSH', () => {
        assert.equal(
            fs.existsSync(workflowPath),
            true,
            '.github/workflows/deploy-frontend.yml deve existir'
        )
        const yml = fs.readFileSync(workflowPath, 'utf8')

        assert.match(yml, /branches:\s*[\r\n]+\s*-\s*frontend-dev\b/)
        assert.match(yml, /\bworkflow_dispatch\s*:/)
        assert.match(yml, /permissions:\s*[\r\n]+\s*contents:\s*read\b/)
        assert.match(yml, /concurrency:\s*[\r\n]+[\s\S]*?cancel-in-progress:\s*false/)

        // Job de testes: node --check + npm test antes do deploy
        assert.match(yml, /node --check/)
        assert.match(yml, /npm test/)
        assert.match(yml, /needs:\s*(\[\s*test\s*\]|test)/)

        // Hardening SSH
        for (const secretName of ['VPS_HOST', 'VPS_USER', 'VPS_SSH_KEY', 'VPS_HOST_KEY']) {
            assert.ok(yml.includes(`secrets.${secretName}`), `Workflow deve usar secrets.${secretName}`)
        }
        assert.ok(yml.includes('StrictHostKeyChecking=yes'))
        assert.ok(yml.includes('UserKnownHostsFile='))
        assert.equal(/StrictHostKeyChecking=no/i.test(yml), false)
        assert.ok(yml.includes('deploy/deploy-frontend-vps.sh'))
        assert.equal(/\$\{\{\s*github\.event\./.test(yml), false)
    })

    it('CICD-10: CICD.md traz tutorial de troca dev->prod nas primeiras linhas e documentação está referenciada', () => {
        assert.equal(fs.existsSync(cicdDocPath), true, 'CICD.md deve existir na raiz')
        const doc = fs.readFileSync(cicdDocPath, 'utf8')
        const primeirasLinhas = doc.split('\n').slice(0, 45).join('\n')

        assert.match(primeirasLinhas, /frontend-dev/i)
        assert.match(primeirasLinhas, /backend-dev/i)
        assert.match(primeirasLinhas, /\bmain\b/)
        assert.match(primeirasLinhas, /\bbackend\b/)
        assert.match(primeirasLinhas, /prod|produ[çc][ãa]o/i)

        assert.match(doc, /VPS_HOST/)
        assert.match(doc, /VPS_SSH_KEY/)
        assert.match(doc, /VPS_HOST_KEY/)
        assert.match(doc, /rollback/i)
        assert.match(doc, /deploy-frontend\.yml/)
        assert.match(doc, /deploy-backend\.yml/)

        const readme = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8')
        assert.ok(readme.includes('CICD.md'), 'README.md deve linkar CICD.md')

        const agents = fs.readFileSync(path.join(rootDir, 'AGENTS.md'), 'utf8')
        assert.ok(agents.includes('CICD.md'), 'AGENTS.md deve referenciar CICD.md')
        assert.ok(agents.includes('test:cicd'), 'AGENTS.md deve listar npm run test:cicd')

        const testsMd = fs.readFileSync(path.join(rootDir, 'tests.md'), 'utf8')
        assert.ok(testsMd.includes('tests/cicd.test.js'), 'tests.md deve documentar tests/cicd.test.js')
        assert.ok(testsMd.includes('test:cicd'), 'tests.md deve documentar npm run test:cicd')
        assert.ok(testsMd.includes('CICD-01'), 'tests.md deve descrever os casos de teste CI/CD')
    })

    it('CICD-11: workflow SSH sanitiza CRLF/espaços, pré-valida known_hosts com ssh-keygen -F e diagnostica VPS_HOST_KEY inválido', () => {
        const yml = fs.readFileSync(workflowPath, 'utf8')
        const doc = fs.readFileSync(cicdDocPath, 'utf8')

        assert.ok(yml.includes("tr -d '\\r'"), 'Workflow deve remover \\r (CRLF) de segredos SSH')
        assert.ok(yml.includes('ssh-keygen -F'), 'Workflow deve pré-validar known_hosts com ssh-keygen -F')
        assert.ok(
            /\[.*?\]:\$\{EFFECTIVE_PORT\}/.test(yml),
            'Pré-validação known_hosts deve tratar formato [host]:porta para porta != 22'
        )
        assert.ok(
            yml.includes('ssh-ed25519|ssh-rsa|ecdsa-sha2-'),
            'Workflow deve detectar chave pública .pub de usuário colada por engano em VPS_HOST_KEY'
        )
        assert.ok(yml.includes('StrictHostKeyChecking=yes'), 'StrictHostKeyChecking=yes deve permanecer ativo')

        assert.ok(
            doc.includes('-t ed25519,ecdsa,rsa'),
            'CICD.md deve documentar ssh-keyscan com -t ed25519,ecdsa,rsa'
        )
        assert.ok(
            doc.includes('shima_cicd.pub'),
            'CICD.md deve alertar explicitamente para não colar shima_cicd.pub em VPS_HOST_KEY'
        )
    })

    it('CICD-12: execução via bash -s sobrevive a smoke test que drena stdin e workflow valida marcador final', () => {
        const ctx = createTempFrontendRepos()
        const sha = ctx.commitToOrigin(
            'frontend-dev',
            { 'js/admin.js': '// admin v2\n' },
            'fix: protege deploy frontend via stdin'
        )

        const res = ctx.runDeploy({
            deployBranch: 'frontend-dev',
            viaStdin: true,
            extraEnv: { STUB_DRAIN_STDIN: '1' },
        })
        assert.equal(res.status, 0, `Deploy frontend via stdin falhou: ${res.stderr}\n${res.stdout}`)
        assert.equal(git(ctx.vpsDir, ['rev-parse', 'HEAD']), sha)
        assert.ok(ctx.readLogLines().includes('SMOKE_CALLED'))
        assert.ok(res.stdout.includes('[Deploy Frontend] Concluído com sucesso!'))

        const deployScript = fs.readFileSync(deployScriptPath, 'utf8')
        assert.match(deployScript, /main\(\)\s*\{/)
        assert.match(deployScript, /<\/dev\/null/)

        const yml = fs.readFileSync(workflowPath, 'utf8')
        assert.ok(yml.includes('[Deploy Frontend] Concluído com sucesso!'))
    })

    it('CICD-13: workflow SSH força IPv4 (-4) para hostnames/IPv4, aplica retry 3x em erro 255, ConnectTimeout=30 e diagnóstico claro', () => {
        const yml = fs.readFileSync(workflowPath, 'utf8')
        assert.ok(yml.includes('SSH_ADDR_FAMILY'), 'Workflow deve definir flag de família IP (IPv4 vs IPv6 literal)')
        assert.match(yml, /SSH_ADDR_FAMILY="-4"/, 'Workflow deve forçar -4 quando VPS_HOST não for IPv6 literal')
        assert.ok(yml.includes('SSH_MAX_ATTEMPTS=3'), 'Workflow deve tentar 3 vezes em falha transitória 255')
        assert.ok(yml.includes('ConnectTimeout=30'), 'ConnectTimeout deve ser 30s')
        assert.ok(yml.includes('ServerAliveInterval=15'), 'ServerAliveInterval deve ser 15s')
        assert.ok(yml.includes('ServerAliveCountMax=4'), 'ServerAliveCountMax deve ser 4')
        assert.ok(yml.includes('StrictHostKeyChecking=yes'), 'StrictHostKeyChecking=yes deve permanecer ativo')
        assert.match(yml, /ufw|fail2ban|firewall/i, 'Workflow deve exibir diagnóstico útil em timeout SSH 255')
    })
})
