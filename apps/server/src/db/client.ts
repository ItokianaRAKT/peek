import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const migrationsFolder = join(import.meta.dirname, "../../drizzle");

/** Opens (or creates) the database and applies pending migrations. Accepts ":memory:". */
export function createDb(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const client = new Database(path);
  client.pragma("journal_mode = WAL");
  // Migrations that rebuild a table need this off, and it cannot change inside their transaction.
  client.pragma("foreign_keys = OFF");
  const db = drizzle({ client });
  migrate(db, { migrationsFolder });
  client.pragma("foreign_keys = ON");
  return db;
}

export type Db = ReturnType<typeof createDb>;
