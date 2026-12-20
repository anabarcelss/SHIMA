const express = require("express");
const dataSource = require("../models");
const customerRoutes = require("./customerRoutes.js");
// Importadas as rotas de Order, Menu_item, Menu_image, Unit e Address para anexá-las ao roteador principal
const orderRoutes = require("./orderRoutes.js");
const printerRoutes = require("./printerRoutes.js");
const menuItemRoutes = require("./menuItemRoutes.js");
const menuImageRoutes = require("./menuImageRoutes.js");
const unitRoutes = require("./unitRoutes.js");
const addressRoutes = require("./addressRoutes.js");
const deliveryFeeRoutes = require("./deliveryFeeRoutes.js");
const errorReportRoutes = require("./errorReportRoutes.js");
const storeSettingRoutes = require("./storeSettingRoutes.js");
const cashRegisterRoutes = require("./cashRegisterRoutes.js");
const catalogOptionRoutes = require("./catalogOptionRoutes.js");
const courierRoutes = require("./courierRoutes.js");
const StoreSettingServices = require("../services/StoreSettingServices.js");
const { mountSwagger } = require("../docs/mountSwagger.js");
const { getPublicAppConfig } = require("../cfg/devFeatures.js");
const { UPLOADS_MENU_DIR, ensureUploadsMenuDir } = require("../cfg/imageUpload.js");

const storeSettingServices = new StoreSettingServices();

/**
 * Monta o endpoint de healthcheck GET /health fora do rate limit,
 * verificando estado de encerramento e conectividade real com o MySQL.
 */
const mountHealthRoute = (app, { db = dataSource, timeoutMs = 5000 } = {}) => {
  app.use("/health", async (req, res, next) => {
    const normalizedPath = req.path || "/";
    if ((req.method !== "GET" && req.method !== "HEAD") || (normalizedPath !== "/" && normalizedPath !== "")) {
      return next();
    }

    res.set("Cache-Control", "no-store");

    if (app.locals && app.locals.isShuttingDown) {
      return res.status(503).json({
        msg: "Servidor em encerramento.",
        status: 503,
        database: "closing",
      });
    }

    let timer;
    try {
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Healthcheck timeout")), timeoutMs);
        if (typeof timer.unref === "function") {
          timer.unref();
        }
      });

      await Promise.race([db.sequelize.authenticate(), timeoutPromise]);

      return res.status(200).json({
        status: "ok",
        database: "up",
        uptime: Math.floor(process.uptime()),
      });
    } catch (_error) {
      return res.status(503).json({
        msg: "Banco de dados indisponível.",
        status: 503,
        database: "down",
      });
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  });
};

const routes = (app) => {
  app.disable("x-powered-by");
  app.route ("/").get((req, res) => {
    res.status(200).send("Shimã Sushi API");
  });
  app.get("/app-config", async (req, res) => {
    res.set("Cache-Control", "no-store");
    let restaurantOpen = true;
    try {
      const storeStatus = await storeSettingServices.getStoreStatus();
      restaurantOpen = Boolean(storeStatus && storeStatus.is_open);
    } catch (_err) {
      restaurantOpen = true;
    }
    res.status(200).json({
      ...getPublicAppConfig(process.env),
      restaurantOpen,
    });
  });
  ensureUploadsMenuDir();
  app.use(
    "/uploads/menu",
    express.static(UPLOADS_MENU_DIR, {
      dotfiles: "deny",
      index: false,
      maxAge: "7d",
      setHeaders: (res) => {
        res.set("X-Content-Type-Options", "nosniff");
        res.set("Cross-Origin-Resource-Policy", "cross-origin");
      },
    })
  );
  mountSwagger(app);
  // Anexadas printerRoutes antes de orderRoutes para garantir precedência de /pedidos/pendentes-impressao sobre /pedidos/:id
  app.use(express.json({ limit: "16kb" }), customerRoutes, printerRoutes, orderRoutes, menuItemRoutes, menuImageRoutes, unitRoutes, catalogOptionRoutes, addressRoutes, deliveryFeeRoutes, errorReportRoutes, storeSettingRoutes, cashRegisterRoutes, courierRoutes);
};

routes.mountHealthRoute = mountHealthRoute;

module.exports = routes;