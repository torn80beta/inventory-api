import { and, eq } from 'drizzle-orm';
import { hashPassword } from '../auth/password.js';
import { endAllSessions } from '../auth/session.js';
import type { Database } from '../db/database.js';
import { workerRoles, workers } from '../db/schema.js';
import { ApiError } from '../errors.js';
import type { Role } from './role.js';
import { findWorker, workerNotFound, type Worker } from './worker.js';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export function replaceRoles(db: Database, id: number, roles: Role[]): Worker {
  return changeAccess(db, id, (tx) => {
    tx.delete(workerRoles).where(eq(workerRoles.workerId, id)).run();
    tx.insert(workerRoles)
      .values(roles.map((role) => ({ workerId: id, role })))
      .run();
  });
}

/** Sets a new password and ends all of the Worker's sessions. */
export async function resetPassword(
  db: Database,
  id: number,
  password: string,
): Promise<void> {
  const passwordHash = await hashPassword(password);

  changeAccess(db, id, (tx) => {
    tx.update(workers).set({ passwordHash }).where(eq(workers.id, id)).run();
    endAllSessions(tx, id);
  });
}

/** Prevents the Worker from logging in and ends all of their sessions. */
export function deactivateWorker(db: Database, id: number): Worker {
  return changeAccess(db, id, (tx) => {
    tx.update(workers).set({ active: false }).where(eq(workers.id, id)).run();
    endAllSessions(tx, id);
  });
}

/** Lets the Worker log in again. */
export function activateWorker(db: Database, id: number): Worker {
  return changeAccess(db, id, (tx) => {
    tx.update(workers).set({ active: true }).where(eq(workers.id, id)).run();
  });
}

/**
 * Applies the change and returns the Worker as they are after it. If the Worker
 * is unknown or no active Administrator would be left, nothing is changed.
 */
function changeAccess(
  db: Database,
  id: number,
  change: (tx: Transaction) => void,
): Worker {
  return db.transaction(
    (tx) => {
      if (!findWorker(tx, id)) throw workerNotFound();
      change(tx);
      // Throwing rolls the change back.
      if (!hasActiveAdministrator(tx)) {
        throw new ApiError(
          409,
          'last_administrator',
          'The last active Administrator must stay active and keep the Role',
        );
      }
      // It was found above and Workers are never deleted.
      return findWorker(tx, id)!;
    },
    // Takes the write lock first, so that no other process can change access
    // between the reads and the writes.
    { behavior: 'immediate' },
  );
}

function hasActiveAdministrator(tx: Transaction): boolean {
  const administrator = tx
    .select({ id: workers.id })
    .from(workers)
    .innerJoin(workerRoles, eq(workerRoles.workerId, workers.id))
    .where(and(eq(workers.active, true), eq(workerRoles.role, 'administrator')))
    .limit(1)
    .get();
  return administrator !== undefined;
}
