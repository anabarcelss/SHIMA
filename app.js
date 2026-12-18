"use strict";

const {
    limparDigitos,
    normalizarTelefone,
    mascaraTelefone,
    mascaraCpf,
    mascaraCep,
    salvarSessao,
    requisicaoApi,
    validarDestinoRelativo,
    resolverRedirecionamentoSeguro,
    montarUrlLoginComRedirecionamento,
} = window.SHIMA_API

const FORM_CADASTRO = document.querySelector('#formCadastro') || document.querySelector('form')
const NOME = document.querySelector('#nome')
const TELEFONE = document.querySelector('#telefone')
const CPF = document.querySelector('#cpf')
const SENHA = document.querySelector('#senha')
const REPETIR_SENHA = document.querySelector('#crie__senha') || document.querySelector('#repetirSenha')
const BTN_TOGGLE_SENHA_CADASTRO = document.querySelector('#btnToggleSenhaCadastro')
const BTN_TOGGLE_CONFIRMAR_SENHA_CADASTRO = document.querySelector('#btnToggleConfirmarSenhaCadastro')
const IND_SENHA_TAMANHO = document.querySelector('#indSenhaTamanho')
const IND_SENHA_IGUAL = document.querySelector('#indSenhaIgual')
const CEP = document.querySelector('#cep')
const ESTADO = document.querySelector('#es')
const RUA = document.querySelector('#rua')
const NUMERO = document.querySelector('#numero')
const BTN_SEM_NUMERO = document.querySelector('#btnSemNumero') || document.querySelector('.btnSN')
const BAIRRO = document.querySelector('#bairro')
const CIDADE = document.querySelector('#cidade')
const REFERENCIA = document.querySelector('#referencia')
const BTN_SUBMIT = FORM_CADASTRO ? FORM_CADASTRO.querySelector('button[type="submit"]') : null
const MENSAGEM = document.querySelector('#mensagemCadastro')
const LINK_LOGIN = document.querySelector('#linkLoginCadastro') || document.querySelector('.login__cadastro a')
const BLOCO_ATIVACAO_SOFT = document.querySelector('#blocoAtivacaoSoft')
const BTN_ENVIAR_OTP_SOFT = document.querySelector('#btnEnviarOtpSoft')
const BLOCO_CODIGO_SOFT = document.querySelector('#blocoCodigoSoft')
const INPUT_CODIGO_SOFT = document.querySelector('#inputCodigoSoft')
const BTN_VALIDAR_OTP_SOFT = document.querySelector('#btnValidarOtpSoft')
const MENSAGEM_SOFT_CADASTRO = document.querySelector('#mensagemSoftCadastro')

let enviando = false
let ultimoCepConsultado = ''
let requisicaoCepSeq = 0
let semNumeroAtivo = false
let ultimoTelefoneChecadoSoft = ''
let sequenciaCheckSoft = 0
let enviandoOtpSoft = false
let timerCheckSoft = null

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

if (LINK_LOGIN) {
    const redirectLogin = obterRedirectValidadoUrl()
    if (redirectLogin) {
        LINK_LOGIN.setAttribute('href', montarUrlLoginComRedirecionamento(redirectLogin))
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

function preencherEndereco(data) {
    if (!data || data.erro) return
    if (ESTADO) ESTADO.value = data.uf || data.estado || 'ES'
    if (RUA) RUA.value = data.logradouro || ''
    if (BAIRRO) BAIRRO.value = data.bairro || ''
    if (CIDADE) CIDADE.value = data.localidade || ''
}

async function buscarCep(cepLimpo) {
    if (cepLimpo.length !== 8 || cepLimpo === ultimoCepConsultado) return
    ultimoCepConsultado = cepLimpo
    requisicaoCepSeq += 1
    const seqAtual = requisicaoCepSeq

    try {
        const response = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`, {
            referrerPolicy: 'no-referrer',
        })
        if (!response.ok) return

        const data = await response.json()
        const cepAtual = CEP ? limparDigitos(CEP.value) : ''
        // Ignora resposta antiga ou pós-submit para não sobrescrever endereço manual nem erros da API
        if (seqAtual !== requisicaoCepSeq || cepAtual !== cepLimpo || enviando) return

        if (!data || data.erro) {
            mostrarMensagem('CEP não encontrado. Preencha o endereço manualmente.', 'erro')
            return
        }

        preencherEndereco(data)
        mostrarMensagem('', null)
    } catch (_erro) {
        // Falha na consulta externa não impede o preenchimento manual
    }
}

function mostrarMensagemSoft(texto, tipo) {
    if (!MENSAGEM_SOFT_CADASTRO) return
    MENSAGEM_SOFT_CADASTRO.textContent = texto || ''
    MENSAGEM_SOFT_CADASTRO.classList.remove('erro', 'sucesso')
    if (tipo) {
        MENSAGEM_SOFT_CADASTRO.classList.add(tipo)
    }
}

async function verificarContaSoftPorTelefone(telefoneLimpo) {
    if (!BLOCO_ATIVACAO_SOFT || enviando) return
    if (telefoneLimpo.length < 10 || telefoneLimpo.length > 11) {
        ultimoTelefoneChecadoSoft = ''
        BLOCO_ATIVACAO_SOFT.hidden = true
        if (BLOCO_CODIGO_SOFT) BLOCO_CODIGO_SOFT.hidden = true
        mostrarMensagemSoft('', null)
        return
    }
    if (telefoneLimpo === ultimoTelefoneChecadoSoft) return

    const seqAtual = ++sequenciaCheckSoft
    const res = await requisicaoApi('/auth/soft-account/check', {
        method: 'POST',
        body: { phone: telefoneLimpo },
    })
    if (seqAtual !== sequenciaCheckSoft) return
    const atual = TELEFONE ? normalizarTelefone(TELEFONE.value) : ''
    if (atual !== telefoneLimpo) return

    ultimoTelefoneChecadoSoft = telefoneLimpo
    const achouSoft = Boolean(res.ok && res.dados && res.dados.hasSoftAccount === true)
    BLOCO_ATIVACAO_SOFT.hidden = !achouSoft
    if (!achouSoft && BLOCO_CODIGO_SOFT) {
        BLOCO_CODIGO_SOFT.hidden = true
    }
}

async function solicitarOtpSoftCadastro() {
    if (enviandoOtpSoft) return
    const fone = normalizarTelefone(TELEFONE ? TELEFONE.value : '')
    if (fone.length < 10 || fone.length > 11) {
        mostrarMensagemSoft('Informe um telefone válido com DDD.', 'erro')
        return
    }
    enviandoOtpSoft = true
    if (BTN_ENVIAR_OTP_SOFT) BTN_ENVIAR_OTP_SOFT.disabled = true
    mostrarMensagemSoft('', null)

    try {
        const res = await requisicaoApi('/auth/soft-account/request-otp', {
            method: 'POST',
            body: { phone: fone },
        })
        if (!res.ok) {
            mostrarMensagemSoft(
                res.erro || 'Não foi possível enviar o código no WhatsApp. Você pode preencher seus dados manualmente.',
                'erro'
            )
            return
        }
        if (BLOCO_CODIGO_SOFT) BLOCO_CODIGO_SOFT.hidden = false
        mostrarMensagemSoft('Código enviado para o seu WhatsApp! Informe os 6 dígitos abaixo.', 'sucesso')
    } finally {
        enviandoOtpSoft = false
        if (BTN_ENVIAR_OTP_SOFT) BTN_ENVIAR_OTP_SOFT.disabled = false
    }
}

async function validarOtpSoftCadastro() {
    if (enviandoOtpSoft) return
    const fone = normalizarTelefone(TELEFONE ? TELEFONE.value : '')
    const code = limparDigitos(INPUT_CODIGO_SOFT ? INPUT_CODIGO_SOFT.value : '').slice(0, 6)
    if (code.length !== 6) {
        mostrarMensagemSoft('Informe o código de 6 dígitos enviado no WhatsApp.', 'erro')
        return
    }
    enviandoOtpSoft = true
    if (BTN_VALIDAR_OTP_SOFT) BTN_VALIDAR_OTP_SOFT.disabled = true
    mostrarMensagemSoft('', null)

    try {
        const res = await requisicaoApi('/auth/soft-account/verify-otp', {
            method: 'POST',
            body: { phone: fone, code },
        })
        if (!res.ok || !res.dados || !res.dados.prefill) {
            mostrarMensagemSoft(res.erro || 'Código inválido ou expirado. Solicite um novo código.', 'erro')
            return
        }

        const prefill = res.dados.prefill
        if (NOME && prefill.name) NOME.value = String(prefill.name)
        if (prefill.address && typeof prefill.address === 'object') {
            const addr = prefill.address
            if (CEP && addr.CEP) CEP.value = mascaraCep(addr.CEP)
            if (ESTADO && addr.estado) ESTADO.value = String(addr.estado).toUpperCase()
            if (RUA && addr.rua) RUA.value = String(addr.rua)
            if (NUMERO && addr.numero_casa) NUMERO.value = String(addr.numero_casa)
            if (BAIRRO && addr.bairro) BAIRRO.value = String(addr.bairro)
            if (CIDADE && addr.cidade) CIDADE.value = String(addr.cidade)
            if (REFERENCIA && addr.referencia) REFERENCIA.value = String(addr.referencia)
        }
        mostrarMensagemSoft('Dados carregados! Agora informe apenas seu CPF e crie sua senha.', 'sucesso')
    } finally {
        enviandoOtpSoft = false
        if (BTN_VALIDAR_OTP_SOFT) BTN_VALIDAR_OTP_SOFT.disabled = false
    }
}

if (TELEFONE) {
    TELEFONE.addEventListener('input', () => {
        TELEFONE.value = mascaraTelefone(TELEFONE.value)
        const limpo = normalizarTelefone(TELEFONE.value)
        if (timerCheckSoft) clearTimeout(timerCheckSoft)
        timerCheckSoft = setTimeout(() => verificarContaSoftPorTelefone(limpo), 120)
    })
}
if (INPUT_CODIGO_SOFT) {
    INPUT_CODIGO_SOFT.addEventListener('input', () => {
        INPUT_CODIGO_SOFT.value = limparDigitos(INPUT_CODIGO_SOFT.value).slice(0, 6)
    })
}
if (BTN_ENVIAR_OTP_SOFT) {
    BTN_ENVIAR_OTP_SOFT.addEventListener('click', solicitarOtpSoftCadastro)
}
if (BTN_VALIDAR_OTP_SOFT) {
    BTN_VALIDAR_OTP_SOFT.addEventListener('click', validarOtpSoftCadastro)
}

if (CPF) {
    CPF.addEventListener('input', () => {
        CPF.value = mascaraCpf(CPF.value)
    })
}

if (CEP) {
    CEP.addEventListener('input', () => {
        CEP.value = mascaraCep(CEP.value)
        const cepLimpo = limparDigitos(CEP.value)
        if (cepLimpo.length < 8) {
            ultimoCepConsultado = ''
            requisicaoCepSeq += 1
            return
        }
        buscarCep(cepLimpo)
    })
}

if (BTN_SEM_NUMERO && NUMERO) {
    BTN_SEM_NUMERO.addEventListener('click', () => {
        semNumeroAtivo = !semNumeroAtivo
        if (semNumeroAtivo) {
            NUMERO.value = 'S/N'
            NUMERO.readOnly = true
            NUMERO.inputMode = 'text'
            BTN_SEM_NUMERO.classList.add('ativo')
        } else {
            NUMERO.value = ''
            NUMERO.readOnly = false
            NUMERO.inputMode = 'numeric'
            BTN_SEM_NUMERO.classList.remove('ativo')
            if (typeof NUMERO.focus === 'function') {
                NUMERO.focus()
            }
        }
    })
}

function lerCampoTexto(elemento) {
    if (!elemento || typeof elemento.value !== 'string') return ''
    return elemento.value.trim()
}

async function cadastroCliente(evento) {
    if (evento) evento.preventDefault()
    if (enviando) return
    // Invalida qualquer consulta ViaCEP ou detecção de conta soft pendente/em voo após submissão
    requisicaoCepSeq += 1
    if (timerCheckSoft) {
        clearTimeout(timerCheckSoft)
        timerCheckSoft = null
    }
    sequenciaCheckSoft += 1

    const nome = lerCampoTexto(NOME)
    const telefone = normalizarTelefone(TELEFONE ? TELEFONE.value : '')
    const cpf = limparDigitos(CPF ? CPF.value : '')
    const senha = SENHA ? SENHA.value : ''
    const repetirSenha = REPETIR_SENHA ? REPETIR_SENHA.value : ''
    const cep = limparDigitos(CEP ? CEP.value : '')
    const estado = lerCampoTexto(ESTADO) || 'ES'
    const rua = lerCampoTexto(RUA)
    const numeroCasa = lerCampoTexto(NUMERO)
    const bairro = lerCampoTexto(BAIRRO)
    const cidade = lerCampoTexto(CIDADE)
    const referencia = lerCampoTexto(REFERENCIA)

    // Validações de campos, senha e CPF ficam exclusivamente no backend
    enviando = true
    if (BTN_SUBMIT) BTN_SUBMIT.disabled = true
    mostrarMensagem('', null)

    try {
        const resCadastro = await requisicaoApi('/register', {
            method: 'POST',
            body: {
                name: nome,
                password: senha,
                repeatPassword: repetirSenha,
                cpf,
                phone: telefone,
                address: {
                    CEP: cep,
                    estado,
                    rua,
                    numero_casa: numeroCasa,
                    bairro,
                    cidade,
                    referencia,
                },
            },
        })

        if (!resCadastro.ok) {
            mostrarMensagem(resCadastro.erro || 'Não foi possível concluir o cadastro.', 'erro')
            return
        }

        const resLogin = await requisicaoApi('/login', {
            method: 'POST',
            body: {
                cpf,
                password: senha,
                rememberMe: true,
            },
        })

        if (resLogin.ok && resLogin.token) {
            let usuario = null
            if (resLogin.dados && resLogin.dados.user) {
                usuario = resLogin.dados.user
            } else if (resCadastro.dados && resCadastro.dados.user) {
                usuario = resCadastro.dados.user
            }

            salvarSessao(resLogin.token, usuario, true)
            mostrarMensagem('Conta criada com sucesso! Redirecionando...', 'sucesso')
            window.location.assign(resolverRedirecionamentoSeguro('cardapio.html'))
            return
        }

        mostrarMensagem('Conta criada com sucesso! Faça login para continuar.', 'sucesso')
        const redirectPendente = obterRedirectValidadoUrl()
        if (redirectPendente) {
            window.location.assign(montarUrlLoginComRedirecionamento(redirectPendente))
        } else {
            window.location.assign('login.html')
        }
    } finally {
        enviando = false
        if (BTN_SUBMIT) BTN_SUBMIT.disabled = false
    }
}

function vincularToggleSenhaCadastro(botao, campo) {
    if (!botao || !campo) return
    botao.addEventListener('click', () => {
        const mostrar = campo.type === 'password'
        const proximoTipo = mostrar ? 'text' : 'password'
        campo.type = proximoTipo
        campo.setAttribute('type', proximoTipo)
        botao.setAttribute('aria-pressed', mostrar ? 'true' : 'false')
        botao.textContent = mostrar ? 'Ocultar' : 'Mostrar'
    })
}

function atualizarIndicadorSenhaCadastro() {
    const valSenha = SENHA ? String(SENHA.value || '') : ''
    const valConfirmacao = REPETIR_SENHA ? String(REPETIR_SENHA.value || '') : ''
    if (IND_SENHA_TAMANHO) {
        IND_SENHA_TAMANHO.classList.toggle('is-ok', valSenha.length >= 8)
    }
    if (IND_SENHA_IGUAL) {
        IND_SENHA_IGUAL.classList.toggle('is-ok', valSenha.length > 0 && valSenha === valConfirmacao)
    }
}

vincularToggleSenhaCadastro(BTN_TOGGLE_SENHA_CADASTRO, SENHA)
vincularToggleSenhaCadastro(BTN_TOGGLE_CONFIRMAR_SENHA_CADASTRO, REPETIR_SENHA)
if (SENHA) SENHA.addEventListener('input', atualizarIndicadorSenhaCadastro)
if (REPETIR_SENHA) REPETIR_SENHA.addEventListener('input', atualizarIndicadorSenhaCadastro)

if (FORM_CADASTRO) {
    FORM_CADASTRO.addEventListener('submit', cadastroCliente)
}
