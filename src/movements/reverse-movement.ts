import { eq } from 'drizzle-orm';
import type { Database, Transaction } from '../db/database.js';
import { movements } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { parsePathId } from '../path-id.js';
import { findProduct } from '../products/product.js';
import type { Movement } from './movement.js';
import { fromThousandths } from './quantity.js';
import { addMovement } from './record-movement.js';

/** Records a Reversal that cancels the whole effect of a Receipt or an Issue. */
export function reverseMovement(
  db: Database,
  id: number,
  workerId: number,
): Movement {
  return db.transaction(
    (tx) => {
      const original = tx
        .select()
        .from(movements)
        .where(eq(movements.id, id))
        .get();
      if (!original) throw movementNotFound();
      if (original.kind === 'reversal') {
        throw new ApiError(
          409,
          'reversal_not_reversible',
          'A Reversal cannot be reversed',
        );
      }
      checkNotReversed(tx, id);
      // Every Movement has a Product, and Products are never deleted.
      const product = findProduct(tx, original.productId)!;
      return addMovement(tx, product, workerId, {
        kind: 'reversal',
        quantity: fromThousandths(original.quantity),
        reverses: id,
      });
    },
    // Takes the write lock first, so that no other process can reverse the
    // Movement, change the Product or its Stock between the reads and the insert.
    { behavior: 'immediate' },
  );
}

export function parseMovementId(id: string | string[]): number {
  return parsePathId(id, movementNotFound);
}

function movementNotFound(): ApiError {
  return new ApiError(404, 'movement_not_found', 'The Movement is not found');
}

function checkNotReversed(tx: Transaction, id: number): void {
  const reversal = tx
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.reverses, id))
    .get();
  if (reversal) {
    throw new ApiError(
      409,
      'movement_already_reversed',
      'The Movement is already reversed',
    );
  }
}
