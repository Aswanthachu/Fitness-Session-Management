import { Prisma } from "../generated/prisma/client.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { ApiError } from "../helper/httpErrors.ts";
import type { Session, SessionChange, SessionDetails } from "../model/session.ts";
import { sessionStatus, type SessionInput } from "../request/sessionRequest.ts";
import { lockTrainer } from "./trainerRepo.ts";

const selection = {
  id: true,
  title: true,
  startsAt: true,
  durationMinutes: true,
  status: true,
  client: { select: { name: true } },
  trainer: { select: { id: true, name: true } },
} satisfies Prisma.SessionSelect;

type SessionRow = Prisma.SessionGetPayload<{ select: typeof selection }>;
function toSession({ client, trainer, status, ...row }: SessionRow): Session {
  return {
    ...row,
    status: sessionStatus.parse(status),
    clientName: client.name,
    trainerId: trainer.id,
    trainerName: trainer.name,
  };
}

function isMissing(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  );
}

export function createRepository(prisma: PrismaClient) {
  return {
    async save(
      { clientName, trainerId, ...input }: SessionInput,
      id?: string,
    ) {
      try {
        return await prisma.$transaction(async (tx) => {
          const trainer = await lockTrainer(tx, trainerId);
          if (id) {
            const current = await tx.session.findUnique({ where: { id }, select: { trainerId: true } });
            if (!current) return undefined;
            if (trainer?.archivedAt && current.trainerId !== trainerId.toLowerCase())
              throw new ApiError(400, "INVALID_TRAINER", "Select an active trainer.");
          }
          if (!trainer || (trainer.archivedAt && (!id || Date.parse(input.startsAt) > Date.now())))
            throw new ApiError(400, "INVALID_TRAINER", "Select an active trainer.");
          const client = await tx.client.upsert({
            where: { name: clientName },
            create: { name: clientName },
            update: { name: clientName },
            select: { id: true },
          });
          const data = { ...input, clientId: client.id, trainerId };
          const row = id
            ? await tx.session.update({
                where: { id, ...(trainer.archivedAt ? { trainerId } : {}) },
                data,
                select: selection,
              })
            : await tx.session.create({ data, select: selection });
          return toSession(row);
        });
      } catch (error) {
        if (id && isMissing(error)) return undefined;
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003")
          throw new ApiError(400, "INVALID_TRAINER", "Select an existing trainer.");
        throw error;
      }
    },
    async list() {
      return (
        await prisma.session.findMany({
          select: selection,
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        })
      ).map(toSession);
    },
    async get(id: string): Promise<SessionDetails | undefined> {
      const row = await prisma.session.findUnique({
        where: { id },
        select: {
          ...selection,
          createdAt: true,
          events: { orderBy: [{ recordedAt: "desc" }, { id: "desc" }] },
        },
      });
      if (!row) return undefined;
      const { createdAt, events, ...current } = row;
      return {
        ...toSession(current),
        createdAt,
        history: events.map(({ id, kind, recordedAt, changes }) => ({
          id, kind, recordedAt, changes: changes as unknown as SessionChange[],
        })),
      };
    },
    async setStatus(id: string, status: SessionInput["status"]) {
      try {
        return toSession(
          await prisma.session.update({
            where: { id },
            data: { status },
            select: selection,
          }),
        );
      } catch (error) {
        if (isMissing(error)) return undefined;
        throw error;
      }
    },
    async remove(id: string) {
      return (await prisma.session.deleteMany({ where: { id } })).count > 0;
    },
  };
}
