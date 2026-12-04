import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type AppDatabase = NodePgDatabase<typeof schema>;

declare global {
  var __returnDeskPool: Pool | undefined;
  var __returnDeskDb: AppDatabase | undefined;
}

function createPool(): Pool {
  const rawConnectionString = process.env.DATABASE_URL;
  if (!rawConnectionString) {
    throw new Error(
      'DATABASE_URL environment variable is missing. Configure it in .env or deployment environment.'
    );
  }

  // Strip wrapping quotes often introduced when pasting .env values into hosting dashboards.
  const connectionString = rawConnectionString.trim().replace(/^["']|["']$/g, '');

  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');
  const forceDisableSsl = process.env.DATABASE_SSL === 'false';

  const isProd = process.env.NODE_ENV === 'production';

  const pool = new Pool({
    connectionString,
    // Keep serverless connection footprint minimal for Supabase Session Pooler
    max: isProd ? 2 : 3,
    idleTimeoutMillis: isProd ? 10_000 : 25_000,
    connectionTimeoutMillis: 20_000,
    allowExitOnIdle: isProd,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ssl:
      forceDisableSsl || (isLocal && process.env.DATABASE_SSL !== 'true')
        ? false
        : { rejectUnauthorized: false },
  });

  // Attaching an error listener prevents unhandled idle-client disconnects from crashing Node.
  pool.on('error', (err) => {
    console.error('[PostgreSQL Pool Error]', err.message);
  });

  return pool;
}

/**
 * Returns a global singleton connection pool so Next.js hot reloads and warm serverless
 * isolates reuse existing TCP/TLS connections instead of exhausting database pooler slots.
 */
export function getPool(): Pool {
  if (!globalThis.__returnDeskPool) {
    globalThis.__returnDeskPool = createPool();
  }
  return globalThis.__returnDeskPool;
}

/**
 * Returns the cached Drizzle client backed by the shared connection pool.
 */
export function getDb(): AppDatabase {
  if (!globalThis.__returnDeskDb) {
    globalThis.__returnDeskDb = drizzle(getPool(), { schema });
  }
  return globalThis.__returnDeskDb;
}
