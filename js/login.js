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
const BTN_TOGGLE_SENHA_LOGIN = document.querySelector('#btnToggleSenhaLogin')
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

if (BTN_TOGGLE_SENHA_LOGIN && SENHA) {
    BTN_TOGGLE_SENHA_LOGIN.addEventListener('click', () => {
        const mostrar = SENHA.type === 'password'
        const proximoTipo = mostrar ? 'text' : 'password'
        SENHA.type = proximoTipo
        SENHA.setAttribute('type', proximoTipo)
        BTN_TOGGLE_SENHA_LOGIN.setAttribute('aria-pressed', mostrar ? 'true' : 'false')
        BTN_TOGGLE_SENHA_LOGIN.textContent = mostrar ? 'Ocultar' : 'Mostrar'
    })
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

// Recuperação de senha / ativação de conta via código OTP no WhatsApp
const BTN_ESQUECI_SENHA = document.querySelector('#btnEsqueciSenha')
const MODAL_OTP = document.querySelector('#modalRecuperarSenha')
const BTN_FECHAR_MODAL_OTP = document.querySelector('#btnFecharModalOtp')
const MENSAGEM_OTP = document.querySelector('#mensagemOtp')
const ETAPA_OTP_TELEFONE = document.querySelector('#etapaOtpTelefone')
const ETAPA_OTP_CODIGO = document.querySelector('#etapaOtpCodigo')
const FORM_OTP_TELEFONE = document.querySelector('#formOtpTelefone')
const OTP_TELEFONE = document.querySelector('#otpTelefone')
const BTN_ENVIAR_OTP = document.querySelector('#btnEnviarOtp')
const FORM_OTP_CODIGO = document.querySelector('#formOtpCodigo')
const OTP_CODIGO = document.querySelector('#otpCodigo')
const OTP_NOVA_SENHA = document.querySelector('#otpNovaSenha')
const OTP_CONFIRMAR_SENHA = document.querySelector('#otpConfirmarSenha')
const BTN_CONFIRMAR_OTP = document.querySelector('#btnConfirmarOtp')
const BTN_REENVIAR_OTP = document.querySelector('#btnReenviarOtp')
const BTN_VOLTAR_OTP = document.querySelector('#btnVoltarOtp')

let telefoneOtpAtual = ''
let enviandoOtp = false

function mostrarMensagemOtp(texto, tipo) {
    if (!MENSAGEM_OTP) return
    MENSAGEM_OTP.textContent = texto || ''
    MENSAGEM_OTP.classList.remove('erro', 'sucesso')
    if (tipo) {
        MENSAGEM_OTP.classList.add(tipo)
    }
}

function alternarEtapaOtp(etapa) {
    const ehCodigo = etapa === 'codigo'
    if (ETAPA_OTP_TELEFONE) ETAPA_OTP_TELEFONE.hidden = ehCodigo
    if (ETAPA_OTP_CODIGO) ETAPA_OTP_CODIGO.hidden = !ehCodigo
}

function abrirModalOtp() {
    if (!MODAL_OTP) return
    mostrarMensagemOtp('', null)
    alternarEtapaOtp('telefone')
    if (OTP_TELEFONE && IDENTIFICADOR && tipoLogin === 'phone' && IDENTIFICADOR.value) {
        OTP_TELEFONE.value = mascaraTelefone(IDENTIFICADOR.value)
    }
    if (typeof MODAL_OTP.showModal === 'function') {
        MODAL_OTP.showModal()
    } else {
        MODAL_OTP.setAttribute('open', '')
    }
}

function fecharModalOtp() {
    if (!MODAL_OTP) return
    if (typeof MODAL_OTP.close === 'function') {
        MODAL_OTP.close()
    } else {
        MODAL_OTP.removeAttribute('open')
    }
}

function travarBotoesOtp(ativo) {
    enviandoOtp = ativo
    if (BTN_ENVIAR_OTP) BTN_ENVIAR_OTP.disabled = ativo
    if (BTN_REENVIAR_OTP) BTN_REENVIAR_OTP.disabled = ativo
    if (BTN_CONFIRMAR_OTP) BTN_CONFIRMAR_OTP.disabled = ativo
}

async function enviarCodigoOtp(evento) {
    if (evento) evento.preventDefault()
    if (enviandoOtp) return

    const valorBruto = OTP_TELEFONE ? OTP_TELEFONE.value : ''
    const phone = normalizarTelefone(valorBruto)
    if (phone.length < 10 || phone.length > 11) {
        mostrarMensagemOtp('Informe um telefone válido com DDD para recuperar ou ativar sua conta.', 'erro')
        return
    }

    travarBotoesOtp(true)
    mostrarMensagemOtp('', null)

    try {
        const res = await requisicaoApi('/auth/forgot-password', {
            method: 'POST',
            body: { phone },
        })

        if (!res.ok) {
            mostrarMensagemOtp(res.erro || 'Não foi possível enviar o código no WhatsApp.', 'erro')
            return
        }

        telefoneOtpAtual = phone
        alternarEtapaOtp('codigo')
        mostrarMensagemOtp(
            'Se existir uma conta vinculada a este número, você receberá um código de 6 dígitos no WhatsApp.',
            'sucesso'
        )
    } finally {
        travarBotoesOtp(false)
    }
}

async function redefinirSenhaOtp(evento) {
    if (evento) evento.preventDefault()
    if (enviandoOtp) return

    const phone = telefoneOtpAtual || normalizarTelefone(OTP_TELEFONE ? OTP_TELEFONE.value : '')
    const code = limparDigitos(OTP_CODIGO ? OTP_CODIGO.value : '').slice(0, 6)
    const password = OTP_NOVA_SENHA ? OTP_NOVA_SENHA.value : ''
    const confirmPassword = OTP_CONFIRMAR_SENHA ? OTP_CONFIRMAR_SENHA.value : ''

    if (code.length !== 6) {
        mostrarMensagemOtp('Informe o código de 6 dígitos enviado no WhatsApp.', 'erro')
        return
    }
    if (password.length < 8) {
        mostrarMensagemOtp('A nova senha deve ter no mínimo 8 caracteres.', 'erro')
        return
    }
    if (password !== confirmPassword) {
        mostrarMensagemOtp('Confirmação de senha não confere.', 'erro')
        return
    }

    travarBotoesOtp(true)
    mostrarMensagemOtp('', null)

    try {
        const res = await requisicaoApi('/auth/reset-password', {
            method: 'POST',
            body: { phone, code, newPassword: password, repeatPassword: confirmPassword },
        })

        if (!res.ok) {
            mostrarMensagemOtp(res.erro || 'Não foi possível redefinir a senha. Tente novamente.', 'erro')
            return
        }

        if (OTP_CODIGO) OTP_CODIGO.value = ''
        if (OTP_NOVA_SENHA) OTP_NOVA_SENHA.value = ''
        if (OTP_CONFIRMAR_SENHA) OTP_CONFIRMAR_SENHA.value = ''

        trocarTipoLogin('phone')
        if (IDENTIFICADOR) {
            IDENTIFICADOR.value = mascaraTelefone(phone)
        }
        mostrarMensagemOtp('Senha definida com sucesso! Entre com seu WhatsApp e nova senha.', 'sucesso')
        fecharModalOtp()
        mostrarMensagem('Senha definida com sucesso! Entre com seu WhatsApp e nova senha.', 'sucesso')
    } finally {
        travarBotoesOtp(false)
    }
}

if (OTP_TELEFONE) {
    OTP_TELEFONE.addEventListener('input', () => {
        OTP_TELEFONE.value = mascaraTelefone(OTP_TELEFONE.value)
    })
}

if (OTP_CODIGO) {
    OTP_CODIGO.addEventListener('input', () => {
        OTP_CODIGO.value = limparDigitos(OTP_CODIGO.value).slice(0, 6)
    })
}

if (BTN_ESQUECI_SENHA) {
    BTN_ESQUECI_SENHA.addEventListener('click', abrirModalOtp)
}

if (BTN_FECHAR_MODAL_OTP) {
    BTN_FECHAR_MODAL_OTP.addEventListener('click', fecharModalOtp)
}

if (BTN_VOLTAR_OTP) {
    BTN_VOLTAR_OTP.addEventListener('click', () => {
        alternarEtapaOtp('telefone')
        mostrarMensagemOtp('', null)
    })
}

if (BTN_REENVIAR_OTP) {
    BTN_REENVIAR_OTP.addEventListener('click', enviarCodigoOtp)
}

if (FORM_OTP_TELEFONE) {
    FORM_OTP_TELEFONE.addEventListener('submit', enviarCodigoOtp)
}

if (FORM_OTP_CODIGO) {
    FORM_OTP_CODIGO.addEventListener('submit', redefinirSenhaOtp)
}
