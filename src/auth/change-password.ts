import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { workers } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { hashPassword, verifyPassword } from './password.js';
import { endOtherSessions } from './session.js';

export interface PasswordChange {
  currentPassword: string;
  newPassword: string;
}

/** Changes the Worker's password and ends all sessions but the given one. */
export async function changePassword(
  db: Database,
  workerId: number,
  sessionId: string,
  { currentPassword, newPassword }: PasswordChange,
): Promise<void> {
  const currentHash = db
    .select({ passwordHash: workers.passwordHash })
    .from(workers)
    .where(eq(workers.id, workerId))
    .get()?.passwordHash;
  if (!currentHash || !(await verifyPassword(currentPassword, currentHash))) {
    throw wrongCurrentPassword();
  }
  const passwordHash = await hashPassword(newPassword);

  db.transaction((tx) => {
    // Another request may have replaced the password during the hashing above,
    // and then the one checked is no longer the current one.
    const { changes } = tx
      .update(workers)
      .set({ passwordHash })
      .where(
        and(eq(workers.id, workerId), eq(workers.passwordHash, currentHash)),
      )
      .run();
    if (changes === 0) throw wrongCurrentPassword();
    endOtherSessions(tx, workerId, sessionId);
  });
}

function wrongCurrentPassword(): ApiError {
  return new ApiError(
    400,
    'wrong_current_password',
    'The current password is incorrect',
  );
}
