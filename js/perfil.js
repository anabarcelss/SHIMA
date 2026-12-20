"use strict";

(function () {
const {
    CHAVE_USUARIO,
    ehIdPositivo,
    limparDigitos,
    normalizarTelefone,
    mascaraTelefone,
    mascaraCpf,
    mascaraCep,
    buscarToken,
    buscarUsuarioSalvo,
    salvarSessao,
    limparSessao,
    lerPayloadToken,
    tokenExpirado,
    renovarToken,
    requisicaoApi,
    montarUrlLoginComRedirecionamento,
} = window.SHIMA_API

const CHAVE_CARRINHO = 'shima_carrinho'

const PERFIL_CARREGANDO = document.querySelector('#perfilCarregando')
const PERFIL_CONTEUDO = document.querySelector('#perfilConteudo')
const PERFIL_SAUDACAO = document.querySelector('#perfilSaudacao')
const MENSAGEM_PERFIL = document.querySelector('#mensagemPerfil')

const FORM_PERFIL = document.querySelector('#formPerfil')
const BTN_EDITAR_PERFIL = document.querySelector('#btnEditarPerfil')
const PERFIL_RESUMO_DADOS = document.querySelector('#perfilResumoDados')
const PERFIL_TEXTO_NOME = document.querySelector('#perfilTextoNome')
const PERFIL_TEXTO_TELEFONE = document.querySelector('#perfilTextoTelefone')
const PERFIL_TEXTO_CPF = document.querySelector('#perfilTextoCpf')
const INPUT_NOME = document.querySelector('#perfilNome')
const INPUT_TELEFONE = document.querySelector('#perfilTelefone')
const INPUT_CPF = document.querySelector('#perfilCpf')
const INPUT_NOVA_SENHA = document.querySelector('#perfilNovaSenha')
const INPUT_SENHA_ATUAL = document.querySelector('#perfilSenhaAtual')
const BTN_SALVAR_PERFIL = document.querySelector('#btnSalvarPerfil')
const BTN_CANCELAR_EDICAO_PERFIL = document.querySelector('#btnCancelarEdicaoPerfil')

const LISTA_FAVORITOS = document.querySelector('#listaFavoritosPerfil')

const BTN_ABRIR_MODAL_ENDERECO = document.querySelector('#btnAbrirModalEndereco')
const MODAL_ENDERECO = document.querySelector('#modalEnderecoPerfil')
const TITULO_MODAL_ENDERECO = document.querySelector('#tituloModalEndereco')
const BTN_FECHAR_MODAL_ENDERECO = document.querySelector('#btnFecharModalEndereco')
const MENSAGEM_MODAL_ENDERECO = document.querySelector('#mensagemModalEndereco')
const FORM_ENDERECO = document.querySelector('#formEnderecoPerfil')
const INPUT_END_ID = document.querySelector('#perfilEndId')
const INPUT_END_NOME = document.querySelector('#perfilEndNome')
const INPUT_END_CEP = document.querySelector('#perfilEndCep')
const INPUT_END_ESTADO = document.querySelector('#perfilEndEstado')
const INPUT_END_RUA = document.querySelector('#perfilEndRua')
const INPUT_END_NUMERO = document.querySelector('#perfilEndNumero')
const BTN_SEM_NUMERO = document.querySelector('#btnPerfilSemNumero')
const INPUT_END_BAIRRO = document.querySelector('#perfilEndBairro')
const INPUT_END_CIDADE = document.querySelector('#perfilEndCidade')
const INPUT_END_REFERENCIA = document.querySelector('#perfilEndReferencia')
const BTN_SALVAR_ENDERECO = document.querySelector('#btnSalvarEnderecoPerfil')
const BTN_CANCELAR_MODAL_ENDERECO = document.querySelector('#btnCancelarModalEndereco')
const LISTA_ENDERECOS = document.querySelector('#listaEnderecosPerfil')

const SECAO_PEDIDOS = document.querySelector('#pedidos')
const LISTA_PEDIDOS = document.querySelector('#listaPedidosPerfil')

let usuarioAtualId = null
let nomeOriginal = ''
let cpfOriginal = ''
let telefoneOriginal = ''
let modoEdicaoPerfil = false
let semNumeroAtivo = false
let sequenciaBuscaCep = 0
let salvandoPerfil = false
let salvandoEndereco = false

function mostrarMensagemElemento(elemento, texto, tipo) {
    if (!elemento) return
    elemento.textContent = texto || ''
    elemento.classList.remove('erro', 'sucesso')
    if (tipo) {
        elemento.classList.add(tipo)
    }
}

function mostrarMensagemPerfil(texto, tipo) {
    mostrarMensagemElemento(MENSAGEM_PERFIL, texto, tipo)
}

function mostrarMensagemModalEndereco(texto, tipo) {
    mostrarMensagemElemento(MENSAGEM_MODAL_ENDERECO, texto, tipo)
}

function redirecionarParaLogin() {
    limparSessao()
    window.location.assign(montarUrlLoginComRedirecionamento('perfil.html'))
}

function extrairIdDoPayload(payload) {
    if (!payload || typeof payload !== 'object') return null
    let candidato = null
    if (payload.user && typeof payload.user === 'object') {
        candidato = payload.user.id
    } else {
        candidato = payload.id
    }
    return ehIdPositivo(candidato) ? Number(candidato) : null
}

function lerTexto(elemento) {
    if (!elemento || typeof elemento.value !== 'string') return ''
    return elemento.value.trim()
}

function formatarMoeda(valor) {
    const num = Number(valor)
    const seguro = Number.isFinite(num) ? num : 0
    return seguro.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatarDataPedido(valor) {
    if (!valor) return ''
    const data = new Date(valor)
    if (Number.isNaN(data.getTime())) return ''
    return data.toLocaleString('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
    })
}

function criarTexto(tag, texto, classe) {
    const el = document.createElement(tag)
    if (classe) el.className = classe
    el.textContent = texto
    return el
}

function classeBadgeStatus(status) {
    if (status === 'Pendente') return 'perfil__badge perfil__badge--pendente'
    if (status === 'Confirmado' || status === 'Em preparo') return 'perfil__badge perfil__badge--confirmado'
    if (status === 'Saiu para entrega' || status === 'Entregue') return 'perfil__badge perfil__badge--entrega'
    if (status === 'Cancelado') return 'perfil__badge perfil__badge--cancelado'
    return 'perfil__badge'
}

function carregarCarrinhoLocal() {
    try {
        const bruto = localStorage.getItem(CHAVE_CARRINHO) || '[]'
        const parsed = JSON.parse(bruto)
        return Array.isArray(parsed) ? parsed : []
    } catch (_erro) {
        return []
    }
}

function adicionarComboNovamenteNoCarrinho(combo) {
    const menuItemId = Number(combo.menu_item_id)
    if (!ehIdPositivo(menuItemId)) return

    const carrinho = carregarCarrinhoLocal()
    const preco = Number(combo.price || 0)
    const precoSeguro = Number.isFinite(preco) ? Number(preco.toFixed(2)) : 0

    const existente = carrinho.find(
        (item) =>
            item &&
            Number(item.menu_item_id) === menuItemId &&
            (!Array.isArray(item.adicionais) || item.adicionais.length === 0) &&
            !item.observacao
    )

    if (existente) {
        const novaQtd = Number(existente.quantidade || 1) + 1
        existente.quantidade = novaQtd
        existente.precoUnitario = precoSeguro
        existente.precoTotal = Number((precoSeguro * novaQtd).toFixed(2))
    } else {
        carrinho.push({
            id: Date.now() + Math.floor(Math.random() * 1000),
            menu_item_id: menuItemId,
            nome: String(combo.name || 'Combo'),
            quantidade: 1,
            precoUnitario: precoSeguro,
            precoTotal: precoSeguro,
            adicionais: [],
            adicionaisDetalhados: [],
            observacao: '',
        })
    }

    localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(carrinho))
    window.location.assign('carrinho.html')
}

function mascararCpfParcial(cpfDigitos) {
    if (typeof cpfDigitos !== 'string' || cpfDigitos.length !== 11) {
        return 'Não informado'
    }
    const mioloUm = cpfDigitos.slice(3, 6)
    const mioloDois = cpfDigitos.slice(6, 9)
    return `***.${mioloUm}.${mioloDois}-**`
}

function preencherInputsPerfilComOriginais() {
    if (INPUT_NOME) INPUT_NOME.value = nomeOriginal
    if (INPUT_TELEFONE) {
        INPUT_TELEFONE.value = telefoneOriginal ? mascaraTelefone(telefoneOriginal) : ''
    }
    if (INPUT_CPF) {
        INPUT_CPF.value = cpfOriginal ? mascaraCpf(cpfOriginal) : ''
    }
    if (INPUT_NOVA_SENHA) INPUT_NOVA_SENHA.value = ''
    if (INPUT_SENHA_ATUAL) INPUT_SENHA_ATUAL.value = ''
}

function alternarModoEdicaoPerfil(ativo) {
    modoEdicaoPerfil = Boolean(ativo)
    preencherInputsPerfilComOriginais()

    if (PERFIL_RESUMO_DADOS) PERFIL_RESUMO_DADOS.hidden = modoEdicaoPerfil
    if (FORM_PERFIL) FORM_PERFIL.hidden = !modoEdicaoPerfil
    if (BTN_EDITAR_PERFIL) BTN_EDITAR_PERFIL.hidden = modoEdicaoPerfil

    if (modoEdicaoPerfil && INPUT_NOME && typeof INPUT_NOME.focus === 'function') {
        INPUT_NOME.focus()
    }
}

function renderizarDadosUsuario(usuario) {
    if (!usuario) return
    nomeOriginal = String(usuario.name || '')
    cpfOriginal = limparDigitos(usuario.cpf || '')
    telefoneOriginal = normalizarTelefone(usuario.phone || '')

    if (PERFIL_SAUDACAO && nomeOriginal) {
        PERFIL_SAUDACAO.textContent = `Olá, ${nomeOriginal}. Confira seus dados, pedidos, combos mais pedidos e endereços.`
    }
    if (PERFIL_TEXTO_NOME) PERFIL_TEXTO_NOME.textContent = nomeOriginal || 'Não informado'
    if (PERFIL_TEXTO_TELEFONE) {
        PERFIL_TEXTO_TELEFONE.textContent = telefoneOriginal ? mascaraTelefone(telefoneOriginal) : 'Não informado'
    }
    if (PERFIL_TEXTO_CPF) {
        PERFIL_TEXTO_CPF.textContent = mascararCpfParcial(cpfOriginal)
    }

    if (!modoEdicaoPerfil) {
        preencherInputsPerfilComOriginais()
    }
}

function renderizarFavoritos(favoritos) {
    if (!LISTA_FAVORITOS) return
    LISTA_FAVORITOS.replaceChildren()

    if (!Array.isArray(favoritos) || favoritos.length === 0) {
        const boxVazio = document.createElement('div')
        boxVazio.className = 'perfil__vazio__box'
        boxVazio.appendChild(
            criarTexto('p', 'Você ainda não possui combos pedidos. Faça seu primeiro pedido pelo cardápio!', 'perfil__vazio')
        )
        const linkCardapio = document.createElement('a')
        linkCardapio.setAttribute('href', 'cardapio.html')
        linkCardapio.className = 'perfil__btn perfil__btn--destaque perfil__vazio__cta'
        linkCardapio.textContent = 'Ver cardápio'
        boxVazio.appendChild(linkCardapio)
        LISTA_FAVORITOS.appendChild(boxVazio)
        return
    }

    for (const combo of favoritos) {
        const card = document.createElement('article')
        card.className = 'perfil__card'

        const topo = document.createElement('div')
        topo.className = 'perfil__card__topo'
        topo.appendChild(criarTexto('h4', String(combo.name || 'Combo'), 'perfil__card__titulo'))
        topo.appendChild(criarTexto('span', `${Number(combo.total_quantity || 1)}x pedido`, 'perfil__badge'))
        card.appendChild(topo)

        const estoque = combo.stock !== undefined && combo.stock !== null ? Number(combo.stock) : 1
        const indisponivel = (Number.isFinite(estoque) && estoque <= 0) || Boolean(combo.is_paused_by_unit)

        card.appendChild(
            criarTexto(
                'p',
                `Categoria: ${combo.category || 'Cardápio'} | Valor: ${formatarMoeda(combo.price)}`,
                'perfil__card__texto'
            )
        )

        const acoes = document.createElement('div')
        acoes.className = 'perfil__card__acoes'

        const btnPedir = document.createElement('button')
        btnPedir.type = 'button'
        btnPedir.className = 'perfil__btn perfil__btn--destaque'
        if (indisponivel) {
            btnPedir.disabled = true
            btnPedir.textContent = 'Indisponível'
        } else {
            btnPedir.textContent = 'Pedir novamente'
            btnPedir.addEventListener('click', () => {
                adicionarComboNovamenteNoCarrinho(combo)
            })
        }

        acoes.appendChild(btnPedir)
        card.appendChild(acoes)
        LISTA_FAVORITOS.appendChild(card)
    }
}

function limparFormularioEndereco() {
    if (FORM_ENDERECO && typeof FORM_ENDERECO.reset === 'function') {
        FORM_ENDERECO.reset()
    }
    if (INPUT_END_ID) INPUT_END_ID.value = ''
    semNumeroAtivo = false
    if (INPUT_END_NUMERO) {
        INPUT_END_NUMERO.readOnly = false
        INPUT_END_NUMERO.inputMode = 'numeric'
    }
    if (BTN_SEM_NUMERO) BTN_SEM_NUMERO.classList.remove('ativo')
}

function preencherFormularioEndereco(end) {
    if (INPUT_END_ID) INPUT_END_ID.value = String(end.id || '')
    if (INPUT_END_NOME) INPUT_END_NOME.value = end.name || ''
    if (INPUT_END_CEP) INPUT_END_CEP.value = end.CEP ? mascaraCep(end.CEP) : ''
    if (INPUT_END_ESTADO) INPUT_END_ESTADO.value = end.estado || ''
    if (INPUT_END_RUA) INPUT_END_RUA.value = end.rua || ''
    if (INPUT_END_NUMERO) {
        INPUT_END_NUMERO.value = end.numero_casa || ''
        semNumeroAtivo = String(end.numero_casa || '').toUpperCase() === 'S/N'
        INPUT_END_NUMERO.readOnly = semNumeroAtivo
    }
    if (BTN_SEM_NUMERO) BTN_SEM_NUMERO.classList.toggle('ativo', semNumeroAtivo)
    if (INPUT_END_BAIRRO) INPUT_END_BAIRRO.value = end.bairro || ''
    if (INPUT_END_CIDADE) INPUT_END_CIDADE.value = end.cidade || ''
    if (INPUT_END_REFERENCIA) INPUT_END_REFERENCIA.value = end.referencia || ''
}

function abrirModalEndereco(enderecoParaEdicao) {
    // Invalida busca de CEP pendente para não sobrescrever o endereço recém-aberto
    sequenciaBuscaCep += 1
    limparFormularioEndereco()
    mostrarMensagemModalEndereco('', null)

    if (enderecoParaEdicao) {
        preencherFormularioEndereco(enderecoParaEdicao)
        if (TITULO_MODAL_ENDERECO) {
            TITULO_MODAL_ENDERECO.textContent = 'Editar Endereço'
        }
    } else if (TITULO_MODAL_ENDERECO) {
        TITULO_MODAL_ENDERECO.textContent = 'Novo Endereço'
    }

    if (MODAL_ENDERECO) {
        if (typeof MODAL_ENDERECO.showModal === 'function') {
            MODAL_ENDERECO.showModal()
        } else {
            MODAL_ENDERECO.open = true
        }
    }
}

function fecharModalEndereco() {
    sequenciaBuscaCep += 1
    mostrarMensagemModalEndereco('', null)
    limparFormularioEndereco()

    if (MODAL_ENDERECO) {
        if (typeof MODAL_ENDERECO.close === 'function' && MODAL_ENDERECO.open) {
            MODAL_ENDERECO.close()
        } else {
            MODAL_ENDERECO.open = false
        }
    }
}

function renderizarEnderecos(enderecos) {
    if (!LISTA_ENDERECOS) return
    LISTA_ENDERECOS.replaceChildren()

    if (!Array.isArray(enderecos) || enderecos.length === 0) {
        LISTA_ENDERECOS.appendChild(criarTexto('p', 'Nenhum endereço cadastrado até o momento.', 'perfil__vazio'))
        return
    }

    for (const end of enderecos) {
        const card = document.createElement('article')
        card.className = 'perfil__card'

        const titulo = end.name ? `${end.name} (#${end.id})` : `Endereço #${end.id}`
        card.appendChild(criarTexto('h4', titulo, 'perfil__card__titulo'))
        const linhaEndereco = document.createElement('div')
        linhaEndereco.className = 'perfil__endereco__linha'
        linhaEndereco.appendChild(
            criarTexto(
                'p',
                `${end.rua || ''}, ${end.numero_casa || ''} - ${end.bairro || ''}, ${end.cidade || ''}/${end.estado || ''} — CEP ${mascaraCep(end.CEP || '')}`,
                'perfil__card__texto'
            )
        )
        const btnLapis = document.createElement('button')
        btnLapis.type = 'button'
        btnLapis.className = 'perfil__btn__lapis'
        btnLapis.textContent = '\u270E'
        btnLapis.setAttribute('title', 'Editar endereço')
        btnLapis.setAttribute('aria-label', 'Editar endereço')
        btnLapis.addEventListener('click', () => {
            abrirModalEndereco(end)
        })
        linhaEndereco.appendChild(btnLapis)
        card.appendChild(linhaEndereco)
        if (end.referencia) {
            card.appendChild(criarTexto('p', `Referência: ${end.referencia}`, 'perfil__card__texto'))
        }

        const acoes = document.createElement('div')
        acoes.className = 'perfil__card__acoes'

        const btnEditar = document.createElement('button')
        btnEditar.type = 'button'
        btnEditar.className = 'perfil__btn'
        btnEditar.textContent = 'Editar'
        btnEditar.addEventListener('click', () => {
            abrirModalEndereco(end)
        })

        const btnExcluir = document.createElement('button')
        btnExcluir.type = 'button'
        btnExcluir.className = 'perfil__btn perfil__btn--perigo'
        btnExcluir.textContent = 'Excluir'
        btnExcluir.addEventListener('click', async () => {
            mostrarMensagemPerfil('', null)
            const res = await requisicaoApi(`/addresses/${end.id}`, {
                method: 'DELETE',
                comAuth: true,
            })
            if (!res.ok) {
                if (res.status === 401) {
                    redirecionarParaLogin()
                    return
                }
                mostrarMensagemPerfil(res.erro || 'Não foi possível excluir o endereço.', 'erro')
                return
            }
            mostrarMensagemPerfil('Endereço excluído com sucesso.', 'sucesso')
            await carregarResumoPerfil()
        })

        acoes.appendChild(btnEditar)
        acoes.appendChild(btnExcluir)
        card.appendChild(acoes)
        LISTA_ENDERECOS.appendChild(card)
    }
}

function extrairCombosLegadosDeObservacoes(notesBruto) {
    if (typeof notesBruto !== 'string' || !notesBruto.trim()) {
        return { combosLegados: [], observacoesLimpas: '' }
    }

    const texto = notesBruto.trim()
    const separador = texto.includes('; ') ? '; ' : ' | '
    const segmentos = texto.split(separador).map((s) => s.trim()).filter(Boolean)
    const combosLegados = []
    const observacoesRestantes = []

    for (const seg of segmentos) {
        const matchCombo = seg.match(/^(?:(\d+x)\s+)?Combo Personalizado\s*\((.+)\)$/i)
        if (matchCombo && /Peças\s*:/i.test(matchCombo[2])) {
            const prefixoQtd = matchCombo[1] ? `${matchCombo[1]} ` : ''
            const partesInternas = matchCombo[2].split('|').map((p) => p.trim()).filter(Boolean)
            const outrasPartes = []

            for (const parte of partesInternas) {
                if (/^Peças\s*:/i.test(parte)) {
                    combosLegados.push(`${prefixoQtd}Combo Personalizado (${parte})`)
                } else {
                    outrasPartes.push(parte)
                }
            }

            if (outrasPartes.length > 0) {
                observacoesRestantes.push(`${prefixoQtd}Combo Personalizado (${outrasPartes.join(' | ')})`)
            }
            continue
        }

        observacoesRestantes.push(seg)
    }

    return {
        combosLegados,
        observacoesLimpas: observacoesRestantes.join(separador),
    }
}

function montarResumoItensEObservacoes(pedido) {
    const partesItens = []

    if (Array.isArray(pedido.order_items) && pedido.order_items.length > 0) {
        for (const oi of pedido.order_items) {
            const menu = oi.menuItem || {}
            const nome = menu.name || `Item #${oi.menu_item_id}`
            const saborYak = Array.isArray(oi.customizations)
                ? oi.customizations.find((c) => c && c.customization_type === 'yakisoba_flavor' && (c.selected_option_name || c.option_name || c.value))
                : null
            const saborTexto = saborYak ? ` (Sabor: ${String(saborYak.selected_option_name || saborYak.option_name || saborYak.value).trim()})` : ''
            const obsTexto = oi.notes ? ` (${oi.notes})` : ''
            partesItens.push(`${oi.quantity || 1}x ${nome}${saborTexto}${obsTexto}`)
        }
    } else if (pedido.Menu_item && pedido.Menu_item.name) {
        partesItens.push(pedido.Menu_item.name)
    } else if (pedido.order_items_id) {
        partesItens.push(`Item #${pedido.order_items_id}`)
    }

    const { combosLegados, observacoesLimpas } = extrairCombosLegadosDeObservacoes(pedido.notes)

    if (Array.isArray(pedido.unit_items) && pedido.unit_items.length > 0) {
        const listaPecas = pedido.unit_items
            .map((ui) => `${ui.quantity || 1}x ${ui.name || `Peça #${ui.unit_id}`}`)
            .join(', ')
        partesItens.push(`Combo Personalizado (${listaPecas})`)
    } else if (combosLegados.length > 0) {
        for (const comboTexto of combosLegados) {
            partesItens.push(comboTexto)
        }
    }

    return {
        textoItens: partesItens.length > 0 ? partesItens.join(', ') : 'Itens do pedido',
        observacoesLimpas,
    }
}

function resolverTipoPedidoPerfil(pedido) {
    const raw = pedido && typeof pedido.order_type === 'string' ? pedido.order_type.trim().toLowerCase() : ''
    if (raw === 'delivery' || raw === 'pickup' || raw === 'dine_in') {
        return raw
    }
    if (pedido && (pedido.address_id || pedido.deliveryAddressRecord || pedido.address || pedido.delivery_address)) {
        return 'delivery'
    }
    return 'pickup'
}

function renderizarPedidos(pedidos) {
    if (!LISTA_PEDIDOS) return
    LISTA_PEDIDOS.replaceChildren()

    if (!Array.isArray(pedidos) || pedidos.length === 0) {
        const boxVazio = document.createElement('div')
        boxVazio.className = 'perfil__vazio__box'
        boxVazio.appendChild(criarTexto('p', 'Você ainda não realizou nenhum pedido.', 'perfil__vazio'))
        const linkCardapio = document.createElement('a')
        linkCardapio.setAttribute('href', 'cardapio.html')
        linkCardapio.className = 'perfil__btn perfil__btn--destaque perfil__vazio__cta'
        linkCardapio.textContent = 'Ver cardápio'
        boxVazio.appendChild(linkCardapio)
        LISTA_PEDIDOS.appendChild(boxVazio)
        return
    }

    for (const pedido of pedidos) {
        const tipoPedido = resolverTipoPedidoPerfil(pedido)
        const card = document.createElement('article')
        card.className = 'perfil__card'

        const topo = document.createElement('div')
        topo.className = 'perfil__card__topo'
        topo.appendChild(criarTexto('h4', `Pedido #${pedido.id}`, 'perfil__card__titulo'))
        if (tipoPedido === 'delivery') {
            topo.appendChild(criarTexto('span', 'Entrega', 'perfil__badge perfil__badge--entrega'))
        } else if (tipoPedido === 'dine_in') {
            const labelLocal = pedido.table_number ? `Consumo local (Mesa ${pedido.table_number})` : 'Consumo local'
            topo.appendChild(criarTexto('span', labelLocal, 'perfil__badge perfil__badge--confirmado'))
        } else {
            topo.appendChild(criarTexto('span', 'Retirada no balcão', 'perfil__badge'))
        }
        topo.appendChild(criarTexto('span', String(pedido.status || 'Pendente'), classeBadgeStatus(pedido.status)))
        card.appendChild(topo)

        if (pedido.is_preorder) {
            const textoEnc = pedido.preorder_note
                ? `Encomenda: ${pedido.preorder_note}`
                : 'Encomenda antecipada'
            card.appendChild(criarTexto('span', textoEnc, 'perfil__badge perfil__badge--encomenda'))
        }

        const dataTexto = formatarDataPedido(pedido.order_date || pedido.createdAt)
        if (dataTexto) {
            card.appendChild(criarTexto('p', `Data: ${dataTexto}`, 'perfil__card__texto'))
        }

        const resumoItensObs = montarResumoItensEObservacoes(pedido)
        card.appendChild(criarTexto('p', `Itens: ${resumoItensObs.textoItens}`, 'perfil__card__texto'))

        if (tipoPedido === 'delivery') {
            const end = pedido.deliveryAddressRecord || pedido.address
            if (end && typeof end === 'object') {
                card.appendChild(
                    criarTexto(
                        'p',
                        `Entrega: ${end.rua || ''}, ${end.numero_casa || ''} - ${end.bairro || ''}, ${end.cidade || ''}/${end.estado || ''}`,
                        'perfil__card__texto'
                    )
                )
            } else if (pedido.delivery_address) {
                card.appendChild(
                    criarTexto('p', `Entrega: ${pedido.delivery_address}`, 'perfil__card__texto')
                )
            }
        } else if (tipoPedido === 'dine_in') {
            card.appendChild(
                criarTexto(
                    'p',
                    pedido.table_number ? `Modalidade: Consumo local — Mesa ${pedido.table_number}` : 'Modalidade: Consumo local',
                    'perfil__card__texto'
                )
            )
        } else {
            card.appendChild(criarTexto('p', 'Modalidade: Retirada no balcão', 'perfil__card__texto'))
        }

        const taxa = Number(pedido.delivery_fee || 0)
        const taxaParte = pedido.delivery_fee_to_be_arranged
            ? ' | Taxa: A combinar'
            : (taxa > 0 ? ` | Taxa: ${formatarMoeda(taxa)}` : '')
        const resumoFinanceiro = `Pagamento: ${pedido.payment_method || 'Pix'}${taxaParte} | Total: ${formatarMoeda(pedido.total_amount)}`
        card.appendChild(criarTexto('p', resumoFinanceiro, 'perfil__card__texto'))

        if (resumoItensObs.observacoesLimpas) {
            card.appendChild(criarTexto('p', `Observações: ${resumoItensObs.observacoesLimpas}`, 'perfil__card__texto'))
        }

        if (pedido.status !== 'Cancelado') {
            const acoes = document.createElement('div')
            acoes.className = 'perfil__card__acoes'

            const btnWhatsapp = document.createElement('button')
            btnWhatsapp.type = 'button'
            btnWhatsapp.className = 'perfil__btn'
            btnWhatsapp.textContent = 'Acompanhar no WhatsApp'
            btnWhatsapp.addEventListener('click', async () => {
                btnWhatsapp.disabled = true
                mostrarMensagemPerfil('', null)
                const resBot = await requisicaoApi(`/pedidos/${pedido.id}/acompanhar-whatsapp`, {
                    method: 'POST',
                    comAuth: true,
                })
                if (!resBot.ok) {
                    btnWhatsapp.disabled = false
                    mostrarMensagemPerfil(
                        resBot.erro || 'Não foi possível enviar o resumo no WhatsApp no momento.',
                        'erro'
                    )
                    return
                }
                mostrarMensagemPerfil(`Resumo do pedido #${pedido.id} enviado no seu WhatsApp!`, 'sucesso')
            })

            acoes.appendChild(btnWhatsapp)
            card.appendChild(acoes)
        }

        LISTA_PEDIDOS.appendChild(card)
    }
}

async function carregarResumoPerfil() {
    if (!ehIdPositivo(usuarioAtualId)) {
        redirecionarParaLogin()
        return false
    }

    const res = await requisicaoApi(`/users/${usuarioAtualId}/profile-summary`, {
        method: 'GET',
        comAuth: true,
    })

    if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
            redirecionarParaLogin()
            return false
        }
        mostrarMensagemPerfil(res.erro || 'Não foi possível carregar as informações do perfil.', 'erro')
        if (PERFIL_CARREGANDO) PERFIL_CARREGANDO.hidden = true
        if (PERFIL_CONTEUDO) PERFIL_CONTEUDO.hidden = false
        return false
    }

    const dados = res.dados || {}
    if (dados.user) {
        salvarSessao(buscarToken(), { id: usuarioAtualId, name: dados.user.name })
        renderizarDadosUsuario(dados.user)
    }
    renderizarFavoritos(dados.favorite_combos || [])
    renderizarEnderecos(dados.addresses || [])
    renderizarPedidos(dados.orders || [])

    if (PERFIL_CARREGANDO) PERFIL_CARREGANDO.hidden = true
    if (PERFIL_CONTEUDO) PERFIL_CONTEUDO.hidden = false
    return true
}

async function buscarCepPerfil(cepBruto) {
    const cepLimpo = limparDigitos(cepBruto)
    if (cepLimpo.length !== 8) return

    const reqAtual = ++sequenciaBuscaCep
    const res = await requisicaoApi(`/cep/${cepLimpo}`, { method: 'GET' })
    if (reqAtual !== sequenciaBuscaCep) return
    if (INPUT_END_CEP && limparDigitos(INPUT_END_CEP.value) !== cepLimpo) return

    if (!res.ok || !res.dados) {
        mostrarMensagemModalEndereco(res.erro || 'CEP não encontrado. Preencha o endereço manualmente.', 'erro')
        return
    }

    if (INPUT_END_ESTADO) INPUT_END_ESTADO.value = String(res.dados.estado || '').toUpperCase()
    if (INPUT_END_RUA) INPUT_END_RUA.value = String(res.dados.rua || '')
    if (INPUT_END_BAIRRO) INPUT_END_BAIRRO.value = String(res.dados.bairro || '')
    if (INPUT_END_CIDADE) INPUT_END_CIDADE.value = String(res.dados.cidade || '')
    mostrarMensagemModalEndereco('', null)
}

if (BTN_EDITAR_PERFIL) {
    BTN_EDITAR_PERFIL.addEventListener('click', () => {
        mostrarMensagemPerfil('', null)
        alternarModoEdicaoPerfil(true)
    })
}

if (BTN_CANCELAR_EDICAO_PERFIL) {
    BTN_CANCELAR_EDICAO_PERFIL.addEventListener('click', () => {
        mostrarMensagemPerfil('', null)
        alternarModoEdicaoPerfil(false)
    })
}

if (BTN_ABRIR_MODAL_ENDERECO) {
    BTN_ABRIR_MODAL_ENDERECO.addEventListener('click', () => {
        mostrarMensagemPerfil('', null)
        abrirModalEndereco(null)
    })
}

if (BTN_FECHAR_MODAL_ENDERECO) {
    BTN_FECHAR_MODAL_ENDERECO.addEventListener('click', fecharModalEndereco)
}

if (BTN_CANCELAR_MODAL_ENDERECO) {
    BTN_CANCELAR_MODAL_ENDERECO.addEventListener('click', fecharModalEndereco)
}

if (MODAL_ENDERECO) {
    MODAL_ENDERECO.addEventListener('click', (evento) => {
        if (evento.target === MODAL_ENDERECO) {
            fecharModalEndereco()
        }
    })
    MODAL_ENDERECO.addEventListener('cancel', (evento) => {
        evento.preventDefault()
        fecharModalEndereco()
    })
}

if (INPUT_TELEFONE) {
    INPUT_TELEFONE.addEventListener('input', () => {
        INPUT_TELEFONE.value = mascaraTelefone(INPUT_TELEFONE.value)
    })
}

if (INPUT_CPF) {
    INPUT_CPF.addEventListener('input', () => {
        INPUT_CPF.value = mascaraCpf(INPUT_CPF.value)
    })
}

if (INPUT_END_CEP) {
    INPUT_END_CEP.addEventListener('input', async () => {
        INPUT_END_CEP.value = mascaraCep(INPUT_END_CEP.value)
        if (limparDigitos(INPUT_END_CEP.value).length === 8) {
            await buscarCepPerfil(INPUT_END_CEP.value)
        }
    })
    INPUT_END_CEP.addEventListener('blur', async () => {
        if (limparDigitos(INPUT_END_CEP.value).length === 8) {
            await buscarCepPerfil(INPUT_END_CEP.value)
        }
    })
}

if (BTN_SEM_NUMERO && INPUT_END_NUMERO) {
    BTN_SEM_NUMERO.addEventListener('click', () => {
        semNumeroAtivo = !semNumeroAtivo
        if (semNumeroAtivo) {
            INPUT_END_NUMERO.value = 'S/N'
            INPUT_END_NUMERO.readOnly = true
            INPUT_END_NUMERO.inputMode = 'text'
            BTN_SEM_NUMERO.classList.add('ativo')
        } else {
            INPUT_END_NUMERO.value = ''
            INPUT_END_NUMERO.readOnly = false
            INPUT_END_NUMERO.inputMode = 'numeric'
            BTN_SEM_NUMERO.classList.remove('ativo')
            if (typeof INPUT_END_NUMERO.focus === 'function') {
                INPUT_END_NUMERO.focus()
            }
        }
    })
}

if (FORM_PERFIL) {
    FORM_PERFIL.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        if (salvandoPerfil || !ehIdPositivo(usuarioAtualId)) return

        const novoNome = lerTexto(INPUT_NOME)
        const cpfDigitos = limparDigitos(INPUT_CPF ? INPUT_CPF.value : '')
        const telefoneDigitos = normalizarTelefone(INPUT_TELEFONE ? INPUT_TELEFONE.value : '')
        const novaSenha = INPUT_NOVA_SENHA ? INPUT_NOVA_SENHA.value : ''
        const senhaAtual = INPUT_SENHA_ATUAL ? INPUT_SENHA_ATUAL.value : ''

        const corpo = {}
        if (novoNome) corpo.name = novoNome
        if (cpfDigitos && cpfDigitos !== cpfOriginal) corpo.cpf = cpfDigitos
        if (telefoneDigitos && telefoneDigitos !== telefoneOriginal) corpo.phone = telefoneDigitos
        if (novaSenha) corpo.password = novaSenha
        if (senhaAtual) corpo.currentPassword = senhaAtual

        salvandoPerfil = true
        if (BTN_SALVAR_PERFIL) BTN_SALVAR_PERFIL.disabled = true
        mostrarMensagemPerfil('', null)

        try {
            const res = await requisicaoApi(`/users/${usuarioAtualId}`, {
                method: 'PUT',
                comAuth: true,
                body: corpo,
            })

            if (!res.ok) {
                if (res.status === 401 && !corpo.currentPassword) {
                    redirecionarParaLogin()
                    return
                }
                mostrarMensagemPerfil(res.erro || 'Não foi possível atualizar seus dados.', 'erro')
                return
            }

            if (novoNome) {
                nomeOriginal = novoNome
                salvarSessao(null, { id: usuarioAtualId, name: novoNome })
            }
            alternarModoEdicaoPerfil(false)
            mostrarMensagemPerfil('Dados do perfil atualizados com sucesso!', 'sucesso')
            await carregarResumoPerfil()
        } finally {
            salvandoPerfil = false
            if (BTN_SALVAR_PERFIL) BTN_SALVAR_PERFIL.disabled = false
        }
    })
}

if (FORM_ENDERECO) {
    FORM_ENDERECO.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        if (salvandoEndereco || !ehIdPositivo(usuarioAtualId)) return

        const idEdicao = lerTexto(INPUT_END_ID)
        const numeroValor = semNumeroAtivo ? 'S/N' : lerTexto(INPUT_END_NUMERO)
        const corpo = {}

        const apelido = lerTexto(INPUT_END_NOME)
        const cep = limparDigitos(INPUT_END_CEP ? INPUT_END_CEP.value : '')
        const estado = lerTexto(INPUT_END_ESTADO).toUpperCase()
        const rua = lerTexto(INPUT_END_RUA)
        const bairro = lerTexto(INPUT_END_BAIRRO)
        const cidade = lerTexto(INPUT_END_CIDADE)
        const referencia = lerTexto(INPUT_END_REFERENCIA)

        if (apelido) corpo.name = apelido
        if (cep) corpo.CEP = cep
        if (estado) corpo.estado = estado
        if (rua) corpo.rua = rua
        if (numeroValor) corpo.numero_casa = numeroValor
        if (bairro) corpo.bairro = bairro
        if (cidade) corpo.cidade = cidade
        if (referencia) corpo.referencia = referencia

        salvandoEndereco = true
        if (BTN_SALVAR_ENDERECO) BTN_SALVAR_ENDERECO.disabled = true
        mostrarMensagemModalEndereco('', null)
        mostrarMensagemPerfil('', null)

        try {
            const rota = idEdicao && ehIdPositivo(idEdicao) ? `/addresses/${Number(idEdicao)}` : '/addresses'
            const metodo = idEdicao && ehIdPositivo(idEdicao) ? 'PUT' : 'POST'
            const res = await requisicaoApi(rota, {
                method: metodo,
                comAuth: true,
                body: corpo,
            })

            if (!res.ok) {
                if (res.status === 401) {
                    fecharModalEndereco()
                    redirecionarParaLogin()
                    return
                }
                mostrarMensagemModalEndereco(res.erro || 'Não foi possível salvar o endereço.', 'erro')
                return
            }

            fecharModalEndereco()
            mostrarMensagemPerfil('Endereço salvo com sucesso!', 'sucesso')
            await carregarResumoPerfil()
        } finally {
            salvandoEndereco = false
            if (BTN_SALVAR_ENDERECO) BTN_SALVAR_ENDERECO.disabled = false
        }
    })
}

async function inicializarPerfil() {
    let token = buscarToken()
    let candidatoId = null

    if (token && !tokenExpirado(token)) {
        candidatoId = extrairIdDoPayload(lerPayloadToken(token))
    } else if (localStorage.getItem(CHAVE_USUARIO) !== null) {
        const salvo = buscarUsuarioSalvo()
        candidatoId = salvo ? salvo.id : null
    } else {
        const renovado = await renovarToken()
        if (renovado.ok && renovado.token) {
            token = renovado.token
            candidatoId = extrairIdDoPayload(lerPayloadToken(token))
        }
    }

    if (!ehIdPositivo(candidatoId)) {
        redirecionarParaLogin()
        return
    }

    usuarioAtualId = Number(candidatoId)
    const carregou = await carregarResumoPerfil()
    if (!carregou) return

    if (window.location && window.location.hash === '#pedidos' && SECAO_PEDIDOS) {
        if (typeof SECAO_PEDIDOS.scrollIntoView === 'function') {
            SECAO_PEDIDOS.scrollIntoView()
        }
    }
}

inicializarPerfil()
})();
