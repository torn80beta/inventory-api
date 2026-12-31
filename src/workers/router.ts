import express, { Router } from 'express';
import { requireRole } from '../auth/require-role.js';
import type { Database } from '../db/database.js';
import { parseInput } from '../errors.js';
import { newWorkerSchema, registerWorker } from './register-worker.js';
import { listWorkers } from './worker.js';

export function workersRouter(db: Database): Router {
  const router = Router();

  router.post(
    '/workers',
    requireRole('administrator'),
    express.json(),
    async (req, res) => {
      const newWorker = parseInput(newWorkerSchema, req.body);
      res.status(201).json(await registerWorker(db, newWorker));
    },
  );

  router.get('/workers', requireRole('administrator'), (_req, res) => {
    res.json(listWorkers(db));
  });

  return router;
}
