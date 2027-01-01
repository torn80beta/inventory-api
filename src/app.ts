import express, { type Express } from 'express';
import { authenticate } from './auth/authenticate.js';
import { authRouter, publicAuthRouter } from './auth/router.js';
import type { Database } from './db/database.js';
import { handleError, handleUnknownPath } from './errors.js';
import { healthRouter } from './health/router.js';
import { movementsRouter } from './movements/router.js';
import { productsRouter } from './products/router.js';
import { workersRouter } from './workers/router.js';

export interface AppOptions {
  db: Database;
  jwtSecret: string;
}

export function createApp({ db, jwtSecret }: AppOptions): Express {
  const app = express();

  // Public routes. Everything mounted after `authenticate` needs a token.
  app.use(healthRouter);
  app.use(publicAuthRouter(db, jwtSecret));

  app.use(authenticate(db, jwtSecret));
  app.use(authRouter(db));
  app.use(workersRouter(db));
  app.use(productsRouter(db));
  app.use(movementsRouter(db));

  app.use(handleUnknownPath);
  app.use(handleError);
  return app;
}
