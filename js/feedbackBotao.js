"use strict";

// Exibe o botão flutuante "Relatar erro" somente quando o backend está em modo dev
(function () {
    const { buscarConfigAmbiente } = window.SHIMA_API

    const ORIGENS_PERMITIDAS = [
        'index.html',
        'login.html',
        'cadastro.html',
        'cardapio.html',
        'carrinho.html',
        'pagamento.html',
    ]

    function obterPaginaAtualSegura() {
        if (!window.location || typeof window.location.pathname !== 'string') {
            return ''
        }
        const partes = window.location.pathname.split('/')
        const arquivo = (partes[partes.length - 1] || '').trim()
        if (ORIGENS_PERMITIDAS.includes(arquivo)) {
            return arquivo
        }
        return ''
    }

    function criarBotaoRelatarErro() {
        if (!document.body || document.querySelector('#btnRelatarErroDev')) {
            return
        }

        const origem = obterPaginaAtualSegura()
        let destino = 'relatar-erro.html'
        if (origem) {
            destino = `relatar-erro.html?origem=${encodeURIComponent(origem)}`
        }

        const link = document.createElement('a')
        link.id = 'btnRelatarErroDev'
        link.className = 'btn__relatar__erro'
        link.href = destino
        link.setAttribute('aria-label', 'Relatar feedback de erro')
        link.textContent = 'Relatar erro'

        document.body.appendChild(link)
    }

    async function inicializarBotaoRelatarErro() {
        const config = await buscarConfigAmbiente()
        if (!config || config.errorReportsEnabled !== true) {
            return
        }
        criarBotaoRelatarErro()
    }

    inicializarBotaoRelatarErro()
})();
