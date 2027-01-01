import { and, eq, ne, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { movements, products } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { stock } from '../movements/stock.js';
import { parsePathId } from '../path-id.js';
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

export function parseProductId(id: string | string[]): number {
  return parsePathId(id, productNotFound);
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
        stock,
      })
      .from(products)
      // Also keeps Products without Movements.
      .leftJoin(movements, eq(movements.productId, products.id))
      .where(condition)
      .groupBy(products.id)
      .orderBy(products.id)
      .all()
  );
}

/**
 * Throws a `sku_taken` error if a Product has the SKU in any letter case. The
 * Product that is being changed does not count.
 */
export function checkSkuIsFree(
  db: Pick<Database, 'select'>,
  sku: string,
  exceptId?: number,
): void {
  const taken = db
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        // Written like this to use the unique index.
        sql`lower(${products.sku}) = lower(${sku})`,
        exceptId === undefined ? undefined : ne(products.id, exceptId),
      ),
    )
    .get();
  if (taken) throw new ApiError(409, 'sku_taken', 'The SKU is taken');
}
