"use strict";

// Página dedicada de relato de feedback de erro (ativa somente em modo dev)
(function () {
    const {
        buscarConfigAmbiente,
        requisicaoApi,
    } = window.SHIMA_API

    const ORIGENS_PERMITIDAS = [
        'index.html',
        'login.html',
        'cadastro.html',
        'cardapio.html',
        'carrinho.html',
        'pagamento.html',
    ]

    const BTN_VOLTAR_ORIGEM = document.querySelector('#btnVoltarOrigem')
    const AVISO_INDISPONIVEL = document.querySelector('#avisoAmbienteIndisponivel')
    const FORM_RELATO = document.querySelector('#formRelatarErro')
    const BLOCO_DISPOSITIVO_SALVO = document.querySelector('#blocoDispositivoSalvo')
    const RESUMO_DISPOSITIVO = document.querySelector('#resumoDispositivo')
    const BTN_EDITAR_DISPOSITIVO = document.querySelector('#btnEditarDispositivo')
    const BLOCO_CAMPOS_DISPOSITIVO = document.querySelector('#blocoCamposDispositivo')
    const DICA_DISPOSITIVO = document.querySelector('#dicaDispositivo')
    const ACOES_EDICAO_DISPOSITIVO = document.querySelector('#acoesEdicaoDispositivo')
    const BTN_SALVAR_DISPOSITIVO = document.querySelector('#btnSalvarDispositivo')
    const BTN_CANCELAR_EDICAO = document.querySelector('#btnCancelarEdicaoDispositivo')
    const BLOCO_CONTATO_ANONIMO = document.querySelector('#blocoContatoAnonimo')

    const INPUT_DEVICE_TYPE = document.querySelector('#deviceType')
    const SELECT_CONNECTION_TYPE = document.querySelector('#connectionType')
    const INPUT_CARRIER = document.querySelector('#carrierOrProvider')
    const INPUT_CONTACT = document.querySelector('#contactInfo')
    const SELECT_ERROR_TYPE = document.querySelector('#errorType')
    const TEXTAREA_COMMENT = document.querySelector('#errorComment')
    const MENSAGEM_RELATO = document.querySelector('#mensagemRelato')
    const BTN_ENVIAR = document.querySelector('#btnEnviarRelato')

    let clienteAutenticado = false
    let perfilDispositivoSalvo = null
    let editandoDispositivo = false
    let enviando = false
    let salvandoDispositivo = false
    let origemPagina = ''

    function mostrarMensagem(texto, tipo) {
        if (!MENSAGEM_RELATO) return
        MENSAGEM_RELATO.textContent = texto || ''
        MENSAGEM_RELATO.classList.remove('erro', 'sucesso')
        if (tipo) {
            MENSAGEM_RELATO.classList.add(tipo)
        }
    }

    function resolverOrigemSegura() {
        if (!window.location || typeof window.location.search !== 'string') {
            return ''
        }
        try {
            const params = new URLSearchParams(window.location.search)
            const origemBruta = (params.get('origem') || '').trim()
            if (ORIGENS_PERMITIDAS.includes(origemBruta)) {
                return origemBruta
            }
        } catch (_erro) {
            return ''
        }
        return ''
    }

    function preencherCamposDispositivo(perfil) {
        if (!perfil) return
        if (INPUT_DEVICE_TYPE) INPUT_DEVICE_TYPE.value = perfil.device_type || ''
        if (SELECT_CONNECTION_TYPE) SELECT_CONNECTION_TYPE.value = perfil.connection_type || ''
        if (INPUT_CARRIER) INPUT_CARRIER.value = perfil.carrier_or_provider || ''
    }

    function atualizarInterfaceDispositivo() {
        if (clienteAutenticado && perfilDispositivoSalvo && !editandoDispositivo) {
            if (BLOCO_DISPOSITIVO_SALVO) BLOCO_DISPOSITIVO_SALVO.hidden = false
            if (BLOCO_CAMPOS_DISPOSITIVO) BLOCO_CAMPOS_DISPOSITIVO.hidden = true
            if (ACOES_EDICAO_DISPOSITIVO) ACOES_EDICAO_DISPOSITIVO.hidden = true
            if (BLOCO_CONTATO_ANONIMO) BLOCO_CONTATO_ANONIMO.hidden = true
            if (RESUMO_DISPOSITIVO) {
                const resumo = `Aparelho: ${perfilDispositivoSalvo.device_type} | Conexão: ${perfilDispositivoSalvo.connection_type} | Operadora/Provedor: ${perfilDispositivoSalvo.carrier_or_provider}`
                RESUMO_DISPOSITIVO.textContent = resumo
            }
            return
        }

        if (BLOCO_DISPOSITIVO_SALVO) BLOCO_DISPOSITIVO_SALVO.hidden = true
        if (BLOCO_CAMPOS_DISPOSITIVO) BLOCO_CAMPOS_DISPOSITIVO.hidden = false

        if (clienteAutenticado) {
            if (BLOCO_CONTATO_ANONIMO) BLOCO_CONTATO_ANONIMO.hidden = true
            if (ACOES_EDICAO_DISPOSITIVO) {
                ACOES_EDICAO_DISPOSITIVO.hidden = !editandoDispositivo
            }
            if (DICA_DISPOSITIVO) {
                DICA_DISPOSITIVO.textContent = editandoDispositivo
                    ? 'Atualize os dados do seu aparelho/operadora abaixo e salve ou envie junto com o relato.'
                    : 'Preencha uma única vez: os dados do seu aparelho ficarão salvos na sua conta.'
            }
            return
        }

        if (BLOCO_CONTATO_ANONIMO) BLOCO_CONTATO_ANONIMO.hidden = false
        if (ACOES_EDICAO_DISPOSITIVO) ACOES_EDICAO_DISPOSITIVO.hidden = true
        if (DICA_DISPOSITIVO) {
            DICA_DISPOSITIVO.textContent = 'Você está sem login (ideal para relatar erro no cadastro ou login). Se entrar na sua conta, estes dados ficam salvos automaticamente.'
        }
    }

    async function carregarPerfilDispositivoSeLogado() {
        const res = await requisicaoApi('/error-reports/my-device', {
            method: 'GET',
            comAuth: true,
        })

        if (res.ok && res.dados && typeof res.dados === 'object') {
            clienteAutenticado = true
            perfilDispositivoSalvo = res.dados.deviceProfile || null
            if (perfilDispositivoSalvo) {
                preencherCamposDispositivo(perfilDispositivoSalvo)
            }
        } else {
            clienteAutenticado = false
            perfilDispositivoSalvo = null
        }

        atualizarInterfaceDispositivo()
    }

    async function salvarApenasDispositivo() {
        if (salvandoDispositivo || !clienteAutenticado) return

        salvandoDispositivo = true
        if (BTN_SALVAR_DISPOSITIVO) BTN_SALVAR_DISPOSITIVO.disabled = true
        mostrarMensagem('', '')

        try {
            const payload = {
                device_type: INPUT_DEVICE_TYPE ? INPUT_DEVICE_TYPE.value.trim() : '',
                connection_type: SELECT_CONNECTION_TYPE ? SELECT_CONNECTION_TYPE.value.trim() : '',
                carrier_or_provider: INPUT_CARRIER ? INPUT_CARRIER.value.trim() : '',
            }

            const res = await requisicaoApi('/error-reports/my-device', {
                method: 'PUT',
                comAuth: true,
                body: payload,
            })

            if (!res.ok) {
                mostrarMensagem(res.erro || 'Não foi possível salvar os dados do aparelho.', 'erro')
                return
            }

            if (res.dados && res.dados.deviceProfile) {
                perfilDispositivoSalvo = res.dados.deviceProfile
                preencherCamposDispositivo(perfilDispositivoSalvo)
            }
            editandoDispositivo = false
            atualizarInterfaceDispositivo()
            mostrarMensagem('Dados do aparelho atualizados com sucesso.', 'sucesso')
        } finally {
            salvandoDispositivo = false
            if (BTN_SALVAR_DISPOSITIVO) BTN_SALVAR_DISPOSITIVO.disabled = false
        }
    }

    async function enviarRelato(evento) {
        evento.preventDefault()
        if (enviando) return

        enviando = true
        if (BTN_ENVIAR) BTN_ENVIAR.disabled = true
        mostrarMensagem('', '')

        try {
            const payload = {
                error_type: SELECT_ERROR_TYPE ? SELECT_ERROR_TYPE.value.trim() : '',
                comment: TEXTAREA_COMMENT ? TEXTAREA_COMMENT.value.trim() : '',
            }

            const deveEnviarDispositivo = !clienteAutenticado || !perfilDispositivoSalvo || editandoDispositivo
            if (deveEnviarDispositivo) {
                payload.device_type = INPUT_DEVICE_TYPE ? INPUT_DEVICE_TYPE.value.trim() : ''
                payload.connection_type = SELECT_CONNECTION_TYPE ? SELECT_CONNECTION_TYPE.value.trim() : ''
                payload.carrier_or_provider = INPUT_CARRIER ? INPUT_CARRIER.value.trim() : ''
            }

            if (!clienteAutenticado && INPUT_CONTACT && INPUT_CONTACT.value.trim()) {
                payload.contact_info = INPUT_CONTACT.value.trim()
            }

            if (origemPagina) {
                payload.page_origin = origemPagina
            }

            const res = await requisicaoApi('/error-reports/', {
                method: 'POST',
                comAuth: clienteAutenticado,
                body: payload,
            })

            if (!res.ok) {
                mostrarMensagem(res.erro || 'Não foi possível enviar seu relato de erro.', 'erro')
                return
            }

            let idRelato = ''
            if (res.dados && res.dados.report && res.dados.report.id) {
                idRelato = ` #${res.dados.report.id}`
            }

            if (clienteAutenticado && res.dados && res.dados.deviceProfile) {
                perfilDispositivoSalvo = res.dados.deviceProfile
                preencherCamposDispositivo(perfilDispositivoSalvo)
                editandoDispositivo = false
                atualizarInterfaceDispositivo()
            }

            if (SELECT_ERROR_TYPE) SELECT_ERROR_TYPE.value = ''
            if (TEXTAREA_COMMENT) TEXTAREA_COMMENT.value = ''

            mostrarMensagem(
                `Relato${idRelato} enviado com sucesso! Obrigado pelo feedback.`,
                'sucesso'
            )
        } finally {
            enviando = false
            if (BTN_ENVIAR) BTN_ENVIAR.disabled = false
        }
    }

    if (BTN_EDITAR_DISPOSITIVO) {
        BTN_EDITAR_DISPOSITIVO.addEventListener('click', () => {
            editandoDispositivo = true
            preencherCamposDispositivo(perfilDispositivoSalvo)
            atualizarInterfaceDispositivo()
            mostrarMensagem('', '')
        })
    }

    if (BTN_CANCELAR_EDICAO) {
        BTN_CANCELAR_EDICAO.addEventListener('click', () => {
            editandoDispositivo = false
            preencherCamposDispositivo(perfilDispositivoSalvo)
            atualizarInterfaceDispositivo()
            mostrarMensagem('', '')
        })
    }

    if (BTN_SALVAR_DISPOSITIVO) {
        BTN_SALVAR_DISPOSITIVO.addEventListener('click', salvarApenasDispositivo)
    }

    if (FORM_RELATO) {
        FORM_RELATO.addEventListener('submit', enviarRelato)
    }

    async function inicializarPagina() {
        origemPagina = resolverOrigemSegura()
        if (BTN_VOLTAR_ORIGEM && origemPagina) {
            BTN_VOLTAR_ORIGEM.href = origemPagina
        }

        const config = await buscarConfigAmbiente()
        if (!config || config.errorReportsEnabled !== true) {
            if (FORM_RELATO) FORM_RELATO.hidden = true
            if (AVISO_INDISPONIVEL) AVISO_INDISPONIVEL.hidden = false
            return
        }

        if (AVISO_INDISPONIVEL) AVISO_INDISPONIVEL.hidden = true
        if (FORM_RELATO) FORM_RELATO.hidden = false
        await carregarPerfilDispositivoSeLogado()
    }

    inicializarPagina()
})();
