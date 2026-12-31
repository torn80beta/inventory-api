import { createHash } from 'node:crypto';

const MAX_FAILURES = 5;
const BLOCK_MS = 15 * 60 * 1000;
// Bounds memory use to tens of megabytes. Forgetting a username early takes this
// many failed logins for other ones, and password hashing makes each of them
// slow, so it is no practical way around a block.
const MAX_USERNAMES = 100_000;

interface Failures {
  count: number;
  lastAt: number;
}

/** Counts consecutive failed logins and blocks a username that has too many. */
export class FailedLogins {
  /** Ordered from the least to the most recent failure. */
  readonly #failures = new Map<string, Failures>();

  isBlocked(username: string): boolean {
    const key = toKey(username);
    const failures = this.#failures.get(key);
    if (!failures || failures.count < MAX_FAILURES) return false;
    if (Date.now() < failures.lastAt + BLOCK_MS) return true;
    this.#failures.delete(key);
    return false;
  }

  add(username: string): void {
    const key = toKey(username);
    const count = (this.#failures.get(key)?.count ?? 0) + 1;
    // Setting an existing key would keep its old place in the order.
    this.#failures.delete(key);
    this.#failures.set(key, { count, lastAt: Date.now() });
    if (this.#failures.size > MAX_USERNAMES) {
      const [oldest] = this.#failures.keys();
      this.#failures.delete(oldest);
    }
  }

  reset(username: string): void {
    this.#failures.delete(toKey(username));
  }
}

/** Hashed, because an unknown username can be as long as a request allows. */
function toKey(username: string): string {
  return createHash('sha256').update(username.toLowerCase()).digest('base64');
}
