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

let enviando = false
let ultimoCepConsultado = ''
let requisicaoCepSeq = 0
let semNumeroAtivo = false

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

if (TELEFONE) {
    TELEFONE.addEventListener('input', () => {
        TELEFONE.value = mascaraTelefone(TELEFONE.value)
    })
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
    // Invalida qualquer consulta ViaCEP em voo para que não sobrescreva erros do cadastro
    requisicaoCepSeq += 1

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

if (FORM_CADASTRO) {
    FORM_CADASTRO.addEventListener('submit', cadastroCliente)
}
