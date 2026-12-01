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
const INPUT_NOME = document.querySelector('#perfilNome')
const INPUT_TELEFONE = document.querySelector('#perfilTelefone')
const INPUT_CPF = document.querySelector('#perfilCpf')
const INPUT_NOVA_SENHA = document.querySelector('#perfilNovaSenha')
const INPUT_SENHA_ATUAL = document.querySelector('#perfilSenhaAtual')
const BTN_SALVAR_PERFIL = document.querySelector('#btnSalvarPerfil')

const LISTA_FAVORITOS = document.querySelector('#listaFavoritosPerfil')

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
const BTN_LIMPAR_ENDERECO = document.querySelector('#btnLimparEnderecoPerfil')
const LISTA_ENDERECOS = document.querySelector('#listaEnderecosPerfil')

const SECAO_PEDIDOS = document.querySelector('#pedidos')
const LISTA_PEDIDOS = document.querySelector('#listaPedidosPerfil')

let usuarioAtualId = null
let cpfOriginal = ''
let telefoneOriginal = ''
let semNumeroAtivo = false
let sequenciaBuscaCep = 0
let salvandoPerfil = false
let salvandoEndereco = false

function mostrarMensagemPerfil(texto, tipo) {
    if (!MENSAGEM_PERFIL) return
    MENSAGEM_PERFIL.textContent = texto || ''
    MENSAGEM_PERFIL.classList.remove('erro', 'sucesso')
    if (tipo) {
        MENSAGEM_PERFIL.classList.add(tipo)
    }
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

function renderizarDadosUsuario(usuario) {
    if (!usuario) return
    const nome = String(usuario.name || '')
    cpfOriginal = limparDigitos(usuario.cpf || '')
    telefoneOriginal = normalizarTelefone(usuario.phone || '')

    if (PERFIL_SAUDACAO && nome) {
        PERFIL_SAUDACAO.textContent = `Olá, ${nome}. Confira seus dados, endereços, combos mais pedidos e histórico de pedidos.`
    }
    if (INPUT_NOME) INPUT_NOME.value = nome
    if (INPUT_TELEFONE) INPUT_TELEFONE.value = telefoneOriginal ? mascaraTelefone(telefoneOriginal) : ''
    if (INPUT_CPF) INPUT_CPF.value = cpfOriginal ? mascaraCpf(cpfOriginal) : ''
    if (INPUT_NOVA_SENHA) INPUT_NOVA_SENHA.value = ''
    if (INPUT_SENHA_ATUAL) INPUT_SENHA_ATUAL.value = ''
}

function renderizarFavoritos(favoritos) {
    if (!LISTA_FAVORITOS) return
    LISTA_FAVORITOS.replaceChildren()

    if (!Array.isArray(favoritos) || favoritos.length === 0) {
        LISTA_FAVORITOS.appendChild(
            criarTexto('p', 'Você ainda não possui combos pedidos. Faça seu primeiro pedido pelo cardápio!', 'perfil__vazio')
        )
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
        const indisponivel = Number.isFinite(estoque) && estoque <= 0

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
        card.appendChild(
            criarTexto(
                'p',
                `${end.rua || ''}, ${end.numero_casa || ''} - ${end.bairro || ''}, ${end.cidade || ''}/${end.estado || ''} — CEP ${mascaraCep(end.CEP || '')}`,
                'perfil__card__texto'
            )
        )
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
            preencherFormularioEndereco(end)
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

function montarTextoItensPedido(pedido) {
    if (Array.isArray(pedido.order_items) && pedido.order_items.length > 0) {
        return pedido.order_items
            .map((oi) => {
                const menu = oi.menuItem || {}
                const nome = menu.name || `Item #${oi.menu_item_id}`
                return `${oi.quantity || 1}x ${nome}`
            })
            .join(', ')
    }
    if (pedido.Menu_item && pedido.Menu_item.name) {
        return pedido.Menu_item.name
    }
    if (pedido.order_items_id) {
        return `Item #${pedido.order_items_id}`
    }
    return 'Itens do pedido'
}

function renderizarPedidos(pedidos) {
    if (!LISTA_PEDIDOS) return
    LISTA_PEDIDOS.replaceChildren()

    if (!Array.isArray(pedidos) || pedidos.length === 0) {
        LISTA_PEDIDOS.appendChild(criarTexto('p', 'Você ainda não realizou nenhum pedido.', 'perfil__vazio'))
        return
    }

    for (const pedido of pedidos) {
        const card = document.createElement('article')
        card.className = 'perfil__card'

        const topo = document.createElement('div')
        topo.className = 'perfil__card__topo'
        topo.appendChild(criarTexto('h4', `Pedido #${pedido.id}`, 'perfil__card__titulo'))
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

        card.appendChild(criarTexto('p', `Itens: ${montarTextoItensPedido(pedido)}`, 'perfil__card__texto'))

        if (pedido.address) {
            const end = pedido.address
            card.appendChild(
                criarTexto(
                    'p',
                    `Entrega: ${end.rua || ''}, ${end.numero_casa || ''} - ${end.bairro || ''}, ${end.cidade || ''}/${end.estado || ''}`,
                    'perfil__card__texto'
                )
            )
        }

        const taxa = Number(pedido.delivery_fee || 0)
        const resumoFinanceiro =
            taxa > 0
                ? `Pagamento: ${pedido.payment_method || 'Pix'} | Taxa: ${formatarMoeda(taxa)} | Total: ${formatarMoeda(pedido.total_amount)}`
                : `Pagamento: ${pedido.payment_method || 'Pix'} | Total: ${formatarMoeda(pedido.total_amount)}`
        card.appendChild(criarTexto('p', resumoFinanceiro, 'perfil__card__texto'))

        if (pedido.notes) {
            card.appendChild(criarTexto('p', `Observações: ${pedido.notes}`, 'perfil__card__texto'))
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
        mostrarMensagemPerfil(res.erro || 'CEP não encontrado. Preencha o endereço manualmente.', 'erro')
        return
    }

    if (INPUT_END_ESTADO) INPUT_END_ESTADO.value = String(res.dados.estado || '').toUpperCase()
    if (INPUT_END_RUA) INPUT_END_RUA.value = String(res.dados.rua || '')
    if (INPUT_END_BAIRRO) INPUT_END_BAIRRO.value = String(res.dados.bairro || '')
    if (INPUT_END_CIDADE) INPUT_END_CIDADE.value = String(res.dados.cidade || '')
    mostrarMensagemPerfil('', null)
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

if (BTN_LIMPAR_ENDERECO) {
    BTN_LIMPAR_ENDERECO.addEventListener('click', limparFormularioEndereco)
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
                salvarSessao(null, { id: usuarioAtualId, name: novoNome })
            }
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
                    redirecionarParaLogin()
                    return
                }
                mostrarMensagemPerfil(res.erro || 'Não foi possível salvar o endereço.', 'erro')
                return
            }

            limparFormularioEndereco()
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
