import { and, desc, eq, lt } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { Database } from '../db/database.js';
import { movements, workers } from '../db/schema.js';
import { fromThousandths } from './quantity.js';
import type { Reason } from './reason.js';
import { stockAfter } from './stock.js';

/** A Movement as shown in responses. */
export type Movement = Receipt | Issue | Reversal;

interface MovementBase {
  id: number;
  productId: number;
  quantity: number;
  recordedAt: Date;
  recordedBy: { id: number; displayName: string };
  /** The Stock of the Product right after this Movement. */
  stockAfter: number;
}

interface ReversibleMovement extends MovementBase {
  comment: string | null;
  /** The ID of the Reversal that cancels this Movement. */
  reversedBy: number | null;
}

interface Receipt extends ReversibleMovement {
  kind: 'receipt';
  deliveryNote: string | null;
}

interface Issue extends ReversibleMovement {
  kind: 'issue';
  reason: Reason;
}

interface Reversal extends MovementBase {
  kind: 'reversal';
  /** The ID of the Receipt or Issue that this Movement cancels. */
  reverses: number;
}

const reversals = alias(movements, 'reversal');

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
  return (
    db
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
        reverses: movements.reverses,
        reversedBy: reversals.id,
      })
      .from(movements)
      .innerJoin(workers, eq(workers.id, movements.recordedBy))
      // Adds no rows, because a Movement has at most one Reversal.
      .leftJoin(reversals, eq(reversals.reverses, movements.id))
      .where(
        and(
          eq(movements.productId, productId),
          before === undefined ? undefined : lt(movements.id, before),
        ),
      )
      .orderBy(desc(movements.id))
      .limit(limit)
      .all()
      .map((row) => {
        const { kind, deliveryNote, reason, comment, ...others } = row;
        const { reverses, reversedBy, ...base } = others;
        const common = { ...base, quantity: fromThousandths(base.quantity) };
        switch (kind) {
          case 'receipt':
            return { ...common, kind, deliveryNote, comment, reversedBy };
          case 'issue':
            // Every Issue is recorded with a Reason.
            return { ...common, kind, reason: reason!, comment, reversedBy };
          case 'reversal':
            // Every Reversal is recorded with the Movement it reverses.
            return { ...common, kind, reverses: reverses! };
        }
      })
  );
}
