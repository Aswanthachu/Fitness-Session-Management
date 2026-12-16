import type { Request, Response } from "express";
import type { Session } from "../model/session.ts";
import type { createRepository } from "../repo/sessionRepo.ts";
import {
  sessionId,
  sessionInput,
  statusInput,
} from "../request/sessionRequest.ts";
import { validate } from "../helper/validation/validate.ts";
import { failure } from "../helper/httpErrors.ts";

const missing = (res: Response) =>
  failure(res, 404, "NOT_FOUND", "Session not found.");
const send = (res: Response, row?: Session) =>
  row ? res.json({ data: row }) : missing(res);

export function createSessionController(
  sessions: ReturnType<typeof createRepository>,
) {
  return {
    async list(_req: Request, res: Response) {
      res.json({ data: await sessions.list() });
    },
    async get(req: Request, res: Response) {
      send(res, await sessions.get(validate(sessionId, req.params.id)));
    },
    async create(req: Request, res: Response) {
      const data = await sessions.save(validate(sessionInput, req.body));
      if (!data) throw new Error("The inserted session was not available.");
      res.location(`/api/sessions/${data.id}`).status(201).json({ data });
    },
    async update(req: Request, res: Response) {
      const id = validate(sessionId, req.params.id);
      send(res, await sessions.save(validate(sessionInput, req.body), id));
    },
    async updateStatus(req: Request, res: Response) {
      const id = validate(sessionId, req.params.id);
      const { status } = validate(statusInput, req.body);
      send(res, await sessions.setStatus(id, status));
    },
    async remove(req: Request, res: Response) {
      if (await sessions.remove(validate(sessionId, req.params.id)))
        res.status(204).end();
      else missing(res);
    },
  };
}
