import { z } from 'zod';
import { UNITS } from './unit.js';

/** What a Storekeeper enters about a Product when creating or changing it. */
export const productDetailsSchema = z.object({
  name: z.string().trim().min(1, 'must not be empty'),
  sku: z
    .string()
    .regex(
      /^[A-Za-z0-9._/-]{1,64}$/,
      'must be 1 to 64 Latin letters, digits, dots, hyphens, underscores or slashes',
    ),
  unit: z.enum(UNITS),
});

export type ProductDetails = z.output<typeof productDetailsSchema>;
