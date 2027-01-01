import type { Database } from '../db/database.js';
import { movements } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { findProduct, productNotFound } from '../products/product.js';
import { latestMovements, type Movement } from './movement.js';
import { checkQuantity, toThousandths } from './quantity.js';
import type { Reason } from './reason.js';

export type NewMovement = { quantity: number; comment: string | null } & (
  | { kind: 'receipt'; deliveryNote: string | null }
  | { kind: 'issue'; reason: Reason }
);

/** Records a Movement of the Product if its rules allow it. */
export function recordMovement(
  db: Database,
  productId: number,
  workerId: number,
  { quantity, ...details }: NewMovement,
): Movement {
  return db.transaction(
    (tx) => {
      const product = findProduct(tx, productId);
      if (!product) throw productNotFound();
      checkQuantity(quantity, product.unit);
      if (!product.active) {
        throw new ApiError(
          409,
          'product_deactivated',
          'The Product is deactivated',
        );
      }
      if (details.kind === 'issue' && quantity > product.stock) {
        throw new ApiError(
          409,
          'insufficient_stock',
          `The Stock is only ${product.stock} ${product.unit}`,
        );
      }
      tx.insert(movements)
        .values({
          ...details,
          productId,
          quantity: toThousandths(quantity),
          recordedAt: new Date(),
          recordedBy: workerId,
        })
        .run();
      // It was inserted above, so it is the latest one.
      return latestMovements(tx, productId, 1)[0];
    },
    // Takes the write lock first, so that no other process can change the
    // Product or record another Movement between the reads and the insert.
    { behavior: 'immediate' },
  );
}
