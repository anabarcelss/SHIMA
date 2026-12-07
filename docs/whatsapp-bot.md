# Bot do WhatsApp — Shimã Sushi API

Documentação das funções exportadas por `src/cfg/whatsappWeb.js` e do fluxo de envio de mensagens e pedidos via WhatsApp Web (`whatsapp-web.js`).

---

## 1. Visão geral e inicialização

O módulo `src/cfg/whatsappWeb.js` gerencia a conexão com o WhatsApp Web via Puppeteer (`Client` + `LocalAuth`) e exporta funções prontas para uso pelos controllers da API e por scripts CLI.

### Como iniciar o bot

```bash
node src/cfg/whatsappWeb.js
# ou em modo desenvolvimento (watch):
node --watch src/cfg/whatsappWeb.js
```

1. Na primeira execução, o QR Code é exibido no terminal (`qrcode-terminal`).
2. Escaneie o QR Code no aplicativo WhatsApp do celular (**Dispositivos conectados → Conectar dispositivo**).
3. A sessão autenticada e o cache da versão do WhatsApp Web são salvos na raiz do projeto em:
   - `.wwebjs_auth/` (dados da sessão `session-shima`)
   - `.wwebjs_cache/` (cache local do HTML do WhatsApp Web)
   > Ambos os diretórios estão listados no `.gitignore`.

### Reutilização automática de sessão entre processos

Se uma instância do bot já estiver rodando em outro terminal (ex.: `node --watch src/cfg/whatsappWeb.js`), outro script Node que importe `src/cfg/whatsappWeb.js` detecta o arquivo `.wwebjs_auth/session-shima/DevToolsActivePort` e conecta ao navegador já aberto via `puppeteer.connect`, evitando conflito de `SingletonLock`.

Ao finalizar um script CLI que reutilizou o navegador ativo, use `await disconnectBot()` para desconectar o Puppeteer sem derrubar o processo principal.

### Variáveis de ambiente relacionadas

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `CHROME_EXECUTABLE_PATH` | Não | Autodetectado | Caminho do executável do Chrome/Chromium. Quando omitido, usa `/usr/bin/google-chrome`, `/usr/bin/chromium` ou o Chromium gerenciado pelo Puppeteer. |
| `PUPPETEER_PROTOCOL_TIMEOUT_MS` | Não | `120000` | Timeout do protocolo CDP (`protocolTimeout`) usado pelo Puppeteer ao iniciar o Chromium headless. |
| `WHATSAPP_STATE_TIMEOUT_MS` | Não | `10000` | Tempo máximo aguardando `bot.getState()` quando o estado da sessão precisa ser revalidado. |
| `WHATSAPP_LOOKUP_TIMEOUT_MS` | Não | `12000` | Tempo máximo aguardando `bot.getNumberId()` validar um número no WhatsApp. |
| `WHATSAPP_SEND_TIMEOUT_MS` | Não | `15000` | Tempo máximo aguardando `bot.sendMessage()` concluir o envio de uma mensagem. |
| `WHATSAPP_CHATID_CACHE_TTL_MS` | Não | `600000` (10 min) | Tempo em que o `chatId` resolvido (`@c.us` ou `@lid`) fica em cache na memória para evitar lookups repetidos (~2,6s cada). O cache é limpo automaticamente ao desconectar. |
| `WHATSAPP_SYNC_GRACE_MS` | Não | `45000` | Janela de proteção após progresso em `loading_screen` (sincronização offline do WhatsApp Web) para que o watchdog não reinicie o Chromium por falso positivo. |
| `WHATSAPP_WATCHDOG_INTERVAL_MS` / `WHATSAPP_WATCHDOG_TIMEOUT_MS` / `WHATSAPP_WATCHDOG_MAX_FAILURES` | Não | `60000` / `15000` / `3` | Configuração do watchdog periódico que verifica a saúde da aba e do navegador (somente quando a fila está ociosa e fora de sincronização offline). |
| `WHATSAPP_WATCHDOG_AUTO_RESTART` | Não | `false` | Mantém o watchdog não-destrutivo por padrão: se `bot.getState()` demorar mais que `15s` mas a aba e o navegador estiverem vivos, apenas registra aviso sem derrubar a sessão em loop. |
| `BOT_SKIP_CACHE_CLEANUP` | Não | `false` | Quando `true`, desativa a remoção de caches descartáveis do Chromium no boot (`cleanVolatileChromiumCaches`). |

### Estabilidade, fila FIFO, contenção de RAM/cache e recuperação automática

Para manter o bot rápido e estável em produção (especialmente em VPS com recursos limitados):

1. **Fila serializada (FIFO):** como o Chromium processa a aba do WhatsApp Web em uma única thread, chamadas simultâneas (ex.: vários cliques rápidos no painel admin para despachar pedidos seguidos) entram automaticamente em uma fila sequencial (`1` operação por vez). Se um pedido falhar, a fila continua processando os próximos normalmente sem travar.
2. **Ordem segura no despacho (`dispatchOrderForDelivery`):** o bot primeiro valida o número e envia a mensagem no WhatsApp; somente após a confirmação do envio o status do pedido no MySQL é alterado para `'Saiu para entrega'`. Assim, uma falha momentânea nunca deixa o pedido preso como já despachado.
3. **Cache curto de lookup (`getNumberId`):** o resultado da consulta de número fica em cache por 10 minutos em memória (máximo 500 entradas, limpo em `disconnected`/`auth_failure`), acelerando envios seguidos de ~3s para menos de 0,5s.
4. **Contenção de memória e cache do Chromium:** o navegador inicia com teto de cache em disco (`--disk-cache-size=52428800`), teto de cache de mídia (`--media-cache-size=16777216`), heap V8 limitado (`--js-flags=--max-old-space-size=512`), `--disable-component-update` e `--disable-site-isolation-trials`. Além disso, `cleanVolatileChromiumCaches` remove caches descartáveis no boot e na recuperação preservando `IndexedDB`, `Local Storage` e `Cookies`.
5. **Sem bloqueios durante a sincronização offline (`loading_screen`) e watchdog não-destrutivo:** após o evento `ready`, o WhatsApp Web pode continuar sincronizando mensagens pendentes no IndexedDB (exibindo `Carregando WhatsApp Web: 5%..99%`). Enquanto o bot já está em estado `CONNECTED` com a aba ativa, os envios não executam `bot.getState()` redundante, e o watchdog adia checagens durante o sync ou fila ocupada. Mesmo que `bot.getState()` dê timeout com a aba viva, o watchdog **não reinicia em loop** (salvo se `WHATSAPP_WATCHDOG_AUTO_RESTART=true` ou se a aba/processo realmente desconectar/fechar).
6. **Auto-recuperação limpa de navegador travado (`recoverFrozenBrowser`):** quando ocorre falha fatal real de CDP (`Target closed`, `Session closed`, `Runtime.callFunctionOn timed out`), fechamento de página ou 4 timeouts consecutivos de operação fora do sync, o bot tenta `bot.destroy()`, envia `SIGKILL` caso o processo Chromium tenha ficado preso como zumbi, limpa locks (`SingletonLock`) e caches voláteis e reinicializa preservando a sessão salva em `.wwebjs_auth`.

---

## 2. Referência das exportações (`src/cfg/whatsappWeb.js`)

```js
const {
    bot,
    sendCustomerOrder,
    sendRandomCustomerOrder,
    dispatchOrderForDelivery,
    dispatchLastCustomerOrder,
    sendTextMessage,
    formatOrderMessage,
    formatDispatchMessage,
    sanitizeWhatsAppField,
    waitUntilBotReady,
    ensureBotSessionReady,
    getBotDiagnostics,
    runWatchdogCheck,
    clearChatIdCache,
    disconnectBot,
} = require('../cfg/whatsappWeb.js');
```

### `sendCustomerOrder(orderInput, appOrderData = {})`

Busca o pedido no MySQL pelo ID informado (via `OrderServices.getOrderWithDetailsById(orderId)`), combina os dados do banco com os dados extras enviados pelo app e envia a mensagem padronizada de confirmação para o WhatsApp do cliente.

#### Dados carregados automaticamente do banco (MySQL / Sequelize)
- **`Order`**: `id`, `customer_id`, `address_id`, `order_date`, `order_items_id`, `total_amount`, `delivery_fee`, `delivery_fee_to_be_arranged`, `delivery_address`, `status`, `payment_method`, `notes`, `createdAt`
- **`Customer`**: `id`, `name`, `email`, `address`, `phone`, `role` (`password` e `cpf` são explicitamente excluídos)
- **`Address` (`deliveryAddressRecord`)**: `id`, `name`, `CEP`, `estado`, `rua`, `numero_casa`, `bairro`, `cidade`, `referencia` (usado como endereço selecionado no pedido quando presente)
- **`Menu_item` / `Order_item`**: `id`, `name`, `category`, `ingredients`, `price`, `description`, `quantity`, `stock`

> **Cálculo de preço e taxa de entrega sem dupla contagem:** quando o pedido é criado com `address_id`, `order.total_amount` já inclui `order.delivery_fee`. Tanto `formatOrderMessage` quanto `formatDispatchMessage` descontam `order.delivery_fee` de `order.total_amount` ao exibir `💰 *Preço:*` (subtotal dos itens), usam o snapshot `order.delivery_address` (ou `deliveryAddressRecord`) em vez de depender apenas do endereço legado de `customers.address`, e exibem `🛵 *Taxa de entrega:* A combinar` automaticamente quando `order.delivery_fee_to_be_arranged` for `true`.

#### Parâmetros

| Parâmetro | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `orderInput` | `number \| string \| object` | Sim | ID numérico do pedido (`order.id`) ou objeto contendo `orderId`, `order_id` ou `id` (também pode trazer campos extras do app, que são mesclados com `appOrderData`). |
| `appOrderData` | `object` | Não | Dados complementares do pedido vindos do app. Valores informados aqui têm prioridade sobre os valores do banco quando ambos existem. |

#### Campos aceitos em `appOrderData` (ou diretamente no objeto `orderInput`)

| Campo | Tipo | Padrão / Fallback | Descrição |
|---|---|---|---|
| `phone` / `customerPhone` / `customer_phone` | `string` | `order.Customer.phone` | Número de destino no WhatsApp (somente fora de `APP_ENV=production`; em produção qualquer sobrescrita é rejeitada com `400` em `botApp.js` e ignorada em `whatsappWeb.js`, enviando exclusivamente para `order.Customer.phone` persistido no MySQL). |
| `customerName` / `customer_name` | `string` | `order.Customer.name` ou `'Cliente'` | Nome exibido na mensagem. |
| `address` | `string` | `order.delivery_address`, `order.deliveryAddressRecord` ou `order.Customer.address` | Endereço de entrega exibido na mensagem (prioriza o endereço escolhido no pedido). |
| `addressNumber` / `numero` | `string \| number` | — | Número ou complemento anexado ao endereço (`", Nº <valor>"`) caso ainda não conste em `address`. |
| `items` | `Array<string \| object> \| string` | `order.Menu_item` | Lista detalhada de itens. Objetos aceitam `{ name \| title, quantity \| qty, price \| unitPrice }`. |
| `quantity` | `number` | `1` | Quantidade aplicada ao `order.Menu_item` quando `items` não é informado. |
| `orderDate` / `order_date` | `Date \| string \| number` | `order.order_date \|\| order.createdAt \|\| new Date()` | Data/hora do pedido (formatada em `America/Sao_Paulo`). |
| `estimatedTime` / `estimated_time` | `number \| string` | `'40 a 50 minutos'` | Tempo estimado de preparo/entrega (números são convertidos para `"<N> minutos"`). |
| `price` / `subtotal` | `number` | `order.total_amount - order.delivery_fee` | Valor dos itens antes da taxa de entrega (evitando dupla contagem quando `order.total_amount` já inclui a taxa). |
| `deliveryFee` / `delivery_fee` | `number` | `order.delivery_fee` (ou `0`) | Taxa de entrega. Exibe `A combinar` quando `delivery_fee_to_be_arranged` for `true`, ou `Grátis (R$ 0,00)` quando `0`. |
| `totalWithDelivery` | `number` | `itemsPrice + deliveryFee` | Total final exibido na mensagem. |
| `payment_method` / `paymentMethod` | `string` | `order.payment_method` | Forma de pagamento exibida na mensagem (`Cartão Crédito`, `Cartão Débito`, `Cartão Crédito e Débito`, `Pix`, `Voucher` ou `Dinheiro`). |

#### Retorno (`Promise<object>`)

```js
{
    orderId,     // ID do pedido no banco
    chatId,      // JID resolvido no WhatsApp (ex.: '5527988460599@c.us' ou '...@lid')
    message,     // Texto final enviado
    sentMessage, // Objeto Message retornado pelo whatsapp-web.js
}
```

#### Erros lançados
- **`RequisicaoIncorreta` (`400`)**: ID do pedido ausente (`orderId` vazio/`null`/`undefined`), telefone não encontrado ou telefone com menos de 10 dígitos.
- **`NotFound` (`404`)**: pedido não encontrado no banco ou número sem conta ativa no WhatsApp (`bot.getNumberId`).
- **`BaseError` (`503`)**: cliente do WhatsApp ainda não está pronto (`!bot.info || !bot.pupPage`).

#### Exemplo da mensagem enviada

```text
🍣 *Shimã Sushi — Confirmação de Pedido*

📋 *Número do pedido:* #1
👤 *Cliente:* Lucas Silva
📞 *Número do cliente:* (27) 98846-0599
📍 *Endereço:* Rua das Flores, 120 - Centro, Nº Apto 204

🍱 *Itens do pedido:*
• 1x Combo Shimã Prime (40 peças) (R$ 189,90)

🕒 *Hora do pedido:* 25/11/2026 às 14:40
⏱️ *Tempo estimado:* 30 a 40 minutos

💰 *Preço:* R$ 189,90
🛵 *Taxa de entrega:* R$ 7,90
🧾 *Total:* R$ 197,80
💳 *Forma de pagamento:* Pix

Obrigado pela preferência! Em breve seu pedido sairá para entrega. 🥢
```

---

### `sendRandomCustomerOrder(phone, appOrderData = {})`

> **Restrição de produção:** bloqueada com `BaseError` (`403`) quando `APP_ENV=production` para impedir vazamento acidental de dados reais de clientes.

Busca todos os `id`s cadastrados na tabela `orders` (`OrderServices.getAllOrderIds()`), sorteia um `id` existente via `crypto.randomInt` e envia os dados reais daquele pedido no banco para o número informado.

- **Parâmetros:**
  - `phone` (`string`): número ou JID de destino no WhatsApp.
  - `appOrderData` (`object`, opcional): dados complementares opcionais mesclados no envio.
- **Retorno:** mesmo objeto retornado por `sendCustomerOrder`.
- **Erros:** `BaseError` (`403`) em `APP_ENV=production`; `NotFound` (`404`) se não houver pedidos na tabela `orders` ou o número não estiver no WhatsApp; demais erros de `sendCustomerOrder`.

---

### `dispatchOrderForDelivery(orderInput, dispatchData = {})`

Libera um pedido específico para entrega quando o administrador autoriza o despacho: valida `adminRole === 'admin'` (quando informado), valida o número no WhatsApp antes de persistir, atualiza `orders.status` no MySQL de `'Em preparo'` para `'Saiu para entrega'` e envia a mensagem de saída para entrega via `formatDispatchMessage`.

- **Parâmetros:**
  - `orderInput` (`number | string | object`): ID do pedido ou objeto contendo `orderId`/`order_id`/`id`.
  - `dispatchData` (`object`, opcional): aceita os campos extras de endereço/preço/previsão de `sendCustomerOrder`, além de:
    - `adminRole` (`string`): quando informado, exige `'admin'` (retorna `403` caso contrário).
    - `courierName` / `delivererName` (`string`): nome opcional do entregador exibido na mensagem.
    - `estimatedTime` / `estimated_time` (`number | string`): previsão de chegada (padrão `'20 a 30 minutos'`).
    - `forceResend` (`boolean`): permite reenviar mesmo se o pedido já estiver com status `'Saiu para entrega'` ou `'Entregue'`.
- **Retorno:** `Promise<{ orderId, status, chatId, message, sentMessage }>`
- **Erros:** `BaseError` (`403`) se não for admin, `RequisicaoIncorreta` (`400`) se já tiver sido despachado ou sem ID/telefone válido, `NotFound` (`404`) se o pedido ou WhatsApp não existir, `BaseError` (`503`) se o bot não estiver pronto.

---

### `dispatchLastCustomerOrder(phoneOrOptions = {}, extraOptions = {})`

Busca o último pedido ainda pendente (`status` diferente de `'Saiu para entrega'`, `'Entregue'` e `'Cancelado'`, ordenado por `id DESC`), atualiza seu status para `'Saiu para entrega'` e envia a notificação de saída para entrega no WhatsApp.

- **Parâmetros:**
  - `phoneOrOptions` (`string | object`): número de destino (ex.: usado pelo CLI `dispatchLastOrder.js`) ou objeto de opções (usado pelas rotas da API, enviando para o `Customer.phone` cadastrado no banco).
  - `extraOptions` (`object`, opcional): opções extras (`adminRole`, `courierName`, `estimatedTime`, etc.) mescladas quando o primeiro argumento é uma `string`.
- **Retorno:** `Promise<{ orderId, status, chatId, message, sentMessage }>`
- **Erros:** `BaseError` (`403`) se `adminRole` não for `'admin'`, `NotFound` (`404`) se não houver pedidos pendentes aguardando liberação, além dos erros de `dispatchOrderForDelivery`.

---

### `sendTextMessage(phone, text)`

Envia uma mensagem de texto avulsa para o número informado, normalizando telefones brasileiros (adiciona DDI `55` automaticamente quando possui 10 ou 11 dígitos) e validando se o número possui WhatsApp ativo via `bot.getNumberId`.

- **Parâmetros:**
  - `phone` (`string`): telefone ou JID (`@c.us`, `@lid`, `@g.us`).
  - `text` (`string`): conteúdo textual não vazio.
- **Retorno:** `Promise<{ chatId, message, sentMessage }>`
- **Erros:** `RequisicaoIncorreta` (`400`) para texto/telefone vazio ou inválido; `NotFound` (`404`) se o número não existir no WhatsApp; `BaseError` (`503`) se o bot não estiver pronto.

---

### `sanitizeWhatsAppField(value)`

Neutraliza campos livres controlados pelo usuário (`notes`, `customerName`, `address`, `courierName`, nome de itens, etc.) antes de interpolá-los nos templates do WhatsApp: remove caracteres de controle, converte quebras de linha (`\r`/`\n`) em espaços (impedindo injeção de linhas falsas como totais ou status forjados) e remove delimitadores de formatação Markdown do WhatsApp (`*`, `~`, `` ` `` e `_` em bordas de palavra, preservando `_` interno de identificadores).

---

### `formatOrderMessage(order, appOrderData = {})`

Função pura que monta e retorna a `string` padronizada de confirmação inicial do pedido sem consultar o banco nem enviar mensagens (incluindo observações individuais ` — Obs: ...` de cada item em `order_items` quando preenchidas). Útil para pré-visualização ou testes.

- **Parâmetros:**
  - `order` (`object`): instância/objeto no formato do model `Order` (com `Customer` e `Menu_item`).
  - `appOrderData` (`object`, opcional): mesmos campos aceitos em `sendCustomerOrder`.
- **Retorno:** `string`

---

### `formatDispatchMessage(order, dispatchData = {})`

Função pura que monta e retorna a `string` padronizada de saída para entrega (`🛵 *Shimã Sushi — Pedido Saiu para Entrega!*`), informando status `'Saiu para entrega'`, horário da liberação, previsão de chegada, entregador opcional, itens, endereço e totais.

- **Parâmetros:**
  - `order` (`object`): instância/objeto no formato do model `Order` (com `Customer` e `Menu_item`).
  - `dispatchData` (`object`, opcional): mesmos campos aceitos em `dispatchOrderForDelivery`.
- **Retorno:** `string`

---

### `waitUntilBotReady(timeoutMs = 60000)`

Aguarda até que o bot emita `ready` (ou conecte à instância ativa). Rejeita com `BaseError` (`504`) ao atingir `timeoutMs` ou `BaseError` (`401`) em caso de `auth_failure`.

---

### `disconnectBot()`

Encerra o cliente de forma segura:
- Quando o processo se conectou a um navegador já aberto via `DevToolsActivePort`, executa apenas `bot.pupBrowser.disconnect()` (mantendo o processo principal online).
- Quando o processo abriu o próprio navegador, executa `await bot.destroy()`.

---

### `bot` e comandos interativos de teste

`bot` é a instância de `Client` do `whatsapp-web.js` com listeners configurados para:
- Mensagens recebidas de outros contatos (`bot.on('message', ...)`)
- Mensagens enviadas pelo próprio número autenticado (`bot.on('message_create', ...)` filtrando `message.fromMe`)

Ao enviar **`ping`**, **`!ping`**, **`teste`** ou **`!teste`**, o bot responde automaticamente com:
```text
🍣 Olá! Bot do Shimã Sushi online e funcionando!
```
Mensagens automáticas iniciadas por `🍣 *Shimã Sushi` e mensagens de `status@broadcast` são ignoradas para evitar loops.

---

## 3. Exemplos práticos

### Integração no `OrderController.js` (ao criar pedido)

```js
const { sendCustomerOrder } = require('../cfg/whatsappWeb.js');

// Exemplo dentro de um método do OrderController após criar o registro no banco:
async createOrderAndNotify(req, res, next) {
    try {
        const createdOrder = await this.entityService.createRegistry(req.body);

        // Envio não bloqueante ou aguardado conforme necessidade da rota
        await sendCustomerOrder(createdOrder.id, {
            estimatedTime: req.body.estimatedTime,
            deliveryFee: req.body.deliveryFee,
            addressNumber: req.body.addressNumber,
            items: req.body.items,
            subtotal: req.body.subtotal,
        });

        return res.status(201).json(createdOrder);
    } catch (error) {
        return next(error);
    }
}
```

### Rotas protegidas de liberação e reenvio pelo Admin (`OrderController.js` + `OrderWhatsAppServices.js`)

Os disparos transacionais da API para o container `bot` são centralizados em `src/services/OrderWhatsAppServices.js` (`dispatchOrderWhatsApp`), registrando o resultado diretamente em `orders.whatsapp_status` (`pending` | `sent` | `failed`) e `orders.whatsapp_error`.

As rotas abaixo em `src/routes/orderRoutes.js` exigem token JWT válido (`tokenValidate`) pertencente a um usuário com `role === 'admin'`:

- `POST /admin/orders/:id/resend-whatsapp` → verifica a conexão do bot (`botClient.getHealth()`), reenvia manualmente a notificação de confirmação (`confirmation`) ou entrega (`dispatch`) do pedido `:id`, atualiza `whatsapp_status`/`whatsapp_error` e retorna `503` com mensagem operacional clara caso o bot esteja desconectado.
- `PATCH /pedidos/despachar-ultimo` → libera o último pedido pendente (`'Em preparo'`) via `dispatchLastCustomerOrder`, altera o status para `'Saiu para entrega'` e envia o aviso ao telefone do cliente.
- `PATCH /pedidos/:id/despachar` → libera o pedido `:id` via `dispatchOrderForDelivery`, altera o status para `'Saiu para entrega'` e envia o aviso ao telefone do cliente.

### Envio de OTP (Recuperação / Ativação de Conta / Pré-preenchimento Soft) e Normalização Unificada (`+55` vs DDD `55`)

- `POST /auth/forgot-password` e `POST /auth/soft-account/request-otp` verificam o status do bot antes de gerar o código de 6 dígitos e utilizam `botClient.sendTextMessage(phone, textoOtp)` com proteção contra leitura de OTP offline.
- Tanto a API (`sanitizePhone` / `CustomerServices.getCustomerByPhone`) quanto `whatsappWeb.js` (`normalizeNationalPhoneDigits`) compartilham a mesma normalização para prefixos `+55`, `0055`, `055` e `550`, preservando integralmente números com DDD `55` (Rio Grande do Sul).

Exemplo de corpo opcional enviado pelo painel admin:

```json
{
    "courierName": "João Motoboy",
    "estimatedTime": "25 minutos"
}
```

### Utilitários executáveis via CLI (`tests/sendRandomOrder.js` e `tests/dispatchLastOrder.js`)

Com o MySQL rodando (`docker compose up -d` e migrations/seeders aplicados) e a sessão do WhatsApp autenticada, você pode executar qualquer um dos dois scripts diretamente pelo terminal (ou via `npm run test`) informando o número de destino:

#### 1. Sortear e enviar um pedido real do banco (`tests/sendRandomOrder.js`)

```bash
node tests/sendRandomOrder.js 27988460599
# ou via npm run test:
npm run test -- --random 27988460599
# ou diretamente como executável:
./tests/sendRandomOrder.js 27988460599
```

O executável [tests/sendRandomOrder.js](../tests/sendRandomOrder.js) chama `sendRandomCustomerOrder(phone)`, que consulta os `id`s existentes na tabela `orders`, sorteia um ID real e envia os dados reais do pedido correspondente (`Order`, `Customer` e `Menu_item`).

#### 2. Liberar para entrega o último pedido pendente (`tests/dispatchLastOrder.js`)

```bash
# Libera o último pedido com status 'Em preparo' e envia o aviso de saída para entrega:
node tests/dispatchLastOrder.js 27988460599
# ou via npm run test:
npm run test -- --dispatch 27988460599
# ou diretamente como executável:
./tests/dispatchLastOrder.js 27988460599

# Opcionalmente, informe um order_id específico como segundo argumento:
node tests/dispatchLastOrder.js 27988460599 24
```

O executável [tests/dispatchLastOrder.js](../tests/dispatchLastOrder.js) atua como admin (`adminRole: 'admin'`), busca o último pedido pendente na tabela `orders` (ou o `order_id` informado), atualiza o `status` para `'Saiu para entrega'` e envia a mensagem de saída para entrega para o número digitado no comando. Para detalhes sobre toda a bateria de testes, consulte [tests.md](../tests.md).
