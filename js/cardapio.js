"use strict";

// Isola o escopo da página de cardápio para não colidir com js/sessao.js
(function () {
const { API_URL, requisicaoApi } = window.SHIMA_API

const CHAVE_CARRINHO = 'shima_carrinho'
const CHAVE_MESA_QR = 'shima_mesa_qr'
const BANNER_MESA_QR = document.querySelector('#bannerMesaQr')
const ERRO_MESA_QR = document.querySelector('#erroMesaQr')
const IMAGEM_PADRAO = '../img/image_combinado_tela_inicial.png'
const IMAGEM_YAKISOBA = '../img/image_yakisoba.jpg'
const IMAGEM_TEMAKI = '../img/image_temaki.png'

const MAPA_IMAGENS_COMBOS = {
    'combo shima start': '../img/imagens_combos/combo_shima_start.jpg',
    'combo shima uno': '../img/imagens_combos/combo_shima_uno.jpg',
    'combo shima mix': '../img/imagens_combos/combo_shima_mix.jpg',
    'combo shima fresh': '../img/imagens_combos/combo_shima_fresh.jpg',
}

const SECOES_VALIDAS = [
    'promocoes',
    'combos_individuais',
    'combos_classic',
    'combos_premium',
    'monte_seu_combo',
    'temaki',
    'entradas',
    'yakisoba',
    'bebidas',
]

const MAPA_CATEGORIAS = {
    promocoes: 'promocoes',
    promocao: 'promocoes',
    'combos diarios': 'promocoes',
    'combo diario': 'promocoes',
    'combos simples': 'combos_individuais',
    'combo simples': 'combos_individuais',
    'combos individuais': 'combos_individuais',
    'combo individual': 'combos_individuais',
    'combos classic': 'combos_classic',
    'combo classic': 'combos_classic',
    'combos premium': 'combos_premium',
    'combo premium': 'combos_premium',
    temaki: 'temaki',
    temakis: 'temaki',
    entradas: 'entradas',
    entrada: 'entradas',
    'bolinha de salmao': 'entradas',
    'bolinhas de salmao': 'entradas',
    yakisoba: 'yakisoba',
    yakisobas: 'yakisoba',
    bebidas: 'bebidas',
    bebida: 'bebidas',
}

const BTN_TOPO_CARRINHO = document.querySelector('#btn_topo_carrinho')
const BARRA_CARRINHO = document.querySelector('#barra_carrinho')
const BARRA_CARRINHO_QTD = document.querySelector('#barra_carrinho_qtd')
const BARRA_CARRINHO_TOTAL = document.querySelector('#barra_carrinho_total')
const LOADING_CARDAPIO = document.querySelector('#loading_cardapio')
const MENSAGEM_CARDAPIO = document.querySelector('#mensagemCardapio')

const MODAL_ADICIONAIS = document.querySelector('#modal_adicionais')
const BTN_FECHAR_MODAL = document.querySelector('#fechar_modal')
const BTN_CONFIRMAR_ADICIONAIS = document.querySelector('#confirmar_adicionais')
const CAMPO_OBSERVACAO = document.querySelector('#observacao_pedido')
const ITENS_ADICIONAIS_MODAL = MODAL_ADICIONAIS ? MODAL_ADICIONAIS.querySelectorAll('.adicional__item') : []

const CONTAINER_UNIDADES = document.querySelector('#lista_pecas_unitarias')
const SPAN_TOTAL_COMBO = document.querySelector('.monte__resumo span')
const BTN_ADICIONAR_COMBO = document.querySelector('.monte__resumo button')
const MENSAGEM_MONTE_COMBO = document.querySelector('#mensagemMonteCombo')

const LINKS_CATEGORIAS = document.querySelectorAll('.categorias a')
const SECOES_CARDAPIO = document.querySelectorAll('main section')

function carregarCarrinhoSalvo() {
    try {
        const bruto = localStorage.getItem(CHAVE_CARRINHO) || '[]'
        const parsed = JSON.parse(bruto)
        if (Array.isArray(parsed)) {
            return parsed
        }
        return []
    } catch (_erro) {
        return []
    }
}

const carrinho = carregarCarrinhoSalvo()
const itensMonteCombo = []
let itemEmSelecao = null

function mostrarAvisoCardapio(elemento, texto) {
    if (!elemento) return
    if (!texto) {
        elemento.textContent = ''
        elemento.hidden = true
        return
    }
    elemento.textContent = texto
    elemento.hidden = false
}

function formatarMoeda(valor) {
    const numero = Number(valor)
    const seguro = Number.isFinite(numero) ? numero : 0
    return seguro.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
    })
}

function normalizarTexto(texto) {
    return String(texto || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
}

function atualizarBarraCarrinho() {
    let totalItens = 0
    let valorTotal = 0

    for (const item of carrinho) {
        totalItens += Number(item.quantidade || 1)
        valorTotal += Number(item.precoTotal || 0)
    }

    if (BTN_TOPO_CARRINHO) {
        BTN_TOPO_CARRINHO.textContent = `Carrinho (${totalItens})`
    }

    if (BARRA_CARRINHO) {
        BARRA_CARRINHO.hidden = totalItens === 0
        if (BARRA_CARRINHO_QTD) {
            const rotulo = totalItens === 1 ? 'item' : 'itens'
            BARRA_CARRINHO_QTD.textContent = `${totalItens} ${rotulo} no carrinho`
        }
        if (BARRA_CARRINHO_TOTAL) {
            BARRA_CARRINHO_TOTAL.textContent = `Ver carrinho • ${formatarMoeda(valorTotal)} →`
        }
    }
}

function salvarCarrinho() {
    localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(carrinho))
    atualizarBarraCarrinho()
}

const EXTENSOES_IMAGEM_SEGURAS = /\.(jpe?g|png|webp|avif)$/i

function temExtensaoImagemSegura(caminho) {
    if (typeof caminho !== 'string' || !caminho) return false
    return EXTENSOES_IMAGEM_SEGURAS.test(caminho)
}

function ehHostPrivadoOuInterno(hostname, permitirLoopbackLocal) {
    if (typeof hostname !== 'string' || !hostname.trim()) return true
    const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
    if (!host) return true

    const ehLoopback =
        host === 'localhost' ||
        host.endsWith('.localhost') ||
        host === '::1' ||
        /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)
    if (ehLoopback) {
        return !permitirLoopbackLocal
    }

    if (host === '0.0.0.0' || host === '::') return true
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true
    if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)) return true
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host)) return true
    if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(host)) return true
    if (/^fe[89ab][0-9a-f]:/i.test(host) || /^f[cd][0-9a-f]{2}:/i.test(host)) return true
    if (!host.includes('.') && !host.includes(':')) return true
    return false
}

function estaEmAmbienteLocal() {
    let hostPagina = ''
    if (window.location && typeof window.location.hostname === 'string') {
        hostPagina = window.location.hostname.toLowerCase()
    }
    return hostPagina === 'localhost' || hostPagina === '127.0.0.1' || hostPagina === ''
}

function obterImagemPadraoItem(item, idSecao) {
    const nomeNormalizado = normalizarTexto(item && item.name)
    if (idSecao === 'yakisoba' || nomeNormalizado.startsWith('yakisoba')) {
        return IMAGEM_YAKISOBA
    }
    if (idSecao === 'temaki' || nomeNormalizado.startsWith('temaki')) {
        return IMAGEM_TEMAKI
    }
    return IMAGEM_PADRAO
}

function resolverUrlImagem(item, idSecao) {
    const imagemFallback = obterImagemPadraoItem(item, idSecao)
    let urlBruta = ''
    if (item && Array.isArray(item.images) && item.images.length > 0 && item.images[0]) {
        if (typeof item.images[0].url === 'string') {
            urlBruta = item.images[0].url.trim()
        }
    }

    if (!urlBruta) {
        const nomeNormalizado = normalizarTexto(item && item.name)
        for (const [chave, caminho] of Object.entries(MAPA_IMAGENS_COMBOS)) {
            if (nomeNormalizado.startsWith(chave)) {
                return caminho
            }
        }
        return imagemFallback
    }

    // Rejeita traversal, contrabarra e caracteres de controle antes de montar qualquer src
    if (/[\x00-\x1F\x7F\\]/.test(urlBruta) || urlBruta.includes('..')) {
        return IMAGEM_PADRAO
    }
    if (/%2e%2e|%5c/i.test(urlBruta)) {
        return IMAGEM_PADRAO
    }

    if (urlBruta.startsWith('/') && !urlBruta.startsWith('//')) {
        const apenasCaminho = urlBruta.split(/[?#]/)[0]
        try {
            const decodificado = decodeURIComponent(apenasCaminho)
            if (/[\x00-\x1F\x7F\\]/.test(decodificado)) return IMAGEM_PADRAO
            const segmentos = decodificado.split('/')
            if (segmentos.includes('.') || segmentos.includes('..')) return IMAGEM_PADRAO
            if (!temExtensaoImagemSegura(decodificado)) return IMAGEM_PADRAO
            return `${API_URL}${urlBruta}`
        } catch (_erro) {
            return IMAGEM_PADRAO
        }
    }

    try {
        const parsed = new URL(urlBruta)
        if (parsed.username || parsed.password) {
            return IMAGEM_PADRAO
        }
        const ambienteLocal = estaEmAmbienteLocal()
        if (ambienteLocal) {
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                return IMAGEM_PADRAO
            }
            if (ehHostPrivadoOuInterno(parsed.hostname, true)) {
                return IMAGEM_PADRAO
            }
        } else {
            if (parsed.protocol !== 'https:') {
                return IMAGEM_PADRAO
            }
            if (ehHostPrivadoOuInterno(parsed.hostname, false)) {
                return IMAGEM_PADRAO
            }
        }

        const caminhoDecodificado = decodeURIComponent(parsed.pathname || '')
        if (/[\x00-\x1F\x7F\\]/.test(caminhoDecodificado)) return IMAGEM_PADRAO
        const segmentosUrl = caminhoDecodificado.split('/')
        if (segmentosUrl.includes('.') || segmentosUrl.includes('..')) return IMAGEM_PADRAO
        if (!temExtensaoImagemSegura(caminhoDecodificado)) return IMAGEM_PADRAO
        return parsed.href
    } catch (_erro) {
        return IMAGEM_PADRAO
    }
}

function extrairListaDados(dados) {
    if (Array.isArray(dados)) return dados
    if (dados && Array.isArray(dados.data)) return dados.data
    return []
}

function abrirModalAdicionais(item) {
    if (!MODAL_ADICIONAIS) return
    itemEmSelecao = item

    for (const linha of ITENS_ADICIONAIS_MODAL) {
        const spanQtd = linha.querySelector('.contador span')
        if (spanQtd) spanQtd.textContent = '0'
    }
    if (CAMPO_OBSERVACAO) {
        CAMPO_OBSERVACAO.value = ''
    }

    if (typeof MODAL_ADICIONAIS.showModal === 'function') {
        MODAL_ADICIONAIS.showModal()
    }
}

for (const linha of ITENS_ADICIONAIS_MODAL) {
    const btnMenos = linha.querySelector('.btn-menos')
    const btnMais = linha.querySelector('.btn-mais')
    const spanQtd = linha.querySelector('.contador span')

    if (btnMais && spanQtd) {
        btnMais.addEventListener('click', () => {
            spanQtd.textContent = String(Number(spanQtd.textContent) + 1)
        })
    }

    if (btnMenos && spanQtd) {
        btnMenos.addEventListener('click', () => {
            const atual = Number(spanQtd.textContent)
            if (atual > 0) {
                spanQtd.textContent = String(atual - 1)
            }
        })
    }
}

if (BTN_FECHAR_MODAL && MODAL_ADICIONAIS) {
    BTN_FECHAR_MODAL.addEventListener('click', () => {
        if (typeof MODAL_ADICIONAIS.close === 'function') {
            MODAL_ADICIONAIS.close()
        }
    })
}

if (BTN_CONFIRMAR_ADICIONAIS && MODAL_ADICIONAIS) {
    BTN_CONFIRMAR_ADICIONAIS.addEventListener('click', () => {
        if (!itemEmSelecao) return

        let totalAdicionais = 0
        const adicionaisEscolhidos = []
        const adicionaisDetalhados = []

        for (const linha of ITENS_ADICIONAIS_MODAL) {
            const spanQtd = linha.querySelector('.contador span')
            const qtd = Number(spanQtd ? spanQtd.textContent : 0)
            if (qtd > 0) {
                const precoUnitario = Number(linha.dataset.preco)
                const nomeAdicional = String(linha.dataset.nome || '')
                totalAdicionais += precoUnitario * qtd
                adicionaisEscolhidos.push(`${qtd}x ${nomeAdicional}`)
                adicionaisDetalhados.push({
                    name: nomeAdicional,
                    quantity: qtd,
                })
            }
        }

        const precoUnitarioFinal = itemEmSelecao.precoBase + totalAdicionais
        const pedidoFinal = {
            id: Date.now(),
            menu_item_id: itemEmSelecao.id || null,
            nome: itemEmSelecao.nome,
            quantidade: 1,
            precoUnitario: precoUnitarioFinal,
            precoTotal: precoUnitarioFinal,
            adicionais: adicionaisEscolhidos,
            adicionaisDetalhados,
            pecasCombo: itemEmSelecao.pecasCombo || [],
            pecasComboDetalhadas: itemEmSelecao.pecasComboDetalhadas || [],
            observacao: CAMPO_OBSERVACAO ? CAMPO_OBSERVACAO.value.trim() : '',
        }

        carrinho.push(pedidoFinal)
        salvarCarrinho()

        if (typeof itemEmSelecao.aoConfirmar === 'function') {
            itemEmSelecao.aoConfirmar()
        }

        if (typeof MODAL_ADICIONAIS.close === 'function') {
            MODAL_ADICIONAIS.close()
        }
    })
}

function adicionarBebidaDireto(item) {
    const idItem = Number(item.id)
    const precoBase = Number(item.price)
    const precoSeguro = Number.isFinite(precoBase) ? precoBase : 0
    const nomeBebida = String(item.name || '')

    let itemExistente = null
    for (const entrada of carrinho) {
        const mesmoMenuId = Number(entrada.menu_item_id) === idItem
        const semAdicionais = !Array.isArray(entrada.adicionais) || entrada.adicionais.length === 0
        const semObservacao = !entrada.observacao || !String(entrada.observacao).trim()
        if (mesmoMenuId && semAdicionais && semObservacao) {
            itemExistente = entrada
            break
        }
    }

    if (itemExistente) {
        const novaQtd = Number(itemExistente.quantidade || 1) + 1
        itemExistente.quantidade = novaQtd
        itemExistente.precoUnitario = precoSeguro
        itemExistente.precoTotal = precoSeguro * novaQtd
    } else {
        carrinho.push({
            id: Date.now(),
            menu_item_id: idItem || null,
            nome: nomeBebida,
            quantidade: 1,
            precoUnitario: precoSeguro,
            precoTotal: precoSeguro,
            adicionais: [],
            adicionaisDetalhados: [],
            pecasCombo: [],
            pecasComboDetalhadas: [],
            observacao: '',
        })
    }

    salvarCarrinho()
}

function criarCardItem(item, idSecao) {
    const textoNomeNormalizado = normalizarTexto(item.name)
    const jaInformaQuantidade =
        textoNomeNormalizado.includes('peca') || textoNomeNormalizado.includes('unidade')
    const exibirQuantidade = item.quantity > 1 && !jaInformaQuantidade
    let sufixoQuantidade = ''
    if (exibirQuantidade) {
        sufixoQuantidade = ` (${item.quantity} peças)`
    }

    const ehBebida = idSecao === 'bebidas'
    const temEstoqueDefinido = item.stock !== null && item.stock !== undefined
    const indisponivel = temEstoqueDefinido && Number(item.stock) <= 0
    const imagemFallback = obterImagemPadraoItem(item, idSecao)
    const urlImagem = resolverUrlImagem(item, idSecao)
    // Bebidas sem foto própria não exibem foto de sushi como fallback
    const mostrarImagem = !ehBebida || urlImagem !== imagemFallback

    const card = document.createElement('article')
    if (indisponivel) {
        card.classList.add('card--indisponivel')
    }

    if (mostrarImagem) {
        const img = document.createElement('img')
        img.setAttribute('src', urlImagem)
        img.setAttribute('alt', String(item.name || 'Prato Shima'))
        let usouFallback = false
        img.addEventListener('error', () => {
            if (ehBebida) {
                img.hidden = true
                return
            }
            if (!usouFallback) {
                usouFallback = true
                img.setAttribute('src', imagemFallback)
            }
        })
        card.appendChild(img)
    }

    if (indisponivel) {
        const seloIndisponivel = document.createElement('span')
        seloIndisponivel.className = 'badge__indisponivel'
        seloIndisponivel.textContent = 'Indisponível'
        card.appendChild(seloIndisponivel)
    }

    const titulo = document.createElement('h3')
    titulo.textContent = `${String(item.name || '')}${sufixoQuantidade}`

    const descricao = document.createElement('p')
    descricao.textContent = String(item.ingredients || item.description || '')

    const rodape = document.createElement('div')
    rodape.className = 'card__rodape'

    const preco = document.createElement('span')
    preco.textContent = formatarMoeda(item.price)

    let timerFeedback = null
    const btnAdicionar = document.createElement('button')
    btnAdicionar.type = 'button'
    if (indisponivel) {
        btnAdicionar.disabled = true
        btnAdicionar.textContent = 'Indisponível'
    } else {
        btnAdicionar.textContent = 'Adicionar'
    }
    btnAdicionar.addEventListener('click', () => {
        if (indisponivel) return
        if (ehBebida) {
            adicionarBebidaDireto(item)
            btnAdicionar.textContent = 'Adicionado!'
            if (timerFeedback) {
                clearTimeout(timerFeedback)
            }
            timerFeedback = setTimeout(() => {
                btnAdicionar.textContent = 'Adicionar'
                timerFeedback = null
            }, 1000)
            return
        }

        abrirModalAdicionais({
            id: item.id,
            nome: String(item.name || ''),
            precoBase: Number(item.price),
        })
    })

    rodape.appendChild(preco)
    rodape.appendChild(btnAdicionar)

    card.appendChild(titulo)
    card.appendChild(descricao)
    card.appendChild(rodape)

    return card
}

async function carregarCardapio() {
    const res = await requisicaoApi('/menu', { method: 'GET' })
    if (!res.ok || !res.dados) {
        mostrarAvisoCardapio(MENSAGEM_CARDAPIO, 'Não foi possível carregar o cardápio no momento. Tente novamente.')
        return
    }

    const itens = extrairListaDados(res.dados)
    for (const item of itens) {
        const idSecao = MAPA_CATEGORIAS[normalizarTexto(item.category)]
        if (!idSecao) continue
        const secao = document.getElementById(idSecao)
        if (!secao) continue
        secao.appendChild(criarCardItem(item, idSecao))
    }
}

function atualizarTotalCombo() {
    let total = 0
    for (const registro of itensMonteCombo) {
        total += Number(registro.peca.price) * registro.getQuantidade()
    }
    if (SPAN_TOTAL_COMBO) {
        SPAN_TOTAL_COMBO.textContent = `Total: ${formatarMoeda(total)}`
    }
    return total
}

function criarCardPecaUnitaria(peca) {
    let quantidade = 0
    let passoQuantidade = 1
    const passoApi = Number(peca.quantity_step)
    if (Number.isInteger(passoApi) && passoApi > 1) {
        passoQuantidade = passoApi
    }

    const article = document.createElement('article')
    article.className = 'peca__item'

    const infoDiv = document.createElement('div')
    const nomePeca = document.createElement('h4')
    nomePeca.textContent = String(peca.name || '')
    const precoPeca = document.createElement('span')
    precoPeca.textContent = formatarMoeda(peca.price)
    infoDiv.appendChild(nomePeca)
    infoDiv.appendChild(precoPeca)

    if (passoQuantidade > 1) {
        const regraPeca = document.createElement('small')
        regraPeca.className = 'peca__regra'
        regraPeca.textContent = `Pedido de ${passoQuantidade} em ${passoQuantidade} un.`
        infoDiv.appendChild(regraPeca)
    }

    const contadorDiv = document.createElement('div')
    contadorDiv.className = 'contador'

    const btnMenos = document.createElement('button')
    btnMenos.type = 'button'
    btnMenos.className = 'btn-menos'
    btnMenos.textContent = '-'

    const spanQtd = document.createElement('span')
    spanQtd.textContent = '0'

    const btnMais = document.createElement('button')
    btnMais.type = 'button'
    btnMais.className = 'btn-mais'
    btnMais.textContent = '+'

    btnMais.addEventListener('click', () => {
        quantidade += passoQuantidade
        spanQtd.textContent = String(quantidade)
        mostrarAvisoCardapio(MENSAGEM_MONTE_COMBO, '')
        atualizarTotalCombo()
    })

    btnMenos.addEventListener('click', () => {
        if (quantidade > 0) {
            quantidade = Math.max(0, quantidade - passoQuantidade)
            spanQtd.textContent = String(quantidade)
            atualizarTotalCombo()
        }
    })

    contadorDiv.appendChild(btnMenos)
    contadorDiv.appendChild(spanQtd)
    contadorDiv.appendChild(btnMais)

    article.appendChild(infoDiv)
    article.appendChild(contadorDiv)

    itensMonteCombo.push({
        peca,
        getQuantidade: () => quantidade,
        zerar: () => {
            quantidade = 0
            spanQtd.textContent = '0'
        },
    })

    return article
}

async function carregarMonteSeuCombo() {
    if (!CONTAINER_UNIDADES) return

    const res = await requisicaoApi('/units', { method: 'GET' })
    if (!res.ok || !res.dados) {
        mostrarAvisoCardapio(MENSAGEM_MONTE_COMBO, 'Não foi possível carregar as peças unitárias no momento.')
        return
    }

    const unidades = extrairListaDados(res.dados)
    CONTAINER_UNIDADES.replaceChildren()
    itensMonteCombo.length = 0

    const grupos = {}
    for (const peca of unidades) {
        const categoria = String(peca.category || 'Peças')
        if (!grupos[categoria]) {
            grupos[categoria] = []
        }
        grupos[categoria].push(peca)
    }

    for (const categoria of Object.keys(grupos)) {
        const tituloCategoria = document.createElement('h3')
        tituloCategoria.textContent = categoria
        CONTAINER_UNIDADES.appendChild(tituloCategoria)

        for (const peca of grupos[categoria]) {
            CONTAINER_UNIDADES.appendChild(criarCardPecaUnitaria(peca))
        }
    }
}

if (BTN_ADICIONAR_COMBO) {
    BTN_ADICIONAR_COMBO.addEventListener('click', () => {
        const totalAtual = atualizarTotalCombo()

        if (totalAtual === 0) {
            mostrarAvisoCardapio(MENSAGEM_MONTE_COMBO, 'Selecione pelo menos uma peça para montar seu combo.')
            return
        }

        mostrarAvisoCardapio(MENSAGEM_MONTE_COMBO, '')
        const pecasEscolhidas = []
        const pecasDetalhadas = []
        for (const reg of itensMonteCombo) {
            const qtd = reg.getQuantidade()
            if (qtd > 0) {
                const nomePeca = String(reg.peca.name || '')
                pecasEscolhidas.push(`${qtd}x ${nomePeca}`)
                pecasDetalhadas.push({
                    unit_id: Number(reg.peca.id),
                    name: nomePeca,
                    quantity: qtd,
                })
            }
        }

        abrirModalAdicionais({
            nome: 'Combo Personalizado',
            precoBase: totalAtual,
            pecasCombo: pecasEscolhidas,
            pecasComboDetalhadas: pecasDetalhadas,
            aoConfirmar: () => {
                for (const reg of itensMonteCombo) {
                    reg.zerar()
                }
                atualizarTotalCombo()
            },
        })
    })
}

function normalizarIdSecao(idBruto) {
    const alvo = String(idBruto || '').replace(/^#/, '').trim()
    if (alvo === 'bolinha_de_salmao') {
        return 'entradas'
    }
    if (SECOES_VALIDAS.includes(alvo)) {
        return alvo
    }
    return 'promocoes'
}

function obterSecaoDaUrl() {
    if (!window.location || typeof window.location.hash !== 'string') {
        return 'promocoes'
    }
    return normalizarIdSecao(window.location.hash)
}

function abrirSecao(idSecao) {
    const secaoValida = normalizarIdSecao(idSecao)

    for (const secao of SECOES_CARDAPIO) {
        secao.classList.toggle('ativa', secao.id === secaoValida)
    }

    for (const link of LINKS_CATEGORIAS) {
        link.classList.toggle('ativo', link.getAttribute('href') === `#${secaoValida}`)
    }
}

for (const link of LINKS_CATEGORIAS) {
    link.addEventListener('click', (evento) => {
        evento.preventDefault()
        const href = link.getAttribute('href') || ''
        const idAlvo = href.replace(/^#/, '')
        abrirSecao(idAlvo)
    })
}

window.addEventListener('hashchange', () => {
    abrirSecao(obterSecaoDaUrl())
})

function obterMesaQrSalva() {
    try {
        if (typeof sessionStorage === 'undefined') return null
        const raw = sessionStorage.getItem(CHAVE_MESA_QR)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (parsed && Number.isInteger(Number(parsed.table_number)) && parsed.table_token) {
            return parsed
        }
        return null
    } catch (_err) {
        return null
    }
}

async function inicializarContextoMesaQr() {
    const search = window.location && typeof window.location.search === 'string' ? window.location.search : ''
    const params = new URLSearchParams(search)
    const mesaParam = params.get('mesa')
    const tokenParam = params.get('token')
    const mesaSalva = obterMesaQrSalva()

    const tableNum = mesaParam ? Number(mesaParam) : (mesaSalva ? Number(mesaSalva.table_number) : 0)
    const tableToken = tokenParam || (mesaSalva ? String(mesaSalva.table_token || '') : '')

    if (!Number.isInteger(tableNum) || tableNum < 1 || !tableToken) {
        return
    }

    const res = await requisicaoApi(`/public/mesa/${tableNum}?token=${encodeURIComponent(tableToken)}`, {
        method: 'GET',
    })
    if (!res.ok || !res.dados) {
        if (typeof sessionStorage !== 'undefined') {
            sessionStorage.removeItem(CHAVE_MESA_QR)
        }
        if (BANNER_MESA_QR) BANNER_MESA_QR.hidden = true
        mostrarAvisoCardapio(
            ERRO_MESA_QR,
            (res && res.erro) || 'QR Code da mesa inválido ou expirado. Solicite auxílio a um atendente.'
        )
        return
    }

    const mesaSalvaAnterior = obterMesaQrSalva()
    const payloadMesa = { table_number: Number(res.dados.table_number || tableNum), table_token: tableToken }
    if (
        mesaSalvaAnterior &&
        Number(mesaSalvaAnterior.table_number) === payloadMesa.table_number &&
        String(mesaSalvaAnterior.table_token) === payloadMesa.table_token
    ) {
        if (Number.isInteger(Number(mesaSalvaAnterior.order_id)) && Number(mesaSalvaAnterior.order_id) >= 1) {
            payloadMesa.order_id = Number(mesaSalvaAnterior.order_id)
        }
        if (typeof mesaSalvaAnterior.customer_name === 'string' && mesaSalvaAnterior.customer_name.trim()) {
            payloadMesa.customer_name = mesaSalvaAnterior.customer_name.trim()
        }
    }
    if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(CHAVE_MESA_QR, JSON.stringify(payloadMesa))
    }

    if (BANNER_MESA_QR) {
        BANNER_MESA_QR.textContent = `Você está pedindo na MESA ${String(payloadMesa.table_number).padStart(2, '0')}`
        BANNER_MESA_QR.hidden = false
    }

    if (res.dados.restaurant_open === false) {
        mostrarAvisoCardapio(
            ERRO_MESA_QR,
            res.dados.closed_message || 'O restaurante está fechado para novos pedidos no momento.'
        )
    } else {
        mostrarAvisoCardapio(ERRO_MESA_QR, '')
    }
}

async function inicializarPagina() {
    atualizarBarraCarrinho()
    abrirSecao(obterSecaoDaUrl())
    await Promise.allSettled([inicializarContextoMesaQr(), carregarCardapio(), carregarMonteSeuCombo()])
    if (LOADING_CARDAPIO) {
        LOADING_CARDAPIO.hidden = true
    }
}

inicializarPagina()
})();
