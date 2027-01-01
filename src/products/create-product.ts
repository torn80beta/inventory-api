import { z } from 'zod';
import type { Database } from '../db/database.js';
import { products } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { findProduct, hasSku, type Product } from './product.js';
import { UNITS } from './unit.js';

export const newProductSchema = z.object({
  name: z.string().trim().min(1, 'must not be empty'),
  sku: z
    .string()
    .regex(
      /^[A-Za-z0-9._/-]{1,64}$/,
      'must be 1 to 64 Latin letters, digits, dots, hyphens, underscores or slashes',
    ),
  unit: z.enum(UNITS),
});

export type NewProduct = z.output<typeof newProductSchema>;

export function createProduct(db: Database, newProduct: NewProduct): Product {
  return db.transaction(
    (tx) => {
      const taken = tx
        .select({ id: products.id })
        .from(products)
        .where(hasSku(newProduct.sku))
        .get();
      if (taken) throw new ApiError(409, 'sku_taken', 'The SKU is taken');
      const { id } = tx
        .insert(products)
        .values(newProduct)
        .returning({ id: products.id })
        .get();
      // It was inserted above, so it is always found.
      return findProduct(tx, id)!;
    },
    // Takes the write lock first, so that no other process can take the SKU
    // between the check and the insert.
    { behavior: 'immediate' },
  );
}
