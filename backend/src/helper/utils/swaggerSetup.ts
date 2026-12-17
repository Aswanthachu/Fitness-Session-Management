import type { Express } from "express";
import swaggerUi from "swagger-ui-express";
import document from "../../generated/swagger.json" with { type: "json" };

export function setupSwagger(app: Express) {
  app.get("/api-docs.json", (_req, res) => {
    res.json(document);
  });
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(document));
}
