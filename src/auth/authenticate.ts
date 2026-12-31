import type { RequestHandler, Response } from 'express';
import type { Database } from '../db/database.js';
import { ApiError } from '../errors.js';
import type { Worker } from '../workers/worker.js';
import { findSessionWorker } from './session.js';
import { verifyToken } from './token.js';

/** Rejects requests that do not come from an active Worker's session. */
export function authenticate(db: Database, jwtSecret: string): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer +(\S+)$/i.exec(req.get('Authorization') ?? '')?.[1];
    const sessionId = token && (await verifyToken(token, jwtSecret));
    const worker = sessionId && findSessionWorker(db, sessionId);
    if (!worker) {
      throw new ApiError(401, 'unauthenticated', 'A valid token is required');
    }
    res.locals.worker = worker;
    res.locals.sessionId = sessionId;
    next();
  };
}

/** The Worker making the request; only for routes behind `authenticate`. */
export function currentWorker(res: Response): Worker {
  return res.locals.worker as Worker;
}

/** The session of the request; only for routes behind `authenticate`. */
export function currentSessionId(res: Response): string {
  return res.locals.sessionId as string;
}
