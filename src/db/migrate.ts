import 'dotenv/config';
import path from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { getDb, getPool } from './index';

async function main() {
  const db = getDb();
  const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
  console.log(`Applying PostgreSQL migrations from ${migrationsFolder}...`);
  await migrate(db, { migrationsFolder });
  console.log('Migrations applied successfully.');
}

main()
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPool().end();
  });
