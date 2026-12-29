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
const IMAGEM_PECA_PADRAO = '../img/image_monte_seu_combo.png'

const MAPA_IMAGENS_PECAS = {
    sushi: '../img/pecas/sushi.jpg',
    joy: '../img/pecas/joy.jpg',
    maki: '../img/pecas/maki.jpg',
    uramaki: '../img/pecas/uramaki.jpg',
    sashimi: '../img/pecas/sashimi.jpg',
    hot: '../img/pecas/hot.jpg',
    'hot especial': '../img/pecas/hot_especial.jpg',
}

const MAPA_IMAGENS_COMBOS = {
    'combo shima start': '../img/imagens_combos/combo_shima_start.jpg',
    'combo shima uno': '../img/imagens_combos/combo_shima_uno.jpg',
    'combo shima mix': '../img/imagens_combos/combo_shima_mix.jpg',
    'combo shima fresh': '../img/imagens_combos/combo_shima_fresh.jpg',
}

const OPCOES_CATALOGO_FALLBACK = [
    { id: 1, type: 'piece_complement', name: 'Cream cheese', price: 1.0, is_active: true },
    { id: 2, type: 'piece_complement', name: 'Açúcar mascavo', price: 1.0, is_active: true },
    { id: 3, type: 'piece_complement', name: 'Alho-poró', price: 1.0, is_active: true },
    { id: 4, type: 'piece_complement', name: 'Cenoura frita', price: 1.0, is_active: true },
    { id: 5, type: 'piece_complement', name: 'Gambei', price: 1.0, is_active: true },
    { id: 6, type: 'piece_complement', name: 'Geleia de morango', price: 1.0, is_active: true },
    { id: 7, type: 'piece_complement', name: 'Geleia de pimenta', price: 1.0, is_active: true },
    { id: 8, type: 'piece_complement', name: 'Doritos', price: 1.0, is_active: true },
    { id: 9, type: 'standalone_addon', name: 'Molho tarê', price: 3.0, is_active: true },
    { id: 10, type: 'standalone_addon', name: 'Molho shoyo', price: 3.0, is_active: true },
    { id: 11, type: 'standalone_addon', name: 'Gengibre', price: 4.0, is_active: true },
    { id: 12, type: 'standalone_addon', name: 'Wasabi', price: 4.0, is_active: true },
    { id: 13, type: 'yakisoba_vegetable', name: 'Brócolis', price: 0.0, is_active: true },
    { id: 14, type: 'yakisoba_vegetable', name: 'Couve-flor', price: 0.0, is_active: true },
    { id: 15, type: 'yakisoba_vegetable', name: 'Repolho', price: 0.0, is_active: true },
    { id: 16, type: 'yakisoba_vegetable', name: 'Cenoura', price: 0.0, is_active: true },
    { id: 17, type: 'yakisoba_protein', name: 'Frango', price: 0.0, is_active: true },
    { id: 18, type: 'yakisoba_protein', name: 'Carne', price: 0.0, is_active: true },
    { id: 19, type: 'big_hot_jelly', name: 'Geleia de morango', price: 0.0, is_active: true },
    { id: 20, type: 'big_hot_jelly', name: 'Geleia de pimenta', price: 0.0, is_active: true },
    { id: 21, type: 'big_hot_jelly', name: 'Geleia de menta com hortelã', price: 0.0, is_active: true },
]

const SECOES_VALIDAS = [
    'destaques',
    'promocoes',
    'combos_individuais',
    'combos_classic',
    'combos_premium',
    'monte_seu_combo',
    'temaki',
    'entradas',
    'yakisoba',
    'bebidas',
    'molhos_adicionais',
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
const BUSCA_CARDAPIO = document.querySelector('#buscaCardapio')
const BTN_LIMPAR_BUSCA_CARDAPIO = document.querySelector('#btnLimparBuscaCardapio')
const SECAO_RESULTADOS_BUSCA = document.querySelector('#resultados_busca_cardapio')
const TITULO_RESULTADOS_BUSCA = document.querySelector('#tituloResultadosBusca')
const LISTA_RESULTADOS_BUSCA = document.querySelector('#listaResultadosBusca')
const TOAST_CARDAPIO = document.querySelector('#toastCardapio')
const TOAST_CARDAPIO_TEXTO = document.querySelector('#toastCardapioTexto')
const BTN_VOLTAR_TOPO_CARDAPIO = document.querySelector('#btnVoltarTopoCardapio')

const MODAL_ADICIONAIS = document.querySelector('#modal_adicionais')
const MODAL_TITULO = document.querySelector('#modal_adicionais_titulo')
const MODAL_GRUPOS = document.querySelector('#modal_grupos_complementos')
const MODAL_YAKISOBA = document.querySelector('#modal_yakisoba_opcoes')
const MODAL_BIGHOT = document.querySelector('#modal_bighot_opcoes')
const MODAL_ADICIONAIS_PECA = document.querySelector('#modal_adicionais_peca')
const MODAL_ERRO = document.querySelector('#modal_adicionais_erro')
const MODAL_PRECO_DINAMICO = document.querySelector('#modal_preco_dinamico')
const BTN_FECHAR_MODAL = document.querySelector('#fechar_modal')
const BTN_CONFIRMAR_ADICIONAIS = document.querySelector('#confirmar_adicionais')
const CAMPO_OBSERVACAO = document.querySelector('#observacao_pedido')

const MODAL_LIGHTBOX = document.querySelector('#modal_imagem_expandida')
const LIGHTBOX_IMAGEM = document.querySelector('#lightbox_imagem')
const LIGHTBOX_TITULO = document.querySelector('#lightbox_titulo')
const LIGHTBOX_SUBTITULO = document.querySelector('#lightbox_subtitulo')
const BTN_FECHAR_LIGHTBOX = document.querySelector('#btn_fechar_lightbox')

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
let catalogOptions = OPCOES_CATALOGO_FALLBACK.slice()
let itemEmSelecao = null
let todosItensMenuCache = []
let secaoAnteriorBusca = 'destaques'
let timerBuscaCardapio = null
let timerToastCardapio = null

function mostrarToastCardapio(nomeItem) {
    if (!TOAST_CARDAPIO || !TOAST_CARDAPIO_TEXTO) return
    const rotulo = String(nomeItem || 'Item').trim() || 'Item'
    TOAST_CARDAPIO_TEXTO.textContent = `${rotulo} adicionado ao carrinho`
    TOAST_CARDAPIO.hidden = false
    if (timerToastCardapio !== null) {
        clearTimeout(timerToastCardapio)
    }
    timerToastCardapio = setTimeout(() => {
        timerToastCardapio = null
        if (TOAST_CARDAPIO) TOAST_CARDAPIO.hidden = true
    }, 3200)
}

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

function obterOpcoesPorTipo(tipo, apenasAtivas) {
    return catalogOptions.filter((o) => {
        if (!o || o.type !== tipo) return false
        if (apenasAtivas && o.is_active === false) return false
        return true
    })
}

function ehYakisobaPuro(item) {
    if (!item) return false
    const cat = normalizarTexto(item.category)
    return cat === 'yakisoba' || cat === 'yakisobas'
}

function ehPromoYakisoba(item) {
    if (!item) return false
    const cat = normalizarTexto(item.category)
    const nome = normalizarTexto(item.name)
    return (cat === 'promocoes' || cat === 'promocao') && nome.startsWith('yakisoba')
}

function ehYakisobaUnificado(item) {
    if (!ehYakisobaPuro(item)) return false
    const nome = normalizarTexto(item.name)
    if (nome.includes('frango') || nome.includes('carne') || nome.includes('misto')) {
        return false
    }
    return (
        nome.includes('pequeno') ||
        nome.includes('medio') ||
        nome.includes('grande') ||
        nome.includes('familia')
    )
}

function ehYakisobaComSaborNoModal(item) {
    return ehPromoYakisoba(item) || ehYakisobaUnificado(item)
}

function obterAdicionalSaborYakisoba(item, sabor) {
    if (!ehYakisobaUnificado(item)) return 0
    const saborLimpo = String(sabor || '').replace(/^\s*sabor\s*:\s*/i, '')
    const s = normalizarTexto(saborLimpo)
    if (!s || s === 'frango') return 0
    const nome = normalizarTexto(item.name)
    if (nome.includes('familia')) return 0
    if (nome.includes('pequeno')) {
        return s === 'carne' || s === 'misto' ? 2.0 : 0
    }
    if (nome.includes('medio') || nome.includes('grande')) {
        if (s === 'carne') return 2.0
        if (s === 'misto') return 4.0
    }
    return 0
}

function obterProteinaPausadaYakisoba(item) {
    const proteinas = obterOpcoesPorTipo('yakisoba_protein', false)
    const pausadas = new Map(
        proteinas.filter((p) => p.is_active === false).map((p) => [normalizarTexto(p.name), p.name])
    )
    if (pausadas.size === 0) return null

    if (ehYakisobaComSaborNoModal(item)) {
        const ativas = proteinas.filter((p) => p.is_active !== false)
        if (proteinas.length > 0 && ativas.length === 0) {
            return 'Frango/Carne'
        }
        return null
    }

    if (ehYakisobaPuro(item)) {
        const nome = normalizarTexto(item.name)
        if (nome.includes('misto')) {
            return pausadas.get('frango') || pausadas.get('carne') || null
        }
        if (nome.includes('frango')) {
            return pausadas.get('frango') || null
        }
        if (nome.includes('carne')) {
            return pausadas.get('carne') || null
        }
        return null
    }

    return null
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

function obterImagemPadraoPeca(peca) {
    const catNorm = normalizarTexto(peca && peca.category)
    if (MAPA_IMAGENS_PECAS[catNorm]) {
        return MAPA_IMAGENS_PECAS[catNorm]
    }
    const nomeNorm = normalizarTexto(peca && peca.name)
    if (nomeNorm.includes('hot especial') || (catNorm.includes('hot') && nomeNorm.includes('especial'))) {
        return MAPA_IMAGENS_PECAS['hot especial']
    }
    for (const [chave, caminho] of Object.entries(MAPA_IMAGENS_PECAS)) {
        if (nomeNorm.startsWith(chave) || catNorm.includes(chave)) {
            return caminho
        }
    }
    return IMAGEM_PECA_PADRAO
}

function validarUrlImagemSeguraComFallback(urlBruta, fallback) {
    if (typeof urlBruta !== 'string') return fallback
    const limpa = urlBruta.trim()
    if (!limpa) return fallback
    if (/[\x00-\x1F\x7F\\]/.test(limpa) || limpa.includes('..')) {
        return fallback
    }
    if (/%2e%2e|%5c/i.test(limpa)) {
        return fallback
    }
    if (limpa.startsWith('/') && !limpa.startsWith('//')) {
        const apenasCaminho = limpa.split(/[?#]/)[0]
        try {
            const decodificado = decodeURIComponent(apenasCaminho)
            if (/[\x00-\x1F\x7F\\]/.test(decodificado)) return fallback
            const segmentos = decodificado.split('/')
            if (segmentos.includes('.') || segmentos.includes('..')) return fallback
            if (!temExtensaoImagemSegura(decodificado)) return fallback
            return `${API_URL}${limpa}`
        } catch (_erro) {
            return fallback
        }
    }
    try {
        const parsed = new URL(limpa)
        if (parsed.username || parsed.password) return fallback
        const ambienteLocal = estaEmAmbienteLocal()
        if (ambienteLocal) {
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return fallback
            if (ehHostPrivadoOuInterno(parsed.hostname, true)) return fallback
        } else {
            if (parsed.protocol !== 'https:') return fallback
            if (ehHostPrivadoOuInterno(parsed.hostname, false)) return fallback
        }
        const caminhoDecodificado = decodeURIComponent(parsed.pathname || '')
        if (/[\x00-\x1F\x7F\\]/.test(caminhoDecodificado)) return fallback
        const segmentosUrl = caminhoDecodificado.split('/')
        if (segmentosUrl.includes('.') || segmentosUrl.includes('..')) return fallback
        if (!temExtensaoImagemSegura(caminhoDecodificado)) return fallback
        return parsed.href
    } catch (_erro) {
        return fallback
    }
}

function resolverUrlImagemPeca(peca) {
    const fallback = obterImagemPadraoPeca(peca)
    if (!peca || typeof peca.image_url !== 'string' || !peca.image_url.trim()) {
        return fallback
    }
    return validarUrlImagemSeguraComFallback(peca.image_url, fallback)
}

function abrirLightboxImagem({ src, titulo, subtitulo }) {
    if (!MODAL_LIGHTBOX || !LIGHTBOX_IMAGEM || !src) return
    LIGHTBOX_IMAGEM.setAttribute('src', src)
    LIGHTBOX_IMAGEM.setAttribute('alt', String(titulo || 'Foto ampliada'))
    if (LIGHTBOX_TITULO) LIGHTBOX_TITULO.textContent = String(titulo || '')
    if (LIGHTBOX_SUBTITULO) LIGHTBOX_SUBTITULO.textContent = String(subtitulo || '')
    if (typeof MODAL_LIGHTBOX.showModal === 'function') {
        if (!MODAL_LIGHTBOX.open) MODAL_LIGHTBOX.showModal()
    } else {
        MODAL_LIGHTBOX.setAttribute('open', 'open')
    }
}

function fecharLightboxImagem() {
    if (!MODAL_LIGHTBOX) return
    if (typeof MODAL_LIGHTBOX.close === 'function' && MODAL_LIGHTBOX.open) {
        MODAL_LIGHTBOX.close()
    } else {
        MODAL_LIGHTBOX.removeAttribute('open')
    }
}

if (BTN_FECHAR_LIGHTBOX) {
    BTN_FECHAR_LIGHTBOX.addEventListener('click', fecharLightboxImagem)
}
if (MODAL_LIGHTBOX) {
    MODAL_LIGHTBOX.addEventListener('click', (evento) => {
        if (evento.target === MODAL_LIGHTBOX) fecharLightboxImagem()
    })
    MODAL_LIGHTBOX.addEventListener('keydown', (evento) => {
        if (evento.key === 'Escape') fecharLightboxImagem()
    })
}

function extrairListaDados(dados) {
    if (Array.isArray(dados)) return dados
    if (dados && Array.isArray(dados.data)) return dados.data
    return []
}

function calcularExtrasAtuaisModal() {
    let totalExtras = 0

    if (MODAL_GRUPOS) {
        const seletoresPagos = MODAL_GRUPOS.querySelectorAll('select.grupo__cobertura-paga')
        for (const sel of seletoresPagos) {
            if (sel.value && sel.value !== '') {
                const pieceCount = Number(sel.dataset.pieceCount || 1)
                const opt = catalogOptions.find((o) => String(o.id) === String(sel.value))
                const unitPrice = sel.dataset.unitPrice
                    ? Number(sel.dataset.unitPrice)
                    : (opt ? Number(opt.price || 1) : 1)
                totalExtras += unitPrice * pieceCount
            }
        }
    }

    if (MODAL_YAKISOBA && !MODAL_YAKISOBA.hidden && itemEmSelecao && itemEmSelecao.rawItem) {
        const selSabor = MODAL_YAKISOBA.querySelector('#yakisoba_sabor_select')
        if (selSabor && selSabor.value) {
            totalExtras += obterAdicionalSaborYakisoba(itemEmSelecao.rawItem, selSabor.value)
        }
    }

    if (MODAL_BIGHOT && !MODAL_BIGHOT.hidden) {
        const selGeleia = MODAL_BIGHOT.querySelector('#bighot_geleia_select')
        if (selGeleia && selGeleia.value && selGeleia.value !== '__none__') {
            const optGeleia = catalogOptions.find(
                (o) => o.type === 'big_hot_jelly' && String(o.id) === String(selGeleia.value)
            )
            if (optGeleia && Number(optGeleia.price) > 0) {
                totalExtras += Number(optGeleia.price)
            }
        }
    }

    if (MODAL_ADICIONAIS_PECA && !MODAL_ADICIONAIS_PECA.hidden) {
        const linhas = MODAL_ADICIONAIS_PECA.querySelectorAll('.adicional__item')
        for (const linha of linhas) {
            const spanQtd = linha.querySelector('.contador span')
            const qtd = Number(spanQtd ? spanQtd.textContent : 0)
            if (qtd > 0) {
                totalExtras += Number(linha.dataset.preco || 0) * qtd
            }
        }
    }

    return Number(totalExtras.toFixed(2))
}

function atualizarPrecoDinamicoModal() {
    if (!MODAL_PRECO_DINAMICO || !itemEmSelecao) return
    const total = Number((Number(itemEmSelecao.precoBase || 0) + calcularExtrasAtuaisModal()).toFixed(2))
    MODAL_PRECO_DINAMICO.textContent = `Total do item: ${formatarMoeda(total)}`
}

function ehBigHotItem(item) {
    if (!item) return false
    const nome = normalizarTexto(item.name || item.nome).replace(/-/g, ' ')
    return /\bbig\s+hot\b/.test(nome)
}

function renderizarModalPersonalizacao(item) {
    const rawItem = item.rawItem || null
    const ehYakPuro = rawItem ? ehYakisobaPuro(rawItem) : false
    const ehYakPromo = rawItem ? ehPromoYakisoba(rawItem) : false
    const ehBigHot = rawItem ? ehBigHotItem(rawItem) : ehBigHotItem(item)
    const complementosAtivos = obterOpcoesPorTipo('piece_complement', true)

    if (MODAL_TITULO) {
        MODAL_TITULO.textContent = item.nome ? `Personalizar: ${item.nome}` : 'Personalize seu pedido'
    }
    mostrarAvisoCardapio(MODAL_ERRO, '')

    // 1) Grupos de complementos do combo (ex.: Combo Shima Hot, Joy Cream Cheese)
    if (MODAL_GRUPOS) {
        MODAL_GRUPOS.replaceChildren()
        const grupos = !ehBigHot && rawItem && Array.isArray(rawItem.complement_groups) ? rawItem.complement_groups : []
        if (grupos.length > 0) {
            MODAL_GRUPOS.hidden = false
            const h4 = document.createElement('h4')
            h4.textContent = 'Complementos das peças do combo'
            MODAL_GRUPOS.appendChild(h4)

            for (const grupo of grupos) {
                const bloco = document.createElement('div')
                bloco.className = 'grupo__complemento'
                bloco.dataset.groupId = String(grupo.id)
                bloco.dataset.groupMode = String(grupo.group_mode || 'swap_free')

                const defOptFromApi = grupo.defaultOption || null
                const defOptLocal = grupo.default_option_id
                    ? catalogOptions.find((o) => Number(o.id) === Number(grupo.default_option_id))
                    : null
                const defOpt = defOptLocal || defOptFromApi
                const padraoPausado = Boolean(defOpt && defOpt.is_active === false)

                if (grupo.group_mode === 'base_paid_topping') {
                    const tituloGrupo = document.createElement('strong')
                    tituloGrupo.className = 'grupo__titulo'
                    tituloGrupo.textContent = String(grupo.label || 'Peças')
                    bloco.appendChild(tituloGrupo)

                    if (grupo.allow_remove !== false && defOpt) {
                        const lblManter = document.createElement('label')
                        lblManter.className = 'grupo__check'
                        const chkManter = document.createElement('input')
                        chkManter.type = 'checkbox'
                        chkManter.className = 'grupo__manter-base'
                        chkManter.checked = true
                        chkManter.dataset.groupId = String(grupo.id)
                        chkManter.dataset.groupLabel = String(grupo.label || '')
                        chkManter.dataset.originalName = String(defOpt.name || 'Cream cheese')
                        lblManter.appendChild(chkManter)
                        lblManter.appendChild(
                            document.createTextNode(` Manter ${defOpt.name} (desmarcar = Sem ${defOpt.name}, grátis)`)
                        )
                        bloco.appendChild(lblManter)
                    }

                    const pieceCount = Number(grupo.piece_count || 1)
                    const unitExtra = grupo.extra_unit_price !== null && grupo.extra_unit_price !== undefined
                        ? Number(grupo.extra_unit_price)
                        : 1.0
                    const custoGrupo = Number((unitExtra * pieceCount).toFixed(2))

                    const lblCob = document.createElement('label')
                    lblCob.className = 'grupo__label'
                    lblCob.textContent = `Adicionar cobertura nas ${pieceCount} peças (+ ${formatarMoeda(custoGrupo)}):`
                    bloco.appendChild(lblCob)

                    const selCob = document.createElement('select')
                    selCob.className = 'grupo__cobertura-paga'
                    selCob.dataset.groupId = String(grupo.id)
                    selCob.dataset.groupLabel = String(grupo.label || '')
                    selCob.dataset.pieceCount = String(pieceCount)
                    selCob.dataset.unitPrice = String(unitExtra)

                    const optNenhuma = document.createElement('option')
                    optNenhuma.value = ''
                    optNenhuma.textContent = 'Nenhuma cobertura extra (R$ 0,00)'
                    selCob.appendChild(optNenhuma)

                    for (const comp of complementosAtivos) {
                        if (defOpt && normalizarTexto(comp.name) === normalizarTexto(defOpt.name)) {
                            continue
                        }
                        const optEl = document.createElement('option')
                        optEl.value = String(comp.id)
                        optEl.textContent = `${comp.name} (+ ${formatarMoeda(custoGrupo)})`
                        selCob.appendChild(optEl)
                    }
                    selCob.value = ''
                    selCob.addEventListener('change', atualizarPrecoDinamicoModal)
                    bloco.appendChild(selCob)
                } else {
                    const lbl = document.createElement('label')
                    lbl.className = 'grupo__label'
                    lbl.textContent = `${grupo.label} (troca ou retirada grátis):`
                    bloco.appendChild(lbl)

                    if (padraoPausado) {
                        const avisoPausa = document.createElement('p')
                        avisoPausa.className = 'grupo__aviso-pausa'
                        avisoPausa.textContent = `Indisponível no momento (${defOpt.name}) — escolha outro complemento ou "Sem complemento".`
                        bloco.appendChild(avisoPausa)
                    }

                    const sel = document.createElement('select')
                    sel.className = 'grupo__select'
                    sel.dataset.groupId = String(grupo.id)
                    sel.dataset.groupLabel = String(grupo.label || '')
                    sel.dataset.defaultId = defOpt ? String(defOpt.id) : ''
                    sel.dataset.defaultName = defOpt ? String(defOpt.name) : ''
                    sel.dataset.defaultPaused = padraoPausado ? 'true' : 'false'

                    if (padraoPausado) {
                        const optPlaceholder = document.createElement('option')
                        optPlaceholder.value = ''
                        optPlaceholder.textContent = '-- Escolha um complemento disponível --'
                        sel.appendChild(optPlaceholder)
                    }

                    for (const comp of complementosAtivos) {
                        const optEl = document.createElement('option')
                        optEl.value = String(comp.id)
                        const ehPadrao = defOpt && Number(comp.id) === Number(defOpt.id)
                        optEl.textContent = ehPadrao ? `${comp.name} (Padrão)` : `${comp.name} (Troca grátis)`
                        sel.appendChild(optEl)
                    }

                    if (grupo.allow_remove !== false) {
                        const optRemover = document.createElement('option')
                        optRemover.value = '__remove__'
                        optRemover.textContent = 'Sem complemento (Retirar)'
                        sel.appendChild(optRemover)
                    }

                    if (padraoPausado) {
                        sel.value = ''
                    } else if (defOpt) {
                        sel.value = String(defOpt.id)
                    } else if (complementosAtivos.length > 0) {
                        sel.value = String(complementosAtivos[0].id)
                    }

                    bloco.appendChild(sel)
                }

                MODAL_GRUPOS.appendChild(bloco)
            }
        } else {
            MODAL_GRUPOS.hidden = true
        }
    }

    // 2) Opções do Yakisoba (legumes ativos/pausados e sabor para Promoções Yakisoba + 10 Hot)
    if (MODAL_YAKISOBA) {
        MODAL_YAKISOBA.replaceChildren()
        if (ehYakPuro || ehYakPromo) {
            MODAL_YAKISOBA.hidden = false
            const legumes = obterOpcoesPorTipo('yakisoba_vegetable', false)
            const proteinas = obterOpcoesPorTipo('yakisoba_protein', false)

            if (ehYakisobaComSaborNoModal(rawItem)) {
                const h4Sabor = document.createElement('h4')
                h4Sabor.textContent = 'Sabor do Yakisoba (obrigatório)'
                MODAL_YAKISOBA.appendChild(h4Sabor)

                const pausadasProt = new Set(
                    proteinas.filter((p) => p.is_active === false).map((p) => normalizarTexto(p.name))
                )
                const selSabor = document.createElement('select')
                selSabor.setAttribute('id', 'yakisoba_sabor_select')
                selSabor.className = 'grupo__select'

                const sabores = [
                    { nome: 'Frango', req: ['frango'] },
                    { nome: 'Carne', req: ['carne'] },
                    { nome: 'Misto', req: ['frango', 'carne'] },
                ]
                const precoBaseYak = Number(item.precoBase || (rawItem && rawItem.price) || 0)
                const ehUnificado = ehYakisobaUnificado(rawItem)
                let primeiroDisponivel = ''
                for (const s of sabores) {
                    const bloqueado = s.req.some((r) => pausadasProt.has(r))
                    const extraSabor = obterAdicionalSaborYakisoba(rawItem, s.nome)
                    const precoSabor = Number((precoBaseYak + extraSabor).toFixed(2))
                    const optEl = document.createElement('option')
                    optEl.value = bloqueado ? '' : s.nome
                    optEl.disabled = bloqueado
                    if (bloqueado) {
                        optEl.textContent = `${s.nome} (Indisponível hoje)`
                    } else if (ehUnificado) {
                        optEl.textContent =
                            extraSabor > 0
                                ? `${s.nome} (${formatarMoeda(precoSabor)} | +${formatarMoeda(extraSabor)})`
                                : `${s.nome} (${formatarMoeda(precoSabor)})`
                    } else {
                        optEl.textContent = s.nome
                    }
                    selSabor.appendChild(optEl)
                    if (!bloqueado && !primeiroDisponivel) {
                        primeiroDisponivel = s.nome
                    }
                }
                selSabor.value = primeiroDisponivel
                selSabor.addEventListener('change', atualizarPrecoDinamicoModal)
                selSabor.addEventListener('input', atualizarPrecoDinamicoModal)
                MODAL_YAKISOBA.appendChild(selSabor)
            }

            const legumesPausados = legumes.filter((l) => l.is_active === false)
            if (legumesPausados.length > 0) {
                const avisoLeg = document.createElement('p')
                avisoLeg.className = 'grupo__aviso-pausa'
                avisoLeg.textContent = `Indisponível hoje (vai sem): ${legumesPausados.map((l) => l.name).join(', ')}`
                MODAL_YAKISOBA.appendChild(avisoLeg)
            }

            const legumesAtivos = legumes.filter((l) => l.is_active !== false)
            if (legumesAtivos.length > 0) {
                const h4Leg = document.createElement('h4')
                h4Leg.textContent = 'Legumes do Yakisoba (desmarque se quiser retirar — grátis)'
                MODAL_YAKISOBA.appendChild(h4Leg)

                for (const leg of legumesAtivos) {
                    const lbl = document.createElement('label')
                    lbl.className = 'grupo__check'
                    const chk = document.createElement('input')
                    chk.type = 'checkbox'
                    chk.className = 'yakisoba__legume-check'
                    chk.checked = true
                    chk.dataset.optionId = String(leg.id)
                    chk.dataset.optionName = String(leg.name)
                    lbl.appendChild(chk)
                    lbl.appendChild(document.createTextNode(` ${leg.name}`))
                    MODAL_YAKISOBA.appendChild(lbl)
                }
            }
        } else {
            MODAL_YAKISOBA.hidden = true
        }
    }

    // 2.5) Opções exclusivas de geleia do Big Hot (oculta todos os outros complementos)
    if (MODAL_BIGHOT) {
        MODAL_BIGHOT.replaceChildren()
        if (ehBigHot) {
            MODAL_BIGHOT.hidden = false
            const geleiasAtivas = obterOpcoesPorTipo('big_hot_jelly', true)
            const h4Geleia = document.createElement('h4')
            h4Geleia.textContent = 'Geleia do Big Hot'
            MODAL_BIGHOT.appendChild(h4Geleia)

            if (geleiasAtivas.length === 0) {
                const avisoSem = document.createElement('p')
                avisoSem.className = 'grupo__aviso-pausa'
                avisoSem.textContent = 'Geleias indisponíveis no momento — seu Big Hot será preparado sem geleia.'
                MODAL_BIGHOT.appendChild(avisoSem)
            } else {
                const selGeleia = document.createElement('select')
                selGeleia.setAttribute('id', 'bighot_geleia_select')
                selGeleia.className = 'grupo__select'

                const optPlaceholder = document.createElement('option')
                optPlaceholder.value = ''
                optPlaceholder.textContent = '-- Escolha a geleia (ou Sem geleia) --'
                selGeleia.appendChild(optPlaceholder)

                for (const gel of geleiasAtivas) {
                    const optEl = document.createElement('option')
                    optEl.value = String(gel.id)
                    const precoGel = Number(gel.price || 0)
                    optEl.textContent =
                        precoGel > 0 ? `${gel.name} (+ ${formatarMoeda(precoGel)})` : String(gel.name)
                    selGeleia.appendChild(optEl)
                }

                const optNenhuma = document.createElement('option')
                optNenhuma.value = '__none__'
                optNenhuma.textContent = 'Sem geleia'
                selGeleia.appendChild(optNenhuma)

                selGeleia.value = ''
                selGeleia.addEventListener('change', atualizarPrecoDinamicoModal)
                selGeleia.addEventListener('input', atualizarPrecoDinamicoModal)
                MODAL_BIGHOT.appendChild(selGeleia)
            }
        } else {
            MODAL_BIGHOT.hidden = true
        }
    }

    // 3) Adicionais extras por peça (escondido nos Yakisobas puros e no Big Hot; sem molhos/gengibre/wasabi)
    if (MODAL_ADICIONAIS_PECA) {
        MODAL_ADICIONAIS_PECA.replaceChildren()
        if (!ehYakPuro && !ehBigHot && complementosAtivos.length > 0) {
            MODAL_ADICIONAIS_PECA.hidden = false
            const h4 = document.createElement('h4')
            h4.textContent = ehYakPromo
                ? 'Adicionais extras por peça nos 10 Hots (+ R$ 1,00)'
                : 'Adicionais extras por peça (+ R$ 1,00)'
            MODAL_ADICIONAIS_PECA.appendChild(h4)

            for (const comp of complementosAtivos) {
                const linha = document.createElement('div')
                linha.className = 'adicional__item'
                linha.dataset.optionId = String(comp.id)
                linha.dataset.nome = String(comp.name)
                linha.dataset.preco = String(Number(comp.price || 1).toFixed(2))

                const spanNome = document.createElement('span')
                spanNome.className = 'adicional__nome'
                spanNome.textContent = `${comp.name} `
                const strongPreco = document.createElement('strong')
                strongPreco.textContent = `+ ${formatarMoeda(comp.price)}`
                spanNome.appendChild(strongPreco)

                const contador = document.createElement('div')
                contador.className = 'contador'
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
                    spanQtd.textContent = String(Number(spanQtd.textContent) + 1)
                    atualizarPrecoDinamicoModal()
                })
                btnMenos.addEventListener('click', () => {
                    const atual = Number(spanQtd.textContent)
                    if (atual > 0) {
                        spanQtd.textContent = String(atual - 1)
                        atualizarPrecoDinamicoModal()
                    }
                })

                contador.appendChild(btnMenos)
                contador.appendChild(spanQtd)
                contador.appendChild(btnMais)
                linha.appendChild(spanNome)
                linha.appendChild(contador)
                MODAL_ADICIONAIS_PECA.appendChild(linha)
            }
        } else {
            MODAL_ADICIONAIS_PECA.hidden = true
        }
    }

    atualizarPrecoDinamicoModal()
}

function abrirModalAdicionais(item) {
    if (!MODAL_ADICIONAIS) return
    itemEmSelecao = item

    renderizarModalPersonalizacao(item)

    if (CAMPO_OBSERVACAO) {
        CAMPO_OBSERVACAO.value = ''
    }

    if (typeof MODAL_ADICIONAIS.showModal === 'function') {
        MODAL_ADICIONAIS.showModal()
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
        mostrarAvisoCardapio(MODAL_ERRO, '')

        const rawItem = itemEmSelecao.rawItem || null
        const customizations = []
        const customizationsResumo = []
        const adicionaisEscolhidos = []
        const adicionaisDetalhados = []
        let totalExtras = 0

        // 1) Coleta personalizações dos grupos do combo
        if (MODAL_GRUPOS && !MODAL_GRUPOS.hidden) {
            const seletoresTroca = MODAL_GRUPOS.querySelectorAll('select.grupo__select')
            for (const sel of seletoresTroca) {
                const val = String(sel.value || '')
                const groupId = Number(sel.dataset.groupId)
                const groupLabel = sel.dataset.groupLabel || ''
                const defaultId = sel.dataset.defaultId || ''
                const defaultPaused = sel.dataset.defaultPaused === 'true'

                if (!val) {
                    mostrarAvisoCardapio(
                        MODAL_ERRO,
                        `Escolha um complemento disponível ou "Sem complemento" para "${groupLabel}".`
                    )
                    return
                }

                if (val === '__remove__') {
                    customizations.push({
                        group_id: groupId,
                        customization_type: 'remove',
                    })
                    customizationsResumo.push(`${groupLabel} -> SEM complemento`)
                } else if (defaultPaused || val !== defaultId) {
                    const opt = catalogOptions.find((o) => String(o.id) === val)
                    const optName = opt ? opt.name : val
                    customizations.push({
                        group_id: groupId,
                        customization_type: 'swap',
                        option_id: Number(val),
                        option_name: optName,
                    })
                    customizationsResumo.push(`${groupLabel} -> TROCAR p/ ${optName}`)
                }
            }

            const checksManterBase = MODAL_GRUPOS.querySelectorAll('input.grupo__manter-base')
            for (const chk of checksManterBase) {
                if (!chk.checked) {
                    const groupId = Number(chk.dataset.groupId)
                    const groupLabel = chk.dataset.groupLabel || ''
                    const origName = chk.dataset.originalName || 'Cream cheese'
                    customizations.push({
                        group_id: groupId,
                        customization_type: 'remove',
                    })
                    customizationsResumo.push(`${groupLabel} -> SEM ${origName}`)
                }
            }

            const seletoresCobPaga = MODAL_GRUPOS.querySelectorAll('select.grupo__cobertura-paga')
            for (const sel of seletoresCobPaga) {
                const val = String(sel.value || '')
                if (!val) continue
                const groupId = Number(sel.dataset.groupId)
                const groupLabel = sel.dataset.groupLabel || ''
                const pieceCount = Number(sel.dataset.pieceCount || 1)
                const unitPrice = Number(sel.dataset.unitPrice || 1)
                const opt = catalogOptions.find((o) => String(o.id) === val)
                const optName = opt ? opt.name : val
                const subtotalGrupo = Number((unitPrice * pieceCount).toFixed(2))
                totalExtras += subtotalGrupo
                customizations.push({
                    group_id: groupId,
                    customization_type: 'paid_group_topping',
                    option_id: Number(val),
                    option_name: optName,
                })
                customizationsResumo.push(`${groupLabel} -> + ${optName} (+${formatarMoeda(subtotalGrupo)})`)
            }
        }

        // 2) Coleta opções do Yakisoba
        if (MODAL_YAKISOBA && !MODAL_YAKISOBA.hidden) {
            const selSabor = MODAL_YAKISOBA.querySelector('#yakisoba_sabor_select')
            if (selSabor) {
                if (!selSabor.value) {
                    mostrarAvisoCardapio(MODAL_ERRO, 'Selecione um sabor disponível para o Yakisoba.')
                    return
                }
                const extraSabor = obterAdicionalSaborYakisoba(rawItem, selSabor.value)
                totalExtras += extraSabor
                customizations.push({
                    customization_type: 'yakisoba_flavor',
                    value: selSabor.value,
                    option_name: selSabor.value,
                })
                customizationsResumo.push(
                    extraSabor > 0
                        ? `Sabor: ${selSabor.value} (+${formatarMoeda(extraSabor)})`
                        : `Sabor: ${selSabor.value}`
                )
            }

            const checksLegumes = MODAL_YAKISOBA.querySelectorAll('input.yakisoba__legume-check')
            for (const chk of checksLegumes) {
                if (!chk.checked) {
                    const optId = Number(chk.dataset.optionId)
                    const optName = chk.dataset.optionName || ''
                    customizations.push({
                        customization_type: 'yakisoba_remove_veg',
                        option_id: optId,
                        option_name: optName,
                    })
                    customizationsResumo.push(`Sem ${optName}`)
                }
            }

            const legumesPausados = obterOpcoesPorTipo('yakisoba_vegetable', false).filter(
                (l) => l.is_active === false
            )
            for (const lp of legumesPausados) {
                customizationsResumo.push(`Sem ${lp.name} (indisponível hoje)`)
            }
        }

        // 2.5) Coleta escolha exclusiva de geleia do Big Hot
        if (MODAL_BIGHOT && !MODAL_BIGHOT.hidden) {
            const selGeleia = MODAL_BIGHOT.querySelector('#bighot_geleia_select')
            if (!selGeleia) {
                customizations.push({
                    customization_type: 'big_hot_jelly',
                    value: 'Sem geleia',
                    option_name: 'Sem geleia',
                })
                customizationsResumo.push('Sem geleia')
            } else {
                const valGeleia = String(selGeleia.value || '')
                if (!valGeleia) {
                    mostrarAvisoCardapio(
                        MODAL_ERRO,
                        'Escolha uma opção de geleia ou "Sem geleia" para o Big Hot.'
                    )
                    return
                }
                if (valGeleia === '__none__') {
                    customizations.push({
                        customization_type: 'big_hot_jelly',
                        value: 'Sem geleia',
                        option_name: 'Sem geleia',
                    })
                    customizationsResumo.push('Sem geleia')
                } else {
                    const optGeleia = catalogOptions.find(
                        (o) => o.type === 'big_hot_jelly' && String(o.id) === valGeleia
                    )
                    const nomeGel = optGeleia ? optGeleia.name : valGeleia
                    const precoGel = optGeleia ? Number(optGeleia.price || 0) : 0
                    totalExtras += precoGel
                    customizations.push({
                        customization_type: 'big_hot_jelly',
                        option_id: Number(valGeleia),
                        option_name: nomeGel,
                        value: nomeGel,
                    })
                    customizationsResumo.push(
                        precoGel > 0 ? `Geleia: ${nomeGel} (+${formatarMoeda(precoGel)})` : `Geleia: ${nomeGel}`
                    )
                }
            }
        }

        // 3) Coleta adicionais extras por peça (+ R$ 1,00)
        const linhasExtras =
            MODAL_ADICIONAIS_PECA && !MODAL_ADICIONAIS_PECA.hidden
                ? MODAL_ADICIONAIS_PECA.querySelectorAll('.adicional__item')
                : []
        for (const linha of linhasExtras) {
            const spanQtd = linha.querySelector('.contador span')
            const qtd = Number(spanQtd ? spanQtd.textContent : 0)
            if (qtd > 0) {
                const precoUnitario = Number(linha.dataset.preco || 0)
                const nomeAdicional = String(linha.dataset.nome || '')
                const optId = Number(linha.dataset.optionId || 0)
                totalExtras += precoUnitario * qtd

                if (itemEmSelecao.id && rawItem) {
                    customizations.push({
                        customization_type: 'extra_piece',
                        ...(optId > 0 ? { option_id: optId } : {}),
                        option_name: nomeAdicional,
                        quantity: qtd,
                    })
                    customizationsResumo.push(`+ ${qtd}x ${nomeAdicional} (extra)`)
                } else {
                    adicionaisEscolhidos.push(`${qtd}x ${nomeAdicional}`)
                    adicionaisDetalhados.push({
                        ...(optId > 0 ? { catalog_option_id: optId } : {}),
                        name: nomeAdicional,
                        quantity: qtd,
                    })
                }
            }
        }

        const precoUnitarioFinal = Number((Number(itemEmSelecao.precoBase || 0) + totalExtras).toFixed(2))
        const pedidoFinal = {
            id: Date.now(),
            menu_item_id: itemEmSelecao.id || null,
            nome: itemEmSelecao.nome,
            quantidade: 1,
            precoUnitario: precoUnitarioFinal,
            precoTotal: precoUnitarioFinal,
            adicionais: adicionaisEscolhidos,
            adicionaisDetalhados,
            customizations,
            customizationsResumo,
            pecasCombo: itemEmSelecao.pecasCombo || [],
            pecasComboDetalhadas: itemEmSelecao.pecasComboDetalhadas || [],
            observacao: CAMPO_OBSERVACAO ? CAMPO_OBSERVACAO.value.trim() : '',
        }

        carrinho.push(pedidoFinal)
        salvarCarrinho()
        mostrarToastCardapio(pedidoFinal.nome)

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
        const semCustom = !Array.isArray(entrada.customizations) || entrada.customizations.length === 0
        const semObservacao = !entrada.observacao || !String(entrada.observacao).trim()
        if (mesmoMenuId && semAdicionais && semCustom && semObservacao) {
            itemExistente = entrada
            break
        }
    }

    if (itemExistente) {
        const novaQtd = Number(itemExistente.quantidade || 1) + 1
        itemExistente.quantidade = novaQtd
        itemExistente.precoUnitario = precoSeguro
        itemExistente.precoTotal = Number((precoSeguro * novaQtd).toFixed(2))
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
            customizations: [],
            customizationsResumo: [],
            pecasCombo: [],
            pecasComboDetalhadas: [],
            observacao: '',
        })
    }

    salvarCarrinho()
    mostrarToastCardapio(nomeBebida)
}

function adicionarAdicionalAvulsoDireto(opt) {
    const optId = Number(opt.id || 0)
    const nomeOpt = String(opt.name || '')
    const precoOpt = Number(opt.price || 0)
    const precoSeguro = Number.isFinite(precoOpt) ? precoOpt : 0

    let existente = null
    for (const entrada of carrinho) {
        if (
            entrada.isStandaloneAddon &&
            normalizarTexto(entrada.nome) === normalizarTexto(nomeOpt)
        ) {
            existente = entrada
            break
        }
    }

    if (existente) {
        const novaQtd = Number(existente.quantidade || 1) + 1
        existente.quantidade = novaQtd
        existente.precoUnitario = precoSeguro
        existente.precoTotal = Number((precoSeguro * novaQtd).toFixed(2))
    } else {
        carrinho.push({
            id: Date.now() + Math.floor(Math.random() * 1000),
            menu_item_id: null,
            isStandaloneAddon: true,
            catalog_option_id: optId || null,
            nome: nomeOpt,
            quantidade: 1,
            precoUnitario: precoSeguro,
            precoTotal: precoSeguro,
            adicionais: [],
            adicionaisDetalhados: [
                {
                    ...(optId > 0 ? { catalog_option_id: optId } : {}),
                    name: nomeOpt,
                    quantity: 1,
                },
            ],
            customizations: [],
            customizationsResumo: [],
            pecasCombo: [],
            pecasComboDetalhadas: [],
            observacao: '',
        })
    }

    salvarCarrinho()
    mostrarToastCardapio(nomeOpt)
}

function criarCardItem(item, idSecao, opcoesCard = {}) {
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
    const semEstoque = temEstoqueDefinido && Number(item.stock) <= 0
    const proteinaPausada = obterProteinaPausadaYakisoba(item)
    const pausadoPorPeca = Boolean(item.is_paused_by_unit)
    const indisponivel = semEstoque || Boolean(proteinaPausada) || pausadoPorPeca

    const imagemFallback = obterImagemPadraoItem(item, idSecao)
    const urlImagem = resolverUrlImagem(item, idSecao)
    const mostrarImagem = !ehBebida || urlImagem !== imagemFallback

    const card = document.createElement('article')
    card.dataset.menuItemId = String(item.id || '')
    if (indisponivel) {
        card.classList.add('card--indisponivel')
    }

    if (mostrarImagem) {
        const img = document.createElement('img')
        img.className = 'card__imagem--ampliavel'
        img.setAttribute('src', urlImagem)
        img.setAttribute('alt', String(item.name || 'Prato Shima'))
        img.setAttribute('tabindex', '0')
        img.setAttribute('role', 'button')
        img.setAttribute('aria-label', `Ampliar foto de ${String(item.name || 'prato')}`)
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
        const abrirFotoItem = () => {
            if (img.hidden) return
            abrirLightboxImagem({
                src: img.getAttribute('src') || urlImagem,
                titulo: `${String(item.name || '')}${sufixoQuantidade}`,
                subtitulo: formatarMoeda(item.price),
            })
        }
        img.addEventListener('click', abrirFotoItem)
        img.addEventListener('keydown', (evento) => {
            if (evento.key === 'Enter' || evento.key === ' ') {
                evento.preventDefault()
                abrirFotoItem()
            }
        })
        card.appendChild(img)
    }

    if (opcoesCard.rank && !indisponivel) {
        const seloRank = document.createElement('span')
        seloRank.className = 'badge__destaque'
        seloRank.textContent =
            Number(opcoesCard.rank) === 1
                ? '#1 Mais pedido'
                : `#${opcoesCard.rank} Destaque`
        card.appendChild(seloRank)
    }

    if (indisponivel) {
        const seloIndisponivel = document.createElement('span')
        seloIndisponivel.className = 'badge__indisponivel'
        seloIndisponivel.textContent = proteinaPausada
            ? `Indisponível hoje (${proteinaPausada})`
            : 'Indisponível'
        card.appendChild(seloIndisponivel)
    }

    const titulo = document.createElement('h3')
    titulo.textContent = `${String(item.name || '')}${sufixoQuantidade}`

    const descricao = document.createElement('p')
    let textoDesc = String(item.ingredients || item.description || '')
    if (ehYakisobaPuro(item) || ehPromoYakisoba(item)) {
        const legumesPausados = obterOpcoesPorTipo('yakisoba_vegetable', false).filter(
            (l) => l.is_active === false
        )
        if (legumesPausados.length > 0) {
            const aviso = `Indisponível hoje: ${legumesPausados.map((l) => l.name).join(', ')}.`
            textoDesc = textoDesc ? `${textoDesc} (${aviso})` : aviso
        }
    }
    descricao.textContent = textoDesc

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
            rawItem: item,
        })
    })

    rodape.appendChild(preco)
    rodape.appendChild(btnAdicionar)

    card.dataset.itemId = String(item.id || '')
    if (opcoesCard && opcoesCard.mostrarCategoria && item.category) {
        const seloCat = document.createElement('span')
        seloCat.className = 'card__categoria__selo'
        seloCat.textContent = String(item.category)
        card.appendChild(seloCat)
    }
    card.appendChild(titulo)
    card.appendChild(descricao)
    card.appendChild(rodape)

    return card
}

function renderizarMolhosEAdicionais() {
    const secao = document.getElementById('molhos_adicionais')
    if (!secao) return
    const h2 = secao.querySelector('h2')
    secao.replaceChildren()
    if (h2) secao.appendChild(h2)

    const avulsos = obterOpcoesPorTipo('standalone_addon', true)
    if (avulsos.length === 0) {
        const vazio = document.createElement('p')
        vazio.className = 'usuario__aviso'
        vazio.textContent = 'Nenhum molho ou adicional avulso disponível no momento.'
        secao.appendChild(vazio)
        return
    }

    for (const opt of avulsos) {
        const card = document.createElement('article')
        card.className = 'card__adicional-avulso'
        card.dataset.optionId = String(opt.id || '')
        card.dataset.optionName = String(opt.name || '')

        const titulo = document.createElement('h3')
        titulo.textContent = String(opt.name || '')

        const desc = document.createElement('p')
        desc.textContent = 'Adicional avulso — adicione diretamente ao seu pedido.'

        const rodape = document.createElement('div')
        rodape.className = 'card__rodape'

        const preco = document.createElement('span')
        preco.textContent = formatarMoeda(opt.price)

        let timerFb = null
        const btnAdd = document.createElement('button')
        btnAdd.type = 'button'
        btnAdd.textContent = 'Adicionar'
        btnAdd.addEventListener('click', () => {
            adicionarAdicionalAvulsoDireto(opt)
            btnAdd.textContent = 'Adicionado!'
            if (timerFb) clearTimeout(timerFb)
            timerFb = setTimeout(() => {
                btnAdd.textContent = 'Adicionar'
                timerFb = null
            }, 1000)
        })

        rodape.appendChild(preco)
        rodape.appendChild(btnAdd)
        card.appendChild(titulo)
        card.appendChild(desc)
        card.appendChild(rodape)
        secao.appendChild(card)
    }
}

async function carregarOpcoesCatalogo() {
    const res = await requisicaoApi('/catalog-options', { method: 'GET' })
    if (res && res.ok && res.dados) {
        const lista = extrairListaDados(res.dados)
        if (lista.length > 0) {
            catalogOptions = lista
        }
    }
    renderizarMolhosEAdicionais()
}

async function carregarDestaques(itensFallback = []) {
    const secaoDestaques = document.getElementById('destaques')
    if (!secaoDestaques) return
    const h2 = secaoDestaques.querySelector('h2')
    secaoDestaques.replaceChildren()
    if (h2) secaoDestaques.appendChild(h2)

    let destaques = []
    const res = await requisicaoApi('/menu/destaques', { method: 'GET' })
    if (res && res.ok && res.dados) {
        destaques = extrairListaDados(res.dados)
    }

    if (destaques.length === 0 && Array.isArray(itensFallback) && itensFallback.length > 0) {
        destaques = itensFallback
            .filter((it) => {
                const cat = normalizarTexto(it.category)
                return cat.includes('combo') || (cat.includes('promoc') && normalizarTexto(it.name).includes('combo'))
            })
            .slice(0, 8)
            .map((it, idx) => ({ ...it, highlight_rank: idx + 1 }))
    }

    destaques.forEach((item, idx) => {
        const rank = Number(item.highlight_rank || idx + 1)
        const idSecaoOriginal = MAPA_CATEGORIAS[normalizarTexto(item.category)] || 'destaques'
        secaoDestaques.appendChild(criarCardItem(item, idSecaoOriginal, { rank }))
    })
}

async function carregarCardapio() {
    const res = await requisicaoApi('/menu', { method: 'GET' })
    if (!res.ok || !res.dados) {
        mostrarAvisoCardapio(MENSAGEM_CARDAPIO, 'Não foi possível carregar o cardápio no momento. Tente novamente.')
        return []
    }

    const itens = extrairListaDados(res.dados)
    todosItensMenuCache = itens.slice()
    for (const item of itens) {
        const idSecao = MAPA_CATEGORIAS[normalizarTexto(item.category)]
        if (!idSecao) continue
        const secao = document.getElementById(idSecao)
        if (!secao) continue
        secao.appendChild(criarCardItem(item, idSecao))
    }
    return itens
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
    article.dataset.unitId = String(peca.id || '')

    const imagemFallbackPeca = obterImagemPadraoPeca(peca)
    const urlImagemPeca = resolverUrlImagemPeca(peca)
    const btnFoto = document.createElement('button')
    btnFoto.type = 'button'
    btnFoto.className = 'peca__thumb-btn'
    btnFoto.setAttribute('aria-label', `Ampliar foto de ${String(peca.name || 'peça')}`)

    const imgPeca = document.createElement('img')
    imgPeca.className = 'peca__thumb'
    imgPeca.setAttribute('src', urlImagemPeca)
    imgPeca.setAttribute('alt', String(peca.name || 'Peça unitária'))
    const filaFallbacks = []
    for (const candidato of [imagemFallbackPeca, IMAGEM_PECA_PADRAO]) {
        if (candidato && candidato !== urlImagemPeca && !filaFallbacks.includes(candidato)) {
            filaFallbacks.push(candidato)
        }
    }
    let indiceFallbackPeca = 0
    imgPeca.addEventListener('error', () => {
        if (indiceFallbackPeca < filaFallbacks.length) {
            imgPeca.setAttribute('src', filaFallbacks[indiceFallbackPeca])
            indiceFallbackPeca += 1
        }
    })
    btnFoto.appendChild(imgPeca)
    btnFoto.addEventListener('click', () => {
        abrirLightboxImagem({
            src: imgPeca.getAttribute('src') || urlImagemPeca,
            titulo: String(peca.name || ''),
            subtitulo: `${formatarMoeda(peca.price)} / un.`,
        })
    })

    const infoDiv = document.createElement('div')
    infoDiv.className = 'peca__info'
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

    article.appendChild(btnFoto)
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
    return 'destaques'
}

function obterSecaoDaUrl() {
    if (!window.location || typeof window.location.hash !== 'string') {
        return 'destaques'
    }
    return normalizarIdSecao(window.location.hash)
}

function abrirSecao(idSecao) {
    const secaoValida = normalizarIdSecao(idSecao)
    secaoAnteriorBusca = secaoValida

    for (const secao of SECOES_CARDAPIO) {
        secao.classList.toggle('ativa', secao.id === secaoValida)
    }

    for (const link of LINKS_CATEGORIAS) {
        link.classList.toggle('ativo', link.getAttribute('href') === `#${secaoValida}`)
    }
}

function aplicarBuscaCardapio(termoBruto) {
    if (!SECAO_RESULTADOS_BUSCA || !LISTA_RESULTADOS_BUSCA) return
    const termoLimpo = String(termoBruto || '').trim()
    if (BTN_LIMPAR_BUSCA_CARDAPIO) {
        BTN_LIMPAR_BUSCA_CARDAPIO.hidden = !termoLimpo
    }
    if (!termoLimpo) {
        SECAO_RESULTADOS_BUSCA.classList.remove('ativa')
        LISTA_RESULTADOS_BUSCA.replaceChildren()
        abrirSecao(secaoAnteriorBusca)
        return
    }

    const alvoNorm = normalizarTexto(termoLimpo)
    const vistos = new Set()
    const encontrados = []
    for (const item of todosItensMenuCache) {
        if (!item) continue
        const chave = item.id ? `id:${item.id}` : `nome:${normalizarTexto(item.name)}`
        if (vistos.has(chave)) continue
        const textoAlvo = normalizarTexto(
            `${item.name || ''} ${item.ingredients || ''} ${item.description || ''} ${item.category || ''}`
        )
        if (textoAlvo.includes(alvoNorm)) {
            vistos.add(chave)
            encontrados.push(item)
        }
    }

    for (const secao of SECOES_CARDAPIO) {
        secao.classList.toggle('ativa', secao.id === 'resultados_busca_cardapio')
    }
    for (const link of LINKS_CATEGORIAS) {
        link.classList.remove('ativo')
    }

    LISTA_RESULTADOS_BUSCA.replaceChildren()
    if (TITULO_RESULTADOS_BUSCA) {
        TITULO_RESULTADOS_BUSCA.textContent =
            encontrados.length > 0
                ? `Resultados da busca (${encontrados.length})`
                : 'Resultados da busca'
    }

    if (encontrados.length === 0) {
        const vazioBox = document.createElement('div')
        vazioBox.className = 'cardapio__busca__vazio'
        const vazioTexto = document.createElement('p')
        vazioTexto.textContent = `Nenhum item encontrado para "${termoLimpo}".`
        const btnLimparVazio = document.createElement('button')
        btnLimparVazio.type = 'button'
        btnLimparVazio.className = 'btn__limpar__busca__vazia'
        btnLimparVazio.setAttribute('id', 'btnLimparBuscaVaziaCardapio')
        btnLimparVazio.textContent = 'Limpar busca'
        btnLimparVazio.addEventListener('click', () => {
            if (timerBuscaCardapio !== null) {
                clearTimeout(timerBuscaCardapio)
                timerBuscaCardapio = null
            }
            if (BUSCA_CARDAPIO) {
                BUSCA_CARDAPIO.value = ''
                if (typeof BUSCA_CARDAPIO.focus === 'function') {
                    BUSCA_CARDAPIO.focus()
                }
            }
            aplicarBuscaCardapio('')
        })
        vazioBox.append(vazioTexto, btnLimparVazio)
        LISTA_RESULTADOS_BUSCA.appendChild(vazioBox)
        return
    }

    for (const item of encontrados) {
        const idSecaoOriginal = MAPA_CATEGORIAS[normalizarTexto(item.category)] || 'combos_individuais'
        LISTA_RESULTADOS_BUSCA.appendChild(
            criarCardItem(item, idSecaoOriginal, { mostrarCategoria: true })
        )
    }
}

if (BUSCA_CARDAPIO) {
    BUSCA_CARDAPIO.addEventListener('input', () => {
        if (timerBuscaCardapio !== null) {
            clearTimeout(timerBuscaCardapio)
        }
        const valor = BUSCA_CARDAPIO.value
        if (!String(valor || '').trim()) {
            aplicarBuscaCardapio('')
            return
        }
        timerBuscaCardapio = setTimeout(() => {
            timerBuscaCardapio = null
            aplicarBuscaCardapio(BUSCA_CARDAPIO.value)
        }, 100)
    })
}

if (BTN_LIMPAR_BUSCA_CARDAPIO) {
    BTN_LIMPAR_BUSCA_CARDAPIO.addEventListener('click', () => {
        if (timerBuscaCardapio !== null) {
            clearTimeout(timerBuscaCardapio)
            timerBuscaCardapio = null
        }
        if (BUSCA_CARDAPIO) {
            BUSCA_CARDAPIO.value = ''
            if (typeof BUSCA_CARDAPIO.focus === 'function') {
                BUSCA_CARDAPIO.focus()
            }
        }
        aplicarBuscaCardapio('')
    })
}

if (BTN_VOLTAR_TOPO_CARDAPIO) {
    BTN_VOLTAR_TOPO_CARDAPIO.addEventListener('click', () => {
        if (typeof window.scrollTo === 'function') {
            window.scrollTo({ top: 0, behavior: 'smooth' })
        }
    })
    if (typeof window.addEventListener === 'function') {
        window.addEventListener('scroll', () => {
            const y = Number(window.scrollY || 0)
            BTN_VOLTAR_TOPO_CARDAPIO.hidden = y <= 360
        })
    }
}

for (const link of LINKS_CATEGORIAS) {
    link.addEventListener('click', (evento) => {
        evento.preventDefault()
        if (BUSCA_CARDAPIO && BUSCA_CARDAPIO.value) {
            BUSCA_CARDAPIO.value = ''
            if (BTN_LIMPAR_BUSCA_CARDAPIO) BTN_LIMPAR_BUSCA_CARDAPIO.hidden = true
        }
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
    // Carrega opções primeiro para que cards de Yakisoba e Molhos já reflitam pausas imediatamente
    await Promise.allSettled([inicializarContextoMesaQr(), carregarOpcoesCatalogo()])
    const [resMenu] = await Promise.allSettled([carregarCardapio(), carregarMonteSeuCombo()])
    const itensMenu = resMenu && resMenu.status === 'fulfilled' ? resMenu.value : []
    await carregarDestaques(itensMenu).catch(() => {})
    if (LOADING_CARDAPIO) {
        LOADING_CARDAPIO.hidden = true
    }
}

inicializarPagina()
})();
