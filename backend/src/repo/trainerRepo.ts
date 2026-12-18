import { Prisma, type PrismaClient } from "../generated/prisma/client.ts";
import type { Trainer } from "../model/trainer.ts";
import { ApiError } from "../helper/httpErrors.ts";

const future = (now: Date) => ({ startsAt: { gt: now } });
const selection = (now: Date) => ({
  id: true,
  name: true,
  _count: { select: { sessions: { where: future(now) } } },
} satisfies Prisma.TrainerSelect);

function toTrainer(row: Prisma.TrainerGetPayload<{ select: ReturnType<typeof selection> }>): Trainer {
  return { id: row.id, name: row.name, futureSessionCount: row._count.sessions };
}

function isPrismaError(error: unknown, code: string) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

// Serialize trainer removal with session writes that assign the same trainer.
export async function lockTrainer(tx: Prisma.TransactionClient, id: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id.toLowerCase()}, 0))`;
  return tx.trainer.findUnique({ where: { id }, select: { archivedAt: true } });
}

export function createTrainerRepository(db: PrismaClient) {
  return {
    async list() {
      return (await db.trainer.findMany({
        where: { archivedAt: null },
        select: selection(new Date()),
        orderBy: [{ name: "asc" }, { id: "asc" }],
      })).map(toTrainer);
    },
    async save(name: string, id?: string) {
      const select = selection(new Date());
      try {
        if (id) {
          return toTrainer(await db.trainer.update({ where: { id, archivedAt: null }, data: { name }, select }));
        }
        try {
          return toTrainer(await db.trainer.update({ where: { name, archivedAt: { not: null } }, data: { archivedAt: null }, select }));
        } catch (error) {
          if (!isPrismaError(error, "P2025")) throw error;
        }
        return toTrainer(await db.trainer.create({ data: { name }, select }));
      } catch (error) {
        if (isPrismaError(error, "P2002")) throw new ApiError(409, "TRAINER_EXISTS", "A trainer with that name already exists.");
        if (isPrismaError(error, "P2025")) throw new ApiError(404, "NOT_FOUND", "Trainer not found.");
        throw error;
      }
    },
    async remove(id: string) {
      await db.$transaction(async (tx) => {
        const trainer = await lockTrainer(tx, id);
        if (!trainer || trainer.archivedAt) throw new ApiError(404, "NOT_FOUND", "Trainer not found.");
        const now = new Date();
        const upcoming = await tx.session.findFirst({ where: { trainerId: id, ...future(now) }, select: { id: true } });
        if (upcoming) throw new ApiError(409, "TRAINER_IN_USE", "Reassign or delete this trainer's future sessions before removing the trainer.");
        await tx.trainer.update({ where: { id }, data: { archivedAt: now } });
      });
    },
  };
}
