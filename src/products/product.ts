import { eq, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { products } from '../db/schema.js';
import { ApiError } from '../errors.js';
import type { Unit } from './unit.js';

/** A Product as shown in responses. */
export interface Product {
  id: number;
  name: string;
  sku: string;
  unit: Unit;
  active: boolean;
  stock: number;
}

export function findProduct(
  db: Pick<Database, 'select'>,
  id: number,
): Product | undefined {
  return selectProducts(db, eq(products.id, id)).at(0);
}

export function productNotFound(): ApiError {
  return new ApiError(404, 'product_not_found', 'The Product is not found');
}

/** Lists all Products in order of creation. */
export function listProducts(db: Database): Product[] {
  return selectProducts(db);
}

function selectProducts(
  db: Pick<Database, 'select'>,
  condition?: SQL,
): Product[] {
  return (
    db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        unit: products.unit,
        active: products.active,
      })
      .from(products)
      .where(condition)
      .orderBy(products.id)
      .all()
      // Stock is the result of Movements, which cannot be recorded yet.
      .map((product) => ({ ...product, stock: 0 }))
  );
}

/** Matches an SKU regardless of letter case, using its unique index. */
export function hasSku(sku: string): SQL {
  return sql`lower(${products.sku}) = lower(${sku})`;
}
