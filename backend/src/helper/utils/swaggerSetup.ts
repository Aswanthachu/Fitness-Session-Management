import type { Express } from "express";
import swaggerUi from "swagger-ui-express";
import { openApiDocument } from "./openApiDocument.ts";

export function setupSwagger(app: Express) {
  app.get("/api-docs.json", (_req, res) => {
    res.json(openApiDocument);
  });
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));
}
