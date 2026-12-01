# SHIMA — Shimã Sushi API

API REST em Node.js (CommonJS, Express 5, Sequelize 6 e MySQL) para gestão de clientes, cardápio, pedidos e notificações via WhatsApp do restaurante **Shimã Sushi**.

## Documentação

- [Esteira CI/CD e Troca de Dev para Prod (`CICD.md`) — Deploy automático para VPS, tutorial de virada `dev -> prod`, secrets e rollback](CICD.md)
- [Arquitetura Docker e Deploy (`docker.md`) — Containers separados (`mysql`, `migrate`, `bot`, `api`), rede interna e operação](docker.md)
- [Bot do WhatsApp (`whatsappWeb.js`) — Guia de uso e referência das funções](docs/whatsapp-bot.md)
- [Bateria de Testes (`tests/`) — Endpoints da API, Bot WhatsApp e resultados possíveis](tests.md)

## Recursos Principais Recentes

- **Cardápio e Categoria `Promoções`:** 46 itens distribuídos em 8 categorias (`Promoções`, `Combos Simples`, `Combos Classic`, `Combos Premium`, `Yakisoba`, `Temaki`, `Entradas` e `Bebidas`), incluindo os novos **Combo Diário de 40 Peças 1** (`R$ 76,00`), **Combo Diário de 40 Peças 2** (`R$ 76,00`), **Combo Diário de Hots (40 peças)** (`R$ 74,00`), **Combo Diário de Hots Pequeno (20 peças)** (`R$ 45,00`) e os 3 combinados **Yakisoba + 10 Hot Philadelphia** movidos para `Promoções`.
- **Controle e Baixa Automática de Estoque:** o admin pode zerar ou repor `stock` em `PUT /menu/:id`; cada pedido validado em `POST /pedidos/` reduz o estoque de forma atômica (`-quantity`) com `LOCK.UPDATE` no MySQL e restaura automaticamente ao cancelar (`PUT /pedidos/:id` com `status: 'Cancelado'`).
- **Abertura e Fechamento do Restaurante + Encomendas:** rotas `GET/PUT /store/status` persistidas na tabela `store_settings` e flag `restaurantOpen` em `GET /app-config`. O middleware exclusivo `checkStoreOpenForOrder` (`src/middlewares/storeStatus.js`) atua **apenas** nas rotas de envio de pedido do cliente (`POST /pedidos/`), bloqueando pedidos comuns quando fechado (`403 RESTAURANT_CLOSED`) sem travar cardápio, login, perfil ou pedidos manuais do admin, e permitindo enviar **encomendas** (`is_preorder: true` + `preorder_note`), que sempre iniciam com status `Pendente` para aprovação do restaurante mesmo em Dinheiro ou Cartão.
- **Perfil do Cliente e Dashboard Admin:** `GET /users/:id/profile-summary` retorna dados públicos do cliente, endereços, pedidos realizados e combos mais pedidos (excluindo cancelados); `GET /pedidos/dashboard` consolida indicadores do dia e do período no Horário de Brasília (`America/Sao_Paulo`), formas de pagamento e combos populares.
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

# 6. Gerar backup consistente do MySQL e validar restauração ponta a ponta
npm run db:backup
npm run db:backup:verify

# 7. (Somente em desenvolvimento local, fora de APP_ENV=production) Enviar pedido aleatório ou simular despacho via CLI no host
npm run test:random -- 27988460599
npm run test:dispatch -- 27988460599
```
