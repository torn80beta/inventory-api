import { and, desc, eq, lt } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { movements, workers } from '../db/schema.js';
import { fromThousandths } from './quantity.js';
import type { Reason } from './reason.js';
import { stockAfter } from './stock.js';

/** A Movement as shown in responses. */
export type Movement = Receipt | Issue;

interface MovementBase {
  id: number;
  productId: number;
  quantity: number;
  recordedAt: Date;
  recordedBy: { id: number; displayName: string };
  /** The Stock of the Product right after this Movement. */
  stockAfter: number;
  comment: string | null;
  /** The ID of the Reversal that cancels this Movement. */
  reversedBy: number | null;
}

interface Receipt extends MovementBase {
  kind: 'receipt';
  deliveryNote: string | null;
}

interface Issue extends MovementBase {
  kind: 'issue';
  reason: Reason;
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
      reason: movements.reason,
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
    .map(({ kind, deliveryNote, reason, ...row }) => {
      const common = {
        ...row,
        quantity: fromThousandths(row.quantity),
        // Reversals cannot be recorded yet.
        reversedBy: null,
      };
      return kind === 'receipt'
        ? { ...common, kind, deliveryNote }
        : // Every Issue is recorded with a Reason.
          { ...common, kind, reason: reason! };
    });
}
