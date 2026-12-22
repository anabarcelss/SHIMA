const express = require("express");
const routes = require("./src/routes/index.js");
const errorHandler = require("./src/middlewares/errorHandler.js");
const handler404 = require("./src/middlewares/handler404.js");
const {
  resolveTrustProxy,
  createHelmetMiddleware,
  createCorsMiddleware,
  createLimiter,
  createWriteLimiter,
  createAuthLimiter,
  createLoginLimiter,
  createSessionLimiter,
} = require("./src/middlewares/security.js");

const app = express();
app.set("trust proxy", resolveTrustProxy());
app.use(createHelmetMiddleware());
app.use(createCorsMiddleware());
routes.mountHealthRoute(app);
app.use(createLimiter());
app.use(createWriteLimiter());
routes(app);
app.use(handler404);
app.use(errorHandler);

app.mountHealthRoute = routes.mountHealthRoute;
app.createLimiter = createLimiter;
app.createWriteLimiter = createWriteLimiter;
app.createAuthLimiter = createAuthLimiter;
app.createLoginLimiter = createLoginLimiter;
app.createSessionLimiter = createSessionLimiter;
app.createCorsMiddleware = createCorsMiddleware;
app.createHelmetMiddleware = createHelmetMiddleware;

module.exports = app;
