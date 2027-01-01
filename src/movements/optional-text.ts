import { z } from 'zod';

/** Text that is trimmed; if nothing is left, it counts as absent. */
export function optionalText(maxLength: number) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .nullish()
    .transform((text) => text || null);
}
