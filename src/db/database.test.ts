import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { openDatabase, type Database } from './database.js';

let directory: string;
let opened: Database[];

function open(path: string): Database {
  const db = openDatabase(path);
  opened.push(db);
  return db;
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'inventory-api-'));
  opened = [];
});

afterEach(() => {
  for (const db of opened) db.$client.close();
  rmSync(directory, { recursive: true });
});

test('creates the database file together with missing parent directories', () => {
  const path = join(directory, 'nested', 'inventory.db');

  open(path);

  expect(existsSync(path)).toBe(true);
});

test('keeps data after the database is closed and reopened', () => {
  const path = join(directory, 'inventory.db');
  const first = open(path);
  first.run(sql`CREATE TABLE note (body TEXT)`);
  first.run(sql`INSERT INTO note VALUES ('kept')`);
  first.$client.close();

  expect(open(path).all(sql`SELECT body FROM note`)).toEqual([
    { body: 'kept' },
  ]);
});

test('enforces foreign keys', () => {
  const db = open(join(directory, 'inventory.db'));
  db.run(sql`CREATE TABLE parent (id INTEGER PRIMARY KEY)`);
  db.run(sql`CREATE TABLE child (parent_id INTEGER REFERENCES parent (id))`);

  expect(() => db.run(sql`INSERT INTO child VALUES (1)`)).toThrow();
});

test('uses write-ahead logging', () => {
  const db = open(join(directory, 'inventory.db'));

  expect(db.get(sql`PRAGMA journal_mode`)).toEqual({ journal_mode: 'wal' });
});

test('applies migrations to a new database and leaves them applied on reopening', () => {
  const path = join(directory, 'inventory.db');
  const countWorkers = (db: Database) =>
    db.get(sql`SELECT count(*) AS count FROM worker`);

  const first = open(path);
  expect(countWorkers(first)).toEqual({ count: 0 });
  first.$client.close();

  expect(countWorkers(open(path))).toEqual({ count: 0 });
});

test('fails to open a database that cannot be migrated', () => {
  const path = join(directory, 'inventory.db');
  const client = new BetterSqlite3(path);
  client.exec('CREATE TABLE worker (unrelated TEXT)');
  client.close();

  expect(() => open(path)).toThrow(/migrat/i);
});
