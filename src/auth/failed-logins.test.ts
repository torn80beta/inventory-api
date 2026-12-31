import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { workers } from '../db/schema.js';
import { getMe, logIn, useTestApi } from '../testing/api.js';
import { createAdministrator } from '../workers/create-administrator.js';

const api = useTestApi();

const PASSWORD = 'correct horse 1';
const WRONG_PASSWORD = 'wrong horse 1';
const BLOCKED = {
  error: {
    code: 'too_many_failed_logins',
    message: 'Too many failed logins; try again later',
  },
};

beforeEach(async () => {
  setTime('2026-03-01T08:00:00Z');
  await createAdministrator(api.db, {
    username: 'Olena',
    displayName: 'Olena Kovalenko',
    password: PASSWORD,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

function setTime(time: string): void {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(time) });
}

async function failLogins(username: string, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    expect((await logIn(api, username, WRONG_PASSWORD)).status).toBe(401);
  }
}

test('five failed logins block the username even with the correct password', async () => {
  await failLogins('Olena', 5);

  for (const password of [WRONG_PASSWORD, PASSWORD]) {
    const response = await logIn(api, 'Olena', password);
    expect(response.status).toBe(429);
    expect(response.body).toEqual(BLOCKED);
  }
});

test('a block ends after 15 minutes and the counter starts again', async () => {
  await failLogins('Olena', 5);

  setTime('2026-03-01T08:14:59Z');
  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(429);

  setTime('2026-03-01T08:15:00Z');
  await failLogins('Olena', 4);
  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(200);
});

test('a successful login resets the counter', async () => {
  await failLogins('Olena', 4);
  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(200);

  await failLogins('Olena', 4);
  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(200);
});

test('attempts that differ only in letter case count together', async () => {
  for (const username of ['Olena', 'olena', 'OLENA', 'oLeNa', 'olenA']) {
    await failLogins(username, 1);
  }

  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(429);
});

test('simultaneous attempts get no more than five guesses', async () => {
  const guesses = Array.from({ length: 12 }, () =>
    logIn(api, 'Olena', WRONG_PASSWORD),
  );
  const responses = await Promise.all(guesses);

  const statuses = responses.map(({ status }) => status);
  expect(statuses.filter((status) => status === 401)).toHaveLength(5);
  expect(statuses.filter((status) => status === 429)).toHaveLength(7);
});

test('unknown usernames and deactivated Workers are blocked in the same way', async () => {
  api.db
    .update(workers)
    .set({ active: false })
    .where(eq(workers.username, 'Olena'))
    .run();

  for (const username of ['nobody', 'Olena']) {
    // The correct password of a deactivated Worker counts as a failure too.
    for (let i = 0; i < 5; i++) {
      expect((await logIn(api, username, PASSWORD)).status).toBe(401);
    }
    const response = await logIn(api, username, PASSWORD);
    expect(response.status).toBe(429);
    expect(response.body).toEqual(BLOCKED);
  }
});

test('a block affects neither other usernames nor existing sessions', async () => {
  await createAdministrator(api.db, {
    username: 'Taras',
    displayName: 'Taras Melnyk',
    password: PASSWORD,
  });
  const { token } = (await logIn(api, 'Olena', PASSWORD)).body as {
    token: string;
  };

  await failLogins('Olena', 5);

  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(429);
  expect((await logIn(api, 'Taras', PASSWORD)).status).toBe(200);
  expect((await getMe(api, token)).status).toBe(200);
});
