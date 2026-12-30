# AGENTS.md — Shimã Sushi API (SHIMA)

Guia para agentes de IA (e humanos) que trabalham neste repositório.

## Visão geral

API REST para um restaurante de sushi ("Shimã Sushi"), com CRUD de **clientes**, **itens do cardápio**, **pedidos** e notificações automáticas via **WhatsApp Web**.

- **Runtime:** Node.js (CommonJS — use `require`/`module.exports`, nunca `import`/`export`)
- **Framework:** Express 5
- **Banco:** MySQL via **Sequelize 6** (ORM) + `sequelize-cli` (migrations/seeders)
- **Auth:** `jsonwebtoken` (JWT) e `bcrypt` (hash de senha) integrados às rotas de registro, login, cardápio e pedidos
- **WhatsApp:** `whatsapp-web.js` (`github:wwebjs/whatsapp-web.js`) + `qrcode-terminal` em `src/cfg/whatsappWeb.js`
- Idioma do código: nomes em inglês; comentários, mensagens de erro e commits em **português**

## Escopo de Repositórios e Branches Permitidos (Proibido Mexer em Produção)

- **Regra inegociável:** o agente **NÃO está habilitado** a mexer, editar arquivos, fazer checkout, merge, commit ou push no repositório/branch **`backend`** (produção) nem na branch **`main`** (produção).
- **Branches permitidas:** o agente só está autorizado a trabalhar exclusivamente em **`frontend-test`** (frontend test), **`frontend-dev`** (frontend dev) e **`backend-dev`** (backend dev).
- Antes de qualquer alteração ou operação Git, verifique sempre a branch ativa para garantir que nenhuma modificação encoste em `backend` (prod) ou `main` (prod).

## Regra Inegociável de Deploy (Proibido Deploy Automático sem Autorização Explícita)

- **Regra inegociável:** o agente **NÃO fará deploy automático** (incluindo `git push` que dispare pipelines de CI/CD para a VPS, `gh run rerun` de deploy ou execução de scripts de deploy) **sem que o usuário diga explicitamente** para que o deploy seja feito.
- Após implementar e validar localmente nos testes, aguarde sempre a autorização explícita do usuário antes de executar `push` ou acionar qualquer deploy.

## Regras Inegociáveis de Testes e Não-Regressão

> **ATENÇÃO — LEIA ANTES DE QUALQUER ALTERAÇÃO:**

1. **NUNCA, EM HIPÓTESE ALGUMA, afrouxe testes para mascarar bugs (O Teste é o Ultimato):**
   - É terminantemente **proibido** alterar, afrouxar, remover asserções, comentar ou pular (`skip`) testes existentes para forçar aprovação de código quebrado.
   - **O teste é o ultimato:** se o código não passar na bateria de testes por regressão ou falha funcional, essa linha de desenvolvimento está incorreta e **NÃO irá para frente**. Corrija a implementação ou descarte a abordagem — jamais o teste.
   - **Exceção Controlada — Endurecimento de Segurança e Autorização:** quando uma rota antes pública/desprotegida ou um contrato inseguro for endurecido (ex.: adição de `tokenValidate` → `401`, autorização RBAC/anti-IDOR em `authorize.js` → `403`, vínculo de `customer_id` ao JWT, cálculo de `total_amount` no servidor, exigência de `currentPassword` para troca de email/senha ou resposta anti-enumeração `401` no `/login`), os testes existentes que dependiam do acesso sem token ou do contrato inseguro **devem ser atualizados** para enviar tokens válidos (`userToken`/`adminToken`) nos fluxos legítimos **e** incluir asserções explícitas de `401` (sem token) e `403` (acesso indevido / BOLA / não-admin), mantendo intacta toda a cobertura funcional original.
2. **Teste de Não-Regressão Automático para Cada Bug ou Vulnerabilidade Corrigida:**
   - Para **cada bug ou vulnerabilidade corrigida** neste projeto, deve ser criado **automaticamente** um teste de não-regressão correspondente (em `tests/regression.test.js` ou na suíte pertinente dentro de `tests/`) que reproduza o cenário da falha e garanta que ela nunca mais ocorra.
   - Os casos de regressão já catalogados (`REG-001` em diante) **nunca** devem ser removidos ou afrouxados.
3. **Portão Obrigatório de Continuidade (`npm run test` 100% verde):**
   - O desenvolvimento **apenas continua** (e nenhuma tarefa pode ser considerada concluída) quando **toda a suíte de testes (`npm run test`) estiver passando com sucesso total** (`exit code 0`, zero falhas).

## Comandos

| Tarefa | Comando |
|---|---|
| Instalar dependências | `npm install` |
| Subir stack Docker (MySQL + Migrate + Bot + API) | `docker compose up -d --build` (detalhes em `docker.md`) |
| Subir apenas o MySQL (Docker) | `docker compose up -d mysql` |
| Ver QR Code / logs do Bot Docker | `docker compose logs -f bot` |
| Rodar em dev (watch) | `npm run dev` → `http://0.0.0.0:3000` |
| Rodar bateria completa de testes | `npm run test` (detalhes em `tests.md`) |
| Rodar verificação de lint (`require()`) | `npm run lint` (`scripts/lint-imports.js`) |
| Rodar apenas testes da API | `npm run test:api` |
| Rodar apenas testes do Bot WhatsApp | `npm run test:bot` |
| Rodar apenas testes de não-regressão | `npm run test:regression` |
| Rodar apenas testes de validação | `npm run test:validation` |
| Rodar apenas testes de hardening de segurança (sem MySQL) | `npm run test:security` |
| Rodar apenas testes da esteira CI/CD (sem MySQL) | `npm run test:cicd` |
| Rodar apenas testes de SSE em tempo real no PDV (sem MySQL) | `npm run test:sse` |
| Rodar apenas testes de Inteligência de Marketing & CRM (sem MySQL) | `npm run test:marketing` |
| Rodar apenas testes de Colaboradores, Diárias e Tabela A Pagar (sem MySQL) | `npm run test:collaborators` |
| Enviar pedido aleatório via CLI (WhatsApp) | `npm run test:random -- <numero>` |
| Liberar pedido como Admin via CLI (WhatsApp) | `npm run test:dispatch -- <numero> [order_id]` |
| Iniciar bot do WhatsApp | `node src/cfg/whatsappWeb.js` |
| Rodar migrations | `npx sequelize-cli db:migrate` |
| Desfazer migrations | `npx sequelize-cli db:migrate:undo:all` |
| Popular dados demo | `npx sequelize-cli db:seed:all` |
| Gerar migration | `npx sequelize-cli migration:generate --name <nome>` |
| Backup e teste de restore do MySQL | `npm run db:backup`, `npm run db:restore -- <arquivo>`, `npm run db:backup:verify` |
| Ressincronizar senha root no volume MySQL | `npm run db:sync-root` |
| Seed via HTTP (script) | `npm run seed` (ver "Pendências conhecidas") |

> Valide **sempre** qualquer alteração executando `npm run test` (documentado em `tests.md`).

O `.sequelizerc` aponta o CLI para `src/config/config.js`, `src/models`, `src/migrations` e `src/seeders`.

## Estrutura

```
server.js                 # Valida env no boot e sobe o app na porta 3000 (ou PORT do .env)
app.js                    # Monta Express: rotas → handler404 → errorHandler
Dockerfile.api            # Imagem enxuta da API e do job migrate (sem Chromium)
Dockerfile.bot            # Imagem isolada do Bot WhatsApp (Chromium + tini + gosu)
docker-compose.yml        # Orquestra mysql, migrate, bot, api e caddy na rede shima-net
Caddyfile                 # Reverse proxy Caddy com HTTPS automático para api:3000
CICD.md                   # Guia de CI/CD automático para VPS e tutorial de troca dev -> prod logo no topo
docker.md                 # Documentação completa dos containers, volumes, rede e operação Docker
.github/
  workflows/
    deploy-backend.yml    # Pipeline GitHub Actions (CI MySQL + npm run test -> CD SSH VPS)
.dockerignore             # Exclusões do contexto de build Docker
.env.example              # Modelo das variáveis de ambiente necessárias (sem segredos reais)
.env.production.example   # Modelo endurecido de variáveis de ambiente para deploy em VPS
tests.md                  # Documentação completa da bateria de testes e resultados possíveis
docs/
  whatsapp-bot.md         # Documentação das funções e fluxo do bot de WhatsApp
tests/
  runTests.js             # Orquestrador da bateria executado por `npm run test`
  api.test.js             # Bateria dos endpoints HTTP da API
  whatsappBot.test.js     # Bateria funcional do bot de WhatsApp
  regression.test.js      # Suíte de não-regressão do estado atual e bugs corrigidos (REG-001..REG-100)
  inputValidation.test.js # Suíte de sanitização e validação de input
  securityHardening.test.js # Suíte de hardening de segurança, rate limit por IP/login, taxas de entrega, ViaCEP, Promoções, Desconto, OTP, storeStatus, Encomendas PDV e SSE offline sem dependência de MySQL
  cicd.test.js            # Suíte da esteira CI/CD (scripts/deploy-backend-vps.sh, workflow e CICD.md) sem dependência de MySQL
  printerIntegration.test.js # Suíte offline de impressão térmica ESC/POS, bairro na comanda da cozinha, encomendas agendadas, adições na comanda, desconto, pagamento não confirmado e anti-duplicação (PRINT-01..11, REG-065, REG-073)
  pdvSse.test.js          # Suíte offline de SSE em tempo real no PDV (SSE-01, REG-088, REG-091 e REG-092: autenticação cookie/Bearer, CORS/Helmet cross-origin, anti-PII, menu.updated, store.status automático, heartbeat, limites 10/30, rate limit skip e Caddyfile)
  marketingInsights.test.js # Suíte offline SOLID/DI de Inteligência de Marketing e CRM do Dashboard (MKT-01..06: bairros/regionais, peças Monte seu Combo, personalizações/adicionais, horários/dias de pico, CRM anti-PII e proteção anti-pool offline)
  collaborators.test.js   # Suíte offline SOLID/DI de Colaboradores, Diárias, Bônus, Taxas e Tabela A Pagar (COLAB-01..04)
  sendRandomOrder.js      # CLI executável (dev local) para sortear e enviar pedido real do DB no WhatsApp
  dispatchLastOrder.js    # CLI executável para liberar entrega como admin e notificar no WhatsApp
src/
  routes/                 # index.js agrega customer/order/printer/menuItem/menuImage/unit/address/deliveryFee/storeSetting/cashRegister/errorReport routes e monta Swagger
  docs/                   # Especificação OpenAPI 3.0.3 (swaggerSpec.js, schemas.js, paths/) e mountSwagger.js (122 rotas)
  controller/             # Controller.js (base genérica) + subclasses por entidade (inclui CashRegisterController)
  services/               # Services.js (base genérica com whitelist de campos) + subclasses (inclui OrderWhatsAppServices, CashRegisterServices, OrderDispatchLockServices, MarketingInsightsServices e CollaboratorWorkLogServices com DI)
  models/                 # Modelos Sequelize; index.js carrega todos automaticamente (inclui Store_setting, Cash_register, Cash_movement, Order_dispatch_lock)
  migrations/             # Migrations do sequelize-cli (ordem por timestamp)
  seeders/                # Dados demo (customers, menu_items com 46 itens em 8 categorias, units, orders)
  errors/                 # BaseError, NotFound (404), RequisicaoIncorreta (400), StoreClosedError (403)
  middlewares/            # errorHandler, handler404, jwToken, refreshToken, authorize (RBAC/IDOR), storeStatus (checkStoreOpenForOrder exclusivo para POST /pedidos/), inputValidator, security (createLimiter/createWriteLimiter com IPv6 /64, isenção /uploads/menu/* e isolamento admin:<id>; createLoginLimiter com chave IP+conta e resetKey no sucesso; createSessionLimiter; createAuthLimiter; createOtpLimiter)
  cfg/                    # bcryptHash.js, secretValidation.js, addonCatalog.js, bigHotCatalogUpdates.js, unitRules.js, unitCatalogUpdates.js, discountRules.js, deliveryFeeCatalog.js, viaCep.js, otpCooldown.js, storeSchedule.js, storeScheduleWatcher.js, validateEnv.js, dbAppAuth.js, botInternalAuth.js, botClient.js, printSocket.js, pdvEventBus.js, gracefulShutdown.js, whatsappWeb.js
  botApp.js               # Servidor Express interno do container Bot (/internal/*)
  botServer.js            # Bootstrap HTTP + limpeza de locks Chromium do container Bot
  config/config.js        # Config do Sequelize lendo variáveis de ambiente (.env)
scripts/
  docker-migrate.js       # Aguarda MySQL (falha rápida em 1045), roda db:migrate, provisiona shima_app e roda seeders sob demanda
  sync-mysql-root.sh      # Ressincroniza MYSQL_ROOT_PASSWORD no volume mysql-data sem apagar volumes (npm run db:sync-root)
  generateEnvSecrets.js   # Gera segredos criptográficos independentes para produção (.env VPS)
  backup-common.sh        # Helpers compartilhados de .env e execução segura via MYSQL_PWD para scripts de backup
  backup-mysql.sh         # Dump consistente gzip + SHA-256 + upload opcional S3/rclone + retenção
  restore-mysql.sh        # Validação SHA-256/gzip e restauração controlada do MySQL
  verify-backup-restore.sh# Teste automatizado ponta a ponta de backup e restore em banco temporário
  shima-backup.cron       # Template cron diário com flock para backup na VPS
  bot-entrypoint.sh       # Ajusta permissões dos volumes .wwebjs_auth/.wwebjs_cache e executa como node
  deploy-backend-vps.sh   # Deploy inteligente na VPS (backup pré-migration, rebuild seletivo e rollback automático)
  lint-imports.js         # Linter Node puro que bloqueia require(path.resolve/path.join) e caminhos para node_modules
  seedUsers.js            # Gera usuários fake via HTTP
```

## Arquitetura (camadas)

`Route → Controller → Service → Model (Sequelize)`

- **`Services`** (`src/services/Services.js`) recebe o **nome do modelo** como string (ex.: `'Customer'`) e opcionalmente `{ createFields, updateFields }` para evitar *mass assignment*. Acessa `require('../models')[modelName]`. Métodos: `getAllRegistries`, `getRegistryById`, `createRegistry`, `updateRegistry`, `deleteRegistry`.
- **`Controller`** (`src/controller/Controller.js`) recebe uma instância de service e implementa `getAll`, `getById`, `createData`, `updateData`, `deleteData`.
- Subclasses (`CustomerController`, `OrderServices`, etc.) só passam a dependência no `super(...)`. **Lógica específica de entidade deve ir em métodos novos na subclasse**, não na base.
- Rotas chamam o controller com arrow function repassando `next`:
  ```js
  routes.get("/pedidos/:id", tokenValidate, validateIdParam, requireOrderOwnerOrAdmin, (req, res, next) => orderController.getById(req, res, next));
  ```

### Endpoints atuais

| Recurso | Base / Rotas | Proteção & Regras | Modelo / Tabela |
|---|---|---|---|
| Raiz | `GET /` | Pública | — |
| Healthcheck | `GET /health` | Pública fora do rate limit (`Cache-Control: no-store`); valida `sequelize.authenticate()` (`200` / `503`) | — |
| Config pública | `GET /app-config` | Pública (`Cache-Control: no-store`); retorna flags não-sensíveis `{ environment, isDevelopment, errorReportsEnabled, swaggerEnabled, restaurantOpen }` | — |
| Status e horários da loja / Mesas QR | `GET/PUT /store/status`, `PUT /store/schedule`, `GET/PUT /store/tables`, `GET /store/tables/:number/qr`, `POST /store/tables/:number/regenerate-token`, `GET /public/mesa/:number` | `GET /store/status` e `GET /public/mesa/:number` públicos (`404` mesa fora do limite, `403` token inválido); rotas de escrita e QR SVG (`image/svg+xml` gerado localmente) exclusivas `admin` (`table_count` `1..50`) | `Store_setting` / `store_settings` |
| Caixa PDV | `GET /cash-register/current`, `POST /cash-register/open`, `POST /cash-register/close`, `POST /cash-register/movements`, `DELETE /cash-register/movements/:id`, `GET /cash-register/history` | Exclusivas `admin`; `cash_balance` (Somente Dinheiro), `total_balance` (TUDO) e `ifood_total`; suprimento (`in`, aceitando `payment_method: 'iFood'` — rejeitado `400` em saídas e consolidado em `GET /pedidos/dashboard` apenas após fechamento do caixa) e sangria (`out`); exclusão bloqueada para `type='initial'`; bloqueio `409` ao fechar conta ou cobrar no PDV sem caixa aberto; `POST /cash-register/close` aceita `counted_cash` opcional calculando `conference` (`expected_cash`, `counted_cash`, `cash_difference`, `status`: `'exact'\|'surplus'\|'shortage'`) e anexando resumo em `notes` (mantendo `{}` retrocompatível) | `Cash_register` / `cash_registers`, `Cash_movement` / `cash_movements` |
| Documentação | `GET /api-docs`, `GET /api-docs.json` | Habilitada fora de `NODE_ENV=production` ou quando `ENABLE_SWAGGER=true`; ignorada com segurança quando `swagger-ui-express` (`devDependency`) não estiver instalada | — |
| Auth | `/register`, `/login`, `/refresh`, `/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/soft-account/check`, `/auth/soft-account/request-otp`, `/auth/soft-account/verify-otp` | Públicas com `inputValidator`; `/register` faz upgrade transacional (`LOCK.UPDATE`) de conta silenciosa (`password === null`) preservando histórico/ID e sem duplicar endereço idêntico; `/login` usa `createLoginLimiter` dedicado (`LOGIN_RATE_LIMIT_MAX`, padrão `15` / 15 min) por `(IP, CPF/telefone normalizado)` que **zera completamente o contador (`resetKey`) ao autenticar com sucesso (`200 OK`)** e aplica teto secundário por IP (`3×`, ignorando sucessos) contra *password spraying* e *self-login bypass*, responde `401` uniforme (anti-enumeração, inclusive para `password === null`) e emite cookies `HttpOnly` (`shima_access_token` 15m e `shima_refresh_token` 7d/30d); `/refresh` e `/logout` usam `createSessionLimiter` dedicado (`SESSION_RATE_LIMIT_MAX`, padrão `60` / 15 min por IP) + anti-CSRF; `/auth/forgot-password` e `/auth/soft-account/request-otp` aplicam `createOtpLimiter` (`5` / 15 min) + cooldown de 60s; `/auth/soft-account/check` retorna apenas `{ hasSoftAccount }` (zero PII) e `/verify-otp` libera `prefill` (`name` + `address`) somente após validar o OTP; `/auth/reset-password` valida SHA-256 timing-safe com limite de 5 tentativas e revoga refresh tokens | `Customer` / `customers`, `Refresh_token` / `refresh_tokens` |
| Clientes | `POST /users/`, `GET /users/`, `GET /admin/customers/search`, `POST /admin/customers/soft`, `GET /users/:id/profile-summary`, `GET/PUT/DELETE /users/:id` | `POST /users/` é alias público de `/register`; demais exigem `tokenValidate`; `GET /users/`, `GET /admin/customers/search` e `POST /admin/customers/soft` apenas `admin` (cria cliente soft no PDV apenas com `name`, sendo `phone`, CPF e endereço opcionais); `/:id` e `/:id/profile-summary` exigem dono ou `admin`; alterar CPF/telefone/senha e auto-excluir exigem `currentPassword` (exceto `admin`) e revogam refresh tokens | `Customer` / `Admin` / `customers` |
| Endereços | `GET/POST /addresses/`, `GET/PUT/DELETE /addresses/:id` | `tokenValidate` em todas; o cliente pode cadastrar múltiplos endereços dando um nome/apelido (`name`, aliases `apelido`/`label`, padrão `'Principal'`) além de `CEP`, `estado`, `rua`, `numero_casa`, `bairro`, `cidade` e `referencia`; se omitir `rua`/`bairro`/`cidade`/`estado` junto a `CEP` + `numero_casa`, o servidor consulta o ViaCEP automaticamente; `GET /addresses/` filtra pelo usuário autenticado (exceto `admin`); `/:id` exige dono ou `admin` (`requireAddressOwnerOrAdmin`, retornando `403` uniforme anti-oracle para não-admin), propaga `customer_id: authUser.id` no `WHERE` de `update`/`destroy` (anti-TOCTOU) e sincroniza resumo em `customers.address` | `Address` / `addresses` |
| CEP (ViaCEP) | `GET /cep/:cep` | Pública com `validateCepParam`; consulta obrigatoriamente o ViaCEP (`https://viacep.com.br/ws/{cep}/json/`) via `src/cfg/viaCep.js` (`400` CEP inválido, `404` inexistente, `503` indisponível) e cruza cidade + bairro com `cities`/`delivery_fees` devolvendo endereço sanitizado e o objeto `delivery` (taxa/região ou `to_be_arranged: true`) | `City` / `cities`, `Delivery_fee` / `delivery_fees` |
| Taxas de entrega | `GET /delivery-fees/cities`, `GET /delivery-fees/` (`?cidade=`, `?bairro=`, `?regiao=`), `GET /delivery-fees/:id`, `POST/PUT/DELETE /delivery-fees/` | `GET` público (`cities` antes de `/:id`; suporta filtros e paginação); escrita exclusiva `admin` (`requireRole('admin')`); migration inicial cria `Vitória/ES` com os 80 bairros das 9 regionais e `Vila Velha/ES` vazia para cadastro manual futuro; índice único `(city_id, normalized_neighborhood)` isola cidades homônimas e normaliza acentos/apóstrofos/prefixos | `City` / `cities`, `Delivery_fee` / `delivery_fees` |
| Itens do cardápio | `GET /menu/` (`?featured=true`, `?search=`, `?q=`), `GET /menu/:id`, `GET /menu/:id/images`, `POST /menu/`, `POST /menu/:id/images`, `POST /menu/:id/images/upload`, `PUT/DELETE /menu/:id` | `GET` público (`/:id` com `validateIdParam`; `GET /menu/` suporta `?featured=true` ordenado por `featured_order ASC, id ASC`, `?search=`/`?q=` com Full-Text em `ft_menu_items_search` ordenado por relevância ou `#id`/`id`, e inclui `images` ordenadas por `is_primary DESC, id ASC`); suporta `is_featured`/`featured_order` para Destaques da Home; `POST /menu/:id/images/upload` recebe binário JPG/PNG/WEBP/AVIF (até 5MB, validado por magic bytes reais) gravando em `/uploads/menu/<uuid>.<ext>` (volume persistente `uploads_data`); escrita exclusiva para `admin` (`requireRole('admin')`) + validação de input; `PUT /menu/:id` emite evento SSE `menu.updated` (`{ menuItemId, stock, action }`) sem PII para sincronizar o Modo "86" em todas as abas do PDV | `Menu_item` / `menu_items`, `Menu_image` / `menu_images` |
| Imagens do cardápio | `GET /menu-images/` (`?menu_item_id=`), `GET /menu-images/:id`, `POST /menu-images/`, `PUT/DELETE /menu-images/:id` | `GET` público (`/:id` com `validateIdParam`); escrita exclusiva para `admin` (`requireRole('admin')`) + validação estrita de URL (extensão raster `.jpg/.jpeg/.png/.webp/.avif`, sem `.svg`/traversal e exigindo `https://` sem hosts privados em `APP_ENV=production`); define primeira imagem como `is_primary: true` e promove a mais antiga restante ao remover/desmarcar a principal | `Menu_image` / `menu_images` |
| Peças unitárias | `GET /menu/pecas` e `GET /units/` (`?category=` / `?categoria=`), `GET /menu/pecas/:id` e `GET /units/:id`, `POST /menu/pecas` e `POST /units/`, `PUT/DELETE /menu/pecas/:id` e `PUT/DELETE /units/:id` | `/menu/pecas*` registradas antes de `/menu/:id` em `menuItemRoutes.js`; `GET` público (`/:id` com `validateIdParam`) expondo campo virtual `quantity_step` (`5` para peças Hot, `1` para as demais); escrita exclusiva para `admin` (`requireRole('admin')`); aceita `category`/`name`/`price` e aliases `categoria`/`nome`/`preco` com `inputValidator` | `Unit` / `units` |
| Pedidos | `GET /pedidos/dashboard`, `GET /pedidos/stream`, `POST /pedidos/mesa`, `POST /pedidos/mesa/:number/fechar`, `POST /pedidos/mesa/:number/transferir`, `POST/GET /pedidos/`, `GET/PUT/DELETE /pedidos/:id`, `POST /pedidos/:id/acompanhar-whatsapp`, `POST /admin/orders/:id/resend-whatsapp`, `PATCH /pedidos/despachar-ultimo`, `PATCH /pedidos/:id/despachar` | `GET /pedidos/stream` (registrada antes de `/pedidos/:id`, fora do rate limit geral e com `flush_interval -1` sem compressão no `Caddyfile`) abre stream SSE (`text/event-stream`) exclusivo `admin` autenticado por cookie `HttpOnly` ou `Bearer`, gerenciado por `src/cfg/pdvEventBus.js` (limites de 10 conexões por admin e 30 globais, heartbeat `: ping` a cada 25s, encerramento limpo no `gracefulShutdown` e eventos leves sem PII: `connected`, `order.created`, `order.updated`, `order.deleted`, `table.updated`, `cash_register.updated`, `store.status`, `printer.status`, `menu.updated`); `POST /pedidos/mesa/:number/transferir` (exclusivo `admin`, transação `LOCK.UPDATE`) move ou junta (`merge: true`) todos os pedidos abertos da mesa para `target_table_number` (`400` mesma mesa/fora de `1..table_count`, `404` origem vazia, `409` destino ocupado sem `merge: true`) emitindo SSE `table.updated`; `POST /pedidos/mesa` é público para pedidos QR na mesa apenas com nome (sem login JWT nem telefone, validando `table_token` e loja aberta, nascendo com `paid: false` e `payment_method: 'Não confirmada'`) e, quando enviado com `append_to_open_order: true` ou `order_id`, anexa os novos itens na mesma comanda aberta (`paid: false`, `LOCK.UPDATE`) imprimindo automaticamente 1 via `kitchen` só dos itens adicionados (`isAddition: true`); pedidos PDV criados/impressos antes do pagamento nascem com `paid: false` e `payment_method: 'Não confirmada'` (sem exigir caixa aberto); `GET /pedidos/:id` retorna `Customer.addresses` (todos os endereços do cliente sem expor `password`/`cpf`/`reset_*`) para popular o dropdown de endereços ao editar no PDV; `DELETE /pedidos/:id` (exclusivo `admin`) executa em transação com `LOCK.UPDATE` estornando primeiro as movimentações de Caixa (`reverseOrderMovements` antes do `ON DELETE SET NULL`), devolvendo o estoque dos itens se `status !== 'Cancelado'` e removendo o pedido; `PUT /pedidos/:id` aceita `order_items`, `unit_items`, `addons`, dispara impressão automática de adição quando novos itens são incluídos, volta `paid` para `false` (`payment_method: 'Não confirmada'`) quando novos itens são adicionados a uma comanda já paga sem quitar a diferença (preservando o valor já pago no Caixa) e, ao quitar/recobrar no fechamento (`paid: true`), exige caixa aberto (`409` se fechado), estorna movimentações anteriores (`is_reversed: true`) e lança o novo total consolidado no Caixa sem duplicação; na impressão térmica (`PrintServices`), toda comanda não paga ou com saldo pendente imprime `payment_method: 'Não confirmada'` (e destaca `Pagamento pendente: falta R$ X,XX (já pago R$ Y,YY)` quando parcial); reimpressão manual (`POST /pedidos/:id/imprimir` com `reprint: true`) imprime a comanda completa consolidada; `POST /pedidos/` e `PUT /pedidos/:id` aceitam `skip_auto_print: true` (exclusivo `admin`) quando o PDV já vai disparar `POST /pedidos/:id/imprimir` na sequência (eliminando dupla impressão em finalização/edição), e timeout de `waitAckMs` em `PrintServices` mantém o lock `in_progress` sem liberar reimpressão duplicada; `POST /pedidos/`, `PUT /pedidos/:id` e `POST /pedidos/mesa/:number/fechar` aceitam desconto exclusivo para `admin` em `R$` (`discount_type: 'amount'`) ou `%` (`discount_type: 'percent'`, aplicado apenas sobre o subtotal dos itens sem reduzir `delivery_fee`, piso líquido `R$ 0,01`, bloqueando não-admin com `403`); `POST /pedidos/mesa/:number/fechar` (`admin`) exige caixa aberto (`409`); demais exigem `tokenValidate`; `whatsapp_status` inclui `'skipped'` quando sem telefone, `order_dispatch_locks` (bloqueando `in_progress` no canal `whatsapp` inclusive para reenvios manuais concorrentes e verificado em `/acompanhar-whatsapp`) soma-se à deduplicação em memória no serviço/bot (`whatsappWeb.js`, inclusive após timeout `504` ambíguo) garantindo no máximo 1 confirmação por pedido | `Order` / `orders`, `Order_item` / `order_items`, `Order_dispatch_lock` / `order_dispatch_locks` |
| Relatos de Erro (Dev) | `GET/PUT /error-reports/my-device`, `POST/GET /error-reports/`, `GET/PUT/DELETE /error-reports/:id` | Ativas apenas fora de produção (`requireErrorReportsEnabled` retorna `404` em `APP_ENV=production`); `my-device` exige `tokenValidate` e salva perfil 1:1 (`device_type`, `connection_type`, `carrier_or_provider`) por `customer_id`; `POST /error-reports/` usa `optionalTokenValidate` (logado reutiliza/salva perfil e gera novo `id`; deslogado aceita `contact_info` opcional); `GET/PUT/DELETE` exclusivos `admin` sem expor `password`/`cpf` | `Customer_device_profile` / `customer_device_profiles`, `Error_report` / `error_reports` |

### Modelos e relações

- `Customer` (e subclasse `Admin` com `role: 'admin'`): name, password (nullable para conta silenciosa PDV), cpf (nullable + `UNIQUE`), email, address, phone, role, `reset_code_hash`, `reset_expires_at`, `reset_attempts`, `reset_requested_at` — `hasMany Order` (`customer_id`, alias `customerOrders`) e `hasMany Address` (`customer_id`, alias `addresses`)
- `Address`: customer_id (`ON DELETE CASCADE`), name (`defaultValue: 'Principal'`), CEP, estado, rua, numero_casa, bairro, cidade, referencia — `belongsTo Customer` (`as: 'customer'`) e `hasMany Order` (`address_id`, `as: 'orders'`)
- `City`: name, normalized_name, state (`defaultValue: 'ES'`) — `hasMany Delivery_fee` (`city_id`, `as: 'deliveryFees'`)
- `Delivery_fee`: city_id (`ON DELETE RESTRICT`), neighborhood, normalized_neighborhood, region, fee (`DECIMAL(10,2)` convertido em `Number`) — `belongsTo City` (`as: 'city'`)
- `Menu_item`: name, category (8 categorias incluindo `Promoções`), ingredients, price, description, quantity, stock, is_featured, featured_order — `hasMany Order` (`order_items_id`), `hasMany Order_item` (`menu_item_id`, alias `orderItems`) e `hasMany Menu_image` (`menu_item_id`, alias `images`)
- `Menu_image`: menu_item_id (`ON DELETE CASCADE`), url, is_primary — `belongsTo Menu_item` (`menu_item_id`, alias `menuItem`)
- `Store_setting`: is_open (`BOOLEAN`, padrão `true`), closed_message (`STRING(255)`), auto_schedule_enabled (`BOOLEAN`, padrão `true`), business_hours (`JSON`, padrão 7 dias `18:30`–`22:30`), manual_override_until (`DATE`), table_count (`INTEGER`, padrão `10`), table_tokens (`JSON`) — estado persistido, agenda semanal e configuração de mesas/QR Codes do restaurante (`id = 1`)
- `Unit`: category, name, price, is_active, image_url — 39 peças oficiais em 7 categorias (`Sushi` incl. `Sushi Salmão Flambado` e `Sushi Peixe Branco Flambado` a R\$ 3,00 sem `Sushi Salmão Black` nem Kani flambado; `Joy` incl. `Joy Camarão` a R\$ 4,50; `Maki`; `Uramaki`; `Sashimi` incl. `Sashimi Salmão Flambado` e `Sashimi Peixe Branco Flambado` a R\$ 4,20 preservando `Sashimi Salmão Black` sem flambar; `Hot` incl. `Hot Camarão` a R\$ 4,00 de 5 em 5; e `Hot Especial`) sincronizadas via `src/cfg/unitCatalogUpdates.js`, migration `20261226213000-sync-monte-seu-combo-flambados-camarao-units.js` e seeder `20261226213001-seed-monte-seu-combo-flambados-camarao.js` para seleção individual e seção "Monte seu Combo"
- `Order`: customer_id, address_id (`ON DELETE SET NULL`), order_date, order_items_id, total_amount, discount_amount (`DECIMAL(10,2)` convertido em `Number`, padrão `0`, via migration `20261210190000-add-discount-amount-to-orders.js`), delivery_fee (`DECIMAL(10,2)` convertido em `Number`), delivery_fee_to_be_arranged (`BOOLEAN`), delivery_address, order_type, table_number, status (`defaultValue: 'Em preparo'`), payment_method (`defaultValue: 'Pix'`), paid (`BOOLEAN`, padrão `true`), paid_at (`DATE`), origin (`'site'|'pdv'|'whatsapp'`), whatsapp_status (`'pending'|'sent'|'failed'|'skipped'`), whatsapp_error (`STRING(255)`), notes, is_preorder (`BOOLEAN`), scheduled_for (`DATETIME` nullable no fuso de Brasília com índice `idx_orders_preorder_scheduled_for` via migration `20261221201500-add-scheduled-for-to-orders.js`), preorder_note (`STRING(255)`) — `belongsTo Customer`, `Address` (`as: 'deliveryAddressRecord'`), `Menu_item`, `hasMany Order_item` (`order_id`, alias `order_items`), `hasMany Order_unit_item` (`order_id`, alias `unit_items`), `hasMany Order_dispatch_lock` e `hasMany Cash_movement`
- `Cash_register` (`cash_registers`): opened_by_id, opened_by_name, status (`'open'|'closed'`), initial_balance, closing_cash_balance, closing_total_balance, notes, opened_at, closed_at — `hasMany Cash_movement` (`cash_register_id`, alias `movements`)
- `Cash_movement` (`cash_movements`): cash_register_id (`ON DELETE CASCADE`), order_id (`ON DELETE SET NULL`), type (`'initial'|'order_payment'|'supply'|'withdrawal'|'reversal'`), direction (`'in'|'out'`), amount, payment_method, description, is_reversed, created_by_name
- `Order_dispatch_lock` (`order_dispatch_locks`): order_id (`ON DELETE CASCADE`), channel (`'whatsapp'|'print'`), event_type (`'confirmation'|'dispatch'|'track'|'kitchen'|'delivery'|'add_<sha1_24>'`), signature_hash (`UNIQUE`), status (`'in_progress'|'sent'|'failed'`), attempts, last_error, sent_at, locked_at — trava atômica anti-duplicação por assinatura (incluindo travas independentes para novos itens adicionados na comanda)
- `Order_item`: order_id (`ON DELETE CASCADE`), menu_item_id (`ON DELETE RESTRICT`), quantity, unit_price, subtotal, notes (`STRING(255)` nullable para observações/retiradas por item via migration `20261207163000-add-notes-to-order-items.js`) — `belongsTo Order` e `Menu_item`
- `Order_unit_item` (`order_unit_items`): order_id (`ON DELETE CASCADE`), unit_id (`ON DELETE SET NULL`), name, category, quantity, unit_price, subtotal — `belongsTo Order` e `Unit`, persistindo as peças de "Monte seu Combo" sem poluir `orders.notes`

## Regras de Negócio Obrigatórias

1. **Uso obrigatório do ViaCEP em todo campo de CEP:**
   - **Regra do aplicativo (Backend e Frontend):** sempre que houver um campo de CEP (cadastro de usuário, cadastro/edição de endereço, consulta rápida de frete/checkout), a aplicação deve usar a consulta oficial do **ViaCEP** (`https://viacep.com.br/ws/{cep}/json/`, implementada em `src/cfg/viaCep.js` e exposta em `GET /cep/:cep`) para buscar o endereço automaticamente.
   - Em `POST /addresses/`, caso o cliente informe apenas `CEP` e `numero_casa` (com nome/apelido opcional) sem preencher `rua`, `bairro`, `cidade` ou `estado`, o backend executa `lookupCep` automaticamente para completar o endereço antes de persistir no MySQL. Se o CEP não existir (`404`) ou faltar logradouro/bairro por ser CEP único de cidade (`400`), o usuário é orientado de forma clara.
2. **Taxas de entrega por cidade, bairro e região:**
   - A migration idempotente `20261201170000-create-cities-and-delivery-fees.js` cria duas cidades iniciais: **Vitória/ES** (com os **80 bairros** oficiais distribuídos nas 9 regionais) e **Vila Velha/ES** (inicialmente **sem bairros**, para que os bairros e valores de Vila Velha sejam escolhidos manualmente via `POST /delivery-fees/`).
   - Tabela oficial de taxas por regional de Vitória: **I - Centro** (R\$ 10,00), **II - Santo Antônio** (R\$ 6,00), **III - Jucutuquara** (R\$ 8,00), **IV - Maruípe** (R\$ 6,00), **V - Praia do Canto** (R\$ 10,00), **VI - Goiabeiras** (R\$ 10,00), **VII - São Pedro** (R\$ 2,00), **VIII - Jardim Camburi** (R\$ 14,00) e **IX - Jardim da Penha** (R\$ 10,00).
   - **Isolamento por cidade:** a busca sempre cruza `(city_id, normalized_neighborhood)` tratando diferenças entre ViaCEP e planilha oficial (ex.: `"Joana D'Arc"` ↔ `"JOANA D´ARC"`, `"Moscoso"` ↔ `"DO MOSCOSO"`, `"Penha"` ↔ `"DA PENHA"`), sem jamais confundir bairros homônimos de outra cidade (ex.: `Centro` de Vila Velha não herda R\$ 10,00 de Vitória).
   - **Bairros fora da tabela (ex.: Vila Velha por hora):** não bloqueiam o cadastro do endereço nem a criação do pedido — o pedido é criado normalmente com `delivery_fee = 0` e `delivery_fee_to_be_arranged = true` ("a combinar").
3. **Múltiplos endereços nomeados e seleção na hora do pedido:**
   - Um mesmo cliente pode salvar quantos endereços quiser na tabela `addresses`, atribuindo um nome identificável (`name`, com aliases `apelido`/`label`, padrão `'Principal'`) junto aos campos completos (`CEP`, `estado`, `rua`, `numero_casa`, `bairro`, `cidade`, `referencia`).
   - Ao finalizar o pedido em `POST /pedidos/`, o cliente seleciona o endereço desejado informando `address_id`. O servidor valida que o endereço pertence ao cliente (`403` anti-IDOR), calcula `delivery_fee` no servidor, grava o snapshot `delivery_address`, soma a taxa ao `total_amount` (ignorando valores manipulados no cliente) e envia o endereço escolhido e a taxa correta (ou `"A combinar"`) nas mensagens do WhatsApp.
4. **Peças unitárias Hot de 5 em 5 (`Monte seu Combo`):**
   - Peças unitárias (`units`) identificadas como **Hot** (categorias `Hot`, `Hot Especial`, `Hots` ou categoria/nome contendo a palavra `hot`/`hots` via `src/cfg/unitRules.js`) expõem `quantity_step: 5` no modelo `Unit` e **devem obrigatoriamente ser pedidas em quantidades múltiplas de 5 por sabor** (agregando `unit_id` repetidos no mesmo pedido) em `POST /pedidos/` — válido tanto para clientes quanto para pedidos manuais de `admin`, retornando `400` antes de qualquer abatimento de estoque caso contrário.
   - Demais peças unitárias (`Sushi`, `Joy`, `Maki`, `Uramaki`, `Sashimi`, etc.) expõem `quantity_step: 1` e podem ser pedidas em qualquer quantidade positiva. Itens prontos do cardápio (`menu_items`) não são afetados por essa regra.
5. **Encomendas agendadas no PDV e janela de preparo de 60 minutos (`scheduled_for`):**
   - A tabela `orders` armazena `scheduled_for` (`DATETIME` nullable no Horário de Brasília com índice composto `idx_orders_preorder_scheduled_for`, adicionado pela migration idempotente `20261221201500-add-scheduled-for-to-orders.js`).
   - Encomendas criadas pelo PDV (`origin: 'pdv'`, `is_preorder: true`) exigem `scheduled_for` no futuro (tolerância de 5 min, horizonte máximo de 365 dias) e são permitidas apenas em `delivery` ou `pickup` (`400` para `dine_in`). Encomendas legadas do site (`pagamento.html`) continuam aceitando `scheduled_for: null` e nascem `Pendente`. Editar uma encomenda cujo horário já chegou preserva o mesmo `scheduled_for` sem retornar `400`, e desmarcar `is_preorder: false` limpa automaticamente `scheduled_for` e `preorder_note`.
   - Em `GET /pedidos/`, os recortes `scope=today` e `date=YYYY-MM-DD` filtram pela data operacional `COALESCE(scheduled_for, order_date, createdAt)` (assim encomendas de dias futuros não poluem o dia atual e aparecem no dia agendado). O parâmetro `?preorder_scope=today|upcoming|active|all` (e `?is_preorder=true|false`) filtra encomendas ordenando cronologicamente (`scheduled_for ASC`, com `NULL` por último).
   - **Janela de 60 minutos de preparo/impressão:** encomendas em `Pendente` ou `Confirmado` com `scheduled_for` a mais de 60 minutos no futuro não disparam auto-impressão na criação/confirmação nem entram em `GET /pedidos/pendentes-impressao`; ao entrar na janela de `<= 60` minutos ou ao mudar para `Em preparo` (`PUT /pedidos/:id`, com `kitchen_printed_at` nulo), a via da cozinha é disparada automaticamente. No WhatsApp, `formatOrderMessage` exibe `📅 *Agendado para:* DD/MM/AAAA às HH:MM`.
6. **Geleias exclusivas do `Big Hot` (`big_hot_jelly`) gerenciáveis pelo Admin:**
   - O prato **`Big Hot`** (categoria inicial `Temaki`, `R$ 47,00`, `quantity: 1`, `stock: 50`, sincronizado de forma idempotente sem sobrescrever preço/estoque já existentes via `src/cfg/bigHotCatalogUpdates.js`, migration `20261229194000-sync-big-hot-and-jelly-options.js` e seeder `20261229194001-seed-big-hot-and-jellies.js`) utiliza exclusivamente opções do tipo **`big_hot_jelly`** em `catalog_options` — inicializadas com **`Geleia de morango`**, **`Geleia de pimenta`** e **`Geleia de menta com hortelã`** (`price: 0.00`, inclusas sem custo extra por padrão).
   - Essas opções ficam isoladas dos demais complementos (`piece_complement` / `standalone_addon`), garantindo que `Geleia de menta com hortelã` não apareça nos outros combos/peças e que no `Big Hot` **nenhum outro complemento** (como Cream cheese, Doritos, Gambei, Alho-poró, Cenoura frita ou Açúcar mascavo) seja aceito (`400 RequisicaoIncorreta`).
   - O administrador pode criar novas geleias, alterar nome/preço/ordem, pausar/reativar e excluir opções de `big_hot_jelly` por `/catalog-options` (`POST`, `PUT`, `PATCH /:id/toggle` e `DELETE`).
   - Havendo ao menos uma geleia ativa, o pedido do `Big Hot` exige escolha explícita (`customization_type: 'big_hot_jelly'`) de uma geleia ativa ou `"Sem geleia"` (`400` se omitida ou pausada); caso o administrador pause ou remova todas as geleias, o `Big Hot` continua disponível para venda saindo automaticamente como **`Sem geleia`**. Na comanda da cozinha o sabor aparece destacado em negrito no topo (`Geleia: <nome> [ALTERADO]` ou `SEM geleia [ALTERADO]`, sem `R$`), e na comanda de entrega e WhatsApp como `Geleia: <nome>` (com `(+R$ X,XX)` apenas se o Admin configurar preço extra) ou `Sem geleia`.

## Convenções

### Tratamento de erros
- **Nunca** responda erro direto no controller com `res.status(...)`. Faça `return next(new NotFound("..."))` ou `next(erro)` no `catch`.
- Erros customizados estendem `BaseError` (`message`, `status`, `sendResponse(res)`). Novos tipos vão em `src/errors/`.
- `errorHandler` converte JSON malformado (`400`), payload > 16kb (`413`), conflito de chave estrangeira (`409`), erros MySQL tratáveis (`ER_*`) e erros `SequelizeValidationError`/`SequelizeUniqueConstraintError`/`SequelizeForeignKeyConstraintError` em **400 RequisicaoIncorreta**; o resto vira 500 (registrado via `console.error` fora de `NODE_ENV=test`).
- Formato de resposta de erro: `{ "msg": "...", "status": <código> }`.

### Banco de dados
- Toda mudança de schema = **nova migration** (nunca edite uma migration já aplicada). Mantenha o modelo em `src/models/` em sincronia.
- Modelos usam `tableName` explícito em snake_case plural e campos em snake_case.
- Novos modelos são carregados automaticamente por `src/models/index.js`; defina relações em `static associate(models)`.

### Adicionando uma nova entidade
1. `npx sequelize-cli model:generate` ou crie migration + model manualmente.
2. `src/services/<Entidade>Services.js` estendendo `Services` com `super('<ModelName>', { createFields, updateFields })`.
3. `src/controller/<Entidade>Controller.js` estendendo `Controller`.
4. `src/routes/<entidade>Routes.js` (protegida com `tokenValidate` e `authorize.js` quando aplicável) e registrar em `src/routes/index.js`.
5. (Opcional) seeder em `src/seeders/`.
6. Testes correspondentes na pasta `tests/`.

### Estilo
- CommonJS, `async/await`, classes para controllers/services.
- Sem linter/formatter configurado — siga o estilo do arquivo que estiver editando.
- Comentários curtos em português explicando o "porquê" da mudança.
- **Importação de dependências (padrão obrigatório — validado por `npm run lint`):**
  - Dependências externas/npm devem ser declaradas em `package.json` (`dependencies` ou `devDependencies`) e importadas diretamente pelo nome do pacote (`require('nome-do-pacote')`), nunca com `path.resolve`/`path.join` apontando para `node_modules` ou diretórios externos.
  - Módulos internos estáticos devem ser importados com caminho relativo literal (`require('../config/config.js')`), sem usar `path.resolve(...)` nem `path.join(__dirname, ...)`.
  - Reserve `path.resolve`/`path.join` apenas para operações de sistema de arquivos (`fs`, uploads, sessão Chromium, `.sequelizerc`, validação anti-path-traversal) ou carregamento dinâmico de arquivos listados em tempo de execução (`src/models/index.js`, permitido na allowlist de `scripts/lint-imports.js`).
  - Essa regra é verificada automaticamente via `npm run lint` (e integrada a `npm run test`).

## Variáveis de ambiente (`.env`, não versionado)

Consulte `.env.example`, `.env.production.example` e `docker.md` para referência. Chaves suportadas:
`APP_ENV`, `PORT`, `APP_PORT`, `DOCKER_API_PORT`, `HTTP_PORT`, `HTTPS_PORT`, `DOMAIN`, `FRONTEND_DOMAIN`, `FRONTEND_WWW_DOMAIN`, `FRONTEND_ROOT`, `TRUST_PROXY`, `CORS_ORIGINS`, `RATE_LIMIT_MAX`, `WRITE_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX`, `LOGIN_RATE_LIMIT_MAX`, `SESSION_RATE_LIMIT_MAX`, `OTP_RATE_LIMIT_MAX`, `DB_HOST` (ou `HOST`), `DB_PORT`, `DB_USER` (ou `USERDB`), `DB_PASS` (ou `PASSWORD`), `DB_APP_USER`, `DB_APP_PASS`, `USE_DB_APP_USER`, `IS_MIGRATE_JOB`, `DB_NAME` (ou `DATABASE`), `DB_NAME_TEST`, `DB_NAME_PROD`, `MYSQL_ROOT_PASSWORD`, `SALTROUNDS` (inteiro 4..31), `JWTSECRET` (mínimo 32 caracteres), `BOT_INTERNAL_URL`, `BOT_INTERNAL_PORT`, `BOT_INTERNAL_TOKEN`, `BOT_HTTP_TIMEOUT_MS`, `BOT_MEMORY_LIMIT`, `BOT_SKIP_LOCK_CLEANUP`, `BOT_SKIP_CACHE_CLEANUP`, `WHATSAPP_WATCHDOG_AUTO_RESTART`, `RUN_SEEDERS`, `SEED_USER_PASSWORD`, `SEED_ADMIN_PASSWORD`, `CHROME_EXECUTABLE_PATH`, `ENABLE_SWAGGER` (padrão `false` no Compose; controla exposição de `/api-docs` e `/api-docs.json`), `SHUTDOWN_TIMEOUT_MS`, `MYSQL_BUFFER_POOL_SIZE`, `BACKUP_DIR`, `BACKUP_RETENTION_DAYS`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_RCLONE_DEST`, `DB_POOL_MAX`, `DB_POOL_MIN`, `DB_POOL_ACQUIRE_MS`, `DB_POOL_IDLE_MS`. Carregadas com `require("dotenv/config")` e validadas no boot por `src/cfg/validateEnv.js`.

> O Sequelize lê o `.env` dinamicamente através de `src/config/config.js` (nunca versione `src/config/config.json` com credenciais).

## Segurança — atenção

- **Nunca** commite `.env`, `src/config/config.json`, `.wwebjs_auth/` ou `.wwebjs_cache/`, nem exponha o conteúdo do `.env` em logs ou respostas.
- `docker-compose.yml` expõe MySQL apenas em `127.0.0.1:3306` usando variáveis de ambiente; seeders usam variáveis de ambiente ou senhas aleatórias.
- `CustomerServices` e `OrderServices` excluem `password` das consultas públicas (`attributes: { exclude: ['password'] }`); mantenha essa exclusão em qualquer nova consulta de cliente.
- Toda rota autenticada usa `tokenValidate` (JWT `HS256` + `issuer: 'shima-api'`, aceitando `Authorization: Bearer` ou cookie `HttpOnly` `shima_access_token` com proteção anti-CSRF) combinado aos middlewares de `src/middlewares/authorize.js` (`requireRole`, `requireSelfOrAdmin`, `requireOrderOwnerOrAdmin`, `requireAddressOwnerOrAdmin`) que validam o papel atual do usuário no banco, prevenindo IDOR/BOLA.
- Os arquivos legados inseguros `src/cfg/jwtToken.js` e `src/cfg/dbConnect.js` foram removidos.

## Pendências conhecidas (contexto, não corrija sem pedir)

- `scripts/seedUsers.js` ainda aponta para `POST /register` com campos legados (`age`, `number`).

SEMPRE EXECUTAR SKILL /GRILL-ME

EXECUTAR TODOS OS TESTES DO BACKEND E DE INTEGRAÇÃO, INCLUINDO O AGENTS.MD DO FRONTEND

*** MAIS IMPORTANTE***
EU QUERO QUE VOCÊ ESCREVA OS TESTES ANTES DE ESCREVER O CÓDIGO, ME EXPLIQUE O QUE DEVE RETORNAR E QUAL DEVE SER O INPUT DO TESTE, SE EU APROVAR E NÓS ENTRAMOS EM ACORDO, AÍ VOCÊ ESCREVE OS TESTES E EXECUTA. DESCREVA ELE EM LINGUAGEM MAIS NATURAL NA DOCUMENTAÇÃO E SEMPRE, SEMPRE ATUALIZE A DOCUMENTAÇÃO  