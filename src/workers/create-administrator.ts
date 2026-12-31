import type { Database } from '../db/database.js';
import { parseInput } from '../errors.js';
import {
  newWorkerSchema,
  registerWorker,
  type NewWorker,
} from './register-worker.js';
import type { Worker } from './worker.js';

export type NewAdministrator = Omit<NewWorker, 'roles'>;

export async function createAdministrator(
  db: Database,
  input: NewAdministrator,
): Promise<Worker> {
  const newWorker = parseInput(newWorkerSchema, {
    ...input,
    roles: ['administrator'],
  });
  return registerWorker(db, newWorker);
}
