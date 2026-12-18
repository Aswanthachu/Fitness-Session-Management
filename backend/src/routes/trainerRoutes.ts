import { Router, type Express, type RequestHandler } from "express";
import type { createTrainerController } from "../controller/trainerController.ts";

export function registerTrainerRoutes(app: Express, access: RequestHandler, trainers: ReturnType<typeof createTrainerController>) {
  const router = Router();
  router.get("/", trainers.list);
  router.post("/", trainers.create);
  router.put("/:id", trainers.update);
  router.delete("/:id", trainers.remove);
  app.use("/api/trainers", access, router);
}
