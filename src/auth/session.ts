import { randomUUID } from 'node:crypto';
import { and, eq, gt, lte, ne } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { sessions } from '../db/schema.js';
import { findWorker, type Worker } from '../workers/worker.js';

const SESSION_SECONDS = 24 * 60 * 60;

export interface Session {
  id: string;
  workerId: number;
  startedAt: Date;
  expiresAt: Date;
}

/** Starts a session and deletes the expired ones of all Workers. */
export function startSession(db: Database, workerId: number): Session {
  // Tokens and the database store whole seconds, so the session does too.
  const now = Math.floor(Date.now() / 1000);
  const session = {
    id: randomUUID(),
    workerId,
    startedAt: new Date(now * 1000),
    expiresAt: new Date((now + SESSION_SECONDS) * 1000),
  };
  db.transaction((tx) => {
    tx.delete(sessions).where(lte(sessions.expiresAt, session.startedAt)).run();
    tx.insert(sessions).values(session).run();
  });
  return session;
}

/** Finds the active Worker whose session this is, unless it has expired. */
export function findSessionWorker(
  db: Database,
  sessionId: string,
): Worker | undefined {
  const session = db
    .select({ workerId: sessions.workerId })
    .from(sessions)
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date())))
    .get();
  const worker = session && findWorker(db, session.workerId);
  return worker?.active ? worker : undefined;
}

export function endSession(db: Database, sessionId: string): void {
  db.delete(sessions).where(eq(sessions.id, sessionId)).run();
}

export function endAllSessions(
  db: Pick<Database, 'delete'>,
  workerId: number,
): void {
  db.delete(sessions).where(eq(sessions.workerId, workerId)).run();
}

/** Ends all of the Worker's sessions except the given one. */
export function endOtherSessions(
  db: Pick<Database, 'delete'>,
  workerId: number,
  keptSessionId: string,
): void {
  db.delete(sessions)
    .where(and(eq(sessions.workerId, workerId), ne(sessions.id, keptSessionId)))
    .run();
}
