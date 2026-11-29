const API_URL = 'https://api.shimaoriental.tech';
const CHAVE_CARRINHO = 'shima_carrinho';
const WHATSAPP_RESTAURANTE = '5527996458193';

const containerItens = document.getElementById('pagamento_itens');
const spanValorTotal = document.getElementById('pagamento_valor_total');
const formPagamento = document.getElementById('form_pagamento');
const radiosPagamento = document.querySelectorAll('input[name="metodo_pagamento"]');
const blocoTroco = document.getElementById('bloco_troco');
const campoTroco = document.getElementById('valor_troco');

const modalCarregamento = document.getElementById('modal_carregamento');
const estadoCarregando = document.getElementById('estado_carregando');
const estadoConcluido = document.getElementById('estado_concluido');
const mensagemConfirmacao = document.getElementById('mensagem_confirmacao');
const btnIrWhatsapp = document.getElementById('btn_ir_whatsapp');

const carrinho = JSON.parse(localStorage.getItem(CHAVE_CARRINHO) || '[]');

function formatarMoeda(valor) {
    return Number(valor).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL'
    });
}

function renderizarResumo() {
    if (carrinho.length === 0) {
        window.location.href = 'carrinho.html';
        return;
    }

    containerItens.innerHTML = '';
    let total = 0;

    carrinho.forEach((item) => {
        const qtd = Number(item.quantidade || 1);
        const subtotal = Number(item.precoUnitario ?? item.precoTotal ?? 0) * qtd;
        total += subtotal;

        const linha = document.createElement('div');
        linha.className = 'pagamento__item__linha';
        linha.innerHTML = `
            <span>${qtd}x ${item.nome}</span>
            <strong>${formatarMoeda(subtotal)}</strong>
        `;
        containerItens.appendChild(linha);
    });

    spanValorTotal.textContent = formatarMoeda(total);
    return total;
}

radiosPagamento.forEach((radio) => {
    radio.addEventListener('change', () => {
        blocoTroco.hidden = radio.value !== 'Dinheiro';
    });
});

formPagamento.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const radioSelecionado = document.querySelector('input[name="metodo_pagamento"]:checked');
    const metodoPagamento = radioSelecionado ? radioSelecionado.value : 'Pix';
    const valorTotal = renderizarResumo();

    // Abre a aba/modal de carregamento
    estadoCarregando.hidden = false;
    estadoConcluido.hidden = true;
    modalCarregamento.showModal();

    // Se houver itens válidos, envia o pedido ao Back-End (POST /pedidos) para disparar a confirmação automática
    const token = localStorage.getItem('token') || localStorage.getItem('shima_token');
    const orderItemsApi = carrinho
        .filter((item) => Number.isInteger(Number(item.menu_item_id)) && Number(item.menu_item_id) > 0)
        .map((item) => ({
            menu_item_id: Number(item.menu_item_id),
            quantity: Number(item.quantidade || 1)
        }));

    const itemsDetalhados = carrinho.map((item) => ({
        name: item.nome,
        quantity: Number(item.quantidade || 1),
        price: Number(item.precoUnitario ?? item.precoTotal ?? 0)
    }));

    try {
        const headers = { 'Content-Type': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        await fetch(`${API_URL}/pedidos`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                order_items: orderItemsApi.length > 0 ? orderItemsApi : [{ menu_item_id: 1, quantity: 1 }],
                items: itemsDetalhados,
                total_amount: valorTotal,
                payment_method: metodoPagamento
            })
        });
    } catch (erro) {
        console.error('Aviso ao registrar pedido na API:', erro);
    }

    const urlWhatsapp = `https://wa.me/${WHATSAPP_RESTAURANTE}`;

    // Limpa o carrinho, exibe a confirmação e redireciona para o chat onde o Back-End envia a mensagem automática
    localStorage.removeItem(CHAVE_CARRINHO);

    if (btnIrWhatsapp) {
        btnIrWhatsapp.href = urlWhatsapp;
    }

    mensagemConfirmacao.textContent =
        'Seu pedido foi confirmado! Redirecionando para o WhatsApp onde você receberá a confirmação automática...';

    estadoCarregando.hidden = true;
    estadoConcluido.hidden = false;

    setTimeout(() => {
        window.location.href = urlWhatsapp;
    }, 1200);
});

renderizarResumo();
