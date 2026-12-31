import type { Database } from '../db/database.js';
import { workers } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { findWorker, hasUsername, type Worker } from '../workers/worker.js';
import { verifyPassword } from './password.js';
import { startSession, type Session } from './session.js';

export async function logIn(
  db: Database,
  username: string,
  password: string,
): Promise<{ session: Session; worker: Worker }> {
  const credentials = db
    .select({ id: workers.id, passwordHash: workers.passwordHash })
    .from(workers)
    .where(hasUsername(username))
    .get();
  const matches = await verifyPassword(password, credentials?.passwordHash);
  const worker =
    credentials && matches ? findWorker(db, credentials.id) : undefined;
  if (!worker?.active) {
    throw new ApiError(
      401,
      'invalid_credentials',
      'The username or password is incorrect',
    );
  }
  return { session: startSession(db, worker.id), worker };
}
