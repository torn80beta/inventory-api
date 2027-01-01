import { z } from 'zod';
import type { Database } from '../db/database.js';
import { movements } from '../db/schema.js';
import { findProduct, productNotFound } from '../products/product.js';
import { latestMovements, type Movement } from './movement.js';
import { checkQuantity, quantitySchema, toThousandths } from './quantity.js';

export const newReceiptSchema = z.object({
  quantity: quantitySchema,
  deliveryNote: optionalText(64),
  comment: optionalText(500),
});

export type NewReceipt = z.output<typeof newReceiptSchema>;

export function recordReceipt(
  db: Database,
  productId: number,
  workerId: number,
  { quantity, deliveryNote, comment }: NewReceipt,
): Movement {
  return db.transaction(
    (tx) => {
      const product = findProduct(tx, productId);
      if (!product) throw productNotFound();
      checkQuantity(quantity, product.unit);
      tx.insert(movements)
        .values({
          productId,
          kind: 'receipt',
          quantity: toThousandths(quantity),
          recordedAt: new Date(),
          recordedBy: workerId,
          deliveryNote,
          comment,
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

/** Text that is trimmed; if nothing is left, it counts as absent. */
function optionalText(maxLength: number) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .nullish()
    .transform((text) => text || null);
}
