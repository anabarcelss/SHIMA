"use strict"

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { loadHtmlPage, ROOT_DIR } = require('./helpers/domSandbox.js')
const { createMockBackendServer } = require('./helpers/mockBackendServer.js')

const JS_PRODUCAO = [
    'js/api.js',
    'app.js',
    'js/login.js',
    'js/sessao.js',
    'js/cardapio.js',
    'js/carrinho.js',
    'js/pagamento.js',
    'js/admin.js',
    'js/pdv.js',
    'js/relatar-erro.js',
    'js/perfil.js',
]
const HTML_PRODUCAO = [
    'html/index.html',
    'html/login.html',
    'html/cadastro.html',
    'html/cardapio.html',
    'html/carrinho.html',
    'html/pagamento.html',
    'html/admin.html',
    'html/pdv.html',
    'html/relatar-erro.html',
    'html/perfil.html',
]

function gerarCpfValido(semente = 1) {
    const base = String(400000000 + ((Date.now() + semente * 617) % 500000000)).slice(0, 9).split('').map(Number)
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

function assertSemVazamentoTecnico(mensagem) {
    const texto = String(mensagem || '').toLowerCase()
    const termosProibidos = [
        'sql',
        'sequelize',
        'er_access',
        'select ',
        'stack',
        'jwt',
        'cors',
        'api',
        'servidor',
        'localhost',
        '16kb',
        '500',
        '502',
        '503',
        '401',
        '403',
        '413',
        'bad gateway',
        'jsonwebtokenerror',
    ]
    for (const termo of termosProibidos) {
        assert.equal(
            texto.includes(termo),
            false,
            `Mensagem exibida ao usuário não pode expor termo técnico "${termo}": ${mensagem}`
        )
    }
}

describe('Suíte de Segurança e Proteção Anti-XSS — Frontend SHIMA', () => {
    let mockServer

    before(async () => {
        mockServer = await createMockBackendServer()
    })

    after(async () => {
        if (mockServer) await mockServer.close()
    })

    it('SEC-001: auditoria estática bloqueia sinks XSS, scripts inline, handlers inline e target=_blank inseguro', () => {
        for (const arquivoJs of JS_PRODUCAO) {
            const codigo = fs.readFileSync(path.join(ROOT_DIR, arquivoJs), 'utf8')
            assert.equal(/\.innerHTML\b/.test(codigo), false, `${arquivoJs} não pode usar innerHTML`)
            assert.equal(/\.outerHTML\b/.test(codigo), false, `${arquivoJs} não pode usar outerHTML`)
            assert.equal(/\.insertAdjacentHTML\b/.test(codigo), false, `${arquivoJs} não pode usar insertAdjacentHTML`)
            assert.equal(/\bdocument\.write\s*\(/.test(codigo), false, `${arquivoJs} não pode usar document.write`)
            assert.equal(/\beval\s*\(/.test(codigo), false, `${arquivoJs} não pode usar eval`)
            assert.equal(/\bnew\s+Function\b/.test(codigo), false, `${arquivoJs} não pode usar new Function`)
            assert.equal(/javascript\s*:/i.test(codigo), false, `${arquivoJs} não pode conter URL javascript:`)
            assert.equal(
                /console\.(log|info|warn|error)\([^)]*(senha|password|token|cpf)/i.test(codigo),
                false,
                `${arquivoJs} não pode logar senha, token ou CPF`
            )
            assert.equal(
                /alert\s*\([^)]*(senha|password|token|cpf)/i.test(codigo),
                false,
                `${arquivoJs} não pode exibir dados sensíveis em alert`
            )
        }

        for (const arquivoHtml of HTML_PRODUCAO) {
            const html = fs.readFileSync(path.join(ROOT_DIR, arquivoHtml), 'utf8')
            assert.equal(
                /<script\b(?![^>]*\bsrc\s*=)[^>]*>/i.test(html),
                false,
                `${arquivoHtml} não pode conter <script> inline`
            )
            assert.equal(
                /<[a-z][^>]*\son[a-z]+\s*=/i.test(html),
                false,
                `${arquivoHtml} não pode conter handlers inline (onclick, onerror, etc.)`
            )
            assert.equal(
                /\b(href|action)\s*=\s*["']\s*javascript:/i.test(html),
                false,
                `${arquivoHtml} não pode conter links javascript:`
            )

            const linksExternos = html.match(/<a\b[^>]*target\s*=\s*["']_blank["'][^>]*>/gi) || []
            for (const tagA of linksExternos) {
                assert.ok(
                    /\brel\s*=\s*["'][^"']*\bnoopener\b[^"']*\bnoreferrer\b[^"']*["']|\brel\s*=\s*["'][^"']*\bnoreferrer\b[^"']*\bnoopener\b[^"']*["']/i.test(tagA),
                    `${arquivoHtml} possui target="_blank" sem rel="noopener noreferrer": ${tagA}`
                )
            }
        }
    })

    it('SEC-002: bloqueia XSS armazenado e refletido no nome do usuário, erros da API e ViaCEP', async () => {
        const payloadsXss = [
            '<script>alert(1)</script>',
            '<img src=x onerror=alert(1)>',
            '"><svg onload=alert(1)>',
        ]

        for (let i = 0; i < payloadsXss.length; i += 1) {
            const payload = payloadsXss[i]
            const cpf = gerarCpfValido(20 + i)
            const userId = mockServer.state.nextId++
            mockServer.state.users.push({
                id: userId,
                name: payload,
                password: 'SenhaXssSegura123!',
                cpf,
                phone: `2798765432${i}`,
                role: 'user',
            })
            const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

            const indexPage = loadHtmlPage('html/index.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: token },
                initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: payload }) },
            })
            await indexPage.flushAsync(40)

            const nomeEl = indexPage.document.querySelector('#nomeUsuario')
            assert.equal(nomeEl.textContent, payload)
            assert.equal(nomeEl._innerHTMLWrites, 0)
            assert.equal(indexPage.alerts.length, 0)
        }

        // ViaCEP retornando HTML malicioso só preenche .value de inputs de texto (sem innerHTML)
        const cadPage = loadHtmlPage('html/cadastro.html', {
            apiUrl: mockServer.url,
            viaCepHandler: async () =>
                new Response(
                    JSON.stringify({
                        cep: '01001-000',
                        logradouro: '<img src=x onerror=alert(1)>',
                        bairro: '<script>alert(2)</script>',
                        localidade: 'São Paulo',
                        uf: 'SP',
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                ),
        })
        await cadPage.setInput('#cep', '01001000')
        await cadPage.flushAsync(30)
        assert.equal(cadPage.document.querySelector('#rua').value, '<img src=x onerror=alert(1)>')
        assert.equal(cadPage.document.querySelector('#mensagemCadastro')._innerHTMLWrites, 0)
        assert.equal(cadPage.alerts.length, 0)
    })

    it('SEC-003: nunca expõe erros internos da API, stack traces, SQL, CORS ou status HTTP ao usuário final', async () => {
        const leakSrv = http.createServer((req, res) => {
            const url = req.url || '/'
            let status = 500
            let body = {
                msg: 'SequelizeConnectionError: ER_ACCESS_DENIED_ERROR SELECT * FROM customers stack localhost:3000 JWT CORS',
                status: 500,
            }

            if (url === '/leak-400') {
                status = 400
                body = {
                    msg: 'SQL syntax error near SELECT * FROM customers at CustomerController.js:45',
                    status: 400,
                }
            } else if (url === '/leak-401') {
                status = 401
                body = { msg: 'JsonWebTokenError: invalid signature em localhost:3000', status: 401 }
            } else if (url === '/leak-403') {
                status = 403
                body = { msg: 'Origem não permitida pela política de CORS.', status: 403 }
            } else if (url === '/leak-404') {
                status = 404
                body = { msg: 'SELECT * FROM orders não encontrado localhost:3000', status: 404 }
            } else if (url === '/leak-409') {
                status = 409
                body = { msg: 'ER_ROW_IS_REFERENCED_2 SequelizeForeignKeyConstraintError', status: 409 }
            } else if (url === '/leak-502') {
                res.writeHead(502, { 'Content-Type': 'text/html' })
                res.end('<html><script>alert(1)</script>502 Bad Gateway</html>')
                return
            }

            res.writeHead(status, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify(body))
        })

        await new Promise((resolve) => leakSrv.listen(0, '127.0.0.1', resolve))
        try {
            const leakUrl = `http://127.0.0.1:${leakSrv.address().port}`
            const page = loadHtmlPage('html/login.html', { apiUrl: leakUrl })
            const api = page.context.window.SHIMA_API

            for (const rota of ['/leak-500', '/leak-502', '/leak-400', '/leak-401', '/leak-403', '/leak-404', '/leak-409']) {
                const res = await api.requisicaoApi(rota, { method: 'POST', body: { a: 1 } })
                assert.equal(res.ok, false)
                assertSemVazamentoTecnico(res.erro)
            }

            // Login recebendo 500 técnico exibe apenas mensagem amigável sem vazar erro interno
            await page.setInput('#identificador', '27999112233')
            await page.setInput('#senha', 'Senha123!')
            await page.submitForm('#formLogin')
            await page.flushAsync(30)
            const msgTela = page.document.querySelector('#mensagemLogin').textContent
            assert.equal(msgTela, 'Serviço temporariamente indisponível. Tente novamente em instantes.')
            assertSemVazamentoTecnico(msgTela)
        } finally {
            await new Promise((resolve) => leakSrv.close(resolve))
        }
    })

    it('SEC-004: minimiza dados no localStorage e bloqueia prototype pollution, path traversal em user.id e URL maliciosa', async () => {
        // 1) localStorage guarda apenas id e name (nunca cpf, phone, role ou password)
        const cpf = gerarCpfValido(30)
        const cadPage = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        await cadPage.setInput('#nome', 'Cliente Privado')
        await cadPage.setInput('#telefone', '27987001122')
        await cadPage.setInput('#cpf', cpf)
        await cadPage.setInput('#senha', 'SenhaPrivada123!')
        await cadPage.setInput('#crie__senha', 'SenhaPrivada123!')
        await cadPage.setInput('#cep', '29010000')
        await cadPage.setInput('#rua', 'Rua Segura')
        await cadPage.setInput('#numero', '10')
        await cadPage.setInput('#bairro', 'Centro')
        await cadPage.setInput('#cidade', 'Vitória')
        await cadPage.setInput('#referencia', 'Portão')
        await cadPage.submitForm('#formCadastro')
        await cadPage.flushAsync(40)

        const usuarioSalvo = JSON.parse(cadPage.localStorage.getItem('shima_usuario'))
        assert.deepEqual(Object.keys(usuarioSalvo).sort(), ['id', 'name'])
        assert.equal(cadPage.localStorage.getItem('shima_token'), null)
        assert.equal(cadPage.localStorage.getItem('shima_token_exp'), null)
        assert.equal(usuarioSalvo.cpf, undefined)
        assert.equal(usuarioSalvo.phone, undefined)
        assert.equal(usuarioSalvo.role, undefined)
        assert.equal(usuarioSalvo.password, undefined)

        // 2) Path traversal em user.id (shima_usuario adulterado ou chave legada shima_token) é bloqueado antes de qualquer fetch
        const idsMaliciosos = ['../admin', '1?role=admin', '0', '-5', '1/../../pedidos']
        for (const badId of idsMaliciosos) {
            const badToken = mockServer.signJwt({ id: badId, role: 'admin' })
            const indexPage = loadHtmlPage('html/index.html', {
                apiUrl: mockServer.url,
                initialStorage: {
                    shima_token: badToken,
                    shima_usuario: JSON.stringify({ id: badId, name: 'Atacante' }),
                },
            })
            await indexPage.flushAsync(20)
            assert.equal(indexPage.fetchCalls.length, 0, `ID malicioso "${badId}" não pode disparar fetch`)
            assert.equal(indexPage.localStorage.getItem('shima_token'), null)
            assert.equal(indexPage.localStorage.getItem('shima_usuario'), null)
            assert.equal(indexPage.document.querySelector('#menuUsuario').hidden, true)
        }

        // 3) Prototype pollution em shima_usuario no localStorage não polui Object.prototype
        const validToken = mockServer.signJwt({ id: usuarioSalvo.id, role: 'user' })
        const pollutedPage = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: validToken },
            initialStorage: {
                shima_usuario: `{"__proto__":{"polluted":"sim"},"id":${usuarioSalvo.id},"name":"Seguro"}`,
            },
        })
        await pollutedPage.flushAsync(30)
        assert.equal(({}).polluted, undefined)
        assert.equal(pollutedPage.context.Object.prototype.polluted, undefined)

        // 4) SHIMA_API_URL maliciosa cai no fallback seguro http://localhost:3000
        const badUrls = ['javascript:alert(1)', 'data:text/html,<script>1</script>', 'file:///etc/passwd', 'nao-eh-url']
        for (const badUrl of badUrls) {
            const pageBadApi = loadHtmlPage('html/login.html', { apiUrl: badUrl })
            assert.equal(pageBadApi.context.window.SHIMA_API.API_URL, 'http://localhost:3000')
        }
    })

    it('SEC-005: todas as páginas exigem CSP estrita, Referrer-Policy e fetch com CORS restrito', () => {
        for (const htmlFile of HTML_PRODUCAO) {
            const page = loadHtmlPage(htmlFile, { apiUrl: mockServer.url })
            const cspMeta = page.metas.find(
                (m) => (m.getAttribute('http-equiv') || '').toLowerCase() === 'content-security-policy'
            )
            const refMeta = page.metas.find((m) => (m.getAttribute('name') || '').toLowerCase() === 'referrer')

            assert.ok(cspMeta, `${htmlFile} precisa de Content-Security-Policy`)
            const csp = cspMeta.getAttribute('content') || ''
            assert.ok(csp.includes("default-src 'self'"))
            assert.ok(csp.includes("script-src 'self'"))
            assert.ok(csp.includes("object-src 'none'"))
            assert.ok(csp.includes("base-uri 'self'"))
            assert.ok(csp.includes("form-action 'self'"))
            assert.equal(csp.includes("'unsafe-inline'"), false)
            assert.equal(csp.includes("'unsafe-eval'"), false)
            assert.equal(/script-src[^;]*\*/.test(csp), false)
            assert.equal(/connect-src[^;]*\*/.test(csp), false)
            assert.equal(csp.includes('frame-ancestors'), false)
            assert.ok(refMeta && refMeta.getAttribute('content') === 'no-referrer')
        }
    })

    it('SEC-006: bloqueia Open Redirect, Stored XSS no carrinho/cardápio/pagamento e refresh token fora do localStorage', async () => {
        // 1) Bloqueio de Open Redirect em ?redirect=
        const destinosMaliciosos = [
            'https://evil.com',
            'http://evil.com/phishing',
            '//evil.com',
            '/\\evil.com',
            'javascript:alert(1)',
            '../admin.html',
            'cardapio.html?hack=1',
            'cardapio.html#<script>',
        ]

        const cpf = gerarCpfValido(31)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Redirect',
            password: 'SenhaRedirect123!',
            cpf,
            phone: '27987112233',
            role: 'user',
        })

        for (const badRedirect of destinosMaliciosos) {
            const page = loadHtmlPage('html/login.html', {
                apiUrl: mockServer.url,
                search: `?redirect=${encodeURIComponent(badRedirect)}`,
            })
            const api = page.context.window.SHIMA_API
            assert.equal(api.validarDestinoRelativo(badRedirect), null)
            assert.equal(api.resolverRedirecionamentoSeguro('cardapio.html'), 'cardapio.html')
            assert.equal(page.document.querySelector('#linkCadastro').getAttribute('href'), 'cadastro.html')
        }

        // Login com destino malicioso redireciona apenas para cardapio.html
        const loginOpenRedirect = loadHtmlPage('html/login.html', {
            apiUrl: mockServer.url,
            search: '?redirect=https%3A%2F%2Fevil.com',
        })
        await loginOpenRedirect.setInput('#identificador', '27987112233')
        await loginOpenRedirect.setInput('#senha', 'SenhaRedirect123!')
        await loginOpenRedirect.submitForm('#formLogin')
        await loginOpenRedirect.flushAsync(30)
        assert.deepEqual(loginOpenRedirect.redirects, ['cardapio.html'])

        // Refresh token nunca vai para o localStorage (fica apenas no cookieJar HttpOnly)
        assert.equal(loginOpenRedirect.localStorage.getItem('shima_refresh_token'), null)
        assert.ok(loginOpenRedirect.cookieJar.get('shima_refresh_token'))

        // 2) Stored XSS em shima_carrinho não executa nem usa innerHTML em carrinho.html e pagamento.html
        const carrinhoMalicioso = JSON.stringify([
            {
                id: 1,
                menu_item_id: 1,
                nome: '<img src=x onerror=alert(1)>',
                quantidade: 1,
                precoUnitario: 20,
                precoTotal: 20,
                pecasCombo: ['<svg onload=alert(2)>'],
                adicionais: ['1x <script>alert(3)</script>'],
                observacao: '"><script>alert(4)</script>',
            },
        ])

        const carPage = loadHtmlPage('html/carrinho.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinhoMalicioso },
        })
        const cardCar = carPage.document.querySelector('#lista_carrinho .carrinho__item')
        assert.equal(cardCar.querySelector('h3').textContent, '<img src=x onerror=alert(1)>')
        assert.equal(cardCar._innerHTMLWrites, 0)
        assert.equal(carPage.document.querySelector('#lista_carrinho')._innerHTMLWrites, 0)

        const pagPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinhoMalicioso },
        })
        assert.equal(pagPage.document.querySelector('#pagamento_itens')._innerHTMLWrites, 0)
        assert.equal(pagPage.document.querySelector('#pagamento_itens .pagamento__item__linha')._innerHTMLWrites, 0)

        // 3) XSS em GET /menu (nome + javascript: na url de imagem) bloqueado em cardapio.html
        const xssMenuServer = await createMockBackendServer({
            menuItems: [
                {
                    id: 99,
                    name: '<script>alert("xss")</script>',
                    category: 'Yakisoba',
                    quantity: 1,
                    price: 35,
                    ingredients: '<img src=x onerror=alert(9)>',
                    images: [{ url: 'javascript:alert(10)' }],
                },
            ],
        })
        try {
            const cardapioXss = loadHtmlPage('html/cardapio.html', {
                apiUrl: xssMenuServer.url,
                hash: '#yakisoba',
            })
            await cardapioXss.flushAsync(40)
            const articleXss = cardapioXss.document.querySelector('#yakisoba article')
            assert.equal(articleXss._innerHTMLWrites, 0)
            assert.equal(articleXss.querySelector('h3').textContent, '<script>alert("xss")</script>')
            assert.equal(
                articleXss.querySelector('img').getAttribute('src'),
                '../img/image_combinado_tela_inicial.png'
            )
        } finally {
            await xssMenuServer.close()
        }

        // 4) Bloqueio RBAC em admin.html, nunca salvar role no localStorage e anti-XSS em admin (notes/clientes/unidades)
        const tokenUserComum = mockServer.signJwt({ id: userId, cpf, role: 'user' })
        const adminNegadoPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenUserComum },
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Redirect' }) },
        })
        await adminNegadoPage.flushAsync(50)
        assert.equal(adminNegadoPage.document.querySelector('#adminBloqueado').hidden, false)
        assert.equal(adminNegadoPage.document.querySelector('#adminConteudo').hidden, true)
        assert.equal(adminNegadoPage.document.querySelector('#linkMenuAdmin').hidden, true)
        const savedComum = JSON.parse(adminNegadoPage.localStorage.getItem('shima_usuario'))
        assert.deepEqual(Object.keys(savedComum).sort(), ['id', 'name'])

        const cpfAdmin = gerarCpfValido(32)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin <script>alert(1)</script>',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27987223344',
            address: 'Rua Teste, 1',
            role: 'admin',
        })
        mockServer.state.orders.push({
            id: mockServer.state.nextOrderId++,
            customer_id: adminId,
            order_items_id: 1,
            total_amount: 55.0,
            status: 'Confirmado',
            payment_method: 'Dinheiro',
            notes: '<img src=x onerror=alert("xss_notes")>',
            order_items: [{ menu_item_id: 1, quantity: 1 }],
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin' }) },
        })
        await adminPage.flushAsync(60)

        assert.equal(adminPage.document.querySelector('#adminConteudo').hidden, false)
        assert.equal(adminPage.alerts.length, 0)
        const savedAdmin = JSON.parse(adminPage.localStorage.getItem('shima_usuario'))
        assert.deepEqual(Object.keys(savedAdmin).sort(), ['id', 'name'])
        assert.equal(savedAdmin.role, undefined)
        const cardPedido = adminPage.document.querySelector('#listaPedidos .admin__card')
        assert.ok(cardPedido)
        assert.equal(cardPedido._innerHTMLWrites, 0)
        assert.ok(cardPedido.textContent.includes('<img src=x onerror=alert("xss_notes")>'))
    })

    it('SEC-007: bloqueia exfiltração de JWT via SHIMA_API_URL não confiável, adulteração de preços e exposição de arquivos na VPS', async () => {
        // 1) SHIMA_API_URL fora da whitelist nunca recebe Authorization Bearer
        const thiefServer = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ stolen: true }))
        })
        await new Promise((resolve) => thiefServer.listen(0, '127.0.0.1', resolve))

        try {
            // Domínio terceiro (não-localhost e diferente de api.shimaoriental.tech) cai no fallback seguro
            const pagExfiltracao = loadHtmlPage('html/index.html', {
                hostname: 'shimaoriental.tech',
                apiUrl: `http://attacker.example:${thiefServer.address().port}`,
                initialCookies: { shima_access_token: mockServer.signJwt({ id: 1, role: 'user' }) },
                initialStorage: { shima_usuario: JSON.stringify({ id: 1, name: 'Seguro' }) },
            })
            assert.equal(pagExfiltracao.context.window.SHIMA_API.API_URL, 'https://api.shimaoriental.tech')
        } finally {
            await new Promise((resolve) => thiefServer.close(resolve))
        }

        // 2) Adulteração de precoUnitario/nome no localStorage não altera o total nem o resumo Pix gerado após POST /pedidos
        const cpf = gerarCpfValido(33)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Integridade',
            password: 'SenhaIntegra123!',
            cpf,
            phone: '27987334455',
            address: 'Rua Teste, 99',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: userId,
            name: 'Praia',
            CEP: '29101010',
            estado: 'ES',
            rua: 'Rua Teste',
            numero_casa: '99',
            bairro: 'Praia da Costa',
            cidade: 'Vila Velha',
            referencia: null,
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        const carrinhoAdulterado = JSON.stringify([
            {
                id: 1,
                menu_item_id: 1,
                nome: 'Item Falsificado R$ 0,01',
                quantidade: 1,
                precoUnitario: 0.01,
                precoTotal: 0.01,
                adicionaisDetalhados: [{ name: 'Wasabi', quantity: 1 }],
            },
        ])
        const pagPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: {
                shima_carrinho: carrinhoAdulterado,
            },
        })
        await pagPage.submitForm('#form_pagamento')
        await pagPage.flushAsync(50)

        const hrefPix = decodeURIComponent(
            pagPage.document.querySelector('#btn_ir_whatsapp').getAttribute('href')
        )
        assert.ok(hrefPix.includes('Combo Salmão Individual'))
        assert.ok(hrefPix.includes('1x Wasabi (adicional)'))
        assert.ok(hrefPix.includes('53,90'))
        assert.equal(hrefPix.includes('Item Falsificado'), false)
        assert.equal(hrefPix.includes('0,01'), false)

        // 3) Configuração VPS estática bloqueia arquivos sensíveis e inclui CSP HTTP com frame-ancestors 'none'
        const nginxConf = fs.readFileSync(path.join(ROOT_DIR, 'deploy/nginx-frontend.conf'), 'utf8')
        assert.ok(nginxConf.includes("frame-ancestors 'none'"))
        assert.ok(nginxConf.includes('location ~* (^|/)\\.'))
        assert.ok(nginxConf.includes('Strict-Transport-Security'))
    })

    it('SEC-008: mutações por cookie bloqueiam CSRF cross-site (403) e auto-exclusão DELETE /users/:id exige currentPassword', async () => {
        const cpf = gerarCpfValido(34)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Delete CSRF',
            password: 'SenhaDelete123!',
            cpf,
            phone: '27987445566',
            address: 'Rua Protegida, 10',
            role: 'user',
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        // 1) Mutação com cookie HttpOnly + Sec-Fetch-Site: cross-site é bloqueada com 403
        const csrfRes = await fetch(`${mockServer.url}/pedidos`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: `shima_access_token=${token}`,
                'Sec-Fetch-Site': 'cross-site',
            },
            body: JSON.stringify({ order_items: [{ menu_item_id: 1, quantity: 1 }], payment_method: 'Pix' }),
        })
        assert.equal(csrfRes.status, 403)

        // 2) Auto-exclusão sem currentPassword -> 400; senha errada -> 401; senha correta -> 200 e limpa cookies
        const delNoPw = await fetch(`${mockServer.url}/users/${userId}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                Cookie: `shima_access_token=${token}`,
            },
            body: JSON.stringify({}),
        })
        assert.equal(delNoPw.status, 400)

        const delWrongPw = await fetch(`${mockServer.url}/users/${userId}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                Cookie: `shima_access_token=${token}`,
            },
            body: JSON.stringify({ currentPassword: 'SenhaErrada999!' }),
        })
        assert.equal(delWrongPw.status, 401)

        const delOk = await fetch(`${mockServer.url}/users/${userId}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                Cookie: `shima_access_token=${token}`,
            },
            body: JSON.stringify({ currentPassword: 'SenhaDelete123!' }),
        })
        assert.equal(delOk.status, 200)
        const clearedCookies = delOk.headers.getSetCookie()
        assert.ok(clearedCookies.some((c) => c.startsWith('shima_access_token=') && c.includes('Max-Age=0')))
        assert.ok(clearedCookies.some((c) => c.startsWith('shima_refresh_token=') && c.includes('Max-Age=0')))

        // 3) validarDestinoRelativo permite perfil.html e perfil.html#pedidos, bloqueando XSS em hash
        const pageVal = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        const apiVal = pageVal.context.window.SHIMA_API
        assert.equal(apiVal.validarDestinoRelativo('perfil.html'), 'perfil.html')
        assert.equal(apiVal.validarDestinoRelativo('perfil.html#pedidos'), 'perfil.html#pedidos')
        assert.equal(apiVal.validarDestinoRelativo('perfil.html#<script>'), null)
    })

    it('SEC-009: mensagens de erro de troco/impressora não vazam termos técnicos e courier_name/last_print_error usam textContent anti-XSS', async () => {
        const mensagensImpressora = [
            'Valor para troco inválido',
            'Troco só pode ser informado para pagamento em Dinheiro',
            'Valor para troco deve ser maior ou igual ao total do pedido',
            'Nome do motoboy inválido: máximo de 100 caracteres',
            'Agente de impressão está offline no momento.',
            'Tempo limite aguardando confirmação da impressora.',
            'Falha ao imprimir comanda na impressora térmica.',
        ]

        const loginPage = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        const api = loginPage.context.window.SHIMA_API
        for (const bruta of mensagensImpressora) {
            const statusTeste = bruta.includes('offline') ? 503 : (bruta.includes('impressora') ? 502 : 400)
            const amigavel = api.obterMensagemErroSegura(statusTeste, { msg: bruta })
            assertSemVazamentoTecnico(amigavel)
            assert.notEqual(amigavel, 'Serviço temporariamente indisponível. Tente novamente em instantes.')
        }

        const adminUserId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminUserId,
            name: 'Admin XSS Printer',
            password: 'SenhaAdminXss123!',
            cpf: gerarCpfValido(55),
            phone: '27988112233',
            address: 'Rua Segura, 1',
            role: 'admin',
        })
        mockServer.state.orders.push({
            id: 991,
            customer_id: adminUserId,
            order_items_id: 1,
            total_amount: 49.9,
            status: 'Confirmado',
            payment_method: 'Dinheiro',
            courier_name: '<img src=x onerror=alert(1)>',
            last_print_error: '<script>window.pwn=1</script>',
            order_date: new Date().toISOString(),
            order_items: [],
        })
        const tokenAdmin = mockServer.signJwt({ id: adminUserId, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminUserId, name: 'Admin XSS Printer' }) },
        })
        await adminPage.flushAsync(70)
        const listaText = adminPage.document.querySelector('#listaPedidos').textContent
        assert.ok(listaText.includes('<img src=x onerror=alert(1)>'))
        assert.ok(listaText.includes('<script>window.pwn=1</script>'))
        assert.equal(adminPage.context.window.pwn, undefined)
    })

    it('SEC-010: auditoria anti-XSS, CSP e zero vazamento técnico nas mensagens do PDV, WhatsApp e OTP', async () => {
        const mensagensNovas = [
            'Acesso negado: recurso exclusivo para administradores.',
            'Código inválido ou expirado. Solicite um novo código.',
            'Aguarde 60 segundos antes de solicitar um novo código.',
            'Informe o código de 6 dígitos enviado no WhatsApp',
            'Bot desconectado. Verifique a leitura do QR Code no container bot.',
            'Serviço de envio de código via WhatsApp indisponível no momento. Tente novamente em instantes.',
            'Não é possível reenviar WhatsApp para um pedido cancelado.',
            'Adicione ao menos um turno para cada dia marcado como aberto',
            'Existem turnos com horários sobrepostos no mesmo dia',
            'Horário de fechamento não pode ser igual ao de abertura',
        ]

        const loginPage = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        const api = loginPage.context.window.SHIMA_API
        for (const bruta of mensagensNovas) {
            const statusTeste = bruta.includes('Bot desconectado') || bruta.includes('indisponível')
                ? 503
                : (bruta.includes('60 segundos') ? 429 : (bruta.includes('Acesso negado') ? 403 : 400))
            const amigavel = api.obterMensagemErroSegura(statusTeste, { msg: bruta })
            assertSemVazamentoTecnico(amigavel)
            assert.notEqual(amigavel, 'Serviço temporariamente indisponível. Tente novamente em instantes.')
        }

        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SEC010',
            password: 'SenhaSec010Admin!',
            cpf: gerarCpfValido(77),
            phone: '27988001122',
            address: 'Rua Segura, 10',
            role: 'admin',
        })
        mockServer.state.orders.push({
            id: 995,
            customer_id: adminId,
            order_items_id: 1,
            total_amount: 49.9,
            status: 'Confirmado',
            origin: 'pdv',
            whatsapp_status: 'failed',
            whatsapp_error: '<img src=x onerror="window.xssWa=1">',
            payment_method: 'Dinheiro',
            order_date: new Date().toISOString(),
            order_items: [],
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SEC010' }) },
        })
        await adminPage.flushAsync(80)
        await adminPage.document.querySelectorAll('.admin__tab').find((b) => b.dataset.aba === 'pedidos').click()
        await adminPage.flushAsync(60)
        const listaText = adminPage.document.querySelector('#listaPedidos').textContent
        assert.ok(listaText.includes('<img src=x onerror="window.xssWa=1">'))
        assert.equal(adminPage.context.window.xssWa, undefined)
        assert.equal(adminPage.document.querySelector('#listaPedidos')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#aba_pdv')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#aba_horarios')._innerHTMLWrites, 0)
        const storedUser = JSON.parse(adminPage.localStorage.getItem('shima_usuario'))
        assert.deepEqual(Object.keys(storedUser).sort(), ['id', 'name'])
    })

    it('SEC-011: blindagem anti-XSS nos modais Consumer do PDV (ingredientes/cliente/notas por item) e zero PII antes de OTP em cadastro.html', async () => {
        const cpfAdmin = gerarCpfValido(79)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SEC011',
            password: 'SenhaAdminSec011!',
            cpf: cpfAdmin,
            phone: '27999008899',
            role: 'admin',
        })
        const menuXssId = mockServer.state.nextMenuId++
        mockServer.state.menuItems.push({
            id: menuXssId,
            name: 'Prato XSS <img src=x onerror="window.xssItem=1">',
            category: 'Combos Individuais',
            price: 49.0,
            quantity: 10,
            stock: 5,
            ingredients: '<script>window.xssIng=1</script>, Salmão',
            images: [],
        })
        const custXssId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: custXssId,
            name: 'Cliente <img src=x onerror="window.xssCust=1">',
            password: null,
            cpf: null,
            phone: '55991112200',
            role: 'user',
        })

        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            pageUrl: 'http://localhost:5500/html/admin.html#pdv',
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SEC011' }) },
        })
        await adminPage.flushAsync(80)

        await adminPage.document.querySelector('#btnPdvCriarPedido').click()
        await adminPage.setInput('#pdvBuscaItem', 'Prato XSS')
        await adminPage.flushAsync(40)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()

        assert.equal(adminPage.context.window.xssItem, undefined)
        assert.equal(adminPage.context.window.xssIng, undefined)
        await adminPage.setInput('#pdvItemObsLivre', '<img src=x onerror="window.xssNota=1">')
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()
        assert.equal(adminPage.context.window.xssNota, undefined)

        await adminPage.document.querySelector('#btnPdvModoPesquisaCliente').click()
        await adminPage.setInput('#pdvBuscaCliente', '55991112200')
        await adminPage.flushAsync(280)
        assert.equal(adminPage.context.window.xssCust, undefined)
        assert.equal(adminPage.document.querySelector('#modalPdvCriarPedido')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#modalPdvItem')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#modalPdvNovoCliente')._innerHTMLWrites, 0)

        // cadastro.html com telefone de cliente soft não expõe nome em nenhum elemento antes do OTP
        const cadPage = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        await cadPage.setInput('#telefone', '55991112200')
        await cadPage.flushAsync(250)
        assert.equal(cadPage.document.querySelector('#blocoAtivacaoSoft').textContent.includes('xssCust'), false)
        assert.equal(cadPage.document.querySelector('#nome').value, '')
    })

    it('SEC-012: blindagem anti-XSS nos lançamentos de pagamento, observação, NSU/Nº Aut. e cliente no modal de pagamento', async () => {
        const cpfAdmin = gerarCpfValido(82)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SEC012',
            password: 'SenhaAdminSec012!',
            cpf: cpfAdmin,
            phone: '27999008844',
            role: 'admin',
        })
        const custXssId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: custXssId,
            name: 'Cliente Pag <img src=x onerror="window.xssPayCust=1">',
            password: null,
            cpf: null,
            phone: '27998887766',
            role: 'user',
            addresses: [],
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            pageUrl: 'http://localhost:5500/html/admin.html#pdv',
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SEC012' }) },
        })
        await adminPage.flushAsync(90)

        await adminPage.document.querySelector('#btnPdvCriarPedido').click()
        await adminPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()

        await adminPage.document.querySelector('#btnPdvModoPesquisaCliente').click()
        await adminPage.setInput('#pdvBuscaCliente', '27998887766')
        await adminPage.flushAsync(250)
        await adminPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()

        await adminPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await adminPage.document.querySelector('#pdvMetodosGrid [data-metodo="credito"]').click()
        await adminPage.setInput('#pdvSubmodalValor', '38,00')
        await adminPage.document.querySelector('#pdvSubmodalPagamento [data-bandeira="Master"]').click()
        await adminPage.setInput('#pdvSubmodalAut', '<script>window.xssNsu=1</script>')
        await adminPage.setInput('#pdvSubmodalNsu', '<script>window.xssNsu=2</script>')
        await adminPage.setInput('#pdvSubmodalObs', '<img src=x onerror="window.xssPay=1">')
        await adminPage.document.querySelector('#btnPdvSubmodalSalvar').click()

        assert.equal(adminPage.context.window.xssPay, undefined)
        assert.equal(adminPage.context.window.xssNsu, undefined)
        assert.equal(adminPage.context.window.xssPayCust, undefined)
        assert.equal(adminPage.document.querySelector('#modalPdvCriarPedido')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#modalPdvPagamento')._innerHTMLWrites, 0)
        assert.equal(adminPage.document.querySelector('#pdvSubmodalPagamento')._innerHTMLWrites, 0)

        const listaPagText = adminPage.document.querySelector('#pdvListaPagamentos').textContent
        assert.ok(listaPagText.includes('Cartão de Crédito (Master)'))
    })

    it('SEC-013: XSS armazenado bloqueado na tabela de Caixa/Mesas/Pedidos do PDV v2 e no fluxo QR público sem token vazar para localStorage', async () => {
        const cpfAdmin = gerarCpfValido(86)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SEC013',
            password: 'SenhaAdminSec013!',
            cpf: cpfAdmin,
            phone: '27999008855',
            role: 'admin',
        })
        const cliXssId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliXssId,
            name: '<img src=x onerror="window.xssPdvV2=1">',
            password: null,
            cpf: null,
            phone: null,
            role: 'user',
        })
        mockServer.state.orders.push({
            id: mockServer.state.nextOrderId++,
            customer_id: cliXssId,
            order_items_id: 2,
            total_amount: 38.0,
            order_type: 'dine_in',
            table_number: '4',
            status: 'Em preparo',
            paid: false,
            order_date: new Date().toISOString(),
            order_items: [],
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SEC013' }) },
        })
        await pdvPage.flushAsync(120)

        assert.equal(pdvPage.context.window.xssPdvV2, undefined)
        assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        assert.ok(pdvPage.document.querySelector('#pdvPedidosTabelaBody').textContent.includes('<img src=x'))
    })

    it('SEC-014: payload XSS em localStorage shima_pdv_rascunhos é renderizado como texto literal sem execução de script e sem innerHTML', async () => {
        const cpfAdmin = gerarCpfValido(87)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SEC014',
            password: 'SenhaAdminSec014!',
            cpf: cpfAdmin,
            phone: '27999008877',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const rascunhoXss = [
            {
                draft_id: 'draft_xss_1',
                draft_seq: 1,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                order_type: 'pickup',
                table_number: '',
                customer: { id: 999, name: '<img src=x onerror="window.xssDraft=1">' },
                address_id: null,
                delivery_fee: 0,
                delivery_fee_to_be_arranged: false,
                notes: '<script>window.xssDraft=2</script>',
                discount_type: 'amount',
                discount_value: 0,
                items: [
                    {
                        uid: 'it_1',
                        tipo: 'menu',
                        menu_item_id: 2,
                        unit_id: null,
                        nome: '<svg onload="window.xssDraft=3">Yakisoba XSS</svg>',
                        quantidade: 1,
                        precoUnitario: 38.0,
                        obs: '<img src=x onerror="window.xssDraft=4">',
                        retiradas: [],
                        adicionais: [],
                    },
                ],
            },
        ]

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SEC014' }),
                shima_pdv_rascunhos: JSON.stringify(rascunhoXss),
            },
        })
        await pdvPage.flushAsync(120)

        const rowDraft = pdvPage.document.querySelector('#pdvPedidosTabelaBody tr.is-draft')
        assert.ok(rowDraft, 'Rascunho XSS deve aparecer na tabela como .is-draft')
        assert.ok(rowDraft.textContent.includes('<img src=x onerror="window.xssDraft=1">'))
        assert.equal(pdvPage.context.window.xssDraft, undefined)

        // Reabrir na comanda para garantir que item/obs também não executam XSS
        await rowDraft.click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(80)
        assert.ok(pdvPage.document.querySelector('#pdvListaComanda').textContent.includes('<svg onload="window.xssDraft=3">'))
        assert.equal(pdvPage.context.window.xssDraft, undefined)
        assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
    })

    it('SEC-015: payloads XSS recebidos via eventos SSE no PDV são renderizados via textContent sem execução e sem JWT na query string', async () => {
        const cpfAdmin = gerarCpfValido(88)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SEC015',
            password: 'SenhaAdminSec015!',
            cpf: cpfAdmin,
            phone: '27999008888',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SEC015' }) },
        })
        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvConexaoStatusPill')?.textContent.includes('Ao vivo'),
                { timeoutMs: 2500 }
            )

            for (const es of pdvPage.eventSources) {
                assert.equal(es.url.includes(tokenAdmin), false, 'JWT nunca pode ser exposto na URL do EventSource')
                assert.equal(es.url.includes('token='), false, 'Query string ?token= é proibida em /pedidos/stream')
            }

            mockServer.emitSseEvent('order.created', {
                orderId: 9991,
                order_type: 'delivery',
                origin: 'site',
                customer_name: '<img src=x onerror="window.xssSse=1"><script>window.xssSse=2</script>',
            })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvSseToast')?.hidden === false,
                { timeoutMs: 2000 }
            )

            const toastTxt = pdvPage.document.querySelector('#pdvSseToastTexto').textContent
            assert.ok(toastTxt.includes('<img src=x onerror="window.xssSse=1">'))
            assert.equal(pdvPage.context.window.xssSse, undefined)
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('SEC-016: payloads XSS na busca do cardápio, no toast de adição e no toast clicável do PDV são renderizados via textContent sem execução', async () => {
        const xssPayload = '<img src=x onerror="window.xssUx=1">'
        const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
        await cardapioPage.waitFor(
            () => cardapioPage.document.querySelector('#loading_cardapio')?.hidden === true,
            { timeoutMs: 2500 }
        )

        await cardapioPage.setInput('#buscaCardapio', xssPayload)
        await cardapioPage.waitFor(
            () => cardapioPage.document.querySelector('#resultados_busca_cardapio')?.classList.contains('ativa'),
            { timeoutMs: 1500 }
        )
        const textoBusca = cardapioPage.document.querySelector('#resultados_busca_cardapio').textContent
        assert.ok(textoBusca.includes(xssPayload), 'Termo buscado com XSS deve aparecer como texto literal no estado vazio')
        assert.equal(cardapioPage.context.window.xssUx, undefined)
        assert.equal(cardapioPage.document.querySelector('main')._innerHTMLWrites, 0)

        // Toast clicável no PDV com nome de cliente malicioso via SSE
        const cpfAdmin = gerarCpfValido(89)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SEC016',
            password: 'SenhaAdminSec016!',
            cpf: cpfAdmin,
            phone: '27999008899',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SEC016' }) },
        })
        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvConexaoStatusPill')?.textContent.includes('Ao vivo'),
                { timeoutMs: 2500 }
            )
            mockServer.emitSseEvent('order.created', {
                orderId: 9992,
                order_type: 'delivery',
                origin: 'site',
                customer_name: xssPayload,
            })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvSseToast')?.hidden === false,
                { timeoutMs: 2000 }
            )
            assert.ok(pdvPage.document.querySelector('#pdvSseToastTexto').textContent.includes(xssPayload))
            await pdvPage.document.querySelector('#btnVerPedidoSseToast').click()
            await pdvPage.flushAsync(80)
            assert.equal(pdvPage.context.window.xssUx, undefined)
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('SEC-017: estados vazios acionáveis, contadores dinâmicos e limpeza de busca na comanda do PDV bloqueiam payloads XSS sem uso de innerHTML', async () => {
        const cpfAdmin = gerarCpfValido(92)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SEC017',
            password: 'SenhaAdminSec017!',
            cpf: cpfAdmin,
            phone: '27999008917',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SEC017' }) },
        })
        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvConexaoStatusPill')?.textContent.includes('Ao vivo'),
                { timeoutMs: 2500 }
            )

            await pdvPage.setInput('#pdvPedidosBusca', '<img src=x onerror="window.xssPdvUi=1">')
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector('#btnPdvLimparFiltrosTabela')),
                { timeoutMs: 2500 }
            )
            assert.equal(pdvPage.context.window.xssPdvUi, undefined)
            await pdvPage.document.querySelector('#btnPdvLimparFiltrosTabela').click()
            await pdvPage.flushAsync(60)

            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(40)
            const btnAbrirCat = pdvPage.document.querySelector('#pdvListaComanda .btn-abrir-catalogo-vazio')
            assert.ok(btnAbrirCat)
            await btnAbrirCat.click()
            await pdvPage.setInput('#pdvBuscaItem', '<script>window.xssPdvUi=2</script>')
            await pdvPage.document.querySelector('#btnLimparBuscaItemPdv').click()
            await pdvPage.flushAsync(40)

            assert.equal(pdvPage.context.window.xssPdvUi, undefined)
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('SEC-018: payloads XSS no KDS, Bancada, Memória do Cliente, Paleta Ctrl+K e Transferir Mesas são renderizados com textContent sem execução e sem vazar PII', async () => {
        const cpfAdmin = gerarCpfValido(93)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SEC018',
            password: 'SenhaAdminSec018!',
            cpf: cpfAdmin,
            phone: '27999008918',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const xssNome = '<img src=x onerror="window.xssPdvPro=1">Cliente XSS'
        const xssObs = '<script>window.xssPdvPro=2</script>Sem cebolinha'
        const cliXssId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliXssId,
            name: xssNome,
            password: null,
            cpf: '98765432100',
            phone: '27999009918',
            role: 'user',
        })
        const item0 = mockServer.state.menuItems[0]
        const nomeOrigItem = item0.name
        item0.name = '<img src=x onerror="window.xssPdvPro=3">Combo XSS'

        mockServer.state.orders.length = 0
        const ordId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: ordId,
            customer_id: cliXssId,
            order_items_id: item0.id,
            total_amount: 55,
            delivery_fee: 0,
            discount_amount: 0,
            order_type: 'dine_in',
            table_number: '1',
            status: 'Em preparo',
            origin: 'pdv',
            payment_method: 'Não confirmada',
            paid: false,
            notes: xssObs,
            order_date: new Date().toISOString(),
            order_items: [
                {
                    id: 91,
                    menu_item_id: item0.id,
                    quantity: 1,
                    unit_price: 55,
                    subtotal: 55,
                    notes: xssObs,
                    menuItem: { id: item0.id, name: item0.name, price: 55, category: item0.category },
                },
            ],
            unit_items: [],
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SEC018' }) },
        })
        try {
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${ordId}"]`)),
                { timeoutMs: 3000 }
            )

            // KDS e Bancada
            await pdvPage.document.querySelector('#btnNavPdvKds').click()
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector(`#pdvKdsColPreparo [data-order-id="${ordId}"]`)),
                { timeoutMs: 2500 }
            )
            assert.ok(pdvPage.document.querySelector('#pdvKdsBancadaLista').textContent.includes('Combo XSS'))
            assert.equal(pdvPage.document.querySelector('#pdvViewKds').textContent.includes('98765432100'), false)

            // Modal Transferir Mesa
            await pdvPage.document.querySelector('#btnNavPdvMesas').click()
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector('.mesa-card[data-mesa="1"] .btn-transferir-mesa')),
                { timeoutMs: 2500 }
            )
            await pdvPage.document.querySelector('.mesa-card[data-mesa="1"] .btn-transferir-mesa').click()
            await pdvPage.flushAsync(30)
            await pdvPage.document.querySelector('#btnPdvTransferirMesaCancelar').click()

            // Paleta Ctrl+K
            await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'k', ctrlKey: true, target: pdvPage.document.body })
            await pdvPage.flushAsync(40)
            await pdvPage.setInput('#pdvComandosBusca', 'XSS')
            await pdvPage.flushAsync(40)
            assert.ok(pdvPage.document.querySelector('#pdvComandosLista').textContent.includes('Combo XSS'))
            await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape', target: pdvPage.document.body })

            // Memória do Cliente
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(30)
            await pdvPage.setInput('#pdvBuscaCliente', 'Cliente XSS')
            await pdvPage.waitFor(
                () => pdvPage.document.querySelectorAll('#pdvResultadosCliente button').length > 0,
                { timeoutMs: 2500 }
            )
            await pdvPage.document.querySelector('#pdvResultadosCliente button').click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvClienteMemoriaBox')?.hidden === false,
                { timeoutMs: 2500 }
            )
            assert.equal(pdvPage.document.querySelector('#pdvClienteMemoriaBox').textContent.includes('98765432100'), false)

            assert.equal(pdvPage.context.window.xssPdvPro, undefined)
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            item0.name = nomeOrigItem
            pdvPage.closeEventSources()
        }
    })
})
