import express, { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../db/database.js';
import { parseInput } from '../errors.js';
import { currentSessionId, currentWorker } from './authenticate.js';
import { changePassword } from './change-password.js';
import { FailedLogins } from './failed-logins.js';
import { logIn } from './log-in.js';
import { passwordSchema } from './password.js';
import { endSession } from './session.js';
import { signToken } from './token.js';

const credentialsSchema = z.object({
  username: z.string(),
  password: z.string(),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string(),
  newPassword: passwordSchema,
});

export function publicAuthRouter(db: Database, jwtSecret: string): Router {
  const router = Router();
  const failedLogins = new FailedLogins();

  router.post('/auth/login', express.json(), async (req, res) => {
    const { username, password } = parseInput(credentialsSchema, req.body);
    const { session, worker } = await logIn(
      db,
      failedLogins,
      username,
      password,
    );
    res.json({
      token: await signToken(session, jwtSecret),
      expiresAt: session.expiresAt,
      worker,
    });
  });

  return router;
}

export function authRouter(db: Database): Router {
  const router = Router();

  router.get('/auth/me', (_req, res) => {
    res.json(currentWorker(res));
  });

  router.post('/auth/logout', (_req, res) => {
    endSession(db, currentSessionId(res));
    res.status(204).end();
  });

  router.put('/auth/password', express.json(), async (req, res) => {
    const change = parseInput(passwordChangeSchema, req.body);
    await changePassword(
      db,
      currentWorker(res).id,
      currentSessionId(res),
      change,
    );
    res.status(204).end();
  });

  return router;
}
