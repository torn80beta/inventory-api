import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import BetterSqlite3 from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

// `src/db` and `dist/db` are equally deep, so this also works when compiled.
const migrationsFolder = fileURLToPath(
  new URL('../../drizzle', import.meta.url),
);

export type Database = ReturnType<typeof openDatabase>;

/** What the callback of `Database.transaction` gets. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Opens the database, creating the file if needed, and applies migrations. */
export function openDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const client = new BetterSqlite3(path);
  try {
    client.pragma('journal_mode = WAL');
    client.pragma('foreign_keys = ON');
    const db = drizzle({ client });
    applyMigrations(db);
    return db;
  } catch (error) {
    client.close();
    throw error;
  }
}

function applyMigrations(db: Parameters<typeof migrate>[0]): void {
  try {
    migrate(db, { migrationsFolder });
  } catch (error) {
    // Drizzle's own message only quotes the failed SQL; its cause says why.
    const reason = error instanceof Error && error.cause ? error.cause : error;
    throw new Error(`Could not migrate the database: ${String(reason)}`, {
      cause: error,
    });
  }
}
