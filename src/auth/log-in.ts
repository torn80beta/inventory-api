import type { Database } from '../db/database.js';
import { workers } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { findWorker, hasUsername, type Worker } from '../workers/worker.js';
import type { FailedLogins } from './failed-logins.js';
import { verifyPassword } from './password.js';
import { startSession, type Session } from './session.js';

export async function logIn(
  db: Database,
  failedLogins: FailedLogins,
  username: string,
  password: string,
): Promise<{ session: Session; worker: Worker }> {
  if (failedLogins.isBlocked(username)) throw tooManyFailedLogins();
  const credentials = findCredentials(db, username);
  const matches = await verifyPassword(password, credentials?.passwordHash);
  // Simultaneous attempts all start before any of them has failed, so the block
  // is checked again before revealing whether this password was correct.
  if (failedLogins.isBlocked(username)) throw tooManyFailedLogins();
  // The password may have been replaced during the check. A session started with
  // the old one would escape the change, which ends only existing sessions.
  const unchanged =
    findCredentials(db, username)?.passwordHash === credentials?.passwordHash;
  const worker =
    credentials && matches && unchanged
      ? findWorker(db, credentials.id)
      : undefined;
  if (!worker?.active) {
    failedLogins.add(username);
    throw new ApiError(
      401,
      'invalid_credentials',
      'The username or password is incorrect',
    );
  }
  failedLogins.reset(username);
  return { session: startSession(db, worker.id), worker };
}

function findCredentials(db: Database, username: string) {
  return db
    .select({ id: workers.id, passwordHash: workers.passwordHash })
    .from(workers)
    .where(hasUsername(username))
    .get();
}

function tooManyFailedLogins(): ApiError {
  return new ApiError(
    429,
    'too_many_failed_logins',
    'Too many failed logins; try again later',
  );
}
