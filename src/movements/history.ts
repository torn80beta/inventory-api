import { z } from 'zod';
import type { Database } from '../db/database.js';
import { findProduct, productNotFound } from '../products/product.js';
import { latestMovements, type Movement } from './movement.js';

// `Number` alone would also accept other notations, such as `0x1`.
const wholeNumberSchema = z
  .string()
  .regex(/^[0-9]+$/, 'must be a whole number')
  .transform(Number);

export const historyQuerySchema = z.object({
  limit: wholeNumberSchema.pipe(z.number().min(1).max(200)).default(50),
  before: wholeNumberSchema.optional(),
});

export type HistoryQuery = z.output<typeof historyQuerySchema>;

/** One page of a Product's history, from newest to oldest. */
export interface HistoryPage {
  movements: Movement[];
  /** The value of `before` for the next page, or `null` on the last one. */
  nextBefore: number | null;
}

export function getHistory(
  db: Database,
  productId: number,
  { limit, before }: HistoryQuery,
): HistoryPage {
  if (!findProduct(db, productId)) throw productNotFound();
  // One more than the page holds shows whether another page follows.
  const found = latestMovements(db, productId, limit + 1, before);
  const movements = found.slice(0, limit);
  return {
    movements,
    nextBefore: found.length > limit ? movements.at(-1)!.id : null,
  };
}
