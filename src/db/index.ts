import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type AppDatabase = NodePgDatabase<typeof schema>;

declare global {
  var __returnDeskPool: Pool | undefined;
  var __returnDeskDb: AppDatabase | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL environment variable is missing. Configure it in .env or deployment environment.'
    );
  }

  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');
  const forceDisableSsl = process.env.DATABASE_SSL === 'false';

  return new Pool({
    connectionString,
    max: process.env.NODE_ENV === 'production' ? 10 : 5,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ssl:
      forceDisableSsl || (isLocal && process.env.DATABASE_SSL !== 'true')
        ? false
        : { rejectUnauthorized: false },
  });
}

export function getPool(): Pool {
  if (!globalThis.__returnDeskPool) {
    globalThis.__returnDeskPool = createPool();
  }
  return globalThis.__returnDeskPool;
}

export function getDb(): AppDatabase {
  if (!globalThis.__returnDeskDb) {
    globalThis.__returnDeskDb = drizzle(getPool(), { schema });
  }
  return globalThis.__returnDeskDb;
}
