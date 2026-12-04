import prisma from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

export function isWriteConflict(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2034";
}

export async function serializableTx<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (e) {
      if (!isWriteConflict(e) || attempt >= maxAttempts) throw e;
      const delay = 50 * 2 ** attempt + Math.random() * 50;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}