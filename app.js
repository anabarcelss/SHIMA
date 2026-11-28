const express = require("express");
const rateLimit = require("express-rate-limit");
const routes = require("./src/routes/index.js");
const errorHandler = require("./src/middlewares/errorHandler.js");
const handler404 = require("./src/middlewares/handler404.js");
const BaseError = require("./src/errors/BaseError.js");

const isTestRunner =
  process.env.NODE_ENV === "test" ||
  Boolean(process.env.NODE_TEST_CONTEXT) ||
  process.execArgv.includes("--test");

// Cria middleware de rate limiting usando a opção oficial `limit` e delegando 429 ao errorHandler
function createLimiter(overrides = {}) {
  const defaultLimit =
    Number(process.env.RATE_LIMIT_MAX) || (isTestRunner ? 1000 : 100);

  return rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    limit: defaultLimit, // Limite de 100 requisições por IP nesse período em dev/produção
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res, next) => {
      return next(
        new BaseError(
          "Você enviou muitas solicitações. Aguarde um pouco e tente novamente.",
          429
        )
      );
    },
    ...overrides,
  });
}

const limiter = createLimiter();

const app = express();
app.use(limiter);
routes(app);
app.use(handler404);
app.use(errorHandler);

app.createLimiter = createLimiter;

module.exports = app;
