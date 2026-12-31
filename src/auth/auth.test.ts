import { eq } from 'drizzle-orm';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { sessions, workerRoles, workers } from '../db/schema.js';
import { getMe, JWT_SECRET, logIn, useTestApi } from '../testing/api.js';
import { createAdministrator } from '../workers/create-administrator.js';

const api = useTestApi();

const PASSWORD = 'correct horse 1';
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

async function getToken(): Promise<string> {
  const response = await logIn(api, 'Olena', PASSWORD);
  return (response.body as { token: string }).token;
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
  const response = await getMe(api, await getToken());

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
  const token = await getToken();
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
  const token = await getToken();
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
  const token = await getToken();
  api.db.delete(sessions).run();

  const response = await getMe(api, token);

  expect(response.status).toBe(401);
  expect(response.body).toEqual(UNAUTHENTICATED);
});

test('a token of a deactivated Worker is not accepted', async () => {
  const token = await getToken();
  deactivateOlena();

  const response = await getMe(api, token);

  expect(response.status).toBe(401);
  expect(response.body).toEqual(UNAUTHENTICATED);
});

test('a session ends 24 hours after login even when it is used', async () => {
  setTime('2026-03-01T08:00:00Z');
  const token = await getToken();

  setTime('2026-03-02T07:59:59Z');
  expect((await getMe(api, token)).status).toBe(200);

  setTime('2026-03-02T08:00:00Z');
  const response = await getMe(api, token);
  expect(response.status).toBe(401);
  expect(response.body).toEqual(UNAUTHENTICATED);
});

test('several sessions of one Worker work at the same time', async () => {
  const first = await getToken();
  const second = await getToken();

  expect((await getMe(api, first)).status).toBe(200);
  expect((await getMe(api, second)).status).toBe(200);
});

test('logging in deletes expired sessions and keeps the others', async () => {
  setTime('2026-03-01T08:00:00Z');
  const expired = await getToken();
  setTime('2026-03-01T20:00:00Z');
  const current = await getToken();
  setTime('2026-03-02T09:00:00Z');
  await getToken();

  // Turning the clock back makes the expired token valid again, so only a
  // deleted session can make the API reject it.
  setTime('2026-03-01T21:00:00Z');
  expect((await getMe(api, expired)).status).toBe(401);
  expect((await getMe(api, current)).status).toBe(200);
});
