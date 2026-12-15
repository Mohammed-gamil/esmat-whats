import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function isPrismaUpToDate(client: PrismaClient | undefined): boolean {
  if (!client) return false;
  try {
    return "whatsAppOutreach" in client && "telemetryState" in client;
  } catch {
    return false;
  }
}

export function getPrisma(): PrismaClient {
  if (!globalForPrisma.prisma || !isPrismaUpToDate(globalForPrisma.prisma)) {
    const dbUrl = process.env.DATABASE_URL;
    globalForPrisma.prisma = new PrismaClient(
      dbUrl ? { datasources: { db: { url: dbUrl } } } : undefined
    );
  }
  return globalForPrisma.prisma;
}

export const prisma = getPrisma();
