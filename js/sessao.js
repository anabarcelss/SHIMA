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
} = window.SHIMA_API

const BTN_PEDIR_AGORA = document.querySelector('#btnPedirAgora')
const MENU_USUARIO = document.querySelector('#menuUsuario')
const BTN_USUARIO = document.querySelector('#btnUsuario')
const NOME_USUARIO = document.querySelector('#nomeUsuario')
const DROPDOWN_USUARIO = document.querySelector('#dropdownUsuario')
const BTN_PERFIL = document.querySelector('#btnMenuPerfil')
const BTN_PEDIDOS = document.querySelector('#btnMenuPedidos')
const BTN_ACOMPANHAR_PEDIDO = document.querySelector('#btnMenuAcompanharPedido')
const LINK_ADMIN = document.querySelector('#linkMenuAdmin')
const BTN_SAIR = document.querySelector('#btnMenuSair')
const AVISO_MENU = document.querySelector('#avisoMenuUsuario')
const LINKS_CARDAPIO = document.querySelectorAll('[data-destino-cardapio]')
const BLOCO_STATUS_LOJA_HERO = document.querySelector('#blocoStatusLojaHero')
const STATUS_LOJA_HERO = document.querySelector('#statusLojaHero')
const STATUS_LOJA_MENSAGEM_HERO = document.querySelector('#statusLojaMensagemHero')
const STATUS_LOJA_RODAPE = document.querySelector('#statusLojaRodape')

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

if (BTN_ACOMPANHAR_PEDIDO) {
    BTN_ACOMPANHAR_PEDIDO.addEventListener('click', (evento) => {
        if (evento && typeof evento.stopPropagation === 'function') {
            evento.stopPropagation()
        }
        if (AVISO_MENU) {
            const aviso = BTN_ACOMPANHAR_PEDIDO.getAttribute('data-aviso') || ''
            AVISO_MENU.textContent = aviso
            AVISO_MENU.hidden = !aviso
        }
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

let timerTransicaoLojaHome = null

function agendarProximaTransicaoHome(nextIso) {
    if (timerTransicaoLojaHome !== null) {
        clearTimeout(timerTransicaoLojaHome)
        timerTransicaoLojaHome = null
    }
    if (!nextIso) return
    const alvoMs = new Date(nextIso).getTime()
    if (!Number.isFinite(alvoMs)) return
    const delayMs = alvoMs - Date.now() + 1500
    if (delayMs > 0 && delayMs <= 6 * 60 * 60 * 1000) {
        timerTransicaoLojaHome = setTimeout(() => {
            timerTransicaoLojaHome = null
            carregarStatusLojaHome()
        }, delayMs)
    }
}

async function carregarStatusLojaHome() {
    if (!STATUS_LOJA_HERO && !STATUS_LOJA_RODAPE) {
        return
    }

    try {
        const res = await requisicaoApi('/store/status', { method: 'GET' })
        if (!res.ok || !res.dados || typeof res.dados.is_open !== 'boolean') {
            if (BLOCO_STATUS_LOJA_HERO) BLOCO_STATUS_LOJA_HERO.hidden = true
            if (STATUS_LOJA_RODAPE) STATUS_LOJA_RODAPE.hidden = true
            return
        }

        const aberta = res.dados.is_open
        const texto = aberta ? '● Aberto agora' : '● Fechado no momento'
        const classeEstado = aberta ? 'status__loja--aberto' : 'status__loja--fechado'

        if (STATUS_LOJA_HERO) {
            STATUS_LOJA_HERO.textContent = texto
            STATUS_LOJA_HERO.classList.remove('status__loja--aberto', 'status__loja--fechado')
            STATUS_LOJA_HERO.classList.add(classeEstado)
        }
        if (STATUS_LOJA_MENSAGEM_HERO) {
            const msg = !aberta && typeof res.dados.closed_message === 'string'
                ? res.dados.closed_message.trim()
                : ''
            STATUS_LOJA_MENSAGEM_HERO.textContent = msg
            STATUS_LOJA_MENSAGEM_HERO.hidden = !msg
        }
        if (BLOCO_STATUS_LOJA_HERO) {
            BLOCO_STATUS_LOJA_HERO.hidden = false
        }

        if (STATUS_LOJA_RODAPE) {
            STATUS_LOJA_RODAPE.textContent = texto
            STATUS_LOJA_RODAPE.classList.remove('status__loja--aberto', 'status__loja--fechado')
            STATUS_LOJA_RODAPE.classList.add(classeEstado)
            STATUS_LOJA_RODAPE.hidden = false
        }
        if (res.dados.next_transition_at) {
            agendarProximaTransicaoHome(res.dados.next_transition_at)
        }
    } catch (_erro) {
        if (BLOCO_STATUS_LOJA_HERO) BLOCO_STATUS_LOJA_HERO.hidden = true
        if (STATUS_LOJA_RODAPE) STATUS_LOJA_RODAPE.hidden = true
    }
}

// Dispara somente no evento load para não interferir no ciclo inicial de autenticação
if ((STATUS_LOJA_HERO || STATUS_LOJA_RODAPE) && typeof window.addEventListener === 'function') {
    if (document.readyState === 'complete') {
        carregarStatusLojaHome()
    } else {
        window.addEventListener('load', () => {
            carregarStatusLojaHome()
        })
    }
}

function inicializarLightboxHome() {
    const imgHero = document.querySelector('#imgHeroShima')
    const modal = document.querySelector('#modal_imagem_expandida')
    const imgModal = document.querySelector('#lightbox_imagem')
    const tituloModal = document.querySelector('#lightbox_titulo')
    const subtituloModal = document.querySelector('#lightbox_subtitulo')
    const btnFechar = document.querySelector('#btn_fechar_lightbox')
    if (!imgHero || !modal || !imgModal) return

    function abrir() {
        const src = imgHero.getAttribute('src') || ''
        if (!src) return
        imgModal.setAttribute('src', src)
        imgModal.setAttribute('alt', 'Combinados Shima Culinária Oriental')
        if (tituloModal) tituloModal.textContent = 'Shima Culinária Oriental'
        if (subtituloModal) subtituloModal.textContent = 'Combinados frescos feitos na hora'
        if (typeof modal.showModal === 'function') {
            if (!modal.open) modal.showModal()
        } else {
            modal.setAttribute('open', 'open')
        }
    }

    function fechar() {
        if (typeof modal.close === 'function' && modal.open) {
            modal.close()
        } else {
            modal.removeAttribute('open')
        }
    }

    imgHero.addEventListener('click', abrir)
    imgHero.addEventListener('keydown', (evento) => {
        if (evento.key === 'Enter' || evento.key === ' ') {
            evento.preventDefault()
            abrir()
        }
    })
    if (btnFechar) btnFechar.addEventListener('click', fechar)
    modal.addEventListener('click', (evento) => {
        if (evento.target === modal) fechar()
    })
    modal.addEventListener('keydown', (evento) => {
        if (evento.key === 'Escape') fechar()
    })
}

inicializarLightboxHome()
carregarSessao()
})();
