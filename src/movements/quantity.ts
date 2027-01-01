import { z } from 'zod';
import { ApiError } from '../errors.js';
import { isWholeUnit, type Unit } from '../products/unit.js';

/** What holds for every Unit; `checkQuantity` adds the rule of the Unit. */
export const quantitySchema = z
  .number()
  .positive()
  .max(1_000_000)
  .refine(
    (quantity) => fromThousandths(toThousandths(quantity)) === quantity,
    'must have at most 3 decimal places',
  );

/** Throws an `invalid_input` error for a fraction of an indivisible Unit. */
export function checkQuantity(quantity: number, unit: Unit): void {
  if (isWholeUnit(unit) && !Number.isInteger(quantity)) {
    throw new ApiError(
      400,
      'invalid_input',
      `quantity: must be a whole number for the Unit ${unit}`,
    );
  }
}

/**
 * Converts a quantity to the whole thousandths it is stored in. Fractions such
 * as 0.1 have no exact binary form, but sums of whole numbers are exact.
 */
export function toThousandths(quantity: number): number {
  return Math.round(quantity * 1000);
}

export function fromThousandths(thousandths: number): number {
  return thousandths / 1000;
}
