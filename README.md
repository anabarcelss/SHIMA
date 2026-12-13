# SHIMA — Frontend Web (Shima Culinária Oriental)

Interface web mobile-first do restaurante **Shima Culinária Oriental**, desenvolvida exclusivamente com **HTML5, CSS3 e JavaScript puro** (sem frameworks frontend) e integrada à API REST do repositório `shima` (branch `backend-teste`).

## Telas e Fluxos

- **Página inicial ([html/index.html](html/index.html) + [js/sessao.js](js/sessao.js)):**
  - Vitrine institucional, badge dinâmico de loja **Aberto agora / Fechado no momento** (`GET /store/status`) no Hero e ao lado do horário no rodapé (ocultado discretamente se a API falhar), seção **"SABORES DA CASA"** com os 3 cards fixos (**Combinados**, **Monte seu combo** e **Temaki e Yakisobas**) e rodapé com links externos protegidos (`rel="noopener noreferrer"`).
  - **Menu do usuário logado / acesso no topo:** quando deslogado, exibe de forma consistente tanto na Home quanto no Cardápio o botão dourado **"Pedir agora"** (`login.html` na Home e `login.html?redirect=cardapio.html` no Cardápio); quando logado, valida a sessão em `GET /users/:id` e troca pelo botão com o **nome do cliente** no topo, abrindo dropdown com links nativos `<a>` para **Perfil** (`perfil.html`) e **Pedidos** (`perfil.html#pedidos`), **Painel Admin** (se admin) e **Sair**.
  - **Favicon multiplataforma:** [favicon.ico](favicon.ico) multi-resolução na raiz + selo transparente (`img/shima_selo_transparente.png?v=2` com `type="image/png"`) e `apple-touch-icon` em todas as 9 páginas HTML, além da liberação explícita de `/favicon.ico` no Nginx/Caddy da VPS (evitando bloqueio por `nosniff` ou `404`).
  - **Navegação direta ao cardápio e login no checkout:**
    - **"Acesse o cardápio"** (`cardapio.html`) e os 3 cards de **Sabores da Casa** abrem diretamente o cardápio na seção correspondente mesmo sem login.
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
  - **Modo Mesa QR (`?mesa=N&token=...`):** ao escanear o QR Code da mesa, valida `GET /public/mesa/:number?token=`, grava `shima_mesa_qr` em `sessionStorage` (preservando `order_id` e `customer_name` ao voltar para novos pedidos na mesma mesa), exibe o banner dourado `#bannerMesaQr` (`MESA NN`) e permite montar o pedido sem exigir login nem telefone.
  - Inicia com a aba **Promoções** (`#promocoes`), reunindo os novos **Combo Diário de 40 Peças 1** (`R$ 76,00`), **Combo Diário de 40 Peças 2** (`R$ 76,00`), **Combo Diário de Hots (40 peças)** (`R$ 74,00`), **Combo Diário de Hots Pequeno (20 peças)** (`R$ 45,00`) e os 3 combos de **Yakisoba + 10 Hot Philadelphia**.
  - Itens sem estoque (`stock <= 0`) são destacados visualmente como **"Indisponível"** com botão desabilitado, impedindo adição ao carrinho.
  - Ativa automaticamente a aba correspondente ao `#hash` da URL (ex.: `#promocoes`, `#combos_individuais`, `#monte_seu_combo`, `#temaki`, `#entradas`, `#yakisoba`, `#bebidas`), mantendo redirecionamento do hash legado `#bolinha_de_salmao` para `#entradas`.
  - Em **Entradas** (`Bolinhas de Salmão (10 unidades)`) e demais pratos, abre o modal de adicionais (`<dialog id="modal_adicionais">`) sem duplicar sufixo de peças quando o nome já informa `unidades`.
  - Em **Yakisoba** e **Temaki** sem foto cadastrada no banco, aplica os placeholders dedicados (`img/image_yakisoba.jpg` e `img/image_temaki.png`); os combos sem foto dedicada usam diretamente o combinado padrão sem disparar HTTP `404` por arquivos ausentes.
  - Em **Bebidas**, exibe cards limpos sem imagem de sushi de fallback quando não há foto própria cadastrada no banco (mostrando a foto normalmente se cadastrada via Admin) e adiciona direto ao carrinho com 1 clique, agrupando `+1` na quantidade do item repetido com feedback `"Adicionado!"`.
  - Exibe o menu do usuário no cabeçalho (compactado em 1 linha única em celulares como iPhone 12 `390px`, com reticências via CSS em nomes longos e zero scroll horizontal da página) e a barra inferior de subtotal.

- **Perfil do Cliente ([html/perfil.html](html/perfil.html) + [js/perfil.js](js/perfil.js) + [css/perfil.css](css/perfil.css)):**
  - Acessado pelos itens **Perfil** (`perfil.html`) e **Pedidos** (`perfil.html#pedidos`) do menu do usuário logado; visitantes sem sessão válida são redirecionados para `login.html?redirect=perfil.html`.
  - O cabeçalho de `perfil.html` exibe **apenas o logotipo e o botão Voltar** para `index.html` (sem `#menuUsuario`).
  - Organizado na ordem: **Meus Dados**, **Meus Pedidos**, **Combos mais pedidos** e **Meus Endereços** (por último):
    - **Meus Dados:** abre em modo leitura com texto simples (nome, telefone formatado e CPF parcialmente oculto, ex.: `***.456.789-**`) e botão pequeno **"Editar dados"** no topo direito; ao clicar, o texto vira formulário editável (com CPF completo formatado e campos de nova senha / senha atual para `PUT /users/:id`), além de botão **Cancelar** para retornar à leitura sem salvar.
    - **Meus Pedidos:** lista o histórico completo de pedidos (exibindo combos do cardápio e peças de "Monte seu Combo" juntos em **Itens**, com suporte de compatibilidade para pedidos legados, além de encomendas e botão **Acompanhar no WhatsApp**).
    - **Combos mais pedidos:** exibe os combos favoritos com botão **"Pedir novamente"** (adiciona ao carrinho e leva para `carrinho.html`, ou fica desabilitado como `"Indisponível"` quando `stock <= 0`).
    - **Meus Endereços:** exibe primeiro a lista de endereços cadastrados e o botão **"Adicionar novo endereço"** no topo direito; clicar nele ou em **Editar** em um card abre o modal `<dialog id="modalEnderecoPerfil">` com preenchimento automático via `GET /cep/:cep`.

- **Carrinho ([html/carrinho.html](html/carrinho.html) + [js/carrinho.js](js/carrinho.js)) e Pagamento ([html/pagamento.html](html/pagamento.html) + [js/pagamento.js](js/pagamento.js)):**
  - Revisão de itens, adicionais (`adicionaisDetalhados`), peças personalizadas (`pecasComboDetalhadas`) e observações salvos em `shima_carrinho`, ajuste de quantidades e limpeza.
  - Envio autenticado de `POST /pedidos` com `order_items`, `unit_items` ("Monte seu Combo"), `addons` (adicionais) e `notes` limpo (apenas adicionais/observações/troco, sem duplicar peças do combo), adaptando dinamicamente os subtítulos de Cartão de Crédito/Débito e Dinheiro conforme a modalidade escolhida (Entrega, Retirada no balcão ou Consumo no local) e exibindo no modal de confirmação o número do pedido (`#ID`), modalidade, pagamento, total final e atalho **Ver meus pedidos** (`perfil.html#pedidos`), com **precificação 100% server-side** (sem fallback forjado para `menu_item_id: 1`):
    - **Pedido na Mesa via QR Code (público) e Adição Contínua na Mesma Comanda:** quando `shima_mesa_qr` está ativo no `sessionStorage`, `carrinho.html` avança sem login para `pagamento.html?mesa=N`, exibindo checkout simplificado (`#secaoMesaCheckout`) que exige **apenas o Nome do cliente** (já pré-preenchido a partir da 2ª rodada, sem telefone/JWT) e envia `POST /pedidos/mesa` com `append_to_open_order: true` (e `order_id` da comanda aberta). Os novos itens são anexados à mesma comanda em aberto (`paid: false`), disparando automaticamente a impressão na cozinha apenas dos itens recém-adicionados.
    - **Dinheiro / Cartão (Crédito/Débito):** aceitos automaticamente (`status: 'Confirmado'`) quando o restaurante está aberto, exibindo o botão **Acompanhar pedido pelo WhatsApp** (`POST /pedidos/:id/acompanhar-whatsapp`), que aciona o bot do restaurante para enviar o resumo não-sensível do pedido ao telefone do cliente.
    - **Pix:** criado com `status: 'Pendente'`, exibindo o link **Confirmar pedido via WhatsApp** com resumo não-sensível montado exclusivamente a partir da resposta `201` devolvida pelo servidor (`id`, `order_items`, `unit_items`, `addons`, `total_amount` e `notes`).
    - **Restaurante Fechado & Encomenda:** se o restaurante estiver fechado (`403 RESTAURANT_CLOSED`), o carrinho permanece salvo, exibe a mensagem de restaurante fechado e libera o bloco de **Encomenda** (`is_preorder: true` + campo opcional de dia/horário desejado) com **aviso explícito de que o pedido pode chegar em um horário diferente do solicitado devido à demanda do restaurante** — toda encomenda nasce como `Pendente` para avaliação/confirmação do administrador, mesmo quando paga em Dinheiro ou Cartão.

- **Painel Administrativo ([html/admin.html](html/admin.html) + [js/admin.js](js/admin.js) + [css/admin.css](css/admin.css)):**
  - Acessível via link **Painel Admin** (`#linkMenuAdmin`) no menu do usuário quando `GET /users/:id` retorna `role === 'admin'` (mantido apenas em memória).
  - Barra fixa no topo para **abrir/fechar o restaurante** (`GET/PUT /store/status`), bloqueando pedidos imediatos de clientes sem impedir o administrador de criar pedidos manualmente no modal ou no PDV.
  - Aba inicial **Dashboard** (`GET /pedidos/dashboard` com filtro por período ou data específica): mostra quantidade de pedidos do dia e do período, soma total/faturamento, ticket médio, pedidos pendentes e encomendas, breakdown por formas de pagamento e ranking dos combos mais populares (em HTML/CSS puro).
  - Nova rota dedicada do **PDV v2 em Tela Cheia ([html/pdv.html](html/pdv.html) + [css/pdv.css](css/pdv.css) + [js/pdv.js](js/pdv.js))**, acessada diretamente pelo botão **`Abrir PDV (Tela Cheia)`** no Painel Admin: ocupa `100vw × 100vh` com CSS 100% isolado (sem importar `css/style.css`), barra superior `#3c3c3c` com navegação (`Pedidos / Delivery`, `Caixa`, `Mesas / Comandas`, `QR Codes`) e atalho para **Comanda (`+ Novo Pedido F2`)**. Inicia na tela **`Pedidos / Delivery`** (filtros Hoje / últimas X horas / data específica, busca, paginação e totais de pedidos/reais, com **`F6 Editar Pedido`**, reimpressão completa na lista e criação/vinculação de cliente no PDV sem telefone obrigatório).
  - **Rascunhos Automáticos no `localStorage` (`Não Confirmado`):** sempre que o atendente lança 1 ou mais itens em uma nova comanda e sai sem fechar (`ESC`, `Voltar` ou até recarregando a página com `F5`), o pedido fica salvo automaticamente em `localStorage['shima_pdv_rascunhos']` (sem armazenar dados sensíveis/PII como CPF, telefone ou senha) e aparece no topo de **`Pedidos / Delivery`** com o status **`Não Confirmado`** e filtro dedicado — sem somar no total financeiro do rodapé. O rascunho pode ser reaberto a qualquer momento via `Visualizar / Editar [F6]` e desaparece somente quando o pedido é finalizado no servidor ou quando o operador clica em **`Cancelar Rascunho`** (na tabela) ou **`Cancelar Pedido`** (no rodapé da comanda).
  - **Pagamento Exclusivo na Tela de Fechamento (`PAGAMENTO F5`), Barra Lateral Direta e Exclusão de Pedido:** todo pedido no PDV inicia com o selo visível **`Pago: Não`** no cabeçalho da comanda (e coluna `Pago?` exibindo `"Sim"` apenas quando `paid === true`); ao dar `ESC` em um pedido não finalizado, qualquer lançamento de pagamento não concluído é descartado e o pedido/rascunho permanece **`Pago: Não`** até que uma forma de pagamento seja adicionada e concluída em **`PAGAMENTO (F5)`**. Se o atendente imprimir a comanda (`Imprimir F9`) ou salvar em aberto antes do fechamento, o pedido fica como não pago (`paid: false`, `payment_method: 'Não confirmada'`), funciona mesmo com caixa fechado e imprime a forma de pagamento como **`Não confirmada`**. Ao reabrir uma comanda já paga para adicionar novos itens sem quitar a diferença na hora, o pedido volta para pagamento pendente (`paid: false`), preserva o valor já recebido no Caixa e imprime **`Não confirmada`** com a diferença pendente; ao abrir **`PAGAMENTO (F5)`**, os valores já pagos aparecem pré-carregados e **`Falta`** exibe apenas a diferença a cobrar (com alerta claro de `Caixa fechado` caso o turno não tenha sido aberto). Na Comanda (`#pdvViewComanda`), a barra lateral traz em sequência direta: **Modalidade em dropdown** (`Delivery`, `Retirada no balcão` e `Consumo na mesa`, exibindo o campo de mesa quando aplicável), **Busca de Cliente inline** logo abaixo da modalidade (atalho `F11` foca direto o campo; sempre oferece **`+ Criar novo cliente`** pré-preenchendo automaticamente o **Telefone** quando o termo for numérico/formato de telefone — mesmo parcial — ou **Nome** quando contiver letras, e exibe botão **Trocar** após vincular) e **Dropdown de Endereços do cliente** (em Delivery, listando todos os endereços cadastrados do cliente — inclusive ao reabrir rascunho ou editar pedido — mais a opção **`+ Adicionar novo endereço...`** que abre um modal rápido com ViaCEP e salva imediatamente via `POST /addresses/`). Em **`Mais Opções (F12)`**, além de taxa manual, troco e encomenda agendada, há a opção **`Excluir Pedido`** com confirmação em 2 passos no próprio modal (descarta rascunhos locais ou chama `DELETE /pedidos/:id` para pedidos salvos, estornando automaticamente o Caixa e devolvendo o estoque). O módulo **Caixa**, o **Mapa de Mesas** (com `+ Novo Pedido`, `Imprimir Comanda` e `Fechar Conta`), **Config. Mesas & QR Codes**, popover `Produtos (F3)`, Ficha Técnica, bloco de **Desconto em `R$` ou `%`** e impressão sem duplicação (`skip_auto_print: true`) seguem integrados; pressionar `ESC` desempilha modais → volta à tela inicial `Pedidos / Delivery` → retorna para `admin.html`.
  - Aba **PDV (`#tabPdv`)** integrada no `admin.html` com pedidos ativos do dia, resumo do caixa e atalho para tela cheia, mantendo o modal `#modalPdvCriarPedido` com vazamentos de `header`/`footer` do `style.css` neutralizados em [css/admin.css](css/admin.css).
  - Nova aba **Horários (`#tabHorarios`)** para ativar/desativar abertura e fechamento automáticos em Brasília (padrão `18:30`–`22:30`), marcar quais dias da semana abrem ou fecham e adicionar/remover múltiplos turnos no mesmo dia (`PUT /store/schedule`).
  - CRUD completo integrado à API: **Pedidos** (modal `#modalPedido` com **lista multi-item** e observação individual `order_items[].notes` tanto na criação quanto na edição `PUT /pedidos/:id`, badges de origem `PDV`/`Site`/`WhatsApp`, indicador visual `whatsapp_status` com erro operacional seguro, botão **Reenviar WhatsApp** com trava `enviando`, filtros por período/data/busca/histórico, modal de Impressora), **Cardápio e Imagens**, **Peças Unitárias**, **Clientes**, **Endereços** e, em desenvolvimento, **Relatos de Erro**.
  - Na tela de **Cadastro** ([html/cadastro.html](html/cadastro.html) + [app.js](app.js)), ao digitar o WhatsApp o sistema consulta `POST /auth/soft-account/check` sem vazar PII; encontrando conta criada no PDV, exibe `#blocoAtivacaoSoft` para enviar e validar código OTP pelo WhatsApp (`POST /auth/soft-account/request-otp` / `verify-otp`), pré-preenchendo nome e endereço antes do upgrade (`POST /register`). Na tela de **Login** ([html/login.html](html/login.html) + [js/login.js](js/login.js)), fluxo de **Esqueci minha senha / Ativar conta** via WhatsApp (`<dialog id="modalRecuperarSenha">`) em 2 etapas.
  - Layout responsivo calibrado para telefones (`<= 600px` / iPhone 12 `390px`): cabeçalho compacto em 1 linha, formulários em 1 coluna e abas/listas de registros com **scroll lateral interno** (`scroll-snap`) contido dentro da largura da primeira tela, sem rolagem horizontal da página.

- **Relatar Feedback de Erro — Modo Dev ([html/relatar-erro.html](html/relatar-erro.html) + [js/relatar-erro.js](js/relatar-erro.js) + [css/relatar-erro.css](css/relatar-erro.css)):**
  - Controlado pela flag `errorReportsEnabled` de `GET /app-config`: quando o backend está fora de produção (`APP_ENV=development`), `js/api.js` exibe automaticamente o botão flutuante **"Relatar erro"** (`#btnRelatarErroDev`) nas 6 telas do cliente (`index.html`, `login.html`, `cadastro.html`, `cardapio.html`, `carrinho.html`, `pagamento.html`). Em `APP_ENV=production`, o botão é ocultado e a página informa indisponibilidade.
  - Permite escolher a categoria (**Erro no WhatsApp**, **Erro com o pedido**, **Erro de cadastro** ou **Erro no login**) e registrar um relato com protocolo (`id`) próprio.
  - **Clientes logados:** informam uma única vez dispositivo móvel, tipo de conexão (`Wi-Fi`, `Dados móveis`, `Outro`) e operadora/provedor — os dados ficam salvos vinculados ao `customer_id` e são reaproveitados automaticamente nos próximos relatos, com botão **"Editar dados do aparelho"** caso troquem de celular ou operadora.
  - **Clientes deslogados** (ex.: relatando erro no cadastro ou no login): enviam os dados do aparelho + contato opcional (nome ou WhatsApp) sem exigir login.

## Regras de Arquitetura, Acessibilidade e Fluxo ([AGENTS.md](AGENTS.md))

- **Validações exclusivamente no backend:** o frontend realiza apenas máscaras/normalização, travas de interface (`enviando`), limite de `16kb` e sanitização anti-XSS/Open Redirect, exibindo mensagens seguras da API sem validar regras de negócio no navegador.
- **Acessibilidade WCAG 2.1 Nível AA:** textos normais mantêm contraste mínimo de `4,5:1`, textos grandes `3:1` e elementos não textuais (bordas de inputs/botões, ícones e indicador `:focus-visible`) mínimo de `3:1`.
- **Lint de importações (`npm run lint`):** scripts Node.js usam `require()` direto sem `path.resolve()` nem `path.join(__dirname, literal)` dentro de `require()`.
- **Uso obrigatório de `/grill-me`:** em todos os prompts, decisões técnicas e de fluxo devem ser discutidas via `/grill-me` antes da implementação.

## Sessão de 15 Minutos + Cookies `HttpOnly` (Access + Refresh)

- **Access token (15 min):** mantido **exclusivamente em memória privada** na closure de [js/api.js](js/api.js) (chaves legadas `shima_token`/`shima_token_exp` são removidas no boot) e trafegado entre páginas pelo cookie `HttpOnly; SameSite=Lax` (`shima_access_token`) com proteção anti-CSRF (`Origin`/`Sec-Fetch-Site`).
- **Refresh token:** gerado no `POST /login` e armazenado em cookie `HttpOnly; SameSite=Lax` (`shima_refresh_token`, apenas o hash SHA-256 fica na tabela `refresh_tokens` do MySQL).
- **Renovação automática e deduplicada:** [js/api.js](js/api.js) agenda renovação ~1 minuto antes de expirar, renova automaticamente via `POST /refresh` quando o cookie de 15 min expira havendo `shima_refresh_token` válido, e faz retry transparente caso alguma chamada receba `401` — sempre deduplicando chamadas simultâneas para respeitar a rotação de tokens do backend.
- **Sair / Logout:** clicar em **Sair** chama `POST /logout`, revoga o refresh token no MySQL, remove ambos os cookies `HttpOnly` (`shima_access_token` e `shima_refresh_token`) e limpa memória e `localStorage`.

## Segurança e Blindagem Frontend

- **Anti-XSS estrito:** ZERO uso de `innerHTML` em todos os scripts (cards de `/menu`, `/units`, carrinho, pagamento, menu do usuário e Painel Admin são criados com `document.createElement` + `textContent`).
- **Validação de imagens no cliente (`js/cardapio.js`):** `resolverUrlImagem` rejeita `..`, `\`, `%2e%2e`, `%5c`, arquivos não-raster (`.svg`, `.html`, rotas internas como `/logout`) e hosts privados/HTTP inseguro em produção, aceitando apenas `.jpg`, `.jpeg`, `.png`, `.webp` e `.avif`.
- **Anti-Open Redirect:** parâmetros `?redirect=` aceitam apenas páginas internas permitidas (`index.html`, `cardapio.html`, `carrinho.html`, `pagamento.html`, `admin.html`, `pdv.html`, `relatar-erro.html`, `perfil.html`) e `#âncora` simples.
- **CSP e Referrer:** todas as 10 páginas possuem `<meta http-equiv="Content-Security-Policy">` estrita (sem `'unsafe-inline'`, sem `'unsafe-eval'`) e `<meta name="referrer" content="no-referrer">`. Em produção na VPS, os cabeçalhos HTTP (`frame-ancestors 'none'`, `X-Frame-Options: DENY`, `HSTS`, `X-Content-Type-Options: nosniff`, além de `Cache-Control: no-cache` para HTML/CSS/JS via `@revalidate` / `expires -1;` para evitar scripts antigos em cache) e o bloqueio de arquivos não-públicos (`.git`, `.env*`, `Backend/`, `tests/`, `docs/`, `deploy/`, `*.md`, `package*.json`) ficam em [deploy/nginx-frontend.conf](deploy/nginx-frontend.conf) e [deploy/Caddyfile.frontend](deploy/Caddyfile.frontend), liberando explicitamente `/favicon.ico`.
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

- Na topologia unificada de VPS (backend em `/opt/SHIMA` e frontend em `/opt/Front/SHIMA`), o próprio proxy Caddy do Docker Compose (`shima-proxy`) serve `api.shimaoriental.tech`, redireciona `www.shimaoriental.tech` (`301`) para `https://shimaoriental.tech` e publica o frontend montado em somente-leitura (`${FRONTEND_ROOT:-.}:/srv/frontend:ro`), liberando exclusivamente `html/`, `css/`, `js/`, `img/` e `app.js` com cabeçalhos anti-Clickjacking e `img-src 'self' https: data:`.
- **Esteira Automática de CI/CD (`.github/workflows/deploy-frontend.yml`):** todo push em `frontend-dev` (ou em `main` após virar para produção — veja o tutorial nas primeiras linhas de [CICD.md](CICD.md)) executa `node --check` + `npm test` e faz deploy zero-downtime via SSH executando [deploy/deploy-frontend-vps.sh](deploy/deploy-frontend-vps.sh) com smoke test e rollback automático.
- Scripts automatizados em `deploy/`:
  - [deploy/deploy-frontend-vps.sh](deploy/deploy-frontend-vps.sh): atualiza `/opt/Front/SHIMA` preservando arquivos locais, valida `verificar-vps.sh` e executa rollback automático em caso de falha.
  - [deploy/integrar-vps.sh](deploy/integrar-vps.sh): preserva os segredos do `/opt/SHIMA/.env`, ajusta `FRONTEND_DOMAIN`, `FRONTEND_WWW_DOMAIN`, `FRONTEND_ROOT=/opt/Front/SHIMA` e `CORS_ORIGINS`, e reinicia a stack Docker (`docker compose down && docker compose up -d --build`) mantendo os volumes persistentes.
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
npm test                  # Roda integração + não-regressão + segurança/XSS + CI/CD + lint
npm run lint              # Valida regra de require() sem path.resolve desnecessário
npm run test:integration  # Roda apenas testes de integração (39 testes, inclui T-FE-01..T-FE-21)
npm run test:regression   # Roda apenas casos REG-001..REG-071 (71 testes)
npm run test:security     # Roda auditoria e testes SEC-001..SEC-014 (14 testes)
npm run test:cicd         # Roda testes da esteira CI/CD e tutorial de troca dev -> prod (7 testes)
npm run test:live         # Roda fluxo real contra o backend `shima` + MySQL (5 testes, inclui T-LIVE-05/06)
```

Detalhes completos em [tests.md](tests.md).
