"use strict"

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { loadHtmlPage, ROOT_DIR } = require('./helpers/domSandbox.js')
const { createMockBackendServer } = require('./helpers/mockBackendServer.js')

function gerarCpfValido(semente = 1) {
    const base = String(100000000 + ((Date.now() + semente * 313) % 800000000)).slice(0, 9).split('').map(Number)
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

function viaCepSucesso(cepEsperado = '01001000') {
    return async (url) => {
        if (url.includes(cepEsperado)) {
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
    }
}

describe('Testes de Integração — Fluxos Frontend SHIMA ↔ API Backend', () => {
    let mockServer

    before(async () => {
        mockServer = await createMockBackendServer()
    })

    after(async () => {
        if (mockServer) await mockServer.close()
    })

    it('deve validar preflight CORS com origem do Live Server (http://127.0.0.1:5500) e headers do backend', async () => {
        const preflight = await fetch(`${mockServer.url}/register`, {
            method: 'OPTIONS',
            headers: {
                Origin: 'http://127.0.0.1:5500',
                'Access-Control-Request-Method': 'POST',
                'Access-Control-Request-Headers': 'content-type, authorization',
            },
        })
        assert.equal(preflight.status, 204)
        assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5500')
        assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true')

        const badHeader = await fetch(`${mockServer.url}/login`, {
            method: 'OPTIONS',
            headers: {
                Origin: 'http://127.0.0.1:5500',
                'Access-Control-Request-Method': 'POST',
                'Access-Control-Request-Headers': 'x-custom-hack',
            },
        })
        assert.equal(badHeader.status, 403)
    })

    it('deve cadastrar cliente com máscaras, ViaCEP, Sem número?, auto-login e manter access token apenas em memória/cookie HttpOnly', async () => {
        const cpfValido = gerarCpfValido(1)
        const page = loadHtmlPage('html/cadastro.html', {
            apiUrl: mockServer.url,
            viaCepHandler: viaCepSucesso('01001000'),
        })

        await page.setInput('#nome', 'Ana Barcelos')
        await page.setInput('#telefone', '27996458193')
        assert.equal(page.document.querySelector('#telefone').value, '(27) 99645-8193')

        await page.setInput('#cpf', cpfValido)
        assert.equal(
            page.document.querySelector('#cpf').value,
            `${cpfValido.slice(0, 3)}.${cpfValido.slice(3, 6)}.${cpfValido.slice(6, 9)}-${cpfValido.slice(9)}`
        )

        await page.setInput('#senha', 'SenhaForte123!')
        await page.setInput('#crie__senha', 'SenhaForte123!')

        await page.setInput('#cep', '01001000')
        assert.equal(page.document.querySelector('#cep').value, '01001-000')
        await page.flushAsync(30)

        assert.equal(page.document.querySelector('#es').value, 'SP')
        assert.equal(page.document.querySelector('#rua').value, 'Praça da Sé')
        assert.equal(page.document.querySelector('#bairro').value, 'Sé')
        assert.equal(page.document.querySelector('#cidade').value, 'São Paulo')

        await page.document.querySelector('#btnSemNumero').click()
        assert.equal(page.document.querySelector('#numero').value, 'S/N')
        assert.equal(page.document.querySelector('#numero').readOnly, true)

        await page.setInput('#referencia', 'Em frente ao metrô')
        await page.submitForm('#formCadastro')
        await page.flushAsync(30)

        const reqs = mockServer.state.requests
        const regReq = reqs.find((r) => r.method === 'POST' && r.path === '/register')
        const loginReq = reqs.find((r) => r.method === 'POST' && r.path === '/login')
        assert.ok(regReq, 'Deve enviar POST /register')
        assert.ok(loginReq, 'Deve fazer auto-login POST /login após 201')

        assert.equal(regReq.body.cpf, cpfValido)
        assert.equal(regReq.body.phone, '27996458193')
        assert.equal(regReq.body.address.CEP, '01001000')
        assert.equal(regReq.body.address.estado, 'SP')
        assert.equal(regReq.body.address.numero_casa, 'S/N')

        const tokenMemoria = page.context.window.SHIMA_API.buscarToken()
        const usuarioSalvo = JSON.parse(page.localStorage.getItem('shima_usuario'))
        assert.ok(tokenMemoria)
        assert.equal(page.localStorage.getItem('shima_token'), null)
        assert.equal(page.localStorage.getItem('shima_token_exp'), null)
        assert.ok(page.cookieJar.get('shima_access_token'))
        assert.ok(page.cookieJar.get('shima_refresh_token'))
        assert.equal(usuarioSalvo.name, 'Ana Barcelos')
        assert.equal(usuarioSalvo.password, undefined)
        assert.equal(usuarioSalvo.cpf, undefined)
        assert.equal(usuarioSalvo.phone, undefined)
        assert.equal(usuarioSalvo.role, undefined)
        assert.deepEqual(page.redirects, ['cardapio.html'])
    })

    it('deve autenticar via WhatsApp (com máscara e DDI 55) e via CPF em login.html usando cookies HttpOnly sem gravar JWT no localStorage', async () => {
        const cpfCliente = gerarCpfValido(2)
        const telCliente = '55988776655'
        mockServer.state.users.push({
            id: mockServer.state.nextId++,
            name: 'Cliente Login',
            password: 'SenhaLogin123!',
            cpf: cpfCliente,
            phone: telCliente,
            role: 'user',
        })

        // 1) Login por WhatsApp com DDD 55 + DDI +55
        const loginWpp = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        await loginWpp.setInput('#identificador', '+55 (55) 98877-6655')
        assert.equal(loginWpp.document.querySelector('#identificador').value, '(55) 98877-6655')
        await loginWpp.setInput('#senha', 'SenhaLogin123!')
        loginWpp.document.querySelector('#manter').checked = true
        await loginWpp.submitForm('#formLogin')
        await loginWpp.flushAsync(30)

        const wppReq = mockServer.state.requests[mockServer.state.requests.length - 1]
        assert.equal(wppReq.path, '/login')
        assert.deepEqual(wppReq.body, { phone: '55988776655', password: 'SenhaLogin123!', rememberMe: true })
        assert.ok(loginWpp.context.window.SHIMA_API.buscarToken())
        assert.equal(loginWpp.localStorage.getItem('shima_token'), null)
        assert.equal(loginWpp.localStorage.getItem('shima_token_exp'), null)
        assert.equal(loginWpp.localStorage.getItem('shima_manter_conectado'), 'true')
        assert.ok(loginWpp.cookieJar.get('shima_access_token'))
        assert.ok(loginWpp.cookieJar.get('shima_refresh_token'))
        assert.deepEqual(loginWpp.redirects, ['cardapio.html'])

        // 2) Alternar para CPF e autenticar com CPF mascarado
        const loginCpf = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        await loginCpf.document.querySelector('#btnTipoCpf').click()
        assert.equal(loginCpf.document.querySelector('#labelIdentificador').textContent, 'CPF *')
        assert.equal(loginCpf.document.querySelector('#identificador').placeholder, '000.000.000-00')

        await loginCpf.setInput('#identificador', cpfCliente)
        assert.equal(
            loginCpf.document.querySelector('#identificador').value,
            `${cpfCliente.slice(0, 3)}.${cpfCliente.slice(3, 6)}.${cpfCliente.slice(6, 9)}-${cpfCliente.slice(9)}`
        )
        await loginCpf.setInput('#senha', 'SenhaLogin123!')
        await loginCpf.submitForm('#formLogin')
        await loginCpf.flushAsync(30)

        const cpfReq = mockServer.state.requests[mockServer.state.requests.length - 1]
        assert.deepEqual(cpfReq.body, { cpf: cpfCliente, password: 'SenhaLogin123!', rememberMe: false })
        assert.ok(loginCpf.context.window.SHIMA_API.buscarToken())
        assert.equal(loginCpf.localStorage.getItem('shima_token'), null)
        assert.equal(loginCpf.localStorage.getItem('shima_manter_conectado'), 'false')
        assert.ok(loginCpf.cookieJar.get('shima_access_token'))
        assert.ok(loginCpf.cookieJar.get('shima_refresh_token'))
        assert.deepEqual(loginCpf.redirects, ['cardapio.html'])
    })

    it('deve exibir botão com nome do usuário em index.html, abrir menu Perfil/Pedidos/Sair e limpar sessão ao sair', async () => {
        const cpf = gerarCpfValido(3)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Lucas Shima',
            password: 'SenhaUser123!',
            cpf,
            phone: '27988112233',
            role: 'user',
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        const page = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: userId, name: 'Lucas Shima' }),
                shima_manter_conectado: 'true',
            },
        })
        await page.flushAsync(40)

        const authReq = mockServer.state.requests.find(
            (r) => r.method === 'GET' && r.path === `/users/${userId}`
        )
        assert.ok(authReq, 'Deve consultar GET /users/:id autenticando pelo cookie HttpOnly')
        assert.ok(String(authReq.headers.cookie || '').includes(`shima_access_token=${token}`))

        const btnPedirAgora = page.document.querySelector('#btnPedirAgora')
        const menuUsuario = page.document.querySelector('#menuUsuario')
        const nomeUsuario = page.document.querySelector('#nomeUsuario')
        const dropdown = page.document.querySelector('#dropdownUsuario')
        const aviso = page.document.querySelector('#avisoMenuUsuario')

        assert.equal(btnPedirAgora.hidden, true)
        assert.equal(menuUsuario.hidden, false)
        assert.equal(nomeUsuario.textContent, 'Lucas Shima')

        await page.document.querySelector('#btnUsuario').click()
        assert.equal(dropdown.hidden, false)

        await page.document.querySelector('#btnMenuPerfil').click()
        assert.deepEqual(page.redirects, ['perfil.html'])

        await page.document.querySelector('#btnMenuPedidos').click()
        assert.deepEqual(page.redirects, ['perfil.html', 'perfil.html#pedidos'])

        await page.document.querySelector('#btnMenuSair').click()
        await page.flushAsync(30)
        assert.equal(page.localStorage.getItem('shima_token'), null)
        assert.equal(page.localStorage.getItem('shima_token_exp'), null)
        assert.equal(page.localStorage.getItem('shima_usuario'), null)
        assert.equal(page.localStorage.getItem('shima_manter_conectado'), null)
        assert.equal(menuUsuario.hidden, true)
        assert.equal(btnPedirAgora.hidden, false)
    })

    it('deve tratar erros 400 (duplicidade), 401 (login inválido), 413, 429 (RateLimit) e API offline', async () => {
        const cpfExistente = gerarCpfValido(4)
        mockServer.state.users.push({
            id: mockServer.state.nextId++,
            name: 'Existente',
            password: 'SenhaValida123!',
            cpf: cpfExistente,
            phone: '27988440011',
            role: 'user',
        })

        // 400 - Telefone já cadastrado no /register
        const cadDup = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        await cadDup.setInput('#nome', 'Outro Cliente')
        await cadDup.setInput('#telefone', '27988440011')
        await cadDup.setInput('#cpf', gerarCpfValido(5))
        await cadDup.setInput('#senha', 'SenhaValida123!')
        await cadDup.setInput('#crie__senha', 'SenhaValida123!')
        await cadDup.setInput('#cep', '29010000')
        await cadDup.setInput('#rua', 'Rua Teste')
        await cadDup.setInput('#numero', '10')
        await cadDup.setInput('#bairro', 'Centro')
        await cadDup.setInput('#cidade', 'Vitória')
        await cadDup.setInput('#referencia', 'Casa')
        await cadDup.submitForm('#formCadastro')
        await cadDup.flushAsync(30)
        assert.equal(cadDup.document.querySelector('#mensagemCadastro').textContent, 'Telefone já cadastrado.')

        // 401 - Credenciais incorretas no /login (mensagem genérica segura sem detalhar API/servidor)
        const loginErr = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        await loginErr.setInput('#identificador', '27988440011')
        await loginErr.setInput('#senha', 'SenhaErrada123!')
        await loginErr.submitForm('#formLogin')
        await loginErr.flushAsync(30)
        assert.equal(
            loginErr.document.querySelector('#mensagemLogin').textContent,
            'Dados de acesso inválidos. Confira suas informações e tente novamente.'
        )

        // 413 - Payload longo bloqueado sem expor termos técnicos (16kb/API/servidor)
        const cadGrande = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        await cadGrande.setInput('#nome', 'A'.repeat(17000))
        await cadGrande.setInput('#telefone', '27988440022')
        await cadGrande.setInput('#cpf', gerarCpfValido(6))
        await cadGrande.setInput('#senha', 'SenhaValida123!')
        await cadGrande.setInput('#crie__senha', 'SenhaValida123!')
        await cadGrande.setInput('#cep', '29010000')
        await cadGrande.setInput('#rua', 'Rua Teste')
        await cadGrande.setInput('#numero', '10')
        await cadGrande.setInput('#bairro', 'Centro')
        await cadGrande.setInput('#cidade', 'Vitória')
        await cadGrande.setInput('#referencia', 'Casa')
        await cadGrande.submitForm('#formCadastro')
        await cadGrande.flushAsync(20)
        const msg413 = cadGrande.document.querySelector('#mensagemCadastro').textContent
        assert.equal(msg413, 'Os dados informados são muito longos. Revise os campos e tente novamente.')
        assert.equal(msg413.includes('16kb'), false)

        // 429 - Rate limit usando RateLimit-Reset
        mockServer.state.forceRateLimitRemaining = 0
        mockServer.state.rateLimitResetSeconds = 120
        try {
            const login429 = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
            await login429.setInput('#identificador', '27988440011')
            await login429.setInput('#senha', 'SenhaValida123!')
            await login429.submitForm('#formLogin')
            await login429.flushAsync(30)
            const msg429 = login429.document.querySelector('#mensagemLogin').textContent
            assert.ok(msg429.includes('Muitas tentativas'))
            assert.ok(msg429.includes('2 min'))
        } finally {
            mockServer.state.forceRateLimitRemaining = null
        }

        // Falha de conexão sem vazar termos de API/servidor/CORS
        const loginOffline = loadHtmlPage('html/login.html', { apiUrl: 'http://127.0.0.1:1' })
        await loginOffline.setInput('#identificador', '27988440011')
        await loginOffline.setInput('#senha', 'SenhaValida123!')
        await loginOffline.submitForm('#formLogin')
        await loginOffline.flushAsync(40)
        const msgOffline = loginOffline.document.querySelector('#mensagemLogin').textContent
        assert.equal(msgOffline, 'Não foi possível conectar no momento. Verifique sua internet e tente novamente.')
        assert.equal(/api|servidor|cors/i.test(msgOffline), false)
    })

    it('deve renovar sessão após expiração de 15 min via cookie HttpOnly, repetir 401 automaticamente e revogar em POST /logout', async () => {
        const cpf = gerarCpfValido(7)
        const phone = '27988990011'
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Refresh',
            password: 'SenhaRefresh123!',
            cpf,
            phone,
            role: 'user',
        })

        // 1) Login grava JWT de 15 min e cookie HttpOnly no cookieJar
        const cookieJar = new Map()
        const loginPage = loadHtmlPage('html/login.html', {
            apiUrl: mockServer.url,
            cookieJar,
        })
        await loginPage.setInput('#identificador', phone)
        await loginPage.setInput('#senha', 'SenhaRefresh123!')
        loginPage.document.querySelector('#manter').checked = true
        await loginPage.submitForm('#formLogin')
        await loginPage.flushAsync(30)

        const cookieInicial = cookieJar.get('shima_refresh_token')
        assert.ok(cookieInicial)

        // 2) Passados 15 minutos, access cookie expira; ao abrir index.html, sessao.js renova pelo cookie HttpOnly de refresh
        const expiredToken = mockServer.signJwt({ id: userId, cpf, role: 'user' }, -60)
        cookieJar.set('shima_access_token', expiredToken)
        const indexPage = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            cookieJar,
            initialStorage: {
                shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Refresh' }),
                shima_manter_conectado: 'true',
            },
        })
        await indexPage.flushAsync(50)

        const novoToken = indexPage.context.window.SHIMA_API.buscarToken()
        assert.ok(novoToken && novoToken !== expiredToken)
        assert.equal(indexPage.localStorage.getItem('shima_token'), null)
        assert.equal(cookieJar.get('shima_access_token'), novoToken)
        assert.notEqual(cookieJar.get('shima_refresh_token'), cookieInicial, 'Refresh token deve rotacionar')
        assert.equal(indexPage.document.querySelector('#menuUsuario').hidden, false)
        assert.equal(indexPage.document.querySelector('#nomeUsuario').textContent, 'Cliente Refresh')

        // 3) Requisição protegida com JWT inválido em memória dispara retry automático após POST /refresh
        indexPage.context.window.SHIMA_API.salvarSessao(`${novoToken.slice(0, -4)}ZZZZ`)
        const resComRetry = await indexPage.context.window.SHIMA_API.requisicaoApi(`/users/${userId}`, {
            method: 'GET',
            comAuth: true,
        })
        assert.equal(resComRetry.ok, true)
        assert.equal(resComRetry.dados.name, 'Cliente Refresh')

        // 4) Sair chama POST /logout, revoga cookies HttpOnly e limpa memória/localStorage
        await indexPage.document.querySelector('#btnMenuSair').click()
        await indexPage.flushAsync(30)
        assert.equal(cookieJar.get('shima_access_token'), undefined)
        assert.equal(cookieJar.get('shima_refresh_token'), undefined)
        assert.equal(indexPage.context.window.SHIMA_API.buscarToken(), null)
        assert.equal(indexPage.localStorage.getItem('shima_token'), null)
        assert.equal(indexPage.document.querySelector('#btnPedirAgora').hidden, false)
    })

    it('deve liberar acesso direto ao cardápio em index.html, exibir login/cadastro no topo quando deslogado e exigir login ao realizar pedido', async () => {
        // 1) Deslogado sem cookie: links do cardápio apontam direto para cardapio.html e topo exibe login/cadastro
        const pageDeslogado = loadHtmlPage('html/index.html', { apiUrl: mockServer.url })
        await pageDeslogado.flushAsync(40)

        assert.equal(pageDeslogado.document.querySelector('#btnPedirAgora').hidden, false)
        assert.equal(pageDeslogado.document.querySelector('#btnEntrarTopo').getAttribute('href'), 'login.html')
        assert.equal(pageDeslogado.document.querySelector('#btnEntrarTopo').textContent, 'Pedir agora')
        assert.equal(pageDeslogado.document.querySelector('#btnCadastrarTopo'), null)
        assert.equal(
            pageDeslogado.document.querySelector('#btnAcessarCardapio').getAttribute('href'),
            'cardapio.html'
        )
        assert.equal(
            pageDeslogado.document.querySelector('#cardCombinados').getAttribute('href'),
            'cardapio.html#combos_individuais'
        )
        assert.equal(
            pageDeslogado.document.querySelector('#cardMonteSeuCombo').getAttribute('href'),
            'cardapio.html#monte_seu_combo'
        )
        assert.equal(
            pageDeslogado.document.querySelector('#cardYakisoba').getAttribute('href'),
            'cardapio.html#yakisoba'
        )

        // 2) Ao tentar ir para pagamento deslogado no carrinho, redireciona para login.html?redirect=pagamento.html
        const carrinhoDeslogado = loadHtmlPage('html/carrinho.html', {
            apiUrl: mockServer.url,
            initialStorage: {
                shima_carrinho: JSON.stringify([
                    { id: 1, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 },
                ]),
            },
        })
        await carrinhoDeslogado.document.querySelector('#btn_ir_pagamento').click()
        await carrinhoDeslogado.flushAsync(40)
        assert.deepEqual(carrinhoDeslogado.redirects, ['login.html?redirect=pagamento.html'])

        // 3) Ao entrar com ?redirect=pagamento.html, linkCadastro preserva destino e login segue para pagamento.html
        const cpf = gerarCpfValido(8)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Navegação',
            password: 'SenhaNav123!',
            cpf,
            phone: '27988776655',
            role: 'user',
        })
        const loginDestino = loadHtmlPage('html/login.html', {
            apiUrl: mockServer.url,
            search: '?redirect=pagamento.html',
        })
        assert.equal(
            loginDestino.document.querySelector('#linkCadastro').getAttribute('href'),
            'cadastro.html?redirect=pagamento.html'
        )
        await loginDestino.setInput('#identificador', '27988776655')
        await loginDestino.setInput('#senha', 'SenhaNav123!')
        await loginDestino.submitForm('#formLogin')
        await loginDestino.flushAsync(30)
        assert.deepEqual(loginDestino.redirects, ['pagamento.html'])

        // 4) Logado em index.html: bloco de login/cadastro oculta, menuUsuario aparece e links continuam apontando para o cardápio
        const pageLogado = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            cookieJar: loginDestino.cookieJar,
            initialStorage: { shima_usuario: loginDestino.localStorage.getItem('shima_usuario') },
        })
        await pageLogado.flushAsync(40)

        assert.equal(pageLogado.document.querySelector('#btnPedirAgora').hidden, true)
        assert.equal(pageLogado.document.querySelector('#menuUsuario').hidden, false)
        assert.equal(pageLogado.document.querySelector('#btnAcessarCardapio').getAttribute('href'), 'cardapio.html')
        assert.equal(
            pageLogado.document.querySelector('#cardCombinados').getAttribute('href'),
            'cardapio.html#combos_individuais'
        )
        assert.equal(
            pageLogado.document.querySelector('#cardMonteSeuCombo').getAttribute('href'),
            'cardapio.html#monte_seu_combo'
        )
        assert.equal(
            pageLogado.document.querySelector('#cardYakisoba').getAttribute('href'),
            'cardapio.html#yakisoba'
        )
    })

    it('deve abrir seção do hash em cardapio.html, montar combo e renderizar carrinho/pagamento sem innerHTML', async () => {
        const cardapioPage = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            hash: '#monte_seu_combo',
        })
        await cardapioPage.flushAsync(50)

        assert.equal(cardapioPage.document.querySelector('#monte_seu_combo').classList.contains('ativa'), true)
        assert.equal(cardapioPage.document.querySelector('#combos_individuais').classList.contains('ativa'), false)

        const cardsYakisoba = cardapioPage.document.querySelectorAll('#yakisoba article')
        assert.equal(cardsYakisoba.length, 1)
        assert.equal(cardsYakisoba[0].querySelector('h3').textContent, 'Yakisoba Clássico')
        assert.equal(cardsYakisoba[0]._innerHTMLWrites, 0)

        const pecas = cardapioPage.document.querySelectorAll('#lista_pecas_unitarias .peca__item')
        assert.equal(pecas.length, 2)
        await pecas[0].querySelector('.btn-mais').click()
        assert.ok(cardapioPage.document.querySelector('.monte__resumo span').textContent.includes('7,50'))

        await cardapioPage.document.querySelector('.monte__resumo button').click()
        assert.equal(cardapioPage.document.querySelector('#modal_adicionais').open, true)
        await cardapioPage.document.querySelector('#confirmar_adicionais').click()

        const carrinhoSalvo = JSON.parse(cardapioPage.localStorage.getItem('shima_carrinho'))
        assert.equal(carrinhoSalvo.length, 1)
        assert.equal(carrinhoSalvo[0].nome, 'Combo Personalizado')
        assert.deepEqual(carrinhoSalvo[0].pecasComboDetalhadas, [
            { unit_id: 1, name: 'Niguiri Salmão', quantity: 1 },
        ])

        const carrinhoPage = loadHtmlPage('html/carrinho.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: JSON.stringify(carrinhoSalvo) },
        })
        const itensCarrinho = carrinhoPage.document.querySelectorAll('#lista_carrinho .carrinho__item')
        assert.equal(itensCarrinho.length, 1)
        assert.equal(itensCarrinho[0].querySelector('h3').textContent, 'Combo Personalizado')
        assert.equal(itensCarrinho[0]._innerHTMLWrites, 0)

        const pagamentoPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: JSON.stringify(carrinhoSalvo) },
        })
        const linhasPag = pagamentoPage.document.querySelectorAll('#pagamento_itens .pagamento__item__linha')
        assert.equal(linhasPag.length, 1)
        assert.equal(linhasPag[0]._innerHTMLWrites, 0)
    })

    it('deve concluir checkout Dinheiro com acompanhar WhatsApp (bot) vs Pix pendente e exibir link Painel Admin apenas para admin', async () => {
        const cpfCliente = gerarCpfValido(9)
        const clienteId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: clienteId,
            name: 'Cliente Checkout',
            password: 'SenhaCheckout123!',
            cpf: cpfCliente,
            phone: '27988110022',
            address: 'Rua Teste, 100',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: clienteId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua Teste',
            numero_casa: '100',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: null,
        })
        const tokenCliente = mockServer.signJwt({ id: clienteId, cpf: cpfCliente, role: 'user' })

        // Usuário comum não vê Painel Admin em index.html
        const indexComum = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCliente },
            initialStorage: { shima_usuario: JSON.stringify({ id: clienteId, name: 'Cliente Checkout' }) },
        })
        await indexComum.flushAsync(40)
        assert.equal(indexComum.document.querySelector('#linkMenuAdmin').hidden, true)

        // 1) Dinheiro: auto-aceito Confirmado + botão acompanhar WhatsApp aciona POST /pedidos/:id/acompanhar-whatsapp
        const carrinhoDinheiro = [
            {
                id: 1,
                menu_item_id: 1,
                nome: 'Combo Salmão Individual',
                quantidade: 2,
                precoUnitario: 49.9,
                adicionais: ['1x Wasabi extra'],
                observacao: 'Caprichar no shoyu',
            },
        ]
        const pagDinheiro = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCliente },
            initialStorage: {
                shima_carrinho: JSON.stringify(carrinhoDinheiro),
            },
        })
        for (const r of pagDinheiro.document.querySelectorAll('input[name="metodo_pagamento"]')) {
            r.checked = r.value === 'Dinheiro'
        }
        await pagDinheiro.setInput('#valor_troco', 'R$ 150,00')
        await pagDinheiro.submitForm('#form_pagamento')
        await pagDinheiro.flushAsync(40)

        assert.equal(pagDinheiro.document.querySelector('#titulo_confirmacao').textContent, 'Pedido aceito e confirmado!')
        const btnAcompanhar = pagDinheiro.document.querySelector('#btn_acompanhar_whatsapp')
        assert.equal(btnAcompanhar.hidden, false)
        assert.equal(pagDinheiro.document.querySelector('#btn_ir_whatsapp').hidden, true)

        await btnAcompanhar.click()
        await pagDinheiro.flushAsync(40)
        assert.equal(
            pagDinheiro.document.querySelector('#mensagem_whatsapp_bot').textContent,
            'Resumo do pedido enviado para o seu WhatsApp pelo nosso bot!'
        )
        const ultimoEnvioBot = mockServer.state.sentOrders[mockServer.state.sentOrders.length - 1]
        assert.equal(ultimoEnvioBot.status, 'Confirmado')
        assert.ok(ultimoEnvioBot.notes.includes('Troco para: R$ 150,00'))
        assert.ok(ultimoEnvioBot.notes.includes('Caprichar no shoyu'))

        // 2) Pix: status Pendente + botão #btn_ir_whatsapp com resumo sem dados sensíveis
        const pagPix = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCliente },
            initialStorage: {
                shima_carrinho: JSON.stringify(carrinhoDinheiro),
            },
        })
        await pagPix.submitForm('#form_pagamento')
        await pagPix.flushAsync(40)
        assert.equal(pagPix.document.querySelector('#titulo_confirmacao').textContent, 'Pedido registrado! Aguardando Pix')
        assert.equal(pagPix.document.querySelector('#btn_acompanhar_whatsapp').hidden, true)
        const btnPixWpp = pagPix.document.querySelector('#btn_ir_whatsapp')
        assert.equal(btnPixWpp.hidden, false)
        const hrefPix = decodeURIComponent(btnPixWpp.getAttribute('href'))
        assert.ok(hrefPix.includes('Combo Salmão Individual'))
        assert.equal(hrefPix.includes(cpfCliente), false)
        assert.equal(hrefPix.includes('SenhaCheckout123!'), false)

        // 3) Admin vê #linkMenuAdmin em memória (sem role no localStorage) e some ao Sair
        const cpfAdmin = gerarCpfValido(10)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Shima',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27988220033',
            address: 'Av Principal, 1',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const indexAdmin = loadHtmlPage('html/index.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Shima' }) },
        })
        await indexAdmin.flushAsync(40)
        assert.equal(indexAdmin.document.querySelector('#linkMenuAdmin').hidden, false)
        const usuarioSalvo = JSON.parse(indexAdmin.localStorage.getItem('shima_usuario'))
        assert.equal(usuarioSalvo.role, undefined)

        await indexAdmin.document.querySelector('#btnMenuSair').click()
        await indexAdmin.flushAsync(30)
        assert.equal(indexAdmin.document.querySelector('#linkMenuAdmin').hidden, true)
    })

    it('deve gerenciar os 5 módulos de CRUD no painel admin.html e acionar bot no despacho/confirmação', async () => {
        const cpfAdmin = gerarCpfValido(11)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin CRUD',
            password: 'SenhaAdminCrud123!',
            cpf: cpfAdmin,
            phone: '27988330044',
            address: 'Rua Admin, 10',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const dispatchesAntes = mockServer.state.sentDispatches.length

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin CRUD' }) },
        })
        await adminPage.flushAsync(50)
        assert.equal(adminPage.document.querySelector('#adminConteudo').hidden, false)

        // 1) Pedidos: cria pedido Pix, confirma, despacha (bot) e exclui
        await adminPage.setInput('#pedidoCustomerId', String(adminId))
        await adminPage.setInput('#pedidoMenuItemId', '1')
        await adminPage.setInput('#pedidoQuantity', '1')
        await adminPage.setInput('#pedidoPaymentMethod', 'Pix')
        await adminPage.setInput('#pedidoStatus', 'Pendente')
        await adminPage.setInput('#pedidoNotes', 'Sem tarê')
        await adminPage.submitForm('#formPedido')
        await adminPage.flushAsync(40)

        const novoPedido = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.equal(novoPedido.status, 'Pendente')
        assert.equal(novoPedido.notes, 'Sem tarê')

        const cardNovo = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${novoPedido.id}`))
        const btnDespachar = cardNovo.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Despachar (WhatsApp)')
        await btnDespachar.click()
        await adminPage.flushAsync(40)
        assert.equal(mockServer.state.orders.find((o) => o.id === novoPedido.id).status, 'Saiu para entrega')
        assert.equal(mockServer.state.sentDispatches.length, dispatchesAntes + 1)

        // 2) Cardápio + Imagens
        await adminPage.setInput('#menuName', 'Sushi Especial Admin')
        await adminPage.setInput('#menuCategory', 'Combos Premium')
        await adminPage.setInput('#menuPrice', '79.90')
        await adminPage.setInput('#menuQuantity', '18')
        await adminPage.setInput('#menuStock', '15')
        await adminPage.setInput('#menuIngredients', 'Salmão e atum')
        await adminPage.setInput('#menuDescription', 'Combinado premium especial')
        await adminPage.submitForm('#formMenuItem')
        await adminPage.flushAsync(40)
        const novoPrato = mockServer.state.menuItems.find((m) => m.name === 'Sushi Especial Admin')
        assert.ok(novoPrato)

        await adminPage.setInput('#menuImageItemId', String(novoPrato.id))
        await adminPage.setInput('#menuImageUrlInput', '/img/sushi-admin.png')
        adminPage.document.querySelector('#menuImagePrimary').checked = true
        await adminPage.submitForm('#formMenuImage')
        await adminPage.flushAsync(40)
        assert.ok(mockServer.state.menuImages.some((img) => img.menu_item_id === novoPrato.id && img.is_primary))

        // 3) Peças Unitárias
        await adminPage.setInput('#unidadeName', 'Joy Salmão Admin')
        await adminPage.setInput('#unidadeCategory', 'Sushi')
        await adminPage.setInput('#unidadePrice', '8.50')
        await adminPage.submitForm('#formUnidade')
        await adminPage.flushAsync(40)
        const novaUnidade = mockServer.state.units.find((u) => u.name === 'Joy Salmão Admin')
        assert.ok(novaUnidade)

        // 4) Clientes e Endereços
        const cpfClienteNovo = gerarCpfValido(12)
        await adminPage.setInput('#clienteName', 'Cliente Criado Admin')
        await adminPage.setInput('#clienteCpf', cpfClienteNovo)
        await adminPage.setInput('#clientePhone', '27988449900')
        await adminPage.setInput('#clientePassword', 'SenhaCriada123!')
        await adminPage.setInput('#clienteRepeatPassword', 'SenhaCriada123!')
        await adminPage.setInput('#clienteCep', '29010000')
        await adminPage.setInput('#clienteEstado', 'ES')
        await adminPage.setInput('#clienteRua', 'Rua Nova')
        await adminPage.setInput('#clienteNumero', '22')
        await adminPage.setInput('#clienteBairro', 'Centro')
        await adminPage.setInput('#clienteCidade', 'Vitória')
        await adminPage.setInput('#clienteReferencia', 'Apto 2')
        await adminPage.submitForm('#formCliente')
        await adminPage.flushAsync(40)

        const clienteCriado = mockServer.state.users.find((u) => u.cpf === cpfClienteNovo)
        assert.ok(clienteCriado)
        assert.ok(
            adminPage.document
                .querySelector('#listaClientes')
                .textContent.includes('Cliente Criado Admin')
        )
        assert.equal(
            adminPage.document
                .querySelector('#listaClientes')
                .textContent.includes('SenhaCriada123!'),
            false
        )

        await adminPage.setInput('#enderecoCustomerId', String(clienteCriado.id))
        await adminPage.setInput('#enderecoCep', '29010010')
        await adminPage.setInput('#enderecoEstado', 'ES')
        await adminPage.setInput('#enderecoRua', 'Rua Secundária')
        await adminPage.setInput('#enderecoNumero', '99')
        await adminPage.setInput('#enderecoBairro', 'Praia do Canto')
        await adminPage.setInput('#enderecoCidade', 'Vitória')
        await adminPage.submitForm('#formEndereco')
        await adminPage.flushAsync(40)
        assert.ok(mockServer.state.addresses.some((a) => a.rua === 'Rua Secundária' && a.customer_id === clienteCriado.id))
    })

    it('Fluxo Dev Relatar Erro: botão visível apenas em dev, perfil do aparelho salvo 1x no customer_id com edição, relato deslogado e gestão no Painel Admin', async () => {
        // 1) Em modo dev (errorReportsEnabled: true), botão "Relatar erro" aparece nas telas do cliente após load
        const homeDev = loadHtmlPage('html/index.html', { apiUrl: mockServer.url })
        await homeDev.context.window.dispatchEvent({ type: 'load' })
        await homeDev.flushAsync(50)
        const btnDev = homeDev.document.querySelector('#btnRelatarErroDev')
        assert.ok(btnDev, 'Botão Relatar erro deve aparecer em modo dev')
        assert.equal(btnDev.textContent, 'Relatar erro')
        assert.equal(btnDev.href, 'relatar-erro.html?origem=index.html')

        // 2) Relato anônimo (sem login — ex.: erro no cadastro ou login)
        const relatoAnon = loadHtmlPage('html/relatar-erro.html', {
            apiUrl: mockServer.url,
            search: '?origem=cadastro.html',
        })
        await relatoAnon.flushAsync(60)
        assert.equal(relatoAnon.document.querySelector('#formRelatarErro').hidden, false)
        assert.equal(relatoAnon.document.querySelector('#blocoContatoAnonimo').hidden, false)
        await relatoAnon.setInput('#deviceType', 'Motorola Moto G84')
        await relatoAnon.setInput('#connectionType', 'Wi-Fi')
        await relatoAnon.setInput('#carrierOrProvider', 'Vivo Fibra')
        await relatoAnon.setInput('#contactInfo', 'Visitante Teste (27) 99999-1111')
        await relatoAnon.setInput('#errorType', 'Cadastro')
        await relatoAnon.setInput('#errorComment', 'Não consegui finalizar meu cadastro no celular.')
        await relatoAnon.submitForm('#formRelatarErro')
        await relatoAnon.flushAsync(60)
        assert.ok(relatoAnon.document.querySelector('#mensagemRelato').textContent.includes('enviado com sucesso'))
        assert.equal(mockServer.state.errorReports.length, 1)
        assert.equal(mockServer.state.errorReports[0].customer_id, null)
        assert.equal(mockServer.state.errorReports[0].page_origin, 'cadastro.html')

        // 3) Cliente logado: 1º relato salva dados do aparelho no customer_id; 2º relato reaproveita sem redigitar
        const cpfCliente = gerarCpfValido(31)
        const clienteId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: clienteId,
            name: 'Cliente Feedback Dev',
            password: 'SenhaFeedback123!',
            cpf: cpfCliente,
            phone: '27988443131',
            address: 'Rua Dev, 10',
            role: 'user',
        })
        const tokenCliente = mockServer.signJwt({ id: clienteId, cpf: cpfCliente, role: 'user' })

        const relatoLogado1 = loadHtmlPage('html/relatar-erro.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCliente },
            initialStorage: { shima_usuario: JSON.stringify({ id: clienteId, name: 'Cliente Feedback Dev' }) },
        })
        await relatoLogado1.flushAsync(60)
        assert.equal(relatoLogado1.document.querySelector('#blocoDispositivoSalvo').hidden, true)
        assert.equal(relatoLogado1.document.querySelector('#blocoCamposDispositivo').hidden, false)
        assert.equal(relatoLogado1.document.querySelector('#blocoContatoAnonimo').hidden, true)

        await relatoLogado1.setInput('#deviceType', 'Android - Galaxy S23')
        await relatoLogado1.setInput('#connectionType', 'Dados móveis')
        await relatoLogado1.setInput('#carrierOrProvider', 'Claro 5G')
        await relatoLogado1.setInput('#errorType', 'WhatsApp')
        await relatoLogado1.setInput('#errorComment', 'Mensagem do WhatsApp demorou para aparecer.')
        await relatoLogado1.submitForm('#formRelatarErro')
        await relatoLogado1.flushAsync(60)
        assert.ok(relatoLogado1.document.querySelector('#mensagemRelato').textContent.includes('enviado com sucesso'))
        assert.equal(relatoLogado1.document.querySelector('#blocoDispositivoSalvo').hidden, false)
        assert.equal(relatoLogado1.document.querySelector('#blocoCamposDispositivo').hidden, true)

        // 2ª abertura da página: carrega automaticamente o perfil salvo e permite enviar apenas erro + comentário
        const relatoLogado2 = loadHtmlPage('html/relatar-erro.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCliente },
            initialStorage: { shima_usuario: JSON.stringify({ id: clienteId, name: 'Cliente Feedback Dev' }) },
        })
        await relatoLogado2.flushAsync(60)
        assert.equal(relatoLogado2.document.querySelector('#blocoDispositivoSalvo').hidden, false)
        assert.ok(relatoLogado2.document.querySelector('#resumoDispositivo').textContent.includes('Android - Galaxy S23'))
        assert.equal(relatoLogado2.document.querySelector('#blocoCamposDispositivo').hidden, true)

        await relatoLogado2.setInput('#errorType', 'Pedido')
        await relatoLogado2.setInput('#errorComment', 'Botão de finalizar pedido não respondeu.')
        await relatoLogado2.submitForm('#formRelatarErro')
        await relatoLogado2.flushAsync(60)
        assert.equal(mockServer.state.errorReports.length, 3)
        assert.equal(mockServer.state.errorReports[0].customer_id, clienteId)
        assert.equal(mockServer.state.errorReports[0].device_type, 'Android - Galaxy S23')

        // Edição do aparelho salvo via botão "Editar dados do aparelho"
        await relatoLogado2.document.querySelector('#btnEditarDispositivo').click()
        assert.equal(relatoLogado2.document.querySelector('#blocoCamposDispositivo').hidden, false)
        await relatoLogado2.setInput('#deviceType', 'iPhone 15')
        await relatoLogado2.setInput('#connectionType', 'Wi-Fi')
        await relatoLogado2.setInput('#carrierOrProvider', 'TIM Fibra')
        await relatoLogado2.document.querySelector('#btnSalvarDispositivo').click()
        await relatoLogado2.flushAsync(60)
        assert.ok(relatoLogado2.document.querySelector('#resumoDispositivo').textContent.includes('iPhone 15'))

        // 4) Admin visualiza relatos na aba "Relatos de Erro", muda status e exclui
        const cpfAdmin = gerarCpfValido(32)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Relatos',
            password: 'SenhaAdminRelatos123!',
            cpf: cpfAdmin,
            phone: '27988443232',
            address: 'Rua Admin, 1',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Relatos' }) },
        })
        await adminPage.flushAsync(70)
        assert.equal(adminPage.document.querySelector('#tabRelatos').hidden, false)
        const listaRelatos = adminPage.document.querySelector('#listaRelatos')
        assert.ok(listaRelatos.textContent.includes('Mensagem do WhatsApp demorou'))
        assert.ok(listaRelatos.textContent.includes('Claro 5G'))

        const btnResolvido = listaRelatos
            .querySelectorAll('.admin__btn')
            .find((b) => b.textContent === 'Marcar resolvido')
        assert.ok(btnResolvido)
        await btnResolvido.click()
        await adminPage.flushAsync(60)
        assert.ok(mockServer.state.errorReports.some((r) => r.status === 'Resolvido'))

        // 5) Em produção (errorReportsEnabled: false), botão não aparece e página exibe aviso indisponível
        const prevFlag = mockServer.state.errorReportsEnabled
        mockServer.state.errorReportsEnabled = false
        try {
            const homeProd = loadHtmlPage('html/index.html', { apiUrl: mockServer.url })
            await homeProd.context.window.dispatchEvent({ type: 'load' })
            await homeProd.flushAsync(50)
            assert.equal(homeProd.document.querySelector('#btnRelatarErroDev'), null)

            const relatoProd = loadHtmlPage('html/relatar-erro.html', { apiUrl: mockServer.url })
            await relatoProd.flushAsync(50)
            assert.equal(relatoProd.document.querySelector('#formRelatarErro').hidden, true)
            assert.equal(relatoProd.document.querySelector('#avisoAmbienteIndisponivel').hidden, false)
        } finally {
            mockServer.state.errorReportsEnabled = prevFlag
        }
    })

    it('Fluxo Upload de foto pelo Painel Admin (Cardápio e Imagens) e preservação dos 3 cards fixos em Sabores da Casa na Home', async () => {
        const cpfAdmin = gerarCpfValido(35)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Upload Foto',
            password: 'SenhaAdminDestaques123!',
            cpf: cpfAdmin,
            phone: '27988443535',
            address: 'Rua Admin, 35',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Upload Foto' }) },
        })
        await adminPage.flushAsync(70)

        // Anexa arquivo PNG válido no formulário de Imagens do Cardápio (#formMenuImage) para o item #1
        const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])
        const fakeFile = new Blob([pngBytes], { type: 'image/png' })
        await adminPage.setInput('#menuImageItemId', '1')
        adminPage.document.querySelector('#menuImagePrimary').checked = true
        adminPage.document.querySelector('#menuImageFileInput').files = [fakeFile]
        await adminPage.submitForm('#formMenuImage')
        await adminPage.flushAsync(80)

        assert.ok(adminPage.document.querySelector('#mensagemAdmin').textContent.includes('Foto enviada'))
        const imgEnviada = mockServer.state.menuImages.find((img) => img.menu_item_id === 1 && img.is_primary)
        assert.ok(imgEnviada && imgEnviada.url.startsWith('/uploads/menu/'))

        // Mesmo havendo item marcado como is_featured na API, a Home mantém sempre os 3 cards fixos originais
        mockServer.state.menuItems[0].is_featured = true
        const homePage = loadHtmlPage('html/index.html', { apiUrl: mockServer.url })
        await homePage.context.window.dispatchEvent({ type: 'load' })
        await homePage.flushAsync(70)

        assert.ok(homePage.document.querySelector('#cardCombinados'))
        assert.ok(homePage.document.querySelector('#cardMonteSeuCombo'))
        assert.ok(homePage.document.querySelector('#cardYakisoba'))
        assert.equal(homePage.document.querySelector('#cardCombinados').getAttribute('href'), 'cardapio.html#combos_individuais')
        assert.equal(homePage.document.querySelector('#cardMonteSeuCombo').getAttribute('href'), 'cardapio.html#monte_seu_combo')
        assert.equal(homePage.document.querySelector('#cardYakisoba').getAttribute('href'), 'cardapio.html#yakisoba')
    })

    it('Fluxo Perfil do Cliente: edição de dados, endereços com ViaCEP, pedidos realizados e Pedir Novamente', async () => {
        const cpf = gerarCpfValido(41)
        const userId = mockServer.state.nextId++
        const addrId = mockServer.state.nextAddressId++
        const end = {
            id: addrId,
            customer_id: userId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua Inicial',
            numero_casa: '10',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: 'Perto da praça',
        }
        mockServer.state.addresses.push(end)
        mockServer.state.users.push({
            id: userId,
            name: 'Mariana Perfil',
            password: 'SenhaPerfil123!',
            cpf,
            phone: '27988551234',
            address: 'Rua Inicial, 10 - Centro, Vitória/ES',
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
            order_items: [{ menu_item_id: 1, quantity: 2, unit_price: 49.9, subtotal: 99.8 }],
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        const perfilPage = loadHtmlPage('html/perfil.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: 'Mariana Perfil' }) },
        })
        await perfilPage.flushAsync(60)

        assert.equal(perfilPage.document.querySelector('#perfilConteudo').hidden, false)
        assert.equal(perfilPage.document.querySelector('#btnVoltarPerfil').getAttribute('href'), 'index.html')
        assert.equal(perfilPage.document.querySelector('#menuUsuario'), null)
        assert.equal(perfilPage.document.querySelector('#perfilResumoDados').hidden, false)
        assert.equal(perfilPage.document.querySelector('#formPerfil').hidden, true)
        assert.equal(perfilPage.document.querySelector('#perfilTextoNome').textContent, 'Mariana Perfil')
        assert.ok(perfilPage.document.querySelector('#listaFavoritosPerfil').textContent.includes('Combo Salmão Individual'))
        assert.ok(perfilPage.document.querySelector('#listaPedidosPerfil').textContent.includes('Entregue'))

        // Clica em Editar dados, altera nome e salva (voltando ao modo leitura)
        await perfilPage.document.querySelector('#btnEditarPerfil').click()
        assert.equal(perfilPage.document.querySelector('#formPerfil').hidden, false)
        await perfilPage.setInput('#perfilNome', 'Mariana Atualizada')
        await perfilPage.submitForm('#formPerfil')
        await perfilPage.flushAsync(50)
        assert.equal(mockServer.state.users.find((u) => u.id === userId).name, 'Mariana Atualizada')
        assert.equal(perfilPage.document.querySelector('#perfilResumoDados').hidden, false)
        assert.equal(perfilPage.document.querySelector('#formPerfil').hidden, true)
        assert.equal(perfilPage.document.querySelector('#perfilTextoNome').textContent, 'Mariana Atualizada')

        // Abre modal para adicionar novo endereço preenchendo CEP automaticamente via GET /cep/:cep
        const modalEndereco = perfilPage.document.querySelector('#modalEnderecoPerfil')
        assert.equal(modalEndereco.open, false)
        await perfilPage.document.querySelector('#btnAbrirModalEndereco').click()
        assert.equal(modalEndereco.open, true)
        await perfilPage.setInput('#perfilEndNome', 'Trabalho')
        await perfilPage.setInput('#perfilEndCep', '29055200')
        await perfilPage.flushAsync(50)
        assert.equal(perfilPage.document.querySelector('#perfilEndCidade').value, 'Vitória')
        await perfilPage.setInput('#perfilEndNumero', '250')
        await perfilPage.submitForm('#formEnderecoPerfil')
        await perfilPage.flushAsync(50)
        assert.equal(modalEndereco.open, false)
        assert.equal(mockServer.state.addresses.filter((a) => a.customer_id === userId).length, 2)

        // Clica em "Pedir novamente" no combo mais pedido
        const btnPedirNovamente = perfilPage.document
            .querySelectorAll('#listaFavoritosPerfil button')
            .find((b) => b.textContent.includes('Pedir novamente'))
        assert.ok(btnPedirNovamente)
        await btnPedirNovamente.click()
        const carrinhoSalvo = JSON.parse(perfilPage.localStorage.getItem('shima_carrinho'))
        assert.equal(carrinhoSalvo.length, 1)
        assert.equal(carrinhoSalvo[0].menu_item_id, 1)
        assert.ok(perfilPage.redirects.includes('carrinho.html'))
    })

    it('Fluxo Dashboard Admin + Loja Fechada + Encomenda com aviso de horário variável', async () => {
        const cpfAdmin = gerarCpfValido(42)
        const cpfCli = gerarCpfValido(43)
        const adminId = mockServer.state.nextId++
        const cliId = mockServer.state.nextId++
        mockServer.state.users.push(
            { id: adminId, name: 'Admin Fluxo', password: 'SenhaAdmin123!', cpf: cpfAdmin, phone: '27988001122', address: 'Rua A, 1', role: 'admin' },
            { id: cliId, name: 'Cliente Encomenda', password: 'SenhaCli123!', cpf: cpfCli, phone: '27988003344', address: 'Rua B, 2', role: 'user' }
        )
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: cliId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua B',
            numero_casa: '2',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: null,
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const tokenCli = mockServer.signJwt({ id: cliId, cpf: cpfCli, role: 'user' })

        // 1) Admin abre dashboard e fecha restaurante
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Fluxo' }) },
        })
        await adminPage.flushAsync(70)
        assert.equal(adminPage.document.querySelector('#aba_dashboard').hidden, false)
        await adminPage.document.querySelector('#btnAlternarStatusLoja').click()
        await adminPage.flushAsync(50)
        assert.equal(mockServer.state.storeOpen, false)
        assert.ok(adminPage.document.querySelector('#statusLojaBadge').textContent.includes('Fechado'))

        // 2) Cliente tenta pagar pedido normal em Dinheiro -> recebe aviso de fechado + opção de encomenda
        const pagPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente Encomenda' }),
                shima_carrinho: JSON.stringify([{ id: 1, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 }]),
            },
        })
        await pagPage.flushAsync(40)
        pagPage.document.querySelector('input[value="Dinheiro"]').checked = true
        pagPage.document.querySelector('input[value="Pix"]').checked = false
        await pagPage.submitForm('#form_pagamento')
        await pagPage.flushAsync(60)

        assert.equal(pagPage.document.querySelector('#blocoEncomendaFechado').hidden, false)
        assert.ok(pagPage.document.querySelector('#blocoEncomendaFechado').textContent.includes('horário diferente'))
        assert.ok(pagPage.localStorage.getItem('shima_carrinho'))

        await pagPage.setInput('#inputHorarioEncomenda', 'Amanhã às 19h30')
        await pagPage.document.querySelector('#btnConfirmarEncomenda').click()
        await pagPage.flushAsync(60)

        const encomenda = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.equal(encomenda.is_preorder, true)
        assert.equal(encomenda.preorder_note, 'Amanhã às 19h30')
        assert.equal(encomenda.status, 'Pendente')
        assert.equal(encomenda.payment_method, 'Dinheiro')
        assert.equal(pagPage.document.querySelector('#titulo_confirmacao').textContent, 'Encomenda Recebida!')
    })

    it('Fluxo Impressão Térmica: checkout Dinheiro com troco, configuração de papel/ETA e impressão Cozinha/Motoboy no Admin', async () => {
        mockServer.state.storeOpen = true
        mockServer.state.printerOnline = true
        const cpfAdmin = gerarCpfValido(44)
        const cpfCli = gerarCpfValido(45)
        const adminId = mockServer.state.nextId++
        const cliId = mockServer.state.nextId++
        mockServer.state.users.push(
            { id: adminId, name: 'Admin Impressora', password: 'SenhaAdmin123!', cpf: cpfAdmin, phone: '27988007711', address: 'Rua Admin, 10', role: 'admin' },
            { id: cliId, name: 'Cliente Troco', password: 'SenhaCli123!', cpf: cpfCli, phone: '27988007722', address: 'Rua Troco, 20', role: 'user' }
        )
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: cliId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua Troco',
            numero_casa: '20',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: null,
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const tokenCli = mockServer.signJwt({ id: cliId, cpf: cpfCli, role: 'user' })

        // 1) Cliente finaliza pedido em Dinheiro informando troco para R$ 100,00
        const pagPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente Troco' }),
                shima_carrinho: JSON.stringify([{ id: 1, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 }]),
            },
        })
        await pagPage.flushAsync(40)
        const radioDinheiro = pagPage.document.querySelector('input[value="Dinheiro"]')
        radioDinheiro.checked = true
        pagPage.document.querySelector('input[value="Pix"]').checked = false
        await radioDinheiro.dispatchEvent({ type: 'change' })
        assert.equal(pagPage.document.querySelector('#bloco_troco').hidden, false)
        await pagPage.setInput('#valor_troco', 'R$ 100,00')
        await pagPage.submitForm('#form_pagamento')
        await pagPage.flushAsync(60)

        const pedidoTroco = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.equal(pedidoTroco.payment_method, 'Dinheiro')
        assert.equal(pedidoTroco.change_for, 100)
        assert.ok(pedidoTroco.estimated_delivery_at)
        assert.ok(pedidoTroco.kitchen_printed_at)
        assert.ok(pedidoTroco.delivery_printed_at)

        // 2) Admin carrega painel, vê Impressora Online, configura papel 72mm (42 colunas) e imprime Cozinha/Motoboy manualmente
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Impressora' }) },
        })
        await adminPage.flushAsync(80)
        assert.equal(adminPage.document.querySelector('#statusImpressoraBadge').textContent, 'Impressora Online')

        await adminPage.setInput('#selectPapelImpressora', '72')
        await adminPage.setInput('#inputColunasImpressora', '42')
        await adminPage.setInput('#inputTempoEntregaPadrao', '40')
        await adminPage.submitForm('#formConfigImpressora')
        await adminPage.flushAsync(60)
        assert.equal(mockServer.state.printerConfig.printer_paper_size_mm, '72')
        assert.equal(mockServer.state.printerConfig.printer_columns, 42)
        assert.equal(mockServer.state.printerConfig.default_delivery_minutes, 40)

        const listaPedidos = adminPage.document.querySelector('#listaPedidos')
        assert.ok(listaPedidos.textContent.includes('Cozinha OK'))
        assert.ok(listaPedidos.textContent.includes('Motoboy OK'))
        assert.ok(listaPedidos.textContent.includes('Troco para: R$'))
        assert.ok(listaPedidos.textContent.includes('Entregar até:'))

        const inputMotoboy = listaPedidos
            .querySelectorAll('.admin__pedido__motoboy input')
            .find((el) => el.getAttribute('aria-label') === `Motoboy do pedido #${pedidoTroco.id}`)
        assert.ok(inputMotoboy)
        inputMotoboy.value = 'Marcos Entregador'

        const cardPedidoTroco = listaPedidos
            .querySelectorAll('.admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedidoTroco.id}`))
        assert.ok(cardPedidoTroco)
        const botoesPedido = cardPedidoTroco.querySelectorAll('.admin__btn')
        const btnCozinha = botoesPedido.find((b) => b.textContent === 'Imprimir Cozinha')
        const btnMotoboy = botoesPedido.find((b) => b.textContent === 'Imprimir Motoboy')
        assert.ok(btnCozinha)
        assert.ok(btnMotoboy)

        await btnCozinha.click()
        await adminPage.flushAsync(60)
        await btnMotoboy.click()
        await adminPage.flushAsync(60)

        assert.equal(pedidoTroco.courier_name, 'Marcos Entregador')
        assert.ok(listaPedidos.textContent.includes('Motoboy: Marcos Entregador'))

        // 3) Quando agente fica offline, erro amigável é exibido sem vazar termos técnicos
        mockServer.state.printerOnline = false
        const cardAtualizado = adminPage.document
            .querySelector('#listaPedidos')
            .querySelectorAll('.admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedidoTroco.id}`))
        const btnCozinhaAtualizado = cardAtualizado
            .querySelectorAll('.admin__btn')
            .find((b) => b.textContent === 'Imprimir Cozinha')
        await btnCozinhaAtualizado.click()
        await adminPage.flushAsync(60)
        const msgAdmin = adminPage.document.querySelector('#mensagemAdmin').textContent
        assert.ok(msgAdmin.includes('impressora da loja está offline'))
    })

    it('Fluxo Modalidades (Entrega com ViaCEP inline, Retirada e Consumo local com mesa) no checkout, Admin e Perfil', async () => {
        mockServer.state.storeOpen = true
        mockServer.state.printerOnline = true
        const cpfCli = gerarCpfValido(77)
        const cpfAdmin = gerarCpfValido(78)
        const cliId = mockServer.state.nextId++
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push(
            { id: cliId, name: 'Cliente Modalidades', password: 'SenhaCli123!', cpf: cpfCli, phone: '27988119988', address: 'Sem endereço ainda', role: 'user' },
            { id: adminId, name: 'Admin Modalidades', password: 'SenhaAdmin123!', cpf: cpfAdmin, phone: '27988119977', address: 'Av. Admin, 1', role: 'admin' }
        )
        const tokenCli = mockServer.signJwt({ id: cliId, cpf: cpfCli, role: 'user' })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const item = [{ id: 1, menu_item_id: 1, nome: 'Combo Salmão Individual', quantidade: 1, precoUnitario: 49.9 }]

        // 1) Cliente sem endereço tenta enviar delivery -> bloqueia e abre modal de novo endereço
        const pagDelivery = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente Modalidades' }),
                shima_carrinho: JSON.stringify(item),
            },
        })
        await pagDelivery.flushAsync(60)
        assert.equal(pagDelivery.document.querySelector('#modal_endereco_pagamento').open, false)
        await pagDelivery.submitForm('#form_pagamento')
        await pagDelivery.flushAsync(40)
        assert.ok(pagDelivery.document.querySelector('#mensagemPagamento').textContent.includes('Selecione ou cadastre um endereço'))
        assert.equal(pagDelivery.document.querySelector('#modal_endereco_pagamento').open, true)

        // Cadastra endereço pelo modal via CEP (GET /cep/:cep + POST /addresses) -> taxa R$ 10,00 somada ao vivo
        await pagDelivery.setInput('#novo_end_nome', 'Trabalho')
        await pagDelivery.setInput('#novo_end_cep', '29055200')
        await pagDelivery.flushAsync(60)
        assert.equal(pagDelivery.document.querySelector('#novo_end_rua').value, 'Rua Aleixo Netto')
        await pagDelivery.setInput('#novo_end_numero', '350')
        await pagDelivery.setInput('#novo_end_referencia', 'Sala 2')
        await pagDelivery.document.querySelector('#btn_salvar_novo_endereco').click()
        await pagDelivery.flushAsync(80)
        assert.equal(pagDelivery.document.querySelector('#modal_endereco_pagamento').open, false)

        assert.ok(pagDelivery.document.querySelector('#pagamento_valor_taxa').textContent.includes('10,00'))
        assert.ok(pagDelivery.document.querySelector('#pagamento_valor_total').textContent.includes('59,90'))

        const radioDinheiro1 = pagDelivery.document.querySelector('input[value="Dinheiro"]')
        radioDinheiro1.checked = true
        pagDelivery.document.querySelector('input[value="Pix"]').checked = false
        await pagDelivery.submitForm('#form_pagamento')
        await pagDelivery.flushAsync(60)

        const pedDelivery = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.equal(pedDelivery.order_type, 'delivery')
        assert.equal(pedDelivery.delivery_fee, 10)
        assert.equal(pedDelivery.total_amount, 59.9)
        assert.ok(String(pedDelivery.delivery_address).includes('Rua Aleixo Netto, 350'))

        // 2) Retirada no balcão -> zera taxa e limpa endereço
        const pagPickup = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente Modalidades' }),
                shima_carrinho: JSON.stringify(item),
            },
        })
        await pagPickup.flushAsync(60)
        for (const r of pagPickup.document.querySelectorAll('input[name="tipo_pedido"]')) {
            r.checked = r.value === 'pickup'
        }
        await pagPickup.document.querySelectorAll('input[name="tipo_pedido"]').find((r) => r.value === 'pickup').dispatchEvent({ type: 'change' })
        assert.equal(pagPickup.document.querySelector('#linha_taxa_entrega').hidden, true)
        assert.ok(pagPickup.document.querySelector('#pagamento_valor_total').textContent.includes('49,90'))
        pagPickup.document.querySelector('input[value="Dinheiro"]').checked = true
        pagPickup.document.querySelector('input[value="Pix"]').checked = false
        await pagPickup.submitForm('#form_pagamento')
        await pagPickup.flushAsync(60)

        const pedPickup = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.equal(pedPickup.order_type, 'pickup')
        assert.equal(pedPickup.delivery_fee, 0)
        assert.equal(pedPickup.address_id, null)

        // 3) Consumo local com mesa -> envia table_number e zera taxa
        const pagDineIn = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente Modalidades' }),
                shima_carrinho: JSON.stringify(item),
            },
        })
        await pagDineIn.flushAsync(60)
        for (const r of pagDineIn.document.querySelectorAll('input[name="tipo_pedido"]')) {
            r.checked = r.value === 'dine_in'
        }
        await pagDineIn.document.querySelectorAll('input[name="tipo_pedido"]').find((r) => r.value === 'dine_in').dispatchEvent({ type: 'change' })
        assert.equal(pagDineIn.document.querySelector('#bloco_mesa_local').hidden, false)
        await pagDineIn.setInput('#numero_mesa', '07')
        pagDineIn.document.querySelector('input[value="Dinheiro"]').checked = true
        pagDineIn.document.querySelector('input[value="Pix"]').checked = false
        await pagDineIn.submitForm('#form_pagamento')
        await pagDineIn.flushAsync(60)

        const pedDineIn = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.equal(pedDineIn.order_type, 'dine_in')
        assert.equal(pedDineIn.table_number, '07')
        assert.equal(pedDineIn.delivery_fee, 0)

        // 4) Admin vê badges/botões corretos e filtra por modalidade; Perfil exibe todas as modalidades
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Modalidades' }) },
        })
        await adminPage.flushAsync(80)
        const listaAdmin = adminPage.document.querySelector('#listaPedidos')
        assert.ok(listaAdmin.textContent.includes('Imprimir Motoboy'))
        assert.ok(listaAdmin.textContent.includes('Imprimir Balcão'))
        assert.ok(listaAdmin.textContent.includes('Imprimir Mesa'))
        assert.ok(listaAdmin.textContent.includes('Mesa 07'))

        await adminPage.setInput('#filtroTipoPedido', 'dine_in')
        assert.ok(listaAdmin.textContent.includes(`Pedido #${pedDineIn.id}`))
        assert.equal(listaAdmin.textContent.includes(`Pedido #${pedPickup.id}`), false)

        const perfilPage = loadHtmlPage('html/perfil.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: { shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente Modalidades' }) },
        })
        await perfilPage.flushAsync(80)
        const listaPerfil = perfilPage.document.querySelector('#listaPedidosPerfil').textContent
        assert.ok(listaPerfil.includes('Consumo local (Mesa 07)'))
        assert.ok(listaPerfil.includes('Retirada no balcão'))
        assert.ok(listaPerfil.includes('Rua Aleixo Netto, 350'))
    })

    it('deve filtrar pedidos por busca unificada (debounce 400ms), horas, data e histórico e buscar clientes no painel admin', async () => {
        const criarUsuarioTeste = (name, role, phone, semente) => {
            const id = mockServer.state.nextId++
            const cpf = gerarCpfValido(semente)
            mockServer.state.users.push({
                id,
                name,
                password: 'SenhaTeste123!',
                cpf,
                phone,
                address: 'Rua Teste, 10',
                role,
            })
            return { id, cpf }
        }
        const { id: adminId, cpf: cpfAdmin } = criarUsuarioTeste('Admin Busca Painel', 'admin', '27996661111', 51)
        const { id: cliAlfaId } = criarUsuarioTeste('Mariana Oliveira', 'user', '27996662222', 52)
        const { id: cliBetaId } = criarUsuarioTeste('Camila Ferreira', 'user', '27996663333', 53)
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const agora = Date.now()
        const tresDiasAtras = new Date(agora - 3 * 24 * 60 * 60 * 1000)
        const dataAntigaBrt = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(tresDiasAtras)

        const pedAgora = {
            id: mockServer.state.nextOrderId++,
            customer_id: cliAlfaId,
            order_date: new Date(agora).toISOString(),
            order_items_id: 1,
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
            total_amount: 49.9,
            order_type: 'pickup',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        }
        const ped2h = {
            id: mockServer.state.nextOrderId++,
            customer_id: cliAlfaId,
            order_date: new Date(agora - 2 * 60 * 60 * 1000).toISOString(),
            order_items_id: 1,
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
            total_amount: 49.9,
            order_type: 'pickup',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        }
        const ped6h = {
            id: mockServer.state.nextOrderId++,
            customer_id: cliBetaId,
            order_date: new Date(agora - 6 * 60 * 60 * 1000).toISOString(),
            order_items_id: 1,
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
            total_amount: 49.9,
            order_type: 'pickup',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        }
        const pedAntigo = {
            id: mockServer.state.nextOrderId++,
            customer_id: cliBetaId,
            order_date: tresDiasAtras.toISOString(),
            order_items_id: 1,
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
            total_amount: 49.9,
            order_type: 'pickup',
            status: 'Pendente',
            payment_method: 'Pix',
        }
        mockServer.state.orders.push(pedAgora, ped2h, ped6h, pedAntigo)

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Busca Painel' }) },
        })
        await adminPage.flushAsync(80)

        const listaPedidos = adminPage.document.querySelector('#listaPedidos')
        const resumoPedidos = adminPage.document.querySelector('#resumoPedidos')
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedAgora.id}`))
        assert.equal(listaPedidos.textContent.includes(`Pedido #${pedAntigo.id}`), false)
        assert.ok(listaPedidos.textContent.includes('Feito em:'))
        assert.ok(resumoPedidos.textContent.includes('Hoje'))

        // Busca com debounce 400ms (não dispara antes de 400ms; dispara após 400ms)
        const reqAntesDebounce = mockServer.state.requests.filter((r) => r.method === 'GET' && r.path === '/pedidos').length
        await adminPage.setInput('#buscaPedidos', 'Mariana')
        await adminPage.flushAsync(150)
        const reqDuranteDebounce = mockServer.state.requests.filter((r) => r.method === 'GET' && r.path === '/pedidos').length
        assert.equal(reqDuranteDebounce, reqAntesDebounce, 'Não deve disparar GET /pedidos antes de 400ms')
        await adminPage.flushAsync(350)
        const reqAposDebounce = mockServer.state.requests.filter((r) => r.method === 'GET' && r.path === '/pedidos')
        assert.equal(reqAposDebounce.length, reqAntesDebounce + 1)
        assert.ok(reqAposDebounce[reqAposDebounce.length - 1].url.includes('search=Mariana'))
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedAgora.id}`))

        // Busca por nome sem resultados em Hoje exibe dica orientando marcar histórico
        await adminPage.setInput('#buscaPedidos', 'NomeInexistenteXYZ')
        await adminPage.submitForm('#formBuscaPedidos')
        await adminPage.flushAsync(60)
        assert.ok(listaPedidos.textContent.includes('Mostrar pedidos históricos'))

        // Busca direta por #ID da comanda encontra pedido histórico mesmo com histórico desmarcado
        await adminPage.setInput('#buscaPedidos', `#${pedAntigo.id}`)
        await adminPage.submitForm('#formBuscaPedidos')
        await adminPage.flushAsync(60)
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedAntigo.id}`))

        // Limpar filtros volta para visão de Hoje
        await adminPage.document.querySelector('#btnLimparFiltrosPedidos').click()
        await adminPage.flushAsync(60)
        assert.equal(adminPage.document.querySelector('#buscaPedidos').value, '')
        assert.equal(listaPedidos.textContent.includes(`Pedido #${pedAntigo.id}`), false)

        // Filtro por horas: 1h -> só pedAgora; horas personalizadas 3 -> pedAgora e ped2h; exclusividade mútua com data/histórico
        await adminPage.setInput('#filtroHorasPedidos', '1')
        await adminPage.flushAsync(60)
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedAgora.id}`))
        assert.equal(listaPedidos.textContent.includes(`Pedido #${ped2h.id}`), false)

        await adminPage.setInput('#filtroHorasPedidos', 'custom')
        assert.equal(adminPage.document.querySelector('#inputHorasPersonalizadas').hidden, false)
        await adminPage.setInput('#inputHorasPersonalizadas', '3')
        await adminPage.submitForm('#formBuscaPedidos')
        await adminPage.flushAsync(60)
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedAgora.id}`))
        assert.ok(listaPedidos.textContent.includes(`Pedido #${ped2h.id}`))
        assert.equal(listaPedidos.textContent.includes(`Pedido #${ped6h.id}`), false)

        // Selecionar data específica limpa horas e consulta ?date=
        await adminPage.setInput('#filtroDataPedidos', dataAntigaBrt)
        await adminPage.document.querySelector('#filtroDataPedidos').dispatchEvent({ type: 'change' })
        await adminPage.flushAsync(60)
        assert.equal(adminPage.document.querySelector('#filtroHorasPedidos').value, '')
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedAntigo.id}`))
        assert.equal(listaPedidos.textContent.includes(`Pedido #${pedAgora.id}`), false)

        // Marcar histórico limpa data/horas e preserva filtro após ação no card (Confirmar Pix)
        const checkHist = adminPage.document.querySelector('#checkHistoricoPedidos')
        checkHist.checked = true
        await checkHist.dispatchEvent({ type: 'change' })
        await adminPage.flushAsync(60)
        assert.equal(adminPage.document.querySelector('#filtroDataPedidos').value, '')
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedAntigo.id}`))
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedAgora.id}`))

        const cardAntigo = listaPedidos.querySelectorAll('.admin__card').find((c) => c.textContent.includes(`Pedido #${pedAntigo.id}`))
        const btnConfirmar = cardAntigo.querySelectorAll('.admin__btn').find((b) => b.textContent.includes('Confirmar'))
        await btnConfirmar.click()
        await adminPage.flushAsync(80)
        assert.equal(adminPage.document.querySelector('#checkHistoricoPedidos').checked, true)
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedAntigo.id}`))

        // Aba Clientes: busca com debounce 400ms por nome e busca imediata por #ID da comanda
        const listaClientes = adminPage.document.querySelector('#listaClientes')
        const resumoClientes = adminPage.document.querySelector('#resumoClientes')
        const reqCliAntes = mockServer.state.requests.filter((r) => r.method === 'GET' && r.path === '/users').length
        await adminPage.setInput('#buscaClientes', 'Camila')
        await adminPage.flushAsync(150)
        assert.equal(mockServer.state.requests.filter((r) => r.method === 'GET' && r.path === '/users').length, reqCliAntes)
        await adminPage.flushAsync(350)
        assert.ok(listaClientes.textContent.includes('Camila Ferreira'))
        assert.equal(listaClientes.textContent.includes('Mariana Oliveira'), false)
        assert.ok(resumoClientes.textContent.includes('1 cliente'))

        await adminPage.setInput('#buscaClientes', `#${pedAgora.id}`)
        await adminPage.submitForm('#formBuscaClientes')
        await adminPage.flushAsync(60)
        assert.ok(listaClientes.textContent.includes('Mariana Oliveira'))
        assert.equal(listaClientes.textContent.includes('Camila Ferreira'), false)

        await adminPage.document.querySelector('#btnLimparBuscaClientes').click()
        await adminPage.flushAsync(60)
        assert.ok(listaClientes.textContent.includes('Mariana Oliveira'))
        assert.ok(listaClientes.textContent.includes('Camila Ferreira'))
    })

    it('deve operar modais <dialog> de impressora e criar/editar pedido com busca de cardápio (debounce 550ms)', async () => {
        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(54)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Modais Painel',
            password: 'SenhaTeste123!',
            cpf: cpfAdmin,
            phone: '27996664444',
            address: 'Rua Modais, 10',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        mockServer.state.menuItems.push({
            id: 501,
            name: 'Combinado Especial do Chef',
            category: 'Combos Premium',
            price: 129.9,
            quantity: 30,
            stock: 0,
            ingredients: 'Salmão, atum e camarão',
            images: [],
        })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Modais Painel' }) },
        })
        await adminPage.flushAsync(80)

        const modalImpressora = adminPage.document.querySelector('#modalConfigImpressora')
        const modalPedido = adminPage.document.querySelector('#modalPedido')
        assert.equal(modalImpressora.open, false)
        assert.equal(modalPedido.open, false)

        // Modal Impressora: erro 400 mantém modal aberto e exibe erro interno; sucesso fecha modal
        await adminPage.document.querySelector('#btnAbrirConfigImpressora').click()
        assert.equal(modalImpressora.open, true)
        await adminPage.setInput('#inputColunasImpressora', '10')
        await adminPage.submitForm('#formConfigImpressora')
        await adminPage.flushAsync(60)
        assert.equal(modalImpressora.open, true)
        assert.ok(adminPage.document.querySelector('#mensagemModalImpressora').textContent.trim().length > 0)

        await adminPage.setInput('#selectPapelImpressora', '58')
        await adminPage.setInput('#inputColunasImpressora', '32')
        await adminPage.setInput('#inputTempoEntregaPadrao', '45')
        await adminPage.submitForm('#formConfigImpressora')
        await adminPage.flushAsync(60)
        assert.equal(modalImpressora.open, false)
        assert.ok(adminPage.document.querySelector('#mensagemAdmin').textContent.includes('sucesso'))

        // Modal Pedido: Novo pedido + busca de cardápio (>= 3 letras ou dígito, debounce 550ms)
        await adminPage.document.querySelector('#btnNovoPedido').click()
        assert.equal(modalPedido.open, true)
        assert.ok(adminPage.document.querySelector('#tituloModalPedido').textContent.includes('Criar'))

        const reqMenuAntes = mockServer.state.requests.filter((r) => r.method === 'GET' && r.path === '/menu').length
        await adminPage.setInput('#buscaItemPedido', 'co')
        await adminPage.flushAsync(620)
        assert.equal(
            mockServer.state.requests.filter((r) => r.method === 'GET' && r.path === '/menu').length,
            reqMenuAntes,
            'Não deve chamar GET /menu para termo textual com menos de 3 caracteres'
        )

        await adminPage.setInput('#buscaItemPedido', 'comb')
        await adminPage.flushAsync(250)
        assert.equal(
            mockServer.state.requests.filter((r) => r.method === 'GET' && r.path === '/menu').length,
            reqMenuAntes,
            'Não deve disparar busca de cardápio antes de 550ms'
        )
        await adminPage.flushAsync(400)
        const reqMenuDepois = mockServer.state.requests.filter((r) => r.method === 'GET' && r.path === '/menu')
        assert.equal(reqMenuDepois.length, reqMenuAntes + 1)
        assert.ok(reqMenuDepois[reqMenuDepois.length - 1].url.includes('search=comb'))

        const sugestoes = adminPage.document.querySelectorAll('#listaSugestoesCardapio .admin__sugestao__item')
        assert.ok(sugestoes.length >= 2)
        const sugEspecial = sugestoes.find((b) => b.textContent.includes('Combinado Especial do Chef'))
        assert.ok(sugEspecial && sugEspecial.textContent.includes('Indisponível'))

        const sugDisponivel = sugestoes.find((b) => b.textContent.includes('Combo Salmão Individual'))
        assert.ok(sugDisponivel)
        await sugDisponivel.click()
        assert.equal(adminPage.document.querySelector('#pedidoMenuItemId').value, '1')
        assert.ok(adminPage.document.querySelector('#itemPedidoSelecionado').textContent.includes('Combo Salmão Individual'))

        // Erro 400 no pedido mantém modal aberto exibindo erro interno; sucesso fecha o modal
        await adminPage.setInput('#pedidoMenuItemId', '99999')
        await adminPage.submitForm('#formPedido')
        await adminPage.flushAsync(60)
        assert.equal(modalPedido.open, true)
        assert.ok(adminPage.document.querySelector('#mensagemModalPedido').textContent.trim().length > 0)

        await adminPage.setInput('#pedidoMenuItemId', '1')
        await adminPage.setInput('#pedidoCustomerId', String(adminId))
        await adminPage.setInput('#pedidoQuantity', '1')
        await adminPage.submitForm('#formPedido')
        await adminPage.flushAsync(60)
        assert.equal(modalPedido.open, false)
        const pedidoCriado = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.ok(adminPage.document.querySelector('#listaPedidos').textContent.includes(`Pedido #${pedidoCriado.id}`))

        // Clicar em Editar no card abre #modalPedido preenchido com título Alterar pedido #ID
        const cardCriado = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedidoCriado.id}`))
        const btnEditar = cardCriado.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Editar')
        await btnEditar.click()
        assert.equal(modalPedido.open, true)
        assert.ok(adminPage.document.querySelector('#tituloModalPedido').textContent.includes(`#${pedidoCriado.id}`))
        assert.equal(adminPage.document.querySelector('#pedidoId').value, String(pedidoCriado.id))
    })

    it('T-FE-01: PDV estilo Consumer em tela cheia cria pedido com 3 modais, passo 5 Hot, adicionais, cadastro soft via CEP e trava enviando', async () => {
        const cpfAdmin = gerarCpfValido(70)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin PDV',
            password: 'SenhaAdminPdv123!',
            cpf: cpfAdmin,
            phone: '27999001122',
            address: 'Rua Central, 10',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            pageUrl: 'http://localhost:5500/html/admin.html#pdv',
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin PDV' }) },
        })
        await adminPage.waitFor(
            () => adminPage.document.querySelector('#aba_pdv').hidden === false
                && adminPage.document.body.classList.contains('modo-pdv-ativo'),
            { timeoutMs: 2500 }
        )

        // Abre a workspace PDV via #pdv (entra no modo tela cheia estilo Consumer com header acima do scroll)
        const tabPdv = adminPage.document.querySelector('#tabPdv')
        assert.ok(tabPdv, 'Botão #tabPdv deve existir em admin.html')
        assert.equal(adminPage.document.querySelector('#aba_pdv').hidden, false)
        assert.equal(adminPage.document.body.classList.contains('modo-pdv-ativo'), true)

        // Clica em + Criar Pedido -> abre #modalPdvCriarPedido (70% catálogo / 30% cliente)
        await adminPage.document.querySelector('#btnPdvCriarPedido').click()
        const modalCriar = adminPage.document.querySelector('#modalPdvCriarPedido')
        assert.equal(modalCriar.open, true)

        // Pesquisa Yakisoba no dropdown superior esquerdo e abre modal estilo Consumer (#modalPdvItem)
        await adminPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await adminPage.flushAsync(40)
        const itensDropdown = adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')
        assert.ok(itensDropdown.length >= 1)
        await itensDropdown[0].click()

        const modalItem = adminPage.document.querySelector('#modalPdvItem')
        assert.equal(modalItem.open, true)
        // Adiciona complemento canônico Molho tarê dentro do sub-modal e confirma item
        const btnAddTare = adminPage.document
            .querySelectorAll('#pdvItemComplementos button')
            .find((b) => b.dataset.addon === 'Molho tarê' && b.dataset.acao === 'mais')
        assert.ok(btnAddTare, 'Seletor de adicionais canônicos deve estar no sub-modal do item')
        await btnAddTare.click()
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()
        assert.equal(modalItem.open, false)

        // Filtra "Monte seu Combo (Peças)" e adiciona peça Hot -> incrementa de 5 em 5 no #modalPdvItem
        await adminPage.setInput('#pdvBuscaItem', '')
        const btnCatUnits = adminPage.document
            .querySelectorAll('#pdvCategorias button')
            .find((b) => b.textContent.includes('Monte seu Combo'))
        assert.ok(btnCatUnits, 'Filtro Monte seu Combo deve existir no PDV')
        await btnCatUnits.click()
        const hotDropdownItem = adminPage.document
            .querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')
            .find((b) => b.textContent.toLowerCase().includes('hot'))
        assert.ok(hotDropdownItem, 'Deve listar peça Hot no dropdown de Monte seu Combo')
        await hotDropdownItem.click()
        assert.equal(adminPage.document.querySelector('#pdvItemQtd').textContent, '5')
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()

        const comandaTexto = adminPage.document.querySelector('#pdvListaComanda').textContent
        assert.ok(comandaTexto.includes('5x'), 'Peça Hot deve ser adicionada de 5 em 5 unidades')

        // Direita (30%): Pesquisar cliente -> inexistente -> Cadastrar "<termo>" -> #modalPdvNovoCliente (POST /admin/customers/soft)
        await adminPage.document.querySelector('#btnPdvModoPesquisaCliente').click()
        await adminPage.setInput('#pdvBuscaCliente', 'Carlos PDV Silencioso')
        await adminPage.flushAsync(280)
        const btnCadastrarTermo = adminPage.document.querySelector('#btnPdvCadastrarTermo')
        assert.ok(btnCadastrarTermo && btnCadastrarTermo.hidden === false)
        assert.ok(btnCadastrarTermo.textContent.includes('Carlos PDV Silencioso'))
        await btnCadastrarTermo.click()

        const modalNovoCli = adminPage.document.querySelector('#modalPdvNovoCliente')
        assert.equal(modalNovoCli.open, true)
        assert.equal(adminPage.document.querySelector('#pdvCadNome').value, 'Carlos PDV Silencioso')
        await adminPage.setInput('#pdvCadTelefone', '(55) 99123-4567')
        await adminPage.setInput('#pdvCadCep', '29010000')
        await adminPage.flushAsync(80)
        assert.equal(adminPage.document.querySelector('#pdvCadRua').value, 'Rua Teste')
        assert.equal(adminPage.document.querySelector('#pdvCadBairro').value, 'Centro')
        await adminPage.setInput('#pdvCadNumero', '321')
        await adminPage.submitForm('#formPdvNovoCliente')
        await adminPage.flushAsync(80)
        assert.equal(modalNovoCli.open, false)
        assert.ok(adminPage.document.querySelector('#pdvClienteSelecionado').textContent.includes('Carlos PDV Silencioso'))

        // Delivery + endereço do cliente criado + Dinheiro + Troco
        await adminPage.setInput('#pdvModalidade', 'delivery')
        await adminPage.flushAsync(60)
        await adminPage.setInput('#pdvPagamento', 'Dinheiro')
        await adminPage.setInput('#pdvTrocoPara', '200')
        await adminPage.setInput('#pdvObservacoes', 'Sem gengibre')

        // Clique duplo simultâneo -> trava enviando permite apenas 1 POST /pedidos
        const pedidosAntes = mockServer.state.orders.length
        const btnFinalizar = adminPage.document.querySelector('#btnPdvFinalizar')
        const p1 = btnFinalizar.click()
        const p2 = btnFinalizar.click()
        await Promise.all([p1, p2])
        await adminPage.flushAsync(120)

        assert.equal(mockServer.state.orders.length, pedidosAntes + 1)
        const pedidoPdv = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.equal(pedidoPdv.origin, 'pdv')
        assert.equal(pedidoPdv.order_type, 'delivery')
        assert.equal(pedidoPdv.delivery_fee, 10)
        assert.equal(pedidoPdv.unit_items[0].quantity, 5)
        assert.equal(pedidoPdv.addons[0].name, 'Molho tarê')
        const silentUser = mockServer.state.users.find((u) => u.id === pedidoPdv.customer_id)
        assert.ok(silentUser && silentUser.phone === '55991234567' && silentUser.password === null)

        // Fecha PDV e confere badge PDV na aba Pedidos + zero innerHTML
        await adminPage.document.querySelector('#btnSairPdv').click()
        const tabPedidos = adminPage.document.querySelectorAll('.admin__tab').find((b) => b.dataset.aba === 'pedidos')
        await tabPedidos.click()
        await adminPage.flushAsync(80)
        const cardPdv = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedidoPdv.id}`))
        assert.ok(cardPdv && cardPdv.textContent.includes('PDV'))
        assert.equal(adminPage.document.querySelector('#aba_pdv')._innerHTMLWrites, 0)
    })

    it('T-FE-02: Aba Pedidos exibe badges whatsapp_status e botão Reenviar WhatsApp com trava enviando (online e 503 offline)', async () => {
        const cpfAdmin = gerarCpfValido(71)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin WA',
            password: 'SenhaAdminWa123!',
            cpf: cpfAdmin,
            phone: '27999002233',
            address: 'Rua WA, 1',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const pedFalhoId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: pedFalhoId,
            customer_id: adminId,
            order_items_id: 1,
            total_amount: 49.9,
            status: 'Confirmado',
            origin: 'pdv',
            whatsapp_status: 'failed',
            whatsapp_error: 'Bot desconectado. Verifique a leitura do QR Code no container bot.',
            payment_method: 'Dinheiro',
            order_date: new Date().toISOString(),
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9 }],
        })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin WA' }) },
        })
        await adminPage.flushAsync(80)

        const tabPedidos = adminPage.document.querySelectorAll('.admin__tab').find((b) => b.dataset.aba === 'pedidos')
        await tabPedidos.click()
        await adminPage.flushAsync(60)

        const card = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedFalhoId}`))
        assert.ok(card.textContent.includes('WhatsApp Falhou'))
        assert.ok(card.textContent.includes('Bot desconectado. Verifique a leitura do QR Code no container bot.'))

        // 1) Bot online + duplo clique -> apenas 1 POST /admin/orders/:id/resend-whatsapp -> badge vira WhatsApp Enviado
        mockServer.state.botReady = true
        const reqAntes = mockServer.state.requests.filter((r) => r.path.includes('resend-whatsapp')).length
        const btnReenviar = card.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Reenviar WhatsApp')
        assert.ok(btnReenviar)
        const r1 = btnReenviar.click()
        const r2 = btnReenviar.click()
        await Promise.all([r1, r2])
        await adminPage.flushAsync(100)

        const reqDepois = mockServer.state.requests.filter((r) => r.path.includes('resend-whatsapp')).length
        assert.equal(reqDepois, reqAntes + 1)
        const cardAtualizado = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedFalhoId}`))
        assert.ok(cardAtualizado.textContent.includes('WhatsApp Enviado'))

        // 2) Bot offline -> 503 exibe mensagem operacional segura e atualiza badge para WhatsApp Falhou
        mockServer.state.botReady = false
        const btnReenviar2 = cardAtualizado.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Reenviar WhatsApp')
        await btnReenviar2.click()
        await adminPage.flushAsync(100)
        assert.equal(
            adminPage.document.querySelector('#mensagemAdmin').textContent,
            'Bot desconectado. Verifique a leitura do QR Code no container bot.'
        )
        const cardPosFalha = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${pedFalhoId}`))
        assert.ok(cardPosFalha.textContent.includes('WhatsApp Falhou'))
    })

    it('T-FE-03: Fluxo Esqueci minha senha / Ativar conta em 2 etapas no login.html (DDD 55, trava enviando, erro 503/429 e redefinição + login)', async () => {
        mockServer.state.users.push({
            id: mockServer.state.nextId++,
            name: 'Cliente OTP Frontend',
            password: null,
            cpf: null,
            phone: '55998877665',
            role: 'user',
        })

        const loginPage = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        const btnAbrir = loginPage.document.querySelector('#btnEsqueciSenha')
        const modalOtp = loginPage.document.querySelector('#modalRecuperarSenha')
        assert.ok(btnAbrir && modalOtp)

        await btnAbrir.click()
        assert.equal(modalOtp.open, true)
        assert.equal(loginPage.document.querySelector('#etapaOtpTelefone').hidden, false)
        assert.equal(loginPage.document.querySelector('#etapaOtpCodigo').hidden, true)

        // Bot offline -> 503 exibido com segurança na etapa 1
        mockServer.state.botReady = false
        await loginPage.setInput('#otpTelefone', '55998877665')
        await loginPage.submitForm('#formOtpTelefone')
        await loginPage.flushAsync(60)
        assert.equal(
            loginPage.document.querySelector('#mensagemOtp').textContent,
            'Serviço de envio de código via WhatsApp indisponível no momento. Tente novamente em instantes.'
        )
        assert.equal(loginPage.document.querySelector('#etapaOtpCodigo').hidden, true)

        // Bot online + duplo submit -> apenas 1 POST /auth/forgot-password e libera etapa 2
        mockServer.state.botReady = true
        const forgotAntes = mockServer.state.requests.filter((r) => r.path === '/auth/forgot-password').length
        const s1 = loginPage.submitForm('#formOtpTelefone')
        const s2 = loginPage.submitForm('#formOtpTelefone')
        await Promise.all([s1, s2])
        await loginPage.flushAsync(80)
        const forgotDepois = mockServer.state.requests.filter((r) => r.path === '/auth/forgot-password').length
        assert.equal(forgotDepois, forgotAntes + 1)
        assert.equal(loginPage.document.querySelector('#etapaOtpCodigo').hidden, false)

        // Código errado -> erro na etapa 2
        const validOtp = mockServer.state.lastOtpByPhone['55998877665']
        assert.ok(/^\d{6}$/.test(validOtp))
        await loginPage.setInput('#otpCodigo', validOtp === '000000' ? '111111' : '000000')
        await loginPage.setInput('#otpNovaSenha', 'SenhaAtivada123!')
        await loginPage.setInput('#otpConfirmarSenha', 'SenhaAtivada123!')
        await loginPage.submitForm('#formOtpCodigo')
        await loginPage.flushAsync(60)
        assert.equal(
            loginPage.document.querySelector('#mensagemOtp').textContent,
            'Código inválido ou expirado. Solicite um novo código.'
        )
        assert.equal(modalOtp.open, true)

        // Código válido -> fecha modal, pré-preenche WhatsApp no login e permite entrar
        await loginPage.setInput('#otpCodigo', validOtp)
        await loginPage.submitForm('#formOtpCodigo')
        await loginPage.flushAsync(80)
        assert.equal(modalOtp.open, false)
        assert.equal(loginPage.document.querySelector('#identificador').value, '(55) 99887-7665')

        await loginPage.setInput('#senha', 'SenhaAtivada123!')
        await loginPage.submitForm('#formLogin')
        await loginPage.flushAsync(80)
        assert.equal(loginPage.window.location.href.endsWith('cardapio.html'), true)
    })

    it('T-FE-04: Aba Horários permite fechar dia da semana, adicionar 2 turnos e salvar com trava enviando (PUT /store/schedule)', async () => {
        const cpfAdmin = gerarCpfValido(73)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Horários',
            password: 'SenhaAdminHor123!',
            cpf: cpfAdmin,
            phone: '27999004455',
            address: 'Rua Horários, 1',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Horários' }) },
        })
        await adminPage.flushAsync(80)

        const tabHorarios = adminPage.document.querySelector('#tabHorarios')
        assert.ok(tabHorarios, 'Aba #tabHorarios deve existir em admin.html')
        await tabHorarios.click()
        await adminPage.flushAsync(60)
        assert.equal(adminPage.document.querySelector('#aba_horarios').hidden, false)

        // Desmarca Segunda-feira (dia '1') como fechada
        const linhaSeg = adminPage.document.querySelector('.horarios__dia[data-dia="1"]')
        assert.ok(linhaSeg)
        const checkSeg = linhaSeg.querySelector('.horarios__dia__ativo')
        checkSeg.checked = false
        await checkSeg.dispatchEvent({ type: 'change' })

        // Na Terça-feira (dia '2'), adiciona 2º turno (manhã 11:00 - 14:30 além do padrão 18:30 - 22:30)
        const linhaTer = adminPage.document.querySelector('.horarios__dia[data-dia="2"]')
        assert.ok(linhaTer)
        const btnAddTer = linhaTer.querySelector('.horarios__btn__add')
        await btnAddTer.click()

        const turnosTer = linhaTer.querySelectorAll('.horarios__turno')
        assert.equal(turnosTer.length, 2)
        turnosTer[1].querySelector('.horarios__input__open').value = '11:00'
        turnosTer[1].querySelector('.horarios__input__close').value = '14:30'

        // Clique duplo simultâneo em Salvar -> apenas 1 PUT /store/schedule
        const reqAntes = mockServer.state.requests.filter((r) => r.path === '/store/schedule').length
        const btnSalvar = adminPage.document.querySelector('#btnSalvarHorarios')
        const p1 = btnSalvar.click()
        const p2 = btnSalvar.click()
        await Promise.all([p1, p2])
        await adminPage.flushAsync(80)

        const reqsDepois = mockServer.state.requests.filter((r) => r.path === '/store/schedule')
        assert.equal(reqsDepois.length, reqAntes + 1)
        assert.equal(mockServer.state.businessHours['1'].enabled, false)
        assert.equal(mockServer.state.businessHours['2'].shifts.length, 2)
        assert.ok(adminPage.document.querySelector('#mensagemHorarios').textContent.includes('sucesso'))
        assert.equal(adminPage.document.querySelector('#aba_horarios')._innerHTMLWrites, 0)
    })

    it('T-FE-05: PDV Consumer adiciona 3 itens com Ficha Técnica/obs rápidas, remove 1, pesquisa cliente inexistente e fecha pilha por ESC', async () => {
        const cpfAdmin = gerarCpfValido(74)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Consumer FE05',
            password: 'SenhaAdminFe05!',
            cpf: cpfAdmin,
            phone: '27999005566',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            pageUrl: 'http://localhost:5500/html/admin.html#pdv',
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Consumer FE05' }) },
        })
        await adminPage.flushAsync(80)
        assert.equal(adminPage.document.body.classList.contains('modo-pdv-ativo'), true)
        assert.ok(adminPage.document.querySelector('header'))

        await adminPage.document.querySelector('#btnPdvCriarPedido').click()
        const modalCriar = adminPage.document.querySelector('#modalPdvCriarPedido')
        const modalItem = adminPage.document.querySelector('#modalPdvItem')
        const modalNovoCli = adminPage.document.querySelector('#modalPdvNovoCliente')

        // Item 1: Temaki -> desmarca cebolinha na ficha técnica + marca obs rápida
        await adminPage.setInput('#pdvBuscaItem', 'Temaki')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        assert.equal(modalItem.open, true)
        const checkCebolinha = adminPage.document
            .querySelectorAll('#pdvItemFichaTecnica input[type="checkbox"]')
            .find((c) => String(c.value || '').toLowerCase().includes('cebolinha'))
        assert.ok(checkCebolinha && checkCebolinha.checked === true)
        checkCebolinha.checked = false
        await checkCebolinha.dispatchEvent({ type: 'change', target: checkCebolinha })
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()

        // Item 2: Yakisoba + obs livre
        await adminPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await adminPage.setInput('#pdvItemObsLivre', 'Molhos separados')
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()

        // Item 3: Coca-Cola -> e remove 1 item antes de fechar
        await adminPage.setInput('#pdvBuscaItem', 'Coca-Cola')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()

        const linhasComanda = adminPage.document.querySelectorAll('#pdvListaComanda .pdv__comanda__linha')
        assert.equal(linhasComanda.length, 3)
        await linhasComanda[2].querySelector('.pdv__comanda__remover').click()
        assert.equal(adminPage.document.querySelectorAll('#pdvListaComanda .pdv__comanda__linha').length, 2)

        // Direita: Pesquisa cliente por número não encontrado -> Cadastrar "<numero>" pré-preenche telefone sem senha
        await adminPage.document.querySelector('#btnPdvModoPesquisaCliente').click()
        await adminPage.setInput('#pdvBuscaCliente', '55997778899')
        await adminPage.flushAsync(280)
        await adminPage.document.querySelector('#btnPdvCadastrarTermo').click()
        assert.equal(modalNovoCli.open, true)
        assert.equal(modalNovoCli.querySelectorAll('input[type="password"]').length, 0)
        assert.equal(adminPage.document.querySelector('#pdvCadTelefone').value, '(55) 99777-8899')

        // Testa pilha ESC: fecha modalNovoCli -> volta modalCriar; depois abre modalItem -> ESC fecha modalItem -> ESC fecha modalCriar -> ESC sai do PDV para Dashboard
        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(modalNovoCli.open, false)
        assert.equal(modalCriar.open, true)

        await adminPage.setInput('#pdvBuscaItem', 'Temaki')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        assert.equal(modalItem.open, true)

        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(modalItem.open, false)
        assert.equal(modalCriar.open, true)

        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(modalCriar.open, false)
        assert.equal(adminPage.document.body.classList.contains('modo-pdv-ativo'), true)

        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(adminPage.document.body.classList.contains('modo-pdv-ativo'), false)
        assert.equal(adminPage.document.querySelector('#aba_dashboard').hidden, false)
    })

    it('T-FE-06: #modalPedido da aba Pedidos permite adicionar 3 itens com notas individuais, remover 1 e editar itens em PUT /pedidos/:id', async () => {
        const cpfAdmin = gerarCpfValido(75)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Modal Multi',
            password: 'SenhaAdminFe06!',
            cpf: cpfAdmin,
            phone: '27999006677',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Modal Multi' }) },
        })
        await adminPage.flushAsync(80)

        await adminPage.document.querySelectorAll('.admin__tab').find((b) => b.dataset.aba === 'pedidos').click()
        await adminPage.document.querySelector('#btnNovoPedido').click()
        assert.equal(adminPage.document.querySelector('#modalPedido').open, true)

        await adminPage.setInput('#pedidoCustomerId', String(adminId))
        await adminPage.setInput('#pedidoOrderType', 'pickup')

        // Adiciona 3 itens no #modalPedido e remove 1
        for (const row of [
            { id: '1', qty: '1', note: 'Sem cebolinha' },
            { id: '2', qty: '1', note: 'Sem shoyo' },
            { id: '5', qty: '2', note: 'Com gelo' },
        ]) {
            await adminPage.setInput('#pedidoMenuItemId', row.id)
            await adminPage.setInput('#pedidoQuantity', row.qty)
            await adminPage.setInput('#pedidoItemNote', row.note)
            await adminPage.document.querySelector('#btnAdicionarItemModalPedido').click()
        }
        const itensLista = adminPage.document.querySelectorAll('#listaItensModalPedido .admin__modal__item__row')
        assert.equal(itensLista.length, 3)
        await itensLista[2].querySelector('button').click()
        assert.equal(adminPage.document.querySelectorAll('#listaItensModalPedido .admin__modal__item__row').length, 2)

        await adminPage.submitForm('#formPedido')
        await adminPage.flushAsync(100)
        const created = mockServer.state.orders[mockServer.state.orders.length - 1]
        assert.equal(created.order_items.length, 2)
        assert.equal(created.order_items[0].notes, 'Sem cebolinha')
        assert.equal(created.order_items[1].notes, 'Sem shoyo')

        // Abre Edição no pedido criado e adiciona 3º item
        const card = adminPage.document
            .querySelectorAll('#listaPedidos .admin__card')
            .find((c) => c.textContent.includes(`Pedido #${created.id}`))
        const btnEditar = card.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Editar')
        await btnEditar.click()
        assert.equal(adminPage.document.querySelectorAll('#listaItensModalPedido .admin__modal__item__row').length, 2)

        await adminPage.setInput('#pedidoMenuItemId', '3')
        await adminPage.setInput('#pedidoQuantity', '1')
        await adminPage.setInput('#pedidoItemNote', 'Sem gergelim')
        await adminPage.document.querySelector('#btnAdicionarItemModalPedido').click()
        await adminPage.submitForm('#formPedido')
        await adminPage.flushAsync(100)

        const updated = mockServer.state.orders.find((o) => o.id === created.id)
        assert.equal(updated.order_items.length, 3)
        assert.equal(updated.order_items[2].notes, 'Sem gergelim')
    })

    it('T-FE-07: cadastro.html detecta conta soft do PDV sem vazar PII, pré-preenche nome/endereço após OTP no WhatsApp e tolera bot 503', async () => {
        const softId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: softId,
            name: 'Patrícia Soft PDV',
            password: null,
            cpf: null,
            phone: '55998811223',
            address: 'Rua das Palmeiras, 404 - Centro, Vitória/ES',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: softId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua das Palmeiras',
            numero_casa: '404',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: 'Casa amarela',
        })

        const cadPage = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        assert.equal(cadPage.document.querySelector('#blocoAtivacaoSoft').hidden, true)

        // Digitar número soft exibe aviso sem mostrar nome/endereço ainda
        await cadPage.setInput('#telefone', '(55) 99881-1223')
        await cadPage.flushAsync(250)
        assert.equal(cadPage.document.querySelector('#blocoAtivacaoSoft').hidden, false)
        assert.equal(cadPage.document.querySelector('#nome').value, '')
        assert.equal(cadPage.document.querySelector('#rua').value, '')

        // Bot offline -> 503 amigável sem bloquear preenchimento manual
        mockServer.state.botReady = false
        await cadPage.document.querySelector('#btnEnviarOtpSoft').click()
        await cadPage.flushAsync(60)
        assert.equal(
            cadPage.document.querySelector('#mensagemSoftCadastro').textContent,
            'Serviço de envio de código via WhatsApp indisponível no momento. Tente novamente em instantes.'
        )

        // Bot online -> envia código e ao confirmar carrega nome e endereço completos
        mockServer.state.botReady = true
        await cadPage.document.querySelector('#btnEnviarOtpSoft').click()
        await cadPage.flushAsync(80)
        assert.equal(cadPage.document.querySelector('#blocoCodigoSoft').hidden, false)
        const otpValido = mockServer.state.lastOtpByPhone['55998811223']
        assert.ok(/^\d{6}$/.test(otpValido))

        await cadPage.setInput('#inputCodigoSoft', otpValido)
        await cadPage.document.querySelector('#btnValidarOtpSoft').click()
        await cadPage.flushAsync(80)
        assert.equal(cadPage.document.querySelector('#nome').value, 'Patrícia Soft PDV')
        assert.equal(cadPage.document.querySelector('#rua').value, 'Rua das Palmeiras')
        assert.equal(cadPage.document.querySelector('#numero').value, '404')
        assert.equal(cadPage.document.querySelector('#bairro').value, 'Centro')
        assert.equal(cadPage.document.querySelector('#cidade').value, 'Vitória')

        // Completa CPF e senha e finaliza cadastro mantendo mesmo ID e sem duplicar endereço
        await cadPage.setInput('#cpf', gerarCpfValido(76))
        await cadPage.setInput('#senha', 'SenhaPatySoft123!')
        await cadPage.setInput('#crie__senha', 'SenhaPatySoft123!')
        await cadPage.submitForm('#formCadastro')
        await cadPage.flushAsync(120)

        assert.equal(mockServer.state.addresses.filter((a) => a.customer_id === softId).length, 1)
        assert.equal(cadPage.redirects.at(-1), 'cardapio.html')
    })

    it('T-FE-08: PDV Consumer 3 telas (order-window -> payment-modal -> sub-modal) bloqueio F8, divisão, SHIFT+cédula, .is-paid e duplo clique Finalizar F7', async () => {
        const cpfAdmin = gerarCpfValido(80)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Stenio Admin PDV',
            password: 'SenhaAdminFe08!',
            cpf: cpfAdmin,
            phone: '27999008811',
            role: 'admin',
        })
        const custId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: custId,
            name: 'Mariana Comanda',
            password: null,
            cpf: null,
            phone: '27998112233',
            role: 'user',
            addresses: [],
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            pageUrl: 'http://localhost:5500/html/admin.html#pdv',
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Stenio Admin PDV' }) },
        })
        await adminPage.flushAsync(90)

        await adminPage.document.querySelector('#btnPdvCriarPedido').click()
        const modalCriar = adminPage.document.querySelector('#modalPdvCriarPedido')
        assert.equal(modalCriar.open, true)
        assert.equal(modalCriar.classList.contains('order-window'), true)
        assert.ok(adminPage.document.querySelector('#pdvCriadoPorNome').textContent.includes('Stenio Admin PDV'))

        // Adiciona Yakisoba (38,00) + Temaki (29,50) = R$ 67,50
        await adminPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()

        await adminPage.setInput('#pdvBuscaItem', 'Temaki')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()
        assert.equal(adminPage.document.querySelectorAll('#pdvListaComanda .pdv__comanda__linha').length, 2)

        // Vincula cliente existente via Vincular Cliente (F11)
        await adminPage.document.querySelector('#btnPdvVincularClienteF11').click()
        await adminPage.setInput('#pdvBuscaCliente', 'Mariana Comanda')
        await adminPage.flushAsync(250)
        const resultadoCli = adminPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0]
        assert.ok(resultadoCli)
        await resultadoCli.click()
        await adminPage.setInput('#pdvModalidade', 'pickup')

        // Toggle Bloquear Pedido (F8) impede remoção de item enquanto ativo
        const chkBloquear = adminPage.document.querySelector('#pdvBloquearPedido')
        chkBloquear.checked = true
        await chkBloquear.dispatchEvent({ type: 'change', target: chkBloquear })
        await adminPage.document.querySelectorAll('#pdvListaComanda .pdv__comanda__remover')[0].click()
        assert.equal(adminPage.document.querySelectorAll('#pdvListaComanda .pdv__comanda__linha').length, 2)
        chkBloquear.checked = false
        await chkBloquear.dispatchEvent({ type: 'change', target: chkBloquear })

        // Alterna Exibição Completa
        const chkCompleta = adminPage.document.querySelector('#pdvExibicaoCompleta')
        chkCompleta.checked = false
        await chkCompleta.dispatchEvent({ type: 'change', target: chkCompleta })
        chkCompleta.checked = true
        await chkCompleta.dispatchEvent({ type: 'change', target: chkCompleta })

        // Abre Tela 2 (.payment-modal) por PAGAMENTO (F5)
        await adminPage.document.querySelector('#btnPdvAbrirPagamento').click()
        const modalPag = adminPage.document.querySelector('#modalPdvPagamento')
        assert.equal(modalPag.open, true)
        assert.equal(modalPag.classList.contains('payment-modal'), true)
        assert.ok(adminPage.document.querySelector('#pdvPagamentoClienteFaixa').textContent.includes('Mariana Comanda'))

        // Divisão por 2 pessoas -> R$ 33,75 / pessoa
        await adminPage.setInput('#pdvDividirPessoas', '2')
        assert.ok(adminPage.document.querySelector('#pdvValorPorPessoa').textContent.includes('33,75'))

        // Abre Tela 3 (.payment-entry-submodal) clicando em B - Débito
        await adminPage.document.querySelector('#pdvMetodosGrid [data-metodo="debito"]').click()
        const submodal = adminPage.document.querySelector('#pdvSubmodalPagamento')
        assert.equal(submodal.classList.contains('is-open'), true)

        // 20,00 + SHIFT+10,00 = 30,00; Bandeira Visa + aut + obs; Salvar
        await adminPage.document.querySelector('#pdvSubmodalPagamento [data-valor="20"]').click()
        const btn10 = adminPage.document.querySelector('#pdvSubmodalPagamento [data-valor="10"]')
        await btn10.dispatchEvent({ type: 'click', target: btn10, shiftKey: true })
        assert.equal(adminPage.document.querySelector('#pdvSubmodalValor').value, '30,00')

        await adminPage.document.querySelector('#pdvSubmodalPagamento [data-bandeira="Visa"]').click()
        await adminPage.setInput('#pdvSubmodalAut', '123456')
        await adminPage.setInput('#pdvSubmodalObs', 'Cartão cliente')
        await adminPage.document.querySelector('#btnPdvSubmodalSalvar').click()

        assert.equal(submodal.classList.contains('is-open'), false)
        const entradas1 = adminPage.document.querySelectorAll('#pdvListaPagamentos .payment-entry')
        assert.equal(entradas1.length, 1)
        assert.ok(entradas1[0].textContent.includes('Cartão de Débito (Visa)'))
        assert.ok(entradas1[0].textContent.includes('30,00'))
        assert.ok(adminPage.document.querySelector('#pdvPagamentoFalta').textContent.includes('37,50'))
        assert.ok(adminPage.document.querySelector('#pdvPagamentoTotalPago').textContent.includes('30,00'))
        assert.equal(modalPag.classList.contains('is-paid'), false)

        // 2º pagamento: Pix com [B] Faltando + Enter -> quita (Falta: 0,00 + .is-paid)
        await adminPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await adminPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        assert.equal(adminPage.document.querySelector('#pdvSubmodalValor').value, '37,50')
        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Enter' })

        assert.equal(submodal.classList.contains('is-open'), false)
        assert.ok(adminPage.document.querySelector('#pdvPagamentoFalta').textContent.includes('0,00'))
        assert.ok(adminPage.document.querySelector('#pdvPagamentoTotalPago').textContent.includes('67,50'))
        assert.equal(modalPag.classList.contains('is-paid'), true)

        // Duplo clique em Finalizar (F7) -> apenas 1 POST /pedidos
        const pedidosAntes = mockServer.state.orders.length
        const btnFin = adminPage.document.querySelector('#btnPdvPagamentoFinalizar')
        await Promise.all([btnFin.click(), btnFin.click()])
        await adminPage.flushAsync(120)

        assert.equal(mockServer.state.orders.length, pedidosAntes + 1)
        const pedidoCriado = mockServer.state.orders.at(-1)
        assert.equal(pedidoCriado.origin, 'pdv')
        assert.ok(String(pedidoCriado.notes || '').includes('Visa'))
        assert.ok(String(pedidoCriado.notes || '').includes('Pix'))
        assert.equal(modalPag.open, false)
        assert.equal(modalCriar.open, false)
    })

    it('T-FE-09: PDV Consumer atalhos F5/A/L/ESC, remoção de lançamento, troco Dinheiro e Finalizar e Imprimir F9', async () => {
        const cpfAdmin = gerarCpfValido(81)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin FE09',
            password: 'SenhaAdminFe09!',
            cpf: cpfAdmin,
            phone: '27999008822',
            role: 'admin',
        })
        const custId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: custId,
            name: 'Lucas Balcão',
            password: null,
            cpf: null,
            phone: '27997112233',
            role: 'user',
            addresses: [],
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            pageUrl: 'http://localhost:5500/html/admin.html#pdv',
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin FE09' }) },
        })
        await adminPage.flushAsync(90)

        await adminPage.document.querySelector('#btnPdvCriarPedido').click()

        // Combo Salmão Individual (49,90) + cliente em Retirada
        await adminPage.setInput('#pdvBuscaItem', 'Combo Salmão Individual')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()

        await adminPage.document.querySelector('#btnPdvModoPesquisaCliente').click()
        await adminPage.setInput('#pdvBuscaCliente', 'Lucas Balcão')
        await adminPage.flushAsync(250)
        await adminPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await adminPage.setInput('#pdvModalidade', 'pickup')

        // F5 abre modal de pagamento; tecla 'a' abre Dinheiro
        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'F5' })
        const modalPag = adminPage.document.querySelector('#modalPdvPagamento')
        const submodal = adminPage.document.querySelector('#pdvSubmodalPagamento')
        assert.equal(modalPag.open, true)

        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'a' })
        assert.equal(submodal.classList.contains('is-open'), true)

        // Clica 100,00 -> Limpar [L] zera para 0,00 -> clica 100,00 -> Salvar
        await adminPage.document.querySelector('#pdvSubmodalPagamento [data-valor="100"]').click()
        assert.equal(adminPage.document.querySelector('#pdvSubmodalValor').value, '100,00')
        await adminPage.document.querySelector('#btnPdvSubmodalLimpar').click()
        assert.equal(adminPage.document.querySelector('#pdvSubmodalValor').value, '0,00')
        await adminPage.document.querySelector('#pdvSubmodalPagamento [data-valor="100"]').click()
        await adminPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        assert.equal(modalPag.classList.contains('is-paid'), true)

        // Remove lançamento -> volta estado vazio e remove .is-paid
        await adminPage.document.querySelector('#pdvListaPagamentos .payment-entry__remover').click()
        assert.equal(modalPag.classList.contains('is-paid'), false)
        assert.ok(adminPage.document.querySelector('#pdvListaPagamentos').textContent.includes('Nenhum Pagamento Adicionado.'))
        assert.ok(adminPage.document.querySelector('#pdvPagamentoFalta').textContent.includes('49,90'))

        // Lança 100,00 novamente e clica Finalizar e Imprimir (F9)
        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'a' })
        await adminPage.document.querySelector('#pdvSubmodalPagamento [data-valor="100"]').click()
        await adminPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await adminPage.document.querySelector('#btnPdvPagamentoFinalizarImprimir').click()
        await adminPage.flushAsync(140)

        const pedidoDin = mockServer.state.orders.at(-1)
        assert.equal(pedidoDin.payment_method, 'Dinheiro')
        assert.equal(Number(pedidoDin.change_for), 100)
        const printReq = mockServer.state.requests.find(
            (r) => r.method === 'POST' && r.path === `/pedidos/${pedidoDin.id}/imprimir`
        )
        assert.ok(printReq, 'Finalizar e Imprimir (F9) deve disparar POST /pedidos/:id/imprimir')

        // Verifica pilha ESC de 4 níveis (submodal -> modalPag -> modalCriar -> sair PDV)
        await adminPage.document.querySelector('#btnPdvCriarPedido').click()
        await adminPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await adminPage.flushAsync(30)
        await adminPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()
        await adminPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'a' })
        assert.equal(submodal.classList.contains('is-open'), true)

        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(submodal.classList.contains('is-open'), false)
        assert.equal(modalPag.open, true)

        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(modalPag.open, false)
        assert.equal(adminPage.document.querySelector('#modalPdvCriarPedido').open, true)

        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(adminPage.document.querySelector('#modalPdvCriarPedido').open, false)
        assert.equal(adminPage.document.body.classList.contains('modo-pdv-ativo'), true)

        await adminPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(adminPage.document.body.classList.contains('modo-pdv-ativo'), false)
    })

    it('T-FE-10: Rota dedicada html/pdv.html: guard admin, popover F3, Ficha Técnica, Cliente Soft F11, Opções F12, Pagamento F5 e pilha ESC voltando para admin.html', async () => {
        // 1) Usuário comum (não admin) é bloqueado em html/pdv.html e link de login usa redirect=pdv.html seguro
        const cpfUser = gerarCpfValido(82)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Sem Admin',
            password: 'SenhaUserFe10!',
            cpf: cpfUser,
            phone: '27996001122',
            role: 'user',
        })
        const tokenUser = mockServer.signJwt({ id: userId, cpf: cpfUser, role: 'user' })
        const pdvBlockedPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenUser },
            initialStorage: { shima_usuario: JSON.stringify({ id: userId, name: 'Cliente Sem Admin' }) },
        })
        await pdvBlockedPage.flushAsync(80)
        assert.equal(pdvBlockedPage.document.querySelector('#pdvBloqueado').hidden, false)
        assert.equal(pdvBlockedPage.document.querySelector('#pdvApp').hidden, true)
        assert.equal(
            pdvBlockedPage.document.querySelector('#linkLoginPdv').getAttribute('href'),
            'login.html?redirect=pdv.html'
        )
        assert.equal(pdvBlockedPage.context.window.SHIMA_API.validarDestinoRelativo('pdv.html'), 'pdv.html')

        // 2) Admin carrega html/pdv.html com tela cheia .order-window e popover Produtos (F3) inicialmente fechado
        const cpfAdmin = gerarCpfValido(83)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Guilherme Admin Rota',
            password: 'SenhaAdminFe10!',
            cpf: cpfAdmin,
            phone: '27999008833',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        mockServer.state.cashRegisters.push({
            id: mockServer.state.nextCashRegisterId++,
            opened_by_id: adminId,
            opened_by_name: 'Guilherme Admin Rota',
            status: 'open',
            initial_balance: 50,
            opened_at: new Date().toISOString(),
        })
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Guilherme Admin Rota' }) },
        })
        await pdvPage.flushAsync(90)

        assert.equal(pdvPage.document.querySelector('#pdvApp').hidden, false)
        assert.equal(pdvPage.document.querySelector('#pdvBloqueado').hidden, true)
        assert.equal(pdvPage.document.querySelector('#pdvViewPedidos').hidden, false)
        assert.equal(pdvPage.document.querySelector('#pdvViewComanda').hidden, true)

        // Abre a Comanda a partir do botão + Novo Pedido (F2) da tela inicial Pedidos do Dia
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.flushAsync(40)
        assert.equal(pdvPage.document.querySelector('#pdvViewComanda').hidden, false)
        assert.ok(pdvPage.document.querySelector('#pdvCriadoPorNome').textContent.includes('Guilherme Admin Rota'))
        const popover = pdvPage.document.querySelector('#pdvPopoverProdutos')
        assert.equal(popover.hidden, true)

        // 3) Abre popover Produtos (F3) e adiciona Yakisoba (38,00) + Temaki (29,50) com retirada na Ficha Técnica
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        assert.equal(popover.hidden, false)
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(30)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Temaki')
        await pdvPage.flushAsync(30)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        const checksFicha = pdvPage.document.querySelectorAll('#pdvItemFichaTecnica input[type="checkbox"]')
        const ingAlvo = checksFicha.find((c) => /cebolinha/i.test(c.value)) || checksFicha[0]
        const ingNome = ingAlvo.value
        ingAlvo.checked = false
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        assert.equal(pdvPage.document.querySelectorAll('#pdvListaComanda .pdv__comanda__linha').length, 2)
        assert.ok(pdvPage.document.querySelector('#pdvSubtotalPreview').textContent.includes('67,50'))

        // 4) Busca inline de Cliente (F11) -> busca termo inexistente -> Cadastrar termo -> Modal Soft sem senha + ViaCEP
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'F11' })
        assert.equal(pdvPage.document.querySelector('#pdvBuscaCliente').focused, true)
        await pdvPage.setInput('#pdvBuscaCliente', 'Rafael Rota PDV')
        await pdvPage.flushAsync(250)
        const btnCadastrarTermo = pdvPage.document.querySelector('#btnPdvCadastrarTermo')
        assert.equal(btnCadastrarTermo.hidden, false)
        await btnCadastrarTermo.click()

        const modalNovoCli = pdvPage.document.querySelector('#modalPdvNovoCliente')
        assert.equal(modalNovoCli.open, true)
        assert.equal(modalNovoCli.querySelectorAll('input[type="password"]').length, 0)
        await pdvPage.setInput('#pdvCadNome', 'Rafael Rota PDV')
        await pdvPage.setInput('#pdvCadTelefone', '(27) 99555-4433')
        await pdvPage.setInput('#pdvCadCep', '29010-000')
        await pdvPage.flushAsync(50)
        await pdvPage.submitForm('#formPdvNovoCliente')
        await pdvPage.flushAsync(90)

        assert.equal(modalNovoCli.open, false)
        assert.ok(pdvPage.document.querySelector('#pdvResumoClientePill').textContent.includes('Rafael Rota PDV'))

        // 5) Dropdown de Modalidade direto na barra lateral -> altera para Retirada no balcão (pickup) e verifica Mais Opções (F12)
        await pdvPage.setInput('#pdvModalidade', 'pickup')
        assert.ok(pdvPage.document.querySelector('#pdvResumoEntregaPill').textContent.includes('Retirada'))
        await pdvPage.document.querySelector('#btnPdvMaisOpcoesF12').click()
        const modalOpcoes = pdvPage.document.querySelector('#modalPdvOpcoes')
        assert.equal(modalOpcoes.open, true)
        await pdvPage.document.querySelector('#btnPdvAplicarOpcoes').click()
        assert.equal(modalOpcoes.open, false)

        // 6) F5 abre Pagamento split-screen -> 20,00 + SHIFT+10,00 Débito Visa + Pix Faltando + Enter -> .is-paid -> Finalizar
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'F5' })
        const modalPag = pdvPage.document.querySelector('#modalPdvPagamento')
        const submodal = pdvPage.document.querySelector('#pdvSubmodalPagamento')
        assert.equal(modalPag.open, true)

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="debito"]').click()
        assert.equal(submodal.classList.contains('is-open'), true)
        await pdvPage.document.querySelector('#pdvSubmodalPagamento [data-valor="20"]').click()
        const btn10 = pdvPage.document.querySelector('#pdvSubmodalPagamento [data-valor="10"]')
        await btn10.dispatchEvent({ type: 'click', target: btn10, shiftKey: true })
        assert.equal(pdvPage.document.querySelector('#pdvSubmodalValor').value, '30,00')
        await pdvPage.document.querySelector('#pdvSubmodalPagamento [data-bandeira="Visa"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        assert.equal(modalPag.classList.contains('is-paid'), false)

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Enter' })
        assert.equal(modalPag.classList.contains('is-paid'), true)

        const pedidosAntes = mockServer.state.orders.length
        const btnFin = pdvPage.document.querySelector('#btnPdvPagamentoFinalizar')
        await Promise.all([btnFin.click(), btnFin.click()])
        await pdvPage.flushAsync(120)

        assert.equal(mockServer.state.orders.length, pedidosAntes + 1)
        const pedidoRota = mockServer.state.orders.at(-1)
        assert.equal(pedidoRota.origin, 'pdv')
        assert.ok(
            Array.isArray(pedidoRota.order_items) &&
                pedidoRota.order_items.some((oi) => String(oi.notes || '').includes(`Sem ${ingNome}`))
        )
        assert.ok(String(pedidoRota.notes || '').includes('Visa'))
        assert.ok(String(pedidoRota.notes || '').includes('Pix'))
        assert.equal(modalPag.open, false)

        // 7) Pilha ESC completa na rota dedicada: submodal -> pagamento -> main screen -> redirect 'admin.html'
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(30)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'F5' })
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'a' })
        assert.equal(submodal.classList.contains('is-open'), true)

        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(submodal.classList.contains('is-open'), false)
        assert.equal(modalPag.open, true)

        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(modalPag.open, false)

        // ESC na comanda volta primeiro para Pedidos do Dia, e segundo ESC volta para admin.html
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(pdvPage.document.querySelector('#pdvViewComanda').hidden, true)
        assert.equal(pdvPage.document.querySelector('#pdvViewPedidos').hidden, false)

        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        assert.equal(pdvPage.redirects.at(-1), 'admin.html')
        await pdvPage.flushAsync(80)

        // 8) admin.html possui acesso direto para a rota pdv.html e botão #tabPdv redireciona direto para pdv.html
        const adminHtml = fs.readFileSync(path.join(ROOT_DIR, 'html/admin.html'), 'utf8')
        assert.ok(adminHtml.includes('href="pdv.html"'), 'admin.html deve possuir link direto para pdv.html')

        const adminNavPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Guilherme Admin Rota' }) },
        })
        await adminNavPage.flushAsync(90)
        await adminNavPage.document.querySelector('#tabPdv').click()
        assert.equal(adminNavPage.redirects.at(-1), 'pdv.html')
    })

    it('T-FE-11: PDV v2 (Pedidos do Dia, Caixa Fechado/Aberto, F6 Editar Pedido, Telefone Opcional, Mapa de Mesas e QR Codes)', async () => {
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0
        const cpfAdmin = gerarCpfValido(84)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Madrasta Operadora',
            password: 'SenhaAdminFe11!',
            cpf: cpfAdmin,
            phone: '27999008844',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        // Pedido pré-existente hoje para testar seleção e F6 Editar Pedido + Pedidos do Dia
        const cliSemFoneId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliSemFoneId,
            name: 'Cliente Mesa 02',
            password: null,
            cpf: null,
            phone: null,
            role: 'user',
        })
        const pedidoExistenteId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: pedidoExistenteId,
            customer_id: cliSemFoneId,
            order_items_id: 2,
            total_amount: 38.0,
            delivery_fee: 0,
            delivery_fee_to_be_arranged: false,
            order_type: 'dine_in',
            table_number: '2',
            status: 'Em preparo',
            origin: 'site',
            whatsapp_status: 'skipped',
            payment_method: 'Pix',
            paid: false,
            order_date: new Date().toISOString(),
            order_items: [
                {
                    id: 1,
                    menu_item_id: 2,
                    quantity: 1,
                    unit_price: 38.0,
                    subtotal: 38.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', category: 'Yakisoba', price: 38.0 },
                },
            ],
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Madrasta Operadora' }) },
        })
        await pdvPage.flushAsync(120)

        // 1) Tela inicial exibe Pedidos do Dia e pill de Caixa Fechado
        assert.equal(pdvPage.document.querySelector('#pdvViewPedidos').hidden, false)
        assert.ok(pdvPage.document.querySelector('#btnPdvCaixaStatusPill').textContent.includes('Caixa Fechado'))
        const rows = pdvPage.document.querySelectorAll('#pdvPedidosTabelaBody tr')
        assert.ok(rows.length >= 1)
        assert.ok(pdvPage.document.querySelector('#pdvPedidosResumoQtd').textContent.includes('1'))
        assert.ok(pdvPage.document.querySelector('#pdvPedidosResumoTotal').textContent.includes('38,00'))

        // 2) Abre Caixa via pill do topo -> Caixa Fechado (R$ 98,20) -> Caixa Aberto -> Suprimento +20 -> Somente Dinheiro 118,20
        await pdvPage.document.querySelector('#btnPdvCaixaStatusPill').click()
        await pdvPage.flushAsync(80)
        assert.equal(pdvPage.document.querySelector('#pdvViewCaixa').hidden, false)
        assert.equal(pdvPage.document.querySelector('#pdvCaixaFechadoPanel').hidden, false)

        await pdvPage.setInput('#pdvCaixaSaldoInicial', '98,20')
        await pdvPage.setInput('#pdvCaixaObsAbertura', 'Abertura turno noite')
        await pdvPage.document.querySelector('#btnPdvAbrirCaixaF2').click()
        await pdvPage.flushAsync(100)

        assert.equal(pdvPage.document.querySelector('#pdvCaixaAbertoPanel').hidden, false)
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoDinheiro').textContent.includes('98,20'))

        await pdvPage.document.querySelector('#btnPdvNovoLancamento').click()
        await pdvPage.setInput('#pdvMovTipo', 'in')
        await pdvPage.setInput('#pdvMovValor', '20,00')
        await pdvPage.setInput('#pdvMovDesc', 'Troco extra')
        await pdvPage.document.querySelector('#btnPdvSalvarMovimento').click()
        await pdvPage.flushAsync(100)
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoDinheiro').textContent.includes('118,20'))

        // 3) Cadastro de cliente PDV sem telefone (#pdvCadTelefone vazio) funciona normalmente
        await pdvPage.document.querySelector('#btnPdvCaixaVoltar').click()
        await pdvPage.flushAsync(60)
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelector('#btnPdvAbrirNovoCliente').click()
        await pdvPage.setInput('#pdvCadNome', 'Cliente Balcao Sem Fone')
        await pdvPage.setInput('#pdvCadTelefone', '')
        await pdvPage.submitForm('#formPdvNovoCliente')
        await pdvPage.flushAsync(100)
        assert.ok(pdvPage.document.querySelector('#pdvResumoClientePill').textContent.includes('Cliente Balcao Sem Fone'))

        // F9 na comanda envia reprint: false
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(30)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        await pdvPage.flushAsync(60)

        // 4) Editar Pedido (F6) na tela inicial carrega pedido existente e salva PUT /pedidos/:id
        await pdvPage.document.querySelectorAll('#pdvPedidosTabelaBody tr')[0].click()
        await pdvPage.document.querySelector('#btnPdvEditarPedidoF6').click()
        await pdvPage.flushAsync(80)
        assert.equal(pdvPage.document.querySelector('#pdvViewComanda').hidden, false)
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        await pdvPage.flushAsync(60)

        // 5) Mapa de Mesas mostra Mesa 02 ocupada (R$ 38,00) e fecha conta via modal múltiplas formas
        await pdvPage.document.querySelector('#btnPdvMenuDropdown').click()
        await pdvPage.document.querySelector('#btnNavPdvMesas').click()
        await pdvPage.flushAsync(100)
        assert.equal(pdvPage.document.querySelector('#pdvViewMesas').hidden, false)
        const mesa2Card = pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="2"]')
        assert.ok(mesa2Card && mesa2Card.classList.contains('is-occupied'))
        await mesa2Card.querySelector('.btn-fechar-mesa').click()
        assert.equal(pdvPage.document.querySelector('#modalPdvPagamento').open, true)
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(120)
        assert.equal(mockServer.state.orders.find((o) => o.id === pedidoExistenteId).paid, true)

        // 6) Config. Mesas & QR Codes renderiza <img> SVG sem innerHTML e atualiza quantidade de mesas
        await pdvPage.document.querySelector('#btnPdvMenuDropdown').click()
        await pdvPage.document.querySelector('#btnNavPdvQr').click()
        await pdvPage.flushAsync(120)
        assert.equal(pdvPage.document.querySelector('#pdvViewQr').hidden, false)
        const qrImgs = pdvPage.document.querySelectorAll('#pdvQrGrid img.qr-card__img')
        assert.ok(qrImgs.length >= 1)
        assert.ok(String(qrImgs[0].getAttribute('src') || '').startsWith('data:image/svg+xml'))
    })

    it('T-FE-12: Fluxo público QR Code de Mesa (cardapio.html?mesa=3&token=... -> carrinho -> pagamento -> POST /pedidos/mesa sem login/telefone)', async () => {
        const resTables = await fetch(`${mockServer.url}/store/tables`, {
            headers: { Authorization: `Bearer ${mockServer.signJwt({ id: 999, cpf: gerarCpfValido(85), role: 'admin' })}` },
        })
        const tablesData = await resTables.json()
        const mesa3Token = tablesData.tables.find((t) => t.table_number === 3).token

        // 1) Abre cardapio.html com ?mesa=3&token=... -> mostra banner da mesa e grava sessionStorage
        const cardapioMesaPage = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            pageUrl: `http://localhost:5500/html/cardapio.html?mesa=3&token=${mesa3Token}`,
        })
        await cardapioMesaPage.flushAsync(120)
        const bannerMesa = cardapioMesaPage.document.querySelector('#bannerMesaQr')
        assert.equal(bannerMesa.hidden, false)
        assert.ok(bannerMesa.textContent.includes('MESA 03'))

        const sessionQrRaw = cardapioMesaPage.sessionStorage.getItem('shima_mesa_qr')
        assert.ok(sessionQrRaw && sessionQrRaw.includes(mesa3Token))

        // 2) Adiciona 1 item ao carrinho e avança pelo carrinho sem login
        const carrinhoMesa = JSON.stringify([{ menu_item_id: 2, nome: 'Yakisoba Clássico', preco: 38.0, precoBase: 38.0, quantidade: 1, adicionais: [], observacao: '' }])
        const carrinhoPage = loadHtmlPage('html/carrinho.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinhoMesa },
            initialSessionStorage: { shima_mesa_qr: sessionQrRaw },
        })
        await carrinhoPage.flushAsync(60)
        await carrinhoPage.document.querySelector('#btn_ir_pagamento').click()
        assert.ok(carrinhoPage.redirects.at(-1).includes('pagamento.html'))

        // 3) Pagamento simplificado para Mesa exige apenas Nome e envia POST /pedidos/mesa sem JWT nem telefone
        const pagamentoPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinhoMesa },
            initialSessionStorage: { shima_mesa_qr: sessionQrRaw },
        })
        await pagamentoPage.flushAsync(90)
        assert.equal(pagamentoPage.document.querySelector('#secaoMesaCheckout').hidden, false)
        assert.equal(pagamentoPage.document.querySelector('#secaoEntregaPagamento').hidden, true)
        assert.equal(pagamentoPage.document.querySelector('#secaoFormaPagamento').hidden, true)

        await pagamentoPage.setInput('#nomeClienteMesa', 'Lucas Na Mesa')
        await pagamentoPage.document.querySelector('#btnConfirmarPedidoMesa').click()
        await pagamentoPage.flushAsync(120)

        assert.equal(pagamentoPage.document.querySelector('#confirmacaoMesa').hidden, false)
        const pedidoMesa = mockServer.state.orders.find((o) => o.table_number === '3' && o.order_type === 'dine_in')
        assert.ok(pedidoMesa, 'Pedido público da Mesa 03 deve existir no servidor mock')
        assert.equal(pedidoMesa.paid, false)
        assert.equal(pedidoMesa.whatsapp_status, 'skipped')
        const cliMesa = mockServer.state.users.find((u) => u.id === pedidoMesa.customer_id)
        assert.equal(cliMesa.name, 'Lucas Na Mesa')
        assert.equal(cliMesa.phone, null)
    })

    it('T-FE-13: PDV Ribbon Shima: tema Claro/Escuro, filtros e lote em Pedidos, sub-abas/filtros/métodos no Caixa e Mesas em Andamento vs Livres', async () => {
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0
        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(91)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Ribbon PDV',
            cpf: cpfAdmin,
            phone: '5527999997700',
            address: 'Rua Ribbon, 100',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente Delivery Ribbon',
            cpf: null,
            phone: '5527988881122',
            address: 'Rua Entrega, 50',
            role: 'user',
        })

        const orderDelivId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderDelivId,
            customer_id: cliId,
            order_items_id: 2,
            total_amount: 76.0,
            order_type: 'delivery',
            status: 'Em preparo',
            origin: 'whatsapp',
            payment_method: 'Pix',
            paid: true,
            order_date: new Date().toISOString(),
            order_items: [
                {
                    id: 1,
                    menu_item_id: 2,
                    quantity: 2,
                    unit_price: 38.0,
                    subtotal: 76.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', category: 'Yakisoba', price: 38.0 },
                },
            ],
        })

        const orderMesaId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderMesaId,
            customer_id: cliId,
            order_items_id: 2,
            total_amount: 38.0,
            order_type: 'dine_in',
            table_number: '5',
            status: 'Em preparo',
            origin: 'pdv',
            payment_method: 'Dinheiro',
            paid: false,
            order_date: new Date().toISOString(),
            order_items: [
                {
                    id: 2,
                    menu_item_id: 2,
                    quantity: 1,
                    unit_price: 38.0,
                    subtotal: 38.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', category: 'Yakisoba', price: 38.0 },
                },
            ],
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Ribbon PDV' }) },
        })
        await pdvPage.waitFor(
            () => pdvPage.document.querySelectorAll('#pdvPedidosTabelaBody tr[data-order-id]').length >= 2,
            { timeoutMs: 2500 }
        )

        // 1) Alternador de Tema Claro / Escuro persiste apenas 'light'/'dark'
        assert.equal(pdvPage.document.body.getAttribute('data-theme'), null)
        await pdvPage.document.querySelector('#btnPdvAlternarTema').click()
        assert.equal(pdvPage.document.body.getAttribute('data-theme'), 'light')
        assert.equal(pdvPage.localStorage.getItem('shima_pdv_tema'), 'light')
        assert.ok(pdvPage.document.querySelector('#pdvTemaLabel').textContent.includes('Tema Escuro'))

        await pdvPage.document.querySelector('#btnPdvAlternarTema').click()
        assert.equal(pdvPage.document.body.getAttribute('data-theme'), null)
        assert.equal(pdvPage.localStorage.getItem('shima_pdv_tema'), 'dark')

        // 2) Filtros em pílula por modalidade e finalização em lote em Pedidos / Delivery
        await pdvPage.document.querySelector('#pdvFiltrosTipo [data-tipo="delivery"]').click()
        const rowsDelivery = pdvPage.document.querySelectorAll('#pdvPedidosTabelaBody tr')
        assert.ok(rowsDelivery.some((r) => Number(r.getAttribute('data-order-id')) === orderDelivId))
        assert.equal(rowsDelivery.some((r) => Number(r.getAttribute('data-order-id')) === orderMesaId), false)

        const rowDeliv = rowsDelivery.find((r) => Number(r.getAttribute('data-order-id')) === orderDelivId)
        const chkRow = rowDeliv.querySelector('.pdv-row-check')
        chkRow.checked = true
        await chkRow.dispatchEvent({ type: 'change', target: chkRow })
        assert.equal(pdvPage.document.querySelector('#btnPdvAcaoFinalizarLote').disabled, false)

        await pdvPage.document.querySelector('#btnPdvAcaoFinalizarLote').click()
        await pdvPage.flushAsync(120)
        assert.equal(mockServer.state.orders.find((o) => o.id === orderDelivId).status, 'Entregue')

        // 3) Caixa: abre caixa se necessário, lança suprimento rápido, filtra por forma, testa Balcão Livre e Histórico
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(100)
        assert.equal(pdvPage.document.querySelector('#pdvViewCaixa').hidden, false)

        if (!pdvPage.document.querySelector('#pdvCaixaFechadoPanel').hidden) {
            await pdvPage.setInput('#pdvCaixaSaldoInicial', '100,00')
            await pdvPage.document.querySelector('#btnPdvAbrirCaixaF2').click()
            await pdvPage.flushAsync(100)
        }

        await pdvPage.document.querySelector('#btnPdvSuprimentoRapido').click()
        assert.equal(pdvPage.document.querySelector('#formPdvMovimento').hidden, false)
        assert.equal(pdvPage.document.querySelector('#pdvMovTipo').value, 'in')
        await pdvPage.setInput('#pdvMovValor', '35,00')
        await pdvPage.setInput('#pdvMovDesc', 'Suprimento Ribbon')
        await pdvPage.setInput('#pdvMovMetodo', 'Pix')
        await pdvPage.document.querySelector('#btnPdvSalvarMovimento').click()
        await pdvPage.flushAsync(100)

        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoMetodos').textContent.includes('Pix'))
        await pdvPage.setInput('#pdvCaixaFiltroMetodo', 'Pix')
        assert.ok(pdvPage.document.querySelector('#pdvCaixaMovimentosBody').textContent.includes('Suprimento Ribbon'))
        await pdvPage.setInput('#pdvCaixaFiltroMetodo', '')

        await pdvPage.document.querySelector('#btnPdvCaixaTabBalcao').click()
        assert.equal(pdvPage.document.querySelector('#pdvCaixaBalcaoPanel').hidden, false)
        assert.ok(pdvPage.document.querySelector('#pdvCaixaBalcaoStatus').textContent.includes('CAIXA LIVRE'))

        await pdvPage.document.querySelector('#btnPdvCaixaTabHistorico').click()
        await pdvPage.flushAsync(100)
        assert.equal(pdvPage.document.querySelector('#pdvCaixaHistoricoPanel').hidden, false)
        assert.ok(pdvPage.document.querySelectorAll('#pdvCaixaHistoricoBody tr').length >= 1)

        // 4) Mesas / Comandas: separa Pedidos em Andamento vs Mesas Livres e filtra por pílula
        await pdvPage.document.querySelector('#btnNavPdvMesas').click()
        await pdvPage.flushAsync(100)
        assert.equal(pdvPage.document.querySelector('#pdvViewMesas').hidden, false)
        assert.ok(pdvPage.document.querySelector('.mesas-grid-active [data-mesa="5"]'), 'Mesa 05 deve estar em andamento')
        assert.ok(pdvPage.document.querySelectorAll('.mesas-grid-free .mesa-card.is-free').length >= 1)

        await pdvPage.document.querySelector('#pdvMesasFiltros [data-filtro-mesa="free"]').click()
        assert.equal(pdvPage.document.querySelector('.mesas-grid-active'), null)
        assert.ok(pdvPage.document.querySelectorAll('.mesas-grid-free .mesa-card.is-free').length >= 1)

        await pdvPage.document.querySelector('#btnPdvMesasNovoBalcao').click()
        assert.equal(pdvPage.document.querySelector('#pdvViewComanda').hidden, false)
        assert.equal(pdvPage.document.querySelector('#pdvModalidade').value, 'pickup')
        assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
    })

    it('T-FE-14: Mesas PDV: + Novo Pedido edita/adiciona itens ao pedido aberto, clique no pedido abre Comanda e Fechar Conta abre múltiplas formas', async () => {
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(93)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Mesas MultiPay',
            cpf: cpfAdmin,
            phone: '5527999997711',
            address: 'Rua Mesas, 10',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const openRegId = mockServer.state.nextCashRegisterId++
        mockServer.state.cashRegisters.push({
            id: openRegId,
            opened_by_id: adminId,
            opened_by_name: 'Admin Mesas MultiPay',
            status: 'open',
            initial_balance: 100.0,
            opened_at: new Date().toISOString(),
        })
        mockServer.state.cashMovements.push({
            id: mockServer.state.nextCashMovementId++,
            cash_register_id: openRegId,
            order_id: null,
            type: 'initial',
            direction: 'in',
            amount: 100.0,
            payment_method: 'Dinheiro',
            description: 'SALDO INICIAL',
            is_reversed: false,
            created_by_name: 'Admin Mesas MultiPay',
            createdAt: new Date().toISOString(),
        })

        const cliMesa2Id = mockServer.state.nextId++
        const cliMesa4Id = mockServer.state.nextId++
        mockServer.state.users.push(
            { id: cliMesa2Id, name: 'Ana Mesa 02', cpf: null, phone: null, role: 'user' },
            { id: cliMesa4Id, name: 'Bruno Mesa 04', cpf: null, phone: null, role: 'user' }
        )

        const orderMesa2Id = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderMesa2Id,
            customer_id: cliMesa2Id,
            order_items_id: 2,
            total_amount: 38.0,
            order_type: 'dine_in',
            table_number: '2',
            status: 'Em preparo',
            origin: 'pdv',
            payment_method: 'Pix',
            paid: false,
            order_date: new Date().toISOString(),
            order_items: [
                {
                    id: 1,
                    menu_item_id: 2,
                    quantity: 1,
                    unit_price: 38.0,
                    subtotal: 38.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', category: 'Yakisoba', price: 38.0 },
                },
            ],
        })

        const orderMesa4Id = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderMesa4Id,
            customer_id: cliMesa4Id,
            order_items_id: 2,
            total_amount: 76.0,
            order_type: 'dine_in',
            table_number: '4',
            status: 'Em preparo',
            origin: 'pdv',
            payment_method: 'Pix',
            paid: false,
            order_date: new Date().toISOString(),
            order_items: [
                {
                    id: 2,
                    menu_item_id: 2,
                    quantity: 2,
                    unit_price: 38.0,
                    subtotal: 76.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', category: 'Yakisoba', price: 38.0 },
                },
            ],
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Mesas MultiPay' }) },
        })
        await pdvPage.flushAsync(140)

        // 1) Vai para Mesas e clica em "+ Novo Pedido" no card ocupado da Mesa 02 -> edita o pedido existente
        await pdvPage.document.querySelector('#btnNavPdvMesas').click()
        await pdvPage.flushAsync(100)
        const btnNovoPedidoMesa2 = pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="2"] .btn-novo-pedido-mesa')
        assert.ok(btnNovoPedidoMesa2, 'Card ocupado da Mesa 02 deve exibir botão .btn-novo-pedido-mesa')
        await btnNovoPedidoMesa2.click()
        await pdvPage.flushAsync(100)

        assert.equal(pdvPage.document.querySelector('#pdvViewComanda').hidden, false)
        assert.equal(pdvPage.document.querySelector('#btnPdvSalvarMesaAberto').hidden, false)
        assert.ok(pdvPage.document.querySelector('#pdvNumeroPedidoHeader').textContent.includes(`#${orderMesa2Id}`))
        assert.ok(pdvPage.document.querySelector('#pdvResumoClientePill').textContent.includes('Ana Mesa 02'))

        // 2) Adiciona mais 1 Yakisoba (total sobe de R$ 38 para R$ 76) e salva em aberto sem criar segundo pedido
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvPage.document.querySelector('#btnPdvSalvarMesaAberto').click()
        await pdvPage.flushAsync(120)

        const pedidosMesa2Apos = mockServer.state.orders.filter((o) => String(o.table_number) === '2')
        assert.equal(pedidosMesa2Apos.length, 1, 'Não deve criar segundo pedido ao adicionar itens via + Novo Pedido')
        assert.equal(Number(pedidosMesa2Apos[0].total_amount), 76.0)
        assert.equal(pedidosMesa2Apos[0].paid, false)
        assert.equal(pdvPage.document.querySelector('#pdvViewMesas').hidden, false)

        // 3) Reabre pedido da Mesa 02 clicando em .mesa-order-item -> PAGAMENTO (F5) -> tenta pagar parcial (Pix R$ 20 < R$ 76) -> backend bloqueia com 400
        const btnPedidoMesa2Re = pdvPage.document.querySelector(`#pdvMesasGrid [data-mesa="2"] .mesa-order-item[data-order-id="${orderMesa2Id}"]`)
        assert.ok(btnPedidoMesa2Re, 'Card da Mesa 02 deve exibir pedido clicável do cliente')
        await btnPedidoMesa2Re.click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        assert.equal(pdvPage.document.querySelector('#modalPdvPagamento').open, true)
        assert.equal(pdvPage.document.querySelector('#btnPdvPagamentoTaxasF10').hidden, false)

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.setInput('#pdvSubmodalValor', '20,00')
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()

        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(120)

        assert.equal(pdvPage.document.querySelector('#modalPdvPagamento').open, true)
        assert.ok(
            pdvPage.document.querySelector('#mensagemModalPdvPagamento').textContent.includes('inferior ao valor total'),
            'Deve exibir erro do servidor quando soma for menor que total'
        )
        assert.equal(mockServer.state.orders.find((o) => o.id === orderMesa2Id).paid, false)

        // 4) Lança 2ª forma (Dinheiro R$ 60 -> total R$ 80 com R$ 4 de troco) -> finaliza e grava líquido (Pix 20 + Dinheiro 56)
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="dinheiro"]').click()
        await pdvPage.setInput('#pdvSubmodalValor', '60,00')
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()

        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(140)

        assert.equal(mockServer.state.orders.find((o) => o.id === orderMesa2Id).paid, true)
        assert.equal(pdvPage.document.querySelector('#pdvViewMesas').hidden, false)
        const movsMesa2 = mockServer.state.cashMovements.filter((m) => Number(m.order_id) === orderMesa2Id && !m.is_reversed)
        assert.equal(movsMesa2.length, 2)
        assert.equal(Number(movsMesa2.find((m) => m.payment_method === 'Pix').amount), 20.0)
        assert.equal(Number(movsMesa2.find((m) => m.payment_method === 'Dinheiro').amount), 56.0)

        // 5) Fechamento agrupado direto no botão "Fechar Conta" da Mesa 04 (sem .btn-pagar-mesa-multi): rejeita excesso eletrônico e aceita exato
        assert.equal(
            pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="4"] .btn-pagar-mesa-multi'),
            null,
            'Botão separado .btn-pagar-mesa-multi não deve mais existir'
        )
        const btnFecharContaMesa4 = pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="4"] .btn-fechar-mesa')
        assert.ok(btnFecharContaMesa4)
        await btnFecharContaMesa4.click()
        assert.equal(pdvPage.document.querySelector('#modalPdvPagamento').open, true)
        assert.equal(pdvPage.document.querySelector('#btnPdvPagamentoTaxasF10').hidden, true)

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.setInput('#pdvSubmodalValor', '40,00')
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="credito"]').click()
        await pdvPage.setInput('#pdvSubmodalValor', '50,00')
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()

        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(120)
        assert.ok(
            pdvPage.document.querySelector('#mensagemModalPdvPagamento').textContent.includes('excede o valor total'),
            'Deve rejeitar excesso eletrônico em fechamento agrupado da mesa'
        )
        assert.equal(mockServer.state.orders.find((o) => o.id === orderMesa4Id).paid, false)

        // Remove Crédito 50 e lança Crédito 36 (40 + 36 = 76 exato)
        await pdvPage.document.querySelectorAll('#pdvListaPagamentos .payment-entry__remover')[1].click()
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="credito"]').click()
        await pdvPage.setInput('#pdvSubmodalValor', '36,00')
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()

        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(140)
        assert.equal(mockServer.state.orders.find((o) => o.id === orderMesa4Id).paid, true)
        assert.equal(pdvPage.document.querySelector('#modalPdvPagamento').open, false)
        assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
    })

    it('T-FE-15: QR Mesa anexa 2º pedido na mesma comanda aberta e PDV permite reimprimir comanda completa no card da mesa, F9 em edição e lista', async () => {
        mockServer.state.orders.length = 0
        mockServer.state.sentPrints.length = 0
        mockServer.state.dispatchLocks.clear()

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(96)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Reimpressão TFE15',
            cpf: cpfAdmin,
            phone: '5527999997796',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const resTables = await fetch(`${mockServer.url}/store/tables`, {
            headers: { Authorization: `Bearer ${tokenAdmin}` },
        })
        const tablesData = await resTables.json()
        const mesa3Token = tablesData.tables.find((t) => t.table_number === 3).token

        // 1) Cliente na Mesa 03 envia 1º pedido (1x Yakisoba R$ 38)
        const cardapio1 = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            pageUrl: `http://localhost:5500/html/cardapio.html?mesa=3&token=${mesa3Token}`,
        })
        await cardapio1.flushAsync(100)
        const sessaoInicial = cardapio1.sessionStorage.getItem('shima_mesa_qr')
        const carrinho1 = JSON.stringify([
            { menu_item_id: 2, nome: 'Yakisoba Clássico', preco: 38.0, precoBase: 38.0, quantidade: 1, adicionais: [], observacao: '' },
        ])
        const pag1 = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinho1 },
            initialSessionStorage: { shima_mesa_qr: sessaoInicial },
        })
        await pag1.flushAsync(90)
        await pag1.setInput('#nomeClienteMesa', 'Lucas Na Mesa')
        await pag1.document.querySelector('#btnConfirmarPedidoMesa').click()
        await pag1.flushAsync(120)

        const pedidosMesa3Apos1 = mockServer.state.orders.filter((o) => String(o.table_number) === '3' && o.paid === false)
        assert.equal(pedidosMesa3Apos1.length, 1)
        const comandaId = pedidosMesa3Apos1[0].id

        const sessaoApos1Raw = pag1.sessionStorage.getItem('shima_mesa_qr')
        const sessaoApos1 = JSON.parse(sessaoApos1Raw || '{}')
        assert.equal(Number(sessaoApos1.order_id), comandaId, 'pagamento.js deve salvar order_id da comanda aberta na sessão da mesa')
        assert.equal(sessaoApos1.customer_name, 'Lucas Na Mesa', 'pagamento.js deve salvar customer_name na sessão da mesa')

        // 2) Cliente clica "Fazer novo pedido" -> cardapio.html?mesa=3&token=... preserva order_id e customer_name
        const cardapio2 = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            pageUrl: `http://localhost:5500/html/cardapio.html?mesa=3&token=${mesa3Token}`,
            initialSessionStorage: { shima_mesa_qr: sessaoApos1Raw },
        })
        await cardapio2.flushAsync(100)
        const sessaoPreservadaRaw = cardapio2.sessionStorage.getItem('shima_mesa_qr')
        const sessaoPreservada = JSON.parse(sessaoPreservadaRaw || '{}')
        assert.equal(Number(sessaoPreservada.order_id), comandaId, 'cardapio.js deve preservar order_id da mesma mesa')
        assert.equal(sessaoPreservada.customer_name, 'Lucas Na Mesa', 'cardapio.js deve preservar customer_name da mesma mesa')

        // 3) Cliente envia 2º pedido (1x Combo) -> nome já vem pré-preenchido e anexa na mesma comanda
        const carrinho2 = JSON.stringify([
            { menu_item_id: 1, nome: 'Combo Shima Start', preco: 45.0, precoBase: 45.0, quantidade: 1, adicionais: [], observacao: '' },
        ])
        const pag2 = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinho2 },
            initialSessionStorage: { shima_mesa_qr: sessaoPreservadaRaw },
        })
        await pag2.flushAsync(90)
        assert.equal(pag2.document.querySelector('#nomeClienteMesa').value, 'Lucas Na Mesa')
        await pag2.document.querySelector('#btnConfirmarPedidoMesa').click()
        await pag2.flushAsync(120)

        const pedidosMesa3Apos2 = mockServer.state.orders.filter((o) => String(o.table_number) === '3' && o.paid === false)
        assert.equal(pedidosMesa3Apos2.length, 1, '2º pedido do cliente na mesa deve anexar à mesma comanda aberta')
        assert.equal(pedidosMesa3Apos2[0].order_items.length, 2)
        assert.ok(
            mockServer.state.sentPrints.some((p) => p.orderId === comandaId && p.isAddition === true && p.ticketType === 'kitchen'),
            '2º pedido anexado deve acionar impressão automática de adição'
        )

        // 4) Admin no PDV -> Mesas -> clica Imprimir Comanda (.btn-imprimir-mesa) no card da Mesa 03 -> reprint: true, ticketType: kitchen
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Reimpressão TFE15' }) },
        })
        await pdvPage.flushAsync(140)
        await pdvPage.document.querySelector('#btnNavPdvMesas').click()
        await pdvPage.flushAsync(100)

        const btnImprimirMesa3 = pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="3"] .btn-imprimir-mesa')
        assert.ok(btnImprimirMesa3, 'Card ocupado da Mesa 03 deve exibir botão .btn-imprimir-mesa')
        const printsAntesCard = mockServer.state.sentPrints.length
        await btnImprimirMesa3.click()
        await pdvPage.flushAsync(100)
        assert.equal(mockServer.state.sentPrints.length, printsAntesCard + 1)
        const printCard = mockServer.state.sentPrints.at(-1)
        assert.equal(printCard.orderId, comandaId)
        assert.equal(printCard.ticketType, 'kitchen')
        assert.equal(printCard.reprint, true)

        // 5) Admin abre edição da Mesa 03 (+ Novo Pedido) e aperta F9 (Imprimir) -> imprime both (cozinha + conferência com valores Não pago)
        await pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="3"] .btn-novo-pedido-mesa').click()
        await pdvPage.flushAsync(100)
        const printsAntesF9 = mockServer.state.sentPrints.length
        await pdvPage.document.querySelector('#btnPdvImprimirF9').click()
        await pdvPage.flushAsync(40)
        assert.equal(
            pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden,
            false,
            'F9 deve abrir o menu suspenso de escolha de comanda (#menuPdvImprimirOpcoes)'
        )
        assert.equal(
            pdvPage.document.querySelector('#btnPdvImprimirF9').getAttribute('aria-expanded'),
            'true'
        )
        await pdvPage.document.querySelector('#btnPdvImprimirEscolhaAmbas').click()
        await pdvPage.flushAsync(120)
        assert.equal(
            mockServer.state.sentPrints.length,
            printsAntesF9 + 2,
            'F9 em edição de comanda já impressa deve imprimir 2 vias (cozinha + conferência com valores)'
        )
        const printsF9 = mockServer.state.sentPrints.slice(printsAntesF9)
        assert.deepEqual(printsF9.map((p) => p.ticketType).sort(), ['delivery', 'kitchen'])
        assert.ok(printsF9.every((p) => p.orderId === comandaId && p.reprint === true))

        // 6) Na aba Pedidos, clicar #btnPdvAcaoImprimir envia ticketType: kitchen e reprint: true
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(100)
        const rowMesa3 = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${comandaId}"]`)
        assert.ok(rowMesa3)
        await rowMesa3.click()
        const printsAntesLista = mockServer.state.sentPrints.length
        await pdvPage.document.querySelector('#btnPdvAcaoImprimir').click()
        await pdvPage.flushAsync(100)
        assert.equal(mockServer.state.sentPrints.length, printsAntesLista + 1)
        const printLista = mockServer.state.sentPrints.at(-1)
        assert.equal(printLista.ticketType, 'kitchen')
        assert.equal(printLista.reprint, true)
    })

    it('T-FE-16: Desconto em R$ e % no modal de Pagamento do PDV (Delivery preservando frete e Fechar Conta agrupado da Mesa)', async () => {
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(97)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Desconto TFE16',
            cpf: cpfAdmin,
            phone: '5527999997797',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const openRegId = mockServer.state.nextCashRegisterId++
        mockServer.state.cashRegisters.push({
            id: openRegId,
            opened_by_id: adminId,
            opened_by_name: 'Admin Desconto TFE16',
            status: 'open',
            initial_balance: 100.0,
            opened_at: new Date().toISOString(),
        })
        mockServer.state.cashMovements.push({
            id: mockServer.state.nextCashMovementId++,
            cash_register_id: openRegId,
            order_id: null,
            type: 'initial',
            direction: 'in',
            amount: 100.0,
            payment_method: 'Dinheiro',
            description: 'SALDO INICIAL',
            is_reversed: false,
            created_by_name: 'Admin Desconto TFE16',
            createdAt: new Date().toISOString(),
        })

        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente Desconto TFE16',
            cpf: null,
            phone: '27999112233',
            role: 'user',
        })
        const addrId = mockServer.state.nextAddressId++
        mockServer.state.addresses.push({
            id: addrId,
            customer_id: cliId,
            name: 'Casa',
            CEP: '29055200',
            estado: 'ES',
            rua: 'Rua Praia',
            numero_casa: '10',
            bairro: 'Praia do Canto',
            cidade: 'Vitória',
            referencia: null,
        })

        // Pedido aberto na Mesa 04 (R$ 76,00)
        const orderMesa4Id = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderMesa4Id,
            customer_id: cliId,
            order_items_id: 2,
            total_amount: 76.0,
            discount_amount: 0,
            order_type: 'dine_in',
            table_number: '4',
            status: 'Em preparo',
            origin: 'pdv',
            payment_method: 'Pix',
            paid: false,
            order_date: new Date().toISOString(),
            order_items: [
                {
                    id: 1,
                    menu_item_id: 2,
                    quantity: 2,
                    unit_price: 38.0,
                    subtotal: 76.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', category: 'Yakisoba', price: 38.0 },
                },
            ],
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Desconto TFE16' }) },
        })
        await pdvPage.flushAsync(140)

        // 1) Novo pedido Delivery (2x Yakisoba = R$ 76 + R$ 10 frete Praia do Canto = R$ 86) -> 10% desconto = -R$ 7,60 -> Total Pagar R$ 78,40
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente Desconto TFE16')
        await pdvPage.flushAsync(260)
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(80)

        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemMais').click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        assert.equal(pdvPage.document.querySelector('#modalPdvPagamento').open, true)

        await pdvPage.setInput('#pdvDescontoTipo', 'percent')
        await pdvPage.setInput('#pdvDescontoValor', '10')
        await pdvPage.document.querySelector('#btnPdvAplicarDesconto').click()

        assert.equal(pdvPage.document.querySelector('#pdvLinhaDescontoResumo').hidden, false)
        assert.ok(pdvPage.document.querySelector('#pdvLinhaDescontoResumo').textContent.includes('7,60'))
        assert.ok(pdvPage.document.querySelector('#pdvPagamentoTotalPagar').textContent.includes('78,40'))

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        assert.equal(pdvPage.document.querySelector('#pdvSubmodalValor').value, '78,40')
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(140)

        const pedidoDelivCriado = mockServer.state.orders.find((o) => o.order_type === 'delivery')
        assert.ok(pedidoDelivCriado, 'Pedido Delivery com desconto deve ter sido criado')
        assert.equal(Number(pedidoDelivCriado.discount_amount), 7.6)
        assert.equal(Number(pedidoDelivCriado.delivery_fee), 10)
        assert.equal(Number(pedidoDelivCriado.total_amount), 78.4)

        // 2) Fechar Conta agrupado da Mesa 04 (R$ 76) com desconto fixo R$ 6,00 -> Total Pagar R$ 70,00
        await pdvPage.document.querySelector('#btnNavPdvMesas').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="4"] .btn-fechar-mesa').click()
        assert.equal(pdvPage.document.querySelector('#modalPdvPagamento').open, true)

        await pdvPage.setInput('#pdvDescontoTipo', 'amount')
        await pdvPage.setInput('#pdvDescontoValor', '6,00')
        await pdvPage.document.querySelector('#btnPdvAplicarDesconto').click()
        assert.ok(pdvPage.document.querySelector('#pdvLinhaDescontoResumo').textContent.includes('6,00'))
        assert.ok(pdvPage.document.querySelector('#pdvPagamentoTotalPagar').textContent.includes('70,00'))

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="dinheiro"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(140)

        const mesa4Final = mockServer.state.orders.find((o) => o.id === orderMesa4Id)
        assert.equal(mesa4Final.paid, true)
        assert.equal(Number(mesa4Final.discount_amount), 6)
        assert.equal(Number(mesa4Final.total_amount), 70)
        const movMesa4 = mockServer.state.cashMovements.find((m) => Number(m.order_id) === orderMesa4Id && !m.is_reversed)
        assert.equal(Number(movMesa4.amount), 70)
        assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
    })

    it('T-FE-17: Comandas não fechadas salvam automaticamente no localStorage como Não Confirmado, sobrevivem ao F5, filtram sem somar no total e somem apenas ao finalizar ou cancelar', async () => {
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(98)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Rascunhos TFE17',
            cpf: cpfAdmin,
            phone: '5527999997798',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const openRegId = mockServer.state.nextCashRegisterId++
        mockServer.state.cashRegisters.push({
            id: openRegId,
            opened_by_id: adminId,
            opened_by_name: 'Admin Rascunhos TFE17',
            status: 'open',
            initial_balance: 100.0,
            opened_at: new Date().toISOString(),
        })
        mockServer.state.cashMovements.push({
            id: mockServer.state.nextCashMovementId++,
            cash_register_id: openRegId,
            order_id: null,
            type: 'initial',
            direction: 'in',
            amount: 100.0,
            payment_method: 'Dinheiro',
            description: 'SALDO INICIAL',
            is_reversed: false,
            created_by_name: 'Admin Rascunhos TFE17',
            createdAt: new Date().toISOString(),
        })

        const cli1Id = mockServer.state.nextId++
        const cli2Id = mockServer.state.nextId++
        mockServer.state.users.push(
            { id: cli1Id, name: 'Ana Rascunho', cpf: null, phone: '27999110001', role: 'user' },
            { id: cli2Id, name: 'Bruno Rascunho', cpf: null, phone: '27999110002', role: 'user' }
        )
        const addr1Id = mockServer.state.nextAddressId++
        mockServer.state.addresses.push({
            id: addr1Id,
            customer_id: cli1Id,
            name: 'Casa Ana',
            CEP: '29055200',
            estado: 'ES',
            rua: 'Rua Aleixo Netto',
            numero_casa: '15',
            bairro: 'Praia do Canto',
            cidade: 'Vitória',
            referencia: null,
        })

        // Pedido confirmado real já existente no dia (R$ 76,00) para checar que rascunhos NÃO entram no total do rodapé
        mockServer.state.orders.push({
            id: mockServer.state.nextOrderId++,
            customer_id: cli1Id,
            order_items_id: 2,
            total_amount: 76.0,
            order_type: 'pickup',
            status: 'Confirmado',
            origin: 'pdv',
            payment_method: 'Pix',
            paid: true,
            order_date: new Date().toISOString(),
            order_items: [
                { id: 1, menu_item_id: 2, quantity: 2, unit_price: 38.0, subtotal: 76.0, menuItem: { id: 2, name: 'Yakisoba Clássico', price: 38.0 } },
            ],
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Rascunhos TFE17' }) },
        })
        await pdvPage.flushAsync(140)

        // 1) Abrir comanda vazia e sair -> NÃO cria rascunho no localStorage
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(60)
        const rascVazio = JSON.parse(pdvPage.localStorage.getItem('shima_pdv_rascunhos') || '[]')
        assert.equal(rascVazio.length, 0, 'Comanda vazia (0 itens) não deve criar rascunho')

        // 2) Rascunho #1 (Ana Rascunho, Delivery, 1x Yakisoba = 38 + 10 = 48) e sair com ESC
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.setInput('#pdvBuscaCliente', 'Ana Rascunho')
        await pdvPage.flushAsync(260)
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(80)
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        await pdvPage.flushAsync(80)

        // 3) Rascunho #2 (Bruno Rascunho, Balcão/Retirada, 1x Combo Salmão = 49,90) e sair clicando Voltar
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.setInput('#pdvBuscaCliente', 'Bruno Rascunho')
        await pdvPage.flushAsync(260)
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(60)
        await pdvPage.setInput('#pdvModalidade', 'pickup')
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Combo Salmão')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(80)

        const rascSalvosAntesReload = JSON.parse(pdvPage.localStorage.getItem('shima_pdv_rascunhos') || '[]')
        assert.equal(rascSalvosAntesReload.length, 2, 'Devem existir 2 rascunhos simultâneos no localStorage')

        // 4) Simular F5 (recarregar pdv.html mantendo localStorage)
        const storageAposF5 = {
            shima_usuario: pdvPage.localStorage.getItem('shima_usuario'),
            shima_pdv_rascunhos: pdvPage.localStorage.getItem('shima_pdv_rascunhos'),
        }
        const pdvReload = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: storageAposF5,
        })
        await pdvReload.flushAsync(140)

        const linhasTabela = pdvReload.document.querySelectorAll('#pdvPedidosTabelaBody tr')
        assert.equal(linhasTabela.length, 3, 'Tabela deve listar os 2 rascunhos + 1 pedido confirmado')
        const linhasRascunho = pdvReload.document.querySelectorAll('#pdvPedidosTabelaBody tr.is-draft')
        assert.equal(linhasRascunho.length, 2, 'Os 2 rascunhos devem estar marcados com classe .is-draft')
        assert.ok(pdvReload.document.querySelector('#pdvPedidosTabelaBody').textContent.includes('Não Confirmado'))
        assert.ok(
            pdvReload.document.querySelector('#pdvPedidosResumoTotal').textContent.includes('76,00'),
            'Rascunhos Não Confirmado NÃO devem somar no Total do rodapé'
        )

        // 5) Pílula de filtro Não Confirmado + busca
        const pillNaoConf = pdvReload.document
            .querySelectorAll('#pdvFiltrosStatus .filter-pill')
            .find((b) => b.getAttribute('data-status') === 'Não Confirmado')
        assert.ok(pillNaoConf, 'Deve existir pílula de filtro Não Confirmado')
        await pillNaoConf.click()
        await pdvReload.flushAsync(40)
        assert.equal(pdvReload.document.querySelectorAll('#pdvPedidosTabelaBody tr').length, 2)

        await pdvReload.setInput('#pdvPedidosBusca', 'Bruno')
        await pdvReload.flushAsync(40)
        assert.equal(pdvReload.document.querySelectorAll('#pdvPedidosTabelaBody tr').length, 1)
        await pdvReload.setInput('#pdvPedidosBusca', '')
        const pillTodosStatus = pdvReload.document
            .querySelectorAll('#pdvFiltrosStatus .filter-pill')
            .find((b) => b.getAttribute('data-status') === '')
        await pillTodosStatus.click()
        await pdvReload.flushAsync(40)

        // 6) Selecionar rascunho da Ana: Despachar/Imprimir/Lote desabilitados; Cancelar Rascunho habilitado; reabrir via F6, adicionar item e finalizar
        const rowAna = pdvReload.document
            .querySelectorAll('#pdvPedidosTabelaBody tr.is-draft')
            .find((r) => r.textContent.includes('Ana Rascunho'))
        assert.ok(rowAna)
        await rowAna.click()
        assert.equal(pdvReload.document.querySelector('#btnPdvAcaoEditar').disabled, false)
        assert.equal(pdvReload.document.querySelector('#btnPdvAcaoDespachar').disabled, true)
        assert.equal(pdvReload.document.querySelector('#btnPdvAcaoImprimir').disabled, true)
        assert.equal(pdvReload.document.querySelector('#btnPdvAcaoFinalizarLote').disabled, true)
        assert.equal(pdvReload.document.querySelector('#btnPdvAcaoCancelarRascunho').disabled, false)

        await pdvReload.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvReload.flushAsync(80)
        assert.equal(pdvReload.document.querySelector('#btnPdvCancelarRascunhoComanda').hidden, false)

        // Adiciona 1x Coca-Cola (R$ 7,00 -> total 55,00) e finaliza no Pix (F7)
        await pdvReload.document.querySelector('#btnPdvProdutosF3').click()
        await pdvReload.setInput('#pdvBuscaItem', 'Coca-Cola')
        await pdvReload.flushAsync(40)
        await pdvReload.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvReload.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvReload.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvReload.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvReload.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvReload.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvReload.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvReload.flushAsync(140)

        const rascAposFinalizarAna = JSON.parse(pdvReload.localStorage.getItem('shima_pdv_rascunhos') || '[]')
        assert.equal(rascAposFinalizarAna.length, 1, 'Finalizar rascunho da Ana deve remover apenas ele do localStorage')
        assert.equal(rascAposFinalizarAna[0].customer.name, 'Bruno Rascunho')

        // 7) Criar um 3º rascunho e cancelar dentro da comanda (#btnPdvCancelarRascunhoComanda)
        await pdvReload.document.querySelector('#btnNavPdvPedidos').click()
        await pdvReload.flushAsync(80)
        await pdvReload.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvReload.document.querySelector('#btnPdvProdutosF3').click()
        await pdvReload.setInput('#pdvBuscaItem', 'Água')
        await pdvReload.flushAsync(40)
        await pdvReload.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvReload.document.querySelector('#btnPdvItemConfirmar').click()
        assert.equal(JSON.parse(pdvReload.localStorage.getItem('shima_pdv_rascunhos') || '[]').length, 2)
        await pdvReload.document.querySelector('#btnPdvCancelarRascunhoComanda').click()
        await pdvReload.flushAsync(80)
        assert.equal(JSON.parse(pdvReload.localStorage.getItem('shima_pdv_rascunhos') || '[]').length, 1)

        // 8) Cancelar rascunho restante (Bruno) pela barra de ações da tabela (#btnPdvAcaoCancelarRascunho)
        const rowBruno = pdvReload.document
            .querySelectorAll('#pdvPedidosTabelaBody tr.is-draft')
            .find((r) => r.textContent.includes('Bruno Rascunho'))
        assert.ok(rowBruno)
        await rowBruno.click()
        await pdvReload.document.querySelector('#btnPdvAcaoCancelarRascunho').click()
        await pdvReload.flushAsync(80)
        assert.equal(JSON.parse(pdvReload.localStorage.getItem('shima_pdv_rascunhos') || '[]').length, 0)
        assert.equal(pdvReload.document.querySelectorAll('#pdvPedidosTabelaBody tr.is-draft').length, 0)
    })

    it('T-FE-18: Turno realista de atendente — abrir caixa, criar Delivery, rascunho paralelo, reabrir paga 2x (com acréscimo, troco e desconto), conferir Caixa sem duplicar e 1 única mensagem WhatsApp', async () => {
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0
        mockServer.state.sentPrints.length = 0
        if (Array.isArray(mockServer.state.sentWhatsApp)) {
            mockServer.state.sentWhatsApp.length = 0
        }

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(99)
        mockServer.state.users.push({
            id: adminId,
            name: 'Atendente Turno TFE18',
            cpf: cpfAdmin,
            phone: '5527999997799',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const cliAId = mockServer.state.nextId++
        const cliBId = mockServer.state.nextId++
        mockServer.state.users.push(
            { id: cliAId, name: 'Cliente A Turno', cpf: null, phone: '27999880001', role: 'user' },
            { id: cliBId, name: 'Cliente B Turno', cpf: null, phone: '27999880002', role: 'user' }
        )
        const addrAId = mockServer.state.nextAddressId++
        mockServer.state.addresses.push({
            id: addrAId,
            customer_id: cliAId,
            name: 'Casa Cliente A',
            CEP: '29055200',
            estado: 'ES',
            rua: 'Rua Aleixo Netto',
            numero_casa: '100',
            bairro: 'Praia do Canto',
            cidade: 'Vitória',
            referencia: null,
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Atendente Turno TFE18' }) },
        })
        await pdvPage.flushAsync(140)

        // 1) Abrir caixa com R$ 100,00
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(80)
        await pdvPage.setInput('#pdvCaixaSaldoInicial', '100,00')
        await pdvPage.document.querySelector('#btnPdvAbrirCaixaF2').click()
        await pdvPage.flushAsync(120)

        // 2) Criar Delivery do Cliente A: 1x Yakisoba (38) + frete Praia do Canto (10) = R$ 48,00 -> Pix 48 -> Finalizar (F7)
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(80)
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente A Turno')
        await pdvPage.waitFor(
            () => pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item').length > 0,
            { timeoutMs: 2500 }
        )
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(80)

        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        assert.equal(pdvPage.document.querySelector('#pdvSubmodalValor').value, '48,00')
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(140)

        const pedidoA = mockServer.state.orders.find((o) => Number(o.customer_id) === cliAId)
        assert.ok(pedidoA, 'Pedido A deve ter sido criado')
        assert.equal(Number(pedidoA.total_amount), 48)
        assert.equal(Number(pedidoA.delivery_fee), 10)
        assert.equal(pedidoA.paid, true)
        assert.equal(
            (mockServer.state.sentWhatsApp || []).filter((w) => w.orderId === pedidoA.id && w.type === 'confirmation').length,
            1,
            'Pedido A deve disparar exatamente 1 confirmação WhatsApp na criação'
        )

        // 3) Iniciar comanda do Cliente B (Balcão, 1x Combo Salmão 49,90) e sair com ESC (rascunho Não Confirmado)
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(80)
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente B Turno')
        await pdvPage.flushAsync(260)
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(60)
        await pdvPage.setInput('#pdvModalidade', 'pickup')
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Combo Salmão')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        await pdvPage.flushAsync(80)

        // 4) Reabrir Pedido A (já pago!) via F6: deve preservar taxa R$ 10,00 e endereço, adicionar 1x Temaki (29,50 -> 77,50),
        // abrir pagamento (Pix 48,00 já pré-carregado e Falta: 29,50), cobrar 30,00 em Dinheiro (troco 0,50) e fechar com F9
        const rowPedidoA = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedidoA.id}"]`)
        assert.ok(rowPedidoA)
        await rowPedidoA.click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(100)
        assert.ok(pdvPage.document.querySelector('#pdvTaxaPreview').textContent.includes('10,00'), 'Reabertura deve preservar taxa de entrega R$ 10,00')

        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Temaki')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
        assert.ok(pdvPage.document.querySelector('#pdvTotalPreview').textContent.includes('77,50'))

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        assert.ok(
            pdvPage.document.querySelector('#pdvPagamentoFalta').textContent.includes('29,50'),
            `Falta deve mostrar apenas a diferença R$ 29,50, mostrou: ${pdvPage.document.querySelector('#pdvPagamentoFalta').textContent}`
        )
        assert.ok(pdvPage.document.querySelector('#pdvPagamentoTotalPago').textContent.includes('48,00'))

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="dinheiro"]').click()
        await pdvPage.setInput('#pdvSubmodalValor', '30,00')
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        assert.ok(pdvPage.document.querySelector('#pdvPagamentoTrocoInfo').textContent.includes('0,50'))

        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizarImprimir').click()
        await pdvPage.flushAsync(160)

        const pedidoAApos1 = mockServer.state.orders.find((o) => o.id === pedidoA.id)
        assert.equal(Number(pedidoAApos1.total_amount), 77.5)
        assert.equal(
            (mockServer.state.sentWhatsApp || []).filter((w) => w.orderId === pedidoA.id && w.type === 'confirmation').length,
            1,
            'Reabrir e cobrar diferença NÃO deve disparar nova confirmação no WhatsApp'
        )

        // Conferir Caixa: Dinheiro = 129,50 (100 inicial + 29,50 líquido) e TUDO = 177,50
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(100)
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoDinheiro').textContent.includes('129,50'))
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoTudo').textContent.includes('177,50'))

        // 5) Reabrir Pedido A pela 2ª vez: adicionar 1x Coca-Cola (7,00 -> bruto 84,50) + desconto R$ 4,50 -> líquido 80,00 (Falta 2,50) -> pagar 2,50 no Débito
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(100)
        const rowPedidoA2 = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedidoA.id}"]`)
        await rowPedidoA2.click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(100)

        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Coca-Cola')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvPage.setInput('#pdvDescontoTipo', 'amount')
        await pdvPage.setInput('#pdvDescontoValor', '4,50')
        await pdvPage.document.querySelector('#btnPdvAplicarDesconto').click()
        assert.ok(pdvPage.document.querySelector('#pdvPagamentoTotalPagar').textContent.includes('80,00'))
        assert.ok(pdvPage.document.querySelector('#pdvPagamentoFalta').textContent.includes('2,50'))

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="debito"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(160)

        assert.equal(
            (mockServer.state.sentWhatsApp || []).filter((w) => w.orderId === pedidoA.id && w.type === 'confirmation').length,
            1,
            '2ª reabertura também deve manter exatamente 1 confirmação WhatsApp'
        )

        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(100)
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoTudo').textContent.includes('180,00'))

        // 6) Reabrir rascunho do Cliente B (Não Confirmado) e finalizar no Pix (49,90) -> localStorage vazio e Caixa TUDO = 229,90
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(100)
        const rowDraftB = pdvPage.document
            .querySelectorAll('#pdvPedidosTabelaBody tr.is-draft')
            .find((r) => r.textContent.includes('Cliente B Turno'))
        assert.ok(rowDraftB, 'Rascunho do Cliente B deve continuar salvo na tabela')
        await rowDraftB.click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(80)

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(160)

        assert.equal(JSON.parse(pdvPage.localStorage.getItem('shima_pdv_rascunhos') || '[]').length, 0)
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(100)
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoTudo').textContent.includes('229,90'))
        assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
    })

    it('T-FE-19: PDV sem pagamento automático na criação, F9 imprime como Não confirmada mesmo com caixa fechado, erro 409 real de caixa fechado e adição pendente em pedido já pago', async () => {
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0
        mockServer.state.sentPrints.length = 0

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(91)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin TFE19',
            cpf: cpfAdmin,
            phone: '5527999997791',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente Fluxo Pagamento TFE19',
            cpf: null,
            phone: '27999771919',
            role: 'user',
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin TFE19' }) },
        })
        await pdvPage.flushAsync(140)

        // 1) Caixa FECHADO: cria comanda (Retirada, 1x Yakisoba R$ 38) e clica em Imprimir (F9) antes de pagar
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente Fluxo Pagamento TFE19')
        await pdvPage.flushAsync(260)
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(60)
        await pdvPage.setInput('#pdvModalidade', 'pickup')

        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvPage.document.querySelector('#btnPdvImprimirF9').click()
        await pdvPage.flushAsync(40)
        assert.equal(pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden, false)
        await pdvPage.document.querySelector('#btnPdvImprimirEscolhaAmbas').click()
        await pdvPage.flushAsync(140)

        assert.equal(mockServer.state.orders.length, 1, 'F9 antes do pagamento deve criar o pedido mesmo com caixa fechado')
        const pedido1 = mockServer.state.orders[0]
        assert.equal(pedido1.paid, false, 'Pedido impresso antes do pagamento deve ficar paid: false')
        assert.equal(pedido1.payment_method, 'Não confirmada')
        const printAntesPag = mockServer.state.sentPrints.at(-1)
        assert.ok(printAntesPag)
        assert.equal(printAntesPag.payment_method, 'Não confirmada')

        // 2) Reabre via F6 e tenta fechar pagamento com Caixa ainda FECHADO -> mostra erro REAL de caixa fechado (não 'vinculado a outros dados')
        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(100)
        const rowPed1 = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedido1.id}"]`)
        assert.ok(rowPed1 && rowPed1.textContent.includes('Não'))
        await rowPed1.click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(100)

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(120)

        assert.equal(pdvPage.document.querySelector('#modalPdvPagamento').open, true)
        const msgCaixaFechado = pdvPage.document.querySelector('#mensagemModalPdvPagamento').textContent
        assert.ok(
            msgCaixaFechado.includes('Caixa fechado'),
            `Deveria mostrar mensagem real de caixa fechado, mostrou: ${msgCaixaFechado}`
        )
        assert.equal(msgCaixaFechado.includes('vinculado a outros dados'), false)
        await pdvPage.document.querySelector('#btnPdvPagamentoVoltar').click()
        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(80)

        // 3) Abre o Caixa com R$ 100,00, reabre o pedido via F6 e paga R$ 38,00 no Pix
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(80)
        await pdvPage.setInput('#pdvCaixaSaldoInicial', '100,00')
        await pdvPage.document.querySelector('#btnPdvAbrirCaixaF2').click()
        await pdvPage.flushAsync(120)

        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedido1.id}"]`).click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(100)

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(140)

        assert.equal(mockServer.state.orders[0].paid, true)
        assert.equal(mockServer.state.orders[0].payment_method, 'Pix')

        // 4) Reabre o pedido já pago, adiciona 1x Temaki (29,50 -> 67,50) e clica em Imprimir (F9) SEM pagar a diferença
        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedido1.id}"]`).click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(100)

        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Temaki')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvPage.document.querySelector('#btnPdvImprimirF9').click()
        await pdvPage.flushAsync(40)
        assert.equal(pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden, false)
        await pdvPage.document.querySelector('#btnPdvImprimirEscolhaAmbas').click()
        await pdvPage.flushAsync(140)

        assert.equal(mockServer.state.orders[0].paid, false, 'Adicionar item sem pagar diferença deve voltar paid para false')
        assert.equal(mockServer.state.orders[0].payment_method, 'Não confirmada')
        assert.equal(mockServer.state.sentPrints.at(-1).payment_method, 'Não confirmada')

        // Caixa preserva os R$ 38,00 já pagos (TUDO = 138,00)
        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(100)
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoTudo').textContent.includes('138,00'))

        // 5) Reabre via F6, abre F5 -> pré-carrega R$ 38,00 já pagos e mostra Falta: R$ 29,50 -> quita em Dinheiro
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedido1.id}"]`).click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(100)

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        assert.ok(
            pdvPage.document.querySelector('#pdvPagamentoTotalPago').textContent.includes('38,00'),
            `Deveria pré-carregar R$ 38,00 já pagos, mostrou: ${pdvPage.document.querySelector('#pdvPagamentoTotalPago').textContent}`
        )
        assert.ok(
            pdvPage.document.querySelector('#pdvPagamentoFalta').textContent.includes('29,50'),
            `Falta deveria mostrar R$ 29,50, mostrou: ${pdvPage.document.querySelector('#pdvPagamentoFalta').textContent}`
        )

        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="dinheiro"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(140)

        assert.equal(mockServer.state.orders[0].paid, true)
        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(80)
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(100)
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoDinheiro').textContent.includes('129,50'))
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoTudo').textContent.includes('167,50'))
    })

    it('T-FE-20: PDV não imprime comanda duplicada ao finalizar pedido novo, finalizar pedido editado, adicionar item com F9 ou duplo clique em Imprimir Comanda', async () => {
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0
        mockServer.state.sentPrints.length = 0
        mockServer.state.requests.length = 0
        mockServer.state.dispatchLocks.clear()

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(90)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin TFE20',
            cpf: cpfAdmin,
            phone: '5527999997790',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente Sem Duplicata TFE20',
            cpf: null,
            phone: '27999772020',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: cliId,
            name: 'Casa',
            CEP: '29055200',
            estado: 'ES',
            rua: 'Rua Aleixo Netto',
            numero_casa: '50',
            bairro: 'Praia do Canto',
            cidade: 'Vitória',
            referencia: null,
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin TFE20' }) },
        })
        await pdvPage.flushAsync(140)

        // Abre caixa para permitir fechamentos F5
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(80)
        await pdvPage.setInput('#pdvCaixaSaldoInicial', '100,00')
        await pdvPage.document.querySelector('#btnPdvAbrirCaixaF2').click()
        await pdvPage.flushAsync(120)
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(80)

        // 1) Novo pedido Delivery -> F5 Pagamento -> Finalizar e Imprimir (F9): envia skip_auto_print: true e gera exatamente 2 prints (1 kitchen + 1 delivery)
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente Sem Duplicata TFE20')
        await pdvPage.flushAsync(260)
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(60)
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizarImprimir').click()
        await pdvPage.flushAsync(160)

        const pedNovo = mockServer.state.orders[0]
        const reqPostNovo = mockServer.state.requests.find((r) => r.method === 'POST' && r.path === '/pedidos')
        assert.equal(reqPostNovo.body.skip_auto_print, true, 'POST /pedidos de Finalizar e Imprimir deve enviar skip_auto_print: true')
        const printsPedNovo = mockServer.state.sentPrints.filter((p) => p.orderId === pedNovo.id)
        assert.equal(printsPedNovo.length, 2, `Pedido novo Finalizar e Imprimir deve gerar exatamente 2 vias, gerou ${printsPedNovo.length}`)
        assert.deepEqual(printsPedNovo.map((p) => p.ticketType).sort(), ['delivery', 'kitchen'])

        // 2) Novo pedido Mesa salvo em aberto (Salvar na Mesa -> 0 prints) -> reabre e finaliza via F5 -> Finalizar e Imprimir (F9): exatamente 1 print kitchen (nunca 2!)
        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(80)
        await pdvPage.document.querySelector('#btnNavPdvMesas').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="5"] button').click()
        await pdvPage.flushAsync(60)
        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente Sem Duplicata TFE20')
        await pdvPage.flushAsync(260)
        await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(60)
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
        await pdvPage.document.querySelector('#btnPdvSalvarMesaAberto').click()
        await pdvPage.flushAsync(140)

        const pedMesa = mockServer.state.orders.find((o) => String(o.table_number) === '5')
        assert.ok(pedMesa)
        const printsCriacaoMesa = mockServer.state.sentPrints.filter((p) => p.orderId === pedMesa.id)
        assert.equal(printsCriacaoMesa.length, 1, 'Salvar na Mesa na criação deve imprimir exatamente 1 via Cozinha')
        assert.equal(printsCriacaoMesa[0].ticketType, 'kitchen')
        assert.equal(Boolean(printsCriacaoMesa[0].isAddition), false)

        // 3) Reabre Mesa 05, adiciona 1x Temaki e clica em Salvar na Mesa -> gera +1 via kitchen isAddition: true (total 2, sem duplicata)
        await pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="5"] .btn-novo-pedido-mesa').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Temaki')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
        await pdvPage.document.querySelector('#btnPdvSalvarMesaAberto').click()
        await pdvPage.flushAsync(140)

        const printsMesaAposSalvar = mockServer.state.sentPrints.filter((p) => p.orderId === pedMesa.id)
        assert.equal(printsMesaAposSalvar.length, 2, 'Salvar na Mesa com item adicionado deve imprimir +1 via de adição (total 2)')
        assert.equal(printsMesaAposSalvar[1].isAddition, true)
        assert.equal(printsMesaAposSalvar[1].ticketType, 'kitchen')

        // 4) Duplo clique rápido em Imprimir Comanda (.btn-imprimir-mesa) no card da Mesa 05 -> apenas 1 POST /imprimir
        const btnPrintMesa5 = pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="5"] .btn-imprimir-mesa')
        const reqsPrintAntesDbl = mockServer.state.requests.filter(
            (r) => r.method === 'POST' && r.path === `/pedidos/${pedMesa.id}/imprimir`
        ).length
        btnPrintMesa5.click()
        btnPrintMesa5.click()
        await pdvPage.flushAsync(140)
        const reqsPrintAposDbl = mockServer.state.requests.filter(
            (r) => r.method === 'POST' && r.path === `/pedidos/${pedMesa.id}/imprimir`
        ).length
        assert.equal(reqsPrintAposDbl - reqsPrintAntesDbl, 1, 'Duplo clique rápido em Imprimir Comanda deve disparar apenas 1 impressão')

        // 5) Reabre Mesa 05, adiciona mais 1x Coca-Cola e finaliza via F5 -> Finalizar e Imprimir (F9):
        // deve enviar skip_auto_print: true e imprimir EXATAMENTE 1 via kitchen completa (ZERO duplicata de auto-print ou isAddition!)
        await pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="5"] .btn-novo-pedido-mesa').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Coca-Cola')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        const printsAntesFecharMesa = mockServer.state.sentPrints.filter((p) => p.orderId === pedMesa.id).length
        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizarImprimir').click()
        await pdvPage.flushAsync(160)

        const printsDeltaFecharMesa = mockServer.state.sentPrints
            .filter((p) => p.orderId === pedMesa.id)
            .slice(printsAntesFecharMesa)
        assert.equal(
            printsDeltaFecharMesa.length,
            2,
            `Finalizar e Imprimir comanda editada deve emitir exatamente 2 vias (1 kitchen + 1 delivery, sem duplicata), emitiu ${printsDeltaFecharMesa.length}`
        )
        assert.deepEqual(printsDeltaFecharMesa.map((p) => p.ticketType).sort(), ['delivery', 'kitchen'])
        assert.ok(printsDeltaFecharMesa.every((p) => !p.isAddition))

        // 6) Reabre pedido Delivery #1, adiciona 1x Temaki e clica em Imprimir (F9) na comanda -> exatamente 2 vias completas (sem ticket isAddition extra!)
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedNovo.id}"]`).click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Temaki')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        const printsAntesF9Edit = mockServer.state.sentPrints.filter((p) => p.orderId === pedNovo.id).length
        await pdvPage.document.querySelector('#btnPdvImprimirF9').click()
        await pdvPage.flushAsync(40)
        assert.equal(pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden, false)
        await pdvPage.document.querySelector('#btnPdvImprimirEscolhaAmbas').click()
        await pdvPage.flushAsync(160)

        const printsDeltaF9Edit = mockServer.state.sentPrints
            .filter((p) => p.orderId === pedNovo.id)
            .slice(printsAntesF9Edit)
        assert.equal(
            printsDeltaF9Edit.length,
            2,
            `Adicionar item e clicar F9 em Delivery deve imprimir exatamente 1 Cozinha + 1 Motoboy (sem ticket isAddition extra), imprimiu ${printsDeltaF9Edit.length}`
        )
        assert.equal(printsDeltaF9Edit.some((p) => p.isAddition === true), false)
    })

    it('T-FE-21: Nova barra lateral do PDV (modalidade dropdown, busca inline + telefone pré-preenchido, dropdown de endereços + novo endereço, Pago: Não inicial/ESC e Excluir Pedido em Mais Opções)', async () => {
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0
        mockServer.state.sentPrints.length = 0
        mockServer.state.requests.length = 0

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(92)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin PDV TFE21',
            cpf: cpfAdmin,
            phone: '5527999997792',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin PDV TFE21' }) },
        })
        await pdvPage.flushAsync(140)

        // 1) Abrir Caixa com R$ 100,00 e iniciar Novo Pedido [F2] -> badge Pago: Não
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(80)
        await pdvPage.setInput('#pdvCaixaSaldoInicial', '100,00')
        await pdvPage.document.querySelector('#btnPdvAbrirCaixaF2').click()
        await pdvPage.flushAsync(120)
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(80)

        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.flushAsync(40)
        const badgePago = pdvPage.document.querySelector('#pdvBadgePagoHeader')
        assert.ok(badgePago, 'Comanda deve exibir badge #pdvBadgePagoHeader')
        assert.equal(badgePago.textContent.trim(), 'Pago: Não')
        assert.equal(badgePago.classList.contains('is-nao'), true)

        // 2) Dropdown de Modalidade direto na barra lateral alterna Mesa e Endereço corretamente
        await pdvPage.setInput('#pdvModalidade', 'dine_in')
        assert.equal(pdvPage.document.querySelector('#pdvGrupoMesa').hidden, false)
        assert.equal(pdvPage.document.querySelector('#pdvGrupoEntregaSidebar').hidden, true)

        await pdvPage.setInput('#pdvModalidade', 'pickup')
        assert.equal(pdvPage.document.querySelector('#pdvGrupoMesa').hidden, true)
        assert.equal(pdvPage.document.querySelector('#pdvGrupoEntregaSidebar').hidden, true)

        await pdvPage.setInput('#pdvModalidade', 'delivery')
        assert.equal(pdvPage.document.querySelector('#pdvGrupoMesa').hidden, true)
        assert.equal(pdvPage.document.querySelector('#pdvGrupoEntregaSidebar').hidden, false)

        // 3) Busca inline por telefone inexistente -> "+ Criar novo cliente" pré-preenche Telefone e deixa Nome vazio
        await pdvPage.setInput('#pdvBuscaCliente', '27998123456')
        await pdvPage.flushAsync(260)
        const btnCriarTermo = pdvPage.document.querySelector('#btnPdvCadastrarTermo')
        assert.equal(btnCriarTermo.hidden, false)
        await btnCriarTermo.click()

        const modalNovoCli = pdvPage.document.querySelector('#modalPdvNovoCliente')
        assert.equal(modalNovoCli.open, true)
        assert.equal(pdvPage.document.querySelector('#pdvCadTelefone').value, '(27) 99812-3456')
        assert.equal(pdvPage.document.querySelector('#pdvCadNome').value, '')

        await pdvPage.setInput('#pdvCadNome', 'Marina Telefone TFE21')
        await pdvPage.submitForm('#formPdvNovoCliente')
        await pdvPage.flushAsync(120)
        assert.equal(modalNovoCli.open, false)
        assert.ok(pdvPage.document.querySelector('#pdvResumoClientePill').textContent.includes('Marina Telefone TFE21'))
        assert.ok(pdvPage.document.querySelector('#btnPdvTrocarCliente'))

        // 4) Dropdown de Endereços: escolher "+ Adicionar novo endereço..." (__new__) abre modal rápido e salva via POST /addresses
        const selectEnd = pdvPage.document.querySelector('#pdvSelectEndereco')
        assert.equal(selectEnd.disabled, false)
        await pdvPage.setInput('#pdvSelectEndereco', '__new__')
        await pdvPage.flushAsync(40)
        const modalNovoEnd = pdvPage.document.querySelector('#modalPdvNovoEndereco')
        assert.equal(modalNovoEnd.open, true)

        await pdvPage.setInput('#pdvEndApelido', 'Trabalho')
        await pdvPage.setInput('#pdvEndCep', '29055-200')
        await pdvPage.flushAsync(80)
        await pdvPage.setInput('#pdvEndNumero', '250')
        await pdvPage.submitForm('#formPdvNovoEndereco')
        await pdvPage.flushAsync(120)

        assert.equal(modalNovoEnd.open, false)
        const reqPostAddr1 = mockServer.state.requests.find((r) => r.method === 'POST' && r.path === '/addresses')
        assert.ok(reqPostAddr1, 'Salvar novo endereço deve enviar POST /addresses')
        assert.ok(Number(reqPostAddr1.body.customer_id) > 0, 'POST /addresses deve enviar customer_id do cliente vinculado')
        assert.ok(pdvPage.document.querySelector('#pdvTaxaPreview').textContent.includes('10,00'))

        // 5) Cadastrar 2º endereço ("Casa", Centro) -> dropdown lista ambos os endereços + "+ Adicionar novo endereço..."
        await pdvPage.setInput('#pdvSelectEndereco', '__new__')
        await pdvPage.flushAsync(40)
        await pdvPage.setInput('#pdvEndApelido', 'Casa')
        await pdvPage.setInput('#pdvEndCep', '29010-000')
        await pdvPage.flushAsync(80)
        await pdvPage.setInput('#pdvEndNumero', '100')
        await pdvPage.submitForm('#formPdvNovoEndereco')
        await pdvPage.flushAsync(120)

        const opcoesEnd = selectEnd.querySelectorAll('option')
        const opcoesSalvas = opcoesEnd.filter((o) => o.value && o.value !== '__new__')
        assert.equal(opcoesSalvas.length, 2, 'Dropdown deve listar os 2 endereços cadastrados do cliente')
        assert.ok(opcoesEnd.some((o) => o.value === '__new__'), 'Dropdown deve incluir opção + Adicionar novo endereço...')
        const optTrabalho = opcoesSalvas.find((o) => o.textContent.includes('Trabalho'))
        assert.ok(optTrabalho)
        await pdvPage.setInput('#pdvSelectEndereco', optTrabalho.value)
        await pdvPage.flushAsync(80)
        assert.ok(pdvPage.document.querySelector('#pdvTaxaPreview').textContent.includes('10,00'))

        // 6) Adiciona 1x Yakisoba (38 + 10 = 48), abre F5, lança Pix SEM Finalizar, dá ESC 2x -> pagamento descartado e Pago? = Não
        const yakisobaMenu = mockServer.state.menuItems.find((m) => String(m.name || '').includes('Yakisoba'))
        const estoqueAntes = yakisobaMenu.stock

        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        assert.ok(pdvPage.document.querySelector('#pdvPagamentoTotalPago').textContent.includes('48,00'))

        // ESC fecha modal de pagamento sem finalizar; segundo ESC sai da comanda salvando rascunho não pago
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' })
        await pdvPage.flushAsync(100)

        const rowDraft = pdvPage.document.querySelector('#pdvPedidosTabelaBody tr.is-draft')
        assert.ok(rowDraft, 'Rascunho não finalizado deve aparecer na tabela')
        assert.ok(rowDraft.textContent.includes('Não Confirmado'))
        assert.equal(rowDraft.querySelector('.badge-pago').textContent.trim(), 'Não')

        // 7) Reabre rascunho -> Pago: Não, 2 endereços recarregados via GET /users/:id, F5 vem limpo -> finaliza -> Pago? = Sim
        await rowDraft.click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(120)

        assert.equal(pdvPage.document.querySelector('#pdvBadgePagoHeader').textContent.trim(), 'Pago: Não')
        const opcoesAposReabrir = pdvPage.document
            .querySelector('#pdvSelectEndereco')
            .querySelectorAll('option')
            .filter((o) => o.value && o.value !== '__new__')
        assert.equal(opcoesAposReabrir.length, 2, 'Reabrir rascunho deve recarregar todos os 2 endereços do cliente')

        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        assert.ok(
            pdvPage.document.querySelector('#pdvPagamentoTotalPago').textContent.includes('0,00'),
            'Pagamento não finalizado antes do ESC deve ter sido descartado'
        )
        await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
        await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
        await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
        await pdvPage.flushAsync(140)

        const pedidoCriado = mockServer.state.orders[0]
        assert.ok(pedidoCriado)
        assert.equal(pedidoCriado.paid, true)
        assert.equal(yakisobaMenu.stock, estoqueAntes - 1)

        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(100)
        const rowPedidoPago = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedidoCriado.id}"]`)
        assert.ok(rowPedidoPago)
        assert.equal(rowPedidoPago.querySelector('.badge-pago').textContent.trim(), 'Sim')

        // 8) Excluir rascunho em Mais Opções (F12) com confirmação em 2 passos (sem DELETE HTTP)
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
        assert.equal(JSON.parse(pdvPage.localStorage.getItem('shima_pdv_rascunhos') || '[]').length, 1)

        const deletesAntesRasc = mockServer.state.requests.filter((r) => r.method === 'DELETE').length
        await pdvPage.document.querySelector('#btnPdvMaisOpcoesF12').click()
        assert.equal(pdvPage.document.querySelector('#pdvConfirmacaoExcluirPedido').hidden, true)
        await pdvPage.document.querySelector('#btnPdvExcluirPedidoOpcoes').click()
        assert.equal(pdvPage.document.querySelector('#pdvConfirmacaoExcluirPedido').hidden, false)
        await pdvPage.document.querySelector('#btnPdvConfirmarExcluirPedido').click()
        await pdvPage.flushAsync(100)

        assert.equal(JSON.parse(pdvPage.localStorage.getItem('shima_pdv_rascunhos') || '[]').length, 0)
        assert.equal(pdvPage.document.querySelector('#pdvViewPedidos').hidden, false)
        assert.equal(
            mockServer.state.requests.filter((r) => r.method === 'DELETE').length,
            deletesAntesRasc,
            'Excluir rascunho local não deve chamar DELETE /pedidos/:id'
        )

        // 9) Reabrir pedido pago via F6 -> Pago: Sim e 2 endereços -> Mais Opções (F12) -> Cancelar 1x -> Confirmar exclusão -> DELETE + estorno Caixa + devolve estoque
        await pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedidoCriado.id}"]`).click()
        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(120)
        assert.equal(pdvPage.document.querySelector('#pdvBadgePagoHeader').textContent.trim(), 'Pago: Sim')
        assert.equal(
            pdvPage.document
                .querySelector('#pdvSelectEndereco')
                .querySelectorAll('option')
                .filter((o) => o.value && o.value !== '__new__').length,
            2
        )

        await pdvPage.document.querySelector('#btnPdvMaisOpcoesF12').click()
        await pdvPage.document.querySelector('#btnPdvExcluirPedidoOpcoes').click()
        assert.equal(pdvPage.document.querySelector('#pdvConfirmacaoExcluirPedido').hidden, false)
        await pdvPage.document.querySelector('#btnPdvCancelarExcluirPedido').click()
        assert.equal(pdvPage.document.querySelector('#pdvConfirmacaoExcluirPedido').hidden, true)
        assert.equal(mockServer.state.orders.length, 1, 'Cancelar exclusão não pode excluir o pedido')

        await pdvPage.document.querySelector('#btnPdvExcluirPedidoOpcoes').click()
        await pdvPage.document.querySelector('#btnPdvConfirmarExcluirPedido').click()
        await pdvPage.flushAsync(140)

        assert.equal(mockServer.state.orders.length, 0, 'Confirmar exclusão deve remover pedido via DELETE /pedidos/:id')
        assert.equal(yakisobaMenu.stock, estoqueAntes, 'Excluir pedido deve devolver estoque do item')
        assert.equal(pdvPage.document.querySelector('#pdvViewPedidos').hidden, false)
        assert.ok(pdvPage.document.querySelector('#mensagemPdvPedidos').textContent.includes('excluído'))

        // Caixa volta ao saldo inicial de R$ 100,00 após estorno da exclusão
        await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
        await pdvPage.flushAsync(100)
        assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoTudo').textContent.includes('100,00'))
    })

    it('T-FE-22: Aba padrão Destaques (#1 Mais pedido), Molhos e Adicionais avulso, bloqueio Q15 no Delivery e liberação em Retirada e Mesa QR', async () => {
        const cpf = gerarCpfValido(82)
        const userId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: userId,
            name: 'Cliente Destaques TFE22',
            password: 'SenhaDestaques123!',
            cpf,
            phone: '27999220022',
            address: 'Rua Teste, 22',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: userId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua Teste',
            numero_casa: '22',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: null,
        })
        const token = mockServer.signJwt({ id: userId, cpf, role: 'user' })

        // 1) Abre cardapio.html sem hash -> aba padrão ativa é #destaques com badge "#1 Mais pedido"
        const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
        await cardapioPage.waitFor(
            () => cardapioPage.document.querySelectorAll('#destaques article').length >= 1,
            { timeoutMs: 2500 }
        )
        const secaoDestaques = cardapioPage.document.querySelector('#destaques')
        assert.equal(secaoDestaques.classList.contains('ativa'), true, '#destaques deve ser a aba padrão ativa')
        assert.ok(secaoDestaques.textContent.includes('#1 Mais pedido'), 'Primeiro destaque deve exibir badge #1 Mais pedido')

        // 2) Seção #molhos_adicionais lista os 4 adicionais avulsos e permite adicionar Molho tarê direto ao carrinho
        const cardsAvulsos = cardapioPage.document.querySelectorAll('#molhos_adicionais .card__adicional-avulso')
        assert.equal(cardsAvulsos.length, 4)
        const cardTare = Array.from(cardsAvulsos).find((c) => c.dataset.optionName === 'Molho tarê')
        assert.ok(cardTare)
        await cardTare.querySelector('button').click()
        await cardTare.querySelector('button').click() // 2x Molho tarê

        const carrinhoAvulso = JSON.parse(cardapioPage.localStorage.getItem('shima_carrinho'))
        assert.equal(carrinhoAvulso.length, 1)
        assert.equal(carrinhoAvulso[0].isStandaloneAddon, true)
        assert.equal(carrinhoAvulso[0].quantidade, 2)

        // 3) Checkout Delivery somente com adicionais avulsos -> bloqueado no frontend (não dispara POST /pedidos)
        const pagDelivery = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: token },
            initialStorage: { shima_carrinho: JSON.stringify(carrinhoAvulso) },
        })
        await pagDelivery.flushAsync(120)
        const postsAntesDelivery = mockServer.state.requests.filter((r) => r.method === 'POST' && r.path === '/pedidos').length
        await pagDelivery.submitForm('#form_pagamento')
        await pagDelivery.flushAsync(80)
        const postsAposDelivery = mockServer.state.requests.filter((r) => r.method === 'POST' && r.path === '/pedidos').length
        assert.equal(postsAposDelivery, postsAntesDelivery, 'Delivery somente adicionais deve ser bloqueado antes do POST')
        assert.ok(
            pagDelivery.document.querySelector('#mensagemPagamento').textContent.toLowerCase().includes('entrega') ||
                pagDelivery.document.querySelector('#mensagemPagamento').textContent.toLowerCase().includes('delivery')
        )

        // 4) Mudar modalidade para Retirada (pickup) -> permite finalizar pedido somente com adicionais (R$ 6,00)
        const radiosTipo = pagDelivery.document.querySelectorAll('input[name="tipo_pedido"]')
        for (const r of radiosTipo) {
            r.checked = r.value === 'pickup'
        }
        const radioPickup = radiosTipo.find((r) => r.value === 'pickup')
        assert.ok(radioPickup)
        await radioPickup.dispatchEvent({ type: 'change' })
        await pagDelivery.flushAsync(60)
        await pagDelivery.submitForm('#form_pagamento')
        await pagDelivery.flushAsync(120)

        const reqPickup = [...mockServer.state.requests]
            .reverse()
            .find((r) => r.method === 'POST' && r.path === '/pedidos')
        assert.ok(reqPickup, 'Retirada somente adicionais deve enviar POST /pedidos')
        assert.equal(reqPickup.body.order_type, 'pickup')
        assert.equal(reqPickup.body.addons.length, 1)
        assert.equal(reqPickup.body.addons[0].name, 'Molho tarê')
        assert.equal(reqPickup.body.addons[0].quantity, 2)
        const pedidoPickup = mockServer.state.orders.at(-1)
        assert.equal(Number(pedidoPickup.total_amount), 6.0)

        // 5) Mesa QR somente com adicionais avulsos -> permitido em POST /pedidos/mesa
        const mesaTok = mockServer.state.tableTokens['4'] || 'tok-mesa-4-tfe22'
        mockServer.state.tableTokens['4'] = mesaTok
        const cardapioMesa = loadHtmlPage('html/cardapio.html', {
            apiUrl: mockServer.url,
            pageUrl: `http://localhost:5500/html/cardapio.html?mesa=4&token=${encodeURIComponent(mesaTok)}`,
        })
        await cardapioMesa.flushAsync(120)
        const sessionMesaQrRaw = cardapioMesa.sessionStorage.getItem('shima_mesa_qr')
        assert.ok(sessionMesaQrRaw, 'Sessão QR da mesa 4 deve ser gravada no sessionStorage')

        const pagMesa = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: JSON.stringify(carrinhoAvulso) },
            initialSessionStorage: { shima_mesa_qr: sessionMesaQrRaw },
        })
        await pagMesa.flushAsync(120)
        await pagMesa.setInput('#nomeClienteMesa', 'Cliente Mesa Avulso')
        await pagMesa.document.querySelector('#btnConfirmarPedidoMesa').click()
        await pagMesa.flushAsync(120)
        const reqMesa = [...mockServer.state.requests]
            .reverse()
            .find((r) => r.method === 'POST' && r.path === '/pedidos/mesa')
        assert.ok(reqMesa, 'Mesa QR somente adicionais deve enviar POST /pedidos/mesa')
        assert.equal(reqMesa.body.addons.length, 1)
        assert.equal(reqMesa.body.addons[0].name, 'Molho tarê')
    })

    it('T-FE-23: Personalização de combos (swap_free + padrão pausado, Joy Cream Cheese +R$5 Doritos) e modal de Yakisoba (legumes e proteína pausada)', async () => {
        const optCream = mockServer.state.catalogOptions.find((o) => o.name === 'Cream cheese')
        const optAlho = mockServer.state.catalogOptions.find((o) => o.name === 'Alho-poró')
        const optGeleia = mockServer.state.catalogOptions.find((o) => o.name === 'Geleia de morango')
        const optDoritos = mockServer.state.catalogOptions.find((o) => o.name === 'Doritos')
        const optBrocolis = mockServer.state.catalogOptions.find((o) => o.name === 'Brócolis')
        const optCarne = mockServer.state.catalogOptions.find((o) => o.name === 'Carne')

        // Adiciona combo swap_free + combo Joy Cream Cheese + Yakisoba Misto + Yakisoba Frango
        const comboHot = {
            id: 201,
            name: 'Combo Shima Hot (30 peças)',
            category: 'Combos Classic',
            price: 89.9,
            stock: 20,
            ingredients: '10 Hot Alho-Poró, 5 Hot Geleia',
            images: [],
            complement_groups: [
                { id: 301, label: '10 Hot Alho-Poró', piece_count: 10, group_mode: 'swap_free', default_option_id: optAlho.id, allow_remove: true, sort_order: 1 },
                { id: 302, label: '5 Hot Geleia', piece_count: 5, group_mode: 'swap_free', default_option_id: optGeleia.id, allow_remove: true, sort_order: 2 },
            ],
        }
        const comboJoy = {
            id: 202,
            name: 'Combo Shima Mix (20 peças)',
            category: 'Combos Simples',
            price: 69.9,
            stock: 20,
            ingredients: '5 Joy Cream Cheese, 15 peças variadas',
            images: [],
            complement_groups: [
                { id: 303, label: '5 Joy Cream Cheese', piece_count: 5, group_mode: 'base_paid_topping', default_option_id: optCream.id, allow_remove: true, extra_unit_price: 1.0, sort_order: 1 },
            ],
        }
        const yakiMisto = {
            id: 203,
            name: 'Yakisoba Misto P',
            category: 'Yakisobas',
            price: 34.0,
            stock: 15,
            ingredients: 'Carne, frango e legumes',
            images: [],
        }
        const yakiFrango = {
            id: 204,
            name: 'Yakisoba de Frango P',
            category: 'Yakisobas',
            price: 30.0,
            stock: 15,
            ingredients: 'Frango e legumes',
            images: [],
        }
        mockServer.state.menuItems.push(comboHot, comboJoy, yakiMisto, yakiFrango)

        // Pausa Geleia de morango, Brócolis e Carne antes de carregar o cardápio
        optGeleia.is_active = false
        optBrocolis.is_active = false
        optCarne.is_active = false

        try {
            const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
            await cardapioPage.waitFor(
                () => cardapioPage.document.querySelectorAll('#combos_classic article').length >= 1,
                { timeoutMs: 2500 }
            )

            // 1) Combo Shima Hot: padrão Geleia pausado exige escolha antes de confirmar; trocar p/ Doritos -> R$ 0
            const cardHot = Array.from(cardapioPage.document.querySelectorAll('#combos_classic article')).find((el) =>
                el.textContent.includes('Combo Shima Hot')
            )
            assert.ok(cardHot)
            await cardHot.querySelector('button').click()

            const selectsSwap = cardapioPage.document.querySelectorAll('#modal_grupos_complementos select.grupo__select')
            assert.equal(selectsSwap.length, 2)
            // Tentar confirmar com Geleia pausada vazia deve mostrar erro e não adicionar ao carrinho
            await cardapioPage.document.querySelector('#confirmar_adicionais').click()
            assert.equal(cardapioPage.localStorage.getItem('shima_carrinho'), null, 'Não deve confirmar grupo com padrão pausado sem escolha')

            // Seleciona Doritos no grupo 1 (Alho-Poró -> Doritos) e __remove__ no grupo 2 (Geleia pausada -> Sem complemento)
            selectsSwap[0].value = String(optDoritos.id)
            selectsSwap[0].dispatchEvent({ type: 'change', bubbles: true })
            selectsSwap[1].value = '__remove__'
            selectsSwap[1].dispatchEvent({ type: 'change', bubbles: true })
            await cardapioPage.document.querySelector('#confirmar_adicionais').click()

            let carrinho = JSON.parse(cardapioPage.localStorage.getItem('shima_carrinho'))
            assert.equal(carrinho.length, 1)
            assert.equal(Number(carrinho[0].precoTotal), 89.9, 'Troca e remoção em swap_free devem custar R$ 0')
            assert.equal(carrinho[0].customizations.length, 2)

            // 2) Combo Shima Mix (Joy Cream Cheese): desmarca Cream Cheese (R$ 0) + adiciona cobertura Doritos (+R$ 5,00 -> 74.90)
            const cardJoy = Array.from(cardapioPage.document.querySelectorAll('#combos_individuais article')).find((el) =>
                el.textContent.includes('Combo Shima Mix')
            )
            assert.ok(cardJoy)
            await cardJoy.querySelector('button').click()

            const chkCream = cardapioPage.document.querySelector('#modal_grupos_complementos input.grupo__manter-base')
            const selTop = cardapioPage.document.querySelector('#modal_grupos_complementos select.grupo__cobertura-paga')
            assert.ok(chkCream && selTop)
            chkCream.checked = false
            chkCream.dispatchEvent({ type: 'change', bubbles: true })
            selTop.value = String(optDoritos.id)
            selTop.dispatchEvent({ type: 'change', bubbles: true })
            await cardapioPage.document.querySelector('#confirmar_adicionais').click()

            carrinho = JSON.parse(cardapioPage.localStorage.getItem('shima_carrinho'))
            assert.equal(carrinho.length, 2)
            assert.equal(Number(carrinho[1].precoTotal), 74.9, '5x Doritos em Joy Cream Cheese deve somar +R$ 5,00 (69.90 -> 74.90)')
            assert.ok(carrinho[1].customizations.some((c) => c.customization_type === 'remove'))
            assert.ok(carrinho[1].customizations.some((c) => c.customization_type === 'paid_group_topping'))

            // 3) Yakisobas: Yakisoba Misto fica indisponível (Carne pausada); Yakisoba Frango abre modal sem complementos de sushi e com aviso de Brócolis pausado
            const cardsYaki = Array.from(cardapioPage.document.querySelectorAll('#yakisoba article'))
            const cardMisto = cardsYaki.find((el) => el.textContent.includes('Yakisoba Misto P'))
            const cardFrango = cardsYaki.find((el) => el.textContent.includes('Yakisoba de Frango P'))
            assert.ok(cardMisto && cardFrango)
            assert.equal(cardMisto.querySelector('button').disabled, true, 'Yakisoba Misto deve ficar indisponível quando Carne está pausada')
            assert.equal(cardFrango.querySelector('button').disabled, false)

            await cardFrango.querySelector('button').click()
            assert.equal(cardapioPage.document.querySelector('#modal_adicionais_peca').hidden, true, 'Yakisoba puro não deve exibir complementos de sushi')
            assert.ok(
                cardapioPage.document.querySelector('#modal_yakisoba_opcoes').textContent.includes('Brócolis'),
                'Modal de Yakisoba deve avisar sobre legume pausado (Brócolis)'
            )
            await cardapioPage.document.querySelector('#confirmar_adicionais').click()
            carrinho = JSON.parse(cardapioPage.localStorage.getItem('shima_carrinho'))
            assert.equal(carrinho.length, 3)
        } finally {
            optGeleia.is_active = true
            optBrocolis.is_active = true
            optCarne.is_active = true
            mockServer.state.menuItems = mockServer.state.menuItems.filter((m) => m.id < 201 || m.id > 204)
        }
    })

    it('T-FE-24: Admin aba Complementos e Ingredientes (CRUD, Pausar/Reativar, Delete 409 -> force=true) e sync com Peças pausadas', async () => {
        const cpfAdmin = gerarCpfValido(84)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Catalog TFE24',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999240024',
            address: 'Rua Admin, 24',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        // Adiciona peça Joy Doritos para validar badge de peça pausada
        const joyDoritosUnit = { id: 901, category: 'Joy', name: 'Joy Doritos', price: 4.2 }
        mockServer.state.units.push(joyDoritosUnit)

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Catalog TFE24' }) },
        })
        await adminPage.flushAsync(160)

        try {
            // 1) Abre aba Complementos e Ingredientes e cria nova opção
            const tabComp = adminPage.document.querySelector('#tabComplementos')
            assert.ok(tabComp, 'Aba #tabComplementos deve existir no painel admin')
            await tabComp.click()
            await adminPage.flushAsync(100)

            await adminPage.setInput('#catalogOptionName', 'Cebola Crispy Teste')
            await adminPage.setInput('#catalogOptionType', 'piece_complement')
            await adminPage.setInput('#catalogOptionPrice', '1.50')
            await adminPage.submitForm('#formCatalogOption')
            await adminPage.flushAsync(120)

            const criada = mockServer.state.catalogOptions.find((o) => o.name === 'Cebola Crispy Teste')
            assert.ok(criada, 'POST /catalog-options deve criar a nova opção')
            assert.equal(criada.price, 1.5)

            // 2) Vincula a opção criada como padrão no combo 1 para testar DELETE 409 -> confirmação forçada ?force=true
            mockServer.state.menuItems[0].complement_groups = [
                { id: 701, label: '4 Hot Crispy', piece_count: 4, group_mode: 'swap_free', default_option_id: criada.id, allow_remove: true },
            ]

            // Pausa Doritos clicando no botão Pausar do card Doritos
            const cardsPeca = Array.from(adminPage.document.querySelectorAll('#listaOpcoesComplementosPeca .admin__card'))
            const cardDoritos = cardsPeca.find((c) => c.textContent.includes('Doritos'))
            assert.ok(cardDoritos)
            const btnPausarDoritos = Array.from(cardDoritos.querySelectorAll('button')).find((b) =>
                b.textContent.includes('Pausar')
            )
            assert.ok(btnPausarDoritos)
            await btnPausarDoritos.click()
            await adminPage.flushAsync(120)

            const doritosState = mockServer.state.catalogOptions.find((o) => o.name === 'Doritos')
            assert.equal(doritosState.is_active, false, 'PATCH /catalog-options/:id/toggle deve pausar Doritos')

            // Verifica que na lista de Peças do Admin (include_paused=true) Joy Doritos aparece sinalizada como pausada
            const listaUnitsTxt = adminPage.document.querySelector('#listaUnidades').textContent
            assert.ok(listaUnitsTxt.includes('Joy Doritos'), 'Admin deve enxergar Joy Doritos com include_paused=true')
            assert.ok(listaUnitsTxt.toLowerCase().includes('pausad'), 'Joy Doritos deve exibir indicação de pausada pelo complemento')

            // 3) Excluir opção vinculada a combo -> 409 abre confirmação forçada -> confirmar executa DELETE ?force=true
            const cardCriada = Array.from(adminPage.document.querySelectorAll('#listaOpcoesComplementosPeca .admin__card')).find((c) =>
                c.textContent.includes('Cebola Crispy Teste')
            )
            assert.ok(cardCriada)
            const btnExcluirCriada = Array.from(cardCriada.querySelectorAll('button')).find((b) =>
                b.textContent.includes('Excluir')
            )
            await btnExcluirCriada.click()
            await adminPage.flushAsync(100)

            const btnForce = adminPage.document.querySelector('#btnConfirmarExclusaoForcadaOption')
            assert.ok(btnForce, 'Conflito 409 deve exibir botão de confirmação forçada')
            await btnForce.click()
            await adminPage.flushAsync(120)

            assert.equal(
                mockServer.state.catalogOptions.some((o) => o.id === criada.id),
                false,
                'DELETE ?force=true deve remover a opção vinculada'
            )
        } finally {
            const doritosObj = mockServer.state.catalogOptions.find((o) => o.name === 'Doritos')
            if (doritosObj) doritosObj.is_active = true
            mockServer.state.menuItems[0].complement_groups = []
            mockServer.state.units = mockServer.state.units.filter((u) => u.id !== 901)
        }
    })

    it('T-FE-25: PDV pré-conta sem caixa aberto (F9 com modal de escolha, F6 modal, .btn-pre-conta-mesa e remoção de #btnPdvAcaoPreConta), adicionais avulsos e restauração na edição', async () => {
        mockServer.state.cashRegisters.length = 0 // Caixa FECHADO de propósito!
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0
        mockServer.state.sentPrints.length = 0

        const cpfAdmin = gerarCpfValido(85)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin PDV PreConta TFE25',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999250025',
            address: 'Rua PDV, 25',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin PDV PreConta TFE25' }) },
        })
        await pdvPage.flushAsync(160)

        // 1) Abre Mesa 06, adiciona 1x Yakisoba + 2x Molho tarê (avulso via pill Molhos e Adicionais) e clica em Imprimir (F9) com caixa FECHADO -> 2 vias (kitchen + delivery Não pago)
        await pdvPage.document.querySelector('#btnNavPdvMesas').click()
        await pdvPage.flushAsync(100)
        await pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="6"] button').click()
        await pdvPage.flushAsync(80)
        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente PreConta')
        await pdvPage.flushAsync(60)
        await pdvPage.document.querySelector('#btnPdvAbrirNovoCliente').click()
        await pdvPage.flushAsync(60)
        await pdvPage.setInput('#pdvCadNome', 'Cliente PreConta Mesa 06')
        await pdvPage.submitForm('#formPdvNovoCliente')
        await pdvPage.flushAsync(120)

        // Adiciona Yakisoba
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(40)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        // Adiciona Molho tarê via pill Molhos e Adicionais
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', '')
        const pillMolhos = Array.from(pdvPage.document.querySelectorAll('button.cat-pill')).find((b) =>
            b.textContent.includes('Molhos')
        )
        assert.ok(pillMolhos, 'PDV deve exibir categoria Molhos e Adicionais')
        await pillMolhos.click()
        await pdvPage.flushAsync(40)
        const itemTare = Array.from(pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')).find((b) =>
            b.textContent.includes('Molho tarê')
        )
        assert.ok(itemTare)
        await itemTare.click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        // Imprimir (F9) sem caixa aberto -> abre menu suspenso -> ambas salva unpaid (paid: false) e imprime both (kitchen + delivery)
        const printsAntesF9 = mockServer.state.sentPrints.length
        await pdvPage.document.querySelector('#btnPdvImprimirF9').click()
        await pdvPage.flushAsync(40)
        assert.equal(pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden, false)
        await pdvPage.document.querySelector('#btnPdvImprimirEscolhaAmbas').click()
        await pdvPage.flushAsync(140)

        const pedMesa6 = mockServer.state.orders.find((o) => String(o.table_number) === '6')
        assert.ok(pedMesa6, 'F9 deve criar pedido da Mesa 06 mesmo com caixa fechado')
        assert.equal(pedMesa6.paid, false)
        assert.equal(pedMesa6.order_addons.length, 1)
        assert.equal(pedMesa6.order_addons[0].name, 'Molho tarê')
        const printsF9 = mockServer.state.sentPrints.slice(printsAntesF9)
        assert.deepEqual(printsF9.map((p) => p.ticketType).sort(), ['delivery', 'kitchen'])

        // 2) Volta para Mesas e clica em .btn-pre-conta-mesa -> chama POST /pedidos/mesa/6/imprimir-pre-conta sem exigir caixa aberto
        await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
        await pdvPage.flushAsync(80)
        await pdvPage.document.querySelector('#btnNavPdvMesas').click()
        await pdvPage.flushAsync(100)

        const btnPreContaMesa6 = pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="6"] .btn-pre-conta-mesa')
        assert.ok(btnPreContaMesa6, 'Card ocupado da Mesa 06 deve exibir .btn-pre-conta-mesa')
        const printsAntesPreConta = mockServer.state.sentPrints.length
        await btnPreContaMesa6.click()
        await pdvPage.flushAsync(120)
        assert.equal(mockServer.state.sentPrints.length, printsAntesPreConta + 1)
        const printPre = mockServer.state.sentPrints.at(-1)
        assert.equal(printPre.isPreBill, true)
        assert.equal(printPre.payment_display_label, 'Não pago')

        // 3) Abre edição do pedido via Pedidos e confirma que #btnPdvAcaoPreConta foi removido da barra de Pedidos e Molho tarê foi restaurado na comanda
        await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
        await pdvPage.flushAsync(100)
        const rowMesa6 = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedMesa6.id}"]`)
        assert.ok(rowMesa6)
        await rowMesa6.click()
        assert.equal(
            pdvPage.document.querySelector('#btnPdvAcaoPreConta'),
            null,
            'Botão Pré-conta (c/ valores) deve ter sido removido da barra de Pedidos'
        )

        await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
        await pdvPage.flushAsync(120)
        const listaComandaTxt = pdvPage.document.querySelector('#pdvListaComanda').textContent
        assert.ok(listaComandaTxt.includes('Yakisoba'), 'Edição deve restaurar o Yakisoba')
        assert.ok(listaComandaTxt.includes('Molho tarê'), 'Edição deve restaurar order_addons (Molho tarê)')

        // 4) Dentro do modal de Pagamento (F5), botão #btnPdvPagamentoImprimirF6 imprime pré-conta mesmo com caixa fechado
        await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
        await pdvPage.flushAsync(60)
        const printsAntesF6 = mockServer.state.sentPrints.length
        await pdvPage.document.querySelector('#btnPdvPagamentoImprimirF6').click()
        await pdvPage.flushAsync(120)
        assert.equal(mockServer.state.sentPrints.length, printsAntesF6 + 1)
        assert.equal(mockServer.state.sentPrints.at(-1).ticketType, 'delivery')
    })

    it('T-FE-26: PDV permite pedido de Mesa e impressão livre F9 em Delivery sem cliente/endereço (criando Cliente Avulso) e QR Code de Mesa continua exigindo nome', async () => {
        mockServer.state.orders.length = 0
        const cpfAdmin = gerarCpfValido(93)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Mesa Sem Nome',
            password: 'SenhaAdminFe26!',
            cpf: cpfAdmin,
            phone: '27999009393',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        // 1) PDV: Mesa 08 sem selecionar cliente -> salva em aberto com sucesso criando cliente silencioso "Mesa 08"
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Mesa Sem Nome' }) },
        })
        await pdvPage.flushAsync(120)

        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.flushAsync(40)
        await pdvPage.setInput('#pdvModalidade', 'dine_in')
        await pdvPage.setInput('#pdvMesa', '8')
        assert.ok(
            String(pdvPage.document.querySelector('#pdvBuscaCliente').placeholder || '').toLowerCase().includes('opcional'),
            'Placeholder de busca de cliente no PDV deve indicar que é opcional na mesa'
        )

        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(30)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        // Salvar na mesa sem vincular cliente
        await pdvPage.document.querySelector('#btnPdvSalvarMesaAberto').click()
        await pdvPage.flushAsync(140)

        const pedMesa8 = mockServer.state.orders.find((o) => String(o.table_number) === '8')
        assert.ok(pedMesa8, 'PDV deve criar pedido de Mesa 08 mesmo sem cliente selecionado')
        assert.notEqual(pedMesa8.customer_id, adminId, 'Não deve vincular o pedido à conta do admin')
        const cliMesa8 = mockServer.state.users.find((u) => u.id === pedMesa8.customer_id)
        assert.ok(cliMesa8 && cliMesa8.name === 'Mesa 08', 'Cliente padrão criado deve se chamar "Mesa 08"')

        // 2) PDV Delivery sem cliente/endereço: Imprimir (F9) abre modal de escolha e cria pedido com "Cliente Avulso"
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.flushAsync(40)
        await pdvPage.setInput('#pdvModalidade', 'delivery')
        await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
        await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
        await pdvPage.flushAsync(30)
        await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
        await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

        const qtdAntesDelivery = mockServer.state.orders.length
        const printsAntesDelivery = mockServer.state.sentPrints.length
        await pdvPage.document.querySelector('#btnPdvImprimirF9').click()
        await pdvPage.flushAsync(40)
        assert.equal(
            pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden,
            false,
            'F9 em Delivery sem cliente deve abrir #menuPdvImprimirOpcoes'
        )
        await pdvPage.document.querySelector('#btnPdvImprimirEscolhaCozinha').click()
        await pdvPage.flushAsync(140)
        assert.equal(mockServer.state.orders.length, qtdAntesDelivery + 1)
        const pedDelivAvulso = mockServer.state.orders.at(-1)
        assert.notEqual(pedDelivAvulso.customer_id, adminId, 'Não deve vincular o pedido à conta do admin')
        const cliAvulso = mockServer.state.users.find((u) => u.id === pedDelivAvulso.customer_id)
        assert.ok(cliAvulso && cliAvulso.name === 'Cliente Avulso', 'Cliente silencioso de Delivery F9 deve se chamar "Cliente Avulso"')
        assert.equal(mockServer.state.sentPrints.length, printsAntesDelivery + 1)
        assert.equal(mockServer.state.sentPrints.at(-1).ticketType, 'kitchen')

        // 3) Fluxo público QR Code de Mesa (pagamento.html) sem nome continua bloqueando e exigindo nome
        const resTables = await fetch(`${mockServer.url}/store/tables`, {
            headers: { Authorization: `Bearer ${tokenAdmin}` },
        })
        const tablesData = await resTables.json()
        const mesa3Token = tablesData.tables.find((t) => t.table_number === 3).token
        const carrinhoMesa = JSON.stringify([{ menu_item_id: 2, nome: 'Yakisoba Clássico', preco: 38, quantidade: 1 }])
        const sessionQrRaw = JSON.stringify({ table_number: 3, table_token: mesa3Token })

        const pagamentoPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinhoMesa },
            initialSessionStorage: { shima_mesa_qr: sessionQrRaw },
        })
        await pagamentoPage.flushAsync(120)
        await pagamentoPage.setInput('#nomeClienteMesa', '')
        await pagamentoPage.document.querySelector('#btnConfirmarPedidoMesa').click()
        await pagamentoPage.flushAsync(80)
        assert.ok(
            pagamentoPage.document.querySelector('#mensagemMesaPagamento').textContent.includes('Informe seu nome'),
            'Pedido público via QR Code na mesa deve continuar exigindo nome do cliente'
        )
    })

    it('T-FE-27: Yakisoba unificado (Pequeno/Médio/Grande/Família) seleciona sabor no modal com preço dinâmico (site e PDV) e bloqueia sabor de proteína pausada', async () => {
        const origMenuSnapshot = mockServer.state.menuItems.slice()
        const origCatalogSnapshot = mockServer.state.catalogOptions.map((o) => ({ ...o }))
        try {
            mockServer.state.menuItems.length = 0
            mockServer.state.menuItems.push(
                {
                    id: 601,
                    name: 'Yakisoba Pequeno',
                    category: 'Yakisoba',
                    price: 24.0,
                    stock: 40,
                    ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial',
                    images: [],
                    complement_groups: [],
                },
                {
                    id: 602,
                    name: 'Yakisoba Médio',
                    category: 'Yakisoba',
                    price: 31.0,
                    stock: 40,
                    ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial',
                    images: [],
                    complement_groups: [],
                },
                {
                    id: 603,
                    name: 'Yakisoba Grande',
                    category: 'Yakisoba',
                    price: 41.0,
                    stock: 40,
                    ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial',
                    images: [],
                    complement_groups: [],
                },
                {
                    id: 604,
                    name: 'Yakisoba Família',
                    category: 'Yakisoba',
                    price: 65.0,
                    stock: 30,
                    ingredients: 'Macarrão, brócolis, couve-flor, repolho, cenoura e molho especial',
                    images: [],
                    complement_groups: [],
                }
            )

            // 1) Cardápio do cliente exibe os 4 tamanhos e modal atualiza preço conforme sabor
            const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
            await cardapioPage.flushAsync(140)

            const cardsYak = cardapioPage.document.querySelectorAll('#yakisoba article')
            assert.equal(cardsYak.length, 4, 'Aba Yakisoba deve exibir exatamente os 4 tamanhos')

            // Abre modal do Yakisoba Pequeno (base R$ 24,00 -> Carne R$ 26,00)
            await cardsYak[0].querySelector('button').click()
            const selSabor = cardapioPage.document.querySelector('#yakisoba_sabor_select')
            assert.ok(selSabor, 'Modal do Yakisoba Pequeno deve exibir seletor de sabor')
            assert.equal(selSabor.value, 'Frango')
            assert.ok(cardapioPage.document.querySelector('#modal_preco_dinamico').textContent.includes('24,00'))

            await cardapioPage.setInput('#yakisoba_sabor_select', 'Carne')
            assert.ok(cardapioPage.document.querySelector('#modal_preco_dinamico').textContent.includes('26,00'))

            await cardapioPage.document.querySelector('#confirmar_adicionais').click()
            const carrinhoSalvo = JSON.parse(cardapioPage.localStorage.getItem('shima_carrinho') || '[]')
            assert.equal(carrinhoSalvo.length, 1)
            assert.equal(carrinhoSalvo[0].precoTotal, 26)
            assert.ok(
                carrinhoSalvo[0].customizations.some(
                    (c) => c.customization_type === 'yakisoba_flavor' && c.value === 'Carne'
                )
            )

            // 2) Pausar Carne desabilita Carne e Misto no modal mas mantém Frango disponível
            const carneOpt = mockServer.state.catalogOptions.find(
                (o) => o.type === 'yakisoba_protein' && o.name === 'Carne'
            )
            carneOpt.is_active = false

            const cardapioPausado = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
            await cardapioPausado.flushAsync(140)
            const cardMedio = cardapioPausado.document.querySelectorAll('#yakisoba article')[1]
            assert.equal(cardMedio.querySelector('button').disabled, false, 'Card deve permanecer ativo enquanto Frango estiver disponível')
            await cardMedio.querySelector('button').click()
            const optsSabor = Array.from(cardapioPausado.document.querySelectorAll('#yakisoba_sabor_select option'))
            assert.equal(optsSabor.find((o) => o.textContent.includes('Frango')).disabled, false)
            assert.equal(optsSabor.find((o) => o.textContent.includes('Carne')).disabled, true)
            assert.equal(optsSabor.find((o) => o.textContent.includes('Misto')).disabled, true)

            // 3) PDV: reativa Carne, abre Yakisoba Médio, escolhe Misto (+R$ 4 -> R$ 35,00) e salva na Mesa 10 sem cliente
            carneOpt.is_active = true
            const cpfAdmin = gerarCpfValido(94)
            const adminId = mockServer.state.nextId++
            mockServer.state.users.push({
                id: adminId,
                name: 'Admin Yaki PDV',
                password: 'SenhaAdminFe27!',
                cpf: cpfAdmin,
                phone: '27999009494',
                role: 'admin',
            })
            const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

            const pdvPage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Yaki PDV' }) },
            })
            await pdvPage.flushAsync(120)

            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(40)
            await pdvPage.setInput('#pdvModalidade', 'dine_in')
            await pdvPage.setInput('#pdvMesa', '10')
            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba Médio')
            await pdvPage.flushAsync(30)
            await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()

            const pdvSaborSel = pdvPage.document.querySelector('#pdvYakisobaSaborSelect')
            assert.ok(pdvSaborSel, 'Modal PDV do Yakisoba Médio deve exibir seletor de sabor')
            await pdvPage.setInput('#pdvYakisobaSaborSelect', 'Misto')
            assert.ok(pdvPage.document.querySelector('#pdvItemSubtotal').textContent.includes('35,00'))
            await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
            await pdvPage.document.querySelector('#btnPdvSalvarMesaAberto').click()
            await pdvPage.flushAsync(140)

            const pedMesa10 = mockServer.state.orders.find((o) => String(o.table_number) === '10')
            assert.ok(pedMesa10, 'Pedido de Yakisoba Médio Misto na Mesa 10 deve ser salvo')
            assert.equal(Number(pedMesa10.total_amount), 35.0)
        } finally {
            mockServer.state.menuItems.length = 0
            mockServer.state.menuItems.push(...origMenuSnapshot)
            mockServer.state.catalogOptions.length = 0
            mockServer.state.catalogOptions.push(...origCatalogSnapshot)
        }
    })

    it('T-FE-28: Adição de endereço na finalização de pedidos (checkout isola admin com ?mine=true, botão S/N, auto-save ao enviar pedido; PDV com botão + Novo endereço e auto-fill CEP sem campos vazios)', async () => {
        // 1) Admin acessando pagamento.html NÃO deve receber endereços de outros clientes (usa ?mine=true)
        const cpfOutro = gerarCpfValido(95)
        const outroId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: outroId,
            name: 'Cliente Outro TFE28',
            password: 'SenhaOutro28!',
            cpf: cpfOutro,
            phone: '27999009595',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: outroId,
            name: 'Casa Outro',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua De Terceiro',
            numero_casa: '999',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: null,
        })

        const cpfAdmin = gerarCpfValido(96)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Checkout TFE28',
            password: 'SenhaAdmin28!',
            cpf: cpfAdmin,
            phone: '27999009696',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const itemRef = mockServer.state.menuItems[0]
        const carrinho = [
            {
                menu_item_id: itemRef.id,
                nome: itemRef.name,
                precoUnitario: Number(itemRef.price),
                quantidade: 1,
            },
        ]

        const pagAdmin = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Checkout TFE28' }),
                shima_carrinho: JSON.stringify(carrinho),
            },
        })
        await pagAdmin.flushAsync(120)

        const listaEndHtml = pagAdmin.document.querySelector('#lista_enderecos_pagamento').textContent
        assert.ok(
            !listaEndHtml.includes('Rua De Terceiro'),
            'Checkout não deve listar endereços de outros clientes quando admin está logado'
        )
        const modalEndAdmin = pagAdmin.document.querySelector('#modal_endereco_pagamento')
        assert.ok(modalEndAdmin, 'Checkout deve possuir o modal <dialog id="modal_endereco_pagamento">')
        assert.equal(
            modalEndAdmin.open,
            false,
            'Modal de endereço deve iniciar fechado até o cliente clicar em "+ Cadastrar novo endereço"'
        )

        // 2) Clica em "+ Cadastrar novo endereço" para abrir o modal, preenche CEP + S/N e salva pelo modal
        await pagAdmin.document.querySelector('#btn_toggle_novo_endereco').click()
        assert.equal(modalEndAdmin.open, true, 'Clique em "+ Cadastrar novo endereço" deve abrir o modal')
        await pagAdmin.setInput('#novo_end_nome', 'Minha Casa')
        await pagAdmin.setInput('#novo_end_cep', '29055200')
        await pagAdmin.flushAsync(80)
        await pagAdmin.document.querySelector('#btn_novo_end_sem_numero').click()
        assert.equal(pagAdmin.document.querySelector('#novo_end_numero').value, 'S/N')

        await pagAdmin.document.querySelector('#btn_salvar_novo_endereco').click()
        await pagAdmin.flushAsync(120)
        assert.equal(modalEndAdmin.open, false, 'Modal de endereço deve fechar após salvar')

        await pagAdmin.submitForm('#form_pagamento')
        await pagAdmin.flushAsync(180)

        const endCriadoAdmin = mockServer.state.addresses.find(
            (a) => a.customer_id === adminId && a.name === 'Minha Casa'
        )
        assert.ok(endCriadoAdmin, 'Endereço preenchido no checkout deve ser salvo automaticamente ao enviar pedido')
        assert.equal(endCriadoAdmin.numero_casa, 'S/N')

        const reqPedidoCheckout = [...mockServer.state.requests]
            .reverse()
            .find((r) => r.method === 'POST' && r.path === '/pedidos')
        assert.ok(reqPedidoCheckout, 'Pedido deve ser enviado após salvar o novo endereço automaticamente')
        assert.equal(Number(reqPedidoCheckout.body.address_id), Number(endCriadoAdmin.id))

        // 3) PDV: botão direto #btnPdvAbrirNovoEndereco e submit apenas com CEP (sem rua/bairro preenchidos) sem enviar strings vazias
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Checkout TFE28' }) },
        })
        await pdvPage.flushAsync(120)
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.flushAsync(40)

        const btnNovoEndPdv = pdvPage.document.querySelector('#btnPdvAbrirNovoEndereco')
        assert.ok(btnNovoEndPdv, 'PDV deve expor botão direto + Novo endereço')
        assert.equal(btnNovoEndPdv.disabled, true, 'Botão + Novo endereço deve começar desabilitado sem cliente')

        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente Outro TFE28')
        await pdvPage.waitFor(
            () => pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item').length >= 1,
            { timeoutMs: 2000 }
        )
        pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(120)
        assert.equal(btnNovoEndPdv.disabled, false, 'Botão + Novo endereço deve habilitar após selecionar cliente')

        await btnNovoEndPdv.click()
        const modalEnd = pdvPage.document.querySelector('#modalPdvNovoEndereco')
        assert.equal(modalEnd.open, true, 'Clique em + Novo endereço deve abrir o modal de endereço')

        // Simula operador digitando CEP sem aguardar preenchimento de rua/bairro/cidade (deixa vazios)
        pdvPage.document.querySelector('#pdvEndApelido').value = 'Escritório'
        pdvPage.document.querySelector('#pdvEndCep').value = '29055-200'
        pdvPage.document.querySelector('#pdvEndRua').value = ''
        pdvPage.document.querySelector('#pdvEndBairro').value = ''
        pdvPage.document.querySelector('#pdvEndCidade').value = ''
        pdvPage.document.querySelector('#pdvEndNumero').value = '220'
        await pdvPage.submitForm('#formPdvNovoEndereco')
        await pdvPage.flushAsync(120)

        const reqPostAddrPdv = [...mockServer.state.requests]
            .reverse()
            .find((r) => r.method === 'POST' && r.path === '/addresses' && r.body.customer_id === outroId)
        assert.ok(reqPostAddrPdv, 'PDV deve enviar POST /addresses para o cliente selecionado')
        assert.equal(reqPostAddrPdv.body.rua, undefined, 'PDV não deve enviar rua vazia para não bloquear auto-fill ViaCEP')
        assert.equal(reqPostAddrPdv.body.bairro, undefined, 'PDV não deve enviar bairro vazio para não bloquear auto-fill ViaCEP')
        assert.equal(reqPostAddrPdv.body.cidade, undefined, 'PDV não deve enviar cidade vazia para não bloquear auto-fill ViaCEP')
        assert.equal(modalEnd.open, false, 'Modal de novo endereço do PDV deve fechar após salvar com sucesso')

        const novoEndPdv = mockServer.state.addresses.find(
            (a) => a.customer_id === outroId && a.name === 'Escritório'
        )
        assert.ok(novoEndPdv, 'Novo endereço do cliente deve ser criado no PDV via auto-fill CEP')
        assert.equal(
            String(pdvPage.document.querySelector('#pdvSelectEndereco').value),
            String(novoEndPdv.id),
            'Novo endereço salvo no PDV deve ficar automaticamente selecionado no dropdown'
        )
    })

    it('T-FE-29: Botão lápis à direita do endereço no PDV, Painel de Clientes (Admin + Perfil) e Pedido do Cliente (Checkout) edita o endereço selecionado via PUT /addresses/:id', async () => {
        const cpfCli = gerarCpfValido(97)
        const cliId = mockServer.state.nextId++
        const addrId = mockServer.state.nextAddressId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente Lapis TFE29',
            password: 'SenhaLapis29!',
            cpf: cpfCli,
            phone: '27999009797',
            address: 'Rua Original, 10 - Centro, Vitória/ES - CEP 29010000',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: addrId,
            customer_id: cliId,
            name: 'Casa',
            CEP: '29010000',
            estado: 'ES',
            rua: 'Rua Original',
            numero_casa: '10',
            bairro: 'Centro',
            cidade: 'Vitória',
            referencia: 'Portão verde',
        })

        const cpfAdm = gerarCpfValido(98)
        const admId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: admId,
            name: 'Admin Lapis TFE29',
            password: 'SenhaAdmin29!',
            cpf: cpfAdm,
            phone: '27999009898',
            role: 'admin',
        })
        const tokenCli = mockServer.signJwt({ id: cliId, cpf: cpfCli, role: 'user' })
        const tokenAdm = mockServer.signJwt({ id: admId, cpf: cpfAdm, role: 'admin' })

        // 1) PDV: lápis #btnPdvEditarEndereco ao lado do select edita o endereço selecionado via PUT /addresses/:id
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdm },
            initialStorage: { shima_usuario: JSON.stringify({ id: admId, name: 'Admin Lapis TFE29' }) },
        })
        await pdvPage.flushAsync(120)
        await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
        await pdvPage.flushAsync(40)

        const btnLapisPdv = pdvPage.document.querySelector('#btnPdvEditarEndereco')
        assert.ok(btnLapisPdv, 'PDV deve ter botão lápis #btnPdvEditarEndereco à direita do select')
        assert.equal(btnLapisPdv.disabled, true, 'Lápis do PDV deve ficar desabilitado sem endereço selecionado')

        await pdvPage.setInput('#pdvBuscaCliente', 'Cliente Lapis TFE29')
        await pdvPage.waitFor(
            () => pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item').length >= 1,
            { timeoutMs: 2000 }
        )
        pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
        await pdvPage.flushAsync(120)

        assert.equal(btnLapisPdv.disabled, false, 'Lápis do PDV deve habilitar ao selecionar cliente com endereço')
        await btnLapisPdv.click()
        const modalEndPdv = pdvPage.document.querySelector('#modalPdvNovoEndereco')
        assert.equal(modalEndPdv.open, true, 'Clique no lápis do PDV deve abrir o modal de edição de endereço')
        assert.equal(pdvPage.document.querySelector('#pdvEndRua').value, 'Rua Original')
        assert.equal(pdvPage.document.querySelector('#pdvEndNumero').value, '10')

        await pdvPage.setInput('#pdvEndNumero', '25')
        await pdvPage.submitForm('#formPdvNovoEndereco')
        await pdvPage.flushAsync(120)

        assert.equal(modalEndPdv.open, false)
        assert.equal(mockServer.state.addresses.find((a) => a.id === addrId).numero_casa, '25')
        assert.ok(
            pdvPage.document.querySelector('#pdvSelectEndereco').textContent.includes('25'),
            'Select de endereços do PDV deve refletir o número editado'
        )

        // 2) Painel de Clientes (admin.html): lápis no card do cliente abre #modalEditarEndereco mesmo com aba Endereços oculta
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdm },
            initialStorage: { shima_usuario: JSON.stringify({ id: admId, name: 'Admin Lapis TFE29' }) },
        })
        await adminPage.flushAsync(140)
        const tabClientes = adminPage.document.querySelector('[data-aba="aba_clientes"]')
        if (tabClientes) await tabClientes.click()
        await adminPage.flushAsync(120)

        const cardCli = Array.from(adminPage.document.querySelectorAll('#listaClientes .admin__card')).find((c) =>
            c.textContent.includes('Cliente Lapis TFE29')
        )
        assert.ok(cardCli, 'Card do cliente deve aparecer na aba Clientes do Admin')
        const btnLapisAdminCli = cardCli.querySelector('.admin__btn__lapis')
        assert.ok(btnLapisAdminCli, 'Card do cliente deve ter botão lápis à direita do endereço')

        await btnLapisAdminCli.click()
        await adminPage.flushAsync(120)
        const modalEditEndAdmin = adminPage.document.querySelector('#modalEditarEndereco')
        assert.equal(modalEditEndAdmin.open, true, 'Clique no lápis do Painel de Clientes deve abrir #modalEditarEndereco')
        assert.equal(adminPage.document.querySelector('#editEnderecoId').value, String(addrId))
        assert.equal(adminPage.document.querySelector('#editEnderecoNumero').value, '25')

        await adminPage.setInput('#editEnderecoNumero', '30')
        await adminPage.submitForm('#formEditarEndereco')
        await adminPage.flushAsync(140)
        assert.equal(modalEditEndAdmin.open, false)
        assert.equal(mockServer.state.addresses.find((a) => a.id === addrId).numero_casa, '30')

        // 3) Pedido do Cliente (pagamento.html): lápis à direita do endereço abre edição inline e atualiza via PUT /addresses/:id
        const itemRef = mockServer.state.menuItems[0]
        const pagPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente Lapis TFE29' }),
                shima_carrinho: JSON.stringify([
                    { menu_item_id: itemRef.id, nome: itemRef.name, precoUnitario: Number(itemRef.price), quantidade: 1 },
                ]),
            },
        })
        await pagPage.flushAsync(140)

        const btnLapisCheckout = pagPage.document.querySelector('#lista_enderecos_pagamento .btn__editar__endereco')
        assert.ok(btnLapisCheckout, 'Checkout do cliente deve exibir lápis à direita do endereço')
        assert.equal(pagPage.document.querySelector('#modal_endereco_pagamento').open, false)
        await btnLapisCheckout.click()
        assert.equal(pagPage.document.querySelector('#modal_endereco_pagamento').open, true)
        assert.equal(pagPage.document.querySelector('#novo_end_numero').value, '30')

        await pagPage.setInput('#novo_end_numero', '45')
        await pagPage.setInput('#novo_end_referencia', 'Apto 402')
        await pagPage.document.querySelector('#btn_salvar_novo_endereco').click()
        await pagPage.flushAsync(140)
        assert.equal(pagPage.document.querySelector('#modal_endereco_pagamento').open, false)

        const endFinal = mockServer.state.addresses.find((a) => a.id === addrId)
        assert.equal(endFinal.numero_casa, '45')
        assert.equal(endFinal.referencia, 'Apto 402')
        assert.ok(
            pagPage.document.querySelector('#lista_enderecos_pagamento').textContent.includes('45'),
            'Lista de endereços do checkout deve refletir o endereço editado'
        )

        // 4) Perfil do Cliente (perfil.html): lápis à direita do endereço abre modal de edição preenchido
        const perfilPage = loadHtmlPage('html/perfil.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: { shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente Lapis TFE29' }) },
        })
        await perfilPage.flushAsync(140)
        const btnLapisPerfil = perfilPage.document.querySelector('#listaEnderecosPerfil .perfil__btn__lapis')
        assert.ok(btnLapisPerfil, 'Perfil do cliente deve exibir lápis à direita do endereço')
        await btnLapisPerfil.click()
        assert.equal(perfilPage.document.querySelector('#modalEnderecoPerfil').open, true)
        assert.equal(perfilPage.document.querySelector('#perfilEndNumero').value, '45')
    })

    it('T-FE-30: Dashboard filtra vendas por intervalo De/Até, separa Somente Combos vs Todos os Itens, exibe resumo diário/origens/modalidades e configura base da aba Destaques', async () => {
        const cpfAdmin = gerarCpfValido(91)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Dash TFE30',
            password: 'SenhaAdminTfe30!',
            cpf: cpfAdmin,
            phone: '27999303030',
            address: 'Rua Dash, 30',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin', name: 'Admin Dash TFE30' })

        // Garante itens distintos (2 combos + 1 bebida)
        const comboFreqId = mockServer.state.nextMenuId++
        const comboOutId = mockServer.state.nextMenuId++
        const bebidaId = mockServer.state.nextMenuId++
        mockServer.state.menuItems.push(
            { id: comboFreqId, name: 'Combo Frequente TFE30', category: 'Combos Classic', price: 82.0, stock: 50, images: [] },
            { id: comboOutId, name: 'Combo Outlier TFE30', category: 'Combos Premium', price: 95.0, stock: 50, images: [] },
            { id: bebidaId, name: 'Coca-Cola TFE30', category: 'Bebidas', price: 7.0, stock: 100, images: [] }
        )

        // 5 pedidos distintos confirmados do comboFreq entre 05/12/2026 e 12/12/2026 + bebidas
        const datas = ['2026-12-05T19:00:00.000-03:00', '2026-12-06T20:00:00.000-03:00', '2026-12-08T20:00:00.000-03:00', '2026-12-10T20:00:00.000-03:00', '2026-12-12T20:00:00.000-03:00']
        for (const dIso of datas) {
            mockServer.state.orders.push({
                id: mockServer.state.nextOrderId++,
                customer_id: adminId,
                order_items_id: comboFreqId,
                total_amount: 98.0,
                discount_amount: 5.0,
                delivery_fee: 0,
                status: 'Entregue',
                payment_method: 'Pix',
                origin: 'site',
                order_type: 'delivery',
                order_date: dIso,
                order_items: [
                    { menu_item_id: comboFreqId, quantity: 1, unit_price: 82.0, subtotal: 82.0 },
                    { menu_item_id: bebidaId, quantity: 3, unit_price: 7.0, subtotal: 21.0 },
                ],
            })
        }
        // 1 pedido isolado de 20 unidades do comboOut em 11/12/2026
        mockServer.state.orders.push({
            id: mockServer.state.nextOrderId++,
            customer_id: adminId,
            order_items_id: comboOutId,
            total_amount: 1900.0,
            discount_amount: 0,
            delivery_fee: 0,
            status: 'Confirmado',
            payment_method: 'Cartão Crédito',
            origin: 'pdv',
            order_type: 'pickup',
            order_date: '2026-12-11T19:00:00.000-03:00',
            order_items: [{ menu_item_id: comboOutId, quantity: 20, unit_price: 95.0, subtotal: 1900.0 }],
        })
        // 3 pedidos Pendentes (Pix não confirmado) que não devem pontuar nos Destaques
        mockServer.state.orders.push({
            id: mockServer.state.nextOrderId++,
            customer_id: adminId,
            order_items_id: comboOutId,
            total_amount: 475.0,
            discount_amount: 0,
            delivery_fee: 0,
            status: 'Pendente',
            payment_method: 'Pix',
            origin: 'site',
            order_type: 'delivery',
            order_date: '2026-12-12T21:00:00.000-03:00',
            order_items: [{ menu_item_id: comboOutId, quantity: 5, unit_price: 95.0, subtotal: 475.0 }],
        })

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Dash TFE30' }) },
        })
        await adminPage.flushAsync(160)

        const setDateAndChange = async (sel, val) => {
            const el = adminPage.document.querySelector(sel)
            el.value = val
            await el.dispatchEvent({ type: 'change', target: el })
        }

        // 1) Validação de intervalo invertido (De > Até) bloqueia antes de consultar
        await setDateAndChange('#filtroDataInicioDashboard', '2026-12-31')
        await setDateAndChange('#filtroDataFimDashboard', '2026-12-04')
        assert.equal(adminPage.document.querySelector('#msgErroFiltroDashboard').hidden, false)

        // 2) Intervalo válido 04/12/2026 até 31/12/2026 carrega métricas, origens, modalidades e tabela diária
        await setDateAndChange('#filtroDataInicioDashboard', '2026-12-04')
        await setDateAndChange('#filtroDataFimDashboard', '2026-12-31')
        await adminPage.waitFor(
            () => adminPage.document.querySelector('#tituloPeriodoDashboard').textContent.includes('04/12/2026 até 31/12/2026'),
            { timeoutMs: 2500 }
        )

        assert.equal(adminPage.document.querySelector('#msgErroFiltroDashboard').hidden, true)
        assert.ok(adminPage.document.querySelector('#tituloPeriodoDashboard').textContent.includes('04/12/2026 até 31/12/2026'))
        assert.ok(adminPage.document.querySelector('#dashboardOrigens').textContent.includes('Site'))
        assert.ok(adminPage.document.querySelector('#dashboardModalidades').textContent.includes('Delivery'))
        assert.equal(adminPage.document.querySelector('#secaoResumoDiarioDashboard').hidden, false)
        assert.ok(adminPage.document.querySelectorAll('#dashboardTabelaDiaria tr').length >= 5)

        // 3) Combos Mais Populares exibe Somente Combos por padrão (sem Coca-Cola!) e comboFreq lidera sobre comboOut
        const listaPop = adminPage.document.querySelector('#dashboardCombosPopulares')
        assert.equal(listaPop.textContent.includes('Coca-Cola TFE30'), false, 'Bebida não deve aparecer em Somente Combos')
        assert.ok(listaPop.textContent.includes('Combo Frequente TFE30'))
        assert.ok(
            listaPop.textContent.indexOf('Combo Frequente TFE30') < listaPop.textContent.indexOf('Combo Outlier TFE30'),
            'Combo com 5 pedidos distintos deve aparecer acima do outlier de 20 un.'
        )

        // Alternar seletor para Todos os Itens mostra a Bebida
        await adminPage.setInput('#filtroCategoriaPopularesDashboard', 'all', 'change')
        assert.ok(adminPage.document.querySelector('#dashboardCombosPopulares').textContent.includes('Coca-Cola TFE30'))

        // 4) Copiar período do Dashboard para prévia dos Destaques NÃO altera a configuração salva ainda
        assert.equal(mockServer.state.highlightsConfig.mode, '30d')
        await adminPage.document.querySelector('#btnCopiarPeriodoDashboard').click()
        await adminPage.flushAsync(120)
        assert.equal(mockServer.state.highlightsConfig.mode, '30d', 'Copiar período não pode salvar automaticamente')
        assert.equal(adminPage.document.querySelector('#cfgDestaquesModo').value, 'custom')
        assert.equal(adminPage.document.querySelector('#cfgDestaquesInicio').value, '2026-12-04')
        assert.equal(adminPage.document.querySelector('#cfgDestaquesFim').value, '2026-12-31')

        // 5) Salvar base dos Destaques com Top 6 persiste no servidor e reflete no cardapio.html
        await adminPage.setInput('#cfgDestaquesLimite', '6', 'change')
        await adminPage.document.querySelector('#btnSalvarDestaques').click()
        await adminPage.flushAsync(140)

        assert.equal(mockServer.state.highlightsConfig.mode, 'custom')
        assert.equal(mockServer.state.highlightsConfig.limit, 6)
        assert.ok(adminPage.document.querySelector('#badgeStatusDestaques').textContent.includes('Top 6'))

        const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
        await cardapioPage.waitFor(
            () => cardapioPage.document.querySelectorAll('#destaques article').length >= 1,
            { timeoutMs: 2500 }
        )
        const cardsDestaques = cardapioPage.document.querySelectorAll('#destaques article')
        assert.ok(cardsDestaques.length <= 6, `Aba Destaques deveria respeitar o limite salvo (6), obteve ${cardsDestaques.length}`)
        assert.ok(cardsDestaques[0].textContent.includes('Combo Frequente TFE30'), 'Combo Frequente TFE30 deveria liderar a aba Destaques')
    })

    it('T-FE-31: SSE em tempo real no PDV atualiza Pedidos, Mesas, Caixa e status da loja sem clicar em Atualizar, protege comanda em edição e reconecta após queda', async () => {
        mockServer.state.orders.length = 0
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.storeOpen = true

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(79)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin SSE TFE31',
            cpf: cpfAdmin,
            phone: '5527999997931',
            role: 'admin',
        })
        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente Site SSE',
            cpf: null,
            phone: '27999113131',
            role: 'user',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin SSE TFE31' }) },
        })
        try {
            // 1) Conecta automaticamente via SSE (cookie HttpOnly, sem token na URL) -> pílula "Ao vivo"
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvConexaoStatusPill')?.textContent.includes('Ao vivo'),
                { timeoutMs: 2500 }
            )
            assert.equal(pdvPage.eventSources.length >= 1, true, 'PDV deve abrir EventSource em /pedidos/stream')
            const esInicial = pdvPage.eventSources[0]
            assert.equal(esInicial.withCredentials, true, 'EventSource deve enviar cookies HttpOnly via withCredentials: true')
            assert.equal(esInicial.url.includes('token='), false, 'JWT nunca deve ir na query string da URL SSE')

            // 2) Toggle de som persiste em localStorage['shima_pdv_som']
            const btnSom = pdvPage.document.querySelector('#btnPdvAlternarSom')
            assert.ok(btnSom, 'Barra superior do PDV deve conter #btnPdvAlternarSom')
            await btnSom.click()
            assert.equal(pdvPage.localStorage.getItem('shima_pdv_som'), 'off')
            await btnSom.click()
            assert.equal(pdvPage.localStorage.getItem('shima_pdv_som'), 'on')

            // 3) Novo pedido chega pelo site -> emitSseEvent('order.created') atualiza tabela Pedidos automaticamente e mostra toast
            const novoPedSiteId = mockServer.state.nextOrderId++
            mockServer.state.orders.push({
                id: novoPedSiteId,
                customer_id: cliId,
                order_items_id: 2,
                total_amount: 38.0,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'pickup',
                status: 'Confirmado',
                origin: 'site',
                payment_method: 'Dinheiro',
                paid: true,
                order_date: new Date().toISOString(),
                order_items: [
                    {
                        id: 1,
                        menu_item_id: 2,
                        quantity: 1,
                        unit_price: 38.0,
                        subtotal: 38.0,
                        menuItem: { id: 2, name: 'Yakisoba Clássico', price: 38.0, category: 'Yakisoba' },
                    },
                ],
                unit_items: [],
            })
            mockServer.emitSseEvent('order.created', {
                orderId: novoPedSiteId,
                order_type: 'pickup',
                origin: 'site',
                customer_name: 'Cliente Site SSE',
            })
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${novoPedSiteId}"]`)),
                { timeoutMs: 2500 }
            )
            assert.equal(pdvPage.document.querySelector('#pdvSseToast').hidden, false, 'Chegada de pedido do site deve exibir #pdvSseToast')
            assert.ok(pdvPage.document.querySelector('#pdvSseToastTexto').textContent.includes(`#${novoPedSiteId}`))

            // 4) Na aba Mesas, cliente faz pedido na Mesa 03 via QR -> table.updated atualiza card automaticamente
            await pdvPage.document.querySelector('#btnNavPdvMesas').click()
            await pdvPage.flushAsync(80)
            const mesaPedId = mockServer.state.nextOrderId++
            mockServer.state.orders.push({
                id: mesaPedId,
                customer_id: cliId,
                order_items_id: 2,
                total_amount: 38.0,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'dine_in',
                table_number: '3',
                status: 'Em preparo',
                origin: 'site',
                payment_method: 'Não confirmada',
                paid: false,
                order_date: new Date().toISOString(),
                order_items: [
                    {
                        id: 1,
                        menu_item_id: 2,
                        quantity: 1,
                        unit_price: 38.0,
                        subtotal: 38.0,
                        menuItem: { id: 2, name: 'Yakisoba Clássico', price: 38.0, category: 'Yakisoba' },
                    },
                ],
                unit_items: [],
            })
            mockServer.emitSseEvent('table.updated', {
                orderId: mesaPedId,
                table_number: '3',
                action: 'opened',
            })
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="3"].is-occupied')),
                { timeoutMs: 2500 }
            )

            // 5) Mudança externa de Caixa e status da loja atualiza badges automaticamente
            const regId = mockServer.state.nextCashRegisterId++
            mockServer.state.cashRegisters.push({
                id: regId,
                opened_by_id: adminId,
                opened_by_name: 'Admin SSE TFE31',
                status: 'open',
                initial_balance: 150.0,
                opened_at: new Date().toISOString(),
            })
            mockServer.state.cashMovements.push({
                id: mockServer.state.nextCashMovementId++,
                cash_register_id: regId,
                type: 'initial',
                direction: 'in',
                amount: 150.0,
                payment_method: 'Dinheiro',
                description: 'SALDO INICIAL',
                is_reversed: false,
            })
            mockServer.state.storeOpen = false
            mockServer.emitSseEvent('cash_register.updated', { cashRegisterId: regId, action: 'open' })
            mockServer.emitSseEvent('store.status', { is_open: false })
            await pdvPage.waitFor(
                () =>
                    pdvPage.document.querySelector('#btnPdvCaixaStatusPill').textContent.includes('Caixa Aberto') &&
                    pdvPage.document.querySelector('#pdvStatusLojaBadge').textContent.includes('Fechado'),
                { timeoutMs: 2500 }
            )

            // 6) Proteção em edição: abrir Mesa 03 em #pdvViewComanda, servidor adiciona item em mesaPedId -> NÃO sobrescreve, exibe banner com botão Recarregar
            await pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="3"] .btn-novo-pedido-mesa').click()
            await pdvPage.flushAsync(100)
            assert.equal(pdvPage.document.querySelector('#pdvViewComanda').hidden, false)
            assert.equal(pdvPage.document.querySelector('#pdvBannerComandaAtualizada').hidden, true)

            const pedMesaRef = mockServer.state.orders.find((o) => o.id === mesaPedId)
            pedMesaRef.total_amount = 67.5
            pedMesaRef.order_items.push({
                id: 2,
                menu_item_id: 3,
                quantity: 1,
                unit_price: 29.5,
                subtotal: 29.5,
                menuItem: { id: 3, name: 'Temaki Salmão', price: 29.5, category: 'Temaki' },
            })
            mockServer.emitSseEvent('order.updated', {
                orderId: mesaPedId,
                order_type: 'dine_in',
                table_number: '3',
                action: 'updated',
            })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvBannerComandaAtualizada').hidden === false,
                { timeoutMs: 2500 }
            )
            // Total na tela ainda deve ser R$ 38,00 (não sobrescreveu o que o operador estava vendo!)
            assert.ok(pdvPage.document.querySelector('#pdvTotalPreview').textContent.includes('38,00'))

            // Clicar em "Recarregar comanda" busca os dados atualizados (R$ 67,50) e oculta o banner
            await pdvPage.document.querySelector('#btnPdvRecarregarComanda').click()
            await pdvPage.waitFor(
                () =>
                    pdvPage.document.querySelector('#pdvTotalPreview').textContent.includes('67,50') &&
                    pdvPage.document.querySelector('#pdvBannerComandaAtualizada').hidden === true,
                { timeoutMs: 2500 }
            )

            // 7) Queda simulada do SSE muda pílula para Reconectando... e volta para Ao vivo após reconectar
            mockServer.dropSseClients()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvConexaoStatusPill').textContent.includes('Reconectando'),
                { timeoutMs: 2500 }
            )
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvConexaoStatusPill').textContent.includes('Ao vivo'),
                { timeoutMs: 3500 }
            )

            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('T-FE-32: UX da jornada do cliente — busca no cardápio, toast de adição, confirmação em 2 cliques no carrinho, total no botão de pagamento e senha visível com indicadores', async () => {
        // 1) Cardápio: busca rápida sem duplicar Destaques, estado vazio, limpar busca e toast de adição
        const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
        await cardapioPage.waitFor(
            () => cardapioPage.document.querySelector('#loading_cardapio')?.hidden === true,
            { timeoutMs: 2500 }
        )

        const inputBusca = cardapioPage.document.querySelector('#buscaCardapio')
        const btnLimparBusca = cardapioPage.document.querySelector('#btnLimparBuscaCardapio')
        const secaoBusca = cardapioPage.document.querySelector('#resultados_busca_cardapio')
        assert.ok(inputBusca, 'Cardápio deve possuir campo #buscaCardapio')
        assert.ok(btnLimparBusca, 'Cardápio deve possuir #btnLimparBuscaCardapio')
        assert.ok(secaoBusca, 'Cardápio deve possuir #resultados_busca_cardapio')

        await cardapioPage.setInput('#buscaCardapio', 'salmão')
        await cardapioPage.waitFor(() => secaoBusca.classList.contains('ativa'), { timeoutMs: 1500 })
        const cardsBusca = secaoBusca.querySelectorAll('article')
        assert.ok(cardsBusca.length >= 1, 'Busca por "salmão" deve retornar itens correspondentes')
        const idsUnicos = new Set(Array.from(cardsBusca).map((el) => el.dataset.itemId || el.querySelector('h3')?.textContent))
        assert.equal(idsUnicos.size, cardsBusca.length, 'Resultados da busca não devem duplicar itens repetidos em Destaques')
        assert.ok(cardsBusca[0].querySelector('.card__categoria__selo'), 'Card nos resultados deve exibir selo da categoria')

        await cardapioPage.setInput('#buscaCardapio', 'inexistente_xyz_999')
        await cardapioPage.waitFor(
            () => secaoBusca.textContent.includes('Nenhum item encontrado'),
            { timeoutMs: 1500 }
        )

        await btnLimparBusca.click()
        await cardapioPage.flushAsync(60)
        assert.equal(inputBusca.value, '')
        assert.equal(secaoBusca.classList.contains('ativa'), false)

        // Adiciona bebida (Coca-Cola) e verifica toast discreto
        await cardapioPage.document.querySelector('.categorias a[href="#bebidas"]').click()
        await cardapioPage.flushAsync(40)
        const btnAddBebida = cardapioPage.document.querySelector('#bebidas article button')
        assert.ok(btnAddBebida, 'Deve existir botão Adicionar em Bebidas')
        await btnAddBebida.click()
        await cardapioPage.flushAsync(40)
        const toastCardapio = cardapioPage.document.querySelector('#toastCardapio')
        assert.ok(toastCardapio && toastCardapio.hidden === false, 'Adicionar item deve exibir #toastCardapio')
        assert.ok(cardapioPage.document.querySelector('#toastCardapioTexto').textContent.includes('Coca-Cola'))
        assert.equal(cardapioPage.document.querySelector('main')._innerHTMLWrites, 0)

        // 2) Carrinho: stepper + confirmação em 2 cliques em "Limpar carrinho"
        const carrinhoInicial = JSON.stringify([
            {
                id: 1,
                menu_item_id: 2,
                nome: 'Yakisoba Clássico',
                quantidade: 1,
                precoUnitario: 38.0,
                precoTotal: 38.0,
                adicionais: [],
                observacao: '',
            },
        ])
        const carrinhoPage = loadHtmlPage('html/carrinho.html', {
            apiUrl: mockServer.url,
            initialStorage: { shima_carrinho: carrinhoInicial },
        })
        await carrinhoPage.flushAsync(60)
        assert.ok(carrinhoPage.document.querySelector('#stepperPedido'), 'Carrinho deve exibir #stepperPedido')

        const btnLimpar = carrinhoPage.document.querySelector('#btn_limpar_carrinho')
        await btnLimpar.click()
        await carrinhoPage.flushAsync(30)
        assert.equal(JSON.parse(carrinhoPage.localStorage.getItem('shima_carrinho') || '[]').length, 1, '1º clique não deve apagar carrinho imediatamente')
        assert.ok(btnLimpar.textContent.toLowerCase().includes('confirmar'), '1º clique deve pedir confirmação inline no botão')

        await btnLimpar.click()
        await carrinhoPage.flushAsync(30)
        assert.equal(JSON.parse(carrinhoPage.localStorage.getItem('shima_carrinho') || '[]').length, 0, '2º clique deve limpar o carrinho')
        assert.equal(carrinhoPage.document.querySelector('#carrinho_vazio').hidden, false)
        assert.equal(carrinhoPage.document.querySelector('#lista_carrinho')._innerHTMLWrites, 0)

        // 3) Pagamento: stepper + total dinâmico no botão #btn_finalizar_pedido ao alternar Delivery -> Retirada
        const cliId = mockServer.state.nextId++
        const cpfCli = gerarCpfValido(32)
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente UX TFE32',
            cpf: cpfCli,
            phone: '27999323232',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: cliId,
            name: 'Casa',
            CEP: '29055200',
            estado: 'ES',
            rua: 'Rua Aleixo Netto',
            numero_casa: '100',
            bairro: 'Praia do Canto',
            cidade: 'Vitória',
            referencia: 'Portão preto',
        })
        const tokenCli = mockServer.signJwt({ id: cliId, cpf: cpfCli, role: 'user' })
        const pagPage = loadHtmlPage('html/pagamento.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente UX TFE32' }),
                shima_carrinho: carrinhoInicial,
            },
        })
        await pagPage.waitFor(
            () => pagPage.document.querySelector('#btn_finalizar_pedido')?.textContent.includes('48,00'),
            { timeoutMs: 2500 }
        )
        assert.ok(pagPage.document.querySelector('#stepperPedido'), 'Pagamento deve exibir #stepperPedido')
        assert.ok(
            pagPage.document.querySelector('#btn_finalizar_pedido').textContent.includes('48,00'),
            'Botão de finalizar deve exibir total com frete (R$ 48,00)'
        )

        const radiosTipo = Array.from(pagPage.document.querySelectorAll('input[name="tipo_pedido"]'))
        const radioPickup = radiosTipo.find((r) => r.value === 'pickup')
        assert.ok(radioPickup, 'Radio pickup deve existir em pagamento.html')
        for (const r of radiosTipo) r.checked = r === radioPickup
        await radioPickup.dispatchEvent({ type: 'change', target: radioPickup })
        await pagPage.flushAsync(40)
        assert.ok(
            pagPage.document.querySelector('#btn_finalizar_pedido').textContent.includes('38,00'),
            'Ao trocar para Retirada, botão de finalizar deve atualizar total sem frete (R$ 38,00)'
        )

        // 4) Login e Cadastro: toggle Mostrar/Ocultar senha e indicador de requisitos no cadastro
        const loginPage = loadHtmlPage('html/login.html', { apiUrl: mockServer.url })
        await loginPage.flushAsync(40)
        const btnToggleLogin = loginPage.document.querySelector('#btnToggleSenhaLogin')
        const inputSenhaLogin = loginPage.document.querySelector('#senha')
        assert.ok(btnToggleLogin, 'login.html deve possuir #btnToggleSenhaLogin')
        assert.equal(inputSenhaLogin.type, 'password')
        await btnToggleLogin.click()
        assert.equal(inputSenhaLogin.type, 'text')
        assert.equal(btnToggleLogin.getAttribute('aria-pressed'), 'true')
        await btnToggleLogin.click()
        assert.equal(inputSenhaLogin.type, 'password')
        assert.equal(btnToggleLogin.getAttribute('aria-pressed'), 'false')

        const cadPage = loadHtmlPage('html/cadastro.html', { apiUrl: mockServer.url })
        await cadPage.flushAsync(40)
        const btnToggleCad1 = cadPage.document.querySelector('#btnToggleSenhaCadastro')
        const btnToggleCad2 = cadPage.document.querySelector('#btnToggleConfirmarSenhaCadastro')
        assert.ok(btnToggleCad1 && btnToggleCad2, 'cadastro.html deve possuir toggles de senha')
        await btnToggleCad1.click()
        assert.equal(cadPage.document.querySelector('#senha').type, 'text')
        await btnToggleCad2.click()
        assert.equal(cadPage.document.querySelector('#crie__senha').type, 'text')

        await cadPage.setInput('#senha', '123')
        assert.equal(cadPage.document.querySelector('#indSenhaTamanho').classList.contains('is-ok'), false)
        await cadPage.setInput('#senha', 'SenhaForte1!')
        assert.equal(cadPage.document.querySelector('#indSenhaTamanho').classList.contains('is-ok'), true)
        assert.equal(cadPage.document.querySelector('#indSenhaIgual').classList.contains('is-ok'), false)
        await cadPage.setInput('#crie__senha', 'SenhaForte1!')
        assert.equal(cadPage.document.querySelector('#indSenhaIgual').classList.contains('is-ok'), true)
    })

    it('T-FE-33: UX operacional do PDV — pílula de impressora em tempo real via SSE, limpar busca, modal de atalhos com ?/ESC e toast SSE clicável destacando o pedido', async () => {
        mockServer.state.orders.length = 0
        mockServer.state.printerOnline = false

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(33)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin UX TFE33',
            cpf: cpfAdmin,
            phone: '5527999993333',
            role: 'admin',
        })
        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente Destaque SSE',
            cpf: null,
            phone: '27999331122',
            role: 'user',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin UX TFE33' }) },
        })
        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvConexaoStatusPill')?.textContent.includes('Ao vivo'),
                { timeoutMs: 2500 }
            )

            // 1) Pílula de impressora inicia Offline e atualiza para Online ao receber printer.status
            const printerPill = pdvPage.document.querySelector('#pdvImpressoraStatusPill')
            assert.ok(printerPill, 'PDV deve exibir #pdvImpressoraStatusPill na barra superior')
            assert.ok(printerPill.textContent.includes('Offline'))

            mockServer.state.printerOnline = true
            mockServer.emitSseEvent('printer.status', { printerOnline: true, connectedCount: 1 })
            await pdvPage.waitFor(() => printerPill.textContent.includes('Online'), { timeoutMs: 2000 })
            assert.equal(printerPill.classList.contains('is-online'), true)

            // 2) Botão limpar busca no topo
            const btnLimparBusca = pdvPage.document.querySelector('#btnLimparBuscaPdv')
            assert.ok(btnLimparBusca, 'Barra de busca do PDV deve possuir #btnLimparBuscaPdv')
            await pdvPage.setInput('#pdvPedidosBusca', 'Maria')
            assert.equal(btnLimparBusca.hidden, false)
            await btnLimparBusca.click()
            await pdvPage.flushAsync(60)
            assert.equal(pdvPage.document.querySelector('#pdvPedidosBusca').value, '')
            assert.equal(btnLimparBusca.hidden, true)

            // 3) Guia de atalhos via tecla ? e fechamento via ESC sem sair do PDV
            const modalAtalhos = pdvPage.document.querySelector('#modalPdvAtalhos')
            assert.ok(modalAtalhos, 'PDV deve possuir #modalPdvAtalhos')
            await pdvPage.document.dispatchEvent({ type: 'keydown', key: '?', target: pdvPage.document.body })
            assert.equal(modalAtalhos.open, true, 'Tecla ? deve abrir #modalPdvAtalhos')
            await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape', target: pdvPage.document.body })
            assert.equal(modalAtalhos.open, false, 'ESC deve fechar #modalPdvAtalhos')
            assert.equal(pdvPage.redirects.length, 0, 'Fechar modal de atalhos com ESC não deve sair do PDV')

            // 4) Estando em Mesas, novo pedido chega via SSE -> clicar em "Ver pedido" navega para Pedidos e destaca a linha
            await pdvPage.document.querySelector('#btnNavPdvMesas').click()
            await pdvPage.flushAsync(60)
            assert.equal(pdvPage.document.querySelector('#pdvViewMesas').hidden, false)

            const novoId = mockServer.state.nextOrderId++
            mockServer.state.orders.push({
                id: novoId,
                customer_id: cliId,
                order_items_id: 2,
                total_amount: 38.0,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'pickup',
                status: 'Confirmado',
                origin: 'site',
                payment_method: 'Pix',
                paid: true,
                order_date: new Date().toISOString(),
                order_items: [
                    {
                        id: 1,
                        menu_item_id: 2,
                        quantity: 1,
                        unit_price: 38.0,
                        subtotal: 38.0,
                        menuItem: { id: 2, name: 'Yakisoba Clássico', price: 38.0, category: 'Yakisoba' },
                    },
                ],
                unit_items: [],
            })
            mockServer.emitSseEvent('order.created', {
                orderId: novoId,
                order_type: 'pickup',
                origin: 'site',
                customer_name: 'Cliente Destaque SSE',
            })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvSseToast')?.hidden === false,
                { timeoutMs: 2500 }
            )
            const btnVerPedido = pdvPage.document.querySelector('#btnVerPedidoSseToast')
            assert.ok(btnVerPedido && btnVerPedido.hidden === false, 'Toast SSE deve exibir botão #btnVerPedidoSseToast')
            await btnVerPedido.click()
            await pdvPage.waitFor(
                () =>
                    pdvPage.document.querySelector('#pdvViewPedidos').hidden === false &&
                    Boolean(pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${novoId}"].is-highlight-sse`)),
                { timeoutMs: 2500 }
            )
            assert.equal(pdvPage.document.querySelector('#pdvSseToast').hidden, true)
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('T-FE-34: UX e UI avançadas do PDV — cluster de status, faixa de KPIs com filtro A pagar, contadores vivos, duplo clique na linha, estados vazios acionáveis e limpeza de busca na comanda', async () => {
        mockServer.state.orders.length = 0

        const cpfAdmin = gerarCpfValido(91)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin UX PDV 34',
            password: 'SenhaAdminUx34!',
            cpf: cpfAdmin,
            phone: '27999110034',
            role: 'admin',
        })
        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente KPI PDV',
            password: null,
            cpf: null,
            phone: '27998880034',
            role: 'user',
        })

        const agoraIso = new Date().toISOString()
        const orderAId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderAId,
            customer_id: cliId,
            order_items_id: 2,
            total_amount: 48.0,
            delivery_fee: 10.0,
            discount_amount: 0,
            order_type: 'delivery',
            status: 'Em preparo',
            origin: 'site',
            payment_method: 'Pix',
            paid: false,
            order_date: agoraIso,
            order_items: [
                {
                    id: 1,
                    menu_item_id: 2,
                    quantity: 1,
                    unit_price: 38.0,
                    subtotal: 38.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', price: 38.0, category: 'Yakisoba' },
                },
            ],
            unit_items: [],
        })
        const orderBId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderBId,
            customer_id: cliId,
            order_items_id: 2,
            total_amount: 76.0,
            delivery_fee: 0,
            discount_amount: 0,
            order_type: 'delivery',
            status: 'Saiu para entrega',
            origin: 'pdv',
            payment_method: 'Pix',
            paid: true,
            order_date: agoraIso,
            order_items: [
                {
                    id: 2,
                    menu_item_id: 2,
                    quantity: 2,
                    unit_price: 38.0,
                    subtotal: 76.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', price: 38.0, category: 'Yakisoba' },
                },
            ],
            unit_items: [],
        })
        const orderMesaId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderMesaId,
            customer_id: cliId,
            order_items_id: 2,
            total_amount: 38.0,
            delivery_fee: 0,
            discount_amount: 0,
            order_type: 'dine_in',
            table_number: '2',
            status: 'Em preparo',
            origin: 'pdv',
            payment_method: 'Não confirmada',
            paid: false,
            order_date: agoraIso,
            order_items: [
                {
                    id: 3,
                    menu_item_id: 2,
                    quantity: 1,
                    unit_price: 38.0,
                    subtotal: 38.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', price: 38.0, category: 'Yakisoba' },
                },
            ],
            unit_items: [],
        })

        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin UX PDV 34' }) },
        })
        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelectorAll('#pdvPedidosTabelaBody tr[data-order-id]').length === 3,
                { timeoutMs: 3000 }
            )

            // 1) Cluster de status na topbar agrupa Conexão, Impressora e Som
            const cluster = pdvPage.document.querySelector('.pdv-status-cluster')
            assert.ok(cluster, 'Topbar do PDV deve agrupar indicadores em .pdv-status-cluster')
            assert.ok(cluster.querySelector('#pdvConexaoStatusPill'), '.pdv-status-cluster deve conter #pdvConexaoStatusPill')
            assert.ok(cluster.querySelector('#pdvImpressoraStatusPill'), '.pdv-status-cluster deve conter #pdvImpressoraStatusPill')
            assert.ok(cluster.querySelector('#btnPdvAlternarSom'), '.pdv-status-cluster deve conter #btnPdvAlternarSom')

            // 2) Faixa de KPIs, contadores nas pílulas e badges vivos nas abas da Ribbon
            assert.ok(pdvPage.document.querySelector('#pdvPedidosKpiStrip'), 'PDV deve exibir #pdvPedidosKpiStrip')
            assert.equal(pdvPage.document.querySelector('#pdvKpiEmAndamento').textContent.trim(), '3')
            assert.equal(pdvPage.document.querySelector('#pdvKpiAPagar').textContent.trim(), '2')
            assert.equal(pdvPage.document.querySelector('#pdvKpiEmRota').textContent.trim(), '1')
            assert.ok(pdvPage.document.querySelector('#pdvKpiFaturamento').textContent.includes('162,00'))

            const pillsStatus = pdvPage.document.querySelectorAll('#pdvFiltrosStatus .filter-pill')
            const pillPreparo = pillsStatus.find((b) => b.getAttribute('data-status') === 'Em preparo')
            const pillRota = pillsStatus.find((b) => b.getAttribute('data-status') === 'Saiu para entrega')
            assert.ok(pillPreparo && pillPreparo.textContent.includes('2'), 'Pílula Em preparo deve exibir contador 2')
            assert.ok(pillRota && pillRota.textContent.includes('1'), 'Pílula Em Rota deve exibir contador 1')

            const badgePedidos = pdvPage.document.querySelector('#pdvNavBadgePedidos')
            const badgeMesas = pdvPage.document.querySelector('#pdvNavBadgeMesas')
            assert.ok(badgePedidos && badgePedidos.hidden === false && badgePedidos.textContent.trim() === '3')
            assert.ok(badgeMesas && badgeMesas.hidden === false && badgeMesas.textContent.trim() === '1')

            // 3) Filtro 1-clique "A pagar" e estado vazio acionável com "Limpar filtros"
            const btnFiltroNaoPagos = pdvPage.document.querySelector('#btnPdvFiltroNaoPagos')
            assert.ok(btnFiltroNaoPagos, 'KPI A pagar deve ser um botão clicável #btnPdvFiltroNaoPagos')
            await btnFiltroNaoPagos.click()
            assert.equal(btnFiltroNaoPagos.getAttribute('aria-pressed'), 'true')
            assert.equal(btnFiltroNaoPagos.classList.contains('is-active'), true)
            const linhasNaoPagas = pdvPage.document.querySelectorAll('#pdvPedidosTabelaBody tr[data-order-id]')
            assert.equal(linhasNaoPagas.length, 2, 'Filtro A pagar deve isolar apenas os 2 pedidos não pagos')

            await pdvPage.setInput('#pdvPedidosBusca', 'busca_inexistente_pdv_999')
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector('#btnPdvLimparFiltrosTabela')),
                { timeoutMs: 2500 }
            )
            const btnLimparFiltros = pdvPage.document.querySelector('#btnPdvLimparFiltrosTabela')
            assert.ok(btnLimparFiltros && btnLimparFiltros.textContent.includes('Limpar filtros'))
            await btnLimparFiltros.click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelectorAll('#pdvPedidosTabelaBody tr[data-order-id]').length === 3,
                { timeoutMs: 2500 }
            )
            assert.equal(pdvPage.document.querySelector('#pdvPedidosBusca').value, '')
            assert.equal(pdvPage.document.querySelector('#btnLimparBuscaPdv').hidden, true)
            assert.equal(btnFiltroNaoPagos.getAttribute('aria-pressed'), 'false')

            // 4) Duplo clique na linha da tabela abre diretamente a edição da comanda
            const rowA = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${orderAId}"]`)
            assert.ok(rowA)
            await rowA.dispatchEvent({ type: 'dblclick', target: rowA })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvViewComanda')?.hidden === false,
                { timeoutMs: 2000 }
            )
            assert.ok(pdvPage.document.querySelector('#pdvNumeroPedidoHeader').textContent.includes(`#${orderAId}`))

            // 5) Estado vazio acionável na Comanda + botão limpar busca de produto (#btnLimparBuscaItemPdv)
            await pdvPage.document.querySelector('#btnVoltarComandaTopo').click()
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(40)

            assert.ok(pdvPage.document.querySelector('#pdvListaComanda .pdv-empty-text'))
            const btnAbrirCatVazio = pdvPage.document.querySelector('#pdvListaComanda .btn-abrir-catalogo-vazio')
            assert.ok(btnAbrirCatVazio, 'Comanda vazia deve exibir botão acionável .btn-abrir-catalogo-vazio')
            await btnAbrirCatVazio.click()
            assert.equal(pdvPage.document.querySelector('#pdvPopoverProdutos').hidden, false)

            const btnLimparItem = pdvPage.document.querySelector('#btnLimparBuscaItemPdv')
            assert.ok(btnLimparItem, 'Busca de produto na comanda deve possuir #btnLimparBuscaItemPdv')
            assert.equal(btnLimparItem.hidden, true)
            await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
            assert.equal(btnLimparItem.hidden, false)
            await btnLimparItem.click()
            assert.equal(pdvPage.document.querySelector('#pdvBuscaItem').value, '')
            assert.equal(btnLimparItem.hidden, true)

            // 6) Aba Mesas preserva badge vivo de mesas ocupadas e zero innerHTML
            await pdvPage.document.querySelector('#btnVoltarComandaTopo').click()
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelector('#btnNavPdvMesas').click()
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector('#pdvMesasGrid [data-mesa="2"]')),
                { timeoutMs: 2500 }
            )
            assert.equal(pdvPage.document.querySelector('#pdvNavBadgeMesas').textContent.trim(), '1')
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('T-FE-35: correções anti-AI Slop — estados vazios acionáveis no cardápio e perfil, gavetas e seleção por nome no admin e telemetria real de status/impressão na comanda do PDV', async () => {
        // 1) Cardápio: estado vazio de busca oferece botão inline Limpar busca (#btnLimparBuscaVaziaCardapio)
        const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
        await cardapioPage.waitFor(
            () => cardapioPage.document.querySelector('#loading_cardapio')?.hidden === true,
            { timeoutMs: 2500 }
        )
        await cardapioPage.setInput('#buscaCardapio', 'prato_inexistente_slop_999')
        await cardapioPage.waitFor(
            () => Boolean(cardapioPage.document.querySelector('#btnLimparBuscaVaziaCardapio')),
            { timeoutMs: 2000 }
        )
        const btnLimparVazio = cardapioPage.document.querySelector('#btnLimparBuscaVaziaCardapio')
        assert.ok(btnLimparVazio && btnLimparVazio.textContent.includes('Limpar busca'))
        await btnLimparVazio.click()
        await cardapioPage.flushAsync(40)
        assert.equal(cardapioPage.document.querySelector('#buscaCardapio').value, '')
        assert.equal(cardapioPage.document.querySelector('#resultados_busca_cardapio').classList.contains('ativa'), false)

        // 2) Perfil sem pedidos/favoritos: estados vazios oferecem CTA "Ver cardápio"
        const cpfCli = gerarCpfValido(93)
        const cliNovoId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliNovoId,
            name: 'Cliente Vazio Slop',
            password: 'SenhaClienteSlop1!',
            cpf: cpfCli,
            phone: '27998110093',
            role: 'user',
            addresses: [],
        })
        const tokenCli = mockServer.signJwt({ id: cliNovoId, cpf: cpfCli, role: 'user' })
        const perfilPage = loadHtmlPage('html/perfil.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenCli },
            initialStorage: { shima_usuario: JSON.stringify({ id: cliNovoId, name: 'Cliente Vazio Slop' }) },
        })
        await perfilPage.waitFor(
            () => perfilPage.document.querySelector('#perfilConteudo')?.hidden === false,
            { timeoutMs: 2500 }
        )
        const ctaPedidosVazio = perfilPage.document.querySelector('#listaPedidosPerfil a[href="cardapio.html"]')
        const ctaFavVazio = perfilPage.document.querySelector('#listaFavoritosPerfil a[href="cardapio.html"]')
        assert.ok(ctaPedidosVazio && ctaPedidosVazio.textContent.includes('Ver cardápio'))
        assert.ok(ctaFavVazio && ctaFavVazio.textContent.includes('Ver cardápio'))

        // 3) Admin: gavetas fechadas por padrão e seletores por nome sincronizando campos de ID
        const cpfAdmin = gerarCpfValido(94)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Anti Slop 35',
            password: 'SenhaAdminSlop35!',
            cpf: cpfAdmin,
            phone: '27999110094',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Anti Slop 35' }) },
        })
        await adminPage.waitFor(
            () => adminPage.document.querySelector('#adminConteudo')?.hidden === false,
            { timeoutMs: 2500 }
        )

        for (const gavetaId of [
            '#gavetaFormMenuItem',
            '#gavetaFormMenuImage',
            '#gavetaFormUnidade',
            '#gavetaFormCliente',
            '#gavetaFormEndereco',
        ]) {
            const gaveta = adminPage.document.querySelector(gavetaId)
            assert.ok(gaveta, `Admin deve possuir gaveta ${gavetaId}`)
            assert.ok(!gaveta.open && !gaveta.hasAttribute('open'), `${gavetaId} deve iniciar fechada por padrão`)
        }

        const primeiroPratoId = mockServer.state.menuItems[0].id
        await adminPage.waitFor(
            () => adminPage.document.querySelectorAll('#selectPratoImagemAdmin option').length > 1,
            { timeoutMs: 2500 }
        )
        await adminPage.setInput('#selectPratoImagemAdmin', String(primeiroPratoId), 'change')
        assert.equal(adminPage.document.querySelector('#menuImageItemId').value, String(primeiroPratoId))

        await adminPage.waitFor(
            () => adminPage.document.querySelectorAll('#selectClienteEnderecoAdmin option').length > 1,
            { timeoutMs: 2500 }
        )
        await adminPage.setInput('#selectClienteEnderecoAdmin', String(cliNovoId), 'change')
        assert.equal(adminPage.document.querySelector('#enderecoCustomerId').value, String(cliNovoId))

        await adminPage.setInput('#selectClienteModalPedidoAdmin', String(cliNovoId), 'change')
        assert.equal(adminPage.document.querySelector('#pedidoCustomerId').value, String(cliNovoId))

        // 4) PDV: status real no cabeçalho da comanda (#pdvStatusPedidoHeader) e ausência de ícone falso de impressão
        mockServer.state.orders.length = 0
        const orderEntregueId = mockServer.state.nextOrderId++
        mockServer.state.orders.push({
            id: orderEntregueId,
            customer_id: cliNovoId,
            order_items_id: 2,
            total_amount: 38.0,
            delivery_fee: 0,
            discount_amount: 0,
            order_type: 'delivery',
            status: 'Entregue',
            origin: 'pdv',
            payment_method: 'Pix',
            paid: true,
            printed_at: null,
            order_date: new Date().toISOString(),
            order_items: [
                {
                    id: 1,
                    menu_item_id: 2,
                    quantity: 1,
                    unit_price: 38.0,
                    subtotal: 38.0,
                    menuItem: { id: 2, name: 'Yakisoba Clássico', price: 38.0, category: 'Yakisoba' },
                },
            ],
            unit_items: [],
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Anti Slop 35' }) },
        })
        try {
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${orderEntregueId}"]`)),
                { timeoutMs: 3000 }
            )
            const rowEntregue = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${orderEntregueId}"]`)
            await rowEntregue.dispatchEvent({ type: 'dblclick', target: rowEntregue })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvViewComanda')?.hidden === false,
                { timeoutMs: 2500 }
            )

            const statusBadge = pdvPage.document.querySelector('#pdvStatusPedidoHeader')
            assert.ok(statusBadge, 'Comanda do PDV deve exibir #pdvStatusPedidoHeader dinâmico')
            assert.equal(statusBadge.textContent.trim(), 'Entregue')

            const listaComandaTexto = pdvPage.document.querySelector('#pdvListaComanda').textContent
            assert.equal(listaComandaTexto.includes('🖨'), false, 'Comanda não deve exibir emoji fixo de impressora')
            assert.equal(listaComandaTexto.includes('Impresso'), false, 'Pedido com printed_at null não deve marcar item como Impresso')

            await pdvPage.document.querySelector('#btnVoltarComandaTopo').click()
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(40)
            assert.equal(pdvPage.document.querySelector('#pdvStatusPedidoHeader').textContent.trim(), 'Novo')
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('T-FE-36: KDS (Monitor da Cozinha + Resumo da Bancada + Tela Cheia) e Paleta Ctrl+K (Modo 86 + Status da Loja + Salto para Mesa)', async () => {
        const cpfAdmin = gerarCpfValido(76)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin PDV Pro 36',
            password: 'SenhaAdmin36!',
            cpf: cpfAdmin,
            phone: '27999007636',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Marina KDS',
            password: null,
            cpf: null,
            phone: '27999001136',
            role: 'user',
        })

        const itemCombo = mockServer.state.menuItems[0]
        const itemYaki = mockServer.state.menuItems[1] || mockServer.state.menuItems[0]
        itemCombo.stock = 12
        itemYaki.stock = 10
        mockServer.state.storeOpen = true
        mockServer.state.orders.length = 0

        const agoraIso = new Date().toISOString()
        const ordPendId = mockServer.state.nextOrderId++
        const ordPrepDelId = mockServer.state.nextOrderId++
        const ordPrepMesaId = mockServer.state.nextOrderId++
        const ordRotaId = mockServer.state.nextOrderId++

        mockServer.state.orders.push(
            {
                id: ordPendId,
                customer_id: cliId,
                order_items_id: itemCombo.id,
                total_amount: Number(itemCombo.price || 50) * 2,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'delivery',
                status: 'Pendente',
                origin: 'site',
                payment_method: 'Pix',
                paid: false,
                notes: 'Sem cebolinha',
                order_date: agoraIso,
                order_items: [
                    {
                        id: 1,
                        menu_item_id: itemCombo.id,
                        quantity: 2,
                        unit_price: Number(itemCombo.price || 50),
                        subtotal: Number(itemCombo.price || 50) * 2,
                        notes: 'Molhos separados',
                        menuItem: { id: itemCombo.id, name: itemCombo.name, price: itemCombo.price, category: itemCombo.category },
                    },
                ],
                unit_items: [],
            },
            {
                id: ordPrepDelId,
                customer_id: cliId,
                order_items_id: itemCombo.id,
                total_amount: Number(itemCombo.price || 50),
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'delivery',
                status: 'Em preparo',
                origin: 'pdv',
                payment_method: 'Dinheiro',
                paid: true,
                notes: '',
                order_date: agoraIso,
                order_items: [
                    {
                        id: 2,
                        menu_item_id: itemCombo.id,
                        quantity: 1,
                        unit_price: Number(itemCombo.price || 50),
                        subtotal: Number(itemCombo.price || 50),
                        menuItem: { id: itemCombo.id, name: itemCombo.name, price: itemCombo.price, category: itemCombo.category },
                    },
                ],
                unit_items: [],
            },
            {
                id: ordPrepMesaId,
                customer_id: cliId,
                order_items_id: itemYaki.id,
                total_amount: Number(itemYaki.price || 35),
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'dine_in',
                table_number: '3',
                status: 'Em preparo',
                origin: 'table_qr',
                payment_method: 'Não confirmada',
                paid: false,
                notes: '',
                order_date: agoraIso,
                order_items: [
                    {
                        id: 3,
                        menu_item_id: itemYaki.id,
                        quantity: 1,
                        unit_price: Number(itemYaki.price || 35),
                        subtotal: Number(itemYaki.price || 35),
                        menuItem: { id: itemYaki.id, name: itemYaki.name, price: itemYaki.price, category: itemYaki.category },
                    },
                ],
                unit_items: [],
            },
            {
                id: ordRotaId,
                customer_id: cliId,
                order_items_id: itemYaki.id,
                total_amount: Number(itemYaki.price || 35),
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'delivery',
                status: 'Saiu para entrega',
                origin: 'site',
                payment_method: 'Pix',
                paid: true,
                notes: '',
                order_date: agoraIso,
                order_items: [
                    {
                        id: 4,
                        menu_item_id: itemYaki.id,
                        quantity: 1,
                        unit_price: Number(itemYaki.price || 35),
                        subtotal: Number(itemYaki.price || 35),
                        menuItem: { id: itemYaki.id, name: itemYaki.name, price: itemYaki.price, category: itemYaki.category },
                    },
                ],
                unit_items: [],
            }
        )

        const rascunhoLocal = [
            {
                draft_id: 'draft_kds_ignorado_1',
                draft_seq: 1,
                created_at: agoraIso,
                updated_at: agoraIso,
                order_type: 'delivery',
                items: [{ tipo: 'menu', id: itemCombo.id, name: itemCombo.name, price: Number(itemCombo.price || 50), quantity: 1 }],
            },
        ]

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: {
                shima_usuario: JSON.stringify({ id: adminId, name: 'Admin PDV Pro 36' }),
                shima_pdv_rascunhos: JSON.stringify(rascunhoLocal),
            },
        })
        try {
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${ordPendId}"]`)),
                { timeoutMs: 3000 }
            )

            // 1) Abrir KDS no Ribbon
            const btnNavKds = pdvPage.document.querySelector('#btnNavPdvKds')
            assert.ok(btnNavKds, 'Ribbon do PDV deve possuir aba Cozinha / KDS (#btnNavPdvKds)')
            await btnNavKds.click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvViewKds')?.hidden === false,
                { timeoutMs: 2500 }
            )

            // Rascunho local NÃO aparece no KDS
            const kdsTexto = pdvPage.document.querySelector('#pdvViewKds').textContent
            assert.equal(kdsTexto.includes('Rascunho #1'), false, 'Rascunhos locais não devem aparecer no KDS')

            // Colunas corretas
            assert.ok(pdvPage.document.querySelector(`#pdvKdsColNovos [data-order-id="${ordPendId}"]`), 'Pedido pendente deve aparecer em Novos')
            assert.ok(pdvPage.document.querySelector(`#pdvKdsColPreparo [data-order-id="${ordPrepDelId}"]`), 'Delivery em preparo deve aparecer em Em Preparo')
            assert.ok(pdvPage.document.querySelector(`#pdvKdsColPreparo [data-order-id="${ordPrepMesaId}"]`), 'Mesa em preparo deve aparecer em Em Preparo')
            assert.ok(pdvPage.document.querySelector(`#pdvKdsColRota [data-order-id="${ordRotaId}"]`), 'Pedido em rota deve aparecer em Em Rota')

            // Resumo da Bancada soma Coluna 1 + Coluna 2 (2 + 1 = 3x itemCombo; 1x itemYaki)
            const bancadaTexto = pdvPage.document.querySelector('#pdvKdsBancadaLista').textContent
            assert.ok(bancadaTexto.includes(`3× ${itemCombo.name}`), `Bancada deve somar 3x ${itemCombo.name}, veio: ${bancadaTexto}`)
            assert.ok(bancadaTexto.includes(`1× ${itemYaki.name}`), `Bancada deve listar 1x ${itemYaki.name}`)

            // Clicar no chip da bancada destaca tickets contendo o item
            const primeiroChip = pdvPage.document.querySelector('#pdvKdsBancadaLista .kds-bancada-chip')
            assert.ok(primeiroChip)
            await primeiroChip.click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#btnPdvKdsLimparFiltroBancada').hidden, false)
            await pdvPage.document.querySelector('#btnPdvKdsLimparFiltroBancada').click()
            await pdvPage.flushAsync(30)

            // Ações de 1 clique no KDS: Iniciar Preparo
            await pdvPage.document.querySelector(`#pdvKdsColNovos [data-order-id="${ordPendId}"] .btn-kds-avancar`).click()
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector(`#pdvKdsColPreparo [data-order-id="${ordPendId}"]`)),
                { timeoutMs: 2500 }
            )

            // Despachar delivery
            await pdvPage.document.querySelector(`#pdvKdsColPreparo [data-order-id="${ordPrepDelId}"] .btn-kds-avancar`).click()
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector(`#pdvKdsColRota [data-order-id="${ordPrepDelId}"]`)),
                { timeoutMs: 2500 }
            )

            // Pronto / Entregar mesa mantém paid: false!
            await pdvPage.document.querySelector(`#pdvKdsColPreparo [data-order-id="${ordPrepMesaId}"] .btn-kds-avancar`).click()
            await pdvPage.waitFor(
                () => !pdvPage.document.querySelector(`#pdvKdsColPreparo [data-order-id="${ordPrepMesaId}"]`),
                { timeoutMs: 2500 }
            )
            const mesaServer = mockServer.state.orders.find((o) => o.id === ordPrepMesaId)
            assert.equal(mesaServer.status, 'Entregue')
            assert.equal(mesaServer.paid, false, 'Pronto / Entregar na mesa no KDS não deve marcar paid: true')

            // Confirmar entrega em Em Rota
            await pdvPage.document.querySelector(`#pdvKdsColRota [data-order-id="${ordRotaId}"] .btn-kds-avancar`).click()
            await pdvPage.waitFor(
                () => !pdvPage.document.querySelector(`#pdvKdsColRota [data-order-id="${ordRotaId}"]`),
                { timeoutMs: 2500 }
            )

            // Tela Cheia Cozinha + ESC restaura topbar antes de sair do KDS
            await pdvPage.document.querySelector('#btnPdvKdsTelaCheia').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvApp').classList.contains('is-kds-fullscreen'), true)
            assert.equal(pdvPage.document.querySelector('#pdvTopbar').hidden, true)
            await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape', target: pdvPage.document.body })
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvApp').classList.contains('is-kds-fullscreen'), false)
            assert.equal(pdvPage.document.querySelector('#pdvTopbar').hidden, false)

            // 2) Paleta Ctrl+K: Modo 86 (esgotar / repor) + Fechar Loja em 2 passos + salto para mesa
            await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'k', ctrlKey: true, target: pdvPage.document.body })
            await pdvPage.flushAsync(40)
            assert.equal(pdvPage.document.querySelector('#modalPdvComandos').open, true, 'Ctrl+K deve abrir #modalPdvComandos')

            // Filtrar prato e esgotar (86)
            await pdvPage.setInput('#pdvComandosBusca', itemCombo.name)
            await pdvPage.flushAsync(40)
            const btn86 = pdvPage.document.querySelector(`#pdvComandosLista .btn-cmd-86[data-menu-id="${itemCombo.id}"]`)
            assert.ok(btn86, 'Paleta deve exibir botão de estoque 86 para o prato buscado')
            await btn86.click()
            await pdvPage.waitFor(() => Number(itemCombo.stock) === 0, { timeoutMs: 2500 })

            // Repor (10)
            const btnRepor = pdvPage.document.querySelector(`#pdvComandosLista .btn-cmd-86[data-menu-id="${itemCombo.id}"]`)
            assert.ok(btnRepor && btnRepor.textContent.includes('Repor'))
            await btnRepor.click()
            await pdvPage.waitFor(() => Number(itemCombo.stock) === 10, { timeoutMs: 2500 })

            // Fechar Loja em 2 passos inline (sem window.confirm)
            await pdvPage.setInput('#pdvComandosBusca', 'loja')
            await pdvPage.flushAsync(40)
            const btnToggleLoja = pdvPage.document.querySelector('#pdvComandosLista .btn-cmd-loja')
            assert.ok(btnToggleLoja)
            await btnToggleLoja.click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvComandosLojaConfirm').hidden, false, 'Alterar status da loja deve exigir confirmação inline em 2 passos')
            assert.equal(mockServer.state.storeOpen, true, '1º clique ainda não deve fechar a loja')
            await pdvPage.document.querySelector('#btnPdvComandosLojaConfirmar').click()
            await pdvPage.waitFor(() => mockServer.state.storeOpen === false, { timeoutMs: 2500 })
            mockServer.state.storeOpen = true
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('T-FE-37: Memória do Cliente (Repetir último pedido), Dividir Conta por Itens, Transferir/Juntar Mesas e Fechamento de Caixa com Conferência', async () => {
        const cpfAdmin = gerarCpfValido(77)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin PDV Pro 37',
            password: 'SenhaAdmin37!',
            cpf: cpfAdmin,
            phone: '27999007737',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const cliRecId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliRecId,
            name: 'Carlos Recorrente',
            password: null,
            cpf: null,
            phone: '27999004437',
            role: 'user',
        })

        const itemDisp = mockServer.state.menuItems[0]
        const itemEsg = mockServer.state.menuItems[1] || mockServer.state.menuItems[0]
        itemDisp.price = 50
        itemDisp.stock = 15
        itemEsg.price = 30
        itemEsg.stock = 0

        mockServer.state.orders.length = 0
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.tableCount = 10

        const regId = mockServer.state.nextCashRegisterId++
        mockServer.state.cashRegisters.push({
            id: regId,
            status: 'open',
            initial_balance: 100,
            opened_by_name: 'Admin PDV Pro 37',
            opened_at: new Date().toISOString(),
            notes: 'Abertura teste 37',
        })
        mockServer.state.cashMovements.push(
            {
                id: mockServer.state.nextCashMovementId++,
                cash_register_id: regId,
                order_id: null,
                type: 'initial',
                direction: 'in',
                amount: 100,
                payment_method: 'Dinheiro',
                description: 'SALDO INICIAL',
                is_reversed: false,
                createdAt: new Date().toISOString(),
            },
            {
                id: mockServer.state.nextCashMovementId++,
                cash_register_id: regId,
                order_id: null,
                type: 'supply',
                direction: 'in',
                amount: 50,
                payment_method: 'Dinheiro',
                description: 'Reforço troco',
                is_reversed: false,
                createdAt: new Date().toISOString(),
            }
        )

        const agoraIso = new Date().toISOString()
        // Pedido anterior do Carlos Recorrente (1 disponível + 1 esgotado)
        const ordHistId = mockServer.state.nextOrderId++
        const ordMesa1Id = mockServer.state.nextOrderId++
        const ordMesa3Id = mockServer.state.nextOrderId++

        mockServer.state.orders.push(
            {
                id: ordHistId,
                customer_id: cliRecId,
                order_items_id: itemDisp.id,
                total_amount: 130,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'pickup',
                status: 'Entregue',
                origin: 'pdv',
                payment_method: 'Pix',
                paid: true,
                order_date: agoraIso,
                order_items: [
                    {
                        id: 11,
                        menu_item_id: itemDisp.id,
                        quantity: 2,
                        unit_price: 50,
                        subtotal: 100,
                        notes: 'Sem gengibre',
                        menuItem: { id: itemDisp.id, name: itemDisp.name, price: 50, category: itemDisp.category },
                    },
                    {
                        id: 12,
                        menu_item_id: itemEsg.id,
                        quantity: 1,
                        unit_price: 30,
                        subtotal: 30,
                        notes: '',
                        menuItem: { id: itemEsg.id, name: itemEsg.name, price: 30, category: itemEsg.category },
                    },
                ],
                unit_items: [],
            },
            {
                id: ordMesa1Id,
                customer_id: adminId,
                order_items_id: itemDisp.id,
                total_amount: 50,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'dine_in',
                table_number: '1',
                status: 'Em preparo',
                origin: 'pdv',
                payment_method: 'Não confirmada',
                paid: false,
                order_date: agoraIso,
                order_items: [
                    {
                        id: 13,
                        menu_item_id: itemDisp.id,
                        quantity: 1,
                        unit_price: 50,
                        subtotal: 50,
                        menuItem: { id: itemDisp.id, name: itemDisp.name, price: 50, category: itemDisp.category },
                    },
                ],
                unit_items: [],
            },
            {
                id: ordMesa3Id,
                customer_id: adminId,
                order_items_id: itemDisp.id,
                total_amount: 50,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'dine_in',
                table_number: '3',
                status: 'Em preparo',
                origin: 'pdv',
                payment_method: 'Não confirmada',
                paid: false,
                order_date: agoraIso,
                order_items: [
                    {
                        id: 14,
                        menu_item_id: itemDisp.id,
                        quantity: 1,
                        unit_price: 50,
                        subtotal: 50,
                        menuItem: { id: itemDisp.id, name: itemDisp.name, price: 50, category: itemDisp.category },
                    },
                ],
                unit_items: [],
            }
        )

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin PDV Pro 37' }) },
        })
        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#btnPdvCaixaStatusPill')?.textContent.includes('Caixa Aberto'),
                { timeoutMs: 3000 }
            )

            // 1) Memória do Cliente: abrir comanda, buscar Carlos Recorrente e clicar em Repetir último pedido
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(40)
            await pdvPage.setInput('#pdvModalidade', 'pickup', 'change')
            await pdvPage.setInput('#pdvBuscaCliente', 'Carlos Recorrente')
            await pdvPage.waitFor(
                () => pdvPage.document.querySelectorAll('#pdvResultadosCliente button').length > 0,
                { timeoutMs: 2500 }
            )
            await pdvPage.document.querySelector('#pdvResultadosCliente button').click()

            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvClienteMemoriaBox')?.hidden === false,
                { timeoutMs: 2500 }
            )
            assert.ok(pdvPage.document.querySelector('#pdvClienteMemoriaResumo').textContent.includes('pedido'))

            await pdvPage.document.querySelector('#btnPdvRepetirUltimoPedido').click()
            await pdvPage.flushAsync(40)
            // Deve ter carregado apenas o itemDisp (qtd 2 = R$ 100) e avisado sobre itemEsg pulado
            assert.ok(pdvPage.document.querySelector('#pdvListaComanda').textContent.includes(itemDisp.name))
            assert.ok(pdvPage.document.querySelector('#mensagemPdv').textContent.includes(itemEsg.name))

            // Clicar novamente com comanda preenchida mostra confirmação inline Substituir / Somar
            await pdvPage.document.querySelector('#btnPdvRepetirUltimoPedido').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvRepetirConfirmacao').hidden, false)
            await pdvPage.document.querySelector('#btnPdvRepetirSubstituir').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvRepetirConfirmacao').hidden, true)

            // 2) Dividir Conta por Itens ("Quem comeu o quê") com desconto proporcional (10% sobre R$ 100 = R$ 90 -> 1 de 2 unidades = R$ 45,00)
            await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
            await pdvPage.flushAsync(40)
            await pdvPage.setInput('#pdvDescontoTipo', 'percent', 'change')
            await pdvPage.setInput('#pdvDescontoValor', '10')
            await pdvPage.document.querySelector('#btnPdvAplicarDesconto').click()
            await pdvPage.flushAsync(30)

            await pdvPage.document.querySelector('#btnPdvSelecionarDividir').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvDividirItensBarra').hidden, false)

            const checkItem = pdvPage.document.querySelector('#pdvPagamentoResumoItens .split-item-check')
            assert.ok(checkItem, 'Modo divisão por itens deve renderizar checkboxes de itens')
            checkItem.checked = true
            await checkItem.dispatchEvent({ type: 'change', target: checkItem })
            await pdvPage.flushAsync(30)
            // Por padrão seleciona 1 unidade (ou decrementa para 1 se vier total)
            const btnMenosSplit = pdvPage.document.querySelector('#pdvPagamentoResumoItens .btn-split-qty-menos')
            if (btnMenosSplit && !btnMenosSplit.disabled) {
                await btnMenosSplit.click()
                await pdvPage.flushAsync(20)
            }
            assert.ok(
                pdvPage.document.querySelector('#pdvDividirItensResumo').textContent.includes('45,00'),
                `Parcela de 1 de 2 itens com 10% desconto deve dar R$ 45,00, veio: ${pdvPage.document.querySelector('#pdvDividirItensResumo').textContent}`
            )
            await pdvPage.document.querySelector('#btnPdvDividirLancar').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvSubmodalPagamento').hidden, false)
            assert.equal(pdvPage.document.querySelector('#pdvSubmodalValor').value, '45,00')
            await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
            await pdvPage.flushAsync(30)
            assert.ok(pdvPage.document.querySelector('#pdvPagamentoFalta').textContent.includes('45,00'))
            assert.ok(pdvPage.document.querySelector('#pdvPagamentoResumoItens').textContent.includes('Alocado'))

            // Fecha modal pagamento e volta aos pedidos
            await pdvPage.document.querySelector('#btnPdvPagamentoVoltar').click()
            await pdvPage.flushAsync(30)
            await pdvPage.document.querySelector('#btnVoltarComandaTopo').click()
            await pdvPage.flushAsync(40)

            // 3) Transferir e Juntar Mesas no Mapa de Mesas
            await pdvPage.document.querySelector('#btnNavPdvMesas').click()
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector('.mesa-card[data-mesa="1"] .btn-transferir-mesa')),
                { timeoutMs: 2500 }
            )
            await pdvPage.document.querySelector('.mesa-card[data-mesa="1"] .btn-transferir-mesa').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#modalPdvTransferirMesa').open, true)
            // Destino livre Mesa 2
            await pdvPage.setInput('#pdvTransferirMesaDestino', '2', 'change')
            assert.equal(pdvPage.document.querySelector('#pdvTransferirMesaAlertaJuncao').hidden, true)
            await pdvPage.document.querySelector('#btnPdvTransferirMesaConfirmar').click()
            await pdvPage.waitFor(
                () => Boolean(pdvPage.document.querySelector('.mesa-card[data-mesa="2"] .btn-transferir-mesa')),
                { timeoutMs: 2500 }
            )
            assert.equal(String(mockServer.state.orders.find((o) => o.id === ordMesa1Id).table_number), '2')

            // Agora juntar Mesa 2 na Mesa 3 ocupada
            await pdvPage.document.querySelector('.mesa-card[data-mesa="2"] .btn-transferir-mesa').click()
            await pdvPage.flushAsync(30)
            await pdvPage.setInput('#pdvTransferirMesaDestino', '3', 'change')
            assert.equal(pdvPage.document.querySelector('#pdvTransferirMesaAlertaJuncao').hidden, false, 'Mesa destino ocupada deve exibir alerta de junção')
            assert.ok(pdvPage.document.querySelector('#btnPdvTransferirMesaConfirmar').textContent.includes('Junção'))
            await pdvPage.document.querySelector('#btnPdvTransferirMesaConfirmar').click()
            await pdvPage.waitFor(
                () => String(mockServer.state.orders.find((o) => o.id === ordMesa1Id).table_number) === '3',
                { timeoutMs: 2500 }
            )

            // 4) Fechamento de Caixa com Conferência de Gaveta (esperado R$ 150,00 vs contado R$ 145,00 -> Falta -R$ 5,00)
            await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#btnPdvFecharCaixaF3')?.hidden === false,
                { timeoutMs: 2500 }
            )
            await pdvPage.document.querySelector('#btnPdvFecharCaixaF3').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#modalPdvFecharCaixa').open, true, 'Fechar Caixa deve abrir modal de conferência de gaveta')

            await pdvPage.setInput('#modalPdvFecharCaixa input[data-cedula="100"]', '1')
            await pdvPage.setInput('#modalPdvFecharCaixa input[data-cedula="20"]', '2')
            await pdvPage.setInput('#modalPdvFecharCaixa input[data-cedula="5"]', '1')
            await pdvPage.setInput('#pdvFecharCaixaObs', 'Turno noite')
            await pdvPage.flushAsync(30)

            assert.equal(pdvPage.document.querySelector('#pdvFecharCaixaContado').value, '145,00')
            assert.ok(pdvPage.document.querySelector('#pdvFecharCaixaDiferenca').textContent.includes('Falta'))
            assert.ok(pdvPage.document.querySelector('#pdvFecharCaixaDiferenca').textContent.includes('5,00'))

            await pdvPage.document.querySelector('#btnPdvFecharCaixaConfirmar').click()
            await pdvPage.waitFor(
                () => mockServer.state.cashRegisters.find((r) => r.id === regId)?.status === 'closed',
                { timeoutMs: 2500 }
            )
            const regFechado = mockServer.state.cashRegisters.find((r) => r.id === regId)
            assert.ok(String(regFechado.notes || '').includes('Turno noite'))
            assert.ok(String(regFechado.notes || '').includes('Conferência:'))
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            itemEsg.stock = 10
            pdvPage.closeEventSources()
        }
    })

    it('T-FE-38: KDS Interativo (FIFO com atrasado no topo, checklist clicável preservado após SSE sem avanço automático, Voltar etapa, busca, filtro Atrasados e Bancada recolhível)', async () => {
        const cpfAdmin = gerarCpfValido(380)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin KDS 38',
            password: 'SenhaAdminKds38!',
            cpf: cpfAdmin,
            phone: '27988383838',
            address: 'Rua KDS, 38',
            role: 'admin',
        })
        const cliAId = mockServer.state.nextId++
        const cliBId = mockServer.state.nextId++
        mockServer.state.users.push(
            { id: cliAId, name: 'Marcos Atrasado', password: null, cpf: null, phone: '27991110038', address: 'Rua A, 1', role: 'user' },
            { id: cliBId, name: 'Lúcia Mesa 04', password: null, cpf: null, phone: null, address: null, role: 'user' }
        )

        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const itemYaki = mockServer.state.menuItems[1]
        const itemCombo = mockServer.state.menuItems[0]

        const agora = Date.now()
        const ordAtrasadoId = mockServer.state.nextOrderId++
        const ordRecenteId = mockServer.state.nextOrderId++
        const ordPreparoId = mockServer.state.nextOrderId++

        mockServer.state.orders.push(
            {
                id: ordRecenteId,
                customer_id: cliBId,
                order_items_id: itemYaki.id,
                total_amount: 41.0,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'dine_in',
                table_number: '4',
                status: 'Pendente',
                origin: 'pdv',
                payment_method: 'Não confirmada',
                paid: false,
                notes: 'Sem cebolinha',
                order_date: new Date(agora - 5 * 60 * 1000).toISOString(),
                order_items: [
                    {
                        id: 3801,
                        menu_item_id: itemYaki.id,
                        quantity: 1,
                        unit_price: 38,
                        subtotal: 38,
                        notes: 'Caprichar no legume',
                        menuItem: { id: itemYaki.id, name: itemYaki.name, price: 38, category: itemYaki.category },
                    },
                ],
                unit_items: [],
                addons: [{ name: 'Molho tarê', price: 3, quantity: 1 }],
            },
            {
                id: ordAtrasadoId,
                customer_id: cliAId,
                order_items_id: itemCombo.id,
                total_amount: 49.9,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'delivery',
                status: 'Pendente',
                origin: 'site',
                payment_method: 'Pix',
                paid: true,
                notes: '',
                order_date: new Date(agora - 35 * 60 * 1000).toISOString(),
                order_items: [
                    {
                        id: 3802,
                        menu_item_id: itemCombo.id,
                        quantity: 1,
                        unit_price: 49.9,
                        subtotal: 49.9,
                        notes: '',
                        menuItem: { id: itemCombo.id, name: itemCombo.name, price: 49.9, category: itemCombo.category },
                    },
                ],
                unit_items: [],
                addons: [],
            },
            {
                id: ordPreparoId,
                customer_id: cliAId,
                order_items_id: itemYaki.id,
                total_amount: 38.0,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'pickup',
                status: 'Em preparo',
                origin: 'pdv',
                payment_method: 'Pix',
                paid: true,
                notes: '',
                order_date: new Date(agora - 10 * 60 * 1000).toISOString(),
                order_items: [
                    {
                        id: 3803,
                        menu_item_id: itemYaki.id,
                        quantity: 1,
                        unit_price: 38,
                        subtotal: 38,
                        notes: '',
                        menuItem: { id: itemYaki.id, name: itemYaki.name, price: 38, category: itemYaki.category },
                    },
                ],
                unit_items: [],
                addons: [],
            }
        )

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin KDS 38' }) },
        })
        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelectorAll('#pdvPedidosTabelaBody tr[data-order-id]').length >= 3,
                { timeoutMs: 2500 }
            )
            await pdvPage.document.querySelector('#btnNavPdvKds').click()
            await pdvPage.flushAsync(40)

            // 1) Ordem FIFO em Novos: pedido atrasado (35m) vem ANTES do recente (5m), com selo ATRASADO
            const cardsNovos = pdvPage.document.querySelectorAll('#pdvKdsColNovos .kds-card')
            assert.ok(cardsNovos.length >= 2, 'Deve renderizar ao menos os 2 pedidos Novos')
            const idxAtrasado = cardsNovos.findIndex((c) => c.getAttribute('data-order-id') === String(ordAtrasadoId))
            const idxRecente = cardsNovos.findIndex((c) => c.getAttribute('data-order-id') === String(ordRecenteId))
            assert.ok(idxAtrasado >= 0 && idxRecente >= 0 && idxAtrasado < idxRecente, 'KDS deve ordenar FIFO (pedido atrasado acima do recente)')
            assert.ok(cardsNovos[idxAtrasado].textContent.includes('ATRASADO'), 'Pedido >= 30m deve exibir selo ATRASADO')

            // 2) Card recente exibe adicional avulso (Molho tarê), observação e checklist clicável preservado após SSE
            const cardRecente = cardsNovos[idxRecente]
            assert.ok(cardRecente.textContent.includes('Molho tarê'), 'KDS deve exibir adicionais avulsos do pedido')
            assert.ok(cardRecente.textContent.includes('Sem cebolinha'), 'KDS deve exibir observação geral do pedido')
            const itensCheck = cardRecente.querySelectorAll('.kds-item-check')
            assert.equal(itensCheck.length, 2, 'Card deve ter 2 itens clicáveis no checklist (prato + adicional)')

            const putCountAntes = mockServer.state.requests.filter((r) => r.method === 'PUT' && r.path === `/pedidos/${ordRecenteId}`).length
            await itensCheck[0].click()
            await pdvPage.flushAsync(20)
            const cardApos1 = pdvPage.document.querySelector(`#pdvKdsColNovos [data-order-id="${ordRecenteId}"]`)
            assert.ok(cardApos1.textContent.includes('1/2'), 'Progresso deve mostrar 1/2 após marcar 1º item')
            await cardApos1.querySelectorAll('.kds-item-check')[1].click()
            await pdvPage.flushAsync(20)

            const cardPronto = pdvPage.document.querySelector(`#pdvKdsColNovos [data-order-id="${ordRecenteId}"]`)
            assert.ok(cardPronto.textContent.includes('2/2'), 'Progresso deve mostrar 2/2 após marcar todos os itens')
            assert.ok(cardPronto.querySelector('.btn-kds-avancar').className.includes('is-ready'), 'Botão avançar deve destacar .is-ready')
            const putCountDepois = mockServer.state.requests.filter((r) => r.method === 'PUT' && r.path === `/pedidos/${ordRecenteId}`).length
            assert.equal(putCountDepois, putCountAntes, 'Marcar 100% do checklist não deve avançar/despachar automaticamente')

            // Evento SSE order.updated preserva checklist 2/2 em memória
            mockServer.emitSseEvent('order.updated', { orderId: ordAtrasadoId, status: 'Pendente' })
            await pdvPage.flushAsync(120)
            const cardAposSse = pdvPage.document.querySelector(`#pdvKdsColNovos [data-order-id="${ordRecenteId}"]`)
            assert.ok(cardAposSse.textContent.includes('2/2'), 'Checklist 2/2 deve ser preservado após atualização SSE')

            // 3) Botão "← Voltar" em Em Preparo retorna pedido para Novos (Pendente)
            const btnVoltar = pdvPage.document.querySelector(`#pdvKdsColPreparo [data-order-id="${ordPreparoId}"] .btn-kds-voltar`)
            assert.ok(btnVoltar, 'Card em Em Preparo deve oferecer botão .btn-kds-voltar')
            await btnVoltar.click()
            await pdvPage.waitFor(
                () => mockServer.state.orders.find((o) => o.id === ordPreparoId)?.status === 'Pendente',
                { timeoutMs: 2500 }
            )
            assert.ok(
                pdvPage.document.querySelector(`#pdvKdsColNovos [data-order-id="${ordPreparoId}"]`),
                'Pedido devolvido via Voltar deve reaparecer na coluna Novos'
            )

            // 4) Busca no KDS e filtro Atrasados
            await pdvPage.setInput('#pdvKdsBusca', 'Lucia')
            await pdvPage.flushAsync(30)
            const aposBusca = pdvPage.document.querySelectorAll('#pdvKdsColNovos .kds-card')
            assert.equal(aposBusca.length, 1)
            assert.equal(aposBusca[0].getAttribute('data-order-id'), String(ordRecenteId))

            await pdvPage.setInput('#pdvKdsBusca', '')
            await pdvPage.flushAsync(20)
            await pdvPage.document.querySelector('#btnPdvKdsFiltroAtrasados').click()
            await pdvPage.flushAsync(30)
            const aposAtrasados = pdvPage.document.querySelectorAll('#pdvKdsColNovos .kds-card')
            assert.ok(aposAtrasados.every((c) => c.getAttribute('data-order-id') !== String(ordRecenteId)), 'Filtro Atrasados deve ocultar pedido de 5m')
            assert.ok(aposAtrasados.some((c) => c.getAttribute('data-order-id') === String(ordAtrasadoId)), 'Filtro Atrasados deve manter pedido de 35m')
            await pdvPage.document.querySelector('#btnPdvKdsFiltroAtrasados').click()
            await pdvPage.flushAsync(20)

            // 5) Recolher / Expandir Resumo da Bancada
            const btnToggleBancada = pdvPage.document.querySelector('#btnPdvKdsToggleBancada')
            await btnToggleBancada.click()
            await pdvPage.flushAsync(20)
            assert.equal(pdvPage.document.querySelector('#pdvKdsBancadaLista').hidden, true)
            assert.equal(btnToggleBancada.getAttribute('aria-expanded'), 'false')
            await btnToggleBancada.click()
            await pdvPage.flushAsync(20)
            assert.equal(pdvPage.document.querySelector('#pdvKdsBancadaLista').hidden, false)
            assert.equal(btnToggleBancada.getAttribute('aria-expanded'), 'true')

            assert.equal(pdvPage.document.querySelector('#pdvViewKds')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
        }
    })

    it('T-FE-39: lançamento de entrada iFood no Caixa do PDV (+ Lançar iFood, bloqueio em saída, isolamento de Dinheiro) reflete no Dashboard Admin somente após fechar o caixa', async () => {
        const cpfAdmin = gerarCpfValido(139)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin iFood TFE39',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999390001',
            address: 'Rua Teste, 39',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        // Limpa caixas/movimentos anteriores para cenário isolado e cria 1 pedido de R$ 100 hoje
        const prevCashRegs = mockServer.state.cashRegisters.slice()
        const prevCashMovs = mockServer.state.cashMovements.slice()
        const prevOrders = mockServer.state.orders.slice()
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.orders.length = 0
        mockServer.state.orders.push({
            id: mockServer.state.nextOrderId++,
            customer_id: adminId,
            order_items_id: 1,
            total_amount: 100.0,
            delivery_fee: 10.0,
            status: 'Confirmado',
            origin: 'site',
            order_type: 'delivery',
            payment_method: 'Pix',
            order_date: new Date().toISOString(),
            order_items: [{ menu_item_id: 1, quantity: 1, unit_price: 90.0, subtotal: 90.0 }],
        })

        const pdvPage = loadHtmlPage('html/pdv.html', {
            apiUrl: mockServer.url,
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin iFood TFE39' }) },
        })

        try {
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvApp') && pdvPage.document.querySelector('#pdvApp').hidden === false,
                { timeoutMs: 2500 }
            )

            // 1) Abrir caixa com R$ 100,00 em dinheiro na aba Caixa Atual
            await pdvPage.document.querySelector('#btnNavPdvCaixa').click()
            await pdvPage.flushAsync(40)
            await pdvPage.setInput('#pdvCaixaSaldoInicial', '100,00')
            await pdvPage.document.querySelector('#btnPdvAbrirCaixaF2').click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvCaixaAbertoPanel').hidden === false,
                { timeoutMs: 2500 }
            )

            // 2) Clicar em + Lançar iFood pré-seleciona Entrada + iFood
            const btnIfood = pdvPage.document.querySelector('#btnPdvIfoodRapido')
            assert.ok(btnIfood, 'Botão #btnPdvIfoodRapido deve existir na lateral do Caixa')
            await btnIfood.click()
            await pdvPage.flushAsync(20)
            assert.equal(pdvPage.document.querySelector('#formPdvMovimento').hidden, false)
            assert.equal(pdvPage.document.querySelector('#pdvMovTipo').value, 'in')
            assert.equal(pdvPage.document.querySelector('#pdvMovMetodo').value, 'iFood')

            // Alternar para Saída (Sangria) desabilita iFood e volta para Dinheiro
            await pdvPage.setInput('#pdvMovTipo', 'out')
            await pdvPage.flushAsync(20)
            assert.notEqual(pdvPage.document.querySelector('#pdvMovMetodo').value, 'iFood')
            const optIfood = pdvPage.document.querySelector('#pdvMovMetodo option[value="iFood"]')
            assert.ok(optIfood && optIfood.disabled === true, 'Opção iFood deve ficar desabilitada em Saída (Sangria)')

            // Voltar para Entrada reabilita iFood e lança R$ 240,00
            await pdvPage.setInput('#pdvMovTipo', 'in')
            await pdvPage.setInput('#pdvMovMetodo', 'iFood')
            await pdvPage.setInput('#pdvMovValor', '240,00')
            await pdvPage.setInput('#pdvMovDesc', 'Fechamento iFood turno noite')
            await pdvPage.document.querySelector('#btnPdvSalvarMovimento').click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvCaixaResumoTudo').textContent.includes('340,00'),
                { timeoutMs: 2500 }
            )

            assert.ok(
                pdvPage.document.querySelector('#pdvCaixaResumoDinheiro').textContent.includes('100,00'),
                'Entrada iFood não pode inflar Somente Dinheiro'
            )
            assert.ok(pdvPage.document.querySelector('#pdvCaixaResumoTudo').textContent.includes('340,00'))
            const resumoMetodos = pdvPage.document.querySelector('#pdvCaixaResumoMetodos').textContent
            assert.ok(resumoMetodos.includes('iFood') && resumoMetodos.includes('240,00'))

            // 3) Enquanto o caixa ainda está ABERTO, Dashboard do Admin NÃO contabiliza os R$ 240,00 do iFood
            const adminAntes = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin iFood TFE39' }) },
            })
            await adminAntes.waitFor(
                () => adminAntes.document.querySelector('#dashboardCardsHoje').textContent.includes('Pedidos hoje'),
                { timeoutMs: 2500 }
            )
            const ifoodAntesText = adminAntes.document.querySelector('#dashboardIfoodCaixas').textContent
            assert.equal(ifoodAntesText.includes('240,00'), false, 'iFood de caixa aberto não pode aparecer no Dashboard antes de fechar')
            assert.ok(ifoodAntesText.includes('Nenhuma entrada iFood'), 'Dashboard deve exibir estado vazio acionável antes do fechamento')

            // 4) Abrir modal de fechamento de caixa confirma aviso iFood e fecha o turno
            await pdvPage.document.querySelector('#btnPdvFecharCaixaF3').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvFecharCaixaIfoodBox').hidden, false)
            assert.ok(pdvPage.document.querySelector('#pdvFecharCaixaIfood').textContent.includes('240,00'))
            await pdvPage.document.querySelector('#btnPdvFecharCaixaConfirmar').click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvCaixaFechadoPanel').hidden === false,
                { timeoutMs: 2500 }
            )

            // 5) Após fechar o caixa, Dashboard do Admin exibe iFood R$ 240,00, consolidado R$ 340,00 e turno fechado
            await adminAntes.document.querySelector('#btnRecarregarDashboard').click()
            await adminAntes.waitFor(
                () => adminAntes.document.querySelector('#dashboardIfoodCaixas').textContent.includes('240,00'),
                { timeoutMs: 2500 }
            )

            const cardsHojeText = adminAntes.document.querySelector('#dashboardCardsHoje').textContent
            assert.ok(cardsHojeText.includes('340,00'), `Faturamento hoje consolidado deve incluir 340,00: ${cardsHojeText}`)
            assert.ok(cardsHojeText.includes('240,00'), `Card iFood hoje deve exibir 240,00: ${cardsHojeText}`)
            assert.ok(cardsHojeText.includes('100,00'), `Ticket médio/Pedidos deve preservar 100,00: ${cardsHojeText}`)
            assert.ok(adminAntes.document.querySelector('#dashboardOrigens').textContent.includes('iFood'))
            const ifoodDepoisText = adminAntes.document.querySelector('#dashboardIfoodCaixas').textContent
            assert.ok(ifoodDepoisText.includes('Fechamento iFood turno noite'))
            assert.ok(ifoodDepoisText.includes('240,00'))
            assert.equal(adminAntes.document.querySelector('#dashboardIfoodCaixas')._innerHTMLWrites, 0)
            assert.equal(adminAntes.document.querySelector('#dashboardCardsHoje')._innerHTMLWrites, 0)
        } finally {
            pdvPage.closeEventSources()
            mockServer.state.cashRegisters.length = 0
            mockServer.state.cashRegisters.push(...prevCashRegs)
            mockServer.state.cashMovements.length = 0
            mockServer.state.cashMovements.push(...prevCashMovs)
            mockServer.state.orders.length = 0
            mockServer.state.orders.push(...prevOrders)
        }
    })

    it('T-FE-40: Dashboard Taxas do Motoboy, pausa de peça unitária com cascata em combo (Admin/Cardápio/PDV), modais de edição (Unidade/Complemento/Motoboy) e seletor de motoboy padrão no PDV', async () => {
        const cpfAdmin = gerarCpfValido(140)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin FE40',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999400040',
            address: 'Rua Teste, 40',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })
        const prevUnits = mockServer.state.units.map((u) => ({ ...u }))
        const prevMenus = mockServer.state.menuItems.map((m) => ({ ...m }))
        const prevLinks = mockServer.state.menuItemUnits.map((l) => ({ ...l }))
        const prevCouriers = mockServer.state.couriers.map((c) => ({ ...c }))
        const prevOrders = mockServer.state.orders.map((o) => ({ ...o }))
        let pdvPage = null

        try {
            const sashimi = { id: 901, category: 'Sashimi', name: 'Sashimi Salmão Black', price: 4.2, is_active: true }
            const comboBlack = {
                id: 902,
                name: 'Combo Shima Black (40 peças)',
                category: 'Combos Classic',
                ingredients: '5 Sashimi Black',
                price: 92.0,
                quantity: 40,
                stock: 15,
            }
            mockServer.state.units.push(sashimi)
            mockServer.state.menuItems.push(comboBlack)
            mockServer.state.menuItemUnits.push({ menu_item_id: comboBlack.id, unit_id: sashimi.id })

            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin FE40' }) },
            })
            await adminPage.waitFor(
                () => adminPage.document.querySelector('#adminConteudo')?.hidden === false,
                { timeoutMs: 2500 }
            )

            // 1) Aba Motoboys: cadastrar motoboy padrão + segundo motoboy e editar em modal
            await adminPage.document.querySelector('#tabMotoboys').click()
            await adminPage.flushAsync(80)
            assert.equal(adminPage.document.querySelector('#gavetaFormMotoboy').open, false)
            await adminPage.setInput('#motoboyName', 'Carlos Moto')
            await adminPage.setInput('#motoboyPhone', '27999112233')
            adminPage.document.querySelector('#motoboyIsDefault').checked = true
            await adminPage.submitForm('#formMotoboy')
            await adminPage.flushAsync(120)

            const motoboy1 = mockServer.state.couriers.find((c) => c.name === 'Carlos Moto')
            assert.ok(motoboy1, 'POST /couriers deve criar motoboy padrão')
            assert.equal(motoboy1.is_default, true)
            assert.ok(adminPage.document.querySelector('#listaMotoboys').textContent.includes('Padrão'))

            // Clicar em Editar no card do motoboy abre #modalEditarMotoboy com histórico
            const cardMot1 = adminPage.document
                .querySelectorAll('#listaMotoboys .admin__card')
                .find((c) => c.dataset.courierId === String(motoboy1.id))
            assert.ok(cardMot1)
            await cardMot1.click()
            await adminPage.flushAsync(80)
            assert.equal(adminPage.document.querySelector('#modalEditarMotoboy').open, true)
            await adminPage.setInput('#editMotoboyNotes', 'Honda CG 160')
            await adminPage.submitForm('#formEditarMotoboy')
            await adminPage.flushAsync(120)
            assert.equal(mockServer.state.couriers.find((c) => c.id === motoboy1.id).notes, 'Honda CG 160')

            // 2) Pedido delivery confirmado + pedido Pendente -> Dashboard exibe Taxas do Motoboy somente confirmadas
            mockServer.state.orders.length = 0
            mockServer.state.orders.push(
                {
                    id: mockServer.state.nextOrderId++,
                    customer_id: adminId,
                    order_items_id: comboBlack.id,
                    total_amount: 102.0,
                    delivery_fee: 10.0,
                    discount_amount: 0,
                    order_type: 'delivery',
                    status: 'Confirmado',
                    origin: 'site',
                    payment_method: 'Dinheiro',
                    paid: true,
                    courier_id: motoboy1.id,
                    courier_name: motoboy1.name,
                    order_date: new Date().toISOString(),
                },
                {
                    id: mockServer.state.nextOrderId++,
                    customer_id: adminId,
                    order_items_id: comboBlack.id,
                    total_amount: 104.0,
                    delivery_fee: 12.0,
                    discount_amount: 0,
                    order_type: 'delivery',
                    status: 'Pendente',
                    origin: 'site',
                    payment_method: 'Pix',
                    paid: false,
                    courier_id: motoboy1.id,
                    courier_name: motoboy1.name,
                    order_date: new Date().toISOString(),
                }
            )
            await adminPage.document.querySelector('#btnRecarregarDashboard').click()
            await adminPage.flushAsync(120)
            const cardsHojeTxt = adminPage.document.querySelector('#dashboardCardsHoje').textContent
            assert.ok(cardsHojeTxt.includes('Taxas do Motoboy'), 'Dashboard deve exibir card Taxas do Motoboy')
            assert.ok(cardsHojeTxt.includes('10,00'), 'Deve somar apenas entregas confirmadas (10,00)')
            assert.ok(cardsHojeTxt.includes('1 taxa(s)'), 'Deve contar apenas 1 taxa confirmada')
            const motDashTxt = adminPage.document.querySelector('#dashboardMotoboys').textContent
            assert.ok(motDashTxt.includes('Carlos Moto'))
            assert.ok(motDashTxt.includes('10,00'))

            // 3) Peça unitária: editar via modal #modalEditarUnidade e pausar -> cascata em Combo Shima Black
            const cardSashimi = adminPage.document
                .querySelectorAll('#listaUnidades .admin__card')
                .find((c) => c.dataset.unitId === String(sashimi.id))
            assert.ok(cardSashimi)
            const btnEditarSashimi = Array.from(cardSashimi.querySelectorAll('button')).find((b) =>
                b.textContent.includes('Editar')
            )
            await btnEditarSashimi.click()
            await adminPage.flushAsync(60)
            assert.equal(adminPage.document.querySelector('#modalEditarUnidade').open, true)
            await adminPage.setInput('#editUnidadePrice', '4.50')
            await adminPage.submitForm('#formEditarUnidade')
            await adminPage.flushAsync(100)
            assert.equal(Number(mockServer.state.units.find((u) => u.id === sashimi.id).price), 4.5)

            const cardSashimi2 = adminPage.document
                .querySelectorAll('#listaUnidades .admin__card')
                .find((c) => c.dataset.unitId === String(sashimi.id))
            const btnPausarSashimi = Array.from(cardSashimi2.querySelectorAll('button')).find((b) =>
                b.textContent.includes('Pausar')
            )
            await btnPausarSashimi.click()
            await adminPage.flushAsync(120)
            assert.equal(mockServer.state.units.find((u) => u.id === sashimi.id).is_active, false)
            assert.ok(adminPage.document.querySelector('#listaMenuItems').textContent.includes('Pausado por peça'))

            // 4) Complemento: editar via modal #modalEditarCatalogOption
            const firstOpt = mockServer.state.catalogOptions[0]
            const cardOpt = adminPage.document
                .querySelectorAll('#aba_complementos .admin__card')
                .find((c) => c.dataset.optionId === String(firstOpt.id))
            assert.ok(cardOpt)
            await cardOpt.click()
            await adminPage.flushAsync(60)
            assert.equal(adminPage.document.querySelector('#modalEditarCatalogOption').open, true)
            await adminPage.document.querySelector('#btnFecharModalEditarCatalogOption').click()

            // 5) Cardápio público e PDV: Combo Shima Black aparece Indisponível e PDV pré-seleciona Carlos Moto
            const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url })
            await cardapioPage.waitFor(
                () =>
                    cardapioPage.document
                        .querySelectorAll('article')
                        .some((c) => c.dataset.menuItemId === String(comboBlack.id)),
                { timeoutMs: 2500 }
            )
            assert.ok(
                cardapioPage.document
                    .querySelectorAll('article')
                    .find((c) => c.dataset.menuItemId === String(comboBlack.id))
                    .classList.contains('card--indisponivel'),
                'Combo pausado por peça deve ficar indisponível no cardápio'
            )

            pdvPage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin FE40' }) },
            })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvApp')?.hidden === false,
                { timeoutMs: 2500 }
            )
            await pdvPage.flushAsync(150)
            assert.equal(
                pdvPage.document.querySelector('#pdvSelectMotoboy').value,
                String(motoboy1.id),
                'PDV deve pré-selecionar o motoboy padrão cadastrado'
            )
        } finally {
            if (pdvPage) pdvPage.closeEventSources()
            mockServer.state.units.length = 0
            mockServer.state.units.push(...prevUnits)
            mockServer.state.menuItems.length = 0
            mockServer.state.menuItems.push(...prevMenus)
            mockServer.state.menuItemUnits.length = 0
            mockServer.state.menuItemUnits.push(...prevLinks)
            mockServer.state.couriers.length = 0
            mockServer.state.couriers.push(...prevCouriers)
            mockServer.state.orders.length = 0
            mockServer.state.orders.push(...prevOrders)
        }
    })

    it('T-FE-41: PDV interativo (Catálogo Vivo +1, Pagamento 1-clique com troco, Drawer/ações inline em Pedidos, Mesas 1-clique/Drag&Drop e KDS Drag&Drop)', async () => {
        const cpfAdmin = gerarCpfValido(141)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin FE41',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999410041',
            address: 'Rua Teste, 41',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const prevOrders = mockServer.state.orders.map((o) => ({ ...o }))
        const prevCashRegs = mockServer.state.cashRegisters.map((c) => ({ ...c }))
        const prevCashMovs = mockServer.state.cashMovements.map((m) => ({ ...m }))
        const prevCouriers = mockServer.state.couriers.map((c) => ({ ...c }))
        const prevMenus = mockServer.state.menuItems.map((m) => ({ ...m }))
        const prevTableCount = mockServer.state.tableCount
        let pdvPage = null

        try {
            mockServer.state.orders.length = 0
            mockServer.state.cashRegisters.length = 0
            mockServer.state.cashMovements.length = 0
            mockServer.state.couriers.length = 0
            mockServer.state.tableCount = Math.max(6, Number(mockServer.state.tableCount || 10))

            const regId = mockServer.state.nextCashRegisterId++
            mockServer.state.cashRegisters.push({
                id: regId,
                opened_by: adminId,
                opened_by_name: 'Admin FE41',
                opening_balance: 100.0,
                status: 'open',
                opened_at: new Date().toISOString(),
                closed_at: null,
                notes: 'Turno FE41',
            })

            const moto1 = {
                id: mockServer.state.nextCourierId++,
                name: 'Moto 1',
                phone: '27999110001',
                is_active: true,
                is_default: true,
                total_deliveries: 0,
                total_fees_count: 0,
                total_received_amount: 0,
            }
            const moto2 = {
                id: mockServer.state.nextCourierId++,
                name: 'Moto 2',
                phone: '27999110002',
                is_active: true,
                is_default: false,
                total_deliveries: 0,
                total_fees_count: 0,
                total_received_amount: 0,
            }
            mockServer.state.couriers.push(moto1, moto2)

            const bebida = {
                id: 941,
                name: 'Coca-Cola FE41',
                category: 'Bebidas',
                price: 7.0,
                quantity: 1,
                stock: 20,
                images: [],
            }
            const comboPadrao = {
                id: 942,
                name: 'Combo Salmão FE41',
                category: 'Combos Classic',
                ingredients: 'Salmão, Cream cheese',
                price: 67.0,
                quantity: 20,
                stock: 15,
                images: [{ url: '/uploads/menu/combo-fe41.jpg', is_primary: true }],
            }
            const yakisobaUnificado = {
                id: 943,
                name: 'Yakisoba Médio FE41',
                category: 'Yakisoba',
                ingredients: 'Macarrão, Brócolis, Cenoura',
                price: 38.0,
                quantity: 1,
                stock: 15,
                images: [],
            }
            mockServer.state.menuItems.push(bebida, comboPadrao, yakisobaUnificado)

            const pedPendenteId = mockServer.state.nextOrderId++
            const pedPreparoId = mockServer.state.nextOrderId++
            const pedMesa2Id = mockServer.state.nextOrderId++

            mockServer.state.orders.push(
                {
                    id: pedPendenteId,
                    customer_id: adminId,
                    order_items_id: comboPadrao.id,
                    total_amount: 77.0,
                    delivery_fee: 10.0,
                    discount_amount: 0,
                    order_type: 'delivery',
                    status: 'Pendente',
                    origin: 'site',
                    payment_method: 'Pix',
                    paid: false,
                    courier_id: moto1.id,
                    courier_name: moto1.name,
                    order_date: new Date().toISOString(),
                    order_items: [{ menu_item_id: comboPadrao.id, quantity: 1, unit_price: 67.0, subtotal: 67.0 }],
                },
                {
                    id: pedPreparoId,
                    customer_id: adminId,
                    order_items_id: bebida.id,
                    total_amount: 17.0,
                    delivery_fee: 10.0,
                    discount_amount: 0,
                    order_type: 'delivery',
                    status: 'Em preparo',
                    origin: 'pdv',
                    payment_method: 'Dinheiro',
                    paid: true,
                    courier_id: moto1.id,
                    courier_name: moto1.name,
                    order_date: new Date().toISOString(),
                    order_items: [{ menu_item_id: bebida.id, quantity: 1, unit_price: 7.0, subtotal: 7.0 }],
                },
                {
                    id: pedMesa2Id,
                    customer_id: adminId,
                    order_items_id: comboPadrao.id,
                    total_amount: 67.0,
                    delivery_fee: 0,
                    discount_amount: 0,
                    order_type: 'dine_in',
                    table_number: '2',
                    status: 'Em preparo',
                    origin: 'pdv',
                    payment_method: 'Não confirmada',
                    paid: false,
                    order_date: new Date().toISOString(),
                    order_items: [{ menu_item_id: comboPadrao.id, quantity: 1, unit_price: 67.0, subtotal: 67.0 }],
                }
            )

            pdvPage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin FE41' }) },
            })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvApp')?.hidden === false,
                { timeoutMs: 2500 }
            )
            await pdvPage.waitFor(
                () => pdvPage.document.querySelectorAll('#pdvPedidosTabelaBody tr').length >= 3,
                { timeoutMs: 2500 }
            )

            // 1) KPIs clicáveis + Drawer lateral + troca de motoboy + ação inline + Cobrar direto
            const btnKpiEmAnd = pdvPage.document.querySelector('#btnPdvKpiEmAndamento')
            const btnKpiEmRota = pdvPage.document.querySelector('#btnPdvKpiEmRota')
            assert.ok(btnKpiEmAnd, 'KPI Em andamento deve ser clicável (#btnPdvKpiEmAndamento)')
            assert.ok(btnKpiEmRota, 'KPI Em rota deve ser clicável (#btnPdvKpiEmRota)')
            await btnKpiEmAnd.click()
            await pdvPage.flushAsync(40)
            assert.equal(btnKpiEmAnd.getAttribute('aria-pressed'), 'true')
            await btnKpiEmAnd.click()
            await pdvPage.flushAsync(40)
            assert.equal(btnKpiEmAnd.getAttribute('aria-pressed'), 'false')

            const trPend = pdvPage.document
                .querySelectorAll('#pdvPedidosTabelaBody tr')
                .find((r) => r.dataset.orderId === String(pedPendenteId))
            assert.ok(trPend, 'Linha do pedido pendente deve existir')
            await trPend.click()
            await pdvPage.flushAsync(60)
            const drawer = pdvPage.document.querySelector('#pdvPedidoDrawer')
            assert.ok(drawer && drawer.hidden === false, 'Clique simples na linha deve abrir #pdvPedidoDrawer')
            await pdvPage.setInput('#pdvDrawerSelectMotoboy', String(moto2.id))
            await pdvPage.flushAsync(120)
            assert.equal(
                Number(mockServer.state.orders.find((o) => o.id === pedPendenteId).courier_id),
                Number(moto2.id),
                'Drawer deve atualizar o motoboy do pedido via PUT /pedidos/:id'
            )

            // Botão inline na linha avança Pendente -> Em preparo
            const trPend2 = pdvPage.document
                .querySelectorAll('#pdvPedidosTabelaBody tr')
                .find((r) => r.dataset.orderId === String(pedPendenteId))
            const btnRowAvancar = trPend2.querySelector('.btn-row-avancar')
            assert.ok(btnRowAvancar, 'Linha do pedido pendente deve exibir .btn-row-avancar')
            await btnRowAvancar.click()
            await pdvPage.flushAsync(150)
            assert.equal(
                mockServer.state.orders.find((o) => o.id === pedPendenteId).status,
                'Em preparo',
                'Ação inline deve avançar o status do pedido'
            )

            // Botão inline Cobrar abre comanda e modal de pagamento automaticamente
            const trPend3 = pdvPage.document
                .querySelectorAll('#pdvPedidosTabelaBody tr')
                .find((r) => r.dataset.orderId === String(pedPendenteId))
            const btnRowCobrar = trPend3.querySelector('.btn-row-cobrar')
            assert.ok(btnRowCobrar, 'Pedido não pago deve exibir .btn-row-cobrar')
            await btnRowCobrar.click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#modalPdvPagamento')?.open === true,
                { timeoutMs: 2500 }
            )
            assert.equal(pdvPage.document.querySelector('#pdvViewComanda').hidden, false)
            await pdvPage.document.querySelector('#btnPdvPagamentoVoltar').click()
            await pdvPage.document.querySelector('#btnVoltarComandaTopo').click()
            await pdvPage.flushAsync(60)

            // 2) Comanda limpa (sem catálogo fixo no meio) + Segmented Modalidade + Busca destacada com miniatura + Modal F3 com fotos e +1
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(80)

            assert.equal(
                pdvPage.document.querySelector('#pdvCatalogoVivo'),
                null,
                'Área principal da comanda deve mostrar apenas o pedido do cliente (sem catálogo fixo no meio)'
            )

            const segPickup = pdvPage.document.querySelector('#pdvModalidadeSegmented [data-modalidade="pickup"]')
            const segDelivery = pdvPage.document.querySelector('#pdvModalidadeSegmented [data-modalidade="delivery"]')
            assert.ok(segPickup && segDelivery, 'Comanda deve expor #pdvModalidadeSegmented')
            await segPickup.click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvModalidade').value, 'pickup')
            await segDelivery.click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvModalidade').value, 'delivery')
            await segPickup.click()

            // Busca por digitação: realce <mark> no termo e miniatura à direita (omitindo foto genérica em Bebida)
            await pdvPage.setInput('#pdvBuscaItem', 'Salmão')
            await pdvPage.flushAsync(50)
            const popoverEl = pdvPage.document.querySelector('#pdvPopoverProdutos')
            assert.equal(popoverEl.hidden, false)
            assert.equal(popoverEl.classList.contains('is-catalog-modal'), false, 'Busca por digitação deve abrir dropdown compacto, não modal')
            const rowComboBusca = pdvPage.document
                .querySelectorAll('#pdvDropdownItens .pdv__dropdown__row')
                .find((r) => r.textContent.includes('Combo Salmão FE41'))
            assert.ok(rowComboBusca, 'Busca deve listar Combo Salmão FE41')
            const markSalmao = rowComboBusca.querySelector('mark.pdv-search-mark')
            assert.ok(markSalmao && markSalmao.textContent.toLowerCase().includes('salmão'), 'Termo pesquisado deve ficar destacado em <mark.pdv-search-mark>')
            const thumbCombo = rowComboBusca.querySelector('img.pdv-item-thumb')
            assert.ok(thumbCombo && thumbCombo.src.includes('/uploads/menu/combo-fe41.jpg'), 'Item com foto deve exibir miniatura .pdv-item-thumb')

            await pdvPage.setInput('#pdvBuscaItem', 'Coca-Cola')
            await pdvPage.flushAsync(40)
            const rowBebidaBusca = pdvPage.document
                .querySelectorAll('#pdvDropdownItens .pdv__dropdown__row')
                .find((r) => r.textContent.includes('Coca-Cola FE41'))
            assert.ok(rowBebidaBusca, 'Busca deve listar Coca-Cola FE41')
            assert.equal(rowBebidaBusca.querySelector('img.pdv-item-thumb'), null, 'Bebida sem foto própria não deve exibir foto genérica de sushi')

            // Fechar dropdown e abrir Modal visual no Produtos (F3)
            await pdvPage.document.querySelector('#btnFecharPopoverProdutos').click()
            await pdvPage.setInput('#pdvBuscaItem', '')
            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.flushAsync(60)
            assert.equal(popoverEl.hidden, false)
            assert.equal(popoverEl.classList.contains('is-catalog-modal'), true, 'Produtos (F3) deve abrir em modo modal visual')
            assert.equal(pdvPage.document.querySelector('#pdvCatalogoBackdrop').hidden, false, 'Modal F3 deve exibir backdrop')

            // Busca interna no modal F3 filtra e destaca com <mark>
            await pdvPage.setInput('#pdvCatalogoModalBusca', 'Coca-Cola')
            await pdvPage.flushAsync(40)
            const rowBebidaModal = pdvPage.document
                .querySelectorAll('#pdvDropdownItens .pdv__dropdown__row')
                .find((r) => r.textContent.includes('Coca-Cola FE41'))
            assert.ok(rowBebidaModal && rowBebidaModal.querySelector('mark.pdv-search-mark'))
            const btnQuickBebida = rowBebidaModal.querySelector('.btn-dropdown-quick-add')
            assert.ok(btnQuickBebida, 'Item deve oferecer botão rápido +1')
            await btnQuickBebida.click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#modalPdvItem').open, false, '+1 em bebida não deve abrir modal de ficha técnica')

            await pdvPage.setInput('#pdvCatalogoModalBusca', 'Combo Salmão FE41')
            await pdvPage.flushAsync(40)
            const rowComboModal = pdvPage.document
                .querySelectorAll('#pdvDropdownItens .pdv__dropdown__row')
                .find((r) => r.textContent.includes('Combo Salmão FE41'))
            assert.ok(rowComboModal)
            await rowComboModal.querySelector('.btn-dropdown-quick-add').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#modalPdvItem').open, false, '+1 em combo padrão não deve abrir modal')
            assert.ok(
                pdvPage.document.querySelector('#pdvTotalPreview').textContent.includes('74,00'),
                'Total deve refletir 7,00 + 67,00 = 74,00 imediatamente'
            )

            // Clicar no card do item (não no +1) abre ficha técnica
            await rowComboModal.querySelector('.pdv__dropdown__item').click()
            await pdvPage.flushAsync(40)
            assert.equal(pdvPage.document.querySelector('#modalPdvItem').open, true)
            await pdvPage.document.querySelector('#btnFecharModalPdvItem').click()

            // Yakisoba unificado abre modal de sabor mesmo pelo botão +1
            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.setInput('#pdvCatalogoModalBusca', 'Yakisoba Médio FE41')
            await pdvPage.flushAsync(40)
            const rowYakiModal = pdvPage.document
                .querySelectorAll('#pdvDropdownItens .pdv__dropdown__row')
                .find((r) => r.textContent.includes('Yakisoba Médio FE41'))
            assert.ok(rowYakiModal)
            await rowYakiModal.querySelector('.btn-dropdown-quick-add').click()
            await pdvPage.flushAsync(40)
            assert.equal(pdvPage.document.querySelector('#modalPdvItem').open, true, 'Yakisoba unificado deve abrir modal de sabor')
            await pdvPage.document.querySelector('#btnFecharModalPdvItem').click()

            // 3) Pagamento clássico (sem Quitação rápida e sem Pré-conta na barra de Pedidos; menu suspenso de impressão presente e modal removido)
            assert.equal(pdvPage.document.querySelector('#btnPdvAcaoPreConta'), null, 'Botão Pré-conta deve ter sido removido')
            assert.equal(pdvPage.document.querySelector('#modalPdvImprimirOpcoes'), null, 'Modal de impressão deve ter sido substituído pelo menu suspenso')
            assert.ok(pdvPage.document.querySelector('#menuPdvImprimirOpcoes'), 'Menu suspenso de escolha de impressão (#menuPdvImprimirOpcoes) deve existir')
            await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
            await pdvPage.flushAsync(60)
            assert.equal(pdvPage.document.querySelector('#pdvPagamentoRapidoBox'), null, 'Quitação rápida deve ter sido removida')
            await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
            await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
            await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
            await pdvPage.flushAsync(40)
            assert.ok(pdvPage.document.querySelector('#modalPdvPagamento').classList.contains('is-paid'))
            await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#modalPdvPagamento').open === false,
                { timeoutMs: 2500 }
            )

            // 4) Mesas: 1-clique em Mesa 05 livre + Drag & Drop Mesa 02 -> Mesa 05
            await pdvPage.document.querySelector('#btnNavPdvMesas').click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelectorAll('#pdvMesasGrid .mesa-card.is-free').length > 0,
                { timeoutMs: 2500 }
            )
            const cardMesa5 = pdvPage.document
                .querySelectorAll('#pdvMesasGrid .mesa-card.is-free')
                .find((c) => c.dataset.mesa === '5')
            assert.ok(cardMesa5, 'Mesa 05 livre deve existir')
            await cardMesa5.click()
            await pdvPage.flushAsync(60)
            assert.equal(pdvPage.document.querySelector('#pdvViewComanda').hidden, false)
            assert.equal(pdvPage.document.querySelector('#pdvModalidade').value, 'dine_in')
            assert.equal(pdvPage.document.querySelector('#pdvMesa').value, '5')
            assert.equal(pdvPage.document.querySelector('#pdvNumeroMesaHeader').textContent, '05')

            await pdvPage.document.querySelector('#btnVoltarComandaTopo').click()
            await pdvPage.waitFor(
                () => pdvPage.document.querySelectorAll('#pdvMesasGrid .mesa-card.is-occupied').length > 0,
                { timeoutMs: 2500 }
            )
            const mesa2El = pdvPage.document
                .querySelectorAll('#pdvMesasGrid .mesa-card.is-occupied')
                .find((c) => c.dataset.mesa === '2')
            const mesa5El = pdvPage.document
                .querySelectorAll('#pdvMesasGrid .mesa-card.is-free')
                .find((c) => c.dataset.mesa === '5')
            assert.ok(mesa2El && mesa5El)
            const dtMesa = { data: {}, setData(k, v) { this.data[k] = v }, getData(k) { return this.data[k] || '' } }
            await mesa2El.dispatchEvent({ type: 'dragstart', dataTransfer: dtMesa }, pdvPage.document)
            await mesa5El.dispatchEvent({ type: 'dragover', dataTransfer: dtMesa }, pdvPage.document)
            await mesa5El.dispatchEvent({ type: 'drop', dataTransfer: dtMesa }, pdvPage.document)
            await pdvPage.waitFor(
                () => String(mockServer.state.orders.find((o) => o.id === pedMesa2Id)?.table_number) === '5',
                { timeoutMs: 2500 }
            )

            // 5) KDS Drag & Drop entre colunas Novos -> Em Preparo
            const pedKdsNovoId = mockServer.state.nextOrderId++
            mockServer.state.orders.push({
                id: pedKdsNovoId,
                customer_id: adminId,
                order_items_id: comboPadrao.id,
                total_amount: 67.0,
                delivery_fee: 0,
                discount_amount: 0,
                order_type: 'pickup',
                status: 'Pendente',
                origin: 'pdv',
                payment_method: 'Pix',
                paid: true,
                order_date: new Date().toISOString(),
                order_items: [{ menu_item_id: comboPadrao.id, quantity: 1, unit_price: 67.0, subtotal: 67.0 }],
            })
            await pdvPage.document.querySelector('#btnNavPdvKds').click()
            await pdvPage.waitFor(
                () =>
                    pdvPage.document
                        .querySelectorAll('#pdvKdsColNovos .kds-card')
                        .some((c) => c.getAttribute('data-order-id') === String(pedKdsNovoId)),
                { timeoutMs: 2500 }
            )
            const cardKds = pdvPage.document
                .querySelectorAll('#pdvKdsColNovos .kds-card')
                .find((c) => c.getAttribute('data-order-id') === String(pedKdsNovoId))
            const colPreparo = pdvPage.document.querySelector('.kds-column--preparo')
            const dtKds = { data: {}, setData(k, v) { this.data[k] = v }, getData(k) { return this.data[k] || '' } }
            await cardKds.dispatchEvent({ type: 'dragstart', dataTransfer: dtKds }, pdvPage.document)
            await colPreparo.dispatchEvent({ type: 'dragover', dataTransfer: dtKds }, pdvPage.document)
            await colPreparo.dispatchEvent({ type: 'drop', dataTransfer: dtKds }, pdvPage.document)
            await pdvPage.waitFor(
                () => mockServer.state.orders.find((o) => o.id === pedKdsNovoId)?.status === 'Em preparo',
                { timeoutMs: 2500 }
            )

            // 6) Zero innerHTML
            for (const sel of [
                '#pdvDropdownItens',
                '#pdvPedidoDrawer',
                '#menuPdvImprimirOpcoes',
                '#pdvMesasGrid',
                '#pdvKdsColPreparo',
            ]) {
                assert.equal(pdvPage.document.querySelector(sel)._innerHTMLWrites, 0, `${sel} não deve usar innerHTML`)
            }
        } finally {
            if (pdvPage) pdvPage.closeEventSources()
            mockServer.state.orders.length = 0
            mockServer.state.orders.push(...prevOrders)
            mockServer.state.cashRegisters.length = 0
            mockServer.state.cashRegisters.push(...prevCashRegs)
            mockServer.state.cashMovements.length = 0
            mockServer.state.cashMovements.push(...prevCashMovs)
            mockServer.state.couriers.length = 0
            mockServer.state.couriers.push(...prevCouriers)
            mockServer.state.menuItems.length = 0
            mockServer.state.menuItems.push(...prevMenus)
            mockServer.state.tableCount = prevTableCount
        }
    })

    it('T-FE-42: Yakisoba Médio Misto preserva R$ 35,00 (nunca R$ 31,00/Frango), impressão livre F9 com modal Cozinha/Motoboy/Ambas e botão verde Pedido Concluído (lote e individual)', async () => {
        const cpfAdmin = gerarCpfValido(420)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin FE42',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999420001',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const cpfCli = gerarCpfValido(421)
        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Cliente Yakisoba FE42',
            password: 'SenhaUser123!',
            cpf: cpfCli,
            phone: '27999420002',
            address: 'Rua Aleixo Netto, 100 - Praia do Canto, Vitória/ES',
            role: 'user',
        })
        mockServer.state.addresses.push({
            id: mockServer.state.nextAddressId++,
            customer_id: cliId,
            name: 'Casa',
            CEP: '29055260',
            estado: 'ES',
            rua: 'Rua Aleixo Netto',
            numero_casa: '100',
            bairro: 'Praia do Canto',
            cidade: 'Vitória',
            is_default: true,
        })

        const prevOrders = mockServer.state.orders.map((o) => ({ ...o }))
        const prevCashRegs = mockServer.state.cashRegisters.map((r) => ({ ...r }))
        const prevCashMovs = mockServer.state.cashMovements.map((m) => ({ ...m }))
        const prevMenus = mockServer.state.menuItems.map((m) => ({ ...m }))
        const prevPrints = mockServer.state.sentPrints.map((p) => ({ ...p }))
        const prevRequests = mockServer.state.requests.slice()
        let pdvPage = null

        try {
            mockServer.state.orders.length = 0
            mockServer.state.cashRegisters.length = 0
            mockServer.state.cashMovements.length = 0
            mockServer.state.sentPrints.length = 0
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
                description: 'Abertura de caixa',
                created_by: adminId,
                created_at: new Date().toISOString(),
            })

            const yakisobaMedio = {
                id: 9420,
                name: 'Yakisoba Médio FE42',
                category: 'Yakisoba',
                ingredients: 'Macarrão, Brócolis, Cenoura, Repolho',
                price: 31.0,
                quantity: 1,
                stock: 10,
                images: [],
            }
            const cocaLata = {
                id: 9421,
                name: 'Coca-Cola Lata FE42',
                category: 'Bebidas',
                ingredients: '',
                price: 7.0,
                quantity: 1,
                stock: 10,
                images: [],
            }
            mockServer.state.menuItems.push(yakisobaMedio, cocaLata)

            pdvPage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin FE42' }) },
            })
            await pdvPage.waitFor(
                () => pdvPage.document.querySelector('#pdvApp')?.hidden === false,
                { timeoutMs: 2500 }
            )
            await pdvPage.flushAsync(120)

            // 1) Yakisoba Médio Misto (R$ 35,00 — nunca R$ 31,00/Frango)
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(60)
            await pdvPage.setInput('#pdvBuscaCliente', 'Cliente Yakisoba FE42')
            await pdvPage.flushAsync(260)
            await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
            await pdvPage.flushAsync(60)
            await pdvPage.setInput('#pdvModalidade', 'pickup')

            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.setInput('#pdvCatalogoModalBusca', 'Yakisoba Médio FE42')
            await pdvPage.flushAsync(40)
            const rowYak = pdvPage.document
                .querySelectorAll('#pdvDropdownItens .pdv__dropdown__row')
                .find((r) => r.textContent.includes('Yakisoba Médio FE42'))
            assert.ok(rowYak, 'Yakisoba Médio FE42 deve aparecer no catálogo F3')
            await rowYak.querySelector('.pdv__dropdown__item').click()
            await pdvPage.flushAsync(40)
            assert.equal(pdvPage.document.querySelector('#modalPdvItem').open, true)

            const pillMisto = pdvPage.document.querySelector('.pdv-yakisoba-flavor-btn[data-sabor="Misto"]')
            assert.ok(pillMisto, 'Modal do Yakisoba deve exibir pill de sabor Misto')
            await pillMisto.click()
            await pdvPage.flushAsync(30)
            const selSabor = pdvPage.document.querySelector('#pdvYakisobaSaborSelect')
            assert.equal(selSabor.value, 'Misto', 'Clicar na pill Misto deve sincronizar #pdvYakisobaSaborSelect')
            assert.ok(
                pdvPage.document.querySelector('#pdvItemSubtotal').textContent.includes('35,00'),
                `Subtotal no modal deve mostrar R$ 35,00, mostrou: ${pdvPage.document.querySelector('#pdvItemSubtotal').textContent}`
            )

            // Enter dentro do <select> NÃO deve confirmar o modal prematuramente
            await pdvPage.document.dispatchEvent(
                { type: 'keydown', key: 'Enter', target: selSabor },
                pdvPage.document
            )
            await pdvPage.flushAsync(20)
            assert.equal(
                pdvPage.document.querySelector('#modalPdvItem').open,
                true,
                'Pressionar Enter no <select> de sabor não deve confirmar/fechar o modal prematuramente'
            )

            await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
            await pdvPage.flushAsync(40)
            const txtComanda = pdvPage.document.querySelector('#pdvListaComanda').textContent
            assert.ok(txtComanda.includes('Sabor: Misto'), `Comanda deve exibir Sabor: Misto, mostrou: ${txtComanda}`)
            assert.ok(txtComanda.includes('35,00'), `Comanda deve exibir R$ 35,00, mostrou: ${txtComanda}`)

            // Salva como rascunho ao sair com Voltar e valida que total R$ 35,00 sobrevive
            await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
            await pdvPage.flushAsync(80)
            const draftRow = pdvPage.document
                .querySelectorAll('#pdvPedidosTabelaBody tr.is-draft')
                .find((r) => r.textContent.includes('Cliente Yakisoba FE42'))
            assert.ok(draftRow, 'Rascunho deve aparecer na tabela de Pedidos')
            assert.ok(
                draftRow.textContent.includes('35,00'),
                `Rascunho deve exibir R$ 35,00 na tabela, mostrou: ${draftRow.textContent}`
            )

            // Reabre rascunho e valida preservação de Sabor: Misto + R$ 35,00
            await draftRow.click()
            await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
            await pdvPage.flushAsync(80)
            const txtComandaReab = pdvPage.document.querySelector('#pdvListaComanda').textContent
            assert.ok(txtComandaReab.includes('Sabor: Misto'), 'Reabrir rascunho deve preservar Sabor: Misto')
            assert.ok(txtComandaReab.includes('35,00'), 'Reabrir rascunho deve preservar R$ 35,00')

            // Abre Pagamento (F5), confere Sabor: Misto + R$ 35,00 e finaliza imprimindo DIRETO (sem questionar)
            await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
            await pdvPage.flushAsync(40)
            assert.equal(pdvPage.document.querySelector('#modalPdvImprimirOpcoes'), null, 'Não deve existir modal de confirmação ao imprimir')
            assert.ok(
                pdvPage.document.querySelector('#pdvPagamentoResumoItens').textContent.includes('Sabor: Misto'),
                'Resumo do pagamento deve exibir Sabor: Misto'
            )
            assert.ok(
                pdvPage.document.querySelector('#pdvPagamentoTotalPagar').textContent.includes('35,00'),
                'Total a pagar deve ser R$ 35,00'
            )
            await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
            await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
            await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
            await pdvPage.document.querySelector('#btnPdvPagamentoFinalizarImprimir').click()
            assert.equal(pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden, true, 'Finalizar e Imprimir não deve abrir menu suspenso nem questionar')
            await pdvPage.waitFor(
                () => mockServer.state.orders.length === 1 && pdvPage.document.querySelector('#modalPdvPagamento').open === false,
                { timeoutMs: 2500 }
            )

            const pedYak = mockServer.state.orders[0]
            assert.equal(Number(pedYak.total_amount), 35)
            assert.equal(Number(pedYak.order_items[0].unit_price), 35)
            const custMisto = (pedYak.order_items[0].customizations || []).find(
                (c) => c.customization_type === 'yakisoba_flavor'
            )
            assert.ok(custMisto && custMisto.selected_option_name === 'Misto' && Number(custMisto.unit_price) === 4)
            assert.deepEqual(
                mockServer.state.sentPrints.map((p) => p.ticketType).sort(),
                ['delivery', 'kitchen'],
                'Finalizar e Imprimir (F9) deve imprimir diretamente as 2 vias (Cozinha + Motoboy) sem perguntar'
            )

            // Reabre pedido salvo, adiciona Coca-Cola Lata (R$ 7,00) -> total R$ 42,00 e Yakisoba segue R$ 35,00
            await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
            await pdvPage.flushAsync(80)
            await pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${pedYak.id}"]`).click()
            await pdvPage.document.querySelector('#btnPdvAcaoEditar').click()
            await pdvPage.flushAsync(100)
            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.setInput('#pdvCatalogoModalBusca', 'Coca-Cola Lata FE42')
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelector('#pdvDropdownItens .btn-dropdown-quick-add').click()
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelector('#btnFecharPopoverProdutos').click()

            await pdvPage.document.querySelector('#btnPdvAbrirPagamento').click()
            await pdvPage.flushAsync(40)
            assert.ok(
                pdvPage.document.querySelector('#pdvPagamentoTotalPagar').textContent.includes('42,00'),
                `Total editado deve ser R$ 42,00, mostrou: ${pdvPage.document.querySelector('#pdvPagamentoTotalPagar').textContent}`
            )
            assert.ok(
                pdvPage.document.querySelector('#pdvPagamentoFalta').textContent.includes('7,00'),
                'Diferença a cobrar deve ser R$ 7,00'
            )
            await pdvPage.document.querySelector('#pdvMetodosGrid [data-metodo="pix"]').click()
            await pdvPage.document.querySelector('#btnPdvSubmodalFaltando').click()
            await pdvPage.document.querySelector('#btnPdvSubmodalSalvar').click()
            await pdvPage.document.querySelector('#btnPdvPagamentoFinalizar').click()
            await pdvPage.waitFor(
                () => Number(mockServer.state.orders.find((o) => o.id === pedYak.id).total_amount) === 42,
                { timeoutMs: 2500 }
            )
            const pedYakEdit = mockServer.state.orders.find((o) => o.id === pedYak.id)
            const itemYakEdit = pedYakEdit.order_items.find((it) => Number(it.menu_item_id) === yakisobaMedio.id)
            assert.equal(Number(itemYakEdit.unit_price), 35, 'Yakisoba Médio Misto deve permanecer R$ 35,00 após edição')

            // Repetir último pedido restaura Sabor: Misto + R$ 35,00
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(60)
            await pdvPage.setInput('#pdvBuscaCliente', 'Cliente Yakisoba FE42')
            await pdvPage.flushAsync(260)
            await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
            await pdvPage.waitFor(
                () => {
                    const box = pdvPage.document.querySelector('#pdvClienteMemoriaBox')
                    return Boolean(box && box.hidden === false)
                },
                { timeoutMs: 2500 }
            )
            await pdvPage.document.querySelector('#btnPdvRepetirUltimoPedido').click()
            await pdvPage.flushAsync(80)
            const txtRepetido = pdvPage.document.querySelector('#pdvListaComanda').textContent
            assert.ok(txtRepetido.includes('Sabor: Misto'), 'Repetir último pedido deve restaurar Sabor: Misto')
            assert.ok(txtRepetido.includes('35,00'), 'Repetir último pedido deve restaurar R$ 35,00')
            await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
            await pdvPage.flushAsync(80)
            const rowDraftRep = pdvPage.document.querySelector('#pdvPedidosTabelaBody tr.is-draft')
            if (rowDraftRep) {
                await rowDraftRep.click()
                await pdvPage.document.querySelector('#btnPdvAcaoCancelarRascunho').click()
                await pdvPage.flushAsync(40)
            }

            // 2) Impressão livre F9 sem cliente/endereço em Delivery + escolha Cozinha / Motoboy / Ambas
            const escolhasTeste = [
                { btn: '#btnPdvImprimirEscolhaCozinha', expected: ['kitchen'] },
                { btn: '#btnPdvImprimirEscolhaMotoboy', expected: ['delivery'] },
                { btn: '#btnPdvImprimirEscolhaAmbas', expected: ['delivery', 'kitchen'] },
            ]
            const idsLivres = []
            for (const caso of escolhasTeste) {
                await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
                await pdvPage.flushAsync(40)
                await pdvPage.setInput('#pdvModalidade', 'delivery')
                await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
                await pdvPage.setInput('#pdvCatalogoModalBusca', 'Coca-Cola Lata FE42')
                await pdvPage.flushAsync(40)
                await pdvPage.document.querySelector('#pdvDropdownItens .btn-dropdown-quick-add').click()
                await pdvPage.flushAsync(40)
                await pdvPage.document.querySelector('#btnFecharPopoverProdutos').click()

                const qtdAntes = mockServer.state.orders.length
                const printsAntes = mockServer.state.sentPrints.length
                await pdvPage.document.querySelector('#btnPdvImprimirF9').click()
                await pdvPage.flushAsync(40)
                assert.equal(pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden, false)
                assert.equal(pdvPage.document.querySelector('#btnPdvImprimirF9').getAttribute('aria-expanded'), 'true')
                // Testa fechar menu suspenso com ESC e reabrir antes de escolher
                if (caso.btn === '#btnPdvImprimirEscolhaCozinha') {
                    await pdvPage.document.dispatchEvent({ type: 'keydown', key: 'Escape' }, pdvPage.document)
                    await pdvPage.flushAsync(20)
                    assert.equal(pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden, true, 'ESC deve fechar o menu suspenso de impressão')
                    await pdvPage.document.querySelector('#btnPdvImprimirF9').click()
                    await pdvPage.flushAsync(40)
                    assert.equal(pdvPage.document.querySelector('#menuPdvImprimirOpcoes').hidden, false)
                }
                await pdvPage.document.querySelector(caso.btn).click()
                await pdvPage.waitFor(
                    () => mockServer.state.orders.length === qtdAntes + 1,
                    { timeoutMs: 2500 }
                )
                assert.equal(
                    mockServer.state.orders.length,
                    qtdAntes + 1,
                    `Pedido livre não foi criado (msg=${pdvPage.document.querySelector('#mensagemPdv').textContent})`
                )
                await pdvPage.flushAsync(120)
                const novoPed = mockServer.state.orders.at(-1)
                idsLivres.push(novoPed.id)
                assert.notEqual(novoPed.customer_id, adminId, 'Não deve vincular pedido livre ao adminId')
                const cli = mockServer.state.users.find((u) => u.id === novoPed.customer_id)
                assert.equal(cli && cli.name, 'Cliente Avulso', 'Pedido livre Delivery deve usar Cliente Avulso')
                const novosPrints = mockServer.state.sentPrints.slice(printsAntes)
                assert.deepEqual(
                    novosPrints.map((p) => p.ticketType).sort(),
                    caso.expected,
                    `Escolha ${caso.btn} deve gerar vias ${caso.expected.join(',')}`
                )
            }

            // 3) Botão verde Pedido Concluído (#btnPdvAcaoFinalizarLote): lote (2 checkboxes) + individual + desabilitado em rascunho
            await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
            await pdvPage.flushAsync(100)
            const btnConcluido = pdvPage.document.querySelector('#btnPdvAcaoFinalizarLote')
            assert.ok(btnConcluido.classList.contains('btn-success-solid'), 'Botão Pedido Concluído deve ser verde (.btn-success-solid)')

            const row1 = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${idsLivres[0]}"]`)
            const row2 = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${idsLivres[1]}"]`)
            const chk1 = row1.querySelector('.pdv-row-check')
            const chk2 = row2.querySelector('.pdv-row-check')
            chk1.checked = true
            await chk1.dispatchEvent({ type: 'change', target: chk1 })
            chk2.checked = true
            await chk2.dispatchEvent({ type: 'change', target: chk2 })
            assert.equal(btnConcluido.disabled, false)
            assert.equal(btnConcluido.textContent.trim(), 'Pedido Concluído (2)')

            await btnConcluido.click()
            await pdvPage.flushAsync(180)
            assert.equal(mockServer.state.orders.find((o) => o.id === idsLivres[0]).status, 'Entregue')
            assert.equal(mockServer.state.orders.find((o) => o.id === idsLivres[1]).status, 'Entregue')
            const reqConcl1 = mockServer.state.requests
                .filter((r) => r.method === 'PUT' && r.path === `/pedidos/${idsLivres[0]}`)
                .at(-1)
            assert.equal(reqConcl1 && reqConcl1.body.skip_auto_print, true)

            // Individual sem checkbox
            const row3 = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${idsLivres[2]}"]`)
            await row3.click()
            await pdvPage.flushAsync(40)
            assert.equal(btnConcluido.disabled, false)
            assert.equal(btnConcluido.textContent.trim(), 'Pedido Concluído')
            await btnConcluido.click()
            await pdvPage.flushAsync(180)
            assert.equal(mockServer.state.orders.find((o) => o.id === idsLivres[2]).status, 'Entregue')

            // Rascunho mantém botão desabilitado
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.setInput('#pdvCatalogoModalBusca', 'Coca-Cola Lata FE42')
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelector('#pdvDropdownItens .btn-dropdown-quick-add').click()
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelector('#btnFecharPopoverProdutos').click()
            await pdvPage.document.querySelector('#btnVoltarAdminEsc').click()
            await pdvPage.flushAsync(80)
            const rowDraft = pdvPage.document.querySelector('#pdvPedidosTabelaBody tr.is-draft')
            assert.ok(rowDraft)
            await rowDraft.click()
            await pdvPage.flushAsync(40)
            assert.equal(btnConcluido.disabled, true, 'Botão Pedido Concluído deve permanecer desabilitado para rascunhos')
        } finally {
            if (pdvPage) pdvPage.closeEventSources()
            mockServer.state.orders.length = 0
            mockServer.state.orders.push(...prevOrders)
            mockServer.state.cashRegisters.length = 0
            mockServer.state.cashRegisters.push(...prevCashRegs)
            mockServer.state.cashMovements.length = 0
            mockServer.state.cashMovements.push(...prevCashMovs)
            mockServer.state.menuItems.length = 0
            mockServer.state.menuItems.push(...prevMenus)
            mockServer.state.sentPrints.length = 0
            mockServer.state.sentPrints.push(...prevPrints)
            mockServer.state.requests.length = 0
            mockServer.state.requests.push(...prevRequests)
        }
    })

    it('T-FE-43: Monte seu Combo exibe miniaturas à esquerda (mockadas por categoria + foto real via upload), lightbox em todas as fotos do cardápio e Home, upload no Admin e miniatura no PDV', async () => {
        const cpfAdmin = gerarCpfValido(430)
        const adminId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin FE43',
            password: 'SenhaAdmin123!',
            cpf: cpfAdmin,
            phone: '27999430001',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const prevUnits = mockServer.state.units.map((u) => ({ ...u }))
        const prevMenus = mockServer.state.menuItems.map((m) => ({ ...m }))
        let pdvPage = null

        try {
            const unitSushi = { id: 9431, category: 'Sushi', name: 'Sushi Salmão FE43', price: 3.5, is_active: true, image_url: null }
            const unitJoy = { id: 9432, category: 'Joy', name: 'Joy Cream FE43', price: 4.2, is_active: true, image_url: '/uploads/menu/unit-joy-fe43.jpg' }
            const unitBad = { id: 9433, category: 'Hot', name: 'Hot SVG FE43', price: 3.1, is_active: true, image_url: 'https://evil.test/bad.svg' }
            mockServer.state.units = [unitSushi, unitJoy, unitBad]
            mockServer.state.menuItems = [
                {
                    id: 9430,
                    name: 'Combo Shima Start FE43',
                    category: 'Combos Simples',
                    ingredients: 'Salmão e hot',
                    price: 49.9,
                    quantity: 20,
                    stock: 10,
                    images: [{ url: '/uploads/menu/combo-fe43.jpg', is_primary: true }],
                },
            ]

            // 1) Cardápio: fotos à esquerda no Monte seu Combo + lightbox em peça, combo e busca
            const cardapioPage = loadHtmlPage('html/cardapio.html', {
                apiUrl: mockServer.url,
                hash: '#monte_seu_combo',
            })
            await cardapioPage.waitFor(
                () => cardapioPage.document.querySelectorAll('#lista_pecas_unitarias article.peca__item').length === 3,
                { timeoutMs: 2500 }
            )

            const pecasCards = cardapioPage.document.querySelectorAll('#lista_pecas_unitarias article.peca__item')
            const pecaSushi = pecasCards.find((el) => el.dataset.unitId === '9431')
            assert.ok(pecaSushi, 'Card da peça Sushi deve existir')
            assert.equal(pecaSushi.children[0].className, 'peca__thumb-btn', 'Foto deve ficar à esquerda (primeiro filho)')
            assert.equal(pecaSushi.children[1].className, 'peca__info', 'Nome/preço devem ficar no meio (segundo filho)')
            assert.equal(pecaSushi.children[2].className, 'contador', 'Botões -/+ devem ficar à direita (terceiro filho)')
            const imgSushi = pecaSushi.querySelector('img.peca__thumb')
            assert.equal(imgSushi.getAttribute('src'), '../img/pecas/sushi.jpg', 'Peça sem foto própria deve usar mock da categoria Sushi')

            const pecaJoy = pecasCards.find((el) => el.dataset.unitId === '9432')
            const imgJoy = pecaJoy.querySelector('img.peca__thumb')
            assert.equal(imgJoy.getAttribute('src'), `${mockServer.url}/uploads/menu/unit-joy-fe43.jpg`, 'Peça com image_url válida deve carregar foto real da API')

            const pecaBad = pecasCards.find((el) => el.dataset.unitId === '9433')
            const imgBad = pecaBad.querySelector('img.peca__thumb')
            assert.equal(imgBad.getAttribute('src'), '../img/pecas/hot.jpg', 'image_url .svg insegura deve cair no mock seguro da categoria Hot')

            // Clique na miniatura da peça abre lightbox
            const lightbox = cardapioPage.document.querySelector('#modal_imagem_expandida')
            await pecaSushi.querySelector('.peca__thumb-btn').click()
            assert.equal(lightbox.open, true, 'Clicar na foto da peça deve expandir no lightbox')
            assert.equal(cardapioPage.document.querySelector('#lightbox_imagem').getAttribute('src'), '../img/pecas/sushi.jpg')
            assert.equal(cardapioPage.document.querySelector('#lightbox_titulo').textContent, 'Sushi Salmão FE43')
            // Fechar com Escape
            await lightbox.dispatchEvent({ type: 'keydown', key: 'Escape' }, cardapioPage.document)
            assert.equal(lightbox.open, false, 'Escape deve fechar o lightbox')

            // Clique na foto do combo abre lightbox e fecha pelo botão X
            const imgCombo = cardapioPage.document.querySelector('#combos_individuais article img')
            assert.ok(imgCombo && imgCombo.classList.contains('card__imagem--ampliavel'), 'Foto do combo deve ter classe .card__imagem--ampliavel')
            await imgCombo.click()
            assert.equal(lightbox.open, true)
            assert.equal(cardapioPage.document.querySelector('#lightbox_imagem').getAttribute('src'), `${mockServer.url}/uploads/menu/combo-fe43.jpg`)
            await cardapioPage.document.querySelector('#btn_fechar_lightbox').click()
            assert.equal(lightbox.open, false)

            // Busca: foto do resultado também expande no lightbox
            await cardapioPage.setInput('#buscaCardapio', 'Combo Shima Start FE43')
            await cardapioPage.waitFor(
                () => Boolean(cardapioPage.document.querySelector('#listaResultadosBusca article img')),
                { timeoutMs: 2500 }
            )
            const imgBusca = cardapioPage.document.querySelector('#listaResultadosBusca article img')
            assert.ok(imgBusca && imgBusca.classList.contains('card__imagem--ampliavel'))
            await imgBusca.click()
            assert.equal(lightbox.open, true)
            await lightbox.dispatchEvent({ type: 'click', target: lightbox }, cardapioPage.document)
            assert.equal(lightbox.open, false, 'Clique no fundo do lightbox deve fechá-lo')
            assert.equal(cardapioPage.document.querySelector('#lista_pecas_unitarias')._innerHTMLWrites, 0)

            // 2) Home (index.html): foto principal expande no lightbox sem quebrar cards de atalho
            const indexPage = loadHtmlPage('html/index.html', { apiUrl: mockServer.url })
            await indexPage.flushAsync(40)
            const imgHero = indexPage.document.querySelector('#imgHeroShima')
            const lbHome = indexPage.document.querySelector('#modal_imagem_expandida')
            assert.ok(imgHero && lbHome, 'Home deve expor #imgHeroShima e #modal_imagem_expandida')
            await imgHero.click()
            assert.equal(lbHome.open, true, 'Clique na foto principal da Home deve expandir no lightbox')
            await indexPage.document.querySelector('#btn_fechar_lightbox').click()
            assert.equal(lbHome.open, false)
            assert.equal(indexPage.document.querySelector('#cardCombinados').getAttribute('href'), 'cardapio.html#combos_individuais')

            // 3) Admin: upload de foto na edição de peça unitária (POST /units/:id/image/upload)
            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin FE43' }) },
            })
            await adminPage.waitFor(
                () => adminPage.document.querySelector('#adminConteudo')?.hidden === false,
                { timeoutMs: 2500 }
            )
            const tabUnidades = adminPage.document
                .querySelectorAll('.admin__tab')
                .find((el) => el.dataset.aba === 'unidades')
            assert.ok(tabUnidades, 'Aba Peças Unitárias deve existir')
            await tabUnidades.click()
            await adminPage.waitFor(
                () => adminPage.document.querySelectorAll('#listaUnidades article').length === 3,
                { timeoutMs: 2500 }
            )
            const cardAdminSushi = adminPage.document
                .querySelectorAll('#listaUnidades article')
                .find((el) => el.dataset.unitId === '9431')
            assert.ok(cardAdminSushi, 'Card da peça no Admin deve existir')
            await cardAdminSushi.click()
            await adminPage.flushAsync(30)
            assert.equal(adminPage.document.querySelector('#modalEditarUnidade').open, true)
            const fakeFileInput = adminPage.document.querySelector('#editUnidadeImageFile')
            fakeFileInput.files = [{ name: 'sushi.jpg', type: 'image/jpeg', size: 1200, arrayBuffer: async () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer }]
            await adminPage.submitForm('#formEditarUnidade')
            await adminPage.waitFor(
                () => mockServer.state.units.find((u) => u.id === 9431)?.image_url === '/uploads/menu/mock-unit-9431.jpg',
                { timeoutMs: 2500 }
            )
            assert.equal(
                mockServer.state.units.find((u) => u.id === 9431).image_url,
                '/uploads/menu/mock-unit-9431.jpg',
                'Upload de foto no modal de edição da peça deve salvar image_url no backend'
            )

            // 4) PDV: exibe miniatura da peça que possui foto real cadastrada (e omite para peça sem foto)
            mockServer.state.units.find((u) => u.id === 9433).image_url = null
            pdvPage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin FE43' }) },
            })
            await pdvPage.waitFor(() => pdvPage.document.querySelector('#pdvApp')?.hidden === false, { timeoutMs: 2500 })
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.setInput('#pdvCatalogoModalBusca', 'Sushi Salmão FE43')
            await pdvPage.flushAsync(50)
            const rowPdvSushi = pdvPage.document
                .querySelectorAll('#pdvDropdownItens .pdv__dropdown__row')
                .find((r) => r.textContent.includes('Sushi Salmão FE43'))
            assert.ok(rowPdvSushi, 'Peça deve aparecer no catálogo F3 do PDV')
            const imgPdvSushi = rowPdvSushi.querySelector('img.pdv-item-thumb')
            assert.ok(imgPdvSushi && imgPdvSushi.getAttribute('src').includes('/uploads/menu/mock-unit-9431.jpg'), 'PDV deve exibir a foto real cadastrada na peça')
            assert.equal(pdvPage.document.querySelector('#pdvDropdownItens')._innerHTMLWrites, 0)
        } finally {
            if (pdvPage) pdvPage.closeEventSources()
            mockServer.state.units = prevUnits
            mockServer.state.menuItems = prevMenus
        }
    })

    it('T-FE-44: Reformulação de Encomenda no PDV (toggle inline na Comanda, sem duplicata no F12, Salvar Encomenda sem caixa aberto, reset em Mesa, filtro Encomendas De Hoje/Próximas/Todas Ativas, SLA, Drawer e KDS janela 60 min)', async () => {
        const prevOrders = [...mockServer.state.orders]
        const prevCashRegs = [...mockServer.state.cashRegisters]
        const prevCashMovs = [...mockServer.state.cashMovements]
        const prevPrints = [...mockServer.state.sentPrints]
        mockServer.state.orders.length = 0
        mockServer.state.cashRegisters.length = 0
        mockServer.state.cashMovements.length = 0
        mockServer.state.sentPrints.length = 0

        const adminId = mockServer.state.nextId++
        const cpfAdmin = gerarCpfValido(44)
        mockServer.state.users.push({
            id: adminId,
            name: 'Admin Encomenda FE44',
            cpf: cpfAdmin,
            phone: '5527999994444',
            role: 'admin',
        })
        const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

        const cliId = mockServer.state.nextId++
        mockServer.state.users.push({
            id: cliId,
            name: 'Carla Encomenda FE44',
            cpf: null,
            phone: '27999444401',
            role: 'user',
        })

        let pdvPage = null
        try {
            // Semeia 3 encomendas para testar SLA, sub-filtros e KDS:
            // (a) Encomenda em +30 min (dentro da janela KDS de 60 min -> warn SLA, aparece no KDS)
            // (b) Encomenda em +3h (fora da janela KDS -> neutral SLA, fora do KDS)
            // (c) Encomenda atrasada há 15 min (late SLA, dentro do KDS)
            const nowMs = Date.now()
            const dtPlus30m = new Date(nowMs + 30 * 60 * 1000)
            const dtPlus3h = new Date(nowMs + 3 * 60 * 60 * 1000)
            const dtMinus15m = new Date(nowMs - 15 * 60 * 1000)

            const toBrtDate = (d) =>
                new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'America/Sao_Paulo',
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                }).format(d)

            mockServer.state.orders.push(
                {
                    id: 9441,
                    customer_id: cliId,
                    Customer: { id: cliId, name: 'Carla Encomenda FE44', phone: '27999444401' },
                    order_type: 'pickup',
                    status: 'Confirmado',
                    paid: false,
                    payment_method: 'Não confirmada',
                    total_amount: 49.9,
                    delivery_fee: 0,
                    is_preorder: true,
                    scheduled_for: dtPlus30m.toISOString(),
                    preorder_note: 'Chega em 30 min',
                    order_date: new Date(nowMs - 3600000).toISOString(),
                    createdAt: new Date(nowMs - 3600000).toISOString(),
                    order_items: [{ id: 1, menu_item_id: 1, quantity: 1, unit_price: 49.9, subtotal: 49.9, menuItem: { id: 1, name: 'Combo Salmão' } }],
                    unit_items: [],
                },
                {
                    id: 9442,
                    customer_id: cliId,
                    Customer: { id: cliId, name: 'Carla Encomenda FE44', phone: '27999444401' },
                    order_type: 'pickup',
                    status: 'Confirmado',
                    paid: false,
                    payment_method: 'Não confirmada',
                    total_amount: 38.0,
                    delivery_fee: 0,
                    is_preorder: true,
                    scheduled_for: dtPlus3h.toISOString(),
                    preorder_note: 'Mais tarde hoje',
                    order_date: new Date(nowMs - 3600000).toISOString(),
                    createdAt: new Date(nowMs - 3600000).toISOString(),
                    order_items: [{ id: 2, menu_item_id: 2, quantity: 1, unit_price: 38.0, subtotal: 38.0, menuItem: { id: 2, name: 'Yakisoba' } }],
                    unit_items: [],
                },
                {
                    id: 9443,
                    customer_id: cliId,
                    Customer: { id: cliId, name: 'Carla Encomenda FE44', phone: '27999444401' },
                    order_type: 'pickup',
                    status: 'Confirmado',
                    paid: false,
                    payment_method: 'Não confirmada',
                    total_amount: 29.5,
                    delivery_fee: 0,
                    is_preorder: true,
                    scheduled_for: dtMinus15m.toISOString(),
                    preorder_note: 'Atrasada 15 min',
                    order_date: new Date(nowMs - 7200000).toISOString(),
                    createdAt: new Date(nowMs - 7200000).toISOString(),
                    order_items: [{ id: 3, menu_item_id: 3, quantity: 1, unit_price: 29.5, subtotal: 29.5, menuItem: { id: 3, name: 'Temaki' } }],
                    unit_items: [],
                }
            )

            pdvPage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Encomenda FE44' }) },
            })
            await pdvPage.waitFor(() => pdvPage.document.querySelector('#pdvApp')?.hidden === false, { timeoutMs: 2500 })
            await pdvPage.flushAsync(120)

            // 1) Verifica que modal F12 (#modalPdvOpcoes) NÃO tem campos duplicados de encomenda
            const modalOpcoes = pdvPage.document.querySelector('#modalPdvOpcoes')
            assert.equal(modalOpcoes.querySelector('#pdvEncomenda'), null, 'Modal F12 não deve conter checkbox duplicado #pdvEncomenda')
            assert.equal(modalOpcoes.querySelector('#pdvEncomendaNota'), null, 'Modal F12 não deve conter nota duplicada #pdvEncomendaNota')

            // 2) Abre Comanda (F2): bloco inline existe para delivery/pickup, oculta e reseta ao mudar para dine_in (Mesa)
            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(60)
            assert.equal(pdvPage.document.querySelector('#pdvBlocoEncomendaSidebar').hidden, false)
            assert.equal(pdvPage.document.querySelector('#pdvCamposEncomendaBox').hidden, true)
            assert.equal(pdvPage.document.querySelector('#btnPdvSalvarEncomenda').hidden, true)

            // Clica em Encomenda -> revela data/hora/recado e botão Salvar Encomenda
            await pdvPage.document.querySelector('#btnPdvModoEncomenda').click()
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvCamposEncomendaBox').hidden, false)
            assert.equal(pdvPage.document.querySelector('#btnPdvSalvarEncomenda').hidden, false)

            // Muda para Mesa (dine_in) -> oculta bloco e volta para Para agora
            await pdvPage.setInput('#pdvModalidade', 'dine_in')
            await pdvPage.flushAsync(30)
            assert.equal(pdvPage.document.querySelector('#pdvBlocoEncomendaSidebar').hidden, true)
            assert.equal(pdvPage.document.querySelector('#pdvEncomenda').checked, false)
            assert.equal(pdvPage.document.querySelector('#btnPdvSalvarEncomenda').hidden, true)

            // Volta para Retirada (pickup), seleciona cliente, marca Encomenda para Amanhã 19:30, adiciona 1 item e salva com Caixa FECHADO
            await pdvPage.setInput('#pdvModalidade', 'pickup')
            await pdvPage.flushAsync(30)
            await pdvPage.setInput('#pdvBuscaCliente', 'Carla Encomenda FE44')
            await pdvPage.waitFor(
                () => pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item').length > 0,
                { timeoutMs: 2500 }
            )
            await pdvPage.document.querySelectorAll('#pdvResultadosCliente .admin__sugestao__item')[0].click()
            await pdvPage.flushAsync(50)

            await pdvPage.document.querySelector('#btnPdvModoEncomenda').click()
            await pdvPage.document.querySelector('#btnPdvEncomendaAmanha').click()
            const amanhaEsperado = toBrtDate(new Date(Date.now() + 24 * 60 * 60 * 1000))
            assert.equal(pdvPage.document.querySelector('#pdvEncomendaData').value, amanhaEsperado)
            await pdvPage.setInput('#pdvEncomendaHora', '19:30')
            await pdvPage.setInput('#pdvEncomendaNota', 'Aniversário da Ana')

            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.setInput('#pdvBuscaItem', 'Yakisoba')
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()
            await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()

            const qtdAntes = mockServer.state.orders.length
            await pdvPage.document.querySelector('#btnPdvSalvarEncomenda').click()
            await pdvPage.waitFor(() => mockServer.state.orders.length === qtdAntes + 1, { timeoutMs: 2500 })
            await pdvPage.flushAsync(120)

            const encomendaAmanha = mockServer.state.orders.at(-1)
            assert.equal(encomendaAmanha.is_preorder, true)
            assert.equal(encomendaAmanha.paid, false)
            assert.equal(encomendaAmanha.status, 'Confirmado')
            assert.equal(encomendaAmanha.preorder_note, 'Aniversário da Ana')
            assert.ok(encomendaAmanha.scheduled_for && encomendaAmanha.scheduled_for.includes('19:30'))
            assert.equal(
                mockServer.state.sentPrints.filter((p) => p.orderId === encomendaAmanha.id).length,
                0,
                'Salvar Encomenda não deve disparar auto-print'
            )

            // 3) Volta à lista de Pedidos / Delivery: "Hoje" não mostra encomenda de amanhã
            await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
            await pdvPage.flushAsync(120)
            assert.equal(
                pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${encomendaAmanha.id}"]`),
                null,
                'Aba Hoje não deve listar encomenda de amanhã'
            )

            // 4) Clica no KPI/botão Encomendas -> abre sub-filtro De Hoje | Próximas | Todas Ativas
            await pdvPage.document.querySelector('#btnPdvKpiEncomendas').click()
            await pdvPage.flushAsync(140)
            assert.equal(pdvPage.document.querySelector('#pdvSubfiltroEncomendas').hidden, false)

            // Sub-filtro Próximas -> exibe encomenda de amanhã com badge ENCOMENDA
            const btnProximas = pdvPage.document.querySelector('#pdvSubfiltroEncomendas [data-preorder-scope="upcoming"]')
            await btnProximas.click()
            await pdvPage.flushAsync(140)
            const rowAmanha = pdvPage.document.querySelector(`#pdvPedidosTabelaBody tr[data-order-id="${encomendaAmanha.id}"]`)
            assert.ok(rowAmanha, 'Próximas deve listar encomenda de amanhã')
            assert.ok(rowAmanha.textContent.includes('ENCOMENDA'))

            // Clicar na linha abre Drawer (#pdvDrawerEncomenda) com data/hora e recado
            await rowAmanha.click()
            await pdvPage.flushAsync(40)
            const drawerEnc = pdvPage.document.querySelector('#pdvDrawerEncomenda')
            assert.equal(drawerEnc.hidden, false)
            assert.ok(drawerEnc.textContent.includes('19:30'))
            assert.ok(drawerEnc.textContent.includes('Aniversário da Ana'))

            // Sub-filtro Todas Ativas -> confere os 3 estados de SLA (scheduled, warn, late)
            const btnTodasAtivas = pdvPage.document.querySelector('#pdvSubfiltroEncomendas [data-preorder-scope="active"]')
            await btnTodasAtivas.click()
            await pdvPage.flushAsync(140)
            const rowWarn = pdvPage.document.querySelector('#pdvPedidosTabelaBody tr[data-order-id="9441"]')
            const rowScheduled = pdvPage.document.querySelector('#pdvPedidosTabelaBody tr[data-order-id="9442"]')
            const rowLate = pdvPage.document.querySelector('#pdvPedidosTabelaBody tr[data-order-id="9443"]')
            assert.ok(rowWarn && rowWarn.querySelector('.sla-badge--warn'), 'Encomenda em 30 min deve exibir sla-badge--warn')
            assert.ok(rowScheduled && rowScheduled.querySelector('.sla-badge--scheduled'), 'Encomenda em 3h deve exibir sla-badge--scheduled')
            assert.ok(rowLate && rowLate.querySelector('.sla-badge--late'), 'Encomenda atrasada deve exibir sla-badge--late')

            // 5) KDS (Cozinha): encomenda em +30m (#9441) e atrasada (#9443) entram; +3h (#9442) e amanhã ficam de fora
            await pdvPage.document.querySelector('#btnNavPdvKds').click()
            await pdvPage.flushAsync(140)
            const kdsHtmlText = pdvPage.document.querySelector('#pdvViewKds').textContent
            assert.ok(kdsHtmlText.includes('#9441'), 'KDS deve exibir encomenda a 30 min do horário')
            assert.ok(kdsHtmlText.includes('#9443'), 'KDS deve exibir encomenda atrasada')
            assert.equal(kdsHtmlText.includes('#9442'), false, 'KDS deve ocultar encomenda Confirmado com > 60 min faltando')
            assert.equal(kdsHtmlText.includes(`#${encomendaAmanha.id}`), false, 'KDS deve ocultar encomenda de amanhã')

            // 6) Volta a Pedidos / Delivery -> Todas Ativas -> clica "Enviar p/ Preparo" na encomenda #9442 -> muda para Em preparo e entra no KDS
            await pdvPage.document.querySelector('#btnNavPdvPedidos').click()
            await pdvPage.flushAsync(120)
            const btnEnviarPrep9442 = pdvPage.document.querySelector('#pdvPedidosTabelaBody tr[data-order-id="9442"] button[data-acao-status]')
            assert.ok(btnEnviarPrep9442 && btnEnviarPrep9442.textContent.includes('Preparo'))
            await btnEnviarPrep9442.click()
            await pdvPage.flushAsync(140)
            const ord9442Atual = mockServer.state.orders.find((o) => o.id === 9442)
            assert.equal(ord9442Atual.status, 'Em preparo')

            await pdvPage.document.querySelector('#btnNavPdvKds').click()
            await pdvPage.flushAsync(140)
            assert.ok(
                pdvPage.document.querySelector('#pdvViewKds').textContent.includes('#9442'),
                'Após clicar em Enviar p/ Preparo, encomenda #9442 deve entrar imediatamente no KDS'
            )
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            if (pdvPage) pdvPage.closeEventSources()
            mockServer.state.orders = prevOrders
            mockServer.state.cashRegisters = prevCashRegs
            mockServer.state.cashMovements = prevCashMovs
            mockServer.state.sentPrints = prevPrints
        }
    })

    it('T-FE-45: Monte seu Combo exibe novas peças (flambados, Joy Camarão R$ 4,50 e Hot Camarão R$ 4,00 de 5 em 5) com as 7 fotos por categoria, lightbox e prioridade para image_url do Admin', async () => {
        const prevUnits = mockServer.state.units.map((u) => ({ ...u }))

        try {
            mockServer.state.units = [
                { id: 9451, category: 'Sushi', name: 'Sushi Salmão Flambado', price: 3.0, is_active: true, image_url: null },
                { id: 9452, category: 'Sashimi', name: 'Sashimi Peixe Branco Flambado', price: 4.2, is_active: true, image_url: null },
                { id: 9453, category: 'Joy', name: 'Joy Camarão', price: 4.5, is_active: true, image_url: null },
                { id: 9454, category: 'Hot', name: 'Hot Camarão', price: 4.0, is_active: true, image_url: null },
                { id: 9455, category: 'Maki', name: 'Maki Skin', price: 3.0, is_active: true, image_url: null },
                { id: 9456, category: 'Hot Especial', name: 'Hot Salmão Doritos', price: 4.1, is_active: true, image_url: null },
                { id: 9457, category: 'Joy', name: 'Joy Camarão', price: 4.5, is_active: true, image_url: '/uploads/menu/admin-joy-camarao.jpg' },
            ]

            const cardapioPage = loadHtmlPage('html/cardapio.html', {
                apiUrl: mockServer.url,
                hash: '#monte_seu_combo',
            })
            await cardapioPage.waitFor(
                () => cardapioPage.document.querySelectorAll('#lista_pecas_unitarias article.peca__item').length === 7,
                { timeoutMs: 2500 }
            )

            const cards = cardapioPage.document.querySelectorAll('#lista_pecas_unitarias article.peca__item')
            const byId = (id) => cards.find((el) => el.dataset.unitId === String(id))

            // 1) Peças sem image_url usam as 7 fotos padrão por categoria
            assert.equal(byId(9451).querySelector('img.peca__thumb').getAttribute('src'), '../img/pecas/sushi.jpg')
            assert.equal(byId(9452).querySelector('img.peca__thumb').getAttribute('src'), '../img/pecas/sashimi.jpg')
            assert.equal(byId(9453).querySelector('img.peca__thumb').getAttribute('src'), '../img/pecas/joy.jpg')
            assert.equal(byId(9454).querySelector('img.peca__thumb').getAttribute('src'), '../img/pecas/hot.jpg')
            assert.equal(byId(9455).querySelector('img.peca__thumb').getAttribute('src'), '../img/pecas/maki.jpg')
            assert.equal(byId(9456).querySelector('img.peca__thumb').getAttribute('src'), '../img/pecas/hot_especial.jpg')

            // 2) Foto real enviada pelo Admin continua tendo prioridade
            assert.equal(
                byId(9457).querySelector('img.peca__thumb').getAttribute('src'),
                `${mockServer.url}/uploads/menu/admin-joy-camarao.jpg`
            )

            // 3) Lightbox abre com a foto padrão da categoria Joy e subtítulo R$ 4,50 / un.
            const lightbox = cardapioPage.document.querySelector('#modal_imagem_expandida')
            await byId(9453).querySelector('.peca__thumb-btn').click()
            assert.equal(lightbox.open, true)
            assert.equal(cardapioPage.document.querySelector('#lightbox_imagem').getAttribute('src'), '../img/pecas/joy.jpg')
            assert.equal(cardapioPage.document.querySelector('#lightbox_titulo').textContent, 'Joy Camarão')
            assert.ok(cardapioPage.document.querySelector('#lightbox_subtitulo').textContent.includes('4,50'))
            await cardapioPage.document.querySelector('#btn_fechar_lightbox').click()
            assert.equal(lightbox.open, false)

            // 4) Hot Camarão avança de 5 em 5 (R$ 4,00 * 5 = R$ 20,00) e Joy Camarão de 1 em 1 (R$ 4,50) -> Total R$ 24,50
            const cardHotCamarao = byId(9454)
            const cardJoyCamarao = byId(9453)
            assert.ok(cardHotCamarao.textContent.includes('5 em 5'), 'Hot Camarão deve exibir aviso de 5 em 5 un.')
            assert.equal(cardJoyCamarao.textContent.includes('5 em 5'), false, 'Joy Camarão não deve exigir 5 em 5 un.')

            await cardHotCamarao.querySelector('.btn-mais').click()
            assert.equal(cardHotCamarao.querySelector('.contador span').textContent, '5')

            await cardJoyCamarao.querySelector('.btn-mais').click()
            assert.equal(cardJoyCamarao.querySelector('.contador span').textContent, '1')

            const textoTotal = cardapioPage.document.querySelector('.monte__resumo span').textContent
            assert.ok(textoTotal.includes('24,50'), `Total esperado com 24,50, recebeu: ${textoTotal}`)
            assert.equal(cardapioPage.document.querySelector('#lista_pecas_unitarias')._innerHTMLWrites, 0)
        } finally {
            mockServer.state.units = prevUnits
        }
    })

    it('T-FE-46: Cardápio exibe apenas geleias exclusivas no Big Hot (ocultando outros complementos), exige escolha quando há ativas, reflete pausa e libera Sem geleia se todas estiverem pausadas', async () => {
        const prevMenu = mockServer.state.menuItems.map((m) => ({ ...m }))
        const prevCatalog = mockServer.state.catalogOptions.map((o) => ({ ...o }))
        const prevOrders = mockServer.state.orders.slice()

        try {
            const bigHotId = 9461
            mockServer.state.menuItems = [
                ...prevMenu,
                {
                    id: bigHotId,
                    name: 'Big Hot',
                    category: 'Temaki',
                    price: 47.0,
                    stock: 30,
                    quantity: 1,
                    ingredients: 'Alga nori, arroz japonês, salmão, cream cheese, cebolinha e empanamento crocante frito',
                    images: [],
                    complement_groups: [],
                },
            ]

            // 1) Modal do Big Hot oculta complementos comuns (Cream cheese, Doritos, Gambei...) e mostra apenas as 3 geleias + Sem geleia
            const cardapioPage = loadHtmlPage('html/cardapio.html', {
                apiUrl: mockServer.url,
                hash: '#temaki',
            })
            await cardapioPage.waitFor(
                () => cardapioPage.document.querySelectorAll('#temaki article').some((el) => el.textContent.includes('Big Hot')),
                { timeoutMs: 2500 }
            )

            const cardBigHot = cardapioPage.document
                .querySelectorAll('#temaki article')
                .find((el) => el.textContent.includes('Big Hot'))
            assert.ok(cardBigHot, 'Card do Big Hot deve aparecer na seção Temaki')
            await cardBigHot.querySelector('button').click()

            const blocoExtrasPeca = cardapioPage.document.querySelector('#modal_adicionais_peca')
            assert.equal(blocoExtrasPeca.hidden, true, 'Complementos comuns devem ficar ocultos no Big Hot')
            assert.equal(blocoExtrasPeca.textContent.includes('Cream cheese'), false)
            assert.equal(blocoExtrasPeca.textContent.includes('Doritos'), false)

            const blocoBigHot = cardapioPage.document.querySelector('#modal_bighot_opcoes')
            assert.ok(blocoBigHot && blocoBigHot.hidden === false, 'Bloco exclusivo de geleia do Big Hot deve aparecer')
            const selGeleia = cardapioPage.document.querySelector('#bighot_geleia_select')
            assert.ok(selGeleia, 'Seletor #bighot_geleia_select deve existir no modal do Big Hot')
            const labelsOpcoes = Array.from(selGeleia.querySelectorAll('option')).map((o) => o.textContent)
            assert.ok(labelsOpcoes.some((t) => t.includes('Geleia de morango')))
            assert.ok(labelsOpcoes.some((t) => t.includes('Geleia de pimenta')))
            assert.ok(labelsOpcoes.some((t) => t.includes('Geleia de menta com hortelã')))
            assert.ok(labelsOpcoes.some((t) => t.includes('Sem geleia')))
            assert.equal(labelsOpcoes.some((t) => t.includes('Cream cheese') || t.includes('Doritos')), false)

            // 2) Tentar confirmar sem escolher bloqueia com aviso claro no modal
            await cardapioPage.document.querySelector('#confirmar_adicionais').click()
            assert.equal(cardapioPage.document.querySelector('#modal_adicionais_erro').hidden, false)
            assert.equal(JSON.parse(cardapioPage.localStorage.getItem('shima_carrinho') || '[]').length, 0)

            // 3) Seleciona Geleia de menta com hortelã e confirma no carrinho (R$ 47,00)
            const optMenta = mockServer.state.catalogOptions.find(
                (o) => o.type === 'big_hot_jelly' && o.name === 'Geleia de menta com hortelã'
            )
            await cardapioPage.setInput('#bighot_geleia_select', String(optMenta.id))
            await cardapioPage.document.querySelector('#confirmar_adicionais').click()

            const carrinho = JSON.parse(cardapioPage.localStorage.getItem('shima_carrinho') || '[]')
            assert.equal(carrinho.length, 1)
            assert.equal(carrinho[0].precoTotal, 47)
            assert.ok(
                carrinho[0].customizations.some(
                    (c) => c.customization_type === 'big_hot_jelly' && Number(c.option_id) === Number(optMenta.id)
                )
            )
            assert.equal(blocoBigHot._innerHTMLWrites, 0)

            // 4) Finaliza pedido no pagamento.html e confirma HTTP 201 no backend
            const cpfCli = gerarCpfValido(146)
            const cliId = mockServer.state.nextId++
            mockServer.state.users.push({
                id: cliId,
                name: 'Cliente Big Hot T46',
                password: 'SenhaBigHot46!',
                cpf: cpfCli,
                phone: '27999004646',
                role: 'user',
            })
            const tokenCli = mockServer.signJwt({ id: cliId, cpf: cpfCli, role: 'user' })
            const pagPage = loadHtmlPage('html/pagamento.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenCli },
                initialStorage: {
                    shima_usuario: JSON.stringify({ id: cliId, name: 'Cliente Big Hot T46' }),
                    shima_carrinho: JSON.stringify(carrinho),
                },
            })
            await pagPage.flushAsync(140)
            const radiosTipo = pagPage.document.querySelectorAll('input[name="tipo_pedido"]')
            for (const r of radiosTipo) {
                r.checked = r.value === 'pickup'
            }
            const radioPickup = radiosTipo.find((r) => r.value === 'pickup')
            if (radioPickup) {
                await radioPickup.dispatchEvent({ type: 'change' })
            }
            for (const r of pagPage.document.querySelectorAll('input[name="metodo_pagamento"]')) {
                r.checked = r.value === 'Dinheiro'
            }
            await pagPage.submitForm('#form_pagamento')
            await pagPage.flushAsync(160)

            const pedCriado = mockServer.state.orders.find((o) => Number(o.customer_id) === cliId)
            assert.ok(pedCriado, 'Pedido de Big Hot com Geleia de menta com hortelã deve ser salvo')
            assert.equal(Number(pedCriado.total_amount), 47.0)

            // 5) Pausar Geleia de morango remove ela das opções do modal
            const optMorango = mockServer.state.catalogOptions.find(
                (o) => o.type === 'big_hot_jelly' && o.name === 'Geleia de morango'
            )
            optMorango.is_active = false
            const cardapioPausado = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url, hash: '#temaki' })
            await cardapioPausado.waitFor(
                () => cardapioPausado.document.querySelectorAll('#temaki article').some((el) => el.textContent.includes('Big Hot')),
                { timeoutMs: 2500 }
            )
            await cardapioPausado.document
                .querySelectorAll('#temaki article')
                .find((el) => el.textContent.includes('Big Hot'))
                .querySelector('button')
                .click()
            const labelsPausado = Array.from(
                cardapioPausado.document.querySelectorAll('#bighot_geleia_select option')
            ).map((o) => o.textContent)
            assert.equal(labelsPausado.some((t) => t.includes('Geleia de morango')), false)
            assert.ok(labelsPausado.some((t) => t.includes('Geleia de menta com hortelã')))

            // 6) Pausar TODAS as geleias mantém o Big Hot disponível e adiciona como "Sem geleia"
            for (const o of mockServer.state.catalogOptions) {
                if (o.type === 'big_hot_jelly') o.is_active = false
            }
            const cardapioSemGeleias = loadHtmlPage('html/cardapio.html', { apiUrl: mockServer.url, hash: '#temaki' })
            await cardapioSemGeleias.waitFor(
                () => cardapioSemGeleias.document.querySelectorAll('#temaki article').some((el) => el.textContent.includes('Big Hot')),
                { timeoutMs: 2500 }
            )
            const cardSemGel = cardapioSemGeleias.document
                .querySelectorAll('#temaki article')
                .find((el) => el.textContent.includes('Big Hot'))
            assert.equal(cardSemGel.querySelector('button').disabled, false)
            await cardSemGel.querySelector('button').click()
            assert.ok(
                cardapioSemGeleias.document.querySelector('#modal_bighot_opcoes').textContent.includes('indisponíveis')
            )
            await cardapioSemGeleias.document.querySelector('#confirmar_adicionais').click()
            const carrinhoSem = JSON.parse(cardapioSemGeleias.localStorage.getItem('shima_carrinho') || '[]')
            assert.equal(carrinhoSem.length, 1)
            assert.ok(
                carrinhoSem[0].customizations.some(
                    (c) => c.customization_type === 'big_hot_jelly' && c.value === 'Sem geleia'
                )
            )
        } finally {
            mockServer.state.menuItems = prevMenu
            mockServer.state.catalogOptions = prevCatalog
            mockServer.state.orders = prevOrders
        }
    })

    it('T-FE-47: Admin gerencia Geleias do Big Hot (criar, editar, pausar e excluir) e PDV exibe apenas geleias ativas ao lançar Big Hot', async () => {
        const prevMenu = mockServer.state.menuItems.map((m) => ({ ...m }))
        const prevCatalog = mockServer.state.catalogOptions.map((o) => ({ ...o }))
        const prevOrders = mockServer.state.orders.slice()
        let pdvPage = null

        try {
            const bigHotId = 9471
            mockServer.state.menuItems = [
                ...prevMenu,
                {
                    id: bigHotId,
                    name: 'Big Hot',
                    category: 'Temaki',
                    price: 47.0,
                    stock: 25,
                    quantity: 1,
                    ingredients: 'Alga nori, arroz japonês, salmão, cream cheese, cebolinha',
                    images: [],
                    complement_groups: [],
                },
            ]

            const cpfAdmin = gerarCpfValido(147)
            const adminId = mockServer.state.nextId++
            mockServer.state.users.push({
                id: adminId,
                name: 'Admin Big Hot T47',
                password: 'SenhaAdmin47!',
                cpf: cpfAdmin,
                phone: '27999004747',
                role: 'admin',
            })
            const tokenAdmin = mockServer.signJwt({ id: adminId, cpf: cpfAdmin, role: 'admin' })

            // 1) Painel Admin -> aba Complementos exibe seção dedicada #listaOpcoesBigHotGeleia
            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Big Hot T47' }) },
            })
            await adminPage.flushAsync(160)

            const listaBigHotAdmin = adminPage.document.querySelector('#listaOpcoesBigHotGeleia')
            assert.ok(listaBigHotAdmin, 'Container #listaOpcoesBigHotGeleia deve existir no Admin')
            assert.ok(listaBigHotAdmin.textContent.includes('Geleia de morango'))
            assert.ok(listaBigHotAdmin.textContent.includes('Geleia de pimenta'))
            assert.ok(listaBigHotAdmin.textContent.includes('Geleia de menta com hortelã'))
            assert.equal(
                adminPage.document.querySelector('#listaOpcoesComplementosPeca').textContent.includes('menta com hortelã'),
                false,
                'Geleia de menta com hortelã não deve misturar com complementos gerais'
            )

            // Admin cria nova opção exclusiva do Big Hot (Geleia de maracujá, R$ 1,50)
            await adminPage.setInput('#catalogOptionType', 'big_hot_jelly')
            await adminPage.setInput('#catalogOptionName', 'Geleia de maracujá')
            await adminPage.setInput('#catalogOptionPrice', '1.50')
            await adminPage.setInput('#catalogOptionSortOrder', '4')
            await adminPage.submitForm('#formCatalogOption')
            await adminPage.flushAsync(140)
            assert.ok(
                mockServer.state.catalogOptions.some(
                    (o) => o.type === 'big_hot_jelly' && o.name === 'Geleia de maracujá' && Number(o.price) === 1.5
                )
            )
            assert.ok(listaBigHotAdmin.textContent.includes('Geleia de maracujá'))

            // Admin pausa Geleia de pimenta diretamente pelo botão Pausar do card
            const cardPimenta = Array.from(listaBigHotAdmin.querySelectorAll('article')).find((el) =>
                el.textContent.includes('Geleia de pimenta')
            )
            assert.ok(cardPimenta, 'Card de Geleia de pimenta deve existir no Admin')
            const btnPausarPimenta = Array.from(cardPimenta.querySelectorAll('button')).find(
                (b) => b.textContent.trim() === 'Pausar'
            )
            await btnPausarPimenta.click()
            await adminPage.flushAsync(140)
            assert.equal(
                mockServer.state.catalogOptions.find(
                    (o) => o.type === 'big_hot_jelly' && o.name === 'Geleia de pimenta'
                ).is_active,
                false
            )

            // Admin exclui a Geleia de maracujá recém-criada
            const cardMaracuja = Array.from(listaBigHotAdmin.querySelectorAll('article')).find((el) =>
                el.textContent.includes('Geleia de maracujá')
            )
            const btnExcluirMaracuja = Array.from(cardMaracuja.querySelectorAll('button')).find(
                (b) => b.textContent.trim() === 'Excluir'
            )
            await btnExcluirMaracuja.click()
            await adminPage.flushAsync(140)
            assert.equal(
                mockServer.state.catalogOptions.some(
                    (o) => o.type === 'big_hot_jelly' && o.name === 'Geleia de maracujá'
                ),
                false
            )
            assert.equal(listaBigHotAdmin._innerHTMLWrites, 0)

            // 2) PDV: buscar Big Hot oculta complementos comuns e exibe apenas geleias ativas + Sem geleia
            pdvPage = loadHtmlPage('html/pdv.html', {
                apiUrl: mockServer.url,
                initialCookies: { shima_access_token: tokenAdmin },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminId, name: 'Admin Big Hot T47' }) },
            })
            await pdvPage.flushAsync(160)

            await pdvPage.document.querySelector('#btnPdvNovoPedidoF2').click()
            await pdvPage.flushAsync(40)
            await pdvPage.setInput('#pdvModalidade', 'dine_in')
            await pdvPage.setInput('#pdvMesa', '7')
            await pdvPage.document.querySelector('#btnPdvProdutosF3').click()
            await pdvPage.setInput('#pdvBuscaItem', 'Big Hot')
            await pdvPage.flushAsync(40)
            await pdvPage.document.querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')[0].click()

            assert.equal(
                pdvPage.document.querySelector('#pdvItemComplementosSection').hidden,
                true,
                'Seção de complementos comuns deve ficar oculta no modal PDV do Big Hot'
            )
            assert.equal(
                pdvPage.document.querySelector('#pdvItemBigHotSection').hidden,
                false,
                'Seção de geleias do Big Hot deve aparecer no modal PDV'
            )
            const selPdvGeleia = pdvPage.document.querySelector('#pdvBigHotGeleiaSelect')
            assert.ok(selPdvGeleia, 'Seletor #pdvBigHotGeleiaSelect deve existir no modal PDV')
            const pdvOptTexts = Array.from(selPdvGeleia.querySelectorAll('option')).map((o) => o.textContent)
            assert.equal(
                pdvOptTexts.some((t) => t.includes('Geleia de pimenta')),
                false,
                'Geleia pausada pelo Admin não deve aparecer no PDV'
            )
            assert.ok(pdvOptTexts.some((t) => t.includes('Geleia de menta com hortelã')))
            assert.ok(pdvOptTexts.some((t) => t.includes('Sem geleia')))

            const optMenta = mockServer.state.catalogOptions.find(
                (o) => o.type === 'big_hot_jelly' && o.name === 'Geleia de menta com hortelã'
            )
            await pdvPage.setInput('#pdvBigHotGeleiaSelect', String(optMenta.id))
            await pdvPage.document.querySelector('#btnPdvItemConfirmar').click()
            await pdvPage.document.querySelector('#btnPdvSalvarMesaAberto').click()
            await pdvPage.flushAsync(160)

            const pedMesa7 = mockServer.state.orders.find((o) => String(o.table_number) === '7')
            assert.ok(pedMesa7, 'Pedido PDV de Big Hot na Mesa 7 deve ser salvo')
            assert.equal(Number(pedMesa7.total_amount), 47.0)
            assert.equal(pdvPage.document.querySelector('#pdvApp')._innerHTMLWrites, 0)
        } finally {
            if (pdvPage) pdvPage.closeEventSources()
            mockServer.state.menuItems = prevMenu
            mockServer.state.catalogOptions = prevCatalog
            mockServer.state.orders = prevOrders
        }
    })
})
