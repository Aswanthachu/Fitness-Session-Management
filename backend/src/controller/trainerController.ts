import type { RequestHandler } from "express";
import { validate } from "../helper/validation/validate.ts";
import type { createTrainerRepository } from "../repo/trainerRepo.ts";
import { trainerId, trainerInput } from "../request/trainerRequest.ts";

type Repository = ReturnType<typeof createTrainerRepository>;
export function createTrainerController(trainers: Repository) {
  const list: RequestHandler = async (_req, res) => {
    res.json({ data: await trainers.list() });
  };
  const create: RequestHandler = async (req, res) => {
    const { name } = validate(trainerInput, req.body);
    const data = await trainers.save(name);
    res.status(201).json({ data });
  };
  const update: RequestHandler = async (req, res) => {
    const id = validate(trainerId, req.params.id);
    const { name } = validate(trainerInput, req.body);
    res.json({ data: await trainers.save(name, id) });
  };
  const remove: RequestHandler = async (req, res) => {
    await trainers.remove(validate(trainerId, req.params.id));
    res.status(204).end();
  };
  return { list, create, update, remove };
}
