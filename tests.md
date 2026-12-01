# Bateria de Testes — Shimã Sushi API & Bot do WhatsApp

Documentação completa da estrutura de testes em `tests/`, dos comandos executáveis via `npm run test` e de **todos os cenários e resultados possíveis** para a API REST, as funções do bot de WhatsApp e os utilitários CLI.

---

## 1. Estrutura da pasta `tests/`

```text
tests/
├── runTests.js              # Orquestrador principal acionado por `npm run test`
├── api.test.js              # Bateria automatizada dos endpoints HTTP da API
├── whatsappBot.test.js      # Bateria automatizada do Bot WhatsApp
├── regression.test.js       # Suíte de não-regressão (REG-001..REG-032)
├── inputValidation.test.js  # Suíte de sanitização e validação de input
├── securityHardening.test.js# Suíte isolada de hardening de segurança sem MySQL (AUD-01..AUD-16, Q1-A..Q5 e migration de Entradas/Bebidas — 13 testes)
├── sendRandomOrder.js       # Utilitário CLI (dev local): sorteia um pedido real do banco e envia no WhatsApp
└── dispatchLastOrder.js     # Utilitário CLI executável: libera pedido para entrega como admin e notifica
```

---

## 2. Pré-requisitos

1. **Dependências instaladas:** `npm install`
2. **Arquivo `.env` configurado na raiz** com as variáveis usadas pelo bcrypt e JWT (`SALTROUNDS`, `JWTSECRET`).
3. **Banco MySQL ativo e migrado:**
   ```bash
   docker compose up -d
   npx sequelize-cli db:migrate
   npx sequelize-cli db:seed:all
   ```
   > As suítes `tests/api.test.js` e `tests/whatsappBot.test.js` criam seus próprios registros temporários no MySQL (identificados por timestamp único) e os removem automaticamente no bloco `after()`, mantendo os dados originais intactos.
4. **Sessão WhatsApp Web conectada (somente para os modos ao vivo `--random`, `--dispatch` ou `npm run test -- <numero>`):**
   - Inicie o cliente principal (`node src/cfg/whatsappWeb.js`) e escaneie o QR Code se ainda não houver sessão salva em `.wwebjs_auth/`.
   - Os modos automatizados padrão (`npm run test`, `--api`, `--bot`) usam dublês controlados para WhatsApp/Puppeteer e **não** disparam mensagens reais nem interferem no navegador em execução.

---

## 3. Comandos disponíveis

| Comando | O que executa | Envia WhatsApp real? | Código de saída esperado |
|---|---|---|---|
| `npm run test` | Bateria completa automatizada: `api.test.js` + `whatsappBot.test.js` + `regression.test.js` + `inputValidation.test.js` + `securityHardening.test.js` + validação CLI sem argumentos | Não | `0` (tudo passou) ou `1` (alguma falha) |
| `npm run test -- --api` (ou `npm run test:api`) | Apenas a suíte HTTP `tests/api.test.js` | Não | `0` ou `1` |
| `npm run test -- --bot` (ou `npm run test:bot`) | Apenas a suíte funcional `tests/whatsappBot.test.js` | Não | `0` ou `1` |
| `npm run test -- --regression` (ou `npm run test:regression`) | Apenas a suíte de não-regressão `tests/regression.test.js` | Não | `0` ou `1` |
| `npm run test -- --validation` (ou `npm run test:validation`) | Apenas a suíte de sanitização e validação `tests/inputValidation.test.js` | Não | `0` ou `1` |
| `npm run test -- --security` (ou `npm run test:security`) | Apenas a suíte isolada de hardening de segurança `tests/securityHardening.test.js` (**não exige MySQL**) | Não | `0` ou `1` |
| `npm run test -- --random <numero>` (ou `npm run test:random -- <numero>`) | Executa `tests/sendRandomOrder.js <numero>` | Sim | `0` (enviado) ou `1` (erro/args inválidos) |
| `npm run test -- --dispatch <numero> [id]` (ou `npm run test:dispatch -- <numero> [id]`) | Executa `tests/dispatchLastOrder.js <numero> [id]` como admin | Sim | `0` (enviado) ou `1` (erro/args inválidos) |
| `npm run test -- <numero>` (ou `--all <numero>`) | Bateria automatizada completa + envio aleatório + despacho de um pedido temporário limpo ao final | Sim | `0` ou `1` |
| `npm run test -- --help` | Exibe ajuda rápida dos modos no terminal | Não | `0` |

> Também é possível chamar os scripts CLI diretamente:
> ```bash
> node tests/sendRandomOrder.js 27988460599
> ./tests/sendRandomOrder.js 27988460599
> node tests/dispatchLastOrder.js 27988460599
> ./tests/dispatchLastOrder.js 27988460599 24
> ```

---

## 4. Bateria de Testes da API (`tests/api.test.js`)

A suíte sobe o servidor Express (`app.js`) em porta efêmera (`127.0.0.1:0`), injeta um dublê de `src/cfg/whatsappWeb.js` (que persiste no MySQL via `OrderServices` mas simula o envio WhatsApp) e testa todas as rotas abaixo.

### Padrão de resposta de erro da API
Todos os erros tratados pelo `errorHandler` seguem o formato JSON:
```json
{ "msg": "<mensagem descritiva>", "status": 400 }
```

### 4.1 Rotas gerais e middleware 404

| Método & Rota | Cenário testado | Resultado possível | Payload / Comportamento esperado |
|---|---|---|---|
| `GET /` | Raiz da API | `200 OK` | Texto `"Shimã Sushi API"` |
| `GET /rota-que-nao-existe` | Rota não mapeada (`handler404`) | `404 Not Found` | `{ "msg": "Página não encontrada", "status": 404 }` |
| `GET /api-docs.json` | Especificação OpenAPI 3.0.3 e paridade automática Express ↔ OpenAPI | `200 OK` | JSON OpenAPI `3.0.3` com `bearerAuth`, schemas principais (`Customer`, `Address`, `MenuItem`, `MenuImage`, `Order`, `ErrorResponse`), cobertura de 100% das 32 rotas do Express e paridade de segurança (`tokenValidate` ↔ `bearerAuth`) |
| `GET /api-docs` / `GET /api-docs/` | Interface Swagger UI | `301` / `200 OK` | Redireciona para `/api-docs/`, serve HTML com título `"Shimã Sushi API — Documentação Swagger"` e `/api-docs/swagger-ui-init.js` (`200 OK`) |

### 4.2 Clientes & Autenticação (`/register`, `/users/`, `/login`)

| Método & Rota | Cenário testado | Resultado possível | Payload / Comportamento esperado |
|---|---|---|---|
| `POST /register` | Campos obrigatórios ausentes | `400 Bad Request` | `{ "msg": "Todos os campos obrigatórios (name, password, repeatPassword, email, address, phone) devem ser informados", "status": 400 }` |
| `POST /register` | `password !== repeatPassword` | `400 Bad Request` | `{ "msg": "As senhas não coincidem", "status": 400 }` |
| `POST /register` | E-mail já cadastrado | `400 Bad Request` | `{ "msg": "Email já cadastrado", "status": 400 }` |
| `POST /register` / `POST /users/` | Cadastro válido | `201 Created` | `{ "msg": "Usuário criado com sucesso", "user": { ... } }` com `role: "user"` e **sem** campo `password` |
| `POST /login` | `email` ou `password` ausentes | `400 Bad Request` | `{ "msg": "Email e senha são obrigatórios", "status": 400 }` |
| `POST /login` | E-mail não encontrado ou senha incorreta | `401 Unauthorized` | `{ "msg": "Email ou senha inválidos", "status": 401 }` (resposta uniforme anti-enumeração) |
| `POST /login` | Credenciais válidas (cliente ou admin) | `200 OK` | `{ "msg": "Tudo correto, Logando", "token": "<jwt>" }` + header `authorization` |
| `GET /users/` | Sem token / Não-admin / Admin | `401` / `403` / `200 OK` | Array de clientes sem `password` (exclusivo `admin`) |
| `GET /users/:id` | Sem token / Outro usuário (BOLA) / Dono / Inexistente (`admin`) | `401` / `403` / `200` / `404` | Objeto do cliente sem `password` |
| `PUT /users/:id` | Sem token / Outro usuário / Sem `currentPassword` / `currentPassword` errada / Corpo `{}` / ID inexistente / Válido | `401` / `403` / `400` / `401` / `400` / `404` / `200` | `{ "msg": "Alterado com sucesso", "update": true }` (nova senha re-criptografada e validada via `/login`) |
| `DELETE /users/:id` | Sem token / Outro usuário (BOLA) / ID inexistente (`admin`) / Exclusão válida (`admin`) | `401` / `403` / `404` / `200` | `{ "msg": "ID <id> deletado com sucesso" }` |

### 4.3 Cardápio (`/menu/`) e Imagens (`/menu-images/`, `/menu/:id/images`)

| Método & Rota | Cenário testado | Resultado possível | Payload / Comportamento esperado |
|---|---|---|---|
| `GET /menu/` | Listagem pública | `200 OK` | Array de itens do cardápio incluindo `images` ordenadas |
| `GET /menu/:id` | Item existente / Inexistente (`999999`) / `:id` inválido | `200` / `404` / `400` | Objeto `Menu_item` (com `images`) ou erro padronizado |
| `POST /menu/` | Sem token / Token inválido / Não-admin (`user`) | `401` / `401` / `403` | `{ "msg": "...", "status": 401 \| 403 }` |
| `POST /menu/` | Corpo `{}` vazio com token `admin` | `400 Bad Request` | `{ "msg": "Dados para criação não fornecidos", "status": 400 }` |
| `POST /menu/` | Dados válidos com token `admin` (com ou sem `images` / `image_url`) | `201 Created` | Objeto criado com `id` e array `images` |
| `PUT /menu/:id` | Sem token / Não-admin (`user`) | `401` / `403` | `401` / `403` |
| `PUT /menu/:id` | Corpo `{}` vazio | `400 Bad Request` | `RequisicaoIncorreta` (`400`) |
| `PUT /menu/:id` | ID inexistente | `404 Not Found` | `NotFound` (`404`) |
| `PUT /menu/:id` | Atualização válida com token `admin` | `200 OK` | `{ "msg": "Alterado com sucesso", "update": true }` |
| `DELETE /menu/:id` | Sem token / Não-admin (`user`) | `401` / `403` | `401` / `403` |
| `DELETE /menu/:id` | ID inexistente (`admin`) | `404 Not Found` | `404` |
| `DELETE /menu/:id` | Exclusão válida com token `admin` | `200 OK` | `{ "msg": "ID <id> deletado com sucesso" }` (exclui `menu_images` em cascata) |
| `GET /menu-images/` / `GET /menu/:id/images` | Leitura pública, filtro `?menu_item_id=`, query inválida (`400`) ou item inexistente (`404`) | `200` / `400` / `404` | Array de `Menu_image` ordenado por `is_primary DESC, id ASC` |
| `GET /menu-images/:id` | Imagem existente / inexistente (`999999`) / `:id` inválido | `200` / `404` / `400` | Objeto `Menu_image` ou erro padronizado |
| `POST /menu-images/` / `POST /menu/:id/images` | Sem token (`401`), não-admin (`403`), FK inexistente (`400` ou `404`) ou válido como `admin` (`201`) | `401` / `403` / `400` / `404` / `201` | Cria imagem vinculada; primeira imagem do item é marcada automaticamente como `is_primary: true` e novas `is_primary: true` desmarcam a anterior |
| `PUT /menu-images/:id` | Sem token (`401`), não-admin (`403`), corpo vazio/FK inexistente (`400`), ID inexistente (`404`) ou atualização válida (`200`) | `401` / `403` / `400` / `404` / `200` | `{ "msg": "Alterado com sucesso", "update": true }` |
| `DELETE /menu-images/:id` | Sem token (`401`), não-admin (`403`), ID inexistente (`404`) ou exclusão válida (`200`) | `401` / `403` / `404` / `200` | `{ "msg": "ID <id> deletado com sucesso" }` (promove a mais antiga restante se a removida era principal) |

### 4.4 Pedidos & Despacho pelo Admin (`/pedidos/`)

| Método & Rota | Cenário testado | Resultado possível | Payload / Comportamento esperado |
|---|---|---|---|
| `POST /pedidos/` | Sem token / `customer_id` alheio (`user`) | `401` / `403` | `401` / `403` |
| `POST /pedidos/` | Corpo `{}` vazio | `400 Bad Request` | `{ "msg": "Dados para criação não fornecidos", "status": 400 }` |
| `POST /pedidos/` | `customer_id` ou `order_items_id` inexistente | `400 Bad Request` | `{ "msg": "Cliente ou item do cardápio não encontrado", "status": 400 }` |
| `POST /pedidos/` | Pedido válido com token (`total_amount` ignorado e calculado no servidor; `payment_method` enviado no `req.body` ou padrão `'Pix'`) | `201 Created` | Pedido criado com `customer_id` do JWT, `total_amount` do cardápio, `status: "Em preparo"` e `payment_method` normalizado (`Cartão Crédito`, `Cartão Débito`, `Cartão Crédito e Débito`, `Pix`, `Voucher` ou `Dinheiro`) |
| `POST /pedidos/` | `payment_method` fora da lista permitida ou tipo inválido | `400 Bad Request` | `{ "msg": "Forma de pagamento inválida...", "status": 400 }` |
| `GET /pedidos/` | Sem token / Com token | `401` / `200 OK` | Cliente recebe apenas os próprios pedidos; `admin` recebe todos |
| `GET /pedidos/:id` | Sem token / Pedido alheio (BOLA) / Dono / Inexistente (`admin`) | `401` / `403` / `200` / `404` | Registro do pedido ou erro padronizado |
| `PUT /pedidos/:id` | Sem token / Não-admin / Corpo vazio / Inexistente / Válido (`admin`) | `401` / `403` / `400` / `404` / `200` | `{ "msg": "Alterado com sucesso", "update": true }` |
| `PATCH /pedidos/:id/despachar` | Sem token | `401 Unauthorized` | `401` |
| `PATCH /pedidos/:id/despachar` | Token de cliente comum (`role: "user"`) | `403 Forbidden` | `{ "msg": "Acesso negado: apenas administradores podem liberar pedidos para entrega.", "status": 403 }` |
| `PATCH /pedidos/:id/despachar` | Bot WhatsApp desconectado/não pronto | `503 Service Unavailable` | `{ "msg": "Cliente do WhatsApp ainda não está pronto para enviar mensagens.", "status": 503 }` |
| `PATCH /pedidos/:id/despachar` | Pedido inexistente (`999999`) | `404 Not Found` | `{ "msg": "Pedido #999999 não encontrado.", "status": 404 }` |
| `PATCH /pedidos/:id/despachar` | Token `admin` + pedido `'Em preparo'` | `200 OK` | `{ "msg": "Pedido #<id> liberado para entrega e cliente notificado.", "orderId": <id>, "status": "Saiu para entrega", "chatId": "..." }` |
| `PATCH /pedidos/:id/despachar` | Pedido já liberado ou `'Cancelado'` | `400 Bad Request` | Erro descritivo (`400`) |
| `PATCH /pedidos/despachar-ultimo` | Token `role: "user"` | `403 Forbidden` | `403` |
| `PATCH /pedidos/despachar-ultimo` | Sem pedidos pendentes no banco | `404 Not Found` | `{ "msg": "Não há pedidos pendentes (\"Em preparo\") aguardando liberação para entrega.", "status": 404 }` |
| `PATCH /pedidos/despachar-ultimo` | Token `admin` + existe pedido `'Em preparo'` | `200 OK` | Seleciona o maior `id` pendente, atualiza `status` para `"Saiu para entrega"` e retorna `200` |
| `DELETE /pedidos/:id` | Sem token / Não-admin / Inexistente / Válido (`admin`) | `401` / `403` / `404` / `200` | `{ "msg": "ID <id> deletado com sucesso" }` |

> **Observação sobre erros `500`:** Qualquer erro inesperado não mapeado no `errorHandler.js` retorna `{ "msg": "Erro interno do servidor", "status": 500 }`.

---

## 5. Bateria Funcional do Bot WhatsApp (`tests/whatsappBot.test.js`) e Scripts CLI

A suíte intercepta `whatsapp-web.js` e `puppeteer` via `Module._load` antes de carregar `src/cfg/whatsappWeb.js`, garantindo testes determinísticos contra o banco MySQL real sem tocar no navegador em segundo plano.

### 5.1 Funções exportadas testadas (`src/cfg/whatsappWeb.js`)

| Função | Cenários e Resultados Possíveis |
|---|---|
| `formatOrderMessage(order, appOrderData)` | Retorna `string` com cabeçalho `🍣 *Shimã Sushi — Confirmação de Pedido*`, número do pedido, nome, telefone formatado `(DD) 9XXXX-XXXX`, endereço + complemento (`Nº ...`), itens (lista do app ou inferência de quantidade `total_amount / price`), hora (`America/Sao_Paulo`), tempo estimado, preço, taxa (`Grátis (R$ 0,00)` ou `R$ X,XX`), total e forma de pagamento (`💳 *Forma de pagamento:* ...`, quando presente). |
| `formatDispatchMessage(order, dispatchData)` | Retorna `string` com cabeçalho `🛵 *Shimã Sushi — Pedido Saiu para Entrega!*`, status `Saiu para entrega`, linha opcional `🏍️ *Entregador:* ...` (quando `courierName`/`delivererName` for informado), previsão padrão `20 a 30 minutos` (ou customizada), resumo do pedido e forma de pagamento (quando presente). |
| `sendTextMessage(phone, text)` | • **Sucesso (`Promise<{ chatId, message, sentMessage }>`)**: normaliza `27988460599` → `5527988460599`, resolve `@lid`/`@c.us` via `getNumberId` e envia com `{ sendSeen: false }`.<br>• **Erro `400`**: texto vazio/só espaços ou telefone com menos de 10 dígitos.<br>• **Erro `404`**: `bot.getNumberId` retorna `null` (número sem WhatsApp).<br>• **Erro `503`**: `bot.info` ou `bot.pupPage` ausentes. |
| `sendCustomerOrder(orderInput, appOrderData)` | • **Sucesso**: busca `Order` + `Customer` (sem `password`) + `Menu_item` no MySQL e envia mensagem padronizada.<br>• **Erro `400`**: `orderId` ausente ou cliente sem telefone.<br>• **Erro `404`**: pedido inexistente no MySQL ou número sem WhatsApp.<br>• **Erro `503`**: bot não pronto. |
| `sendRandomCustomerOrder(phone, appOrderData)` | • **Sucesso**: consulta `SELECT id FROM orders` (`getAllOrderIds`), sorteia um `id` existente via `crypto.randomInt` e envia o pedido real do banco.<br>• **Erro `404`**: tabela `orders` vazia ou número sem WhatsApp. |
| `dispatchOrderForDelivery(orderInput, dispatchData)` | • **Sucesso**: valida `adminRole === 'admin'`, resolve WhatsApp **antes** de gravar no banco, atualiza `orders.status` para `'Saiu para entrega'` e envia `formatDispatchMessage`.<br>• **Erro `403`**: `adminRole` informado diferente de `'admin'`.<br>• **Erro `404` (Atomicidade)**: quando `getNumberId` retorna `null`, lança `404` e mantém `orders.status` intacto como `'Em preparo'`.<br>• **Erro `400`**: pedido já despachado sem `forceResend: true` (com `forceResend: true`, reenvia com sucesso).<br>• **Erro `503`**: bot não pronto. |
| `dispatchLastCustomerOrder(phoneOrOptions, extraOptions)` | • **Sucesso**: busca maior `id` onde `status NOT IN ('Saiu para entrega', 'Entregue', 'Cancelado')`, altera para `'Saiu para entrega'` e notifica.<br>• **Erro `403`**: `adminRole` diferente de `'admin'`.<br>• **Erro `404`**: nenhum pedido pendente aguardando liberação. |
| Eventos `message` e `message_create` | • **Terceiro (`fromMe: false`, `!ping`)**: dispara `message_create` + `message` e responde **1 única vez** com `TEST_REPLY`.<br>• **Próprio número (`fromMe: true`, `teste`)**: dispara em `message_create` e responde **1 vez** com `{ sendSeen: false }`.<br>• **Ignorados (0 respostas)**: `status@broadcast`, `isStatus: true`, textos comuns (`"bom dia"`) e mensagens do próprio bot (`TEST_REPLY`, `ORDER_HEADER`, `DISPATCH_HEADER`) para evitar loop. |
| `waitUntilBotReady(timeoutMs)` | • **Resolve (`undefined`)**: quando `bot` já está pronto ou ao emitir `'ready'`.<br>• **Erro `504`**: tempo limite `timeoutMs` excedido.<br>• **Erro `401`**: evento `'auth_failure'` disparado durante espera. |

### 5.2 Utilitários CLI executáveis (`tests/sendRandomOrder.js` e `tests/dispatchLastOrder.js`)

| Script | Entradas | Resultados Possíveis |
|---|---|---|
| `tests/sendRandomOrder.js` | `<numero_whatsapp>` | • **Código `0`**: conecta ao navegador ativo (ou inicia novo), sorteia um `id` real de `orders`, envia o pedido no WhatsApp e exibe o resumo.<br>• **Código `1`**: argumento ausente ou `< 10` dígitos (exibe `Uso: ...` antes de carregar o WhatsApp), banco sem pedidos (`404`), número inválido (`400`/`404`) ou falha de conexão/timeout (`504`). |
| `tests/dispatchLastOrder.js` | `<numero_whatsapp> [order_id]` | • **Código `0`**: atua como `admin`, libera o último pedido `'Em preparo'` (ou o `order_id` opcional), altera `status` no MySQL para `'Saiu para entrega'`, envia `🛵 *Shimã Sushi — Pedido Saiu para Entrega!*` e imprime a mensagem enviada.<br>• **Código `1`**: argumento ausente/`< 10` dígitos, nenhum pedido pendente (`404`), pedido já despachado (`400`), número sem WhatsApp (`404`, mantendo o banco intacto) ou falha de conexão/timeout (`504`). |

---

## 6. Suíte de Não-Regressão (`tests/regression.test.js`)

A suíte de não-regressão garante a estabilidade do estado atual da aplicação e impede que bugs já resolvidos retornem em futuras alterações.

### Política de Testes e Não-Regressão (`AGENTS.md`)

- **O Teste é o Ultimato (Proibido Afrouxar Testes para Mascarar Bugs):** nunca altere, remova, afrouxe ou pule (`skip`) testes existentes para forçar aprovação de código quebrado. Se um teste falhar por regressão, corrija o código da aplicação ou descarte a abordagem — jamais o teste. Quando uma rota antes pública for endurecida (auth/RBAC/anti-IDOR), os testes são atualizados mantendo o contrato funcional e adicionando cobertura `401`/`403`.
- **Novo Bug ou Vulnerabilidade = Novo Teste de Não-Regressão:** para cada bug ou falha corrigida, é obrigatório criar automaticamente um teste correspondente em `tests/regression.test.js` (ou na suíte pertinente em `tests/`).
- **Portão de Continuidade:** o desenvolvimento só continua quando `npm run test` inteiro retornar código `0` com **0 falhas**.

### Catálogo dos casos `REG-001` a `REG-039`

| ID | Bug / Estado Protegido | Resultado `PASS` | Possíveis Causas de Regressão (`FAIL`) |
|---|---|---|---|
| `REG-001` | Incompatibilidade do `whatsapp-web.js@1.34.8` com a rota `/login/` (`WAWebSocketModel === null`) | `package.json` aponta para `github:wwebjs/whatsapp-web.js`, `allowScripts['whatsapp-web.js@1.34.8'] === false` e `Client.js` usa `WAWebBackendEventBus`. | Downgrade de `whatsapp-web.js` para versão npm sem correção de `/login/` ou remoção do `allowScripts`. |
| `REG-002` | Sessão/lock dentro de `src/cfg/session-shima`, vazamento em git e `userAgent` `HeadlessChrome` / `Chrome/101` | `.gitignore` cobre `.env`, `.wwebjs_auth/` e `.wwebjs_cache/`; `src/cfg/session-shima` não existe; `bot.options.userAgent` é moderno e `dataPath` aponta para `.wwebjs_auth`. | Criação acidental de sessão dentro de `src/`, remoção de entradas do `.gitignore` ou volta de `userAgent: false` / `Chrome/101`. |
| `REG-003` | Mensagens enviadas pelo próprio número (`fromMe: true`) não respondidas ou entrando em loop/duplicata | `message_create` + `message` para terceiro responde 1 vez; `message_create` para `fromMe: true` responde 1 vez com `{ sendSeen: false }`; `status@broadcast`, `TEST_REPLY`, `ORDER_HEADER` e `DISPATCH_HEADER` são ignorados. | Remoção do listener `message_create`, duplicação de resposta para terceiros ou quebra dos filtros anti-loop. |
| `REG-004` | Telefones BR de 11 dígitos sem DDI e resolução para JID `@lid` | `27988460599` consulta `getNumberId('5527988460599')`, preserva `2310776348749@lid` e envia com `{ sendSeen: false }`. | Falha na prefixação de `55`, conversão forçada para `@c.us` quebrando `@lid` ou ausência de `sendSeen: false`. |
| `REG-005` | Sincronia da coluna `orders.status` entre Sequelize Model, MySQL e migrations | `Order.rawAttributes.status` tem `allowNull: false` e `defaultValue: 'Em preparo'`, `SHOW COLUMNS` no MySQL confere e `20261125150500-add-status-to-orders.js` consta em `SequelizeMeta`. | Remoção de `status` do model `Order.js`, alteração de default no MySQL ou rollback da migration. |
| `REG-006` | `sendRandomCustomerOrder` fiel aos IDs e itens reais cadastrados em `orders` | `getAllOrderIds()` retorna IDs em ordem crescente e `sendRandomCustomerOrder` envia o item real do pedido sorteado no MySQL. | Quebra na ordenação/consulta de IDs ou substituição dos itens do pedido por dados fictícios desconectados do `Order`. |
| `REG-007` | Controle Admin e atomicidade na liberação de entrega (`dispatchOrderForDelivery`) | `adminRole: 'user'` retorna `403`; falha `404` no WhatsApp preserva `status === 'Em preparo'` no MySQL; `adminRole: 'admin'` muda para `'Saiu para entrega'` com `DISPATCH_HEADER`; reenvio sem `forceResend` retorna `400`. | Falha na checagem de permissão admin, atualização prematura de `status` no DB quando WhatsApp falha (`404`) ou permissão de despacho duplicado. |
| `REG-008` | Integridade CommonJS, `server.js`/`app.js`, exclusão de `password` e formato de erro `{ msg, status }` | `package.json` usa `commonjs`, `server.js` não usa ESM `import`/`export`, `app.js` exporta função Express, `password` é omitido e `BaseError`/`NotFound`/`RequisicaoIncorreta` respondem `{ msg, status }`. | Introdução de `import`/`export` ESM, exclusão de `server.js`, exposição de `password` em queries ou mudança no contrato JSON de erros. |
| `REG-009` | Remoção de `config.json`/`jwtToken.js`, `config.js`/`.env.example` ativos e remoção de senhas hardcoded | `config.json` e `jwtToken.js` ausentes; `config.js` e `.env.example` presentes; `127.0.0.1:3306:3306` no `docker-compose.yml` e sem senhas literais nos seeders em `src/seeders/`. | Reintrodução de segredos versionados ou exposição irrestrita da porta MySQL. |
| `REG-010` | Bloqueio anti-IDOR/RBAC (`401`/`403`) em `/users`, `/menu`, `/pedidos` e remoção de `GET /teste` | Anônimo recebe `401`; usuário comum recebe `403` ao acessar outro cliente, editar cardápio ou alterar pedido; `GET /teste` retorna `404`. | Remoção de `tokenValidate`, `authorize.js` ou reintrodução de rota de debug. |
| `REG-011` | Cálculo de `total_amount` no servidor, vínculo de `customer_id` ao JWT e bloqueio de despacho `'Cancelado'` | `POST /pedidos/` ignora `total_amount` adulterado (`0.01`) e grava preço do cardápio; `dispatchOrderForDelivery` rejeita pedido cancelado com `400` sem alterar DB. | Confiança em preço enviado pelo cliente ou despacho de pedidos cancelados. |
| `REG-012` | JWT `HS256`/`issuer`, `401` uniforme no `/login`, borda HTTP (`400`/`413`) e remoção de `x-powered-by` | Token sem `issuer` retorna `401`; `/login` retorna `401` idêntico; JSON truncado retorna `400`; payload `> 16kb` retorna `413`; header `x-powered-by` ausente. | Falha de validação de `issuer`/algoritmo, enumeração de contas no login ou retorno `500` em payload malformado. |
| `REG-013` | Sincronia da coluna `orders.payment_method` entre Sequelize Model, MySQL, `SequelizeMeta`, `OrderServices` e validação no `req.body` | `Order.rawAttributes.payment_method` tem `allowNull: false` e `defaultValue: 'Pix'`, `SHOW COLUMNS` confere, migration `20261125210500` consta em `SequelizeMeta`, `OrderServices` inclui `'payment_method'` em `createFields`/`updateFields`, `POST /pedidos/` grava o valor do `req.body` e rejeita opção inválida (`400`). | Remoção da whitelist de `OrderServices`, rollback/dessincronia da migration ou ausência de validação no `req.body`. |
| `REG-017` | Tabela `menu_images` vinculada a `menu_items` (`ON DELETE CASCADE`), endpoints `/menu-images/` + `/menu/:id/images`, auto-primary, RBAC e inclusão em `GET /menu/` | `Menu_image` e associações `images`/`menuItem` registradas; `SHOW COLUMNS FROM menu_images` confere (`id`, `menu_item_id`, `url`, `is_primary`, `createdAt`, `updatedAt`), migration `20261128153000-create-menu-images.js` consta em `SequelizeMeta`; escrita exige `admin` (`401`/`403`), primeira imagem é auto-marcada `is_primary: true`, exclusão da principal promove a mais antiga restante e exclusão de `menu_item` remove imagens em cascata. | Quebra na associação, retorno de colunas removidas, falha na promoção automática, remoção de `requireRole('admin')` ou perda de `ON DELETE CASCADE`. |
| `REG-019` | Swagger (`swagger-ui-express` em `devDependencies`), controle por ambiente e tolerância a `--omit=dev` | `swagger-ui-express` apenas em `devDependencies`; em dev/test `/api-docs.json` e `/api-docs/` respondem `200`; em `NODE_ENV=production` sem `ENABLE_SWAGGER` retornam `404` padronizado (`{ msg, status }`); com `ENABLE_SWAGGER=true` voltam a responder `200`; quando `swagger-ui-express` está ausente (`MODULE_NOT_FOUND`), `mountSwagger` retorna `false` sem derrubar o servidor. | Mover `swagger-ui-express` para `dependencies`, expor Swagger indevidamente em produção ou lançar exceção no boot em instalações `--omit=dev`. |
| `REG-020` | Containerização desacoplada (`mysql`, `migrate`, `bot`, `api`), autenticação interna HMAC/timing-safe, limpeza de locks Chromium e despacho HTTP `api → bot` | `Dockerfile.api` (sem Chromium), `Dockerfile.bot` (`chromium`/`tini`), `docker-compose.yml` (4 serviços, rede `shima-net`, volumes, `127.0.0.1:3306:3306`, `bot` sem porta no host), `docker.md`, `cleanStaleChromiumLocks` remove symlinks quebrados, `botApp` exige `X-Bot-Internal-Token` (`401`/`403`) e `OrderController` despacha via HTTP propagando `503`/`200`. | Acoplamento direto de `whatsappWeb.js` no `OrderController`, exposição da porta do `bot` ou `mysql`, falha na limpeza de `SingletonLock` ou erro no fluxo HTTP `api → bot`. |
| `REG-021` | Segurança de borda e VPS (Caddy TLS, `trust proxy`, `helmet`, `cors` whitelist, 3 perfis de rate limit, usuário MySQL `shima_app` e hardening `APP_ENV=production`) | `app.get('trust proxy') === 1`, bloqueio de `TRUST_PROXY=true`, headers `helmet` + remoção de `x-powered-by`, `cors` bloqueando origem não listada (`403`) e permitindo whitelist (`200`/`204`), perfis `300`/`100`/`15` independentes, `Caddyfile` + porta `127.0.0.1:3000` + `ENABLE_SWAGGER=false`, validação estrita de `APP_ENV=production` e `scripts/generateEnvSecrets.js` gerando chaves independentes. | Remoção de `trust proxy`/`helmet`/`cors`, exposição pública da porta `3000`, uso de `root` em `api`/`bot` em produção ou rate limit único. |
| `REG-022` | Substituição completa dos seeders (`20261129120001-seed-customers.js`, `20261129120002-seed-menu-items.js` com 42 itens em 7 categorias e `20261129120003-seed-orders.js`) | CPFs válidos, endereços estruturados criados em `addresses`, 42 itens oficiais (Combos Simples/Classic/Premium, Yakisoba, Temaki, Entradas e Bebidas) sem resíduos `#01..#12`, pedidos com FKs íntegras e idempotência ao executar os 3 seeders repetidamente. | Retorno dos itens antigos `#01..#12`, CPFs inválidos, clientes sem `addresses` ou duplicação em execuções repetidas. |
| `REG-023` | Fase 2 — Confiabilidade e operação na VPS (`GET /health` fora do rate limit, graceful shutdown, limites Docker, tuning MySQL e verificação backup/restore) | `GET /health` responde `200`/`503` com `Cache-Control: no-store` sem passar pelo rate limiter e rejeita `POST /health` (`404`); `setupGracefulShutdown` drena requisição em voo antes de fechar Sequelize (`exit 0`) e força `exit 1` após timeout; `docker-compose.yml`/`Dockerfile.api`/`Caddyfile` contêm limites de RAM, logs `10m`x`3`, `--innodb-buffer-pool-size` e `/health`; `scripts/verify-backup-restore.sh` valida dump/restore em DB temporário e rejeita `.sha256` adulterado. | Bloqueio `429` em `/health`, derrubada prematura de requests durante `SIGTERM`, ausência de limites de memória/rotação de logs ou falha silenciosa nos scripts de backup/restore. |
| `REG-024` | Nova tabela `units` (peças unitárias / Monte seu Combo), 32 peças em 7 categorias e endpoints `/units/` com RBAC | Model `Unit`, colunas `['id', 'category', 'name', 'price', 'createdAt', 'updatedAt']` no MySQL, migration `20261129150000-create-units.js` em `SequelizeMeta`, exatidão dos 32 itens seedados (preço numérico `DECIMAL(10, 2)` convertido para `Number`), idempotência do seeder `20261129120004-seed-units.js`, `GET /units/` público (com filtro `?categoria=`) e bloqueio `401`/`403` na escrita. | Divergência nos 32 itens/preços, retorno de `price` como string em vez de número, duplicação ao rodar o seeder novamente ou ausência de proteção admin em `/units/`. |
| `REG-025` | Rotas CRUD `/menu/pecas` e `/menu/pecas/:id` dentro de `menuItemRoutes.js` sem colidir com `/menu/:id` | `/menu/pecas` e `/menu/pecas/:id` declaradas antes de `/menu/:id` em `src/routes/menuItemRoutes.js`; `GET /menu/pecas` retorna apenas peças de `units` isoladas de `menu_items`, `GET /menu/` retorna apenas itens do cardápio e ciclo completo `POST` → `GET /:id` → `PUT /:id` → `DELETE /:id` respeita RBAC (`401`/`403` para não-admin). | Inversão de ordem capturando `"pecas"` em `/menu/:id` (`400 ID inválido`), vazamento entre `units` e `menu_items` ou falha de autorização nas rotas `/menu/pecas`. |
| `REG-026` | Fase 3 — Pool Sequelize (`max: 15`, `min: 2`), índices compostos, paginação (`?page`/`?limit`) e baixa atômica multi-item (`order_items` + `LOCK.UPDATE`) | `pool` com `max: 15`/`min: 2`/`acquire: 30000`/`idle: 10000`, índices em `orders`/`menu_items`/`addresses`/`order_items`, paginação com `distinct: true` (`{ data, meta }`), preservação de array sem query, 2 compras concorrentes garantindo `1x 201` + `1x 400` sem overselling e restauração atômica de `stock` ao cancelar pedido (`PUT` `'Cancelado'`). | Uso do pool padrão (`max: 5`), ausência de índices, contagem inflada por `JOIN`, overselling sob concorrência ou falha ao restaurar estoque no cancelamento. |
| `REG-030` | Hardening completo de auditoria (`AUD-01`..`AUD-16`): `orders.customer_id NOT NULL`, precificação server-side de `unit_items` + `addons`, `currentPassword` + revogação de refresh tokens ao alterar `phone`, `403` uniforme anti-oracle e RBAC no router de despacho | Migration `20261201100000-harden-orders-customer-not-null.js` registrada (`Null: 'NO'`); pedido com `unit_items` + `addons` ignora `total_amount` adulterado e calcula total no servidor; cliente comum recebe `403` uniforme em pedido inexistente ou alheio; despacho bloqueia não-admin no router (`403`); troca de `phone` sem `currentPassword` retorna `400` e com senha revoga refresh tokens (`401` em `/refresh`). | Permitir `customer_id NULL`, aceitar preço adulterado em combos/adicionais, reintroduzir oráculo `404`/`403` para não-admin ou permitir troca de `phone` sem confirmação de senha/revogação. |
| `REG-031` | Cookie `HttpOnly` `shima_access_token` + anti-CSRF em mutações e auto-exclusão `DELETE /users/:id` com `currentPassword` | `POST /login` emite `shima_access_token` e `shima_refresh_token` (`HttpOnly`); `GET /users/:id` autentica pelo cookie; mutação com `Sec-Fetch-Site: cross-site` retorna `403`; `DELETE /users/:id` por cliente exige `currentPassword` (`400`/`401`/`200`), revoga refresh tokens e limpa ambos os cookies. | Permitir auto-exclusão sem senha, omitir cookie `HttpOnly` de acesso ou liberar CSRF cross-site em mutações por cookie. |
| `REG-032` | Sincronização automática de `Entradas` (`Bolinhas de Salmão (10 unidades)`) e 15 `Bebidas` via migration `20261201120000-sync-entradas-and-bebidas-menu.js` em produção (`RUN_SEEDERS=false`) | Migration registrada em `SequelizeMeta`, idempotente em execuções repetidas sem sobrescrever `stock` de itens existentes, e `GET /menu/` servindo `Entradas` + 15 `Bebidas` individuais (incluindo Guaraná Antarctica na descrição e H2OH! Limão/Limoneto). | Ausência de `Entradas`/`Bebidas` após `db:migrate`, duplicação de itens ou sobrescrita de estoque em produção. |
| `REG-033` | Resiliência do bot WhatsApp contra travamento do Chromium (`Runtime.callFunctionOn timed out`), preservação do status do pedido em caso de falha e alinhamento de timeouts no Compose | Puppeteer configurado com `protocolTimeout` e flags anti-throttling; quando `sendMessage` falha com `Runtime.callFunctionOn timed out` (`503`) ou estoura `WHATSAPP_SEND_TIMEOUT_MS` (`504`), o pedido permanece `'Em preparo'` no MySQL sem ficar travado; aba fechada (`pupPage.isClosed()`) e sessão em `CONFLICT`/travada retornam `503` imediato; fallback para JID próprio funciona quando `getNumberId` dá timeout; `botApp.js` converte timeout de prontidão (`504`) em `503` e expõe diagnósticos em `/internal/health`; `docker-compose.yml` alinha `BOT_HTTP_TIMEOUT_MS` (`45000ms`). | Alterar o status do pedido no MySQL antes de confirmar o envio no WhatsApp, deixar `getNumberId`/`sendMessage` sem timeout ou propagar `504` por espera de boot do bot. |
| `REG-034` | Ambiente dev (`/app-config`), tabelas `customer_device_profiles` e `error_reports`, persistência 1x por `customer_id`, relatos com IDs distintos e bloqueio `404` em `APP_ENV=production` | Migrations registradas em `SequelizeMeta`; `GET /app-config` retorna `errorReportsEnabled: true` em dev; 1º relato salva perfil no `customer_id`, 2º relato reaproveita sem reenviar dados do aparelho gerando novo `id`; em `APP_ENV=production` rotas `/error-reports*` retornam `404`. | Ausência das migrations, exigência repetida de dados do aparelho para cliente já salvo ou exposição de relatos em produção. |
| `REG-036` | Destaques da Home (`is_featured`/`featured_order` em `menu_items`, `GET /menu/?featured=true`) e upload seguro de imagens (`POST /menu/:id/images/upload` com magic bytes e limpeza em disco) | Migration `20261201160000-add-featured-to-menu-items.js` registrada; upload bloqueia anônimo (`401`) e SVG disfarçado (`400`), aceita PNG/JPG/WEBP/AVIF (`201`) servindo em `/uploads/menu/...` com `X-Content-Type-Options: nosniff`, `GET /menu/?featured=true` retorna itens destacados com imagem principal e `DELETE /menu-images/:id` remove o arquivo físico do disco (`404`). | Aceitar arquivos não-raster, expor path traversal ou manter arquivos órfãos após exclusão. |
| `REG-035` | Cliques rápidos seguidos no despacho de pedidos (fila FIFO), sincronização offline (`loading_screen` 96%/99%) sem reiniciar Chromium por falso positivo, watchdog inteligente, cache TTL de `getNumberId` e isolamento de falhas | 4 despachos disparados simultaneamente executam um por vez na ordem de chegada (concorrência máxima `1`) sem `Target closed`; quando o bot já está `CONNECTED` e sincronizando (`loading_screen` 96%/99%), o despacho conclui sem chamar `bot.getState()` nem destruir o navegador; o watchdog adia a checagem enquanto há sync ativo (`sync_in_progress`) ou fila ocupada (`queue_busy`); dois envios seguidos para o mesmo telefone reutilizam o `chatId` em cache (`1` chamada a `getNumberId`) e a desconexão limpa o cache; falha no 1º item da fila mantém seu status `'Em preparo'` e não impede o 2º item de ser despachado normalmente. | Executar múltiplos `sendMessage`/`getNumberId` em paralelo no Chromium, reiniciar o navegador durante `loading_screen`, deixar cache obsoleto após `disconnected` ou travar a fila inteira quando um envio falha. |
| `REG-037` | Falha rápida no `docker-migrate.js` quando a senha do `.env` diverge do volume `mysql-data` (`ER_ACCESS_DENIED_ERROR` / `1045`) e script seguro `db:sync-root` | Em `ER_ACCESS_DENIED_ERROR` (`1045`), `waitForDatabase` interrompe após `2` tentativas orientando usar `MYSQL_ROOT_PASSWORD` e `npm run db:sync-root`; erros transitórios (`ECONNREFUSED`) continuam tentando até o MySQL responder; `scripts/sync-mysql-root.sh` usa `--skip-grant-tables --skip-networking`, não usa `down -v`, responde `--help` com código `0` e está registrado em `package.json` (`db:sync-root`). | Esperar 30 ciclos em erro de senha divergente, desistir cedo em `ECONNREFUSED` durante boot lento ou apagar volumes (`down -v`) durante recuperação. |
| `REG-038` | Contenção de RAM/cache do Chromium (`BOT_MEMORY_LIMIT=3G`), limpeza segura de caches voláteis preservando sessão WhatsApp e watchdog sem loop infinito de reinício | `cleanVolatileChromiumCaches` remove apenas caches descartáveis (`Cache`, `Code Cache`, `GPUCache`, `Dawn*Cache`, `component_crx_cache`, `WasmTtsEngine`, `OnDeviceHeadSuggestModel`) preservando `IndexedDB`, `Local Storage` e `Cookies`; `bot.options.puppeteer.args` inclui `--disk-cache-size=52428800`, `--media-cache-size=16777216`, `--disable-component-update`, `--disable-site-isolation-trials` e `--js-flags=--max-old-space-size=512`; `docker-compose.yml` usa `memory: ${BOT_MEMORY_LIMIT:-3G}` preservando `memory: 1G`; `src/botServer.js` limpa caches no boot; 4 execuções seguidas de `runWatchdogCheck()` com `bot.getState()` lento e aba viva retornam `recovered: false` sem destruir o navegador em loop. | Apagar `IndexedDB`/`Cookies`, remover flags de teto de cache/heap, quebrar limite/reserva de memória no Compose ou reiniciar o Chromium em loop por timeout de `getState()`. |
| `REG-039` | Taxas de entrega (80 bairros de Vitória + Vila Velha vazia), consulta ViaCEP (`GET /cep/:cep`), múltiplos endereços nomeados e cálculo no servidor em `POST /pedidos/` | As 3 migrations (`cities`/`delivery_fees`, `addresses.name`, campos de entrega em `orders`) constam em `SequelizeMeta`; `Vitória` tem exatamente 80 bairros nas 9 regionais e `Vila Velha` tem 0; `GET /cep/29045-900` normaliza `Joana D'Arc` para `JOANA D´ARC` retornando R\$ 6,00 (`IV - Maruípe`), enquanto `GET /cep/29100-001` (`Centro`, `Vila Velha`) responde `covered: false` e `to_be_arranged: true` sem herdar o Centro de Vitória; o cliente cadastra múltiplos endereços com nomes diferentes e preenchimento automático pelo ViaCEP; `POST /pedidos/` com `address_id` soma a taxa ao `total_amount` ignorando valores adulterados, permite Vila Velha como taxa a combinar, bloqueia endereço de terceiro com `403` e formata o endereço escolhido, preço dos itens e `"A combinar"` corretamente no WhatsApp. | Misturar taxas entre Vitória e Vila Velha, falhar ao casar `Joana D'Arc`/`Do Moscoso`, confiar em `deliveryFee` enviado pelo cliente, somar a taxa duas vezes na mensagem do WhatsApp ou bloquear pedidos fora da área tabelada. |

---

## 6.1 Suíte Isolada de Hardening de Segurança (`tests/securityHardening.test.js`)

Executável via `npm run test:security` **sem necessidade de MySQL ativo**, cobrindo 20 grupos de asserções:
1. **`AUD-07`:** rejeição de placeholders de `.env.example`, `.env.production.example`, strings repetidas (`'a'.repeat(64)`) e `MYSQL_ROOT_PASSWORD === DB_APP_PASS` em `validateEnv`, `dbAppAuth`, `botInternalAuth` e startup de `jwToken.js`.
2. **`AUD-09`, `AUD-11`, `AUD-01` (Docker):** `APP_ENV: ${APP_ENV:-production}` nos serviços `migrate`/`bot`/`api`, healthcheck do MySQL com `MYSQL_PWD` (sem `-p` na linha de comando) e ausência de cópia de scripts de teste em `Dockerfile.api`/`Dockerfile.bot`.
3. **`AUD-01` (Bot HTTP):** `POST /internal/send-random` retorna `403` quando `APP_ENV=production`.
4. **`AUD-02` e `AUD-03`:** `Order.customer_id` com `allowNull: false`, migration registrada, `ADDON_CATALOG` canônico e `OrderController.createData` calculando `total_amount` de `unit_items` + `addons` ignorando `total_amount` do cliente.
5. **`AUD-04` e `AUD-06`:** `requireRole('admin')` no router `/pedidos/.../despachar` (`403`) e `requireOrderOwnerOrAdmin`/`requireAddressOwnerOrAdmin` retornando `403` uniforme para não-admin (`404` mantido para `admin`).
6. **`AUD-05`:** `PUT /users/:id` exigindo `currentPassword` (`400`) ao alterar `phone` e revogando refresh tokens.
7. **`AUD-13`, `AUD-14` e `AUD-16`:** sanitização XSS iterativa (`javajavascript:script:`, `vbscript:`, `data:text/html`, tags truncadas), Helmet global sem `'unsafe-inline'` (restrito apenas a `/api-docs`), cabeçalhos defensivos no `Caddyfile` e `sanitizeWhatsAppField` contra spoofing de Markdown/quebras de linha.
8. **`Q1-A` (Cookies `HttpOnly` + Anti-CSRF):** `setAccessCookie`/`getAccessTokenFromRequest`/`tokenValidate` autenticando pelo cookie `shima_access_token`, rejeitando `Sec-Fetch-Site: cross-site` e `Origin` externa com `403` em mutações por cookie e mantendo `Authorization: Bearer` funcional.
9. **`Q2-B` (Auto-exclusão `DELETE /users/:id`):** `validateCustomerDeleteInput` + `CustomerController.deleteData` exigindo `currentPassword` para não-admin (`400`/`401`/`200`), revogando refresh tokens, limpando cookies `HttpOnly` na auto-exclusão e permitindo exclusão administrativa sem `currentPassword`.
10. **`Q3-A` (Bot HTTP interno):** `botApp.js` bloqueando com `400` qualquer `phone`/`customerPhone`/`customer_phone` em `/internal/dispatch/:id`, `/internal/dispatch-last` e `/internal/send-order/:id` quando `APP_ENV=production`.
11. **`Q4` e `Q5` (URLs de imagem, anti-TOCTOU e remoção de `dbConnect.js`):** `isValidMenuImageUrl` exigindo extensão raster (`.jpg/.jpeg/.png/.webp/.avif`), `https://` e hosts públicos em produção (bloqueando `.svg`, `/logout`, `169.254.169.254`, `10.*`, `localhost`), `AddressController.updateData`/`deleteData` incluindo `customer_id: authUser.id` no `WHERE` e ausência física de `src/cfg/dbConnect.js`.
12. **Borda VPS Unificada (`/opt/SHIMA` + `/opt/SHIMA-FRONT`):** montagem somente-leitura `${FRONTEND_ROOT:-.}:/srv/frontend:ro` no `docker-compose.yml`, redirect `301` de `www` para `FRONTEND_DOMAIN`, `img-src 'self' https: data:`, `frame-ancestors 'none'`, bloqueio `404` em `/deploy/*` e `*.sh` no `Caddyfile` e variáveis `FRONTEND_DOMAIN`/`FRONTEND_WWW_DOMAIN`/`FRONTEND_ROOT` em `.env.production.example` e `scripts/generateEnvSecrets.js`.
13. **Migration idempotente de Entradas e Bebidas (`20261201120000`):** garante sincronização dos 16 itens sem sobrescrever `stock` existente.
14. **Dev features & `/app-config`:** confirma bloqueio `404` das rotas de relatos de erro em `APP_ENV=production` e propagação de `NODE_ENV` no `docker-compose.yml`.
15. **`REG-033 (sem MySQL)`:** valida configuração anti-freeze do Puppeteer (`protocolTimeout` + flags), conversão de `Runtime.callFunctionOn timed out` em `503` e alinhamento de `BOT_HTTP_TIMEOUT_MS=45000`.
16. **`REG-035 (sem MySQL)`:** valida fila serializada FIFO (`concorrência === 1`), envio sem bloqueio em `getState` durante `loading_screen`, watchdog anti-falso-positivo, cache TTL de `getNumberId` com invalidação em `disconnected` e isolamento de falhas na fila.
17. **Upload seguro de imagens (`/menu/:id/images/upload`):** valida detecção por *magic bytes* reais (JPG/PNG/WEBP/AVIF), rejeição de SVG/HTML disfarçados e remoção segura restrita a `/uploads/menu/`.
18. **`REG-037 (sem MySQL)`:** valida falha rápida de `scripts/docker-migrate.js` em `ER_ACCESS_DENIED_ERROR` (`1045`), preservação das tentativas em `ECONNREFUSED` e segurança do script `scripts/sync-mysql-root.sh` (`npm run db:sync-root`).
19. **`REG-038 (sem MySQL)`:** valida `cleanVolatileChromiumCaches` preservando `IndexedDB`/`Local Storage`/`Cookies`, flags de contenção de cache/memória no Puppeteer, `BOT_MEMORY_LIMIT=3G` (com reserva `1G`) no Compose e comportamento não-destrutivo de `runWatchdogCheck()` (sem loop de reinício quando `bot.getState()` dá timeout com aba viva).
20. **Catálogo de Taxas de Entrega, Normalização e ViaCEP (`T1`, `T2`, `T3` — sem MySQL):**
    - *Input:* carregamento do catálogo (`deliveryFeeCatalog.js`), simulação repetida da migration `20261201170000`, variações de nomes vindas do ViaCEP (`"Joana D'Arc"`, `"joana d’arc"`, `"Joana Darc"`, `"Moscoso"`, `"Penha"`, `"São Pedro"`) e chamadas ao helper `lookupCep` (`'29055-200'`, `'123'`, `'00000000'`, `'99999999'` retornando `{ erro: true }` e falha de rede simulada).
    - *Retorno esperado:* exatamente 2 cidades (`Vitória/ES` com 80 bairros nas 9 regionais e taxas oficiais e `Vila Velha/ES` com 0 bairros), execução idempotente sem duplicações, casamento exato com `JOANA D´ARC`, `DO MOSCOSO` e `DA PENHA` (sem colidir com `JARDIM DA PENHA`), endereço sanitizado para CEP válido, erro `400` para formato inválido, `404` quando inexistente no ViaCEP e `503` quando indisponível.

---

## 7. Suíte de Sanitização e Validação de Input (`tests/inputValidation.test.js`)

Valida os middlewares de `src/middlewares/inputValidator.js` acoplados às rotas de login (`/login`), registro/atualização de clientes (`/register`, `/users/`, `/users/:id`), endereços (`/addresses/`), consulta de CEP (`/cep/:cep`), taxas de entrega (`/delivery-fees/`), cardápio (`/menu/`, `/menu/:id`), imagens do cardápio (`/menu-images/`, `/menu/:id/images`) e pedidos (`/pedidos/`, `/pedidos/:id`, `/pedidos/:id/despachar`, `/pedidos/despachar-ultimo`).

| Grupo / Rota | Regras de Sanitização Aplicadas | Regras de Validação (`400 RequisicaoIncorreta` quando falham) |
|---|---|---|
| `POST /register` e `POST /users/` | • Remove chaves `__proto__`/`constructor`/`prototype`.<br>• `name` e `address`: normalização Unicode `NFC`, remoção de `<script>...</script>`, tags HTML, `javascript:`, bytes nulos e espaços extras.<br>• `email`: minúsculas e `trim`.<br>• `phone`: remove máscara e zero inicial de tronco (`(027) 98846-0599` → `27988460599`).<br>• Ignora `role`/`id` enviados no payload (`role` fixado como `'user'`). | • `name`: 2..120 chars com pelo menos uma letra.<br>• `email`: formato válido (≤ 254 chars).<br>• `password`: 8..72 bytes UTF-8 sem `\0` e igual a `repeatPassword`.<br>• `address`: 5..255 chars.<br>• `phone`: 10–11 dígitos (DDD 11–99) ou 12–13 dígitos com `55`.<br>• Rejeita tipos objeto/array/booleano. |
| `POST /login` | • `email`: minúsculas e `trim`.<br>• Repassa apenas `{ email, password }`. | • Exige tipo `string` (bloqueia operator injection `{ "$ne": null }`).<br>• `email` válido e não vazio; `password` não vazia, sem `\0` e ≤ 72 bytes UTF-8. |
| `GET`/`PUT`/`DELETE /users/:id` | • `validateIdParam`: normaliza `:id`.<br>• `PUT /users/:id`: permite apenas `name`, `email`, `address`, `phone`, `password` (e `currentPassword` para validação quando não-admin alterar email/senha; bloqueia escalonamento de `role`). | • `:id` deve ser inteiro positivo (`1`..`2147483647`).<br>• `PUT`: valida campos informados, exige `currentPassword` (`400`/`401`) para cliente alterar email/senha e bloqueia troca de `email` para um já existente (`400`). |
| `GET`/`POST`/`PUT`/`DELETE /addresses/` | • Sanitiza `name`/`apelido`/`label` (`'Principal'` quando omitido), `CEP`/`cep`, `estado` (UF em maiúsculas), `rua`, `numero_casa`, `bairro`, `cidade` e `referencia`. | • Aceita apenas `CEP` + `numero_casa` com omissão de logradouro/bairro/cidade/estado para preenchimento automático via ViaCEP.<br>• Rejeita `name` curto (`"A"`), XSS vazio ou conflito entre `name` e `apelido`/`label` com `400`. |
| `GET /cep/:cep` e `/delivery-fees/` | • `validateCepParam` remove máscara do CEP.<br>• `validateDeliveryFeeQuery` e `validateCreate/UpdateDeliveryFeeInput` normalizam cidade, bairro, região e taxa (com aliases `cidade`/`city`, `bairro`/`neighborhood`, `regiao`/`region`, `taxa`/`fee`). | • Rejeita `:cep` inválido (`'abc'`, `'00000000'`), `:id` inválido, taxa negativa (`-5`), bairro com XSS vazio, conflito entre `fee` e `taxa` ou cidade inexistente com `400`. |
| `POST`/`PUT`/`GET /menu/` | • Remove chaves perigosas, aplica `sanitizeText` em textos e whitelist (`name`, `category`, `ingredients`, `price`, `description`, `quantity`, `stock`, além de `images`/`image_url` opcionais no `POST`). | • `:id` inteiro positivo; `name` obrigatório na criação (`2..120` chars com letra); `price` finito `> 0` e `<= 100000`; `quantity`/`stock` inteiros `>= 0`; no máximo 20 imagens aninhadas e no máximo 1 com `is_primary: true` (se omitido, a primeira vira `is_primary: true`). |
| `GET`/`POST`/`PUT`/`DELETE /menu-images/` e `/menu/:id/images` | • Remove chaves perigosas e aplica whitelist (`menu_item_id`, `url`/`image_url`, `is_primary`).<br>• `url` / `image_url`: `NFC`, remove caracteres de controle e `trim`. | • `:id`, `menu_item_id`: inteiros positivos.<br>• `url`: `4..2048` chars sem espaços/aspas/`<>`, apenas `http(s)` com hostname ou caminho relativo `/` sem `//` ou traversal (`..`, `%2e%2e`).<br>• `is_primary`: booleano.<br>• Rejeita conflitos entre `url`/`image_url` ou `:id` vs `menu_item_id`. |
| `POST`/`PUT`/`PATCH /pedidos/` | • Sanitiza textos opcionais e valida `address_id` inteiro positivo opcional.<br>• Sanitiza e normaliza `payment_method` / `paymentMethod` (remove HTML/espaços/acentos e converte para `'Cartão Crédito'`, `'Cartão Débito'`, `'Cartão Crédito e Débito'`, `'Pix'`, `'Voucher'` ou `'Dinheiro'`).<br>• Preenche `order_date` e calcula `total_amount` no servidor somando itens e `delivery_fee` do endereço selecionado.<br>• No despacho HTTP (`PATCH`), permite apenas `courierName`, `delivererName`, `forceResend` e `estimatedTime` (proíbe sobrescrever `phone`). | • `:id`, `customer_id`, `address_id`, `order_items_id`: inteiros positivos válidos.<br>• `OrderController.createData`: verifica posse de `address_id` (`403` anti-IDOR/anti-oracle para cliente comum), existência de `Customer` e `Menu_item` (`400` se inexistentes) e bloqueia `customer_id` de terceiro (`403`).<br>• `payment_method` / `paymentMethod`: deve corresponder a uma das 6 opções permitidas e não divergir caso ambos sejam enviados (`400`).<br>• `total_amount` (quando enviado): `> 0` e `<= 100000`; `status`: valores permitidos.<br>• JSON malformado retorna `400` e payload `> 16kb` retorna `413`. |

---

## 7.1 Testes TDD de Taxas de Entrega, ViaCEP, Múltiplos Endereços Nomeados e Seleção no Pedido (`tests/api.test.js` e `tests/whatsappBot.test.js`)

Descritos em linguagem natural com seus **inputs** e **retornos esperados**:

- **Leitura pública de cidades e taxas (`T4`):** enviar `GET /delivery-fees/cities`, `GET /delivery-fees/`, `GET /delivery-fees/?regiao=São Pedro`, `GET /delivery-fees/?bairro=Joana D'Arc&cidade=Vitória` e `GET /delivery-fees/?cidade=Vila Velha` sem autenticação → retorna `200` com 2 cidades (`Vitória` e `Vila Velha`), 80 bairros no total, 10 bairros de São Pedro com taxa `R$ 2,00`, `JOANA D´ARC` (`IV - Maruípe`, `R$ 6,00`) e lista vazia `[]` para Vila Velha.
- **Administração das taxas em Vila Velha (`T5`):** tentar `POST /delivery-fees/` sem token (`401`), como cliente comum (`403`) e como admin enviando `{ cidade: "Vila Velha", bairro: "Praia da Costa", regiao: "Vila Velha - Orla", taxa: 12.5 }`, depois repetir o mesmo bairro, atualizar para `15` e excluir ao final → retorna `201` vinculando o bairro a Vila Velha, rejeita duplicata com `400`, atualiza com `200` e remove com `200` restaurando Vila Velha vazia (`[]`).
- **Consulta ViaCEP integrada à cobertura de entrega (`T7`):** consultar `GET /cep/29055-200` (`Praia do Canto`, `Vitória`) e `GET /cep/29100-001` (`Centro`, `Vila Velha`) com ViaCEP simulado, além de `GET /cep/123` e `GET /cep/99999999` → para Vitória retorna `200` com `covered: true`, `fee: 10`, `region: "V - Praia do Canto"`; para `Centro` de Vila Velha retorna `200` com `covered: false`, `to_be_arranged: true`, `fee: null` (garantindo isolamento entre cidades); formato inválido retorna `400` e CEP inexistente retorna `404`.
- **Múltiplos endereços nomeados e auto-preenchimento ViaCEP (`T8`):** criar endereço sem `name`, criar outro com `name: "Trabalho"` em Jardim Camburi, criar um terceiro enviando apenas `{ apelido: "Casa da Mãe", CEP: "29030-000", numero_casa: "45" }`, editar o nome via `PUT` e listar em `GET /addresses/` → o primeiro recebe `name: "Principal"`, o segundo mantém `"Trabalho"`, o terceiro é preenchido automaticamente pelo ViaCEP (`São Pedro / Vitória / ES`) com nome `"Casa da Mãe"`, a atualização retorna `200` e a listagem traz todos os endereços do cliente com seus respectivos nomes.
- **Seleção de endereço no pedido, cálculo no servidor e anti-IDOR (`T10`, `T11`, `T12`):** criar pedido selecionando `address_id` de Jardim Camburi enviando `deliveryFee: 0` e `total_amount: 1` forjados, outro pedido com endereço de São Pedro, outro com endereço de Vila Velha, outro passando endereço de terceiro/inexistente e outro omitindo `address_id` → no 1º caso o servidor ignora os valores forjados e grava `delivery_fee: 14`, `total_amount: 78.9` e snapshot `[Escritório] ...`; em São Pedro soma `R$ 2,00`; em Vila Velha não bloqueia (`201`) e grava `delivery_fee: 0` com `delivery_fee_to_be_arranged: true`; endereço alheio retorna `403`; pedido sem `address_id` mantém `delivery_fee: 0` e total apenas dos itens.
- **Paridade 100% OpenAPI/Swagger (`T14`):** validar `/api-docs.json` cobrindo exatamente todas as **61 rotas** do Express (incluindo `/cep/{cep}` e `/delivery-fees/*`), esquemas `City`, `DeliveryFee` e `CepLookupResponse`, e consistência de segurança entre rotas públicas e protegidas.
- **Mensagens do WhatsApp com endereço selecionado e taxa real/`"A combinar"` (`T13`):** chamar `formatOrderMessage` e `formatDispatchMessage` com pedido de Jardim Camburi (`delivery_fee: 14`, `total_amount: 78.9`, `delivery_address` preenchido) e pedido de Vila Velha (`delivery_fee: 0`, `delivery_fee_to_be_arranged: true`, `total_amount: 64.9`) → no 1º caso exibe o endereço escolhido, `Preço: R$ 64,90` (sem dupla contagem), `Taxa de entrega: R$ 14,00` e `Total: R$ 78,90`; no 2º caso exibe `Taxa de entrega: A combinar` e `Total: R$ 64,90`.

---

## 8. Diagnóstico rápido de falhas

- **`connect ECONNREFUSED 127.0.0.1:3306`**: o container MySQL está parado. Execute `docker compose up -d` e aguarde alguns segundos antes de rodar `npm run test`.
- **Erro de tabela ou coluna inexistente (`status`)**: rode `npx sequelize-cli db:migrate` e `npx sequelize-cli db:seed:all`.
- **Timeout (`504`) nos comandos `--random`, `--dispatch` ou `npm run test -- <numero>`**: verifique se a sessão em `.wwebjs_auth/session-shima` está autenticada executando `node src/cfg/whatsappWeb.js` para escanear o QR Code caso necessário.
