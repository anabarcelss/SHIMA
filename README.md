# SHIMA — Shimã Sushi API

API REST em Node.js (CommonJS, Express 5, Sequelize 6 e MySQL) para gestão de clientes, cardápio, pedidos e notificações via WhatsApp do restaurante **Shimã Sushi**.

## Documentação

- [Esteira CI/CD e Troca de Dev para Prod (`CICD.md`) — Deploy automático para VPS, tutorial de virada `dev -> prod`, secrets e rollback](CICD.md)
- [Arquitetura Docker e Deploy (`docker.md`) — Containers separados (`mysql`, `migrate`, `bot`, `api`), rede interna e operação](docker.md)
- [Bot do WhatsApp (`whatsappWeb.js`) — Guia de uso e referência das funções](docs/whatsapp-bot.md)
- [Bateria de Testes (`tests/`) — Endpoints da API, Bot WhatsApp e resultados possíveis](tests.md)

## Recursos Principais Recentes

- **Cardápio e Categoria `Promoções`:** 46 itens distribuídos em 8 categorias (`Promoções`, `Combos Simples`, `Combos Classic`, `Combos Premium`, `Yakisoba`, `Temaki`, `Entradas` e `Bebidas`), incluindo os novos **Combo Diário de 40 Peças 1** (`R$ 76,00`), **Combo Diário de 40 Peças 2** (`R$ 76,00`), **Combo Diário de Hots (40 peças)** (`R$ 74,00`), **Combo Diário de Hots Pequeno (20 peças)** (`R$ 45,00`) e os 3 combinados **Yakisoba + 10 Hot Philadelphia** movidos para `Promoções`.
- **Monte seu Combo (39 Peças Unitárias em 7 Categorias):** catálogo oficial em `/units` e `/menu/pecas` com **Sushi** (incluindo `Sushi Salmão Flambado` e `Sushi Peixe Branco Flambado` a `R$ 3,00`, sem `Sushi Salmão Black` nem Kani flambado), **Joy** (incluindo `Joy Camarão` a `R$ 4,50`), **Maki**, **Uramaki**, **Sashimi** (incluindo `Sashimi Salmão Flambado` e `Sashimi Peixe Branco Flambado` a `R$ 4,20` e preservando `Sashimi Salmão Black` sem flambar), **Hot** (incluindo `Hot Camarão` a `R$ 4,00` com regra de 5 em 5) e **Hot Especial**, sincronizado de forma idempotente via migration `20261226213000-sync-monte-seu-combo-flambados-camarao-units.js` e seeder `20261226213001-seed-monte-seu-combo-flambados-camarao.js`.
- **Controle e Baixa Automática de Estoque:** o admin pode zerar ou repor `stock` em `PUT /menu/:id`; cada pedido validado em `POST /pedidos/` reduz o estoque de forma atômica (`-quantity`) com `LOCK.UPDATE` no MySQL e restaura automaticamente ao cancelar (`PUT /pedidos/:id` com `status: 'Cancelado'`).
- **Abertura, Fechamento e Horário Automático Semanal + Encomendas:** rotas `GET /store/status`, `PUT /store/status` e `PUT /store/schedule` persistidas na tabela `store_settings` e flag `restaurantOpen` em `GET /app-config`. Por padrão, a loja abre automaticamente às `18:30` e fecha às `22:30` (Horário de Brasília), podendo o administrador ativar/desativar dias da semana ou configurar múltiplos turnos no mesmo dia (inclusive turnos com virada de meia-noite). Alterações manuais em `PUT /store/status` sobrescrevem o estado até a próxima transição da agenda. O middleware `checkStoreOpenForOrder` atua apenas em `POST /pedidos/`, bloqueando pedidos comuns de clientes quando fechado (`403 RESTAURANT_CLOSED`) sem impedir pedidos do PDV/admin nem encomendas (`is_preorder: true` + `preorder_note`).
- **PDV com Cadastro Silencioso, Observações por Item e Upgrade via OTP:** o administrador pode buscar clientes em `GET /admin/customers/search?q=...`, criar clientes soft imediatamente pelo PDV em `POST /admin/customers/soft` (`password = null`, CPF e endereço ViaCEP opcionais) e lançar ou editar pedidos multi-item (`POST /pedidos/` e `PUT /pedidos/:id` com delta atômico de estoque e observações/retiradas individuais em `order_items.notes` via migration `20261207163000-add-notes-to-order-items.js`). Ao digitar o telefone em `/cadastro`, o fluxo público `POST /auth/soft-account/check` → `request-otp` → `verify-otp` valida via WhatsApp antes de pré-preencher nome e endereço, e `POST /register` conclui o upgrade mantendo `id`, endereços (sem duplicidade) e todo o histórico de pedidos do PDV.
- **Rastreio, Reenvio Manual e Proteção em 3 Camadas Anti-Duplicação no Bot WhatsApp:** pedidos gravam `whatsapp_status` (`pending`, `sent`, `failed`, `skipped` quando criado na mesa ou PDV sem telefone) e `whatsapp_error`, disparados por `OrderWhatsAppServices`. Para impedir que o cliente receba duas mensagens idênticas do mesmo `#ID` ao cadastrar um pedido no PDV (por duplo clique, retry ou timeout `504` ambíguo), há proteção em 3 camadas: (1) trava em banco `order_dispatch_locks` (`SHA-256(order_id:channel:event_type)`) que bloqueia envios simultâneos `in_progress` mesmo em reenvios manuais (`409`) e é consultada também por `POST /pedidos/:id/acompanhar-whatsapp` para não reenviar se a confirmação já saiu; (2) trava em memória por processo em `OrderWhatsAppServices`; e (3) deduplicação em memória no próprio `whatsappWeb.js` por `(tipo, orderId)` e por hash do conteúdo (incluindo janela de proteção pós-timeout `504`), liberando reenvio apenas quando explicitamente manual (`POST /admin/orders/:id/resend-whatsapp`).
- **Reabertura, Pagamento `"Não confirmada"` Antes do Fechamento e Saldo Parcial no PDV (`POST/PUT /pedidos/` e `PrintServices`):** pedidos criados no PDV ou na mesa (`POST /pedidos/mesa`) antes do pagamento nascem com `paid: false` e `payment_method: 'Não confirmada'` (sem escolher `Pix` automaticamente nem exigir caixa aberto), imprimindo **`Não confirmada`** na comanda. Quando o atendente ou o cliente adiciona novos itens a uma comanda já paga sem quitar a diferença imediatamente, o pedido volta para `paid: false` (`payment_method: 'Não confirmada'`), **preserva** os valores já pagos no Caixa e imprime o saldo pendente (`Pagamento pendente: falta R$ X,XX (já pago R$ Y,YY)`). Somente ao fechar/quitar o pagamento (`paid: true`) o servidor exige caixa aberto (`409` se fechado), estorna movimentações anteriores daquele pedido (`is_reversed: true`) e lança o total consolidado no Caixa sem duplicar.
- **Pedidos Públicos na Mesa via QR Code + Telefone Opcional no PDV:** administradores configuram de 1 a 50 mesas em `GET/PUT /store/tables`, obtêm QR Codes SVG gerados localmente em `GET /store/tables/:number/qr` e podem regenerar tokens (`POST /store/tables/:number/regenerate-token`). Clientes na mesa acessam `GET /public/mesa/:number?token=...` e enviam pedidos diretamente em `POST /pedidos/mesa` informando apenas o nome (sem login e sem telefone), ficando com `paid: false` até o fechamento agrupado em `POST /pedidos/mesa/:number/fechar`. O cadastro silencioso do PDV (`POST /admin/customers/soft` e cliente inline em `POST /pedidos/`) também aceita apenas `name` (`phone` anulável no MySQL preservando índice `UNIQUE`).
- **Adição de Novos Itens na Comanda, Impressão Automática do Novo Item, Anti-Duplicação no PDV e Reimpressão Completa:** quando o cliente faz um novo pedido pelo QR Code da mesa (`POST /pedidos/mesa` com `append_to_open_order: true` ou `order_id`) ou quando o operador adiciona novos itens a uma comanda já aberta/impressa pelo PDV (`PUT /pedidos/:id`), os novos itens são anexados à mesma comanda e a impressora recebe automaticamente **1 via de cozinha (`kitchen`) contendo apenas os itens recém-adicionados** (`[NOVO PEDIDO NA COMANDA #<id>]`), com trava anti-duplicação própria por adição (`add_<hash>`). Pedidos de consumo no local (`dine_in`) também emitem automaticamente 1 via (`kitchen`), e sempre que o administrador acionar a reimpressão manual (`POST /pedidos/:id/imprimir` com `reprint: true`), a comanda consolidada é reimpressa com **todos os itens** da mesa/pedido. Para impedir dupla impressão ao finalizar ou editar pedidos no PDV (`F9` / `Finalizar e Imprimir F9`), `POST /pedidos/` e `PUT /pedidos/:id` aceitam `skip_auto_print: true` (exclusivo para `admin`, ignorado para clientes comuns) de modo que a impressão ocorra apenas uma vez em `POST /pedidos/:id/imprimir`, e timeouts de espera de confirmação (`waitAckMs`) em `PrintServices` mantêm o lock em `in_progress` sem devolver duplicatas em `GET /pedidos/pendentes-impressao`.
- **Desconto em `R$` ou `%` no Fechamento de Pedido e Mesa:** administradores podem aplicar desconto em reais (`discount_type: 'amount'`) ou em porcentagem (`discount_type: 'percent'`) ao fechar pedidos individuais (`POST /pedidos/` e `PUT /pedidos/:id`) ou no fechamento agrupado de mesas (`POST /pedidos/mesa/:number/fechar`). Todo o cálculo ocorre no servidor (`src/cfg/discountRules.js`), persistindo o valor em `orders.discount_amount` (migration `20261210190000-add-discount-amount-to-orders.js`), incidindo porcentagem apenas sobre o subtotal dos itens (sem reduzir a taxa de entrega do motoboy), respeitando piso mínimo de `R$ 0,01`, registrando apenas o valor líquido no Caixa/Dashboard e destacando `Desconto: -R$ X,XX` na comanda impressa e nas mensagens do WhatsApp (com bloqueio `403` caso um usuário não-admin tente informar desconto).
- **Controle Completo de Caixa do PDV (`/cash-register/*`):** rotas exclusivas `admin` para abrir caixa com saldo inicial (`POST /cash-register/open`), consultar saldo separado (`Somente Dinheiro` vs `TUDO`) em `GET /cash-register/current`, lançar suprimentos e sangrias (`POST /cash-register/movements`), excluir lançamentos não-iniciais (`DELETE /cash-register/movements/:id`), estornar automaticamente movimentações ao cancelar pedidos e encerrar o turno (`POST /cash-register/close` + `GET /cash-register/history`), bloqueando recebimentos em caixa fechado (`409`).
- **Recuperação de Senha via OTP no WhatsApp e Normalização de Telefone:** rotas públicas `POST /auth/forgot-password` e `POST /auth/reset-password` geram código de 6 dígitos (armazenado como hash SHA-256 com validade de 10 minutos, limite de 5 tentativas e cooldown de 60 segundos) enviando via WhatsApp com normalização unificada (`+55`/`0055`/`055`/`550` sem cortar DDD `55`).
- **Perfil do Cliente e Dashboard Admin:** `GET /users/:id/profile-summary` retorna dados públicos do cliente, endereços, pedidos realizados e combos mais pedidos (excluindo cancelados); `GET /pedidos/dashboard` consolida indicadores do dia e do período no Horário de Brasília (`America/Sao_Paulo`), resumo por origem (`site`, `pdv`, `whatsapp`), formas de pagamento e combos populares.
- **Tempo Real no PDV via SSE (`GET /pedidos/stream` e `src/cfg/pdvEventBus.js`):** o PDV recebe atualizações em tempo real sobre HTTP (`text/event-stream`) sem precisar abrir WebSocket público no navegador. A rota é exclusiva para administradores autenticados via cookie `HttpOnly` (`shima_access_token`) ou `Authorization: Bearer`, ignora o rate limit geral, usa `flush_interval -1` sem compressão no `Caddyfile` e emite sinais leves de invalidação sem dados pessoais sensíveis (`connected`, `order.created`, `order.updated`, `order.deleted`, `table.updated`, `cash_register.updated`, `store.status` e `printer.status`). Para proteger o container de `256M`, o barramento envia heartbeat `: ping` a cada `25s`, limita conexões simultâneas em **10 por admin** e **30 globais** (encerrando a mais antiga) e fecha todos os streams de forma limpa no `gracefulShutdown`.
- **Servir `/favicon.ico`, Revalidação `no-cache` e Backups Seguros:** `Caddyfile` libera `/favicon.ico` na whitelist pública, envia `Cache-Control: no-cache` para `/html/*`, `/css/*`, `/js/*` e `/app.js` (evitando scripts antigos presos no cache após deploys) e `scripts/backup-mysql.sh` evita falso positivo de `SIGPIPE` ao validar o cabeçalho do dump comprimido.

## Início rápido

```bash
# 1. Instalar dependências (para rodar testes/scripts no host)
npm install

# 2. Subir toda a stack Docker desacoplada (MySQL + Migrate + Bot + API + Caddy)
docker compose up -d --build

# 3. Ler o QR Code do WhatsApp na primeira execução
docker compose logs -f bot

# 4. Gerar .env endurecido para deploy em VPS (veja também .env.production.example e docker.md)
npm run env:generate -- --output .env.production

# 5. Rodar bateria automatizada de testes no host (contra o MySQL em 127.0.0.1:3306)
npm run test

# 5.1. Rodar apenas a suíte de hardening de segurança (sem dependência de MySQL)
npm run test:security

# 5.2. Rodar apenas a suíte da esteira CI/CD (sem dependência de MySQL)
npm run test:cicd

# 5.3. Rodar apenas a suíte de SSE em tempo real no PDV (sem dependência de MySQL)
npm run test:sse

# 6. Gerar backup consistente do MySQL e validar restauração ponta a ponta
npm run db:backup
npm run db:backup:verify

# 7. (Somente em desenvolvimento local, fora de APP_ENV=production) Enviar pedido aleatório ou simular despacho via CLI no host
npm run test:random -- 27988460599
npm run test:dispatch -- 27988460599
```
