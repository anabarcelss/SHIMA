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
    validarDestinoRelativo,
    montarUrlLoginComRedirecionamento,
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

function atualizarLinksCardapio(estaLogado) {
    for (const link of LINKS_CARDAPIO) {
        const destino = link.getAttribute('data-destino-cardapio')
        const destinoSeguro = validarDestinoRelativo(destino)
        if (!destinoSeguro) continue

        if (estaLogado) {
            link.setAttribute('href', destinoSeguro)
        } else {
            link.setAttribute('href', montarUrlLoginComRedirecionamento(destinoSeguro))
        }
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
    atualizarLinksCardapio(true)
}

function mostrarDeslogado() {
    fecharDropdown()
    atualizarVisibilidadeAdmin(null)
    if (MENU_USUARIO) MENU_USUARIO.hidden = true
    if (BTN_PEDIR_AGORA) BTN_PEDIR_AGORA.hidden = false
    atualizarLinksCardapio(false)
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
    BTN_PERFIL.addEventListener('click', () => {
        if (!AVISO_MENU) return
        AVISO_MENU.textContent = 'Perfil em breve.'
        AVISO_MENU.hidden = false
    })
}

if (BTN_PEDIDOS) {
    BTN_PEDIDOS.addEventListener('click', () => {
        if (!AVISO_MENU) return
        AVISO_MENU.textContent = 'Pedidos em breve.'
        AVISO_MENU.hidden = false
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

carregarSessao()
})();
