import { Prisma } from "../generated/prisma/client.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { Session } from "../model/session.ts";
import { sessionStatus, type SessionInput } from "../request/sessionRequest.ts";

const selection = {
  id: true,
  title: true,
  startsAt: true,
  durationMinutes: true,
  status: true,
  client: { select: { name: true } },
  trainer: { select: { name: true } },
} satisfies Prisma.SessionSelect;

type SessionRow = Prisma.SessionGetPayload<{ select: typeof selection }>;
function toSession({ client, trainer, status, ...row }: SessionRow): Session {
  return {
    ...row,
    status: sessionStatus.parse(status),
    clientName: client.name,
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
      { clientName, trainerName, ...input }: SessionInput,
      id?: string,
    ) {
      try {
        return await prisma.$transaction(async (tx) => {
          const client = await tx.client.upsert({
            where: { name: clientName },
            create: { name: clientName },
            update: { name: clientName },
            select: { id: true },
          });
          const trainer = await tx.trainer.upsert({
            where: { name: trainerName },
            create: { name: trainerName },
            update: { name: trainerName },
            select: { id: true },
          });
          const data = { ...input, clientId: client.id, trainerId: trainer.id };
          const row = id
            ? await tx.session.update({
                where: { id },
                data,
                select: selection,
              })
            : await tx.session.create({ data, select: selection });
          return toSession(row);
        });
      } catch (error) {
        if (id && isMissing(error)) return undefined;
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
    async get(id: string) {
      const row = await prisma.session.findUnique({
        where: { id },
        select: selection,
      });
      return row ? toSession(row) : undefined;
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
