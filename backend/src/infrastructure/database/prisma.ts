import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.ts";

export function createPrisma(connectionString: string, maxConnections = 10) {
  if (!Number.isInteger(maxConnections) || maxConnections < 1) {
    throw new Error("Set DB_POOL_MAX to a positive integer.");
  }
  const url = new URL(connectionString);
  const schema = url.searchParams.get("schema") ?? "public";
  url.searchParams.delete("schema");
  const adapter = new PrismaPg(
    {
      connectionString: url.href,
      max: maxConnections,
      connectionTimeoutMillis: 3000,
      statement_timeout: 5000,
    },
    { schema },
  );
  return new PrismaClient({ adapter });
}
