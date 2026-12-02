 "use strict";

(function () {
const { requisicaoApi, montarUrlLoginComRedirecionamento } = window.SHIMA_API

const CHAVE_CARRINHO = 'shima_carrinho'
const WHATSAPP_RESTAURANTE = '5527996458193'

const CONTAINER_ITENS = document.querySelector('#pagamento_itens')
const SPAN_VALOR_TOTAL = document.querySelector('#pagamento_valor_total')
const FORM_PAGAMENTO = document.querySelector('#form_pagamento')
const RADIOS_PAGAMENTO = document.querySelectorAll('input[name="metodo_pagamento"]')
const BLOCO_TROCO = document.querySelector('#bloco_troco')
const INPUT_TROCO = document.querySelector('#valor_troco')
const MENSAGEM_PAGAMENTO = document.querySelector('#mensagemPagamento')
const BLOCO_ENCOMENDA_FECHADO = document.querySelector('#blocoEncomendaFechado')
const INPUT_HORARIO_ENCOMENDA = document.querySelector('#inputHorarioEncomenda')
const BTN_CONFIRMAR_ENCOMENDA = document.querySelector('#btnConfirmarEncomenda')
const BTN_FINALIZAR = document.querySelector('#btn_finalizar_pedido')

const MODAL_CARREGAMENTO = document.querySelector('#modal_carregamento')
const ESTADO_CARREGANDO = document.querySelector('#estado_carregando')
const ESTADO_CONCLUIDO = document.querySelector('#estado_concluido')
const TITULO_CONFIRMACAO = document.querySelector('#titulo_confirmacao')
const MENSAGEM_CONFIRMACAO = document.querySelector('#mensagem_confirmacao')
const MENSAGEM_WHATSAPP_BOT = document.querySelector('#mensagem_whatsapp_bot')
const BTN_ACOMPANHAR_WHATSAPP = document.querySelector('#btn_acompanhar_whatsapp')
const BTN_IR_WHATSAPP = document.querySelector('#btn_ir_whatsapp')

let enviando = false
let enviandoBot = false
let pedidoAtualId = null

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
    return 0
}

function montarObservacoesPedido(itens, metodoPagamento, valorTroco) {
    const linhas = []

    for (const item of itens) {
        const partes = []
        if (Array.isArray(item.pecasCombo) && item.pecasCombo.length > 0) {
            partes.push(`Peças: ${item.pecasCombo.join(', ')}`)
        }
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

function montarResumoPixWhatsapp(pedidoCriado) {
    const numeroPedido = pedidoCriado && pedidoCriado.id ? `#${pedidoCriado.id}` : ''
    const linhasItens = []

    if (pedidoCriado && Array.isArray(pedidoCriado.order_items)) {
        for (const oi of pedidoCriado.order_items) {
            const qtd = Number(oi.quantity || 1)
            const menu = oi.menuItem || oi.Menu_item || {}
            const nome = String(oi.name || menu.name || `Item #${oi.menu_item_id || ''}`)
            linhasItens.push(`- ${qtd}x ${nome}`)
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

    const partes = [
        `Olá! Gostaria de confirmar meu pedido ${numeroPedido} no Shima (pagamento via Pix).`.trim(),
        '',
        'Itens:',
        ...linhasItens,
        `Total: ${totalFinal}`,
    ]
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

    let total = 0

    for (const item of carrinho) {
        const qtd = Number(item.quantidade || 1)
        const subtotal = calcularPrecoUnitario(item) * qtd
        total += subtotal

        const linha = document.createElement('div')
        linha.className = 'pagamento__item__linha'

        const nomeSpan = document.createElement('span')
        nomeSpan.textContent = `${qtd}x ${String(item.nome || '')}`

        const valorStrong = document.createElement('strong')
        valorStrong.textContent = formatarMoeda(subtotal)

        linha.appendChild(nomeSpan)
        linha.appendChild(valorStrong)
        CONTAINER_ITENS.appendChild(linha)
    }

    if (SPAN_VALOR_TOTAL) {
        SPAN_VALOR_TOTAL.textContent = formatarMoeda(total)
    }
    return total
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

async function enviarPedido(comoEncomenda) {
    if (enviando || carrinho.length === 0) return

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

    const orderItemsApi = []
    const unitItemsApi = []
    const addonsApi = []

    for (const item of carrinho) {
        const qtd = Number(item.quantidade || 1)
        const menuItemId = Number(item.menu_item_id)
        if (Number.isInteger(menuItemId) && menuItemId > 0) {
            orderItemsApi.push({
                menu_item_id: menuItemId,
                quantity: qtd,
            })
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
                if (nomeAdicional && Number.isInteger(addonQtd) && addonQtd > 0) {
                    addonsApi.push({
                        name: nomeAdicional,
                        quantity: addonQtd * qtd,
                    })
                }
            }
        }
    }

    if (orderItemsApi.length === 0 && unitItemsApi.length === 0) {
        if (MODAL_CARREGAMENTO && typeof MODAL_CARREGAMENTO.close === 'function') {
            MODAL_CARREGAMENTO.close()
        }
        enviando = false
        if (BTN_FINALIZAR) BTN_FINALIZAR.disabled = false
        if (BTN_CONFIRMAR_ENCOMENDA) BTN_CONFIRMAR_ENCOMENDA.disabled = false
        mostrarMensagemPagamento(
            'Seu carrinho não possui itens válidos. Adicione novamente pelo cardápio.',
            'erro'
        )
        return
    }

    try {
        const payloadPedido = {
            payment_method: metodoPagamento,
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

renderizarResumo()
})();
