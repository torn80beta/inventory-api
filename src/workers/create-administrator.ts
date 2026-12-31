import { z } from 'zod';
import { hashPassword, passwordSchema } from '../auth/password.js';
import type { Database } from '../db/database.js';
import { workerRoles, workers } from '../db/schema.js';
import { ApiError, parseInput } from '../errors.js';
import { hasUsername, type Worker } from './worker.js';

const newAdministratorSchema = z.object({
  username: z
    .string()
    .regex(
      /^[A-Za-z0-9._-]{3,32}$/,
      'must be 3 to 32 Latin letters, digits, dots, hyphens or underscores',
    ),
  displayName: z.string().trim().min(1, 'must not be empty'),
  password: passwordSchema,
});

export type NewAdministrator = z.input<typeof newAdministratorSchema>;

export async function createAdministrator(
  db: Database,
  input: NewAdministrator,
): Promise<Worker> {
  const { username, displayName, password } = parseInput(
    newAdministratorSchema,
    input,
  );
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
      const worker = tx
        .insert(workers)
        .values({ username, displayName, passwordHash })
        .returning({ id: workers.id, active: workers.active })
        .get();
      tx.insert(workerRoles)
        .values({ workerId: worker.id, role: 'administrator' })
        .run();
      return { ...worker, username, displayName, roles: ['administrator'] };
    },
    // Takes the write lock first, so that no other process can register the
    // username between the check and the insert.
    { behavior: 'immediate' },
  );
}
