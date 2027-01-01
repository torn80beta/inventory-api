import { sql } from 'drizzle-orm';
import {
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { UNITS } from '../products/unit.js';
import { ROLES } from '../workers/role.js';

export const workers = sqliteTable(
  'worker',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    username: text().notNull(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    active: integer({ mode: 'boolean' }).notNull().default(true),
  },
  (table) => [
    uniqueIndex('worker_username_unique').on(sql`lower(${table.username})`),
  ],
);

export const workerRoles = sqliteTable(
  'worker_role',
  {
    workerId: integer('worker_id')
      .notNull()
      .references(() => workers.id),
    role: text({ enum: ROLES }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.workerId, table.role] })],
);

export const sessions = sqliteTable('session', {
  id: text().primaryKey(),
  workerId: integer('worker_id')
    .notNull()
    .references(() => workers.id),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
});

export const products = sqliteTable(
  'product',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
    sku: text().notNull(),
    unit: text({ enum: UNITS }).notNull(),
    active: integer({ mode: 'boolean' }).notNull().default(true),
  },
  (table) => [uniqueIndex('product_sku_unique').on(sql`lower(${table.sku})`)],
);
