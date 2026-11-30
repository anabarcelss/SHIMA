# SHIMA — Frontend Web (Shima Culinária Oriental)

Interface web mobile-first do restaurante **Shima Culinária Oriental**, desenvolvida exclusivamente com **HTML5, CSS3 e JavaScript puro** (sem frameworks frontend) e integrada à API REST do repositório `shima` (branch `backend-teste`).

## Telas e Fluxos

- **Página inicial ([html/index.html](html/index.html) + [js/sessao.js](js/sessao.js)):**
  - Vitrine institucional, cards *"Sabores da Casa"* (**Combinados**, **Monte seu combo**, **Temaki e Yakisobas**) e rodapé com links externos protegidos (`rel="noopener noreferrer"`).
  - **Menu do usuário logado:** valida a sessão em `GET /users/:id` e troca **"Pedir agora"** pelo botão com o **nome do cliente** no topo, abrindo dropdown com **Perfil**, **Pedidos** e **Sair**.
  - **Navegação inteligente:**
    - **Logado:** **"Acesse o cardápio"** aponta para `cardapio.html`, **"Combinados"** para `cardapio.html#combos_individuais`, **"Monte seu combo"** para `cardapio.html#monte_seu_combo` e **"Temaki e Yakisobas"** para `cardapio.html#yakisoba`.
    - **Deslogado:** os botões encaminham para `login.html?redirect=...` e, após entrar (ou cadastrar), redirecionam automaticamente para o destino escolhido (ou `cardapio.html` por padrão).

- **Login ([html/login.html](html/login.html) + [js/login.js](js/login.js)):**
  - Seletor entre **WhatsApp** e **CPF** com máscara em tempo real e normalização de DDI `+55` sem cortar DDD `55`.
  - Envia `rememberMe` conforme o checkbox **Manter conectado**, salva o access token JWT de **15 minutos** no `localStorage` e recebe o cookie `HttpOnly` de refresh token do servidor (**7 dias** padrão / **30 dias** com "Manter conectado").

- **Cadastro ([html/cadastro.html](html/cadastro.html) + [app.js](app.js) + [css/cadastro.css](css/cadastro.css)):**
  - Visual em dois blocos (`.bloco__um` Dados Pessoais e `.bloco__dois` Endereço de Entrega) com confirmação de senha (`#crie__senha`), máscaras em Telefone/CPF/CEP e botão discreto **"Sem número?"** (`#btnSemNumero`).
  - Consulta automática ao **ViaCEP** ao completar 8 dígitos do CEP, preenchendo Rua, Bairro, Cidade e o campo oculto `#es` (`Estado`, com fallback `'ES'`).
  - Remove pontuação antes de enviar `POST /register`, faz **auto-login** em `POST /login` e redireciona para o cardápio.

- **Cardápio ([html/cardapio.html](html/cardapio.html) + [js/cardapio.js](js/cardapio.js) + [css/cardapio.css](css/cardapio.css)):**
  - Carrega os combos/pratos de `GET /menu` e as peças unitárias de `GET /units`.
  - Ativa automaticamente a aba correspondente ao `#hash` da URL (ex.: `#combos_individuais`, `#monte_seu_combo`, `#yakisoba`, `#temaki`, etc.).
  - Exibe também o menu do usuário no cabeçalho e gerencia o modal de adicionais (`<dialog id="modal_adicionais">`) + barra inferior de subtotal.

- **Carrinho ([html/carrinho.html](html/carrinho.html) + [js/carrinho.js](js/carrinho.js)) e Pagamento ([html/pagamento.html](html/pagamento.html) + [js/pagamento.js](js/pagamento.js)):**
  - Revisão de itens, adicionais, peças personalizadas e observações salvos em `shima_carrinho`, ajuste de quantidades e limpeza.
  - Envio autenticado de `POST /pedidos` com `notes` (peças do combo, adicionais, observação e troco):
    - **Dinheiro / Cartão (Crédito/Débito):** aceitos automaticamente (`status: 'Confirmado'`), exibindo o botão **Acompanhar pedido pelo WhatsApp** (`POST /pedidos/:id/acompanhar-whatsapp`), que aciona o bot do restaurante para enviar o resumo não-sensível do pedido ao telefone do cliente.
    - **Pix:** criado com `status: 'Pendente'`, exibindo o link **Confirmar pedido via WhatsApp** com resumo não-sensível para recebimento da chave Pix.

- **Painel Administrativo ([html/admin.html](html/admin.html) + [js/admin.js](js/admin.js) + [css/admin.css](css/admin.css)):**
  - Acessível via link **Painel Admin** (`#linkMenuAdmin`) no menu do usuário quando `GET /users/:id` retorna `role === 'admin'` (mantido apenas em memória).
  - CRUD completo em 5 abas integradas à API: **Pedidos** (filtrar por status, confirmar Pix, editar `notes`/valor/status, cancelar, excluir, despachar por ID ou despachar o último pendente notificando o cliente no WhatsApp), **Cardápio e Imagens**, **Peças Unitárias**, **Clientes** (sem exibir senhas) e **Endereços**.

## Regras de Arquitetura e Fluxo ([AGENTS.md](AGENTS.md))

- **Validações exclusivamente no backend:** o frontend realiza apenas máscaras/normalização, travas de interface (`enviando`), limite de `16kb` e sanitização anti-XSS/Open Redirect, exibindo mensagens seguras da API sem validar regras de negócio no navegador.
- **Uso obrigatório de `/grill-me`:** em todos os prompts, decisões técnicas e de fluxo devem ser discutidas via `/grill-me` antes da implementação.

## Sessão de 15 Minutos + Refresh Token (`HttpOnly`)

- **Access token (15 min):** armazenado em `localStorage` (`shima_token` e `shima_token_exp`).
- **Refresh token:** gerado no `POST /login` e armazenado em cookie `HttpOnly; SameSite=Lax` (apenas o hash SHA-256 fica na tabela `refresh_tokens` do MySQL).
- **Renovação automática e deduplicada:** [js/api.js](js/api.js) agenda renovação ~1 minuto antes de expirar, renova ao carregar páginas quando o JWT já expirou havendo cookie válido, e faz retry transparente caso alguma chamada receba `401` — sempre deduplicando chamadas simultâneas a `POST /refresh` para respeitar a rotação de tokens do backend.
- **Sair / Logout:** clicar em **Sair** chama `POST /logout`, revoga o refresh token no MySQL, remove o cookie `HttpOnly` e limpa o `localStorage`.

## Segurança e Blindagem Frontend

- **Anti-XSS estrito:** ZERO uso de `innerHTML` em todos os scripts (cards de `/menu`, `/units`, carrinho, pagamento, menu do usuário e Painel Admin são criados com `document.createElement` + `textContent`).
- **Anti-Open Redirect:** parâmetros `?redirect=` aceitam apenas páginas internas permitidas (`index.html`, `cardapio.html`, `carrinho.html`, `pagamento.html`, `admin.html`) e `#âncora` simples.
- **CSP e Referrer:** todas as 7 páginas possuem `<meta http-equiv="Content-Security-Policy">` estrita (sem `'unsafe-inline'`, sem `'unsafe-eval'`) e `<meta name="referrer" content="no-referrer">`.
- **Privacidade:** `shima_usuario` armazena apenas `{ id, name }` (`role` nunca é gravada no `localStorage`); o refresh token jamais fica exposto no `localStorage`; mensagens de erro, bot WhatsApp e logs nunca expõem senha, CPF ou erros técnicos da API ao cliente final.

## Como Executar Localmente

1. **Subir o backend `shima` (branch `backend-teste`):**
   - No diretório `../shima`, garanta MySQL ativo, migrations (`npx sequelize-cli db:migrate` e `db:seed:all`) e servidor rodando (`http://localhost:3000` / `http://127.0.0.1:3000`).
2. **Servir o frontend `SHIMA`:**
   - Inicie o **Live Server** (`http://127.0.0.1:5500/html/index.html` ou `http://localhost:5500/html/index.html`).
   - Em desenvolvimento local, `js/api.js` espelha automaticamente o hostname (`127.0.0.1` → `http://127.0.0.1:3000` e `localhost` → `http://localhost:3000`) para que o cookie `HttpOnly` (`SameSite=Lax`) funcione corretamente sem erro cross-site.
3. **Configuração opcional da URL da API:**
   - Defina `window.SHIMA_API_URL` antes de carregar `js/api.js` (somente URLs `http:`/`https:` são aceitas).

## Testes

Requer apenas **Node.js** nativo:

```bash
npm test                  # Roda integração + não-regressão + segurança/XSS
npm run test:integration  # Roda apenas testes de integração
npm run test:regression   # Roda apenas casos REG-001..REG-021
npm run test:security     # Roda auditoria e testes SEC-001..SEC-006
npm run test:live         # Roda fluxo real contra o backend `shima` + MySQL
```

Detalhes completos em [tests.md](tests.md).
