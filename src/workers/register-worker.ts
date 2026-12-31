import { z } from 'zod';
import { hashPassword, passwordSchema } from '../auth/password.js';
import type { Database } from '../db/database.js';
import { workerRoles, workers } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { ROLES } from './role.js';
import { findWorker, hasUsername, type Worker } from './worker.js';

export const newWorkerSchema = z.object({
  username: z
    .string()
    .regex(
      /^[A-Za-z0-9._-]{3,32}$/,
      'must be 3 to 32 Latin letters, digits, dots, hyphens or underscores',
    ),
  displayName: z.string().trim().min(1, 'must not be empty'),
  password: passwordSchema,
  roles: z
    .array(z.enum(ROLES))
    .min(1, 'must contain at least one Role')
    .transform((roles) => [...new Set(roles)]),
});

export type NewWorker = z.output<typeof newWorkerSchema>;

export async function registerWorker(
  db: Database,
  { username, displayName, password, roles }: NewWorker,
): Promise<Worker> {
  const passwordHash = await hashPassword(password);

  return db.transaction(
    (tx) => {
      const taken = tx
        .select({ id: workers.id })
        .from(workers)
        .where(hasUsername(username))
        .get();
      if (taken) {
        throw new ApiError(409, 'username_taken', 'The username is taken');
      }
      const { id } = tx
        .insert(workers)
        .values({ username, displayName, passwordHash })
        .returning({ id: workers.id })
        .get();
      tx.insert(workerRoles)
        .values(roles.map((role) => ({ workerId: id, role })))
        .run();
      // It was inserted above, so it is always found.
      return findWorker(tx, id)!;
    },
    // Takes the write lock first, so that no other process can register the
    // username between the check and the insert.
    { behavior: 'immediate' },
  );
}
