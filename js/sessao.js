"use strict";

// Isola o escopo do menu de sessão para não colidir com outros scripts da página
(function () {
const {
    CHAVE_USUARIO,
    ehIdPositivo,
    buscarToken,
    buscarUsuarioSalvo,
    salvarSessao,
    limparSessao,
    lerPayloadToken,
    tokenExpirado,
    agendarRenovacaoAutomatica,
    renovarToken,
    fazerLogout,
    requisicaoApi,
    resolverUrlImagemSegura,
    validarDestinoRelativo,
} = window.SHIMA_API

const BTN_PEDIR_AGORA = document.querySelector('#btnPedirAgora')
const MENU_USUARIO = document.querySelector('#menuUsuario')
const BTN_USUARIO = document.querySelector('#btnUsuario')
const NOME_USUARIO = document.querySelector('#nomeUsuario')
const DROPDOWN_USUARIO = document.querySelector('#dropdownUsuario')
const BTN_PERFIL = document.querySelector('#btnMenuPerfil')
const BTN_PEDIDOS = document.querySelector('#btnMenuPedidos')
const LINK_ADMIN = document.querySelector('#linkMenuAdmin')
const BTN_SAIR = document.querySelector('#btnMenuSair')
const AVISO_MENU = document.querySelector('#avisoMenuUsuario')
const LINKS_CARDAPIO = document.querySelectorAll('[data-destino-cardapio]')
const LISTA_DESTAQUES = document.querySelector('#listaDestaques')

const MAPA_SECOES_DESTAQUES = {
    promocoes: 'promocoes',
    'combos individuais': 'combos_individuais',
    'combos simples': 'combos_individuais',
    'combos classic': 'combos_classic',
    'combos premium': 'combos_premium',
    'monte seu combo': 'monte_seu_combo',
    temaki: 'temaki',
    entradas: 'entradas',
    yakisoba: 'yakisoba',
    bebidas: 'bebidas',
}

function resolverDestinoDestaque(item) {
    const categoria = String((item && item.category) || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
    const secao = MAPA_SECOES_DESTAQUES[categoria]
    if (secao) {
        return `cardapio.html#${secao}`
    }
    return 'cardapio.html'
}

function formatarPrecoDestaque(valor) {
    const num = Number(valor)
    if (!Number.isFinite(num) || num <= 0) return ''
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

// Carrega os combos marcados como destaque no Painel Admin (mantendo fallback estático se vazio/offline)
async function carregarDestaquesHome() {
    if (!LISTA_DESTAQUES) return

    const res = await requisicaoApi('/menu/?featured=true', { method: 'GET' })
    if (!res.ok) return

    let lista = []
    if (Array.isArray(res.dados)) {
        lista = res.dados
    } else if (res.dados && Array.isArray(res.dados.data)) {
        lista = res.dados.data
    }

    const destaques = lista.filter((item) => item && item.is_featured === true)
    if (destaques.length === 0) return

    LISTA_DESTAQUES.replaceChildren()
    destaques.forEach((item, indice) => {
        const destino = validarDestinoRelativo(resolverDestinoDestaque(item)) || 'cardapio.html'
        const link = document.createElement('a')
        link.setAttribute('href', destino)
        link.href = destino
        link.className = indice === 0 ? 'card__atalho card__atalho--destaque' : 'card__atalho'
        link.setAttribute('data-destino-cardapio', destino)

        const article = document.createElement('article')

        const img = document.createElement('img')
        const urlPrincipal =
            Array.isArray(item.images) && item.images.length > 0 && item.images[0]
                ? item.images[0].url
                : ''
        const srcSeguro = resolverUrlImagemSegura(urlPrincipal, '../img/image_combinado_tela_inicial.png')
        img.setAttribute('src', srcSeguro)
        img.src = srcSeguro
        img.setAttribute('alt', String(item.name || 'Destaque Shima'))

        const textoBox = document.createElement('div')
        const titulo = document.createElement('h3')
        titulo.textContent = String(item.name || 'Combo em destaque')

        const subtexto = document.createElement('p')
        const precoTexto = formatarPrecoDestaque(item.price)
        if (item.description && String(item.description).trim()) {
            subtexto.textContent = precoTexto
                ? `${String(item.description).trim()} • ${precoTexto}`
                : String(item.description).trim()
        } else if (precoTexto) {
            subtexto.textContent = precoTexto
        } else {
            subtexto.textContent = 'Confira no cardápio'
        }

        textoBox.appendChild(titulo)
        textoBox.appendChild(subtexto)
        article.appendChild(img)
        article.appendChild(textoBox)
        link.appendChild(article)
        LISTA_DESTAQUES.appendChild(link)
    })
}

function extrairIdUsuario(payload) {
    if (!payload || typeof payload !== 'object') {
        return null
    }
    let candidato = null
    if (payload.user && typeof payload.user === 'object') {
        candidato = payload.user.id
    } else {
        candidato = payload.id
    }
    if (!ehIdPositivo(candidato)) {
        return null
    }
    return Number(candidato)
}

function atualizarLinksCardapio() {
    for (const link of LINKS_CARDAPIO) {
        const destino = link.getAttribute('data-destino-cardapio')
        const destinoSeguro = validarDestinoRelativo(destino)
        if (!destinoSeguro) continue
        link.setAttribute('href', destinoSeguro)
    }
}

function fecharDropdown() {
    if (DROPDOWN_USUARIO) DROPDOWN_USUARIO.hidden = true
    if (BTN_USUARIO) BTN_USUARIO.setAttribute('aria-expanded', 'false')
    if (AVISO_MENU) {
        AVISO_MENU.textContent = ''
        AVISO_MENU.hidden = true
    }
}

function atualizarVisibilidadeAdmin(usuario) {
    if (!LINK_ADMIN) return
    // O papel do usuário é mantido apenas em memória para não expor role no localStorage
    if (usuario && usuario.role === 'admin') {
        LINK_ADMIN.hidden = false
        return
    }
    LINK_ADMIN.hidden = true
}

function mostrarLogado(nome) {
    if (NOME_USUARIO) {
        if (typeof nome === 'string' && nome.trim()) {
            NOME_USUARIO.textContent = nome.trim()
        } else {
            NOME_USUARIO.textContent = 'Minha conta'
        }
    }
    if (BTN_PEDIR_AGORA) BTN_PEDIR_AGORA.hidden = true
    if (MENU_USUARIO) MENU_USUARIO.hidden = false
    atualizarLinksCardapio()
}

function mostrarDeslogado() {
    fecharDropdown()
    atualizarVisibilidadeAdmin(null)
    if (MENU_USUARIO) MENU_USUARIO.hidden = true
    if (BTN_PEDIR_AGORA) BTN_PEDIR_AGORA.hidden = false
    atualizarLinksCardapio()
}

async function sincronizarPerfilServidor(userId) {
    const res = await requisicaoApi(`/users/${userId}`, {
        method: 'GET',
        comAuth: true,
    })

    if (res.ok && res.dados && res.dados.name) {
        salvarSessao(buscarToken(), res.dados)
        atualizarVisibilidadeAdmin(res.dados)
        mostrarLogado(res.dados.name)
        return
    }

    if (res.status === 401 || res.status === 403) {
        limparSessao()
        mostrarDeslogado()
    }
}

async function carregarSessao() {
    let token = buscarToken()

    if (token && !tokenExpirado(token)) {
        const payload = lerPayloadToken(token)
        const userId = extrairIdUsuario(payload)
        if (!userId) {
            limparSessao()
            mostrarDeslogado()
            return
        }

        const usuarioSalvo = buscarUsuarioSalvo()
        if (usuarioSalvo && usuarioSalvo.name) {
            mostrarLogado(usuarioSalvo.name)
        } else {
            mostrarLogado('Minha conta')
        }
        agendarRenovacaoAutomatica()
        await sincronizarPerfilServidor(userId)
        return
    }

    // Sem token em memória (nova página): usa resumo mínimo e autentica pelo cookie HttpOnly shima_access_token
    const usuarioBruto = localStorage.getItem(CHAVE_USUARIO)
    if (usuarioBruto !== null) {
        const usuarioSalvo = buscarUsuarioSalvo()
        if (!usuarioSalvo) {
            limparSessao()
            mostrarDeslogado()
            return
        }
        mostrarLogado(usuarioSalvo.name || 'Minha conta')
        await sincronizarPerfilServidor(usuarioSalvo.id)
        return
    }

    // Se não há resumo salvo, tenta recuperar sessão pelo cookie HttpOnly de refresh
    const renovado = await renovarToken()
    if (!renovado.ok || !renovado.token) {
        limparSessao()
        mostrarDeslogado()
        return
    }

    token = renovado.token
    const payloadNovo = lerPayloadToken(token)
    const userIdNovo = extrairIdUsuario(payloadNovo)
    if (!userIdNovo) {
        limparSessao()
        mostrarDeslogado()
        return
    }

    let nomeExibicao = 'Minha conta'
    if (renovado.usuario && renovado.usuario.name) {
        nomeExibicao = renovado.usuario.name
    }
    atualizarVisibilidadeAdmin(renovado.usuario)
    mostrarLogado(nomeExibicao)
    await sincronizarPerfilServidor(userIdNovo)
}

if (BTN_USUARIO && DROPDOWN_USUARIO) {
    BTN_USUARIO.addEventListener('click', (evento) => {
        evento.stopPropagation()
        const vaiAbrir = DROPDOWN_USUARIO.hidden
        DROPDOWN_USUARIO.hidden = !vaiAbrir
        if (vaiAbrir) {
            BTN_USUARIO.setAttribute('aria-expanded', 'true')
        } else {
            BTN_USUARIO.setAttribute('aria-expanded', 'false')
            if (AVISO_MENU) {
                AVISO_MENU.textContent = ''
                AVISO_MENU.hidden = true
            }
        }
    })
}

if (BTN_PERFIL) {
    BTN_PERFIL.addEventListener('click', (evento) => {
        if (evento && typeof evento.preventDefault === 'function') {
            evento.preventDefault()
        }
        fecharDropdown()
        window.location.assign('perfil.html')
    })
}

if (BTN_PEDIDOS) {
    BTN_PEDIDOS.addEventListener('click', (evento) => {
        if (evento && typeof evento.preventDefault === 'function') {
            evento.preventDefault()
        }
        fecharDropdown()
        window.location.assign('perfil.html#pedidos')
    })
}

if (BTN_SAIR) {
    BTN_SAIR.addEventListener('click', async () => {
        await fazerLogout()
        mostrarDeslogado()
    })
}

document.addEventListener('click', (evento) => {
    if (!MENU_USUARIO || MENU_USUARIO.hidden) return
    if (typeof MENU_USUARIO.contains === 'function' && MENU_USUARIO.contains(evento.target)) return
    fecharDropdown()
})

document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') {
        fecharDropdown()
    }
})

if (LISTA_DESTAQUES && typeof window.addEventListener === 'function') {
    window.addEventListener('load', () => {
        carregarDestaquesHome()
    })
}

carregarSessao()
})();
