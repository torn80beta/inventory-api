import express, { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../db/database.js';
import { parseInput } from '../errors.js';
import { currentWorker } from './authenticate.js';
import { logIn } from './log-in.js';
import { signToken } from './token.js';

const credentialsSchema = z.object({
  username: z.string(),
  password: z.string(),
});

export function publicAuthRouter(db: Database, jwtSecret: string): Router {
  const router = Router();

  router.post('/auth/login', express.json(), async (req, res) => {
    const { username, password } = parseInput(credentialsSchema, req.body);
    const { session, worker } = await logIn(db, username, password);
    res.json({
      token: await signToken(session, jwtSecret),
      expiresAt: session.expiresAt,
      worker,
    });
  });

  return router;
}

export const authRouter = Router();

authRouter.get('/auth/me', (_req, res) => {
  res.json(currentWorker(res));
});
