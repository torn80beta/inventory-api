import express, { Router } from 'express';
import { z } from 'zod';
import { passwordSchema } from '../auth/password.js';
import { requireRole } from '../auth/require-role.js';
import type { Database } from '../db/database.js';
import { parseInput } from '../errors.js';
import {
  activateWorker,
  deactivateWorker,
  replaceRoles,
  resetPassword,
} from './manage-access.js';
import { newWorkerSchema, registerWorker } from './register-worker.js';
import { rolesSchema } from './role.js';
import { findWorker, listWorkers, workerNotFound } from './worker.js';

const rolesReplacementSchema = z.object({ roles: rolesSchema });
const passwordResetSchema = z.object({ password: passwordSchema });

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

  router.get('/workers/:id', requireRole('administrator'), (req, res) => {
    const worker = findWorker(db, parseWorkerId(req.params.id));
    if (!worker) throw workerNotFound();
    res.json(worker);
  });

  router.put(
    '/workers/:id/roles',
    requireRole('administrator'),
    express.json(),
    (req, res) => {
      const { roles } = parseInput(rolesReplacementSchema, req.body);
      res.json(replaceRoles(db, parseWorkerId(req.params.id), roles));
    },
  );

  router.put(
    '/workers/:id/password',
    requireRole('administrator'),
    express.json(),
    async (req, res) => {
      const { password } = parseInput(passwordResetSchema, req.body);
      await resetPassword(db, parseWorkerId(req.params.id), password);
      res.status(204).end();
    },
  );

  router.post(
    '/workers/:id/deactivate',
    requireRole('administrator'),
    (req, res) => {
      res.json(deactivateWorker(db, parseWorkerId(req.params.id)));
    },
  );

  router.post(
    '/workers/:id/activate',
    requireRole('administrator'),
    (req, res) => {
      res.json(activateWorker(db, parseWorkerId(req.params.id)));
    },
  );

  return router;
}

/** Anything that is not a whole number cannot be the ID of a Worker. */
function parseWorkerId(id: string | string[]): number {
  // `Number` alone would also accept other notations, such as `0x1`. Express
  // types parameters as possible lists, but only wildcards produce those.
  if (typeof id !== 'string' || !/^[0-9]+$/.test(id)) throw workerNotFound();
  return Number(id);
}
