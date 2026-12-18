"use strict";

(function () {
const {
    buscarToken,
    buscarUsuarioSalvo,
    tokenExpirado,
    renovarToken,
    montarUrlLoginComRedirecionamento,
} = window.SHIMA_API

const CHAVE_CARRINHO = 'shima_carrinho'

const LISTA_CARRINHO = document.querySelector('#lista_carrinho')
const CARRINHO_VAZIO = document.querySelector('#carrinho_vazio')
const RESUMO_CARRINHO = document.querySelector('#resumo_carrinho')
const RESUMO_QTD = document.querySelector('#resumo_qtd')
const RESUMO_TOTAL = document.querySelector('#resumo_total')
const BTN_LIMPAR_CARRINHO = document.querySelector('#btn_limpar_carrinho')
const BTN_IR_PAGAMENTO = document.querySelector('#btn_ir_pagamento')

let verificandoPagamento = false
let confirmandoLimpeza = false
let timerConfirmacaoLimpeza = null

function resetarConfirmacaoLimpeza() {
    confirmandoLimpeza = false
    if (timerConfirmacaoLimpeza !== null) {
        clearTimeout(timerConfirmacaoLimpeza)
        timerConfirmacaoLimpeza = null
    }
    if (BTN_LIMPAR_CARRINHO) {
        BTN_LIMPAR_CARRINHO.textContent = 'Limpar carrinho'
        BTN_LIMPAR_CARRINHO.classList.remove('is-confirming')
    }
}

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

let carrinho = carregarCarrinho()

function formatarMoeda(valor) {
    const numero = Number(valor)
    const seguro = Number.isFinite(numero) ? numero : 0
    return seguro.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
    })
}

function criarLinhaDetalhe(rotulo, conteudo) {
    const span = document.createElement('span')
    const titulo = document.createElement('strong')
    titulo.textContent = rotulo
    span.appendChild(titulo)
    span.appendChild(document.createTextNode(` ${conteudo}`))
    return span
}

function salvarERenderizar() {
    resetarConfirmacaoLimpeza()
    localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(carrinho))
    renderizarCarrinho()
}

function renderizarCarrinho() {
    if (!LISTA_CARRINHO) return
    LISTA_CARRINHO.replaceChildren()

    if (carrinho.length === 0) {
        if (CARRINHO_VAZIO) CARRINHO_VAZIO.hidden = false
        if (RESUMO_CARRINHO) RESUMO_CARRINHO.hidden = true
        return
    }

    if (CARRINHO_VAZIO) CARRINHO_VAZIO.hidden = true
    if (RESUMO_CARRINHO) RESUMO_CARRINHO.hidden = false

    let totalItens = 0
    let valorTotal = 0

    carrinho.forEach((item, index) => {
        const qtd = Number(item.quantidade || 1)
        let precoUnit = 0
        if (typeof item.precoUnitario === 'number' || typeof item.precoUnitario === 'string') {
            precoUnit = Number(item.precoUnitario)
        } else if (typeof item.precoTotal === 'number' || typeof item.precoTotal === 'string') {
            precoUnit = Number(item.precoTotal)
        }
        if (!Number.isFinite(precoUnit)) precoUnit = 0

        const subtotal = precoUnit * qtd
        item.quantidade = qtd
        item.precoUnitario = precoUnit
        item.precoTotal = subtotal

        totalItens += qtd
        valorTotal += subtotal

        const card = document.createElement('article')
        card.className = 'carrinho__item'

        const cabecalho = document.createElement('div')
        cabecalho.className = 'carrinho__item__cabecalho'

        const titulo = document.createElement('h3')
        titulo.textContent = String(item.nome || '')

        const precoEl = document.createElement('span')
        precoEl.className = 'carrinho__item__preco'
        precoEl.textContent = formatarMoeda(subtotal)

        cabecalho.appendChild(titulo)
        cabecalho.appendChild(precoEl)
        card.appendChild(cabecalho)

        const temPecas = Array.isArray(item.pecasCombo) && item.pecasCombo.length > 0
        const temCustom = Array.isArray(item.customizationsResumo) && item.customizationsResumo.length > 0
        const temAdicionais = Array.isArray(item.adicionais) && item.adicionais.length > 0
        const temObs = typeof item.observacao === 'string' && item.observacao.trim().length > 0

        if (temPecas || temCustom || temAdicionais || temObs) {
            const detalhes = document.createElement('div')
            detalhes.className = 'carrinho__detalhes'

            if (temPecas) {
                detalhes.appendChild(criarLinhaDetalhe('Peças:', item.pecasCombo.join(', ')))
            }
            if (temCustom) {
                detalhes.appendChild(criarLinhaDetalhe('Personalização:', item.customizationsResumo.join(' | ')))
            }
            if (temAdicionais) {
                detalhes.appendChild(criarLinhaDetalhe('Adicionais:', item.adicionais.join(', ')))
            }
            if (temObs) {
                detalhes.appendChild(criarLinhaDetalhe('Observação:', item.observacao.trim()))
            }

            card.appendChild(detalhes)
        }

        const rodape = document.createElement('div')
        rodape.className = 'carrinho__item__rodape'

        const btnRemover = document.createElement('button')
        btnRemover.type = 'button'
        btnRemover.className = 'btn__remover'
        btnRemover.textContent = 'Remover'
        btnRemover.addEventListener('click', () => {
            carrinho.splice(index, 1)
            salvarERenderizar()
        })

        const contador = document.createElement('div')
        contador.className = 'contador'

        const btnMenos = document.createElement('button')
        btnMenos.type = 'button'
        btnMenos.className = 'btn-menos'
        btnMenos.textContent = '-'
        btnMenos.addEventListener('click', () => {
            if (item.quantidade > 1) {
                item.quantidade -= 1
            } else {
                carrinho.splice(index, 1)
            }
            salvarERenderizar()
        })

        const spanQtd = document.createElement('span')
        spanQtd.textContent = String(qtd)

        const btnMais = document.createElement('button')
        btnMais.type = 'button'
        btnMais.className = 'btn-mais'
        btnMais.textContent = '+'
        btnMais.addEventListener('click', () => {
            item.quantidade += 1
            salvarERenderizar()
        })

        contador.appendChild(btnMenos)
        contador.appendChild(spanQtd)
        contador.appendChild(btnMais)

        rodape.appendChild(btnRemover)
        rodape.appendChild(contador)
        card.appendChild(rodape)

        LISTA_CARRINHO.appendChild(card)
    })

    if (RESUMO_QTD) RESUMO_QTD.textContent = String(totalItens)
    if (RESUMO_TOTAL) RESUMO_TOTAL.textContent = formatarMoeda(valorTotal)
}

if (BTN_LIMPAR_CARRINHO) {
    BTN_LIMPAR_CARRINHO.addEventListener('click', () => {
        if (carrinho.length === 0) return
        if (!confirmandoLimpeza) {
            confirmandoLimpeza = true
            BTN_LIMPAR_CARRINHO.textContent = 'Confirmar limpeza?'
            BTN_LIMPAR_CARRINHO.classList.add('is-confirming')
            if (timerConfirmacaoLimpeza !== null) clearTimeout(timerConfirmacaoLimpeza)
            timerConfirmacaoLimpeza = setTimeout(() => {
                resetarConfirmacaoLimpeza()
            }, 5000)
            return
        }
        carrinho = []
        salvarERenderizar()
    })
}

function obterMesaQrAtiva() {
    try {
        if (typeof sessionStorage === 'undefined') return null
        const raw = sessionStorage.getItem('shima_mesa_qr')
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (parsed && Number(parsed.table_number) >= 1 && parsed.table_token) {
            return parsed
        }
        return null
    } catch (_err) {
        return null
    }
}

// Exige conta autenticada ao avançar para o pagamento (exceto modo QR de mesa), preservando o carrinho
if (BTN_IR_PAGAMENTO) {
    BTN_IR_PAGAMENTO.addEventListener('click', async (evento) => {
        const mesaQr = obterMesaQrAtiva()
        if (mesaQr) {
            evento.preventDefault()
            window.location.assign(`pagamento.html?mesa=${Number(mesaQr.table_number)}`)
            return
        }

        const token = buscarToken()
        const usuarioSalvo = buscarUsuarioSalvo()
        if ((token && !tokenExpirado(token)) || usuarioSalvo) {
            return
        }

        evento.preventDefault()
        if (verificandoPagamento) return
        verificandoPagamento = true

        try {
            const renovado = await renovarToken()
            if (renovado && renovado.ok && renovado.token) {
                window.location.assign('pagamento.html')
                return
            }
            window.location.assign(montarUrlLoginComRedirecionamento('pagamento.html'))
        } finally {
            verificandoPagamento = false
        }
    })
}

renderizarCarrinho()
})();
