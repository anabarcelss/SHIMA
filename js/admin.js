"use strict";

// Isola o escopo do painel admin para evitar colisão de variáveis com sessao.js
(function () {
const {
    CHAVE_USUARIO,
    ehIdPositivo,
    limparDigitos,
    normalizarTelefone,
    mascaraTelefone,
    mascaraCpf,
    mascaraCep,
    buscarToken,
    buscarUsuarioSalvo,
    limparSessao,
    tokenExpirado,
    lerPayloadToken,
    renovarToken,
    requisicaoApi,
    enviarArquivoImagemApi,
    resolverUrlImagemSegura,
    buscarConfigAmbiente,
} = window.SHIMA_API

const ADMIN_CARREGANDO = document.querySelector('#adminCarregando')
const ADMIN_BLOQUEADO = document.querySelector('#adminBloqueado')
const MENSAGEM_BLOQUEIO = document.querySelector('#mensagemBloqueioAdmin')
const ADMIN_CONTEUDO = document.querySelector('#adminConteudo')
const MENSAGEM_ADMIN = document.querySelector('#mensagemAdmin')
const STATUS_LOJA_BADGE = document.querySelector('#statusLojaBadge')
const STATUS_LOJA_TEXTO = document.querySelector('#statusLojaTexto')
const BTN_ALTERNAR_STATUS_LOJA = document.querySelector('#btnAlternarStatusLoja')
const BOTOES_ABAS = document.querySelectorAll('.admin__tab')
const PAINEIS_ABAS = document.querySelectorAll('.admin__painel')
const BTN_SAIR = document.querySelector('#btnMenuSair')

const FILTRO_PERIODO_DASHBOARD = document.querySelector('#filtroPeriodoDashboard')
const FILTRO_DATA_DASHBOARD = document.querySelector('#filtroDataDashboard')
const BTN_RECARREGAR_DASHBOARD = document.querySelector('#btnRecarregarDashboard')
const DASHBOARD_CARDS_HOJE = document.querySelector('#dashboardCardsHoje')
const TITULO_PERIODO_DASHBOARD = document.querySelector('#tituloPeriodoDashboard')
const DASHBOARD_CARDS_PERIODO = document.querySelector('#dashboardCardsPeriodo')
const DASHBOARD_PAGAMENTOS = document.querySelector('#dashboardPagamentos')
const DASHBOARD_COMBOS_POPULARES = document.querySelector('#dashboardCombosPopulares')

const FILTRO_STATUS_PEDIDO = document.querySelector('#filtroStatusPedido')
const BTN_DESPACHAR_ULTIMO = document.querySelector('#btnDespacharUltimo')
const BTN_RECARREGAR_PEDIDOS = document.querySelector('#btnRecarregarPedidos')
const FORM_PEDIDO = document.querySelector('#formPedido')
const INPUT_PEDIDO_ID = document.querySelector('#pedidoId')
const INPUT_PEDIDO_CUSTOMER_ID = document.querySelector('#pedidoCustomerId')
const INPUT_PEDIDO_MENU_ID = document.querySelector('#pedidoMenuItemId')
const INPUT_PEDIDO_QUANTITY = document.querySelector('#pedidoQuantity')
const SELECT_PEDIDO_PAYMENT = document.querySelector('#pedidoPaymentMethod')
const SELECT_PEDIDO_STATUS = document.querySelector('#pedidoStatus')
const INPUT_PEDIDO_TOTAL = document.querySelector('#pedidoTotalAmount')
const INPUT_PEDIDO_NOTES = document.querySelector('#pedidoNotes')
const BTN_LIMPAR_PEDIDO = document.querySelector('#btnLimparPedido')
const LISTA_PEDIDOS = document.querySelector('#listaPedidos')

const BTN_RECARREGAR_CARDAPIO = document.querySelector('#btnRecarregarCardapio')
const FORM_MENU_ITEM = document.querySelector('#formMenuItem')
const INPUT_MENU_ID = document.querySelector('#menuItemId')
const INPUT_MENU_NAME = document.querySelector('#menuName')
const INPUT_MENU_CATEGORY = document.querySelector('#menuCategory')
const INPUT_MENU_PRICE = document.querySelector('#menuPrice')
const INPUT_MENU_QUANTITY = document.querySelector('#menuQuantity')
const INPUT_MENU_STOCK = document.querySelector('#menuStock')
const INPUT_MENU_IMAGE_URL = document.querySelector('#menuImageUrl')
const INPUT_MENU_FEATURED_ORDER = document.querySelector('#menuFeaturedOrder')
const CHECK_MENU_IS_FEATURED = document.querySelector('#menuIsFeatured')
const INPUT_MENU_INGREDIENTS = document.querySelector('#menuIngredients')
const INPUT_MENU_DESCRIPTION = document.querySelector('#menuDescription')
const BTN_LIMPAR_MENU = document.querySelector('#btnLimparMenuItem')
const LISTA_MENU_ITEMS = document.querySelector('#listaMenuItems')

const BTN_RECARREGAR_DESTAQUES = document.querySelector('#btnRecarregarDestaques')
const FORM_DESTAQUE = document.querySelector('#formDestaque')
const SELECT_DESTAQUE_MENU_ID = document.querySelector('#destaqueMenuItemId')
const INPUT_DESTAQUE_ORDEM = document.querySelector('#destaqueOrdem')
const INPUT_DESTAQUE_IMAGE_URL = document.querySelector('#destaqueImageUrl')
const INPUT_DESTAQUE_IMAGE_FILE = document.querySelector('#destaqueImageFile')
const BTN_LIMPAR_DESTAQUE = document.querySelector('#btnLimparDestaque')
const LISTA_DESTAQUES_ADMIN = document.querySelector('#listaDestaquesAdmin')

const BTN_RECARREGAR_IMAGENS = document.querySelector('#btnRecarregarImagens')
const FORM_MENU_IMAGE = document.querySelector('#formMenuImage')
const INPUT_IMAGE_ID = document.querySelector('#menuImageId')
const INPUT_IMAGE_ITEM_ID = document.querySelector('#menuImageItemId')
const INPUT_IMAGE_URL = document.querySelector('#menuImageUrlInput')
const INPUT_IMAGE_FILE = document.querySelector('#menuImageFileInput')
const CHECK_IMAGE_PRIMARY = document.querySelector('#menuImagePrimary')
const BTN_LIMPAR_IMAGE = document.querySelector('#btnLimparMenuImage')
const LISTA_MENU_IMAGES = document.querySelector('#listaMenuImages')

const BTN_RECARREGAR_UNIDADES = document.querySelector('#btnRecarregarUnidades')
const FORM_UNIDADE = document.querySelector('#formUnidade')
const INPUT_UNIDADE_ID = document.querySelector('#unidadeId')
const INPUT_UNIDADE_NAME = document.querySelector('#unidadeName')
const INPUT_UNIDADE_CATEGORY = document.querySelector('#unidadeCategory')
const INPUT_UNIDADE_PRICE = document.querySelector('#unidadePrice')
const BTN_LIMPAR_UNIDADE = document.querySelector('#btnLimparUnidade')
const LISTA_UNIDADES = document.querySelector('#listaUnidades')

const BTN_RECARREGAR_CLIENTES = document.querySelector('#btnRecarregarClientes')
const FORM_CLIENTE = document.querySelector('#formCliente')
const INPUT_CLIENTE_ID = document.querySelector('#clienteId')
const INPUT_CLIENTE_NAME = document.querySelector('#clienteName')
const INPUT_CLIENTE_CPF = document.querySelector('#clienteCpf')
const INPUT_CLIENTE_PHONE = document.querySelector('#clientePhone')
const INPUT_CLIENTE_PASSWORD = document.querySelector('#clientePassword')
const INPUT_CLIENTE_REPEAT = document.querySelector('#clienteRepeatPassword')
const INPUT_CLIENTE_CEP = document.querySelector('#clienteCep')
const INPUT_CLIENTE_ESTADO = document.querySelector('#clienteEstado')
const INPUT_CLIENTE_RUA = document.querySelector('#clienteRua')
const INPUT_CLIENTE_NUMERO = document.querySelector('#clienteNumero')
const INPUT_CLIENTE_BAIRRO = document.querySelector('#clienteBairro')
const INPUT_CLIENTE_CIDADE = document.querySelector('#clienteCidade')
const INPUT_CLIENTE_REFERENCIA = document.querySelector('#clienteReferencia')
const BTN_LIMPAR_CLIENTE = document.querySelector('#btnLimparCliente')
const LISTA_CLIENTES = document.querySelector('#listaClientes')

const BTN_RECARREGAR_ENDERECOS = document.querySelector('#btnRecarregarEnderecos')
const FORM_ENDERECO = document.querySelector('#formEndereco')
const INPUT_ENDERECO_ID = document.querySelector('#enderecoId')
const INPUT_ENDERECO_CUSTOMER_ID = document.querySelector('#enderecoCustomerId')
const INPUT_ENDERECO_CEP = document.querySelector('#enderecoCep')
const INPUT_ENDERECO_ESTADO = document.querySelector('#enderecoEstado')
const INPUT_ENDERECO_RUA = document.querySelector('#enderecoRua')
const INPUT_ENDERECO_NUMERO = document.querySelector('#enderecoNumero')
const INPUT_ENDERECO_BAIRRO = document.querySelector('#enderecoBairro')
const INPUT_ENDERECO_CIDADE = document.querySelector('#enderecoCidade')
const INPUT_ENDERECO_REFERENCIA = document.querySelector('#enderecoReferencia')
const BTN_LIMPAR_ENDERECO = document.querySelector('#btnLimparEndereco')
const LISTA_ENDERECOS = document.querySelector('#listaEnderecos')

const TAB_RELATOS = document.querySelector('#tabRelatos')
const FILTRO_TIPO_RELATO = document.querySelector('#filtroTipoRelato')
const FILTRO_STATUS_RELATO = document.querySelector('#filtroStatusRelato')
const BTN_RECARREGAR_RELATOS = document.querySelector('#btnRecarregarRelatos')
const LISTA_RELATOS = document.querySelector('#listaRelatos')

let pedidosEmCache = []
let menuItemsEmCache = []
let relatosEmCache = []
let filtroImagemPorPrato = null
let lojaAberta = true
let alternandoLoja = false
let sequenciaCepCliente = 0
let sequenciaCepEndereco = 0

function mostrarMensagemAdmin(texto, tipo) {
    if (!MENSAGEM_ADMIN) return
    MENSAGEM_ADMIN.textContent = texto || ''
    MENSAGEM_ADMIN.classList.remove('erro', 'sucesso')
    if (tipo) {
        MENSAGEM_ADMIN.classList.add(tipo)
    }
}

function bloquearPainel(mensagem) {
    if (ADMIN_CARREGANDO) ADMIN_CARREGANDO.hidden = true
    if (ADMIN_CONTEUDO) ADMIN_CONTEUDO.hidden = true
    if (ADMIN_BLOQUEADO) ADMIN_BLOQUEADO.hidden = false
    if (MENSAGEM_BLOQUEIO && mensagem) {
        MENSAGEM_BLOQUEIO.textContent = mensagem
    }
}

function lerTexto(elemento) {
    if (!elemento || typeof elemento.value !== 'string') return ''
    return elemento.value.trim()
}

function lerValorDecimal(elemento) {
    const bruto = lerTexto(elemento).replace(',', '.')
    if (!bruto) return undefined
    const num = Number(bruto)
    return Number.isFinite(num) ? num : bruto
}

function lerValorInteiro(elemento) {
    const bruto = lerTexto(elemento)
    if (!bruto) return undefined
    if (/^\d+$/.test(bruto)) {
        return Number(bruto)
    }
    return bruto
}

function extrairLista(dados) {
    if (Array.isArray(dados)) {
        return dados
    }
    if (dados && Array.isArray(dados.data)) {
        return dados.data
    }
    return []
}

function formatarMoeda(valor) {
    const num = Number(valor)
    const seguro = Number.isFinite(num) ? num : 0
    return seguro.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function criarTexto(tag, texto, classe) {
    const el = document.createElement(tag)
    if (classe) el.className = classe
    el.textContent = texto
    return el
}

function criarBotaoAcao(rotulo, classeExtra, aoClicar) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = classeExtra ? `admin__btn ${classeExtra}` : 'admin__btn'
    btn.textContent = rotulo
    btn.addEventListener('click', aoClicar)
    return btn
}

function adicionarSeDefinido(destino, chave, valor) {
    if (valor !== undefined && valor !== '') {
        destino[chave] = valor
    }
}

function classeBadgeStatus(status) {
    if (status === 'Pendente') return 'admin__badge admin__badge--pendente'
    if (status === 'Confirmado') return 'admin__badge admin__badge--confirmado'
    if (status === 'Saiu para entrega' || status === 'Entregue') return 'admin__badge admin__badge--saiu'
    if (status === 'Cancelado') return 'admin__badge admin__badge--cancelado'
    return 'admin__badge'
}

function ativarAba(nomeAba) {
    for (const btn of BOTOES_ABAS) {
        const ehAlvo = btn.dataset.aba === nomeAba
        btn.classList.toggle('ativa', ehAlvo)
    }
    for (const painel of PAINEIS_ABAS) {
        painel.hidden = painel.id !== `aba_${nomeAba}`
    }
}

function atualizarUiStatusLoja(aberta) {
    lojaAberta = Boolean(aberta)
    if (STATUS_LOJA_BADGE) {
        STATUS_LOJA_BADGE.textContent = lojaAberta ? 'Restaurante Aberto' : 'Restaurante Fechado'
        STATUS_LOJA_BADGE.className = lojaAberta
            ? 'admin__badge admin__badge--confirmado'
            : 'admin__badge admin__badge--cancelado'
    }
    if (STATUS_LOJA_TEXTO) {
        STATUS_LOJA_TEXTO.textContent = lojaAberta
            ? 'Recebendo pedidos normalmente.'
            : 'Pedidos imediatos bloqueados; clientes podem enviar encomendas.'
    }
    if (BTN_ALTERNAR_STATUS_LOJA) {
        BTN_ALTERNAR_STATUS_LOJA.textContent = lojaAberta ? 'Fechar restaurante' : 'Abrir restaurante'
    }
}

async function carregarStatusLoja() {
    const res = await requisicaoApi('/store/status', { method: 'GET' })
    if (!res.ok || !res.dados) return
    atualizarUiStatusLoja(res.dados.is_open !== false)
}

function criarCardMetricaDashboard(titulo, valor, detalhe) {
    const card = document.createElement('article')
    card.className = 'admin__card dashboard__card'
    card.appendChild(criarTexto('h4', titulo, 'admin__card__titulo'))
    card.appendChild(criarTexto('p', valor, 'dashboard__valor'))
    if (detalhe) {
        card.appendChild(criarTexto('p', detalhe, 'admin__card__texto'))
    }
    return card
}

function renderizarDashboard(dados) {
    if (!dados || typeof dados !== 'object') return
    if (dados.restaurant_open !== undefined) {
        atualizarUiStatusLoja(dados.restaurant_open)
    }

    const hoje = dados.today || {}
    const periodo = dados.period || {}

    if (DASHBOARD_CARDS_HOJE) {
        DASHBOARD_CARDS_HOJE.replaceChildren()
        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'Pedidos hoje',
                String(hoje.valid_orders || 0),
                `${hoje.canceled_orders || 0} cancelado(s)`
            )
        )
        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'Faturamento hoje',
                formatarMoeda(hoje.total_revenue || 0),
                `Taxas entrega: ${formatarMoeda(hoje.total_delivery_fees || 0)}`
            )
        )
        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'Ticket médio hoje',
                formatarMoeda(hoje.average_ticket || 0),
                'Média dos pedidos válidos'
            )
        )
        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'Pendentes hoje',
                `${hoje.pending_orders || 0} (${formatarMoeda(hoje.pending_revenue || 0)})`,
                `Encomendas: ${hoje.preorder_count || 0}`
            )
        )
    }

    if (TITULO_PERIODO_DASHBOARD) {
        TITULO_PERIODO_DASHBOARD.textContent = periodo.label
            ? `Resumo — ${periodo.label}`
            : 'Resumo do Período'
    }

    if (DASHBOARD_CARDS_PERIODO) {
        DASHBOARD_CARDS_PERIODO.replaceChildren()
        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'Pedidos no período',
                String(periodo.valid_orders || 0),
                `${periodo.canceled_orders || 0} cancelado(s)`
            )
        )
        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'Faturamento do período',
                formatarMoeda(periodo.total_revenue || 0),
                `Taxas entrega: ${formatarMoeda(periodo.total_delivery_fees || 0)}`
            )
        )
        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'Ticket médio',
                formatarMoeda(periodo.average_ticket || 0),
                `Encomendas: ${periodo.preorder_count || 0}`
            )
        )
        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'Pendentes no período',
                `${periodo.pending_orders || 0} (${formatarMoeda(periodo.pending_revenue || 0)})`,
                'Aguardando confirmação'
            )
        )
    }

    if (DASHBOARD_PAGAMENTOS) {
        DASHBOARD_PAGAMENTOS.replaceChildren()
        const metodos = Array.isArray(dados.payment_methods) ? dados.payment_methods : []
        if (metodos.length === 0) {
            DASHBOARD_PAGAMENTOS.appendChild(criarTexto('p', 'Nenhum pedido válido no período.', 'admin__vazio'))
        } else {
            for (const metodo of metodos) {
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha'
                linha.appendChild(criarTexto('strong', String(metodo.method || 'Outro')))
                linha.appendChild(
                    criarTexto(
                        'span',
                        `${metodo.count || 0} pedido(s) (${metodo.percentage || 0}%) — ${formatarMoeda(metodo.total || 0)}`
                    )
                )
                DASHBOARD_PAGAMENTOS.appendChild(linha)
            }
        }
    }

    if (DASHBOARD_COMBOS_POPULARES) {
        DASHBOARD_COMBOS_POPULARES.replaceChildren()
        const combos = Array.isArray(dados.popular_combos) ? dados.popular_combos : []
        if (combos.length === 0) {
            DASHBOARD_COMBOS_POPULARES.appendChild(criarTexto('p', 'Nenhum combo vendido no período.', 'admin__vazio'))
        } else {
            combos.forEach((combo, idx) => {
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha'
                linha.appendChild(criarTexto('strong', `${idx + 1}º ${combo.name || 'Combo'}`))
                linha.appendChild(
                    criarTexto(
                        'span',
                        `${combo.total_quantity || 0} un. (${combo.order_count || 0} pedido(s)) — ${formatarMoeda(combo.total_revenue || 0)}`
                    )
                )
                DASHBOARD_COMBOS_POPULARES.appendChild(linha)
            })
        }
    }
}

async function carregarDashboard() {
    const dataEspecifica = FILTRO_DATA_DASHBOARD ? FILTRO_DATA_DASHBOARD.value.trim() : ''
    const periodoSelecionado = FILTRO_PERIODO_DASHBOARD ? FILTRO_PERIODO_DASHBOARD.value : 'today'
    const query = dataEspecifica
        ? `date=${encodeURIComponent(dataEspecifica)}`
        : `period=${encodeURIComponent(periodoSelecionado || 'today')}`

    const res = await requisicaoApi(`/pedidos/dashboard?${query}`, {
        method: 'GET',
        comAuth: true,
    })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar o dashboard.', 'erro')
        return
    }
    renderizarDashboard(res.dados || {})
}

async function executarAcaoAdmin(caminho, opcoes, mensagemSucesso, aoConcluir) {
    mostrarMensagemAdmin('', null)
    const res = await requisicaoApi(caminho, {
        ...opcoes,
        comAuth: true,
    })

    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível concluir esta operação.', 'erro')
        return null
    }

    let textoFinal = mensagemSucesso
    if (res.dados && typeof res.dados.whatsappWarning === 'string' && res.dados.whatsappWarning.trim()) {
        textoFinal = res.dados.whatsappWarning.trim()
    }
    mostrarMensagemAdmin(textoFinal, 'sucesso')

    if (typeof aoConcluir === 'function') {
        await aoConcluir(res.dados)
    }
    return res.dados
}

function montarTextoItensPedido(pedido) {
    if (Array.isArray(pedido.order_items) && pedido.order_items.length > 0) {
        return pedido.order_items
            .map((item) => {
                const nome = item.menuItem && item.menuItem.name ? item.menuItem.name : `Item #${item.menu_item_id}`
                return `${item.quantity || 1}x ${nome}`
            })
            .join(', ')
    }
    if (pedido.order_items_id) {
        return `Item #${pedido.order_items_id}`
    }
    return 'Itens não informados'
}

function preencherFormularioPedido(pedido) {
    if (INPUT_PEDIDO_ID) INPUT_PEDIDO_ID.value = String(pedido.id || '')
    if (INPUT_PEDIDO_CUSTOMER_ID) INPUT_PEDIDO_CUSTOMER_ID.value = String(pedido.customer_id || '')
    if (INPUT_PEDIDO_MENU_ID) INPUT_PEDIDO_MENU_ID.value = String(pedido.order_items_id || '')
    if (INPUT_PEDIDO_QUANTITY) INPUT_PEDIDO_QUANTITY.value = ''
    if (SELECT_PEDIDO_PAYMENT && pedido.payment_method) SELECT_PEDIDO_PAYMENT.value = pedido.payment_method
    if (SELECT_PEDIDO_STATUS && pedido.status) SELECT_PEDIDO_STATUS.value = pedido.status
    if (INPUT_PEDIDO_TOTAL) INPUT_PEDIDO_TOTAL.value = pedido.total_amount != null ? String(pedido.total_amount) : ''
    if (INPUT_PEDIDO_NOTES) INPUT_PEDIDO_NOTES.value = pedido.notes || ''
}

function limparFormularioPedido() {
    if (FORM_PEDIDO && typeof FORM_PEDIDO.reset === 'function') FORM_PEDIDO.reset()
    if (INPUT_PEDIDO_ID) INPUT_PEDIDO_ID.value = ''
}

function renderizarPedidos() {
    if (!LISTA_PEDIDOS) return
    LISTA_PEDIDOS.replaceChildren()

    const statusFiltro = FILTRO_STATUS_PEDIDO ? FILTRO_STATUS_PEDIDO.value : ''
    const filtrados = statusFiltro
        ? pedidosEmCache.filter((p) => p.status === statusFiltro)
        : pedidosEmCache

    if (filtrados.length === 0) {
        LISTA_PEDIDOS.appendChild(criarTexto('p', 'Nenhum pedido encontrado.', 'admin__vazio'))
        return
    }

    for (const pedido of filtrados) {
        const card = document.createElement('article')
        card.className = 'admin__card'

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        topo.appendChild(criarTexto('h4', `Pedido #${pedido.id}`, 'admin__card__titulo'))
        if (pedido.is_preorder) {
            topo.appendChild(criarTexto('span', 'Encomenda', 'admin__badge admin__badge--encomenda'))
        }
        topo.appendChild(criarTexto('span', String(pedido.status || 'Pendente'), classeBadgeStatus(pedido.status)))
        card.appendChild(topo)

        const cliente = pedido.Customer || {}
        const nomeCliente = cliente.name ? String(cliente.name) : `Cliente #${pedido.customer_id}`
        const foneCliente = cliente.phone ? mascaraTelefone(cliente.phone) : 'Não informado'
        const endCliente = cliente.address ? String(cliente.address) : 'Não informado'

        card.appendChild(criarTexto('p', `Cliente: ${nomeCliente} — Tel: ${foneCliente}`, 'admin__card__texto'))
        card.appendChild(criarTexto('p', `Endereço: ${endCliente}`, 'admin__card__texto'))
        card.appendChild(criarTexto('p', `Itens: ${montarTextoItensPedido(pedido)}`, 'admin__card__texto'))
        card.appendChild(
            criarTexto(
                'p',
                `Pagamento: ${pedido.payment_method || 'Pix'} | Total: ${formatarMoeda(pedido.total_amount)}`,
                'admin__card__texto'
            )
        )
        if (pedido.is_preorder && pedido.preorder_note) {
            card.appendChild(criarTexto('p', `Encomenda para: ${pedido.preorder_note}`, 'admin__card__texto'))
        }
        if (pedido.notes) {
            card.appendChild(criarTexto('p', `Observações: ${pedido.notes}`, 'admin__card__texto'))
        }

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'

        const recarregarPedidosEDashboard = () => Promise.all([carregarPedidos(), carregarDashboard()])

        if (pedido.status === 'Pendente') {
            let rotuloConfirmar = 'Confirmar pedido'
            if (pedido.is_preorder) {
                rotuloConfirmar = 'Confirmar encomenda'
            } else if (pedido.payment_method === 'Pix') {
                rotuloConfirmar = 'Confirmar Pix'
            }
            acoes.appendChild(
                criarBotaoAcao(rotuloConfirmar, 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/pedidos/${pedido.id}`,
                        { method: 'PUT', body: { status: 'Confirmado' } },
                        `Pedido #${pedido.id} confirmado e notificação enviada ao WhatsApp.`,
                        recarregarPedidosEDashboard
                    )
                })
            )
        }

        if (pedido.status !== 'Saiu para entrega' && pedido.status !== 'Entregue' && pedido.status !== 'Cancelado') {
            acoes.appendChild(
                criarBotaoAcao('Despachar (WhatsApp)', 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/pedidos/${pedido.id}/despachar`,
                        { method: 'PATCH', body: {} },
                        `Pedido #${pedido.id} despachado e cliente avisado no WhatsApp!`,
                        recarregarPedidosEDashboard
                    )
                })
            )
        }

        acoes.appendChild(criarBotaoAcao('Editar', '', () => preencherFormularioPedido(pedido)))

        if (pedido.status !== 'Cancelado') {
            acoes.appendChild(
                criarBotaoAcao('Cancelar', 'admin__btn--perigo', () => {
                    executarAcaoAdmin(
                        `/pedidos/${pedido.id}`,
                        { method: 'PUT', body: { status: 'Cancelado' } },
                        `Pedido #${pedido.id} cancelado.`,
                        () => Promise.all([carregarPedidos(), carregarMenuItems(), carregarDashboard()])
                    )
                })
            )
        }

        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/pedidos/${pedido.id}`,
                    { method: 'DELETE' },
                    `Pedido #${pedido.id} removido.`,
                    recarregarPedidosEDashboard
                )
            })
        )

        card.appendChild(acoes)
        LISTA_PEDIDOS.appendChild(card)
    }
}

async function carregarPedidos() {
    const res = await requisicaoApi('/pedidos', { method: 'GET', comAuth: true })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar os pedidos.', 'erro')
        return
    }
    pedidosEmCache = extrairLista(res.dados)
    renderizarPedidos()
}

function popularSelectDestaques(itens) {
    if (!SELECT_DESTAQUE_MENU_ID) return
    const valorAtual = SELECT_DESTAQUE_MENU_ID.value
    SELECT_DESTAQUE_MENU_ID.replaceChildren()

    const optPadrao = document.createElement('option')
    optPadrao.value = ''
    optPadrao.textContent = 'Selecione um combo...'
    SELECT_DESTAQUE_MENU_ID.appendChild(optPadrao)

    for (const item of itens) {
        const opt = document.createElement('option')
        opt.value = String(item.id)
        const sufixoDestaque = item.is_featured ? ' ★' : ''
        opt.textContent = `#${item.id} — ${item.name} (${item.category || 'Cardápio'})${sufixoDestaque}`
        SELECT_DESTAQUE_MENU_ID.appendChild(opt)
    }

    if (valorAtual) {
        SELECT_DESTAQUE_MENU_ID.value = valorAtual
    }
}

function renderizarDestaquesAdmin(itens) {
    if (!LISTA_DESTAQUES_ADMIN) return
    LISTA_DESTAQUES_ADMIN.replaceChildren()

    const destaques = itens
        .filter((item) => item && item.is_featured === true)
        .sort((a, b) => {
            const ordA = Number.isInteger(Number(a.featured_order)) && Number(a.featured_order) > 0 ? Number(a.featured_order) : 9999
            const ordB = Number.isInteger(Number(b.featured_order)) && Number(b.featured_order) > 0 ? Number(b.featured_order) : 9999
            if (ordA !== ordB) return ordA - ordB
            return Number(a.id) - Number(b.id)
        })

    if (destaques.length === 0) {
        LISTA_DESTAQUES_ADMIN.appendChild(
            criarTexto(
                'p',
                'Nenhum combo destacado ainda. Escolha um item acima para exibir nos Destaques da página inicial.',
                'admin__vazio'
            )
        )
        return
    }

    for (const item of destaques) {
        const card = document.createElement('article')
        card.className = 'admin__card'

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        topo.appendChild(criarTexto('h4', `#${item.id} — ${item.name}`, 'admin__card__titulo'))
        const rotuloOrdem = item.featured_order ? `Destaque #${item.featured_order}` : 'Em destaque'
        topo.appendChild(criarTexto('span', rotuloOrdem, 'admin__badge admin__badge--confirmado'))
        card.appendChild(topo)

        const urlPrincipal =
            Array.isArray(item.images) && item.images.length > 0 && item.images[0]
                ? item.images[0].url
                : ''
        if (urlPrincipal) {
            const thumb = document.createElement('img')
            thumb.className = 'admin__card__thumb'
            const srcSeguro = resolverUrlImagemSegura(urlPrincipal, '../img/image_combinado_tela_inicial.png')
            thumb.setAttribute('src', srcSeguro)
            thumb.src = srcSeguro
            thumb.setAttribute('alt', String(item.name || 'Foto do destaque'))
            card.appendChild(thumb)
        }

        card.appendChild(
            criarTexto(
                'p',
                `Categoria: ${item.category || '-'} | Preço: ${formatarMoeda(item.price)}`,
                'admin__card__texto'
            )
        )

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar / Trocar foto', 'admin__btn--destaque', () => {
                if (SELECT_DESTAQUE_MENU_ID) SELECT_DESTAQUE_MENU_ID.value = String(item.id)
                if (INPUT_DESTAQUE_ORDEM) {
                    INPUT_DESTAQUE_ORDEM.value = item.featured_order != null ? String(item.featured_order) : ''
                }
                if (INPUT_DESTAQUE_IMAGE_URL) INPUT_DESTAQUE_IMAGE_URL.value = urlPrincipal || ''
                if (INPUT_DESTAQUE_IMAGE_FILE) INPUT_DESTAQUE_IMAGE_FILE.value = ''
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Remover dos destaques', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/menu/${item.id}`,
                    { method: 'PUT', body: { is_featured: false, featured_order: null } },
                    `Prato #${item.id} removido dos destaques da Home.`,
                    carregarMenuItems
                )
            })
        )
        card.appendChild(acoes)
        LISTA_DESTAQUES_ADMIN.appendChild(card)
    }
}

function renderizarMenuItems(itens) {
    if (!LISTA_MENU_ITEMS) return
    LISTA_MENU_ITEMS.replaceChildren()

    if (itens.length === 0) {
        LISTA_MENU_ITEMS.appendChild(criarTexto('p', 'Nenhum item no cardápio.', 'admin__vazio'))
        return
    }

    for (const item of itens) {
        const card = document.createElement('article')
        card.className = 'admin__card'

        const estoqueAtual = item.stock !== undefined && item.stock !== null ? Number(item.stock) : null
        const semEstoque = estoqueAtual !== null && Number.isFinite(estoqueAtual) && estoqueAtual <= 0

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        topo.appendChild(criarTexto('h4', `#${item.id} — ${item.name}`, 'admin__card__titulo'))
        if (semEstoque) {
            topo.appendChild(criarTexto('span', 'Indisponível', 'admin__badge admin__badge--cancelado'))
        }
        if (item.is_featured) {
            const labelBadge = item.featured_order ? `Destaque #${item.featured_order}` : 'Destaque'
            topo.appendChild(criarTexto('span', labelBadge, 'admin__badge admin__badge--confirmado'))
        }
        card.appendChild(topo)

        card.appendChild(
            criarTexto(
                'p',
                `Categoria: ${item.category || '-'} | Preço: ${formatarMoeda(item.price)} | Estoque: ${item.stock ?? '-'}`,
                'admin__card__texto'
            )
        )
        if (item.ingredients) {
            card.appendChild(criarTexto('p', `Ingredientes: ${item.ingredients}`, 'admin__card__texto'))
        }

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar', 'admin__btn--destaque', () => {
                if (INPUT_MENU_ID) INPUT_MENU_ID.value = String(item.id)
                if (INPUT_MENU_NAME) INPUT_MENU_NAME.value = item.name || ''
                if (INPUT_MENU_CATEGORY) INPUT_MENU_CATEGORY.value = item.category || ''
                if (INPUT_MENU_PRICE) INPUT_MENU_PRICE.value = item.price != null ? String(item.price) : ''
                if (INPUT_MENU_QUANTITY) INPUT_MENU_QUANTITY.value = item.quantity != null ? String(item.quantity) : ''
                if (INPUT_MENU_STOCK) INPUT_MENU_STOCK.value = item.stock != null ? String(item.stock) : ''
                if (INPUT_MENU_INGREDIENTS) INPUT_MENU_INGREDIENTS.value = item.ingredients || ''
                if (INPUT_MENU_DESCRIPTION) INPUT_MENU_DESCRIPTION.value = item.description || ''
                if (INPUT_MENU_IMAGE_URL) INPUT_MENU_IMAGE_URL.value = ''
                if (CHECK_MENU_IS_FEATURED) CHECK_MENU_IS_FEATURED.checked = Boolean(item.is_featured)
                if (INPUT_MENU_FEATURED_ORDER) {
                    INPUT_MENU_FEATURED_ORDER.value = item.featured_order != null ? String(item.featured_order) : ''
                }
            })
        )
        if (semEstoque) {
            acoes.appendChild(
                criarBotaoAcao('Repor estoque (+10)', 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/menu/${item.id}`,
                        { method: 'PUT', body: { stock: 10 } },
                        `Estoque do prato #${item.id} reposto (10 un.).`,
                        carregarMenuItems
                    )
                })
            )
        } else {
            acoes.appendChild(
                criarBotaoAcao('Indisponibilizar (zerar estoque)', '', () => {
                    executarAcaoAdmin(
                        `/menu/${item.id}`,
                        { method: 'PUT', body: { stock: 0 } },
                        `Prato #${item.id} marcado como indisponível (estoque 0).`,
                        carregarMenuItems
                    )
                })
            )
        }
        acoes.appendChild(
            criarBotaoAcao(item.is_featured ? 'Remover destaque' : 'Destacar na Home', '', () => {
                const novoEstado = !item.is_featured
                executarAcaoAdmin(
                    `/menu/${item.id}`,
                    { method: 'PUT', body: { is_featured: novoEstado, featured_order: novoEstado ? item.featured_order || null : null } },
                    novoEstado
                        ? `Prato #${item.id} adicionado aos Destaques da Home!`
                        : `Prato #${item.id} removido dos Destaques da Home.`,
                    carregarMenuItems
                )
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Ver Imagens', '', () => {
                filtroImagemPorPrato = item.id
                if (INPUT_IMAGE_ITEM_ID) INPUT_IMAGE_ITEM_ID.value = String(item.id)
                carregarMenuImages()
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/menu/${item.id}`,
                    { method: 'DELETE' },
                    `Prato #${item.id} excluído.`,
                    carregarMenuItems
                )
            })
        )
        card.appendChild(acoes)
        LISTA_MENU_ITEMS.appendChild(card)
    }
}

async function carregarMenuItems() {
    const res = await requisicaoApi('/menu', { method: 'GET' })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar o cardápio.', 'erro')
        return
    }
    menuItemsEmCache = extrairLista(res.dados)
    renderizarMenuItems(menuItemsEmCache)
    popularSelectDestaques(menuItemsEmCache)
    renderizarDestaquesAdmin(menuItemsEmCache)
}

function renderizarMenuImages(imagens) {
    if (!LISTA_MENU_IMAGES) return
    LISTA_MENU_IMAGES.replaceChildren()

    if (imagens.length === 0) {
        LISTA_MENU_IMAGES.appendChild(criarTexto('p', 'Nenhuma imagem cadastrada.', 'admin__vazio'))
        return
    }

    for (const img of imagens) {
        const card = document.createElement('article')
        card.className = 'admin__card'
        card.appendChild(
            criarTexto(
                'h4',
                `Imagem #${img.id} (Prato #${img.menu_item_id}) ${img.is_primary ? '— Principal' : ''}`,
                'admin__card__titulo'
            )
        )
        card.appendChild(criarTexto('p', `URL: ${img.url || ''}`, 'admin__card__texto'))

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar', '', () => {
                if (INPUT_IMAGE_ID) INPUT_IMAGE_ID.value = String(img.id)
                if (INPUT_IMAGE_ITEM_ID) INPUT_IMAGE_ITEM_ID.value = String(img.menu_item_id || '')
                if (INPUT_IMAGE_URL) INPUT_IMAGE_URL.value = img.url || ''
                if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = Boolean(img.is_primary)
            })
        )
        if (!img.is_primary) {
            acoes.appendChild(
                criarBotaoAcao('Marcar Principal', 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/menu-images/${img.id}`,
                        { method: 'PUT', body: { is_primary: true } },
                        `Imagem #${img.id} definida como principal.`,
                        carregarMenuImages
                    )
                })
            )
        }
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/menu-images/${img.id}`,
                    { method: 'DELETE' },
                    `Imagem #${img.id} excluída.`,
                    carregarMenuImages
                )
            })
        )
        card.appendChild(acoes)
        LISTA_MENU_IMAGES.appendChild(card)
    }
}

async function carregarMenuImages() {
    let rota = '/menu-images'
    if (ehIdPositivo(filtroImagemPorPrato)) {
        rota = `/menu/${filtroImagemPorPrato}/images`
    }
    const res = await requisicaoApi(rota, { method: 'GET' })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar as imagens.', 'erro')
        return
    }
    renderizarMenuImages(extrairLista(res.dados))
}

function renderizarUnidades(unidades) {
    if (!LISTA_UNIDADES) return
    LISTA_UNIDADES.replaceChildren()

    if (unidades.length === 0) {
        LISTA_UNIDADES.appendChild(criarTexto('p', 'Nenhuma peça unitária cadastrada.', 'admin__vazio'))
        return
    }

    for (const unit of unidades) {
        const card = document.createElement('article')
        card.className = 'admin__card'
        card.appendChild(criarTexto('h4', `#${unit.id} — ${unit.name}`, 'admin__card__titulo'))
        card.appendChild(
            criarTexto(
                'p',
                `Categoria: ${unit.category || '-'} | Preço: ${formatarMoeda(unit.price)}`,
                'admin__card__texto'
            )
        )

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar', 'admin__btn--destaque', () => {
                if (INPUT_UNIDADE_ID) INPUT_UNIDADE_ID.value = String(unit.id)
                if (INPUT_UNIDADE_NAME) INPUT_UNIDADE_NAME.value = unit.name || ''
                if (INPUT_UNIDADE_CATEGORY) INPUT_UNIDADE_CATEGORY.value = unit.category || ''
                if (INPUT_UNIDADE_PRICE) INPUT_UNIDADE_PRICE.value = unit.price != null ? String(unit.price) : ''
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/units/${unit.id}`,
                    { method: 'DELETE' },
                    `Peça #${unit.id} removida.`,
                    carregarUnidades
                )
            })
        )
        card.appendChild(acoes)
        LISTA_UNIDADES.appendChild(card)
    }
}

async function carregarUnidades() {
    const res = await requisicaoApi('/units', { method: 'GET' })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar as peças unitárias.', 'erro')
        return
    }
    renderizarUnidades(extrairLista(res.dados))
}

function renderizarClientes(clientes) {
    if (!LISTA_CLIENTES) return
    LISTA_CLIENTES.replaceChildren()

    if (clientes.length === 0) {
        LISTA_CLIENTES.appendChild(criarTexto('p', 'Nenhum cliente encontrado.', 'admin__vazio'))
        return
    }

    for (const cliente of clientes) {
        const card = document.createElement('article')
        card.className = 'admin__card'
        card.appendChild(criarTexto('h4', `#${cliente.id} — ${cliente.name} (${cliente.role || 'user'})`, 'admin__card__titulo'))
        card.appendChild(
            criarTexto(
                'p',
                `WhatsApp: ${mascaraTelefone(cliente.phone || '') || '-'} | Endereço: ${cliente.address || '-'}`,
                'admin__card__texto'
            )
        )

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar', 'admin__btn--destaque', () => {
                if (INPUT_CLIENTE_ID) INPUT_CLIENTE_ID.value = String(cliente.id)
                if (INPUT_CLIENTE_NAME) INPUT_CLIENTE_NAME.value = cliente.name || ''
                if (INPUT_CLIENTE_CPF) INPUT_CLIENTE_CPF.value = cliente.cpf ? mascaraCpf(cliente.cpf) : ''
                if (INPUT_CLIENTE_PHONE) INPUT_CLIENTE_PHONE.value = cliente.phone ? mascaraTelefone(cliente.phone) : ''
                if (INPUT_CLIENTE_PASSWORD) INPUT_CLIENTE_PASSWORD.value = ''
                if (INPUT_CLIENTE_REPEAT) INPUT_CLIENTE_REPEAT.value = ''
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/users/${cliente.id}`,
                    { method: 'DELETE' },
                    `Cliente #${cliente.id} excluído.`,
                    carregarClientes
                )
            })
        )
        card.appendChild(acoes)
        LISTA_CLIENTES.appendChild(card)
    }
}

async function carregarClientes() {
    const res = await requisicaoApi('/users', { method: 'GET', comAuth: true })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar os clientes.', 'erro')
        return
    }
    renderizarClientes(extrairLista(res.dados))
}

function renderizarEnderecos(enderecos) {
    if (!LISTA_ENDERECOS) return
    LISTA_ENDERECOS.replaceChildren()

    if (enderecos.length === 0) {
        LISTA_ENDERECOS.appendChild(criarTexto('p', 'Nenhum endereço cadastrado.', 'admin__vazio'))
        return
    }

    for (const end of enderecos) {
        const card = document.createElement('article')
        card.className = 'admin__card'
        card.appendChild(criarTexto('h4', `Endereço #${end.id} (Cliente #${end.customer_id})`, 'admin__card__titulo'))
        card.appendChild(
            criarTexto(
                'p',
                `${end.rua || ''}, ${end.numero_casa || ''} - ${end.bairro || ''}, ${end.cidade || ''}/${end.estado || ''} — CEP ${mascaraCep(end.CEP || '')}`,
                'admin__card__texto'
            )
        )
        if (end.referencia) {
            card.appendChild(criarTexto('p', `Referência: ${end.referencia}`, 'admin__card__texto'))
        }

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar', 'admin__btn--destaque', () => {
                if (INPUT_ENDERECO_ID) INPUT_ENDERECO_ID.value = String(end.id)
                if (INPUT_ENDERECO_CUSTOMER_ID) INPUT_ENDERECO_CUSTOMER_ID.value = String(end.customer_id || '')
                if (INPUT_ENDERECO_CEP) INPUT_ENDERECO_CEP.value = end.CEP ? mascaraCep(end.CEP) : ''
                if (INPUT_ENDERECO_ESTADO) INPUT_ENDERECO_ESTADO.value = end.estado || ''
                if (INPUT_ENDERECO_RUA) INPUT_ENDERECO_RUA.value = end.rua || ''
                if (INPUT_ENDERECO_NUMERO) INPUT_ENDERECO_NUMERO.value = end.numero_casa || ''
                if (INPUT_ENDERECO_BAIRRO) INPUT_ENDERECO_BAIRRO.value = end.bairro || ''
                if (INPUT_ENDERECO_CIDADE) INPUT_ENDERECO_CIDADE.value = end.cidade || ''
                if (INPUT_ENDERECO_REFERENCIA) INPUT_ENDERECO_REFERENCIA.value = end.referencia || ''
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/addresses/${end.id}`,
                    { method: 'DELETE' },
                    `Endereço #${end.id} excluído.`,
                    carregarEnderecos
                )
            })
        )
        card.appendChild(acoes)
        LISTA_ENDERECOS.appendChild(card)
    }
}

async function carregarEnderecos() {
    const res = await requisicaoApi('/addresses', { method: 'GET', comAuth: true })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar os endereços.', 'erro')
        return
    }
    renderizarEnderecos(extrairLista(res.dados))
}

function classeBadgeStatusRelato(status) {
    if (status === 'Aberto') return 'admin__badge admin__badge--pendente'
    if (status === 'Em análise') return 'admin__badge admin__badge--confirmado'
    if (status === 'Resolvido') return 'admin__badge admin__badge--saiu'
    return 'admin__badge'
}

function renderizarRelatos() {
    if (!LISTA_RELATOS) return
    LISTA_RELATOS.replaceChildren()

    const tipoFiltro = lerTexto(FILTRO_TIPO_RELATO)
    const statusFiltro = lerTexto(FILTRO_STATUS_RELATO)

    const filtrados = relatosEmCache.filter((relato) => {
        if (tipoFiltro && relato.error_type !== tipoFiltro) return false
        if (statusFiltro && relato.status !== statusFiltro) return false
        return true
    })

    if (filtrados.length === 0) {
        LISTA_RELATOS.appendChild(criarTexto('p', 'Nenhum relato de erro encontrado.', 'admin__vazio'))
        return
    }

    for (const relato of filtrados) {
        const card = document.createElement('article')
        card.className = 'admin__card'

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        topo.appendChild(
            criarTexto('h4', `Relato #${relato.id} — ${relato.error_type || 'Outro'}`, 'admin__card__titulo')
        )
        topo.appendChild(criarTexto('span', relato.status || 'Aberto', classeBadgeStatusRelato(relato.status)))
        card.appendChild(topo)

        let infoCliente = 'Cliente: Visitante (não logado)'
        if (relato.customer && relato.customer.name) {
            const fone = relato.customer.phone ? ` — ${mascaraTelefone(relato.customer.phone)}` : ''
            infoCliente = `Cliente: ${relato.customer.name} (ID #${relato.customer.id}${fone})`
        } else if (relato.customer_id) {
            infoCliente = `Cliente: ID #${relato.customer_id}`
        } else if (relato.contact_info) {
            infoCliente = `Visitante — Contato: ${relato.contact_info}`
        }
        card.appendChild(criarTexto('p', infoCliente, 'admin__card__texto'))

        const resumoAmbiente = `Aparelho: ${relato.device_type || '-'} | Conexão: ${relato.connection_type || '-'} | Operadora/Provedor: ${relato.carrier_or_provider || '-'}`
        card.appendChild(criarTexto('p', resumoAmbiente, 'admin__card__texto'))

        if (relato.page_origin) {
            card.appendChild(criarTexto('p', `Tela de origem: ${relato.page_origin}`, 'admin__card__texto'))
        }

        card.appendChild(criarTexto('p', `Relato: ${relato.comment || ''}`, 'admin__card__texto'))

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'

        if (relato.status !== 'Em análise') {
            acoes.appendChild(
                criarBotaoAcao('Marcar em análise', 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/error-reports/${relato.id}`,
                        { method: 'PUT', body: { status: 'Em análise' } },
                        `Relato #${relato.id} marcado como Em análise.`,
                        carregarRelatos
                    )
                })
            )
        }

        if (relato.status !== 'Resolvido') {
            acoes.appendChild(
                criarBotaoAcao('Marcar resolvido', 'admin__btn--sucesso', () => {
                    executarAcaoAdmin(
                        `/error-reports/${relato.id}`,
                        { method: 'PUT', body: { status: 'Resolvido' } },
                        `Relato #${relato.id} marcado como Resolvido.`,
                        carregarRelatos
                    )
                })
            )
        }

        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/error-reports/${relato.id}`,
                    { method: 'DELETE' },
                    `Relato #${relato.id} excluído.`,
                    carregarRelatos
                )
            })
        )

        card.appendChild(acoes)
        LISTA_RELATOS.appendChild(card)
    }
}

async function carregarRelatos() {
    const res = await requisicaoApi('/error-reports/', { method: 'GET', comAuth: true })
    if (!res.ok) {
        if (res.status === 404) {
            if (TAB_RELATOS) TAB_RELATOS.hidden = true
            return
        }
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar os relatos de erro.', 'erro')
        return
    }
    relatosEmCache = extrairLista(res.dados)
    renderizarRelatos()
}

for (const btn of BOTOES_ABAS) {
    btn.addEventListener('click', () => {
        ativarAba(btn.dataset.aba || 'pedidos')
    })
}

if (FILTRO_STATUS_PEDIDO) {
    FILTRO_STATUS_PEDIDO.addEventListener('change', renderizarPedidos)
}

if (FILTRO_TIPO_RELATO) {
    FILTRO_TIPO_RELATO.addEventListener('change', renderizarRelatos)
}

if (FILTRO_STATUS_RELATO) {
    FILTRO_STATUS_RELATO.addEventListener('change', renderizarRelatos)
}

if (BTN_RECARREGAR_RELATOS) {
    BTN_RECARREGAR_RELATOS.addEventListener('click', carregarRelatos)
}

if (BTN_DESPACHAR_ULTIMO) {
    BTN_DESPACHAR_ULTIMO.addEventListener('click', () => {
        executarAcaoAdmin(
            '/pedidos/despachar-ultimo',
            { method: 'PATCH', body: {} },
            'Último pedido pendente liberado para entrega e cliente notificado!',
            () => Promise.all([carregarPedidos(), carregarDashboard()])
        )
    })
}

if (BTN_ALTERNAR_STATUS_LOJA) {
    BTN_ALTERNAR_STATUS_LOJA.addEventListener('click', async () => {
        if (alternandoLoja) return
        alternandoLoja = true
        BTN_ALTERNAR_STATUS_LOJA.disabled = true
        const proximoEstado = !lojaAberta
        try {
            await executarAcaoAdmin(
                '/store/status',
                { method: 'PUT', body: { is_open: proximoEstado } },
                proximoEstado
                    ? 'Restaurante aberto! Pedidos imediatos liberados.'
                    : 'Restaurante fechado! Clientes poderão enviar apenas encomendas sujeitas à confirmação.',
                async (dadosResp) => {
                    atualizarUiStatusLoja(
                        dadosResp && dadosResp.is_open !== undefined ? dadosResp.is_open : proximoEstado
                    )
                    await carregarDashboard()
                }
            )
        } finally {
            alternandoLoja = false
            BTN_ALTERNAR_STATUS_LOJA.disabled = false
        }
    })
}

if (FILTRO_PERIODO_DASHBOARD) {
    FILTRO_PERIODO_DASHBOARD.addEventListener('change', () => {
        if (FILTRO_DATA_DASHBOARD) FILTRO_DATA_DASHBOARD.value = ''
        carregarDashboard()
    })
}
if (FILTRO_DATA_DASHBOARD) {
    FILTRO_DATA_DASHBOARD.addEventListener('change', carregarDashboard)
}
if (BTN_RECARREGAR_DASHBOARD) {
    BTN_RECARREGAR_DASHBOARD.addEventListener('click', carregarDashboard)
}

if (BTN_RECARREGAR_PEDIDOS) BTN_RECARREGAR_PEDIDOS.addEventListener('click', carregarPedidos)
if (BTN_LIMPAR_PEDIDO) BTN_LIMPAR_PEDIDO.addEventListener('click', limparFormularioPedido)

if (FORM_PEDIDO) {
    FORM_PEDIDO.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const idEdicao = lerTexto(INPUT_PEDIDO_ID)
        const corpo = {}

        adicionarSeDefinido(corpo, 'customer_id', lerValorInteiro(INPUT_PEDIDO_CUSTOMER_ID))
        adicionarSeDefinido(corpo, 'order_items_id', lerValorInteiro(INPUT_PEDIDO_MENU_ID))
        adicionarSeDefinido(corpo, 'payment_method', lerTexto(SELECT_PEDIDO_PAYMENT))
        adicionarSeDefinido(corpo, 'status', lerTexto(SELECT_PEDIDO_STATUS))
        adicionarSeDefinido(corpo, 'notes', lerTexto(INPUT_PEDIDO_NOTES))

        if (idEdicao && ehIdPositivo(idEdicao)) {
            adicionarSeDefinido(corpo, 'total_amount', lerValorDecimal(INPUT_PEDIDO_TOTAL))
            await executarAcaoAdmin(
                `/pedidos/${Number(idEdicao)}`,
                { method: 'PUT', body: corpo },
                `Pedido #${Number(idEdicao)} atualizado.`,
                async () => {
                    limparFormularioPedido()
                    await Promise.all([carregarPedidos(), carregarDashboard(), carregarMenuItems()])
                }
            )
            return
        }

        adicionarSeDefinido(corpo, 'quantity', lerValorInteiro(INPUT_PEDIDO_QUANTITY))
        await executarAcaoAdmin(
            '/pedidos',
            { method: 'POST', body: corpo },
            'Pedido criado com sucesso!',
            async () => {
                limparFormularioPedido()
                await Promise.all([carregarPedidos(), carregarDashboard(), carregarMenuItems()])
            }
        )
    })
}

if (BTN_RECARREGAR_DESTAQUES) BTN_RECARREGAR_DESTAQUES.addEventListener('click', carregarMenuItems)
if (BTN_LIMPAR_DESTAQUE) {
    BTN_LIMPAR_DESTAQUE.addEventListener('click', () => {
        if (FORM_DESTAQUE && typeof FORM_DESTAQUE.reset === 'function') FORM_DESTAQUE.reset()
        if (INPUT_DESTAQUE_IMAGE_FILE) INPUT_DESTAQUE_IMAGE_FILE.value = ''
    })
}

if (FORM_DESTAQUE) {
    FORM_DESTAQUE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemAdmin('', null)

        const pratoId = lerTexto(SELECT_DESTAQUE_MENU_ID)
        if (!ehIdPositivo(pratoId)) {
            mostrarMensagemAdmin('Selecione um combo do cardápio para destacar.', 'erro')
            return
        }

        const corpoDestaque = { is_featured: true }
        const ordem = lerValorInteiro(INPUT_DESTAQUE_ORDEM)
        if (ordem !== undefined) {
            corpoDestaque.featured_order = ordem
        }

        const resDestaque = await requisicaoApi(`/menu/${Number(pratoId)}`, {
            method: 'PUT',
            comAuth: true,
            body: corpoDestaque,
        })
        if (!resDestaque.ok) {
            mostrarMensagemAdmin(resDestaque.erro || 'Não foi possível destacar este combo.', 'erro')
            return
        }

        const arquivoSelecionado =
            INPUT_DESTAQUE_IMAGE_FILE && INPUT_DESTAQUE_IMAGE_FILE.files && INPUT_DESTAQUE_IMAGE_FILE.files[0]
                ? INPUT_DESTAQUE_IMAGE_FILE.files[0]
                : null
        const urlInformada = lerTexto(INPUT_DESTAQUE_IMAGE_URL)

        if (arquivoSelecionado) {
            const resUpload = await enviarArquivoImagemApi(
                `/menu/${Number(pratoId)}/images/upload?is_primary=true`,
                arquivoSelecionado
            )
            if (!resUpload.ok) {
                mostrarMensagemAdmin(
                    resUpload.erro || 'Combo destacado, mas não foi possível enviar a foto.',
                    'erro'
                )
                await carregarMenuItems()
                return
            }
        } else if (urlInformada) {
            const resUrl = await requisicaoApi(`/menu/${Number(pratoId)}/images`, {
                method: 'POST',
                comAuth: true,
                body: { url: urlInformada, is_primary: true },
            })
            if (!resUrl.ok) {
                mostrarMensagemAdmin(
                    resUrl.erro || 'Combo destacado, mas a URL da foto é inválida.',
                    'erro'
                )
                await carregarMenuItems()
                return
            }
        }

        if (typeof FORM_DESTAQUE.reset === 'function') FORM_DESTAQUE.reset()
        if (INPUT_DESTAQUE_IMAGE_FILE) INPUT_DESTAQUE_IMAGE_FILE.value = ''
        mostrarMensagemAdmin(`Combo #${Number(pratoId)} salvo nos Destaques da página inicial!`, 'sucesso')
        await Promise.all([carregarMenuItems(), carregarMenuImages()])
    })
}

if (BTN_RECARREGAR_CARDAPIO) BTN_RECARREGAR_CARDAPIO.addEventListener('click', carregarMenuItems)
if (BTN_LIMPAR_MENU) {
    BTN_LIMPAR_MENU.addEventListener('click', () => {
        if (FORM_MENU_ITEM && typeof FORM_MENU_ITEM.reset === 'function') FORM_MENU_ITEM.reset()
        if (INPUT_MENU_ID) INPUT_MENU_ID.value = ''
        if (CHECK_MENU_IS_FEATURED) CHECK_MENU_IS_FEATURED.checked = false
    })
}

if (FORM_MENU_ITEM) {
    FORM_MENU_ITEM.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const idEdicao = lerTexto(INPUT_MENU_ID)
        const corpo = {}

        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_MENU_NAME))
        adicionarSeDefinido(corpo, 'category', lerTexto(INPUT_MENU_CATEGORY))
        adicionarSeDefinido(corpo, 'price', lerValorDecimal(INPUT_MENU_PRICE))
        adicionarSeDefinido(corpo, 'quantity', lerValorInteiro(INPUT_MENU_QUANTITY))
        adicionarSeDefinido(corpo, 'stock', lerValorInteiro(INPUT_MENU_STOCK))
        adicionarSeDefinido(corpo, 'ingredients', lerTexto(INPUT_MENU_INGREDIENTS))
        adicionarSeDefinido(corpo, 'description', lerTexto(INPUT_MENU_DESCRIPTION))
        if (CHECK_MENU_IS_FEATURED) {
            corpo.is_featured = Boolean(CHECK_MENU_IS_FEATURED.checked)
        }
        adicionarSeDefinido(corpo, 'featured_order', lerValorInteiro(INPUT_MENU_FEATURED_ORDER))

        if (idEdicao && ehIdPositivo(idEdicao)) {
            await executarAcaoAdmin(
                `/menu/${Number(idEdicao)}`,
                { method: 'PUT', body: corpo },
                `Prato #${Number(idEdicao)} atualizado.`,
                async () => {
                    if (typeof FORM_MENU_ITEM.reset === 'function') FORM_MENU_ITEM.reset()
                    if (INPUT_MENU_ID) INPUT_MENU_ID.value = ''
                    if (CHECK_MENU_IS_FEATURED) CHECK_MENU_IS_FEATURED.checked = false
                    await carregarMenuItems()
                }
            )
            return
        }

        adicionarSeDefinido(corpo, 'image_url', lerTexto(INPUT_MENU_IMAGE_URL))
        await executarAcaoAdmin(
            '/menu',
            { method: 'POST', body: corpo },
            'Prato cadastrado com sucesso!',
            async () => {
                if (typeof FORM_MENU_ITEM.reset === 'function') FORM_MENU_ITEM.reset()
                if (CHECK_MENU_IS_FEATURED) CHECK_MENU_IS_FEATURED.checked = false
                await carregarMenuItems()
            }
        )
    })
}

if (BTN_RECARREGAR_IMAGENS) {
    BTN_RECARREGAR_IMAGENS.addEventListener('click', () => {
        filtroImagemPorPrato = null
        carregarMenuImages()
    })
}
if (BTN_LIMPAR_IMAGE) {
    BTN_LIMPAR_IMAGE.addEventListener('click', () => {
        if (FORM_MENU_IMAGE && typeof FORM_MENU_IMAGE.reset === 'function') FORM_MENU_IMAGE.reset()
        if (INPUT_IMAGE_ID) INPUT_IMAGE_ID.value = ''
        if (INPUT_IMAGE_FILE) INPUT_IMAGE_FILE.value = ''
        if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = false
    })
}

if (FORM_MENU_IMAGE) {
    FORM_MENU_IMAGE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const idEdicao = lerTexto(INPUT_IMAGE_ID)
        const pratoId = lerTexto(INPUT_IMAGE_ITEM_ID)
        const ehPrincipal = Boolean(CHECK_IMAGE_PRIMARY && CHECK_IMAGE_PRIMARY.checked)
        const arquivoSelecionado =
            INPUT_IMAGE_FILE && INPUT_IMAGE_FILE.files && INPUT_IMAGE_FILE.files[0]
                ? INPUT_IMAGE_FILE.files[0]
                : null

        // Upload direto de arquivo (celular ou computador) para o prato escolhido
        if (arquivoSelecionado && !idEdicao) {
            mostrarMensagemAdmin('', null)
            if (!ehIdPositivo(pratoId)) {
                mostrarMensagemAdmin('Informe o ID do prato para enviar a foto.', 'erro')
                return
            }
            const resUpload = await enviarArquivoImagemApi(
                `/menu/${Number(pratoId)}/images/upload?is_primary=${ehPrincipal ? 'true' : 'false'}`,
                arquivoSelecionado
            )
            if (!resUpload.ok) {
                mostrarMensagemAdmin(resUpload.erro || 'Não foi possível enviar a foto.', 'erro')
                return
            }
            if (typeof FORM_MENU_IMAGE.reset === 'function') FORM_MENU_IMAGE.reset()
            if (INPUT_IMAGE_FILE) INPUT_IMAGE_FILE.value = ''
            if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = false
            mostrarMensagemAdmin('Foto enviada e salva com sucesso!', 'sucesso')
            await Promise.all([carregarMenuImages(), carregarMenuItems()])
            return
        }

        const corpo = {
            is_primary: ehPrincipal,
        }
        adicionarSeDefinido(corpo, 'url', lerTexto(INPUT_IMAGE_URL))

        if (idEdicao && ehIdPositivo(idEdicao)) {
            adicionarSeDefinido(corpo, 'menu_item_id', lerValorInteiro(INPUT_IMAGE_ITEM_ID))
            await executarAcaoAdmin(
                `/menu-images/${Number(idEdicao)}`,
                { method: 'PUT', body: corpo },
                `Imagem #${Number(idEdicao)} atualizada.`,
                async () => {
                    if (typeof FORM_MENU_IMAGE.reset === 'function') FORM_MENU_IMAGE.reset()
                    if (INPUT_IMAGE_ID) INPUT_IMAGE_ID.value = ''
                    if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = false
                    await Promise.all([carregarMenuImages(), carregarMenuItems()])
                }
            )
            return
        }

        let rotaCriacao = '/menu-images'
        if (pratoId && ehIdPositivo(pratoId)) {
            rotaCriacao = `/menu/${Number(pratoId)}/images`
        } else {
            adicionarSeDefinido(corpo, 'menu_item_id', lerValorInteiro(INPUT_IMAGE_ITEM_ID))
        }

        await executarAcaoAdmin(
            rotaCriacao,
            { method: 'POST', body: corpo },
            'Imagem salva com sucesso!',
            async () => {
                if (typeof FORM_MENU_IMAGE.reset === 'function') FORM_MENU_IMAGE.reset()
                if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = false
                await Promise.all([carregarMenuImages(), carregarMenuItems()])
            }
        )
    })
}

if (BTN_RECARREGAR_UNIDADES) BTN_RECARREGAR_UNIDADES.addEventListener('click', carregarUnidades)
if (BTN_LIMPAR_UNIDADE) {
    BTN_LIMPAR_UNIDADE.addEventListener('click', () => {
        if (FORM_UNIDADE && typeof FORM_UNIDADE.reset === 'function') FORM_UNIDADE.reset()
        if (INPUT_UNIDADE_ID) INPUT_UNIDADE_ID.value = ''
    })
}

if (FORM_UNIDADE) {
    FORM_UNIDADE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const idEdicao = lerTexto(INPUT_UNIDADE_ID)
        const corpo = {}

        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_UNIDADE_NAME))
        adicionarSeDefinido(corpo, 'category', lerTexto(INPUT_UNIDADE_CATEGORY))
        adicionarSeDefinido(corpo, 'price', lerValorDecimal(INPUT_UNIDADE_PRICE))

        if (idEdicao && ehIdPositivo(idEdicao)) {
            await executarAcaoAdmin(
                `/units/${Number(idEdicao)}`,
                { method: 'PUT', body: corpo },
                `Peça #${Number(idEdicao)} atualizada.`,
                async () => {
                    if (typeof FORM_UNIDADE.reset === 'function') FORM_UNIDADE.reset()
                    if (INPUT_UNIDADE_ID) INPUT_UNIDADE_ID.value = ''
                    await carregarUnidades()
                }
            )
            return
        }

        await executarAcaoAdmin(
            '/units',
            { method: 'POST', body: corpo },
            'Peça unitária cadastrada!',
            async () => {
                if (typeof FORM_UNIDADE.reset === 'function') FORM_UNIDADE.reset()
                await carregarUnidades()
            }
        )
    })
}

async function buscarCepAdmin(cepBruto, campos, ehCliente) {
    const cepLimpo = limparDigitos(cepBruto)
    if (cepLimpo.length !== 8) return

    const reqAtual = ehCliente ? ++sequenciaCepCliente : ++sequenciaCepEndereco
    const res = await requisicaoApi(`/cep/${cepLimpo}`, { method: 'GET' })
    const sequenciaAtual = ehCliente ? sequenciaCepCliente : sequenciaCepEndereco
    if (reqAtual !== sequenciaAtual) return
    if (campos.cep && limparDigitos(campos.cep.value) !== cepLimpo) return

    if (!res.ok || !res.dados) {
        mostrarMensagemAdmin(res.erro || 'CEP não encontrado. Preencha o endereço manualmente.', 'erro')
        return
    }

    if (campos.estado) campos.estado.value = String(res.dados.estado || '').toUpperCase()
    if (campos.rua) campos.rua.value = String(res.dados.rua || '')
    if (campos.bairro) campos.bairro.value = String(res.dados.bairro || '')
    if (campos.cidade) campos.cidade.value = String(res.dados.cidade || '')
    mostrarMensagemAdmin('', null)
}

if (INPUT_CLIENTE_CPF) {
    INPUT_CLIENTE_CPF.addEventListener('input', () => {
        INPUT_CLIENTE_CPF.value = mascaraCpf(INPUT_CLIENTE_CPF.value)
    })
}
if (INPUT_CLIENTE_PHONE) {
    INPUT_CLIENTE_PHONE.addEventListener('input', () => {
        INPUT_CLIENTE_PHONE.value = mascaraTelefone(INPUT_CLIENTE_PHONE.value)
    })
}
if (INPUT_CLIENTE_CEP) {
    const camposCepCliente = {
        cep: INPUT_CLIENTE_CEP,
        estado: INPUT_CLIENTE_ESTADO,
        rua: INPUT_CLIENTE_RUA,
        bairro: INPUT_CLIENTE_BAIRRO,
        cidade: INPUT_CLIENTE_CIDADE,
    }
    INPUT_CLIENTE_CEP.addEventListener('input', async () => {
        INPUT_CLIENTE_CEP.value = mascaraCep(INPUT_CLIENTE_CEP.value)
        if (limparDigitos(INPUT_CLIENTE_CEP.value).length === 8) {
            await buscarCepAdmin(INPUT_CLIENTE_CEP.value, camposCepCliente, true)
        }
    })
    INPUT_CLIENTE_CEP.addEventListener('blur', async () => {
        if (limparDigitos(INPUT_CLIENTE_CEP.value).length === 8) {
            await buscarCepAdmin(INPUT_CLIENTE_CEP.value, camposCepCliente, true)
        }
    })
}

if (BTN_RECARREGAR_CLIENTES) BTN_RECARREGAR_CLIENTES.addEventListener('click', carregarClientes)
if (BTN_LIMPAR_CLIENTE) {
    BTN_LIMPAR_CLIENTE.addEventListener('click', () => {
        if (FORM_CLIENTE && typeof FORM_CLIENTE.reset === 'function') FORM_CLIENTE.reset()
        if (INPUT_CLIENTE_ID) INPUT_CLIENTE_ID.value = ''
    })
}

if (FORM_CLIENTE) {
    FORM_CLIENTE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const idEdicao = lerTexto(INPUT_CLIENTE_ID)
        const corpo = {}

        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_CLIENTE_NAME))
        const cpfLimpo = limparDigitos(INPUT_CLIENTE_CPF ? INPUT_CLIENTE_CPF.value : '')
        adicionarSeDefinido(corpo, 'cpf', cpfLimpo)
        const foneLimpo = normalizarTelefone(INPUT_CLIENTE_PHONE ? INPUT_CLIENTE_PHONE.value : '')
        adicionarSeDefinido(corpo, 'phone', foneLimpo)

        const senha = INPUT_CLIENTE_PASSWORD ? INPUT_CLIENTE_PASSWORD.value : ''
        const repetirSenha = INPUT_CLIENTE_REPEAT ? INPUT_CLIENTE_REPEAT.value : ''
        adicionarSeDefinido(corpo, 'password', senha)

        const endereco = {}
        adicionarSeDefinido(endereco, 'CEP', limparDigitos(INPUT_CLIENTE_CEP ? INPUT_CLIENTE_CEP.value : ''))
        adicionarSeDefinido(endereco, 'estado', lerTexto(INPUT_CLIENTE_ESTADO).toUpperCase())
        adicionarSeDefinido(endereco, 'rua', lerTexto(INPUT_CLIENTE_RUA))
        adicionarSeDefinido(endereco, 'numero_casa', lerTexto(INPUT_CLIENTE_NUMERO))
        adicionarSeDefinido(endereco, 'bairro', lerTexto(INPUT_CLIENTE_BAIRRO))
        adicionarSeDefinido(endereco, 'cidade', lerTexto(INPUT_CLIENTE_CIDADE))
        adicionarSeDefinido(endereco, 'referencia', lerTexto(INPUT_CLIENTE_REFERENCIA))

        if (idEdicao && ehIdPositivo(idEdicao)) {
            if (Object.keys(endereco).length > 0) {
                corpo.address = endereco
            }
            await executarAcaoAdmin(
                `/users/${Number(idEdicao)}`,
                { method: 'PUT', body: corpo },
                `Cliente #${Number(idEdicao)} atualizado.`,
                async () => {
                    if (typeof FORM_CLIENTE.reset === 'function') FORM_CLIENTE.reset()
                    if (INPUT_CLIENTE_ID) INPUT_CLIENTE_ID.value = ''
                    await carregarClientes()
                }
            )
            return
        }

        adicionarSeDefinido(corpo, 'repeatPassword', repetirSenha)
        corpo.address = endereco
        await executarAcaoAdmin(
            '/users',
            { method: 'POST', body: corpo },
            'Cliente cadastrado com sucesso!',
            async () => {
                if (typeof FORM_CLIENTE.reset === 'function') FORM_CLIENTE.reset()
                await carregarClientes()
            }
        )
    })
}

if (INPUT_ENDERECO_CEP) {
    const camposCepEndereco = {
        cep: INPUT_ENDERECO_CEP,
        estado: INPUT_ENDERECO_ESTADO,
        rua: INPUT_ENDERECO_RUA,
        bairro: INPUT_ENDERECO_BAIRRO,
        cidade: INPUT_ENDERECO_CIDADE,
    }
    INPUT_ENDERECO_CEP.addEventListener('input', async () => {
        INPUT_ENDERECO_CEP.value = mascaraCep(INPUT_ENDERECO_CEP.value)
        if (limparDigitos(INPUT_ENDERECO_CEP.value).length === 8) {
            await buscarCepAdmin(INPUT_ENDERECO_CEP.value, camposCepEndereco, false)
        }
    })
    INPUT_ENDERECO_CEP.addEventListener('blur', async () => {
        if (limparDigitos(INPUT_ENDERECO_CEP.value).length === 8) {
            await buscarCepAdmin(INPUT_ENDERECO_CEP.value, camposCepEndereco, false)
        }
    })
}

if (BTN_RECARREGAR_ENDERECOS) BTN_RECARREGAR_ENDERECOS.addEventListener('click', carregarEnderecos)
if (BTN_LIMPAR_ENDERECO) {
    BTN_LIMPAR_ENDERECO.addEventListener('click', () => {
        if (FORM_ENDERECO && typeof FORM_ENDERECO.reset === 'function') FORM_ENDERECO.reset()
        if (INPUT_ENDERECO_ID) INPUT_ENDERECO_ID.value = ''
    })
}

if (FORM_ENDERECO) {
    FORM_ENDERECO.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const idEdicao = lerTexto(INPUT_ENDERECO_ID)
        const corpo = {}

        adicionarSeDefinido(corpo, 'CEP', limparDigitos(INPUT_ENDERECO_CEP ? INPUT_ENDERECO_CEP.value : ''))
        adicionarSeDefinido(corpo, 'estado', lerTexto(INPUT_ENDERECO_ESTADO).toUpperCase())
        adicionarSeDefinido(corpo, 'rua', lerTexto(INPUT_ENDERECO_RUA))
        adicionarSeDefinido(corpo, 'numero_casa', lerTexto(INPUT_ENDERECO_NUMERO))
        adicionarSeDefinido(corpo, 'bairro', lerTexto(INPUT_ENDERECO_BAIRRO))
        adicionarSeDefinido(corpo, 'cidade', lerTexto(INPUT_ENDERECO_CIDADE))
        adicionarSeDefinido(corpo, 'referencia', lerTexto(INPUT_ENDERECO_REFERENCIA))

        if (idEdicao && ehIdPositivo(idEdicao)) {
            await executarAcaoAdmin(
                `/addresses/${Number(idEdicao)}`,
                { method: 'PUT', body: corpo },
                `Endereço #${Number(idEdicao)} atualizado.`,
                async () => {
                    if (typeof FORM_ENDERECO.reset === 'function') FORM_ENDERECO.reset()
                    if (INPUT_ENDERECO_ID) INPUT_ENDERECO_ID.value = ''
                    await carregarEnderecos()
                }
            )
            return
        }

        adicionarSeDefinido(corpo, 'customer_id', lerValorInteiro(INPUT_ENDERECO_CUSTOMER_ID))
        await executarAcaoAdmin(
            '/addresses',
            { method: 'POST', body: corpo },
            'Endereço cadastrado com sucesso!',
            async () => {
                if (typeof FORM_ENDERECO.reset === 'function') FORM_ENDERECO.reset()
                await carregarEnderecos()
            }
        )
    })
}

if (BTN_SAIR) {
    BTN_SAIR.addEventListener('click', () => {
        bloquearPainel('Sessão encerrada. Entre com uma conta de administrador para continuar.')
    })
}

async function verificarAcessoAdmin() {
    let token = buscarToken()
    let candidatoId = null

    if (token && !tokenExpirado(token)) {
        const payload = lerPayloadToken(token)
        if (payload && payload.user && typeof payload.user === 'object') {
            candidatoId = payload.user.id
        } else if (payload) {
            candidatoId = payload.id
        }
        if (!ehIdPositivo(candidatoId)) {
            limparSessao()
            bloquearPainel('Sessão inválida. Entre novamente para continuar.')
            return
        }
    } else if (localStorage.getItem(CHAVE_USUARIO) !== null) {
        const usuarioSalvo = buscarUsuarioSalvo()
        if (!usuarioSalvo) {
            limparSessao()
            bloquearPainel('Sessão inválida. Entre novamente para continuar.')
            return
        }
        candidatoId = usuarioSalvo.id
    } else {
        const renovado = await renovarToken()
        if (!renovado.ok || !renovado.token) {
            bloquearPainel('Entre com uma conta de administrador para gerenciar o restaurante.')
            return
        }
        token = renovado.token
        const payload = lerPayloadToken(token)
        if (payload && payload.user && typeof payload.user === 'object') {
            candidatoId = payload.user.id
        } else if (payload) {
            candidatoId = payload.id
        }
    }

    if (!ehIdPositivo(candidatoId)) {
        limparSessao()
        bloquearPainel('Sessão inválida. Entre novamente para continuar.')
        return
    }

    const resPerfil = await requisicaoApi(`/users/${Number(candidatoId)}`, {
        method: 'GET',
        comAuth: true,
    })

    if (!resPerfil.ok || !resPerfil.dados || resPerfil.dados.role !== 'admin') {
        bloquearPainel('Acesso exclusivo para administradores.')
        return
    }

    if (ADMIN_CARREGANDO) ADMIN_CARREGANDO.hidden = true
    if (ADMIN_BLOQUEADO) ADMIN_BLOQUEADO.hidden = true
    if (ADMIN_CONTEUDO) ADMIN_CONTEUDO.hidden = false

    const configAmbiente = await buscarConfigAmbiente()
    const relatosAtivos = Boolean(configAmbiente && configAmbiente.errorReportsEnabled === true)
    if (TAB_RELATOS) {
        TAB_RELATOS.hidden = !relatosAtivos
    }

    const tarefas = [
        carregarStatusLoja(),
        carregarDashboard(),
        carregarPedidos(),
        carregarMenuItems(),
        carregarMenuImages(),
        carregarUnidades(),
        carregarClientes(),
        carregarEnderecos(),
    ]
    if (relatosAtivos) {
        tarefas.push(carregarRelatos())
    }
    await Promise.all(tarefas)
}

verificarAcessoAdmin()
})();
