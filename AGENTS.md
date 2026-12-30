# AGENTS.md — Frontend SHIMA (Shima Culinária Oriental)

Guia obrigatório para humanos e agentes de IA que trabalham neste repositório.

## Visão geral

Frontend estático do restaurante **Shima Culinária Oriental**, construído para integrar com a API REST do repositório irmão `shima` (branch `backend-teste`).

- **Stack obrigatória:** **APENAS HTML, CSS e JavaScript puro** (scripts clássicos via `<script src="...">`).
- **Proibido frameworks/ferramentas de build no frontend (por hora):** não adicione React, Vue, Angular, Svelte, Tailwind, Bootstrap, jQuery, TypeScript, Vite, Webpack, Babel ou bibliotecas de UI.
- **Banco/API:** toda persistência de usuário/pedidos, validação definitiva, bcrypt, JWT (`HS256`, `issuer: 'shima-api'`, 15 min, emitido em cookie `HttpOnly` `shima_access_token` e mantido apenas em memória privada no cliente), refresh token em cookie `HttpOnly` (`7d` / `30d` com rotação, revogação e proteção anti-CSRF via `Origin`/`Sec-Fetch-Site`) e CORS ficam no backend `shima` (`http://localhost:3000` / `http://127.0.0.1:3000` em desenvolvimento local e `https://api.shimaoriental.tech` em produção).

## Escopo de Repositórios e Branches Permitidos (Proibido Mexer em Produção)

- **Regra inegociável:** o agente **NÃO está habilitado** a mexer, editar arquivos, fazer checkout, merge, commit ou push no repositório/branch **`backend`** (produção) nem na branch **`main`** (produção).
- **Branches permitidas:** o agente só está autorizado a trabalhar exclusivamente em **`frontend-test`** (frontend test), **`frontend-dev`** (frontend dev) e **`backend-dev`** (backend dev).
- Antes de qualquer alteração ou operação Git, verifique sempre a branch ativa para garantir que nenhuma modificação encoste em `backend` (prod) ou `main` (prod).

## Regra Inegociável de Deploy (Proibido Deploy Automático sem Autorização Explícita)

- **Regra inegociável:** o agente **NÃO fará deploy automático** (incluindo `git push` que dispare pipelines de CI/CD para a VPS, `gh run rerun` de deploy ou execução de scripts de deploy) **sem que o usuário diga explicitamente** para que o deploy seja feito.
- Após implementar e validar localmente nos testes, aguarde sempre a autorização explícita do usuário antes de executar `push` ou acionar qualquer deploy.

## Uso Obrigatório da Skill `/grill-me` em TODOS os Prompts

- **Regra inegociável de fluxo de trabalho:** a skill **`grill-me`** DEVE ser acionada em **TODOS os prompts** antes de começar qualquer implementação neste projeto (ou na integração frontend/backend).
- Antes de escrever código, o agente deve discutir com o usuário cada decisão de arquitetura, regra de negócio, fluxo de tela, contrato de API, exceções e impactos em testes até que todas as ambiguidades sejam alinhadas em conjunto.

## Execução Obrigatória da Skill `anti-ai-slop` em TODAS as Alterações de Front-end

- **Regra inegociável de interface:** antes, durante e depois de qualquer criação ou alteração em `html/`, `css/` ou renderização/texto DOM em `js/` (e `app.js`), o agente **DEVE ler e executar** as 3 passadas de [`.agents/skills/anti-ai-slop/SKILL.md`](.agents/skills/anti-ai-slop/SKILL.md):
  1. **Passada 1 (Pré-Código):** ancorar na superfície correta do Shima (Jornada Mobile do Cliente vs Operação de Balcão do PDV), tokens reais da marca e hierarquia assimétrica motivada.
  2. **Passada 2 (Durante o Código):** bloquear integralmente os 8 *UI Smells* de *AI Slop* (gradientes roxo/aurora, *monospace eyebrows*, telemetria falsa, *card inception*, emojis em controles/títulos, *context leakage*, *copy* promocional vazia e armadilha *Tasteful AI* de 2ª ordem).
  3. **Passada 3 (Pós-Código):** validar *unhappy paths* (estados vazios acionáveis, carregamento, erro humano), *progressive disclosure*, WCAG 2.1 AA (`>= 4,5:1`), `prefers-reduced-motion`, responsividade `390px`/`1280px` e aplicar a pausa de auto-crítica (Regra de Chanel).

## Validações Sempre no Backend (Proibido Validar Regras de Negócio no Frontend)

- **Regra inegociável:** **validações de campos e regras de negócio NÃO são feitas pelo frontend**. Toda validação (campos obrigatórios, tamanho/força de senha, senhas coincidentes, dígito verificador de CPF, formato de telefone/CEP, formas de pagamento, estoque, status de pedido e permissões) deve residir exclusivamente no **backend (`shima`)** e ser integrada ao frontend via resposta HTTP (`obterMensagemErroSegura` em `js/api.js`).
- **O que permanece no frontend:**
  - Apenas formatação/máscaras de digitação e normalização leve de transporte (ex.: pontuação em `#cpf`/`#cep`, DDI `+55`, `type="button"` em botões auxiliares).
  - Controles técnicos de segurança e interface: anti-XSS (`textContent` / `createElement`), sanitização anti-Open Redirect (`validarDestinoRelativo`), anti-path-traversal em IDs de URL (`ehIdPositivo`), trava de duplo envio (`enviando`) e limite de transporte (`16kb`).
  - Exibição direta das mensagens amigáveis retornadas pela API (mapeadas em `MENSAGENS_VALIDACAO_SEGURAS` sem vazar detalhes técnicos).

## Estilo de código (claro para devs júnior, seguindo `app.js`, sem "cara de IA")

O código deste projeto precisa ser **fácil de ler, entender e manter por desenvolvedores júnior**. Siga exatamente o jeito direto já adotado em `app.js`:

1. **Comece sempre com `"use strict";`** na primeira linha (com ponto e vírgula, evitando erro de ASI antes de IIFE).
2. **Elementos do DOM em `CAIXA_ALTA`** no topo do arquivo da página:
   ```js
   const NOME = document.querySelector('#nome')
   const TELEFONE = document.querySelector('#telefone')
   const CPF = document.querySelector('#cpf')
   ```
3. **Sintaxe explícita, legível e direta (ajude quem está lendo o código):**
   - Prefira **`if / else` simples com `return` cedo** em vez de ternários aninhados, encadeamentos longos ou "truques" de uma linha só.
   - Prefira variáveis intermediárias com nomes claros em **português** (`cepAtual`, `manterConectado`, `mensagemAmigavel`) para que cada passo fique óbvio ao bater o olho.
   - Use funções simples (`function preencherEndereco(data)`, `async function cadastroCliente(evento)`, `async function fazerLogin(evento)`), `async/await`, `try/catch` e `fetch`.
   - **Prefira / Evite na prática:**
     ```js
     // Prefira: direto e fácil de depurar
     let usuario = null
     if (res.dados && res.dados.user) {
         usuario = res.dados.user
     }

     // Evite: expressões densas ou ternários encadeados
     const usuario = res?.dados?.user ? res.dados.user : res?.user ?? null
     ```
   - **Evite código com "cara de IA":**
     - NÃO crie classes wrapper (`class AuthService`, `class ApiClient`), fábricas genéricas, singletons artificiais ou camadas extras sem necessidade real.
     - NÃO escreva blocos JSDoc enormes (`@param`, `@returns`, `@throws`) em funções simples cujo nome já diz o que fazem.
     - NÃO coloque separadores decorativos (`// ======== SEÇÃO ========`) nem comentários narrando o óbvio (`// Incrementa contador`).
     - Comentários devem ser curtos, naturais e em **português**, explicando apenas o **porquê** de uma regra ou cuidado não óbvio.
4. **Scripts clássicos por responsabilidade:**
   - `js/api.js` concentra a base de integração (`API_URL` com espelhamento `localhost` / `127.0.0.1`, máscaras/normalização, access token de 15 min mantido **apenas em memória privada** na closure — limpando chaves legadas `shima_token`/`shima_token_exp` no `localStorage` — com autenticação multi-página pelo cookie `HttpOnly` `shima_access_token`, renovação automática via `POST /refresh` deduplicada, `POST /logout`, validação anti-Open Redirect, headers de segurança, tratamento seguro de mensagens e `requisicaoApi`), encapsulada em IIFE `(function () { ... })()` expondo `window.SHIMA_API`.
   - Scripts que convivem em uma mesma página (`js/sessao.js` e `js/cardapio.js`) também usam IIFE `(function () { ... })()` após `"use strict";` para evitar colisão de identificadores no escopo global.
   - `app.js` (na raiz) cuida do cadastro (`html/cadastro.html`), consulta ViaCEP preenchendo `#es` oculto (fallback `'ES'`), auto-login e redirecionamento seguro.
   - `js/login.js` cuida do login (`html/login.html`), alternância WhatsApp/CPF, envio de `rememberMe` e redirecionamento pós-login para destino validado (`cardapio.html` por padrão).
   - `js/sessao.js` cuida do menu do usuário logado no topo (`html/index.html`, `html/cardapio.html`, `html/admin.html`, `html/relatar-erro.html`), do badge dinâmico de loja aberta/fechada na `index.html` (`GET /store/status` no Hero e no rodapé, ocultado se a API falhar), sincronização via cookie `HttpOnly` `shima_access_token` e renovação automática via `POST /refresh` se expirar havendo `shima_refresh_token`, alternância entre `#btnPedirAgora` (botão dourado `"Pedir agora"` consistente tanto na Home quanto no Cardápio) e `#menuUsuario` (com **Perfil** → `perfil.html`, **Pedidos** → `perfil.html#pedidos`, **Acompanhar seu pedido** exibindo aviso `"em breve"` via `data-aviso`, `#linkMenuAdmin` em memória e **Sair**).
   - `js/perfil.js` (IIFE standalone sem `sessao.js`) opera `html/perfil.html` (cujo header contém **apenas o logo e o botão Voltar para `index.html`, sem `#menuUsuario`**), redireciona deslogados para `login.html?redirect=perfil.html`, ordena as seções como **Meus Dados** -> **Meus Pedidos** -> **Combos mais pedidos** -> **Meus Endereços**, exibe os dados cadastrais em texto simples por padrão (CPF parcialmente oculto) liberando inputs e campos de senha apenas ao clicar em **Editar dados**, gerencia endereços com a lista primeiro e modal `<dialog id="modalEnderecoPerfil">` via `GET /cep/:cep`, exibe combos mais pedidos com botão **Pedir novamente** (desabilitado como `"Indisponível"` em `stock <= 0`) e lista histórico de pedidos exibindo `order_items` e peças de `unit_items` ("Monte seu Combo") em **Itens** (com fallback parser para pedidos legados que guardavam as peças em `notes`).
   - `js/cardapio.js`, `js/carrinho.js` e `js/pagamento.js` gerenciam respectivamente o cardápio (ativando a seção do `#hash` da URL com `#promocoes`, `#entradas` e fallback legado `#bolinha_de_salmao`, marcação de itens com `stock <= 0` como `"Indisponível"` sem abertura de modal, `/menu`, `/units` respeitando `quantity_step: 5` no passo visual `+`/`-` de peças Hot, mapa local apenas com os 4 combos que possuem arquivo em `img/imagens_combos/` e fallbacks dedicados `image_yakisoba.jpg` para Yakisoba e `image_temaki.png` para Temaki, validação estrita de imagens raster `.jpg/.jpeg/.png/.webp/.avif` sem traversal/hosts privados, omissão de foto de fallback + adição direta agrupada em `Bebidas` e modal de adicionais para comidas/entradas), a revisão do carrinho (`shima_carrinho`, redirecionando clientes deslogados para `login.html?redirect=pagamento.html` ao clicar em **Ir para o pagamento**) e o envio do pedido (`POST /pedidos` com `unit_items` estruturados e `notes` limpo apenas com adicionais/observações/troco; descrições de Cartão/Dinheiro adaptadas dinamicamente para Entrega/Retirada/Consumo no local; modal de confirmação exibindo `#ID`, modalidade, pagamento, total final e link para `perfil.html#pedidos` em todos os fluxos; redireciona para `login.html?redirect=pagamento.html` em `401` preservando o carrinho; trata `403 RESTAURANT_CLOSED` preservando o carrinho, exibindo aviso de que o pedido pode chegar em horário diferente devido à demanda e liberando o envio como **Encomenda** `is_preorder: true` + `preorder_note`; Dinheiro/Cartão/Voucher auto-confirmados com loja aberta ou `Pendente` quando encomenda).
   - `js/admin.js` (IIFE após `js/sessao.js`) protege e opera `html/admin.html`, validando `role === 'admin'` em `GET /users/:id` e oferecendo controle de **abrir/fechar restaurante** (`GET/PUT /store/status`), aba inicial **Dashboard** (`GET /pedidos/dashboard` com Horário de Brasília, pagamentos e seção **Inteligência de Marketing e CRM** com 5 sub-abas — Mais Pedidos/Combos Populares, Bairros/Regionais, Peças do Monte seu Combo e Personalizações, Horários/Dias de Pico e CRM de Clientes com seletor `churn_days` e link manual seguro `wa.me`), aba **Colaboradores** (`#aba_motoboys`, com filtros padrão de período/cargo/status, cadastro de cargo + valor da diária, botão rápido de presença diária + bônus, **Tabela "A Pagar"** acumulando valores pendentes e abatendo pagamentos parciais/totais), CRUD completo para Pedidos (confirmar Pix/encomenda, alterar, cancelar, excluir e despachar via bot WhatsApp), Cardápio e Imagens (incluindo categoria `Promoções`, botões rápidos **Indisponibilizar** / **Repor estoque** e upload de foto), Peças Unitárias, Clientes (com CEP automático via `GET /cep/:cep`), Endereços (com CEP automático via `GET /cep/:cep`) e (quando `errorReportsEnabled === true` em `GET /app-config`) Relatos de Erro.
   - `js/relatar-erro.js` (IIFE após `js/sessao.js`) opera `html/relatar-erro.html` exclusivamente quando `GET /app-config` indica modo dev (`errorReportsEnabled: true`), permitindo relatos de erro (WhatsApp, Pedido, Cadastro, Login) logados (salvando/reaproveitando o perfil de dispositivo/conexão/operadora no `customer_id` com edição) ou anônimos (com contato opcional). O botão flutuante `#btnRelatarErroDev` é injetado no evento `load` por `js/api.js` nas telas do cliente apenas em modo dev.
5. **Regras de DOM e eventos:**
   - Sempre leia `.value` (nunca passe o elemento HTML no JSON).
   - Sempre chame `evento.preventDefault()` no handler de `submit`.
   - Sempre use `document.createElement` + `textContent` / `replaceChildren` para montar cards ou exibir textos — **nunca** `innerHTML`.
   - Botões que não devem enviar o formulário (ex.: "Sem número?", seletor "WhatsApp / CPF", botão do menu de usuário, botões `-`/`+`) devem declarar `type="button"` explicitamente no HTML.
   - Inputs de CPF, CEP, telefone e número da casa devem usar `type="text"` (nunca `type="number"`, pois `type="number"` quebra máscaras, remove zero à esquerda e impede `"S/N"`).

## Mensagens ao Usuário Final (Sem Erros de API/Servidor nem Dados Sensíveis)

- **Nunca exponha erros técnicos, internos da API ou do servidor na tela:**
  - Não exiba mensagens cruas de `500`/`502`/`503`, erros de SQL/Sequelize, erros de JWT, regras internas de CORS, stack traces, URLs (`localhost`), nomes de arquivos ou limites técnicos (`16kb`).
  - Em `js/api.js`, toda resposta de erro passa por `obterMensagemErroSegura(...)`:
    - Erros `400` só repassam mensagens previamente aprovadas na whitelist `MENSAGENS_VALIDACAO_SEGURAS` (ex.: CPF duplicado, telefone duplicado, senhas divergentes); qualquer outro `400` vira mensagem genérica amigável.
    - `401` sempre mostra mensagem uniforme (`"Dados de acesso inválidos. Confira suas informações e tente novamente."`) sem revelar se o CPF/telefone existe.
    - `5xx`, HTML inesperado, erro de rede (`status 0`) e `413` usam apenas mensagens amigáveis ao cliente final.
- **Nunca exponha ou persista dados sensíveis sem necessidade:**
  - Tanto o **access token (15 min)** (`shima_access_token`) quanto o **refresh token** (`shima_refresh_token`) trafegam em cookies **`HttpOnly; SameSite=Lax`** gerenciados pelo backend — **nunca** armazene access token nem refresh token no `localStorage` (o access token fica apenas em memória privada da página enquanto a aba estiver aberta).
  - Em `shima_usuario` no `localStorage`, salve **apenas** `{ id, name }`. **Nunca** salve senha, CPF, telefone, endereço, `role` ou JWT no `localStorage`.
  - Nunca use `console.log` ou `alert` com senha, token, CPF ou resposta completa de erro.

## Segurança no Frontend (Anti-XSS, Anti-Open Redirect e Proteções Obrigatórias)

- **Anti-XSS estrito:**
  - Proibido `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function` e URLs com esquema `javascript:`.
  - Proibido `<script>` inline ou handlers inline (`onclick=`, `onerror=`, etc.) nos arquivos `.html`.
- **Anti-Open Redirect:**
  - Qualquer parâmetro `?redirect=` usado após login/cadastro passa por `validarDestinoRelativo` / `resolverRedirecionamentoSeguro` em `js/api.js`, aceitando exclusivamente páginas internas permitidas (`index.html`, `cardapio.html`, `carrinho.html`, `pagamento.html`, `admin.html`, `pdv.html`, `relatar-erro.html`, `perfil.html`) com `#ancora` opcional alfanumérica (`^[a-zA-Z0-9_-]+$`).
- **CSP e Referrer:** todas as páginas em `html/` devem conter `<meta http-equiv="Content-Security-Policy" ...>` (com `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, sem `'unsafe-inline'`, sem `'unsafe-eval'`, sem wildcard `*` e sem `frame-ancestors` dentro de `<meta>`) e `<meta name="referrer" content="no-referrer">`.
- **Links externos:** todo `<a target="_blank">` (e links externos para WhatsApp) deve incluir `rel="noopener noreferrer"`.
- **Validação de entradas e origem:**
  - `resolverUrlApi` em `js/api.js` aplica whitelist estrita de origens (`https://api.shimaoriental.tech`, `http://localhost:*` ou `http://127.0.0.1:*`, sem credenciais/path/query), com fallback `https://api.shimaoriental.tech` em hosts externos; `resolverUrlImagem` em `js/cardapio.js` bloqueia `..`/`\`/`%2e%2e`/`%5c`, exige extensão raster explícita (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif` — bloqueando `.svg`/`.html`/rotas internas) e rejeita hosts privados/HTTP inseguro em produção.
  - `extrairIdUsuario` em `js/sessao.js` valida `id` com `ehIdPositivo` antes de montar `/users/${userId}` (prevenindo path traversal via JWT adulterado).
  - `buscarUsuarioSalvo` e leituras de `shima_carrinho` protegem `JSON.parse` com `try/catch` e validam estrutura esperada.
- **CORS e Headers alinhados ao backend (`shima/src/middlewares/security.js`):**
  - Envie apenas cabeçalhos permitidos em `allowedHeaders`: `'Content-Type'` e `'Authorization'`.
  - Use `mode: 'cors'`, `credentials: 'include'` e `referrerPolicy: 'no-referrer'` no `fetch` para a API (essencial para envio/recebimento do cookie `HttpOnly` de refresh).
  - Respeite o limite de `16kb` no corpo JSON antes mesmo de enviar.
  - Leia `authorization` e `RateLimit-Reset` dos `exposedHeaders` retornados pelo backend.

## Acessibilidade e Contraste Visual (WCAG 2.1 — Nível AA Obrigatório)

Toda interface CSS/HTML deste projeto deve cumprir rigorosamente os critérios de contraste **Nível AA (Padrão de mercado)**:

- **Texto normal (SC 1.4.3):** pelo menos **4,5:1** entre texto e fundo (ex.: nunca usar `#535353` em fundo escuro, nem dourado claro `#A88242` sobre `#F7F5EC`, nem regras genéricas `section:nth-of-type(...) h2` escurecendo texto sobre fundo escuro).
- **Texto grande (SC 1.4.3):** pelo menos **3:1** (fontes a partir de `18pt` / `~24px` em peso normal ou `14pt` / `~18,67px` em negrito).
- **Elementos não textuais (SC 1.4.11):** pelo menos **3:1** para ícones essenciais, bordas de inputs/botões (`--borda-controle: rgba(244, 223, 131, 0.45)`), indicadores de foco (`:focus-visible` com `--foco-visivel: #F3E2BE`) e gráficos/badges.

## Importações com `require()` e Regra de Lint (`npm run lint`)

- Em todo código Node.js deste repositório (`tests/`, `scripts/`), **todas as importações devem ser feitas diretamente com `require()`** (`require('pacote')` ou `require('./caminho-relativo.js')`).
- **Proibido usar `path.resolve(...)` ou `path.join(__dirname, 'literal')` dentro de `require()`**, bem como caminhos relativos para `node_modules`.
- Reserve `path.resolve`/`path.join` exclusivamente para operações de sistema de arquivos (`fs`, `spawnSync`, sandbox DOM) ou carga dinâmica estritamente necessária (ex.: `tests/liveBackend.test.js`, documentada na allowlist de `scripts/lint-imports.js`).
- Essa regra é validada automaticamente pelo script `scripts/lint-imports.js` (`npm run lint`) e integra o portão obrigatório `npm test`.

## Atualização Obrigatória da Documentação

- **A cada alteração de código, atualize a documentação ao final da tarefa:**
  - Atualize [README.md](README.md) sempre que mudar fluxos, telas, comportamento de segurança ou comandos.
  - Atualize [tests.md](tests.md) sempre que adicionar, alterar ou expandir testes de integração, segurança ou casos `REG-XXX`.
  - Atualize este `AGENTS.md` sempre que mudar regras, contratos, arquivos ou convenções.

## Regras Inegociáveis de Testes e Não-Regressão

1. **Nunca afrouxe testes para mascarar bugs:**
   - É proibido remover, comentar, pular (`skip`) ou enfraquecer asserções de testes existentes em `tests/`.
   - Se algum teste falhar, o código está errado — corrija a implementação, nunca o teste.
2. **Todo bug encontrado/corrigido gera um teste de regressão (`REG-XXX`):**
   - Para cada bug que acontecer ou for corrigido, crie um teste dedicado em `tests/regression.test.js` reproduzindo exatamente o cenário do bug para garantir que ele nunca volte.
   - Atualize o catálogo em `tests.md` quando adicionar novos casos `REG-XXX`.
3. **Portão obrigatório antes de concluir qualquer tarefa:**
   - `node --check` sem erros nos 10 arquivos `.js` (e `scripts/lint-imports.js`).
   - `npm run lint` sem violações (`exit code 0`).
   - `npm test` 100% verde (`exit code 0`, cobrindo integração + não-regressão + segurança/XSS + CI/CD + lint).
   - Quando a mudança envolver contrato com a API, rode também `npm run test:live` contra o backend `shima` + MySQL e confirme `exit code 0`.

## Estrutura do Projeto

```text
SHIMA/
├── AGENTS.md                 # Guia para devs júnior/IA, regras de estilo, validações no backend, anti-AI Slop e /grill-me obrigatório
├── CICD.md                   # Guia da esteira CI/CD para VPS e tutorial de troca dev -> prod nas primeiras linhas
├── README.md                 # Documentação completa do projeto frontend
├── tests.md                  # Documentação da suíte de testes e catálogo REG-001..REG-090 / T-FE-01..T-FE-47 / SEC-001..SEC-018
├── .agents/
│   └── skills/
│       └── anti-ai-slop/
│           └── SKILL.md      # Protocolo executável anti-AI Slop em 3 passadas para todas as alterações de front-end
├── .github/
│   └── workflows/
│       └── deploy-frontend.yml # Pipeline GitHub Actions (node --check + npm test -> deploy SSH na VPS)
├── favicon.ico               # Ícone multi-resolução (16/32/48/64px) servido na raiz para compatibilidade com VPS
├── .env.example              # Template de variáveis públicas de deploy (nunca versionar .env com segredos)
├── package.json              # Scripts de teste e lint usando Node.js nativo
├── app.js                    # Lógica da página de cadastro + consulta ViaCEP + auto-login
├── scripts/
│   └── lint-imports.js       # Regra de lint garantindo require() direto sem path.resolve/path.join estático
├── deploy/
│   ├── deploy-frontend-vps.sh # Deploy zero-downtime na VPS (/opt/Front/SHIMA) com smoke test e rollback automático
│   ├── nginx-frontend.conf   # Proxy/webroot Nginx endurecido para VPS (/opt/Front/SHIMA, /favicon.ico, redirect www e CSP HTTP)
│   ├── Caddyfile.frontend    # Alternativa Caddy endurecida para servir /opt/Front/SHIMA e /favicon.ico na VPS
│   ├── integrar-vps.sh       # Integra /opt/Front/SHIMA ao Caddy de /opt/SHIMA preservando segredos/volumes e reiniciando a stack
│   └── verificar-vps.sh      # Valida pós-deploy TLS, /favicon.ico, redirects 301/302, CSP, CORS e 404 em arquivos sensíveis
├── docs/                     # Documentação operacional completa (ignorada no .gitignore)
│   ├── README.md             # Índice geral e atalhos rápidos do ecossistema SHIMA
│   ├── 01-arquitetura-e-configuracoes.md # Arquitetura, sessão JWT/cookie, CORS, CSP e configurações
│   ├── 02-como-iniciar-e-ambientes.md    # Inicialização local/Docker, testes e troca production <-> dev
│   ├── 03-variaveis-env-e-chaves.md      # Geração automática/manual do .env, validações e rotação
│   └── 04-deploy-vps-e-atualizacao.md    # Subida na VPS (1 ou 2 máquinas), backups, update e rollback
├── css/
│   ├── style.css             # Estilos globais, contenção overflow-x: clip, home, menu do usuário e header mobile compartilhado
│   ├── login.css             # Estilos da tela de login, seletor WhatsApp/CPF e mensagens
│   ├── cadastro.css          # Estilos da tela de cadastro (.bloco__um / .bloco__dois / .btnSN)
│   ├── cardapio.css          # Estilos do cardápio, categorias, itens indisponíveis, modal de adicionais, barra carrinho e topo mobile
│   ├── carrinho.css          # Estilos da página do carrinho
│   ├── pagamento.css         # Estilos da tela de pagamento, bloco de encomenda (loja fechada) e modal de confirmação
│   ├── perfil.css            # Estilos da tela de perfil do cliente (dados, endereços, favoritos e pedidos)
│   ├── pdv.css               # Estilos 100% isolados (100vw x 100vh) da rota dedicada do PDV estilo Consumer sem style.css
│   └── admin.css             # Estilos do painel administrativo isolados da Home, Dashboard, status da loja, abas e listas mobile
├── html/
│   ├── index.html            # Página inicial + botão "Pedir agora" / menu usuário + seção fixa "SABORES DA CASA" + favicon
│   ├── login.html            # Login por WhatsApp ou CPF com suporte a ?redirect= e modal OTP ("Esqueci minha senha / Ativar conta")
│   ├── cadastro.html         # Cadastro visual do GitHub + ViaCEP (#es oculto) + auto-login (suporta detecção e pré-preenchimento OTP de conta silenciosa PDV em #blocoAtivacaoSoft)
│   ├── cardapio.html         # Cardápio dinâmico com aba Promoções, banner de Mesa QR (?mesa=&token=), itens indisponíveis, #hash e Monte seu Combo
│   ├── carrinho.html         # Revisão dos itens do carrinho sem innerHTML (preserva modo mesa QR sem exigir login)
│   ├── pagamento.html        # Pagamento (Dinheiro/Cartão auto-aceito vs Pix, bloco de encomenda e checkout simplificado de Mesa apenas com Nome via POST /pedidos/mesa)
│   ├── perfil.html           # Perfil do cliente (logo + Voltar, leitura/edição, Pedidos, Favoritos e Endereços com modal)
│   ├── relatar-erro.html     # Tela de relato de feedback de erro em modo desenvolvimento
│   ├── pdv.html              # Rota dedicada em tela cheia (100vw x 100vh) do PDV Pro (.pdv__topbar #3c3c3c, seletor de motoboy #pdvSelectMotoboy com pré-seleção do padrão, Pedidos / Delivery com rascunhos locais "Não Confirmado", pílula de filtro e botões Cancelar Rascunho/Pedido, Cozinha / KDS com Resumo da Bancada e Tela Cheia Cozinha, Abrir/Fechar Caixa MySQL com Conferência de Gaveta em #modalPdvFecharCaixa, Mapa de Mesas com "Imprimir Comanda" e Transferir/Juntar Mesas em #modalPdvTransferirMesa, Paleta de Comandos Ctrl+K com Modo 86 e Status da Loja em #modalPdvComandos, QR Codes SVG, Comanda com badge Pago: Não/Sim e Memória do Cliente "Repetir último pedido", barra lateral com Modalidade dropdown -> Busca de Cliente inline [F11] -> Dropdown de Endereços + modal Novo Endereço ViaCEP, popover F3, F6 Editar Pedido, Mais Opções F12 com Excluir Pedido em 2 passos, Pagamento F5/F9 com Divisão de Conta por Itens e desconto R$/% em #pdvBlocoDescontoPagamento), retornando para admin.html no ESC
│   └── admin.html            # Painel Administrativo com botão "Abrir PDV (Tela Cheia)" (pdv.html), status da loja, Dashboard (com card Taxas do Motoboy e #secaoMotoboysDashboard), aba PDV, Pedidos (multi-item no #modalPedido + seletor de motoboy #selectMotoboyModalPedidoAdmin + trava anti-duplo envio + badges origem/WhatsApp + Reenviar), Horários (turnos semanais), aba Motoboys (#tabMotoboys / #aba_motoboys + #gavetaFormMotoboy + #modalEditarMotoboy com histórico), CRUDs e modais <dialog> (#modalEditarUnidade, #modalEditarCatalogOption, #listaPecasComboModal)
├── js/
│   ├── api.js                # Config da API, máscaras, normalização +55/0055/055 (DDD 55), sessão 15 min + /refresh (com gancho aoRenovarSessao para reconectar SSE) + /logout, anti-Open Redirect, erros seguros (incluindo mapeamento específico de HTTP 409 como Caixa fechado sem mascarar como erro FK)
│   ├── login.js              # Alternância WhatsApp/CPF, rememberMe, envio do POST /login e fluxo OTP em 2 etapas (#modalRecuperarSenha)
│   ├── sessao.js             # Sessão no topo, Painel Admin condicional, links para perfil.html e logout
│   ├── cardapio.js           # Consumo seguro de /menu e /units (com as 7 fotos padrão por categoria em img/pecas/ via MAPA_IMAGENS_PECAS e prioridade para image_url cadastrada pelo Admin), Promoções, busca instantânea sem duplicar Destaques (#buscaCardapio), toast discreto de adição (#toastCardapio), botão Voltar ao topo, bloqueio stock <= 0, modo Mesa QR preservando order_id/customer_name em shima_mesa_qr, ativação por #hash, modal exclusivo de geleias do Big Hot (#modal_bighot_opcoes ocultando demais complementos) e adicionais
│   ├── carrinho.js           # Renderização segura do carrinho via createElement/textContent, stepper de etapas e confirmação em 2 cliques no "Limpar carrinho" (sem window.confirm)
│   ├── pagamento.js          # Envio autenticado POST /pedidos, stepper de etapas, total dinâmico no botão de finalizar (#btn_finalizar_texto), fluxo Dinheiro/Cartão vs Pix, encomenda (403 RESTAURANT_CLOSED) e checkout público de Mesa enviando append_to_open_order/order_id para anexar novos itens na mesma comanda aberta
│   ├── perfil.js             # Perfil do cliente em leitura/edição, modal de endereços ViaCEP, favoritos (Pedir novamente) e pedidos (incluindo order_items[].notes)
│   ├── relatar-erro.js       # Envio e edição de relatos de erro e perfil de aparelho em modo desenvolvimento
│   ├── pdv.js                # Guard admin + fluxo completo da rota dedicada PDV v2 (/html/pdv.html: cliente SSE em tempo real via GET /pedidos/stream com withCredentials: true e zero JWT na URL, pré-seleção/vínculo de motoboy via GET /couriers?active_only=true, suporte a is_paused_by_unit no catálogo/repetir pedido, pílula Ao vivo/Reconectando/Offline, alerta sonoro Web Audio com toggle em localStorage['shima_pdv_som'], toast seguro via textContent para pedidos do site/mesa, banner não destrutivo #pdvBannerComandaAtualizada protegendo comandas em edição, reconexão exponencial com renovação automática via POST /refresh em falhas consecutivas por cookie de 15 min expirado, sincronização via aoRenovarSessao e fallback leve de 30s somente quando desconectado/aba visível; Pedidos / Delivery com salvamento automático de comandas não fechadas em localStorage['shima_pdv_rascunhos'] como "Não Confirmado" sem PII, coluna Pago? usando paid === true, badge Pago: Não/Sim na comanda com descarte de pagamentos não concluídos no ESC, barra lateral com Modalidade dropdown -> Busca inline de Cliente com pré-preenchimento de telefone/nome e botão Trocar -> Dropdown de Endereços listando todos os endereços do cliente + modal Novo Endereço ViaCEP via POST /addresses/, Mais Opções F12 com Excluir Pedido em 2 passos via DELETE /pedidos/:id ou remoção de rascunho, pagamento selecionado exclusivamente em PAGAMENTO F5, F9 antes do pagamento salvando como paid:false / "Não confirmada" sem exigir caixa aberto, skip_auto_print: true quando imprime na finalização/edição para evitar comanda duplicada, trava anti-duplo-clique em .btn-imprimir-mesa, Caixa MySQL, Mapa de Mesas, QR Codes, Comanda F3/F5/F6/F9 com reprint: true na edição, preservação de endereço/frete e pré-carregamento de pagamentos anteriores/parciais na reabertura e desconto R$/% no modal de pagamento individual/agrupado) com retorno via ESC para admin.html
│   └── admin.js              # Guarda admin + status da loja + Dashboard (com Taxas do Motoboy e breakdown por motoboy) + PDV tela cheia estilo Consumer (telefone opcional no cadastro soft, impressão única F9 com skip_auto_print: true e reprint: false, pilha ESC + Enter) + #modalPedido multi-item (com trava enviandoPedidoModal contra duplo envio e seletor de motoboy) + aba Motoboys (CRUD/padrão/histórico) + pausa de peças unitárias com cascata em combos + modais #modalEditarUnidade/#modalEditarCatalogOption + aba Horários + Pedidos + busca Full-Text
├── img/                      # Imagens e logotipos do restaurante
└── tests/
    ├── runTests.js           # Orquestrador (`npm test`, `--integration`, `--regression`, `--security`, `--live`)
    ├── integration.test.js   # Fluxos ponta a ponta contra servidor HTTP espelho do backend (incluindo T-FE-01..T-FE-47)
    ├── regression.test.js    # Casos de não-regressão REG-001..REG-090
    ├── security.test.js      # Auditoria estática e testes dinâmicos (SEC-001..SEC-018)
    ├── cicd.test.js          # Testes da esteira CI/CD, deploy-frontend-vps.sh, workflow e CICD.md
    ├── liveBackend.test.js   # Integração ao vivo contra o projeto backend `shima` + MySQL (5 testes, incluindo T-LIVE-05 e fluxo T-LIVE-06)
    └── helpers/
        ├── domSandbox.js     # Sandbox DOM leve em `node:vm` com Cookie Jar HttpOnly e fetch real
        └── mockBackendServer.js # Servidor HTTP local espelhando CORS/Helmet/JWT/refresh/cardápio/loja/horários/PDV/OTP/bot
```

## Contratos com o Backend (`shima` — branch `backend-teste`)

| Rota | Método | Body / Headers | Resposta esperada |
|---|---|---|---|
| `/register` | `POST` | `Content-Type: application/json`; `{ name, password, repeatPassword, cpf, phone, address: { CEP, estado, rua, numero_casa, bairro, cidade, referencia } }` (sem pontuação em `cpf`, `phone` e `CEP`) | `201 { msg, user }` ou `400/413/429 { msg, status }` |
| `/login` | `POST` | `Content-Type: application/json`; `{ phone, password, rememberMe? }` ou `{ cpf, password, rememberMe? }` (DDI `55` normalizado no `phone`) | `200 { msg, token, user }` + header `authorization` + cookies `HttpOnly` `shima_access_token` (`15m`) e `shima_refresh_token` (`7d` ou `30d`) ou `400/401/413/429` |
| `/refresh` | `POST` | Cookie `HttpOnly` `shima_refresh_token` (`credentials: 'include'`, proteção anti-CSRF) | `200 { msg, token, user }` + renovação de `shima_access_token` e rotação de `shima_refresh_token` + header `authorization` ou `401/403/429` |
| `/logout` | `POST` | Cookies `HttpOnly` (`credentials: 'include'`, proteção anti-CSRF) | `200 { msg }` revogando refresh token no MySQL e limpando `shima_access_token` e `shima_refresh_token` |
| `/users`, `/users/:id` e `/users/:id/profile-summary` | `GET / POST / PUT / DELETE` | `Authorization: Bearer <token>` ou cookie `HttpOnly` `shima_access_token`; `GET /users/` aceita `?search=`, `?q=`, `?name=`, `?order_id=`; `DELETE /users/:id` por não-admin exige `{ currentPassword }` | `200/201` sem expor `password`; `/profile-summary` devolve `{ user, addresses, orders, favorite_combos }` |
| `/addresses` e `/addresses/:id` | `GET / POST / PUT / DELETE` | `Authorization: Bearer <token>` | `200/201` endereços do cliente (com `name`) ou todos (admin) |
| `/cep/:cep` | `GET` | Pública | `200 { CEP, cep, rua, bairro, cidade, estado, delivery }` ou `400/404` |
| `/store/status` e `/store/schedule` | `GET / PUT` | `GET` público; `PUT /store/status` e `PUT /store/schedule` admin JWT (`{ is_open, closed_message? }` / `{ auto_schedule_enabled, business_hours }`) | `200 { is_open, closed_message, auto_schedule_enabled, business_hours, manual_override_active, next_transition_at }` |
| `/store/tables`, `/store/tables/:number/qr`, `/public/mesa/:number` | `GET / PUT / POST` | `/public/mesa/:number?token=` público; gestão de mesas/QR SVG (`1..50`) e regeneração de token exclusivas `admin` | `200` status da mesa (`403`/`404` token/mesa inválidos) e `image/svg+xml` em `<img>` sem `innerHTML` |
| `/cash-register/*` | `GET / POST / DELETE` | Exclusivas `admin` (`current`, `open`, `close` aceitando `counted_cash` opcional para conferência de gaveta, `movements` aceitando `payment_method: 'iFood'` exclusivamente em `direction: 'in'`, `history`) | `200/201` saldo `cash_balance` (`Somente Dinheiro`), `total_balance` (`TUDO`), `ifood_total`, objeto `conference`, suprimento/sangria e bloqueio `409` sem caixa aberto |
| `/admin/customers/search` e `/admin/customers/soft` | `GET / POST` | `Authorization: Bearer <token>` (apenas `admin`); `GET ?q=<termo>` e `POST { name, phone?, cpf?, address? }` (telefone opcional no PDV) | `200` lista de clientes compatíveis sem expor `password`/`cpf`; `201 { customer, addresses }` ao cadastrar cliente soft no PDV |
| `/admin/orders/:id/resend-whatsapp` | `POST` | `Authorization: Bearer <token>` (apenas `admin`); `{ type?: 'confirmation'|'dispatch' }` | `200 { msg, orderId, whatsapp_status: 'sent' }` ou `400`/`503` (com mensagem clara quando bot desconectado) |
| `/auth/forgot-password`, `/auth/reset-password` e `/auth/soft-account/*` | `POST` | Públicas (`inputValidator` + rate limit OTP) | `forgot-password`/`reset-password`: OTP e redefinição de senha; `/auth/soft-account/check` (`{ hasSoftAccount }`), `request-otp` e `verify-otp` (`{ prefill: { name, address } }`) |
| `/menu`, `/menu/:id` e `/menu/:id/units` | `GET / POST / PUT / DELETE` | `GET` público (`?featured=true`, `?search=`, `?q=`); `POST/PUT/DELETE` e `PUT /menu/:id/units` admin JWT | `200/201` pratos do cardápio (incluindo `Promoções`, `stock`, `is_featured`, `linked_units`, `is_paused_by_unit`, `paused_unit_names`, `is_available`) com imagens e busca Full-Text/`#ID` |
| `/menu/:id/images` e `/menu-images/:id` | `GET / POST / PUT / DELETE` | `GET` público; escrita admin JWT (`POST /menu/:id/images/upload` aceita binário JPG/PNG/WEBP/AVIF até 5MB com validação de magic bytes e `?is_primary=true`, servindo em `/uploads/menu/...`) | `200/201` gestão de imagens, upload e `is_primary` |
| `/units`, `/units/:id` e `/units/:id/toggle` | `GET / POST / PUT / PATCH / DELETE` | `GET` público (`?include_paused=true` no Admin); `POST/PUT/DELETE` e `PATCH /units/:id/toggle` (alias `/menu/pecas/:id/toggle`) admin JWT | `200/201` peças unitárias (`Monte seu Combo`), expondo `quantity_step` (`5` para Hot, `1` para demais), `is_active`, `is_paused`, `linked_combos`; pausar propaga cascata reversível nos combos vinculados (`menu_item_units`) e emite SSE `menu.updated` |
| `/couriers`, `/couriers/:id`, `/couriers/:id/toggle` e `/couriers/:id/default` | `GET / POST / PUT / PATCH / DELETE` | Exclusivas `admin` (`GET /couriers?active_only=true`) | `200/201` CRUD de motoboys, histórico de entregas (`GET /couriers/:id`), alternância ativo/inativo, definição de motoboy padrão (`is_default`) e totais persistidos (`total_deliveries`, `total_fees_count`, `total_received_amount`) |
| `/pedidos/dashboard` | `GET` | `Authorization: Bearer <token>` (apenas `admin`); `?period=today\|7d\|30d\|all` ou `?date=YYYY-MM-DD` / `?start_date=&end_date=` | `200 { restaurant_open, today, period, payment_methods, popular_combos, popular_items, origins, order_types, daily_sales, ifood, motoboy_fees }` (Horário de Brasília; inclui entradas `iFood` de caixas fechados e taxas confirmadas de entrega por motoboy) |
| `/pedidos/stream` | `GET` | Cookie `HttpOnly` (`withCredentials: true`, sem JWT na URL) ou `Authorization: Bearer <token>` (apenas `admin`) | `200 text/event-stream` com sinais leves sem PII (`connected`, `order.created`, `order.updated`, `order.deleted`, `table.updated`, `cash_register.updated`, `store.status`, `printer.status`, `menu.updated`) e heartbeat `: ping` |
| `/pedidos`, `/pedidos/mesa` e `/pedidos/:id` | `GET / POST / PUT / DELETE` | `POST /pedidos/mesa` público para QR de mesa (`{ table_number, table_token, customer_name, order_items?, unit_items?, addons?, notes?, append_to_open_order?, order_id? }`), `POST /pedidos/mesa/:number/fechar` (`admin` + caixa aberto, aceitando `discount_type`/`discount_value`) e `POST /pedidos/mesa/:number/transferir` (`admin`, `{ target_table_number, merge? }` com `409` quando ocupada sem `merge: true`); demais exigem `Authorization: Bearer <token>`; `POST /pedidos/` e `PUT /pedidos/:id` aceitam `discount_type`/`discount_value` (`amount` ou `percent`) exclusivos `admin`, além de `is_preorder`, `scheduled_for` (obrigatório no PDV para `delivery`/`pickup`, proibido em `dine_in`, preservado na edição após o horário chegar e limpo quando `is_preorder: false`) e `preorder_note`; `GET /pedidos/` padrão "Hoje" (BRT) filtrando pela data operacional `COALESCE(scheduled_for, order_date, createdAt)` com `?scope=today\|all`, `?date=YYYY-MM-DD`, `?hours=N`, `?preorder_scope=today\|upcoming\|active\|all`, `?is_preorder=`, `?search=`, `?paid=` | `201` (baixa estoque; mesa QR nasce com `paid: false`, `whatsapp_status: 'skipped'`, `customer.phone: null`, e anexa novas rodadas na mesma comanda aberta imprimindo só os itens novos; encomendas PDV salvas em aberto via `Salvar Encomenda` nascem `Confirmado` com `paid: false` sem exigir caixa aberto e ficam fora da auto-impressão/KDS até faltarem `<= 60 min` ou serem enviadas para `Em preparo`; `reprint: false` evita duplicar pedido novo e `reprint: true` reimprime comanda completa na edição/card da mesa/lista; `discount_amount` calculado e validado no servidor preservando frete em `%`) |
| `/pedidos/:id/acompanhar-whatsapp` | `POST` | `Authorization: Bearer <token>` (dono do pedido ou admin) | `200 { msg, orderId, chatId }` disparando bot com detalhes não-sensíveis ou `400/401/403/404/503` |
| `/pedidos/:id/despachar` e `/pedidos/despachar-ultimo` | `PATCH` | `Authorization: Bearer <token>` (apenas admin) | `200 { msg, orderId, status: 'Saiu para entrega' }` + aviso ao cliente no WhatsApp ou `400/401/403/404/503` |
| `/app-config` | `GET` | Pública (`Cache-Control: no-store`) | `200 { environment, isDevelopment, errorReportsEnabled, swaggerEnabled, restaurantOpen }` |
| `/error-reports/my-device` | `GET / PUT` | `Authorization: Bearer <token>` ou cookie `HttpOnly` (ativo apenas fora de produção; `404` em `APP_ENV=production`) | `200 { deviceProfile }` / `200 { msg, deviceProfile }` (dispositivo, conexão `Wi-Fi`/`Dados móveis`/`Outro`, operadora/provedor vinculados ao `customer_id`) |
| `/error-reports` e `/error-reports/:id` | `POST / GET / PUT / DELETE` | `POST` aceita logado ou deslogado; `GET/PUT/DELETE` exclusivos `admin` (`404` em `APP_ENV=production`) | `201 { msg, report, deviceProfile }` com `id` próprio; `GET/PUT/DELETE` gestão de status (`Aberto`/`Em análise`/`Resolvido`) |

## Comandos

| Ação | Comando |
|---|---|
| Checar sintaxe JS | `node --check app.js js/api.js js/login.js js/sessao.js js/cardapio.js js/carrinho.js js/pagamento.js js/admin.js js/pdv.js js/relatar-erro.js js/perfil.js` |
| Rodar todos os testes automatizados | `npm test` |
| Rodar verificação de lint (`require()`) | `npm run lint` |
| Rodar apenas integração | `npm run test:integration` |
| Rodar apenas não-regressão | `npm run test:regression` |
| Rodar apenas segurança e anti-XSS | `npm run test:security` |
| Rodar apenas testes da esteira CI/CD | `npm run test:cicd` |
| Rodar integração ao vivo com o backend `shima` | `npm run test:live` |

EXECUTAR TODOS OS TESTES DO BACKEND E DE INTEGRAÇÃO, INCLUINDO O AGENTS.MD DO BACKEND
SEMPRE EXECUTAR SKILL /GRILL-ME

*** MAIS IMPORTANTE***
EU QUERO QUE VOCÊ ESCREVA OS TESTES ANTES DE ESCREVER O CÓDIGO, ME EXPLIQUE O QUE DEVE RETORNAR E QUAL DEVE SER O INPUT DO TESTE, SE EU APROVAR E NÓS ENTRAMOS EM ACORDO, AÍ VOCÊ ESCREVE OS TESTES E EXECUTA. DESCREVA ELE EM LINGUAGEM MAIS NATURAL NA DOCUMENTAÇÃO E SEMPRE, SEMPRE ATUALIZE A DOCUMENTAÇÃO