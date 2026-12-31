import type { RequestHandler } from 'express';
import { ApiError } from '../errors.js';
import type { Role } from '../workers/role.js';
import { currentWorker } from './authenticate.js';

/**
 * Restricts an endpoint to Workers who hold the Role. Name it in the route,
 * before the body is parsed; only for routes behind `authenticate`.
 */
export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    if (!currentWorker(res).roles.includes(role)) {
      throw new ApiError(
        403,
        'forbidden',
        'You do not have the Role this action requires',
      );
    }
    next();
  };
}
