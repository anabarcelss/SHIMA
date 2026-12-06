# Bateria de Testes — Frontend SHIMA

Documentação da estrutura de testes em `tests/`, dos comandos disponíveis, da suíte de segurança/anti-XSS e do catálogo de casos de não-regressão.

---

## 1. Arquitetura dos Testes

Os testes rodam com módulos nativos do **Node.js** (`node:test`, `node:assert/strict`, `node:http`, `node:vm`, `node:crypto`):

```text
tests/
├── runTests.js                  # Orquestrador CLI acionado por `npm test`
├── integration.test.js          # Fluxos ponta a ponta (18 testes: cadastro, login, refresh 15m, perfil, cardápio/carrinho/pagamento, admin, busca, modais <dialog>)
├── regression.test.js           # Suíte de não-regressão (REG-001 a REG-051)
├── security.test.js             # Suíte de segurança e proteção anti-XSS/Open Redirect/Hardening (SEC-001 a SEC-008)
├── cicd.test.js                 # Suíte da esteira CI/CD (CICD-01, CICD-07, CICD-08, CICD-09, CICD-10, CICD-11)
├── liveBackend.test.js          # Integração ao vivo contra Backend/SHIMA (ou ../shima) com Express + MySQL
└── helpers/
    ├── domSandbox.js            # Parseia os HTMLs reais, simula Cookie Jar HttpOnly/localStorage/select/fetch real
    └── mockBackendServer.js     # Espelha CORS, Helmet, JWT HS256, cookie HttpOnly, CRUD completo e stub do bot WhatsApp
```

---

## 2. Comandos Disponíveis

| Comando | O que executa | Requer backend/MySQL ativos? |
|---|---|---|
| `npm test` | `integration.test.js` + `regression.test.js` + `security.test.js` + `cicd.test.js` + `scripts/lint-imports.js` | Não |
| `npm run lint` | Apenas `scripts/lint-imports.js` (regra de `require()` sem `path.resolve` desnecessário) | Não |
| `npm run test:integration` | Apenas `tests/integration.test.js` | Não |
| `npm run test:regression` | Apenas `tests/regression.test.js` | Não |
| `npm run test:security` | Apenas `tests/security.test.js` | Não |
| `npm run test:cicd` | Apenas `tests/cicd.test.js` | Não |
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
7. **Navegação em `index.html` e Retorno Pós-Login:** botão `#btnAcessarCardapio` e os 3 cards fixos (`#cardCombinados`, `#cardMonteSeuCombo`, `#cardYakisoba`) navegam direto para `cardapio.html` e suas seções (`#combos_individuais`, `#monte_seu_combo`, `#yakisoba`) mesmo deslogado; `?redirect=` é preservado até `cadastro.html` e seguido após login.
8. **Cardápio com `#hash`, Monte seu Combo, Carrinho e Pagamento:** abre `cardapio.html#monte_seu_combo`, valida abas e cards de `/menu` e `/units`, monta combo personalizado, salva em `shima_carrinho` e renderiza `carrinho.html` e `pagamento.html` sem usar `innerHTML`.
9. **Checkout Dinheiro vs Pix + Acompanhamento WhatsApp Bot + Link Painel Admin:** pagamento em Dinheiro cria pedido `Confirmado` com `notes` e botão **Acompanhar pedido pelo WhatsApp** (`POST /pedidos/:id/acompanhar-whatsapp`); Pix cria `Pendente` com link seguro para o restaurante sem CPF/senha; `#linkMenuAdmin` aparece apenas em memória para `role === 'admin'`.
10. **Painel Admin CRUD Completo (`html/admin.html`):** cria/edita/despacha/cancela/exclui pedidos (acionando bot no despacho e confirmação), cadastra pratos + imagens (`/menu` e `/menu/:id/images`), peças unitárias (`/units`), clientes (`/users` sem expor senha) e endereços (`/addresses`).
11. **Fluxo Dev Relatar Erro (`html/relatar-erro.html`):** valida exibição de `#btnRelatarErroDev` somente quando `errorReportsEnabled: true`, persistência/edição do perfil do aparelho em `/error-reports/my-device`, envio deslogado/logado e gestão no Painel Admin.
12. **Upload de Imagem no Admin + Seção Fixa da Home (`html/admin.html` + `html/index.html`):** envia PNG válido na aba Cardápio e Imagens (`/menu/:id/images/upload`) e valida que a Home mantém os 3 cards fixos da seção `"SABORES DA CASA"` mesmo quando há itens marcados com `is_featured` na API.
13. **Perfil do Cliente (`html/perfil.html`):** garante ausência de `#menuUsuario`, botão **Voltar** para `index.html`, exibição inicial dos dados em texto simples com CPF parcial, clique em **Editar dados** para alterar e salvar o nome (`PUT /users/:id`), abertura do modal `<dialog>` de endereços com preenchimento automático de CEP (`GET /cep/:cep`), criação de endereço e clique em **"Pedir novamente"** adicionando ao `shima_carrinho` e indo para `carrinho.html`.
14. **Dashboard Admin + Loja Fechada + Encomenda:** abre a aba inicial `#aba_dashboard`, fecha o restaurante pelo Admin (`PUT /store/status`), simula pedido em Dinheiro bloqueado (`403 RESTAURANT_CLOSED`), mantém o carrinho, exibe aviso de horário variável e envia **encomenda** (`is_preorder: true`, `preorder_note`) criada como `Pendente`.
15. **Impressão Térmica no Checkout e Admin:** valida pagamento em Dinheiro com troco, configuração de papel/ETA (`PUT /impressora/config`) e disparo de cupom Cozinha/Motoboy no Painel Admin.
16. **Modalidades (`delivery` / `pickup` / `dine_in`):** valida ViaCEP inline no checkout, Retirada e Consumo no local com número da mesa entre checkout, Perfil e Painel Admin.
17. **Busca Unificada e Filtros Temporais na Aba Pedidos e Clientes (`html/admin.html`):** garante que a listagem de pedidos inicia filtrada pelo dia atual ("Hoje", BRT) ocultando pedidos antigos até marcar `"Mostrar pedidos históricos"` ou buscar por `#ID`; valida o debounce de `400ms` na digitação de `#buscaPedidos` e `#buscaClientes` (evitando requisições intermediárias antes de `400ms`), submit imediato, seleção mútua de horas (`Últimas 1h/2h/3h/6h/12h/24h` e campo personalizado em horas) vs data específica (`#filtroDataPedidos`), exibição de `Feito em: DD/MM/AAAA às HH:mm` (BRT), sugestão contextual para ativar o histórico quando a busca em "Hoje" vem vazia e limpeza completa via `#btnLimparFiltrosPedidos`.
18. **Modais `<dialog>` de Impressora e Criar/Editar Pedido com Busca Full-Text de Cardápio:** valida abertura de `#modalConfigImpressora` e `#modalPedido` via `<dialog>`, manutenção de erros `400` dentro do próprio modal (`#mensagemModalImpressora` / `#mensagemModalPedido`), fechamento automático após sucesso com atualização da lista, debounce de `550ms` em `#buscaItemPedido` exigindo `>= 3` caracteres alfabéticos ou termo numérico (`#ID`/`ID`) para consultar `GET /menu?search=...`, seleção de item da lista de sugestões com preenchimento de `#pedidoMenuItemId` e abertura de edição preenchida no clique em `Editar`.

---

## 4. Suíte de Segurança e Anti-XSS (`tests/security.test.js`)

| ID | Cobertura | O que o teste garante |
|---|---|---|
| `SEC-001` | Auditoria estática em todos os 10 JS e 9 HTML | Proíbe `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `javascript:`, logs sensíveis, `<script>` inline, handlers `on*=` e `target="_blank"` sem `rel="noopener noreferrer"`. |
| `SEC-002` | XSS armazenado e refletido (DOM, API e ViaCEP) | Payloads XSS retornados no nome do usuário ou no ViaCEP jamais escrevem em `innerHTML` e não executam. |
| `SEC-003` | Blindagem contra vazamento de erros da API/servidor | Respostas `500`, `502`, `400`, `401`, `403`, `404` e `409` contendo SQL, Sequelize, JWT, stack trace ou CORS exibem apenas mensagens amigáveis ao usuário. |
| `SEC-004` | Minimização de dados, anti-Path Traversal, anti-Prototype Pollution e URL segura | `shima_usuario` salva apenas `{ id, name }`; `user.id` malicioso no JWT é barrado antes de qualquer `fetch`; `__proto__` no `localStorage` não polui `Object.prototype`; `SHIMA_API_URL` inválida volta ao fallback seguro. |
| `SEC-005` | CSP estrita e Referrer-Policy em todas as 9 páginas | Valida `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, ausência de `'unsafe-inline'`/`'unsafe-eval'`/wildcard/meta `frame-ancestors` e `<meta name="referrer" content="no-referrer">`. |
| `SEC-006` | Anti-Open Redirect, Stored XSS (carrinho/cardápio/pagamento/admin), isolamento do refresh token e guarda admin | Bloqueia `?redirect=` externo, `javascript:`, `../` e query/XSS; valida `shima_carrinho`, `/menu` e `admin.html` (`notes`, clientes e unidades com `_innerHTMLWrites === 0`); garante acesso negado a usuário comum em `admin.html`, ausência de `role` no `localStorage` e refresh token fora do `localStorage`. |
| `SEC-007` | Whitelist de `SHIMA_API_URL`, integridade de preços no checkout Pix e hardening VPS | Impede exfiltração de JWT via `SHIMA_API_URL` fora da whitelist; comprova que adulterar preços/nomes no `localStorage` não altera o total nem o resumo Pix gerado a partir da resposta da API; audita `deploy/nginx-frontend.conf` (`frame-ancestors 'none'`, `HSTS`, bloqueio de dotfiles). |
| `SEC-008` | Anti-CSRF em mutações por cookie, auto-exclusão `DELETE /users/:id` com `currentPassword` e redirect seguro de `perfil.html` | Bloqueia mutação autenticada por cookie com `Sec-Fetch-Site: cross-site` (`403`), comprova auto-exclusão com `currentPassword` e valida que `validarDestinoRelativo` aceita `perfil.html`/`perfil.html#pedidos` bloqueando `#<script>`. |

---

## 5. Política de Não-Regressão e Catálogo (`tests/regression.test.js`)

### Regras
- Nunca afrouxe ou pule (`skip`) um teste existente para fazer uma mudança passar.
- Todo bug corrigido deve ganhar imediatamente um caso `REG-XXX` reproduzindo a falha original.

### Catálogo `REG-001` a `REG-051`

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
| `REG-027` | Integração VPS unificada (`/opt/SHIMA` + `/opt/Front/SHIMA`), preservação de segredos/volumes e alinhamento de `img-src` na CSP | Valida montagem `:ro` de `FRONTEND_ROOT`, redirect `301` de `www` para domínio raiz, `img-src 'self' https: data:`, `frame-ancestors 'none'`, bloqueio `404` em `/deploy/*` e `*.sh`, ausência de `down -v` e preservação de segredos em `deploy/integrar-vps.sh` e `deploy/verificar-vps.sh`. |
| `REG-028` | Aba `Entradas` vazia por falta de mapeamento em `MAPA_CATEGORIAS`, sufixo `(10 peças)` duplicado em `Bolinhas de Salmão (10 unidades)`, foto de sushi como fallback em `Bebidas` e abertura do modal de molhos ao adicionar bebidas | Valida aba/seção `#entradas`, redirecionamento do hash legado `#bolinha_de_salmao`, exibição de `Bolinhas de Salmão (10 unidades)` sem `(10 peças)` abrindo modal, omissão de `<img>` em `Bebidas` sem foto (e exibição normal com foto válida), adição direta agrupada (`quantidade: 2`, feedback `"Adicionado!"`) e envio de `order_items` no checkout. |
| `REG-029` | Scroll horizontal no cabeçalho do Cardápio em celulares (`iPhone 12 / 390px`) e desconfiguração do Painel Admin pelos seletores `section:nth-of-type(...)` da Home | Valida contenção global `overflow-x: clip`, estilos compartilhados de `.header__acoes` e `.container__botao--secundario`, cabeçalho compacto em 1 linha com truncamento via CSS (`text-overflow: ellipsis`) em `#nomeUsuario` sem alterar o `textContent` no JS, isolamento `.admin__main section:nth-of-type(n)` em `css/admin.css`, formulários em 1 coluna (`1fr`) e `.admin__tabs` / `.admin__lista` com scroll lateral interno contido na largura da tela (`scroll-snap`). |
| `REG-030` | Botão "Relatar erro" visível em produção ou injeção insegura de HTML na tela de feedback de erro | Comprova que todas as 6 telas do cliente carregam `js/api.js`, que `#btnRelatarErroDev` é renderizado via `createElement`/`textContent` (`_innerHTMLWrites === 0`) apenas quando `GET /app-config` retorna `errorReportsEnabled: true`, e que em produção (`errorReportsEnabled: false`) o botão permanece ausente. |
| `REG-031` | Inconsistência do botão "Pedir agora" entre Home e Cardápio ou falha ao exigir login no checkout | Comprova que tanto a Home quanto o Cardápio exibem de forma consistente o botão dourado `#btnEntrarTopo` com `"Pedir agora"` (`class="container__botao"`, sem `#btnCadastrarTopo`), `#btnAcessarCardapio` aponta direto para `cardapio.html` e tentar avançar ao pagamento ou finalizar pedido deslogado preserva `shima_carrinho` e redireciona para `login.html?redirect=pagamento.html`. |
| `REG-032` | Preservação da seção `"SABORES DA CASA"` fixa na Home e upload seguro de foto na aba Cardápio e Imagens do Admin | Valida presença de `"SABORES DA CASA"` / `"Um clássico para cada vontade."` com os 3 cards fixos (`#cardCombinados`, `#cardMonteSeuCombo`, `#cardYakisoba`) sem sobrescrita dinâmica pela API, remoção da aba `#tabDestaques` e manutenção de `#menuImageFileInput` no Admin. |
| `REG-033` | Favicon quebrado na VPS por `type="image/x-icon"` em PNG com `nosniff` ou bloqueio `404` em `/favicon.ico` | Valida a existência de `favicon.ico` na raiz, tags `<link rel="icon" type="image/png" href="../img/shima_selo_transparente.png?v=2">` + `../favicon.ico` em todas as 9 páginas HTML e liberação de `/favicon.ico` em `deploy/Caddyfile.frontend`, `deploy/nginx-frontend.conf` e `deploy/verificar-vps.sh`. |
| `REG-034` | Cardápio sem aba `Promoções` ou permitindo adicionar item com `stock: 0` ao carrinho | Abre `cardapio.html#promocoes`, confirma ativação da seção, marcação `.card--indisponivel` e botão desabilitado `"Indisponível"` em item zerado, sem abrir modal nem alterar `shima_carrinho`. |
| `REG-035` | Falta de opção rápida no Admin para zerar (`Indisponibilizar`) ou repor estoque do cardápio | Valida clique em **Indisponibilizar** (`stock` → `0`, exibindo badge `Indisponível`) e **Repor estoque** (`stock > 0`) na aba de Cardápio do Admin. |
| `REG-036` | Bug no Painel Admin em que digitar CEP nos cadastros/edições de Cliente e Endereço não preenchia o endereço automaticamente | Ao informar CEP válido em `#clienteCep` (`29055200`) e `#enderecoCep` (`29045900`), consulta `GET /cep/:cep` e preenche UF, rua, bairro e cidade automaticamente; CEP inexistente (`99999999`) mostra mensagem amigável sem vazar erro técnico. |
| `REG-037` | Acesso anônimo a `perfil.html`, presença indevida de `#menuUsuario` no cabeçalho ou links quebrados do dropdown | Confirma redirecionamento para `login.html?redirect=perfil.html` quando deslogado, ausência de `#menuUsuario`, presença exclusiva do botão **Voltar** para `index.html` e navegação de `#btnMenuPerfil` / `#btnMenuPedidos`. |
| `REG-038` | `Pedir novamente` liberado em combo com estoque zerado ou falha ao excluir endereço em `perfil.html` | Garante botão desabilitado `"Indisponível"` em combo favorito com `stock: 0` e exclusão funcional de endereço em `DELETE /addresses/:id`. |
| `REG-039` | Pagamento não oferecendo encomenda ao receber loja fechada, perdendo carrinho ou omitindo aviso de demanda | Com `storeOpen = false`, submeter pagamento exibe aviso de fechado + `#blocoEncomendaFechado` com texto sobre possível variação de horário devido à demanda do restaurante, mantendo `shima_carrinho` salvo. |
| `REG-040` | Aba inicial do Dashboard Admin oculta ou usando `innerHTML` nos indicadores | Confirma `#aba_dashboard` visível por padrão (e `#aba_pedidos` oculta), renderização dos cards de pedidos do dia, formas de pagamento e combos populares com `_innerHTMLWrites === 0`. |
| `REG-041` | Menu **Perfil** / **Pedidos** preso em cache antigo exibindo `"Perfil em breve."` ao clicar | Confirma `#btnMenuPerfil` (`href="perfil.html"`) e `#btnMenuPedidos` (`href="perfil.html#pedidos"`) convertidos para links `<a>` nativos em `index.html`, `cardapio.html`, `admin.html` e `relatar-erro.html`, ausência de `"em breve"` em `js/sessao.js` e cabeçalhos `Cache-Control: no-cache` (`@revalidate` no Caddy e `expires -1;` no Nginx) para HTML/CSS/JS na VPS. |
| `REG-042` | Dados cadastrais em `perfil.html` expostos como formulário aberto por padrão, CPF exibido inteiro na leitura, seção **Meus Endereços** antes de pedidos/favoritos e formulário de endereço inline em vez de modal | Garante a ordem **Meus Dados -> Meus Pedidos -> Combos mais pedidos -> Meus Endereços**, dados em texto simples com CPF parcialmente oculto (`***.xxx.xxx-**`) até clicar em **Editar dados**, restauração no **Cancelar** sem `PUT`, retorno à leitura ao salvar, lista de endereços antes do modal `<dialog id="modalEnderecoPerfil">` com CEP automático e erros mantidos dentro do modal. |
| `REG-043` | Race condition do ViaCEP em `app.js` sobrescrevendo mensagem de erro de validação ou endereço digitado manualmente quando a resposta atrasada chega após o submit | Simula resposta atrasada (`60ms`) de `{ erro: true }` e de sucesso do ViaCEP durante o submit imediato de `cadastro.html` (`POST /register` falhando com senha divergente/curta) e confirma que `#mensagemCadastro` mantém o erro retornado pelo backend e `#rua`/`#bairro` preservam os valores preenchidos pelo cliente. |
| `REG-044` | 8 arquivos inexistentes em `/img/imagens_combos/` gerando HTTP `404` e placeholders errados (sushi em Yakisoba) no `cardapio.html` | Garante remoção dos 8 caminhos ausentes de `MAPA_IMAGENS_COMBOS` em `js/cardapio.js`, existência física em disco de todas as imagens locais referenciadas e uso automático de `../img/image_yakisoba.jpg` para Yakisoba/promoções de Yakisoba, `../img/image_temaki.png` para Temaki e combinado padrão para os 8 combos sem foto dedicada (mantendo Bebidas sem foto genérica). |
| `REG-045` | Modal de confirmação de pedido em `pagamento.html` omitindo o número do pedido (`#ID`) e o total final visíveis na tela | Testa os 3 fluxos de conclusão (`Cartão Crédito` auto-confirmado, `Pix` em retirada no balcão e `Encomenda` com loja fechada e taxa a combinar) e garante exibição do bloco `#resumo_confirmacao_pedido` com `#ID`, modalidade, forma de pagamento, total final formatado (incluindo `a combinar`) e link `#btn_ver_pedidos_confirmacao` para `perfil.html#pedidos`. |
| `REG-046` | Peças de `"Monte seu Combo"` sendo enviadas para `Observações` em vez de `Itens` em `perfil.html` e `admin.html` | Garante que `pagamento.js` envia `unit_items` estruturados sem misturar `Peças:` em `notes` (omitindo `notes` quando não há observação/adicional/troco), que `perfil.html` e `admin.html` exibem `unit_items` em `Itens:` e que um parser de compatibilidade move peças de pedidos legados (como `#26`) de `notes` para `Itens:` preservando apenas observações/troco reais. |
| `REG-047` | Subtítulos de Cartão de Crédito, Cartão de Débito e Dinheiro em `pagamento.html` exibindo `"na entrega"` mesmo em Retirada no balcão ou Consumo no local | Ao alternar `input[name="tipo_pedido"]` entre `delivery`, `pickup` e `dine_in`, confirma adaptação imediata dos textos de Crédito/Débito (`na entrega` / `na retirada` / `no local (maquininha)`) e Dinheiro (`em espécie na entrega` / `na retirada` / `no local`). |
| `REG-048` | Ausência de indicador visual explícito de loja aberta ou fechada na página inicial (`index.html`) | Simula `GET /store/status` aberto, fechado (com `closed_message`) e com erro `500`, garantindo exibição dos badges `"Aberto agora"` e `"Fechado no momento"` com classes distintas no Hero (`#statusLojaHero`) e no rodapé (`#statusLojaRodape`), ou ocultação discreta em falha da API. |
| `REG-049` | Subtítulo `#perfilSaudacao` ilegível por baixo contraste (`1,07:1` devido à especificidade de `style.css`) e demais falhas de contraste WCAG AA | Valida especificidade maior em `css/perfil.css` garantindo texto claro sobre `#141418`, remoção de `#535353` em `.footer__login p`, dourado escuro (`>= 4,5:1`) sobre `#F7F5EC` na Home, contraste AA nos badges de loja, bordas de `input`/`select`/`textarea` `>= 3:1` (SC 1.4.11) e indicador `:focus-visible` global. |
| `REG-050` | Reintrodução de `require(path.resolve(...))`, ausência do comando `npm run lint` ou omissão das regras WCAG AA / lint nos `AGENTS.md` | Executa `node ./scripts/lint-imports.js` (`exit code 0`), valida bloqueio de `require(path.resolve(...))`, `require(path.join(__dirname, literal))` e `node_modules` preservando exceções documentadas, e verifica presença das regras de WCAG Nível AA (`4,5:1`/`3:1`, `SC 1.4.3`, `SC 1.4.11`) e `npm run lint` no `AGENTS.md`. |
| `REG-051` | Filtro de horas na aba Pedidos falhando na virada da meia-noite, resposta atrasada do modal sobrescrevendo sugestão atual ou XSS nas buscas e timestamps | Simula relógio às `01:00` BRT filtrando `"Últimas 3h"` (`?hours=3`) mantendo pedidos de `23:30` do dia anterior, garante descarte por sequência de resposta atrasada (`160ms`) em `#buscaItemPedido`, verifica bloqueio anti-XSS em `<dialog>`/sugestões (`_innerHTMLWrites === 0`) e exibe `Feito em: DD/MM/AAAA às HH:mm`. |

---

## 5.1 Suíte da Esteira CI/CD (`tests/cicd.test.js`)

Executável via `npm run test:cicd`, validando o script de deploy zero-downtime na VPS, a troca de branch `dev -> prod`, o workflow do GitHub Actions e a documentação `CICD.md`:

- **`CICD-01` (Validação estrita de branch e anti-injection):** chamar `deploy/deploy-frontend-vps.sh` com `--help`, e depois executar com `DEPLOY_BRANCH` vazio, `feature/x`, `backend-dev` ou payloads de shell injection (`frontend-dev; rm -rf /`, `$(whoami)`) → `--help` sai com `0`; toda branch inválida encerra com erro antes de rodar qualquer comando externo, preservando o `HEAD`.
- **`CICD-07` (Virada de branch `frontend-dev` → `main`):** executar o script com `DEPLOY_BRANCH=main` sobre um clone que estava em `frontend-dev` contendo arquivo local não rastreado → alterna para a branch `main` no commit de produção esperado e preserva os arquivos locais intactos.
- **`CICD-08` (Deploy zero-downtime e rollback automático no smoke test):** simular deploy em `frontend-dev` (direto e via `bash -s`) com `deploy/verificar-vps.sh` retornando `0`, e outro deploy onde o smoke test falha → no sucesso, atualiza os arquivos **sem** reiniciar containers Docker e preserva arquivos locais; na falha, encerra com erro e restaura automaticamente o commit anterior.
- **`CICD-09` (Auditoria e hardening de `.github/workflows/deploy-frontend.yml`):** verificar gatilho em `frontend-dev` e `workflow_dispatch`, `permissions: contents: read`, `concurrency` com `cancel-in-progress: false`, job `test` rodando `node --check` + `npm test`, `needs: [test]` no deploy, uso exclusivo de `secrets.*` + `known_hosts` com `StrictHostKeyChecking=yes` e ausência de interpolação insegura `${{ github.event.* }}`.
- **`CICD-10` (Contrato da documentação `CICD.md` e referências):** confirmar que `CICD.md` traz nas primeiras 45 linhas o tutorial direto de troca de `frontend-dev`/`backend-dev` para `main`/`backend`, além de explicar a esteira, secrets e rollback, com links atualizados em `README.md`, `AGENTS.md` e `tests.md`.
- **`CICD-11` (Sanitização SSH e pré-validação de `known_hosts`):** verificar em `.github/workflows/deploy-frontend.yml` a remoção de `\r`/espaços dos segredos SSH, a pré-checagem via `ssh-keygen -F` (tratando porta `22` e `[host]:porta`), a detecção diagnóstica de chave `.pub` de usuário colada por engano em `VPS_HOST_KEY` mantendo `StrictHostKeyChecking=yes`, e o comando atualizado em `CICD.md`.

---

## 6. Integração Ao Vivo (`tests/liveBackend.test.js`)

Executa ponta a ponta contra o servidor Express + MySQL real do repositório `../shima`:
1. Cadastro real em `cadastro.html` (`app.js`) com auto-login `POST /login`, gravando JWT de 15 min e cookie `HttpOnly` e redirecionando para `cardapio.html`.
2. Login por WhatsApp com `rememberMe: true` recebendo cookie `shima_refresh_token`.
3. Expiração simulada do JWT de 15 min mantendo o cookie `HttpOnly`: `index.html` renova automaticamente via `POST /refresh` no backend/MySQL (rotacionando o registro na tabela `refresh_tokens`) e atualiza os links do cardápio.
4. Abertura de `cardapio.html#yakisoba` consumindo os itens reais (`/menu` e `/units`) e sessão no topo.
5. Clique em **Sair** chamando `POST /logout`, revogando o token no MySQL e confirmando erro `401` em tentativa posterior no `/refresh`.
6. Checkout real em `pagamento.html`: pedido em Dinheiro criado no MySQL como `Confirmado` com `notes` e pedido Pix criado como `Pendente`.
7. Acesso real de administrador em `index.html` (`#linkMenuAdmin` visível em memória sem salvar `role` no `localStorage`) e `admin.html` confirmando pedido Pix no MySQL (`Confirmado`), criando/limpando peça unitária em `/units` e validando o fluxo real de `GET /app-config` + envio de relato de erro em `relatar-erro.html` com persistência e limpeza no MySQL.
8. Integração completa dos novos fluxos no MySQL real: conferência dos combos de `Promoções` em `cardapio.html#promocoes`, abertura do Dashboard Admin, fechamento real da loja (`Store_setting`), bloqueio seguido de envio de **encomenda** em Dinheiro salva como `Pendente`, e conferência do pedido + combo favorito em `perfil.html` (`GET /users/:id/profile-summary`).
9. Busca Full-Text real no MySQL via `admin.html`: listagem padrão "Hoje" ocultando pedido de 3 dias atrás até pesquisar por `#ID` ou marcar `"Mostrar pedidos históricos"`, filtro por janela em horas (`?hours=3`), busca de cliente por `#ID` da comanda em `GET /users/`, abertura do modal `<dialog id="modalPedido">` com busca real de cardápio (`GET /menu?search=...` após debounce de `550ms`) e criação real de pedido + salvamento do modal `<dialog id="modalConfigImpressora">` no MySQL.
