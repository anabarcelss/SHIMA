require("dotenv/config");
const { validateEnv, resolveServerPort } = require("./src/cfg/validateEnv.js");

validateEnv();

const app = require("./app.js");

const PORT = resolveServerPort();

app.listen(PORT, "0.0.0.0", (err) => {
  if (err) {
    if (err.code === "EADDRINUSE") {
      console.error(
        `[Erro ao iniciar servidor] A porta ${PORT} já está em uso (EADDRINUSE). Encerre o processo que ocupa a porta ou defina outra porta em APP_PORT/PORT.`
      );
    } else {
      console.error(`[Erro ao iniciar servidor] ${err.message || err}`);
    }
    process.exit(1);
  }

  console.log(`Servidor rodando na porta ${PORT}`);
});
