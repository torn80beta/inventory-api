import { z } from 'zod';
import type { Database } from '../db/database.js';
import type { Movement } from './movement.js';
import { optionalText } from './optional-text.js';
import { quantitySchema } from './quantity.js';
import { recordMovement } from './record-movement.js';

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
  newReceipt: NewReceipt,
): Movement {
  return recordMovement(db, productId, workerId, {
    kind: 'receipt',
    ...newReceipt,
  });
}
