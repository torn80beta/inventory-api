import express, { Router } from 'express';
import { currentWorker } from '../auth/authenticate.js';
import { requireRole } from '../auth/require-role.js';
import type { Database } from '../db/database.js';
import { parseInput } from '../errors.js';
import { parseProductId } from '../products/product.js';
import { getHistory, historyQuerySchema } from './history.js';
import { newReceiptSchema, recordReceipt } from './record-receipt.js';

export function movementsRouter(db: Database): Router {
  const router = Router();

  router.post(
    '/products/:id/receipts',
    requireRole('storekeeper'),
    express.json(),
    (req, res) => {
      const newReceipt = parseInput(newReceiptSchema, req.body);
      const productId = parseProductId(req.params.id);
      const { id: workerId } = currentWorker(res);
      res.status(201).json(recordReceipt(db, productId, workerId, newReceipt));
    },
  );

  router.get('/products/:id/movements', (req, res) => {
    const query = parseInput(historyQuerySchema, req.query);
    res.json(getHistory(db, parseProductId(req.params.id), query));
  });

  return router;
}
