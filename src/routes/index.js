const express = require("express");
const customerRoutes = require("./customerRoutes.js");
// Importadas as rotas de Order, Menu_item, Menu_image e Address para anexá-las ao roteador principal
const orderRoutes = require("./orderRoutes.js");
const menuItemRoutes = require("./menuItemRoutes.js");
const menuImageRoutes = require("./menuImageRoutes.js");
const addressRoutes = require("./addressRoutes.js");
const { mountSwagger } = require("../docs/mountSwagger.js");

const routes = (app) => {
  app.disable("x-powered-by");
  app.route ("/").get((req, res) => {
    res.status(200).send("Shimã Sushi API");
  });
  mountSwagger(app);
  // Anexadas orderRoutes, menuItemRoutes, menuImageRoutes e addressRoutes junto de customerRoutes com limite explícito de JSON (16kb)
  app.use(express.json({ limit: "16kb" }), customerRoutes, orderRoutes, menuItemRoutes, menuImageRoutes, addressRoutes);
};

module.exports = routes;