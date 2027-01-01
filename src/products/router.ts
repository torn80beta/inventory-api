import express, { Router } from 'express';
import { requireRole } from '../auth/require-role.js';
import type { Database } from '../db/database.js';
import { parseInput } from '../errors.js';
import { createProduct } from './create-product.js';
import {
  activateProduct,
  changeProductDetails,
  deactivateProduct,
} from './manage-product.js';
import {
  findProduct,
  listProducts,
  parseProductId,
  productNotFound,
} from './product.js';
import { productDetailsSchema } from './product-details.js';

export function productsRouter(db: Database): Router {
  const router = Router();

  router.post(
    '/products',
    requireRole('storekeeper'),
    express.json(),
    (req, res) => {
      const details = parseInput(productDetailsSchema, req.body);
      res.status(201).json(createProduct(db, details));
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

  router.put(
    '/products/:id',
    requireRole('storekeeper'),
    express.json(),
    (req, res) => {
      const details = parseInput(productDetailsSchema, req.body);
      res.json(
        changeProductDetails(db, parseProductId(req.params.id), details),
      );
    },
  );

  router.post(
    '/products/:id/deactivate',
    requireRole('storekeeper'),
    (req, res) => {
      res.json(deactivateProduct(db, parseProductId(req.params.id)));
    },
  );

  router.post(
    '/products/:id/activate',
    requireRole('storekeeper'),
    (req, res) => {
      res.json(activateProduct(db, parseProductId(req.params.id)));
    },
  );

  return router;
}
