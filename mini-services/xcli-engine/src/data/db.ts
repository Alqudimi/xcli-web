/** Prisma singleton for the engine — enables WAL for safe concurrent reads. */
import { PrismaClient } from '@prisma/client'

const DATABASE_URL = process.env.DATABASE_URL ?? 'file:/home/z/my-project/db/custom.db'

const globalForPrisma = globalThis as unknown as { xcliPrisma: PrismaClient | undefined }

export const db =
  globalForPrisma.xcliPrisma ??
  new PrismaClient({
    datasources: { db: { url: DATABASE_URL } },
    log: [{ emit: 'stdout', level: 'error' }],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.xcliPrisma = db

/** Enable WAL + busy timeout so the Next.js reader never blocks the writer. */
export async function prepareDatabase(): Promise<void> {
  // PRAGMA statements return a value, so they must go through queryRaw.
  await db.$queryRawUnsafe('PRAGMA journal_mode=WAL;')
  await db.$queryRawUnsafe('PRAGMA busy_timeout=5000;')
}
