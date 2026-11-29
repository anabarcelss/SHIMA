const API_URL = 'https://api.shimaoriental.tech';
const CHAVE_CARRINHO = 'shima_carrinho';

// Carrega o carrinho salvo no navegador ou inicia vazio
const carrinho = JSON.parse(localStorage.getItem(CHAVE_CARRINHO) || '[]');
let itemEmSelecao = null;

const btnTopoCarrinho = document.getElementById('btn_topo_carrinho');
const barraCarrinho = document.getElementById('barra_carrinho');
const barraCarrinhoQtd = document.getElementById('barra_carrinho_qtd');
const barraCarrinhoTotal = document.getElementById('barra_carrinho_total');
const loadingCardapio = document.getElementById('loading_cardapio');

function salvarCarrinho() {
    localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(carrinho));
    atualizarBarraCarrinho();
}

function atualizarBarraCarrinho() {
    const totalItens = carrinho.reduce((acc, item) => acc + Number(item.quantidade || 1), 0);
    const valorTotal = carrinho.reduce((acc, item) => acc + Number(item.precoTotal || 0), 0);

    if (btnTopoCarrinho) {
        btnTopoCarrinho.textContent = `Carrinho (${totalItens})`;
    }

    if (barraCarrinho) {
        barraCarrinho.hidden = totalItens === 0;
        barraCarrinhoQtd.textContent = `${totalItens} ${totalItens === 1 ? 'item' : 'itens'} no carrinho`;
        barraCarrinhoTotal.innerHTML = `Ver carrinho &bull; ${formatarMoeda(valorTotal)} &rarr;`;
    }
}

function normalizarTexto(texto) {
    return String(texto || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

const mapaCategorias = {
    'combos simples': 'combos_individuais',
    'combo simples': 'combos_individuais',
    'combos individuais': 'combos_individuais',
    'combo individual': 'combos_individuais',
    'combos classic': 'combos_classic',
    'combo classic': 'combos_classic',
    'combos premium': 'combos_premium',
    'combo premium': 'combos_premium',
    'temaki': 'temaki',
    'temakis': 'temaki',
    'bolinha de salmao': 'bolinha_de_salmao',
    'bolinhas de salmao': 'bolinha_de_salmao',
    'yakisoba': 'yakisoba',
    'yakisobas': 'yakisoba',
    'bebidas': 'bebidas',
    'bebida': 'bebidas'
};

// Formata valores numéricos para Real (ex: 48 -> "R$ 48,00")
function formatarMoeda(valor) {
    return Number(valor).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL'
    });
}

// ==========================================
// 1. CONTROLE DO MODAL DE ADICIONAIS
// ==========================================
const modalAdicionais = document.getElementById('modal_adicionais');
const btnFecharModal = document.getElementById('fechar_modal');
const btnConfirmarAdicionais = document.getElementById('confirmar_adicionais');
const campoObservacao = document.getElementById('observacao_pedido');
const itensAdicionaisModal = modalAdicionais.querySelectorAll('.adicional__item');

// Conecta os botões de - e + de cada adicional do modal
itensAdicionaisModal.forEach((linha) => {
    const btnMenos = linha.querySelector('.btn-menos');
    const btnMais = linha.querySelector('.btn-mais');
    const spanQtd = linha.querySelector('.contador span');

    btnMais.addEventListener('click', () => {
        spanQtd.textContent = Number(spanQtd.textContent) + 1;
    });

    btnMenos.addEventListener('click', () => {
        const atual = Number(spanQtd.textContent);
        if (atual > 0) {
            spanQtd.textContent = atual - 1;
        }
    });
});

function abrirModalAdicionais(item) {
    itemEmSelecao = item;

    // Zera os contadores e limpa a observação antes de abrir
    itensAdicionaisModal.forEach((linha) => {
        linha.querySelector('.contador span').textContent = '0';
    });
    if (campoObservacao) {
        campoObservacao.value = '';
    }

    modalAdicionais.showModal();
}

btnFecharModal.addEventListener('click', () => {
    modalAdicionais.close();
});

btnConfirmarAdicionais.addEventListener('click', () => {
    if (!itemEmSelecao) return;

    let totalAdicionais = 0;
    const adicionaisEscolhidos = [];

    itensAdicionaisModal.forEach((linha) => {
        const qtd = Number(linha.querySelector('.contador span').textContent);
        if (qtd > 0) {
            const precoUnitario = Number(linha.dataset.preco);
            const nomeAdicional = linha.dataset.nome;
            totalAdicionais += precoUnitario * qtd;
            adicionaisEscolhidos.push(`${qtd}x ${nomeAdicional}`);
        }
    });

    const precoUnitarioFinal = itemEmSelecao.precoBase + totalAdicionais;
    const pedidoFinal = {
        id: Date.now(),
        menu_item_id: itemEmSelecao.id || null,
        nome: itemEmSelecao.nome,
        quantidade: 1,
        precoUnitario: precoUnitarioFinal,
        precoTotal: precoUnitarioFinal,
        adicionais: adicionaisEscolhidos,
        pecasCombo: itemEmSelecao.pecasCombo || [],
        observacao: campoObservacao ? campoObservacao.value.trim() : ''
    };

    carrinho.push(pedidoFinal);
    salvarCarrinho();

    if (typeof itemEmSelecao.aoConfirmar === 'function') {
        itemEmSelecao.aoConfirmar();
    }

    modalAdicionais.close();
});

// ==========================================
// 2. CARDÁPIO PRINCIPAL (GET /menu)
// ==========================================
const IMAGEM_PADRAO = '../img/image_combinado_tela_inicial.png';

function resolverUrlImagem(item) {
    const urlBruta = Array.isArray(item.images) && item.images.length > 0
        ? item.images[0].url
        : '';

    if (!urlBruta) {
        return IMAGEM_PADRAO;
    }

    return urlBruta.startsWith('/') ? `${API_URL}${urlBruta}` : urlBruta;
}

async function carregarCardapio() {
    try {
        const resposta = await fetch(`${API_URL}/menu`);
        if (!resposta.ok) {
            throw new Error(`Erro HTTP ${resposta.status} em /menu`);
        }

        const dados = await resposta.json();
        const itens = Array.isArray(dados) ? dados : (Array.isArray(dados?.data) ? dados.data : []);
        console.log('Itens recebidos:', itens);

        itens.forEach((item) => {
            const idSecao = mapaCategorias[normalizarTexto(item.category)];
            const secao = document.getElementById(idSecao);

            if (secao) {
                const fotoUrl = resolverUrlImagem(item);
                const exibirQuantidade = item.quantity > 1 && !normalizarTexto(item.name).includes('peca');
                const sufixoQuantidade = exibirQuantidade ? ` (${item.quantity} peças)` : '';

                const card = document.createElement('article');
                card.innerHTML = `
                    <img src="${fotoUrl}" alt="${item.name}">
                    <h3>${item.name}${sufixoQuantidade}</h3>
                    <p>${item.ingredients || item.description || ''}</p>
                    <div class="card__rodape">
                        <span>${formatarMoeda(item.price)}</span>
                        <button type="button">Adicionar</button>
                    </div>
                `;

                const img = card.querySelector('img');
                img.addEventListener('error', () => {
                    if (img.src !== new URL(IMAGEM_PADRAO, window.location.href).href) {
                        img.src = IMAGEM_PADRAO;
                    }
                });

                // Conecta o botão Adicionar deste card ao modal
                const btnAdicionar = card.querySelector('button');
                btnAdicionar.addEventListener('click', () => {
                    abrirModalAdicionais({
                        id: item.id,
                        nome: item.name,
                        precoBase: Number(item.price)
                    });
                });

                secao.appendChild(card);
            }
        });
    } catch (erro) {
        console.error(`Erro ao carregar o cardápio (origem atual: ${window.location.origin}):`, erro);
    }
}

// ==========================================
// 3. MONTE SEU COMBO (GET /units)
// ==========================================
const containerUnidades = document.getElementById('lista_pecas_unitarias');
const spanTotalCombo = document.querySelector('.monte__resumo span');
const btnAdicionarCombo = document.querySelector('.monte__resumo button');
const itensMonteCombo = [];

function atualizarTotalCombo() {
    let total = 0;

    itensMonteCombo.forEach((registro) => {
        total += Number(registro.peca.price) * registro.getQuantidade();
    });

    spanTotalCombo.textContent = `Total: ${formatarMoeda(total)}`;
    return total;
}

async function carregarMonteSeuCombo() {
    try {
        const resposta = await fetch(`${API_URL}/units`);
        if (!resposta.ok) {
            throw new Error(`Erro HTTP ${resposta.status} em /units`);
        }

        const dados = await resposta.json();
        const unidades = Array.isArray(dados) ? dados : (Array.isArray(dados?.data) ? dados.data : []);

        containerUnidades.innerHTML = '';
        itensMonteCombo.length = 0;

        // Agrupa as peças por categoria (Sushi, Joy, Maki, etc.)
        const grupos = {};
        unidades.forEach((peca) => {
            if (!grupos[peca.category]) {
                grupos[peca.category] = [];
            }
            grupos[peca.category].push(peca);
        });

        // Cria o título de cada categoria e os cards com contadores
        Object.keys(grupos).forEach((categoria) => {
            const tituloCategoria = document.createElement('h3');
            tituloCategoria.textContent = categoria;
            containerUnidades.appendChild(tituloCategoria);

            grupos[categoria].forEach((peca) => {
                let quantidade = 0;

                const article = document.createElement('article');
                article.classList.add('peca__item');
                article.innerHTML = `
                    <div>
                        <h4>${peca.name}</h4>
                        <span>${formatarMoeda(peca.price)}</span>
                    </div>
                    <div class="contador">
                        <button type="button" class="btn-menos">-</button>
                        <span>0</span>
                        <button type="button" class="btn-mais">+</button>
                    </div>
                `;

                const btnMenos = article.querySelector('.btn-menos');
                const btnMais = article.querySelector('.btn-mais');
                const spanQtd = article.querySelector('.contador span');

                btnMais.addEventListener('click', () => {
                    quantidade++;
                    spanQtd.textContent = quantidade;
                    atualizarTotalCombo();
                });

                btnMenos.addEventListener('click', () => {
                    if (quantidade > 0) {
                        quantidade--;
                        spanQtd.textContent = quantidade;
                        atualizarTotalCombo();
                    }
                });

                itensMonteCombo.push({
                    peca,
                    getQuantidade: () => quantidade,
                    zerar: () => {
                        quantidade = 0;
                        spanQtd.textContent = '0';
                    }
                });

                containerUnidades.appendChild(article);
            });
        });
    } catch (erro) {
        console.error(`Erro ao carregar peças unitárias (origem atual: ${window.location.origin}):`, erro);
    }
}

btnAdicionarCombo.addEventListener('click', () => {
    const totalAtual = atualizarTotalCombo();

    if (totalAtual === 0) {
        alert('Selecione pelo menos uma peça para montar seu combo.');
        return;
    }

    const pecasEscolhidas = itensMonteCombo
        .filter((reg) => reg.getQuantidade() > 0)
        .map((reg) => `${reg.getQuantidade()}x ${reg.peca.name}`);

    abrirModalAdicionais({
        nome: 'Combo Personalizado',
        precoBase: totalAtual,
        pecasCombo: pecasEscolhidas,
        aoConfirmar: () => {
            itensMonteCombo.forEach((reg) => reg.zerar());
            atualizarTotalCombo();
        }
    });
});

// ==========================================
// 4. NAVEGAÇÃO POR SEÇÃO (ABRE APENAS A SEÇÃO CLICADA)
// ==========================================
const linksCategorias = document.querySelectorAll('.categorias a');
const secoesCardapio = document.querySelectorAll('main section');

function abrirSecao(idSecao) {
    secoesCardapio.forEach((secao) => {
        secao.classList.toggle('ativa', secao.id === idSecao);
    });

    linksCategorias.forEach((link) => {
        link.classList.toggle('ativo', link.getAttribute('href') === `#${idSecao}`);
    });
}

linksCategorias.forEach((link) => {
    link.addEventListener('click', (evento) => {
        evento.preventDefault();
        const idAlvo = link.getAttribute('href').replace('#', '');
        abrirSecao(idAlvo);
    });
});

// Abre a primeira seção por padrão e carrega os dados da API
async function inicializarPagina() {
    atualizarBarraCarrinho();
    abrirSecao('combos_individuais');
    await Promise.allSettled([carregarCardapio(), carregarMonteSeuCombo()]);
    if (loadingCardapio) {
        loadingCardapio.hidden = true;
    }
}

inicializarPagina();