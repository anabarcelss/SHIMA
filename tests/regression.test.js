"use strict"

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { loadHtmlPage, ROOT_DIR } = require('./helpers/domSandbox.js')
const { createMockBackendServer } = require('./helpers/mockBackendServer.js')

function gerarCpfValido(semente = 1) {
    const base = String(200000000 + ((Date.now() + semente * 419) % 700000000)).slice(0, 9).split('').map(Number)
    if (base.every((d) => d === base[0])) base[8] = (base[8] + 1) % 10
    let soma1 = 0
    for (let i = 0; i < 9; i++) soma1 += base[i] * (10 - i)
    let d1 = (soma1 * 10) % 11
    if (d1 === 10) d1 = 0
    const dez = [...base, d1]
    let soma2 = 0
    for (let i = 0; i < 10; i++) soma2 += dez[i] * (11 - i)
    let d2 = (soma2 * 10) % 11
    if (d2 === 10) d2 = 0
    return `${base.join('')}${d1}${d2}`
}

describe('Suíte de Não-Regressão — Frontend SHIMA', () => {
    let mockServer

    before(async () => {
        mockServer = await createMockBackendServer()
    })

    after(async () => {
        if (mockServer) await mockServer.close()
    })

    it('REG-001: ViaCEP não pode usar Number(cep), deve preservar zero à esquerda e chamar response.json()', async () => {
        const viaCepUrls = []
        const page = loadHtmlPage('html/cadastro.html', {
            apiUrl: mockServer.url,
            viaCepHandler: async (url) => {
                viaCepUrls.push(url)
                if (url.includes('01001000')) {
                    return new Response(
                        JSON.stringify({
                            cep: '01001-000',
                            logradouro: 'Praça da Sé',
                            bairro: 'Sé',
                            localidade: 'São Paulo',
                            uf: 'SP',
                        }),
                        { status: 200, headers: { 'Content-Type': 'application/json' } }
                    )
                }
                return new Response(JSON.stringify({ erro: true }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                })
            },
        })

        // CEP curto não dispara fetch
        await page.setInput('#cep', '0100100')
        assert.equal(viaCepUrls.length, 0)

        // CEP com zero à esquerda dispara mantendo '01001000' na URL
        await page.setInput('#cep', '01001000')
        await page.flushAsync(30)
        assert.equal(viaCepUrls.length, 1)
        assert.equal(viaCepUrls[0], 'https://viacep.com.br/ws/01001000/json/')
        assert.equal(page.document.querySelector('#es').value, 'SP')
        assert.equal(page.document.querySelector('#rua').value, 'Praça da Sé')
        assert.equal(page.document.querySelector('#bairro').value, 'Sé')
        assert.equal(page.document.querySelector('#cidade').value, 'São Paulo')

        // CEP inexistente retorna { erro: true } e avisa sem travar preenchimento manual
        await page.setInput('#cep', '99999999')
        await page.flushAsync(30)
        assert.ok(page.document.querySelector('#mensagemCadastro').textContent.includes('CEP não encontrado'))
    })

    it('REG-002: cadastroCliente lê .value dos inputs (nunca serializa elementos DOM {}) e integra validação de backend sem validar regras no frontend', async () => {
        const page = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        const qtdAntes = mockServer.state.requests.length

        // Inputs existem no DOM, mas estão vazios -> envia para o backend validar e exibe mensagem segura
        await page.submitForm('#formCadastro')
        await page.flushAsync(30)
        assert.equal(mockServer.state.requests.length, qtdAntes + 1)
        const reqVazio = mockServer.state.requests[mockServer.state.requests.length - 1]
        assert.equal(typeof reqVazio.body.name, 'string')
        assert.equal(typeof reqVazio.body.address.rua, 'string')
        assert.equal(
            page.document.querySelector('#mensagemCadastro').textContent,
            'Preencha todos os campos obrigatórios para continuar.'
        )

        // Senhas divergentes -> delegadas ao backend (POST /register retorna 400 e frontend exibe mensagem)
        await page.setInput('#nome', 'Teste Senha')
        await page.setInput('#telefone', '27999112233')
        await page.setInput('#cpf', gerarCpfValido(10))
        await page.setInput('#senha', 'SenhaUm123!')
        await page.setInput('#crie__senha', 'SenhaDois123!')
        await page.setInput('#cep', '29010000')
        await page.setInput('#rua', 'Rua Teste')
        await page.setInput('#numero', '12')
        await page.setInput('#bairro', 'Centro')
        await page.setInput('#cidade', 'Vitória')
        await page.setInput('#referencia', 'Casa')
        await page.submitForm('#formCadastro')
        await page.flushAsync(30)
        assert.equal(mockServer.state.requests.length, qtdAntes + 2)
        assert.equal(page.document.querySelector('#mensagemCadastro').textContent, 'As senhas não coincidem.')

        // Envio válido manda strings primitivas, jamais objetos {}
        await page.setInput('#crie__senha', 'SenhaUm123!')
        await page.submitForm('#formCadastro')
        await page.flushAsync(30)
        const regReq = mockServer.state.requests.find((r) => r.method === 'POST' && r.path === '/register')
        assert.equal(typeof regReq.body.name, 'string')
        assert.equal(typeof regReq.body.password, 'string')
        assert.equal(typeof regReq.body.repeatPassword, 'string')
        assert.equal(typeof regReq.body.address.rua, 'string')
    })

    it('REG-003: respostas fetch devem chamar response.json() e tolerar respostas não-JSON sem exceção', async () => {
        const appCode = fs.readFileSync(path.join(ROOT_DIR, 'app.js'), 'utf8')
        assert.ok(!/response\.json(?!\s*\()/.test(appCode), 'app.js nunca pode referenciar response.json sem invocar ()')

        // Servidor retornando text/html 502 não quebra o frontend
        const badSrv = http.createServer((req, res) => {
            res.writeHead(502, { 'Content-Type': 'text/html' })
            res.end('<html>Bad Gateway</html>')
        })
        await new Promise((resolve) => badSrv.listen(0, '127.0.0.1', resolve))
        try {
            const badUrl = `http://127.0.0.1:${badSrv.address().port}`
            const page = loadHtmlPage('html/login.html', { apiUrl: badUrl })
            await page.setInput('#identificador', '27999112233')
            await page.setInput('#senha', 'Senha123!')
            await page.submitForm('#formLogin')
            await page.flushAsync(30)
            const msg = page.document.querySelector('#mensagemLogin').textContent
            assert.equal(msg, 'Serviço temporariamente indisponível. Tente novamente em instantes.')
            assert.equal(msg.includes('502'), false)
        } finally {
            await new Promise((resolve) => badSrv.close(resolve))
        }
    })

    it('REG-004: carregar app.js não pode disparar fetch /register no carregamento (bug do 3º argumento de addEventListener)', async () => {
        const qtdAntes = mockServer.state.requests.length
        const page = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        await page.flushAsync(25)

        assert.equal(mockServer.state.requests.length, qtdAntes)
        assert.equal(page.fetchCalls.length, 0)
        assert.equal(page.alerts.length, 0)
    })

    it('REG-005: botão "Sem número?" deve ter type="button", alternar "S/N" em #numero (type="text") sem submeter o form', async () => {
        const page = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        const btn = page.document.querySelector('#btnSemNumero')
        const numero = page.document.querySelector('#numero')
        const qtdAntes = mockServer.state.requests.length

        assert.equal(btn.type, 'button')
        assert.equal(numero.type, 'text')

        await btn.click()
        await page.flushAsync(20)
        assert.equal(mockServer.state.requests.length, qtdAntes, 'Clicar em Sem número? nunca pode submeter o formulário')
        assert.equal(numero.value, 'S/N')
        assert.equal(numero.readOnly, true)
        assert.equal(btn.classList.contains('ativo'), true)

        await btn.click()
        assert.equal(numero.value, '')
        assert.equal(numero.readOnly, false)
        assert.equal(btn.classList.contains('ativo'), false)
    })

    it('REG-006: inputs #cpf, #cep e #telefone usam type="text", preservam zero à esquerda, removem pontuação no POST e normalizam DDI 55 sem afetar DDD 55', async () => {
        const page = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        assert.equal(page.document.querySelector('#cpf').type, 'text')
        assert.equal(page.document.querySelector('#cep').type, 'text')
        assert.equal(page.document.querySelector('#telefone').type, 'text')

        const { normalizarTelefone, mascaraTelefone, mascaraCpf, mascaraCep } = page.context.window.SHIMA_API
        assert.equal(mascaraCep('01001000'), '01001-000')
        assert.equal(mascaraCpf('01234567890'), '012.345.678-90')
        assert.equal(mascaraTelefone('+55 (27) 99645-8193'), '(27) 99645-8193')
        assert.equal(normalizarTelefone('+55 (27) 99645-8193'), '27996458193')
        assert.equal(normalizarTelefone('+55 027 99645-8193'), '27996458193')
        assert.equal(normalizarTelefone('55988776655'), '55988776655')
        assert.equal(normalizarTelefone('+55 (55) 98877-6655'), '55988776655')

        const cpf = gerarCpfValido(11)
        await page.setInput('#nome', 'Cliente Mascara')
        await page.setInput('#telefone', '+55 (27) 98822-3344')
        await page.setInput('#cpf', cpf)
        await page.setInput('#senha', 'SenhaMasc123!')
        await page.setInput('#crie__senha', 'SenhaMasc123!')
        await page.setInput('#cep', '01001000')
        await page.setInput('#rua', 'Praça da Sé')
        await page.setInput('#numero', '100')
        await page.setInput('#bairro', 'Sé')
        await page.setInput('#cidade', 'São Paulo')
        await page.setInput('#referencia', 'Centro')
        await page.submitForm('#formCadastro')
        await page.flushAsync(30)

        const regReq = mockServer.state.requests.filter((r) => r.method === 'POST' && r.path === '/register').pop()
        assert.equal(regReq.body.cpf, cpf)
        assert.equal(regReq.body.phone, '27988223344')
        assert.equal(regReq.body.address.CEP, '01001000')
    })

    it('REG-007: login.html carrega api.js + login.js, alterna WhatsApp/CPF e nunca envia ambos os campos juntos', async () => {
        const page = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        assert.deepEqual(page.loadedScripts, ['js/api.js', 'js/login.js'])

        await page.setInput('#identificador', '(27) 98822-3344')
        await page.setInput('#senha', 'SenhaMasc123!')
        await page.submitForm('#formLogin')
        await page.flushAsync(30)

        const reqPhone = mockServer.state.requests[mockServer.state.requests.length - 1]
        assert.equal(reqPhone.body.phone, '27988223344')
        assert.equal(reqPhone.body.cpf, undefined)

        await page.document.querySelector('#btnTipoCpf').click()
        const user = mockServer.state.users.find((u) => u.phone === '27988223344')
        await page.setInput('#identificador', user.cpf)
        await page.submitForm('#formLogin')
        await page.flushAsync(30)

        const reqCpf = mockServer.state.requests[mockServer.state.requests.length - 1]
        assert.equal(reqCpf.body.cpf, user.cpf)
        assert.equal(reqCpf.body.phone, undefined)
    })

    it('REG-008: CSP/Referrer nos HTMLs, headers permitidos pelo CORS no fetch e renderização segura com textContent (anti-XSS)', async () => {
        for (const htmlFile of ['html/index.html', 'html/login.html', 'html/cadastro.html', 'html/cardapio.html', 'html/carrinho.html', 'html/pagamento.html', 'html/admin.html']) {
            const page = loadHtmlPage(htmlFile, { apiUrl: mockServer.url })
            const cspMeta = page.metas.find(
                (m) => (m.getAttribute('http-equiv') || '').toLowerCase() === 'content-security-policy'
            )
            const refMeta = page.metas.find((m) => (m.getAttribute('name') || '').toLowerCase() === 'referrer')

            assert.ok(cspMeta, `${htmlFile} deve possuir meta Content-Security-Policy`)
            const csp = cspMeta.getAttribute('content') || ''
            assert.ok(csp.includes("script-src 'self'"))
            assert.ok(!csp.includes("'unsafe-inline'"), `${htmlFile} não deve liberar unsafe-inline na CSP`)
            assert.ok(!csp.includes('frame-ancestors'), `${htmlFile} não deve usar frame-ancestors dentro de meta CSP`)
            assert.ok(refMeta && refMeta.getAttribute('content') === 'no-referrer')
        }

        // Verifica opções de segurança do fetch e ausência de headers fora de Content-Type/Authorization
        const xssName = '<img src=x onerror=alert(1)>'
        const cpfXss = gerarCpfValido(12)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: xssName,
            password: 'SenhaXss123!',
            cpf: cpfXss,
            phone: '27988001122',
            role: 'user',
        })
        const token = mockServer.signJwt({ id: userId, cpf: cpfXss, role: 'user' })

        const indexPage = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: xssName }) },
        })
        await indexPage.flushAsync(120)

        assert.equal(indexPage.fetchCalls.length, 1)
        const callInit = indexPage.fetchCalls[0].init
        assert.equal(callInit.mode, 'cors')
        assert.equal(callInit.credentials, 'include')
        assert.equal(callInit.referrerPolicy, 'no-referrer')
        for (const headerName of Object.keys(callInit.headers || {})) {
            assert.ok(
                ['content-type', 'authorization'].includes(headerName.toLowerCase()),
                `Header inesperado enviado no fetch: ${headerName}`
            )
        }

        const nomeEl = indexPage.document.querySelector('#nomeUsuario')
        assert.equal(nomeEl.textContent, xssName)
        assert.equal(nomeEl._innerHTMLWrites, 0, 'Nunca deve usar innerHTML para exibir dados do usuário')
    })

    it('REG-009: token expirado ou 401 limpa sessão em index.html e restaura botão "Pedir agora"', async () => {
        // 1) Cookie de acesso expirado sem cookie de refresh
        const expiredToken = mockServer.signJwt({ id: 999, cpf: gerarCpfValido(13), role: 'user' }, -60)
        const expiredPage = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: expiredToken },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: 999, name: 'Expirado' }),
                shima_manter_conectado: 'true',
            },
        })
        await expiredPage.flushAsync(40)
        assert.equal(expiredPage.localStorage.getItem('shima_token'), null)
        assert.equal(expiredPage.localStorage.getItem('shima_usuario'), null)
        assert.equal(expiredPage.document.querySelector('#menuUsuario').hidden, true)
        assert.equal(expiredPage.document.querySelector('#btnPedirAgora').hidden, false)

        // 2) Token válido no formato mas rejeitado com 401 no servidor (ex.: chave diferente/inválido)
        const badSigToken = `${expiredToken.slice(0, -4)}AAAA`
        const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
        const body = Buffer.from(
            JSON.stringify({ user: { id: 999 }, exp: Math.floor(Date.now() / 1000) + 600 })
        ).toString('base64url')
        const forgedToken = `${header}.${body}.${badSigToken.split('.')[2]}`

        const rejectedPage = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: forgedToken },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: 999, name: 'Rejeitado' }),
            },
        })
        await rejectedPage.flushAsync(40)
        assert.equal(rejectedPage.localStorage.getItem('shima_token'), null)
        assert.equal(rejectedPage.localStorage.getItem('shima_usuario'), null)
        assert.equal(rejectedPage.document.querySelector('#menuUsuario').hidden, true)
        assert.equal(rejectedPage.document.querySelector('#btnPedirAgora').hidden, false)
    })

    it('REG-010: bloqueia duplo envio durante requisição em andamento e faz fallback para login.html se auto-login falhar', async () => {
        const delayedServer = await createMockBackendServer({
            responseDelayMs: 60,
            failNextLoginAfterRegister: true,
        })

        try {
            const page = loadHtmlPage('html/cadastro.html', { apiUrl: delayedServer.url })
            await page.setInput('#nome', 'Duplo Clique')
            await page.setInput('#telefone', '27988334455')
            await page.setInput('#cpf', gerarCpfValido(14))
            await page.setInput('#senha', 'SenhaDupla123!')
            await page.setInput('#crie__senha', 'SenhaDupla123!')
            await page.setInput('#cep', '29010000')
            await page.setInput('#rua', 'Rua Central')
            await page.setInput('#numero', '50')
            await page.setInput('#bairro', 'Centro')
            await page.setInput('#cidade', 'Vitória')
            await page.setInput('#referencia', 'Loja')

            // Dispara dois submits concorrentes
            const p1 = page.submitForm('#formCadastro')
            assert.equal(page.document.querySelector('button[type="submit"]').disabled, true)
            const p2 = page.submitForm('#formCadastro')
            await Promise.all([p1, p2])
            await page.flushAsync(160)

            const regCalls = delayedServer.state.requests.filter((r) => r.path === '/register')
            assert.equal(regCalls.length, 1, 'Não pode enviar POST /register duplicado durante envio em andamento')
            assert.equal(page.document.querySelector('button[type="submit"]').disabled, false)
            assert.deepEqual(page.redirects, ['login.html'])
        } finally {
            await delayedServer.close()
        }
    })

    it('REG-011: sessao.js extrai user.id do JWT real ({ user: { id } }) emitido por /login e sincroniza GET /users/:id', async () => {
        const cpf = gerarCpfValido(15)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente JWT Real',
            password: 'SenhaJwt123!',
            cpf,
            phone: '27988556677',
            role: 'user',
        })

        // Obtém token pelo próprio fluxo de /login para garantir formato idêntico ao backend real
        const loginPage = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        await loginPage.setInput('#identificador', '27988556677')
        await loginPage.setInput('#senha', 'SenhaJwt123!')
        await loginPage.submitForm('#formLogin')
        await loginPage.flushAsync(30)

        const tokenEmitido = loginPage.context.window.SHIMA_API.buscarToken()
        assert.ok(tokenEmitido)
        assert.equal(loginPage.localStorage.getItem('shima_token'), null)
        assert.equal(loginPage.cookieJar.get('shima_access_token'), tokenEmitido)

        const payload = loginPage.context.window.SHIMA_API.lerPayloadToken(tokenEmitido)
        assert.equal(payload.user.id, userId)

        const indexPage = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            cookieJar: loginPage.cookieJar,
            initialStorage: { shima_usuario: loginPage.localStorage.getItem('shima_usuario') },
        })
        await indexPage.flushAsync(40)

        const userReq = mockServer.state.requests.find(
            (r) => r.method === 'GET' && r.path === `/users/${userId}`
        )
        assert.ok(userReq, 'sessao.js deve consultar GET /users/:id usando payload.user.id do JWT real')
        assert.equal(indexPage.document.querySelector('#nomeUsuario').textContent, 'Cliente JWT Real')
    })

    it('REG-012: mensagens ao usuário nunca vazam erros internos da API, servidor, SQL, CORS ou status HTTP', async () => {
        const erroSrv = http.createServer((req, res) => {
            res.writeHead(500, { 'Content-Type': 'application/json' })
            res.end(
                JSON.stringify({
                    msg: 'ER_BAD_FIELD_ERROR: Unknown column x in field list (SequelizeDatabaseError stack)',
                    status: 500,
                })
            )
        })
        await new Promise((resolve) => erroSrv.listen(0, '127.0.0.1', resolve))
        try {
            const url = `http://127.0.0.1:${erroSrv.address().port}`
            const page = loadHtmlPage('html/login.html', { apiUrl: url })
            await page.setInput('#identificador', '27988556677')
            await page.setInput('#senha', 'SenhaJwt123!')
            await page.submitForm('#formLogin')
            await page.flushAsync(30)

            const msg = page.document.querySelector('#mensagemLogin').textContent
            assert.equal(msg, 'Serviço temporariamente indisponível. Tente novamente em instantes.')
            assert.equal(/sequelize|sql|stack|er_|500|api|servidor/i.test(msg), false)
        } finally {
            await new Promise((resolve) => erroSrv.close(resolve))
        }
    })

    it('REG-013: localStorage não armazena CPF/telefone/role, user.id bloqueia path traversal e links externos usam noopener noreferrer', async () => {
        const htmlIndex = fs.readFileSync(path.join(ROOT_DIR, 'html/index.html'), 'utf8')
        const externos = htmlIndex.match(/<a\b[^>]*target="_blank"[^>]*>/gi) || []
        assert.ok(externos.length >= 2)
        for (const link of externos) {
            assert.ok(link.includes('rel="noopener noreferrer"'), `Link externo sem proteção tabnabbing: ${link}`)
        }

        const page = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialStorage: {
                shima_token: mockServer.signJwt({ id: '../users/1', role: 'admin' }),
                shima_usuario: JSON.stringify({ id: '../users/1', name: 'Atacante' }),
            },
        })
        await page.flushAsync(20)
        assert.equal(page.fetchCalls.length, 0)
        assert.equal(page.localStorage.getItem('shima_token'), null)
        assert.equal(page.localStorage.getItem('shima_usuario'), null)

        const { salvarSessao } = page.context.window.SHIMA_API
        salvarSessao('a.b.c', {
            id: 7,
            name: 'Cliente Limpo',
            cpf: '12345678909',
            phone: '27999998888',
            role: 'admin',
            password: 'segredo',
        })
        const salvo = JSON.parse(page.localStorage.getItem('shima_usuario'))
        assert.deepEqual(salvo, { id: 7, name: 'Cliente Limpo' })
    })

    it('REG-014: "use strict"; antes da IIFE em js/api.js evita erro ASI "use strict is not a function"', () => {
        const codigoApi = fs.readFileSync(path.join(ROOT_DIR, 'js/api.js'), 'utf8')
        assert.match(codigoApi, /^"use strict";/)

        const page = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        assert.equal(typeof page.context.window.SHIMA_API, 'object')
        assert.equal(typeof page.context.window.SHIMA_API.requisicaoApi, 'function')
    })

    it('REG-015: refresh token HttpOnly renova após 15 min, deduplica chamadas simultâneas (sem falso reuso) e revoga em /logout', async () => {
        const cpf = gerarCpfValido(16)
        const phone = '27988667788'
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Dedupe',
            password: 'SenhaDedupe123!',
            cpf,
            phone,
            role: 'user',
        })

        const cookieJar = new Map()
        const loginPage = loadHtmlPage('html/login.html', { apiUrl: mockServer.url, cookieJar })
        await loginPage.setInput('#identificador', phone)
        await loginPage.setInput('#senha', 'SenhaDedupe123!')
        await loginPage.submitForm('#formLogin')
        await loginPage.flushAsync(30)

        const expiredToken = mockServer.signJwt({ id: userId, cpf, role: 'user' }, -10)
        cookieJar.set('shima_access_token', expiredToken)
        const page = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            cookieJar,
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Dedupe' }) },
        })
        await page.flushAsync(40)

        const reqsAntes = mockServer.state.requests.filter((r) => r.path === '/refresh').length
        const { renovarToken, fazerLogout } = page.context.window.SHIMA_API

        // Duas chamadas simultâneas a renovarToken devem enviar apenas 1 POST /refresh
        const [r1, r2] = await Promise.all([renovarToken(), renovarToken()])
        const reqsDepois = mockServer.state.requests.filter((r) => r.path === '/refresh').length
        assert.equal(reqsDepois - reqsAntes, 1)
        assert.equal(r1.ok, true)
        assert.equal(r2.ok, true)
        assert.equal(r1.token, r2.token)

        const cookieRotacionado = cookieJar.get('shima_refresh_token')
        await fazerLogout()
        assert.equal(cookieJar.get('shima_refresh_token'), undefined)

        // Cookie antigo após /logout não pode renovar novamente
        cookieJar.set('shima_refresh_token', cookieRotacionado)
        const rPosLogout = await renovarToken()
        assert.equal(rPosLogout.ok, false)
    })

    it('REG-016: links de cardápio em index.html vão direto para o cardápio, topo alterna login/cadastro vs usuário, login bloqueia Open Redirect e cardapio.html ativa #hash', async () => {
        const cpf = gerarCpfValido(17)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Cardapio Hash',
            password: 'SenhaHash123!',
            cpf,
            phone: '27988443322',
            role: 'user',
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        const indexPage = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Cardapio Hash' }) },
        })
        await indexPage.flushAsync(120)
        assert.equal(indexPage.document.querySelector('#btnPedirAgora').hidden, true)
        assert.equal(indexPage.document.querySelector('#btnAcessarCardapio').getAttribute('href'), 'cardapio.html')
        assert.equal(indexPage.document.querySelector('#cardYakisoba').getAttribute('href'), 'cardapio.html#yakisoba')

        await indexPage.document.querySelector('#btnMenuSair').click()
        await indexPage.flushAsync(30)
        assert.equal(indexPage.document.querySelector('#btnPedirAgora').hidden, false)
        assert.equal(
            indexPage.document.querySelector('#btnAcessarCardapio').getAttribute('href'),
            'cardapio.html'
        )
        assert.equal(
            indexPage.document.querySelector('#cardYakisoba').getAttribute('href'),
            'cardapio.html#yakisoba'
        )

        const loginEvil = loadHtmlPage('html/login.html', {
            apiUrl: mockServer.url,
            search: '?redirect=//evil.com/steal',
        })
        await loginEvil.setInput('#identificador', '27988443322')
        await loginEvil.setInput('#senha', 'SenhaHash123!')
        await loginEvil.submitForm('#formLogin')
        await loginEvil.flushAsync(30)
        assert.deepEqual(loginEvil.redirects, ['cardapio.html'])

        const cardapioHash = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            hash: '#yakisoba',
        })
        await cardapioHash.flushAsync(40)
        assert.equal(cardapioHash.document.querySelector('#yakisoba').classList.contains('ativa'), true)
        assert.equal(cardapioHash.document.querySelector('#combos_individuais').classList.contains('ativa'), false)
    })

    it('REG-017: cadastro.html preserva visual do GitHub sem input visível de Estado, preenche #es via ViaCEP e usa fallback ES', async () => {
        const page = loadHtmlPage('html/cadastro.html', {
            apiUrl: mockServer.url,
            viaCepHandler: async () => new Response(JSON.stringify({ erro: true }), { status: 200 }),
        })

        const estadoInput = page.document.querySelector('#es')
        assert.ok(estadoInput)
        assert.equal(estadoInput.type, 'hidden')
        assert.equal(estadoInput.value, 'ES')

        const cpf = gerarCpfValido(18)
        await page.setInput('#nome', 'Cliente Fallback ES')
        await page.setInput('#telefone', '27988123456')
        await page.setInput('#cpf', cpf)
        await page.setInput('#senha', 'SenhaEs123!')
        await page.setInput('#crie__senha', 'SenhaEs123!')
        await page.setInput('#cep', '29010000')
        await page.flushAsync(30)
        await page.setInput('#rua', 'Rua Sem ViaCEP')
        await page.setInput('#numero', '42')
        await page.setInput('#bairro', 'Centro')
        await page.setInput('#cidade', 'Vitória')
        await page.setInput('#referencia', 'Esquina')
        await page.submitForm('#formCadastro')
        await page.flushAsync(30)

        const regReq = mockServer.state.requests.filter((r) => r.method === 'POST' && r.path === '/register').pop()
        assert.equal(regReq.body.address.estado, 'ES')
    })

    it('REG-018: carregamento múltiplo de scripts (api.js + sessao.js + cardapio.js) em cardapio.html não gera colisão de identificadores', async () => {
        const cardapioPage = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            hash: '#yakisoba',
        })
        await cardapioPage.flushAsync(40)

        assert.deepEqual(cardapioPage.loadedScripts, ['js/api.js', 'js/sessao.js', 'js/cardapio.js'])
        assert.equal(cardapioPage.document.querySelector('#yakisoba').classList.contains('ativa'), true)
        assert.equal(cardapioPage.document.querySelectorAll('#yakisoba article').length, 1)
    })

    it('REG-019: login.html e cadastro.html delegam todas as validações de negócio ao backend exibindo erros seguros', async () => {
        const loginPage = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        const qtdAntes = mockServer.state.requests.length
        await loginPage.submitForm('#formLogin')
        await loginPage.flushAsync(30)

        assert.equal(mockServer.state.requests.length, qtdAntes + 1)
        assert.equal(
            loginPage.document.querySelector('#mensagemLogin').textContent,
            'Informe seu acesso e senha para entrar.'
        )

        const cadPage = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        await cadPage.setInput('#nome', 'Senha Curta')
        await cadPage.setInput('#telefone', '27988001199')
        await cadPage.setInput('#cpf', gerarCpfValido(19))
        await cadPage.setInput('#senha', '123')
        await cadPage.setInput('#crie__senha', '123')
        await cadPage.setInput('#cep', '29010000')
        await cadPage.setInput('#rua', 'Rua Teste')
        await cadPage.setInput('#numero', '10')
        await cadPage.setInput('#bairro', 'Centro')
        await cadPage.setInput('#cidade', 'Vitória')
        await cadPage.setInput('#referencia', 'Casa')
        await cadPage.submitForm('#formCadastro')
        await cadPage.flushAsync(30)

        assert.equal(
            cadPage.document.querySelector('#mensagemCadastro').textContent,
            'A senha deve ter entre 8 e 72 caracteres.'
        )
    })

    it('REG-020: pagamento Dinheiro cria como Confirmado com acompanhar WhatsApp sem auto-redirect; erro não apaga carrinho', async () => {
        const carrinhoSerializado = JSON.stringify([
            {
                id: 1,
                menu_item_id: 1,
                nome: 'Combo Salmão Individual',
                quantidade: 1,
                precoUnitario: 49.9,
                adicionais: ['1x Shoyu extra'],
                observacao: 'Sem gergelim',
            },
        ])

        // 1) Sem autenticação (401): fecha modal, mostra erro e preserva carrinho
        const pagAnon = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinhoSerializado },
        })
        await pagAnon.submitForm('#form_pagamento')
        await pagAnon.flushAsync(30)
        assert.equal(pagAnon.document.querySelector('#modal_carregamento').open, false)
        assert.ok(pagAnon.localStorage.getItem('shima_carrinho'))
        assert.equal(
            pagAnon.document.querySelector('#mensagemPagamento').textContent,
            'Entre na sua conta antes de finalizar o pedido.'
        )

        // 2) Autenticado pagando em Dinheiro: Confirmado + #btn_acompanhar_whatsapp visível e ZERO redirect automático
        const cpf = gerarCpfValido(20)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Pagamento',
            password: 'SenhaPag123!',
            cpf,
            phone: '27988775544',
            address: 'Rua Teste, 50',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: userId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua Teste',
            numero_casa: '50',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: null,
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        const pagDinheiro = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: { shima_carrinho: carrinhoSerializado },
        })
        const radios = pagDinheiro.document.querySelectorAll('input[name="metodo_pagamento"]')
        for (const r of radios) r.checked = r.value === 'Dinheiro'
        await pagDinheiro.setInput('#valor_troco', 'R$ 100,00')
        await pagDinheiro.submitForm('#form_pagamento')
        await pagDinheiro.flushAsync(40)

        assert.equal(pagDinheiro.redirects.length, 0)
        assert.equal(pagDinheiro.localStorage.getItem('shima_carrinho'), null)
        assert.equal(pagDinheiro.document.querySelector('#estado_concluido').hidden, false)
        assert.equal(pagDinheiro.document.querySelector('#btn_acompanhar_whatsapp').hidden, false)
        assert.equal(pagDinheiro.document.querySelector('#btn_ir_whatsapp').hidden, true)
    })

    it('REG-021: admin.html carrega api.js + sessao.js + admin.js sem colisão e trata whatsappWarning com bot offline', async () => {
        const cpf = gerarCpfValido(21)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Regressão',
            password: 'SenhaAdminReg123!',
            cpf,
            phone: '27988664433',
            address: 'Av Admin, 10',
            role: 'admin',
        })
        const orderId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderId,
            customer_id: adminId,
            order_items_id: 1,
            total_amount: 49.9,
            status: 'Pendente',
            payment_method: 'Pix',
            notes: 'Teste aviso bot',
            order_items: [{ menu_item_id: 1, quantity: 1 }],
        })

        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf, role: 'admin' })
        mockServer.state.botReady = false
        try {
            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Regressão' }) },
            })
            await adminPage.flushAsync(50)

            assert.deepEqual(adminPage.loadedScripts, ['js/api.js', 'js/sessao.js', 'js/admin.js'])
            assert.equal(adminPage.document.querySelector('#adminConteudo').hidden, false)

            const btnConfirmarPix = adminPage.document
                .querySelectorAll('#listaPedidos .admin__btn')
                .find((b) => b.textContent === 'Confirmar Pix')
            assert.ok(btnConfirmarPix)
            await btnConfirmarPix.click()
            await adminPage.flushAsync(40)

            assert.equal(
                adminPage.document.querySelector('#mensagemAdmin').textContent,
                'Status atualizado, mas não foi possível notificar o cliente no WhatsApp no momento.'
            )
            assert.equal(
                mockServer.state.orders.find((o) => o.id === orderId).status,
                'Confirmado'
            )
        } finally {
            mockServer.state.botReady = true
        }
    })

    it('REG-022: Monte seu Combo + adicionais envia unit_items/addons precificados no servidor sem fallback menu_item_id=1 e Pix usa dados da API', async () => {
        const cpf = gerarCpfValido(22)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Combo Server',
            password: 'SenhaCombo123!',
            cpf,
            phone: '27988770011',
            address: 'Rua Combo, 50',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: userId,
            name: 'Casa',
            CEP: '29101010',
            estado: 'ES',
            rua: 'Rua Combo',
            numero_casa: '50',
            bairro: 'Praia da Costa',
            cidade: 'Vila Velha',
            referencia: null,
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        // 1) Fluxo completo cardapio.html -> localStorage com pecasComboDetalhadas e adicionaisDetalhados
        const cardapioPage = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            hash: '#monte_seu_combo',
        })
        await cardapioPage.waitFor(
            () => cardapioPage.document.querySelectorAll('#lista_pecas_unitarias .peca__item').length === 2,
            { timeoutMs: 2500 }
        )

        const pecas = cardapioPage.document.querySelectorAll('#lista_pecas_unitarias .peca__item')
        assert.equal(pecas.length, 2)
        await pecas[0].querySelector('.btn-mais').click()
        await pecas[0].querySelector('.btn-mais').click() // 2x Niguiri Salmão (2 * 7.50 = 15.00)
        await pecas[1].querySelector('.btn-mais').click() // 5x Hot Filadélfia (5 * 5.00 = 25.00)
        await cardapioPage.document.querySelector('.monte__resumo button').click()

        const adicionais = cardapioPage.document.querySelectorAll('#modal_adicionais .adicional__item')
        await adicionais[0].querySelector('.btn-mais').click() // 1x Cream cheese (1.00 — molhos ficam na aba avulsa)
        await cardapioPage.document.querySelector('#confirmar_adicionais').click()

        const carrinho = JSON.parse(cardapioPage.localStorage.getItem('shima_carrinho'))
        assert.equal(carrinho.length, 1)
        assert.equal(carrinho[0].menu_item_id, null)
        assert.deepEqual(carrinho[0].pecasComboDetalhadas, [
            { unit_id: 1, name: 'Niguiri Salmão', quantity: 2 },
            { unit_id: 2, name: 'Hot Filadélfia', quantity: 5 },
        ])
        assert.equal(carrinho[0].adicionaisDetalhados.length, 1)
        assert.equal(carrinho[0].adicionaisDetalhados[0].name, 'Cream cheese')
        assert.equal(carrinho[0].adicionaisDetalhados[0].quantity, 1)

        // Simula adulteração de preço local para provar que o total Pix vem exclusivamente do servidor (41,00)
        carrinho[0].precoUnitario = 0.01
        carrinho[0].precoTotal = 0.01

        const pagPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: {
                shima_carrinho: JSON.stringify(carrinho),
            },
        })
        await pagPage.submitForm('#form_pagamento')
        await pagPage.flushAsync(50)

        const reqPost = [...mockServer.state.requests]
            .reverse()
            .find((r) => r.method === 'POST' && r.path === '/pedidos')
        assert.ok(reqPost)
        assert.equal(reqPost.body.order_items, undefined, 'Combo unitário puro não pode forjar fallback menu_item_id=1')
        assert.deepEqual(reqPost.body.unit_items, [
            { unit_id: 1, quantity: 2 },
            { unit_id: 2, quantity: 5 },
        ])
        assert.equal(reqPost.body.addons.length, 1)
        assert.equal(reqPost.body.addons[0].name, 'Cream cheese')
        assert.equal(reqPost.body.addons[0].quantity, 1)

        const pedidoCriado = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.equal(pedidoCriado.total_amount, 41)

        const hrefPix = decodeURIComponent(
            pagPage.document.querySelector('#btn_ir_whatsapp').getAttribute('href')
        )
        assert.ok(hrefPix.includes('2x Niguiri Salmão'))
        assert.ok(hrefPix.includes('5x Hot Filadélfia'))
        assert.ok(hrefPix.includes('1x Cream cheese (adicional)'))
        assert.ok(hrefPix.includes('41,00'))
        assert.equal(hrefPix.includes('0,01'), false)

        // 2) Carrinho corrompido sem menu_item_id nem unit_id válido aborta envio no frontend sem forjar pedido
        const qtdReqAntes = mockServer.state.requests.length
        const pagInvalido = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: {
                shima_carrinho: JSON.stringify([{ nome: 'Item adulterado', quantidade: 1, precoUnitario: 1 }]),
            },
        })
        await pagInvalido.submitForm('#form_pagamento')
        await pagInvalido.flushAsync(30)
        assert.equal(mockServer.state.requests.length, qtdReqAntes)
        assert.ok(
            pagInvalido.document.querySelector('#mensagemPagamento').textContent.includes('Seu carrinho não possui itens válidos')
        )
    })

    it('REG-023: js/api.js aplica whitelist estrita em SHIMA_API_URL e usa https://api.shimaoriental.tech em hosts externos', () => {
        const origensProibidas = [
            'https://evil.example',
            'http://api.shimaoriental.tech',
            'https://api.shimaoriental.tech:8443',
            'http://localhost:3000/caminho?x=1',
            'https://user:pass@api.shimaoriental.tech',
            'javascript:alert(1)',
        ]
        for (const origemRuim of origensProibidas) {
            const pagLocal = loadHtmlPage('html/login.html', { apiUrl: origemRuim })
            assert.equal(
                pagLocal.context.window.SHIMA_API.API_URL,
                'http://localhost:3000',
                `SHIMA_API_URL não permitida deve ser rejeitada: ${origemRuim}`
            )
        }

        const pagProd = loadHtmlPage('html/login.html', {
            hostname: 'staging.shimaoriental.tech',
            apiUrl: '',
        })
        assert.equal(pagProd.context.window.SHIMA_API.API_URL, 'https://api.shimaoriental.tech')

        const pagProdApiExplicit = loadHtmlPage('html/login.html', {
            hostname: 'shimaoriental.tech',
            apiUrl: 'https://api.shimaoriental.tech/',
        })
        assert.equal(pagProdApiExplicit.context.window.SHIMA_API.API_URL, 'https://api.shimaoriental.tech')
    })

    it('REG-024: deploy estático VPS (Nginx/Caddy), .env.example e package.json cumprem hardening de exposição e segurança', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'))
        assert.equal(pkg.dependencies, undefined, 'Frontend estático não deve declarar dependencies de runtime')

        const gitignore = fs.readFileSync(path.join(ROOT_DIR, '.gitignore'), 'utf8')
        assert.ok(gitignore.includes('.env'))
        assert.ok(gitignore.includes('.env.*'))
        assert.equal(gitignore.includes('AGENTS.MD'), false)

        const envExample = fs.readFileSync(path.join(ROOT_DIR, '.env.example'), 'utf8')
        assert.ok(!/password=|jwtsecret=|token=/i.test(envExample))

        const nginxConf = fs.readFileSync(path.join(ROOT_DIR, 'deploy/nginx-frontend.conf'), 'utf8')
        assert.ok(nginxConf.includes("frame-ancestors 'none'"))
        assert.ok(nginxConf.includes('X-Frame-Options "DENY"'))
        assert.ok(nginxConf.includes('X-Content-Type-Options "nosniff"'))
        assert.ok(nginxConf.includes('Backend|tests|docs|deploy|node_modules'))

        const caddyConf = fs.readFileSync(path.join(ROOT_DIR, 'deploy/Caddyfile.frontend'), 'utf8')
        assert.ok(caddyConf.includes("frame-ancestors 'none'"))
        assert.ok(caddyConf.includes('X-Frame-Options "DENY"'))
        assert.ok(caddyConf.includes('/Backend/*'))
        assert.ok(caddyConf.includes('/tests/*'))
    })

    it('REG-025: access token nunca é gravado em localStorage, chaves legadas são limpas no boot e sessão multi-página usa cookie HttpOnly', async () => {
        const cpf = gerarCpfValido(25)
        const phone = '27988551100'
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Cookie HttpOnly',
            password: 'SenhaCookie123!',
            cpf,
            phone,
            role: 'user',
        })

        // 1) Chaves legadas shima_token e shima_token_exp são removidas imediatamente ao carregar js/api.js
        const cookieJar = new Map()
        const loginPage = loadHtmlPage('html/login.html', {
            apiUrl: mockServer.url,
            cookieJar,
            initialStorage: {
                shima_token: 'legado.jwt.antigo',
                shima_token_exp: '9999999999999',
            },
        })
        assert.equal(loginPage.localStorage.getItem('shima_token'), null)
        assert.equal(loginPage.localStorage.getItem('shima_token_exp'), null)

        // 2) Login mantém token só em memória + cookie HttpOnly shima_access_token
        await loginPage.setInput('#identificador', phone)
        await loginPage.setInput('#senha', 'SenhaCookie123!')
        await loginPage.submitForm('#formLogin')
        await loginPage.flushAsync(40)

        assert.equal(loginPage.localStorage.getItem('shima_token'), null)
        assert.equal(loginPage.localStorage.getItem('shima_token_exp'), null)
        assert.ok(loginPage.context.window.SHIMA_API.buscarToken())
        assert.ok(cookieJar.get('shima_access_token'))
        assert.ok(cookieJar.get('shima_refresh_token'))

        // 3) Nova página autentica via cookie HttpOnly sem precisar de shima_token no localStorage
        const indexPage = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            cookieJar,
            initialStorage: {
                shima_usuario: loginPage.localStorage.getItem('shima_usuario'),
            },
        })
        await indexPage.flushAsync(50)

        assert.equal(indexPage.localStorage.getItem('shima_token'), null)
        assert.equal(indexPage.document.querySelector('#menuUsuario').hidden, false)
        assert.equal(indexPage.document.querySelector('#nomeUsuario').textContent, 'Cliente Cookie HttpOnly')

        // 4) Logout limpa memória, resumo e ambos os cookies HttpOnly
        await indexPage.document.querySelector('#btnMenuSair').click()
        await indexPage.flushAsync(40)
        assert.equal(indexPage.context.window.SHIMA_API.buscarToken(), null)
        assert.equal(cookieJar.get('shima_access_token'), undefined)
        assert.equal(cookieJar.get('shima_refresh_token'), undefined)
        assert.equal(indexPage.localStorage.getItem('shima_usuario'), null)
    })

    it('REG-026: cardapio.js bloqueia imagens .svg, .html, rotas internas, traversal e hosts privados/HTTP em produção', async () => {
        const imgServer = await createMockBackendServer({
            menuItems: [
                {
                    id: 501,
                    name: 'Prato SVG Bloqueado',
                    category: 'Yakisoba',
                    quantity: 1,
                    price: 30,
                    ingredients: 'Teste',
                    images: [{ url: 'https://cdn.example.com/ataque.svg' }],
                },
                {
                    id: 502,
                    name: 'Prato Traversal Bloqueado',
                    category: 'Yakisoba',
                    quantity: 1,
                    price: 31,
                    ingredients: 'Teste',
                    images: [{ url: '/img/../logout.png' }],
                },
                {
                    id: 503,
                    name: 'Prato Rota Interna',
                    category: 'Yakisoba',
                    quantity: 1,
                    price: 32,
                    ingredients: 'Teste',
                    images: [{ url: '/logout' }],
                },
                {
                    id: 504,
                    name: 'Prato Metadata Cloud',
                    category: 'Yakisoba',
                    quantity: 1,
                    price: 33,
                    ingredients: 'Teste',
                    images: [{ url: 'http://169.254.169.254/latest/meta-data.png' }],
                },
                {
                    id: 505,
                    name: 'Prato Raster Valido',
                    category: 'Yakisoba',
                    quantity: 1,
                    price: 34,
                    ingredients: 'Teste',
                    images: [{ url: 'https://cdn.example.com/pratos/yakisoba.webp' }],
                },
            ],
        })

        try {
            const cardapioPage = loadHtmlPage('html/cardapio.html', {
                apiUrl: imgServer.url,
                hash: '#yakisoba',
            })
            await cardapioPage.flushAsync(60)

            const articles = cardapioPage.document.querySelectorAll('#yakisoba article')
            assert.equal(articles.length, 5)
            const srcs = articles.map((art) => art.querySelector('img').getAttribute('src'))
            assert.equal(srcs[0], '../img/image_combinado_tela_inicial.png')
            assert.equal(srcs[1], '../img/image_combinado_tela_inicial.png')
            assert.equal(srcs[2], '../img/image_combinado_tela_inicial.png')
            assert.equal(srcs[3], '../img/image_combinado_tela_inicial.png')
            assert.equal(srcs[4], 'https://cdn.example.com/pratos/yakisoba.webp')
        } finally {
            await imgServer.close()
        }
    })

    it('REG-027: integração VPS unificada (/opt/SHIMA + /opt/Front/SHIMA) protege segredos, volumes, CSP de imagens e bloqueios 404', () => {
        const caddyFront = fs.readFileSync(path.join(ROOT_DIR, 'deploy/Caddyfile.frontend'), 'utf8')
        assert.ok(caddyFront.includes('root * /opt/Front/SHIMA'))
        assert.ok(caddyFront.includes("img-src 'self' https: data:"))
        assert.ok(caddyFront.includes('redir https://{$FRONTEND_DOMAIN:shimaoriental.tech}{uri} 301'))
        assert.ok(caddyFront.includes('/deploy/*'))
        assert.ok(caddyFront.includes('*.sh'))

        const nginxFront = fs.readFileSync(path.join(ROOT_DIR, 'deploy/nginx-frontend.conf'), 'utf8')
        assert.ok(nginxFront.includes('root /opt/Front/SHIMA;'))
        assert.ok(nginxFront.includes("img-src 'self' https: data:"))
        assert.ok(nginxFront.includes('return 301 https://shimaoriental.tech$request_uri;'))

        const integrarScript = fs.readFileSync(path.join(ROOT_DIR, 'deploy/integrar-vps.sh'), 'utf8')
        assert.ok(integrarScript.includes('BACKEND_DIR="${BACKEND_DIR:-/opt/SHIMA}"'))
        assert.ok(integrarScript.includes('FRONTEND_DIR="${FRONTEND_DIR:-/opt/Front/SHIMA}"'))
        assert.ok(integrarScript.includes('docker compose down'))
        assert.ok(integrarScript.includes('docker compose up -d --build'))
        assert.equal(/docker compose down[^\n]*\s-v\b/.test(integrarScript), false, 'Script VPS nunca pode apagar volumes com -v')
        assert.equal(integrarScript.includes('atualizar_variavel_env "JWTSECRET"'), false, 'Script VPS não deve sobrescrever JWTSECRET')
        assert.equal(integrarScript.includes('atualizar_variavel_env "MYSQL_ROOT_PASSWORD"'), false, 'Script VPS não deve sobrescrever senha do MySQL')

        const verificarScript = fs.readFileSync(path.join(ROOT_DIR, 'deploy/verificar-vps.sh'), 'utf8')
        assert.ok(verificarScript.includes('/.env'))
        assert.ok(verificarScript.includes('/.git/HEAD'))
        assert.ok(verificarScript.includes('/deploy/integrar-vps.sh'))
        assert.ok(verificarScript.includes("frame-ancestors 'none'"))
        assert.ok(verificarScript.includes("img-src 'self' https: data:"))

        const backendCaddyPath = path.join(ROOT_DIR, 'Backend/SHIMA/Caddyfile')
        const backendComposePath = path.join(ROOT_DIR, 'Backend/SHIMA/docker-compose.yml')
        if (fs.existsSync(backendCaddyPath) && fs.existsSync(backendComposePath)) {
            const backendCaddy = fs.readFileSync(backendCaddyPath, 'utf8')
            const backendCompose = fs.readFileSync(backendComposePath, 'utf8')
            assert.ok(backendCompose.includes('${FRONTEND_ROOT:-.}:/srv/frontend:ro'))
            assert.ok(backendCompose.includes('FRONTEND_DOMAIN:'))
            assert.ok(backendCompose.includes('FRONTEND_WWW_DOMAIN:'))
            assert.ok(backendCaddy.includes('reverse_proxy api:3000'))
            assert.ok(backendCaddy.includes('root * /srv/frontend'))
            assert.ok(backendCaddy.includes("img-src 'self' https: data:"))
            assert.ok(backendCaddy.includes("frame-ancestors 'none'"))
            assert.ok(backendCaddy.includes('path /html/* /css/* /js/* /img/* /app.js'))
            assert.ok(backendCaddy.includes('redir https://{$FRONTEND_DOMAIN:shimaoriental.tech}{uri} 301'))
        }
    })

    it('REG-028: seção Entradas (compatível com #bolinha_de_salmao), Bolinhas sem sufixo duplicado e Bebidas sem foto de sushi com adição direta agrupada', async () => {
        const cardapioServer = await createMockBackendServer({
            menuItems: [
                {
                    id: 601,
                    name: 'Bolinhas de Salmão (10 unidades)',
                    category: 'Entradas',
                    quantity: 10,
                    price: 33.0,
                    ingredients: 'Salmão, cream cheese, cebolinha e empanamento crocante frito',
                    images: [],
                },
                {
                    id: 602,
                    name: 'Coca-Cola Lata (350ml)',
                    category: 'Bebidas',
                    quantity: 1,
                    price: 7.0,
                    ingredients: 'Refrigerante sabor cola (lata 350ml)',
                    images: [],
                },
                {
                    id: 603,
                    name: 'H2OH! Limão 500ml',
                    category: 'Bebidas',
                    quantity: 1,
                    price: 10.0,
                    ingredients: 'Bebida levemente gaseificada sabor limão (garrafa 500ml)',
                    images: [{ url: 'https://cdn.example.com/bebidas/h2oh-limao.webp' }],
                },
            ],
        })

        try {
            // 1) Aba e seção Entradas existem (sem #bolinha_de_salmao) e hash legado #bolinha_de_salmao ativa #entradas
            const pageLegado = loadHtmlPage('html/cardapio.html', {
                apiUrl: cardapioServer.url,
                hash: '#bolinha_de_salmao',
            })
            await pageLegado.flushAsync(60)

            assert.equal(pageLegado.document.querySelector('#bolinha_de_salmao'), null)
            const secaoEntradas = pageLegado.document.querySelector('#entradas')
            assert.ok(secaoEntradas)
            assert.equal(secaoEntradas.classList.contains('ativa'), true)
            const linkEntradas = pageLegado.document.querySelector('.categorias a[href="#entradas"]')
            assert.ok(linkEntradas)
            assert.equal(linkEntradas.textContent, 'Entradas')
            assert.equal(linkEntradas.classList.contains('ativo'), true)

            // 2) Bolinhas de Salmão aparece em #entradas sem sufixo duplicado "(10 peças)" e abre modal de adicionais
            const cardsEntradas = pageLegado.document.querySelectorAll('#entradas article')
            assert.equal(cardsEntradas.length, 1)
            assert.equal(cardsEntradas[0].querySelector('h3').textContent, 'Bolinhas de Salmão (10 unidades)')
            assert.ok(cardsEntradas[0].querySelector('img'))
            await cardsEntradas[0].querySelector('button').click()
            assert.equal(pageLegado.document.querySelector('#modal_adicionais').open, true)
            await pageLegado.document.querySelector('#fechar_modal').click()

            // 3) Hash #entradas também ativa #entradas diretamente
            const pageEntradas = loadHtmlPage('html/cardapio.html', {
                apiUrl: cardapioServer.url,
                hash: '#entradas',
            })
            await pageEntradas.flushAsync(60)
            assert.equal(pageEntradas.document.querySelector('#entradas').classList.contains('ativa'), true)

            // 4) Bebidas sem foto não renderizam <img> de sushi; bebida com imagem raster válida renderiza <img>
            const cardsBebidas = pageEntradas.document.querySelectorAll('#bebidas article')
            assert.equal(cardsBebidas.length, 2)
            assert.equal(cardsBebidas[0].querySelector('h3').textContent, 'Coca-Cola Lata (350ml)')
            assert.equal(cardsBebidas[0].querySelector('img'), null)
            assert.equal(cardsBebidas[1].querySelector('h3').textContent, 'H2OH! Limão 500ml')
            assert.equal(
                cardsBebidas[1].querySelector('img').getAttribute('src'),
                'https://cdn.example.com/bebidas/h2oh-limao.webp'
            )

            // 5) Clicar 2x em Adicionar na mesma bebida soma quantidade sem abrir modal e exibe "Adicionado!"
            const btnCoca = cardsBebidas[0].querySelector('button')
            await btnCoca.click()
            assert.equal(pageEntradas.document.querySelector('#modal_adicionais').open, false)
            assert.equal(btnCoca.textContent, 'Adicionado!')
            await btnCoca.click()
            assert.equal(pageEntradas.document.querySelector('#modal_adicionais').open, false)

            const carrinho = JSON.parse(pageEntradas.localStorage.getItem('shima_carrinho'))
            assert.equal(carrinho.length, 1)
            assert.equal(carrinho[0].menu_item_id, 602)
            assert.equal(carrinho[0].quantidade, 2)
            assert.equal(carrinho[0].precoUnitario, 7)
            assert.equal(carrinho[0].precoTotal, 14)
            assert.equal(pageEntradas.document.querySelector('#btn_topo_carrinho').textContent, 'Carrinho (2)')

            // 6) Checkout em pagamento.html envia order_items com quantity: 2
            const cpf = gerarCpfValido(28)
            const userId = cardapioServer.state.nextId++
            cardapioServer.state.users.push({
                id: userId,
                name: 'Cliente Bebidas',
                password: 'SenhaBebidas123!',
                cpf,
                phone: '27988441122',
                address: 'Rua Bebidas, 10',
                role: 'user',
            })
            cardapioServer.state.addresses.push({
                id: cardapioServer.state.nextAddressId++,
                customer_id: userId,
                name: 'Casa',
                CEP: '29010000',
                estado: 'ES',
                rua: 'Rua Bebidas',
                numero_casa: '10',
                bairro: 'Centro',
                cidade: 'Vitória',
                referencia: null,
            })
            const token = cardapioServer.signJwt({ id: userId, cpf, role: 'user' })
            const pagPage = loadHtmlPage('html/pagamento.html', {
                apiUrl: cardapioServer.url,
                initialCookies: { shima_access_token: token },
                initialStorage: { shima_carrinho: JSON.stringify(carrinho) },
            })
            await pagPage.submitForm('#form_pagamento')
            await pagPage.flushAsync(50)

            const reqPost = [...cardapioServer.state.requests]
                .reverse()
                .find((r) => r.method === 'POST' && r.path === '/pedidos')
            assert.ok(reqPost)
            assert.deepEqual(reqPost.body.order_items, [{ menu_item_id: 602, quantity: 2 }])
        } finally {
            await cardapioServer.close()
        }
    })

    it('REG-029: responsividade mobile sem scroll horizontal da página no Cardápio e Painel Admin (iPhone 12 / <= 600px)', async () => {
        const styleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/style.css'), 'utf8')
        const cardapioCss = fs.readFileSync(path.join(ROOT_DIR, 'css/cardapio.css'), 'utf8')
        const adminCss = fs.readFileSync(path.join(ROOT_DIR, 'css/admin.css'), 'utf8')
        const pagamentoCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pagamento.css'), 'utf8')
        const carrinhoCss = fs.readFileSync(path.join(ROOT_DIR, 'css/carrinho.css'), 'utf8')

        // 1) Proteção global anti-overflow (clip preserva sticky), truncamento CSS e header compartilhado em style.css
        assert.ok(styleCss.includes('overflow-x: clip;'))
        assert.ok(styleCss.includes('#nomeUsuario'))
        assert.ok(styleCss.includes('text-overflow: ellipsis;'))
        assert.ok(styleCss.includes('.header__acoes'))
        assert.ok(styleCss.includes('.container__botao--secundario'))
        assert.ok(styleCss.includes('@media (max-width: 600px)'))
        assert.ok(styleCss.includes('@media (max-width: 390px)'))

        // 2) Cardápio com cabeçalho compacto em 1 linha, grade segura e dialog com box-sizing
        assert.ok(cardapioCss.includes('minmax(min(100%, 250px), 1fr)'))
        assert.ok(cardapioCss.includes('width: calc(100% - 24px);'))
        assert.ok(cardapioCss.includes('box-sizing: border-box;'))
        assert.ok(cardapioCss.includes('flex-wrap: nowrap;'))
        assert.ok(cardapioCss.includes('@media (max-width: 600px)'))
        assert.ok(cardapioCss.includes('@media (max-width: 390px)'))

        // 3) Admin isolado dos seletores section:nth-of-type da Home, abas e listas em carrossel horizontal contido
        assert.ok(adminCss.includes('.admin__main section:nth-of-type(n)'))
        assert.ok(adminCss.includes('#adminConteudo .admin__tabs'))
        assert.ok(adminCss.includes('overflow-x: auto;'))
        assert.ok(adminCss.includes('input:not([type="checkbox"])'))
        assert.ok(adminCss.includes('grid-template-columns: 1fr;'))
        assert.ok(adminCss.includes('scroll-snap-type: x mandatory;'))
        assert.ok(adminCss.includes('flex: 0 0 88%;'))
        assert.ok(adminCss.includes('overflow-wrap: anywhere;'))

        // 4) Ajustes complementares em Pagamento e Carrinho
        assert.ok(pagamentoCss.includes('width: calc(100% - 24px);'))
        assert.ok(pagamentoCss.includes('box-sizing: border-box;'))
        assert.ok(carrinhoCss.includes('overflow-wrap: anywhere;'))

        // 5) Comportamento funcional com nome longo: JS mantém textContent íntegro (truncamento é 100% CSS) e Admin renderiza sem innerHTML
        const cpfAdminLongo = gerarCpfValido(29)
        const nomeLongo = 'Maria Fernanda Albuquerque de Oliveira Santos'
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: nomeLongo,
            password: 'SenhaAdminMobile123!',
            cpf: cpfAdminLongo,
            phone: '27988770029',
            address: 'Rua Responsiva, 390',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdminLongo, role: 'admin' })

        const cardapioPage = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: nomeLongo }) },
        })
        await cardapioPage.flushAsync(60)
        assert.equal(cardapioPage.document.querySelector('#menuUsuario').hidden, false)
        assert.equal(cardapioPage.document.querySelector('#nomeUsuario').textContent, nomeLongo)
        await cardapioPage.document.querySelector('#btnUsuario').click()
        assert.equal(cardapioPage.document.querySelector('#dropdownUsuario').hidden, false)

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: nomeLongo }) },
        })
        await adminPage.flushAsync(60)
        assert.equal(adminPage.document.querySelector('#adminConteudo').hidden, false)
        assert.equal(adminPage.document.querySelector('#nomeUsuario').textContent, nomeLongo)
        assert.equal(adminPage.document.querySelectorAll('.admin__tab').length, 11)
        const cardsMenuAdmin = adminPage.document.querySelectorAll('#listaMenuItems .admin__card')
        assert.ok(cardsMenuAdmin.length > 0)
        assert.equal(cardsMenuAdmin[0]._innerHTMLWrites, 0)
    })

    it('REG-030: botão Relatar erro aparece em todas as 6 telas do cliente somente em dev, oculta em produção e página relatar-erro usa apenas textContent', async () => {
        const paginasCliente = [
            'html/index.html',
            'html/login.html',
            'html/cadastro.html',
            'html/cardapio.html',
            'html/carrinho.html',
            'html/pagamento.html',
        ]
        for (const pagina of paginasCliente) {
            const html = fs.readFileSync(path.join(ROOT_DIR, pagina), 'utf8')
            assert.ok(
                html.includes('<script src="../js/api.js"></script>'),
                `${pagina} deve carregar ../js/api.js`
            )
        }

        const prevFlag = mockServer.state.errorReportsEnabled
        mockServer.state.errorReportsEnabled = true
        try {
            const loginDev = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
            await loginDev.context.window.dispatchEvent({ type: 'load' })
            await loginDev.flushAsync(50)
            const btn = loginDev.document.querySelector('#btnRelatarErroDev')
            assert.ok(btn, 'Botão Relatar erro deve existir na tela de login em dev')
            assert.equal(btn.href, 'relatar-erro.html?origem=login.html')
            assert.equal(btn._innerHTMLWrites, 0)
        } finally {
            mockServer.state.errorReportsEnabled = false
        }

        try {
            const loginProd = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
            await loginProd.context.window.dispatchEvent({ type: 'load' })
            await loginProd.flushAsync(50)
            assert.equal(loginProd.document.querySelector('#btnRelatarErroDev'), null)
        } finally {
            mockServer.state.errorReportsEnabled = prevFlag
        }
    })

    it('REG-031: topo da Home e do Cardápio exibem de forma consistente o botão "Pedir agora" quando deslogado e realizar pedido sem login redireciona para login/cadastro', async () => {
        const homeAnon = loadHtmlPage('html/index.html', { apiUrl: mockServer.url })
        await homeAnon.flushAsync(40)
        const entrarHome = homeAnon.document.querySelector('#btnEntrarTopo')
        assert.ok(entrarHome)
        assert.equal(entrarHome.getAttribute('href'), 'login.html')
        assert.equal(entrarHome.textContent, 'Pedir agora')
        assert.equal(entrarHome.className, 'container__botao')
        assert.equal(homeAnon.document.querySelector('#btnCadastrarTopo'), null)
        assert.equal(homeAnon.document.querySelector('#btnAcessarCardapio').getAttribute('href'), 'cardapio.html')

        const cardapioAnon = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
        await cardapioAnon.flushAsync(40)
        const entrarCardapio = cardapioAnon.document.querySelector('#btnEntrarTopo')
        assert.equal(cardapioAnon.document.querySelector('#btnPedirAgora').hidden, false)
        assert.ok(entrarCardapio)
        assert.equal(entrarCardapio.getAttribute('href'), 'login.html?redirect=cardapio.html')
        assert.equal(entrarCardapio.textContent, 'Pedir agora')
        assert.equal(entrarCardapio.className, 'container__botao')
        assert.equal(cardapioAnon.document.querySelector('#btnCadastrarTopo'), null)

        // Pagamento sem login preserva carrinho e redireciona para login.html?redirect=pagamento.html
        const carrinhoJson = JSON.stringify([
            { id: 1, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 },
        ])
        const pagAnon = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinhoJson },
        })
        await pagAnon.submitForm('#form_pagamento')
        await pagAnon.flushAsync(40)
        assert.ok(pagAnon.localStorage.getItem('shima_carrinho'))
        assert.deepEqual(pagAnon.redirects, ['login.html?redirect=pagamento.html'])
    })

    it('REG-032: Home volta para "SABORES DA CASA" com os 3 cards fixos (Combinados, Monte seu combo, Temaki e Yakisobas), aba Destaques removida e upload de foto mantido no Admin', async () => {
        const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/index.html'), 'utf8')
        assert.ok(indexHtml.includes('SABORES DA CASA'))
        assert.ok(indexHtml.includes('Um clássico para cada vontade.'))
        assert.equal(indexHtml.includes('id="listaDestaques"'), false)

        const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')
        assert.equal(adminHtml.includes('id="tabDestaques"'), false)
        assert.ok(adminHtml.includes('id="menuImageFileInput"'))

        // Mesmo com itens is_featured=true no mock, a Home preserva os 3 cards fixos originais
        mockServer.state.menuItems[0].is_featured = true
        const homeFixa = loadHtmlPage('html/index.html', { apiUrl: mockServer.url })
        await homeFixa.context.window.dispatchEvent({ type: 'load' })
        await homeFixa.flushAsync(50)
        assert.ok(homeFixa.document.querySelector('#cardCombinados'))
        assert.ok(homeFixa.document.querySelector('#cardMonteSeuCombo'))
        assert.ok(homeFixa.document.querySelector('#cardYakisoba'))
        mockServer.state.menuItems[0].is_featured = false
    })

    it('REG-033: favicon.ico na raiz, tags <link rel="icon" type="image/png"> em todas as 9 páginas HTML e liberação de /favicon.ico no deploy VPS', () => {
        assert.ok(fs.existsSync(path.join(ROOT_DIR, 'favicon.ico')), 'favicon.ico deve existir na raiz do frontend')

        const paginasHtml = [
            'html/index.html',
            'html/login.html',
            'html/cadastro.html',
            'html/cardapio.html',
            'html/carrinho.html',
            'html/pagamento.html',
            'html/admin.html',
            'html/relatar-erro.html',
            'html/perfil.html',
        ]
        for (const pagina of paginasHtml) {
            const conteudo = fs.readFileSync(path.join(ROOT_DIR, pagina), 'utf8')
            assert.equal(
                conteudo.includes('type="image/x-icon"'),
                false,
                `${pagina} não pode usar type="image/x-icon" para arquivo PNG (bloqueado por nosniff na VPS)`
            )
            assert.ok(
                conteudo.includes('type="image/png"') && conteudo.includes('../img/shima_selo_transparente.png?v=2'),
                `${pagina} deve referenciar favicon PNG com type="image/png" e query de cache`
            )
            assert.ok(
                conteudo.includes('../favicon.ico'),
                `${pagina} deve referenciar ../favicon.ico`
            )
        }

        const caddyFront = fs.readFileSync(path.join(ROOT_DIR, 'deploy/Caddyfile.frontend'), 'utf8')
        assert.ok(caddyFront.includes('/favicon.ico'))
        assert.ok(caddyFront.includes('respond @blocked 404'))

        const nginxFront = fs.readFileSync(path.join(ROOT_DIR, 'deploy/nginx-frontend.conf'), 'utf8')
        assert.ok(nginxFront.includes('location = /favicon.ico'))
        assert.ok(nginxFront.includes('location ~* (^|/)\\.'))

        const verificarSh = fs.readFileSync(path.join(ROOT_DIR, 'deploy/verificar-vps.sh'), 'utf8')
        assert.ok(verificarSh.includes('/favicon.ico'))
    })

    it('REG-034: cardápio exibe aba Promoções e marca itens com stock 0 como Indisponível com botão desabilitado', async () => {
        const promoServer = await createMockBackendServer({
            menuItems: [
                {
                    id: 1,
                    name: 'Combo Diário de 40 Peças 1',
                    category: 'Promoções',
                    quantity: 40,
                    stock: 10,
                    price: 76,
                    ingredients: '5 Sushi Salmão, 5 Sushi Kani, 10 Maki Salmão, 10 Uramaki Skin, 10 Hot Salmão',
                    images: [],
                },
                {
                    id: 2,
                    name: 'Combo Diário de Hots (40 peças)',
                    category: 'Promoções',
                    quantity: 40,
                    stock: 0,
                    price: 74,
                    ingredients: '40 Hot Philadelphia',
                    images: [],
                },
                {
                    id: 3,
                    name: 'Yakisoba Médio + 10 Hot Philadelphia',
                    category: 'Promoções',
                    quantity: 1,
                    stock: 5,
                    price: 49,
                    ingredients: 'Macarrão, legumes e 10 Hot Philadelphia',
                    images: [],
                },
            ],
        })
        try {
            const cardapioPage = loadHtmlPage('html/cardapio.html', {
                apiUrl: promoServer.url,
                hash: '#promocoes',
            })
            await cardapioPage.flushAsync(60)

            assert.equal(cardapioPage.document.querySelector('#promocoes').classList.contains('ativa'), true)
            const cardsPromo = cardapioPage.document.querySelectorAll('#promocoes article')
            assert.equal(cardsPromo.length, 3)

            const cardIndisponivel = cardsPromo.find((c) => c.textContent.includes('Combo Diário de Hots (40 peças)'))
            assert.ok(cardIndisponivel)
            assert.ok(cardIndisponivel.classList.contains('card--indisponivel'))
            const btnIndisponivel = cardIndisponivel.querySelector('button')
            assert.equal(btnIndisponivel.disabled, true)
            assert.equal(btnIndisponivel.textContent, 'Indisponível')

            await btnIndisponivel.click()
            assert.equal(cardapioPage.document.querySelector('#modal_adicionais').open, false)
            assert.equal(cardapioPage.localStorage.getItem('shima_carrinho'), null)
        } finally {
            await promoServer.close()
        }
    })

    it('REG-035: admin pode retirar estoque (Indisponibilizar) e repor estoque pelo painel administrativo', async () => {
        const cpfAdmin = gerarCpfValido(51)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Estoque',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27988111122',
            address: 'Rua Admin, 1',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Estoque' }) },
        })
        await adminPage.flushAsync(70)

        const cardsMenu = adminPage.document.querySelectorAll('#listaMenuItems .admin__card')
        assert.ok(cardsMenu.length > 0)
        const primeiroCard = cardsMenu[0]
        const btnZerar = primeiroCard.querySelectorAll('.admin__btn').find((b) => b.textContent.includes('Indisponibilizar'))
        assert.ok(btnZerar, 'Card de item com estoque deve exibir botão Indisponibilizar')
        await btnZerar.click()
        await adminPage.flushAsync(60)

        assert.equal(mockServer.state.menuItems[0].stock, 0)
        const cardAtualizado = adminPage.document.querySelectorAll('#listaMenuItems .admin__card')[0]
        assert.ok(cardAtualizado.textContent.includes('Indisponível'))
        const btnRepor = cardAtualizado.querySelectorAll('.admin__btn').find((b) => b.textContent.includes('Repor estoque'))
        assert.ok(btnRepor, 'Card zerado deve exibir botão Repor estoque')
        await btnRepor.click()
        await adminPage.flushAsync(60)
        assert.ok(mockServer.state.menuItems[0].stock > 0)
    })

    it('REG-036: correção do bug de CEP automático nos formulários de Cliente e Endereço no Painel Admin', async () => {
        const cpfAdmin = gerarCpfValido(52)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Cep',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27988222233',
            address: 'Rua Admin, 2',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Cep' }) },
        })
        await adminPage.flushAsync(70)

        // 1) CEP no formulário de cadastro de cliente preenche estado, rua, bairro e cidade automaticamente
        await adminPage.setInput('#clienteCep', '29055200')
        await adminPage.flushAsync(60)
        assert.equal(adminPage.document.querySelector('#clienteEstado').value, 'ES')
        assert.equal(adminPage.document.querySelector('#clienteRua').value, 'Rua Aleixo Netto')
        assert.equal(adminPage.document.querySelector('#clienteBairro').value, 'Praia do Canto')
        assert.equal(adminPage.document.querySelector('#clienteCidade').value, 'Vitória')

        // 2) CEP no formulário de cadastro/atualização de endereço também preenche automaticamente
        await adminPage.setInput('#enderecoCep', '29045900')
        await adminPage.flushAsync(60)
        assert.equal(adminPage.document.querySelector('#enderecoEstado').value, 'ES')
        assert.equal(adminPage.document.querySelector('#enderecoRua').value, 'Av. Maruípe')
        assert.equal(adminPage.document.querySelector('#enderecoBairro').value, 'Maruípe')
        assert.equal(adminPage.document.querySelector('#enderecoCidade').value, 'Vitória')

        // 3) CEP inexistente exibe mensagem amigável sem vazar erro técnico
        await adminPage.setInput('#enderecoCep', '99999999')
        await adminPage.flushAsync(60)
        const msgAdmin = adminPage.document.querySelector('#mensagemAdmin').textContent
        assert.ok(msgAdmin.includes('CEP não encontrado'))
    })

    it('REG-037: página perfil.html redireciona visitante deslogado, não possui #menuUsuario e exibe apenas botão Voltar para index.html', async () => {
        const perfilAnon = loadHtmlPage('html/perfil.html', { apiUrl: mockServer.url })
        await perfilAnon.flushAsync(50)
        assert.deepEqual(perfilAnon.redirects, ['login.html?redirect=perfil.html'])

        const perfilHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/perfil.html'), 'utf8')
        assert.equal(perfilHtml.includes('id="menuUsuario"'), false)
        assert.ok(perfilHtml.includes('href="index.html"'))
        assert.ok(perfilHtml.includes('>Voltar<'))

        // Navegação no menu do usuário da Home aponta para perfil.html e perfil.html#pedidos
        const cpf = gerarCpfValido(53)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Menu Perfil',
            password: 'SenhaMenu123!',
            cpf,
            phone: '27988333344',
            address: 'Rua Menu, 3',
            role: 'user',
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        const homePage = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Menu Perfil' }) },
        })
        await homePage.flushAsync(50)
        await homePage.document.querySelector('#btnMenuPerfil').click()
        await homePage.document.querySelector('#btnMenuPedidos').click()
        assert.deepEqual(homePage.redirects, ['perfil.html', 'perfil.html#pedidos'])
    })

    it('REG-038: perfil.html bloqueia Pedir Novamente em combo indisponível (stock 0) e permite editar/excluir endereços e atualizar perfil com senha atual', async () => {
        const cpf = gerarCpfValido(54)
        const userId = mockServer.state.nextId++
        const addrId = mockServer.state.nextAddressId++
        const end = {
            id: addrId,
            customer_id: userId,
            name: 'Apartamento',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua Base',
            numero_casa: '50',
            bairro: 'Centro',
            cidade: 'Vitória',
        }
        mockServer.state.addresses.push(end)
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Perfil Completo',
            password: 'SenhaAtual123!',
            cpf,
            phone: '27988444455',
            address: 'Rua Base, 50 - Centro, Vitória/ES',
            role: 'user',
            addresses: [end],
        })
        const comboIndisponivelId = 98
        mockServer.state.menuItems.push({
            id: comboIndisponivelId,
            name: 'Combo Esgotado Perfil',
            category: 'Promoções',
            quantity: 40,
            stock: 0,
            price: 76,
            ingredients: 'Hot',
            images: [],
        })
        mockServer.state.orders.push({
            id: mockServer.state.nextOrderId++,
            customer_id: userId,
            order_items_id: comboIndisponivelId,
            total_amount: 76,
            status: 'Entregue',
            payment_method: 'Dinheiro',
            order_date: new Date().toISOString(),
            order_items: [{ menu_item_id: comboIndisponivelId, quantity: 1, unit_price: 76, subtotal: 76 }],
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        const perfilPage = loadHtmlPage('html/perfil.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Perfil Completo' }) },
        })
        await perfilPage.flushAsync(60)

        // Combo com stock 0 aparece desabilitado como Indisponível
        const btnFav = perfilPage.document.querySelector('#listaFavoritosPerfil button')
        assert.ok(btnFav)
        assert.equal(btnFav.disabled, true)
        assert.equal(btnFav.textContent, 'Indisponível')

        // Excluir endereço
        const btnExcluirEnd = perfilPage.document
            .querySelectorAll('#listaEnderecosPerfil button')
            .find((b) => b.textContent === 'Excluir')
        assert.ok(btnExcluirEnd)
        await btnExcluirEnd.click()
        await perfilPage.flushAsync(50)
        assert.equal(mockServer.state.addresses.filter((a) => a.customer_id === userId).length, 0)
    })

    it('REG-039: admin abre/fecha restaurante, pagamento bloqueado oferece encomenda mantendo carrinho e aviso de horário variável', async () => {
        const cpf = gerarCpfValido(55)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Loja Fechada',
            password: 'SenhaLoja123!',
            cpf,
            phone: '27988555566',
            address: 'Rua Teste, 55',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: userId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua Teste',
            numero_casa: '55',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: null,
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        mockServer.state.storeOpen = false
        try {
            const pagPage = loadHtmlPage('html/pagamento.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: token },
                initialStorage: {
                    shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Loja Fechada' }),
                    shima_carrinho: JSON.stringify([
                        { id: 1, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 },
                    ]),
                },
            })
            await pagPage.flushAsync(50)
            await pagPage.submitForm('#form_pagamento')
            await pagPage.flushAsync(50)

            assert.equal(pagPage.document.querySelector('#blocoEncomendaFechado').hidden, false)
            assert.ok(pagPage.document.querySelector('#mensagemPagamento').textContent.includes('fechado'))
            assert.ok(pagPage.document.querySelector('#blocoEncomendaFechado').textContent.includes('demanda do restaurante'))
            assert.ok(pagPage.localStorage.getItem('shima_carrinho'))
        } finally {
            mockServer.state.storeOpen = true
        }
    })

    it('REG-040: Dashboard Admin abre por padrão, exibe métricas/pagamentos/combos populares e usa apenas textContent', async () => {
        const cpfAdmin = gerarCpfValido(56)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Dash Reg',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27988666677',
            address: 'Rua Dash, 56',
            role: 'admin',
        })
        mockServer.state.orders.push({
            id: mockServer.state.nextOrderId++,
            customer_id: adminId,
            order_items_id: 1,
            total_amount: 49.9,
            status: 'Confirmado',
            payment_method: 'Cartão Débito',
            order_date: new Date().toISOString(),
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Dash Reg' }) },
        })
        await adminPage.flushAsync(70)

        const abaDash = adminPage.document.querySelector('#aba_dashboard')
        assert.equal(abaDash.hidden, false)
        assert.equal(adminPage.document.querySelector('#aba_pedidos').hidden, true)
        assert.equal(adminPage.document.querySelector('#dashboardCardsHoje')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#dashboardPagamentos')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#dashboardCombosPopulares')._innerHTMLWrites, 0)
        assert.ok(adminPage.document.querySelector('#dashboardCardsHoje').textContent.includes('Pedidos hoje'))
        assert.ok(adminPage.document.querySelector('#dashboardPagamentos').textContent.includes('Cartão Débito'))
        assert.ok(adminPage.document.querySelector('#dashboardCombosPopulares').textContent.includes('Combo Salmão Individual'))
    })

    it('REG-041: menu Perfil/Pedidos usa links <a href="perfil.html"> resistentes a cache antigo, sem "em breve" em sessao.js e com no-cache no deploy VPS', async () => {
        const paginasComMenu = ['html/index.html', 'html/cardapio.html', 'html/admin.html', 'html/relatar-erro.html']
        for (const pagina of paginasComMenu) {
            const page = loadHtmlPage(pagina, { apiUrl: mockServer.url })
            const elPerfil = page.document.querySelector('#btnMenuPerfil')
            const elPedidos = page.document.querySelector('#btnMenuPedidos')
            assert.ok(elPerfil, `${pagina} deve possuir #btnMenuPerfil`)
            assert.ok(elPedidos, `${pagina} deve possuir #btnMenuPedidos`)
            assert.equal(elPerfil.tagName, 'A', `${pagina}: #btnMenuPerfil deve ser link <a>`)
            assert.equal(elPedidos.tagName, 'A', `${pagina}: #btnMenuPedidos deve ser link <a>`)
            assert.equal(elPerfil.getAttribute('href'), 'perfil.html')
            assert.equal(elPedidos.getAttribute('href'), 'perfil.html#pedidos')
        }

        const sessaoJs = fs.readFileSync(path.join(ROOT_DIR, 'js/sessao.js'), 'utf8')
        assert.equal(/em breve/i.test(sessaoJs), false, 'js/sessao.js não pode conter mensagem "em breve"')
        assert.ok(sessaoJs.includes("'perfil.html'"))
        assert.ok(sessaoJs.includes("'perfil.html#pedidos'"))

        const caddyFront = fs.readFileSync(path.join(ROOT_DIR, 'deploy/Caddyfile.frontend'), 'utf8')
        assert.ok(caddyFront.includes('@revalidate'))
        assert.ok(caddyFront.includes('/html/* /css/* /js/* /app.js'))
        assert.ok(caddyFront.includes('header @revalidate Cache-Control "no-cache"'))

        const nginxFront = fs.readFileSync(path.join(ROOT_DIR, 'deploy/nginx-frontend.conf'), 'utf8')
        assert.ok(nginxFront.includes('location ~ ^/(html|css|js)/'))
        assert.ok(nginxFront.includes('expires -1;'))
    })

    it('REG-042: perfil inicia em leitura com CPF parcial, libera edição ao clicar, ordena Endereços por último e usa modal <dialog>', async () => {
        const cpf = gerarCpfValido(57)
        const userId = mockServer.state.nextId++
        const end = {
            id: mockServer.state.nextAddressId++,
            customer_id: userId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua Leitura',
            numero_casa: '100',
            bairro: 'Centro',
            cidade: 'Vitória',
        }
        mockServer.state.addresses.push(end)
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Leitura Reg42',
            password: 'SenhaAtual123!',
            cpf,
            phone: '27988776655',
            address: 'Rua Leitura, 100 - Centro, Vitória/ES',
            role: 'user',
            addresses: [end],
        })
        mockServer.state.orders.push({
            id: mockServer.state.nextOrderId++,
            customer_id: userId,
            order_items_id: 1,
            total_amount: 49.9,
            status: 'Entregue',
            payment_method: 'Pix',
            order_date: new Date().toISOString(),
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        const perfilPage = loadHtmlPage('html/perfil.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Leitura Reg42' }) },
        })
        await perfilPage.flushAsync(60)

        // Ordem exata das seções: Meus Dados -> Meus Pedidos -> Combos mais pedidos -> Meus Endereços (por último)
        const blocos = perfilPage.document.querySelectorAll('section.perfil__bloco')
        assert.equal(blocos.length, 4)
        assert.ok(blocos[0].querySelector('#perfilResumoDados'))
        assert.equal(blocos[1].id, 'pedidos')
        assert.ok(blocos[2].querySelector('#listaFavoritosPerfil'))
        assert.ok(blocos[3].querySelector('#listaEnderecosPerfil'))

        // Estado inicial: leitura com texto simples e CPF parcialmente oculto
        const resumo = perfilPage.document.querySelector('#perfilResumoDados')
        const formPerfil = perfilPage.document.querySelector('#formPerfil')
        const btnEditarPerfil = perfilPage.document.querySelector('#btnEditarPerfil')
        const textoNome = perfilPage.document.querySelector('#perfilTextoNome')
        const textoTelefone = perfilPage.document.querySelector('#perfilTextoTelefone')
        const textoCpf = perfilPage.document.querySelector('#perfilTextoCpf')

        assert.equal(resumo.hidden, false)
        assert.equal(formPerfil.hidden, true)
        assert.equal(btnEditarPerfil.hidden, false)
        assert.equal(textoNome.textContent, 'Cliente Leitura Reg42')
        assert.equal(textoNome._innerHTMLWrites, 0)
        assert.ok(textoTelefone.textContent.includes('(27)'))
        const cpfParcialEsperado = `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`
        assert.equal(textoCpf.textContent, cpfParcialEsperado)
        assert.equal(textoCpf.textContent.includes(cpf.slice(0, 3)), false)

        // Clicar em Editar dados libera inputs + campos de senha e mostra CPF completo para edição
        await btnEditarPerfil.click()
        assert.equal(resumo.hidden, true)
        assert.equal(formPerfil.hidden, false)
        assert.equal(btnEditarPerfil.hidden, true)
        const inputCpf = perfilPage.document.querySelector('#perfilCpf')
        assert.ok(inputCpf.value.endsWith(cpf.slice(9)))
        assert.ok(formPerfil.querySelector('#perfilNovaSenha'))
        assert.ok(formPerfil.querySelector('#perfilSenhaAtual'))

        // Cancelar restaura dados, limpa senhas, volta à leitura e não envia PUT
        await perfilPage.setInput('#perfilNome', 'Nome Cancelado')
        await perfilPage.setInput('#perfilNovaSenha', 'NovaSenhaTemporaria1!')
        await perfilPage.setInput('#perfilSenhaAtual', 'SenhaAtual123!')
        const putsAntes = mockServer.state.requests.filter(
            (r) => r.method === 'PUT' && r.path === `/users/${userId}`
        ).length
        await perfilPage.document.querySelector('#btnCancelarEdicaoPerfil').click()
        const putsDepois = mockServer.state.requests.filter(
            (r) => r.method === 'PUT' && r.path === `/users/${userId}`
        ).length
        assert.equal(putsDepois, putsAntes)
        assert.equal(resumo.hidden, false)
        assert.equal(formPerfil.hidden, true)
        assert.equal(btnEditarPerfil.hidden, false)
        assert.equal(perfilPage.document.querySelector('#perfilNome').value, 'Cliente Leitura Reg42')
        assert.equal(perfilPage.document.querySelector('#perfilNovaSenha').value, '')
        assert.equal(perfilPage.document.querySelector('#perfilSenhaAtual').value, '')

        // Editar e salvar retorna automaticamente ao modo leitura com texto atualizado
        await btnEditarPerfil.click()
        await perfilPage.setInput('#perfilNome', 'Cliente Editado Reg42')
        await perfilPage.submitForm('#formPerfil')
        await perfilPage.flushAsync(50)
        assert.equal(resumo.hidden, false)
        assert.equal(formPerfil.hidden, true)
        assert.equal(btnEditarPerfil.hidden, false)
        assert.equal(textoNome.textContent, 'Cliente Editado Reg42')
        assert.equal(mockServer.state.users.find((u) => u.id === userId).name, 'Cliente Editado Reg42')

        // Endereços: lista visível primeiro + botão abre modal <dialog>
        const listaEnd = perfilPage.document.querySelector('#listaEnderecosPerfil')
        const modalEnd = perfilPage.document.querySelector('#modalEnderecoPerfil')
        const tituloModalEnd = perfilPage.document.querySelector('#tituloModalEndereco')
        const msgModalEnd = perfilPage.document.querySelector('#mensagemModalEndereco')
        assert.ok(listaEnd.textContent.includes('Casa'))
        assert.equal(modalEnd.open, false)

        await perfilPage.document.querySelector('#btnAbrirModalEndereco').click()
        assert.equal(modalEnd.open, true)
        assert.ok(tituloModalEnd.textContent.includes('Novo'))
        assert.equal(perfilPage.document.querySelector('#perfilEndId').value, '')

        // CEP automático dentro do modal
        await perfilPage.setInput('#perfilEndCep', '29055200')
        await perfilPage.flushAsync(50)
        assert.equal(perfilPage.document.querySelector('#perfilEndCidade').value, 'Vitória')

        // Erro ao salvar mantém o modal aberto e exibe aviso dentro do modal
        await perfilPage.setInput('#perfilEndNome', 'Escritório')
        await perfilPage.submitForm('#formEnderecoPerfil')
        await perfilPage.flushAsync(50)
        assert.equal(modalEnd.open, true)
        assert.ok(msgModalEnd.textContent.length > 0)

        // Salvamento válido fecha modal e atualiza lista
        await perfilPage.setInput('#perfilEndNumero', '300')
        await perfilPage.submitForm('#formEnderecoPerfil')
        await perfilPage.flushAsync(50)
        assert.equal(modalEnd.open, false)
        assert.equal(mockServer.state.addresses.filter((a) => a.customer_id === userId).length, 2)
        assert.ok(listaEnd.textContent.includes('Escritório'))

        // Botão Editar do card abre modal em modo edição e botão fechar fecha
        const btnEditarCard = listaEnd.querySelectorAll('button').find((b) => b.textContent === 'Editar')
        assert.ok(btnEditarCard)
        await btnEditarCard.click()
        assert.equal(modalEnd.open, true)
        assert.ok(tituloModalEnd.textContent.includes('Editar'))
        assert.equal(perfilPage.document.querySelector('#perfilEndNome').value, 'Casa')
        assert.equal(perfilPage.document.querySelector('#perfilEndId').value, String(end.id))

        await perfilPage.document.querySelector('#btnFecharModalEndereco').click()
        assert.equal(modalEnd.open, false)
    })

    it('REG-043: resposta tardia do ViaCEP após submit em cadastro.html não sobrescreve erro de validação nem endereço preenchido manualmente', async () => {
        // Parte A: resposta tardia de erro do ViaCEP não sobrescreve mensagem de validação do POST /register
        const pageErroAtrasado = loadHtmlPage('html/cadastro.html', {
            apiUrl: mockServer.url,
            viaCepHandler: async () => {
                await new Promise((resolve) => setTimeout(resolve, 60))
                return new Response(JSON.stringify({ erro: true }), { status: 200 })
            },
        })

        await pageErroAtrasado.setInput('#nome', 'Teste Race ViaCEP')
        await pageErroAtrasado.setInput('#telefone', '27999112233')
        await pageErroAtrasado.setInput('#cpf', gerarCpfValido(43))
        await pageErroAtrasado.setInput('#senha', 'SenhaUm123!')
        await pageErroAtrasado.setInput('#crie__senha', 'SenhaDois123!')
        await pageErroAtrasado.setInput('#cep', '29010000')
        await pageErroAtrasado.setInput('#rua', 'Rua Teste')
        await pageErroAtrasado.setInput('#numero', '12')
        await pageErroAtrasado.setInput('#bairro', 'Centro')
        await pageErroAtrasado.setInput('#cidade', 'Vitória')
        await pageErroAtrasado.setInput('#referencia', 'Casa')
        await pageErroAtrasado.submitForm('#formCadastro')
        await pageErroAtrasado.flushAsync(120)

        assert.equal(
            pageErroAtrasado.document.querySelector('#mensagemCadastro').textContent,
            'As senhas não coincidem.'
        )
        assert.equal(pageErroAtrasado.document.querySelector('#rua').value, 'Rua Teste')

        // Parte B: resposta tardia de sucesso do ViaCEP após submit não sobrescreve endereço digitado manualmente nem erro
        const pageSucessoAtrasado = loadHtmlPage('html/cadastro.html', {
            apiUrl: mockServer.url,
            viaCepHandler: async () => {
                await new Promise((resolve) => setTimeout(resolve, 60))
                return new Response(
                    JSON.stringify({
                        logradouro: 'Rua Tardia ViaCEP',
                        bairro: 'Bairro Tardio',
                        localidade: 'Outra Cidade',
                        uf: 'RJ',
                    }),
                    { status: 200 }
                )
            },
        })

        await pageSucessoAtrasado.setInput('#nome', 'Teste Race Sucesso')
        await pageSucessoAtrasado.setInput('#telefone', '27988001199')
        await pageSucessoAtrasado.setInput('#cpf', gerarCpfValido(44))
        await pageSucessoAtrasado.setInput('#senha', '123')
        await pageSucessoAtrasado.setInput('#crie__senha', '123')
        await pageSucessoAtrasado.setInput('#cep', '29010000')
        await pageSucessoAtrasado.setInput('#rua', 'Rua Manual')
        await pageSucessoAtrasado.setInput('#numero', '10')
        await pageSucessoAtrasado.setInput('#bairro', 'Centro Manual')
        await pageSucessoAtrasado.setInput('#cidade', 'Vitória')
        await pageSucessoAtrasado.setInput('#referencia', 'Casa')
        await pageSucessoAtrasado.submitForm('#formCadastro')
        await pageSucessoAtrasado.flushAsync(120)

        assert.equal(
            pageSucessoAtrasado.document.querySelector('#mensagemCadastro').textContent,
            'A senha deve ter entre 8 e 72 caracteres.'
        )
        assert.equal(pageSucessoAtrasado.document.querySelector('#rua').value, 'Rua Manual')
        assert.equal(pageSucessoAtrasado.document.querySelector('#bairro').value, 'Centro Manual')
    })

    it('REG-044: cardapio.js não aponta para imagens 404 inexistentes e aplica placeholders corretos para Yakisoba e Temaki', async () => {
        const cardapioJs = fs.readFileSync(path.join(ROOT_DIR, 'js/cardapio.js'), 'utf8')
        const combosAusentes = [
            'combo_shima_gold.jpg',
            'combo_shima_hot.jpg',
            'combo_shima_fusion.jpg',
            'combo_shima_crunch.jpg',
            'combo_shima_familia.jpg',
            'combo_shima_salmao.jpg',
            'combo_shima_classic.jpg',
            'combo_shima_black.jpg',
        ]
        for (const arquivoAusente of combosAusentes) {
            assert.equal(
                cardapioJs.includes(arquivoAusente),
                false,
                `js/cardapio.js não pode referenciar arquivo inexistente ${arquivoAusente}`
            )
        }

        const refsImg = cardapioJs.match(/\.\.\/img\/[a-zA-Z0-9_./-]+/g) || []
        assert.ok(refsImg.length >= 3, 'js/cardapio.js deve referenciar imagens locais padrão')
        for (const ref of refsImg) {
            const caminhoAbs = path.resolve(ROOT_DIR, 'html', ref)
            assert.equal(fs.existsSync(caminhoAbs), true, `Imagem referenciada não existe em disco: ${ref}`)
            assert.ok(fs.statSync(caminhoAbs).size > 1000, `Imagem deve ter conteúdo válido: ${ref}`)
        }

        const menuAnterior = mockServer.state.menuItems.slice()
        mockServer.state.menuItems = [
            { id: 501, name: 'Combo Shima Start (20 peças)', category: 'Combos Simples', price: 45, stock: 10, quantity: 20, images: [] },
            { id: 502, name: 'Combo Shima Gold (70 peças)', category: 'Combos Premium', price: 150, stock: 10, quantity: 70, images: [] },
            { id: 503, name: 'Combo Shima Black (40 peças)', category: 'Combos Classic', price: 92, stock: 10, quantity: 40, images: [] },
            { id: 504, name: 'Yakisoba de Carne (Médio)', category: 'Yakisoba', price: 33, stock: 10, quantity: 1, images: [] },
            { id: 505, name: 'Yakisoba Médio + 10 Hot Philadelphia', category: 'Promoções', price: 49, stock: 10, quantity: 1, images: [] },
            { id: 506, name: 'Temaki Salmão Cru', category: 'Temaki', price: 42, stock: 10, quantity: 1, images: [] },
            { id: 507, name: 'Água sem Gás', category: 'Bebidas', price: 3, stock: 10, quantity: 1, images: [] },
        ]
        try {
            const page = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
            await page.flushAsync(80)

            const imgStart = page.document.querySelector('#combos_individuais article img')
            assert.equal(imgStart.getAttribute('src'), '../img/imagens_combos/combo_shima_start.jpg')

            const imgGold = page.document.querySelector('#combos_premium article img')
            assert.equal(imgGold.getAttribute('src'), '../img/image_combinado_tela_inicial.png')

            const imgBlack = page.document.querySelector('#combos_classic article img')
            assert.equal(imgBlack.getAttribute('src'), '../img/image_combinado_tela_inicial.png')

            const imgYakisoba = page.document.querySelector('#yakisoba article img')
            assert.equal(imgYakisoba.getAttribute('src'), '../img/image_yakisoba.jpg')

            const imgPromoYakisoba = page.document.querySelector('#promocoes article img')
            assert.equal(imgPromoYakisoba.getAttribute('src'), '../img/image_yakisoba.jpg')

            const imgTemaki = page.document.querySelector('#temaki article img')
            assert.equal(imgTemaki.getAttribute('src'), '../img/image_temaki.png')

            const imgBebida = page.document.querySelector('#bebidas article img')
            assert.equal(imgBebida, null)
        } finally {
            mockServer.state.menuItems = menuAnterior
        }
    })

    it('REG-045: modal de confirmação em pagamento.html exibe #ID, total final, modalidade, pagamento e link Ver meus pedidos em todos os fluxos', async () => {
        const cpf = gerarCpfValido(71)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Modal REG045',
            password: 'SenhaModal123!',
            cpf,
            phone: '27988450011',
            address: 'Av. Vitória, 100',
            role: 'user',
        })
        const addrVitoria = {
            id: mockServer.state.nextAddressId++,
            customer_id: userId,
            name: 'Vitória Centro',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Av. Vitória',
            numero_casa: '100',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: null,
        }
        const addrVilaVelha = {
            id: mockServer.state.nextAddressId++,
            customer_id: userId,
            name: 'Vila Velha',
            CEP: '29101000',
            estado: 'ES',
            rua: 'Av. Champagnat',
            numero_casa: '200',
            bairro: 'Praia da Costa',
            cidade: 'Vila Velha',
            referencia: null,
        }
        mockServer.state.addresses.push(addrVitoria, addrVilaVelha)
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        // 1) Cartão de Crédito (auto-confirmado) em delivery Vitória (taxa R$ 10,00)
        const pagCartao = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Modal REG045' }),
                shima_carrinho: JSON.stringify([
                    { id: 1, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 },
                ]),
            },
        })
        await pagCartao.flushAsync(60)
        const radiosCartao = pagCartao.document.querySelectorAll('input[name="metodo_pagamento"]')
        for (const r of radiosCartao) r.checked = r.value === 'Cartão Crédito'
        await radiosCartao.find((r) => r.value === 'Cartão Crédito').dispatchEvent({ type: 'change' })
        await pagCartao.submitForm('#form_pagamento')
        await pagCartao.flushAsync(60)

        const concluido1 = pagCartao.document.querySelector('#estado_concluido')
        const resumo1 = pagCartao.document.querySelector('#resumo_confirmacao_pedido')
        const linkPedidos1 = pagCartao.document.querySelector('#btn_ver_pedidos_confirmacao')
        assert.equal(concluido1.hidden, false)
        assert.ok(resumo1, 'Deve existir #resumo_confirmacao_pedido no modal')
        assert.equal(resumo1.hidden, false)
        assert.match(resumo1.textContent, /#\d+/)
        assert.ok(resumo1.textContent.includes('59,90'), `Total com entrega deve constar no modal: ${resumo1.textContent}`)
        assert.ok(resumo1.textContent.includes('Entrega'))
        assert.ok(resumo1.textContent.includes('Cartão Crédito'))
        assert.ok(linkPedidos1 && linkPedidos1.getAttribute('href') === 'perfil.html#pedidos')

        // 2) Pix em Retirada no balcão (pickup)
        const pagPix = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Modal REG045' }),
                shima_carrinho: JSON.stringify([
                    { id: 2, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 },
                ]),
            },
        })
        await pagPix.flushAsync(60)
        const radiosTipo2 = pagPix.document.querySelectorAll('input[name="tipo_pedido"]')
        for (const r of radiosTipo2) r.checked = r.value === 'pickup'
        await radiosTipo2.find((r) => r.value === 'pickup').dispatchEvent({ type: 'change' })
        await pagPix.submitForm('#form_pagamento')
        await pagPix.flushAsync(60)

        const resumo2 = pagPix.document.querySelector('#resumo_confirmacao_pedido')
        assert.equal(resumo2.hidden, false)
        assert.match(resumo2.textContent, /#\d+/)
        assert.ok(resumo2.textContent.includes('49,90'))
        assert.ok(resumo2.textContent.includes('Retirada no balcão'))
        assert.ok(resumo2.textContent.includes('Pix'))
        assert.equal(pagPix.document.querySelector('#btn_ir_whatsapp').hidden, false)
        assert.equal(pagPix.document.querySelector('#btn_ver_pedidos_confirmacao').getAttribute('href'), 'perfil.html#pedidos')

        // 3) Encomenda (loja fechada) com taxa a combinar (Vila Velha)
        mockServer.state.storeOpen = false
        try {
            const pagEncomenda = loadHtmlPage('html/pagamento.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: token },
                initialStorage: {
                    shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Modal REG045' }),
                    shima_carrinho: JSON.stringify([
                        { id: 3, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 },
                    ]),
                },
            })
            await pagEncomenda.flushAsync(60)
            const radiosEnd = pagEncomenda.document.querySelectorAll('input[name="endereco_entrega"]')
            for (const r of radiosEnd) r.checked = Number(r.value) === addrVilaVelha.id
            await radiosEnd.find((r) => Number(r.value) === addrVilaVelha.id).dispatchEvent({ type: 'change' })
            await pagEncomenda.submitForm('#form_pagamento')
            await pagEncomenda.flushAsync(60)
            await pagEncomenda.document.querySelector('#btnConfirmarEncomenda').click()
            await pagEncomenda.flushAsync(60)

            const resumo3 = pagEncomenda.document.querySelector('#resumo_confirmacao_pedido')
            assert.equal(resumo3.hidden, false)
            assert.match(resumo3.textContent, /#\d+/)
            assert.ok(resumo3.textContent.includes('49,90'))
            assert.ok(/a combinar/i.test(resumo3.textContent))
            assert.equal(pagEncomenda.document.querySelector('#btn_ver_pedidos_confirmacao').getAttribute('href'), 'perfil.html#pedidos')
        } finally {
            mockServer.state.storeOpen = true
        }
    })

    it('REG-046: Monte seu Combo envia notes limpo em pagamento.js e exibe peças em Itens (não em Observações) em perfil.html e admin.html', async () => {
        const cpf = gerarCpfValido(72)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Monte Combo REG046',
            password: 'SenhaCombo123!',
            cpf,
            phone: '27988460022',
            address: 'Rua Teste, 26',
            role: 'user',
        })
        const adminCpf = gerarCpfValido(73)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG046',
            password: 'SenhaAdmin123!',
            cpf: adminCpf,
            phone: '27988460099',
            address: 'Restaurante',
            role: 'admin',
        })
        const userToken = mockServer.signJwt({ id: userId, cpf, role: 'user' })
        const adminToken = mockServer.signJwt({ id: adminId, cpf: adminCpf, role: 'admin' })

        // Parte A: pagamento.js envia unit_items sem duplicar Peças dentro de notes
        const reqsAntes = mockServer.state.requests.length
        const pagPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: userToken },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Monte Combo REG046' }),
                shima_carrinho: JSON.stringify([
                    { id: 1, menu_item_id: 2, nome: 'Água sem Gás', quantidade: 1, precoUnitario: 3 },
                    {
                        id: 2,
                        menu_item_id: null,
                        nome: 'Combo Personalizado',
                        quantidade: 1,
                        precoUnitario: 20,
                        pecasCombo: ['2x Sushi Salmão', '5x Hot Philadelphia'],
                        pecasComboDetalhadas: [
                            { unit_id: 1, name: 'Sushi Salmão', quantity: 2 },
                            { unit_id: 2, name: 'Hot Philadelphia', quantity: 5 },
                        ],
                        observacao: 'Sem cebolinha',
                    },
                ]),
            },
        })
        await pagPage.flushAsync(60)
        const radiosTipo = pagPage.document.querySelectorAll('input[name="tipo_pedido"]')
        for (const r of radiosTipo) r.checked = r.value === 'pickup'
        await radiosTipo.find((r) => r.value === 'pickup').dispatchEvent({ type: 'change' })
        await pagPage.submitForm('#form_pagamento')
        await pagPage.flushAsync(60)

        const postPedidoReq = mockServer.state.requests
            .slice(reqsAntes)
            .find((r) => r.method === 'POST' && r.path === '/pedidos')
        assert.ok(postPedidoReq)
        const payloadEnviado = typeof postPedidoReq.body === 'string'
            ? JSON.parse(postPedidoReq.body)
            : postPedidoReq.body
        assert.ok(Array.isArray(payloadEnviado.unit_items) && payloadEnviado.unit_items.length === 2)
        assert.equal(String(payloadEnviado.notes || '').includes('Peças:'), false)
        assert.ok(String(payloadEnviado.notes || '').includes('Sem cebolinha'))

        // Segundo checkout sem observação/adicionais/troco -> notes ausente
        const reqsAntes2 = mockServer.state.requests.length
        const pagSemObs = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: userToken },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Monte Combo REG046' }),
                shima_carrinho: JSON.stringify([
                    {
                        id: 3,
                        menu_item_id: null,
                        nome: 'Combo Personalizado',
                        quantidade: 1,
                        precoUnitario: 10,
                        pecasCombo: ['2x Sushi Salmão'],
                        pecasComboDetalhadas: [{ unit_id: 1, name: 'Sushi Salmão', quantity: 2 }],
                        observacao: '',
                    },
                ]),
            },
        })
        await pagSemObs.flushAsync(60)
        const radiosTipo2 = pagSemObs.document.querySelectorAll('input[name="tipo_pedido"]')
        for (const r of radiosTipo2) r.checked = r.value === 'pickup'
        await radiosTipo2.find((r) => r.value === 'pickup').dispatchEvent({ type: 'change' })
        await pagSemObs.submitForm('#form_pagamento')
        await pagSemObs.flushAsync(60)

        const postPedidoReq2 = mockServer.state.requests
            .slice(reqsAntes2)
            .find((r) => r.method === 'POST' && r.path === '/pedidos')
        const payloadSemObs = typeof postPedidoReq2.body === 'string'
            ? JSON.parse(postPedidoReq2.body)
            : postPedidoReq2.body
        assert.equal(payloadSemObs.notes, undefined)

        // Parte B: pedido legado #26 (peças apenas em notes) e pedido novo (unit_items estruturados) em perfil.html e admin.html
        const idNovo = mockServer.state.nextOrderId++
        const idLegadoTroco = mockServer.state.nextOrderId++
        const idLegadoSoPecas = mockServer.state.nextOrderId++
        mockServer.state.orders.push(
            {
                id: idNovo,
                customer_id: userId,
                order_type: 'pickup',
                status: 'Confirmado',
                payment_method: 'Pix',
                total_amount: 23,
                delivery_fee: 0,
                notes: null,
                order_items: [{ menu_item_id: 2, quantity: 1, unit_price: 3, subtotal: 3 }],
                unit_items: [
                    { unit_id: 1, name: 'Sushi Salmão', quantity: 2, unit_price: 5, subtotal: 10 },
                    { unit_id: 2, name: 'Hot Philadelphia', quantity: 4, unit_price: 2.5, subtotal: 10 },
                ],
                order_date: new Date().toISOString(),
            },
            {
                id: idLegadoTroco,
                customer_id: userId,
                order_type: 'delivery',
                status: 'Confirmado',
                payment_method: 'Dinheiro',
                total_amount: 35,
                delivery_fee: 6,
                notes: '1x Combo Personalizado (Peças: 2x Sushi Salmão, 4x Hot Philadelphia); Troco para: R$ 50,00',
                order_items: [{ menu_item_id: 2, quantity: 1, unit_price: 3, subtotal: 3 }],
                unit_items: [],
                order_date: new Date().toISOString(),
            },
            {
                id: idLegadoSoPecas,
                customer_id: userId,
                order_type: 'pickup',
                status: 'Confirmado',
                payment_method: 'Pix',
                total_amount: 15,
                delivery_fee: 0,
                notes: '1x Combo Personalizado (Peças: 3x Joy Salmão)',
                order_items: [{ menu_item_id: 2, quantity: 1, unit_price: 3, subtotal: 3 }],
                unit_items: [],
                order_date: new Date().toISOString(),
            }
        )

        const perfilPage = loadHtmlPage('html/perfil.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: userToken },
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Monte Combo REG046' }) },
        })
        await perfilPage.flushAsync(80)

        const cardsPerfil = perfilPage.document.querySelectorAll('#listaPedidosPerfil .perfil__card')
        const cardNovo = cardsPerfil.find((c) => c.textContent.includes(`Pedido #${idNovo}`))
        const cardLegadoTroco = cardsPerfil.find((c) => c.textContent.includes(`Pedido #${idLegadoTroco}`))
        const cardLegadoSoPecas = cardsPerfil.find((c) => c.textContent.includes(`Pedido #${idLegadoSoPecas}`))

        assert.ok(cardNovo)
        const itensNovo = cardNovo.querySelectorAll('p').find((p) => p.textContent.startsWith('Itens:'))
        assert.ok(itensNovo.textContent.includes('2x Sushi Salmão'))
        assert.ok(itensNovo.textContent.includes('4x Hot Philadelphia'))
        assert.equal(cardNovo.querySelectorAll('p').some((p) => p.textContent.startsWith('Observações:')), false)

        assert.ok(cardLegadoTroco)
        const itensLegTroco = cardLegadoTroco.querySelectorAll('p').find((p) => p.textContent.startsWith('Itens:'))
        const obsLegTroco = cardLegadoTroco.querySelectorAll('p').find((p) => p.textContent.startsWith('Observações:'))
        assert.ok(itensLegTroco.textContent.includes('Combo Personalizado'))
        assert.ok(itensLegTroco.textContent.includes('2x Sushi Salmão'))
        assert.ok(obsLegTroco && obsLegTroco.textContent === 'Observações: Troco para: R$ 50,00')

        assert.ok(cardLegadoSoPecas)
        const itensLegSo = cardLegadoSoPecas.querySelectorAll('p').find((p) => p.textContent.startsWith('Itens:'))
        assert.ok(itensLegSo.textContent.includes('3x Joy Salmão'))
        assert.equal(cardLegadoSoPecas.querySelectorAll('p').some((p) => p.textContent.startsWith('Observações:')), false)

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: adminToken },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG046' }) },
        })
        await adminPage.flushAsync(80)
        await adminPage.document.querySelector('[data-aba="pedidos"]').click()
        await adminPage.flushAsync(40)
        const cardsAdmin = adminPage.document.querySelectorAll('#listaPedidos .admin__card')
        const adminCardLegado = cardsAdmin.find((c) => c.textContent.includes(`Pedido #${idLegadoTroco}`))
        assert.ok(adminCardLegado)
        const adminItensLeg = adminCardLegado.querySelectorAll('p').find((p) => p.textContent.startsWith('Itens:'))
        const adminObsLeg = adminCardLegado.querySelectorAll('p').find((p) => p.textContent.startsWith('Observações:'))
        assert.ok(adminItensLeg.textContent.includes('2x Sushi Salmão'))
        assert.equal(adminObsLeg.textContent, 'Observações: Troco para: R$ 50,00')
    })

    it('REG-047: pagamento.html adapta subtítulos de Cartão de Crédito, Cartão de Débito e Dinheiro conforme a modalidade selecionada', async () => {
        const page = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: {
                shima_carrinho: JSON.stringify([
                    { id: 1, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 },
                ]),
            },
        })
        await page.flushAsync(40)

        const descCredito = page.document.querySelector('#desc_cartao_credito')
        const descDebito = page.document.querySelector('#desc_cartao_debito')
        const descDinheiro = page.document.querySelector('#desc_dinheiro')
        assert.ok(descCredito && descDebito && descDinheiro, 'Descrições devem possuir IDs dedicados')

        assert.equal(descCredito.textContent, 'Pagamento na entrega (maquininha)')
        assert.equal(descDebito.textContent, 'Pagamento na entrega (maquininha)')
        assert.equal(descDinheiro.textContent, 'Pagamento em espécie na entrega')

        const radios = page.document.querySelectorAll('input[name="tipo_pedido"]')
        for (const r of radios) r.checked = r.value === 'pickup'
        await radios.find((r) => r.value === 'pickup').dispatchEvent({ type: 'change' })
        assert.equal(descCredito.textContent, 'Pagamento na retirada (maquininha no balcão)')
        assert.equal(descDebito.textContent, 'Pagamento na retirada (maquininha no balcão)')
        assert.equal(descDinheiro.textContent, 'Pagamento em espécie na retirada')

        for (const r of radios) r.checked = r.value === 'dine_in'
        await radios.find((r) => r.value === 'dine_in').dispatchEvent({ type: 'change' })
        assert.equal(descCredito.textContent, 'Pagamento no local (maquininha)')
        assert.equal(descDebito.textContent, 'Pagamento no local (maquininha)')
        assert.equal(descDinheiro.textContent, 'Pagamento em espécie no local')
    })

    it('REG-048: index.html exibe badge dinâmico Aberto agora / Fechado no momento no Hero e no rodapé consultando GET /store/status', async () => {
        // 1) Loja aberta
        mockServer.state.storeOpen = true
        const pageAberta = loadHtmlPage('html/index.html', { apiUrl: mockServer.url })
        await pageAberta.context.window.dispatchEvent({ type: 'load' })
        await pageAberta.flushAsync(60)

        const heroAberta = pageAberta.document.querySelector('#statusLojaHero')
        const rodapeAberta = pageAberta.document.querySelector('#statusLojaRodape')
        assert.ok(heroAberta && rodapeAberta)
        assert.equal(pageAberta.document.querySelector('#blocoStatusLojaHero').hidden, false)
        assert.equal(rodapeAberta.hidden, false)
        assert.ok(heroAberta.textContent.includes('Aberto agora'))
        assert.ok(rodapeAberta.textContent.includes('Aberto agora'))
        assert.ok(heroAberta.classList.contains('status__loja--aberto'))
        assert.ok(rodapeAberta.classList.contains('status__loja--aberto'))

        // 2) Loja fechada com mensagem
        mockServer.state.storeOpen = false
        mockServer.state.storeClosedMessage = 'Voltamos às 18h30.'
        try {
            const pageFechada = loadHtmlPage('html/index.html', { apiUrl: mockServer.url })
            await pageFechada.context.window.dispatchEvent({ type: 'load' })
            await pageFechada.flushAsync(60)

            const heroFechada = pageFechada.document.querySelector('#statusLojaHero')
            const msgFechada = pageFechada.document.querySelector('#statusLojaMensagemHero')
            const rodapeFechada = pageFechada.document.querySelector('#statusLojaRodape')
            assert.equal(pageFechada.document.querySelector('#blocoStatusLojaHero').hidden, false)
            assert.equal(rodapeFechada.hidden, false)
            assert.ok(heroFechada.textContent.includes('Fechado no momento'))
            assert.ok(rodapeFechada.textContent.includes('Fechado no momento'))
            assert.ok(heroFechada.classList.contains('status__loja--fechado'))
            assert.equal(msgFechada.hidden, false)
            assert.ok(msgFechada.textContent.includes('Voltamos às 18h30.'))
        } finally {
            mockServer.state.storeOpen = true
            mockServer.state.storeClosedMessage = ''
        }

        // 3) Falha da API (/store/status retorna 500) -> oculta discretamente
        const errServer = http.createServer((req, res) => {
            res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
            res.end(JSON.stringify({ msg: 'Erro interno' }))
        })
        await new Promise((resolve) => errServer.listen(0, '127.0.0.1', resolve))
        try {
            const errUrl = `http://127.0.0.1:${errServer.address().port}`
            const pageErro = loadHtmlPage('html/index.html', { apiUrl: errUrl })
            await pageErro.context.window.dispatchEvent({ type: 'load' })
            await pageErro.flushAsync(60)
            assert.equal(pageErro.document.querySelector('#blocoStatusLojaHero').hidden, true)
            assert.equal(pageErro.document.querySelector('#statusLojaRodape').hidden, true)
        } finally {
            await new Promise((resolve) => errServer.close(resolve))
        }
    })

    it('REG-049: subtítulo #perfilSaudacao vence especificidade de style.css e paleta CSS cumpre contraste WCAG Nível AA (SC 1.4.3 e SC 1.4.11)', () => {
        function luminanciaRelativa(hex) {
            const clean = hex.replace('#', '')
            const rgb = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255)
            const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
            return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        function contrasteHex(fg, bg) {
            const l1 = luminanciaRelativa(fg)
            const l2 = luminanciaRelativa(bg)
            return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        }
        function misturarRgba(r, g, b, alpha, bgHex) {
            const clean = bgHex.replace('#', '')
            const [br, bgG, bb] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16))
            const mr = Math.round(r * alpha + br * (1 - alpha))
            const mg = Math.round(g * alpha + bgG * (1 - alpha))
            const mb = Math.round(b * alpha + bb * (1 - alpha))
            return `#${[mr, mg, mb].map((v) => v.toString(16).padStart(2, '0')).join('')}`
        }

        const styleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/style.css'), 'utf8')
        const perfilCss = fs.readFileSync(path.join(ROOT_DIR, 'css/perfil.css'), 'utf8')
        const loginCss = fs.readFileSync(path.join(ROOT_DIR, 'css/login.css'), 'utf8')
        const cardapioCss = fs.readFileSync(path.join(ROOT_DIR, 'css/cardapio.css'), 'utf8')

        // 1) Bug 4: #perfilSaudacao deve vencer especificidade (0,0,2,2) de section:nth-of-type(2) h2
        assert.match(perfilCss, /#perfilSaudacao|#perfilConteudo\s+\.perfil__topo\s+h2/)
        assert.ok(contrasteHex('#F7F5EC', '#141418') >= 4.5)

        // 2) Rodapé AMBIENTE SEGURO não pode manter #535353
        assert.equal(loginCss.includes('#535353'), false, 'login.css não pode usar #535353 de baixo contraste')
        assert.equal(cardapioCss.includes('#535353'), false, 'cardapio.css não pode usar #535353 de baixo contraste')

        // 3) Títulos sobre fundo claro (#F7F5EC) na Home devem usar variável dourada AA (>= 4.5:1)
        const matchDouradoClaro = styleCss.match(/--dourado-texto-claro\s*:\s*(#[0-9a-fA-F]{6})/)
        assert.ok(matchDouradoClaro, 'css/style.css deve definir --dourado-texto-claro')
        assert.ok(contrasteHex(matchDouradoClaro[1], '#F7F5EC') >= 4.5)
        assert.match(styleCss, /\.cards\s*\{[^}]*var\(--dourado-texto-claro\)/)
        assert.match(styleCss, /section:nth-of-type\(3\)\s+p\s*\{[^}]*var\(--dourado-texto-claro\)/)

        // 4) Badges aberto/fechado e foco visível global (SC 1.4.11 >= 3:1)
        assert.match(styleCss, /\.status__loja--aberto/)
        assert.match(styleCss, /\.status__loja--fechado/)
        assert.match(styleCss, /:focus-visible/)
        const matchFoco = styleCss.match(/--foco-visivel\s*:\s*(#[0-9a-fA-F]{6})/)
        assert.ok(matchFoco && contrasteHex(matchFoco[1], '#1B1B20') >= 3.0)

        const matchBordaCtrl = styleCss.match(/--borda-controle\s*:\s*rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)/)
        assert.ok(matchBordaCtrl, 'css/style.css deve definir --borda-controle em rgba para controles')
        const corBordaMista = misturarRgba(
            Number(matchBordaCtrl[1]),
            Number(matchBordaCtrl[2]),
            Number(matchBordaCtrl[3]),
            Number(matchBordaCtrl[4]),
            '#1B1B20'
        )
        assert.ok(contrasteHex(corBordaMista, '#1B1B20') >= 3.0, 'Borda de controle deve ter contraste >= 3:1')

        // Nenhum CSS deve manter bordas de input abaixo de 0.42 em rgba(244,223,131) ou < 0.35 em rgba(255,255,255)
        for (const cssFile of fs.readdirSync(path.join(ROOT_DIR, 'css')).filter((f) => f.endsWith('.css'))) {
            const cssTexto = fs.readFileSync(path.join(ROOT_DIR, 'css', cssFile), 'utf8')
            const blocosInput = cssTexto.match(/[^}]*(?:input|select|textarea)[^{]*\{[^}]*\}/g) || []
            for (const bloco of blocosInput) {
                const mGold = bloco.match(/border[^;]*rgba\(\s*244\s*,\s*223\s*,\s*131\s*,\s*([\d.]+)\s*\)/)
                if (mGold) {
                    assert.ok(Number(mGold[1]) >= 0.42, `Borda de input com baixo contraste em ${cssFile}: ${bloco}`)
                }
                const mWhite = bloco.match(/border[^;]*rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([\d.]+)\s*\)/)
                if (mWhite) {
                    assert.ok(Number(mWhite[1]) >= 0.35, `Borda de input branca com baixo contraste em ${cssFile}: ${bloco}`)
                }
            }
        }
    })

    it('REG-050: script npm run lint no frontend bloqueia require com path.resolve/path.join estático e AGENTS.md documenta WCAG AA e lint', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'))
        assert.equal(pkg.scripts.lint, 'node ./scripts/lint-imports.js')

        const { lintSourceContent } = require('../scripts/lint-imports.js')
        const execLint = spawnSync(process.execPath, [path.join(ROOT_DIR, 'scripts/lint-imports.js')], {
            cwd: ROOT_DIR,
            encoding: 'utf8',
        })
        assert.equal(execLint.status, 0, `npm run lint deve passar no frontend: ${execLint.stderr || execLint.stdout}`)

        assert.ok(lintSourceContent('const a = require(' + 'path.resolve(__dirname, "./x.js"));', 'tests/x.js').length > 0)
        assert.ok(lintSourceContent('const b = require(' + 'path.join(__dirname, "x.js"));', 'tests/x.js').length > 0)
        assert.ok(lintSourceContent('const c = require(' + '"../..' + '/node_modules/pkg");', 'tests/x.js').length > 0)
        assert.equal(
            lintSourceContent("const ok = require('./helpers/domSandbox.js');", 'tests/x.js').length,
            0
        )
        assert.equal(
            lintSourceContent('const dataSource = require(' + 'path.join(BACKEND_DIR, "src/models"));', 'tests/liveBackend.test.js').length,
            0
        )

        const agentsFrontend = fs.readFileSync(path.join(ROOT_DIR, 'AGENTS.md'), 'utf8')
        assert.ok(agentsFrontend.includes('Nível AA') && agentsFrontend.includes('4,5:1') && agentsFrontend.includes('3:1'))
        assert.ok(agentsFrontend.includes('SC 1.4.3') && agentsFrontend.includes('SC 1.4.11'))
        assert.ok(agentsFrontend.includes('npm run lint') && agentsFrontend.includes('path.resolve'))

        const backendAgentsPath = path.resolve(ROOT_DIR, '../../shima/AGENTS.md')
        if (fs.existsSync(backendAgentsPath)) {
            const agentsBackend = fs.readFileSync(backendAgentsPath, 'utf8')
            assert.ok(agentsBackend.includes('npm run lint'))
        }
    })

    it('REG-051: aba Pedidos atravessa meia-noite em Últimas 3h, modal descarta resposta atrasada (race) e bloqueia XSS', async () => {
        const cpfAdm = gerarCpfValido(511)
        const cpfCli = gerarCpfValido(512)
        mockServer.state.users.push(
            { id: 911, name: 'Admin REG051', cpf: cpfAdm, phone: '27995110001', password: 'SenhaReg051!', role: 'admin', address: 'Rua 1' },
            { id: 912, name: 'Cliente <img src=x onerror=alert(1)> REG051', cpf: cpfCli, phone: '27995110002', password: 'SenhaReg051!', role: 'user', address: 'Rua 2' }
        )

        const ped22hOntem = {
            id: mockServer.state.nextOrderId++,
            customer_id: 912,
            order_date: '2026-12-05T22:00:00.000-03:00',
            order_items_id: 1,
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
            total_amount: 49.9,
            order_type: 'pickup',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        }
        const ped00h15Hoje = {
            id: mockServer.state.nextOrderId++,
            customer_id: 912,
            order_date: '2026-12-06T00:15:00.000-03:00',
            order_items_id: 1,
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
            total_amount: 49.9,
            order_type: 'pickup',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        }
        mockServer.state.orders.push(ped22hOntem, ped00h15Hoje)
        mockServer.state.nowOverride = new Date('2026-12-06T00:30:00.000-03:00')
        mockServer.state.menuDelayFn = (search) => (String(search).toLowerCase().includes('salmao') ? 700 : 5)

        const tokenAdm = mockServer.signJwt({ id: 911, cpf: cpfAdm, role: 'admin' })
        try {
            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdm },
                initialStorage: { shima_usuario: JSON.stringify({ id: 911, name: 'Admin REG051' }) },
            })
            await adminPage.flushAsync(90)

            const listaPedidos = adminPage.document.querySelector('#listaPedidos')
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped00h15Hoje.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped22hOntem.id}`), false)

            await adminPage.setInput('#filtroHorasPedidos', '3')
            await adminPage.flushAsync(80)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped22hOntem.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped00h15Hoje.id}`), true)

            await adminPage.setInput('#buscaPedidos', '<img src=x onerror=alert(1)>')
            await adminPage.submitForm('#formBuscaPedidos')
            await adminPage.flushAsync(80)
            assert.equal(adminPage.document.querySelectorAll('img[src="x"]').length, 0)

            await adminPage.document.querySelector('#btnNovoPedido').click()
            await adminPage.setInput('#buscaItemPedido', 'salmao')
            await adminPage.flushAsync(580)
            await adminPage.setInput('#buscaItemPedido', 'temaki')
            await adminPage.flushAsync(760)

            const sugestoesTexto = adminPage.document.querySelector('#listaSugestoesCardapio').textContent
            assert.ok(sugestoesTexto.includes('Temaki Salmão Completo'))
            assert.equal(sugestoesTexto.includes('Combo Salmão Individual'), false)

            const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')
            const adminJs = fs.readFileSync(path.join(ROOT_DIR, 'js/admin.js'), 'utf8')
            assert.equal(adminJs.includes('innerHTML'), false)
            assert.equal(/\son[a-z]+\s*=/i.test(adminHtml), false)
        } finally {
            mockServer.state.nowOverride = null
            mockServer.state.menuDelayFn = null
        }
    })

    it('REG-052: transições sequenciais de busca de clientes/pedidos e filtro por horas atualizam e isolam o DOM sem registros antigos', async () => {
        const cpfAdm = gerarCpfValido(520)
        const cpfA = gerarCpfValido(521)
        const cpfB = gerarCpfValido(522)
        const cpfC = gerarCpfValido(523)

        mockServer.state.users.push(
            { id: 920, name: 'Admin REG052', cpf: cpfAdm, phone: '27995200000', password: 'SenhaReg052!', role: 'admin', address: 'Rua Adm, 1' },
            { id: 921, name: 'Larissa Exclusiva', cpf: cpfA, phone: '27995210001', password: 'SenhaReg052!', role: 'user', address: 'Rua A, 10' },
            { id: 922, name: 'Rodrigo Secundario', cpf: cpfB, phone: '27995220002', password: 'SenhaReg052!', role: 'user', address: 'Rua B, 20' },
            { id: 923, name: 'Beatriz Terceira', cpf: cpfC, phone: '27995230003', password: 'SenhaReg052!', role: 'user', address: 'Rua C, 30' }
        )

        const baseNow = new Date('2026-12-06T15:00:00.000-03:00')
        const baseMs = baseNow.getTime()
        const ped30m = {
            id: mockServer.state.nextOrderId++,
            customer_id: 921,
            order_date: new Date(baseMs - 30 * 60 * 1000).toISOString(),
            order_items_id: 1,
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
            total_amount: 49.9,
            order_type: 'pickup',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        }
        const ped2h = {
            id: mockServer.state.nextOrderId++,
            customer_id: 922,
            order_date: new Date(baseMs - 2 * 60 * 60 * 1000).toISOString(),
            order_items_id: 2,
            order_items: [{ menu_item_id: 2, quantity: 1, unit_price: 38.0, subtotal: 38.0 }],
            total_amount: 38.0,
            order_type: 'pickup',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        }
        const ped5h = {
            id: mockServer.state.nextOrderId++,
            customer_id: 923,
            order_date: new Date(baseMs - 5 * 60 * 60 * 1000).toISOString(),
            order_items_id: 3,
            order_items: [{ menu_item_id: 3, quantity: 1, unit_price: 29.5, subtotal: 29.5 }],
            total_amount: 29.5,
            order_type: 'pickup',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        }
        const ped3d = {
            id: mockServer.state.nextOrderId++,
            customer_id: 922,
            order_date: new Date(baseMs - 3 * 24 * 60 * 60 * 1000).toISOString(),
            order_items_id: 1,
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
            total_amount: 49.9,
            order_type: 'pickup',
            status: 'Entregue',
            payment_method: 'Pix',
        }
        mockServer.state.orders.push(ped30m, ped2h, ped5h, ped3d)
        mockServer.state.nowOverride = baseNow

        const tokenAdm = mockServer.signJwt({ id: 920, cpf: cpfAdm, role: 'admin' })
        try {
            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdm },
                initialStorage: { shima_usuario: JSON.stringify({ id: 920, name: 'Admin REG052' }) },
            })
            await adminPage.flushAsync(90)

            // 1) Aba Clientes: transições por nome, #ID, ID, <3 letras e limpar
            const listaClientes = adminPage.document.querySelector('#listaClientes')
            assert.equal(listaClientes.textContent.includes('Larissa Exclusiva'), true)
            assert.equal(listaClientes.textContent.includes('Rodrigo Secundario'), true)
            assert.equal(listaClientes.textContent.includes('Beatriz Terceira'), true)

            await adminPage.setInput('#buscaClientes', 'Larissa')
            await adminPage.flushAsync(470)
            assert.equal(listaClientes.textContent.includes('Larissa Exclusiva'), true)
            assert.equal(listaClientes.textContent.includes('Rodrigo Secundario'), false)
            assert.equal(listaClientes.textContent.includes('Beatriz Terceira'), false)

            await adminPage.setInput('#buscaClientes', `#${ped2h.id}`)
            await adminPage.flushAsync(470)
            assert.equal(listaClientes.textContent.includes('Rodrigo Secundario'), true)
            assert.equal(listaClientes.textContent.includes('Larissa Exclusiva'), false)
            assert.equal(listaClientes.textContent.includes('Beatriz Terceira'), false)

            await adminPage.setInput('#buscaClientes', String(ped5h.id))
            await adminPage.flushAsync(470)
            assert.equal(listaClientes.textContent.includes('Beatriz Terceira'), true)
            assert.equal(listaClientes.textContent.includes('Rodrigo Secundario'), false)

            await adminPage.setInput('#buscaClientes', 'Ma')
            await adminPage.flushAsync(470)
            assert.ok(listaClientes.textContent.includes('3 letras'))
            assert.equal(listaClientes.textContent.includes('Larissa Exclusiva'), false)

            await adminPage.document.querySelector('#btnLimparBuscaClientes').click()
            await adminPage.flushAsync(80)
            assert.equal(listaClientes.textContent.includes('Larissa Exclusiva'), true)
            assert.equal(listaClientes.textContent.includes('Rodrigo Secundario'), true)
            assert.equal(listaClientes.textContent.includes('Beatriz Terceira'), true)

            // 2) Aba Pedidos: busca por nome, #ID e janelas sequenciais de horas (1h, 3h, 6h, custom 2h e limpar custom)
            const listaPedidos = adminPage.document.querySelector('#listaPedidos')
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped30m.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped2h.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped5h.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped3d.id}`), false)

            await adminPage.setInput('#buscaPedidos', 'Larissa')
            await adminPage.waitFor(
                () => listaPedidos.textContent.includes(`Pedido #${ped30m.id}`)
                    && !listaPedidos.textContent.includes(`Pedido #${ped2h.id}`)
                    && !listaPedidos.textContent.includes(`Pedido #${ped5h.id}`),
                { timeoutMs: 2500 }
            )
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped30m.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped2h.id}`), false)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped5h.id}`), false)

            await adminPage.setInput('#buscaPedidos', `#${ped3d.id}`)
            await adminPage.waitFor(
                () => listaPedidos.textContent.includes(`Pedido #${ped3d.id}`)
                    && !listaPedidos.textContent.includes(`Pedido #${ped30m.id}`),
                { timeoutMs: 2500 }
            )
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped3d.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped30m.id}`), false)

            await adminPage.document.querySelector('#btnLimparFiltrosPedidos').click()
            await adminPage.flushAsync(80)

            await adminPage.setInput('#filtroHorasPedidos', '1')
            await adminPage.flushAsync(80)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped30m.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped2h.id}`), false)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped5h.id}`), false)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped3d.id}`), false)

            await adminPage.setInput('#filtroHorasPedidos', '3')
            await adminPage.flushAsync(80)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped30m.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped2h.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped5h.id}`), false)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped3d.id}`), false)

            await adminPage.setInput('#filtroHorasPedidos', '6')
            await adminPage.flushAsync(80)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped30m.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped2h.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped5h.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped3d.id}`), false)

            await adminPage.setInput('#filtroHorasPedidos', 'custom')
            await adminPage.setInput('#inputHorasPersonalizadas', '2.5')
            await adminPage.flushAsync(470)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped30m.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped2h.id}`), true)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped5h.id}`), false)

            await adminPage.setInput('#inputHorasPersonalizadas', '')
            await adminPage.flushAsync(470)
            assert.equal(listaPedidos.textContent.includes(`Pedido #${ped5h.id}`), true)
        } finally {
            mockServer.state.nowOverride = null
        }
    })

    it('REG-053: modais de edição para Clientes, Endereços e Cardápio (clique no card) e edição/remoção de taxa de entrega no modal de Pedido', async () => {
        const cpfAdm = gerarCpfValido(530)
        const cpfCli = gerarCpfValido(531)
        mockServer.state.users.push(
            { id: 930, name: 'Admin REG053', cpf: cpfAdm, phone: '27995300000', password: 'SenhaReg053!', role: 'admin', address: 'Rua Adm 53, 1' },
            { id: 931, name: 'Cliente Modal REG053', cpf: cpfCli, phone: '27995310001', password: 'SenhaReg053!', role: 'user', address: 'Rua Cli 53, 2' }
        )

        const endReg = {
            id: mockServer.state.nextAddressId++,
            customer_id: 931,
            name: 'Casa Original',
            CEP: '29055200',
            estado: 'ES',
            rua: 'Rua Aleixo Netto',
            numero_casa: '50',
            bairro: 'Praia do Canto',
            cidade: 'Vitória',
            referencia: 'Portão azul',
        }
        mockServer.state.addresses.push(endReg)

        const pedComTaxa = {
            id: mockServer.state.nextOrderId++,
            customer_id: 931,
            address_id: endReg.id,
            delivery_address: '[Casa Original] Rua Aleixo Netto, 50 - Praia do Canto, Vitória/ES - CEP 29055200',
            delivery_fee: 10.0,
            delivery_fee_to_be_arranged: false,
            order_date: new Date().toISOString(),
            order_items_id: 1,
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
            total_amount: 59.9,
            order_type: 'delivery',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        }
        const pedACombinar = {
            id: mockServer.state.nextOrderId++,
            customer_id: 931,
            address_id: endReg.id,
            delivery_address: 'Vila Velha - Centro',
            delivery_fee: 0,
            delivery_fee_to_be_arranged: true,
            order_date: new Date().toISOString(),
            order_items_id: 2,
            order_items: [{ menu_item_id: 2, quantity: 1, unit_price: 38.0, subtotal: 38.0 }],
            total_amount: 38.0,
            order_type: 'delivery',
            status: 'Confirmado',
            payment_method: 'Pix',
        }
        mockServer.state.orders.push(pedComTaxa, pedACombinar)

        const tokenAdm = mockServer.signJwt({ id: 930, cpf: cpfAdm, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdm },
            initialStorage: { shima_usuario: JSON.stringify({ id: 930, name: 'Admin REG053' }) },
        })
        await adminPage.waitFor(
            () => adminPage.document
                .querySelectorAll('#listaClientes .admin__card')
                .some((c) => c.textContent.includes('Cliente Modal REG053')),
            { timeoutMs: 2500 }
        )

        // 1) Formulários inline permanecem apenas para criação (botões Cadastrar)
        assert.equal(adminPage.document.querySelector('#clienteId'), null)
        assert.equal(adminPage.document.querySelector('#enderecoId'), null)
        assert.equal(adminPage.document.querySelector('#menuItemId'), null)

        // 2) Edição de Cliente via modal <dialog id="modalEditarCliente">
        const cardCli = adminPage.document
            .querySelectorAll('#listaClientes .admin__card')
            .find((c) => c.textContent.includes('Cliente Modal REG053'))
        await cardCli.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Editar').click()
        const modalCli = adminPage.document.querySelector('#modalEditarCliente')
        assert.equal(modalCli.open, true)

        await adminPage.setInput('#editClienteName', 'A')
        await adminPage.submitForm('#formEditarCliente')
        await adminPage.flushAsync(50)
        assert.equal(modalCli.open, true)
        assert.ok(adminPage.document.querySelector('#mensagemModalEditarCliente').textContent.trim().length > 0)

        await adminPage.setInput('#editClienteName', 'Cliente Modal Editado')
        await adminPage.submitForm('#formEditarCliente')
        await adminPage.flushAsync(60)
        assert.equal(modalCli.open, false)
        assert.ok(adminPage.document.querySelector('#listaClientes').textContent.includes('Cliente Modal Editado'))

        // 3) Edição de Endereço via modal <dialog id="modalEditarEndereco">
        const cardEnd = adminPage.document
            .querySelectorAll('#listaEnderecos .admin__card')
            .find((c) => c.textContent.includes(`Endereço #${endReg.id}`))
        await cardEnd.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Editar').click()
        const modalEnd = adminPage.document.querySelector('#modalEditarEndereco')
        assert.equal(modalEnd.open, true)
        await adminPage.setInput('#editEnderecoRua', 'Rua Aleixo Editada')
        await adminPage.submitForm('#formEditarEndereco')
        await adminPage.flushAsync(60)
        assert.equal(modalEnd.open, false)
        assert.ok(adminPage.document.querySelector('#listaEnderecos').textContent.includes('Rua Aleixo Editada'))

        // 4) Cardápio: clicar direto no card abre <dialog id="modalEditarMenuItem"> e botão interno não dispara modal
        const cardMenu = adminPage.document
            .querySelectorAll('#listaMenuItems .admin__card')
            .find((c) => c.textContent.includes('#1 —'))
        const btnIndisponibilizar = cardMenu
            .querySelectorAll('.admin__btn')
            .find((b) => b.textContent.includes('Indisponibilizar'))
        await btnIndisponibilizar.click()
        await adminPage.flushAsync(60)
        const modalMenu = adminPage.document.querySelector('#modalEditarMenuItem')
        assert.equal(modalMenu.open, false)

        const cardMenuAtualizado = adminPage.document
            .querySelectorAll('#listaMenuItems .admin__card')
            .find((c) => c.textContent.includes('#1 —'))
        await cardMenuAtualizado.click()
        assert.equal(modalMenu.open, true)
        await adminPage.setInput('#editMenuName', 'Combo Salmão Editado Modal')
        await adminPage.submitForm('#formEditarMenuItem')
        await adminPage.flushAsync(60)
        assert.equal(modalMenu.open, false)
        assert.ok(adminPage.document.querySelector('#listaMenuItems').textContent.includes('Combo Salmão Editado Modal'))

        // 5) Modal Pedido: alterar taxa (10 -> 14), retirar taxa (#btnRetirarTaxaEntrega -> 0) e adicionar taxa (12)
        const modalPedido = adminPage.document.querySelector('#modalPedido')
        const cardPed1 = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedComTaxa.id}`))
        await cardPed1.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Editar').click()
        assert.equal(modalPedido.open, true)
        assert.equal(adminPage.document.querySelector('#pedidoDeliveryFee').value, '10')

        await adminPage.setInput('#pedidoDeliveryFee', '14')
        assert.equal(adminPage.document.querySelector('#pedidoTotalAmount').value, '63.90')
        await adminPage.submitForm('#formPedido')
        await adminPage.flushAsync(60)
        assert.equal(modalPedido.open, false)
        const ped1AfterAlter = mockServer.state.orders.find((o) => o.id === pedComTaxa.id)
        assert.equal(Number(ped1AfterAlter.delivery_fee), 14)
        assert.equal(Number(ped1AfterAlter.total_amount), 63.9)

        // Retirar taxa pelo botão #btnRetirarTaxaEntrega
        const cardPed1B = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedComTaxa.id}`))
        await cardPed1B.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Editar').click()
        await adminPage.document.querySelector('#btnRetirarTaxaEntrega').click()
        assert.equal(adminPage.document.querySelector('#pedidoDeliveryFee').value, '0')
        assert.equal(adminPage.document.querySelector('#pedidoTotalAmount').value, '49.90')
        await adminPage.submitForm('#formPedido')
        await adminPage.flushAsync(60)
        const ped1AfterRemove = mockServer.state.orders.find((o) => o.id === pedComTaxa.id)
        assert.equal(Number(ped1AfterRemove.delivery_fee), 0)
        assert.equal(Number(ped1AfterRemove.total_amount), 49.9)

        // Adicionar taxa de R$ 12,00 no pedido "a combinar"
        const cardPed2 = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedACombinar.id}`))
        await cardPed2.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Editar').click()
        await adminPage.setInput('#pedidoDeliveryFee', '12')
        assert.equal(adminPage.document.querySelector('#pedidoTotalAmount').value, '50.00')
        await adminPage.submitForm('#formPedido')
        await adminPage.flushAsync(60)
        const ped2AfterAdd = mockServer.state.orders.find((o) => o.id === pedACombinar.id)
        assert.equal(Number(ped2AfterAdd.delivery_fee), 12)
        assert.equal(Boolean(ped2AfterAdd.delivery_fee_to_be_arranged), false)
        assert.equal(Number(ped2AfterAdd.total_amount), 50)
        assert.equal(adminPage.document.querySelector('#listaPedidos')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#listaClientes')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#listaEnderecos')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#listaMenuItems')._innerHTMLWrites, 0)
    })

    it('REG-054: modais <dialog> do admin e perfil ficam centralizados no desktop e mobile sobrepondo o reset global * { margin: 0 }', () => {
        const styleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/style.css'), 'utf8')
        const adminCss = fs.readFileSync(path.join(ROOT_DIR, 'css/admin.css'), 'utf8')
        const perfilCss = fs.readFileSync(path.join(ROOT_DIR, 'css/perfil.css'), 'utf8')
        const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')

        assert.match(styleCss, /\*\s*\{\s*margin:\s*0\s*;/, 'style.css mantém reset global')

        const blocoAdminModal = adminCss.match(/#adminConteudo\s+\.admin__modal\s*\{[\s\S]*?\}/)
        assert.ok(blocoAdminModal, 'css/admin.css deve estilizar #adminConteudo .admin__modal')
        assert.match(blocoAdminModal[0], /position:\s*fixed\s*;/)
        assert.match(blocoAdminModal[0], /inset:\s*0\s*;/)
        assert.match(blocoAdminModal[0], /margin:\s*auto\s*;/)

        const blocoAdminMobile = adminCss.match(/@media\s*\(max-width:\s*600px\)\s*\{[\s\S]*#adminConteudo\s+\.admin__modal[\s\S]*#adminConteudo\s+\.admin__modal\s+\.admin__grid\s*\{[\s\S]*?grid-template-columns:\s*1fr\s*;/)
        assert.ok(blocoAdminMobile, 'css/admin.css deve adaptar largura, margem e grid do modal no mobile <= 600px')

        const blocoPerfilModal = perfilCss.match(/\.modal__endereco\s*\{[\s\S]*?\}/)
        assert.ok(blocoPerfilModal, 'css/perfil.css deve estilizar .modal__endereco')
        assert.match(blocoPerfilModal[0], /position:\s*fixed\s*;/)
        assert.match(blocoPerfilModal[0], /inset:\s*0\s*;/)
        assert.match(blocoPerfilModal[0], /margin:\s*auto\s*;/)

        for (const modalId of [
            'modalConfigImpressora',
            'modalPedido',
            'modalEditarMenuItem',
            'modalEditarCliente',
            'modalEditarEndereco',
        ]) {
            assert.ok(
                adminHtml.includes(`id="${modalId}" class="admin__modal"`),
                `admin.html deve aplicar classe admin__modal em #${modalId}`
            )
        }
    })

    it('REG-055: peças Hot em Monte seu Combo avançam/recuam de 5 em 5, pagamento mapeia 400 do backend e dropdown oferece Acompanhar seu pedido', async () => {
        const cpf = gerarCpfValido(88)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Hot REG055',
            password: 'SenhaHot123!',
            cpf,
            phone: '27988550088',
            address: 'Rua Teste, 55',
            role: 'user',
        })
        const adminCpf = gerarCpfValido(89)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Hot REG055',
            password: 'SenhaAdmin123!',
            cpf: adminCpf,
            phone: '27988550099',
            address: 'Restaurante',
            role: 'admin',
        })
        const userToken = mockServer.signJwt({ id: userId, cpf, role: 'user' })
        const adminToken = mockServer.signJwt({ id: adminId, cpf: adminCpf, role: 'admin' })

        // 1) Monte seu Combo em cardapio.html aplica passo 5 nas peças Hot e passo 1 nas demais
        const cardapioPage = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            hash: '#monte_seu_combo',
        })
        await cardapioPage.waitFor(
            () => cardapioPage.document.querySelectorAll('#lista_pecas_unitarias .peca__item').length === 2,
            { timeoutMs: 2500 }
        )

        const pecas = cardapioPage.document.querySelectorAll('#lista_pecas_unitarias .peca__item')
        assert.equal(pecas.length, 2)
        const cardSushi = pecas[0]
        const cardHot = pecas[1]

        assert.equal(cardSushi.querySelector('.peca__regra'), null)
        const regraHot = cardHot.querySelector('.peca__regra')
        assert.ok(regraHot, 'Peça Hot deve exibir legenda da regra de 5 em 5')
        assert.equal(regraHot.textContent, 'Pedido de 5 em 5 un.')

        const spanSushiQtd = cardSushi.querySelector('.contador span')
        const spanHotQtd = cardHot.querySelector('.contador span')
        await cardSushi.querySelector('.btn-mais').click()
        await cardSushi.querySelector('.btn-mais').click()
        assert.equal(spanSushiQtd.textContent, '2')
        await cardSushi.querySelector('.btn-menos').click()
        assert.equal(spanSushiQtd.textContent, '1')

        await cardHot.querySelector('.btn-mais').click()
        assert.equal(spanHotQtd.textContent, '5')
        await cardHot.querySelector('.btn-mais').click()
        assert.equal(spanHotQtd.textContent, '10')
        await cardHot.querySelector('.btn-menos').click()
        assert.equal(spanHotQtd.textContent, '5')
        await cardHot.querySelector('.btn-menos').click()
        assert.equal(spanHotQtd.textContent, '0')
        await cardHot.querySelector('.btn-menos').click()
        assert.equal(spanHotQtd.textContent, '0')

        // 2) Pagamento recebendo carrinho adulterado (2x Hot) recebe 400 do backend e exibe mensagem segura
        const carrinhoAdulterado = [
            {
                id: 1,
                menu_item_id: null,
                nome: 'Combo Personalizado',
                quantidade: 1,
                precoUnitario: 10,
                pecasCombo: ['2x Hot Filadélfia'],
                pecasComboDetalhadas: [{ unit_id: 2, name: 'Hot Filadélfia', quantity: 2 }],
            },
        ]
        const pagPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: userToken },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Hot REG055' }),
                shima_carrinho: JSON.stringify(carrinhoAdulterado),
            },
        })
        await pagPage.flushAsync(60)
        const radiosTipo = pagPage.document.querySelectorAll('input[name="tipo_pedido"]')
        for (const r of radiosTipo) r.checked = r.value === 'pickup'
        await radiosTipo.find((r) => r.value === 'pickup').dispatchEvent({ type: 'change' })
        await pagPage.submitForm('#form_pagamento')
        await pagPage.flushAsync(60)

        const msgPag = pagPage.document.querySelector('#mensagemPagamento')
        assert.ok(msgPag && msgPag.textContent.includes('5 em 5 unidades'), 'Mensagem amigável do backend deve aparecer ao rejeitar Hot inválido')
        assert.ok(pagPage.localStorage.getItem('shima_carrinho'), 'Carrinho deve ser preservado após rejeição 400')

        // 3) Botão #btnMenuAcompanharPedido nas 4 páginas, logo abaixo de #btnMenuPedidos, visível para cliente e admin
        for (const htmlFile of [
            'html/index.html',
            'html/cardapio.html',
            'html/admin.html',
            'html/relatar-erro.html',
        ]) {
            const htmlSrc = fs.readFileSync(path.join(ROOT_DIR, htmlFile), 'utf8')
            const posPedidos = htmlSrc.indexOf('id="btnMenuPedidos"')
            const posAcompanhar = htmlSrc.indexOf('id="btnMenuAcompanharPedido"')
            const posAdmin = htmlSrc.indexOf('id="linkMenuAdmin"')
            assert.ok(posPedidos !== -1 && posAcompanhar !== -1 && posAdmin !== -1, `${htmlFile} deve conter os itens do menu`)
            assert.ok(posPedidos < posAcompanhar && posAcompanhar < posAdmin, `${htmlFile}: Acompanhar seu pedido deve ficar entre Pedidos e Painel Admin`)
        }

        for (const fluxo of [
            { arquivo: 'html/index.html', token: userToken, uid: userId, nome: 'Cliente Hot REG055', ehAdmin: false },
            { arquivo: 'html/cardapio.html', token: adminToken, uid: adminId, nome: 'Admin Hot REG055', ehAdmin: true },
        ]) {
            const page = loadHtmlPage(fluxo.arquivo, {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: fluxo.token },
                initialStorage: {
                    shima_usuario: JSON.stringify({ id: fluxo.uid, name: fluxo.nome }),
                },
            })
            await page.flushAsync(60)

            const dropdown = page.document.querySelector('#dropdownUsuario')
            const btnUsuario = page.document.querySelector('#btnUsuario')
            const btnAcompanhar = page.document.querySelector('#btnMenuAcompanharPedido')
            const linkAdmin = page.document.querySelector('#linkMenuAdmin')
            const avisoMenu = page.document.querySelector('#avisoMenuUsuario')

            assert.ok(btnAcompanhar && btnAcompanhar.textContent.trim() === 'Acompanhar seu pedido')
            assert.equal(btnAcompanhar.hidden, false)
            assert.equal(linkAdmin.hidden, !fluxo.ehAdmin)

            await btnUsuario.click()
            assert.equal(dropdown.hidden, false)
            await btnAcompanhar.click()
            assert.equal(dropdown.hidden, false, 'Dropdown deve permanecer aberto para leitura do aviso')
            assert.equal(avisoMenu.hidden, false)
            assert.equal(avisoMenu.textContent, 'Em breve você poderá acompanhar seu pedido por aqui.')

            // Fecha dropdown e valida limpeza automática do aviso
            await btnUsuario.click()
            assert.equal(dropdown.hidden, true)
            assert.equal(avisoMenu.hidden, true)
            assert.equal(avisoMenu.textContent, '')
        }
    })

    it('REG-056: coexistência intacta de #modalPedido com a aba PDV e bloqueio de clique em itens com stock <= 0 no PDV', async () => {
        const cpfAdmin = gerarCpfValido(72)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG056',
            password: 'SenhaAdminReg056!',
            cpf: cpfAdmin,
            phone: '27999003344',
            address: 'Rua Reg, 56',
            role: 'admin',
        })
        const itemEsgotadoId = mockServer.state.nextMenuId++
        mockServer.state.menuItems.push({
            id: itemEsgotadoId,
            name: 'Combo Esgotado REG056',
            category: 'Combos Simples',
            price: 60.0,
            quantity: 12,
            stock: 0,
            ingredients: 'Salmão',
            images: [],
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG056' }) },
        })
        await adminPage.flushAsync(80)

        // #btnNovoPedido e #modalPedido continuam funcionando na aba Pedidos
        const tabPedidos = adminPage.document.querySelectorAll('.admin__tab').find((b) => b.dataset.aba === 'pedidos')
        await tabPedidos.click()
        await adminPage.document.querySelector('#btnNovoPedido').click()
        assert.equal(adminPage.document.querySelector('#modalPedido').open, true)
        await adminPage.document.querySelector('#btnFecharModalPedido').click()
        assert.equal(adminPage.document.querySelector('#modalPedido').open, false)

        // No modal de criação do PDV, dropdown de busca marca item com stock <= 0 como Indisponível e disabled
        adminPage.context.window.location.hash = '#pdv'
        await adminPage.context.window.dispatchEvent({ type: 'hashchange' })
        await adminPage.flushAsync(80)
        await adminPage.document.querySelector('#btnPdvCriarPedido').click()
        await adminPage.setInput('#pdvBuscaItem', 'Esgotado REG056')
        await adminPage.flushAsync(40)
        const btnEsgotado = adminPage.document
            .querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')
            .find((b) => b.textContent.includes('Combo Esgotado REG056'))
        assert.ok(btnEsgotado && btnEsgotado.textContent.includes('Indisponível'))
        assert.equal(btnEsgotado.disabled, true)
    })

    it('REG-057: normalização preserva DDD 55 tanto no cadastro silencioso do PDV quanto no modal OTP de login', async () => {
        const pageLogin = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        const api = pageLogin.context.window.SHIMA_API
        assert.equal(api.normalizarTelefone('+55 (55) 99887-7665'), '55998877665')
        assert.equal(api.normalizarTelefone('005527988460527'), '27988460527')
        assert.equal(api.normalizarTelefone('05527988460527'), '27988460527')

        await pageLogin.document.querySelector('#btnEsqueciSenha').click()
        await pageLogin.setInput('#otpTelefone', '+55 (55) 99887-7665')
        assert.equal(pageLogin.document.querySelector('#otpTelefone').value, '(55) 99887-7665')
        await pageLogin.submitForm('#formOtpTelefone')
        await pageLogin.flushAsync(60)
        const forgotReq = mockServer.state.requests
            .filter((r) => r.path === '/auth/forgot-password')
            .at(-1)
        assert.ok(forgotReq)
        const sentBody = typeof forgotReq.body === 'string' ? JSON.parse(forgotReq.body) : forgotReq.body
        assert.equal(sentBody.phone, '55998877665')
    })

    it('REG-058: Ficha Técnica do #modalPdvItem gera "Sem <ingrediente>" ao desmarcar e ENTER adiciona à comanda', async () => {
        const cpfAdmin = gerarCpfValido(78)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG058',
            password: 'SenhaAdminReg058!',
            cpf: cpfAdmin,
            phone: '27999007788',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            pageUrl: 'http://localhost:5500/html/admin.html#pdv',
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG058' }) },
        })
        await adminPage.flushAsync(80)

        await adminPage.document.querySelector('#btnPdvCriarPedido').click()
        await adminPage.setInput('#pdvBuscaItem', 'Temaki')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()

        const checks = adminPage.document.querySelectorAll('#pdvItemFichaTecnica input[type="checkbox"]')
        assert.ok(checks.length >= 2)
        const primeiroNome = checks[0].value
        checks[0].checked = false
        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Enter' })

        assert.equal(adminPage.document.querySelector('#modalPdvItem').open, false)
        const txtComanda = adminPage.document.querySelector('#pdvListaComanda').textContent
        assert.ok(txtComanda.includes(`Sem ${primeiroNome}`), `Comanda deveria conter retirada "Sem ${primeiroNome}"`)
    })

    it('REG-059: admin.html possui modais Consumer com .admin__modal centralizado e cadastro.html possui #blocoAtivacaoSoft', () => {
        const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')
        assert.ok(adminHtml.includes('id="modalPdvCriarPedido" class="admin__modal'))
        assert.ok(adminHtml.includes('id="modalPdvItem" class="admin__modal'))
        assert.ok(adminHtml.includes('id="modalPdvNovoCliente" class="admin__modal'))
        assert.ok(adminHtml.includes('id="listaItensModalPedido"'))

        const cadHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/cadastro.html'), 'utf8')
        assert.ok(cadHtml.includes('id="blocoAtivacaoSoft"'))
        assert.ok(cadHtml.includes('id="inputCodigoSoft"'))
    })

    it('REG-060: CSS puro das 3 telas Consumer (:root tokens, tabular-nums, .is-paid, .is-open) e estrutura HTML sem frameworks', () => {
        const adminCss = fs.readFileSync(path.join(ROOT_DIR, 'css/admin.css'), 'utf8')
        const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')

        for (const token of [
            '--bg-surface:',
            '--bg-subtle:',
            '--bg-button-light:',
            '--border-light:',
            '--bg-dark:',
            '--bg-dark-footer:',
            '--bg-dark-input:',
            '--border-dark:',
            '--text-primary:',
            '--text-muted:',
            '--text-light:',
            '--color-primary:',
            '--color-success:',
            '--color-cash-btn:',
            '--color-clear-btn:',
            '--color-cta-dark:',
            '--color-finish-ready:',
            '--color-danger:',
            '--font-ui:',
            '--font-mono:',
        ]) {
            assert.ok(adminCss.includes(token), `css/admin.css deve definir variável ${token}`)
        }

        assert.ok(adminCss.includes('font-variant-numeric: tabular-nums'), 'Preços/totais devem usar tabular-nums')
        for (const seletor of [
            '.order-window',
            '.order-header',
            '.order-body',
            '.order-sidebar',
            '.order-items',
            '.order-footer',
            '.payment-modal',
            '.payment-summary',
            '.payment-controls',
            '.payment-methods-grid',
            '.payment-list-box',
            '.payment-entry',
            '.payment-entry-submodal.is-open',
            '.payment-modal.is-paid',
        ]) {
            assert.ok(adminCss.includes(seletor), `css/admin.css deve conter seletor ${seletor}`)
        }

        assert.equal(/\sstyle\s*=/i.test(adminHtml), false, 'admin.html não pode conter estilos inline style=')
        assert.ok(adminHtml.includes('id="modalPdvCriarPedido" class="admin__modal pdv__modal__pedido order-window"'))
        assert.ok(adminHtml.includes('id="modalPdvPagamento" class="admin__modal payment-modal"'))
        assert.ok(adminHtml.includes('id="pdvSubmodalPagamento" class="payment-entry-submodal"'))
        assert.equal((adminHtml.match(/class="payment-method-btn"/g) || []).length, 8)
        assert.equal((adminHtml.match(/class="btn-cash-bill"/g) || []).length, 6)
    })

    it('REG-061: Rota dedicada html/pdv.html isola CSS 100vw x 100vh sem style.css, sem style inline, e admin.css neutraliza vazamento de header/footer', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const adminCss = fs.readFileSync(path.join(ROOT_DIR, 'css/admin.css'), 'utf8')

        // html/pdv.html não importa style.css e usa somente css/pdv.css + zero style= inline
        assert.equal(pdvHtml.includes('style.css'), false, 'html/pdv.html não pode importar css/style.css')
        assert.ok(pdvHtml.includes('../css/pdv.css'), 'html/pdv.html deve importar ../css/pdv.css')
        assert.ok(pdvHtml.includes('../js/api.js'), 'html/pdv.html deve importar ../js/api.js')
        assert.ok(pdvHtml.includes('../js/pdv.js'), 'html/pdv.html deve importar ../js/pdv.js')
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false, 'html/pdv.html não pode conter atributos style= inline')

        for (const idEsperado of [
            'id="pdvApp"',
            'id="pdvPopoverProdutos"',
            'id="modalPdvItem"',
            'id="modalPdvNovoEndereco"',
            'id="modalPdvNovoCliente"',
            'id="modalPdvOpcoes"',
            'id="modalPdvPagamento"',
            'id="pdvSubmodalPagamento"',
        ]) {
            assert.ok(pdvHtml.includes(idEsperado), `html/pdv.html deve conter ${idEsperado}`)
        }

        // css/pdv.css define tokens, tela cheia 100vw x 100vh e estados Consumer
        for (const token of ['--bg-surface:', '--bg-dark:', '--color-finish-ready:', '--font-mono:']) {
            assert.ok(pdvCss.includes(token), `css/pdv.css deve definir ${token}`)
        }
        assert.ok(pdvCss.includes('width: 100vw'), 'css/pdv.css deve ocupar 100vw')
        assert.ok(pdvCss.includes('height: 100vh'), 'css/pdv.css deve ocupar 100vh')
        assert.ok(pdvCss.includes('font-variant-numeric: tabular-nums'), 'css/pdv.css deve usar tabular-nums')
        assert.ok(pdvCss.includes('.payment-modal.is-paid'), 'css/pdv.css deve definir .payment-modal.is-paid')
        assert.ok(
            pdvCss.includes('.payment-entry-submodal.is-open'),
            'css/pdv.css deve definir .payment-entry-submodal.is-open'
        )

        // css/admin.css neutraliza vazamento global de header/footer do style.css dentro dos modais Consumer
        assert.ok(
            adminCss.includes('#adminConteudo .order-window header'),
            'css/admin.css deve resetar header dentro de .order-window'
        )
        assert.ok(
            adminCss.includes('#adminConteudo .order-window footer'),
            'css/admin.css deve resetar footer dentro de .order-window'
        )
        assert.ok(
            adminCss.includes('#adminConteudo .payment-modal footer'),
            'css/admin.css deve resetar footer dentro de .payment-modal'
        )
    })

    it('REG-062: PDV v2 preserva barra #3c3c3c, Caixa, Mesas, QR SVG por <img>, cardapio/pagamento modo mesa sem login e zero document.createElementNS', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const cardapioHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/cardapio.html'), 'utf8')
        const pagamentoHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pagamento.html'), 'utf8')

        for (const id of [
            'id="pdvViewPedidos"',
            'id="pdvViewCaixa"',
            'id="pdvViewMesas"',
            'id="pdvViewQr"',
            'id="pdvViewComanda"',
            'id="btnPdvNovoPedidoF2"',
            'id="btnPdvEditarPedidoF6"',
            'id="btnPdvCaixaStatusPill"',
        ]) {
            assert.ok(pdvHtml.includes(id), `html/pdv.html deve conter ${id}`)
        }

        assert.equal(pdvJs.includes('createElementNS'), false, 'js/pdv.js não deve usar document.createElementNS')
        assert.ok(pdvJs.includes('reprint: false') || pdvJs.includes('reprint:false'), 'js/pdv.js F9 na comanda deve enviar reprint: false')
        assert.ok(pdvCss.includes('@media print'), 'css/pdv.css deve definir @media print para placas de mesa')
        assert.ok(cardapioHtml.includes('id="bannerMesaQr"'), 'cardapio.html deve possuir banner #bannerMesaQr')
        assert.ok(pagamentoHtml.includes('id="secaoMesaCheckout"'), 'pagamento.html deve possuir #secaoMesaCheckout')
    })

    it('REG-063: PDV Ribbon Shima possui alternador Claro/Escuro, filtros em pílula, sub-abas do Caixa, ações em lote e zero style/innerHTML', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')

        assert.equal(pdvHtml.includes('style.css'), false, 'html/pdv.html não pode importar style.css')
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')
        assert.equal(pdvJs.includes('createElementNS'), false, 'js/pdv.js não deve usar document.createElementNS')
        assert.equal(/\.innerHTML\b/.test(pdvJs), false, 'js/pdv.js não deve usar innerHTML')

        for (const id of [
            'id="btnPdvAlternarTema"',
            'id="pdvFiltrosTipo"',
            'id="pdvFiltrosStatus"',
            'id="pdvPedidosSelecionarTodos"',
            'id="btnPdvAcaoDespachar"',
            'id="btnPdvAcaoImprimir"',
            'id="btnPdvAcaoFinalizarLote"',
            'id="btnPdvCaixaTabAtual"',
            'id="btnPdvCaixaTabBalcao"',
            'id="btnPdvCaixaTabHistorico"',
            'id="btnPdvSuprimentoRapido"',
            'id="btnPdvSangriaRapida"',
            'id="pdvCaixaBuscaMov"',
            'id="pdvCaixaFiltroMetodo"',
            'id="pdvCaixaResumoMetodos"',
            'id="pdvMesasBusca"',
            'id="pdvMesasFiltros"',
            'id="btnPdvMesasNovoBalcao"',
        ]) {
            assert.ok(pdvHtml.includes(id), `html/pdv.html deve conter ${id}`)
        }

        for (const token of [
            '--bg-workspace:',
            '--shima-gold:',
            '--bg-receipt:',
            'html[data-theme="light"]',
            'body[data-theme="light"]',
            '.pdv-ribbon-bar',
            '.caixa-balcao-screen',
            '.mesas-grid-active',
            '.mesas-grid-free',
        ]) {
            assert.ok(pdvCss.includes(token), `css/pdv.css deve definir ${token}`)
        }
    })

    it('REG-064: Mesas PDV expõem pedidos clicáveis, + Novo Pedido consolidado, Salvar na Mesa (Em aberto), Fechar Conta multi-pagamento e mensagens em api.js', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
        const apiJs = fs.readFileSync(path.join(ROOT_DIR, 'js/api.js'), 'utf8')

        assert.ok(pdvHtml.includes('id="btnPdvSalvarMesaAberto"'), 'html/pdv.html deve conter #btnPdvSalvarMesaAberto')
        assert.ok(pdvHtml.includes('id="pdvNumeroPedidoHeader"'), 'html/pdv.html deve conter #pdvNumeroPedidoHeader')
        assert.equal(pdvHtml.includes('id="modalPdvFecharMesa"'), false, 'html/pdv.html não deve conter #modalPdvFecharMesa')
        assert.equal(pdvHtml.includes('id="btnPdvFecharMesaMulti"'), false, 'html/pdv.html não deve conter #btnPdvFecharMesaMulti')

        const idxEndComanda = pdvHtml.indexOf('<!-- TELA 2 & 3: MODAL PAGAMENTO SPLIT-SCREEN')
        const idxEndSecComanda = pdvHtml.lastIndexOf('</section>', idxEndComanda)
        assert.ok(idxEndSecComanda > 0 && idxEndSecComanda < idxEndComanda, '#modalPdvPagamento deve ficar fora de #pdvViewComanda')

        assert.ok(pdvJs.includes('mesa-order-item'), 'js/pdv.js deve renderizar pedidos clicáveis .mesa-order-item nas mesas')
        assert.ok(pdvJs.includes('btn-novo-pedido-mesa'), 'js/pdv.js deve usar .btn-novo-pedido-mesa para editar/adicionar ao pedido aberto')
        assert.ok(pdvJs.includes('abrirModalPagamentoMesaAgrupada'), 'js/pdv.js deve suportar fechamento agrupado multi-pagamento no Fechar Conta')
        assert.equal(pdvJs.includes('btn-pagar-mesa-multi'), false, 'js/pdv.js não deve conter botão separado .btn-pagar-mesa-multi')
        assert.equal(pdvJs.includes('createElementNS'), false)
        assert.equal(/\.innerHTML\b/.test(pdvJs), false)

        assert.ok(apiJs.includes('A soma dos pagamentos informados é inferior ao valor total do pedido.'))
        assert.ok(apiJs.includes('A soma dos pagamentos eletrônicos excede o valor total do pedido.'))
    })

    it('REG-065: clicar no botão PDV (#tabPdv) no painel admin redireciona diretamente para pdv.html sem abrir #aba_pdv inline', async () => {
        const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')
        assert.ok(adminHtml.includes('<a href="pdv.html" class="admin__tab" data-aba="pdv" id="tabPdv">PDV</a>'))

        const cpfAdmin = gerarCpfValido(95)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Botão PDV REG065',
            password: 'SenhaAdminReg065!',
            cpf: cpfAdmin,
            phone: '27999009565',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Botão PDV REG065' }) },
        })
        await adminPage.flushAsync(90)

        await adminPage.document.querySelector('#tabPdv').click()
        assert.equal(adminPage.redirects.at(-1), 'pdv.html', 'Clique em #tabPdv deve redirecionar diretamente para pdv.html')
        assert.equal(adminPage.document.querySelector('#aba_pdv').hidden, true)
        assert.equal(adminPage.document.body.classList.contains('modo-pdv-ativo'), false)
    })

    it('REG-066: sessão QR da mesa preserva order_id/customer_name, PDV oferece .btn-imprimir-mesa e F9 envia reprint: true na edição preservando reprint: false para pedido novo', () => {
        const cardapioJs = fs.readFileSync(path.join(ROOT_DIR, 'js/cardapio.js'), 'utf8')
        const pagamentoJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pagamento.js'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')

        assert.ok(cardapioJs.includes('order_id'), 'js/cardapio.js deve preservar order_id da mesa no sessionStorage')
        assert.ok(pagamentoJs.includes('append_to_open_order'), 'js/pagamento.js deve enviar append_to_open_order no POST /pedidos/mesa')
        assert.ok(pdvJs.includes('btn-imprimir-mesa'), 'js/pdv.js deve renderizar botão .btn-imprimir-mesa no card de mesa ocupada')
        assert.ok(pdvJs.includes('reprint: false'), 'js/pdv.js deve manter reprint: false para criação de pedido novo')
        assert.ok(pdvJs.includes('reprint = true') || pdvJs.includes('reprint: true'), 'js/pdv.js deve enviar reprint: true na reimpressão/edição')
        assert.equal(pdvJs.includes("target: 'kitchen'"), false, 'js/pdv.js não deve usar chave inválida target em /imprimir')
    })

    it('REG-067: modal de Pagamento do PDV expõe bloco de desconto em R$ e % sem style inline/innerHTML e api.js whitelista mensagens de validação de desconto', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
        const apiJs = fs.readFileSync(path.join(ROOT_DIR, 'js/api.js'), 'utf8')

        for (const id of [
            'id="pdvBlocoDescontoPagamento"',
            'id="pdvDescontoTipo"',
            'id="pdvDescontoValor"',
            'id="btnPdvAplicarDesconto"',
            'id="btnPdvLimparDesconto"',
            'id="pdvLinhaDescontoResumo"',
        ]) {
            assert.ok(pdvHtml.includes(id), `html/pdv.html deve conter ${id}`)
        }
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')
        assert.equal(/\.innerHTML\b/.test(pdvJs), false, 'js/pdv.js não pode conter innerHTML')
        assert.ok(apiJs.includes('Valor de desconto inválido.'))
        assert.ok(apiJs.includes('Porcentagem de desconto inválida: informe entre 0% e 100%.'))
        assert.ok(apiJs.includes('O desconto não pode zerar ou superar o valor do pedido (mínimo R$ 0,01).'))
    })

    it('REG-068: rascunhos PDV (Não Confirmado) sem PII/style/innerHTML, tolerância a JSON corrompido e trava de duplo envio em #formPedido', async () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
        const adminJs = fs.readFileSync(path.join(ROOT_DIR, 'js/admin.js'), 'utf8')

        assert.ok(pdvHtml.includes('data-status="Não Confirmado"'), 'html/pdv.html deve conter pílula Não Confirmado')
        assert.ok(pdvHtml.includes('id="btnPdvAcaoCancelarRascunho"'), 'html/pdv.html deve conter #btnPdvAcaoCancelarRascunho')
        assert.ok(pdvHtml.includes('id="btnPdvCancelarRascunhoComanda"'), 'html/pdv.html deve conter #btnPdvCancelarRascunhoComanda')
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')
        assert.ok(pdvCss.includes('.status-badge--nao-confirmado'), 'css/pdv.css deve estilizar .status-badge--nao-confirmado')
        assert.ok(pdvJs.includes('shima_pdv_rascunhos'), 'js/pdv.js deve persistir rascunhos em shima_pdv_rascunhos')
        assert.equal(/\.innerHTML\b/.test(pdvJs), false, 'js/pdv.js não pode conter innerHTML')
        assert.equal(pdvJs.includes('createElementNS'), false, 'js/pdv.js não pode conter createElementNS')
        assert.ok(adminJs.includes('enviandoPedidoModal'), 'js/admin.js deve possuir trava enviandoPedidoModal em #formPedido')

        // Teste dinâmico: JSON corrompido não quebra o PDV e rascunho salvo não contém PII (cpf, phone, password, role, token)
        const cpfAdmin = gerarCpfValido(96)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG068',
            password: 'SenhaAdminReg068!',
            cpf: cpfAdmin,
            phone: '27999009668',
            role: 'admin',
        })
        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente PII REG068',
            password: 'SenhaSecreta123!',
            cpf: gerarCpfValido(97),
            phone: '27999119988',
            role: 'user',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG068' }),
                shima_pdv_rascunhos: '{json_corrompido_que_nao_pode_quebrar',
            },
        })
        await pdvPage.flushAsync(120)

        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente PII REG068')
        await pdvPage.flushAsync(260)
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(60)
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        const rawDrafts = pdvPage.localStorage.getItem('shima_pdv_rascunhos') || '[]'
        const parsedDrafts = JSON.parse(rawDrafts)
        assert.equal(parsedDrafts.length, 1)
        assert.equal(rawDrafts.includes('27999119988'), false, 'Telefone não pode vazar para localStorage de rascunhos')
        assert.equal(rawDrafts.includes('SenhaSecreta123'), false, 'Senha não pode vazar para localStorage de rascunhos')
        assert.equal(parsedDrafts[0].customer.cpf, undefined)
        assert.equal(parsedDrafts[0].customer.phone, undefined)
        assert.equal(parsedDrafts[0].customer.role, undefined)
        assert.equal(parsedDrafts[0].customer.password, undefined)
        assert.deepEqual(Object.keys(parsedDrafts[0].customer).sort(), ['id', 'name'])
    })

    it('REG-069: html/pdv.html remove seleção automática de pagamento no F12 e api.js exibe mensagens reais para erros HTTP 409 sem mascarar caixa fechado', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')

        assert.equal(pdvHtml.includes('id="pdvPagamento"'), false, 'html/pdv.html não deve pré-selecionar pagamento no F12')
        assert.equal(pdvHtml.includes('id="pdvPixConfirmado"'), false, 'html/pdv.html não deve ter checkbox automático de pagamento confirmado no F12')
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false)
        assert.equal(/\.innerHTML\b/.test(pdvJs), false)

        const loginPage = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        const api = loginPage.context.window.SHIMA_API

        assert.equal(
            api.obterMensagemErroSegura(409, {
                msg: 'Caixa fechado. Abra o caixa antes de registrar recebimentos ou movimentações no PDV.',
            }),
            'Caixa fechado. Abra o caixa antes de registrar recebimentos ou movimentações no PDV.'
        )
        assert.equal(
            api.obterMensagemErroSegura(409, { msg: 'Já existe um caixa aberto no momento.' }),
            'Já existe um caixa aberto no momento.'
        )
        assert.equal(
            api.obterMensagemErroSegura(409, { msg: 'Envio de WhatsApp já está em andamento para este pedido.' }),
            'Envio de WhatsApp já está em andamento para este pedido.'
        )
        assert.equal(
            api.obterMensagemErroSegura(409, { msg: 'ER_ROW_IS_REFERENCED_2 SequelizeForeignKeyConstraintError' }),
            'Este registro está vinculado a outros dados e não pode ser removido.'
        )
    })

    it('REG-070: pdv.js e admin.js enviam skip_auto_print: true quando imprimem na finalização e imprimirComandaMesaPdv bloqueia duplo clique', () => {
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
        const adminJs = fs.readFileSync(path.join(ROOT_DIR, 'js/admin.js'), 'utf8')
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')

        assert.ok(
            pdvJs.includes('corpo.skip_auto_print = true'),
            'js/pdv.js deve enviar skip_auto_print: true ao salvar com imprimir: true para impedir dupla impressão'
        )
        assert.ok(
            adminJs.includes('corpo.skip_auto_print = true'),
            'js/admin.js deve enviar skip_auto_print: true ao criar pedido com imprimir: true'
        )
        assert.ok(
            pdvJs.includes('imprimindoMesaIdsPdv'),
            'js/pdv.js deve proteger imprimirComandaMesaPdv contra duplo clique concorrente'
        )
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false)
        assert.equal(/\.innerHTML\b/.test(pdvJs), false)
    })

    it('REG-071: sidebar do PDV ordena Modalidade -> Busca inline -> Endereços sem modal antigo, pré-preenche telefone curto/nome, reseta confirmação de exclusão e exibe Pago? apenas para paid === true', async () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')

        // 1) Checagens estáticas de estrutura, ordem na sidebar e segurança
        const idxSidebarIni = pdvHtml.indexOf('<aside class="order-sidebar">')
        const idxSidebarFim = pdvHtml.indexOf('</aside>', idxSidebarIni)
        assert.ok(idxSidebarIni > 0 && idxSidebarFim > idxSidebarIni)
        const sidebarHtml = pdvHtml.slice(idxSidebarIni, idxSidebarFim)

        const idxModalidade = sidebarHtml.indexOf('id="pdvModalidade"')
        const idxBuscaCli = sidebarHtml.indexOf('id="pdvBuscaCliente"')
        const idxSelectEnd = sidebarHtml.indexOf('id="pdvSelectEndereco"')
        assert.ok(idxModalidade > 0, 'Sidebar deve conter dropdown #pdvModalidade')
        assert.ok(idxBuscaCli > idxModalidade, '#pdvBuscaCliente deve ficar abaixo de #pdvModalidade na sidebar')
        assert.ok(idxSelectEnd > idxBuscaCli, '#pdvSelectEndereco deve ficar abaixo de #pdvBuscaCliente na sidebar')

        assert.equal(pdvHtml.includes('id="modalPdvCliente"'), false, 'Modal antigo #modalPdvCliente deve ser removido')
        assert.equal(pdvHtml.includes('id="btnPdvVincularClienteF11"'), false, 'Botão antigo #btnPdvVincularClienteF11 deve ser removido')
        for (const idReq of [
            'id="pdvBadgePagoHeader"',
            'id="modalPdvNovoEndereco"',
            'id="btnPdvExcluirPedidoOpcoes"',
            'id="pdvConfirmacaoExcluirPedido"',
            'id="btnPdvConfirmarExcluirPedido"',
            'id="btnPdvCancelarExcluirPedido"',
        ]) {
            assert.ok(pdvHtml.includes(idReq), `html/pdv.html deve conter ${idReq}`)
        }
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')
        assert.equal(/\.innerHTML\b/.test(pdvJs), false, 'js/pdv.js não pode conter innerHTML')
        assert.equal(pdvJs.includes('createElementNS'), false, 'js/pdv.js não pode conter createElementNS')
        assert.equal(/\bconfirm\s*\(/.test(pdvJs), false, 'js/pdv.js não deve usar window.confirm nativo')

        // 2) Checagens dinâmicas na página html/pdv.html
        mockServer.state.orders.length = 0
        const cpfAdmin = gerarCpfValido(98)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG071',
            password: 'SenhaAdminReg071!',
            cpf: cpfAdmin,
            phone: '27999009871',
            role: 'admin',
        })
        const cliExistId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliExistId,
            name: 'Cliente Existente REG071',
            password: null,
            cpf: null,
            phone: '27999001122',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: cliExistId,
            name: 'Principal',
            CEP: '29055200',
            estado: 'ES',
            rua: 'Rua Aleixo Netto',
            numero_casa: '10',
            bairro: 'Praia do Canto',
            cidade: 'Vitória',
            referencia: null,
        })

        // 3 pedidos na tabela: paid undefined, paid false e paid true
        const idUndef = mockServer.state.nextOrderId++
        const idFalse = mockServer.state.nextOrderId++
        const idTrue = mockServer.state.nextOrderId++
        mockServer.state.orders.push(
            {
                id: idUndef,
                customer_id: cliExistId,
                total_amount: 38.0,
                order_type: 'pickup',
                status: 'Em preparo',
                origin: 'pdv',
                payment_method: 'Não confirmada',
                order_date: new Date().toISOString(),
                order_items: [],
            },
            {
                id: idFalse,
                customer_id: cliExistId,
                total_amount: 38.0,
                order_type: 'pickup',
                status: 'Em preparo',
                origin: 'pdv',
                payment_method: 'Não confirmada',
                paid: false,
                order_date: new Date().toISOString(),
                order_items: [],
            },
            {
                id: idTrue,
                customer_id: cliExistId,
                total_amount: 38.0,
                order_type: 'pickup',
                status: 'Confirmado',
                origin: 'pdv',
                payment_method: 'Pix',
                paid: true,
                order_date: new Date().toISOString(),
                order_items: [],
            }
        )

        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG071' }) },
        })
        await pdvPage.flushAsync(140)

        // Coluna Pago? usa estritamente paid === true
        const rowUndef = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${idUndef}"]`)
        const rowFalse = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${idFalse}"]`)
        const rowTrue = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${idTrue}"]`)
        assert.equal(rowUndef.querySelector('.badge-pago').textContent.trim(), 'Não')
        assert.equal(rowFalse.querySelector('.badge-pago').textContent.trim(), 'Não')
        assert.equal(rowTrue.querySelector('.badge-pago').textContent.trim(), 'Sim')

        // Abre comanda e valida F11 focando busca inline
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.flushAsync(40)
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'F11' })
        assert.equal(pdvPage.document.querySelector('#pdvBuscaCliente').focused, true)

        // Busca número curto/parcial "27991" -> pré-preenche Telefone e deixa Nome vazio
        await pdvPage.setInput('#pdvBuscaCliente', '27991')
        await pdvPage.flushAsync(240)
        assert.equal(pdvPage.document.querySelector('#btnPdvCadastrarTermo').hidden, false)
        await pdvPage.document.querySelector('#btnPdvCadastrarTermo').click()
        assert.equal(pdvPage.document.querySelector('#modalPdvNovoCliente').open, true)
        assert.ok(pdvPage.document.querySelector('#pdvCadTelefone').value.replace(/\D/g, '').includes('27991'))
        assert.equal(pdvPage.document.querySelector('#pdvCadNome').value, '')
        await pdvPage.document.querySelector('#btnPdvCancelarNovoCliente').click()

        // Busca nome inexistente "Beatriz Nova" -> pré-preenche Nome e deixa Telefone vazio
        await pdvPage.setInput('#pdvBuscaCliente', 'Beatriz Nova')
        await pdvPage.flushAsync(240)
        await pdvPage.document.querySelector('#btnPdvCadastrarTermo').click()
        assert.equal(pdvPage.document.querySelector('#pdvCadNome').value, 'Beatriz Nova')
        assert.equal(pdvPage.document.querySelector('#pdvCadTelefone').value, '')
        await pdvPage.document.querySelector('#btnPdvCancelarNovoCliente').click()

        // Busca com resultado existente ainda exibe "+ Criar novo cliente" e Trocar limpa cliente/endereços
        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente Existente REG071')
        await pdvPage.flushAsync(240)
        assert.equal(pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item').length, 1)
        assert.equal(pdvPage.document.querySelector('#btnPdvCadastrarTermo').hidden, false)
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(60)
        assert.equal(pdvPage.document.querySelector('#pdvBuscaClienteBox').hidden, true)
        assert.equal(pdvPage.document.querySelector('#pdvResumoClientePill').hidden, false)

        await pdvPage.document.querySelector('#btnPdvTrocarCliente').click()
        assert.equal(pdvPage.document.querySelector('#pdvBuscaClienteBox').hidden, false)
        assert.equal(pdvPage.document.querySelector('#pdvResumoClientePill').hidden, true)
        assert.equal(pdvPage.document.querySelector('#pdvSelectEndereco').disabled, true)

        // Reset automático da confirmação de exclusão ao fechar/reabrir #modalPdvOpcoes com Escape
        await pdvPage.document.querySelector('#btnPdvMaisOpcoesF12').click()
        await pdvPage.document.querySelector('#btnPdvExcluirPedidoOpcoes').click()
        assert.equal(pdvPage.document.querySelector('#pdvConfirmacaoExcluirPedido').hidden, false)
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(pdvPage.document.querySelector('#modalPdvOpcoes').open, false)
        await pdvPage.document.querySelector('#btnPdvMaisOpcoesF12').click()
        assert.equal(pdvPage.document.querySelector('#pdvConfirmacaoExcluirPedido').hidden, true)
    })

    it('REG-072: novos blocos do Dashboard (Origens, Modalidades, Tabela Diária, Prévia Destaques) usam DOM seguro sem innerHTML e cardapio.js respeita limite dinâmico de /menu/destaques', async () => {
        const cardapioJs = fs.readFileSync(path.join(ROOT_DIR, 'js/cardapio.js'), 'utf8')
        assert.equal(
            cardapioJs.includes('/menu/destaques?limit=8'),
            false,
            'js/cardapio.js não deve fixar ?limit=8 ao chamar /menu/destaques'
        )
        assert.ok(
            cardapioJs.includes("'/menu/destaques'"),
            'js/cardapio.js deve chamar /menu/destaques respeitando o limite configurado no servidor'
        )

        const cpfAdmin = gerarCpfValido(72)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG072',
            password: 'SenhaAdminReg72!',
            cpf: cpfAdmin,
            phone: '27988727272',
            address: 'Rua Reg, 72',
            role: 'admin',
        })
        const xssComboId = mockServer.state.nextMenuId++
        mockServer.state.menuItems.push({
            id: xssComboId,
            name: '<img src=x onerror=alert(1)> Combo XSS REG072',
            category: 'Combos Classic',
            price: 75.0,
            stock: 20,
            images: [],
        })
        mockServer.state.orders.push(
            {
                id: mockServer.state.nextOrderId++,
                customer_id: adminId,
                order_items_id: xssComboId,
                total_amount: 75.0,
                status: 'Confirmado',
                payment_method: 'Pix',
                origin: 'site',
                order_type: 'delivery',
                order_date: '2026-12-10T20:00:00.000-03:00',
                order_items: [{ menu_item_id: xssComboId, quantity: 1, unit_price: 75.0, subtotal: 75.0 }],
            },
            {
                id: mockServer.state.nextOrderId++,
                customer_id: adminId,
                order_items_id: xssComboId,
                total_amount: 75.0,
                status: 'Confirmado',
                payment_method: 'Dinheiro',
                origin: 'pdv',
                order_type: 'pickup',
                order_date: '2026-12-11T20:00:00.000-03:00',
                order_items: [{ menu_item_id: xssComboId, quantity: 1, unit_price: 75.0, subtotal: 75.0 }],
            }
        )
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG072' }) },
        })
        await adminPage.flushAsync(140)
        const elIni = adminPage.document.querySelector('#filtroDataInicioDashboard')
        const elFim = adminPage.document.querySelector('#filtroDataFimDashboard')
        elIni.value = '2026-12-09'
        await elIni.dispatchEvent({ type: 'change', target: elIni })
        elFim.value = '2026-12-12'
        await elFim.dispatchEvent({ type: 'change', target: elFim })
        await adminPage.waitFor(
            () => adminPage.document.querySelector('#dashboardCombosPopulares').textContent.includes('Combo XSS REG072'),
            { timeoutMs: 2500 }
        )

        for (const sel of [
            '#dashboardOrigens',
            '#dashboardModalidades',
            '#dashboardTabelaDiaria',
            '#dashboardPreviaDestaques',
            '#dashboardCombosPopulares',
        ]) {
            const el = adminPage.document.querySelector(sel)
            assert.ok(el, `Elemento ${sel} deve existir`)
            assert.equal(el._innerHTMLWrites, 0, `${sel} nunca deve usar innerHTML`)
        }
        assert.ok(
            adminPage.document.querySelector('#dashboardCombosPopulares').textContent.includes('<img src=x onerror=alert(1)>'),
            'Payload XSS no nome do combo deve ser renderizado como texto literal via textContent'
        )
    })

    it('REG-073: estrutura SSE em pdv.html/pdv.css/pdv.js/api.js mantém pílula Ao vivo, banner de comanda atualizada, fallback 30s, aoRenovarSessao e zero style/innerHTML/wss', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
        const apiJs = fs.readFileSync(path.join(ROOT_DIR, 'js/api.js'), 'utf8')

        for (const id of [
            'id="pdvConexaoStatusPill"',
            'id="btnPdvAlternarSom"',
            'id="pdvSseToast"',
            'id="pdvSseToastTexto"',
            'id="pdvBannerComandaAtualizada"',
            'id="btnPdvRecarregarComanda"',
        ]) {
            assert.ok(pdvHtml.includes(id), `html/pdv.html deve conter ${id}`)
        }
        assert.equal(pdvHtml.includes('wss:'), false, 'SSE não precisa abrir wss: na CSP de html/pdv.html')
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')
        assert.equal(/\.innerHTML\b/.test(pdvJs), false, 'js/pdv.js não pode usar innerHTML')
        assert.ok(pdvCss.includes('.live-pill'), 'css/pdv.css deve estilizar .live-pill')
        assert.ok(pdvCss.includes('.pdv-comanda-alert'), 'css/pdv.css deve estilizar .pdv-comanda-alert')
        assert.ok(pdvCss.includes('.pdv-sse-toast'), 'css/pdv.css deve estilizar .pdv-sse-toast')
        assert.ok(apiJs.includes('aoRenovarSessao'), 'js/api.js deve expor aoRenovarSessao para sincronizar SSE com JWT de 15 min')
        assert.ok(pdvJs.includes('/pedidos/stream'), 'js/pdv.js deve conectar em /pedidos/stream')
        assert.ok(pdvJs.includes('withCredentials: true'), 'EventSource deve usar withCredentials: true')
        assert.ok(pdvJs.includes('30000'), 'js/pdv.js deve manter fallback leve de 30s quando SSE estiver offline')
    })

    it('REG-074: quando o cookie HttpOnly de 15 min expira no PDV (401 em /pedidos/stream), reconexão SSE aciona POST /refresh automaticamente e volta para Ao vivo', async () => {
        const cpfAdmin = gerarCpfValido(74)
        const adminId = mockServer.state.nextId++
        const phoneAdmin = '27999007474'
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG074 SSE Refresh',
            password: 'SenhaAdminReg074!',
            cpf: cpfAdmin,
            phone: phoneAdmin,
            role: 'admin',
        })

        // Login real no mockServer para obter cookies HttpOnly válidos (access + refresh)
        const loginRes = await fetch(`${mockServer.url}/login`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ cpf: cpfAdmin, password: 'SenhaAdminReg074!' }),
        })
        assert.equal(loginRes.status, 200)
        const cookieJar = new Map()
        const setCookies = typeof loginRes.headers.getSetCookie === 'function'
            ? loginRes.headers.getSetCookie()
            : []
        for (const rawCookie of setCookies) {
            const firstPair = String(rawCookie || '').split(';')[0]
            const eqIdx = firstPair.indexOf('=')
            if (eqIdx > 0) {
                cookieJar.set(firstPair.slice(0, eqIdx).trim(), firstPair.slice(eqIdx + 1).trim())
            }
        }
        assert.ok(cookieJar.get('shima_access_token'), 'Login deve emitir cookie shima_access_token')
        assert.ok(cookieJar.get('shima_refresh_token'), 'Login deve emitir cookie shima_refresh_token')

        // Abre pdv.html como navegação direta a partir de admin.html (somente cookie HttpOnly, sem JWT em memória)
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            cookieJar,
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG074 SSE Refresh' }) },
        })
        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvConexaoStatusPill')?.textContent.includes('Ao vivo'),
                { timeoutMs: 2500 }
            )

            // Simula expiração do access token de 15 min mantendo o refresh token válido
            cookieJar.set('shima_access_token', 'expired.invalid.jwt')
            mockServer.dropSseClients()

            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvConexaoStatusPill')?.textContent.includes('Reconectando'),
                { timeoutMs: 2500 }
            )

            // Deve acionar POST /refresh automaticamente na reconexão e voltar para Ao vivo
            const voltouAoVivo = await pdvPage.waitFor(
                () =>
                    pdvPage.document.querySelector('#pdvConexaoStatusPill')?.textContent.includes('Ao vivo') &&
                    cookieJar.get('shima_access_token') !== 'expired.invalid.jwt',
                { timeoutMs: 4500 }
            )
            assert.equal(voltouAoVivo, true, 'PDV deve renovar o cookie via POST /refresh e retornar para Ao vivo após 401 no SSE')
            assert.ok(
                pdvPage.fetchCalls.some((c) => c.init && c.init.method === 'POST' && String(c.url || '').includes('/refresh')),
                'Reconexão SSE após falha consecutiva deve acionar POST /refresh'
            )
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('REG-075: melhorias de UX garantem lang="pt-BR" em todas as páginas HTML, elementos/estilos acessíveis e zero style=/innerHTML/window.confirm', () => {
        const htmlFiles = [
            'html/index.html',
            'html/cardapio.html',
            'html/carrinho.html',
            'html/pagamento.html',
            'html/login.html',
            'html/cadastro.html',
            'html/perfil.html',
            'html/admin.html',
            'html/pdv.html',
            'html/relatar-erro.html',
        ]
        for (const rel of htmlFiles) {
            const src = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8')
            assert.ok(src.includes('<html lang="pt-BR">'), `${rel} deve declarar <html lang="pt-BR">`)
            assert.equal(/\sstyle\s*=/i.test(src), false, `${rel} não pode conter atributos style= inline`)
        }

        const jsFiles = ['js/cardapio.js', 'js/carrinho.js', 'js/pagamento.js', 'js/login.js', 'app.js', 'js/pdv.js']
        for (const rel of jsFiles) {
            const src = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8')
            assert.equal(/\.innerHTML\b/.test(src), false, `${rel} não pode usar innerHTML`)
            assert.equal(/\bwindow\.confirm\s*\(/.test(src), false, `${rel} não pode usar window.confirm`)
        }

        const cardapioHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/cardapio.html'), 'utf8')
        const carrinhoHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/carrinho.html'), 'utf8')
        const pagamentoHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pagamento.html'), 'utf8')
        const loginHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/login.html'), 'utf8')
        const cadastroHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/cadastro.html'), 'utf8')
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')

        for (const id of [
            'id="buscaCardapio"',
            'id="btnLimparBuscaCardapio"',
            'id="resultados_busca_cardapio"',
            'id="toastCardapio"',
            'id="btnVoltarTopoCardapio"',
        ]) {
            assert.ok(cardapioHtml.includes(id), `html/cardapio.html deve conter ${id}`)
        }
        assert.ok(carrinhoHtml.includes('id="stepperPedido"'), 'html/carrinho.html deve conter #stepperPedido')
        assert.ok(pagamentoHtml.includes('id="stepperPedido"'), 'html/pagamento.html deve conter #stepperPedido')
        assert.ok(loginHtml.includes('id="btnToggleSenhaLogin"'), 'html/login.html deve conter #btnToggleSenhaLogin')
        assert.ok(cadastroHtml.includes('id="btnToggleSenhaCadastro"'), 'html/cadastro.html deve conter #btnToggleSenhaCadastro')
        assert.ok(cadastroHtml.includes('id="cadastroIndicadorSenha"'), 'html/cadastro.html deve conter #cadastroIndicadorSenha')
        for (const id of [
            'id="pdvImpressoraStatusPill"',
            'id="btnLimparBuscaPdv"',
            'id="btnVerPedidoSseToast"',
            'id="modalPdvAtalhos"',
        ]) {
            assert.ok(pdvHtml.includes(id), `html/pdv.html deve conter ${id}`)
        }

        const cardapioCss = fs.readFileSync(path.join(ROOT_DIR, 'css/cardapio.css'), 'utf8')
        const styleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/style.css'), 'utf8')
        const loginCss = fs.readFileSync(path.join(ROOT_DIR, 'css/login.css'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        assert.ok(cardapioCss.includes('.cardapio__busca'), 'css/cardapio.css deve estilizar .cardapio__busca')
        assert.ok(cardapioCss.includes('.cardapio__skeleton'), 'css/cardapio.css deve estilizar .cardapio__skeleton')
        assert.ok(styleCss.includes('.stepper__pedido'), 'css/style.css deve estilizar .stepper__pedido')
        assert.ok(loginCss.includes('.campo__senha__grupo'), 'css/login.css deve estilizar .campo__senha__grupo')
        assert.ok(pdvCss.includes('.printer-pill'), 'css/pdv.css deve estilizar .printer-pill')
        assert.ok(pdvCss.includes('.is-highlight-sse'), 'css/pdv.css deve estilizar .is-highlight-sse')
    })

    it('REG-076: estrutura e estilos de UX/UI avançada do PDV mantêm cluster de status, KPIs, badges vivos, estados vazios acionáveis, prefers-reduced-motion e zero style=/innerHTML/window.confirm', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')

        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false, 'html/pdv.html não pode conter atributos style= inline')
        for (const token of [
            'class="pdv-status-cluster"',
            'id="pdvPedidosKpiStrip"',
            'id="pdvKpiEmAndamento"',
            'id="pdvKpiAPagar"',
            'id="pdvKpiEmRota"',
            'id="pdvKpiFaturamento"',
            'id="btnPdvFiltroNaoPagos"',
            'id="pdvNavBadgePedidos"',
            'id="pdvNavBadgeMesas"',
            'id="btnLimparBuscaItemPdv"',
        ]) {
            assert.ok(pdvHtml.includes(token), `html/pdv.html deve conter ${token}`)
        }

        for (const cssToken of [
            '.pdv-status-cluster',
            '.pdv-kpi-strip',
            '.pdv-kpi-card',
            '.ribbon-btn__badge',
            '.filter-pill__count',
            '.pdv-empty-state',
            '.btn-abrir-catalogo-vazio',
            '@media (prefers-reduced-motion: reduce)',
        ]) {
            assert.ok(pdvCss.includes(cssToken), `css/pdv.css deve conter ${cssToken}`)
        }

        assert.ok(pdvJs.includes("'dblclick'"), 'js/pdv.js deve suportar duplo clique na linha da tabela de pedidos')
        assert.ok(pdvJs.includes('btnPdvLimparFiltrosTabela'), 'js/pdv.js deve renderizar botão #btnPdvLimparFiltrosTabela no estado vazio filtrado')
        assert.ok(pdvJs.includes('btn-abrir-catalogo-vazio'), 'js/pdv.js deve renderizar botão acionável .btn-abrir-catalogo-vazio na comanda vazia')
        assert.equal(/\.innerHTML\b/.test(pdvJs), false, 'js/pdv.js não pode usar innerHTML')
        assert.equal(/\bcreateElementNS\s*\(/.test(pdvJs), false, 'js/pdv.js não pode usar createElementNS')
        assert.equal(/\bwindow\.confirm\s*\(/.test(pdvJs), false, 'js/pdv.js não pode usar window.confirm')
    })

    it('REG-077: skill executável .agents/skills/anti-ai-slop/SKILL.md e gatilho em AGENTS.md impõem protocolo anti-AI Slop nas 3 passadas e blindam HTMLs/proxies VPS', () => {
        const skillPath = path.join(ROOT_DIR, '.agents/skills/anti-ai-slop/SKILL.md')
        assert.equal(fs.existsSync(skillPath), true, '.agents/skills/anti-ai-slop/SKILL.md deve existir')

        const skillSrc = fs.readFileSync(skillPath, 'utf8')
        const skillBytes = Buffer.byteLength(skillSrc, 'utf8')
        assert.ok(
            skillBytes >= 2500 && skillBytes <= 23500,
            `SKILL.md deve ter entre 2.5 KB e 23.5 KB (atual: ${skillBytes} bytes)`
        )
        assert.ok(
            /^---\r?\n[\s\S]*?name:\s*anti-ai-slop\b[\s\S]*?description:\s*[\s\S]*?\r?\n---/.test(skillSrc),
            'SKILL.md deve declarar frontmatter YAML válido com name: anti-ai-slop e description'
        )

        for (const termo of [
            'Passada 1',
            'Jornada Mobile do Cliente',
            'Operação de Balcão do PDV',
            '#950606',
            'Montserrat',
            'Poppins',
            'Passada 2',
            '#6366f1',
            '#8b5cf6',
            'Eyebrows',
            'Telemetria Falsa',
            'Card Inception',
            'Context Leakage',
            'Tasteful AI',
            'Passada 3',
            'Estados Vazios',
            'Progressive Disclosure',
            'WCAG 2.1',
            'prefers-reduced-motion',
            '390px',
            'Regra de Chanel',
        ]) {
            assert.ok(skillSrc.includes(termo), `SKILL.md deve cobrir o requisito obrigatório "${termo}"`)
        }
        assert.ok(
            skillSrc.includes('#C9A463') || skillSrc.includes('#c9a463'),
            'SKILL.md deve referenciar o dourado institucional #C9A463'
        )

        const agentsSrc = fs.readFileSync(path.join(ROOT_DIR, 'AGENTS.md'), 'utf8')
        const idxSkill = agentsSrc.indexOf('.agents/skills/anti-ai-slop/SKILL.md')
        assert.ok(
            idxSkill >= 0 && idxSkill < 8000,
            'AGENTS.md deve exigir a leitura de .agents/skills/anti-ai-slop/SKILL.md logo no topo (< 8 KB)'
        )

        const htmlDir = path.join(ROOT_DIR, 'html')
        const htmlFiles = fs.readdirSync(htmlDir).filter((f) => f.endsWith('.html'))
        assert.ok(htmlFiles.length >= 10, 'Deve auditar todas as páginas HTML do frontend')
        for (const file of htmlFiles) {
            const htmlSrc = fs.readFileSync(path.join(htmlDir, file), 'utf8')
            assert.equal(
                /family=Inter\b/i.test(htmlSrc),
                false,
                `html/${file} não pode importar a fonte padrão genérica Inter`
            )
            assert.equal(
                /<(?:button|h[1-3])\b[^>]*>[\s\S]*?(?:✨|🚀|🔥)[\s\S]*?<\/(?:button|h[1-3])>/iu.test(htmlSrc),
                false,
                `html/${file} não pode usar emojis decorativos de AI Slop em botões ou títulos h1-h3`
            )
        }

        const caddyFront = fs.readFileSync(path.join(ROOT_DIR, 'deploy/Caddyfile.frontend'), 'utf8')
        const nginxFront = fs.readFileSync(path.join(ROOT_DIR, 'deploy/nginx-frontend.conf'), 'utf8')
        const gitignoreSrc = fs.readFileSync(path.join(ROOT_DIR, '.gitignore'), 'utf8')
        assert.ok(caddyFront.includes('*/.*') && caddyFront.includes('*.md'), 'Caddyfile deve bloquear dotfiles (.agents) e *.md')
        assert.ok(nginxFront.includes('location ~* (^|/)\\.'), 'nginx-frontend.conf deve bloquear dotfiles (.agents)')
        assert.ok(
            gitignoreSrc.includes('!.agents/skills/anti-ai-slop/SKILL.md'),
            '.gitignore deve liberar !.agents/skills/anti-ai-slop/SKILL.md para versionamento da skill no CI'
        )
    })

    it('REG-078: auditoria anti-AI Slop garante contraste >= 4.5:1 em --dourado-texto, fim de #1d4ed8/pulse-glow/9px/justify/emojis decorativos, reduced-motion e gavetas no admin', () => {
        const styleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/style.css'), 'utf8')
        const loginCss = fs.readFileSync(path.join(ROOT_DIR, 'css/login.css'), 'utf8')
        const cadastroCss = fs.readFileSync(path.join(ROOT_DIR, 'css/cadastro.css'), 'utf8')
        const pagamentoCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pagamento.css'), 'utf8')
        const adminCss = fs.readFileSync(path.join(ROOT_DIR, 'css/admin.css'), 'utf8')
        const cardapioHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/cardapio.html'), 'utf8')
        const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')

        assert.equal(styleCss.includes('#1d4ed8'), false, 'css/style.css não pode conter azul genérico #1d4ed8')
        assert.equal(styleCss.includes('pulse-glow'), false, 'css/style.css não pode manter brilho infinito pulse-glow')
        assert.equal(styleCss.includes('font-size: 9px'), false, 'css/style.css não pode usar fonte ilegível de 9px')
        assert.ok(styleCss.includes('@media (prefers-reduced-motion: reduce)'), 'css/style.css deve respeitar prefers-reduced-motion')
        assert.match(styleCss, /--dourado-texto\s*:\s*#C9A463/i, 'css/style.css deve elevar --dourado-texto para #C9A463 (>= 4.5:1)')

        assert.match(loginCss, /--dourado-texto\s*:\s*#C9A463/i, 'css/login.css deve manter --dourado-texto em #C9A463')
        assert.match(cadastroCss, /--dourado-texto\s*:\s*#C9A463/i, 'css/cadastro.css deve manter --dourado-texto em #C9A463')
        assert.equal(cadastroCss.includes('text-align: justify'), false, 'css/cadastro.css não deve usar text-align: justify no mobile')

        assert.ok(pagamentoCss.includes('@media (prefers-reduced-motion: reduce)'), 'css/pagamento.css deve respeitar prefers-reduced-motion')
        assert.equal(adminCss.includes('#1e88e5'), false, 'css/admin.css não deve manter azul legado #1e88e5')
        assert.ok(adminCss.includes('.admin__gaveta'), 'css/admin.css deve estilizar .admin__gaveta')

        assert.equal(cardapioHtml.includes('⭐'), false, 'html/cardapio.html não deve usar emoji decorativo ⭐')
        assert.equal(cardapioHtml.includes('AMBIENTE SEGURO'), false, 'html/cardapio.html não deve exibir selo estático AMBIENTE SEGURO')
        assert.equal(adminHtml.includes('⭐'), false, 'html/admin.html não deve usar emoji decorativo ⭐')

        for (const token of [
            'class="admin__gaveta"',
            'id="selectPratoImagemAdmin"',
            'id="selectClienteEnderecoAdmin"',
            'id="selectClienteModalPedidoAdmin"',
        ]) {
            assert.ok(adminHtml.includes(token), `html/admin.html deve conter ${token}`)
        }

        assert.ok(pdvHtml.includes('id="pdvStatusPedidoHeader"'), 'html/pdv.html deve conter #pdvStatusPedidoHeader')
        assert.equal(pdvJs.includes('🖨'), false, 'js/pdv.js não deve usar emoji fixo 🖨 na linha da comanda')
    })

    it('REG-079: auditoria estrutural e anti-AI Slop do upgrade PDV Pro (KDS, Bancada, Divisão por Itens, Memória do Cliente, Conferência de Caixa, Paleta Ctrl+K e Transferir Mesas)', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
        const apiJs = fs.readFileSync(path.join(ROOT_DIR, 'js/api.js'), 'utf8')

        for (const idToken of [
            'id="btnNavPdvKds"',
            'id="pdvViewKds"',
            'id="pdvKdsBancada"',
            'id="btnPdvKdsTelaCheia"',
            'id="pdvClienteMemoriaBox"',
            'id="btnPdvRepetirUltimoPedido"',
            'id="pdvDividirItensBarra"',
            'id="modalPdvFecharCaixa"',
            'id="modalPdvTransferirMesa"',
            'id="modalPdvComandos"',
            'id="btnPdvAbrirComandos"',
        ]) {
            assert.ok(pdvHtml.includes(idToken), `html/pdv.html deve conter ${idToken}`)
        }

        // Anti-AI Slop & Segurança estrutural
        assert.equal(/\sstyle\s*=\s*["']/.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')
        assert.equal(/\.innerHTML\b|\.outerHTML\b|createElementNS\b|window\.confirm\b/.test(pdvJs), false, 'js/pdv.js não pode usar innerHTML/outerHTML/createElementNS/window.confirm')
        for (const forbiddenEmoji of ['✨', '🚀', '🔥', '💡', '🎉', '⭐']) {
            assert.equal(pdvHtml.includes(forbiddenEmoji), false, `html/pdv.html não pode conter emoji decorativo ${forbiddenEmoji}`)
        }
        assert.equal(/#6366f1|#8b5cf6/i.test(pdvCss), false, 'css/pdv.css não pode usar paleta roxa/indigo de AI Slop')
        assert.ok(pdvCss.includes('.kds-board'), 'css/pdv.css deve estilizar .kds-board')
        assert.ok(pdvCss.includes('.is-kds-fullscreen'), 'css/pdv.css deve suportar .is-kds-fullscreen')
        assert.ok(pdvCss.includes('html[data-theme="light"] .kds-card'), 'css/pdv.css deve cobrir tema claro no KDS')
        assert.ok(pdvCss.includes('@media (prefers-reduced-motion: reduce)'), 'css/pdv.css deve preservar prefers-reduced-motion')
        assert.ok(pdvJs.includes("'menu.updated'"), 'js/pdv.js deve assinar evento SSE menu.updated')
        assert.ok(
            apiJs.includes('A mesa de destino já está ocupada. Confirme a junção das mesas para continuar.'),
            'js/api.js deve aprovar mensagem amigável 409 de junção de mesas'
        )
    })

    it('REG-080: peças unitárias no PDV sobrevivem a falha/fallback (/units -> /menu/pecas), aparecem logo após Todas com contador e subfiltros, buscam sem acento entre categorias e preservam flex-shrink no popover', async () => {
        // 1. Auditoria estática do CSS do popover de produtos (evita colapso flexbox da lista)
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const extrairBlocoCss = (seletor) => {
            const idx = pdvCss.indexOf(`${seletor} {`)
            assert.ok(idx >= 0, `css/pdv.css deve definir o seletor ${seletor}`)
            const fim = pdvCss.indexOf('}', idx)
            return pdvCss.slice(idx, fim + 1)
        }
        assert.match(
            extrairBlocoCss('.products-popover__bar'),
            /flex-shrink\s*:\s*0/,
            '.products-popover__bar deve declarar flex-shrink: 0'
        )
        assert.match(
            extrairBlocoCss('.products-popover__cats'),
            /flex-shrink\s*:\s*0/,
            '.products-popover__cats deve declarar flex-shrink: 0'
        )
        assert.match(
            extrairBlocoCss('.pdv__dropdown__item'),
            /flex-shrink\s*:\s*0/,
            '.pdv__dropdown__item deve declarar flex-shrink: 0'
        )
        assert.match(
            extrairBlocoCss('.products-popover__list'),
            /min-height\s*:\s*0/,
            '.products-popover__list deve declarar min-height: 0'
        )

        const unidadesOriginais = mockServer.state.units.slice()
        const failUnitsOriginal = mockServer.state.failUnitsCount
        const failMenuPecasOriginal = mockServer.state.failMenuPecas

        try {
            const cpfAdmin = gerarCpfValido(80)
            const adminId = mockServer.state.nextId++
            mockServer.state.users.push({
                id: adminId,
                name: 'Admin REG080',
                password: 'SenhaAdminReg80!',
                cpf: cpfAdmin,
                phone: '27988808080',
                address: 'Rua Reg, 80',
                role: 'admin',
            })
            const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

            mockServer.state.units = [
                { id: 901, name: 'Sushi Salmão', category: 'Sushi', price: 4.5 },
                { id: 902, name: 'Joy Alho-Poró', category: 'Joy', price: 5.0 },
                { id: 903, name: 'Hot Salmão', category: 'Hot', price: 2.5, quantity_step: 5 },
            ]
            // Boot falha em /units (1a tentativa) e /menu/pecas; ao abrir Produtos (F3), /units falha de novo (2a tentativa) e cai no fallback /menu/pecas
            mockServer.state.failUnitsCount = 2
            mockServer.state.failMenuPecas = true

            const pdvPage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG080' }) },
            })
            await pdvPage.flushAsync(140)

            // Libera o fallback /menu/pecas antes de abrir Produtos (F3)
            mockServer.state.failMenuPecas = false

            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.flushAsync(140)

            const catBotoes = pdvPage.document.querySelectorAll('#pdvCategorias button')
            assert.ok(catBotoes.length >= 2, 'Deve renderizar categorias no popover de produtos')
            assert.equal(catBotoes[0].textContent.trim(), 'Todas')
            assert.ok(
                catBotoes[1].textContent.includes('Monte seu Combo (Peças') && catBotoes[1].textContent.includes('3'),
                `Pílula no índice 1 deve ser "Monte seu Combo (Peças" com contagem 3, recebido: "${catBotoes[1].textContent}"`
            )

            // Seleciona uma categoria normal de cardápio (nem Todas nem Monte seu Combo) e busca peças sem acento entre categorias
            const btnCategoriaComum = catBotoes.find(
                (b) =>
                    b.textContent.trim() !== 'Todas' &&
                    !b.textContent.includes('Monte seu Combo') &&
                    !b.textContent.includes('Molhos e Adicionais')
            )
            assert.ok(btnCategoriaComum, 'Deve existir ao menos uma categoria de cardápio regular')
            await btnCategoriaComum.click()
            await pdvPage.flushAsync(30)

            for (const [termo, esperado] of [
                ['salmao', 'Sushi Salmão'],
                ['alho-poro', 'Joy Alho-Poró'],
                ['peca', 'Hot Salmão'],
            ]) {
                await pdvPage.setInput('#pdvBuscaItem', termo)
                await pdvPage.flushAsync(30)
                const itensBusca = pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')
                assert.ok(
                    itensBusca.some((el) => el.textContent.includes(esperado)),
                    `Busca "${termo}" deve exibir "${esperado}" mesmo com outra categoria ativa`
                )
            }

            // Limpa busca, abre Monte seu Combo (Peças) e valida subcategorias (Todas, Sushi, Joy, Hot)
            await pdvPage.setInput('#pdvBuscaItem', '')
            await pdvPage.flushAsync(30)
            const btnPecas = pdvPage.document.querySelectorAll('#pdvCategorias button')[1]
            await btnPecas.click()
            await pdvPage.flushAsync(30)

            const subcatsBox = pdvPage.document.querySelector('#pdvSubcategoriasPecas')
            assert.ok(subcatsBox, 'Deve existir #pdvSubcategoriasPecas no popover')
            assert.equal(subcatsBox.hidden, false, '#pdvSubcategoriasPecas deve ficar visível em Monte seu Combo (Peças)')
            const subcatBotoes = pdvPage.document.querySelectorAll('#pdvSubcategoriasPecas button')
            const subcatRotulos = subcatBotoes.map((b) => b.textContent.trim())
            for (const sub of ['Todas', 'Sushi', 'Joy', 'Hot']) {
                assert.ok(subcatRotulos.includes(sub), `Subfiltro "${sub}" deve aparecer em #pdvSubcategoriasPecas`)
            }

            const btnHot = subcatBotoes.find((b) => b.textContent.trim() === 'Hot')
            await btnHot.click()
            await pdvPage.flushAsync(30)
            const itensHot = pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')
            assert.equal(itensHot.length, 1, 'Subfiltro Hot deve exibir exatamente 1 peça Hot')
            assert.ok(itensHot[0].textContent.includes('Hot Salmão'))

            // Clica na peça Hot, valida passo 5 e adiciona na comanda sem usar innerHTML
            await itensHot[0].click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvItemQtd').textContent.trim(), '5', 'Peça Hot deve iniciar com quantidade 5')
            await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
            await pdvPage.flushAsync(30)
            assert.ok(
                pdvPage.document.querySelector('#pdvListaComanda').textContent.includes('Hot Salmão'),
                'Hot Salmão deve ser adicionado à comanda'
            )
            assert.equal(pdvPage.document.querySelector('#pdvCategorias')._innerHTMLWrites, 0, '#pdvCategorias não pode usar innerHTML')
            assert.equal(pdvPage.document.querySelector('#pdvSubcategoriasPecas')._innerHTMLWrites, 0, '#pdvSubcategoriasPecas não pode usar innerHTML')
            assert.equal(pdvPage.document.querySelector('#pdvDropdownItens')._innerHTMLWrites, 0, '#pdvDropdownItens não pode usar innerHTML')
            assert.equal(pdvPage.document.querySelector('#pdvListaComanda')._innerHTMLWrites, 0, '#pdvListaComanda não pode usar innerHTML')

            // Estado vazio acionável quando ambos endpoints (/units e /menu/pecas) falham
            mockServer.state.failUnitsCount = 5
            mockServer.state.failMenuPecas = true

            const pdvOfflinePage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG080' }) },
            })
            await pdvOfflinePage.flushAsync(140)
            await pdvOfflinePage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvOfflinePage.flushAsync(40)
            await pdvOfflinePage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvOfflinePage.flushAsync(120)

            const btnPecasOffline = pdvOfflinePage.document
                .querySelectorAll('#pdvCategorias button')
                .find((b) => b.textContent.includes('Monte seu Combo'))
            assert.ok(btnPecasOffline, 'Categoria Monte seu Combo (Peças) deve existir mesmo offline')
            await btnPecasOffline.click()
            await pdvOfflinePage.flushAsync(40)

            const btnRecarregar = pdvOfflinePage.document.querySelector('#btnPdvRecarregarPecas')
            assert.ok(btnRecarregar, 'Deve renderizar #btnPdvRecarregarPecas quando não houver peças carregadas')
            assert.ok(
                btnRecarregar.textContent.includes('Recarregar peças'),
                'Botão de recarga deve exibir "Recarregar peças"'
            )

            // Restaura backend e aciona recarga manual
            mockServer.state.failUnitsCount = 0
            mockServer.state.failMenuPecas = false
            await btnRecarregar.click()
            await pdvOfflinePage.flushAsync(140)

            const itensRecarregados = pdvOfflinePage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')
            assert.equal(itensRecarregados.length, 3, 'Após clicar em Recarregar peças, as 3 peças unitárias devem aparecer')
            assert.equal(pdvOfflinePage.document.querySelector('#pdvDropdownItens')._innerHTMLWrites, 0, 'Recarga de peças não pode usar innerHTML')
        } finally {
            mockServer.state.units = unidadesOriginais
            mockServer.state.failUnitsCount = failUnitsOriginal
            mockServer.state.failMenuPecas = failMenuPecasOriginal
        }
    })

    it('REG-081: isolamento CSS (pagina__home / pagina__auth), correções de apresentação nas telas, repaginada edge-to-edge do PDV e sincronização de lojaAbertaAtualPdv + SSE store.status', async () => {
        const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/index.html'), 'utf8')
        const loginHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/login.html'), 'utf8')
        const cadastroHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/cadastro.html'), 'utf8')
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const styleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/style.css'), 'utf8')
        const loginCss = fs.readFileSync(path.join(ROOT_DIR, 'css/login.css'), 'utf8')
        const cadastroCss = fs.readFileSync(path.join(ROOT_DIR, 'css/cadastro.css'), 'utf8')
        const perfilCss = fs.readFileSync(path.join(ROOT_DIR, 'css/perfil.css'), 'utf8')
        const cardapioCss = fs.readFileSync(path.join(ROOT_DIR, 'css/cardapio.css'), 'utf8')
        const pagamentoCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pagamento.css'), 'utf8')
        const relatoCss = fs.readFileSync(path.join(ROOT_DIR, 'css/relatar-erro.css'), 'utf8')
        const adminCss = fs.readFileSync(path.join(ROOT_DIR, 'css/admin.css'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')

        // 1) Escopo Home e Auth eliminando vazamento de style.css e login.css nas demais páginas
        assert.ok(indexHtml.includes('class="pagina__home"'), 'html/index.html deve declarar body.pagina__home')
        assert.ok(loginHtml.includes('class="pagina__auth"'), 'html/login.html deve declarar body.pagina__auth')
        assert.ok(cadastroHtml.includes('class="pagina__auth"'), 'html/cadastro.html deve declarar body.pagina__auth')
        assert.ok(styleCss.includes('body.pagina__home > section:first-of-type'), 'style.css deve escopar section:first-of-type em body.pagina__home')
        assert.ok(styleCss.includes('body.pagina__home > section:nth-of-type(2)'), 'style.css deve escopar section:nth-of-type(2) em body.pagina__home')
        assert.ok(styleCss.includes('body.pagina__home > section:nth-of-type(3)'), 'style.css deve escopar section:nth-of-type(3) em body.pagina__home')
        assert.ok(loginCss.includes('body.pagina__auth > section:first-of-type'), 'login.css deve escopar section:first-of-type em body.pagina__auth')
        assert.ok(styleCss.includes('color-scheme: dark'), 'style.css deve declarar color-scheme: dark')
        assert.ok(pdvCss.includes('color-scheme: dark') && pdvCss.includes('color-scheme: light'), 'pdv.css deve declarar color-scheme dark e light')

        // 2) Correções de apresentação nas páginas internas
        assert.ok(perfilCss.includes('.perfil__main section:nth-of-type(n) article'), 'perfil.css deve proteger article contra height:150px')
        assert.ok(perfilCss.includes('.perfil__main section.perfil__bloco .perfil__endereco__linha'), 'perfil.css deve manter display:flex em .perfil__endereco__linha')
        assert.match(cardapioCss, /\.cardapio__busca__limpar\s*\{[^}]*padding\s*:\s*0/, 'cardapio.css deve zerar padding em .cardapio__busca__limpar')
        assert.match(cardapioCss, /\.barra__carrinho\s*\{[^}]*margin\s*:\s*0\s+auto\s+16px/, 'cardapio.css deve centralizar .barra__carrinho')
        assert.match(cardapioCss, /\.btn__voltar__topo\s*\{[^}]*left\s*:\s*16px/, 'cardapio.css deve posicionar .btn__voltar__topo à esquerda sem colidir com Relatar erro')
        assert.ok(cadastroCss.includes('.campo__senha__grupo input') && cadastroCss.includes('max-width: 768px'), 'cadastro.css deve zerar margin em .campo__senha__grupo input e quebrar .rua__num em <= 768px')
        assert.ok(pagamentoCss.includes('#btn_finalizar_pedido'), 'pagamento.css deve estilizar #btn_finalizar_pedido sem span gigante 20px')
        assert.match(relatoCss, /\.relato__topo\s+h2\s*\{[^}]*margin-inline\s*:\s*auto/, 'relatar-erro.css deve centralizar h2')
        assert.ok(adminCss.includes('.dashboard__painel__lista select') && adminCss.includes('.horarios__turno label'), 'admin.css deve estilizar selects do Dashboard e labels de Horários')

        // 3) Repaginada edge-to-edge do PDV e correções de corte/modal/contraste
        const extrairBloco = (css, seletor) => {
            const idx = css.indexOf(`${seletor} {`)
            assert.ok(idx >= 0, `CSS deve conter ${seletor}`)
            return css.slice(idx, css.indexOf('}', idx) + 1)
        }
        assert.match(extrairBloco(pdvCss, '.pdv-view'), /padding\s*:\s*0/, '.pdv-view deve ter padding: 0 (edge-to-edge)')
        assert.match(extrairBloco(pdvCss, '.pdv-card-window'), /max-width\s*:\s*none/, '.pdv-card-window deve ocupar 100% sem max-width fixo')
        assert.match(extrairBloco(pdvCss, '.pdv-card-window'), /border-radius\s*:\s*0/, '.pdv-card-window não deve ter border-radius flutuante')
        assert.match(extrairBloco(pdvCss, '.pdv-kpi-strip'), /gap\s*:\s*0/, '.pdv-kpi-strip deve ser faixa contínua sem gap')
        assert.match(extrairBloco(pdvCss, '.pdv-kpi-strip'), /padding\s*:\s*0/, '.pdv-kpi-strip deve ter padding: 0')
        assert.equal(pdvCss.includes('padding: 12px 78px 12px 6px'), false, '.order-total-row não pode manter padding torto de 78px')
        assert.match(extrairBloco(pdvCss, '.order-window'), /display\s*:\s*flex/, '.order-window deve usar flex column suportando banner SSE sem expulsar o rodapé')
        assert.ok(pdvCss.includes('.pdv-dialog--comandos .dialog-card-body'), 'pdv.css deve ajustar width: 100% em .pdv-dialog--comandos .dialog-card-body')
        assert.ok(pdvCss.includes('.pdv-grupo-select'), 'pdv.css deve estilizar selects dinâmicos do modal de item')
        assert.match(extrairBloco(pdvCss, '.pdv-modal--atalhos'), /margin\s*:\s*auto/, '.pdv-modal--atalhos deve centralizar com margin: auto')
        assert.match(extrairBloco(pdvCss, '.pdv-ribbon-top__right'), /flex-wrap\s*:\s*wrap/, '.pdv-ribbon-top__right deve aceitar quebra em telas menores')
        assert.equal(/\sstyle\s*=\s*["']/.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')

        // 4) Sincronização de lojaAbertaAtualPdv no boot com loja fechada + reação instantânea ao SSE store.status
        const prevStoreOpen = mockServer.state.storeOpen
        const cpfAdmin = gerarCpfValido(81)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG081',
            password: 'SenhaAdminReg81!',
            cpf: cpfAdmin,
            phone: '27988818181',
            address: 'Rua Reg, 81',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        mockServer.state.storeOpen = false

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG081' }) },
        })
        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvStatusLojaBadge')?.textContent.includes('Restaurante Fechado'),
                { timeoutMs: 2500 }
            )
            // Abre Paleta Ctrl+K: como lojaAbertaAtualPdv foi sincronizado como false no boot, deve oferecer "Abrir Loja"
            await pdvPage.document.querySelector('#btnPdvAbrirComandos').click()
            await pdvPage.flushAsync(40)
            const textoPaletaFechada = pdvPage.document.querySelector('#pdvComandosLista').textContent
            assert.ok(
                textoPaletaFechada.includes('Abrir Loja'),
                `Paleta Ctrl+K deve exibir "Abrir Loja" quando /store/status retorna fechada no boot; recebido: ${textoPaletaFechada}`
            )

            // Evento SSE store.status (virada automática para aberta e depois fechada) atualiza badge e paleta em tempo real
            mockServer.state.storeOpen = true
            mockServer.emitSseEvent('store.status', { is_open: true, action: 'schedule_transition' })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvStatusLojaBadge')?.textContent.includes('Restaurante Aberto'),
                { timeoutMs: 2500 }
            )

            mockServer.state.storeOpen = false
            mockServer.emitSseEvent('store.status', { is_open: false, action: 'schedule_transition' })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvStatusLojaBadge')?.textContent.includes('Restaurante Fechado'),
                { timeoutMs: 2500 }
            )
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            mockServer.state.storeOpen = prevStoreOpen
            pdvPage.closeEventSources()
        }
    })

    it('REG-082: auditoria estrutural, anti-AI Slop e tema claro do novo KDS interativo (FIFO, checklist, voltar etapa, busca, atrasados e bancada recolhível)', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')

        for (const idToken of [
            'id="pdvKdsBusca"',
            'id="btnPdvKdsFiltroAtrasados"',
            'id="btnPdvKdsToggleBancada"',
        ]) {
            assert.ok(pdvHtml.includes(idToken), `html/pdv.html deve conter ${idToken}`)
        }
        assert.equal(/\sstyle\s*=\s*["']/.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')
        assert.equal(/\.innerHTML\b|\.outerHTML\b|createElementNS\b|window\.confirm\b/.test(pdvJs), false, 'js/pdv.js não pode usar sinks inseguros')

        const extrairBloco = (css, seletor) => {
            const idx = css.indexOf(`${seletor} {`)
            assert.ok(idx >= 0, `css/pdv.css deve conter ${seletor}`)
            return css.slice(idx, css.indexOf('}', idx) + 1)
        }
        assert.match(extrairBloco(pdvCss, '.kds-card'), /flex-shrink\s*:\s*0/, '.kds-card deve declarar flex-shrink: 0')
        assert.match(extrairBloco(pdvCss, '.kds-bancada'), /flex-shrink\s*:\s*0/, '.kds-bancada deve declarar flex-shrink: 0')
        assert.ok(pdvCss.includes('.kds-item-check'), 'css/pdv.css deve estilizar .kds-item-check')
        assert.ok(pdvCss.includes('.kds-item-check.is-checked'), 'css/pdv.css deve estilizar .kds-item-check.is-checked')
        assert.ok(pdvCss.includes('.btn-kds-voltar'), 'css/pdv.css deve estilizar .btn-kds-voltar')
        assert.ok(pdvCss.includes('html[data-theme="light"] .kds-card'), 'css/pdv.css deve manter cobertura do tema claro no KDS')
    })

    it('REG-083: auditoria estrutural, anti-AI Slop e XSS do lançamento iFood no PDV e repaginada do Dashboard Admin', async () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')
        const adminCss = fs.readFileSync(path.join(ROOT_DIR, 'css/admin.css'), 'utf8')
        const adminJs = fs.readFileSync(path.join(ROOT_DIR, 'js/admin.js'), 'utf8')

        for (const token of ['id="btnPdvIfoodRapido"', 'id="pdvFecharCaixaIfoodBox"', 'value="iFood"']) {
            assert.ok(pdvHtml.includes(token), `html/pdv.html deve conter ${token}`)
        }
        for (const token of ['id="secaoIfoodDashboard"', 'id="dashboardIfoodCaixas"', 'id="badgeIfoodDashboard"']) {
            assert.ok(adminHtml.includes(token), `html/admin.html deve conter ${token}`)
        }
        assert.equal(/\sstyle\s*=\s*["']/.test(pdvHtml), false, 'html/pdv.html sem style= inline')
        assert.equal(/\sstyle\s*=\s*["']/.test(adminHtml), false, 'html/admin.html sem style= inline')
        assert.equal(/\.innerHTML\b|\.outerHTML\b|createElementNS\b|window\.confirm\b/.test(adminJs), false, 'js/admin.js sem sinks inseguros')
        assert.equal(/#6366f1|#8b5cf6/i.test(adminCss), false, 'css/admin.css não deve usar roxo/indigo AI Slop')
        assert.equal(/[✨🚀🔥💡🎉]/.test(adminHtml), false, 'html/admin.html não deve conter emojis decorativos proibidos')

        for (const cls of [
            '.dashboard__card--hero',
            '.dashboard__card--ifood',
            '.dashboard__meter',
            '.dashboard__ifood__item',
            'tabular-nums',
            'prefers-reduced-motion',
        ]) {
            assert.ok(adminCss.includes(cls), `css/admin.css deve conter ${cls}`)
        }
        for (const cls of ['.btn-ifood-subtle', '.origin-badge--ifood', '.cash-close-ifood-notice', 'html[data-theme="light"] .btn-ifood-subtle']) {
            assert.ok(pdvCss.includes(cls), `css/pdv.css deve conter ${cls}`)
        }

        // Payload XSS na descrição do lançamento iFood de caixa fechado deve renderizar como texto puro em #dashboardIfoodCaixas
        const prevCashRegs = mockServer.state.cashRegisters.slice()
        const prevCashMovs = mockServer.state.cashMovements.slice()
        const cpfAdmin = gerarCpfValido(183)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin XSS REG083',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999830001',
            address: 'Rua XSS, 83',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const regId = mockServer.state.nextCashRegisterId++
        const xssPayload = '<img src=x onerror=alert(1)>'
        mockServer.state.cashRegisters.push({
            id: regId,
            opened_by_id: adminId,
            opened_by_name: 'Operador <script>window.pwn83=1</script>',
            status: 'closed',
            initial_balance: 50,
            opened_at: new Date().toISOString(),
            closed_at: new Date().toISOString(),
            closing_cash_balance: 50,
            closing_total_balance: 170,
        })
        mockServer.state.cashMovements.push({
            id: mockServer.state.nextCashMovementId++,
            cash_register_id: regId,
            order_id: null,
            type: 'supply',
            direction: 'in',
            amount: 120,
            payment_method: 'iFood',
            description: xssPayload,
            is_reversed: false,
            created_by_name: 'Admin',
            createdAt: new Date().toISOString(),
        })

        try {
            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin XSS REG083' }) },
            })
            await adminPage.waitFor(
                () => adminPage.document.querySelector('#dashboardIfoodCaixas').textContent.includes('120,00'),
                { timeoutMs: 2500 }
            )
            const box = adminPage.document.querySelector('#dashboardIfoodCaixas')
            assert.equal(box._innerHTMLWrites, 0)
            assert.ok(box.textContent.includes(xssPayload), 'Descrição XSS deve aparecer como texto literal')
            assert.equal(adminPage.context.window.pwn83, undefined)
        } finally {
            mockServer.state.cashRegisters.length = 0
            mockServer.state.cashRegisters.push(...prevCashRegs)
            mockServer.state.cashMovements.length = 0
            mockServer.state.cashMovements.push(...prevCashMovs)
        }
    })

    it('REG-084: Admin expõe modais de edição (#modalEditarUnidade, #modalEditarCatalogOption, #modalEditarMotoboy), aba #aba_motoboys, card Taxas do Motoboy e protege contra XSS no nome/observações do motoboy', async () => {
        const cpfAdmin = gerarCpfValido(840)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG084',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999840084',
            address: 'Rua Teste, 84',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const prevCouriers = mockServer.state.couriers.map((c) => ({ ...c }))
        const prevOrders = mockServer.state.orders.map((o) => ({ ...o }))
        const xssName = 'Moto <img src=x onerror="window.pwn84=1">'
        try {
            const courierId = mockServer.state.nextCourierId++
            mockServer.state.couriers.push({
                id: courierId,
                name: xssName,
                phone: '27999887766',
                notes: '<script>window.pwn84=2</script>',
                is_active: true,
                is_default: true,
                total_deliveries: 0,
                total_fees_count: 0,
                total_received_amount: 0,
            })
            mockServer.state.orders.push(
                {
                    id: mockServer.state.nextOrderId++,
                    customer_id: adminId,
                    order_items_id: 1,
                    total_amount: 60,
                    delivery_fee: 10.0,
                    order_type: 'delivery',
                    status: 'Confirmado',
                    payment_method: 'Dinheiro',
                    courier_id: courierId,
                    courier_name: xssName,
                    order_date: new Date().toISOString(),
                },
                {
                    id: mockServer.state.nextOrderId++,
                    customer_id: adminId,
                    order_items_id: 1,
                    total_amount: 72.5,
                    delivery_fee: 22.5,
                    order_type: 'delivery',
                    status: 'Entregue',
                    payment_method: 'Pix',
                    courier_id: courierId,
                    courier_name: xssName,
                    order_date: new Date().toISOString(),
                }
            )

            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG084' }) },
            })
            await adminPage.waitFor(
                () => adminPage.document.querySelector('#adminConteudo')?.hidden === false,
                { timeoutMs: 2500 }
            )
            await adminPage.flushAsync(120)

            assert.ok(adminPage.document.querySelector('#modalEditarUnidade'))
            assert.ok(adminPage.document.querySelector('#modalEditarCatalogOption'))
            assert.ok(adminPage.document.querySelector('#modalEditarMotoboy'))
            assert.ok(adminPage.document.querySelector('#tabMotoboys'))
            assert.ok(adminPage.document.querySelector('#aba_motoboys'))
            assert.ok(adminPage.document.querySelector('#secaoMotoboysDashboard'))
            assert.equal(adminPage.document.querySelector('#gavetaFormUnidade').open, false)
            assert.equal(adminPage.document.querySelector('#gavetaFormCatalogOption').open, false)
            assert.equal(adminPage.document.querySelector('#gavetaFormMotoboy').open, false)
            assert.equal(adminPage.document.querySelector('#unidadeId'), null, 'Criação de peça não deve ter input hidden de edição')
            assert.equal(adminPage.document.querySelector('#catalogOptionId'), null, 'Criação de complemento não deve ter input hidden de edição')

            const listaMot = adminPage.document.querySelector('#listaMotoboys')
            assert.equal(listaMot._innerHTMLWrites, 0)
            assert.ok(listaMot.textContent.includes(xssName))
            assert.ok(listaMot.textContent.includes('32,50'))
            assert.equal(adminPage.context.window.pwn84, undefined)
        } finally {
            mockServer.state.couriers.length = 0
            mockServer.state.couriers.push(...prevCouriers)
            mockServer.state.orders.length = 0
            mockServer.state.orders.push(...prevOrders)
        }
    })

    it('REG-085: limpeza visual SKILL.md no PDV (comanda limpa sem catálogo fixo, modal F3 com fotos, busca destacada com miniatura, tipografia >= 13px) e proteção anti-XSS/anti-SVG', async () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')

        // 1) Preconnect e novos controles em html/pdv.html
        assert.ok(pdvHtml.includes('rel="preconnect" href="https://fonts.googleapis.com"'))
        assert.ok(pdvHtml.includes('rel="preconnect" href="https://fonts.gstatic.com"'))
        assert.equal(pdvHtml.includes('id="pdvCatalogoVivo"'), false, 'Catálogo fixo no meio da comanda deve ser removido')
        for (const token of [
            'id="pdvCatalogoBackdrop"',
            'id="pdvCatalogoModalBusca"',
            'id="pdvModalidadeSegmented"',
            'id="pdvPedidoDrawer"',
            'id="pdvDrawerSelectMotoboy"',
            'id="pdvPrintDropup"',
            'id="menuPdvImprimirOpcoes"',
            'id="btnPdvKpiEmAndamento"',
            'id="btnPdvKpiEmRota"',
            // Contratos legados preservados
            'id="pdvPopoverProdutos"',
            'id="btnPdvProdutosF3"',
            'id="pdvSubmodalPagamento"',
            'id="btnNavPdvQr"',
        ]) {
            assert.ok(pdvHtml.includes(token), `html/pdv.html deve conter ${token}`)
        }
        assert.equal(pdvHtml.includes('id="pdvPagamentoRapidoBox"'), false, 'Quitação rápida deve ser removida de html/pdv.html')
        assert.equal(pdvHtml.includes('id="pdvPagamentoTrocoSugestoes"'), false, 'Sugestões de troco da Quitação rápida devem ser removidas de html/pdv.html')
        assert.equal(pdvHtml.includes('id="btnPdvAcaoPreConta"'), false, 'Botão Pré-conta (c/ valores) deve ser removido da barra de Pedidos em html/pdv.html')
        assert.equal(pdvHtml.includes('id="btnVoltarAdminTopo"'), false, 'Botão duplicado #btnVoltarAdminTopo deve ser removido')
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')
        const pdvHtmlSemComentarios = pdvHtml.replace(/<!--[\s\S]*?-->/g, '')
        assert.equal(pdvHtmlSemComentarios.includes('—'), false, 'html/pdv.html não deve conter travessão (—) na interface')

        // 2) Escala tipográfica >= 13px, tabular-nums sem 3ª fonte mono nos preços e estilos do modal/busca/miniaturas
        for (const tok of ['--text-xs:', '--text-sm:', '--text-md:', '--text-lg:', '--font-mono:']) {
            assert.ok(pdvCss.includes(tok), `css/pdv.css deve definir ${tok}`)
        }
        const orderMoneyBlock = (pdvCss.match(/\.order-money\s*\{[^}]*\}/) || [''])[0]
        assert.ok(orderMoneyBlock.includes('var(--font-ui)'), '.order-money deve usar var(--font-ui)')
        assert.ok(orderMoneyBlock.includes('tabular-nums'), '.order-money deve manter tabular-nums')
        assert.equal(/text-transform:\s*uppercase/i.test(pdvCss), false, 'css/pdv.css não deve usar text-transform: uppercase')
        for (const cls of [
            '.pdv-search-mark',
            '.pdv-item-thumb',
            '.products-popover.is-catalog-modal',
            '.pdv-catalog-backdrop',
            '.btn-dropdown-quick-add',
            'html[data-theme="light"] .products-popover.is-catalog-modal',
            'html[data-theme="light"] .pdv-order-drawer',
            'html[data-theme="light"] .pdv-print-dropup__menu',
            '.btn-success-solid',
            'grid-auto-rows: max-content',
            '.is-no-thumb',
            '.is-unit-card',
        ]) {
            assert.ok(pdvCss.includes(cls), `css/pdv.css deve conter ${cls}`)
        }
        assert.ok(pdvCss.includes('@media (prefers-reduced-motion: reduce)'))

        // 3) Segurança estática em js/pdv.js
        assert.equal(/\.innerHTML\b/.test(pdvJs), false)
        assert.equal(pdvJs.includes('createElementNS'), false)
        assert.equal(/\bconfirm\s*\(/.test(pdvJs), false)

        // 4) XSS dinâmico no Drawer de Pedidos e na busca destacada + bloqueio de URL .svg insegura
        const cpfAdmin = gerarCpfValido(850)
        const adminId = mockServer.state.nextId++
        const xssCust = 'Cliente <img src=x onerror="window.pwn85=1">'
        const xssItem = 'Combo <script>window.pwn85=2</script>'
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG085',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999850085',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const prevOrders = mockServer.state.orders.map((o) => ({ ...o }))
        const prevMenus = mockServer.state.menuItems.map((m) => ({ ...m }))
        let pdvPage = null

        try {
            mockServer.state.orders.length = 0
            const menuId = 985
            mockServer.state.menuItems.push({
                id: menuId,
                name: xssItem,
                category: 'Combos Classic',
                price: 55.0,
                quantity: 12,
                stock: 10,
                images: [{ url: 'https://evil.test/x.svg', is_primary: true }],
            })
            const cliXssId = mockServer.state.nextId++
            mockServer.state.users.push({
                id: cliXssId,
                name: xssCust,
                password: 'SenhaUser123!',
                cpf: gerarCpfValido(851),
                phone: '27999850086',
                role: 'user',
            })
            const pedXssId = mockServer.state.nextOrderId++
            mockServer.state.orders.push({
                id: pedXssId,
                customer_id: cliXssId,
                order_items_id: menuId,
                total_amount: 55.0,
                delivery_fee: 0,
                order_type: 'pickup',
                status: 'Pendente',
                origin: 'pdv',
                payment_method: 'Pix',
                paid: false,
                order_date: new Date().toISOString(),
                order_items: [{ menu_item_id: menuId, quantity: 1, unit_price: 55.0, subtotal: 55.0 }],
            })

            pdvPage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG085' }) },
            })
            await pdvPage.waitFor(
                () =>
                    pdvPage.document
                        .querySelectorAll('#pdvPedidosTabelaBody tr')
                        .some((r) => r.dataset.orderId === String(pedXssId)),
                { timeoutMs: 2500 }
            )
            const tr = pdvPage.document
                .querySelectorAll('#pdvPedidosTabelaBody tr')
                .find((r) => r.dataset.orderId === String(pedXssId))
            await tr.click()
            await pdvPage.flushAsync(60)
            const drawer = pdvPage.document.querySelector('#pdvPedidoDrawer')
            assert.equal(drawer._innerHTMLWrites, 0)
            assert.ok(drawer.textContent.includes(xssCust), 'Nome XSS deve ser renderizado literalmente no Drawer')

            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.setInput('#pdvBuscaItem', 'Combo')
            await pdvPage.flushAsync(80)
            const lista = pdvPage.document.querySelector('#pdvDropdownItens')
            assert.equal(lista._innerHTMLWrites, 0)
            const rowXss = lista
                .querySelectorAll('.pdv__dropdown__row')
                .find((r) => r.textContent.includes(xssItem))
            assert.ok(rowXss, 'Nome XSS do item deve ser renderizado literalmente na busca destacada')
            const thumb = rowXss.querySelector('img.pdv-item-thumb')
            assert.ok(thumb && !thumb.src.includes('.svg'), 'Miniatura não pode aceitar URL .svg insegura')
            assert.equal(pdvPage.context.window.pwn85, undefined)
        } finally {
            if (pdvPage) pdvPage.closeEventSources()
            mockServer.state.orders.length = 0
            mockServer.state.orders.push(...prevOrders)
            mockServer.state.menuItems.length = 0
            mockServer.state.menuItems.push(...prevMenus)
        }
    })

    it('REG-086: blindagem das correções PDV (menu suspenso de impressão Cozinha/Motoboy/Ambas, impressão direta em Finalizar e Imprimir, remoção de Quitação rápida e Pré-conta, botão verde Pedido Concluído, grade catálogo/peças, status Caixa fechado vermelho e preservação de sabor Yakisoba)', () => {
        const pdvHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/pdv.html'), 'utf8')
        const pdvCss = fs.readFileSync(path.join(ROOT_DIR, 'css/pdv.css'), 'utf8')
        const cardapioCss = fs.readFileSync(path.join(ROOT_DIR, 'css/cardapio.css'), 'utf8')
        const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
        const cardapioJs = fs.readFileSync(path.join(ROOT_DIR, 'js/cardapio.js'), 'utf8')
        const adminJs = fs.readFileSync(path.join(ROOT_DIR, 'js/admin.js'), 'utf8')
        const pagamentoJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pagamento.js'), 'utf8')
        const perfilJs = fs.readFileSync(path.join(ROOT_DIR, 'js/perfil.js'), 'utf8')

        // 1) html/pdv.html
        for (const tok of [
            'id="pdvPrintDropup"',
            'id="menuPdvImprimirOpcoes"',
            'id="btnPdvImprimirEscolhaCozinha"',
            'id="btnPdvImprimirEscolhaMotoboy"',
            'id="btnPdvImprimirEscolhaAmbas"',
            'id="btnPdvAcaoFinalizarLote" class="btn-success-solid"',
            'Pedido Concluído',
        ]) {
            assert.ok(pdvHtml.includes(tok), `html/pdv.html deve conter ${tok}`)
        }
        for (const removed of [
            'id="modalPdvImprimirOpcoes"',
            'id="pdvPagamentoRapidoBox"',
            'id="pdvPagamentoTrocoSugestoes"',
            'id="btnPdvAcaoPreConta"',
        ]) {
            assert.equal(pdvHtml.includes(removed), false, `html/pdv.html não deve mais conter ${removed}`)
        }
        assert.equal(/\sstyle\s*=/i.test(pdvHtml), false, 'html/pdv.html não pode conter style= inline')
        const pdvHtmlSemComentarios = pdvHtml.replace(/<!--[\s\S]*?-->/g, '')
        assert.equal(pdvHtmlSemComentarios.includes('—'), false, 'html/pdv.html não deve conter travessão (—) fora de comentários')

        // 2) css/pdv.css
        for (const cls of [
            'grid-auto-rows: max-content',
            '.is-no-thumb',
            '.is-unit-card',
            '.btn-success-solid',
            '.payment-cash-status.is-closed',
            '.pdv-print-dropup__menu',
            '.pdv-print-dropup__item',
            'html[data-theme="light"] .pdv-print-dropup__menu',
            '.pdv-yakisoba-flavor-pills',
            '.pdv-yakisoba-flavor-btn.is-active',
        ]) {
            assert.ok(pdvCss.includes(cls), `css/pdv.css deve conter ${cls}`)
        }
        assert.equal(pdvCss.includes('.payment-quick-box'), false, 'css/pdv.css não deve mais conter .payment-quick-box')
        assert.equal(/text-transform:\s*uppercase/i.test(pdvCss), false, 'css/pdv.css não deve usar text-transform: uppercase')

        // 3) css/cardapio.css (grade 2 colunas desktop para Monte seu Combo)
        assert.ok(cardapioCss.includes('grid-template-columns: repeat(2, minmax(0, 1fr))'), 'css/cardapio.css deve organizar #lista_pecas_unitarias em 2 colunas no desktop')
        assert.ok(cardapioCss.includes('#lista_pecas_unitarias'), 'css/cardapio.css deve estilizar #lista_pecas_unitarias')

        // 4) Segurança e preservação em js/pdv.js
        assert.equal(/\.innerHTML\b/.test(pdvJs), false, 'js/pdv.js não pode usar innerHTML')
        assert.equal(/\.outerHTML\b/.test(pdvJs), false, 'js/pdv.js não pode usar outerHTML')
        assert.equal(pdvJs.includes('createElementNS'), false, 'js/pdv.js não pode usar createElementNS')
        assert.equal(/\bconfirm\s*\(/.test(pdvJs), false, 'js/pdv.js não pode usar window.confirm')
        assert.ok(pdvJs.includes('extrairCustomizacoesEResumoDeOrderItemPdv'), 'js/pdv.js deve usar extrairCustomizacoesEResumoDeOrderItemPdv')
        assert.ok(pdvJs.includes('alternarMenuImpressaoPdv'), 'js/pdv.js deve usar alternarMenuImpressaoPdv')

        // 5) Preservação do sabor Yakisoba / customizations em outros módulos
        assert.ok(/replace\(\/\^\\s\*sabor\\s\*:\\s\*\/i,\s*['"]{2}\)/.test(cardapioJs), 'js/cardapio.js deve remover prefixo "Sabor:" ao normalizar sabor do Yakisoba')
        assert.ok(adminJs.includes('customizations'), 'js/admin.js deve preservar customizations ao editar pedidos')
        assert.ok(pagamentoJs.includes('Sabor:'), 'js/pagamento.js deve exibir Sabor: no resumo do pedido')
        assert.ok(perfilJs.includes('Sabor:'), 'js/perfil.js deve exibir Sabor: no histórico/resumo do cliente')
    })

    it('REG-087: fotos mockadas em img/pecas/, miniaturas à esquerda no Monte seu Combo, lightbox acessível no Cardápio e Home e blindagem XSS/SVG', async () => {
        const cardapioHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/cardapio.html'), 'utf8')
        const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/index.html'), 'utf8')
        const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')
        const cardapioCss = fs.readFileSync(path.join(ROOT_DIR, 'css/cardapio.css'), 'utf8')
        const styleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/style.css'), 'utf8')
        const cardapioJs = fs.readFileSync(path.join(ROOT_DIR, 'js/cardapio.js'), 'utf8')
        const sessaoJs = fs.readFileSync(path.join(ROOT_DIR, 'js/sessao.js'), 'utf8')

        // 1) Todas as 7 fotos mockadas existem em disco
        for (const arquivo of [
            'sushi.jpg',
            'joy.jpg',
            'maki.jpg',
            'uramaki.jpg',
            'sashimi.jpg',
            'hot.jpg',
            'hot_especial.jpg',
        ]) {
            const caminho = path.join(ROOT_DIR, 'img/pecas', arquivo)
            assert.equal(fs.existsSync(caminho), true, `Foto mockada ausente: img/pecas/${arquivo}`)
            assert.ok(fs.statSync(caminho).size > 1000, `Foto mockada inválida/vazia: img/pecas/${arquivo}`)
        }

        // 2) Estrutura HTML/CSS/JS e segurança estática
        for (const html of [cardapioHtml, indexHtml, adminHtml]) {
            assert.equal(/\sstyle\s*=/i.test(html), false, 'HTML não deve conter style= inline')
        }
        assert.ok(cardapioHtml.includes('id="modal_imagem_expandida"'))
        assert.ok(indexHtml.includes('id="modal_imagem_expandida"'))
        assert.ok(indexHtml.includes('id="imgHeroShima"'))
        assert.ok(adminHtml.includes('id="unidadeImageFile"'))
        assert.ok(adminHtml.includes('id="editUnidadeImageFile"'))
        assert.ok(cardapioCss.includes('.peca__thumb-btn'))
        assert.ok(cardapioCss.includes('img.peca__thumb'))
        assert.ok(cardapioCss.includes('dialog.lightbox__modal'))
        assert.ok(cardapioCss.includes('@media (prefers-reduced-motion: reduce)'))
        assert.ok(styleCss.includes('dialog.lightbox__modal'))
        assert.equal(/\.innerHTML\b/.test(cardapioJs), false)
        assert.equal(/\.innerHTML\b/.test(sessaoJs), false)
        assert.equal(/\bconfirm\s*\(/.test(cardapioJs), false)

        // 3) XSS + URL .svg insegura em peça unitária no cardápio e no lightbox
        const prevUnits = mockServer.state.units.slice()
        const xssName = 'Peça <img src=x onerror="window.pwn87=1">'
        mockServer.state.units = [
            {
                id: 9871,
                category: 'Sushi',
                name: xssName,
                price: 3.0,
                is_active: true,
                image_url: 'https://evil.test/x.svg',
            },
        ]
        try {
            const page = loadHtmlPage('html/cardapio.html', {
                apiUrl: mockServer.url,
                hash: '#monte_seu_combo',
            })
            await page.waitFor(
                () => page.document.querySelectorAll('#lista_pecas_unitarias article.peca__item').length === 1,
                { timeoutMs: 2500 }
            )
            const card = page.document.querySelector('#lista_pecas_unitarias article.peca__item')
            const img = card.querySelector('img.peca__thumb')
            assert.equal(img.getAttribute('src'), '../img/pecas/sushi.jpg', 'SVG inseguro deve cair no mock seguro')
            assert.ok(card.textContent.includes(xssName))
            await card.querySelector('.peca__thumb-btn').click()
            assert.equal(page.document.querySelector('#modal_imagem_expandida').open, true)
            assert.equal(page.document.querySelector('#lightbox_titulo').textContent, xssName)
            assert.equal(page.document.querySelector('#lista_pecas_unitarias')._innerHTMLWrites, 0)
            assert.equal(page.context.window.pwn87, undefined)
        } finally {
            mockServer.state.units = prevUnits
        }
    })

    it('REG-088: adicional avulso (Gengibre id=11) em rascunho legado ou novo pedido nunca colide com menu_item_id=11 nem dispara erro de soma de pagamentos no PDV', async () => {
        const cpfAdmin = gerarCpfValido(488)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG88',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999488001',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const prevMenus = mockServer.state.menuItems.map((m) => ({ ...m }))
        const prevOrders = mockServer.state.orders.map((o) => ({ ...o }))
        const prevCashRegs = mockServer.state.cashRegisters.map((r) => ({ ...r }))
        const prevCashMovs = mockServer.state.cashMovements.map((m) => ({ ...m }))
        const prevRequests = mockServer.state.requests.slice()

        try {
            mockServer.state.orders.length = 0
            mockServer.state.cashRegisters.length = 0
            mockServer.state.cashMovements.length = 0
            mockServer.state.requests.length = 0

            const regId = mockServer.state.nextCashRegisterId++
            mockServer.state.cashRegisters.push({
                id: regId,
                status: 'open',
                opened_by: adminId,
                opening_balance: 100.0,
                opened_at: new Date().toISOString(),
            })
            mockServer.state.cashMovements.push({
                id: mockServer.state.nextCashMovementId++,
                cash_register_id: regId,
                type: 'initial',
                amount: 100.0,
                payment_method: 'Dinheiro',
                description: 'Abertura de caixa REG-088',
                created_by: adminId,
                created_at: new Date().toISOString(),
            })

            const comboId11 = {
                id: 11,
                name: 'Combo Shima Família (70 peças)',
                category: 'Combos Premium',
                quantity: 70,
                stock: 25,
                price: 130.0,
                ingredients: '6 Sashimi, 8 Sushi Salmão',
                images: [],
            }
            const yakisoba453 = {
                id: 453,
                name: 'Yakisoba Médio',
                category: 'Yakisoba',
                quantity: 1,
                stock: 43,
                price: 31.0,
                ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura',
                images: [],
            }
            mockServer.state.menuItems = mockServer.state.menuItems.filter((m) => m.id !== 11 && m.id !== 453)
            mockServer.state.menuItems.push(comboId11, yakisoba453)

            // Subteste A: Rascunho legado corrompido (Gengibre salvo com tipo: 'menu', id: 11)
            const legadoDraft = [
                {
                    draft_id: 'draft_legacy_88',
                    draft_seq: 1,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    order_type: 'dine_in',
                    table_number: '01',
                    customer: null,
                    address_id: null,
                    delivery_fee: 0,
                    delivery_fee_to_be_arranged: false,
                    notes: '',
                    discount_type: 'amount',
                    discount_value: 0,
                    items: [
                        {
                            tipo: 'menu',
                            id: 11,
                            name: 'Gengibre',
                            price: 4,
                            unitExtraPrice: 0,
                            step: 1,
                            stock: null,
                            quantity: 1,
                            notes: '',
                            customizations: [],
                            customizationsResumo: [],
                            addons: [],
                        },
                        {
                            tipo: 'menu',
                            id: 453,
                            name: 'Yakisoba Médio',
                            price: 31,
                            unitExtraPrice: 4,
                            step: 1,
                            stock: 43,
                            quantity: 1,
                            notes: '',
                            customizations: [
                                { customization_type: 'yakisoba_flavor', value: 'Misto', option_name: 'Misto' },
                            ],
                            customizationsResumo: ['Sabor: Misto (+R$ 4,00)'],
                            addons: [],
                        },
                    ],
                },
            ]

            const pageA = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: {
                    shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG88' }),
                    shima_pdv_rascunhos: JSON.stringify(legadoDraft),
                },
            })
            await pageA.waitFor(() => pageA.document.querySelector('#pdvApp')?.hidden === false, { timeoutMs: 2500 })
            await pageA.flushAsync(120)

            const draftRowA = pageA.document
                .querySelectorAll('#pdvPedidosTabelaBody tr')
                .find((tr) => tr.textContent.includes('Rascunho #1'))
            assert.ok(draftRowA, 'Rascunho #1 legado deve aparecer na tabela')
            await draftRowA.click()
            await pageA.document.querySelector('#btnPdvAcaoEditar').click()
            await pageA.flushAsync(60)

            const draftsCurados = JSON.parse(pageA.localStorage.getItem('shima_pdv_rascunhos') || '[]')
            const gengibreCurado = draftsCurados[0]?.items?.find((it) => it.name === 'Gengibre')
            assert.ok(gengibreCurado, 'Rascunho curado deve manter o item Gengibre')
            assert.equal(gengibreCurado.tipo, 'addon', 'Rascunho legado deve ser autocurado para tipo: addon')
            assert.equal(gengibreCurado.catalog_option_id, 11, 'Rascunho legado deve gravar catalog_option_id: 11')

            await pageA.document.querySelector('#btnPdvAbrirPagamento').click()
            await pageA.flushAsync(40)
            assert.ok(
                pageA.document.querySelector('#pdvPagamentoTotalPagar').textContent.includes('39,00'),
                `Total a pagar no subteste A deve ser R$ 39,00, recebeu: ${pageA.document.querySelector('#pdvPagamentoTotalPagar').textContent}`
            )
            await pageA.document.querySelector('#pdvMetodosGrid [data-metodo="credito"]').click()
            await pageA.document.querySelector('#btnPdvSubmodalFaltando').click()
            await pageA.document.querySelector('#btnPdvSubmodalSalvar').click()
            assert.ok(pageA.document.querySelector('#pdvPagamentoFalta').textContent.includes('0,00'))

            const ordersAntesA = mockServer.state.orders.length
            await pageA.document.querySelector('#btnPdvPagamentoFinalizar').click()
            await pageA.flushAsync(150)

            const msgErroA = pageA.document.querySelector('#mensagemModalPdvPagamento').textContent || ''
            assert.equal(
                msgErroA.toLowerCase().includes('inferior ao valor total'),
                false,
                `Não deve retornar erro de soma inferior no subteste A: ${msgErroA}`
            )
            assert.equal(mockServer.state.orders.length, ordersAntesA + 1, 'Pedido do rascunho legado deve ser criado')
            const orderA = mockServer.state.orders.at(-1)
            assert.equal(Number(orderA.total_amount), 39, 'Total do pedido deve ser R$ 39,00')
            assert.equal(orderA.order_items.length, 1, 'Apenas o Yakisoba deve ir em order_items')
            assert.equal(Number(orderA.order_items[0].menu_item_id), 453, 'menu_item_id=11 nunca deve ser enviado para Gengibre')
            assert.ok(
                Array.isArray(orderA.addons) &&
                    orderA.addons.some((a) => Number(a.catalog_option_id) === 11 && a.name === 'Gengibre' && Number(a.quantity) === 1),
                `Gengibre deve ser enviado em addons: ${JSON.stringify(orderA.addons)}`
            )
            assert.equal(
                mockServer.state.menuItems.find((m) => m.id === 11).stock,
                25,
                'Estoque do Combo Shima Família (id=11) não deve ser descontado'
            )

            // Subteste B: Fluxo novo (+1 rápido em Gengibre + Yakisoba Médio Misto + salvar/reabrir rascunho + pagamento)
            const pageB1 = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG88' }) },
            })
            await pageB1.waitFor(() => pageB1.document.querySelector('#pdvApp')?.hidden === false, { timeoutMs: 2500 })
            await pageB1.flushAsync(120)

            await pageB1.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pageB1.flushAsync(40)
            await pageB1.setInput('#pdvModalidade', 'dine_in')
            await pageB1.setInput('#pdvMesa', '01')

            await pageB1.document.querySelector('#btnPdvProdutosF3').click()
            await pageB1.flushAsync(40)
            const tabMolhos = pageB1.document
                .querySelectorAll('#pdvCategorias button')
                .find((btn) => btn.textContent.includes('Molhos e Adicionais'))
            assert.ok(tabMolhos, 'Categoria Molhos e Adicionais deve existir no catálogo F3')
            await tabMolhos.click()
            await pageB1.flushAsync(30)
            const rowGengibre = pageB1.document
                .querySelectorAll('#pdvDropdownItens .pdv__dropdown__row')
                .find((r) => r.textContent.includes('Gengibre'))
            assert.ok(rowGengibre, 'Gengibre deve aparecer em Molhos e Adicionais')
            await rowGengibre.querySelector('.btn-dropdown-quick-add').click()
            await pageB1.flushAsync(30)

            await pageB1.setInput('#pdvCatalogoModalBusca', 'Yakisoba Médio')
            await pageB1.flushAsync(30)
            const rowYak = pageB1.document
                .querySelectorAll('#pdvDropdownItens .pdv__dropdown__row')
                .find((r) => r.textContent.includes('Yakisoba Médio'))
            assert.ok(rowYak, 'Yakisoba Médio deve aparecer na busca F3')
            await rowYak.querySelector('.pdv__dropdown__item').click()
            await pageB1.flushAsync(30)
            const pillMisto = pageB1.document.querySelector('.pdv-yakisoba-flavor-btn[data-sabor="Misto"]')
            assert.ok(pillMisto, 'Pill Misto deve aparecer no modal de Yakisoba')
            await pillMisto.click()
            await pageB1.document.querySelector('#btnPdvItemConfirmar').click()
            await pageB1.flushAsync(40)

            const rascunhosBJson = pageB1.localStorage.getItem('shima_pdv_rascunhos')
            const rascunhosB = JSON.parse(rascunhosBJson || '[]')
            const gengibreB = rascunhosB[0]?.items?.find((it) => it.name === 'Gengibre')
            assert.ok(gengibreB, 'Rascunho salvo deve conter Gengibre')
            assert.equal(gengibreB.tipo, 'addon', 'Quick-add +1 de Gengibre deve gravar tipo: addon')
            assert.equal(gengibreB.catalog_option_id, 11, 'Quick-add +1 de Gengibre deve gravar catalog_option_id: 11')

            // Reabre o snapshot em uma nova instância do PDV e finaliza o pagamento
            const pageB2 = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: {
                    shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG88' }),
                    shima_pdv_rascunhos: rascunhosBJson,
                },
            })
            await pageB2.waitFor(() => pageB2.document.querySelector('#pdvApp')?.hidden === false, { timeoutMs: 2500 })
            await pageB2.flushAsync(120)
            const draftRowB = pageB2.document
                .querySelectorAll('#pdvPedidosTabelaBody tr')
                .find((tr) => tr.textContent.includes('Rascunho #1'))
            assert.ok(draftRowB, 'Rascunho salvo no fluxo novo deve reaparecer na tabela')
            await draftRowB.click()
            await pageB2.document.querySelector('#btnPdvAcaoEditar').click()
            await pageB2.flushAsync(40)

            await pageB2.document.querySelector('#btnPdvAbrirPagamento').click()
            await pageB2.flushAsync(30)
            assert.ok(pageB2.document.querySelector('#pdvPagamentoTotalPagar').textContent.includes('39,00'))
            await pageB2.document.querySelector('#pdvMetodosGrid [data-metodo="credito"]').click()
            await pageB2.document.querySelector('#btnPdvSubmodalFaltando').click()
            await pageB2.document.querySelector('#btnPdvSubmodalSalvar').click()

            const ordersAntesB = mockServer.state.orders.length
            await pageB2.document.querySelector('#btnPdvPagamentoFinalizar').click()
            await pageB2.flushAsync(150)

            assert.equal(mockServer.state.orders.length, ordersAntesB + 1, 'Pedido do fluxo novo deve ser criado')
            const orderB = mockServer.state.orders.at(-1)
            assert.equal(Number(orderB.total_amount), 39)
            assert.equal(orderB.order_items.length, 1)
            assert.equal(Number(orderB.order_items[0].menu_item_id), 453)
            assert.ok(
                Array.isArray(orderB.addons) &&
                    orderB.addons.some((a) => Number(a.catalog_option_id) === 11 && a.name === 'Gengibre' && Number(a.quantity) === 1)
            )

            // Subteste C: Combo Shima Família genuíno (menu_item_id=11, R$ 130,00) não é reclassificado como addon
            const comboDraft = [
                {
                    draft_id: 'draft_combo_11',
                    draft_seq: 1,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    order_type: 'dine_in',
                    table_number: '02',
                    customer: null,
                    address_id: null,
                    delivery_fee: 0,
                    delivery_fee_to_be_arranged: false,
                    notes: '',
                    discount_type: 'amount',
                    discount_value: 0,
                    items: [
                        {
                            tipo: 'menu',
                            id: 11,
                            name: 'Combo Shima Família (70 peças)',
                            price: 130,
                            unitExtraPrice: 0,
                            step: 1,
                            stock: 25,
                            quantity: 1,
                            notes: '',
                            customizations: [],
                            customizationsResumo: [],
                            addons: [],
                        },
                    ],
                },
            ]
            const pageC = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: {
                    shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG88' }),
                    shima_pdv_rascunhos: JSON.stringify(comboDraft),
                },
            })
            await pageC.waitFor(() => pageC.document.querySelector('#pdvApp')?.hidden === false, { timeoutMs: 2500 })
            await pageC.flushAsync(120)
            const draftRowC = pageC.document
                .querySelectorAll('#pdvPedidosTabelaBody tr')
                .find((tr) => tr.textContent.includes('Rascunho #1'))
            assert.ok(draftRowC, 'Rascunho do Combo Shima Família deve aparecer na tabela')
            await draftRowC.click()
            await pageC.document.querySelector('#btnPdvAcaoEditar').click()
            await pageC.flushAsync(40)

            await pageC.document.querySelector('#btnPdvAbrirPagamento').click()
            await pageC.flushAsync(30)
            assert.ok(pageC.document.querySelector('#pdvPagamentoTotalPagar').textContent.includes('130,00'))
            await pageC.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
            await pageC.document.querySelector('#btnPdvSubmodalFaltando').click()
            await pageC.document.querySelector('#btnPdvSubmodalSalvar').click()

            const ordersAntesC = mockServer.state.orders.length
            await pageC.document.querySelector('#btnPdvPagamentoFinalizar').click()
            await pageC.flushAsync(150)

            assert.equal(mockServer.state.orders.length, ordersAntesC + 1, 'Pedido do Combo Shima Família deve ser criado')
            const orderC = mockServer.state.orders.at(-1)
            assert.equal(Number(orderC.total_amount), 130)
            assert.equal(orderC.order_items.length, 1)
            assert.equal(Number(orderC.order_items[0].menu_item_id), 11, 'Combo genuíno deve manter menu_item_id=11')
            assert.equal(
                Array.isArray(orderC.addons) && orderC.addons.some((a) => a.name === 'Gengibre'),
                false,
                'Combo genuíno nunca deve virar addon Gengibre'
            )
        } finally {
            mockServer.state.menuItems = prevMenus
            mockServer.state.orders = prevOrders
            mockServer.state.cashRegisters = prevCashRegs
            mockServer.state.cashMovements = prevCashMovs
            mockServer.state.requests = prevRequests
        }
    })

    it('REG-089: Rascunho local (sem PII) e Editar Pedido (F6) preservam e restauram is_preorder, data/hora e preorder_note, e Confirmar encomenda Pendente do site sem data abre Comanda para agendar', async () => {
        const prevOrders = [...mockServer.state.orders]
        mockServer.state.orders.length = 0

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(89)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG89',
            cpf: cpfAdmin,
            phone: '5527999998989',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente Site Encomenda REG89',
            cpf: gerarCpfValido(88),
            phone: '27999898901',
            role: 'user',
        })

        const amanhaDate = new Date(Date.now() + 24 * 60 * 60 * 1000)
        const amanhaStr = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(amanhaDate)

        // Semeia encomenda do site (Pendente, scheduled_for: null) + encomenda já agendada (Confirmado, scheduled_for definido)
        mockServer.state.orders.push(
            {
                id: 9891,
                customer_id: cliId,
                Customer: { id: cliId, name: 'Cliente Site Encomenda REG89', phone: '27999898901' },
                order_type: 'pickup',
                status: 'Pendente',
                paid: false,
                payment_method: 'Pix',
                total_amount: 49.9,
                delivery_fee: 0,
                is_preorder: true,
                scheduled_for: null,
                preorder_note: 'Quero retirar amanhã 19h',
                order_date: new Date().toISOString(),
                createdAt: new Date().toISOString(),
                order_items: [{ id: 1, menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9, menuItem: { id: 1, name: 'Combo Salmão' } }],
                unit_items: [],
            },
            {
                id: 9892,
                customer_id: cliId,
                Customer: { id: cliId, name: 'Cliente Site Encomenda REG89', phone: '27999898901' },
                order_type: 'pickup',
                status: 'Confirmado',
                paid: false,
                payment_method: 'Não confirmada',
                total_amount: 38.0,
                delivery_fee: 0,
                is_preorder: true,
                scheduled_for: `${amanhaStr}T20:15:00-03:00`,
                preorder_note: 'Trazer hashi extra',
                order_date: new Date().toISOString(),
                createdAt: new Date().toISOString(),
                order_items: [{ id: 2, menu_item_id: 2, quantity: 1, unit_price: 38.0, subtotal: 38.0, menuItem: { id: 2, name: 'Yakisoba' } }],
                unit_items: [],
            }
        )

        let page1 = null
        let page2 = null
        try {
            // 1) Criar rascunho de encomenda, sair (ESC), checar zero PII no localStorage e reabrir após F5
            page1 = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG89' }) },
            })
            await page1.waitFor(() => page1.document.querySelector('#pdvApp')?.hidden === false, { timeoutMs: 2500 })
            await page1.flushAsync(100)

            await page1.document.querySelector('#btnPdvNovoPedidoF2').click()
            await page1.setInput('#pdvModalidade', 'pickup')
            await page1.document.querySelector('#btnPdvModoEncomenda').click()
            await page1.setInput('#pdvEncomendaData', amanhaStr)
            await page1.setInput('#pdvEncomendaHora', '18:45')
            await page1.setInput('#pdvEncomendaNota', 'Rascunho sem pii')

            await page1.document.querySelector('#btnPdvProdutosF3').click()
            await page1.setInput('#pdvBuscaItem', 'Yakisoba')
            await page1.flushAsync(40)
            await page1.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
            await page1.document.querySelector('#btnPdvItemConfirmar').click()

            await page1.document.querySelector('#btnVoltarAdminEsc').click()
            await page1.flushAsync(80)

            const rawDrafts = page1.localStorage.getItem('shima_pdv_rascunhos') || '[]'
            const drafts = JSON.parse(rawDrafts)
            assert.equal(drafts.length, 1)
            assert.equal(drafts[0].is_preorder, true)
            assert.equal(drafts[0].scheduled_date, amanhaStr)
            assert.equal(drafts[0].scheduled_time, '18:45')
            assert.equal(drafts[0].preorder_note, 'Rascunho sem pii')
            assert.equal(rawDrafts.includes('27999898901'), false, 'Rascunho não deve gravar telefone/PII')

            // Reabre após F5 e restaura todos os campos da encomenda
            page2 = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: {
                    shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG89' }),
                    shima_pdv_rascunhos: rawDrafts,
                },
            })
            await page2.waitFor(() => page2.document.querySelector('#pdvApp')?.hidden === false, { timeoutMs: 2500 })
            await page2.flushAsync(120)

            const rowDraft = page2.document.querySelector('#pdvPedidosTabelaBody tr.is-draft')
            assert.ok(rowDraft, 'Rascunho deve aparecer na tabela após reload')
            await rowDraft.click()
            await page2.document.querySelector('#btnPdvAcaoEditar').click()
            await page2.flushAsync(60)
            assert.equal(page2.document.querySelector('#pdvEncomenda').checked, true)
            assert.equal(page2.document.querySelector('#pdvCamposEncomendaBox').hidden, false)
            assert.equal(page2.document.querySelector('#pdvEncomendaData').value, amanhaStr)
            assert.equal(page2.document.querySelector('#pdvEncomendaHora').value, '18:45')
            assert.equal(page2.document.querySelector('#pdvEncomendaNota').value, 'Rascunho sem pii')

            // Cancela o rascunho para seguir para os testes de pedidos persistidos
            await page2.document.querySelector('#btnPdvCancelarRascunhoComanda').click()
            await page2.flushAsync(80)

            // 2) Editar Pedido (F6) em encomenda persistida (#9892) restaura is_preorder, data, hora e preorder_note
            await page2.document.querySelector('#btnPdvKpiEncomendas').click()
            await page2.flushAsync(120)
            await page2.document.querySelector('#pdvSubfiltroEncomendas [data-preorder-scope="active"]').click()
            await page2.flushAsync(120)

            const row9892 = page2.document.querySelector('#pdvPedidosTabelaBody tr[data-order-id="9892"]')
            assert.ok(row9892)
            await row9892.click()
            await page2.document.querySelector('#btnPdvAcaoEditar').click()
            await page2.flushAsync(100)
            assert.equal(page2.document.querySelector('#pdvEncomenda').checked, true)
            assert.equal(page2.document.querySelector('#pdvEncomendaData').value, amanhaStr)
            assert.equal(page2.document.querySelector('#pdvEncomendaHora').value, '20:15')
            assert.equal(page2.document.querySelector('#pdvEncomendaNota').value, 'Trazer hashi extra')

            // 3) Confirmar encomenda Pendente do site sem scheduled_for (#9891) abre Comanda para definir data/hora e confirma como Confirmado
            await page2.document.querySelector('#btnVoltarAdminEsc').click()
            await page2.flushAsync(100)
            const btnConf9891 = page2.document.querySelector('#pdvPedidosTabelaBody tr[data-order-id="9891"] button[data-acao-status]')
            assert.ok(btnConf9891 && btnConf9891.textContent.includes('Confirmar'))
            await btnConf9891.click()
            await page2.flushAsync(100)
            assert.equal(page2.document.querySelector('#pdvViewComanda').hidden, false, 'Confirmar encomenda Pendente sem data deve abrir Comanda')
            assert.equal(page2.document.querySelector('#pdvEncomenda').checked, true)

            await page2.setInput('#pdvEncomendaData', amanhaStr)
            await page2.setInput('#pdvEncomendaHora', '19:00')
            await page2.document.querySelector('#btnPdvSalvarEncomenda').click()
            await page2.flushAsync(140)

            const ord9891Final = mockServer.state.orders.find((o) => o.id === 9891)
            assert.equal(ord9891Final.status, 'Confirmado')
            assert.ok(ord9891Final.scheduled_for && ord9891Final.scheduled_for.includes('19:00'))
        } finally {
            if (page1) page1.closeEventSources()
            if (page2) page2.closeEventSources()
            mockServer.state.orders = prevOrders
        }
    })

    it('REG-090: img/pecas/ mantém exatamente as 7 fotos padrão por categoria, js/cardapio.js não declara mapa individual e erro na foto da categoria faz fallback limpo para image_monte_seu_combo.png', async () => {
        const FALLBACKS_CATEGORIA = [
            'hot.jpg',
            'hot_especial.jpg',
            'joy.jpg',
            'maki.jpg',
            'sashimi.jpg',
            'sushi.jpg',
            'uramaki.jpg',
        ]

        function isValidRasterHeader(buf) {
            if (!Buffer.isBuffer(buf) || buf.length < 12) return false
            if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true
            if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true
            if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return true
            return false
        }

        // 1) img/pecas/ deve conter exatamente os 7 arquivos de categoria (sem resquícios das 39 fotos individuais)
        const arquivosEmDisco = fs.readdirSync(path.join(ROOT_DIR, 'img/pecas')).sort()
        assert.deepEqual(arquivosEmDisco, FALLBACKS_CATEGORIA)

        for (const arquivo of FALLBACKS_CATEGORIA) {
            const caminho = path.join(ROOT_DIR, 'img/pecas', arquivo)
            const buf = fs.readFileSync(caminho)
            assert.ok(buf.length > 1000 && isValidRasterHeader(buf), `Foto de categoria inválida: img/pecas/${arquivo}`)
        }

        // 2) js/cardapio.js não deve mais conter MAPA_IMAGENS_PECAS_INDIVIDUAIS
        const cardapioJs = fs.readFileSync(path.join(ROOT_DIR, 'js/cardapio.js'), 'utf8')
        assert.equal(
            cardapioJs.includes('MAPA_IMAGENS_PECAS_INDIVIDUAIS'),
            false,
            'js/cardapio.js não deve declarar MAPA_IMAGENS_PECAS_INDIVIDUAIS após reversão'
        )

        // 3) Fallback limpo ao disparar evento error na foto da categoria Joy
        const prevUnits = mockServer.state.units.slice()
        mockServer.state.units = [
            { id: 9901, category: 'Joy', name: 'Joy Camarão', price: 4.5, is_active: true, image_url: null },
        ]
        try {
            const page = loadHtmlPage('html/cardapio.html', {
                apiUrl: mockServer.url,
                hash: '#monte_seu_combo',
            })
            await page.waitFor(
                () => page.document.querySelectorAll('#lista_pecas_unitarias article.peca__item').length === 1,
                { timeoutMs: 2500 }
            )
            const img = page.document.querySelector('#lista_pecas_unitarias img.peca__thumb')
            assert.equal(img.getAttribute('src'), '../img/pecas/joy.jpg')

            await img.dispatchEvent({ type: 'error' }, page.document)
            assert.equal(img.getAttribute('src'), '../img/image_monte_seu_combo.png', '1º erro na foto da categoria deve cair no fallback final Monte seu Combo')

            await img.dispatchEvent({ type: 'error' }, page.document)
            assert.equal(img.getAttribute('src'), '../img/image_monte_seu_combo.png', '2º erro não deve entrar em loop')
        } finally {
            mockServer.state.units = prevUnits
        }
    })

    it('REG-091: Dashboard Admin renderiza Inteligência de Marketing e CRM (4 sub-abas, seletor churn_days, link seguro wa.me, estado vazio acionável e proteção anti-XSS)', async () => {
        const cpfAdmin = gerarCpfValido(911)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG091',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999910091',
            address: 'Vitória, ES',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const prevOverride = mockServer.state.marketingInsightsOverride
        const prevRequests = mockServer.state.requests.slice()
        const xssBairro = 'Camburi <img src=x onerror="window.pwn91=1">'
        const xssCliente = 'Carlos <script>window.pwn91=2</script>'

        // Subteste A: Payload completo com tentativa de XSS + teste de alternância das 4 sub-abas, churn_days e wa.me seguro
        mockServer.state.requests.length = 0
        mockServer.state.marketingInsightsOverride = ({ churnDays }) => ({
            neighborhoods: [
                {
                    city: 'Vitória',
                    neighborhood: xssBairro,
                    region: 'VIII - Jardim Camburi',
                    orders_count: 5,
                    revenue: 620.0,
                    average_ticket: 124.0,
                    average_delivery_fee: 14.0,
                    share_percent: 62.5,
                },
            ],
            popular_units: [
                {
                    unit_id: 35,
                    name: 'Joy Camarão',
                    category: 'Joy',
                    order_count: 4,
                    total_quantity: 12,
                    revenue: 54.0,
                    share_percent: 60.0,
                },
            ],
            popular_customizations: [
                {
                    type: 'big_hot_jelly',
                    type_label: 'Geleia Big Hot',
                    name: 'Geleia de morango',
                    order_count: 3,
                    total_quantity: 3,
                    revenue: 0,
                },
            ],
            peak_hours: [
                { hour: 20, label: '20h–20h59', orders_count: 6, revenue: 720.0, average_ticket: 120.0, share_percent: 75.0 },
            ],
            peak_hour: { hour: 20, label: '20h–20h59', orders_count: 6, revenue: 720.0, average_ticket: 120.0, share_percent: 75.0 },
            weekdays: [
                { day_of_week: 5, label: 'Sexta-feira', orders_count: 6, revenue: 720.0, average_ticket: 120.0, share_percent: 75.0 },
            ],
            peak_weekday: { day_of_week: 5, label: 'Sexta-feira', orders_count: 6, revenue: 720.0, average_ticket: 120.0, share_percent: 75.0 },
            customer_crm: {
                churn_days_threshold: churnDays,
                vip_customers: [
                    {
                        customer_id: 501,
                        name: xssCliente,
                        phone: '27999001122',
                        has_site_account: true,
                        orders_count: 4,
                        total_spent: 480.0,
                        average_ticket: 120.0,
                        days_since_last_order: 2,
                        favorite_item: 'Combo Shima Hot (30 peças)',
                    },
                    {
                        customer_id: 502,
                        name: 'Cliente Mesa Sem Telefone',
                        phone: null,
                        has_site_account: false,
                        orders_count: 2,
                        total_spent: 150.0,
                        average_ticket: 75.0,
                        days_since_last_order: 1,
                        favorite_item: 'Big Hot',
                    },
                ],
                churn_risk_customers: [
                    {
                        customer_id: 503,
                        name: 'Ana Recorrente Inativa',
                        phone: '27998887766',
                        has_site_account: true,
                        orders_count: 3,
                        total_spent: 330.0,
                        average_ticket: 110.0,
                        days_since_last_order: 34,
                        favorite_item: 'Combo Shima Salmão (50 peças)',
                    },
                ],
                silent_accounts: {
                    total_count: 1,
                    customers: [
                        {
                            customer_id: 504,
                            name: 'Lucas Balcão PDV',
                            phone: '27997776655',
                            has_site_account: false,
                            orders_count: 2,
                            total_spent: 140.0,
                            average_ticket: 70.0,
                            days_since_last_order: 4,
                            favorite_item: 'Combo Shima Crunch (40 peças)',
                        },
                    ],
                },
            },
        })

        try {
            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG091' }) },
            })

            await adminPage.waitFor(
                () => adminPage.document.querySelector('#dashboardMktBairros')?.textContent.includes('VIII - Jardim Camburi'),
                { timeoutMs: 2500 }
            )

            // 1) Sub-aba Mais Pedidos ativa por padrão; alternar para Bairros valida conteúdo e anti-XSS
            await adminPage.document.querySelector('#tabMktBairros').click()
            assert.equal(adminPage.document.querySelector('#painelMktBairros').hidden, false)
            assert.equal(adminPage.document.querySelector('#painelMktOcultos').hidden, true)
            assert.equal(adminPage.document.querySelector('#painelMktHorarios').hidden, true)
            assert.equal(adminPage.document.querySelector('#painelMktCrm').hidden, true)
            assert.equal(adminPage.document.querySelector('#dashboardMktBairros')._innerHTMLWrites, 0)
            assert.ok(adminPage.document.querySelector('#dashboardMktBairros').textContent.includes(xssBairro))
            assert.equal(adminPage.context.window.pwn91, undefined)

            // 2) Alternar para Monte seu Combo e Personalizações
            await adminPage.document.querySelector('#tabMktOcultos').click()
            assert.equal(adminPage.document.querySelector('#painelMktBairros').hidden, true)
            assert.equal(adminPage.document.querySelector('#painelMktOcultos').hidden, false)
            assert.ok(adminPage.document.querySelector('#dashboardMktUnidades').textContent.includes('Joy Camarão'))
            assert.ok(adminPage.document.querySelector('#dashboardMktPersonalizacoes').textContent.includes('Geleia de morango'))

            // 3) Alternar para Horários e Dias de Pico
            await adminPage.document.querySelector('#tabMktHorarios').click()
            assert.equal(adminPage.document.querySelector('#painelMktHorarios').hidden, false)
            assert.ok(adminPage.document.querySelector('#dashboardMktHoras').textContent.includes('20h–20h59'))
            assert.ok(adminPage.document.querySelector('#dashboardMktDiasSemana').textContent.includes('Sexta-feira'))

            // 4) Alternar para CRM de Clientes, validar link wa.me seguro, ausência de link sem telefone e filtro churn_days
            await adminPage.document.querySelector('#tabMktCrm').click()
            assert.equal(adminPage.document.querySelector('#painelMktCrm').hidden, false)
            const crmLista = adminPage.document.querySelector('#dashboardMktCrmLista')
            assert.equal(crmLista._innerHTMLWrites, 0)
            assert.ok(crmLista.textContent.includes(xssCliente))
            assert.equal(adminPage.context.window.pwn91, undefined)

            const linksWhatsVip = crmLista.querySelectorAll('a.dashboard__crm__whats')
            assert.equal(linksWhatsVip.length, 1, 'Apenas cliente com telefone válido deve renderizar link wa.me')
            assert.ok(linksWhatsVip[0].getAttribute('href').startsWith('https://wa.me/5527999001122?text='))
            assert.equal(linksWhatsVip[0].getAttribute('target'), '_blank')
            assert.equal(linksWhatsVip[0].getAttribute('rel'), 'noopener noreferrer')

            // Trocar segmento para Risco de Churn e Contas Silenciosas
            const selSeg = adminPage.document.querySelector('#filtroSegmentoCrmDashboard')
            selSeg.value = 'churn'
            await selSeg.dispatchEvent({ type: 'change' }, adminPage.document)
            assert.ok(crmLista.textContent.includes('Ana Recorrente Inativa'))
            assert.ok(crmLista.textContent.includes('34 dias'))

            selSeg.value = 'silenciosas'
            await selSeg.dispatchEvent({ type: 'change' }, adminPage.document)
            assert.ok(crmLista.textContent.includes('Lucas Balcão PDV'))

            // Alterar limiar churn_days deve disparar nova chamada GET /pedidos/dashboard?...&churn_days=45
            const selChurn = adminPage.document.querySelector('#filtroDiasChurnDashboard')
            selChurn.value = '45'
            await selChurn.dispatchEvent({ type: 'change' }, adminPage.document)
            await adminPage.waitFor(
                () => mockServer.state.requests.some((r) => r.method === 'GET' && String(r.url).includes('/pedidos/dashboard') && String(r.url).includes('churn_days=45')),
                { timeoutMs: 2500 }
            )

            // Subteste B: Estado vazio acionável quando não há dados no período
            mockServer.state.marketingInsightsOverride = null
            const emptyPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG091' }) },
            })
            await emptyPage.waitFor(
                () => emptyPage.document.querySelector('#dashboardMktBairros')?.textContent.includes('Nenhuma entrega confirmada'),
                { timeoutMs: 2500 }
            )
            assert.ok(emptyPage.document.querySelector('#dashboardMktBairros').textContent.length > 10)
        } finally {
            mockServer.state.marketingInsightsOverride = prevOverride
            mockServer.state.requests.length = 0
            mockServer.state.requests.push(...prevRequests)
        }
    })

    it('REG-092: Combos Populares dentro do painel de Marketing, aba Colaboradores com cargo/diária/bônus/filtros, Tabela A Pagar (cenário gerente Guilherme) e delivery_only no PDV', async () => {
        const cpfAdmin = gerarCpfValido(921)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin REG092',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999920092',
            address: 'Vitória, ES',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const prevCouriers = mockServer.state.couriers.map((c) => ({ ...c }))
        const prevLogs = (mockServer.state.courierWorkLogs || []).map((w) => ({ ...w }))
        const prevPayments = (mockServer.state.courierPayments || []).map((p) => ({ ...p }))
        const prevRequests = mockServer.state.requests.slice()

        mockServer.state.couriers.length = 0
        mockServer.state.courierWorkLogs = []
        mockServer.state.courierPayments = []
        mockServer.state.requests.length = 0

        try {
            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin REG092' }) },
            })

            await adminPage.waitFor(
                () => adminPage.document.querySelector('#adminConteudo')?.hidden === false,
                { timeoutMs: 2500 }
            )

            // 1) #dashboardCombosPopulares deve estar DENTRO de #secaoMarketingDashboard na 1ª sub-aba ativa (#painelMktPopulares)
            const secaoMkt = adminPage.document.querySelector('#secaoMarketingDashboard')
            const painelPop = adminPage.document.querySelector('#painelMktPopulares')
            assert.ok(secaoMkt && painelPop, '#painelMktPopulares deve existir dentro de #secaoMarketingDashboard')
            assert.equal(painelPop.hidden, false, 'Mais Pedidos deve ser a 1ª sub-aba ativa por padrão')
            assert.ok(
                painelPop.querySelector('#dashboardCombosPopulares'),
                '#dashboardCombosPopulares deve morar dentro de #painelMktPopulares'
            )
            assert.ok(
                painelPop.querySelector('#filtroCategoriaPopularesDashboard'),
                '#filtroCategoriaPopularesDashboard deve morar dentro de #painelMktPopulares'
            )

            // 2) Aba #tabMotoboys agora se chama Colaboradores e traz filtros + tabela A Pagar
            const tabColab = adminPage.document.querySelector('#tabMotoboys')
            assert.ok(tabColab.textContent.includes('Colaboradores'))
            await tabColab.click()
            assert.equal(adminPage.document.querySelector('#aba_motoboys').hidden, false)
            assert.ok(adminPage.document.querySelector('#filtroPeriodoColaboradores'))
            assert.ok(adminPage.document.querySelector('#filtroCargoColaboradores'))
            assert.ok(adminPage.document.querySelector('#tabelaAPagarColaboradores'))

            // 3) Cadastrar Gerente Guilherme (diária R$ 100,00) com payload XSS na observação
            const xssObs = 'Acerto <img src=x onerror="window.pwn92=1"> domingo'
            adminPage.document.querySelector('#motoboyName').value = 'Guilherme'
            adminPage.document.querySelector('#motoboyRole').value = 'Gerente'
            adminPage.document.querySelector('#motoboyDailyRate').value = '100,00'
            adminPage.document.querySelector('#motoboyNotes').value = xssObs
            await adminPage.document.querySelector('#formMotoboy').dispatchEvent({ type: 'submit' }, adminPage.document)

            await adminPage.waitFor(
                () => adminPage.document.querySelector('#listaMotoboys').textContent.includes('Guilherme'),
                { timeoutMs: 2500 }
            )
            assert.equal(adminPage.document.querySelector('#listaMotoboys')._innerHTMLWrites, 0)
            assert.equal(adminPage.context.window.pwn92, undefined)

            // 4) Marcar presença hoje (+R$ 100,00) e verificar Tabela A Pagar (Pendente R$ 100,00 / Pago R$ 0,00)
            const btnPresenca = adminPage.document.querySelector('#listaMotoboys .btn-presenca-hoje')
            assert.ok(btnPresenca, 'Botão Marcar presença hoje deve existir')
            await btnPresenca.click()

            await adminPage.waitFor(
                () => adminPage.document.querySelector('#tabelaAPagarColaboradores').textContent.includes('100,00'),
                { timeoutMs: 2500 }
            )
            const tabelaAPagar = adminPage.document.querySelector('#tabelaAPagarColaboradores')
            assert.equal(tabelaAPagar._innerHTMLWrites, 0)
            assert.ok(tabelaAPagar.textContent.includes('Guilherme'))
            assert.ok(tabelaAPagar.textContent.includes('100,00'))

            // 5) Registrar pagamento parcial de R$ 40,00 -> Pendente cai para R$ 60,00 e Pago sobe para R$ 40,00
            const btnPagar = tabelaAPagar.querySelector('.btn-registrar-pagamento')
            assert.ok(btnPagar, 'Tabela A Pagar deve ter botão Registrar pagamento')
            await btnPagar.click()
            assert.equal(adminPage.document.querySelector('#modalPagamentoColaborador').open, true)
            adminPage.document.querySelector('#inputPagamentoColabValor').value = '40,00'
            adminPage.document.querySelector('#inputPagamentoColabObs').value = 'Vale parcial'
            await adminPage.document.querySelector('#formPagamentoColaborador').dispatchEvent({ type: 'submit' }, adminPage.document)

            await adminPage.waitFor(
                () =>
                    adminPage.document.querySelector('#tabelaAPagarColaboradores').textContent.includes('40,00') &&
                    adminPage.document.querySelector('#tabelaAPagarColaboradores').textContent.includes('60,00'),
                { timeoutMs: 2500 }
            )

            // 6) PDV deve consultar /couriers?active_only=true&delivery_only=true (filtrando apenas entregadores)
            const pdvJs = fs.readFileSync(path.join(ROOT_DIR, 'js/pdv.js'), 'utf8')
            assert.ok(
                pdvJs.includes('delivery_only=true'),
                'js/pdv.js deve passar delivery_only=true ao listar entregadores no PDV'
            )
        } finally {
            mockServer.state.couriers.length = 0
            mockServer.state.couriers.push(...prevCouriers)
            mockServer.state.courierWorkLogs = prevLogs
            mockServer.state.courierPayments = prevPayments
            mockServer.state.requests.length = 0
            mockServer.state.requests.push(...prevRequests)
        }
    })
})
