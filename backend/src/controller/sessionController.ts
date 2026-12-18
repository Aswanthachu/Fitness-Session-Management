import type {
  Application,
  Request as ExpressRequest,
  RequestHandler,
} from "express";
import {
  Body,
  Controller,
  Delete,
  Get,
  Middlewares,
  Patch,
  Path,
  Post,
  Put,
  Request,
  Response,
  Route,
  SuccessResponse,
  Tags,
} from "@tsoa/runtime";
import type { Session, SessionDetails, SessionStatus, SessionWrite } from "../model/session.ts";
import type { createRepository } from "../repo/sessionRepo.ts";
import { sessionId, sessionInput, statusInput } from "../request/sessionRequest.ts";
import { validate } from "../helper/validation/validate.ts";

const repositories = new WeakMap<
  Application,
  ReturnType<typeof createRepository>
>();
export function bindSessionRepository(
  app: Application,
  repository: ReturnType<typeof createRepository>,
) {
  repositories.set(app, repository);
}
function sessions(req: ExpressRequest) {
  const repository = repositories.get(req.app);
  if (!repository) throw new Error("Session repository is not configured.");
  return repository;
}
const checkId: RequestHandler = (req, _res, next) => {
  validate(sessionId, req.params.id);
  next();
};
const checkSession: RequestHandler = (req, _res, next) => {
  req.body = validate(sessionInput, req.body);
  next();
};
const checkStatus: RequestHandler = (req, _res, next) => {
  req.body = validate(statusInput, req.body);
  next();
};
interface ErrorResponse {
  error: { code: string; message: string };
}

@Route("api/sessions")
@Tags("Sessions")
export class SessionController extends Controller {
  private missing(): ErrorResponse {
    this.setStatus(404);
    return { error: { code: "NOT_FOUND", message: "Session not found." } };
  }

  @Get()
  public async list(
    @Request() req: ExpressRequest,
  ): Promise<{ data: Session[] }> {
    return { data: await sessions(req).list() };
  }

  @Get("{id}")
  @Middlewares(checkId)
  @Response<ErrorResponse>(404, "Session not found")
  public async get(
    @Path() id: string,
    @Request() req: ExpressRequest,
  ): Promise<{ data: SessionDetails } | ErrorResponse> {
    const data = await sessions(req).get(id);
    return data ? { data } : this.missing();
  }

  @Post()
  @SuccessResponse(201, "Created")
  @Middlewares(checkSession)
  @Response<ErrorResponse>(400, "Invalid request")
  public async create(
    @Body() body: SessionWrite,
    @Request() req: ExpressRequest,
  ): Promise<{ data: Session }> {
    const data = await sessions(req).save(body);
    if (!data) throw new Error("The inserted session was not available.");
    this.setStatus(201);
    this.setHeader("Location", `/api/sessions/${data.id}`);
    return { data };
  }

  @Put("{id}")
  @Middlewares([checkId, checkSession])
  @Response<ErrorResponse>(404, "Session not found")
  public async update(
    @Path() id: string,
    @Body() body: SessionWrite,
    @Request() req: ExpressRequest,
  ): Promise<{ data: Session } | ErrorResponse> {
    const data = await sessions(req).save(body, id);
    return data ? { data } : this.missing();
  }

  @Patch("{id}/status")
  @Middlewares([checkId, checkStatus])
  @Response<ErrorResponse>(404, "Session not found")
  public async updateStatus(
    @Path() id: string,
    @Body() body: { status: SessionStatus },
    @Request() req: ExpressRequest,
  ): Promise<{ data: Session } | ErrorResponse> {
    const data = await sessions(req).setStatus(id, body.status);
    return data ? { data } : this.missing();
  }

  @Delete("{id}")
  @SuccessResponse(204, "Deleted")
  @Middlewares(checkId)
  @Response<ErrorResponse>(404, "Session not found")
  public async remove(
    @Path() id: string,
    @Request() req: ExpressRequest,
  ): Promise<void | ErrorResponse> {
    if (!(await sessions(req).remove(id))) return this.missing();
    this.setStatus(204);
  }
}
