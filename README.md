# SHIMA — Frontend Web (Shima Culinária Oriental)

Interface web mobile-first do restaurante **Shima Culinária Oriental**, desenvolvida exclusivamente com **HTML5, CSS3 e JavaScript puro** (sem frameworks frontend) e integrada à API REST do repositório `shima` (branch `backend-teste`).

## Telas e Fluxos

- **Página inicial ([html/index.html](html/index.html) + [js/sessao.js](js/sessao.js)):**
  - Vitrine institucional, seção **"DESTAQUES"** (alimentada dinamicamente por `GET /menu/?featured=true` com os combos marcados no Painel Admin e sua foto principal — mantendo os 3 cards padrão como fallback) e rodapé com links externos protegidos (`rel="noopener noreferrer"`).
  - **Menu do usuário logado / acesso no topo:** quando deslogado, exibe no topo da Home e do Cardápio o bloco compacto **"Já possui uma conta? Entre agora"** + **"Primeira vez? Cadastre-se"**; quando logado, valida a sessão em `GET /users/:id` e troca pelo botão com o **nome do cliente** no topo, abrindo dropdown com **Perfil**, **Pedidos**, **Painel Admin** (se admin) e **Sair**.
  - **Navegação direta ao cardápio e login no checkout:**
    - **"Acesse o cardápio"** (`cardapio.html`) e os cards da seção **Destaques** abrem diretamente o cardápio na seção correspondente mesmo sem login.
    - Ao clicar para **realizar o pedido** (ir para o pagamento no carrinho ou finalizar em `pagamento.html`) estando deslogado, o cliente é redirecionado para `login.html?redirect=pagamento.html` (com link para `cadastro.html?redirect=pagamento.html`), preservando `shima_carrinho` e retornando ao pagamento após entrar ou criar a conta.

- **Login ([html/login.html](html/login.html) + [js/login.js](js/login.js)):**
  - Seletor entre **WhatsApp** e **CPF** com máscara em tempo real e normalização de DDI `+55` sem cortar DDD `55`.
  - Envia `rememberMe` conforme o checkbox **Manter conectado**, mantém o access token JWT de **15 minutos** apenas em **memória privada** + cookie `HttpOnly` `shima_access_token` (nunca no `localStorage`) e recebe o cookie `HttpOnly` de refresh token do servidor (**7 dias** padrão / **30 dias** com "Manter conectado").

- **Cadastro ([html/cadastro.html](html/cadastro.html) + [app.js](app.js) + [css/cadastro.css](css/cadastro.css)):**
  - Visual em dois blocos (`.bloco__um` Dados Pessoais e `.bloco__dois` Endereço de Entrega) com confirmação de senha (`#crie__senha`), máscaras em Telefone/CPF/CEP e botão discreto **"Sem número?"** (`#btnSemNumero`).
  - Consulta automática ao **ViaCEP** ao completar 8 dígitos do CEP, preenchendo Rua, Bairro, Cidade e o campo oculto `#es` (`Estado`, com fallback `'ES'`).
  - Remove pontuação antes de enviar `POST /register`, faz **auto-login** em `POST /login` e redireciona para o cardápio.

- **Cardápio ([html/cardapio.html](html/cardapio.html) + [js/cardapio.js](js/cardapio.js) + [css/cardapio.css](css/cardapio.css)):**
  - Carrega os combos/pratos de `GET /menu` e as peças unitárias de `GET /units`.
  - Ativa automaticamente a aba correspondente ao `#hash` da URL (ex.: `#combos_individuais`, `#monte_seu_combo`, `#temaki`, `#entradas`, `#yakisoba`, `#bebidas`), mantendo redirecionamento do hash legado `#bolinha_de_salmao` para `#entradas`.
  - Em **Entradas** (`Bolinhas de Salmão (10 unidades)`) e demais pratos, abre o modal de adicionais (`<dialog id="modal_adicionais">`) sem duplicar sufixo de peças quando o nome já informa `unidades`.
  - Em **Bebidas**, exibe cards limpos sem imagem de sushi de fallback quando não há foto própria cadastrada no banco (mostrando a foto normalmente se cadastrada via Admin) e adiciona direto ao carrinho com 1 clique, agrupando `+1` na quantidade do item repetido com feedback `"Adicionado!"`.
  - Exibe o menu do usuário no cabeçalho (compactado em 1 linha única em celulares como iPhone 12 `390px`, com reticências via CSS em nomes longos e zero scroll horizontal da página) e a barra inferior de subtotal.

- **Carrinho ([html/carrinho.html](html/carrinho.html) + [js/carrinho.js](js/carrinho.js)) e Pagamento ([html/pagamento.html](html/pagamento.html) + [js/pagamento.js](js/pagamento.js)):**
  - Revisão de itens, adicionais (`adicionaisDetalhados`), peças personalizadas (`pecasComboDetalhadas`) e observações salvos em `shima_carrinho`, ajuste de quantidades e limpeza.
  - Envio autenticado de `POST /pedidos` com `order_items`, `unit_items` ("Monte seu Combo"), `addons` (adicionais) e `notes`, com **precificação 100% server-side** (sem fallback forjado para `menu_item_id: 1`):
    - **Dinheiro / Cartão (Crédito/Débito):** aceitos automaticamente (`status: 'Confirmado'`), exibindo o botão **Acompanhar pedido pelo WhatsApp** (`POST /pedidos/:id/acompanhar-whatsapp`), que aciona o bot do restaurante para enviar o resumo não-sensível do pedido ao telefone do cliente.
    - **Pix:** criado com `status: 'Pendente'`, exibindo o link **Confirmar pedido via WhatsApp** com resumo não-sensível montado exclusivamente a partir da resposta `201` devolvida pelo servidor (`id`, `order_items`, `unit_items`, `addons`, `total_amount` e `notes`).

- **Painel Administrativo ([html/admin.html](html/admin.html) + [js/admin.js](js/admin.js) + [css/admin.css](css/admin.css)):**
  - Acessível via link **Painel Admin** (`#linkMenuAdmin`) no menu do usuário quando `GET /users/:id` retorna `role === 'admin'` (mantido apenas em memória).
  - CRUD completo integrado à API: **Pedidos** (filtrar por status, confirmar Pix, editar `notes`/valor/status, cancelar, excluir, despachar por ID ou despachar o último pendente notificando o cliente no WhatsApp), **Destaques** (escolher combos em destaque na Home, definir ordem e trocar a foto principal por **upload de arquivo** via celular/computador ou URL), **Cardápio e Imagens** (com suporte a upload direto de arquivo + URL), **Peças Unitárias**, **Clientes** (sem exibir senhas), **Endereços** e, no ambiente de desenvolvimento, **Relatos de Erro** (filtros por tipo/status, atualização para `Em análise`/`Resolvido` e exclusão).
  - Layout responsivo calibrado para telefones (`<= 600px` / iPhone 12 `390px`): cabeçalho compacto em 1 linha, formulários em 1 coluna e abas/listas de registros com **scroll lateral interno** (`scroll-snap`) contido dentro da largura da primeira tela, sem rolagem horizontal da página.

- **Relatar Feedback de Erro — Modo Dev ([html/relatar-erro.html](html/relatar-erro.html) + [js/relatar-erro.js](js/relatar-erro.js) + [css/relatar-erro.css](css/relatar-erro.css)):**
  - Controlado pela flag `errorReportsEnabled` de `GET /app-config`: quando o backend está fora de produção (`APP_ENV=development`), `js/api.js` exibe automaticamente o botão flutuante **"Relatar erro"** (`#btnRelatarErroDev`) nas 6 telas do cliente (`index.html`, `login.html`, `cadastro.html`, `cardapio.html`, `carrinho.html`, `pagamento.html`). Em `APP_ENV=production`, o botão é ocultado e a página informa indisponibilidade.
  - Permite escolher a categoria (**Erro no WhatsApp**, **Erro com o pedido**, **Erro de cadastro** ou **Erro no login**) e registrar um relato com protocolo (`id`) próprio.
  - **Clientes logados:** informam uma única vez dispositivo móvel, tipo de conexão (`Wi-Fi`, `Dados móveis`, `Outro`) e operadora/provedor — os dados ficam salvos vinculados ao `customer_id` e são reaproveitados automaticamente nos próximos relatos, com botão **"Editar dados do aparelho"** caso troquem de celular ou operadora.
  - **Clientes deslogados** (ex.: relatando erro no cadastro ou no login): enviam os dados do aparelho + contato opcional (nome ou WhatsApp) sem exigir login.

## Regras de Arquitetura e Fluxo ([AGENTS.md](AGENTS.md))

- **Validações exclusivamente no backend:** o frontend realiza apenas máscaras/normalização, travas de interface (`enviando`), limite de `16kb` e sanitização anti-XSS/Open Redirect, exibindo mensagens seguras da API sem validar regras de negócio no navegador.
- **Uso obrigatório de `/grill-me`:** em todos os prompts, decisões técnicas e de fluxo devem ser discutidas via `/grill-me` antes da implementação.

## Sessão de 15 Minutos + Cookies `HttpOnly` (Access + Refresh)

- **Access token (15 min):** mantido **exclusivamente em memória privada** na closure de [js/api.js](js/api.js) (chaves legadas `shima_token`/`shima_token_exp` são removidas no boot) e trafegado entre páginas pelo cookie `HttpOnly; SameSite=Lax` (`shima_access_token`) com proteção anti-CSRF (`Origin`/`Sec-Fetch-Site`).
- **Refresh token:** gerado no `POST /login` e armazenado em cookie `HttpOnly; SameSite=Lax` (`shima_refresh_token`, apenas o hash SHA-256 fica na tabela `refresh_tokens` do MySQL).
- **Renovação automática e deduplicada:** [js/api.js](js/api.js) agenda renovação ~1 minuto antes de expirar, renova automaticamente via `POST /refresh` quando o cookie de 15 min expira havendo `shima_refresh_token` válido, e faz retry transparente caso alguma chamada receba `401` — sempre deduplicando chamadas simultâneas para respeitar a rotação de tokens do backend.
- **Sair / Logout:** clicar em **Sair** chama `POST /logout`, revoga o refresh token no MySQL, remove ambos os cookies `HttpOnly` (`shima_access_token` e `shima_refresh_token`) e limpa memória e `localStorage`.

## Segurança e Blindagem Frontend

- **Anti-XSS estrito:** ZERO uso de `innerHTML` em todos os scripts (cards de `/menu`, `/units`, carrinho, pagamento, menu do usuário e Painel Admin são criados com `document.createElement` + `textContent`).
- **Validação de imagens no cliente (`js/cardapio.js`):** `resolverUrlImagem` rejeita `..`, `\`, `%2e%2e`, `%5c`, arquivos não-raster (`.svg`, `.html`, rotas internas como `/logout`) e hosts privados/HTTP inseguro em produção, aceitando apenas `.jpg`, `.jpeg`, `.png`, `.webp` e `.avif`.
- **Anti-Open Redirect:** parâmetros `?redirect=` aceitam apenas páginas internas permitidas (`index.html`, `cardapio.html`, `carrinho.html`, `pagamento.html`, `admin.html`, `relatar-erro.html`) e `#âncora` simples.
- **CSP e Referrer:** todas as 8 páginas possuem `<meta http-equiv="Content-Security-Policy">` estrita (sem `'unsafe-inline'`, sem `'unsafe-eval'`) e `<meta name="referrer" content="no-referrer">`. Em produção na VPS, os cabeçalhos HTTP (`frame-ancestors 'none'`, `X-Frame-Options: DENY`, `HSTS`, `X-Content-Type-Options: nosniff`) e o bloqueio de arquivos não-públicos (`.git`, `.env*`, `Backend/`, `tests/`, `docs/`, `deploy/`, `*.md`, `package*.json`) ficam em [deploy/nginx-frontend.conf](deploy/nginx-frontend.conf) e [deploy/Caddyfile.frontend](deploy/Caddyfile.frontend).
- **Whitelist de origem da API (`js/api.js`):** `window.SHIMA_API_URL` aceita somente `https://api.shimaoriental.tech`, `http://localhost:*` ou `http://127.0.0.1:*` (sem credenciais, path ou query); em hosts externos/HTTPS desconhecidos, o fallback padrão é `https://api.shimaoriental.tech` (nunca `http://localhost:3000`).
- **Privacidade e Variáveis de Ambiente:** `shima_usuario` armazena apenas `{ id, name }` (`role` e tokens nunca são gravados no `localStorage`); mensagens de erro, bot WhatsApp e logs nunca expõem senha, CPF ou erros técnicos da API ao cliente final. Consulte [.env.example](.env.example) (apenas variáveis públicas de deploy; segredos residem exclusivamente no backend).

## Como Executar Localmente

1. **Subir o backend `shima` (branch `backend-teste`):**
   - No diretório `../shima` (ou `Backend/SHIMA`), gere segredos reais (`npm run env:generate -- --output .env --force`), garanta MySQL ativo, migrations (`npx sequelize-cli db:migrate` e `db:seed:all`) e servidor rodando (`http://localhost:3000` / `http://127.0.0.1:3000`).
2. **Servir o frontend `SHIMA`:**
   - Inicie o **Live Server** (`http://127.0.0.1:5500/html/index.html` ou `http://localhost:5500/html/index.html`).
   - Em desenvolvimento local, `js/api.js` espelha automaticamente o hostname (`127.0.0.1` → `http://127.0.0.1:3000` e `localhost` → `http://localhost:3000`) para que o cookie `HttpOnly` (`SameSite=Lax`) funcione corretamente sem erro cross-site.
3. **Configuração opcional da URL da API:**
   - Defina `window.SHIMA_API_URL` antes de carregar `js/api.js` dentro da whitelist permitida (`https://api.shimaoriental.tech`, `http://localhost:*` ou `http://127.0.0.1:*`).

## Deploy Seguro na VPS e Documentação Operacional (`docs/`)

- Na topologia unificada de VPS (backend em `/opt/SHIMA` e frontend em `/opt/SHIMA-FRONT`), o próprio proxy Caddy do Docker Compose (`shima-proxy`) serve `api.shimaoriental.tech`, redireciona `www.shimaoriental.tech` (`301`) para `https://shimaoriental.tech` e publica o frontend montado em somente-leitura (`${FRONTEND_ROOT:-.}:/srv/frontend:ro`), liberando exclusivamente `html/`, `css/`, `js/`, `img/` e `app.js` com cabeçalhos anti-Clickjacking e `img-src 'self' https: data:`.
- Scripts automatizados em `deploy/`:
  - [deploy/integrar-vps.sh](deploy/integrar-vps.sh): preserva os segredos do `/opt/SHIMA/.env`, ajusta `FRONTEND_DOMAIN`, `FRONTEND_WWW_DOMAIN`, `FRONTEND_ROOT=/opt/SHIMA-FRONT` e `CORS_ORIGINS`, e reinicia a stack Docker (`docker compose down && docker compose up -d --build`) mantendo os volumes persistentes.
  - [deploy/verificar-vps.sh](deploy/verificar-vps.sh): valida TLS, redirects `301`/`302`, cabeçalhos CSP/anti-Clickjacking, CORS com credenciais e retorno `404` em caminhos sensíveis (`/.env`, `/.git/HEAD`, `/tests/`, `/Backend/`, `/deploy/`).
- Templates alternativos (Nginx/Caddy standalone) em [deploy/nginx-frontend.conf](deploy/nginx-frontend.conf) e [deploy/Caddyfile.frontend](deploy/Caddyfile.frontend).
- A documentação operacional completa (arquitetura, inicialização, geração de chaves `.env`, alternância `production ↔ dev`, subida na VPS unificada ou separada, backups e atualização) encontra-se em [docs/README.md](docs/README.md):
  - [docs/01-arquitetura-e-configuracoes.md](docs/01-arquitetura-e-configuracoes.md)
  - [docs/02-como-iniciar-e-ambientes.md](docs/02-como-iniciar-e-ambientes.md)
  - [docs/03-variaveis-env-e-chaves.md](docs/03-variaveis-env-e-chaves.md)
  - [docs/04-deploy-vps-e-atualizacao.md](docs/04-deploy-vps-e-atualizacao.md)

## Testes

Requer apenas **Node.js** nativo:

```bash
npm test                  # Roda integração + não-regressão + segurança/XSS (52 testes)
npm run test:integration  # Roda apenas testes de integração (12 testes)
npm run test:regression   # Roda apenas casos REG-001..REG-032 (32 testes)
npm run test:security     # Roda auditoria e testes SEC-001..SEC-008 (8 testes)
npm run test:live         # Roda fluxo real contra o backend `shima` + MySQL
```

Detalhes completos em [tests.md](tests.md).
