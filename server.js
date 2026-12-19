require("dotenv/config");
const http = require("node:http");
const { validateEnv, resolveServerPort } = require("./src/cfg/validateEnv.js");

validateEnv();

const app = require("./app.js");
const dataSource = require("./src/models");
const { setupGracefulShutdown } = require("./src/cfg/gracefulShutdown.js");
const { initPrintSocket, closePrintSocket } = require("./src/cfg/printSocket.js");
const { pdvEventBus } = require("./src/cfg/pdvEventBus.js");
const { initStoreScheduleWatcher } = require("./src/cfg/storeScheduleWatcher.js");
const { PrintServices } = require("./src/services/PrintServices.js");

const PORT = resolveServerPort();
const printServices = new PrintServices();
const server = http.createServer(app);

initPrintSocket(server, {
  onPrintAck: async ({ orderId, ticketType, printedAt }) => {
    await printServices.markOrderTicketPrinted({ orderId, ticketType, printedAt });
  },
  onPrintError: async ({ orderId, ticketType, errorMessage }) => {
    await printServices.recordOrderPrintError({ orderId, ticketType, errorMessage });
  },
  onAgentStatusChange: (status) => {
    pdvEventBus.broadcast("printer.status", {
      printerOnline: Boolean(status && status.online),
      connectedCount: Number((status && status.connectedCount) || 0),
    });
  },
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `[Erro ao iniciar servidor] A porta ${PORT} já está em uso (EADDRINUSE). Encerre o processo que ocupa a porta ou defina outra porta em APP_PORT/PORT.`
    );
  } else {
    console.error(`[Erro ao iniciar servidor] ${err.message || err}`);
  }
  process.exit(1);
});

let storeScheduleWatcher = null;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Servidor rodando na porta ${PORT}`);
  storeScheduleWatcher = initStoreScheduleWatcher({ pdvEventBus });
});

const shutdown = setupGracefulShutdown({
  server,
  app,
  db: dataSource,
  onBeforeClose: async () => {
    if (storeScheduleWatcher) {
      storeScheduleWatcher.stop();
    }
    pdvEventBus.closeAll();
    await closePrintSocket();
  },
});

// Garante drenagem de requisições em voo e fechamento limpo do Socket.IO e Sequelize em SIGTERM/SIGINT
process.once("SIGTERM", () => {
  shutdown("SIGTERM");
});

process.once("SIGINT", () => {
  shutdown("SIGINT");
});
