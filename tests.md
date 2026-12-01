# Bateria de Testes — Frontend SHIMA

Documentação da estrutura de testes em `tests/`, dos comandos disponíveis, da suíte de segurança/anti-XSS e do catálogo de casos de não-regressão.

---

## 1. Arquitetura dos Testes

Os testes rodam com módulos nativos do **Node.js** (`node:test`, `node:assert/strict`, `node:http`, `node:vm`, `node:crypto`):

```text
tests/
├── runTests.js                  # Orquestrador CLI acionado por `npm test`
├── integration.test.js          # Fluxos ponta a ponta (cadastro, login, refresh 15m, cardápio/carrinho/pagamento, admin)
├── regression.test.js           # Suíte de não-regressão (REG-001 a REG-029)
├── security.test.js             # Suíte de segurança e proteção anti-XSS/Open Redirect/Hardening (SEC-001 a SEC-008)
├── liveBackend.test.js          # Integração ao vivo contra Backend/SHIMA (ou ../shima) com Express + MySQL
└── helpers/
    ├── domSandbox.js            # Parseia os HTMLs reais, simula Cookie Jar HttpOnly/localStorage/select/fetch real
    └── mockBackendServer.js     # Espelha CORS, Helmet, JWT HS256, cookie HttpOnly, CRUD completo e stub do bot WhatsApp
```

---

## 2. Comandos Disponíveis

| Comando | O que executa | Requer backend/MySQL ativos? |
|---|---|---|
| `npm test` | `integration.test.js` + `regression.test.js` + `security.test.js` | Não |
| `npm run test:integration` | Apenas `tests/integration.test.js` | Não |
| `npm run test:regression` | Apenas `tests/regression.test.js` | Não |
| `npm run test:security` | Apenas `tests/security.test.js` | Não |
| `npm run test:live` | `tests/liveBackend.test.js` contra a API Express + MySQL real de `../shima` | Sim |
| `node ./tests/runTests.js --help` | Ajuda dos comandos | Não |

> Para rodar `npm run test:live` isolado dos registros de desenvolvimento, recomenda-se definir `DB_NAME_TEST=shima_test` com as variáveis de conexão do MySQL (`DB_HOST=127.0.0.1`, `DB_PASS`, `JWTSECRET`, `SALTROUNDS`, `CORS_ORIGINS=""`). O teste sobe uma instância efêmera de `../shima/app.js` e remove o usuário temporário ao final.

---

## 3. Cobertura de Integração (`tests/integration.test.js`)

1. **CORS e Headers de Segurança:** preflight `OPTIONS` com origem `http://127.0.0.1:5500`, `Access-Control-Allow-Credentials: true`, cabeçalhos permitidos (`Content-Type`, `Authorization`) e rejeição (`403`) de headers não autorizados.
2. **Cadastro Completo + Auto-Login:** preenche `html/cadastro.html` com máscaras, ViaCEP (`01001-000` atualizando `#es` oculto para `SP`), **"Sem número?"** (`S/N`), `#crie__senha`, envia `POST /register` sem pontuação, faz auto-login `POST /login` (recebendo token + cookie `HttpOnly`) e redireciona para `cardapio.html`.
3. **Login por WhatsApp e por CPF:** login com máscara + DDI `+55` preservando DDD `55`, modo CPF, envio de `rememberMe`, access token mantido apenas em memória + cookies `HttpOnly` (`shima_access_token` e `shima_refresh_token`) sem gravar JWT no `localStorage` e redirecionamento para `cardapio.html`.
4. **Menu de Sessão em `index.html`:** consulta `GET /users/:id`, exibe nome no botão do topo, dropdown **Perfil** / **Pedidos** / **Sair** limpando `localStorage` e revogando sessão.
5. **Tratamento Seguro de Erros HTTP e Rede:** mensagens amigáveis para `400`, `401`, `413`, `429` (`RateLimit-Reset`) e `status 0` sem vazar termos técnicos.
6. **Sessão 15 min + Refresh Token `HttpOnly` + Retry 401 + Logout:** valida expiração do JWT, renovação automática em `index.html` via `POST /refresh`, rotação do cookie `HttpOnly`, retry transparente ao receber `401` em chamada protegida e revogação definitiva em `POST /logout`.
7. **Navegação em `index.html` e Retorno Pós-Login:** links alternam entre `login.html?redirect=...` (deslogado) e `cardapio.html` / `#combos_individuais` / `#monte_seu_combo` / `#yakisoba` (logado); `?redirect=` é preservado até `cadastro.html` e seguido após login.
8. **Cardápio com `#hash`, Monte seu Combo, Carrinho e Pagamento:** abre `cardapio.html#monte_seu_combo`, valida abas e cards de `/menu` e `/units`, monta combo personalizado, salva em `shima_carrinho` e renderiza `carrinho.html` e `pagamento.html` sem usar `innerHTML`.
9. **Checkout Dinheiro vs Pix + Acompanhamento WhatsApp Bot + Link Painel Admin:** pagamento em Dinheiro cria pedido `Confirmado` com `notes` e botão **Acompanhar pedido pelo WhatsApp** (`POST /pedidos/:id/acompanhar-whatsapp`); Pix cria `Pendente` com link seguro para o restaurante sem CPF/senha; `#linkMenuAdmin` aparece apenas em memória para `role === 'admin'`.
10. **Painel Admin CRUD Completo (`html/admin.html`):** cria/edita/despacha/cancela/exclui pedidos (acionando bot no despacho e confirmação), cadastra pratos + imagens (`/menu` e `/menu/:id/images`), peças unitárias (`/units`), clientes (`/users` sem expor senha) e endereços (`/addresses`).

---

## 4. Suíte de Segurança e Anti-XSS (`tests/security.test.js`)

| ID | Cobertura | O que o teste garante |
|---|---|---|
| `SEC-001` | Auditoria estática em todos os 8 JS e 7 HTML | Proíbe `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `javascript:`, logs sensíveis, `<script>` inline, handlers `on*=` e `target="_blank"` sem `rel="noopener noreferrer"`. |
| `SEC-002` | XSS armazenado e refletido (DOM, API e ViaCEP) | Payloads XSS retornados no nome do usuário ou no ViaCEP jamais escrevem em `innerHTML` e não executam. |
| `SEC-003` | Blindagem contra vazamento de erros da API/servidor | Respostas `500`, `502`, `400`, `401`, `403`, `404` e `409` contendo SQL, Sequelize, JWT, stack trace ou CORS exibem apenas mensagens amigáveis ao usuário. |
| `SEC-004` | Minimização de dados, anti-Path Traversal, anti-Prototype Pollution e URL segura | `shima_usuario` salva apenas `{ id, name }`; `user.id` malicioso no JWT é barrado antes de qualquer `fetch`; `__proto__` no `localStorage` não polui `Object.prototype`; `SHIMA_API_URL` inválida volta ao fallback seguro. |
| `SEC-005` | CSP estrita e Referrer-Policy em todas as 7 páginas | Valida `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, ausência de `'unsafe-inline'`/`'unsafe-eval'`/wildcard/meta `frame-ancestors` e `<meta name="referrer" content="no-referrer">`. |
| `SEC-006` | Anti-Open Redirect, Stored XSS (carrinho/cardápio/pagamento/admin), isolamento do refresh token e guarda admin | Bloqueia `?redirect=` externo, `javascript:`, `../` e query/XSS; valida `shima_carrinho`, `/menu` e `admin.html` (`notes`, clientes e unidades com `_innerHTMLWrites === 0`); garante acesso negado a usuário comum em `admin.html`, ausência de `role` no `localStorage` e refresh token fora do `localStorage`. |
| `SEC-007` | Whitelist de `SHIMA_API_URL`, integridade de preços no checkout Pix e hardening VPS | Impede exfiltração de JWT via `SHIMA_API_URL` fora da whitelist; comprova que adulterar preços/nomes no `localStorage` não altera o total nem o resumo Pix gerado a partir da resposta da API; audita `deploy/nginx-frontend.conf` (`frame-ancestors 'none'`, `HSTS`, bloqueio de dotfiles). |
| `SEC-008` | Anti-CSRF em mutações por cookie e auto-exclusão `DELETE /users/:id` com `currentPassword` | Bloqueia mutação autenticada por cookie com `Sec-Fetch-Site: cross-site` (`403`); comprova que auto-exclusão por não-admin retorna `400` sem `currentPassword`, `401` com senha incorreta e `200` com senha correta limpando `shima_access_token` e `shima_refresh_token`. |

---

## 5. Política de Não-Regressão e Catálogo (`tests/regression.test.js`)

### Regras
- Nunca afrouxe ou pule (`skip`) um teste existente para fazer uma mudança passar.
- Todo bug corrigido deve ganhar imediatamente um caso `REG-XXX` reproduzindo a falha original.

### Catálogo `REG-001` a `REG-032`

| ID | Bug / Risco Prevenido | O que o teste garante |
|---|---|---|
| `REG-001` | Conversão `Number(cep)` quebrando `data.length !== 8`, perdendo zero à esquerda e faltando `.json()` no ViaCEP | `01001000` mantém zero à esquerda na URL do ViaCEP, preenche `es`/`rua`/`bairro`/`cidade` via `.json()` e trata `{ erro: true }`. |
| `REG-002` | `cadastroCliente` enviava elementos DOM (`{}`), validava `!NOME` em vez de `.value` e mantinha validações duplicadas no frontend | Campos `.value` vazios ou senhas divergentes são enviados como strings primitivas ao backend `/register`, que valida e retorna a mensagem segura exibida na tela. |
| `REG-003` | `await response.json` sem `()`, falha em respostas não-JSON e exposição de status `502` | Verifica chamada `response.json()` e trata HTML `502` sem expor código HTTP. |
| `REG-004` | `document.addEventListener('submit', ..., cadastroCliente())` disparava `POST /register` no load da página | Carregar `cadastro.html` gera zero chamadas `fetch` até haver `submit` real. |
| `REG-005` | Botão `"Sem número?"` sem `type="button"` submetia o form e `#numero` `type="number"` rejeitava `"S/N"` | `btnSemNumero.type === 'button'`, `#numero.type === 'text'`, clique alterna `"S/N"` e `readOnly` sem submeter. |
| `REG-006` | Inputs `type="number"` em `#cpf`/`#cep` quebrando zeros à esquerda e DDI `55` vs DDD `55` | Inputs usam `type="text"`, máscaras preservam zeros à esquerda, DDI `55` é normalizado sem cortar DDD `55`. |
| `REG-007` | `login.html` sem script integrado nem alternância WhatsApp/CPF | Alterna modos e nunca envia `cpf` e `phone` simultaneamente. |
| `REG-008` | Falta de CSP/Referrer nos HTMLs, risco de headers proibidos pelo CORS e uso de `innerHTML` | Todas as 7 páginas possuem CSP/Referrer válidos; `fetch` usa apenas `Content-Type`/`Authorization` com `credentials: 'include'`. |
| `REG-009` | Token expirado ou rejeitado (`401`) permanecendo preso no `localStorage` | JWT expirado ou `401` sem cookie válido limpa `localStorage` e restaura `"Pedir agora"`. |
| `REG-010` | Duplo envio durante requisição lenta e travamento se `/register` der `201` mas o auto-login falhar | Botão fica `disabled` durante envio concorrente (1 `POST /register`) e fallback redireciona para `login.html`. |
| `REG-011` | Formato real do JWT do backend (`{ user: { id, cpf, role } }`) em `sessao.js` | Lê `payload.user.id`, consulta `GET /users/:id` e exibe o nome em `index.html`. |
| `REG-012` | Vazamento de erros internos da API/servidor (SQL, Sequelize, stack trace, status `500`) | Erro `500` técnico exibe apenas mensagem amigável genérica. |
| `REG-013` | Armazenamento excessivo no `localStorage`, *path traversal* via `user.id` e *tabnabbing* em links externos | `shima_usuario` salva somente `{ id, name }`, `user.id` inválido não dispara `fetch` e `target="_blank"` usa `rel="noopener noreferrer"`. |
| `REG-014` | Quebra de ASI (`"use strict"` seguido por `(function () {`) gerando `TypeError` | `"use strict";` inicializa `window.SHIMA_API` sem erro. |
| `REG-015` | Chamadas concorrentes a `/refresh` disparando falsa detecção de reuso e sessões não revogadas no logout | Duas chamadas paralelas a `renovarToken()` geram apenas 1 `POST /refresh`; `fazerLogout()` revoga o cookie e impede reuso posterior. |
| `REG-016` | Links de cardápio estáticos em `index.html`, Open Redirect pós-login e `cardapio.html` ignorando `#hash` da URL | Links alternam com login/logout, `?redirect=//evil.com` cai em `cardapio.html` e `cardapio.html#yakisoba` abre diretamente a seção `#yakisoba`. |
| `REG-017` | Remoção visual do campo Estado no `cadastro.html` do GitHub quebrando obrigatoriedade de `address.estado` em `POST /register` | `#es` oculto (`type="hidden"`) mantém o layout do GitHub, recebe UF do ViaCEP e garante fallback `'ES'` quando o ViaCEP falha. |
| `REG-018` | Colisão de `const { requisicaoApi }` no escopo global ao carregar `sessao.js` + `cardapio.js` juntos em `cardapio.html` | IIFEs isolam `js/api.js`, `js/sessao.js` e `js/cardapio.js`, carregando `cardapio.html` sem `SyntaxError`. |
| `REG-019` | Validações duplicadas no frontend impedindo delegação integral ao backend | `login.html` e `cadastro.html` enviam os dados ao backend, que valida e retorna mensagens seguras mapeadas em `MENSAGENS_VALIDACAO_SEGURAS`. |
| `REG-020` | Redirect automático prematuro no checkout Dinheiro e perda do carrinho em erro `401`/API | Pagamento em Dinheiro cria como `Confirmado` com `#btn_acompanhar_whatsapp` sem `window.location.assign`; falha fecha o modal mantendo `shima_carrinho`. |
| `REG-021` | Colisão de escopo entre `sessao.js` e `admin.js` em `admin.html` ou falha silenciosa se bot WhatsApp estiver offline no `PUT /pedidos/:id` | IIFE isola `admin.js`, exige `role === 'admin'` via servidor e exibe `whatsappWarning` amigável preservando atualização do status no banco. |
| `REG-022` | Fallback inseguro `menu_item_id: 1` em "Monte seu Combo", adicionais sem precificação server-side e resumo Pix baseado no `localStorage` | `cardapio.js` grava `pecasComboDetalhadas` e `adicionaisDetalhados`; `pagamento.js` envia `unit_items` e `addons` sem fallback `id: 1`, bloqueia carrinho corrompido sem itens válidos e monta o link Pix exclusivamente com a resposta da API. |
| `REG-023` | `window.SHIMA_API_URL` aceitando origens arbitrárias e fallback para `http://localhost:3000` em domínios externos | Rejeita origens fora da whitelist (`https://evil.example`, `http://api.shimaoriental.tech`, URLs com path/query/credenciais) e usa `https://api.shimaoriental.tech` como padrão fora de `localhost`/`127.0.0.1`. |
| `REG-024` | Risco de exposição de `.env`/`.git`/`tests/`/`Backend/` na VPS e ausência de `frame-ancestors 'none'` via cabeçalho HTTP | Valida ausência de `dependencies` de runtime em `package.json`, `.gitignore` sem `.env`, `.env.example` sem segredos e regras de bloqueio + cabeçalhos de segurança em `deploy/nginx-frontend.conf` e `deploy/Caddyfile.frontend`. |
| `REG-025` | Exposição do access token JWT (15 min) em `localStorage` (`shima_token`) | Comprova limpeza imediata de chaves legadas `shima_token`/`shima_token_exp` no boot, manutenção do JWT exclusivamente em memória + cookie `HttpOnly` `shima_access_token` na navegação multi-página e limpeza completa no `POST /logout`. |
| `REG-026` | Imagens `.svg`/`.html`/rotas internas (`/logout`), path traversal (`..`/`\`) e hosts privados/metadata em `js/cardapio.js` | Comprova fallback para `IMAGEM_PADRAO` em URLs `.svg`, traversal, `/logout` e `169.254.169.254`, liberando apenas URLs raster válidas (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`). |
| `REG-027` | Integração VPS unificada (`/opt/SHIMA` + `/opt/SHIMA-FRONT`), preservação de segredos/volumes e alinhamento de `img-src` na CSP | Valida montagem `:ro` de `FRONTEND_ROOT`, redirect `301` de `www` para domínio raiz, `img-src 'self' https: data:`, `frame-ancestors 'none'`, bloqueio `404` em `/deploy/*` e `*.sh`, ausência de `down -v` e preservação de segredos em `deploy/integrar-vps.sh` e `deploy/verificar-vps.sh`. |
| `REG-028` | Aba `Entradas` vazia por falta de mapeamento em `MAPA_CATEGORIAS`, sufixo `(10 peças)` duplicado em `Bolinhas de Salmão (10 unidades)`, foto de sushi como fallback em `Bebidas` e abertura do modal de molhos ao adicionar bebidas | Valida aba/seção `#entradas`, redirecionamento do hash legado `#bolinha_de_salmao`, exibição de `Bolinhas de Salmão (10 unidades)` sem `(10 peças)` abrindo modal, omissão de `<img>` em `Bebidas` sem foto (e exibição normal com foto válida), adição direta agrupada (`quantidade: 2`, feedback `"Adicionado!"`) e envio de `order_items` no checkout. |
| `REG-029` | Scroll horizontal no cabeçalho do Cardápio em celulares (`iPhone 12 / 390px`) e desconfiguração do Painel Admin pelos seletores `section:nth-of-type(...)` da Home | Valida contenção global `overflow-x: clip`, estilos compartilhados de `.header__acoes` e `.container__botao--secundario`, cabeçalho compacto em 1 linha com truncamento via CSS (`text-overflow: ellipsis`) em `#nomeUsuario` sem alterar o `textContent` no JS, isolamento `.admin__main section:nth-of-type(n)` em `css/admin.css`, formulários em 1 coluna (`1fr`) e `.admin__tabs` / `.admin__lista` com scroll lateral interno contido na largura da tela (`scroll-snap`). |
| `REG-030` | Botão "Relatar erro" visível em produção ou injeção insegura de HTML na tela de feedback de erro | Comprova que todas as 6 telas do cliente carregam `js/api.js`, que `#btnRelatarErroDev` é renderizado via `createElement`/`textContent` (`_innerHTMLWrites === 0`) apenas quando `GET /app-config` retorna `errorReportsEnabled: true`, e que em produção (`errorReportsEnabled: false`) o botão permanece ausente. |
| `REG-031` | Bloqueio de acesso ao cardápio na Home deslogado, ausência do bloco de login/cadastro no topo ou falha ao exigir login no checkout | Comprova que Home e Cardápio exibem **"Já possui uma conta? Entre agora"** + **"Primeira vez? Cadastre-se"** no topo quando deslogados, que `#btnAcessarCardapio` aponta direto para `cardapio.html` e que tentar avançar ao pagamento ou finalizar pedido deslogado preserva `shima_carrinho` e redireciona para `login.html?redirect=pagamento.html`. |
| `REG-032` | Seção `DESTAQUES` da Home, fallback estático quando vazio e upload seguro de foto pelo Painel Admin | Valida presença de `DESTAQUES` e `#listaDestaques` em `index.html`, `#tabDestaques`/`#destaqueImageFile`/`#menuImageFileInput` em `admin.html`, preservação dos 3 cards padrão quando nenhum item está destacado e renderização segura sem `innerHTML`. |

---

## 6. Integração Ao Vivo (`tests/liveBackend.test.js`)

Executa ponta a ponta contra o servidor Express + MySQL do repositório `../shima`:
1. Cadastro real em `cadastro.html` (`app.js`) com auto-login `POST /login`, gravando JWT de 15 min e cookie `HttpOnly` e redirecionando para `cardapio.html`.
2. Login por WhatsApp com `rememberMe: true` recebendo cookie `shima_refresh_token`.
3. Expiração simulada do JWT de 15 min mantendo o cookie `HttpOnly`: `index.html` renova automaticamente via `POST /refresh` no backend/MySQL (rotacionando o registro na tabela `refresh_tokens`) e atualiza os links do cardápio.
4. Abertura de `cardapio.html#yakisoba` consumindo os itens reais (`/menu` e `/units`) e sessão no topo.
5. Clique em **Sair** chamando `POST /logout`, revogando o token no MySQL e confirmando erro `401` em tentativa posterior no `/refresh`.
6. Checkout real em `pagamento.html`: pedido em Dinheiro criado no MySQL como `Confirmado` com `notes` e pedido Pix criado como `Pendente`.
7. Acesso real de administrador em `index.html` (`#linkMenuAdmin` visível em memória sem salvar `role` no `localStorage`) e `admin.html` confirmando pedido Pix no MySQL (`Confirmado`), criando/limpando peça unitária em `/units` e validando o fluxo real de `GET /app-config` + envio de relato de erro em `relatar-erro.html` com persistência e limpeza no MySQL.
