import { z } from 'zod';
import type { Database } from '../db/database.js';
import type { Movement } from './movement.js';
import { optionalText } from './optional-text.js';
import { quantitySchema } from './quantity.js';
import { REASONS } from './reason.js';
import { recordReceiptOrIssue } from './record-movement.js';

export const newIssueSchema = z
  .object({
    quantity: quantitySchema,
    reason: z.enum(REASONS),
    comment: optionalText(500),
  })
  .refine(({ reason, comment }) => reason === 'other' || comment === null, {
    path: ['comment'],
    message: 'is only allowed with the Reason other',
  });

export type NewIssue = z.output<typeof newIssueSchema>;

export function recordIssue(
  db: Database,
  productId: number,
  workerId: number,
  newIssue: NewIssue,
): Movement {
  return recordReceiptOrIssue(db, productId, workerId, {
    kind: 'issue',
    ...newIssue,
  });
}
