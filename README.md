# SHIMA — Shimã Sushi API

API REST em Node.js (CommonJS, Express 5, Sequelize 6 e MySQL) para gestão de clientes, cardápio, pedidos e notificações via WhatsApp do restaurante **Shimã Sushi**.

## Documentação

- [Arquitetura Docker e Deploy (`docker.md`) — Containers separados (`mysql`, `migrate`, `bot`, `api`), rede interna e operação](docker.md)
- [Bot do WhatsApp (`whatsappWeb.js`) — Guia de uso e referência das funções](docs/whatsapp-bot.md)
- [Bateria de Testes (`tests/`) — Endpoints da API, Bot WhatsApp e resultados possíveis](tests.md)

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

# 6. Gerar backup consistente do MySQL e validar restauração ponta a ponta
npm run db:backup
npm run db:backup:verify

# 7. Enviar um pedido aleatório real ou simular liberação de entrega pelo admin via WhatsApp
docker compose exec api npm run test:random -- 27988460599
docker compose exec api npm run test:dispatch -- 27988460599
```
