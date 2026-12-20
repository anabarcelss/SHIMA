 "use strict";

(function () {
const {
    requisicaoApi,
    limparDigitos,
    mascaraCep,
    montarUrlLoginComRedirecionamento,
} = window.SHIMA_API

const CHAVE_CARRINHO = 'shima_carrinho'
const WHATSAPP_RESTAURANTE = '5527996458193'

const CONTAINER_ITENS = document.querySelector('#pagamento_itens')
const SPAN_VALOR_SUBTOTAL = document.querySelector('#pagamento_valor_subtotal')
const LINHA_TAXA_ENTREGA = document.querySelector('#linha_taxa_entrega')
const SPAN_VALOR_TAXA = document.querySelector('#pagamento_valor_taxa')
const SPAN_VALOR_TOTAL = document.querySelector('#pagamento_valor_total')
const FORM_PAGAMENTO = document.querySelector('#form_pagamento')
const RADIOS_TIPO_PEDIDO = document.querySelectorAll('input[name="tipo_pedido"]')
const BLOCO_ENDERECO_ENTREGA = document.querySelector('#bloco_endereco_entrega')
const LISTA_ENDERECOS_PAGAMENTO = document.querySelector('#lista_enderecos_pagamento')
const BTN_TOGGLE_NOVO_ENDERECO = document.querySelector('#btn_toggle_novo_endereco')
const MODAL_ENDERECO_PAGAMENTO = document.querySelector('#modal_endereco_pagamento')
const BTN_FECHAR_MODAL_ENDERECO = document.querySelector('#btn_fechar_modal_endereco')
const BLOCO_NOVO_ENDERECO = document.querySelector('#bloco_novo_endereco_pagamento')
const TITULO_FORM_ENDERECO = document.querySelector('#titulo_form_endereco_pagamento')
const INPUT_NOVO_END_NOME = document.querySelector('#novo_end_nome')
const INPUT_NOVO_END_CEP = document.querySelector('#novo_end_cep')
const INPUT_NOVO_END_RUA = document.querySelector('#novo_end_rua')
const INPUT_NOVO_END_NUMERO = document.querySelector('#novo_end_numero')
const BTN_NOVO_END_SEM_NUMERO = document.querySelector('#btn_novo_end_sem_numero')
const INPUT_NOVO_END_BAIRRO = document.querySelector('#novo_end_bairro')
const INPUT_NOVO_END_CIDADE = document.querySelector('#novo_end_cidade')
const INPUT_NOVO_END_ESTADO = document.querySelector('#novo_end_estado')
const INPUT_NOVO_END_REFERENCIA = document.querySelector('#novo_end_referencia')
const INFO_NOVO_END_CEP = document.querySelector('#novo_end_info_cep')
const MSG_NOVO_ENDERECO = document.querySelector('#msg_novo_endereco')
const BTN_SALVAR_NOVO_ENDERECO = document.querySelector('#btn_salvar_novo_endereco')
const BTN_CANCELAR_NOVO_ENDERECO = document.querySelector('#btn_cancelar_novo_endereco')
const BLOCO_MESA_LOCAL = document.querySelector('#bloco_mesa_local')
const INPUT_NUMERO_MESA = document.querySelector('#numero_mesa')
const RADIOS_PAGAMENTO = document.querySelectorAll('input[name="metodo_pagamento"]')
const DESC_CARTAO_CREDITO = document.querySelector('#desc_cartao_credito')
const DESC_CARTAO_DEBITO = document.querySelector('#desc_cartao_debito')
const DESC_DINHEIRO = document.querySelector('#desc_dinheiro')
const BLOCO_TROCO = document.querySelector('#bloco_troco')
const INPUT_TROCO = document.querySelector('#valor_troco')
const MENSAGEM_PAGAMENTO = document.querySelector('#mensagemPagamento')
const BLOCO_ENCOMENDA_FECHADO = document.querySelector('#blocoEncomendaFechado')
const INPUT_HORARIO_ENCOMENDA = document.querySelector('#inputHorarioEncomenda')
const BTN_CONFIRMAR_ENCOMENDA = document.querySelector('#btnConfirmarEncomenda')
const BTN_FINALIZAR = document.querySelector('#btn_finalizar_pedido')
const BTN_FINALIZAR_TEXTO = document.querySelector('#btn_finalizar_texto')

const MODAL_CARREGAMENTO = document.querySelector('#modal_carregamento')
const ESTADO_CARREGANDO = document.querySelector('#estado_carregando')
const ESTADO_CONCLUIDO = document.querySelector('#estado_concluido')
const TITULO_CONFIRMACAO = document.querySelector('#titulo_confirmacao')
const MENSAGEM_CONFIRMACAO = document.querySelector('#mensagem_confirmacao')
const RESUMO_CONFIRMACAO_PEDIDO = document.querySelector('#resumo_confirmacao_pedido')
const MENSAGEM_WHATSAPP_BOT = document.querySelector('#mensagem_whatsapp_bot')
const BTN_ACOMPANHAR_WHATSAPP = document.querySelector('#btn_acompanhar_whatsapp')
const BTN_IR_WHATSAPP = document.querySelector('#btn_ir_whatsapp')

const BANNER_MESA_PAGAMENTO = document.querySelector('#bannerMesaPagamento')
const SECAO_ENTREGA_PAGAMENTO = document.querySelector('#secaoEntregaPagamento')
const SECAO_FORMA_PAGAMENTO = document.querySelector('#secaoFormaPagamento')
const SECAO_MESA_CHECKOUT = document.querySelector('#secaoMesaCheckout')
const INPUT_NOME_CLIENTE_MESA = document.querySelector('#nomeClienteMesa')
const INPUT_OBS_MESA_CLIENTE = document.querySelector('#obsMesaCliente')
const MENSAGEM_MESA_PAGAMENTO = document.querySelector('#mensagemMesaPagamento')
const BTN_CONFIRMAR_PEDIDO_MESA = document.querySelector('#btnConfirmarPedidoMesa')
const CONFIRMACAO_MESA = document.querySelector('#confirmacaoMesa')
const CONFIRMACAO_MESA_TEXTO = document.querySelector('#confirmacaoMesaTexto')
const BTN_NOVO_PEDIDO_MESA = document.querySelector('#btnNovoPedidoMesa')

let enviando = false
let enviandoBot = false
let salvandoNovoEndereco = false
let pedidoAtualId = null
let enderecosCliente = []
let enderecoSelecionadoId = null
let enderecoEmEdicaoId = null
let usuarioNaoAutenticado = false
let sequenciaCepCheckout = 0

function obterMesaQrCheckout() {
    try {
        if (typeof sessionStorage === 'undefined') return null
        const raw = sessionStorage.getItem('shima_mesa_qr')
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (parsed && Number(parsed.table_number) >= 1 && parsed.table_token) {
            const sessao = {
                table_number: Number(parsed.table_number),
                table_token: String(parsed.table_token),
            }
            if (Number.isInteger(Number(parsed.order_id)) && Number(parsed.order_id) >= 1) {
                sessao.order_id = Number(parsed.order_id)
            }
            if (typeof parsed.customer_name === 'string' && parsed.customer_name.trim()) {
                sessao.customer_name = parsed.customer_name.trim()
            }
            return sessao
        }
        return null
    } catch (_err) {
        return null
    }
}

function salvarSessaoMesaQrCheckout(dadosSessao) {
    try {
        if (typeof sessionStorage === 'undefined' || !dadosSessao) return
        sessionStorage.setItem('shima_mesa_qr', JSON.stringify(dadosSessao))
    } catch (_err) {
        // Ignora caso sessionStorage esteja indisponível
    }
}

const mesaQrCheckoutAtiva = obterMesaQrCheckout()

function carregarCarrinho() {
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

const carrinho = carregarCarrinho()

function mostrarMensagemPagamento(texto, tipo) {
    if (!MENSAGEM_PAGAMENTO) return
    MENSAGEM_PAGAMENTO.textContent = texto || ''
    MENSAGEM_PAGAMENTO.classList.remove('erro', 'sucesso')
    if (tipo) {
        MENSAGEM_PAGAMENTO.classList.add(tipo)
    }
}

function mostrarMensagemNovoEndereco(texto, tipo) {
    if (!MSG_NOVO_ENDERECO) return
    MSG_NOVO_ENDERECO.textContent = texto || ''
    MSG_NOVO_ENDERECO.classList.remove('erro', 'sucesso')
    if (tipo) {
        MSG_NOVO_ENDERECO.classList.add(tipo)
    }
}

function mostrarInfoCepNovoEndereco(texto, tipo) {
    if (!INFO_NOVO_END_CEP) return
    INFO_NOVO_END_CEP.textContent = texto || ''
    INFO_NOVO_END_CEP.classList.remove('erro', 'sucesso')
    if (tipo) {
        INFO_NOVO_END_CEP.classList.add(tipo)
    }
}

function mostrarMensagemWhatsapp(texto, tipo) {
    if (!MENSAGEM_WHATSAPP_BOT) return
    MENSAGEM_WHATSAPP_BOT.textContent = texto || ''
    MENSAGEM_WHATSAPP_BOT.classList.remove('erro', 'sucesso')
    if (tipo) {
        MENSAGEM_WHATSAPP_BOT.classList.add(tipo)
    }
    MENSAGEM_WHATSAPP_BOT.hidden = !texto
}

function formatarMoeda(valor) {
    const numero = Number(valor)
    const seguro = Number.isFinite(numero) ? numero : 0
    return seguro.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
    })
}

function calcularPrecoUnitario(item) {
    if (typeof item.precoUnitario === 'number' || typeof item.precoUnitario === 'string') {
        const num = Number(item.precoUnitario)
        return Number.isFinite(num) ? num : 0
    }
    if (typeof item.precoTotal === 'number' || typeof item.precoTotal === 'string') {
        const num = Number(item.precoTotal)
        return Number.isFinite(num) ? num : 0
    }
    if (typeof item.preco === 'number' || typeof item.preco === 'string') {
        const num = Number(item.preco)
        return Number.isFinite(num) ? num : 0
    }
    if (typeof item.precoBase === 'number' || typeof item.precoBase === 'string') {
        const num = Number(item.precoBase)
        return Number.isFinite(num) ? num : 0
    }
    return 0
}

function obterTipoPedidoSelecionado() {
    const radio = document.querySelector('input[name="tipo_pedido"]:checked')
    const val = radio ? String(radio.value || '').trim() : 'delivery'
    if (val === 'pickup' || val === 'dine_in' || val === 'delivery') {
        return val
    }
    return 'delivery'
}

function obterEnderecoSelecionado() {
    if (!enderecoSelecionadoId) return null
    return enderecosCliente.find((e) => Number(e.id) === Number(enderecoSelecionadoId)) || null
}

function atualizarDescricoesPagamento(tipo) {
    let textoCartao = 'Pagamento na entrega (maquininha)'
    let textoDinheiro = 'Pagamento em espécie na entrega'

    if (tipo === 'pickup') {
        textoCartao = 'Pagamento na retirada (maquininha no balcão)'
        textoDinheiro = 'Pagamento em espécie na retirada'
    } else if (tipo === 'dine_in') {
        textoCartao = 'Pagamento no local (maquininha)'
        textoDinheiro = 'Pagamento em espécie no local'
    }

    if (DESC_CARTAO_CREDITO) DESC_CARTAO_CREDITO.textContent = textoCartao
    if (DESC_CARTAO_DEBITO) DESC_CARTAO_DEBITO.textContent = textoCartao
    if (DESC_DINHEIRO) DESC_DINHEIRO.textContent = textoDinheiro
}

function atualizarVisibilidadeModalidade() {
    const tipo = obterTipoPedidoSelecionado()
    if (BLOCO_ENDERECO_ENTREGA) {
        BLOCO_ENDERECO_ENTREGA.hidden = tipo !== 'delivery'
    }
    if (BLOCO_MESA_LOCAL) {
        BLOCO_MESA_LOCAL.hidden = tipo !== 'dine_in'
    }
    if (LINHA_TAXA_ENTREGA) {
        LINHA_TAXA_ENTREGA.hidden = tipo !== 'delivery'
    }
    atualizarDescricoesPagamento(tipo)
    renderizarResumo()
}

function montarTextoTaxaEndereco(end) {
    if (!end || !end.delivery) return ''
    if (end.delivery.covered && end.delivery.fee !== null && end.delivery.fee !== undefined) {
        return `Taxa de entrega: ${formatarMoeda(end.delivery.fee)}`
    }
    if (end.delivery.to_be_arranged) {
        return 'Taxa de entrega: A combinar'
    }
    return ''
}

function renderizarListaEnderecos() {
    if (!LISTA_ENDERECOS_PAGAMENTO) return
    LISTA_ENDERECOS_PAGAMENTO.replaceChildren()

    if (!Array.isArray(enderecosCliente) || enderecosCliente.length === 0) {
        const aviso = document.createElement('p')
        aviso.className = 'endereco__pagamento__aviso'
        if (usuarioNaoAutenticado) {
            aviso.textContent = 'Entre na sua conta para ver ou cadastrar um endereço de entrega.'
            LISTA_ENDERECOS_PAGAMENTO.appendChild(aviso)
            return
        }
        aviso.textContent = 'Nenhum endereço cadastrado. Clique em "+ Cadastrar novo endereço" para informar onde entregar.'
        LISTA_ENDERECOS_PAGAMENTO.appendChild(aviso)
        return
    }

    const existeSelecionado = enderecosCliente.some((e) => Number(e.id) === Number(enderecoSelecionadoId))
    if (!existeSelecionado) {
        enderecoSelecionadoId = Number(enderecosCliente[0].id)
    }

    for (const end of enderecosCliente) {
        const itemWrap = document.createElement('div')
        itemWrap.className = 'endereco__pagamento__item'

        const label = document.createElement('label')
        label.className = 'opcao__pagamento'

        const radio = document.createElement('input')
        radio.type = 'radio'
        radio.name = 'endereco_entrega'
        radio.value = String(end.id)
        radio.setAttribute('type', 'radio')
        radio.setAttribute('name', 'endereco_entrega')
        radio.setAttribute('value', String(end.id))
        radio.checked = Number(end.id) === Number(enderecoSelecionadoId)
        radio.addEventListener('change', () => {
            if (radio.checked) {
                enderecoSelecionadoId = Number(end.id)
                mostrarMensagemPagamento('', null)
                renderizarResumo()
            }
        })

        const info = document.createElement('div')
        const titulo = document.createElement('strong')
        const taxaTexto = montarTextoTaxaEndereco(end)
        titulo.textContent = taxaTexto
            ? `${end.name || 'Endereço'} — ${taxaTexto}`
            : String(end.name || 'Endereço')

        const linhaEnd = document.createElement('span')
        const refTexto = end.referencia ? ` (Ref: ${end.referencia})` : ''
        linhaEnd.textContent = `${end.rua || ''}, ${end.numero_casa || ''} - ${end.bairro || ''}, ${end.cidade || ''}/${end.estado || ''}${refTexto}`

        info.appendChild(titulo)
        info.appendChild(linhaEnd)
        label.appendChild(radio)
        label.appendChild(info)

        const btnEditar = document.createElement('button')
        btnEditar.type = 'button'
        btnEditar.className = 'btn__editar__endereco'
        btnEditar.textContent = '\u270E'
        btnEditar.setAttribute('title', 'Editar endereço')
        btnEditar.setAttribute('aria-label', `Editar endereço ${end.name || `#${end.id}`}`)
        btnEditar.addEventListener('click', () => {
            abrirEdicaoEnderecoCheckout(end)
        })

        itemWrap.appendChild(label)
        itemWrap.appendChild(btnEditar)
        LISTA_ENDERECOS_PAGAMENTO.appendChild(itemWrap)
    }
}

async function carregarEnderecosCliente(fallbackEndereco) {
    try {
        const res = await requisicaoApi('/addresses?include_delivery_fee=true&mine=true', {
            method: 'GET',
            comAuth: true,
        })
        if (!res.ok) {
            usuarioNaoAutenticado = res.status === 401
            if (fallbackEndereco && fallbackEndereco.id && !usuarioNaoAutenticado) {
                const existe = enderecosCliente.some((e) => Number(e.id) === Number(fallbackEndereco.id))
                if (!existe) {
                    enderecosCliente = [...enderecosCliente, fallbackEndereco]
                }
                enderecoSelecionadoId = Number(fallbackEndereco.id)
            } else {
                enderecosCliente = []
            }
            renderizarListaEnderecos()
            renderizarResumo()
            return
        }
        usuarioNaoAutenticado = false
        const lista = Array.isArray(res.dados)
            ? res.dados
            : (res.dados && Array.isArray(res.dados.data) ? res.dados.data : [])
        enderecosCliente = lista.slice()
        if (
            fallbackEndereco &&
            fallbackEndereco.id &&
            !enderecosCliente.some((e) => Number(e.id) === Number(fallbackEndereco.id))
        ) {
            enderecosCliente.push(fallbackEndereco)
        }
        if (
            enderecosCliente.length > 0 &&
            !enderecosCliente.some((e) => Number(e.id) === Number(enderecoSelecionadoId))
        ) {
            enderecoSelecionadoId = Number(enderecosCliente[0].id)
        }
        renderizarListaEnderecos()
        renderizarResumo()
    } catch (_erro) {
        if (fallbackEndereco && fallbackEndereco.id) {
            const existe = enderecosCliente.some((e) => Number(e.id) === Number(fallbackEndereco.id))
            if (!existe) {
                enderecosCliente = [...enderecosCliente, fallbackEndereco]
            }
            enderecoSelecionadoId = Number(fallbackEndereco.id)
        } else {
            enderecosCliente = []
        }
        renderizarListaEnderecos()
        renderizarResumo()
    }
}

function limparFormularioNovoEndereco() {
    enderecoEmEdicaoId = null
    if (TITULO_FORM_ENDERECO) TITULO_FORM_ENDERECO.textContent = 'Novo endereço (busca automática por CEP)'
    if (BTN_SALVAR_NOVO_ENDERECO) BTN_SALVAR_NOVO_ENDERECO.textContent = 'Salvar endereço'
    if (INPUT_NOVO_END_NOME) INPUT_NOVO_END_NOME.value = ''
    if (INPUT_NOVO_END_CEP) INPUT_NOVO_END_CEP.value = ''
    if (INPUT_NOVO_END_RUA) INPUT_NOVO_END_RUA.value = ''
    if (INPUT_NOVO_END_NUMERO) INPUT_NOVO_END_NUMERO.value = ''
    if (INPUT_NOVO_END_BAIRRO) INPUT_NOVO_END_BAIRRO.value = ''
    if (INPUT_NOVO_END_CIDADE) INPUT_NOVO_END_CIDADE.value = ''
    if (INPUT_NOVO_END_ESTADO) INPUT_NOVO_END_ESTADO.value = ''
    if (INPUT_NOVO_END_REFERENCIA) INPUT_NOVO_END_REFERENCIA.value = ''
    mostrarInfoCepNovoEndereco('', null)
    mostrarMensagemNovoEndereco('', null)
}

function abrirModalEnderecoCheckout() {
    if (!MODAL_ENDERECO_PAGAMENTO) return
    if (typeof MODAL_ENDERECO_PAGAMENTO.showModal === 'function') {
        if (!MODAL_ENDERECO_PAGAMENTO.open) {
            MODAL_ENDERECO_PAGAMENTO.showModal()
        }
    } else {
        MODAL_ENDERECO_PAGAMENTO.open = true
    }
}

function fecharModalEnderecoCheckout() {
    if (!MODAL_ENDERECO_PAGAMENTO) return
    if (typeof MODAL_ENDERECO_PAGAMENTO.close === 'function') {
        if (MODAL_ENDERECO_PAGAMENTO.open) {
            MODAL_ENDERECO_PAGAMENTO.close()
        }
    } else {
        MODAL_ENDERECO_PAGAMENTO.open = false
    }
}

function modalEnderecoEstaAberto() {
    return Boolean(MODAL_ENDERECO_PAGAMENTO && MODAL_ENDERECO_PAGAMENTO.open)
}

function abrirEdicaoEnderecoCheckout(end) {
    if (!end || !end.id) return
    sequenciaCepCheckout += 1
    enderecoSelecionadoId = Number(end.id)
    enderecoEmEdicaoId = Number(end.id)
    if (TITULO_FORM_ENDERECO) TITULO_FORM_ENDERECO.textContent = `Editar endereço (${end.name || `#${end.id}`})`
    if (BTN_SALVAR_NOVO_ENDERECO) BTN_SALVAR_NOVO_ENDERECO.textContent = 'Salvar alterações'
    if (INPUT_NOVO_END_NOME) INPUT_NOVO_END_NOME.value = end.name || ''
    if (INPUT_NOVO_END_CEP) INPUT_NOVO_END_CEP.value = end.CEP ? mascaraCep(end.CEP) : ''
    if (INPUT_NOVO_END_RUA) INPUT_NOVO_END_RUA.value = end.rua || ''
    if (INPUT_NOVO_END_NUMERO) INPUT_NOVO_END_NUMERO.value = end.numero_casa || ''
    if (INPUT_NOVO_END_BAIRRO) INPUT_NOVO_END_BAIRRO.value = end.bairro || ''
    if (INPUT_NOVO_END_CIDADE) INPUT_NOVO_END_CIDADE.value = end.cidade || ''
    if (INPUT_NOVO_END_ESTADO) INPUT_NOVO_END_ESTADO.value = end.estado ? String(end.estado).toUpperCase() : ''
    if (INPUT_NOVO_END_REFERENCIA) INPUT_NOVO_END_REFERENCIA.value = end.referencia || ''
    mostrarInfoCepNovoEndereco('', null)
    mostrarMensagemNovoEndereco('', null)
    abrirModalEnderecoCheckout()
    renderizarListaEnderecos()
    renderizarResumo()
}

async function consultarCepCheckout(cepDigitos) {
    const seqAtual = ++sequenciaCepCheckout
    mostrarInfoCepNovoEndereco('Buscando CEP...', null)
    const res = await requisicaoApi(`/cep/${cepDigitos}`, { method: 'GET' })
    if (seqAtual !== sequenciaCepCheckout) return
    if (!res.ok || !res.dados) {
        mostrarInfoCepNovoEndereco(res.erro || 'CEP não encontrado. Preencha os campos manualmente.', 'erro')
        return
    }
    const dados = res.dados
    if (INPUT_NOVO_END_RUA) INPUT_NOVO_END_RUA.value = dados.rua || ''
    if (INPUT_NOVO_END_BAIRRO) INPUT_NOVO_END_BAIRRO.value = dados.bairro || ''
    if (INPUT_NOVO_END_CIDADE) INPUT_NOVO_END_CIDADE.value = dados.cidade || ''
    if (INPUT_NOVO_END_ESTADO) INPUT_NOVO_END_ESTADO.value = dados.estado ? String(dados.estado).toUpperCase() : ''
    if (INPUT_NOVO_END_REFERENCIA && !INPUT_NOVO_END_REFERENCIA.value && dados.complemento) {
        INPUT_NOVO_END_REFERENCIA.value = dados.complemento
    }

    if (dados.delivery && dados.delivery.covered && dados.delivery.fee !== null && dados.delivery.fee !== undefined) {
        mostrarInfoCepNovoEndereco(
            `Entrega disponível: ${dados.bairro || ''}, ${dados.cidade || ''} — Taxa ${formatarMoeda(dados.delivery.fee)}`,
            'sucesso'
        )
    } else {
        mostrarInfoCepNovoEndereco('Taxa de entrega a combinar para esta localidade.', null)
    }
}

function formularioNovoEnderecoTemDados() {
    const campos = [
        INPUT_NOVO_END_CEP,
        INPUT_NOVO_END_RUA,
        INPUT_NOVO_END_NUMERO,
        INPUT_NOVO_END_BAIRRO,
        INPUT_NOVO_END_CIDADE,
        INPUT_NOVO_END_ESTADO,
        INPUT_NOVO_END_REFERENCIA,
    ]
    return campos.some((el) => el && typeof el.value === 'string' && el.value.trim() !== '')
}

async function salvarNovoEnderecoCheckout() {
    if (salvandoNovoEndereco) return false
    const cep = limparDigitos(INPUT_NOVO_END_CEP ? INPUT_NOVO_END_CEP.value : '')
    const rua = INPUT_NOVO_END_RUA ? INPUT_NOVO_END_RUA.value.trim() : ''
    const numero = INPUT_NOVO_END_NUMERO ? INPUT_NOVO_END_NUMERO.value.trim() : ''
    const bairro = INPUT_NOVO_END_BAIRRO ? INPUT_NOVO_END_BAIRRO.value.trim() : ''
    const cidade = INPUT_NOVO_END_CIDADE ? INPUT_NOVO_END_CIDADE.value.trim() : ''
    const estado = INPUT_NOVO_END_ESTADO ? INPUT_NOVO_END_ESTADO.value.trim().toUpperCase() : ''
    const nome = INPUT_NOVO_END_NOME ? INPUT_NOVO_END_NOME.value.trim() : ''
    const referencia = INPUT_NOVO_END_REFERENCIA ? INPUT_NOVO_END_REFERENCIA.value.trim() : ''

    if (nome && nome.length < 2) {
        mostrarMensagemNovoEndereco('O apelido do endereço deve ter pelo menos 2 caracteres.', 'erro')
        return false
    }

    if (cep.length !== 8 || !numero) {
        mostrarMensagemNovoEndereco('Informe um CEP válido (8 dígitos) e o número do endereço (ou S/N).', 'erro')
        return false
    }

    const editandoId = Number.isInteger(Number(enderecoEmEdicaoId)) && Number(enderecoEmEdicaoId) > 0
        ? Number(enderecoEmEdicaoId)
        : null

    const corpo = {
        name: nome || 'Principal',
        CEP: cep,
        numero_casa: numero,
    }
    if (rua) corpo.rua = rua
    if (bairro) corpo.bairro = bairro
    if (cidade) corpo.cidade = cidade
    if (estado) corpo.estado = estado
    if (referencia) {
        corpo.referencia = referencia
    } else if (editandoId) {
        corpo.referencia = null
    }

    salvandoNovoEndereco = true
    if (BTN_SALVAR_NOVO_ENDERECO) BTN_SALVAR_NOVO_ENDERECO.disabled = true
    mostrarMensagemNovoEndereco('', null)

    try {
        const res = await requisicaoApi(
            editandoId ? `/addresses/${editandoId}` : '/addresses?include_delivery_fee=true',
            {
                method: editandoId ? 'PUT' : 'POST',
                comAuth: true,
                body: corpo,
            }
        )
        if (!res.ok) {
            if (res.status === 401) {
                window.location.assign(montarUrlLoginComRedirecionamento('pagamento.html'))
                return false
            }
            mostrarMensagemNovoEndereco(res.erro || 'Não foi possível salvar o endereço.', 'erro')
            return false
        }
        const criado = editandoId ? null : res.dados
        if (editandoId) {
            enderecoSelecionadoId = editandoId
        } else if (criado && criado.id) {
            enderecoSelecionadoId = Number(criado.id)
        }
        limparFormularioNovoEndereco()
        fecharModalEnderecoCheckout()
        await carregarEnderecosCliente(criado)
        mostrarMensagemPagamento(
            editandoId
                ? 'Endereço atualizado e selecionado para entrega.'
                : 'Endereço cadastrado e selecionado para entrega.',
            'sucesso'
        )
        return true
    } finally {
        salvandoNovoEndereco = false
        if (BTN_SALVAR_NOVO_ENDERECO) BTN_SALVAR_NOVO_ENDERECO.disabled = false
    }
}

function montarObservacoesPedido(itens, metodoPagamento, valorTroco) {
    const linhas = []

    for (const item of itens) {
        const partes = []
        // Peças de "Monte seu Combo" são enviadas em unit_items para não duplicar em Observações
        if (Array.isArray(item.adicionais) && item.adicionais.length > 0) {
            partes.push(`Adicionais: ${item.adicionais.join(', ')}`)
        }
        if (typeof item.observacao === 'string' && item.observacao.trim()) {
            partes.push(`Obs: ${item.observacao.trim()}`)
        }
        if (partes.length > 0) {
            const qtd = Number(item.quantidade || 1)
            const nome = String(item.nome || 'Item')
            linhas.push(`${qtd}x ${nome} (${partes.join(' | ')})`)
        }
    }

    if (metodoPagamento === 'Dinheiro' && typeof valorTroco === 'string' && valorTroco.trim()) {
        linhas.push(`Troco para: ${valorTroco.trim()}`)
    }

    if (linhas.length === 0) {
        return null
    }
    return linhas.join('; ').slice(0, 1000)
}

function preencherResumoModalConfirmacao(pedidoCriado, tipoPedidoSelecionado, metodoSelecionado) {
    if (!RESUMO_CONFIRMACAO_PEDIDO) return
    RESUMO_CONFIRMACAO_PEDIDO.replaceChildren()

    const tipoResolvido = (pedidoCriado && pedidoCriado.order_type) || tipoPedidoSelecionado
    let textoModalidade = 'Entrega'
    if (tipoResolvido === 'pickup') {
        textoModalidade = 'Retirada no balcão'
    } else if (tipoResolvido === 'dine_in') {
        const mesa = pedidoCriado && pedidoCriado.table_number ? ` (Mesa ${pedidoCriado.table_number})` : ''
        textoModalidade = `Consumo no local${mesa}`
    }

    const metodoResolvido = (pedidoCriado && pedidoCriado.payment_method) || metodoSelecionado || 'Pix'
    let textoTotal = formatarMoeda(pedidoCriado ? pedidoCriado.total_amount : 0)
    if (tipoResolvido === 'delivery' && pedidoCriado && pedidoCriado.delivery_fee_to_be_arranged) {
        textoTotal += ' (+ taxa a combinar)'
    }

    const linhas = []
    if (pedidoCriado && pedidoCriado.id) {
        linhas.push(['Pedido', `#${pedidoCriado.id}`])
    }
    linhas.push(['Modalidade', textoModalidade])
    linhas.push(['Pagamento', String(metodoResolvido)])
    linhas.push(['Total final', textoTotal])

    for (const [rotulo, valor] of linhas) {
        const linhaEl = document.createElement('div')
        linhaEl.className = 'confirmacao__resumo__linha'
        const spanRotulo = document.createElement('span')
        spanRotulo.textContent = rotulo
        const strongValor = document.createElement('strong')
        strongValor.textContent = valor
        linhaEl.appendChild(spanRotulo)
        linhaEl.appendChild(strongValor)
        RESUMO_CONFIRMACAO_PEDIDO.appendChild(linhaEl)
    }

    RESUMO_CONFIRMACAO_PEDIDO.hidden = false
}

function montarResumoPixWhatsapp(pedidoCriado) {
    const numeroPedido = pedidoCriado && pedidoCriado.id ? `#${pedidoCriado.id}` : ''
    const linhasItens = []

    if (pedidoCriado && Array.isArray(pedidoCriado.order_items)) {
        for (const oi of pedidoCriado.order_items) {
            const qtd = Number(oi.quantity || 1)
            const menu = oi.menuItem || oi.Menu_item || {}
            const nome = String(oi.name || menu.name || `Item #${oi.menu_item_id || ''}`)
            const saborYak = Array.isArray(oi.customizations)
                ? oi.customizations.find((c) => c && c.customization_type === 'yakisoba_flavor' && (c.selected_option_name || c.option_name || c.value))
                : null
            const sufixoSabor = saborYak ? ` (Sabor: ${String(saborYak.selected_option_name || saborYak.option_name || saborYak.value).trim()})` : ''
            linhasItens.push(`- ${qtd}x ${nome}${sufixoSabor}`)
        }
    }

    if (pedidoCriado && Array.isArray(pedidoCriado.unit_items)) {
        for (const ui of pedidoCriado.unit_items) {
            const qtd = Number(ui.quantity || 1)
            const nome = String(ui.name || `Peça #${ui.unit_id || ''}`)
            linhasItens.push(`- ${qtd}x ${nome}`)
        }
    }

    if (pedidoCriado && Array.isArray(pedidoCriado.addons)) {
        for (const addon of pedidoCriado.addons) {
            const qtd = Number(addon.quantity || 1)
            const nome = String(addon.name || 'Adicional')
            linhasItens.push(`- ${qtd}x ${nome} (adicional)`)
        }
    }

    if (linhasItens.length === 0) {
        linhasItens.push('- Itens conforme pedido registrado')
    }

    const totalFinal = formatarMoeda(pedidoCriado ? pedidoCriado.total_amount : 0)
    const observacoesServidor =
        pedidoCriado && typeof pedidoCriado.notes === 'string' && pedidoCriado.notes.trim()
            ? pedidoCriado.notes.trim()
            : ''

    const tipoPedido = (pedidoCriado && pedidoCriado.order_type) || obterTipoPedidoSelecionado()
    let linhaModalidade = 'Modalidade: Retirada no balcão'
    if (tipoPedido === 'delivery') {
        const endTexto = pedidoCriado && pedidoCriado.delivery_address ? ` — ${pedidoCriado.delivery_address}` : ''
        linhaModalidade = `Modalidade: Entrega${endTexto}`
    } else if (tipoPedido === 'dine_in') {
        const mesa = pedidoCriado && pedidoCriado.table_number ? ` (Mesa ${pedidoCriado.table_number})` : ''
        linhaModalidade = `Modalidade: Consumo local${mesa}`
    }

    const partes = [
        `Olá! Gostaria de confirmar meu pedido ${numeroPedido} no Shima (pagamento via Pix).`.trim(),
        linhaModalidade,
        '',
        'Itens:',
        ...linhasItens,
    ]
    if (tipoPedido === 'delivery') {
        if (pedidoCriado && pedidoCriado.delivery_fee_to_be_arranged) {
            partes.push('Taxa de entrega: A combinar')
        } else if (pedidoCriado && Number(pedidoCriado.delivery_fee || 0) > 0) {
            partes.push(`Taxa de entrega: ${formatarMoeda(pedidoCriado.delivery_fee)}`)
        }
    }
    partes.push(`Total: ${totalFinal}`)
    if (observacoesServidor) {
        partes.push(`Observações: ${observacoesServidor}`)
    }
    return partes.join('\n')
}

function renderizarResumo() {
    if (carrinho.length === 0) {
        window.location.assign('carrinho.html')
        return 0
    }

    if (!CONTAINER_ITENS) return 0
    CONTAINER_ITENS.replaceChildren()

    let subtotal = 0

    for (const item of carrinho) {
        const qtd = Number(item.quantidade || 1)
        const itemSub = calcularPrecoUnitario(item) * qtd
        subtotal += itemSub

        const linha = document.createElement('div')
        linha.className = 'pagamento__item__linha'

        const nomeSpan = document.createElement('span')
        nomeSpan.textContent = `${qtd}x ${String(item.nome || '')}`

        const valorStrong = document.createElement('strong')
        valorStrong.textContent = formatarMoeda(itemSub)

        linha.appendChild(nomeSpan)
        linha.appendChild(valorStrong)
        CONTAINER_ITENS.appendChild(linha)
    }

    const tipo = obterTipoPedidoSelecionado()
    let taxaEntrega = 0
    let textoTaxa = 'R$ 0,00'

    if (tipo === 'delivery') {
        const end = obterEnderecoSelecionado()
        if (!end) {
            textoTaxa = 'Selecione um endereço'
        } else if (end.delivery && end.delivery.covered && end.delivery.fee !== null && end.delivery.fee !== undefined) {
            taxaEntrega = Number(end.delivery.fee) || 0
            textoTaxa = formatarMoeda(taxaEntrega)
        } else if (end.delivery && end.delivery.to_be_arranged) {
            textoTaxa = 'A combinar'
        } else {
            textoTaxa = 'Calculada no envio'
        }
    }

    if (SPAN_VALOR_SUBTOTAL) {
        SPAN_VALOR_SUBTOTAL.textContent = formatarMoeda(subtotal)
    }
    if (LINHA_TAXA_ENTREGA) {
        LINHA_TAXA_ENTREGA.hidden = tipo !== 'delivery'
    }
    if (SPAN_VALOR_TAXA) {
        SPAN_VALOR_TAXA.textContent = textoTaxa
    }

    const total = Number((subtotal + taxaEntrega).toFixed(2))
    if (SPAN_VALOR_TOTAL) {
        SPAN_VALOR_TOTAL.textContent = formatarMoeda(total)
    }
    if (BTN_FINALIZAR_TEXTO) {
        BTN_FINALIZAR_TEXTO.textContent = `Confirmar e Enviar Pedido • ${formatarMoeda(total)}`
    }
    return total
}

for (const radioTipo of RADIOS_TIPO_PEDIDO) {
    radioTipo.addEventListener('change', () => {
        mostrarMensagemPagamento('', null)
        atualizarVisibilidadeModalidade()
    })
}

if (BTN_TOGGLE_NOVO_ENDERECO) {
    BTN_TOGGLE_NOVO_ENDERECO.addEventListener('click', () => {
        limparFormularioNovoEndereco()
        abrirModalEnderecoCheckout()
    })
}

if (BTN_FECHAR_MODAL_ENDERECO) {
    BTN_FECHAR_MODAL_ENDERECO.addEventListener('click', () => {
        limparFormularioNovoEndereco()
        fecharModalEnderecoCheckout()
    })
}

if (BTN_CANCELAR_NOVO_ENDERECO) {
    BTN_CANCELAR_NOVO_ENDERECO.addEventListener('click', () => {
        limparFormularioNovoEndereco()
        fecharModalEnderecoCheckout()
    })
}

if (MODAL_ENDERECO_PAGAMENTO) {
    MODAL_ENDERECO_PAGAMENTO.addEventListener('click', (evento) => {
        if (evento.target === MODAL_ENDERECO_PAGAMENTO) {
            limparFormularioNovoEndereco()
            fecharModalEnderecoCheckout()
        }
    })
}

if (BLOCO_NOVO_ENDERECO) {
    BLOCO_NOVO_ENDERECO.addEventListener('submit', (evento) => {
        evento.preventDefault()
        salvarNovoEnderecoCheckout()
    })
}

if (BTN_NOVO_END_SEM_NUMERO && INPUT_NOVO_END_NUMERO) {
    BTN_NOVO_END_SEM_NUMERO.addEventListener('click', () => {
        INPUT_NOVO_END_NUMERO.value = 'S/N'
        mostrarMensagemNovoEndereco('', null)
    })
}

if (INPUT_NOVO_END_CEP) {
    INPUT_NOVO_END_CEP.addEventListener('input', () => {
        const formatado = mascaraCep(INPUT_NOVO_END_CEP.value)
        INPUT_NOVO_END_CEP.value = formatado
        const digitos = limparDigitos(formatado)
        if (digitos.length === 8) {
            consultarCepCheckout(digitos)
        } else {
            sequenciaCepCheckout += 1
            mostrarInfoCepNovoEndereco('', null)
        }
    })
    INPUT_NOVO_END_CEP.addEventListener('blur', () => {
        const digitos = limparDigitos(INPUT_NOVO_END_CEP.value)
        if (digitos.length === 8 && INPUT_NOVO_END_RUA && !INPUT_NOVO_END_RUA.value.trim()) {
            consultarCepCheckout(digitos)
        }
    })
}

if (BTN_SALVAR_NOVO_ENDERECO) {
    BTN_SALVAR_NOVO_ENDERECO.addEventListener('click', (evento) => {
        evento.preventDefault()
        salvarNovoEnderecoCheckout()
    })
}

for (const radio of RADIOS_PAGAMENTO) {
    radio.addEventListener('change', () => {
        if (BLOCO_TROCO) {
            BLOCO_TROCO.hidden = radio.value !== 'Dinheiro'
        }
    })
}

if (BTN_ACOMPANHAR_WHATSAPP) {
    BTN_ACOMPANHAR_WHATSAPP.addEventListener('click', async () => {
        if (!pedidoAtualId || enviandoBot) return

        enviandoBot = true
        BTN_ACOMPANHAR_WHATSAPP.disabled = true
        mostrarMensagemWhatsapp('', null)

        try {
            const resBot = await requisicaoApi(`/pedidos/${pedidoAtualId}/acompanhar-whatsapp`, {
                method: 'POST',
                comAuth: true,
            })

            if (!resBot.ok) {
                mostrarMensagemWhatsapp(
                    resBot.erro || 'Não foi possível enviar a mensagem no WhatsApp no momento.',
                    'erro'
                )
                BTN_ACOMPANHAR_WHATSAPP.disabled = false
                return
            }

            mostrarMensagemWhatsapp(
                'Resumo do pedido enviado para o seu WhatsApp pelo nosso bot!',
                'sucesso'
            )
        } finally {
            enviandoBot = false
        }
    })
}

function extrairItensApiDoCarrinho(itens) {
    const orderItemsApi = []
    const unitItemsApi = []
    const addonsApi = []

    for (const item of itens) {
        const qtd = Number(item.quantidade || 1)
        const menuItemId = Number(item.menu_item_id)
        if (Number.isInteger(menuItemId) && menuItemId > 0) {
            const entry = {
                menu_item_id: menuItemId,
                quantity: qtd,
            }
            if (typeof item.observacao === 'string' && item.observacao.trim()) {
                entry.notes = item.observacao.trim().slice(0, 255)
            }
            if (Array.isArray(item.customizations) && item.customizations.length > 0) {
                entry.customizations = item.customizations
            }
            orderItemsApi.push(entry)
        }

        if (Array.isArray(item.pecasComboDetalhadas)) {
            for (const peca of item.pecasComboDetalhadas) {
                const unitId = Number(peca && peca.unit_id)
                const pecaQtd = Number(peca && peca.quantity ? peca.quantity : 0)
                if (Number.isInteger(unitId) && unitId > 0 && Number.isInteger(pecaQtd) && pecaQtd > 0) {
                    unitItemsApi.push({
                        unit_id: unitId,
                        quantity: pecaQtd * qtd,
                    })
                }
            }
        }

        if (Array.isArray(item.adicionaisDetalhados)) {
            for (const adicional of item.adicionaisDetalhados) {
                const nomeAdicional = typeof (adicional && adicional.name) === 'string'
                    ? adicional.name.trim()
                    : ''
                const addonQtd = Number(adicional && adicional.quantity ? adicional.quantity : 0)
                const optId = Number(adicional && adicional.catalog_option_id)
                if ((nomeAdicional || (Number.isInteger(optId) && optId > 0)) && Number.isInteger(addonQtd) && addonQtd > 0) {
                    addonsApi.push({
                        ...(Number.isInteger(optId) && optId > 0 ? { catalog_option_id: optId } : {}),
                        ...(nomeAdicional ? { name: nomeAdicional } : {}),
                        quantity: addonQtd * qtd,
                    })
                }
            }
        }
    }

    return { orderItemsApi, unitItemsApi, addonsApi }
}

function carrinhoTemItensValidos(itens) {
    const { orderItemsApi, unitItemsApi, addonsApi } = extrairItensApiDoCarrinho(itens)
    return orderItemsApi.length > 0 || unitItemsApi.length > 0 || addonsApi.length > 0
}

const promessaEnderecos =
    !mesaQrCheckoutAtiva && carrinhoTemItensValidos(carrinho)
        ? carregarEnderecosCliente()
        : Promise.resolve()

function ativarModoCheckoutMesaQr() {
    if (!mesaQrCheckoutAtiva) return
    const numMesaPad = String(mesaQrCheckoutAtiva.table_number).padStart(2, '0')
    if (BANNER_MESA_PAGAMENTO) {
        BANNER_MESA_PAGAMENTO.textContent = `Você está pedindo na MESA ${numMesaPad} — o pagamento será feito no caixa ao final.`
        BANNER_MESA_PAGAMENTO.hidden = false
    }
    if (SECAO_ENTREGA_PAGAMENTO) SECAO_ENTREGA_PAGAMENTO.hidden = true
    if (SECAO_FORMA_PAGAMENTO) SECAO_FORMA_PAGAMENTO.hidden = true
    if (FORM_PAGAMENTO) FORM_PAGAMENTO.hidden = true
    if (LINHA_TAXA_ENTREGA) LINHA_TAXA_ENTREGA.hidden = true
    if (SECAO_MESA_CHECKOUT) SECAO_MESA_CHECKOUT.hidden = false
    if (
        mesaQrCheckoutAtiva &&
        mesaQrCheckoutAtiva.customer_name &&
        INPUT_NOME_CLIENTE_MESA &&
        !INPUT_NOME_CLIENTE_MESA.value.trim()
    ) {
        INPUT_NOME_CLIENTE_MESA.value = mesaQrCheckoutAtiva.customer_name
    }
}

async function enviarPedidoMesaQr() {
    if (!mesaQrCheckoutAtiva || enviando || carrinho.length === 0) return
    const nome = INPUT_NOME_CLIENTE_MESA ? INPUT_NOME_CLIENTE_MESA.value.trim() : ''
    if (nome.length < 2) {
        if (MENSAGEM_MESA_PAGAMENTO) {
            MENSAGEM_MESA_PAGAMENTO.textContent = 'Informe seu nome para enviar o pedido na mesa.'
            MENSAGEM_MESA_PAGAMENTO.className = 'mensagem__form erro'
        }
        return
    }
    const { orderItemsApi, unitItemsApi, addonsApi } = extrairItensApiDoCarrinho(carrinho)
    if (orderItemsApi.length === 0 && unitItemsApi.length === 0 && addonsApi.length === 0) {
        if (MENSAGEM_MESA_PAGAMENTO) {
            MENSAGEM_MESA_PAGAMENTO.textContent = 'Adicione ao menos um item válido antes de enviar.'
            MENSAGEM_MESA_PAGAMENTO.className = 'mensagem__form erro'
        }
        return
    }

    const obsCliente = INPUT_OBS_MESA_CLIENTE ? INPUT_OBS_MESA_CLIENTE.value.trim() : ''
    const obsItensMesa = carrinho
        .filter((it) => !it.menu_item_id && typeof it.observacao === 'string' && it.observacao.trim())
        .map((it) => `${it.nome}: ${it.observacao.trim()}`)
    const obsMesaFinal = [...obsItensMesa, ...(obsCliente ? [obsCliente] : [])].join(' | ').slice(0, 1000)
    const payload = {
        table_number: mesaQrCheckoutAtiva.table_number,
        table_token: mesaQrCheckoutAtiva.table_token,
        customer_name: nome,
        append_to_open_order: true,
        ...(mesaQrCheckoutAtiva.order_id ? { order_id: Number(mesaQrCheckoutAtiva.order_id) } : {}),
        ...(orderItemsApi.length > 0 ? { order_items: orderItemsApi } : {}),
        ...(unitItemsApi.length > 0 ? { unit_items: unitItemsApi } : {}),
        ...(addonsApi.length > 0 ? { addons: addonsApi } : {}),
        ...(obsMesaFinal ? { notes: obsMesaFinal } : {}),
    }

    enviando = true
    if (BTN_CONFIRMAR_PEDIDO_MESA) BTN_CONFIRMAR_PEDIDO_MESA.disabled = true
    if (MENSAGEM_MESA_PAGAMENTO) {
        MENSAGEM_MESA_PAGAMENTO.textContent = ''
        MENSAGEM_MESA_PAGAMENTO.className = 'mensagem__form'
    }
    try {
        const res = await requisicaoApi('/pedidos/mesa', {
            method: 'POST',
            body: payload,
        })
        if (!res.ok || !res.dados) {
            if (MENSAGEM_MESA_PAGAMENTO) {
                MENSAGEM_MESA_PAGAMENTO.textContent = res.erro || 'Não foi possível enviar o pedido da mesa.'
                MENSAGEM_MESA_PAGAMENTO.className = 'mensagem__form erro'
            }
            return
        }
        mesaQrCheckoutAtiva.order_id = Number(res.dados.id)
        mesaQrCheckoutAtiva.customer_name = nome
        salvarSessaoMesaQrCheckout(mesaQrCheckoutAtiva)
        localStorage.removeItem(CHAVE_CARRINHO)
        if (SECAO_MESA_CHECKOUT) SECAO_MESA_CHECKOUT.hidden = true
        if (CONFIRMACAO_MESA) CONFIRMACAO_MESA.hidden = false
        if (CONFIRMACAO_MESA_TEXTO) {
            const numMesaPad = String(mesaQrCheckoutAtiva.table_number).padStart(2, '0')
            if (res.dados.appended) {
                CONFIRMACAO_MESA_TEXTO.textContent = `Novo(s) item(ns) adicionado(s) à comanda #${res.dados.id} na MESA ${numMesaPad} e enviado(s) para a cozinha. Quando desejar pedir mais itens, clique abaixo.`
            } else {
                CONFIRMACAO_MESA_TEXTO.textContent = `Pedido #${res.dados.id} enviado para a cozinha na MESA ${numMesaPad}. Quando desejar pedir mais itens, clique abaixo.`
            }
        }
    } finally {
        enviando = false
        if (BTN_CONFIRMAR_PEDIDO_MESA) BTN_CONFIRMAR_PEDIDO_MESA.disabled = false
    }
}

async function enviarPedido(comoEncomenda) {
    if (enviando || carrinho.length === 0) return

    const { orderItemsApi, unitItemsApi, addonsApi } = extrairItensApiDoCarrinho(carrinho)
    if (orderItemsApi.length === 0 && unitItemsApi.length === 0 && addonsApi.length === 0) {
        mostrarMensagemPagamento(
            'Seu carrinho não possui itens válidos. Adicione novamente pelo cardápio.',
            'erro'
        )
        return
    }

    await promessaEnderecos

    const tipoPedido = obterTipoPedidoSelecionado()
    if (tipoPedido === 'delivery' && orderItemsApi.length === 0 && unitItemsApi.length === 0 && addonsApi.length > 0) {
        mostrarMensagemPagamento(
            'Para entregas (Delivery), adicione pelo menos um combo, prato ou peça do cardápio além dos molhos/adicionais.',
            'erro'
        )
        return
    }
    if (
        !usuarioNaoAutenticado &&
        tipoPedido === 'delivery' &&
        modalEnderecoEstaAberto() &&
        formularioNovoEnderecoTemDados()
    ) {
        const salvouNovo = await salvarNovoEnderecoCheckout()
        if (!salvouNovo) {
            mostrarMensagemPagamento('Finalize ou corrija o cadastro do novo endereço antes de enviar o pedido.', 'erro')
            return
        }
    }
    if (!usuarioNaoAutenticado && tipoPedido === 'delivery' && !obterEnderecoSelecionado()) {
        mostrarMensagemPagamento('Selecione ou cadastre um endereço de entrega para continuar.', 'erro')
        limparFormularioNovoEndereco()
        abrirModalEnderecoCheckout()
        return
    }

    const radioSelecionado = document.querySelector('input[name="metodo_pagamento"]:checked')
    const metodoPagamento = radioSelecionado ? radioSelecionado.value : 'Pix'
    renderizarResumo()
    const valorTroco = INPUT_TROCO ? INPUT_TROCO.value : ''
    const observacoesPedido = montarObservacoesPedido(carrinho, metodoPagamento, valorTroco)

    enviando = true
    if (BTN_FINALIZAR) BTN_FINALIZAR.disabled = true
    if (BTN_CONFIRMAR_ENCOMENDA) BTN_CONFIRMAR_ENCOMENDA.disabled = true
    mostrarMensagemPagamento('', null)
    mostrarMensagemWhatsapp('', null)

    if (ESTADO_CARREGANDO) ESTADO_CARREGANDO.hidden = false
    if (ESTADO_CONCLUIDO) ESTADO_CONCLUIDO.hidden = true
    if (MODAL_CARREGAMENTO && typeof MODAL_CARREGAMENTO.showModal === 'function') {
        MODAL_CARREGAMENTO.showModal()
    }

    try {
        const payloadPedido = {
            payment_method: metodoPagamento,
            order_type: tipoPedido,
        }
        if (tipoPedido === 'delivery') {
            payloadPedido.address_id = Number(enderecoSelecionadoId)
        } else if (tipoPedido === 'dine_in' && INPUT_NUMERO_MESA && INPUT_NUMERO_MESA.value.trim()) {
            payloadPedido.table_number = INPUT_NUMERO_MESA.value.trim().slice(0, 20)
        }
        if (orderItemsApi.length > 0) {
            payloadPedido.order_items = orderItemsApi
        }
        if (unitItemsApi.length > 0) {
            payloadPedido.unit_items = unitItemsApi
        }
        if (addonsApi.length > 0) {
            payloadPedido.addons = addonsApi
        }
        if (observacoesPedido) {
            payloadPedido.notes = observacoesPedido
        }
        if (metodoPagamento === 'Dinheiro' && valorTroco && valorTroco.trim() !== '') {
            const trocoLimpo = valorTroco
                .replace(/R\$/gi, '')
                .replace(/\s+/g, '')
                .replace(',', '.')
            const trocoNumero = Number(trocoLimpo)
            payloadPedido.change_for = Number.isFinite(trocoNumero) ? trocoNumero : valorTroco.trim()
        }
        if (comoEncomenda === true) {
            payloadPedido.is_preorder = true
            const horarioDesejado = INPUT_HORARIO_ENCOMENDA ? INPUT_HORARIO_ENCOMENDA.value.trim() : ''
            if (horarioDesejado) {
                payloadPedido.preorder_note = horarioDesejado.slice(0, 255)
            }
        }

        const res = await requisicaoApi('/pedidos', {
            method: 'POST',
            comAuth: true,
            body: payloadPedido,
        })

        if (!res.ok) {
            if (MODAL_CARREGAMENTO && typeof MODAL_CARREGAMENTO.close === 'function') {
                MODAL_CARREGAMENTO.close()
            }
            if (res.status === 401) {
                mostrarMensagemPagamento('Entre na sua conta antes de finalizar o pedido.', 'erro')
                window.location.assign(montarUrlLoginComRedirecionamento('pagamento.html'))
                return
            }
            // Restaurante fechado: mantém o carrinho salvo e libera a opção de enviar como encomenda
            if (res.status === 403 && res.dados && res.dados.code === 'RESTAURANT_CLOSED') {
                mostrarMensagemPagamento(
                    res.erro || 'O restaurante está fechado no momento. Você pode fazer uma encomenda, sujeita à confirmação do restaurante.',
                    'erro'
                )
                if (BLOCO_ENCOMENDA_FECHADO) {
                    BLOCO_ENCOMENDA_FECHADO.hidden = false
                }
                return
            }
            mostrarMensagemPagamento(
                res.erro || 'Não foi possível finalizar o pedido no momento.',
                'erro'
            )
            return
        }

        if (BLOCO_ENCOMENDA_FECHADO) {
            BLOCO_ENCOMENDA_FECHADO.hidden = true
        }

        const pedidoCriado = res.dados || {}
        pedidoAtualId = pedidoCriado.id || null
        localStorage.removeItem(CHAVE_CARRINHO)
        preencherResumoModalConfirmacao(pedidoCriado, tipoPedido, metodoPagamento)

        const ehEncomenda = Boolean(pedidoCriado.is_preorder || comoEncomenda === true)

        if (ehEncomenda) {
            if (TITULO_CONFIRMACAO) {
                TITULO_CONFIRMACAO.textContent = 'Encomenda Recebida!'
            }
            if (MENSAGEM_CONFIRMACAO) {
                MENSAGEM_CONFIRMACAO.textContent =
                    'Sua encomenda aguarda análise e confirmação do restaurante (mesmo para dinheiro ou cartão). Atenção: o pedido pode chegar em um horário diferente do solicitado devido à demanda do restaurante.'
            }
            if (metodoPagamento === 'Pix') {
                const resumoTexto = montarResumoPixWhatsapp(pedidoCriado)
                const urlWhatsapp = `https://wa.me/${WHATSAPP_RESTAURANTE}?text=${encodeURIComponent(resumoTexto)}`
                if (BTN_IR_WHATSAPP) {
                    BTN_IR_WHATSAPP.setAttribute('href', urlWhatsapp)
                    BTN_IR_WHATSAPP.hidden = false
                }
                if (BTN_ACOMPANHAR_WHATSAPP) {
                    BTN_ACOMPANHAR_WHATSAPP.hidden = true
                }
            } else {
                if (BTN_ACOMPANHAR_WHATSAPP) {
                    BTN_ACOMPANHAR_WHATSAPP.hidden = false
                    BTN_ACOMPANHAR_WHATSAPP.disabled = false
                }
                if (BTN_IR_WHATSAPP) {
                    BTN_IR_WHATSAPP.hidden = true
                }
            }
        } else if (pedidoCriado.status === 'Confirmado') {
            if (TITULO_CONFIRMACAO) {
                TITULO_CONFIRMACAO.textContent = 'Pedido aceito e confirmado!'
            }
            if (MENSAGEM_CONFIRMACAO) {
                MENSAGEM_CONFIRMACAO.textContent =
                    'Seu pedido foi aceito automaticamente. Clique abaixo para acompanhar todos os detalhes pelo nosso WhatsApp.'
            }
            if (BTN_ACOMPANHAR_WHATSAPP) {
                BTN_ACOMPANHAR_WHATSAPP.hidden = false
                BTN_ACOMPANHAR_WHATSAPP.disabled = false
            }
            if (BTN_IR_WHATSAPP) {
                BTN_IR_WHATSAPP.hidden = true
            }
        } else {
            const resumoTexto = montarResumoPixWhatsapp(pedidoCriado)
            const urlWhatsapp = `https://wa.me/${WHATSAPP_RESTAURANTE}?text=${encodeURIComponent(resumoTexto)}`
            if (TITULO_CONFIRMACAO) {
                TITULO_CONFIRMACAO.textContent = 'Pedido registrado! Aguardando Pix'
            }
            if (MENSAGEM_CONFIRMACAO) {
                MENSAGEM_CONFIRMACAO.textContent =
                    'Confirme seu pedido pelo WhatsApp do restaurante para receber a chave Pix e liberar o preparo.'
            }
            if (BTN_IR_WHATSAPP) {
                BTN_IR_WHATSAPP.setAttribute('href', urlWhatsapp)
                BTN_IR_WHATSAPP.hidden = false
            }
            if (BTN_ACOMPANHAR_WHATSAPP) {
                BTN_ACOMPANHAR_WHATSAPP.hidden = true
            }
        }

        if (ESTADO_CARREGANDO) ESTADO_CARREGANDO.hidden = true
        if (ESTADO_CONCLUIDO) ESTADO_CONCLUIDO.hidden = false
    } finally {
        enviando = false
        if (BTN_FINALIZAR) BTN_FINALIZAR.disabled = false
        if (BTN_CONFIRMAR_ENCOMENDA) BTN_CONFIRMAR_ENCOMENDA.disabled = false
    }
}

if (FORM_PAGAMENTO) {
    FORM_PAGAMENTO.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        await enviarPedido(false)
    })
}

if (BTN_CONFIRMAR_ENCOMENDA) {
    BTN_CONFIRMAR_ENCOMENDA.addEventListener('click', async () => {
        await enviarPedido(true)
    })
}

if (BTN_CONFIRMAR_PEDIDO_MESA) {
    BTN_CONFIRMAR_PEDIDO_MESA.addEventListener('click', enviarPedidoMesaQr)
}
if (BTN_NOVO_PEDIDO_MESA && mesaQrCheckoutAtiva) {
    BTN_NOVO_PEDIDO_MESA.addEventListener('click', () => {
        window.location.assign(
            `cardapio.html?mesa=${mesaQrCheckoutAtiva.table_number}&token=${encodeURIComponent(mesaQrCheckoutAtiva.table_token)}`
        )
    })
}

atualizarVisibilidadeModalidade()
ativarModoCheckoutMesaQr()
})();
