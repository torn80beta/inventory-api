import { eq, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { workerRoles, workers } from '../db/schema.js';
import { ApiError } from '../errors.js';
import type { Role } from './role.js';

/** A Worker as shown in responses. */
export interface Worker {
  id: number;
  username: string;
  displayName: string;
  roles: Role[];
  active: boolean;
}

export function findWorker(
  db: Pick<Database, 'select'>,
  id: number,
): Worker | undefined {
  return selectWorkers(db, eq(workers.id, id)).at(0);
}

export function workerNotFound(): ApiError {
  return new ApiError(404, 'worker_not_found', 'The Worker is not found');
}

/** Lists all Workers, including deactivated ones, in order of registration. */
export function listWorkers(db: Database): Worker[] {
  return selectWorkers(db);
}

function selectWorkers(
  db: Pick<Database, 'select'>,
  condition?: SQL,
): Worker[] {
  const rows = db
    .select({
      id: workers.id,
      username: workers.username,
      displayName: workers.displayName,
      active: workers.active,
      role: workerRoles.role,
    })
    .from(workers)
    .leftJoin(workerRoles, eq(workerRoles.workerId, workers.id))
    .where(condition)
    .orderBy(workers.id, workerRoles.role)
    .all();

  // There is one row for each Role of a Worker.
  const found = new Map<number, Worker>();
  for (const { role, ...details } of rows) {
    const worker = found.get(details.id) ?? { ...details, roles: [] };
    if (role) worker.roles.push(role);
    found.set(worker.id, worker);
  }
  return [...found.values()];
}

/** Matches a username regardless of letter case, using its unique index. */
export function hasUsername(username: string): SQL {
  return sql`lower(${workers.username}) = lower(${username})`;
}
