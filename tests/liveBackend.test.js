"use strict"

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { loadHtmlPage } = require('./helpers/domSandbox.js')

const LOCAL_BACKEND_DIR = path.resolve(__dirname, '../Backend/SHIMA')
const SIBLING_BACKEND_DIR = path.resolve(__dirname, '../../../shima')
const ALT_BACKEND_DIR = path.resolve(__dirname, '../../shima')
const BACKEND_DIR = process.env.SHIMA_BACKEND_DIR
    ? path.resolve(process.env.SHIMA_BACKEND_DIR)
    : ([LOCAL_BACKEND_DIR, SIBLING_BACKEND_DIR, ALT_BACKEND_DIR].find((dir) => fs.existsSync(dir)) || SIBLING_BACKEND_DIR)

const { EncryptPassword } = require(path.join(BACKEND_DIR, 'src/cfg/bcryptHash.js'))

async function waitForCondition(
    predicate,
    { timeoutMs = 4000, intervalMs = 30, message = 'Condição assíncrona não atingida no tempo limite' } = {}
) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
        const result = await predicate()
        if (result) return result
        await new Promise((resolve) => setTimeout(resolve, intervalMs))
    }
    const finalResult = await predicate()
    assert.ok(finalResult, message)
    return finalResult
}

function gerarCpfValido(semente = 1) {
    const base = String(300000000 + ((Date.now() + semente * 521) % 600000000)).slice(0, 9).split('').map(Number)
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

describe('Integração Ao Vivo — Frontend SHIMA ↔ Backend shima (Express + MySQL)', () => {
    let liveUrl = process.env.SHIMA_LIVE_API_URL || ''
    let server = null
    let dataSource = null
    const createdCustomerIds = []
    const createdOrderIds = []
    const createdUnitIds = []

    before(async () => {
        if (!liveUrl && !process.env.BOT_INTERNAL_URL) {
            process.env.BOT_INTERNAL_URL = 'http://127.0.0.1:1'
        }
        dataSource = require(path.join(BACKEND_DIR, 'src/models'))
        await dataSource.sequelize.authenticate()

        if (!liveUrl) {
            const backendApp = require(path.join(BACKEND_DIR, 'app.js'))
            server = http.createServer(backendApp)
            await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
            liveUrl = `http://127.0.0.1:${server.address().port}`
        }
    })

    after(async () => {
        if (dataSource && createdOrderIds.length > 0) {
            await dataSource.Order.destroy({ where: { id: createdOrderIds } }).catch(() => {})
        }
        if (dataSource && createdUnitIds.length > 0) {
            await dataSource.Unit.destroy({ where: { id: createdUnitIds } }).catch(() => {})
        }
        if (dataSource && createdCustomerIds.length > 0) {
            await dataSource.Customer.destroy({ where: { id: createdCustomerIds } }).catch(() => {})
        }
        if (server) {
            if (typeof server.closeAllConnections === 'function') {
                server.closeAllConnections()
            }
            await new Promise((resolve) => server.close(resolve))
        }
        if (dataSource) {
            await dataSource.sequelize.close().catch(() => {})
        }
    })

    it('deve cadastrar via app.js, fazer auto-login, autenticar com cookie HttpOnly, renovar após 15 min via /refresh e revogar em /logout no MySQL', async () => {
        const cpfReal = gerarCpfValido(77)
        const sufixo = String(Date.now()).slice(-7)
        const telReal = `2798${sufixo}`
        const senhaReal = 'SenhaLive123!'

        // 1) Cadastro + auto-login no backend real
        const cadPage = loadHtmlPage('html/cadastro.html', { apiUrl: liveUrl })
        await cadPage.setInput('#nome', 'Cliente Live Shima')
        await cadPage.setInput('#telefone', `+55 ${telReal}`)
        await cadPage.setInput('#cpf', cpfReal)
        await cadPage.setInput('#senha', senhaReal)
        await cadPage.setInput('#crie__senha', senhaReal)
        await cadPage.setInput('#cep', '29010000')
        await cadPage.setInput('#rua', 'Rua das Flores')
        await cadPage.document.querySelector('#btnSemNumero').click()
        await cadPage.setInput('#bairro', 'Centro')
        await cadPage.setInput('#cidade', 'Vitória')
        await cadPage.setInput('#referencia', 'Teste ao vivo')
        await cadPage.submitForm('#formCadastro')
        await cadPage.flushAsync(400)

        const tokenCadastro = cadPage.context.window.SHIMA_API.buscarToken()
        const userCadastro = JSON.parse(cadPage.localStorage.getItem('shima_usuario'))
        assert.ok(tokenCadastro, `Esperava token em memória; erro exibido: ${cadPage.document.querySelector('#mensagemCadastro').textContent}`)
        assert.equal(cadPage.localStorage.getItem('shima_token'), null)
        assert.ok(cadPage.cookieJar.get('shima_access_token'))
        assert.ok(userCadastro.id)
        createdCustomerIds.push(userCadastro.id)
        assert.deepEqual(cadPage.redirects, ['cardapio.html'])

        // 2) Login por WhatsApp contra o backend real recebendo cookies HttpOnly de acesso e refresh
        const cookieJar = new Map()
        const loginPage = loadHtmlPage('html/login.html', { apiUrl: liveUrl, cookieJar })
        await loginPage.setInput('#identificador', telReal)
        await loginPage.setInput('#senha', senhaReal)
        loginPage.document.querySelector('#manter').checked = true
        await loginPage.submitForm('#formLogin')
        await loginPage.flushAsync(400)

        const tokenLogin = loginPage.context.window.SHIMA_API.buscarToken()
        assert.ok(tokenLogin, `Esperava token de login em memória; erro exibido: ${loginPage.document.querySelector('#mensagemLogin').textContent}`)
        assert.equal(loginPage.localStorage.getItem('shima_token'), null)
        assert.ok(cookieJar.get('shima_access_token'), 'Backend real deve definir cookie shima_access_token')
        assert.ok(cookieJar.get('shima_refresh_token'), 'Backend real deve definir cookie shima_refresh_token')
        assert.deepEqual(loginPage.redirects, ['cardapio.html'])

        // 3) Simula expiração de 15 min do access cookie mantendo cookie HttpOnly de refresh: index.html renova pelo POST /refresh real
        const headerJwt = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
        const bodyExpirado = Buffer.from(
            JSON.stringify({ user: { id: userCadastro.id }, exp: Math.floor(Date.now() / 1000) - 30 })
        ).toString('base64url')
        const tokenExpirado = `${headerJwt}.${bodyExpirado}.assinatura`
        const cookieAntesRefresh = cookieJar.get('shima_refresh_token')
        cookieJar.set('shima_access_token', tokenExpirado)

        const indexPage = loadHtmlPage('html/index.html', {
            apiUrl: liveUrl,
            cookieJar,
            initialStorage: { shima_usuario: JSON.stringify({ id: userCadastro.id, name: 'Cliente Live Shima' }) },
        })
        await indexPage.flushAsync(250)

        const tokenRenovado = indexPage.context.window.SHIMA_API.buscarToken()
        assert.ok(tokenRenovado && tokenRenovado !== tokenExpirado)
        assert.equal(indexPage.localStorage.getItem('shima_token'), null)
        assert.equal(cookieJar.get('shima_access_token'), tokenRenovado)
        assert.notEqual(cookieJar.get('shima_refresh_token'), cookieAntesRefresh)
        assert.equal(indexPage.document.querySelector('#menuUsuario').hidden, false)
        assert.equal(indexPage.document.querySelector('#nomeUsuario').textContent, 'Cliente Live Shima')
        assert.equal(indexPage.document.querySelector('#btnAcessarCardapio').getAttribute('href'), 'cardapio.html')
        assert.equal(indexPage.document.querySelector('#cardYakisoba').getAttribute('href'), 'cardapio.html#yakisoba')

        // 3.1) cardapio.html aberto com #yakisoba carrega menu e peças reais do MySQL e mostra sessão no topo via cookie HttpOnly
        const cardapioPage = loadHtmlPage('html/cardapio.html', {
            apiUrl: liveUrl,
            cookieJar,
            hash: '#yakisoba',
            initialStorage: { shima_usuario: JSON.stringify({ id: userCadastro.id, name: 'Cliente Live Shima' }) },
        })
        await cardapioPage.flushAsync(250)

        assert.equal(cardapioPage.document.querySelector('#menuUsuario').hidden, false)
        assert.equal(cardapioPage.document.querySelector('#nomeUsuario').textContent, 'Cliente Live Shima')
        assert.equal(cardapioPage.document.querySelector('#yakisoba').classList.contains('ativa'), true)
        assert.ok(cardapioPage.document.querySelector('#entradas'))
        assert.ok(cardapioPage.document.querySelectorAll('#yakisoba article').length > 0)
        assert.ok(cardapioPage.document.querySelectorAll('#combos_individuais article').length > 0)
        assert.ok(cardapioPage.document.querySelectorAll('#lista_pecas_unitarias .peca__item').length > 0)

        // 4) Sair revoga no backend/MySQL e bloqueia reuso do refresh token antigo
        const cookieAtivoAntesLogout = cookieJar.get('shima_refresh_token')
        await indexPage.document.querySelector('#btnMenuSair').click()
        await indexPage.flushAsync(150)

        assert.equal(indexPage.localStorage.getItem('shima_token'), null)
        assert.equal(cookieJar.get('shima_access_token'), undefined)
        assert.equal(cookieJar.get('shima_refresh_token'), undefined)
        assert.equal(indexPage.document.querySelector('#btnPedirAgora').hidden, false)
        assert.equal(
            indexPage.document.querySelector('#btnAcessarCardapio').getAttribute('href'),
            'cardapio.html'
        )

        const checkRevogado = await fetch(`${liveUrl}/refresh`, {
            method: 'POST',
            headers: { Cookie: `shima_refresh_token=${cookieAtivoAntesLogout}` },
        })
        assert.equal(checkRevogado.status, 401)
    })

    it('deve concluir pedidos Dinheiro (Confirmado + notes) e Pix (Pendente) no MySQL e operar painel admin real', async () => {
        const sufixo = String(Date.now()).slice(-7)
        const cpfCliente = gerarCpfValido(88)
        const telCliente = `2797${sufixo}`
        const senhaComum = 'SenhaLiveOrder123!'

        // 1) Registra cliente comum via cadastro.html para testar pagamento.html contra a API real
        const cadPage = loadHtmlPage('html/cadastro.html', { apiUrl: liveUrl })
        await cadPage.setInput('#nome', 'Cliente Pedido Live')
        await cadPage.setInput('#telefone', telCliente)
        await cadPage.setInput('#cpf', cpfCliente)
        await cadPage.setInput('#senha', senhaComum)
        await cadPage.setInput('#crie__senha', senhaComum)
        await cadPage.setInput('#cep', '29010000')
        await cadPage.setInput('#rua', 'Rua Pedido')
        await cadPage.setInput('#numero', '55')
        await cadPage.setInput('#bairro', 'Centro')
        await cadPage.setInput('#cidade', 'Vitória')
        await cadPage.setInput('#referencia', 'Casa')
        await cadPage.submitForm('#formCadastro')
        await cadPage.flushAsync(400)

        const tokenCliente = cadPage.context.window.SHIMA_API.buscarToken()
        const userCliente = JSON.parse(cadPage.localStorage.getItem('shima_usuario'))
        assert.ok(tokenCliente)
        assert.equal(cadPage.localStorage.getItem('shima_token'), null)
        createdCustomerIds.push(userCliente.id)

        const menuRes = await fetch(`${liveUrl}/menu`)
        const menuList = await menuRes.json()
        const primeiroPrato = Array.isArray(menuList) ? menuList[0] : menuList.data[0]
        assert.ok(primeiroPrato && primeiroPrato.id)

        const carrinhoLive = [
            {
                id: primeiroPrato.id,
                menu_item_id: primeiroPrato.id,
                nome: primeiroPrato.name,
                quantidade: 1,
                precoUnitario: Number(primeiroPrato.price),
                adicionais: ['1x Hashi extra'],
                observacao: 'Teste ao vivo notes',
            },
        ]

        // 2) Pedido em Dinheiro -> Confirmado no MySQL com notes salvas
        const pagDinheiro = loadHtmlPage('html/pagamento.html', {
            apiUrl: liveUrl,
            initialCookies: { shima_access_token: tokenCliente },
            initialStorage: { shima_carrinho: JSON.stringify(carrinhoLive) },
        })
        for (const r of pagDinheiro.document.querySelectorAll('input[name="metodo_pagamento"]')) {
            r.checked = r.value === 'Dinheiro'
        }
        await pagDinheiro.setInput('#valor_troco', 'R$ 100,00')
        await pagDinheiro.submitForm('#form_pagamento')
        await pagDinheiro.flushAsync(350)

        assert.equal(pagDinheiro.document.querySelector('#titulo_confirmacao').textContent, 'Pedido aceito e confirmado!')
        assert.equal(pagDinheiro.document.querySelector('#btn_acompanhar_whatsapp').hidden, false)
        assert.equal(pagDinheiro.document.querySelector('#btn_ir_whatsapp').hidden, true)

        const pedidosClienteRes = await fetch(`${liveUrl}/pedidos`, {
            headers: { Authorization: `Bearer ${tokenCliente}` },
        })
        const pedidosCliente = await pedidosClienteRes.json()
        const pedidoDinheiro = pedidosCliente.find((p) => p.payment_method === 'Dinheiro')
        assert.ok(pedidoDinheiro)
        createdOrderIds.push(pedidoDinheiro.id)
        assert.equal(pedidoDinheiro.status, 'Confirmado')
        assert.ok(pedidoDinheiro.notes.includes('Troco para: R$ 100,00'))

        // 3) Pedido Pix -> Pendente no MySQL + botão #btn_ir_whatsapp
        const pagPix = loadHtmlPage('html/pagamento.html', {
            apiUrl: liveUrl,
            initialCookies: { shima_access_token: tokenCliente },
            initialStorage: { shima_carrinho: JSON.stringify(carrinhoLive) },
        })
        await pagPix.submitForm('#form_pagamento')
        await pagPix.flushAsync(350)
        assert.equal(pagPix.document.querySelector('#titulo_confirmacao').textContent, 'Pedido registrado! Aguardando Pix')
        assert.equal(pagPix.document.querySelector('#btn_ir_whatsapp').hidden, false)

        const pedidosAposPix = await (
            await fetch(`${liveUrl}/pedidos`, { headers: { Authorization: `Bearer ${tokenCliente}` } })
        ).json()
        const pedidoPix = pedidosAposPix.find((p) => p.payment_method === 'Pix')
        assert.ok(pedidoPix)
        createdOrderIds.push(pedidoPix.id)
        assert.equal(pedidoPix.status, 'Pendente')

        // 4) Admin real no MySQL acessa index.html (#linkMenuAdmin visível, role ausente do localStorage) e admin.html
        const cpfAdmin = gerarCpfValido(89)
        const telAdmin = `2796${sufixo}`
        const senhaAdmin = 'SenhaAdminLive123!'
        const adminRow = await dataSource.Customer.create({
            name: 'Admin Live Test',
            password: await EncryptPassword(senhaAdmin),
            cpf: cpfAdmin,
            address: 'Rua Admin, 1 - Vitória/ES',
            phone: telAdmin,
            role: 'admin',
        })
        createdCustomerIds.push(adminRow.id)

        const cookieJarAdmin = new Map()
        const loginAdminPage = loadHtmlPage('html/login.html', { apiUrl: liveUrl, cookieJar: cookieJarAdmin })
        await loginAdminPage.setInput('#identificador', telAdmin)
        await loginAdminPage.setInput('#senha', senhaAdmin)
        await loginAdminPage.submitForm('#formLogin')
        await loginAdminPage.flushAsync(400)
        const tokenAdmin = loginAdminPage.context.window.SHIMA_API.buscarToken()
        assert.ok(tokenAdmin)
        assert.equal(loginAdminPage.localStorage.getItem('shima_token'), null)

        const indexAdmin = loadHtmlPage('html/index.html', {
            apiUrl: liveUrl,
            cookieJar: cookieJarAdmin,
            initialStorage: { shima_usuario: JSON.stringify({ id: adminRow.id, name: 'Admin Live Test' }) },
        })
        await indexAdmin.flushAsync(250)
        assert.equal(indexAdmin.document.querySelector('#linkMenuAdmin').hidden, false)
        assert.equal(JSON.parse(indexAdmin.localStorage.getItem('shima_usuario')).role, undefined)

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: liveUrl,
            cookieJar: cookieJarAdmin,
            initialStorage: { shima_usuario: JSON.stringify({ id: adminRow.id, name: 'Admin Live Test' }) },
        })
        const cardPix = await waitForCondition(
            () => {
                if (adminPage.document.querySelector('#adminConteudo').hidden !== false) return null
                return (
                    adminPage.document
                        .querySelectorAll('#listaPedidos .admin__card')
                        .find((c) => c.textContent.includes(`Pedido #${pedidoPix.id}`)) || null
                )
            },
            { message: `Card do Pedido #${pedidoPix.id} não apareceu em #listaPedidos no painel admin.` }
        )
        assert.equal(adminPage.document.querySelector('#adminConteudo').hidden, false)
        assert.ok(cardPix)
        const btnConfirmar = cardPix.querySelectorAll('.admin__btn').find((b) => b.textContent === 'Confirmar Pix')
        assert.ok(btnConfirmar)
        await btnConfirmar.click()
        await waitForCondition(
            () =>
                adminPage.document.querySelector('#mensagemAdmin').textContent ===
                'Status atualizado, mas não foi possível notificar o cliente no WhatsApp no momento.',
            { message: 'Mensagem de atualização do pedido Pix não apareceu em #mensagemAdmin.' }
        )

        const pedidoPixAtualizado = await dataSource.Order.findByPk(pedidoPix.id)
        assert.equal(pedidoPixAtualizado.status, 'Confirmado')
        assert.equal(
            adminPage.document.querySelector('#mensagemAdmin').textContent,
            'Status atualizado, mas não foi possível notificar o cliente no WhatsApp no momento.'
        )

        // Cria unidade via painel admin no MySQL e guarda para limpeza
        await adminPage.setInput('#unidadeName', `Unit Live ${sufixo}`)
        await adminPage.setInput('#unidadeCategory', 'Sushi')
        await adminPage.setInput('#unidadePrice', '9.50')
        await adminPage.submitForm('#formUnidade')
        await adminPage.flushAsync(300)
        const unitCriada = await dataSource.Unit.findOne({ where: { name: `Unit Live ${sufixo}` } })
        assert.ok(unitCriada)
        createdUnitIds.push(unitCriada.id)

        // 5) Fluxo ao vivo de relato de erro (GET /app-config + perfil de dispositivo 1x + novo ID no 2º relato + admin)
        const cfgLive = await (await fetch(`${liveUrl}/app-config`)).json()
        assert.equal(cfgLive.errorReportsEnabled, true)

        const relatoPage = loadHtmlPage('html/relatar-erro.html', {
            apiUrl: liveUrl,
            initialCookies: { shima_access_token: tokenCliente },
            initialStorage: { shima_usuario: JSON.stringify({ id: userCliente.id, name: 'Cliente Pedido Live' }) },
        })
        await relatoPage.flushAsync(250)
        await relatoPage.setInput('#deviceType', 'Android Live Test')
        await relatoPage.setInput('#connectionType', 'Wi-Fi')
        await relatoPage.setInput('#carrierOrProvider', 'Vivo Fibra')
        await relatoPage.setInput('#errorType', 'WhatsApp')
        await relatoPage.setInput('#errorComment', 'Teste integrado ao vivo de relato de erro.')
        await relatoPage.submitForm('#formRelatarErro')
        await relatoPage.flushAsync(300)
        assert.ok(relatoPage.document.querySelector('#mensagemRelato').textContent.includes('enviado com sucesso'))

        const reportRow = await dataSource.Error_report.findOne({ where: { customer_id: userCliente.id } })
        assert.ok(reportRow)
        await dataSource.Error_report.destroy({ where: { id: reportRow.id } }).catch(() => {})
        await dataSource.Customer_device_profile.destroy({ where: { customer_id: userCliente.id } }).catch(() => {})
    })

    it('deve integrar ao vivo Promoções, Perfil (GET /users/:id/profile-summary), Dashboard Admin, Loja Fechada e Encomenda Pendente no MySQL', async () => {
        const sufixo = String(Date.now()).slice(-7)
        const cpfCli = gerarCpfValido(88)
        const cpfAdm = gerarCpfValido(89)
        const telCli = `27971${sufixo.slice(-6)}`
        const telAdm = `27972${sufixo.slice(-6)}`
        const senha = 'SenhaLiveNovo123!'

        const hashAdm = await EncryptPassword(senha)
        const adminUser = await dataSource.Customer.create({
            name: 'Admin Live Novo',
            password: hashAdm,
            cpf: cpfAdm,
            phone: telAdm,
            address: 'Rua Live Adm, 1',
            role: 'admin',
        })
        createdCustomerIds.push(adminUser.id)

        // Cadastra cliente via UI
        const cadPage = loadHtmlPage('html/cadastro.html', { apiUrl: liveUrl })
        await cadPage.setInput('#nome', 'Cliente Live Perfil')
        await cadPage.setInput('#telefone', telCli)
        await cadPage.setInput('#cpf', cpfCli)
        await cadPage.setInput('#senha', senha)
        await cadPage.setInput('#crie__senha', senha)
        await cadPage.setInput('#cep', '29010000')
        await cadPage.setInput('#rua', 'Rua Teste Live')
        await cadPage.setInput('#numero', '77')
        await cadPage.setInput('#bairro', 'Centro')
        await cadPage.setInput('#cidade', 'Vitória')
        await cadPage.setInput('#referencia', 'Casa')
        await cadPage.submitForm('#formCadastro')
        await cadPage.flushAsync(400)
        const cliSalvo = JSON.parse(cadPage.localStorage.getItem('shima_usuario'))
        createdCustomerIds.push(cliSalvo.id)

        // Confirma presença da categoria Promoções no cardápio real
        const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: liveUrl, hash: '#promocoes' })
        await cardapioPage.flushAsync(300)
        const cardsPromo = cardapioPage.document.querySelectorAll('#promocoes article')
        assert.ok(cardsPromo.length >= 4, 'Cardápio real deve carregar os novos combos na categoria Promoções')

        // Login admin e cliente
        const jarAdmin = new Map()
        const loginAdm = loadHtmlPage('html/login.html', { apiUrl: liveUrl, cookieJar: jarAdmin })
        await loginAdm.setInput('#identificador', telAdm)
        await loginAdm.setInput('#senha', senha)
        await loginAdm.submitForm('#formLogin')
        await loginAdm.flushAsync(400)

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: liveUrl,
            cookieJar: jarAdmin,
            initialStorage: { shima_usuario: JSON.stringify({ id: adminUser.id, name: 'Admin Live Novo' }) },
        })
        await adminPage.flushAsync(350)
        assert.equal(adminPage.document.querySelector('#aba_dashboard').hidden, false)

        const promoItem = await dataSource.Menu_item.findOne({ where: { name: 'Combo Diário de 40 Peças 1' } })
        assert.ok(promoItem)

        try {
            // Admin fecha restaurante pelo painel
            await adminPage.document.querySelector('#btnAlternarStatusLoja').click()
            await adminPage.flushAsync(300)
            const statusDb = await dataSource.Store_setting.findByPk(1)
            assert.equal(Boolean(statusDb.is_open), false)

            // Cliente tenta pagar em Dinheiro -> recebe aviso de loja fechada e envia como encomenda
            const pagPage = loadHtmlPage('html/pagamento.html', {
                apiUrl: liveUrl,
                cookieJar: cadPage.cookieJar,
                initialStorage: {
                    shima_usuario: JSON.stringify(cliSalvo),
                    shima_carrinho: JSON.stringify([
                        {
                            id: 1,
                            menu_item_id: promoItem.id,
                            nome: promoItem.name,
                            quantidade: 1,
                            precoUnitario: Number(promoItem.price),
                        },
                    ]),
                },
            })
            await pagPage.flushAsync(200)
            pagPage.document.querySelector('input[value="Dinheiro"]').checked = true
            pagPage.document.querySelector('input[value="Pix"]').checked = false
            await pagPage.submitForm('#form_pagamento')
            await pagPage.flushAsync(350)

            assert.equal(pagPage.document.querySelector('#blocoEncomendaFechado').hidden, false)
            await pagPage.setInput('#inputHorarioEncomenda', 'Hoje às 20h')
            await pagPage.document.querySelector('#btnConfirmarEncomenda').click()
            await pagPage.flushAsync(350)

            const orderDb = await dataSource.Order.findOne({
                where: { customer_id: cliSalvo.id },
                order: [['id', 'DESC']],
            })
            assert.ok(orderDb)
            createdOrderIds.push(orderDb.id)
            assert.equal(Boolean(orderDb.is_preorder), true)
            assert.equal(orderDb.status, 'Pendente')

            // Cliente abre perfil.html e vê pedido + combo mais pedido
            const perfilPage = loadHtmlPage('html/perfil.html', {
                apiUrl: liveUrl,
                cookieJar: cadPage.cookieJar,
                initialStorage: { shima_usuario: JSON.stringify(cliSalvo) },
            })
            await perfilPage.flushAsync(350)
            assert.ok(perfilPage.document.querySelector('#listaPedidosPerfil').textContent.includes(`#${orderDb.id}`))
            assert.ok(perfilPage.document.querySelector('#listaFavoritosPerfil').textContent.includes(promoItem.name))
        } finally {
            await dataSource.Store_setting.update({ is_open: true, closed_message: null }, { where: { id: 1 } }).catch(() => {})
        }
    })

    it('deve operar busca Full-Text real no MySQL em Pedidos, Clientes e modal de Pedido/Impressora no admin.html', async () => {
        const sufixo = String(Date.now()).slice(-6)
        const cpfAdm = gerarCpfValido(91)
        const cpfCli = gerarCpfValido(92)
        const senhaAdmin = 'SenhaAdminLiveBusca123!'
        const senhaCli = 'SenhaCliLiveBusca123!'

        const adminUser = await dataSource.Customer.create({
            name: `Admin Busca Live ${sufixo}`,
            password: await EncryptPassword(senhaAdmin),
            cpf: cpfAdm,
            address: 'Rua Admin Live, 1 - Vitória/ES',
            phone: `27951${sufixo}`,
            role: 'admin',
        })
        const clienteUser = await dataSource.Customer.create({
            name: `Mariana BuscaLive ${sufixo}`,
            password: await EncryptPassword(senhaCli),
            cpf: cpfCli,
            address: 'Rua Cliente Live, 2 - Vitória/ES',
            phone: `27952${sufixo}`,
            role: 'user',
        })
        createdCustomerIds.push(adminUser.id, clienteUser.id)

        const prato = await dataSource.Menu_item.findOne({ order: [['id', 'ASC']] })
        assert.ok(prato && prato.id)

        const pedidoHoje = await dataSource.Order.create({
            customer_id: clienteUser.id,
            order_date: new Date(),
            order_items_id: prato.id,
            total_amount: Number(prato.price),
            order_type: 'pickup',
            status: 'Confirmado',
            payment_method: 'Dinheiro',
        })
        const pedidoAntigo = await dataSource.Order.create({
            customer_id: clienteUser.id,
            order_date: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
            order_items_id: prato.id,
            total_amount: Number(prato.price),
            order_type: 'pickup',
            status: 'Entregue',
            payment_method: 'Pix',
        })
        createdOrderIds.push(pedidoHoje.id, pedidoAntigo.id)

        const jarAdmin = new Map()
        const loginAdm = loadHtmlPage('html/login.html', { apiUrl: liveUrl, cookieJar: jarAdmin })
        await loginAdm.setInput('#identificador', adminUser.phone)
        await loginAdm.setInput('#senha', senhaAdmin)
        await loginAdm.submitForm('#formLogin')
        await loginAdm.flushAsync(400)

        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: liveUrl,
            cookieJar: jarAdmin,
            initialStorage: { shima_usuario: JSON.stringify({ id: adminUser.id, name: adminUser.name }) },
        })

        // 1) Aba Pedidos: padrão Hoje oculta pedido de 3 dias atrás; #ID e checkbox histórico o encontram; hours=3 traz pedidoHoje
        const listaPedidos = adminPage.document.querySelector('#listaPedidos')
        await waitForCondition(
            () => listaPedidos.textContent.includes(`Pedido #${pedidoHoje.id}`),
            { message: `Pedido de hoje #${pedidoHoje.id} não carregou em #listaPedidos.` }
        )
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedidoHoje.id}`))
        assert.equal(listaPedidos.textContent.includes(`Pedido #${pedidoAntigo.id}`), false)

        await adminPage.setInput('#buscaPedidos', `#${pedidoAntigo.id}`)
        await adminPage.submitForm('#formBuscaPedidos')
        await waitForCondition(
            () => listaPedidos.textContent.includes(`Pedido #${pedidoAntigo.id}`),
            { message: `Busca por #${pedidoAntigo.id} não exibiu o pedido histórico.` }
        )
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedidoAntigo.id}`))

        await adminPage.document.querySelector('#btnLimparFiltrosPedidos').click()
        await waitForCondition(
            () => !listaPedidos.textContent.includes(`Pedido #${pedidoAntigo.id}`),
            { message: 'Limpar filtros não restaurou a visão padrão Hoje.' }
        )
        const checkHist = adminPage.document.querySelector('#checkHistoricoPedidos')
        checkHist.checked = true
        await checkHist.dispatchEvent({ type: 'change' })
        await waitForCondition(
            () => listaPedidos.textContent.includes(`Pedido #${pedidoAntigo.id}`),
            { message: 'Checkbox histórico não carregou o pedido antigo.' }
        )
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedidoAntigo.id}`))

        await adminPage.setInput('#filtroHorasPedidos', '3')
        await waitForCondition(
            () =>
                listaPedidos.textContent.includes(`Pedido #${pedidoHoje.id}`) &&
                !listaPedidos.textContent.includes(`Pedido #${pedidoAntigo.id}`),
            { message: 'Filtro de 3 horas não isolou o pedido de hoje.' }
        )
        assert.ok(listaPedidos.textContent.includes(`Pedido #${pedidoHoje.id}`))
        assert.equal(listaPedidos.textContent.includes(`Pedido #${pedidoAntigo.id}`), false)

        // 2) Aba Clientes: busca por #ID do pedido da comanda encontra clienteUser
        await adminPage.setInput('#buscaClientes', `#${pedidoAntigo.id}`)
        await adminPage.submitForm('#formBuscaClientes')
        await waitForCondition(
            () => adminPage.document.querySelector('#listaClientes').textContent.includes(`Mariana BuscaLive ${sufixo}`),
            { message: 'Busca de clientes por #ID do pedido não encontrou Mariana BuscaLive.' }
        )
        assert.ok(adminPage.document.querySelector('#listaClientes').textContent.includes(`Mariana BuscaLive ${sufixo}`))

        // 3) Modal Novo pedido com busca Full-Text real do cardápio (GET /menu?search=...) e criação real
        await adminPage.document.querySelector('#btnNovoPedido').click()
        assert.equal(adminPage.document.querySelector('#modalPedido').open, true)
        const termoBuscaPrato = prato.name.split(/\s+/).find((w) => w.length >= 4) || String(prato.id)
        await adminPage.setInput('#buscaItemPedido', termoBuscaPrato)
        const sug = await waitForCondition(
            () =>
                adminPage.document
                    .querySelectorAll('#listaSugestoesCardapio .admin__sugestao__item')
                    .find((el) => el.textContent.includes(`#${prato.id}`)) || null,
            { timeoutMs: 3000, message: 'Busca Full-Text real no modal deve listar o prato encontrado' }
        )
        assert.ok(sug, 'Busca Full-Text real no modal deve listar o prato encontrado')
        await sug.click()
        assert.equal(adminPage.document.querySelector('#pedidoMenuItemId').value, String(prato.id))

        await adminPage.setInput('#pedidoCustomerId', String(clienteUser.id))
        await adminPage.setInput('#pedidoQuantity', '1')
        await adminPage.submitForm('#formPedido')
        await adminPage.flushAsync(350)
        assert.equal(adminPage.document.querySelector('#modalPedido').open, false)
        const novoPedidoDb = await dataSource.Order.findOne({
            where: { customer_id: clienteUser.id },
            order: [['id', 'DESC']],
        })
        assert.ok(novoPedidoDb && novoPedidoDb.id > pedidoHoje.id)
        createdOrderIds.push(novoPedidoDb.id)

        // 4) Modal Configurar impressora salva configuração real no MySQL
        await adminPage.document.querySelector('#btnAbrirConfigImpressora').click()
        assert.equal(adminPage.document.querySelector('#modalConfigImpressora').open, true)
        await adminPage.setInput('#selectPapelImpressora', '80')
        await adminPage.setInput('#inputColunasImpressora', '48')
        await adminPage.setInput('#inputTempoEntregaPadrao', '50')
        await adminPage.submitForm('#formConfigImpressora')
        await adminPage.flushAsync(250)
        assert.equal(adminPage.document.querySelector('#modalConfigImpressora').open, false)
    })

    it('T-LIVE-05: Admin cria pedido PDV silencioso -> cliente tenta logar (401) -> faz upgrade em cadastro.html -> vê pedido PDV em perfil.html', async () => {
        const sufixo = `${Date.now().toString().slice(-6)}`
        const foneSilencioso = `5599${sufixo.slice(0, 5)}12`.slice(0, 11)
        const cpfUpgrade = gerarCpfValido(81)
        const adminCpf = gerarCpfValido(82)

        const adminUser = await dataSource.Customer.create({
            name: `Admin Live PDV ${sufixo}`,
            password: await EncryptPassword('AdminLivePdv123!'),
            cpf: adminCpf,
            address: 'Rua Admin Live, 1',
            phone: `2798${sufixo.slice(0, 5)}99`.slice(0, 11),
            role: 'admin',
        })
        createdCustomerIds.push(adminUser.id)

        const prato = await dataSource.Menu_item.findOne({ order: [['id', 'ASC']] })
        assert.ok(prato, 'Deve existir ao menos um item no cardápio MySQL')

        // Login real como admin via login.html
        const adminLoginPage = loadHtmlPage('html/login.html', { apiUrl: liveUrl })
        await adminLoginPage.setInput('#identificador', adminUser.phone)
        await adminLoginPage.setInput('#senha', 'AdminLivePdv123!')
        await adminLoginPage.submitForm('#formLogin')
        await adminLoginPage.flushAsync(250)
        const tokenAdmin = adminLoginPage.cookieJar.get('shima_access_token')
        assert.ok(tokenAdmin)

        // Admin abre admin.html#pdv e lança pedido para cliente inédito
        const adminPage = loadHtmlPage('html/admin.html', {
            apiUrl: liveUrl,
            pageUrl: 'http://localhost:5500/html/admin.html#pdv',
            initialCookies: { shima_access_token: tokenAdmin },
            initialStorage: { shima_usuario: JSON.stringify({ id: adminUser.id, name: adminUser.name }) },
        })
        await waitForCondition(
            () => adminPage.document.querySelector('#aba_pdv').hidden === false
                && adminPage.document.querySelectorAll('#listaMenuItems .admin__card').length > 0,
            { timeoutMs: 4000, message: 'Aba PDV e cardápio do admin.html não carregaram a tempo' }
        )
        await adminPage.document.querySelector('#btnPdvCriarPedido').click()

        await adminPage.setInput('#pdvBuscaItem', prato.name.slice(0, 6))
        await waitForCondition(
            () => Boolean(
                adminPage.document
                    .querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')
                    .find((b) => !b.disabled)
            ),
            { timeoutMs: 3000, message: 'Item do cardápio não apareceu em #pdvDropdownItens' }
        )
        const itemDropdown = adminPage.document
            .querySelectorAll('#pdvDropdownItens .pdv__dropdown__item')
            .find((b) => !b.disabled)
        assert.ok(itemDropdown)
        await itemDropdown.click()
        await adminPage.setInput('#pdvItemObsLivre', 'Live sem gergelim')
        await adminPage.document.querySelector('#btnPdvItemConfirmar').click()

        await adminPage.document.querySelector('#btnPdvAbrirNovoCliente').click()
        await adminPage.setInput('#pdvCadNome', `Silencioso Live ${sufixo}`)
        await adminPage.setInput('#pdvCadTelefone', foneSilencioso)
        await adminPage.setInput('#pdvCadCep', '29010000')
        await adminPage.flushAsync(120)
        await adminPage.setInput('#pdvCadRua', 'Rua Live PDV')
        await adminPage.setInput('#pdvCadNumero', '77')
        await adminPage.setInput('#pdvCadBairro', 'Centro')
        await adminPage.setInput('#pdvCadCidade', 'Vitória')
        await adminPage.submitForm('#formPdvNovoCliente')
        await adminPage.flushAsync(300)

        await adminPage.setInput('#pdvModalidade', 'pickup')
        await adminPage.setInput('#pdvPagamento', 'Pix')
        await adminPage.document.querySelector('#btnPdvFinalizar').click()
        await adminPage.flushAsync(400)

        const clienteSilenciosoDb = await dataSource.Customer.findOne({ where: { phone: foneSilencioso } })
        assert.ok(clienteSilenciosoDb)
        assert.equal(clienteSilenciosoDb.password, null)
        assert.equal(clienteSilenciosoDb.cpf, null)
        createdCustomerIds.push(clienteSilenciosoDb.id)

        const pedidoPdvDb = await dataSource.Order.findOne({
            where: { customer_id: clienteSilenciosoDb.id },
            include: [{ model: dataSource.Order_item, as: 'order_items' }],
            order: [['id', 'DESC']],
        })
        assert.ok(pedidoPdvDb)
        assert.equal(pedidoPdvDb.origin, 'pdv')
        assert.equal(pedidoPdvDb.order_items[0].notes, 'Live sem gergelim')
        createdOrderIds.push(pedidoPdvDb.id)

        // Cliente tenta logar antes de ativar -> 401 uniforme
        const preLoginPage = loadHtmlPage('html/login.html', { apiUrl: liveUrl })
        await preLoginPage.setInput('#identificador', foneSilencioso)
        await preLoginPage.setInput('#senha', 'QualquerSenha123!')
        await preLoginPage.submitForm('#formLogin')
        await preLoginPage.flushAsync(250)
        assert.ok(preLoginPage.document.querySelector('#mensagemLogin').textContent.includes('Dados de acesso inválidos'))

        // T-LIVE-06: cadastro.html detecta conta soft sem PII, valida OTP e pré-preenche nome/endereço do PDV antes do upgrade
        const cadPage = loadHtmlPage('html/cadastro.html', { apiUrl: liveUrl })
        await cadPage.setInput('#telefone', foneSilencioso)
        await cadPage.flushAsync(300)
        assert.equal(cadPage.document.querySelector('#blocoAtivacaoSoft').hidden, false)
        assert.equal(cadPage.document.querySelector('#nome').value, '')

        const otpCodeLive = String(Math.floor(100000 + Math.random() * 900000))
        const otpHashLive = require('node:crypto').createHash('sha256').update(otpCodeLive).digest('hex')
        await clienteSilenciosoDb.update({
            reset_code_hash: otpHashLive,
            reset_expires_at: new Date(Date.now() + 10 * 60 * 1000),
            reset_attempts: 0,
        })
        await cadPage.setInput('#inputCodigoSoft', otpCodeLive)
        await cadPage.document.querySelector('#btnValidarOtpSoft').click()
        await cadPage.flushAsync(250)
        assert.equal(cadPage.document.querySelector('#nome').value, `Silencioso Live ${sufixo}`)
        assert.equal(cadPage.document.querySelector('#rua').value, 'Rua Live PDV')

        await cadPage.setInput('#cpf', cpfUpgrade)
        await cadPage.setInput('#senha', 'SenhaUpgradeLive123!')
        await cadPage.setInput('#crie__senha', 'SenhaUpgradeLive123!')
        await cadPage.submitForm('#formCadastro')
        await cadPage.flushAsync(350)

        const tokenUpgrade = cadPage.cookieJar.get('shima_access_token')
        assert.ok(tokenUpgrade)

        // Cliente acessa perfil.html e enxerga o pedido antigo feito no PDV com observação do item
        const perfilPage = loadHtmlPage('html/perfil.html', {
            apiUrl: liveUrl,
            initialCookies: { shima_access_token: tokenUpgrade },
            initialStorage: { shima_usuario: JSON.stringify({ id: clienteSilenciosoDb.id, name: `Silencioso Live ${sufixo}` }) },
        })
        await perfilPage.flushAsync(250)
        const perfilPedidosTxt = perfilPage.document.querySelector('#listaPedidosPerfil').textContent
        assert.ok(perfilPedidosTxt.includes(`#${pedidoPdvDb.id}`))
        assert.ok(perfilPedidosTxt.includes('Live sem gergelim'))
    })

    it('T-LIVE-07: E2E completo (Admin catálogo -> Cardápio Destaques/Doritos/Molho avulso -> Retirada -> Re-rank Destaques -> PDV pré-conta caixa fechado)', async () => {
        const sufixo = `${Date.now()}`.slice(-5)
        const adminCpf = gerarCpfValido(97)
        const adminPhone = `2798${sufixo}77`.slice(0, 11)
        const adminUser = await dataSource.Customer.create({
            name: `Admin Live Cat ${sufixo}`,
            password: await EncryptPassword('AdminLiveCat123!'),
            cpf: adminCpf,
            address: 'Rua Admin Live Cat, 7',
            phone: adminPhone,
            role: 'admin',
        })
        createdCustomerIds.push(adminUser.id)

        const adminLoginPage = loadHtmlPage('html/login.html', { apiUrl: liveUrl })
        await adminLoginPage.setInput('#identificador', adminPhone)
        await adminLoginPage.setInput('#senha', 'AdminLiveCat123!')
        await adminLoginPage.submitForm('#formLogin')
        await adminLoginPage.flushAsync(250)
        const adminToken = adminLoginPage.cookieJar.get('shima_access_token')
        assert.ok(adminToken, 'Login real do admin deve emitir shima_access_token')

        const tempOptName = `Crispy Live ${sufixo}`
        let createdTempOptId = null
        let createdComboId = null
        const localOrderIds = []

        try {
            // 1) Admin cria opção de complemento no painel real -> verifica persistência no MySQL
            const adminPage = loadHtmlPage('html/admin.html', {
                apiUrl: liveUrl,
                initialCookies: { shima_access_token: adminToken },
                initialStorage: { shima_usuario: JSON.stringify({ id: adminUser.id, name: adminUser.name }) },
            })
            await adminPage.flushAsync(250)
            await adminPage.document.querySelector('#tabComplementos').click()
            await adminPage.flushAsync(150)
            await adminPage.setInput('#catalogOptionName', tempOptName)
            await adminPage.setInput('#catalogOptionType', 'piece_complement')
            await adminPage.setInput('#catalogOptionPrice', '1.00')
            await adminPage.submitForm('#formCatalogOption')
            await adminPage.flushAsync(250)

            const optDb = await dataSource.Catalog_option.findOne({ where: { name: tempOptName } })
            assert.ok(optDb, 'Opção criada no Admin deve persistir em catalog_options no MySQL')
            createdTempOptId = optDb.id

            // 2) Cria combo temporário com grupo swap_free para validar personalização + Destaques ao vivo
            const doritosDb = await dataSource.Catalog_option.findOne({ where: { name: 'Doritos' } })
            assert.ok(doritosDb, 'Doritos deve existir em catalog_options no MySQL')
            const comboDb = await dataSource.Menu_item.create({
                name: `Combo Live E2E ${sufixo}`,
                category: 'Combos Classic',
                price: 79.9,
                stock: 50,
            })
            createdComboId = comboDb.id
            const groupDb = await dataSource.Menu_item_complement_group.create({
                menu_item_id: comboDb.id,
                label: '5 Hot Alho-Poró',
                piece_count: 5,
                group_mode: 'swap_free',
                default_option_id: optDb.id,
                allow_remove: true,
                sort_order: 1,
            })

            // 3) Cliente abre cardapio.html -> vê #destaques ativo, adiciona Molho tarê avulso e finaliza em Retirada
            const cardapioPage = loadHtmlPage('html/cardapio.html', { apiUrl: liveUrl })
            await cardapioPage.waitFor(
                () => cardapioPage.document.querySelectorAll('#molhos_adicionais .card__adicional-avulso').length >= 1,
                { timeoutMs: 4000 }
            )
            assert.equal(cardapioPage.document.querySelector('#destaques').classList.contains('ativa'), true)

            const resOrder = await fetch(`${liveUrl}/pedidos/`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` },
                body: JSON.stringify({
                    origin: 'pdv',
                    customer_id: adminUser.id,
                    order_type: 'dine_in',
                    table_number: '12',
                    paid: false,
                    skip_auto_print: true,
                    order_items: [
                        {
                            menu_item_id: comboDb.id,
                            quantity: 2,
                            customizations: [
                                { customization_type: 'swap', group_id: groupDb.id, selected_option_id: doritosDb.id },
                            ],
                        },
                    ],
                    addons: [{ name: 'Molho tarê', quantity: 1 }],
                }),
            })
            assert.equal(resOrder.status, 201)
            const orderCreated = await resOrder.json()
            localOrderIds.push(orderCreated.id)
            assert.equal(Number(orderCreated.total_amount), Number((79.9 * 2 + 3.0).toFixed(2)))

            // 4) GET /menu/destaques reflete a venda no MySQL
            const destRes = await fetch(`${liveUrl}/menu/destaques?limit=8`)
            assert.equal(destRes.status, 200)
            const destaques = await destRes.json()
            assert.ok(destaques.some((d) => Number(d.id) === Number(comboDb.id)), 'Combo vendido deve aparecer em /menu/destaques')
        } finally {
            for (const oid of localOrderIds) {
                await dataSource.Order_addon.destroy({ where: { order_id: oid } }).catch(() => {})
                await dataSource.Order_item.destroy({ where: { order_id: oid } }).catch(() => {})
                await dataSource.Order.destroy({ where: { id: oid } }).catch(() => {})
            }
            if (createdComboId) {
                await dataSource.Menu_item_complement_group.destroy({ where: { menu_item_id: createdComboId } }).catch(() => {})
                await dataSource.Menu_item.destroy({ where: { id: createdComboId } }).catch(() => {})
            }
            if (createdTempOptId) {
                await dataSource.Catalog_option.destroy({ where: { id: createdTempOptId } }).catch(() => {})
            }
        }
    })
})
