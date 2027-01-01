import { and, desc, eq, lt } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { movements, workers } from '../db/schema.js';
import type { MovementKind } from './kind.js';
import { fromThousandths } from './quantity.js';
import { stockAfter } from './stock.js';

/** A Movement as shown in responses. */
export interface Movement {
  id: number;
  productId: number;
  kind: MovementKind;
  quantity: number;
  recordedAt: Date;
  recordedBy: { id: number; displayName: string };
  /** The Stock of the Product right after this Movement. */
  stockAfter: number;
  deliveryNote: string | null;
  comment: string | null;
  /** The ID of the Reversal that cancels this Movement. */
  reversedBy: number | null;
}

/**
 * Returns up to `limit` latest Movements of the Product, newest first. With
 * `before`, only those recorded earlier than the Movement with that ID.
 */
export function latestMovements(
  db: Pick<Database, 'select'>,
  productId: number,
  limit: number,
  before?: number,
): Movement[] {
  return db
    .select({
      id: movements.id,
      productId: movements.productId,
      kind: movements.kind,
      quantity: movements.quantity,
      recordedAt: movements.recordedAt,
      recordedBy: { id: workers.id, displayName: workers.displayName },
      // Leaving out later Movements does not affect the sums of earlier ones,
      // and the limit applies only after the sums are calculated.
      stockAfter,
      deliveryNote: movements.deliveryNote,
      comment: movements.comment,
    })
    .from(movements)
    .innerJoin(workers, eq(workers.id, movements.recordedBy))
    .where(
      and(
        eq(movements.productId, productId),
        before === undefined ? undefined : lt(movements.id, before),
      ),
    )
    .orderBy(desc(movements.id))
    .limit(limit)
    .all()
    .map((movement) => ({
      ...movement,
      quantity: fromThousandths(movement.quantity),
      // Reversals cannot be recorded yet.
      reversedBy: null,
    }));
}
