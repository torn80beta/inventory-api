import { sql } from 'drizzle-orm';
import { movements } from '../db/schema.js';
import { fromThousandths } from './quantity.js';

// The only place that knows how Movements add up to Stock. A Product without
// Movements has an empty row in a left join, which counts as zero.
const sumOfChanges = sql`sum(
  case ${movements.kind}
    when 'receipt' then ${movements.quantity}
    when 'issue' then -${movements.quantity}
    else 0
  end
)`;

/** The Stock that results from all Movements in a group of rows. */
export const stock = sumOfChanges.mapWith(fromThousandths);

/**
 * The Stock right after the Movement of each row. The rows must be Movements of
 * one Product and include all that were recorded before the latest of them.
 */
export const stockAfter =
  sql`${sumOfChanges} over (order by ${movements.id})`.mapWith(fromThousandths);
