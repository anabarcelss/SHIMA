const CHAVE_CARRINHO = 'shima_carrinho';

const listaCarrinho = document.getElementById('lista_carrinho');
const carrinhoVazio = document.getElementById('carrinho_vazio');
const resumoCarrinho = document.getElementById('resumo_carrinho');
const resumoQtd = document.getElementById('resumo_qtd');
const resumoTotal = document.getElementById('resumo_total');
const btnLimparCarrinho = document.getElementById('btn_limpar_carrinho');

let carrinho = JSON.parse(localStorage.getItem(CHAVE_CARRINHO) || '[]');

function formatarMoeda(valor) {
    return Number(valor).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL'
    });
}

function salvarERenderizar() {
    localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(carrinho));
    renderizarCarrinho();
}

function renderizarCarrinho() {
    listaCarrinho.innerHTML = '';

    if (carrinho.length === 0) {
        carrinhoVazio.hidden = false;
        resumoCarrinho.hidden = true;
        return;
    }

    carrinhoVazio.hidden = true;
    resumoCarrinho.hidden = false;

    let totalItens = 0;
    let valorTotal = 0;

    carrinho.forEach((item, index) => {
        const qtd = Number(item.quantidade || 1);
        const precoUnit = Number(item.precoUnitario ?? item.precoTotal ?? 0);
        const subtotal = precoUnit * qtd;
        item.quantidade = qtd;
        item.precoUnitario = precoUnit;
        item.precoTotal = subtotal;

        totalItens += qtd;
        valorTotal += subtotal;

        const pecasHtml = Array.isArray(item.pecasCombo) && item.pecasCombo.length > 0
            ? `<span><strong>Peças:</strong> ${item.pecasCombo.join(', ')}</span>`
            : '';

        const adicionaisHtml = Array.isArray(item.adicionais) && item.adicionais.length > 0
            ? `<span><strong>Adicionais:</strong> ${item.adicionais.join(', ')}</span>`
            : '';

        const obsHtml = item.observacao
            ? `<span><strong>Observação:</strong> ${item.observacao}</span>`
            : '';

        const card = document.createElement('article');
        card.className = 'carrinho__item';
        card.innerHTML = `
            <div class="carrinho__item__cabecalho">
                <h3>${item.nome}</h3>
                <span class="carrinho__item__preco">${formatarMoeda(subtotal)}</span>
            </div>
            ${(pecasHtml || adicionaisHtml || obsHtml) ? `<div class="carrinho__detalhes">${pecasHtml}${adicionaisHtml}${obsHtml}</div>` : ''}
            <div class="carrinho__item__rodape">
                <button type="button" class="btn__remover">Remover</button>
                <div class="contador">
                    <button type="button" class="btn-menos">-</button>
                    <span>${qtd}</span>
                    <button type="button" class="btn-mais">+</button>
                </div>
            </div>
        `;

        card.querySelector('.btn__remover').addEventListener('click', () => {
            carrinho.splice(index, 1);
            salvarERenderizar();
        });

        card.querySelector('.btn-menos').addEventListener('click', () => {
            if (item.quantidade > 1) {
                item.quantidade--;
            } else {
                carrinho.splice(index, 1);
            }
            salvarERenderizar();
        });

        card.querySelector('.btn-mais').addEventListener('click', () => {
            item.quantidade++;
            salvarERenderizar();
        });

        listaCarrinho.appendChild(card);
    });

    resumoQtd.textContent = totalItens;
    resumoTotal.textContent = formatarMoeda(valorTotal);
}

btnLimparCarrinho.addEventListener('click', () => {
    carrinho = [];
    salvarERenderizar();
});

renderizarCarrinho();
