# Arquitetura Docker e Deploy — Shimã Sushi API (SHIMA)

Documentação completa dos containers, imagens, volumes, rede interna, variáveis de ambiente, endpoints internos do bot e procedimentos operacionais do ambiente Docker do projeto **Shimã Sushi**.

---

## 1. Visão geral da arquitetura desacoplada

Em vez de empacotar API, navegador Chromium do WhatsApp e MySQL em um único container, a stack segue uma topologia desacoplada em **5 serviços** (4 de aplicação/dados + 1 proxy reverso TLS) sobre a rede privada `shima-net`:

```mermaid
flowchart LR
    Internet["Clientes / Front-end\nHTTPS :443 / HTTP :80"] -->|"TLS automático (Let's Encrypt)"| PROXY["caddy (shima-proxy)\nReverse Proxy\nPortas :80 / :443"]
    PROXY -->|"HTTP interno (shima-net)"| API["api (shima-api)\nExpress 5 + Helmet + CORS\n127.0.0.1:3000 (fechada para fora)"]
    API -->|"SQL :3306 (usuário shima_app)"| DB["mysql (mysql-container)\nMySQL + volume mysql-data"]
    API -->|"HTTP :3001 + X-Bot-Internal-Token"| BOT["bot (shima-bot)\nBot WhatsApp + Chromium\nVolumes wwebjs_auth / wwebjs_cache"]
    BOT -->|"SQL :3306 (usuário shima_app)"| DB
    MIG["migrate (shima-migrate)\nJob init (db:migrate / shima_app / seeders)"] -->|"SQL :3306 (root)"| DB
    HostTest["Testes / CLI no Host (127.0.0.1:3306)"] -->|"Port bind local"| DB
```

### Por que os serviços são separados?

1. **Isolamento de memória e estabilidade (`api` vs `bot`):** o `bot` executa `whatsapp-web.js` com Chromium headless (`shm_size: 1gb`). Reinícios ou picos de RAM do navegador não derrubam o servidor Express da API (`server.js`).
2. **Deploy independente sem desconectar o WhatsApp:** atualizações na camada HTTP da `api` não encerram a sessão ativa do WhatsApp Web no container `bot`.
3. **Imagem da API enxuta:** `Dockerfile.api` define `PUPPETEER_SKIP_DOWNLOAD=true` e não instala o Chromium nem dependências gráficas Linux.
4. **Banco stateful dedicado e menor privilégio:** `mysql` possui volume persistente (`mysql-data`) restrito a `127.0.0.1:3306`; o job `migrate` usa `root` apenas para DDL e provisiona o usuário dedicado `shima_app` (somente `SELECT, INSERT, UPDATE, DELETE`) para `api` e `bot`.
5. **Segurança de borda e TLS automático (`caddy`):** `shima-proxy` termina HTTPS/HTTP3 nas portas `80`/`443` com certificados Let's Encrypt automáticos e encaminha o IP real (`X-Forwarded-For` / `X-Real-IP`) para a `api` restrita a `127.0.0.1:3000`.

---

## 2. Registro dos containers (`docker-compose.yml`)

| Serviço (`compose`) | Nome do Container | Imagem / Dockerfile | Rede / Exposição | `depends_on` | `restart` | Finalidade |
|---|---|---|---|---|---|---|
| `mysql` | `mysql-container` | `mysql:latest` | `shima-net`<br>Host: `127.0.0.1:3306:3306` | — | `unless-stopped` | Banco relacional MySQL com persistência em `mysql-data`, `--innodb-buffer-pool-size=256M`, healthcheck seguro via `MYSQL_PWD` (sem senha exposta na linha de comando) e limite de `768M` RAM. |
| `migrate` | `shima-migrate` | `shima-api:latest` (`Dockerfile.api`) | `shima-net`<br>(sem portas) | `mysql` (`service_healthy`) | `"no"` | Container efêmero de inicialização (`256M` limite): aguarda o MySQL, roda `db:migrate`, provisiona `shima_app` (`SELECT/INSERT/UPDATE/DELETE`) e, se `RUN_SEEDERS=true`, aplica seeders. |
| `bot` | `shima-bot` | `shima-bot:latest` (`Dockerfile.bot`) | `shima-net`<br>`expose: 3001` (somente rede interna) | `mysql` (`service_healthy`),<br>`migrate` (`service_completed_successfully`) | `unless-stopped` | Mantém `whatsapp-web.js` + Chromium (`/usr/bin/chromium`) conectado como `shima_app` (`BOT_MEMORY_LIMIT` padrão `3G` / reserva `1G` / `stop_grace_period: 15s`) e expõe `/internal/*` na porta `3001`. |
| `api` | `shima-api` | `shima-api:latest` (`Dockerfile.api`) | `shima-net`<br>Host: `127.0.0.1:${DOCKER_API_PORT:-3000}:3000` | `mysql` (`service_healthy`),<br>`migrate` (`service_completed_successfully`),<br>`bot` (`service_healthy`) | `unless-stopped` | API Express 5 (`server.js`) com `init: true`, graceful shutdown (`stop_grace_period: 15s`), `GET /health` real, `trust proxy`, `helmet`, `cors`, rate limit (`300`/`100`/`15`), JWT, RBAC e limite `256M`. |
| `caddy` | `shima-proxy` | `caddy:2-alpine` (`Caddyfile`) | `shima-net`<br>Host: `${HTTP_PORT:-80}:80`, `${HTTPS_PORT:-443}:443` | `api` (`service_healthy`) | `unless-stopped` | Reverse proxy (`128M` limite) com HTTPS automático (Let's Encrypt via `DOMAIN`), healthcheck ativo em `/health`, compressão `zstd`/`gzip`, remoção de `Server` e cabeçalhos defensivos (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`). |

> **Rotação de logs em todos os 5 serviços:** o `docker-compose.yml` configura `driver: "json-file"` com `max-size: "10m"` e `max-file: "3"` (máximo de ~30 MB por container), evitando esgotamento de disco na VPS.

### Detalhes dos Dockerfiles e build

#### `Dockerfile.api` (`deps` + `runtime` em `node:22-bookworm-slim`)
- **Estágio `deps`:**
  - Instala `git`, `ca-certificates`, `python3`, `make`, `g++` para compilar módulos nativos (`bcrypt`) e clonar o fork `github:wwebjs/whatsapp-web.js` do `package-lock.json` via HTTPS (`git config --global url."https://github.com/".insteadOf "ssh://git@github.com/"` e `"git@github.com:"`).
  - Define `PUPPETEER_SKIP_DOWNLOAD=true` para não baixar binário de Chromium.
  - Executa `npm ci --include=dev` mantendo `swagger-ui-express` (que permanece em `devDependencies` conforme `REG-019`) disponível quando `ENABLE_SWAGGER=true`.
- **Estágio `runtime`:**
  - Copia `node_modules`, `package.json`, `package-lock.json`, `.sequelizerc`, `app.js`, `server.js`, `src/` e `scripts/` (scripts CLI de teste como `tests/sendRandomOrder.js` e `tests/dispatchLastOrder.js` **não** são empacotados nas imagens de produção).
  - Executa como usuário não-privilegiado `USER node` na porta `3000`.
  - **`HEALTHCHECK`:** `fetch('http://127.0.0.1:' + (process.env.APP_PORT || 3000) + '/health')` a cada `30s`, validando conectividade real do MySQL (`sequelize.authenticate()`).

#### `Dockerfile.bot` (`deps` + `runtime` em `node:22-bookworm-slim`)
- **Estágio `deps`:** mesmo mecanismo Git HTTPS e `PUPPETEER_SKIP_DOWNLOAD=true`, porém com `npm ci --omit=dev` (não precisa de `swagger-ui-express`).
- **Estágio `runtime`:**
  - Instala `chromium`, fontes (`fonts-ipafont-gothic`, `fonts-wqy-zenhei`, `fonts-thai-tlwg`, `fonts-kacst`, `fonts-freefont-ttf`), `ca-certificates`, `tini` e `gosu`.
  - Define `CHROME_EXECUTABLE_PATH=/usr/bin/chromium`, `BOT_INTERNAL_PORT=3001`, `NODE_ENV=production` e `PUPPETEER_SKIP_DOWNLOAD=true`.
  - **`ENTRYPOINT ["/usr/bin/tini", "--", "/app/scripts/bot-entrypoint.sh"]`:** o `tini` evita processos zumbis do Chromium e o script `scripts/bot-entrypoint.sh` garante posse `node:node` nos volumes `/app/.wwebjs_auth` e `/app/.wwebjs_cache` antes de baixar privilégios via `gosu node`.
  - **`CMD ["node", "src/botServer.js"]`:** remove locks órfãos do Chromium antes de inicializar `whatsappWeb.js` e sobe o servidor HTTP interno na porta `3001`.
  - **`HEALTHCHECK`:** consulta `GET http://127.0.0.1:3001/internal/health` enviando o header `X-Bot-Internal-Token`. Responde `200 OK` mesmo enquanto aguarda leitura do QR Code no primeiro boot, liberando a inicialização da `api` sem bloquear as rotas públicas do restaurante.

---

## 3. Volumes persistentes, rede e limpeza de locks

### Rede e Volumes (`docker-compose.yml`)

| Recurso | Nome no Compose | Ponto de Montagem | Política / Observações |
|---|---|---|---|
| Rede bridge | `shima-net` | Todos os 5 containers | Isola o tráfego interno (`mysql`, `bot:3001`, `api:3000`). Apenas `caddy` (`80`/`443`), `api` (`127.0.0.1:3000`) e `mysql` (`127.0.0.1:3306`) possuem bind no host. |
| Volume MySQL | `mysql-data` | `/var/lib/mysql` (`mysql`) | Persiste tabelas, registros, privilégios do usuário `shima_app` e `SequelizeMeta`. |
| Volume Auth WhatsApp | `wwebjs_auth` | `/app/.wwebjs_auth` (`bot`) | Persiste a sessão `LocalAuth` (`clientId: 'shima'`) para evitar novo QR Code a cada restart. **Nunca** monte o mesmo volume em dois containers `bot` simultaneamente. |
| Volume Cache WhatsApp | `wwebjs_cache` | `/app/.wwebjs_cache` (`bot`) | Cache local da versão web do WhatsApp (`webVersionCache: local`). |
| Certificados TLS Caddy | `caddy_data` / `caddy_config` | `/data` e `/config` (`caddy`) | Persiste certificados Let's Encrypt e chaves ACME entre reinícios do proxy para não atingir limites de emissão. |

### Limpeza automática de `SingletonLock` e caches voláteis no boot (`src/cfg/botInternalAuth.js`)

Ao encerrar um container de forma abrupta, o Chromium pode deixar arquivos ou **symlinks quebrados** (`SingletonLock`, `SingletonCookie`, `SingletonSocket`, `DevToolsActivePort`) dentro de `/app/.wwebjs_auth/session-shima`. Como `fs.existsSync` retorna `false` para symlinks quebrados, a função `cleanStaleChromiumLocks(authDir)` (executada automaticamente por `src/botServer.js`, salvo `BOT_SKIP_LOCK_CLEANUP=true`) inspeciona via `fs.lstatSync` e remove com `fs.rmSync(..., { force: true })` tanto na raiz de `.wwebjs_auth` quanto em `session-*` e `session-*/Default`.

Além dos locks, o perfil do Chromium acumula centenas de megabytes de caches HTTP/GPU descartáveis (~350 MB entre `Default/Cache`, `Default/Code Cache`, `Default/GPUCache`, `Default/Dawn*Cache`, `component_crx_cache`, `WasmTtsEngine`, `OnDeviceHeadSuggestModel`, `GrShaderCache` e similares), pressionando o limite de memória do cgroup. Por padrão (salvo `BOT_SKIP_CACHE_CLEANUP=true`), `cleanVolatileChromiumCaches(authDir)` remove apenas esses diretórios voláteis no boot e durante a recuperação automática, **preservando integralmente** `Default/IndexedDB`, `Default/Local Storage`, `Default/Cookies` e `Default/Session*` para nunca deslogar a sessão do WhatsApp.

---

## 4. Variáveis de ambiente

Todas as variáveis são lidas do arquivo `.env` na raiz (nunca versionado; consulte [.env.example](.env.example) e [.env.production.example](.env.production.example)) com fallback explícito no `docker-compose.yml` para chaves legadas (`HOST`, `USERDB`, `PASSWORD`, `DATABASE`, `PORT`).

| Variável | Padrão / Fallback | Usada em | Descrição |
|---|---|---|---|
| `APP_ENV` | `production` (no Compose; use `APP_ENV=local` no `.env` em dev) | `api`, `bot`, `migrate` | Quando `production`, `validateEnv.js` + `secretValidation.js` rejeitam placeholders/baixa entropia, exigem `BOT_INTERNAL_TOKEN` explícito e distinto de `JWTSECRET`, `CORS_ORIGINS` preenchido, `DB_APP_PASS` e `MYSQL_ROOT_PASSWORD` fortes e distintos, proíbem conexão `root` fora do `migrate` e bloqueiam `POST /internal/send-random` (`403`). |
| `APP_PORT` | `3000` | `api` | Porta interna da API HTTP (`resolveServerPort` ignora `PORT=3306` legado). |
| `DOCKER_API_PORT` | `${APP_PORT:-3000}` | `compose` (`api`) | Porta loopback (`127.0.0.1`) publicada no host para a `api`. |
| `HTTP_PORT` / `HTTPS_PORT` | `80` / `443` | `compose` (`caddy`) | Portas públicas expostas pelo proxy reverso Caddy. |
| `DOMAIN` | `:80` | `caddy` | Domínio público da API (ex.: `api.shimaoriental.tech`) para ativar HTTPS automático com Let's Encrypt; omitido usa `:80` local. |
| `FRONTEND_DOMAIN` | `http://localhost:8080` | `caddy` | Domínio canônico do frontend estático em produção (ex.: `shimaoriental.tech`), servido de `/srv/frontend` com CSP estrita e redirect `/` → `/html/index.html`. |
| `FRONTEND_WWW_DOMAIN` | `http://www.localhost:8080` | `caddy` | Domínio `www` (ex.: `www.shimaoriental.tech`) redirecionado (`301`) para `https://${FRONTEND_DOMAIN}` para não dividir `localStorage`. |
| `FRONTEND_ROOT` | `.` (use `/opt/Front/SHIMA` na VPS) | `compose` (`caddy`) | Diretório do frontend montado como somente-leitura (`:ro`) em `/srv/frontend` dentro do container `shima-proxy`. |
| `TRUST_PROXY` | `1` | `api` | Número de hops confiáveis de proxy reverso para o `express-rate-limit` (`1` = Caddy direto, `2` = Cloudflare + Caddy). Bloqueia `true` irrestrito. |
| `CORS_ORIGINS` | Origens locais em `local`; obrigatório em `APP_ENV=production` | `api` | Whitelist separada por vírgula das origens de navegador permitidas (proíbe `*`). Origens fora da lista recebem `403`. |
| `RATE_LIMIT_MAX` | `300` (`1000` em testes) | `api` | Limite geral de leitura/navegação por IP (IPv4 exato / IPv6 `/64`) a cada 15 minutos. Isenta `/health`, `GET /pedidos/stream` e imagens estáticas `GET`/`HEAD /uploads/menu/*`; admins autenticados via JWT válido usam chave própria `admin:<id>`. |
| `WRITE_RATE_LIMIT_MAX` | `100` (`1000` em testes) | `api` | Limite de escrita/mutações (`POST`/`PUT`/`PATCH`/`DELETE` fora do auth público) por IP (IPv4 / IPv6 `/64`) a cada 15 minutos, com isolamento `admin:<id>` para o PDV no Wi-Fi da loja. |
| `AUTH_RATE_LIMIT_MAX` | `15` (`1000` em testes) | `api` | Limite estrito para cadastro (`/register`, `/users/`), `/auth/reset-password` e `/auth/soft-account/*` por IP a cada 15 minutos. |
| `LOGIN_RATE_LIMIT_MAX` | Herda `AUTH_RATE_LIMIT_MAX` (`15`; `1000` em testes) | `api` | Limite dedicado de `POST /login` por `(IP, CPF/telefone normalizado)` a cada 15 minutos; **zera automaticamente para `0` ao efetuar login com sucesso (`200 OK`)** e mantém teto secundário por IP (`3×`, ignorando sucessos) contra *password spraying*. |
| `SESSION_RATE_LIMIT_MAX` | `60` (`1000` em testes) | `api` | Limite dedicado para `POST /refresh` e `POST /logout` por IP a cada 15 minutos (isolado do login e cadastro). |
| `OTP_RATE_LIMIT_MAX` | `5` (`1000` em testes) | `api` | Limite estrito de solicitações de código OTP no WhatsApp por IP a cada 15 minutos. |
| `NODE_ENV` | `production` (nos containers) | `api`, `bot`, `migrate` | Define o bloco do `src/config/config.js` e suprime detalhes internos em erros `500`. |
| `ENABLE_SWAGGER` | `false` (no Compose) | `api` | Controla exposição de `/api-docs` e `/api-docs.json` (`false` por padrão para segurança em produção). |
| `DB_HOST` / `HOST` | `mysql` (no Compose) / `127.0.0.1` (host) | `api`, `bot`, `migrate` | Hostname do MySQL (`mysql` dentro da `shima-net`). |
| `DB_PORT` | `3306` | `api`, `bot`, `migrate` | Porta TCP do MySQL. |
| `DB_APP_USER` | `shima_app` | `migrate`, `api`, `bot` | Usuário MySQL dedicado de menor privilégio (`SELECT, INSERT, UPDATE, DELETE`) provisionado automaticamente pelo `migrate`. |
| `DB_APP_PASS` | Derivado via HMAC em `local`; obrigatório (`>= 16` chars) em `APP_ENV=production` | `migrate`, `api`, `bot` | Senha do usuário `shima_app`. |
| `USE_DB_APP_USER` | `"true"` em `api` e `bot` | `api`, `bot` | Força o `config.js` a usar `DB_APP_USER`/`DB_APP_PASS` em vez do `root` legado. |
| `DB_USER` / `USERDB` | `root` (apenas `migrate`/host) | `migrate`, host | Usuário administrativo usado exclusivamente para migrations/testes. |
| `DB_PASS` / `PASSWORD` | — | `migrate`, `mysql`, host | Senha do usuário MySQL administrativo. |
| `MYSQL_ROOT_PASSWORD` | `${PASSWORD:-${DB_PASS}}` | `mysql`, `migrate` | Senha do usuário `root` do MySQL. |
| `DB_NAME` / `DATABASE` | `shima_database` | `api`, `bot`, `migrate`, `mysql` | Banco principal da aplicação. |
| `DB_NAME_PROD` | `${DB_NAME:-${DATABASE}}` | `api`, `bot`, `migrate` | Banco usado quando `NODE_ENV=production`. |
| `DB_NAME_TEST` | `${DB_NAME}` | Host (`npm run test`) | Banco utilizado na suíte de testes (`NODE_ENV=test`). |
| `SALTROUNDS` | `10` (inteiro `4..31`; `12` recomendado em VPS) | `api`, `bot` | Custo do `bcrypt` validado no boot por `validateEnv.js`. |
| `JWTSECRET` | Obrigatória (`>= 32` chars) | `api`, `bot` | Segredo `HS256` dos tokens JWT (`issuer: 'shima-api'`). |
| `BOT_INTERNAL_URL` | `http://bot:3001` (na `api`) / vazio no host | `api`, CLIs | Quando definida, `src/cfg/botClient.js` usa HTTP remoto em vez de carregar `whatsappWeb.js` no processo da API. |
| `BOT_INTERNAL_PORT` | `3001` | `bot` | Porta HTTP interna escutada por `src/botServer.js`. |
| `BOT_INTERNAL_TOKEN` | Obrigatório (`>= 32` chars e `!== JWTSECRET`) em `APP_ENV=production`; derivado em `local` | `api`, `bot` | Segredo compartilhado no header `X-Bot-Internal-Token`. |
| `BOT_HTTP_TIMEOUT_MS` | `45000` | `api` | Timeout (ms) das requisições HTTP da `api` para o `bot` (`504` ao expirar). |
| `BOT_MEMORY_LIMIT` | `3G` (reserva `1G`) | `compose` (`bot`) | Limite máximo de memória do container `shima-bot`, dando folga para o *page cache* do Chromium em contas com histórico grande sem atingir `memory.max` / `sock_throttled`. |
| `BOT_WAIT_READY_MS` | `8000` | `bot` | Tempo máximo (ms) aguardando o cliente do WhatsApp ficar pronto antes de retornar `503`. |
| `WHATSAPP_STATE_TIMEOUT_MS` | `10000` | `bot` | Timeout (ms) ao revalidar `bot.getState()` quando o estado da sessão precisa ser checado. |
| `WHATSAPP_LOOKUP_TIMEOUT_MS` / `WHATSAPP_SEND_TIMEOUT_MS` | `12000` / `15000` | `bot` | Timeouts (ms) por etapa para `getNumberId` e `sendMessage` no WhatsApp Web (executados em fila serializada FIFO). |
| `WHATSAPP_CHATID_CACHE_TTL_MS` | `600000` (10 min) | `bot` | Cache em memória do `chatId` resolvido por telefone para acelerar despachos seguidos (limpo ao desconectar). |
| `WHATSAPP_WATCHDOG_AUTO_RESTART` | `false` | `bot` | Quando `false` (padrão), o watchdog não reinicia o Chromium por lentidão pontual em `bot.getState()` se a aba e o navegador continuarem vivos (evita loop de reinícios). |
| `PUPPETEER_PROTOCOL_TIMEOUT_MS` | `120000` | `bot` | Timeout (ms) do protocolo CDP (`protocolTimeout`) do Puppeteer no container `bot`. |
| `BOT_SKIP_LOCK_CLEANUP` | `false` | `bot` | Quando `true`, desativa a remoção automática de locks órfãos no boot do `botServer.js`. |
| `BOT_SKIP_CACHE_CLEANUP` | `false` | `bot` | Quando `true`, desativa a limpeza automática de caches voláteis do Chromium (`cleanVolatileChromiumCaches`) no boot do `botServer.js`. |
| `CHROME_EXECUTABLE_PATH` | `/usr/bin/chromium` (no `bot`) | `bot` | Caminho do binário Chrome/Chromium usado pelo Puppeteer. |
| `RUN_SEEDERS` | `false` | `migrate` | Quando `true`, executa `db:seed:all` se `customers` estiver vazia ou apenas o seeder idempotente do cardápio oficial (`42` itens). |
| `SEED_USER_PASSWORD` / `SEED_ADMIN_PASSWORD` | Aleatória em runtime | `migrate` (quando seedar) | Senhas opcionais usadas por `src/seeders/20261129120001-seed-customers.js`. |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | `api` | Timeout máximo (ms) do graceful shutdown (`SIGTERM`/`SIGINT`) para drenar requisições em voo e fechar o Sequelize antes da saída forçada. |
| `MYSQL_BUFFER_POOL_SIZE` | `256M` | `mysql` | Tamanho do InnoDB Buffer Pool (`--innodb-buffer-pool-size`) para previsibilidade de RAM em VPS de 2–4 GB. |
| `BACKUP_DIR` / `BACKUP_RETENTION_DAYS` | `./backups` / `14` | Scripts (`backup-mysql.sh`) | Diretório local (ignorado pelo Git/Docker) e dias de retenção dos dumps comprimidos `.sql.gz`. |
| `BACKUP_S3_BUCKET` / `BACKUP_S3_ENDPOINT` | Vazio (opcional) | `backup-mysql.sh` | Bucket S3 / Cloudflare R2 / Backblaze B2 para upload off-site automático (via `aws s3 cp`). |
| `BACKUP_RCLONE_DEST` | Vazio (opcional) | `backup-mysql.sh` | Destino alternativo configurado no `rclone` (usado caso `BACKUP_S3_BUCKET` não esteja definido). |
| `DB_POOL_MAX` / `DB_POOL_MIN` | `15` / `2` | `api`, `bot`, `migrate` | Limites máximo e mínimo de conexões simultâneas do pool Sequelize (`src/config/config.js`). |
| `DB_POOL_ACQUIRE_MS` / `DB_POOL_IDLE_MS` | `30000` / `10000` | `api`, `bot`, `migrate` | Timeouts (ms) para aquisição e liberação de conexões ociosas no pool do Sequelize. |

### Observação operacional sobre IP real na VPS (`RATE_LIMIT_MAX`, Docker IPv6 e Cloudflare)

- **Caddy direto na VPS (`TRUST_PROXY=1`):** o container `caddy` (`shima-proxy`) encaminha `X-Forwarded-For` com `{remote_host}` real do cliente (ignorando cabeçalhos forjados) e cada IP IPv4 ou sub-rede IPv6 `/64` recebe um contador zerado e independente. Com a isenção de `GET`/`HEAD /uploads/menu/*`, o isolamento `admin:<id>` do PDV e o `sessionLimiter` separado, o `RATE_LIMIT_MAX` no `.env` da VPS pode retornar com segurança de `3000` para `300` (ou `500` se desejar folga extra).
- **Atenção a IPv6 em Docker bridge (`docker-proxy`):** se o DNS de `api.shimaoriental.tech` possuir registro `AAAA` (IPv6) enquanto a rede Docker `shima-net` estiver apenas em IPv4, o `docker-proxy` traduz todas as conexões IPv6 móveis para o gateway da ponte Docker (`172.x.0.1`), agrupando clientes móveis no mesmo IP. Caso observe `429` indevido em celulares 4G/5G, verifique se há registro `AAAA` apontando para o Docker sem IPv6 habilitado na rede (remova o `AAAA` ou habilite IPv6 nativo no Docker).
- **Caso ative Cloudflare (proxy laranja) no futuro:** configure `TRUST_PROXY=2` no `.env` e adicione `trusted_proxies static <faixas-cloudflare>` no bloco `servers {}` do `Caddyfile` para que o Caddy preserve o IP real enviado pela Cloudflare.

---

## 5. API HTTP interna do container `bot` (`src/botApp.js` + `src/cfg/botClient.js`)

O container `api` **não importa** `src/cfg/whatsappWeb.js` nem `puppeteer`. Toda chamada de disparo de mensagens passa por `src/cfg/botClient.js`:

- **Modo HTTP remoto (`BOT_INTERNAL_URL` configurada):** faz `fetch` para `http://bot:3001/internal/*` com o header `X-Bot-Internal-Token` e `AbortSignal.timeout(BOT_HTTP_TIMEOUT_MS)`.
- **Modo local (`BOT_INTERNAL_URL` vazia/omitida):** delega localmente para `src/cfg/whatsappWeb.js`, mantendo compatibilidade integral com `npm run test` (`tests/api.test.js` e `tests/whatsappBot.test.js`) e execuções fora do Docker.

### Autenticação interna (`X-Bot-Internal-Token`)

- Todas as rotas `/internal/*` exigem o header `X-Bot-Internal-Token`, validado em tempo constante (`crypto.timingSafeEqual` sobre hashes SHA-256 em `verifyBotInternalToken`).
- Token ausente → `401 Unauthorized` (`{ "msg": "Token interno do bot não informado.", "status": 401 }`).
- Token inválido → `403 Forbidden` (`{ "msg": "Token interno do bot inválido.", "status": 403 }`).

### Endpoints expostos pelo `bot` (somente rede `shima-net`)

| Método & Rota | Corpo (`JSON`, limite `16kb`) | Comportamento | Códigos HTTP possíveis |
|---|---|---|---|
| `GET /internal/health` | — | Retorna prontidão do servidor HTTP e da sessão WhatsApp: `{ "status": "ok", "botReady": boolean, "authenticated": boolean, "qrPending": boolean }`. | `200`, `401`, `403` |
| `POST /internal/dispatch/:id` | `{ courierName?, delivererName?, estimatedTime?, forceResend?, ... }` | Valida `:id` inteiro positivo, valida a sessão ativa do bot, envia a notificação WhatsApp ao cliente e **somente após confirmação do envio** atualiza `orders.status = 'Saiu para entrega'` (evitando travar pedidos em caso de falha/timeout). | `200`, `400` (`:id` inválido, pedido já despachado/cancelado ou sem telefone), `401`, `403`, `404` (pedido ou WhatsApp inexistente), `413`, `503` (bot offline/aguardando QR/reiniciando Chromium), `504` |
| `POST /internal/dispatch-last` | `{ phone?, courierName?, delivererName?, estimatedTime?, forceResend? }` | Despacha o último pedido `'Em preparo'` (maior `id`) para o telefone informado ou para o `Customer.phone` do pedido. | `200`, `400`, `401`, `403`, `404`, `413`, `503`, `504` |
| `POST /internal/send-order/:id` | `{ phone?, estimatedTime?, deliveryFee?, addressNumber?, items?, subtotal?, ... }` | Busca o pedido `:id` no MySQL e envia a mensagem de confirmação (`formatOrderMessage`). | `200`, `400`, `401`, `403`, `404`, `413`, `503`, `504` |
| `POST /internal/send-random` | `{ phone, ...appOrderData }` | **Desativado em `APP_ENV=production` (`403`).** Fora de produção, sorteia um pedido real existente na tabela `orders` e envia para `phone`. | `200`, `400` (`phone` ausente ou inválido), `401`, `403` (token inválido ou `APP_ENV=production`), `404`, `413`, `503`, `504` |
| `POST /internal/send-text` | `{ phone, text }` | Envia mensagem textual simples normalizando DDD+55 e preservando `@lid` / `@c.us`. | `200`, `400`, `401`, `403`, `404`, `413`, `503`, `504` |

> Rotas desconhecidas no `botApp.js` passam por `handler404` e `errorHandler`, preservando o contrato padrão `{ "msg": "...", "status": <código> }`.

---

## 6. Guia operacional (comandos do dia a dia)

### Configuração obrigatória de DNS Dual-Stack (IPv4 + IPv6)

Para evitar que usuários em redes exclusivamente IPv4 ou exclusivamente IPv6 recebam **erro de DNS ou timeout** ao acessar o site ou a API, configure **ambos** os registros `A` (IPv4) e `AAAA` (IPv6) apontando para a VPS no provedor DNS (ex.: Hostinger):

| Tipo | Nome (Host) | Destino | Finalidade |
|---|---|---|---|
| `A` | `@` (`shimaoriental.tech`) | IPv4 da VPS (`187.77.243.139`) | Acesso IPv4 ao site principal |
| `AAAA` | `@` (`shimaoriental.tech`) | IPv6 da VPS (`2a02:4780:6e:1d41::1`) | Acesso IPv6 ao site principal |
| `CNAME` | `www` | `shimaoriental.tech` | Redirecionamento `301` para domínio canônico (herda `A` e `AAAA` do `@`) |
| `A` | `api` | IPv4 da VPS (`187.77.243.139`) | Acesso IPv4 à API (`api.shimaoriental.tech`) |
| `AAAA` | `api` | IPv6 da VPS (`2a02:4780:6e:1d41::1`) | Acesso IPv6 à API (`api.shimaoriental.tech`) |

Valide após propagar:

```bash
dig +short shimaoriental.tech A && dig +short shimaoriental.tech AAAA
dig +short api.shimaoriental.tech A && dig +short api.shimaoriental.tech AAAA
curl -4 -sI https://shimaoriental.tech && curl -6 -sI https://shimaoriental.tech
curl -4 -sI https://api.shimaoriental.tech/health && curl -6 -sI https://api.shimaoriental.tech/health
```

### Subir toda a stack (`mysql` → `migrate` → `bot` → `api`)

```bash
# Construir as imagens e subir os serviços em segundo plano
docker compose up -d --build

# Acompanhar status e healthchecks
docker compose ps -a
```

### Autenticar o WhatsApp Web (primeira execução ou sessão expirada)

```bash
# Exibe o QR Code impresso pelo container bot no terminal
docker compose logs -f bot
```

1. No celular, abra **WhatsApp → Dispositivos conectados → Conectar dispositivo** e escaneie o QR Code exibido no log.
2. Após aparecer `Cliente do WhatsApp está pronto!`, a sessão fica salva no volume `wwebjs_auth` e sobrevive a reinícios.

### Migrations e seeders

```bash
# Migrations rodam automaticamente no serviço `migrate` a cada `docker compose up`.
# Para rodar seeders na subida quando o banco estiver vazio:
RUN_SEEDERS=true docker compose up -d --build

# Para popular ou atualizar o cardápio oficial (42 itens) e as peças unitárias (32 itens) sob demanda:
docker compose run --rm migrate npx sequelize-cli db:seed --seed 20261129120002-seed-menu-items.js && docker compose run --rm migrate npx sequelize-cli db:seed --seed 20261129120004-seed-units.js

# Para rodar todos os seeders manualmente em banco novo:
docker compose run --rm migrate npm run db:seed
```

### Utilitários CLI de WhatsApp dentro da stack Docker

Como `BOT_INTERNAL_URL=http://bot:3001` está ativa dentro do container `api`, os CLIs enviam a solicitação diretamente pela rede interna para o `bot` já conectado:

```bash
docker compose exec api npm run test:random -- 27988460599
docker compose exec api npm run test:dispatch -- 27988460599
docker compose exec api npm run test:dispatch -- 27988460599 24
```

### Verificar saúde interna e endpoints públicos

```bash
# Via Caddy (porta 80/443) ou API loopback (127.0.0.1:3000)
curl -i http://127.0.0.1/health
curl -i http://127.0.0.1/menu/
curl -i http://127.0.0.1:3000/health

# Swagger fica desabilitado por padrão (ENABLE_SWAGGER=false -> 404);
# para habilitar temporariamente em desenvolvimento local:
ENABLE_SWAGGER=true docker compose up -d api

# Comunicação interna api -> bot
docker compose exec -T api node -e "const {createBotClient}=require('./src/cfg/botClient.js');createBotClient().getHealth().then(h=>{console.log(h);process.exit(0)})"
```

### Passo a passo rápido de Deploy em VPS (Fase 1)

1. **Aponte o DNS** dos domínios (`api.shimaoriental.tech`, `shimaoriental.tech` e `www.shimaoriental.tech`) para o IP público da VPS (`Registro A`).
2. **Configure o firewall (UFW)** liberando apenas SSH, HTTP e HTTPS:
   ```bash
   sudo ufw default deny incoming
   sudo ufw default allow outgoing
   sudo ufw allow 22/tcp
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw allow 443/udp
   sudo ufw enable
   ```
3. **Gere ou ajuste o `.env` de produção** com segredos fortes e independentes (em VPS já em produção, preserve as senhas atuais e apenas adicione `FRONTEND_DOMAIN`, `FRONTEND_WWW_DOMAIN`, `FRONTEND_ROOT=/opt/Front/SHIMA` e `CORS_ORIGINS`):
   ```bash
   npm run env:generate -- --output .env
   # Confira DOMAIN (api.shimaoriental.tech), FRONTEND_DOMAIN (shimaoriental.tech), FRONTEND_WWW_DOMAIN (www.shimaoriental.tech), FRONTEND_ROOT (/opt/Front/SHIMA), CORS_ORIGINS (https://shimaoriental.tech,https://www.shimaoriental.tech) e TRUST_PROXY (1 para Caddy direto; 2 se usar Cloudflare na frente)
   ```
4. **Suba ou reinicie a stack e autentique o WhatsApp:**
   ```bash
   docker compose down
   docker compose up -d --build
   docker compose logs -f bot
   ```
   O Caddy emitirá e renovará automaticamente os certificados TLS Let's Encrypt de `api.shimaoriental.tech`, `shimaoriental.tech` e `www.shimaoriental.tech` assim que os domínios responderem na porta `80`/`443`. Para integrar `/opt/SHIMA` e `/opt/Front/SHIMA` automaticamente na VPS, execute `sudo bash /opt/Front/SHIMA/deploy/integrar-vps.sh` e valide com `sudo bash /opt/Front/SHIMA/deploy/verificar-vps.sh`.

### Backup diário automatizado, restauração e Graceful Shutdown (Fase 2)

- **Healthcheck real (`GET /health`) e Graceful Shutdown:**
  - `GET /health` roda fora do `express-rate-limit` (com `Cache-Control: no-store`), valida `db.sequelize.authenticate()` (timeout de `5s`) e retorna `200 { "status": "ok", "database": "up", "uptime": ... }` ou `503` quando o MySQL estiver indisponível (`"down"`) ou a API estiver encerrando (`"closing"`).
  - Ao receber `SIGTERM` ou `SIGINT`, `src/cfg/gracefulShutdown.js` marca `app.locals.isShuttingDown = true`, derruba conexões keep-alive ociosas (`server.closeIdleConnections()`), drena requisições em voo via `server.close(...)` e fecha o pool Sequelize antes de encerrar o processo (`SHUTDOWN_TIMEOUT_MS`, padrão `10000ms`), evitando `502 Bad Gateway` no Caddy durante atualizações do container `api`.
- **Backup, verificação automática de restore e Cron na VPS:**
  ```bash
  # Gerar backup consistente (.sql.gz + .sha256)
  npm run db:backup

  # Testar restore ponta a ponta em banco temporário isolado (limpa tudo ao terminar)
  npm run db:backup:verify

  # Restaurar manualmente um arquivo específico (valida SHA-256 e gzip antes de aplicar)
  npm run db:restore -- ./backups/shima_database_YYYYMMDD_HHMMSS.sql.gz
  ```
  - Para agendar backup diário às 03:00 na VPS, copie e ajuste o caminho do projeto em [`scripts/shima-backup.cron`](scripts/shima-backup.cron) para `/etc/cron.d/shima-backup`.

### Recuperar acesso quando `MYSQL_ROOT_PASSWORD` do `.env` diverge do volume `mysql-data` (`Access denied for user 'root'`)

Na imagem oficial do MySQL, a variável `MYSQL_ROOT_PASSWORD` definida no `.env` **só é aplicada na primeira inicialização** quando o volume `mysql-data` (`/var/lib/mysql`) ainda está vazio. Se o `.env` da VPS for alterado ou regenerado depois que o banco já existe, o container `mysql` continua usando a senha antiga gravada no disco, enquanto `migrate` tenta autenticar com a senha nova — o que gera `Access denied for user 'root'@'...'` no `migrate` (que agora interrompe rapidamente após `2` tentativas com orientação explícita, sem esperar `30` ciclos).

> **Atenção:** **nunca** execute `docker compose down -v` para tentar corrigir esse erro, pois a flag `-v` apaga permanentemente os volumes `mysql-data` (banco de dados) e `wwebjs_auth` (sessão conectada do WhatsApp).

Para ressincronizar com segurança a senha do `root` no volume existente com o valor atual de `MYSQL_ROOT_PASSWORD` no `.env` (sem perder dados e mantendo o WhatsApp autenticado):

```bash
npm run db:sync-root
```

Esse script ([`scripts/sync-mysql-root.sh`](scripts/sync-mysql-root.sh)) normaliza eventuais quebras de linha Windows (`CRLF`) no `.env`, para apenas `mysql`, `api` e `bot`, sobe um processo MySQL temporário isolado (`--skip-grant-tables --skip-networking`), atualiza `'root'@'localhost'` e `'root'@'%'` e sobe a stack novamente com `docker compose up -d` para que `migrate` ressincronize `shima_app` automaticamente.

### Rodar bateria completa de testes (`npm run test`)

Com o container `mysql-container` rodando (exposto em `127.0.0.1:3306`), execute no host:

```bash
npm run test
```

### Derrubar / atualizar apenas um serviço

```bash
# Atualizar somente a API sem desconectar o WhatsApp no container bot
docker compose up -d --build --no-deps api

# Reiniciar apenas o bot mantendo volumes e sessão
docker compose restart bot

# Parar containers mantendo os volumes (mysql-data, wwebjs_auth, wwebjs_cache)
docker compose down
```

---

## 7. Diagnóstico rápido de falhas

- **`api` retorna `503` em `PATCH /pedidos/:id/despachar`:**
  - Verifique `docker compose logs -f bot` e `getHealth()`. Se `qrPending: true` ou `botReady: false`, escaneie o QR Code do WhatsApp no log do `bot`.
- **Container `bot` falha ao abrir o Chromium (`SingletonLock` / `DevToolsActivePort`):**
  - Confirme que há apenas **1 réplica** de `shima-bot` montando o volume `wwebjs_auth` e que `BOT_SKIP_LOCK_CLEANUP` não está definido como `true`.
- **`migrate` falha no boot com `Access denied for user 'root'` ou erro de conexão ao MySQL:**
  - Quando a senha em `MYSQL_ROOT_PASSWORD`/`DB_PASS` do `.env` diverge do volume `mysql-data` existente, `scripts/docker-migrate.js` falha rapidamente após `2` tentativas (`ER_ACCESS_DENIED_ERROR` / `1045`). Execute `npm run db:sync-root` para ressincronizar a senha no volume sem perder dados nem deslogar o WhatsApp.
- **`Port 3000 is already allocated` ao rodar `docker compose up`:**
  - Encerre o `node server.js` local na porta `3000` ou suba o container em outra porta com `DOCKER_API_PORT=3002 docker compose up -d`.
- **Erro `JWTSECRET` ou `BOT_INTERNAL_TOKEN` inválido no boot:**
  - Garanta `JWTSECRET` com pelo menos 32 caracteres no `.env` (e, se definir `BOT_INTERNAL_TOKEN`, também com pelo menos 32 caracteres).
