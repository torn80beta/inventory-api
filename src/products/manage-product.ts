import { eq } from 'drizzle-orm';
import type { Database, Transaction } from '../db/database.js';
import { movements, products } from '../db/schema.js';
import { ApiError } from '../errors.js';
import {
  checkSkuIsFree,
  findProduct,
  productNotFound,
  type Product,
} from './product.js';
import type { ProductDetails } from './product-details.js';

export function changeProductDetails(
  db: Database,
  id: number,
  details: ProductDetails,
): Product {
  return changeProduct(db, id, (tx, product) => {
    // Recorded quantities would otherwise lose their meaning.
    if (details.unit !== product.unit && hasMovements(tx, id)) {
      throw new ApiError(
        409,
        'unit_locked',
        'The Unit cannot change because the Product has Movements',
      );
    }
    checkSkuIsFree(tx, details.sku, id);
    tx.update(products).set(details).where(eq(products.id, id)).run();
  });
}

/** Prevents new Movements of the Product. */
export function deactivateProduct(db: Database, id: number): Product {
  return changeProduct(db, id, (tx, product) => {
    if (product.stock > 0) {
      throw new ApiError(
        409,
        'product_has_stock',
        `The Product still has a Stock of ${product.stock} ${product.unit}`,
      );
    }
    tx.update(products).set({ active: false }).where(eq(products.id, id)).run();
  });
}

/** Lets Movements of the Product be recorded again. */
export function activateProduct(db: Database, id: number): Product {
  return changeProduct(db, id, (tx) => {
    tx.update(products).set({ active: true }).where(eq(products.id, id)).run();
  });
}

/**
 * Applies the change and returns the Product as it is after it. The change gets
 * the Product as it was before, and throwing from it leaves everything as is.
 */
function changeProduct(
  db: Database,
  id: number,
  change: (tx: Transaction, product: Product) => void,
): Product {
  return db.transaction(
    (tx) => {
      const product = findProduct(tx, id);
      if (!product) throw productNotFound();
      change(tx, product);
      // It was found above and Products are never deleted.
      return findProduct(tx, id)!;
    },
    // Takes the write lock first, so that no other process can change the
    // Product, take its SKU or record a Movement between the reads and the
    // write.
    { behavior: 'immediate' },
  );
}

function hasMovements(tx: Transaction, id: number): boolean {
  const movement = tx
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.productId, id))
    .limit(1)
    .get();
  return movement !== undefined;
}
