import type { Database, Transaction } from '../db/database.js';
import { movements } from '../db/schema.js';
import { ApiError } from '../errors.js';
import {
  findProduct,
  productNotFound,
  type Product,
} from '../products/product.js';
import { latestMovements, type Movement } from './movement.js';
import { checkQuantity, toThousandths } from './quantity.js';
import type { Reason } from './reason.js';

type NewReceiptOrIssue = { quantity: number; comment: string | null } & (
  | { kind: 'receipt'; deliveryNote: string | null }
  | { kind: 'issue'; reason: Reason }
);

interface NewReversal {
  kind: 'reversal';
  quantity: number;
  reverses: number;
}

type NewMovement = NewReceiptOrIssue | NewReversal;

/** Records a Receipt or an Issue of the Product if its rules allow it. */
export function recordReceiptOrIssue(
  db: Database,
  productId: number,
  workerId: number,
  newMovement: NewReceiptOrIssue,
): Movement {
  return db.transaction(
    (tx) => {
      const product = findProduct(tx, productId);
      if (!product) throw productNotFound();
      checkQuantity(newMovement.quantity, product.unit);
      return addMovement(tx, product, workerId, newMovement);
    },
    // Takes the write lock first, so that no other process can change the
    // Product or record another Movement between the reads and the insert.
    { behavior: 'immediate' },
  );
}

/**
 * Adds a Movement of any kind, or throws if the Product is deactivated or its
 * Stock would become negative. The error has to leave the transaction, so that
 * the Movement is rolled back.
 */
export function addMovement(
  tx: Transaction,
  product: Product,
  workerId: number,
  { quantity, ...details }: NewMovement,
): Movement {
  if (!product.active) {
    throw new ApiError(
      409,
      'product_deactivated',
      'The Product is deactivated',
    );
  }
  tx.insert(movements)
    .values({
      ...details,
      productId: product.id,
      quantity: toThousandths(quantity),
      recordedAt: new Date(),
      recordedBy: workerId,
    })
    .run();
  // It was inserted above, so it is the latest one.
  const movement = latestMovements(tx, product.id, 1)[0];
  if (movement.stockAfter < 0) {
    throw new ApiError(
      409,
      'insufficient_stock',
      `The Stock is only ${product.stock} ${product.unit}`,
    );
  }
  return movement;
}
