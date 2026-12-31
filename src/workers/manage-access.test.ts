import request from 'supertest';
import { beforeEach, expect, test } from 'vitest';
import {
  activateWorker,
  deactivateWorker,
  getMe,
  getToken,
  listWorkers,
  logIn,
  registerWorker,
  replaceRoles,
  resetPassword,
  useTestApi,
} from '../testing/api.js';
import { createAdministrator } from './create-administrator.js';

const api = useTestApi();

const PASSWORD = 'correct horse 1';
const TARAS_PASSWORD = 'battery staple 2';
const NEW_PASSWORD = 'нова battery staple 3';
let olenaId: number;
let olenaToken: string;
let tarasId: number;

// Olena is the only Administrator and Taras is a Storekeeper.
beforeEach(async () => {
  const olena = await createAdministrator(api.db, {
    username: 'Olena',
    displayName: 'Olena Kovalenko',
    password: PASSWORD,
  });
  olenaId = olena.id;
  olenaToken = await getToken(api, 'Olena', PASSWORD);
  const taras = await registerWorker(api, olenaToken, {
    username: 'Taras',
    displayName: 'Taras Melnyk',
    password: TARAS_PASSWORD,
    roles: ['storekeeper'],
  });
  tarasId = (taras.body as { id: number }).id;
});

function getTarasToken(): Promise<string> {
  return getToken(api, 'Taras', TARAS_PASSWORD);
}

test('replaced Roles apply from the next request without a new login', async () => {
  const token = await getTarasToken();

  const response = await replaceRoles(api, olenaToken, tarasId, {
    roles: ['administrator', 'administrator'],
  });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    id: tarasId,
    username: 'Taras',
    displayName: 'Taras Melnyk',
    roles: ['administrator'],
    active: true,
  });
  expect((await getMe(api, token)).body).toEqual(response.body);
  expect((await listWorkers(api, token)).status).toBe(200);

  await replaceRoles(api, olenaToken, tarasId, { roles: ['storekeeper'] });
  expect((await listWorkers(api, token)).status).toBe(403);
});

test.each([
  {},
  { roles: [] },
  { roles: ['manager'] },
  { roles: ['administrator', 'manager'] },
  { roles: 'administrator' },
])('replacing Roles with the body %j changes nothing', async (body) => {
  const response = await replaceRoles(api, olenaToken, tarasId, body);

  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ error: { code: 'invalid_input' } });
  expect((await getMe(api, await getTarasToken())).body).toMatchObject({
    roles: ['storekeeper'],
  });
});

test('resetting a password replaces it and ends all sessions of the Worker only', async () => {
  const tokens = [await getTarasToken(), await getTarasToken()];

  const response = await resetPassword(api, olenaToken, tarasId, {
    password: NEW_PASSWORD,
  });

  expect(response.status).toBe(204);
  for (const token of tokens) {
    expect((await getMe(api, token)).status).toBe(401);
  }
  expect((await getMe(api, olenaToken)).status).toBe(200);
  expect((await logIn(api, 'Taras', TARAS_PASSWORD)).status).toBe(401);
  expect((await logIn(api, 'Taras', NEW_PASSWORD)).status).toBe(200);
});

test.each([
  {},
  { password: 'short 1' },
  { password: `a1${'x'.repeat(127)}` },
  { password: 'no digits here' },
  { password: 'без латиниці 1' },
])('resetting a password with the body %j changes nothing', async (body) => {
  const token = await getTarasToken();

  const response = await resetPassword(api, olenaToken, tarasId, body);

  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ error: { code: 'invalid_input' } });
  expect((await getMe(api, token)).status).toBe(200);
  expect((await logIn(api, 'Taras', TARAS_PASSWORD)).status).toBe(200);
});

test('deactivating a Worker ends all their sessions and prevents login', async () => {
  const tokens = [await getTarasToken(), await getTarasToken()];

  const response = await deactivateWorker(api, olenaToken, tarasId);

  const deactivated = {
    id: tarasId,
    username: 'Taras',
    displayName: 'Taras Melnyk',
    roles: ['storekeeper'],
    active: false,
  };
  expect(response.status).toBe(200);
  expect(response.body).toEqual(deactivated);
  for (const token of tokens) {
    expect((await getMe(api, token)).status).toBe(401);
  }
  expect((await logIn(api, 'Taras', TARAS_PASSWORD)).status).toBe(401);
  expect((await listWorkers(api, olenaToken)).body).toContainEqual(deactivated);
});

test('an activated Worker can log in again but their old sessions stay ended', async () => {
  const oldToken = await getTarasToken();
  await deactivateWorker(api, olenaToken, tarasId);

  const response = await activateWorker(api, olenaToken, tarasId);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    id: tarasId,
    username: 'Taras',
    displayName: 'Taras Melnyk',
    roles: ['storekeeper'],
    active: true,
  });
  expect((await getMe(api, oldToken)).status).toBe(401);
  expect((await getMe(api, await getTarasToken())).status).toBe(200);
});

test('activating an active Worker keeps their sessions', async () => {
  const token = await getTarasToken();

  expect((await activateWorker(api, olenaToken, tarasId)).status).toBe(200);
  expect((await getMe(api, token)).status).toBe(200);
});

const LAST_ADMINISTRATOR = {
  error: {
    code: 'last_administrator',
    message: 'The last active Administrator must stay active and keep the Role',
  },
};

test('the last active Administrator cannot be deactivated or lose the Role', async () => {
  // A deactivated Administrator does not count.
  await replaceRoles(api, olenaToken, tarasId, { roles: ['administrator'] });
  await deactivateWorker(api, olenaToken, tarasId);

  const responses = [
    await deactivateWorker(api, olenaToken, olenaId),
    await replaceRoles(api, olenaToken, olenaId, { roles: ['storekeeper'] }),
  ];

  for (const response of responses) {
    expect(response.status).toBe(409);
    expect(response.body).toEqual(LAST_ADMINISTRATOR);
  }
  // The session survived too, so nothing was changed.
  const me = await getMe(api, olenaToken);
  expect(me.status).toBe(200);
  expect(me.body).toMatchObject({ roles: ['administrator'], active: true });
});

test('the last active Administrator can take another Role as well', async () => {
  const roles = ['administrator', 'storekeeper'];

  const response = await replaceRoles(api, olenaToken, olenaId, { roles });

  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({ roles });
});

test.each([
  [
    'be deactivated',
    (token: string, id: number) => deactivateWorker(api, token, id),
  ],
  [
    'lose the Role',
    (token: string, id: number) =>
      replaceRoles(api, token, id, { roles: ['storekeeper'] }),
  ],
])(
  'an Administrator can %s while another one is active',
  async (_name, removeAccess) => {
    await replaceRoles(api, olenaToken, tarasId, { roles: ['administrator'] });
    const tarasToken = await getTarasToken();

    expect((await removeAccess(olenaToken, olenaId)).status).toBe(200);

    // Now Taras is the last one.
    const response = await removeAccess(tarasToken, tarasId);
    expect(response.status).toBe(409);
    expect(response.body).toEqual(LAST_ADMINISTRATOR);
  },
);

test.each(['999', '0', '-1', '1.5', 'abc', '0x1', '1e0', '9'.repeat(30)])(
  'the unknown Worker ID %s is not found',
  async (id) => {
    const responses = [
      await replaceRoles(api, olenaToken, id, { roles: ['storekeeper'] }),
      await resetPassword(api, olenaToken, id, { password: NEW_PASSWORD }),
      await deactivateWorker(api, olenaToken, id),
      await activateWorker(api, olenaToken, id),
    ];

    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: { code: 'worker_not_found', message: 'The Worker is not found' },
      });
    }
  },
);

test('a Worker who is only a Storekeeper cannot manage access', async () => {
  const token = await getTarasToken();

  const responses = [
    await replaceRoles(api, token, tarasId, { roles: ['administrator'] }),
    await resetPassword(api, token, olenaId, { password: NEW_PASSWORD }),
    await deactivateWorker(api, token, tarasId),
    await activateWorker(api, token, tarasId),
  ];

  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: 'forbidden' } });
  }
  expect((await getMe(api, token)).body).toMatchObject({
    roles: ['storekeeper'],
  });
  expect((await logIn(api, 'Olena', PASSWORD)).status).toBe(200);
});

test.each([
  ['put', 'roles'],
  ['put', 'password'],
  ['post', 'deactivate'],
  ['post', 'activate'],
] as const)(
  '%s /workers/:id/%s requires a valid token',
  async (method, action) => {
    const response = await request(api.app)[method](
      `/workers/${tarasId}/${action}`,
    );

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: 'unauthenticated' } });
  },
);
