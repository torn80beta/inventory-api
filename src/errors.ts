import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

/** A failure that is safe to describe to the client. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Returns the parsed input or throws an `invalid_input` error. */
export function parseInput<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => [...issue.path, issue.message].join(': '))
      .join('; ');
    throw new ApiError(400, 'invalid_input', message);
  }
  return result.data;
}

export function handleUnknownPath(): never {
  throw new ApiError(404, 'not_found', 'Not found');
}

export function handleError(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, code, message } = toApiError(error);
  res.status(status).json({ error: { code, message } });
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (isRequestError(error)) {
    // The original messages can quote the request, so they are not passed on.
    return error.type === 'entity.parse.failed'
      ? new ApiError(400, 'invalid_json', 'The request body is not valid JSON')
      : new ApiError(
          error.status,
          'invalid_request',
          'The request body cannot be read',
        );
  }
  console.error(error);
  return new ApiError(500, 'internal_error', 'Something went wrong');
}

/** Recognises the errors that `express.json()` raises for a bad request. */
function isRequestError(
  error: unknown,
): error is Error & { status: number; type?: unknown } {
  return (
    error instanceof Error &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status >= 400 &&
    error.status < 500
  );
}
