import { eq, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { workerRoles, workers } from '../db/schema.js';
import type { Role } from './role.js';

/** A Worker as shown in responses. */
export interface Worker {
  id: number;
  username: string;
  displayName: string;
  roles: Role[];
  active: boolean;
}

export function findWorker(db: Database, id: number): Worker | undefined {
  const row = db
    .select({
      id: workers.id,
      username: workers.username,
      displayName: workers.displayName,
      active: workers.active,
    })
    .from(workers)
    .where(eq(workers.id, id))
    .get();
  if (!row) return undefined;

  const roles = db
    .select({ role: workerRoles.role })
    .from(workerRoles)
    .where(eq(workerRoles.workerId, id))
    .orderBy(workerRoles.role)
    .all()
    .map(({ role }) => role);
  return { ...row, roles };
}

/** Matches a username regardless of letter case, using its unique index. */
export function hasUsername(username: string): SQL {
  return sql`lower(${workers.username}) = lower(${username})`;
}
