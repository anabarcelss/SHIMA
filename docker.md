# Arquitetura Docker e Deploy — Shimã Sushi API (SHIMA)

Documentação completa dos containers, imagens, volumes, rede interna, variáveis de ambiente, endpoints internos do bot e procedimentos operacionais do ambiente Docker do projeto **Shimã Sushi**.

---

## 1. Visão geral da arquitetura desacoplada

Em vez de empacotar API, navegador Chromium do WhatsApp e MySQL em um único container, a stack segue uma topologia desacoplada em **4 serviços** sobre a rede privada `shima-net`:

```mermaid
flowchart LR
    Host["Host / Cliente HTTP (:3000)"] -->|"HTTP :3000"| API["api (shima-api)\nExpress 5 + Swagger\nSem Chromium"]
    API -->|"SQL :3306 (shima-net)"| DB["mysql (mysql-container)\nMySQL + volume mysql-data"]
    API -->|"HTTP :3001 + X-Bot-Internal-Token"| BOT["bot (shima-bot)\nBot WhatsApp + Chromium\nVolumes wwebjs_auth / wwebjs_cache"]
    BOT -->|"SQL :3306 (shima-net)"| DB
    MIG["migrate (shima-migrate)\nJob init (db:migrate / seeders)"] -->|"SQL :3306"| DB
    HostTest["Testes / CLI no Host (127.0.0.1:3306)"] -->|"Port bind local"| DB
```

### Por que os serviços são separados?

1. **Isolamento de memória e estabilidade (`api` vs `bot`):** o `bot` executa `whatsapp-web.js` com Chromium headless (`shm_size: 1gb`). Reinícios ou picos de RAM do navegador não derrubam o servidor Express da API (`server.js`).
2. **Deploy independente sem desconectar o WhatsApp:** atualizações na camada HTTP da `api` não encerram a sessão ativa do WhatsApp Web no container `bot`.
3. **Imagem da API enxuta:** `Dockerfile.api` define `PUPPETEER_SKIP_DOWNLOAD=true` e não instala o Chromium nem dependências gráficas Linux.
4. **Banco stateful dedicado:** `mysql` possui ciclo de vida próprio, volume persistente (`mysql-data`), `healthcheck` nativo e exposição restrita a `127.0.0.1:3306` no host.
5. **Inicialização ordenada de schema (`migrate`):** `shima-migrate` aguarda o MySQL saudável e executa `npx sequelize-cli db:migrate` antes que `bot` e `api` iniciem.

---

## 2. Registro dos containers (`docker-compose.yml`)

| Serviço (`compose`) | Nome do Container | Imagem / Dockerfile | Rede / Exposição | `depends_on` | `restart` | Finalidade |
|---|---|---|---|---|---|---|
| `mysql` | `mysql-container` | `mysql:latest` | `shima-net`<br>Host: `127.0.0.1:3306:3306` | — | `unless-stopped` | Banco relacional MySQL com persistência em `mysql-data`. |
| `migrate` | `shima-migrate` | `shima-api:latest` (`Dockerfile.api`) | `shima-net`<br>(sem portas) | `mysql` (`service_healthy`) | `"no"` | Container efêmero de inicialização: aguarda o MySQL, roda `db:migrate` e, se `RUN_SEEDERS=true`, aplica seeders com segurança. |
| `bot` | `shima-bot` | `shima-bot:latest` (`Dockerfile.bot`) | `shima-net`<br>`expose: 3001` (somente rede interna) | `mysql` (`service_healthy`),<br>`migrate` (`service_completed_successfully`) | `unless-stopped` | Mantém o cliente `whatsapp-web.js` + Chromium (`/usr/bin/chromium`) e expõe a API HTTP interna (`/internal/*`) na porta `3001`. |
| `api` | `shima-api` | `shima-api:latest` (`Dockerfile.api`) | `shima-net`<br>Host: `${DOCKER_API_PORT:-${APP_PORT:-3000}}:3000` | `mysql` (`service_healthy`),<br>`migrate` (`service_completed_successfully`),<br>`bot` (`service_healthy`) | `unless-stopped` | API REST Express 5 (`server.js`), autenticação JWT, RBAC/anti-IDOR, Swagger UI (`/api-docs`) e despacho via HTTP interno para `http://bot:3001`. |

### Detalhes dos Dockerfiles e build

#### `Dockerfile.api` (`deps` + `runtime` em `node:22-bookworm-slim`)
- **Estágio `deps`:**
  - Instala `git`, `ca-certificates`, `python3`, `make`, `g++` para compilar módulos nativos (`bcrypt`) e clonar o fork `github:wwebjs/whatsapp-web.js` do `package-lock.json` via HTTPS (`git config --global url."https://github.com/".insteadOf "ssh://git@github.com/"` e `"git@github.com:"`).
  - Define `PUPPETEER_SKIP_DOWNLOAD=true` para não baixar binário de Chromium.
  - Executa `npm ci --include=dev` mantendo `swagger-ui-express` (que permanece em `devDependencies` conforme `REG-019`) disponível quando `ENABLE_SWAGGER=true`.
- **Estágio `runtime`:**
  - Copia `node_modules`, `package.json`, `package-lock.json`, `.sequelizerc`, `app.js`, `server.js`, `src/`, `scripts/` e os CLIs `tests/sendRandomOrder.js` e `tests/dispatchLastOrder.js`.
  - Executa como usuário não-privilegiado `USER node` na porta `3000`.
  - **`HEALTHCHECK`:** `fetch('http://127.0.0.1:' + (process.env.APP_PORT || 3000) + '/')` a cada `30s`.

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
| Rede bridge | `shima-net` | Todos os 4 containers | Isola o tráfego interno (`mysql`, `bot:3001`). Apenas `api:3000` e `mysql` em `127.0.0.1:3306` ficam acessíveis do host. |
| Volume MySQL | `mysql-data` | `/var/lib/mysql` (`mysql`) | Persiste tabelas, registros e `SequelizeMeta` entre recriações do container. |
| Volume Auth WhatsApp | `wwebjs_auth` | `/app/.wwebjs_auth` (`bot`) | Persiste a sessão `LocalAuth` (`clientId: 'shima'`) para evitar novo QR Code a cada restart. **Nunca** monte o mesmo volume em dois containers `bot` simultaneamente. |
| Volume Cache WhatsApp | `wwebjs_cache` | `/app/.wwebjs_cache` (`bot`) | Cache local da versão web do WhatsApp (`webVersionCache: local`). |

### Limpeza automática de `SingletonLock` no boot (`src/cfg/botInternalAuth.js`)

Ao encerrar um container de forma abrupta, o Chromium pode deixar arquivos ou **symlinks quebrados** (`SingletonLock`, `SingletonCookie`, `SingletonSocket`, `DevToolsActivePort`) dentro de `/app/.wwebjs_auth/session-shima`. Como `fs.existsSync` retorna `false` para symlinks quebrados, a função `cleanStaleChromiumLocks(authDir)` (executada automaticamente por `src/botServer.js`, salvo `BOT_SKIP_LOCK_CLEANUP=true`) inspeciona via `fs.lstatSync` e remove com `fs.rmSync(..., { force: true })` tanto na raiz de `.wwebjs_auth` quanto em `session-*` e `session-*/Default`.

---

## 4. Variáveis de ambiente

Todas as variáveis são lidas do arquivo `.env` na raiz (nunca versionado) com fallback explícito no `docker-compose.yml` para chaves legadas (`HOST`, `USERDB`, `PASSWORD`, `DATABASE`, `PORT`).

| Variável | Padrão / Fallback | Usada em | Descrição |
|---|---|---|---|
| `APP_PORT` | `3000` | `api` | Porta interna da API HTTP (`resolveServerPort` ignora `PORT=3306` legado). |
| `DOCKER_API_PORT` | `${APP_PORT:-3000}` | `compose` (`api`) | Porta publicada no host para a `api` (`<host>:3000`). Útil para subir instância paralela sem conflito. |
| `NODE_ENV` | `production` (nos containers) | `api`, `bot`, `migrate` | Define o bloco do `src/config/config.js` e suprime logs detalhados em erros `500` não esperados. |
| `ENABLE_SWAGGER` | `true` (no container `api`) | `api` | Controla exposição de `/api-docs` e `/api-docs.json` mesmo com `NODE_ENV=production` (`mountSwagger.js`). Defina `false` para ocultar em produção pública. |
| `DB_HOST` / `HOST` | `mysql` (no Compose) / `127.0.0.1` (host) | `api`, `bot`, `migrate` | Hostname do MySQL (`mysql` dentro da `shima-net`). |
| `DB_PORT` | `3306` | `api`, `bot`, `migrate` | Porta TCP do MySQL. |
| `DB_USER` / `USERDB` | `root` (fallback) | `api`, `bot`, `migrate` | Usuário de conexão do Sequelize ao MySQL. |
| `DB_PASS` / `PASSWORD` | — | `api`, `bot`, `migrate`, `mysql` | Senha do usuário MySQL. |
| `MYSQL_ROOT_PASSWORD` | `${PASSWORD:-${DB_PASS}}` | `mysql` | Senha do usuário `root` do container MySQL. |
| `DB_NAME` / `DATABASE` | `shima_database` | `api`, `bot`, `migrate`, `mysql` | Banco principal da aplicação. |
| `DB_NAME_PROD` | `${DB_NAME:-${DATABASE}}` | `api`, `bot`, `migrate` | Banco usado quando `NODE_ENV=production`. |
| `DB_NAME_TEST` | `${DB_NAME}` | Host (`npm run test`) | Banco utilizado na suíte de testes (`NODE_ENV=test`). |
| `SALTROUNDS` | `10` (inteiro `4..31`) | `api`, `bot` | Custo do `bcrypt` validado no boot por `validateEnv.js`. |
| `JWTSECRET` | Obrigatória (`>= 32` chars) | `api`, `bot` | Segredo `HS256` dos tokens JWT (`issuer: 'shima-api'`) e base da derivação HMAC quando `BOT_INTERNAL_TOKEN` não é informado. |
| `BOT_INTERNAL_URL` | `http://bot:3001` (na `api`) / vazio no host | `api`, CLIs | Quando definida, `src/cfg/botClient.js` usa HTTP remoto em vez de carregar `whatsappWeb.js` no processo da API. |
| `BOT_INTERNAL_PORT` | `3001` | `bot` | Porta HTTP interna escutada por `src/botServer.js`. |
| `BOT_INTERNAL_TOKEN` | Derivado via `HMAC-SHA256(JWTSECRET, 'shima-bot-internal-v1')` | `api`, `bot` | Segredo compartilhado no header `X-Bot-Internal-Token`. Se definido explicitamente, deve ter `>= 32` caracteres. |
| `BOT_HTTP_TIMEOUT_MS` | `25000` | `api` | Timeout (ms) das requisições HTTP da `api` para o `bot` (`504` ao expirar). |
| `BOT_SKIP_LOCK_CLEANUP` | `false` | `bot` | Quando `true`, desativa a remoção automática de locks órfãos no boot do `botServer.js`. |
| `CHROME_EXECUTABLE_PATH` | `/usr/bin/chromium` (no `bot`) | `bot` | Caminho do binário Chrome/Chromium usado pelo Puppeteer. |
| `RUN_SEEDERS` | `false` | `migrate` | Quando `true`, executa `db:seed:all` se `customers` estiver vazia ou apenas o seeder idempotente do cardápio oficial (`#01`–`#12`) caso já existam clientes. |
| `SEED_USER_PASSWORD` / `SEED_ADMIN_PASSWORD` | Aleatória em runtime | `migrate` (quando seedar) | Senhas opcionais usadas por `src/seeders/20261110230612-demo-customers.js`. |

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
| `POST /internal/dispatch/:id` | `{ courierName?, delivererName?, estimatedTime?, forceResend?, ... }` | Valida `:id` inteiro positivo, aguarda/verifica bot pronto, atualiza `orders.status = 'Saiu para entrega'` e envia notificação WhatsApp ao cliente. | `200`, `400` (`:id` inválido, pedido já despachado/cancelado ou sem telefone), `401`, `403`, `404` (pedido ou WhatsApp inexistente), `413`, `503` (bot offline/aguardando QR), `504` |
| `POST /internal/dispatch-last` | `{ phone?, courierName?, delivererName?, estimatedTime?, forceResend? }` | Despacha o último pedido `'Em preparo'` (maior `id`) para o telefone informado ou para o `Customer.phone` do pedido. | `200`, `400`, `401`, `403`, `404`, `413`, `503`, `504` |
| `POST /internal/send-order/:id` | `{ phone?, estimatedTime?, deliveryFee?, addressNumber?, items?, subtotal?, ... }` | Busca o pedido `:id` no MySQL e envia a mensagem de confirmação (`formatOrderMessage`). | `200`, `400`, `401`, `403`, `404`, `413`, `503`, `504` |
| `POST /internal/send-random` | `{ phone, ...appOrderData }` | Sorteia um pedido real existente na tabela `orders` e envia para `phone`. | `200`, `400` (`phone` ausente ou inválido), `401`, `403`, `404`, `413`, `503`, `504` |
| `POST /internal/send-text` | `{ phone, text }` | Envia mensagem textual simples normalizando DDD+55 e preservando `@lid` / `@c.us`. | `200`, `400`, `401`, `403`, `404`, `413`, `503`, `504` |

> Rotas desconhecidas no `botApp.js` passam por `handler404` e `errorHandler`, preservando o contrato padrão `{ "msg": "...", "status": <código> }`.

---

## 6. Guia operacional (comandos do dia a dia)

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

# Para popular ou atualizar o cardápio oficial (#01 a #12) sob demanda:
docker compose run --rm migrate npx sequelize-cli db:seed --seed 20261116223000-demo-menu-items.js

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
# API e Swagger no host
curl -i http://127.0.0.1:3000/
curl -i http://127.0.0.1:3000/api-docs.json
curl -i http://127.0.0.1:3000/menu/

# Comunicação interna api -> bot
docker compose exec -T api node -e "const {createBotClient}=require('./src/cfg/botClient.js');createBotClient().getHealth().then(h=>{console.log(h);process.exit(0)})"
```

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
- **`migrate` falha no boot com erro de conexão ao MySQL:**
  - Verifique se `DB_USER` / `DB_PASS` (ou `USERDB` / `PASSWORD`) e `MYSQL_ROOT_PASSWORD` no `.env` coincidem com as credenciais já gravadas no volume `mysql-data`.
- **`Port 3000 is already allocated` ao rodar `docker compose up`:**
  - Encerre o `node server.js` local na porta `3000` ou suba o container em outra porta com `DOCKER_API_PORT=3002 docker compose up -d`.
- **Erro `JWTSECRET` ou `BOT_INTERNAL_TOKEN` inválido no boot:**
  - Garanta `JWTSECRET` com pelo menos 32 caracteres no `.env` (e, se definir `BOT_INTERNAL_TOKEN`, também com pelo menos 32 caracteres).
