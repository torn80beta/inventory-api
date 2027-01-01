import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';
import { MOVEMENT_KINDS } from '../movements/kind.js';
import { REASONS } from '../movements/reason.js';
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

/** Rows are only ever added, never changed or deleted; see ADR-0003. */
export const movements = sqliteTable(
  'movement',
  {
    // Also the order of recording.
    id: integer().primaryKey({ autoIncrement: true }),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    kind: text({ enum: MOVEMENT_KINDS }).notNull(),
    /** In whole thousandths of the Product's Unit, so that sums are exact. */
    quantity: integer().notNull(),
    recordedAt: integer('recorded_at', { mode: 'timestamp_ms' }).notNull(),
    recordedBy: integer('recorded_by')
      .notNull()
      .references(() => workers.id),
    /** Only Receipts can have one. */
    deliveryNote: text('delivery_note'),
    /** Every Issue has one, and no other Movement does. */
    reason: text({ enum: REASONS }),
    /** Only Receipts and Issues can have one. */
    comment: text(),
    /** The Receipt or Issue that a Reversal cancels. Only Reversals have one. */
    reverses: integer().references((): AnySQLiteColumn => movements.id),
  },
  (table) => [
    index('movement_product_id').on(table.productId, table.id),
    // At most one Reversal for each Movement; other Movements have `null`, which
    // is never a duplicate.
    uniqueIndex('movement_reverses_unique').on(table.reverses),
  ],
);
