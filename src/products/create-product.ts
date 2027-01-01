import type { Database } from '../db/database.js';
import { products } from '../db/schema.js';
import { checkSkuIsFree, findProduct, type Product } from './product.js';
import type { ProductDetails } from './product-details.js';

export function createProduct(db: Database, details: ProductDetails): Product {
  return db.transaction(
    (tx) => {
      checkSkuIsFree(tx, details.sku);
      const { id } = tx
        .insert(products)
        .values(details)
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
