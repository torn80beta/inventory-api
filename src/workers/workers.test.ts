import request from 'supertest';
import { beforeEach, expect, test } from 'vitest';
import {
  deactivateWorker,
  getMe,
  getToken,
  getWorker,
  listWorkers,
  logIn,
  registerWorker,
  useTestApi,
} from '../testing/api.js';
import { createAdministrator } from './create-administrator.js';

const api = useTestApi();

const PASSWORD = 'correct horse 1';
const taras = {
  username: 'Taras',
  displayName: 'Taras Melnyk',
  password: 'battery staple 2',
  roles: ['storekeeper'],
};
let olenaId: number;
let olenaToken: string;

beforeEach(async () => {
  const olena = await createAdministrator(api.db, {
    username: 'Olena',
    displayName: 'Olena Kovalenko',
    password: PASSWORD,
  });
  olenaId = olena.id;
  olenaToken = await getToken(api, 'Olena', PASSWORD);
});

test('a registered Worker is returned and can log in', async () => {
  const response = await registerWorker(api, olenaToken, taras);

  const worker = {
    id: expect.any(Number) as number,
    username: 'Taras',
    displayName: 'Taras Melnyk',
    roles: ['storekeeper'],
    active: true,
  };
  expect(response.status).toBe(201);
  // An exact match, so neither the password nor its hash is in the response.
  expect(response.body).toEqual(worker);
  const login = await logIn(api, 'Taras', taras.password);
  expect(login.status).toBe(200);
  expect(login.body).toMatchObject({ worker });
});

test('a Worker can be registered with several Roles', async () => {
  // A repeated Role counts once.
  const response = await registerWorker(api, olenaToken, {
    ...taras,
    roles: ['storekeeper', 'administrator', 'storekeeper'],
  });

  const roles = ['administrator', 'storekeeper'];
  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({ roles });
  expect((await logIn(api, 'Taras', taras.password)).body).toMatchObject({
    worker: { roles },
  });
});

test.each([
  { roles: undefined },
  { roles: [] },
  { roles: ['manager'] },
  { roles: ['storekeeper', 'manager'] },
  { roles: 'storekeeper' },
  { username: undefined },
  { username: 'ab' },
  { username: 'тарас' },
  { displayName: undefined },
  { displayName: '  ' },
  { password: undefined },
  { password: 'short 1' },
  { password: 'no digits here' },
])('registering a Worker with %j is invalid input', async (change) => {
  const response = await registerWorker(api, olenaToken, {
    ...taras,
    ...change,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: 'invalid_input', message: expect.any(String) as string },
  });
  // Nothing was registered, so the username is still free.
  expect((await registerWorker(api, olenaToken, taras)).status).toBe(201);
});

test('a username that is taken in any letter case is rejected', async () => {
  await registerWorker(api, olenaToken, taras);

  for (const username of ['Taras', 'tARAS']) {
    const response = await registerWorker(api, olenaToken, {
      ...taras,
      username,
    });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'username_taken', message: 'The username is taken' },
    });
  }
});

test('a username stays taken after its Worker is deactivated', async () => {
  const registered = await registerWorker(api, olenaToken, taras);
  const { id } = registered.body as { id: number };
  await deactivateWorker(api, olenaToken, id);

  expect((await registerWorker(api, olenaToken, taras)).status).toBe(409);
});

test('the list contains all Workers, including deactivated ones', async () => {
  const roles = ['administrator', 'storekeeper'];
  const registered = await registerWorker(api, olenaToken, { ...taras, roles });
  const { id: tarasId } = registered.body as { id: number };
  await deactivateWorker(api, olenaToken, tarasId);

  const response = await listWorkers(api, olenaToken);

  expect(response.status).toBe(200);
  // An exact match, so no passwords or hashes are in the response.
  expect(response.body).toEqual([
    {
      id: olenaId,
      username: 'Olena',
      displayName: 'Olena Kovalenko',
      roles: ['administrator'],
      active: true,
    },
    {
      id: tarasId,
      username: 'Taras',
      displayName: 'Taras Melnyk',
      roles,
      active: false,
    },
  ]);
});

test('a single Worker is returned, also after deactivation', async () => {
  const registered = await registerWorker(api, olenaToken, taras);
  const { id } = registered.body as { id: number };
  // An exact match, so neither the password nor its hash is in the response.
  const worker = {
    id,
    username: 'Taras',
    displayName: 'Taras Melnyk',
    roles: ['storekeeper'],
    active: true,
  };

  const response = await getWorker(api, olenaToken, id);
  expect(response.status).toBe(200);
  expect(response.body).toEqual(worker);

  await deactivateWorker(api, olenaToken, id);
  expect((await getWorker(api, olenaToken, id)).body).toEqual({
    ...worker,
    active: false,
  });
});

test.each(['999', 'abc', '0x1'])(
  'getting the unknown Worker ID %s is not found',
  async (id) => {
    const response = await getWorker(api, olenaToken, id);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'worker_not_found', message: 'The Worker is not found' },
    });
  },
);

test('a Worker who is only a Storekeeper cannot register, list or get Workers', async () => {
  await registerWorker(api, olenaToken, taras);
  const token = await getToken(api, 'Taras', taras.password);

  const responses = [
    await registerWorker(api, token, { ...taras, username: 'Ivan' }),
    await listWorkers(api, token),
    await getWorker(api, token, olenaId),
  ];

  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: {
        code: 'forbidden',
        message: 'You do not have the Role this action requires',
      },
    });
  }
  expect((await listWorkers(api, olenaToken)).body).toHaveLength(2);
  // An endpoint that names no Role stays open to any Worker.
  expect((await getMe(api, token)).status).toBe(200);
});

test.each([
  ['get', '/workers'],
  ['post', '/workers'],
  ['get', '/workers/1'],
] as const)('%s %s requires a valid token', async (method, path) => {
  const response = await request(api.app)[method](path);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({
    error: { code: 'unauthenticated', message: 'A valid token is required' },
  });
});
