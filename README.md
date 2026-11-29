# Shima Culinária Oriental — Documentação do Front-End (`shima-mobile`)

Aplicação web front-end (mobile-first) do restaurante **Shima Culinária Oriental**, desenvolvida com **HTML5**, **CSS3** e **JavaScript Vanilla (ES6+)**, integrada à API REST `https://api.shimaoriental.tech`.

---

## 1. Estrutura de Diretórios

```text
shima-mobile/
├── html/
│   ├── index.html       # Landing page institucional e vitrine ("Sabores da Casa" e "Nossa História")
│   ├── login.html       # Tela de autenticação do cliente (WhatsApp/telefone e senha)
│   ├── cadastro.html    # Tela de cadastro de novos clientes (dados pessoais e endereço de entrega)
│   ├── cardapio.html    # Cardápio interativo por categorias, "Monte seu Combo" e modal de adicionais
│   ├── carrinho.html    # Tela do carrinho de compras com revisão de itens, quantidades e adicionais
│   └── pagamento.html   # Tela de seleção da forma de pagamento e modal de carregamento/confirmação
├── css/
│   ├── style.css        # Estilos globais, variáveis de tema (:root), cabeçalho, landing page e rodapé
│   ├── login.css        # Estilos do formulário de login e rodapé compacto (.footer__login)
│   ├── cadastro.css     # Estilos dos blocos de cadastro (1º Dados Pessoais / 2º Endereço de Entrega)
│   ├── cardapio.css     # Estilos do cardápio, abas de categorias, cards, loading e barra do carrinho
│   ├── carrinho.css     # Estilos da lista do carrinho, contadores e resumo do pedido
│   └── pagamento.css    # Estilos das opções de pagamento e do modal de carregamento/sucesso
├── js/
│   ├── cardapio.js      # Consumo da API (/menu e /units), navegação por seções, adicionais e carrinho
│   ├── carrinho.js      # Gerenciamento dos itens do carrinho (localStorage 'shima_carrinho')
│   └── pagamento.js     # Seleção da forma de pagamento, modal de carregamento e envio do pedido
├── img/                 # Logotipos, selo e fotografias ilustrativas dos pratos e ícones sociais
└── README.md            # Documentação do Front-End
```

---

## 2. Identidade Visual e Design System

Todas as páginas seguem a mesma identidade visual definida nas variáveis globais em `css/style.css`:

| Variável CSS | Valor | Uso Principal |
|---|---|---|
| `--dourado-buttom` | `linear-gradient(90deg, #B89352 0%, #A88242 15%, #F3E2BE 50%, #C9A463 82%, #9E7A3C 100%)` | Botões principais (`.container__botao`, `button`) e aba de categoria ativa (`.categorias a.ativo`) |
| `--dourado-texto` | `#A88242` | Preços, subtítulos, bordas de destaque, checkboxes e títulos de subcategorias |
| `--branco-destaque` | `#F7F5EC` | Títulos (`h1`–`h4`) e textos principais sobre fundo escuro |
| `--vermelho-secundario` | `#950606` | Detalhes pontuais e marcadores de subtítulo |
| `--cor-de-fundo` | `#141418` | Fundo principal de conteúdo e inputs |
| `--cor-de-fundo-baloes` | `#1B1B20` | Fundo do cabeçalho, cards (`article`), formulários, modal (`dialog`) e rodapé |

- **Tipografia** (Google Fonts):
  - **`Poppins`**: títulos, botões, abas de navegação, nomes de pratos e valores monetários.
  - **`Montserrat`**: descrições de ingredientes, subtítulos, rótulos auxiliares e textos informativos.
- **Bordas sutis de card/input**: `1px solid rgba(244, 223, 131, 0.16)` com raio de `6px` a `10px`.

---

## 3. Páginas do Front-End

### 3.1. `html/index.html` (`css/style.css`)
- **Cabeçalho (`<header>`)**: logotipo Shima e botão de ação rápida **"Pedir agora"** direcionando para `login.html`.
- **Hero Section**: chamada principal *"Bateu a fome? Vai de SHIMA!"* e botão `.container__botao_cardapio`.
- **Sabores da Casa**: vitrine em grid com cards de *Combinados*, *Monte seu combo* e *Temaki e Yakisobas*.
- **Nossa História & Rodapé**: destaque *"100% Feito na Hora"*, links para Instagram e WhatsApp, endereço físico e horário de funcionamento.

### 3.2. `html/login.html` (`css/style.css` + `css/login.css`)
- Formulário `.login__form` com campos de **WhatsApp** e **Senha**, opção *"Manter conectado"*, link de recuperação de senha e chamada para `cadastro.html`.

### 3.3. `html/cadastro.html` (`css/style.css` + `css/login.css` + `css/cadastro.css`)
- Dividido em dois blocos visuais:
  - **`.bloco__um` (1º Dados Pessoais)**: Nome Completo, Telefone, CPF, Senha e Confirmação de Senha.
  - **`.bloco__dois` (2º Endereço de Entrega)**: CEP, Rua/Avenida, Número, Bairro, Cidade e Ponto de Referência.

### 3.4. `html/cardapio.html` (`css/style.css` + `css/cardapio.css` + `js/cardapio.js`)
- **Barra de categorias (`.categorias`)**: navegação horizontal fixa (`position: sticky`) com as categorias do restaurante:
  - `Combos Individuais` (`#combos_individuais`)
  - `Combos Classic` (`#combos_classic`)
  - `Combos Premium` (`#combos_premium`)
  - `Monte seu Combo` (`#monte_seu_combo`)
  - `Temaki` (`#temaki`)
  - `Bolinha de Salmão` (`#bolinha_de_salmao`)
  - `Yakisoba` (`#yakisoba`)
  - `Bebidas` (`#bebidas`)
- **Exibição por seção ativa**: apenas a `<section>` correspondente à categoria selecionada recebe a classe `.ativa` e é exibida na tela (`main section.ativa`), ocultando as demais seções.
- **Modal de Adicionais (`<dialog id="modal_adicionais">`)**: permite escolher a quantidade (`-` / `+`) de cada molho/acompanhamento (+ R$ 3,00 / R$ 4,00) e adicional por peça (+ R$ 1,00), além de digitar observações personalizadas (`<textarea id="observacao_pedido">`) antes de confirmar o item no carrinho.
- **Indicador de Carregamento (`#loading_cardapio`) e Barra do Carrinho (`#barra_carrinho`)**: exibe um spinner dourado enquanto busca `/menu` e `/units`, e mantém uma barra fixa inferior (além do botão no cabeçalho) mostrando a quantidade de itens e o subtotal acumulado em `localStorage` (`shima_carrinho`).

### 3.5. `html/carrinho.html` (`css/style.css` + `css/login.css` + `css/carrinho.css` + `js/carrinho.js`)
- Lista todos os itens salvos em `shima_carrinho`, exibindo nome, peças do combo personalizado (quando aplicável), adicionais escolhidos e observações.
- Permite aumentar/diminuir a quantidade (`-` / `+`) de cada item, remover itens individuais, limpar o carrinho ou avançar para `pagamento.html`.

### 3.6. `html/pagamento.html` (`css/style.css` + `css/login.css` + `css/pagamento.css` + `js/pagamento.js`)
- Exibe o resumo dos itens e o valor total a pagar.
- Permite selecionar a forma de pagamento compatível com a API (`Pix`, `Cartão Crédito`, `Cartão Débito` e `Dinheiro` com campo de troco opcional).
- Ao confirmar, envia o pedido para o Back-End (`POST /pedidos`), abre o modal de carregamento (`<dialog id="modal_carregamento">`), limpa o carrinho e redireciona automaticamente o cliente para a conversa do WhatsApp do restaurante (`https://wa.me/5527996458193`), onde o bot do Back-End envia a mensagem automática de confirmação.

---

## 4. Arquitetura e Fluxo do `js/cardapio.js`

O arquivo `js/cardapio.js` está organizado em 4 módulos principais:

1. **Controle do Modal de Adicionais (`abrirModalAdicionais`)**:
   - Ao clicar em **Adicionar** em qualquer card (ou em **Adicionar combo ao pedido** na seção *Monte seu Combo*), zera todos os contadores (`-` / `+`), limpa o campo `#observacao_pedido` e abre o `<dialog>` nativo (`showModal()`). Ao confirmar, multiplica cada adicional pela respectiva quantidade, captura a observação digitada e adiciona o item ao array `carrinho`.
2. **Cardápio Principal (`carregarCardapio` — `GET /menu`)**:
   - Faz `fetch('https://api.shimaoriental.tech/menu')`.
   - Normaliza a categoria de cada item (`normalizarTexto`) e mapeia para o ID da `<section>` via `mapaCategorias` (ex.: `"Combos Simples"` → `combos_individuais`).
   - Resolve a imagem do item (`resolverUrlImagem`), utilizando `../img/image_combinado_tela_inicial.png` como fallback caso o item não possua imagens cadastradas (`images: []`).
   - Renderiza o `<article>` com foto, título, ingredientes/descrição, preço formatado em Real (`formatarMoeda`) e botão **Adicionar**.
3. **Monte seu Combo (`carregarMonteSeuCombo` — `GET /units`)**:
   - Faz `fetch('https://api.shimaoriental.tech/units')`.
   - Agrupa as 32 peças unitárias por categoria (`Sushi`, `Joy`, `Maki`, `Uramaki`, `Sashimi`, `Hot`, `Hot Especial`).
   - Renderiza cada peça com contadores `-` e `+` que recalcularam em tempo real o valor em `.monte__resumo span` (`atualizarTotalCombo`).
4. **Navegação por Seções (`abrirSecao`)**:
   - Intercepta o clique nos links de `.categorias a`, alterna a classe `.ativo` no botão clicado e `.ativa` apenas na `<section>` correspondente (iniciando por padrão em `combos_individuais`).

---

## 5. Como Executar Localmente

1. Abra a pasta `shima-mobile` no VS Code e inicie o **Live Server** a partir de `html/cardapio.html` (ou `html/index.html`).
2. Acesse no navegador via:
   - `http://127.0.0.1:5500/html/cardapio.html` ou
   - `http://localhost:5500/html/cardapio.html`
3. **Requisito de CORS na API**: para que o `fetch` para `https://api.shimaoriental.tech` funcione a partir do ambiente local, a variável `CORS_ORIGINS` no `.env` da API deve incluir `http://127.0.0.1:5500` e `http://localhost:5500`.
