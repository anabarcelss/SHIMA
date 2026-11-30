"use strict";

const {
    limparDigitos,
    normalizarTelefone,
    mascaraTelefone,
    mascaraCpf,
    salvarSessao,
    requisicaoApi,
    validarDestinoRelativo,
    resolverRedirecionamentoSeguro,
} = window.SHIMA_API

const FORM_LOGIN = document.querySelector('#formLogin') || document.querySelector('.login__form')
const BTN_TIPO_TELEFONE = document.querySelector('#btnTipoTelefone')
const BTN_TIPO_CPF = document.querySelector('#btnTipoCpf')
const LABEL_IDENTIFICADOR = document.querySelector('#labelIdentificador')
const IDENTIFICADOR = document.querySelector('#identificador')
const SENHA = document.querySelector('#senha')
const MANTER = document.querySelector('#manter')
const BTN_SUBMIT = FORM_LOGIN ? FORM_LOGIN.querySelector('button[type="submit"]') : null
const MENSAGEM = document.querySelector('#mensagemLogin')
const LINK_CADASTRO = document.querySelector('#linkCadastro') || document.querySelector('.login__cadastro a')

let tipoLogin = 'phone'
let enviando = false

function obterRedirectValidadoUrl() {
    if (!window.location || typeof window.location.search !== 'string' || !window.location.search) {
        return null
    }
    try {
        const params = new URLSearchParams(window.location.search)
        return validarDestinoRelativo(params.get('redirect'))
    } catch (_erro) {
        return null
    }
}

if (LINK_CADASTRO) {
    const redirectCadastro = obterRedirectValidadoUrl()
    if (redirectCadastro) {
        LINK_CADASTRO.setAttribute('href', `cadastro.html?redirect=${encodeURIComponent(redirectCadastro)}`)
    }
}

function mostrarMensagem(texto, tipo) {
    if (!MENSAGEM) return
    MENSAGEM.textContent = texto || ''
    MENSAGEM.classList.remove('erro', 'sucesso')
    if (tipo) {
        MENSAGEM.classList.add(tipo)
    }
}

function aplicarMascaraAtual() {
    if (!IDENTIFICADOR) return
    if (tipoLogin === 'cpf') {
        IDENTIFICADOR.value = mascaraCpf(IDENTIFICADOR.value)
    } else {
        IDENTIFICADOR.value = mascaraTelefone(IDENTIFICADOR.value)
    }
}

function trocarTipoLogin(novoTipo) {
    if (novoTipo === 'cpf') {
        tipoLogin = 'cpf'
    } else {
        tipoLogin = 'phone'
    }

    if (BTN_TIPO_TELEFONE) {
        BTN_TIPO_TELEFONE.classList.toggle('ativo', tipoLogin === 'phone')
    }
    if (BTN_TIPO_CPF) {
        BTN_TIPO_CPF.classList.toggle('ativo', tipoLogin === 'cpf')
    }

    if (LABEL_IDENTIFICADOR) {
        if (tipoLogin === 'cpf') {
            LABEL_IDENTIFICADOR.textContent = 'CPF *'
        } else {
            LABEL_IDENTIFICADOR.textContent = 'WhatsApp *'
        }
    }

    if (IDENTIFICADOR) {
        if (tipoLogin === 'cpf') {
            IDENTIFICADOR.placeholder = '000.000.000-00'
            IDENTIFICADOR.maxLength = 14
        } else {
            IDENTIFICADOR.placeholder = '(00) 00000-0000'
            IDENTIFICADOR.maxLength = 20
        }
        aplicarMascaraAtual()
    }

    mostrarMensagem('', null)
}

if (BTN_TIPO_TELEFONE) {
    BTN_TIPO_TELEFONE.addEventListener('click', () => trocarTipoLogin('phone'))
}

if (BTN_TIPO_CPF) {
    BTN_TIPO_CPF.addEventListener('click', () => trocarTipoLogin('cpf'))
}

if (IDENTIFICADOR) {
    IDENTIFICADOR.addEventListener('input', aplicarMascaraAtual)
}

async function fazerLogin(evento) {
    if (evento) evento.preventDefault()
    if (enviando) return

    const valorBruto = IDENTIFICADOR ? IDENTIFICADOR.value : ''
    const senha = SENHA ? SENHA.value : ''

    const manterConectado = Boolean(MANTER && MANTER.checked)
    let payload = null

    if (tipoLogin === 'cpf') {
        const cpf = limparDigitos(valorBruto)
        payload = { cpf, password: senha, rememberMe: manterConectado }
    } else {
        const phone = normalizarTelefone(valorBruto)
        payload = { phone, password: senha, rememberMe: manterConectado }
    }

    enviando = true
    if (BTN_SUBMIT) BTN_SUBMIT.disabled = true
    mostrarMensagem('', null)

    try {
        const res = await requisicaoApi('/login', {
            method: 'POST',
            body: payload,
        })

        if (!res.ok || !res.token) {
            mostrarMensagem(res.erro || 'Não foi possível entrar no momento. Tente novamente.', 'erro')
            return
        }

        let usuario = null
        if (res.dados && res.dados.user) {
            usuario = res.dados.user
        }

        salvarSessao(res.token, usuario, manterConectado)
        mostrarMensagem('Login realizado com sucesso! Redirecionando...', 'sucesso')
        window.location.assign(resolverRedirecionamentoSeguro('cardapio.html'))
    } finally {
        enviando = false
        if (BTN_SUBMIT) BTN_SUBMIT.disabled = false
    }
}

if (FORM_LOGIN) {
    FORM_LOGIN.addEventListener('submit', fazerLogin)
}
