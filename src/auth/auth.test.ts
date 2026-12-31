import { eq } from 'drizzle-orm';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { sessions, workerRoles, workers } from '../db/schema.js';
import {
  changePassword,
  getMe,
  getToken,
  JWT_SECRET,
  logIn,
  logOut,
  useTestApi,
} from '../testing/api.js';
import { createAdministrator } from '../workers/create-administrator.js';

const api = useTestApi();

const PASSWORD = 'correct horse 1';
const NEW_PASSWORD = 'нова battery staple 2';
const UNAUTHENTICATED = {
  error: { code: 'unauthenticated', message: 'A valid token is required' },
};
let olenaId: number;

beforeEach(async () => {
  const olena = await createAdministrator(api.db, {
    username: 'Olena',
    displayName: 'Olena Kovalenko',
    password: PASSWORD,
  });
  olenaId = olena.id;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setTime(time: string): void {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(time) });
}

function getOlenaToken(): Promise<string> {
  return getToken(api, 'Olena', PASSWORD);
}

function deactivateOlena(): void {
  api.db
    .update(workers)
    .set({ active: false })
    .where(eq(workers.id, olenaId))
    .run();
}

test('logging in returns a token, its expiry time and the Worker', async () => {
  setTime('2026-03-01T08:00:00Z');

  const response = await logIn(api, 'Olena', PASSWORD);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    token: expect.any(String) as string,
    expiresAt: '2026-03-02T08:00:00.000Z',
    worker: {
      id: olenaId,
      username: 'Olena',
      displayName: 'Olena Kovalenko',
      roles: ['administrator'],
      active: true,
    },
  });
});

test('logging in accepts the username in any letter case', async () => {
  expect((await logIn(api, 'oLeNa', PASSWORD)).status).toBe(200);
});

test('an unknown username, a wrong password and a deactivated Worker get the same response', async () => {
  const unknown = await logIn(api, 'nobody', PASSWORD);
  const wrongPassword = await logIn(api, 'Olena', 'wrong horse 1');
  deactivateOlena();
  const deactivated = await logIn(api, 'Olena', PASSWORD);

  for (const response of [unknown, wrongPassword, deactivated]) {
    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: {
        code: 'invalid_credentials',
        message: 'The username or password is incorrect',
      },
    });
  }
});

test.each([{}, { username: 'Olena' }, { username: 1, password: PASSWORD }, []])(
  'logging in with the body %j is invalid input',
  async (body) => {
    const response = await request(api.app).post('/auth/login').send(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'invalid_input',
        message: expect.any(String) as string,
      },
    });
  },
);

test('logging in without a body is invalid input', async () => {
  const response = await request(api.app).post('/auth/login');

  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ error: { code: 'invalid_input' } });
});

test('GET /auth/me returns the current Worker', async () => {
  const response = await getMe(api, await getOlenaToken());

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    id: olenaId,
    username: 'Olena',
    displayName: 'Olena Kovalenko',
    roles: ['administrator'],
    active: true,
  });
});

test('a Role given after login applies from the next request', async () => {
  const token = await getOlenaToken();
  api.db
    .insert(workerRoles)
    .values({ workerId: olenaId, role: 'storekeeper' })
    .run();

  expect((await getMe(api, token)).body).toMatchObject({
    roles: ['administrator', 'storekeeper'],
  });
});

test.each([
  undefined,
  '',
  'Bearer',
  'Bearer ',
  'Bearer not-a-token',
  'Bearer a.b.c',
  'Basic T2xlbmE6cGFzc3dvcmQ=',
])('the Authorization header %j is not accepted', async (header) => {
  const pending = request(api.app).get('/auth/me');
  if (header !== undefined) pending.set('Authorization', header);
  const response = await pending;

  expect(response.status).toBe(401);
  expect(response.body).toEqual(UNAUTHENTICATED);
});

test('a token signed with another secret is not accepted', async () => {
  const token = await getOlenaToken();
  const [, payload] = token.split('.');
  const claims = JSON.parse(
    Buffer.from(payload, 'base64url').toString(),
  ) as Record<string, unknown>;
  const resign = (secret: string) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode(secret));

  const forged = await getMe(api, await resign('x'.repeat(32)));
  expect(forged.status).toBe(401);
  expect(forged.body).toEqual(UNAUTHENTICATED);

  // The same claims are accepted with the right secret, so only the signature
  // made the difference.
  expect((await getMe(api, await resign(JWT_SECRET))).status).toBe(200);
});

test('a token whose session no longer exists is not accepted', async () => {
  const token = await getOlenaToken();
  api.db.delete(sessions).run();

  const response = await getMe(api, token);

  expect(response.status).toBe(401);
  expect(response.body).toEqual(UNAUTHENTICATED);
});

test('a token of a deactivated Worker is not accepted', async () => {
  const token = await getOlenaToken();
  deactivateOlena();

  const response = await getMe(api, token);

  expect(response.status).toBe(401);
  expect(response.body).toEqual(UNAUTHENTICATED);
});

test('a session ends 24 hours after login even when it is used', async () => {
  setTime('2026-03-01T08:00:00Z');
  const token = await getOlenaToken();

  setTime('2026-03-02T07:59:59Z');
  expect((await getMe(api, token)).status).toBe(200);

  setTime('2026-03-02T08:00:00Z');
  const response = await getMe(api, token);
  expect(response.status).toBe(401);
  expect(response.body).toEqual(UNAUTHENTICATED);
});

test('several sessions of one Worker work at the same time', async () => {
  const first = await getOlenaToken();
  const second = await getOlenaToken();

  expect((await getMe(api, first)).status).toBe(200);
  expect((await getMe(api, second)).status).toBe(200);
});

test('logging in deletes expired sessions and keeps the others', async () => {
  setTime('2026-03-01T08:00:00Z');
  const expired = await getOlenaToken();
  setTime('2026-03-01T20:00:00Z');
  const current = await getOlenaToken();
  setTime('2026-03-02T09:00:00Z');
  await getOlenaToken();

  // Turning the clock back makes the expired token valid again, so only a
  // deleted session can make the API reject it.
  setTime('2026-03-01T21:00:00Z');
  expect((await getMe(api, expired)).status).toBe(401);
  expect((await getMe(api, current)).status).toBe(200);
});

test('logging out ends the current session and keeps the others', async () => {
  const current = await getOlenaToken();
  const other = await getOlenaToken();

  const response = await logOut(api, current);

  expect(response.status).toBe(204);
  const rejected = await getMe(api, current);
  expect(rejected.status).toBe(401);
  expect(rejected.body).toEqual(UNAUTHENTICATED);
  expect((await getMe(api, other)).status).toBe(200);
});

test('changing the password replaces the old one', async () => {
  const response = await changePassword(api, await getOlenaToken(), {
    currentPassword: PASSWORD,
    newPassword: NEW_PASSWORD,
  });

  expect(response.status).toBe(204);
  expect((await logIn(api, 'Olena', NEW_PASSWORD)).status).toBe(200);
  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(401);
});

test('changing the password with a wrong current one changes nothing', async () => {
  const token = await getOlenaToken();
  const other = await getOlenaToken();

  const response = await changePassword(api, token, {
    currentPassword: 'wrong horse 1',
    newPassword: NEW_PASSWORD,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: {
      code: 'wrong_current_password',
      message: 'The current password is incorrect',
    },
  });
  expect((await getMe(api, other)).status).toBe(200);
  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(200);
  expect((await logIn(api, 'Olena', NEW_PASSWORD)).status).toBe(401);
});

test.each([
  { currentPassword: PASSWORD, newPassword: 'short 1' },
  { currentPassword: PASSWORD, newPassword: `a1${'x'.repeat(127)}` },
  { currentPassword: PASSWORD, newPassword: 'no digits here' },
  { currentPassword: PASSWORD, newPassword: 'без латиниці 1' },
  { currentPassword: PASSWORD },
  { newPassword: NEW_PASSWORD },
])('changing the password with the body %j changes nothing', async (body) => {
  const token = await getOlenaToken();
  const other = await getOlenaToken();

  const response = await changePassword(api, token, body);

  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ error: { code: 'invalid_input' } });
  expect((await getMe(api, other)).status).toBe(200);
  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(200);
});

test('changing the password ends all other sessions of the Worker only', async () => {
  await createAdministrator(api.db, {
    username: 'Taras',
    displayName: 'Taras Melnyk',
    password: PASSWORD,
  });
  const taras = await getToken(api, 'Taras', PASSWORD);
  const current = await getOlenaToken();
  const others = [await getOlenaToken(), await getOlenaToken()];

  await changePassword(api, current, {
    currentPassword: PASSWORD,
    newPassword: NEW_PASSWORD,
  });

  expect((await getMe(api, current)).status).toBe(200);
  expect((await getMe(api, taras)).status).toBe(200);
  for (const other of others) {
    const response = await getMe(api, other);
    expect(response.status).toBe(401);
    expect(response.body).toEqual(UNAUTHENTICATED);
  }
});

test('only one of two simultaneous password changes succeeds', async () => {
  const tokens = [await getOlenaToken(), await getOlenaToken()];

  const responses = await Promise.all(
    tokens.map((token, index) =>
      changePassword(api, token, {
        currentPassword: PASSWORD,
        newPassword: `${NEW_PASSWORD}${index}`,
      }),
    ),
  );

  // The later one sees that its current password is no longer correct, or that
  // its session has ended.
  const succeeded = responses.filter(({ status }) => status === 204);
  expect(succeeded).toHaveLength(1);
});

test('a login with the old password does not outlive a password change', async () => {
  const token = await getOlenaToken();
  let changed = false;
  const change = changePassword(api, token, {
    currentPassword: PASSWORD,
    newPassword: NEW_PASSWORD,
  }).then((response) => {
    changed = true;
    return response;
  });

  // Keep three logins running until the password is replaced, so that some are
  // checking the old one at that moment.
  const oldTokens: string[] = [];
  const keepLoggingIn = async () => {
    while (!changed) {
      const response = await logIn(api, 'Olena', PASSWORD);
      if (response.status === 200)
        oldTokens.push((response.body as { token: string }).token);
    }
  };
  await Promise.all([keepLoggingIn(), keepLoggingIn(), keepLoggingIn()]);

  expect((await change).status).toBe(204);
  for (const oldToken of oldTokens) {
    expect((await getMe(api, oldToken)).status).toBe(401);
  }
});

test.each([
  ['post', '/auth/logout'],
  ['put', '/auth/password'],
] as const)('%s %s requires a valid token', async (method, path) => {
  const response = await request(api.app)[method](path).send({
    currentPassword: PASSWORD,
    newPassword: NEW_PASSWORD,
  });

  expect(response.status).toBe(401);
  expect(response.body).toEqual(UNAUTHENTICATED);
});
