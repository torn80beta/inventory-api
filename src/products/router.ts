import express, { Router } from 'express';
import { requireRole } from '../auth/require-role.js';
import type { Database } from '../db/database.js';
import { parseInput } from '../errors.js';
import { parsePathId } from '../path-id.js';
import { createProduct, newProductSchema } from './create-product.js';
import { findProduct, listProducts, productNotFound } from './product.js';

export function productsRouter(db: Database): Router {
  const router = Router();

  router.post(
    '/products',
    requireRole('storekeeper'),
    express.json(),
    (req, res) => {
      const newProduct = parseInput(newProductSchema, req.body);
      res.status(201).json(createProduct(db, newProduct));
    },
  );

  router.get('/products', (_req, res) => {
    res.json(listProducts(db));
  });

  router.get('/products/:id', (req, res) => {
    const product = findProduct(db, parseProductId(req.params.id));
    if (!product) throw productNotFound();
    res.json(product);
  });

  return router;
}

function parseProductId(id: string | string[]): number {
  return parsePathId(id, productNotFound);
}
