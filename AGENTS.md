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
| Rodar apenas testes da API | `npm run test:api` |
| Rodar apenas testes do Bot WhatsApp | `npm run test:bot` |
| Rodar apenas testes de não-regressão | `npm run test:regression` |
| Rodar apenas testes de validação | `npm run test:validation` |
| Rodar apenas testes de hardening de segurança (sem MySQL) | `npm run test:security` |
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
docker.md                 # Documentação completa dos containers, volumes, rede e operação Docker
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
  regression.test.js      # Suíte de não-regressão do estado atual e bugs corrigidos (REG-001..REG-038)
  inputValidation.test.js # Suíte de sanitização e validação de input
  securityHardening.test.js # Suíte de hardening de segurança e migration Entradas/Bebidas sem dependência de MySQL (AUD-01..AUD-16, Q1-A..Q5)
  sendRandomOrder.js      # CLI executável (dev local) para sortear e enviar pedido real do DB no WhatsApp
  dispatchLastOrder.js    # CLI executável para liberar entrega como admin e notificar no WhatsApp
src/
  routes/                 # index.js agrega customer/order/menuItem/menuImage/unit/address routes e monta Swagger
  docs/                   # Especificação OpenAPI 3.0.3 (swaggerSpec.js, schemas.js, paths/) e mountSwagger.js
  controller/             # Controller.js (base genérica) + subclasses por entidade
  services/               # Services.js (base genérica com whitelist de campos) + subclasses
  models/                 # Modelos Sequelize; index.js carrega todos automaticamente
  migrations/             # Migrations do sequelize-cli (ordem por timestamp)
  seeders/                # Dados demo (customers, menu_items, units, orders)
  errors/                 # BaseError, NotFound (404), RequisicaoIncorreta (400)
  middlewares/            # errorHandler, handler404, jwToken (JWT HS256/issuer + cookie HttpOnly/anti-CSRF), refreshToken, authorize (RBAC/IDOR), inputValidator, security (helmet/cors/trust proxy/rate limit)
  cfg/                    # bcryptHash.js, secretValidation.js, addonCatalog.js, validateEnv.js, dbAppAuth.js, botInternalAuth.js, botClient.js, gracefulShutdown.js, whatsappWeb.js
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
| Config pública | `GET /app-config` | Pública (`Cache-Control: no-store`); retorna flags não-sensíveis `{ environment, isDevelopment, errorReportsEnabled, swaggerEnabled }` | — |
| Documentação | `GET /api-docs`, `GET /api-docs.json` | Habilitada fora de `NODE_ENV=production` ou quando `ENABLE_SWAGGER=true`; ignorada com segurança quando `swagger-ui-express` (`devDependency`) não estiver instalada | — |
| Auth | `/register`, `/login`, `/refresh`, `/logout` | Públicas com `inputValidator`; `/login` responde `401` uniforme (anti-enumeração) e emite cookies `HttpOnly` (`shima_access_token` 15m e `shima_refresh_token` 7d/30d); `/refresh` e `/logout` aplicam validação anti-CSRF (`Origin`/`Sec-Fetch-Site`) | `Customer` / `customers`, `Refresh_token` / `refresh_tokens` |
| Clientes | `POST /users/`, `GET /users/`, `GET/PUT/DELETE /users/:id` | `POST /users/` é alias público de `/register`; demais exigem `tokenValidate` (Bearer ou cookie `HttpOnly` `shima_access_token` com anti-CSRF); `GET /users/` apenas `admin`; `/:id` exige dono ou `admin` (`requireSelfOrAdmin`); alterar CPF, telefone (`phone`) ou senha e auto-excluir (`DELETE /users/:id`) exigem `currentPassword` (exceto `admin`), revogam refresh tokens e limpam cookies `HttpOnly` na auto-exclusão | `Customer` / `Admin` / `customers` |
| Endereços | `GET/POST /addresses/`, `GET/PUT/DELETE /addresses/:id` | `tokenValidate` em todas; `GET /addresses/` filtra pelo usuário autenticado (exceto `admin`); `/:id` exige dono ou `admin` (`requireAddressOwnerOrAdmin`, retornando `403` uniforme anti-oracle para não-admin), propaga `customer_id: authUser.id` no `WHERE` de `update`/`destroy` (anti-TOCTOU) e sincroniza resumo em `customers.address` | `Address` / `addresses` |
| Itens do cardápio | `GET /menu/` (`?featured=true`), `GET /menu/:id`, `GET /menu/:id/images`, `POST /menu/`, `POST /menu/:id/images`, `POST /menu/:id/images/upload`, `PUT/DELETE /menu/:id` | `GET` público (`/:id` com `validateIdParam`; `GET /menu/` suporta `?featured=true` ordenado por `featured_order ASC, id ASC` e inclui `images` ordenadas por `is_primary DESC, id ASC`); suporta `is_featured`/`featured_order` para Destaques da Home; `POST /menu/:id/images/upload` recebe binário JPG/PNG/WEBP/AVIF (até 5MB, validado por magic bytes reais) gravando em `/uploads/menu/<uuid>.<ext>` (volume persistente `uploads_data`); escrita exclusiva para `admin` (`requireRole('admin')`) + validação de input | `Menu_item` / `menu_items`, `Menu_image` / `menu_images` |
| Imagens do cardápio | `GET /menu-images/` (`?menu_item_id=`), `GET /menu-images/:id`, `POST /menu-images/`, `PUT/DELETE /menu-images/:id` | `GET` público (`/:id` com `validateIdParam`); escrita exclusiva para `admin` (`requireRole('admin')`) + validação estrita de URL (extensão raster `.jpg/.jpeg/.png/.webp/.avif`, sem `.svg`/traversal e exigindo `https://` sem hosts privados em `APP_ENV=production`); define primeira imagem como `is_primary: true` e promove a mais antiga restante ao remover/desmarcar a principal | `Menu_image` / `menu_images` |
| Peças unitárias | `GET /menu/pecas` e `GET /units/` (`?category=` / `?categoria=`), `GET /menu/pecas/:id` e `GET /units/:id`, `POST /menu/pecas` e `POST /units/`, `PUT/DELETE /menu/pecas/:id` e `PUT/DELETE /units/:id` | `/menu/pecas*` registradas antes de `/menu/:id` em `menuItemRoutes.js`; `GET` público (`/:id` com `validateIdParam`); escrita exclusiva para `admin` (`requireRole('admin')`); aceita `category`/`name`/`price` e aliases `categoria`/`nome`/`preco` com `inputValidator` | `Unit` / `units` |
| Pedidos | `POST/GET /pedidos/`, `GET/PUT/DELETE /pedidos/:id`, `POST /pedidos/:id/acompanhar-whatsapp`, `PATCH /pedidos/despachar-ultimo`, `PATCH /pedidos/:id/despachar` | `tokenValidate` em todas; `POST` vincula `customer_id` (`NOT NULL`) ao JWT, aceita `order_items` (multi-item), `unit_items` (Monte seu Combo via `units`), `addons` (catálogo canônico `addonCatalog.js`) ou `order_items_id`, calcula `total_amount` integralmente no servidor e baixa `menu_items.stock` atomicamente (`LOCK.UPDATE`); `PUT` com `status: 'Cancelado'` restaura o estoque; `GET /pedidos/` filtra por dono (exceto `admin`); `/:id` usa `requireOrderOwnerOrAdmin` (`403` uniforme anti-oracle para não-admin); listagens aceitam `?page=` e `?limit=`; `PUT/DELETE/PATCH despacho` exclusivos `admin` (`requireRole('admin')` no router) | `Order` / `orders`, `Order_item` / `order_items` |
| Relatos de Erro (Dev) | `GET/PUT /error-reports/my-device`, `POST/GET /error-reports/`, `GET/PUT/DELETE /error-reports/:id` | Ativas apenas fora de produção (`requireErrorReportsEnabled` retorna `404` em `APP_ENV=production`); `my-device` exige `tokenValidate` e salva perfil 1:1 (`device_type`, `connection_type`, `carrier_or_provider`) por `customer_id`; `POST /error-reports/` usa `optionalTokenValidate` (logado reutiliza/salva perfil e gera novo `id`; deslogado aceita `contact_info` opcional); `GET/PUT/DELETE` exclusivos `admin` sem expor `password`/`cpf` | `Customer_device_profile` / `customer_device_profiles`, `Error_report` / `error_reports` |

### Modelos e relações

- `Customer` (e subclasse `Admin` com `role: 'admin'`): name, password, email, address, phone, role — `hasMany Order` (`customer_id`, alias `customerOrders`)
- `Menu_item`: name, category, ingredients, price, description, quantity, stock — `hasMany Order` (`order_items_id`), `hasMany Order_item` (`menu_item_id`, alias `orderItems`) e `hasMany Menu_image` (`menu_item_id`, alias `images`)
- `Menu_image`: menu_item_id (`ON DELETE CASCADE`), url, is_primary — `belongsTo Menu_item` (`menu_item_id`, alias `menuItem`)
- `Unit`: category, name, price — peças avulsas para seleção individual e seção "Monte seu Combo"
- `Order`: customer_id, order_date, order_items_id, total_amount, status (`defaultValue: 'Em preparo'`), payment_method (`defaultValue: 'Pix'`) — `belongsTo Customer`, `Menu_item` e `hasMany Order_item` (`order_id`, alias `order_items`)
- `Order_item`: order_id (`ON DELETE CASCADE`), menu_item_id (`ON DELETE RESTRICT`), quantity, unit_price, subtotal — `belongsTo Order` e `Menu_item`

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

## Variáveis de ambiente (`.env`, não versionado)

Consulte `.env.example`, `.env.production.example` e `docker.md` para referência. Chaves suportadas:
`APP_ENV`, `PORT`, `APP_PORT`, `DOCKER_API_PORT`, `HTTP_PORT`, `HTTPS_PORT`, `DOMAIN`, `FRONTEND_DOMAIN`, `FRONTEND_WWW_DOMAIN`, `FRONTEND_ROOT`, `TRUST_PROXY`, `CORS_ORIGINS`, `RATE_LIMIT_MAX`, `WRITE_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX`, `DB_HOST` (ou `HOST`), `DB_PORT`, `DB_USER` (ou `USERDB`), `DB_PASS` (ou `PASSWORD`), `DB_APP_USER`, `DB_APP_PASS`, `USE_DB_APP_USER`, `IS_MIGRATE_JOB`, `DB_NAME` (ou `DATABASE`), `DB_NAME_TEST`, `DB_NAME_PROD`, `MYSQL_ROOT_PASSWORD`, `SALTROUNDS` (inteiro 4..31), `JWTSECRET` (mínimo 32 caracteres), `BOT_INTERNAL_URL`, `BOT_INTERNAL_PORT`, `BOT_INTERNAL_TOKEN`, `BOT_HTTP_TIMEOUT_MS`, `BOT_MEMORY_LIMIT`, `BOT_SKIP_LOCK_CLEANUP`, `BOT_SKIP_CACHE_CLEANUP`, `WHATSAPP_WATCHDOG_AUTO_RESTART`, `RUN_SEEDERS`, `SEED_USER_PASSWORD`, `SEED_ADMIN_PASSWORD`, `CHROME_EXECUTABLE_PATH`, `ENABLE_SWAGGER` (padrão `false` no Compose; controla exposição de `/api-docs` e `/api-docs.json`), `SHUTDOWN_TIMEOUT_MS`, `MYSQL_BUFFER_POOL_SIZE`, `BACKUP_DIR`, `BACKUP_RETENTION_DAYS`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_RCLONE_DEST`, `DB_POOL_MAX`, `DB_POOL_MIN`, `DB_POOL_ACQUIRE_MS`, `DB_POOL_IDLE_MS`. Carregadas com `require("dotenv/config")` e validadas no boot por `src/cfg/validateEnv.js`.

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